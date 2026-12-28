/*-------------------------------------------------------------------------
| A500 Lab - synthetische Hardware-Klaenge (Diskettenlaufwerk)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Alle Geraeusche werden zur Laufzeit mit WebAudio synthetisiert (keine
| Audiodateien, keine externen Ressourcen):
|   - Motorbrummen + Laufwerkssirren, solange das Laufwerk arbeitet
|   - Schrittmotor-Klicks (Spurwechsel, aus dem SAE-Hook led.df)
|   - feines Lese-/Schreibknistern waehrend rw = 1 bzw. 2
|   - Einlegen/Auswerfen (soweit die Oberflaeche es ausloest)
| Die eigene AudioContext ist unabhaengig von SAEs Paula-Audio; der
| Master-Gain folgt dem Lautstaerke-/Stumm-Zustand der Oberflaeche.
-------------------------------------------------------------------------*/

var A500Sound = (function() {
	"use strict";

	var appRef = null;
	var ctx = null;
	var master = null;
	var analyser = null;
	var noiseBuffer = null;
	var drives = [];
	var fadeTimer = null;
	var running = false;

	var cfg = { enabled: true, volume: 0.6, muted: false };
	var stats = { steps: 0, inserts: 0, ejects: 0, ledCalls: 0 };

	var MOTOR_TAIL_MS = 380;

	function now() {
		return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
	}

	function supported() {
		return typeof window !== "undefined" && !!(window.AudioContext || window.webkitAudioContext);
	}

	function init(app) { appRef = app; }

	function makeNoise(seconds) {
		var len = Math.floor(ctx.sampleRate * seconds);
		var buf = ctx.createBuffer(1, len, ctx.sampleRate);
		var d = buf.getChannelData(0);
		for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
		return buf;
	}

	function buildDrive(unit) {
		var g = { lastActive: 0, prevCyl: null, motorOn: false, prevRw: 0 };

		/* Motor: niederfrequentes Brummen + bandbegrenztes Sirren */
		g.motorGain = ctx.createGain();
		g.motorGain.gain.value = 0;
		g.motorGain.connect(master);

		g.hum = ctx.createOscillator();
		g.hum.type = "sawtooth";
		g.hum.frequency.value = unit === 0 ? 98 : 104;
		var humFilter = ctx.createBiquadFilter();
		humFilter.type = "lowpass";
		humFilter.frequency.value = 300;
		humFilter.Q.value = 0.7;
		var humGain = ctx.createGain();
		humGain.gain.value = 0.13;
		g.hum.connect(humFilter);
		humFilter.connect(humGain);
		humGain.connect(g.motorGain);
		g.hum.start();

		g.whirr = ctx.createBufferSource();
		g.whirr.buffer = noiseBuffer;
		g.whirr.loop = true;
		var whirrFilter = ctx.createBiquadFilter();
		whirrFilter.type = "bandpass";
		whirrFilter.frequency.value = 620 + unit * 70;
		whirrFilter.Q.value = 1.1;
		var whirrGain = ctx.createGain();
		whirrGain.gain.value = 0.10;
		g.whirr.connect(whirrFilter);
		whirrFilter.connect(whirrGain);
		whirrGain.connect(g.motorGain);
		g.whirr.start();

		/* Lese-/Schreibknistern */
		g.accessGain = ctx.createGain();
		g.accessGain.gain.value = 0;
		g.accessGain.connect(master);
		g.access = ctx.createBufferSource();
		g.access.buffer = noiseBuffer;
		g.access.loop = true;
		var accFilter = ctx.createBiquadFilter();
		accFilter.type = "bandpass";
		accFilter.frequency.value = 2300 + unit * 180;
		accFilter.Q.value = 1.8;
		g.access.connect(accFilter);
		accFilter.connect(g.accessGain);
		g.access.start();

		return g;
	}

	function applyGain() {
		if (!ctx || !master) return;
		var vol = (cfg.enabled && !cfg.muted && running) ? Math.max(0, Math.min(1, cfg.volume)) * 0.6 : 0;
		try { master.gain.setTargetAtTime(vol, ctx.currentTime, 0.03); } catch (e) { master.gain.value = vol; }
	}

	function setParam(param, value, tc) {
		if (!ctx) return;
		try { param.setTargetAtTime(value, ctx.currentTime, tc || 0.03); } catch (e) { param.value = value; }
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
			drives = [buildDrive(0), buildDrive(1)];
			if (fadeTimer === null) fadeTimer = setInterval(motorTick, 90);
			applyGain();
			return true;
		} catch (e) {
			ctx = null;
			return false;
		}
	}

	function silenceVoices() {
		if (!ctx) return;
		for (var u = 0; u < drives.length; u++) {
			var d = drives[u];
			d.motorOn = false;
			d.prevRw = 0;
			d.prevCyl = null;
			setParam(d.motorGain.gain, 0, 0.04);
			setParam(d.accessGain.gain, 0, 0.04);
		}
	}

	function motorTick() {
		if (!ctx) return;
		var t = now();
		for (var u = 0; u < drives.length; u++) {
			var d = drives[u];
			if (d.motorOn && (t - d.lastActive > MOTOR_TAIL_MS)) {
				d.motorOn = false;
				setParam(d.motorGain.gain, 0, 0.09);
			}
		}
	}

	/*--------------------------------------------------------------- Steuerung von aussen */

	function configure(sfx, muted) {
		if (sfx) {
			if (typeof sfx.enabled === "boolean") cfg.enabled = sfx.enabled;
			var v = Number(sfx.volume);
			if (!isNaN(v)) cfg.volume = Math.max(0, Math.min(100, v)) / 100;
		}
		cfg.muted = !!muted;
		if (!cfg.enabled || cfg.muted) silenceVoices();
		applyGain();
	}

	/* Muss aus einer Nutzeraktion heraus aufgerufen werden (Start-Klick). */
	function unlock() {
		ensure();
		if (ctx && ctx.state === "suspended") {
			try { ctx.resume(); } catch (e) {}
		}
		applyGain();
	}

	function setRunning(on) {
		running = !!on;
		if (running) {
			unlock();
		} else {
			silenceVoices();
		}
		applyGain();
	}

	/*--------------------------------------------------------------- Klaenge */

	function playStep(unit, when) {
		if (!ctx) return;
		/* Klick: gefiltertes Rauschen */
		var src = ctx.createBufferSource();
		src.buffer = noiseBuffer;
		src.loop = true;
		var bp = ctx.createBiquadFilter();
		bp.type = "bandpass";
		bp.frequency.value = 1750 + unit * 220;
		bp.Q.value = 1.3;
		var g = ctx.createGain();
		g.gain.setValueAtTime(0.0001, when);
		g.gain.exponentialRampToValueAtTime(0.22, when + 0.004);
		g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
		src.connect(bp);
		bp.connect(g);
		g.connect(master);
		src.start(when, Math.random() * 1.2);
		src.stop(when + 0.07);

		/* kurzer tiefer "Thump" des Schrittmotors */
		var o = ctx.createOscillator();
		o.type = "sine";
		o.frequency.setValueAtTime(165, when);
		o.frequency.exponentialRampToValueAtTime(72, when + 0.05);
		var og = ctx.createGain();
		og.gain.setValueAtTime(0.14, when);
		og.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
		o.connect(og);
		og.connect(master);
		o.start(when);
		o.stop(when + 0.07);
	}

	function playSteps(unit, count) {
		if (!ctx || count <= 0) return;
		stats.steps += count;
		var t0 = ctx.currentTime + 0.005;
		for (var i = 0; i < count; i++) playStep(unit, t0 + i * 0.024);
	}

	function playClunk(kind) {
		if (!ctx || !running || !cfg.enabled || cfg.muted) return;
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
		src.loop = true;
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
		src.start(t, Math.random());
		src.stop(t + 0.11);

		if (insert) {
			/* zweites kleines Einrast-Klicken */
			var t2 = t + 0.085;
			var s2 = ctx.createBufferSource();
			s2.buffer = noiseBuffer;
			s2.loop = true;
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
			s2.start(t2, Math.random());
			s2.stop(t2 + 0.05);
		}
	}

	function onDiskInserted(unit) {
		playClunk("insert");
	}

	function onDiskEjected(unit) {
		playClunk("eject");
	}

	/* Von SAE: hook.led.df(unit, disabled, cylinder, side, rw) */
	function onDriveLed(unit, disabled, cylinder, side, rw) {
		if (unit !== 0 && unit !== 1) return;
		stats.ledCalls++;
		if (!running || !ctx || !cfg.enabled || cfg.muted) return;
		var d = drives[unit];
		if (!d) return;

		if (disabled) {
			d.prevCyl = null;
			if (d.prevRw !== 0) {
				d.prevRw = 0;
				setParam(d.accessGain.gain, 0, 0.03);
			}
			return;
		}

		var t = now();
		if (d.prevCyl === null) {
			d.prevCyl = cylinder;
		} else if (cylinder !== d.prevCyl) {
			var steps = Math.min(22, Math.abs(cylinder - d.prevCyl));
			d.prevCyl = cylinder;
			d.lastActive = t;
			if (!d.motorOn) {
				d.motorOn = true;
				setParam(d.motorGain.gain, 1.0, 0.04);
			}
			playSteps(unit, steps);
		}

		if (rw) {
			d.lastActive = t;
			if (!d.motorOn) {
				d.motorOn = true;
				setParam(d.motorGain.gain, 1.0, 0.05);
			}
		}

		if (rw !== d.prevRw) {
			d.prevRw = rw;
			setParam(d.accessGain.gain, rw === 2 ? 0.05 : (rw === 1 ? 0.035 : 0), 0.02);
		}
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
		return {
			supported: supported(),
			unlocked: !!ctx,
			ctxState: ctx ? ctx.state : "none",
			running: running,
			enabled: cfg.enabled,
			volume: Math.round(cfg.volume * 100),
			muted: cfg.muted,
			steps: stats.steps,
			inserts: stats.inserts,
			ejects: stats.ejects,
			ledCalls: stats.ledCalls,
			motorOn: drives.map(function(d) { return d.motorOn; }),
			level: getLevel()
		};
	}

	return {
		init: init,
		supported: supported,
		configure: configure,
		unlock: unlock,
		setRunning: setRunning,
		onDriveLed: onDriveLed,
		onDiskInserted: onDiskInserted,
		onDiskEjected: onDiskEjected,
		getLevel: getLevel,
		getStats: getStats
	};
})();
