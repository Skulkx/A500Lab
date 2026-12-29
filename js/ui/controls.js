/*-------------------------------------------------------------------------
| A500 Lab - Steuerung: Transportknoepfe, Schnellsteuerung, Eingabeeinstellungen
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
-------------------------------------------------------------------------*/

var A500Controls = (function() {
	"use strict";

	var app = null;
	var els = {};

	function $(id) { return document.getElementById(id); }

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

	function init(a) {
		app = a;
		els.pill = $("status-pill");
		els.statusText = $("status-text");
		els.start = $("btn-start");
		els.stop = $("btn-stop");
		els.reset = $("btn-reset");
		els.pause = $("btn-pause");
		els.mute = $("btn-mute");
		els.fullscreen = $("btn-fullscreen");
		els.alertClose = $("alert-close");
		els.restart = $("btn-restart");
		els.restartNote = $("input-restart-note");
		els.restartHint = $("restart-hint");
		els.restartQuick = $("btn-restart-quick");
		els.gamepadStatus = $("gamepad-status");

		els.inputs = {
			mouseCapture: $("in-mouse-capture"),
			keyboard: $("in-keyboard"),
			port0: $("in-port0"),
			port1: $("in-port1"),
			gamepad0: $("in-gamepad0"),
			gamepad1: $("in-gamepad1"),
			gamepad0Row: $("gamepad0-row"),
			gamepad1Row: $("gamepad1-row")
		};

		els.start.addEventListener("click", function() { app.start(); });
		els.stop.addEventListener("click", function() { app.stop(); });
		els.reset.addEventListener("click", function() { app.reset(); });
		els.alertClose.addEventListener("click", function() { app.clearError(); });
		els.pause.addEventListener("click", function() { app.togglePause(); });
		els.mute.addEventListener("click", function() { app.toggleMute(); });
		els.fullscreen.addEventListener("click", function() { app.toggleFullscreen(); });
		els.restart.addEventListener("click", function() { app.restart(); });
		if (els.restartQuick) els.restartQuick.addEventListener("click", function() { app.restart(); });

		els.inputs.mouseCapture.addEventListener("change", function() {
			app.updateSettings({ mouseCapture: els.inputs.mouseCapture.checked });
		});
		els.inputs.keyboard.addEventListener("change", function() {
			app.updateSettings({ keyboard: els.inputs.keyboard.checked });
		});
		els.inputs.port0.addEventListener("change", function() {
			app.updateSettings({ input: { port0: els.inputs.port0.value } });
		});
		els.inputs.port1.addEventListener("change", function() {
			app.updateSettings({ input: { port1: els.inputs.port1.value } });
		});
		els.inputs.gamepad0.addEventListener("change", function() {
			app.updateSettings({ input: { gamepad0: parseInt(els.inputs.gamepad0.value, 10) || 0 } });
		});
		els.inputs.gamepad1.addEventListener("change", function() {
			app.updateSettings({ input: { gamepad1: parseInt(els.inputs.gamepad1.value, 10) || 0 } });
		});

		/* Tabs */
		els.tabs = Array.prototype.slice.call(document.querySelectorAll(".tab"));
		els.tabs.forEach(function(tab) {
			tab.addEventListener("click", function() {
				showTab(tab.getAttribute("data-tab"));
			});
		});

		window.addEventListener("gamepadconnected", function(ev) {
			var pad = ev && ev.gamepad;
			if (app) app.log("Joystick erkannt: " + (pad && pad.id ? pad.id : "Gerät") + (pad && typeof pad.index === "number" ? " (Index " + pad.index + ")" : ""), "info");
			gamepadSig = "";
			refreshGamepads(true);
		});
		window.addEventListener("gamepaddisconnected", function(ev) {
			var pad = ev && ev.gamepad;
			if (app) app.log("Joystick getrennt" + (pad && pad.id ? ": " + pad.id : ""), "info");
			gamepadSig = "";
			refreshGamepads(true);
		});
		/* Gamepads melden sich nur ueber Events; zusaetzlich regelmaessig pruefen,
		   falls ein Browser Verbindungsaenderungen erst spaeter in getGamepads() zeigt. */
		setInterval(function() { refreshGamepads(false); }, 1500);

		/* Monitor: Gehaeuse-Look und Vollbildrahmen */
		els.monitor = {
			details: $("crt-details"),
			close: $("monitor-close"),
			radios: Array.prototype.slice.call(document.querySelectorAll('input[name="monitor-look"]')),
			fullscreenCase: $("monitor-fs-case")
		};
		if (els.monitor.close) {
			els.monitor.close.addEventListener("click", function() {
				if (els.monitor.details) els.monitor.details.open = false;
				var summary = els.monitor.details && els.monitor.details.querySelector("summary");
				if (summary) summary.focus();
			});
		}
		els.monitor.radios.forEach(function(radio) {
			radio.addEventListener("change", function() {
				if (radio.checked) app.updateSettings({ monitor: { look: radio.value } });
			});
		});
		if (els.monitor.fullscreenCase) {
			els.monitor.fullscreenCase.addEventListener("change", function() {
				app.updateSettings({ monitor: { fullscreenCase: els.monitor.fullscreenCase.checked } });
			});
		}

		/* CRT-Effekte */
		els.crt = {
			enabled: $("crt-enabled"),
			scanlines: $("crt-scanlines"),
			glow: $("crt-glow"),
			vignette: $("crt-vignette"),
			flicker: $("crt-flicker")
		};
		if (els.crt.enabled) {
			els.crt.enabled.addEventListener("change", function() {
				app.updateSettings({ crt: { enabled: els.crt.enabled.checked } });
			});
			["scanlines", "glow", "vignette", "flicker"].forEach(function(k) {
				if (!els.crt[k]) return;
				els.crt[k].addEventListener("change", function() {
					var patch = {};
					patch[k] = els.crt[k].checked;
					app.updateSettings({ crt: patch });
				});
			});
		}

		/* Laufwerksgeraeusche */
		els.sound = {
			enabled: $("soundfx-enabled"),
			volume: $("soundfx-volume"),
			volumeLabel: $("soundfx-volume-label")
		};
		if (els.sound.enabled) {
			els.sound.enabled.addEventListener("change", function() {
				app.updateSettings({ soundFx: { enabled: els.sound.enabled.checked } });
			});
			if (els.sound.volume) {
				els.sound.volume.addEventListener("input", function() {
					app.updateSettings({ soundFx: { volume: parseInt(els.sound.volume.value, 10) || 0 } });
				});
			}
		}
	}

	function showTab(name) {
		els.tabs.forEach(function(tab) {
			var on = tab.getAttribute("data-tab") === name;
			tab.classList.toggle("is-active", on);
			tab.setAttribute("aria-selected", on ? "true" : "false");
		});
		for (var i = 0; i < els.tabs.length; i++) {
			var tab = els.tabs[i];
			var panel = document.getElementById("panel-" + tab.getAttribute("data-tab"));
			if (panel) panel.hidden = tab.getAttribute("data-tab") !== name;
		}
		if (name === "input") refreshGamepads(true);
		if (app && app.onTabShown) app.onTabShown(name);
	}

	/* Joystick-/Gamepad-Liste der Gamepad-API. Erkennt beliebig viele Geraete
	   (Indizes 0..n; mindestens vier Steckplaetze), zeigt verbundene Geraete mit
	   Namen an und laesst fuer Port 1 und Port 2 je ein Geraet auswaehlen. */
	var gamepadSig = null;

	function refreshGamepads(force) {
		if (!app) return;
		var pads = [];
		try {
			if (navigator.getGamepads) pads = navigator.getGamepads() || [];
		} catch (e) { pads = []; }

		var count = Math.max(4, pads.length || 0);
		[0, 1].forEach(function(n) {
			var cur = parseInt(app.state.settings.input["gamepad" + n], 10) || 0;
			if (cur + 1 > count) count = cur + 1;
		});

		var list = [];
		var sig = [];
		for (var i = 0; i < count; i++) {
			var pad = pads[i];
			var on = !!(pad && pad.connected);
			list.push({ index: i, connected: on, id: on ? String(pad.id || "Joystick") : "" });
			sig.push(i + ":" + (on ? String(pad.id || "?") : "-"));
		}
		var signature = sig.join("|");
		if (!force && signature === gamepadSig) return;
		gamepadSig = signature;

		[0, 1].forEach(function(n) {
			var sel = n === 0 ? els.inputs.gamepad0 : els.inputs.gamepad1;
			if (!sel) return;
			var cur = parseInt(app.state.settings.input["gamepad" + n], 10) || 0;
			while (sel.firstChild) sel.removeChild(sel.firstChild);
			list.forEach(function(item) {
				var opt = document.createElement("option");
				opt.value = String(item.index);
				opt.textContent = "Joystick " + (item.index + 1) + (item.connected ? ": " + item.id : " (nicht verbunden)");
				sel.appendChild(opt);
			});
			sel.value = String(cur);
			if (sel.value !== String(cur)) sel.value = "0";
		});

		if (els.gamepadStatus) {
			var found = list.filter(function(x) { return x.connected; });
			if (!found.length) {
				els.gamepadStatus.textContent = "Keine Joysticks erkannt – Gamepad/Joystick anschließen und eine Taste drücken. Alternativ Tastatur-Joystick an einem Port wählen.";
				els.gamepadStatus.className = "gamepad-status";
			} else {
				els.gamepadStatus.textContent = "Erkannt: " + found.map(function(x) {
					return "Joystick " + (x.index + 1) + " – " + x.id;
				}).join(" · ");
				els.gamepadStatus.className = "gamepad-status has-pads";
			}
		}
	}

	/* Formular auf die aktuellen Einstellungen setzen. */
	function renderSettings(settings) {
		els.inputs.mouseCapture.checked = settings.mouseCapture !== false;
		els.inputs.keyboard.checked = settings.keyboard !== false;
		els.inputs.port0.value = settings.input.port0;
		els.inputs.port1.value = settings.input.port1;
		if (els.inputs.port0.selectedIndex < 0) els.inputs.port0.value = "mouse";
		if (els.inputs.port1.selectedIndex < 0) els.inputs.port1.value = "joyemu-arrows";
		refreshGamepads(true);
		refresh();
	}

	/* Statusleiste, Knoepfe und Hinweise aktualisieren. */
	function refresh() {
		if (!app) return;
		var s = app.state;
		var phase = s.phase;

		if (els.pill) els.pill.setAttribute("data-state", phase);
		if (els.statusText) els.statusText.textContent = s.statusLabel || phaseLabel(phase);

		var runningish = (phase === "running" || phase === "paused");
		els.start.disabled = !(phase === "stopped" || phase === "error");
		els.stop.disabled = !runningish;
		els.reset.disabled = phase !== "running";

		els.pause.disabled = !runningish;
		if (phase === "paused") {
			els.pause.textContent = "▶ Weiter";
			els.pause.classList.add("is-active");
		} else {
			els.pause.textContent = "⏸ Pause";
			els.pause.classList.remove("is-active");
		}

		els.fullscreen.disabled = !runningish;
		els.fullscreen.textContent = s.fullscreen ? "⛶ Fenster" : "⛶ Vollbild";
		els.fullscreen.classList.toggle("is-active", !!s.fullscreen);

		var muted = !!s.settings.muted;
		els.mute.textContent = muted ? "♪ Ton: stumm" : "♪ Ton: an";
		els.mute.setAttribute("aria-pressed", muted ? "true" : "false");
		els.mute.classList.toggle("is-active", muted);
		els.mute.title = muted ? "Ton ist stummgeschaltet – klicken zum Einschalten" : "Ton ist an – klicken zum Stummschalten";

		if (els.restartNote) els.restartNote.hidden = !s.configDirty;
		if (els.restartHint) els.restartHint.hidden = !s.configDirty;

		var inp = s.settings.input;
		if (els.inputs.gamepad0Row) els.inputs.gamepad0Row.hidden = inp.port0 !== "joy";
		if (els.inputs.gamepad1Row) els.inputs.gamepad1Row.hidden = inp.port1 !== "joy";

		/* Monitor: gewaehlten Look und Vollbild-Option abgleichen */
		if (els.monitor) {
			var mon = s.settings.monitor || {};
			els.monitor.radios.forEach(function(radio) {
				radio.checked = radio.value === (mon.look || "standard");
			});
			if (els.monitor.fullscreenCase) els.monitor.fullscreenCase.checked = !!mon.fullscreenCase;
		}

		/* CRT-Effekte: Kontrollkästchen mit dem Zustand abgleichen */
		if (els.crt && els.crt.enabled) {
			var crt = s.settings.crt || {};
			var master = crt.enabled !== false;
			els.crt.enabled.checked = master;
			["scanlines", "glow", "vignette", "flicker"].forEach(function(k) {
				if (!els.crt[k]) return;
				els.crt[k].checked = crt[k] !== false;
				els.crt[k].disabled = !master;
			});
		}

		/* Laufwerksgeraeusche: Kontrollkästchen und Lautstärke abgleichen */
		if (els.sound && els.sound.enabled) {
			var sfx = s.settings.soundFx || {};
			var sfxOn = sfx.enabled !== false;
			var vol = (typeof sfx.volume === "number") ? sfx.volume : 60;
			els.sound.enabled.checked = sfxOn;
			if (els.sound.volume) {
				els.sound.volume.value = String(vol);
				els.sound.volume.disabled = !sfxOn;
			}
			if (els.sound.volumeLabel) els.sound.volumeLabel.textContent = vol + " %";
		}
	}

	return {
		init: init,
		showTab: showTab,
		refresh: refresh,
		renderSettings: renderSettings,
		refreshGamepads: refreshGamepads
	};
})();
