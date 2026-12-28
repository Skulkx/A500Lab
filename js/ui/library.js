/*-------------------------------------------------------------------------
| A500 Lab - ADF-Bibliothek (Liste, Einlegen, Export, Loeschen)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Die Bibliothek liegt in IndexedDB (js/storage.js). Ohne IndexedDB zeigt
| die Seite einen Hinweis; ADFs bleiben dann nur im Arbeitsspeicher der
| Laufwerke und koennen von dort exportiert werden.
-------------------------------------------------------------------------*/

var A500Library = (function() {
	"use strict";

	var app = null;
	var els = {};

	function $(id) { return document.getElementById(id); }

	function formatBytes(n) {
		return Number(n).toLocaleString("de-DE");
	}

	function hex8(n) {
		var s = (n >>> 0).toString(16).toUpperCase();
		while (s.length < 8) s = "0" + s;
		return s;
	}

	function formatDate(ts) {
		if (!ts) return "";
		try {
			return new Date(ts).toLocaleString("de-DE", {
				day: "2-digit", month: "2-digit", year: "numeric",
				hour: "2-digit", minute: "2-digit"
			});
		} catch (e) {
			return "";
		}
	}

	function init(a) {
		app = a;
		els.list = $("library-list");
		els.empty = $("library-empty");
		els.notice = $("library-notice");
		els.hint = $("library-hint");

		els.list.addEventListener("click", function(ev) {
			var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-action]") : null;
			if (!btn) return;
			var li = btn.closest(".library-item");
			if (!li) return;
			var id = li.getAttribute("data-id");
			var action = btn.getAttribute("data-action");
			if (action === "df0") app.mountFromLibrary(0, id);
			else if (action === "df1") app.mountFromLibrary(1, id);
			else if (action === "export") app.exportLibraryDisk(id);
			else if (action === "delete") app.deleteLibraryDisk(id);
		});
	}

	function makeButton(label, action, title) {
		var b = document.createElement("button");
		b.type = "button";
		b.className = "btn btn-small";
		b.setAttribute("data-action", action);
		b.textContent = label;
		if (title) b.title = title;
		return b;
	}

	function render() {
		if (!app || !els.list) return;
		var state = app.state;
		var available = !!state.storageAvailable;

		if (!available) {
			els.notice.hidden = false;
			els.notice.textContent = "IndexedDB ist nicht verfügbar" +
				(state.storageError ? " (" + state.storageError + ")" : "") +
				". Die Bibliothek steht nicht zur Verfügung; geladene ADFs bleiben nur im Arbeitsspeicher der Laufwerke und können dort über „Export“ gesichert werden.";
		} else {
			els.notice.hidden = true;
			els.notice.textContent = "";
		}
		if (els.hint) els.hint.hidden = !available;

		while (els.list.firstChild) els.list.removeChild(els.list.firstChild);

		var lib = state.library || [];
		if (els.empty) els.empty.hidden = !(available && lib.length === 0);
		if (!available) return;

		lib.forEach(function(meta) {
			var li = document.createElement("li");
			li.className = "library-item";
			li.setAttribute("data-id", meta.id);

			var main = document.createElement("div");
			main.className = "lib-main";

			var name = document.createElement("div");
			name.className = "lib-name";
			name.textContent = meta.name;
			name.title = meta.name;
			main.appendChild(name);

			var metaEl = document.createElement("div");
			metaEl.className = "lib-meta";
			metaEl.textContent = formatBytes(meta.size) + " Bytes · CRC32 " + hex8(meta.crc32) +
				" · " + formatDate(meta.updatedAt || meta.addedAt);
			main.appendChild(metaEl);

			var badges = document.createElement("div");
			badges.className = "lib-badges";
			if (state.drives[0] && state.drives[0].libraryId === meta.id) {
				var b0 = document.createElement("span");
				b0.className = "badge";
				b0.textContent = "in DF0";
				badges.appendChild(b0);
			}
			if (state.drives[1] && state.drives[1].libraryId === meta.id) {
				var b1 = document.createElement("span");
				b1.className = "badge";
				b1.textContent = "in DF1";
				badges.appendChild(b1);
			}
			if (badges.childNodes.length) main.appendChild(badges);

			var actions = document.createElement("div");
			actions.className = "lib-actions";
			actions.appendChild(makeButton("→ DF0", "df0", "In Laufwerk DF0 einlegen"));
			actions.appendChild(makeButton("→ DF1", "df1", "In Laufwerk DF1 einlegen"));
			actions.appendChild(makeButton("Export", "export", "Aktuellen Inhalt als ADF-Datei herunterladen"));
			var del = makeButton("Löschen", "delete", "Aus der Bibliothek löschen");
			del.classList.add("btn-danger");
			actions.appendChild(del);

			li.appendChild(main);
			li.appendChild(actions);
			els.list.appendChild(li);
		});
	}

	return {
		init: init,
		render: render
	};
})();
