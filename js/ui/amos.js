/*-------------------------------------------------------------------------
| A500 Lab - Oberflaeche fuer die mitgelieferte AMOS-Professional-Diskette
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Karte "AMOS Professional 2.0" im Reiter "Laufwerke": legt die eingebettete
| ADF (js/disk-amospro.js, erzeugt mit tools/build-amos-adf.py) in DF0 ein
| und startet den Emulator damit. Die Logik liegt in js/app.js
| (app.insertBundledAmos).
--------------------------------------------------------------------------*/

var A500Amos = (function() {
	"use strict";

	var app = null;
	var els = {};
	var busy = false;

	function $(id) { return document.getElementById(id); }

	function setResult(kind, text) {
		if (!els.result) return;
		els.result.className = "gw-result" + (kind ? " status-" + kind : "");
		els.result.textContent = text || "";
	}

	function render() {
		if (els.start) els.start.disabled = busy;
		if (els.insert) els.insert.disabled = busy;
		if (els.turbo) els.turbo.disabled = busy;
	}

	async function insert(start) {
		if (busy || !app || !app.insertBundledAmos) return;
		busy = true;
		render();
		setResult("", "");
		var turbo = !els.turbo || els.turbo.checked;
		try {
			var res = await app.insertBundledAmos({ start: start, turbo: turbo });
			if (!res || !res.ok) {
				setResult("warn", (res && res.message) || "Die AMOS-Diskette konnte nicht eingelegt werden.");
				if (res && res.message && app.notify) app.notify(res.message);
			} else if (start) {
				setResult("ok", "AMOS-Diskette in DF0 eingelegt – der Emulator wird gestartet" +
					(turbo ? " (Turbo-Diskette)" : "") + ". Der Start lädt von Diskette und dauert einen Moment …");
				if (app.log) app.log("AMOS Professional 2.0: Diskette in DF0 eingelegt, Emulator startet neu" + (turbo ? " (Turbo-Diskette)" : ""), "info");
			} else {
				setResult("ok", "AMOS-Diskette in DF0 eingelegt. Mit „Start“ (oben rechts) booten.");
				if (app.log) app.log("AMOS Professional 2.0: Diskette in DF0 eingelegt", "info");
			}
		} catch (e) {
			var msg = (e && e.message) || String(e);
			setResult("err", msg);
			if (app.showError) app.showError("AMOS: " + msg);
		} finally {
			busy = false;
			render();
		}
	}

	function init(a) {
		app = a;
		els = {
			card: $("amos-card"),
			start: $("amos-start"),
			insert: $("amos-insert"),
			turbo: $("amos-turbo"),
			result: $("amos-result")
		};
		if (!els.card) return;
		if (els.start) els.start.addEventListener("click", function() { insert(true); });
		if (els.insert) els.insert.addEventListener("click", function() { insert(false); });
		render();
	}

	return {
		init: init
	};
})();
