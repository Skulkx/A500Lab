/*-------------------------------------------------------------------------
| A500 Lab - Serielle Konsole und Ereignisprotokoll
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
-------------------------------------------------------------------------*/

var A500Debug = (function() {
	"use strict";

	var MAX_SERIAL = 20000;
	var MAX_LOG = 200;

	var app = null;
	var els = {};

	var serialText = "";
	var serialBytes = 0;
	var serialTimer = null;
	var logCount = 0;

	function $(id) { return document.getElementById(id); }

	function formatBytes(n) {
		return Number(n).toLocaleString("de-DE");
	}

	function init(a) {
		app = a;
		els.output = $("serial-output");
		els.count = $("serial-count");
		els.clear = $("serial-clear");
		els.autoscroll = $("serial-autoscroll");
		els.input = $("serial-input");
		els.send = $("serial-send");
		els.log = $("event-log");
		els.logClear = $("log-clear");
		els.logCount = $("log-count");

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
		renderSerial();
		updateLogCount();
	}

	/*--------------------------------------------------------------- Serielle Ausgabe */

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
		if (els.autoscroll && els.autoscroll.checked)
			els.output.scrollTop = els.output.scrollHeight;
	}

	/* Wird von der Emulatorschicht fuer jedes Byte aus cfg.hook.serial.put gerufen. */
	function serialByte(code) {
		code = code & 0xff;
		serialBytes++;
		if (code === 13) {
			/* Carriage Return ignorieren (Amiga-Zeilen enden oft mit CR LF) */
		} else if (code === 10) {
			serialText += "\n";
		} else if (code === 8) {
			if (serialText.length) serialText = serialText.slice(0, -1);
		} else if (code === 9) {
			serialText += "  ";
		} else if (code >= 32 && code < 127) {
			serialText += String.fromCharCode(code);
		} else {
			serialText += "·";
		}
		if (serialText.length > MAX_SERIAL)
			serialText = serialText.slice(serialText.length - MAX_SERIAL);
		scheduleRender();
	}

	function clearSerial() {
		serialText = "";
		serialBytes = 0;
		renderSerial();
	}

	function sendSerial() {
		if (!els.input || !app || !app.emu) return;
		var text = els.input.value;
		if (!text.length) return;
		app.emu.serialSend(text + "\n");
		addLog("Seriell gesendet: „" + text + "“ (" + (text.length + 1) + " Bytes)", "info");
		els.input.value = "";
		els.input.focus();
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
		getLogCount: function() { return logCount; }
	};
})();
