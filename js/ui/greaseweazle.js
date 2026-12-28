/*-------------------------------------------------------------------------
| A500 Lab - Oberflaeche fuer das eigene Laufwerk (Greaseweazle)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Steuert die Karte "Eigenes Laufwerk" im Reiter "Laufwerke":
|   - Verbinden/Trennen ueber A500Greaseweazle (Web Serial)
|   - Diskette einlesen -> ADF in Bibliothek und gewaehltes Laufwerk (DF0/DF1)
|   - ADF aus DF0/DF1 auf eine echte Diskette schreiben (mit Rueckpruefung)
| Die eigentliche Protokoll- und Codec-Logik liegt in js/greaseweazle.js.
--------------------------------------------------------------------------*/

var A500GreaseUI = (function() {
	"use strict";

	var app = null;
	var els = {};
	var connecting = false;
	var lastResult = null; /* { kind: "ok"|"warn"|"err", text: "" } */

	function $(id) { return document.getElementById(id); }

	function two(n) { return (n < 10 ? "0" : "") + n; }

	function timestampName() {
		var d = new Date();
		return "greaseweazle-" + d.getFullYear() + two(d.getMonth() + 1) + two(d.getDate()) + "-" + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + ".adf";
	}

	function unitSelection() {
		var v = els.unit ? parseInt(els.unit.value, 10) : 0;
		return v === 1 ? 1 : 0;
	}

	function driveLabel(choice) {
		var d = window.A500Greaseweazle && A500Greaseweazle.getState().drives[choice];
		return d ? d.label : choice;
	}

	function sourceDisk(unit) {
		return (app && app.state && app.state.drives) ? app.state.drives[unit] : null;
	}

	function setResult(kind, text) {
		lastResult = text ? { kind: kind, text: text } : null;
		if (!els.result) return;
		els.result.textContent = lastResult ? lastResult.text : "";
		els.result.className = "gw-result" + (kind ? " status-" + kind : "");
	}

	/*--------------------------------------------------------------- Darstellung */

	function render(st) {
		if (!els.card) return;
		if (!st) st = A500Greaseweazle.getState();
		var bus = !!st.busy || connecting;
		var unit = unitSelection();
		var disk = sourceDisk(unit);

		if (!st.supported && !st.connected) {
			els.status.textContent = "Web Serial nicht verfügbar – bitte Chrome oder Edge verwenden (file://, http://127.0.0.1 oder https).";
			els.status.className = "gw-status is-error";
		} else if (st.connected && st.info) {
			var info = st.info;
			els.status.textContent = "Verbunden: Greaseweazle " + info.firmware + " · " + info.sampleMhz + " MHz · " +
				driveLabel(st.choice) + " · " + st.portLabel;
			els.status.className = "gw-status is-connected";
		} else {
			els.status.textContent = connecting ? "Warte auf Geräteauswahl …" : (st.lastError || "Nicht verbunden");
			els.status.className = "gw-status" + (st.lastError && !connecting ? " is-error" : "");
		}
		if (els.led) els.led.classList.toggle("on", !!st.connected);

		if (els.connect) els.connect.disabled = !st.supported || st.connected || bus;
		if (els.disconnect) els.disconnect.disabled = !st.connected || bus;
		if (els.drive) els.drive.disabled = !!st.busy || connecting;
		if (els.drive && st.choice && els.drive.value !== st.choice && !st.busy) els.drive.value = st.choice;
		if (els.unit) els.unit.disabled = !!st.busy || connecting;
		if (els.read) els.read.disabled = !st.connected || bus;
		if (els.write) {
			els.write.disabled = !st.connected || bus || !disk;
			els.write.title = disk
				? ("Inhalt von „" + disk.name + "“ im gewählten Laufwerk auf die echte Diskette schreiben (überschreibt sie)")
				: "Keine Diskette im gewählten Emulator-Laufwerk – bitte zuerst eine ADF einlegen";
		}
		if (els.cancel) els.cancel.disabled = !st.busy;
		if (els.verify) els.verify.disabled = !!st.busy;

		var prog = st.progress || {};
		if (els.progress) els.progress.hidden = !prog.active;
		if (prog.active) {
			if (els.progressFill) els.progressFill.style.width = Math.round((prog.fraction || 0) * 100) + "%";
			if (els.progressText) els.progressText.textContent = prog.text || "";
			if (els.result) { els.result.textContent = ""; els.result.className = "gw-result"; }
		} else if (lastResult) {
			els.result.textContent = lastResult.text;
			els.result.className = "gw-result status-" + lastResult.kind;
		} else if (els.result) {
			els.result.textContent = "";
			els.result.className = "gw-result";
		}
	}

	function refresh() {
		if (!els.card || !window.A500Greaseweazle) return;
		render();
	}

	/*--------------------------------------------------------------- Aktionen */

	async function onConnect() {
		if (connecting) return;
		connecting = true;
		setResult("", "");
		if (app && app.clearError) app.clearError();
		render();
		try {
			var ok = await A500Greaseweazle.connect(els.drive ? els.drive.value : "ibm:0");
			if (ok) {
				var st = A500Greaseweazle.getState();
				if (app && app.log) app.log("Greaseweazle verbunden: Firmware " + st.info.firmware + " (" + st.info.sampleMhz + " MHz), " + driveLabel(st.choice) + ", " + st.portLabel, "ok");
				setResult("ok", "Verbunden mit Greaseweazle " + st.info.firmware + " (" + driveLabel(st.choice) + ").");
			} else {
				setResult("", "Geräteauswahl abgebrochen.");
			}
		} catch (e) {
			var msg = (e && e.message) || String(e);
			if (app && app.showError) app.showError("Greaseweazle: " + msg);
			if (app && app.log) app.log("Greaseweazle: Verbindung fehlgeschlagen – " + msg, "warn");
			setResult("err", msg);
		} finally {
			connecting = false;
			render();
		}
	}

	async function onDisconnect() {
		if (connecting) return;
		try {
			await A500Greaseweazle.disconnect();
			setResult("", "Verbindung getrennt.");
			if (app && app.log) app.log("Greaseweazle getrennt", "info");
		} catch (e) {
			setResult("err", (e && e.message) || String(e));
		}
		render();
	}

	async function onDriveChange() {
		if (!els.drive) return;
		var choice = els.drive.value;
		try {
			await A500Greaseweazle.setDriveChoice(choice);
			var st = A500Greaseweazle.getState();
			if (st.connected) {
				setResult("ok", "Laufwerk am Adapter: " + driveLabel(choice) + ".");
				if (app && app.log) app.log("Greaseweazle: Laufwerk gewechselt auf " + driveLabel(choice), "info");
			}
		} catch (e) {
			var msg = (e && e.message) || String(e);
			if (app && app.showError) app.showError("Greaseweazle: " + msg);
			if (app && app.log) app.log("Greaseweazle: Laufwerkswechsel fehlgeschlagen – " + msg, "warn");
			setResult("err", msg);
		}
		render();
	}

	function describeStatsRead(res) {
		if (res.missingSectors === 0 && res.badCrc === 0) {
			return { kind: "ok", text: "Diskette gelesen: alle 1760 Sektoren auf 160 Spuren fehlerfrei (80 Zylinder × 2 Seiten)." };
		}
		var t = "Diskette gelesen, aber unvollständig: " + res.missingSectors + " von 1760 Sektoren fehlen (" +
			res.tracksOk + " Spuren vollständig, " + res.tracksPartial + " teilweise, " + res.tracksEmpty + " leer, " +
			res.badCrc + " CRC-Fehler). Fehlende Sektoren sind mit „-=[BAD SECTOR]=-“ gefüllt.";
		return { kind: "warn", text: t };
	}

	async function onRead() {
		var unit = unitSelection();
		var gw = A500Greaseweazle.getState();
		if (!gw.connected || gw.busy) return;
		setResult("", "");
		try {
			var res = await A500Greaseweazle.readDisk();
			var name = timestampName();
			if (app && app.importDiskBytes) app.importDiskBytes(unit, name, res.data, "vom echten Laufwerk gelesen (Greaseweazle)");
			var txt = describeStatsRead(res);
			setResult(txt.kind, txt.text + " Als „" + name + "“ in DF" + unit + " eingelegt und in der Bibliothek abgelegt.");
			if (app && app.log) {
				app.log("Greaseweazle: " + res.sectorsFound + "/1760 Sektoren gelesen (" + res.tracksOk + " Spuren ok, " + res.tracksPartial +
					" teilweise, " + res.tracksEmpty + " leer, " + res.badCrc + " CRC-Fehler) → DF" + unit + ": „" + name + "“", txt.kind === "ok" ? "ok" : "warn");
			}
			if (txt.kind === "warn" && app && app.notify) app.notify("Die echte Diskette konnte nicht ganz fehlerfrei gelesen werden: " + txt.text);
		} catch (e) {
			var msg = (e && e.message) || String(e);
			if (e && e.gwCode === "abort") {
				setResult("warn", "Einlesen abgebrochen – es wurde nichts eingelegt.");
				if (app && app.log) app.log("Greaseweazle: Einlesen abgebrochen", "info");
			} else {
				setResult("err", msg);
				if (app && app.showError) app.showError("Greaseweazle: " + msg);
				if (app && app.log) app.log("Greaseweazle: Einlesen fehlgeschlagen – " + msg, "warn");
			}
		}
		render();
	}

	async function onWrite() {
		var unit = unitSelection();
		var gw = A500Greaseweazle.getState();
		if (!gw.connected || gw.busy) return;
		var disk = sourceDisk(unit);
		if (!disk) {
			setResult("warn", "Keine Diskette in DF" + unit + " – bitte zuerst ein ADF einlegen.");
			return;
		}
		setResult("", "");
		if (app && app.saveDrive) app.saveDrive(unit, "vor Greaseweazle-Schreiben");
		var cur = sourceDisk(unit) || disk;
		var verify = !!(els.verify && els.verify.checked);
		var question = "Achtung: Der Inhalt der echten Diskette im Laufwerk „" + driveLabel(gw.choice) + "“ wird vollständig überschrieben!\n\n" +
			"Quelle: DF" + unit + " – „" + cur.name + "“\n" +
			"Ziel: physische Diskette (80 Spuren, 11 Sektoren, AmigaDOS-DD)" + (verify ? ", danach Rückprüfung" : "") + "\n\n" +
			"Wirklich auf die echte Diskette schreiben?";
		if (typeof window.confirm === "function" && !window.confirm(question)) {
			setResult("", "Schreiben abgebrochen – die echte Diskette wurde nicht verändert.");
			return;
		}
		try {
			var res = await A500Greaseweazle.writeDisk(cur.data, { verify: verify });
			if (res.verifyFailed.length) {
				var tracks = res.verifyFailed.slice(0, 6).map(function(x) { return "Zyl. " + x.cyl + "/Seite " + x.side; }).join(", ");
				var wtxt = res.tracksWritten + " Spuren geschrieben, aber " + res.verifyFailed.length + " Spuren konnten nicht korrekt zurückgelesen werden (" + tracks +
					(res.verifyFailed.length > 6 ? ", …" : "") + "). Mögliche Ursachen: Diskette fehlerhaft/schmutzig, Laufwerk verstellt oder Schreibschutzproblem.";
				setResult("warn", wtxt);
				if (app && app.notify) app.notify("Greaseweazle: " + wtxt);
				if (app && app.log) app.log("Greaseweazle: Schreiben mit Prüffehlern – " + wtxt, "warn");
			} else {
				var okTxt = "„" + cur.name + "“ auf die echte Diskette geschrieben: " + res.tracksWritten + " Spuren" +
					(res.verify ? ", Rückprüfung " + res.tracksVerified + "/160 Spuren OK" : ", ohne Rückprüfung") + ".";
				setResult("ok", okTxt);
				if (app && app.log) app.log("Greaseweazle: " + okTxt, "ok");
			}
		} catch (e) {
			var msg = (e && e.message) || String(e);
			if (e && e.gwCode === "abort") {
				setResult("warn", "Schreiben abgebrochen – die echte Diskette kann unvollständig beschrieben sein.");
				if (app && app.log) app.log("Greaseweazle: Schreiben abgebrochen (Diskette ggf. unvollständig)", "warn");
			} else {
				setResult("err", msg);
				if (app && app.showError) app.showError("Greaseweazle: " + msg);
				if (app && app.log) app.log("Greaseweazle: Schreiben fehlgeschlagen – " + msg, "warn");
			}
		}
		render();
	}

	function onCancel() {
		A500Greaseweazle.cancel();
	}

	/*--------------------------------------------------------------- Initialisierung */

	function init(a) {
		app = a;
		els = {
			card: $("greaseweazle-card"),
			led: $("gw-led"),
			status: $("gw-status"),
			drive: $("gw-drive"),
			connect: $("gw-connect"),
			disconnect: $("gw-disconnect"),
			unit: $("gw-unit"),
			read: $("gw-read"),
			write: $("gw-write"),
			cancel: $("gw-cancel"),
			verify: $("gw-verify"),
			progress: $("gw-progress"),
			progressFill: $("gw-progress-fill"),
			progressText: $("gw-progress-text"),
			result: $("gw-result"),
			hint: $("gw-hint")
		};
		if (!els.card || !window.A500Greaseweazle) return;

		A500Greaseweazle.init();
		if (els.connect) els.connect.addEventListener("click", onConnect);
		if (els.disconnect) els.disconnect.addEventListener("click", onDisconnect);
		if (els.drive) els.drive.addEventListener("change", onDriveChange);
		if (els.read) els.read.addEventListener("click", onRead);
		if (els.write) els.write.addEventListener("click", onWrite);
		if (els.cancel) els.cancel.addEventListener("click", onCancel);
		if (els.unit) els.unit.addEventListener("change", function() {
			lastResult = null;
			render();
		});
		var st0 = A500Greaseweazle.getState();
		if (els.drive) els.drive.value = st0.choice;
		if (els.hint) {
			els.hint.textContent = "Unterstützt werden 3,5-Zoll-DD-Disketten im AmigaDOS-Format (80 Spuren, 2 Seiten, 11 Sektoren). " +
				"Das echte Laufwerk wird über den Greaseweazle-Adapter als Quelle und Ziel für ADF-Images angebunden (kein Echtzeit-Laufwerk – " +
				"der Emulator liest die eingelesene Diskette wie jede andere ADF). Schreiben überschreibt die echte Diskette; optional wird jede Spur zurückgelesen und geprüft.";
		}
		A500Greaseweazle.onChange(render);
		render();
	}

	return {
		init: init,
		refresh: refresh
	};
})();
