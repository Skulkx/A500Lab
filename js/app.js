/*-------------------------------------------------------------------------
| A500 Lab - Start und Verdrahtung der Oberflaeche
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
-------------------------------------------------------------------------*/

(function() {
	"use strict";

	var ADF_SIZE = 901120;

	var emu = null;

	var state = {
		phase: "stopped",       /* stopped | starting | running | paused | stopping | error */
		statusLabel: null,
		paused: false,
		fullscreen: false,
		drives: [null, null],   /* je Laufwerk: { name, data, size, crc32, ... } oder null */
		configDirty: false,     /* Eingabe geaendert, gilt erst nach Neustart */
		restartPending: false,
		lastError: null,
		settings: {
			muted: false,
			mouseCapture: true,
			keyboard: true,
			input: {
				port0: "mouse",
				port1: "joyemu-arrows",
				gamepad0: 0,
				gamepad1: 0
			}
		}
	};

	var appliedConfig = null; /* Schnappschuss der Eingabe beim letzten Start */

	function $(id) { return document.getElementById(id); }

	/*---------------------------------------------------------------*/
	/* Hilfsfunktionen */

	function formatBytes(n) {
		return Number(n).toLocaleString("de-DE");
	}

	function hex8(n) {
		var s = (n >>> 0).toString(16).toUpperCase();
		while (s.length < 8) s = "0" + s;
		return s;
	}

	function runningish() {
		return state.phase === "running" || state.phase === "paused";
	}

	/*---------------------------------------------------------------*/
	/* Statusanzeige und Meldungen */

	function setPhase(phase, label) {
		state.phase = phase;
		state.statusLabel = label || null;
		if (!runningish() && phase !== "starting") {
			state.configDirty = false;
		}
		refreshUI();
	}

	function refreshUI() {
		if (window.A500Controls) A500Controls.refresh();
	}

	function log(msg, level) {
		if (window.A500Debug && A500Debug.addLog) A500Debug.addLog(msg, level);
	}

	function showError(text, detail) {
		state.lastError = text;
		var kind = $("alert-kind");
		if (kind) kind.textContent = "Fehler:";
		$("alert").classList.remove("alert-info");
		$("alert-text").textContent = text;
		$("alert").hidden = false;
		log("FEHLER: " + text + (detail ? " (" + detail + ")" : ""), "error");
	}

	function notify(text) {
		var kind = $("alert-kind");
		if (kind) kind.textContent = "Hinweis:";
		$("alert").classList.add("alert-info");
		$("alert-text").textContent = text;
		$("alert").hidden = false;
		log(text, "info");
	}

	function clearError() {
		state.lastError = null;
		$("alert").hidden = true;
		$("alert-text").textContent = "";
		$("alert").classList.remove("alert-info");
	}

	/*---------------------------------------------------------------*/
	/* Einstellungen fuer SAE */

	function buildConfigOptions() {
		return {
			videoId: "screen",
			audioApi: "auto",
			mouseCapture: state.settings.mouseCapture !== false,
			keyboard: state.settings.keyboard !== false,
			input: {
				port0: state.settings.input.port0,
				port1: state.settings.input.port1,
				gamepad0: state.settings.input.gamepad0,
				gamepad1: state.settings.input.gamepad1
			}
		};
	}

	function snapshotInput() {
		return JSON.stringify({
			mouseCapture: state.settings.mouseCapture !== false,
			keyboard: state.settings.keyboard !== false,
			input: state.settings.input
		});
	}

	function updateDirtyState() {
		state.configDirty = runningish() && appliedConfig !== null && appliedConfig !== snapshotInput();
	}

	/* Wird von der Eingabe-Seite aufgerufen, z. B. { mouseCapture: false } oder { input: { port1: "none" } } */
	function updateSettings(patch) {
		if (!patch) return;
		if (typeof patch.muted === "boolean") state.settings.muted = patch.muted;
		if (typeof patch.mouseCapture === "boolean") state.settings.mouseCapture = patch.mouseCapture;
		if (typeof patch.keyboard === "boolean") state.settings.keyboard = patch.keyboard;
		if (patch.input) {
			for (var k in patch.input) {
				if (Object.prototype.hasOwnProperty.call(patch.input, k))
					state.settings.input[k] = patch.input[k];
			}
		}
		updateDirtyState();
		refreshUI();
		if (window.A500Lab && A500Lab.persistSettings) A500Lab.persistSettings();
	}

	/*---------------------------------------------------------------*/
	/* Steuerung */

	function start() {
		if (!(state.phase === "stopped" || state.phase === "error")) return;
		clearError();
		setPhase("starting", "Startet …");

		try {
			emu.configure(buildConfigOptions());
		} catch (e) {
			showError("Der Emulator konnte nicht konfiguriert werden: " + (e && e.message ? e.message : e));
			setPhase("error");
			return;
		}
		appliedConfig = snapshotInput();
		state.configDirty = false;
		refreshUI();

		emu.start().then(function(err) {
			if (err !== SAEE_None) {
				showError(a500FehlerText(err));
				setPhase("error");
			}
		});
	}

	function stop() {
		if (!runningish()) return;
		setPhase("stopping", "Stoppt …");
		if (window.A500Lab && A500Lab.flushAllDrives) A500Lab.flushAllDrives();
		var err = emu.stop();
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
			setPhase("error");
		}
	}

	function reset() {
		if (state.phase !== "running") return;
		clearError();
		var err = emu.reset(false, false);
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
		} else {
			state.statusLabel = "Reset …";
			refreshUI();
		}
	}

	function restart() {
		if (runningish()) {
			state.restartPending = true;
			stop();
		} else if (state.phase === "stopped" || state.phase === "error") {
			start();
		}
	}

	function togglePause() {
		if (state.phase === "running") {
			var err = emu.pause(true);
			if (err !== SAEE_None) showError(a500FehlerText(err));
		} else if (state.phase === "paused") {
			var err2 = emu.pause(false);
			if (err2 !== SAEE_None) showError(a500FehlerText(err2));
		}
	}

	function toggleMute() {
		var m = !state.settings.muted;
		state.settings.muted = m;
		if (runningish()) {
			var err = emu.mute(m);
			if (err !== SAEE_None) {
				showError(a500FehlerText(err));
				return;
			}
			log(m ? "Ton stummgeschaltet" : "Ton eingeschaltet", "info");
		}
		refreshUI();
		if (window.A500Lab && A500Lab.persistSettings) A500Lab.persistSettings();
	}

	function toggleFullscreen() {
		if (!runningish()) return;
		var want = !state.fullscreen;
		var err = emu.screen(want);
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
			return;
		}
	}

	/*---------------------------------------------------------------*/
	/* Laufwerke */

	function readFileBytes(file, callback) {
		var reader = new FileReader();
		reader.onload = function() { callback(null, new Uint8Array(reader.result)); };
		reader.onerror = function() { callback(new Error("Die Datei konnte nicht gelesen werden.")); };
		reader.readAsArrayBuffer(file);
	}

	function validateAdf(name, bytes) {
		if (!bytes || bytes.length !== ADF_SIZE) {
			return "„" + name + "“ ist keine gültige ADF-Diskette (erwartet " + formatBytes(ADF_SIZE) +
				" Bytes, erhalten " + formatBytes(bytes ? bytes.length : 0) + ").";
		}
		return null;
	}

	function makeDisk(name, bytes) {
		return { name: name, data: bytes, size: bytes.length, crc32: crc32(bytes) };
	}

	function diskMeta(disk) {
		return formatBytes(disk.size) + " Bytes · CRC32 " + hex8(disk.crc32);
	}

	function renderDrive(unit) {
		var d = state.drives[unit];
		A500Drives.renderDisk(unit, d ? { name: d.name, meta: diskMeta(d) } : null);
	}

	/* Legt eine Diskette ein (oder wechselt sie im laufenden Betrieb). */
	function insertDisk(unit, disk, opts) {
		var err = emu.insertDisk(unit, disk);
		if (err !== SAEE_None && typeof err === "number") {
			showError(a500FehlerText(err));
			return false;
		}
		state.drives[unit] = disk;
		renderDrive(unit);
		return true;
	}

	function loadDiskFile(unit, file) {
		if (!file) return;
		clearError();
		readFileBytes(file, function(err, bytes) {
			if (err) { showError(err.message); return; }
			var name = file.name || "diskette.adf";
			var problem = validateAdf(name, bytes);
			if (problem) { showError(problem); return; }
			var disk = makeDisk(name, bytes);
			if (window.A500Lab && A500Lab.importDisk) {
				A500Lab.importDisk(unit, disk); /* Phase 3: Bibliothek + Persistenz */
				return;
			}
			if (insertDisk(unit, disk))
				log("DF" + unit + ": „" + disk.name + "“ eingelegt (" + diskMeta(disk) + ")", "info");
		});
	}

	function ejectDisk(unit) {
		if (!state.drives[unit]) return;
		var d = state.drives[unit];
		emu.ejectDisk(unit);
		state.drives[unit] = null;
		renderDrive(unit);
		A500Drives.resetLed(unit);
		log("DF" + unit + ": „" + d.name + "“ ausgeworfen", "info");
		if (window.A500Lab && A500Lab.onDiskEjected) A500Lab.onDiskEjected(unit);
		if (window.A500Lab && A500Lab.persistSettings) A500Lab.persistSettings();
	}

	/*---------------------------------------------------------------*/
	/* Emulator-Ereignisse */

	function bindEmulatorEvents() {
		emu.on("started", function() {
			state.paused = false;
			state.fullscreen = false;
			state.restartPending = false;
			setPhase("running", "Läuft");
			A500Monitor.setRunning(true);
			if (state.settings.muted) emu.mute(true);
			var via = emu.getAudioApi() === "worklet" ? "AudioWorklet" : "ScriptProcessor";
			log("Emulator gestartet – Audio über " + via +
				(emu.getAudioFallbackUsed() ? " (Worklet-Rückfall)" : ""), "ok");
		});

		emu.on("stopped", function() {
			state.paused = false;
			state.fullscreen = false;
			A500Monitor.reset();
			A500Monitor.setRunning(false);
			A500Drives.resetAll();
			setPhase("stopped", "Bereit");
			log("Emulator gestoppt", "info");
			if (state.restartPending) {
				state.restartPending = false;
				/* Erst nach dem Fehler-Hook entscheiden: bei einem fatalen Fehler nicht neu starten. */
				setTimeout(function() {
					if (state.phase === "stopped") start();
				}, 40);
			}
		});

		emu.on("reseted", function() {
			state.statusLabel = null;
			if (state.phase === "paused") {
				state.phase = "running";
				state.paused = false;
				A500Monitor.setPaused(false);
			}
			refreshUI();
			log("Reset ausgeführt", "info");
		});

		emu.on("paused", function(p) {
			state.paused = !!p;
			state.phase = p ? "paused" : "running";
			state.statusLabel = null;
			A500Monitor.setPaused(!!p);
			refreshUI();
			log(p ? "Emulation angehalten (Pause)" : "Emulation fortgesetzt", "info");
		});

		emu.on("screened", function(s) {
			state.fullscreen = !!s;
			refreshUI();
		});

		emu.on("ledPower", function(on) {
			A500Monitor.setPower(on);
		});

		emu.on("ledDf", function(unit, disabled, cylinder, side, rw) {
			if (unit === 0 || unit === 1) A500Drives.setLed(unit, disabled, cylinder, side, rw);
		});

		emu.on("ledFps", function(fps, paused) {
			A500Monitor.setFps(fps, paused);
		});

		emu.on("ledCpu", function(usage, paused) {
			A500Monitor.setCpu(usage, paused);
		});

		emu.on("diskModified", function(unit) {
			log("DF" + unit + ": Schreibzugriff auf Diskette", "info");
			if (window.A500Lab && A500Lab.onDiskModified) A500Lab.onDiskModified(unit);
		});

		emu.on("error", function(err, msg) {
			showError(a500FehlerText(err), msg || "");
			state.restartPending = false;
			setPhase("error");
		});
	}

	/*---------------------------------------------------------------*/
	/* Oeffentliche App-Schnittstelle (auch fuer UI-Module und Tests) */

	var app = {
		emu: emu,
		state: state,
		start: start,
		stop: stop,
		reset: reset,
		restart: restart,
		togglePause: togglePause,
		toggleMute: toggleMute,
		toggleFullscreen: toggleFullscreen,
		loadDiskFile: loadDiskFile,
		ejectDisk: ejectDisk,
		updateSettings: updateSettings,
		notify: notify,
		showError: showError,
		clearError: clearError,
		log: log,
		refreshUI: refreshUI,
		onTabShown: null
	};

	/*---------------------------------------------------------------*/

	function init() {
		emu = new A500Emulator();
		app.emu = emu;
		emu.init();

		A500Monitor.init();
		bindEmulatorEvents();
		A500Controls.init(app);
		A500Drives.init(app);
		A500Controls.renderSettings(state.settings);

		var info = emu.getRomInfo();
		log("A500 Lab bereit – KickSlopStart " + info.version + ", SAE " + emu.getVersion(), "ok");

		updateDirtyState();
		refreshUI();
		A500Monitor.setRunning(false);
		renderDrive(0);
		renderDrive(1);

		/* Fuer manuelle Kontrolle in der Entwicklerkonsole und automatisierte Tests. */
		window.A500Lab = app;
	}

	if (document.readyState === "loading")
		document.addEventListener("DOMContentLoaded", init);
	else
		init();
})();
