/*-------------------------------------------------------------------------
| A500 Lab - Laufwerksanzeigen DF0 / DF1 (Anzeige, Drag & Drop, Knoepfe)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
-------------------------------------------------------------------------*/

var A500Drives = (function() {
	"use strict";

	var app = null;
	var els = [];
	var hasDisk = [false, false];
	var dragDepth = [0, 0];
	var ledState = [
		{ disabled: true, cyl: 0, side: 0, rw: 0 },
		{ disabled: true, cyl: 0, side: 0, rw: 0 }
	];

	function init(a) {
		app = a;
		for (var u = 0; u < 2; u++) {
			(function(unit) {
				var e = {
					card: document.getElementById("drive-" + unit),
					name: document.getElementById("drive-" + unit + "-name"),
					meta: document.getElementById("drive-" + unit + "-meta"),
					track: document.getElementById("drive-" + unit + "-track"),
					status: document.getElementById("drive-" + unit + "-status"),
					led: document.getElementById("drive-" + unit + "-led"),
					file: document.getElementById("drive-" + unit + "-file"),
					eject: document.getElementById("drive-" + unit + "-eject"),
					exportBtn: document.getElementById("drive-" + unit + "-export"),
					diskName: document.getElementById("drive-" + unit + "-disk-name"),
					diskMeta: document.getElementById("drive-" + unit + "-disk-meta"),
					playlist: document.getElementById("drive-" + unit + "-playlist"),
					playlistTitle: document.getElementById("drive-" + unit + "-playlist-title"),
					playlistPrev: document.getElementById("drive-" + unit + "-playlist-prev"),
					playlistNext: document.getElementById("drive-" + unit + "-playlist-next"),
					playlistSelect: document.getElementById("drive-" + unit + "-playlist-select"),
					labelTimer: 0
				};
				els[unit] = e;

				e.file.addEventListener("change", function() {
					var files = e.file.files ? Array.prototype.slice.call(e.file.files) : [];
					e.file.value = ""; /* gleiche Datei erneut waehlbar */
					if (files.length) app.loadDiskFiles(unit, files);
				});

				if (e.playlistPrev) e.playlistPrev.addEventListener("click", function() {
					if (app.playlistStep) app.playlistStep(unit, -1);
				});
				if (e.playlistNext) e.playlistNext.addEventListener("click", function() {
					if (app.playlistStep) app.playlistStep(unit, 1);
				});
				if (e.playlistSelect) e.playlistSelect.addEventListener("change", function() {
					var idx = parseInt(e.playlistSelect.value, 10);
					if (!isNaN(idx) && app.selectPlaylistDisk) app.selectPlaylistDisk(unit, idx);
				});

				e.eject.addEventListener("click", function() {
					app.ejectDisk(unit);
				});

				e.exportBtn.addEventListener("click", function() {
					app.exportDrive(unit);
				});

				e.card.addEventListener("dragenter", function(ev) {
					if (!dragHasFiles(ev)) return;
					ev.preventDefault();
					dragDepth[unit]++;
					e.card.classList.add("drag-over");
				});
				e.card.addEventListener("dragover", function(ev) {
					if (!dragHasFiles(ev)) return;
					ev.preventDefault();
					try { ev.dataTransfer.dropEffect = "copy"; } catch (err) {}
					e.card.classList.add("drag-over");
				});
				e.card.addEventListener("dragleave", function(ev) {
					if (!dragHasFiles(ev)) return;
					dragDepth[unit] = Math.max(0, dragDepth[unit] - 1);
					if (dragDepth[unit] === 0) e.card.classList.remove("drag-over");
				});
				e.card.addEventListener("drop", function(ev) {
					ev.preventDefault();
					ev.stopPropagation();
					dragDepth[unit] = 0;
					e.card.classList.remove("drag-over");
					if (app.loadDiskDrop) app.loadDiskDrop(unit, ev.dataTransfer);
				});
			})(u);
		}

		/* Datei-Drops ausserhalb der Laufwerke duerfen die Seite nicht verlassen. */
		window.addEventListener("dragover", function(ev) {
			if (dragHasFiles(ev)) ev.preventDefault();
		});
		window.addEventListener("drop", function(ev) {
			if (dragHasFiles(ev)) ev.preventDefault();
		});
	}

	function dragHasFiles(ev) {
		if (!ev.dataTransfer) return false;
		var types = ev.dataTransfer.types;
		if (!types) return false;
		for (var i = 0; i < types.length; i++)
			if (types[i] === "Files") return true;
		return false;
	}

	/* info = null oder { name, meta } */
	function renderDisk(unit, info) {
		var e = els[unit];
		if (!e) return;
		hasDisk[unit] = !!info;
		if (e.labelTimer) {
			clearTimeout(e.labelTimer);
			e.labelTimer = 0;
		}
		e.card.classList.toggle("has-disk", !!info);
		if (info) {
			e.name.textContent = info.name;
			e.name.classList.remove("empty");
			e.name.title = info.name;
			e.meta.textContent = info.meta || "\u00a0";
			e.meta.title = info.meta || "";
			/* Etikett auf der gezeichneten Diskette (dekorativ, aria-hidden). */
			e.diskName.textContent = info.name;
			e.diskMeta.textContent = info.meta || "";
		} else {
			e.name.textContent = "Keine Diskette eingelegt";
			e.name.classList.add("empty");
			e.name.title = "";
			e.meta.textContent = "\u00a0";
			e.meta.title = "";
			/* Das Etikett bleibt waehrend der Ausfahr-Animation lesbar und wird
			   erst danach geleert. Ein inzwischen eingelegtes Image gewinnt. */
			e.labelTimer = setTimeout(function() {
				e.labelTimer = 0;
				if (e.card.classList.contains("has-disk")) return;
				e.diskName.textContent = "";
				e.diskMeta.textContent = "";
			}, 420);
			renderStatus(unit, "", "");
			ledState[unit] = { disabled: true, cyl: 0, side: 0, rw: 0 };
			applyLed(unit);
		}
		if (!info) renderPlaylist(unit, null);
		e.eject.disabled = !info;
		e.exportBtn.disabled = !info;
	}

	/* M3U-Diskettenwechsel: info = null oder
	   { name, index, entries: [{ name }], busy } */
	function renderPlaylist(unit, info) {
		var e = els[unit];
		if (!e || !e.playlist) return;
		if (!info || !info.entries || !info.entries.length) {
			e.playlist.hidden = true;
			return;
		}
		e.playlist.hidden = false;
		var count = info.entries.length;
		var index = Math.max(0, Math.min(count - 1, info.index | 0));
		e.playlistTitle.textContent = "M3U: " + (info.name || "Liste") +
			" · Diskette " + (index + 1) + " von " + count;
		e.playlistTitle.title = e.playlistTitle.textContent;

		/* Auswahlliste nur neu aufbauen, wenn sich die Eintraege geaendert haben. */
		var sel = e.playlistSelect;
		var sig = count + "|" + info.entries.map(function(en) { return en.name || ""; }).join("\u0001");
		if (sel.getAttribute("data-sig") !== sig) {
			while (sel.firstChild) sel.removeChild(sel.firstChild);
			for (var i = 0; i < count; i++) {
				var opt = document.createElement("option");
				opt.value = String(i);
				opt.textContent = (i + 1) + "/" + count + " · " + (info.entries[i].name || ("Diskette " + (i + 1)));
				sel.appendChild(opt);
			}
			sel.setAttribute("data-sig", sig);
		}
		sel.value = String(index);
		sel.disabled = !!info.busy || count <= 1;
		if (e.playlistPrev) e.playlistPrev.disabled = !!info.busy || index <= 0;
		if (e.playlistNext) e.playlistNext.disabled = !!info.busy || index >= count - 1;
	}

	/* Speicherzustand der eingelegten Diskette (Text + Farbton) */
	function renderStatus(unit, text, kind) {
		var e = els[unit];
		if (!e || !e.status) return;
		e.status.textContent = text || "";
		e.status.className = "drive-status" + (kind ? " status-" + kind : "");
	}

	function applyLed(unit) {
		var e = els[unit];
		var s = ledState[unit];
		if (!e) return;
		var active = hasDisk[unit] && !s.disabled;
		var rw = active ? s.rw : 0;
		e.led.classList.toggle("read", rw === 1);
		e.led.classList.toggle("write", rw === 2);
		e.track.classList.toggle("active-read", rw === 1);
		e.track.classList.toggle("active-write", rw === 2);
		if (!active) {
			e.track.textContent = "Spur: – · Seite: – · Leerlauf";
		} else {
			var txt = "Spur: " + s.cyl + " · Seite: " + s.side + " · ";
			txt += rw === 1 ? "Lesen" : (rw === 2 ? "Schreiben" : "Leerlauf");
			e.track.textContent = txt;
		}
		if (window.A500Monitor) A500Monitor.setDriveLed(unit, rw);
	}

	/* Von SAE: hook.led.df(unit, disabled, cylinder, side, rw) */
	function setLed(unit, disabled, cylinder, side, rw) {
		if (unit < 0 || unit > 1) return;
		ledState[unit] = { disabled: !!disabled, cyl: cylinder | 0, side: side | 0, rw: rw | 0 };
		applyLed(unit);
	}

	function resetLed(unit) {
		ledState[unit] = { disabled: true, cyl: 0, side: 0, rw: 0 };
		applyLed(unit);
	}

	function resetAll() {
		resetLed(0);
		resetLed(1);
	}

	return {
		init: init,
		renderDisk: renderDisk,
		renderPlaylist: renderPlaylist,
		renderStatus: renderStatus,
		setLed: setLed,
		resetLed: resetLed,
		resetAll: resetAll
	};
})();
