/*-------------------------------------------------------------------------
| A500 Lab - Serielle Konsole, Host-COM-Bruecke und Ereignisprotokoll
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Serielle Ausgabe: SAE ruft cfg.hook.serial.put(charCode) auf, wenn das
| emulierte serial.device ein Byte sendet. Die Bytes werden hier als Text
| gesammelt und in der Konsole angezeigt. Umgekehrt landen Eingaben ueber
| emu.serialSend() in der Warteschlange fuer cfg.hook.serial.get().
| Zusaetzlich kann die A500SerialBridge (js/serial-bridge.js) die Bytes an
| einen echten seriellen Host-Port weiterleiten (Web-Serial-API).
-------------------------------------------------------------------------*/

var A500Debug = (function() {
	"use strict";

	var MAX_SERIAL = 20000;
	var MAX_LOG = 200;

	var app = null;
	var els = {};

	var serialText = "";
	var serialBytes = 0;
	var serialTxBytes = 0;
	var serialTimer = null;
	var lastWasCR = false;
	var logCount = 0;

	function $(id) { return document.getElementById(id); }

	function formatBytes(n) {
		return Number(n).toLocaleString("de-DE");
	}

	function init(a) {
		app = a;
		els.output = $("serial-output");
		els.count = $("serial-count");
		els.txCount = $("serial-tx-count");
		els.clear = $("serial-clear");
		els.autoscroll = $("serial-autoscroll");
		els.input = $("serial-input");
		els.eol = $("serial-eol");
		els.send = $("serial-send");
		els.log = $("event-log");
		els.logClear = $("log-clear");
		els.logCount = $("log-count");

		els.bridgeBaud = $("bridge-baud");
		els.bridgeConnect = $("bridge-connect");
		els.bridgeDisconnect = $("bridge-disconnect");
		els.bridgeStatus = $("bridge-status");
		els.bridgeHint = $("bridge-hint");

		if (els.clear) els.clear.addEventListener("click", clearSerial);
		if (els.send) els.send.addEventListener("click", sendSerial);
		if (els.input) {
			els.input.addEventListener("keydown", function(ev) {
				if (ev.key === "Enter") {
					ev.preventDefault();
					sendSerial();
				}
			});
		}
		if (els.logClear) els.logClear.addEventListener("click", clearLog);

		if (window.A500SerialBridge && els.bridgeConnect) {
			A500SerialBridge.onChange(renderBridge);
			els.bridgeConnect.addEventListener("click", function() {
				var baud = parseInt(els.bridgeBaud.value, 10) || 115200;
				A500SerialBridge.connect(baud).then(function(ok) {
					if (ok) {
						var st = A500SerialBridge.getState();
						addLog("Host-COM-Port verbunden: " + st.name + " (" + st.baudRate + " Baud, 8N1)", "ok");
					}
				}).catch(function(err) {
					addLog("Host-COM-Port: " + ((err && err.message) || err), "error");
					renderBridge(A500SerialBridge.getState());
				});
			});
			els.bridgeDisconnect.addEventListener("click", function() {
				A500SerialBridge.disconnect().then(function() {
					addLog("Host-COM-Port getrennt", "info");
				});
			});
			renderBridge(A500SerialBridge.getState());
		}

		renderSerial();
		updateLogCount();
	}

	/*--------------------------------------------------------------- Serielle Ausgabe (Amiga -> Konsole) */

	/* Bytes werden gebuendelt (30 ms) in das DOM geschrieben. Ein Timer statt
	   requestAnimationFrame: funktioniert auch in Headless-Browsern zuverlaessig. */
	function scheduleRender() {
		if (serialTimer !== null) return;
		serialTimer = setTimeout(function() {
			serialTimer = null;
			renderSerial();
		}, 30);
	}

	function renderSerial() {
		if (!els.output) return;
		els.output.textContent = serialText;
		if (els.count) els.count.textContent = formatBytes(serialBytes) + (serialBytes === 1 ? " Byte" : " Bytes");
		if (els.txCount) els.txCount.textContent = formatBytes(serialTxBytes) + " gesendet";
		if (els.autoscroll && els.autoscroll.checked)
			els.output.scrollTop = els.output.scrollHeight;
	}

	/* Wird von der Emulatorschicht fuer jedes Byte aus cfg.hook.serial.put gerufen.
	   Zeilenenden: CR, LF und CRLF werden als ein "\n" dargestellt. */
	function serialByte(code) {
		code = code & 0xff;
		serialBytes++;
		if (code === 13) {
			serialText += "\n";
			lastWasCR = true;
		} else if (code === 10) {
			if (lastWasCR) lastWasCR = false; /* CRLF: LF schliesst nur das CR ab */
			else serialText += "\n";
		} else if (code === 8) {
			lastWasCR = false;
			if (serialText.length) serialText = serialText.slice(0, -1);
		} else if (code === 9) {
			lastWasCR = false;
			serialText += "  ";
		} else if (code >= 32 && code < 127) {
			lastWasCR = false;
			serialText += String.fromCharCode(code);
		} else {
			lastWasCR = false;
			serialText += "·";
		}
		if (serialText.length > MAX_SERIAL)
			serialText = serialText.slice(serialText.length - MAX_SERIAL);
		scheduleRender();
	}

	function clearSerial() {
		serialText = "";
		serialBytes = 0;
		serialTxBytes = 0;
		lastWasCR = false;
		renderSerial();
	}

	/*--------------------------------------------------------------- Senden (Konsole -> Amiga) */

	function eolSuffix() {
		var v = els.eol ? els.eol.value : "lf";
		switch (v) {
			case "cr": return "\r";
			case "crlf": return "\r\n";
			case "none": return "";
			case "lf":
			default: return "\n";
		}
	}

	function eolLabel() {
		var v = els.eol ? els.eol.value : "lf";
		switch (v) {
			case "cr": return "CR";
			case "crlf": return "CR+LF";
			case "none": return "ohne Zeilenende";
			case "lf":
			default: return "LF";
		}
	}

	function sendSerial() {
		if (!els.input || !app || !app.emu) return;
		var text = els.input.value;
		if (!text.length) return;
		var payload = text + eolSuffix();
		app.emu.serialSend(payload);
		serialTxBytes += payload.length;
		renderSerial();
		addLog("Seriell gesendet: „" + text + "“ (" + payload.length + " Bytes, " + eolLabel() + ")", "info");
		els.input.value = "";
		els.input.focus();
	}

	/*--------------------------------------------------------------- Host-COM-Port */

	function renderBridge(state) {
		if (!state || !els.bridgeStatus) return;
		els.bridgeConnect.disabled = !state.supported || state.connected || state.opening;
		els.bridgeDisconnect.disabled = !state.connected && !state.opening;
		if (els.bridgeBaud) els.bridgeBaud.disabled = state.connected || state.opening;
		if (els.bridgeConnect) els.bridgeConnect.textContent = state.opening ? "Port-Auswahl …" : "Host-COM-Port verbinden …";

		var text, cls = "bridge-status";
		if (state.opening) {
			text = "Port-Auswahl geöffnet – bitte serielles Gerät im Browser auswählen …";
		} else if (state.connected) {
			text = "Verbunden: " + state.name + " · " + state.baudRate + " Baud · Host→Amiga " +
				formatBytes(state.rx) + " B · Amiga→Host " + formatBytes(state.tx) + " B";
			cls += " is-connected";
		} else if (state.lastError) {
			text = "Fehler: " + state.lastError;
			cls += " is-error";
		} else {
			text = "Nicht verbunden";
		}
		els.bridgeStatus.textContent = text;
		els.bridgeStatus.className = cls;

		if (els.bridgeHint) {
			els.bridgeHint.textContent = state.supported
				? "Web-Serial ist verfügbar (8N1). Beim Verbinden fragt der Browser nach einem seriellen Gerät; die Baudrate muss zur Gegenstelle passen. Der Amiga sendet und empfängt unabhängig von der hier eingestellten Baudrate."
				: "Die Web-Serial-API ist hier nicht verfügbar – sie steht nur Chromium-basierten Browsern (Chrome/Edge) in einem sicheren Kontext zur Verfügung (z. B. über http://127.0.0.1 oder https). Die serielle Konsole oben funktioniert weiterhin.";
		}
	}

	/*--------------------------------------------------------------- Ereignisprotokoll */

	function nowTime() {
		try {
			return new Date().toLocaleTimeString("de-DE", { hour12: false });
		} catch (e) {
			return "";
		}
	}

	function updateLogCount() {
		if (els.logCount) els.logCount.textContent = logCount + (logCount === 1 ? " Eintrag" : " Einträge");
	}

	function addLog(msg, level) {
		level = level || "info";
		if (!els.log) {
			logCount++;
			return;
		}
		var li = document.createElement("li");
		li.className = "log-entry log-" + level;
		var time = document.createElement("span");
		time.className = "log-time";
		time.textContent = nowTime();
		var text = document.createElement("span");
		text.className = "log-msg";
		text.textContent = String(msg);
		li.appendChild(time);
		li.appendChild(text);
		els.log.appendChild(li);
		logCount++;
		while (els.log.childNodes.length > MAX_LOG) {
			els.log.removeChild(els.log.firstChild);
			logCount--;
		}
		updateLogCount();
		els.log.scrollTop = els.log.scrollHeight;
	}

	function clearLog() {
		if (els.log) {
			while (els.log.firstChild) els.log.removeChild(els.log.firstChild);
		}
		logCount = 0;
		updateLogCount();
	}

	return {
		init: init,
		serialByte: serialByte,
		clearSerial: clearSerial,
		addLog: addLog,
		clearLog: clearLog,
		getSerialText: function() { return serialText; },
		getSerialBytes: function() { return serialBytes; },
		getSerialTxBytes: function() { return serialTxBytes; },
		getLogCount: function() { return logCount; }
	};
})();
