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
		phase: "stopped", /* stopped | starting | running | stopping | paused | error */
		df0: null,        /* { name, data, size, crc32 } */
		lastError: null
	};

	function $(id) { return document.getElementById(id); }

	/*---------------------------------------------------------------*/
	/* Statusanzeige und Meldungen */

	function setPhase(phase, label) {
		state.phase = phase;
		var pill = $("status-pill");
		if (pill) pill.setAttribute("data-state", phase);
		var txt = $("status-text");
		if (txt) txt.textContent = label || phaseLabel(phase);
		updateButtons();
	}

	function phaseLabel(phase) {
		switch (phase) {
			case "stopped": return "Bereit";
			case "starting": return "Startet …";
			case "running": return "Läuft";
			case "stopping": return "Stoppt …";
			case "paused": return "Pause";
			case "error": return "Fehler";
		}
		return phase;
	}

	function updateButtons() {
		var running = (state.phase === "running" || state.phase === "paused");
		var busy = (state.phase === "starting" || state.phase === "stopping");
		$("btn-start").disabled = running || busy;
		$("btn-stop").disabled = !running || busy;
		$("btn-reset").disabled = !running || busy;
	}

	function showError(text) {
		state.lastError = text;
		$("alert-text").textContent = text;
		$("alert").hidden = false;
	}

	function clearError() {
		state.lastError = null;
		$("alert").hidden = true;
		$("alert-text").textContent = "";
	}

	/*---------------------------------------------------------------*/
	/* Dateien lesen und pruefen */

	function readFileBytes(file, callback) {
		var reader = new FileReader();
		reader.onload = function() { callback(null, new Uint8Array(reader.result)); };
		reader.onerror = function() { callback(new Error("Datei konnte nicht gelesen werden.")); };
		reader.readAsArrayBuffer(file);
	}

	/* Erwartet eine unkomprimierte 3,5"-DD-ADF (901.120 Bytes). */
	function makeDiskRecord(name, bytes) {
		if (!bytes || bytes.length !== ADF_SIZE) {
			return { error: "„" + name + "“ ist keine gültige ADF-Diskette (erwartet 901.120 Bytes, erhalten " + (bytes ? bytes.length : 0) + ")." };
		}
		return { disk: { name: name, data: bytes, size: bytes.length, crc32: crc32(bytes) } };
	}

	function loadDf0File(file) {
		if (!file) return;
		clearError();
		readFileBytes(file, function(err, bytes) {
			if (err) { showError(err.message); return; }
			var res = makeDiskRecord(file.name, bytes);
			if (res.error) { showError(res.error); resetFileInput(); return; }
			state.df0 = res.disk;
			var e = emu.insertDisk(0, res.disk);
			if (e !== SAEE_None && e !== undefined) { showError(a500FehlerText(e)); return; }
			updateDriveUI();
			if (state.phase === "running" || state.phase === "paused")
				setPhase(state.phase, state.phase === "paused" ? "Pause" : "Läuft");
		});
	}

	function resetFileInput() {
		var input = $("df0-file");
		if (input) input.value = "";
	}

	function updateDriveUI() {
		var nameEl = $("df0-name");
		if (state.df0) {
			nameEl.textContent = state.df0.name;
			nameEl.classList.remove("empty");
		} else {
			nameEl.textContent = "Keine Diskette eingelegt";
			nameEl.classList.add("empty");
		}
	}

	function updateAudioInfo() {
		var el = $("audio-info");
		if (!el) return;
		if (state.phase === "running" || state.phase === "paused") {
			var via = emu.getAudioApi() === "worklet" ? "AudioWorklet" : "ScriptProcessor";
			el.textContent = "an (" + via + ")";
		} else {
			el.textContent = "–";
		}
	}

	/*---------------------------------------------------------------*/
	/* Steuerung */

	function start() {
		if (state.phase === "starting" || state.phase === "running" || state.phase === "paused") return;
		clearError();
		setPhase("starting");
		try {
			emu.configure({
				videoId: "screen",
				audioApi: "auto",
				mouseCapture: true
			});
		} catch (e) {
			showError("Der Emulator konnte nicht konfiguriert werden: " + e.message);
			setPhase("error");
			return;
		}
		emu.start().then(function(err) {
			if (err !== SAEE_None) {
				showError(a500FehlerText(err));
				setPhase("error");
			}
		});
	}

	function stop() {
		if (state.phase !== "running" && state.phase !== "paused") return;
		setPhase("stopping");
		var err = emu.stop();
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
			setPhase("error");
		}
	}

	function reset() {
		if (state.phase !== "running" && state.phase !== "paused") return;
		clearError();
		var err = emu.reset(false, false);
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
		} else {
			setPhase("running", "Reset …");
		}
	}

	/*---------------------------------------------------------------*/
	/* Verdrahtung */

	function bindEmulatorEvents() {
		emu.on("started", function() {
			setPhase("running", "Läuft");
			$("screen-idle").hidden = true;
			updateAudioInfo();
		});

		emu.on("stopped", function() {
			$("led-power").classList.remove("on");
			$("screen-idle").hidden = false;
			updateAudioInfo();
			setPhase("stopped", "Bereit");
		});

		emu.on("reseted", function() {
			setPhase("running", "Läuft");
		});

		emu.on("paused", function(p) {
			setPhase(p ? "paused" : "running");
		});

		emu.on("ledPower", function(on) {
			$("led-power").classList.toggle("on", !!on);
		});

		emu.on("error", function(err, msg) {
			showError(a500FehlerText(err) + (msg ? " (" + msg + ")" : ""));
			setPhase("error");
		});
	}

	function bindDom() {
		$("btn-start").addEventListener("click", start);
		$("btn-stop").addEventListener("click", stop);
		$("btn-reset").addEventListener("click", reset);
		$("alert-close").addEventListener("click", clearError);
		$("df0-file").addEventListener("change", function(e) {
			loadDf0File(e.target.files && e.target.files[0]);
		});
	}

	function init() {
		emu = new A500Emulator();
		emu.init();
		bindEmulatorEvents();
		bindDom();

		var info = emu.getRomInfo();
		$("rom-info").textContent = "KickSlopStart " + info.version;
		$("rom-info").title = "SHA-256: " + info.sha256;

		updateDriveUI();
		updateAudioInfo();
		setPhase("stopped", "Bereit");

		/* Fuer manuelle Kontrolle in der Entwicklerkonsole und automatisierte Tests. */
		window.A500Lab = {
			emu: emu,
			state: state,
			start: start,
			stop: stop,
			reset: reset
		};
	}

	if (document.readyState === "loading")
		document.addEventListener("DOMContentLoaded", init);
	else
		init();
})();
