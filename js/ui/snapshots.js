/*-------------------------------------------------------------------------
| A500 Lab - Oberflaeche fuer Snapshots (drei Slots und Datei)
|
| Spricht ausschliesslich ueber window.A500Lab mit der Anwendung.
--------------------------------------------------------------------------*/

var A500SnapshotsUI = (function() {
	"use strict";

	var app = null;
	var els = {};

	function $(id) { return document.getElementById(id); }

	function esc(s) {
		return String(s === null || s === undefined ? "" : s).replace(/[&<>"']/g, function(c) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c];
		});
	}

	function formatBytes(n) {
		try { return Number(n).toLocaleString("de-DE") + " Bytes"; } catch (e) { return n + " Bytes"; }
	}

	function formatTime(ts) {
		try { return new Date(ts).toLocaleString("de-DE"); } catch (e) { return ""; }
	}

	function shortHash(h) {
		h = String(h || "");
		return h ? h.slice(0, 12) + "…" : "";
	}

	function snapshotForSlot(slot) {
		var list = (app && app.state.snapshots) || [];
		for (var i = 0; i < list.length; i++) if (list[i].slot === slot) return list[i];
		return null;
	}

	function canSave() {
		return app && app.state.phase === "running" && !app.state.snapshotBusy;
	}

	function busy() {
		return !!(app && app.state.snapshotBusy);
	}

	function diskList(snap) {
		var disks = snap.disks || [];
		if (!disks.length) return '<div class="snapshot-disks snapshot-no-disks">Ohne eingelegte Disketten</div>';
		var html = '<div class="snapshot-disks"><span class="snapshot-disks-title">Benötigte Disketten:</span>';
		for (var i = 0; i < disks.length; i++) {
			var d = disks[i];
			html += '<span class="snapshot-disk" title="SHA-256 ' + esc(d.sha256) + '">DF' + esc(d.unit) + ': ' + esc(d.name) +
				' <small>(' + esc(formatBytes(d.size)) + ', SHA-256 ' + esc(shortHash(d.sha256)) + ')</small></span>';
		}
		html += '</div>';
		return html;
	}

	function renderSlot(slot) {
		var snap = snapshotForSlot(slot);
		var storageOff = !app.state.storageAvailable;
		var transition = app.state.phase === "starting" || app.state.phase === "stopping";
		var saveOff = !canSave() || storageOff;
		var loadOff = busy() || storageOff || transition;
		var delOff = busy() || storageOff || transition;
		var html = '<div class="snapshot-card' + (snap ? " is-filled" : "") + '" data-slot="' + slot + '">';
		html += '<div class="snapshot-card-head"><span class="snapshot-slot-name">Slot ' + slot + '</span>';
		html += '<span class="snapshot-time">' + (snap ? esc(formatTime(snap.savedAt)) : "leer") + '</span></div>';
		if (snap) {
			html += '<div class="snapshot-label">' + esc(snap.label || "A500-Zustand") + '</div>';
			html += '<div class="snapshot-rom" title="' + esc(snap.rom && snap.rom.name) + '">ROM: ' + esc((snap.rom && snap.rom.name) || "unbekannt") + '</div>';
			html += diskList(snap);
			html += '<div class="snapshot-size">Datei im Slot: ' + esc(formatBytes(snap.size)) + ' · ohne Disketteninhalte</div>';
		} else {
			html += '<div class="snapshot-empty">Noch kein Zustand gespeichert.</div>';
		}
		html += '<div class="snapshot-actions">';
		html += '<button type="button" class="btn btn-small" data-snapshot-action="save" data-slot="' + slot + '"' + (saveOff ? " disabled" : "") +
			' title="' + (saveOff ? "Speichern nur bei laufendem Emulator möglich" : "Aktuellen A500-Zustand in diesen Slot aufnehmen") + '">' + (snap ? "Ersetzen" : "Speichern") + '</button>';
		html += '<button type="button" class="btn btn-small" data-snapshot-action="load" data-slot="' + slot + '"' + (snap && !loadOff ? "" : " disabled") + '>Laden</button>';
		html += '<button type="button" class="btn btn-small btn-danger" data-snapshot-action="delete" data-slot="' + slot + '"' + (snap && !delOff ? "" : " disabled") + '>Löschen</button>';
		html += '</div></div>';
		return html;
	}

	function refresh() {
		if (!app) return;
		var host = els.slots;
		if (host) {
			var html = "";
			for (var s = 1; s <= 3; s++) html += renderSlot(s);
			host.innerHTML = html;
		}
		var b = busy();
		if (els.busy) {
			els.busy.hidden = !b;
			if (els.busyText) els.busyText.textContent = b ? (app.state.snapshotAction || "Snapshot wird bearbeitet …") : "";
		}
		if (els.exportBtn) els.exportBtn.disabled = !canSave();
		if (els.importInput) els.importInput.disabled = b || app.state.phase === "starting" || app.state.phase === "stopping";
		if (els.status) {
			var msg = "";
			if (!app.state.storageAvailable) {
				msg = "IndexedDB ist nicht verfügbar: Die drei Slots stehen nicht zur Verfügung. Snapshot-Dateien lassen sich weiterhin speichern und laden.";
			} else if (app.state.phase === "paused") {
				msg = "Der Emulator ist angehalten. Zum Speichern zuerst fortsetzen; der geladene Zustand bleibt angehalten, bis „Weiter“ gedrückt wird.";
			} else if (app.state.phase === "stopped" || app.state.phase === "error") {
				msg = "Der Emulator ist ausgeschaltet. Speichern ist erst nach dem Start möglich; vorhandene Slots und Dateien können geladen werden.";
			}
			els.status.hidden = !msg;
			els.status.textContent = msg;
		}
	}

	function onSlotsClick(ev) {
		var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-snapshot-action]") : null;
		if (!btn || !app || btn.disabled) return;
		var action = btn.getAttribute("data-snapshot-action");
		var slot = parseInt(btn.getAttribute("data-slot"), 10) || 0;
		var snap = snapshotForSlot(slot);
		if (action === "save") {
			if (snap) {
				var q = "Snapshot in Slot " + slot + " ersetzen?\n\nDer bisherige Zustand in diesem Slot wird gelöscht.";
				if (!window.confirm(q)) return;
			}
			app.snapshotSaveSlot(slot);
		} else if (action === "load") {
			if (!snap) return;
			var ql = "Snapshot aus Slot " + slot + " laden?\n\nDer aktuelle A500-Zustand wird ersetzt. Geänderte Disketten werden vorher wie gewohnt in der Bibliothek gesichert; die geladenen Disketten sind eigenständige Arbeitsexemplare.";
			if (!window.confirm(ql)) return;
			app.snapshotLoadSlot(slot);
		} else if (action === "delete") {
			if (!snap) return;
			if (!window.confirm("Snapshot in Slot " + slot + " löschen?\n\nNicht mehr benötigte alte Disk-Fassungen werden dabei aufgeräumt.")) return;
			app.snapshotDeleteSlot(slot);
		}
	}

	function init(a) {
		app = a;
		els.slots = $("snapshot-slots");
		els.busy = $("snapshot-busy");
		els.busyText = $("snapshot-busy-text");
		els.status = $("snapshot-status");
		els.exportBtn = $("snapshot-export");
		els.importInput = $("snapshot-import");
		if (els.slots) els.slots.addEventListener("click", onSlotsClick);
		if (els.exportBtn) els.exportBtn.addEventListener("click", function() {
			if (app) app.snapshotExportFile();
		});
		if (els.importInput) els.importInput.addEventListener("change", function() {
			var f = els.importInput.files && els.importInput.files[0];
			els.importInput.value = "";
			if (f && app) app.snapshotImportFile(f);
		});
		refresh();
	}

	return { init: init, refresh: refresh };
})();
