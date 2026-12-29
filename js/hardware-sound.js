/*-------------------------------------------------------------------------
| A500 Lab - Laufwerksgeraeusche (Diskettenlaufwerk DF0/DF1)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Aufbau wie bei WinUAE/FS-UAE (driveclick.cpp, GPL-2.0-or-later):
|   - die fuenf aufgenommenen Samples (click, spin, spinnd, startup, snatch)
|     liegen als Base64 in js/sounds-floppy.js; Herkunft und Lizenz stehen
|     in THIRD-PARTY.md
|   - je Laufwerk ein Zustandsautomat: Motor an/aus, Diskette eingelegt
|     (hasDisk), Kopf einmal aufgesetzt (hasSpun), Spurdifferenz -> Klicks
|   - Motorstart: "snatch" beim ersten Start mit Diskette (Lesekopf setzt
|     auf), danach "startup" (Hochlauf); an den Vorlauf schliesst sich die
|     Endlosschleife "spin" (mit Diskette) bzw. "spinnd" (leer) an
|   - Spurwechsel: ein Klick-Sample je Schritt, Abstand je nach Anzahl der
|     Schritte 12..26 ms (max. 22 Klicks je Spurdifferenz); die Klicks laufen
|     ueber Tiefpass + Bassanhebung und etwas langsamer (playbackRate 0.92),
|     damit das Schnarren tiefer und dumpfer klingt als die Rohaufnahme
| Einlegen und Auswerfen sind nicht Teil des WinUAE-Soundsatzes und werden
| weiterhin kurz synthetisch erzeugt (Verriegelung/Entriegelung).
| Die eigene AudioContext ist unabhaengig von SAEs Paula-Audio; der
| Master-Gain folgt Lautstaerke, Stumm, Pause und Stop der Oberflaeche.
--------------------------------------------------------------------------*/

var A500Sound = (function() {
	"use strict";

	var CLICK_TRACKS = 84;        /* wie WinUAE/FS-UAE (CLICK_TRACKS) */
	var CLICK_THRESHOLD = 0x6ff0; /* Schwelle aus processclicks() in driveclick.cpp */
	var MAX_SEEK_STEPS = 22;      /* maximale Klickfolge je Spurdifferenz */
	var MAX_CLICK_VOICES = 3;     /* gleichzeitige Klick-Stimmen je Laufwerk (wie vAmigaWeb) */
	var STEP_SPACING_MIN = 0.012; /* schnellster Schrittmotor (Sekunden) */
	var STEP_SPACING_MAX = 0.026; /* langsamster Schrittmotor (Sekunden) */
	var SEEK_BURST = 0.36;        /* Gesamtdauer eines langen Spurwechsels (Sekunden) */
	var LOOP_FADE_SEC = 0.010;    /* Ueberblendung an der Loop-Naht der Spin-Samples */
	var MOTOR_STOP_FADE = 0.018;  /* Ausblendzeitkonstante beim Motorhalt */
	var MOTOR_START_DELAY = 20;   /* ms; kuerzere LED-Impulse (Laufwerksabfrage) starten keinen Motor */
	var MOTOR_IDLE_MS = 1800;     /* ms ohne Spurwechsel/Schreibzugriff: Leerlauf-Schleife ausblenden,
	                                 auch wenn das Laufwerkssignal (Motor-LED) eingeschaltet bleibt */
	var MOTOR_GAIN = 0.9;         /* Pegel der Motor-/Kopf-Samples (snatch, startup, spin) */
	var CLICK_GAIN = 0.55;        /* Pegel der Spurwechsel-Klicks (bis zu 3 Stimmen) */
	var MASTER_SCALE = 0.6;       /* Grundpegel gegenueber Paula-Audio */
	/* Klangfarbe der Spurwechsel-Klicks: die Aufnahme ist hoehenreicher als das
	   Schnarren eines echten A500-Laufwerks. Ein Tiefpass (2,4 kHz), eine leichte
	   Bassanhebung (450 Hz) und 8 % langsatere Wiedergabe machen es tiefer und
	   dumpfer; der Pegel bleibt dabei etwa gleich. */
	var CLICK_LOWPASS_HZ = 2400;
	var CLICK_LOWPASS_Q = 0.7;
	var CLICK_LOWSHELF_HZ = 450;
	var CLICK_LOWSHELF_DB = 2;
	var CLICK_RATE = 0.92;

	var appRef = null;
	var ctx = null;
	var master = null;
	var analyser = null;
	var noiseBuffer = null;
	var bufs = null;
	var drives = [];
	var running = false;
	var paused = false;

	var cfg = { enabled: true, volume: 0.6, muted: false };
	var stats = { steps: 0, inserts: 0, ejects: 0, ledCalls: 0, motorStarts: 0, snatches: 0 };

	function supported() {
		return typeof window !== "undefined" && !!(window.AudioContext || window.webkitAudioContext);
	}

	function init(app) { appRef = app; }

	/*--------------------------------------------------------------- Samples */

	function b64ToBytes(b64) {
		var bin = atob(b64);
		var out = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	}

	/* Liest ein PCM-WAV (16 Bit, mono) und liefert Float32-Samples. */
	function parseWav(bytes) {
		function tag(off) {
			return String.fromCharCode(bytes[off], bytes[off + 1], bytes[off + 2], bytes[off + 3]);
		}
		if (bytes.length < 44 || tag(0) !== "RIFF" || tag(8) !== "WAVE") return null;
		var pos = 12, fmt = null, dataOff = -1, dataLen = 0;
		while (pos + 8 <= bytes.length) {
			var id = tag(pos);
			var size = (bytes[pos + 4] | (bytes[pos + 5] << 8) | (bytes[pos + 6] << 16) | (bytes[pos + 7] << 24)) >>> 0;
			if (id === "fmt ") {
				fmt = {
					format: bytes[pos + 8] | (bytes[pos + 9] << 8),
					channels: bytes[pos + 10] | (bytes[pos + 11] << 8),
					rate: (bytes[pos + 12] | (bytes[pos + 13] << 8) | (bytes[pos + 14] << 16) | (bytes[pos + 15] << 24)) >>> 0,
					bits: bytes[pos + 22] | (bytes[pos + 23] << 8)
				};
			} else if (id === "data") {
				dataOff = pos + 8;
				dataLen = Math.min(size, bytes.length - dataOff);
				break;
			}
			pos += 8 + size + (size & 1);
		}
		if (!fmt || dataOff < 0 || fmt.format !== 1 || fmt.channels !== 1 || fmt.bits !== 16) return null;
		var frames = dataLen >> 1;
		if (!frames) return null;
		var pcm = new Float32Array(frames);
		for (var i = 0; i < frames; i++) {
			var v = bytes[dataOff + i * 2] | (bytes[dataOff + i * 2 + 1] << 8);
			if (v >= 0x8000) v -= 0x10000;
			pcm[i] = v / 32768;
		}
		return { rate: fmt.rate, frames: frames, pcm: pcm };
	}

	/* Schliesst die Loop-Naht der Spin-Aufnahme: die letzten 10 ms werden
	   gleichanteilig (equal power) in den Anfang ueberblendet, die Schleife
	   ist danach um die Ueberblendlaenge kuerzer und springt ohne Knacken. */
	function seamlessLoop(pcm, rate) {
		var fade = Math.min(Math.round(rate * LOOP_FADE_SEC), Math.floor(pcm.length / 4));
		if (fade <= 1) return pcm;
		var len = pcm.length - fade;
		var out = new Float32Array(len);
		out.set(pcm.subarray(0, len));
		for (var i = 0; i < fade; i++) {
			var th = ((i + 0.5) / fade) * Math.PI / 2;
			out[i] = pcm[i] * Math.sin(th) + pcm[i + len] * Math.cos(th);
		}
		return out;
	}

	/* Klick-Tabelle je Spur wie processclicks()/driveclick_click() in
	   WinUAE/FS-UAE: Kraeftige Ausschlaege (> 0x6ff0) markieren die Klicks;
	   gespielt wird ab (Fundstelle - 128) die halbe Restlaenge. */
	function makeClickTable(src) {
		var pcm = src.pcm, n = pcm.length, sr = src.rate, thr = CLICK_THRESHOLD / 32768;
		var indexes = [], lengths = [], nClick = 0, i, t;
		for (i = 0; i < n && nClick < CLICK_TRACKS; i++) {
			if (pcm[i] > thr) {
				indexes[nClick] = Math.max(0, i - 128);
				lengths[nClick] = 2800;
				nClick++;
				i += 3000;
			}
		}
		if (nClick === 0) {
			for (t = 0; t < CLICK_TRACKS; t++) { indexes[t] = 0; lengths[t] = n; }
		} else if (nClick === 1) {
			lengths[0] = n - indexes[0];
			for (t = 1; t < CLICK_TRACKS; t++) { indexes[t] = indexes[0]; lengths[t] = lengths[0]; }
		} else {
			for (t = nClick; t < CLICK_TRACKS; t++) { indexes[t] = indexes[nClick - 1]; lengths[t] = lengths[nClick - 1]; }
		}
		var offsets = [], durations = [];
		for (t = 0; t < CLICK_TRACKS; t++) {
			offsets[t] = indexes[t] / sr;
			durations[t] = (lengths[t] / 2) / sr;
		}
		return { offsets: offsets, durations: durations, count: nClick };
	}

	function decodeSamples() {
		if (typeof A500FloppySamples === "undefined" || !A500FloppySamples.samples) return null;
		var defs = A500FloppySamples.samples;
		var names = ["click", "spin", "spinnd", "startup", "snatch"];
		var raw = {}, name, def, parsed, i;
		for (i = 0; i < names.length; i++) {
			name = names[i];
			def = defs[name];
			if (!def || !def.base64) return null;
			parsed = parseWav(b64ToBytes(def.base64));
			if (!parsed) return null;
			raw[name] = parsed;
		}
		var out = {
			rate: raw.click.rate,
			buffers: 0,
			frames: {},
			seconds: {},
			clickTable: makeClickTable(raw.click)
		};
		for (i = 0; i < names.length; i++) {
			name = names[i];
			var r = raw[name];
			var pcm = r.pcm;
			if (name === "spin" || name === "spinnd") pcm = seamlessLoop(pcm, r.rate);
			var buf = ctx.createBuffer(1, pcm.length, r.rate);
			buf.getChannelData(0).set(pcm);
			out[name] = buf;
			out.frames[name] = r.frames;
			out.seconds[name] = r.frames / r.rate;
			out.buffers++;
		}
		return out;
	}

	/*--------------------------------------------------------------- Aufbau */

	function makeNoise(seconds) {
		var len = Math.floor(ctx.sampleRate * seconds);
		var buf = ctx.createBuffer(1, len, ctx.sampleRate);
		var d = buf.getChannelData(0);
		for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
		return buf;
	}

	function setParam(param, value, tc) {
		if (!ctx || !param) return;
		var t = ctx.currentTime;
		try {
			if (param.cancelScheduledValues) param.cancelScheduledValues(t);
			param.setTargetAtTime(value, t, tc || 0.02);
		} catch (e) {
			try { param.value = value; } catch (e2) {}
		}
	}

	function audible() {
		return !!(ctx && running && !paused && cfg.enabled && !cfg.muted);
	}

	function applyGain() {
		if (!ctx || !master) return;
		var vol = audible() ? Math.max(0, Math.min(1, cfg.volume)) * MASTER_SCALE : 0;
		setParam(master.gain, vol, 0.02);
	}

	function buildDrive(unit) {
		var g = {
			unit: unit,
			out: ctx.createGain(), /* Summe des Laufwerks (Klicks + Motor) */
			prevCyl: 0,
			ledCyl: 0,
			ledCylKnown: false,
			spinning: false,
			starting: false,
			idleFaded: false,
			idleTimer: null,
			hasDisk: false,
			hasSpun: false,
			diskRef: null,
			motorNode: null,
			preSrc: null,
			preKind: null,
			preAt: 0,
			spinSrc: null,
			spinAt: 0,
			clicks: [],
			wantOn: false,
			startTimer: null
		};
		g.out.gain.value = 1;
		g.out.connect(master);
		g.clickGain = ctx.createGain();
		g.clickGain.gain.value = CLICK_GAIN;
		g.clickTone = ctx.createBiquadFilter();
		g.clickTone.type = "lowpass";
		g.clickTone.frequency.value = CLICK_LOWPASS_HZ;
		g.clickTone.Q.value = CLICK_LOWPASS_Q;
		g.clickBody = ctx.createBiquadFilter();
		g.clickBody.type = "lowshelf";
		g.clickBody.frequency.value = CLICK_LOWSHELF_HZ;
		g.clickBody.gain.value = CLICK_LOWSHELF_DB;
		g.clickGain.connect(g.clickTone);
		g.clickTone.connect(g.clickBody);
		g.clickBody.connect(g.out);
		return g;
	}

	function ensure() {
		if (ctx) return true;
		if (!supported()) return false;
		try {
			var AC = window.AudioContext || window.webkitAudioContext;
			ctx = new AC();
			master = ctx.createGain();
			master.gain.value = 0;
			analyser = ctx.createAnalyser();
			analyser.fftSize = 2048;
			analyser.smoothingTimeConstant = 0;
			master.connect(analyser);
			master.connect(ctx.destination);
			noiseBuffer = makeNoise(1.5);
			bufs = decodeSamples();
			drives = [buildDrive(0), buildDrive(1)];
			for (var u = 0; u < drives.length; u++) syncDisk(u);
			applyGain();
			return true;
		} catch (e) {
			ctx = null;
			master = null;
			analyser = null;
			bufs = null;
			drives = [];
			return false;
		}
	}

	/*--------------------------------------------------------------- Laufwerkszustand */

	function appDisk(unit) {
		if (!appRef || !appRef.state || !appRef.state.drives) return undefined;
		return appRef.state.drives[unit] || null;
	}

	function setDiskState(unit, disk) {
		var d = drives[unit];
		if (!d) return;
		if (!disk) {
			d.hasDisk = false;
			d.hasSpun = false;
			d.diskRef = null;
		} else if (disk !== d.diskRef) {
			d.hasDisk = true;
			d.hasSpun = false;
			d.diskRef = disk;
		} else {
			d.hasDisk = true;
		}
	}

	/* Uebernimmt den Diskzustand aus der Oberflaeche (z. B. beim Kaltstart mit
	   bereits eingelegten Disketten). */
	function syncDisk(unit) {
		var disk = appDisk(unit);
		if (disk !== undefined) setDiskState(unit, disk);
	}

	function stopSource(src, when) {
		if (!src) return;
		try { src.onended = null; } catch (e) {}
		try { src.stop(when); } catch (e) {}
	}

	/* Bricht noch ausstehende Klickfolgen ab (Stop/Pause/Motor-Reset). */
	function stopClicks(unit) {
		var d = drives[unit];
		if (!d || !d.clicks.length) return;
		var when = ctx ? ctx.currentTime + 0.02 : 0;
		for (var i = 0; i < d.clicks.length; i++) stopSource(d.clicks[i].src, when);
		d.clicks.length = 0;
	}

	function clearIdle(unit) {
		var d = drives[unit];
		if (d && d.idleTimer !== null) { clearTimeout(d.idleTimer); d.idleTimer = null; }
	}

	/* Blendet die Endlos-Schleife bei fehlender Aktivitaet aus, ohne den Motor-Zustand
	   zu beenden. Manche ROMs lassen das Laufwerkssignal nach dem Laden dauerhaft
	   eingeschaltet; ohne diesen Schritt liefe die Spin-Schleife endlos weiter. */
	function fadeIdleLoop(unit) {
		var d = drives[unit];
		if (!d || !d.spinning || d.idleFaded) return;
		d.idleFaded = true;
		var node = d.motorNode, pre = d.preSrc, spin = d.spinSrc;
		var preAt = d.preAt, spinAt = d.spinAt;
		d.motorNode = null; d.preSrc = null; d.preKind = null;
		d.spinSrc = null; d.preAt = 0; d.spinAt = 0;
		d.starting = false;
		if (!ctx || (!node && !pre && !spin)) return;
		var t = ctx.currentTime;
		var when = t + MOTOR_STOP_FADE * 4;
		if (node) setParam(node.gain, 0, MOTOR_STOP_FADE);
		if (pre) stopSource(pre, Math.max(when, preAt));
		if (spin) stopSource(spin, Math.max(when, spinAt));
		if (node) {
			setTimeout(function() {
				try { node.disconnect(); } catch (e) {}
			}, Math.ceil((MOTOR_STOP_FADE * 4 + 0.12) * 1000));
		}
	}

	function armIdle(unit) {
		var d = drives[unit];
		if (!d) return;
		clearIdle(unit);
		if (!d.spinning) return;
		d.idleTimer = setTimeout(function() {
			d.idleTimer = null;
			if (!d.spinning || !running || paused) return;
			if (d.starting) { armIdle(unit); return; }
			fadeIdleLoop(unit);
		}, MOTOR_IDLE_MS);
	}

	/* Setzt die Leerlaufuhr nach echter Aktivitaet (Spurwechsel, Schreibzugriff,
	   neuer Motorstart) zurueck und nimmt eine ausgeblendete Schleife wieder auf. */
	function noteActivity(unit) {
		var d = drives[unit];
		if (!d || !d.spinning || !ctx || !bufs) return;
		if (d.idleFaded) {
			d.idleFaded = false;
			var node = ctx.createGain();
			node.gain.value = MOTOR_GAIN;
			node.connect(d.out);
			d.motorNode = node;
			var loop = ctx.createBufferSource();
			loop.buffer = d.hasDisk ? bufs.spin : bufs.spinnd;
			loop.loop = true;
			loop.connect(node);
			d.spinSrc = loop;
			d.spinAt = ctx.currentTime + 0.01;
			try { loop.start(d.spinAt); } catch (e) { d.spinSrc = null; }
		}
		armIdle(unit);
	}

	function motorOn(unit) {
		var d = drives[unit];
		if (!d || d.spinning) return;
		d.spinning = true;
		d.idleFaded = false;
		syncDisk(unit);
		/* Erst mit laufendem Motor gibt es echte Schrittgeraeusche: Position, die
		   waehrend der kurzen Motorimpulse gemeldet wurde, hier nachziehen. */
		if (d.hasDisk && d.ledCylKnown && d.ledCyl !== d.prevCyl) {
			scheduleSeek(unit, d.prevCyl, d.ledCyl);
			d.prevCyl = d.ledCyl;
		}
		if (!ctx || !bufs) { d.starting = false; return; }
		var t0 = ctx.currentTime + 0.008;
		var node = ctx.createGain();
		node.gain.value = MOTOR_GAIN;
		node.connect(d.out);
		d.motorNode = node;
		d.starting = true;

		/* Vorlauf wie in driveclick_motor()/getsample():
		   - erste Drehung mit Diskette: snatch (Kopf setzt auf die Scheibe)
		   - jede weitere Drehung: startup (Hochlauf)
		   - leeres Laufwerk: beim ersten Start nichts (spinnd sofort), danach startup */
		var pre = null, preKind = null, preDur = 0;
		if (d.hasDisk && !d.hasSpun) {
			pre = bufs.snatch; preKind = "snatch";
		} else if (d.hasDisk || d.hasSpun) {
			pre = bufs.startup; preKind = "startup";
		}
		d.preAt = t0;
		if (pre) {
			preDur = bufs.seconds[preKind];
			var ps = ctx.createBufferSource();
			ps.buffer = pre;
			ps.connect(node);
			d.preSrc = ps;
			d.preKind = preKind;
			ps.onended = function() {
				if (d.preSrc !== ps) return;
				d.preSrc = null;
				d.preKind = null;
				if (preKind === "snatch") d.hasSpun = true;
				d.starting = false;
			};
			if (preKind === "snatch") stats.snatches++;
			try {
				ps.start(t0);
			} catch (e) {
				d.preSrc = null; d.preKind = null; preDur = 0; d.starting = false;
				if (preKind === "snatch") d.hasSpun = true;
			}
		} else {
			d.starting = false;
			if (!d.hasDisk) d.hasSpun = true;
		}

		/* Endlosschleife: beginnt exakt nach dem Vorlauf (bzw. sofort) */
		var loop = ctx.createBufferSource();
		loop.buffer = d.hasDisk ? bufs.spin : bufs.spinnd;
		loop.loop = true;
		loop.connect(node);
		d.spinSrc = loop;
		d.spinAt = t0 + preDur;
		try {
			loop.start(d.spinAt);
		} catch (e) {
			d.spinSrc = null;
		}
		stats.motorStarts++;
		armIdle(unit);
	}

	function motorOff(unit) {
		var d = drives[unit];
		if (!d) return;
		clearIdle(unit);
		d.idleFaded = false;
		if (!d.spinning) return;
		d.spinning = false;
		d.starting = false;
		var node = d.motorNode, pre = d.preSrc, spin = d.spinSrc;
		var preAt = d.preAt, spinAt = d.spinAt;
		d.motorNode = null; d.preSrc = null; d.preKind = null;
		d.spinSrc = null; d.preAt = 0; d.spinAt = 0;
		if (!ctx || (!node && !pre && !spin)) return;
		var t = ctx.currentTime;
		var when = t + MOTOR_STOP_FADE * 4;
		if (node) setParam(node.gain, 0, MOTOR_STOP_FADE);
		if (pre) stopSource(pre, Math.max(when, preAt));
		if (spin) stopSource(spin, Math.max(when, spinAt));
		if (node) {
			setTimeout(function() {
				try { node.disconnect(); } catch (e) {}
			}, Math.ceil((MOTOR_STOP_FADE * 4 + 0.12) * 1000));
		}
	}

	/* Wechselt die Endlosschleife (spin <-> spinnd), wenn sich der Diskzustand
	   waehrend einer laufenden Drehung aendert. */
	function swapSpin(unit) {
		var d = drives[unit];
		if (!ctx || !bufs || !d || !d.spinning || d.starting || !d.motorNode) return;
		var old = d.spinSrc, oldAt = d.spinAt;
		var t = ctx.currentTime + 0.01;
		if (old) stopSource(old, Math.max(t, oldAt));
		var loop = ctx.createBufferSource();
		loop.buffer = d.hasDisk ? bufs.spin : bufs.spinnd;
		loop.loop = true;
		loop.connect(d.motorNode);
		d.spinSrc = loop;
		d.spinAt = t;
		try { loop.start(t); } catch (e) { d.spinSrc = null; }
	}

	/*--------------------------------------------------------------- Steuerung von aussen */

	function configure(sfx, muted) {
		if (sfx) {
			if (typeof sfx.enabled === "boolean") cfg.enabled = sfx.enabled;
			var v = Number(sfx.volume);
			if (!isNaN(v)) cfg.volume = Math.max(0, Math.min(100, v)) / 100;
		}
		cfg.muted = !!muted;
		applyGain();
	}

	/* Muss aus einer Nutzeraktion heraus aufgerufen werden (Start-Klick). */
	function unlock() {
		ensure();
		if (ctx && ctx.state === "suspended") {
			try {
				var p = ctx.resume();
				if (p && p.catch) p.catch(function() {});
			} catch (e) {}
		}
		applyGain();
	}

	function cancelStart(unit) {
		var d = drives[unit];
		if (!d) return;
		d.wantOn = false;
		if (d.startTimer !== null) {
			clearTimeout(d.startTimer);
			d.startTimer = null;
		}
	}

	function resetDrives() {
		for (var u = 0; u < drives.length; u++) {
			var d = drives[u];
			cancelStart(u);
			stopClicks(u);
			motorOff(u);
			d.prevCyl = 0;
			d.ledCylKnown = false;
			d.hasDisk = false;
			d.hasSpun = false;
			d.diskRef = null;
			syncDisk(u);
		}
	}

	function setRunning(on) {
		on = !!on;
		if (on) {
			running = true;
			paused = false;
			unlock();
			resetDrives();
		} else {
			running = false;
			for (var u = 0; u < drives.length; u++) { cancelStart(u); stopClicks(u); motorOff(u); }
		}
		applyGain();
	}

	/* Bei Pause steht auch das Laufwerk still (wie Paulas Audio in SAE). */
	function setPaused(on) {
		on = !!on;
		if (paused === on) return;
		paused = on;
		if (paused) {
			for (var u = 0; u < drives.length; u++) { cancelStart(u); stopClicks(u); motorOff(u); }
		}
		applyGain();
	}

	/*--------------------------------------------------------------- Klaenge */

	/* Spurdifferenz -> Klickfolge. Der erste Klick kommt sofort, weitere im
	   Abstand von 12..26 ms (je mehr Schritte, desto schneller der Schrittmotor). */
	function scheduleSeek(unit, fromCyl, toCyl) {
		if (!audible() || !ctx || !bufs) return;
		var delta = Math.abs(toCyl - fromCyl);
		var count = Math.min(MAX_SEEK_STEPS, delta);
		if (count <= 0) return;
		var d = drives[unit];
		if (!d) return;
		stats.steps += count;
		var table = bufs.clickTable;
		var spacing = Math.max(STEP_SPACING_MIN, Math.min(STEP_SPACING_MAX, SEEK_BURST / count));
		var t0 = ctx.currentTime + 0.006;
		var voices = d.clicks;
		for (var i = 0; i < count; i++) {
			var track = Math.round(fromCyl + (toCyl - fromCyl) * (i + 1) / count);
			track = Math.max(0, Math.min(CLICK_TRACKS - 1, track));
			var when = t0 + i * spacing;
			var dur = table.durations[track];
			/* Abgelaufene Stimmen entfernen; hoechstens MAX_CLICK_VOICES gleichzeitig */
			for (var v = voices.length - 1; v >= 0; v--) {
				if (voices[v].end <= when) voices.splice(v, 1);
			}
			while (voices.length >= MAX_CLICK_VOICES) {
				var oldest = voices.shift();
				try { oldest.src.stop(Math.max(when, oldest.start)); } catch (e0) {}
			}
			var src = ctx.createBufferSource();
			src.buffer = bufs.click;
			src.playbackRate.value = CLICK_RATE;
			src.connect(d.clickGain);
			try {
				src.start(when, table.offsets[track], dur);
			} catch (e) {
				try { src.start(when, table.offsets[track]); } catch (e2) {}
			}
			voices.push({ src: src, start: when, end: when + dur / CLICK_RATE });
		}
	}

	/* Einlegen/Auswerfen: kurzer synthetischer Rastklang (nicht im Soundsatz). */
	function playClunk(kind) {
		if (!ctx || !audible()) return;
		if (kind === "insert") stats.inserts++; else stats.ejects++;
		var t = ctx.currentTime + 0.005;
		var insert = kind === "insert";

		var o = ctx.createOscillator();
		o.type = "sine";
		o.frequency.setValueAtTime(insert ? 120 : 88, t);
		o.frequency.exponentialRampToValueAtTime(insert ? 55 : 48, t + 0.11);
		var g = ctx.createGain();
		g.gain.setValueAtTime(0.0001, t);
		g.gain.exponentialRampToValueAtTime(insert ? 0.32 : 0.2, t + 0.008);
		g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
		o.connect(g);
		g.connect(master);
		o.start(t);
		o.stop(t + 0.19);

		var src = ctx.createBufferSource();
		src.buffer = noiseBuffer;
		var bp = ctx.createBiquadFilter();
		bp.type = "bandpass";
		bp.frequency.value = insert ? 950 : 700;
		bp.Q.value = 1.0;
		var ng = ctx.createGain();
		ng.gain.setValueAtTime(0.0001, t);
		ng.gain.exponentialRampToValueAtTime(0.16, t + 0.006);
		ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
		src.connect(bp);
		bp.connect(ng);
		ng.connect(master);
		src.start(t, Math.random() * 1.2);
		src.stop(t + 0.11);

		if (insert) {
			/* zweites kleines Einrast-Klicken */
			var t2 = t + 0.085;
			var s2 = ctx.createBufferSource();
			s2.buffer = noiseBuffer;
			var bp2 = ctx.createBiquadFilter();
			bp2.type = "bandpass";
			bp2.frequency.value = 2300;
			bp2.Q.value = 1.6;
			var g2 = ctx.createGain();
			g2.gain.setValueAtTime(0.0001, t2);
			g2.gain.exponentialRampToValueAtTime(0.09, t2 + 0.004);
			g2.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.035);
			s2.connect(bp2);
			bp2.connect(g2);
			g2.connect(master);
			s2.start(t2, Math.random() * 1.2);
			s2.stop(t2 + 0.05);
		}
	}

	function onDiskInserted(unit) {
		if (unit !== 0 && unit !== 1) return;
		var d = drives[unit];
		if (d) {
			var disk = appDisk(unit);
			setDiskState(unit, disk === undefined ? true : disk);
			if (d.spinning && !d.starting) swapSpin(unit);
		}
		playClunk("insert");
	}

	function onDiskEjected(unit) {
		if (unit !== 0 && unit !== 1) return;
		var d = drives[unit];
		if (d) {
			/* Die Oberflaeche leert state.drives erst nach diesem Aufruf. */
			d.hasDisk = false;
			d.hasSpun = false;
			d.diskRef = null;
			if (d.spinning && !d.starting) swapSpin(unit);
		}
		playClunk("eject");
	}

	/* Von SAE: hook.led.df(unit, disabled, cylinder, side, rw)
	   rw = 0: Laufwerk aus (Motor aus), 1: Lesen, 2: Schreiben. */
	function onDriveLed(unit, disabled, cylinder, side, rw) {
		if (unit !== 0 && unit !== 1) return;
		stats.ledCalls++;
		if (!running || !ctx || paused) return;
		var d = drives[unit];
		if (!d) return;
		if (disabled) {
			cancelStart(unit);
			stopClicks(unit);
			if (d.spinning) motorOff(unit);
			d.prevCyl = 0;
			return;
		}
		cylinder = cylinder | 0;
		if (rw) {
			/* Kickstart fragt Laufwerke mit sehr kurzen Motorimpulsen ab (LED
			   aus/ein im Millisekundenabstand, z. B. jede Sekunde an DF1 mit
			   wechselnder Spurnummer). Erst wenn der Motor laenger als
			   MOTOR_START_DELAY laeuft, dreht er wirklich hoch; erst dann
			   duerfen Spurnummern Schrittmotor-Klicks ausloesen. */
			var wasOn = d.wantOn;
			var cylChanged = d.spinning && cylinder !== d.prevCyl;
			d.ledCyl = cylinder;
			d.ledCylKnown = true;
			d.wantOn = true;
			if (!d.spinning && d.startTimer === null) {
				d.startTimer = setTimeout(function() {
					d.startTimer = null;
					if (d.wantOn && running && !paused) motorOn(unit);
				}, MOTOR_START_DELAY);
			}
			if (cylChanged) {
				scheduleSeek(unit, d.prevCyl, cylinder);
				d.prevCyl = cylinder;
			}
			/* Echte Aktivitaet nur bei laufendem Motor: neuer Start, Spurwechsel
			   oder Schreibzugriff. Kurze Abfrageimpulse zaehlen nicht. */
			if (d.spinning && (cylChanged || !wasOn || rw === 2)) noteActivity(unit);
		} else {
			cancelStart(unit);
			motorOff(unit);
		}
		/* prevCyl bleibt beim Motorhalt erhalten: der Kopf bleibt auf der Spur. */
	}

	/*--------------------------------------------------------------- Diagnose / Tests */

	function getLevel() {
		if (!analyser) return 0;
		var buf = new Float32Array(analyser.fftSize);
		analyser.getFloatTimeDomainData(buf);
		var sum = 0;
		for (var i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
		return Math.sqrt(sum / buf.length);
	}

	function getStats() {
		var samples;
		if (bufs) {
			var frames = {};
			for (var k in bufs.frames) if (Object.prototype.hasOwnProperty.call(bufs.frames, k)) frames[k] = bufs.frames[k];
			samples = {
				loaded: true,
				buffers: bufs.buffers,
				rate: bufs.rate,
				frames: frames,
				clickTracks: bufs.clickTable.count,
				set: (typeof A500FloppySamples !== "undefined" && A500FloppySamples.set) || ""
			};
		} else {
			samples = { loaded: false };
		}
		return {
			supported: supported(),
			unlocked: !!ctx,
			ctxState: ctx ? ctx.state : "none",
			running: running,
			paused: paused,
			enabled: cfg.enabled,
			volume: Math.round(cfg.volume * 100),
			muted: cfg.muted,
			engine: "samples",
			samples: samples,
			steps: stats.steps,
			inserts: stats.inserts,
			ejects: stats.ejects,
			ledCalls: stats.ledCalls,
			motorStarts: stats.motorStarts,
			snatches: stats.snatches,
			motorOn: drives.map(function(d) { return d.spinning; }),
			idle: drives.map(function(d) { return !!d.idleFaded; }),
			starting: drives.map(function(d) { return d.starting; }),
			hasDisk: drives.map(function(d) { return d.hasDisk; }),
			hasSpun: drives.map(function(d) { return d.hasSpun; }),
			level: getLevel()
		};
	}

	return {
		init: init,
		supported: supported,
		configure: configure,
		unlock: unlock,
		setRunning: setRunning,
		setPaused: setPaused,
		onDriveLed: onDriveLed,
		onDiskInserted: onDiskInserted,
		onDiskEjected: onDiskEjected,
		getLevel: getLevel,
		getStats: getStats
	};
})();
