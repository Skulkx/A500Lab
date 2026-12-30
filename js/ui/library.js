/*-------------------------------------------------------------------------
| A500 Lab - Bibliothek (mitgelieferte Software, eigene ADF-Disketten)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Oben stehen die mitgelieferten Titel aus js/bundled.js als aufklappbare
| Karten (Erklaertext, Startoptionen, Aktionen). Sie sind mit "Mitgeliefert"
| markiert und lassen sich nicht loeschen; geaenderte Kopien koennen auf den
| Originalstand zurueckgesetzt werden. Darunter folgen die eigenen Disketten
| aus IndexedDB (js/storage.js).
-------------------------------------------------------------------------*/

var A500Library = (function() {
	"use strict";

	var app = null;
	var els = {};

	var openBundles = {};    /* key -> true, wenn die Karte aufgeklappt ist */
	var bundleOpts = {};     /* key -> { optionsId: bool } */
	var bundleNotes = {};    /* key -> { kind, text } */
	var busyKey = null;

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

	function makeButton(label, action, title, cls) {
		var b = document.createElement("button");
		b.type = "button";
		b.className = "btn btn-small" + (cls ? " " + cls : "");
		b.setAttribute("data-action", action);
		b.textContent = label;
		if (title) b.title = title;
		return b;
	}

	function makeBadge(text, cls) {
		var b = document.createElement("span");
		b.className = "badge" + (cls ? " " + cls : "");
		b.textContent = text;
		return b;
	}

	/*---------------------------------------------------------------*/
	/* Mitgelieferte Software */

	function ensureOpts(key, entry) {
		if (!bundleOpts[key]) {
			bundleOpts[key] = {};
			(entry.options || []).forEach(function(o) {
				bundleOpts[key][o.id] = o["default"] !== false;
			});
		}
		return bundleOpts[key];
	}

	function driveUnitsOf(libraryId) {
		var out = [];
		if (!app || !app.state || !libraryId) return out;
		for (var u = 0; u < 2; u++) {
			var d = app.state.drives[u];
			if (d && d.libraryId === libraryId) out.push("DF" + u);
		}
		return out;
	}

	function note(key, kind, text) {
		bundleNotes[key] = { kind: kind || "", text: text || "" };
		var card = els.bundledList ? els.bundledList.querySelector('.bundled-card[data-key="' + key + '"]') : null;
		var el = card ? card.querySelector(".bundled-result") : null;
		if (el) {
			el.className = "gw-result bundled-result" + (kind ? " status-" + kind : "");
			el.textContent = text || "";
		}
	}

	function catalogGroups(cat) {
		var groups = [];
		var byKey = {};
		cat.forEach(function(entry) {
			var gkey = entry.group || entry.key;
			var g = byKey[gkey];
			if (!g) {
				g = { key: gkey, primary: entry, entries: [] };
				byKey[gkey] = g;
				groups.push(g);
			} else if (entry.groupTitle && !g.primary.groupTitle) {
				g.primary = entry;
			}
			g.entries.push(entry);
		});
		return groups;
	}

	function entryLabel(entry) {
		return entry.diskLabel || entry.title || "";
	}

	function renderDiskBlock(entry, multi, busy) {
		var info = app.bundledInfo(entry.key);
		if (!info) return null;
		var rec = app.findBundledRecord(entry.key);
		var modified = !!(rec && (rec.crc32 >>> 0) !== info.crc32);
		var stale = !!(rec && (entry.oldCrcs || []).indexOf(rec.crc32 >>> 0) >= 0);

		var block = document.createElement("div");
		block.className = "bundled-disk" + (modified ? " is-modified" : "");
		block.setAttribute("data-disk-key", entry.key);

		if (multi) {
			var head = document.createElement("div");
			head.className = "bundled-disk-head";
			var diskTitle = document.createElement("span");
			diskTitle.className = "bundled-disk-title";
			diskTitle.textContent = entryLabel(entry);
			head.appendChild(diskTitle);
			var dBadges = document.createElement("span");
			dBadges.className = "bundled-badges";
			driveUnitsOf(rec ? rec.id : null).forEach(function(u) { dBadges.appendChild(makeBadge("in " + u, "badge-drive")); });
			if (modified) dBadges.appendChild(makeBadge(stale ? "Veraltet" : "Geändert", "badge-changed"));
			head.appendChild(dBadges);
			block.appendChild(head);
		}

		var meta = document.createElement("div");
		meta.className = "lib-meta bundled-meta";
		meta.textContent = info.name + " · " + formatBytes(info.size) + " Bytes · CRC32 " + hex8(info.crc32) +
			(info.license ? " · " + info.license + "-Lizenz" : "") +
			(info.sha256 ? " · SHA-256 " + info.sha256.slice(0, 16) + "…" : "") +
			(modified ? " · Kopie in der Bibliothek geändert" : "");
		block.appendChild(meta);

		var desc = document.createElement("div");
		desc.className = "bundled-desc" + (multi ? " bundled-disk-desc" : "");
		desc.innerHTML = (multi ? (entry.diskDescription || entry.description) : entry.description) || "";
		block.appendChild(desc);

		var actions = document.createElement("div");
		actions.className = "gw-row bundled-actions";
		if (entry.startLabel) {
			var start = makeButton(entry.startLabel, "start",
				"Diskette in DF0 einlegen und den Emulator damit starten bzw. neu starten");
			start.disabled = busy;
			actions.appendChild(start);
		}
		var df0 = makeButton("In DF0 einlegen", "df0", "Mitgelieferte Diskette in DF0 einlegen");
		df0.disabled = busy;
		actions.appendChild(df0);
		var df1 = makeButton("In DF1 einlegen", "df1", "Mitgelieferte Diskette in DF1 einlegen");
		df1.disabled = busy;
		actions.appendChild(df1);
		actions.appendChild(makeButton("Export", "export", "Aktuellen Inhalt als ADF-Datei herunterladen"));
		if (modified) {
			actions.appendChild(makeButton(stale ? "Auf aktuellen Originalstand aktualisieren" : "Auf Original zurücksetzen",
				"reset", "Geänderte Kopie durch den mitgelieferten Originalstand ersetzen", "btn-danger"));
		}
		block.appendChild(actions);

		var result = document.createElement("div");
		result.className = "gw-result bundled-result" + (bundleNotes[entry.key] && bundleNotes[entry.key].kind ? " status-" + bundleNotes[entry.key].kind : "");
		result.setAttribute("aria-live", "polite");
		result.textContent = (bundleNotes[entry.key] && bundleNotes[entry.key].text) || "";
		block.appendChild(result);
		return block;
	}

	function renderBundled() {
		if (!els.bundledList || !app) return;
		while (els.bundledList.firstChild) els.bundledList.removeChild(els.bundledList.firstChild);
		var cat = app.bundledCatalog();
		catalogGroups(cat).forEach(function(group) {
			var primary = group.primary;
			var primaryInfo = app.bundledInfo(primary.key);
			if (!primaryInfo) return;
			var multi = group.entries.length > 1;
			var busy = false;
			var anyModified = false;
			var anyStale = false;
			var anyFreshModified = false;
			group.entries.forEach(function(entry) {
				if (busyKey === entry.key) busy = true;
				var info = app.bundledInfo(entry.key);
				var rec = app.findBundledRecord(entry.key);
				if (info && rec && (rec.crc32 >>> 0) !== info.crc32) {
					anyModified = true;
					if ((entry.oldCrcs || []).indexOf(rec.crc32 >>> 0) >= 0) anyStale = true;
					else anyFreshModified = true;
				}
			});
			var opts = ensureOpts(primary.key, primary);

			var card = document.createElement("details");
			card.className = "bundled-card" + (anyModified ? " is-modified" : "");
			card.setAttribute("data-key", group.key);
			card.open = !!openBundles[group.key];
			card.addEventListener("toggle", function() {
				openBundles[group.key] = card.open;
			});

			var summary = document.createElement("summary");
			summary.className = "bundled-summary";
			var title = document.createElement("span");
			title.className = "bundled-title";
			title.textContent = primary.groupTitle || primary.title;
			summary.appendChild(title);
			var badges = document.createElement("span");
			badges.className = "bundled-badges";
			badges.appendChild(makeBadge("Mitgeliefert", "badge-bundled"));
			if (primary.requires) badges.appendChild(makeBadge(primary.requires, "badge-requires"));
			if (primaryInfo.version) badges.appendChild(makeBadge("v" + primaryInfo.version));
			if (anyModified) badges.appendChild(makeBadge(anyFreshModified || !anyStale ? "Geändert" : "Veraltet", "badge-changed"));
			group.entries.forEach(function(entry) {
				var rec = app.findBundledRecord(entry.key);
				driveUnitsOf(rec ? rec.id : null).forEach(function(u) {
					badges.appendChild(makeBadge((multi ? entryLabel(entry) + " " : "") + "in " + u, "badge-drive"));
				});
			});
			summary.appendChild(badges);
			if (primary.groupSummary || primary.summary) {
				var sub = document.createElement("span");
				sub.className = "bundled-sub";
				sub.textContent = primary.groupSummary || primary.summary;
				summary.appendChild(sub);
			}
			card.appendChild(summary);

			var body = document.createElement("div");
			body.className = "bundled-body";

			var groupDesc = document.createElement("div");
			groupDesc.className = "bundled-desc bundled-group-desc";
			groupDesc.innerHTML = (multi ? (primary.groupDescription || primary.description) : primary.description) || "";
			body.appendChild(groupDesc);

			if (primary.requires) {
				var reqNote = document.createElement("div");
				reqNote.className = "bundled-warning";
				reqNote.textContent = "Hinweis: " + primary.requires + ".";
				body.appendChild(reqNote);
			}

			if ((primary.options || []).length) {
				var optRow = document.createElement("div");
				optRow.className = "gw-row gw-checks bundled-options";
				primary.options.forEach(function(o) {
					var label = document.createElement("label");
					label.className = "console-check";
					var cb = document.createElement("input");
					cb.type = "checkbox";
					cb.checked = !!opts[o.id];
					cb.disabled = busy;
					cb.setAttribute("data-option", o.id);
					cb.addEventListener("change", function() { opts[o.id] = cb.checked; });
					label.appendChild(cb);
					label.appendChild(document.createTextNode(" " + o.label));
					optRow.appendChild(label);
				});
				body.appendChild(optRow);
			}

			if (multi) {
				var disks = document.createElement("div");
				disks.className = "bundled-disks";
				group.entries.forEach(function(entry) {
					var block = renderDiskBlock(entry, true, busy);
					if (block) disks.appendChild(block);
				});
				body.appendChild(disks);
			} else {
				var single = renderDiskBlock(primary, false, busy);
				if (single) body.appendChild(single);
			}

			card.appendChild(body);
			els.bundledList.appendChild(card);
		});
	}

	function collectOptions(key, entry) {
		var opts = ensureOpts(key, entry);
		var out = {};
		Object.keys(opts).forEach(function(k) { out[k] = !!opts[k]; });
		return out;
	}

	function runBundled(key, action, entry) {
		if (busyKey) return;
		if (action === "export") {
			app.exportBundledDisk(key);
			return;
		}
		if (action === "reset") {
			var info = app.bundledInfo(key);
			var rec = app.findBundledRecord(key);
			var stale = !!(rec && (entry.oldCrcs || []).indexOf(rec.crc32 >>> 0) >= 0);
			var question = "Geänderte Kopie von „" + entry.title + "“ durch den mitgelieferten Originalstand ersetzen?" +
				(stale
					? " Die Kopie entspricht einem älteren Originalstand und wird aktualisiert."
					: " Dabei gehen Änderungen auf dieser Diskette verloren (z. B. gespeicherte Programme oder Snapshots).") +
				" Die Diskette wird aus DF0/DF1 ausgeworfen.";
			if (!window.confirm(question)) return;
			busyKey = key;
			renderBundled();
			app.resetBundledDisk(key).then(function(res) {
				busyKey = null;
				if (res && res.ok) {
					bundleNotes[key] = { kind: "ok", text: "Originalstand wiederhergestellt." };
				} else {
					bundleNotes[key] = { kind: "warn", text: (res && res.message) || "Zurücksetzen nicht möglich." };
				}
				renderBundled();
			}).catch(function(e) {
				busyKey = null;
				bundleNotes[key] = { kind: "err", text: (e && e.message) || String(e) };
				renderBundled();
			});
			return;
		}
		var req;
		if (action === "start") req = { start: true, unit: 0, options: collectOptions(key, entry) };
		else if (action === "df0") req = { start: false, unit: 0, options: collectOptions(key, entry) };
		else if (action === "df1") req = { start: false, unit: 1, options: collectOptions(key, entry) };
		else return;
		busyKey = key;
		bundleNotes[key] = { kind: "", text: "" };
		renderBundled();
		app.insertBundled(key, req).then(function(res) {
			busyKey = null;
			if (res && res.ok) {
				if (action === "start") {
					bundleNotes[key] = { kind: "ok", text: "Diskette in DF0 eingelegt – der Emulator startet" +
						(entry.options && entry.options.some(function(o) { return o.id === "turbo" && !collectOptions(key, entry).turbo; })
							? "." : (entry.options && entry.options.some(function(o) { return o.id === "turbo"; }) ? " (Turbo)." : ".")) };
				} else {
					bundleNotes[key] = { kind: "ok", text: "Diskette in " + (action === "df1" ? "DF1" : "DF0") + " eingelegt." };
				}
			} else {
				bundleNotes[key] = { kind: "warn", text: (res && res.message) || "Aktion nicht möglich." };
			}
			renderBundled();
		}).catch(function(e) {
			busyKey = null;
			bundleNotes[key] = { kind: "err", text: (e && e.message) || String(e) };
			renderBundled();
		});
	}

	/*---------------------------------------------------------------*/
	/* Eigene Disketten */

	function renderSingleItem(meta) {
		var state = app.state;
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
			badges.appendChild(makeBadge("in DF0"));
		}
		if (state.drives[1] && state.drives[1].libraryId === meta.id) {
			badges.appendChild(makeBadge("in DF1"));
		}
		if (badges.childNodes.length) main.appendChild(badges);

		var actions = document.createElement("div");
		actions.className = "lib-actions";
		actions.appendChild(makeButton("→ DF0", "df0", "In Laufwerk DF0 einlegen"));
		actions.appendChild(makeButton("→ DF1", "df1", "In Laufwerk DF1 einlegen"));
		actions.appendChild(makeButton("Export", "export", "Aktuellen Inhalt als ADF-Datei herunterladen"));
		actions.appendChild(makeButton("Löschen", "delete", "Aus der Bibliothek löschen", "btn-danger"));

		li.appendChild(main);
		li.appendChild(actions);
		els.list.appendChild(li);
	}

	/* Mehrdisketten-Satz aus einer M3U-Liste als eine Gruppe anzeigen. */
	function renderPlaylistItem(group) {
		var state = app.state;
		var metas = group.items.slice().sort(function(a, b) {
			return ((a.playlistIndex | 0) - (b.playlistIndex | 0));
		});
		var li = document.createElement("li");
		li.className = "library-item library-playlist";
		li.setAttribute("data-playlist-id", group.id);

		var main = document.createElement("div");
		main.className = "lib-main";

		var name = document.createElement("div");
		name.className = "lib-name";
		name.textContent = group.name;
		name.title = group.name;
		main.appendChild(name);

		var first = metas[0];
		var metaEl = document.createElement("div");
		metaEl.className = "lib-meta";
		metaEl.textContent = metas.length + " Disketten · M3U-Liste · " +
			formatDate(first.updatedAt || first.addedAt);
		main.appendChild(metaEl);

		var badges = document.createElement("div");
		badges.className = "lib-badges";
		badges.appendChild(makeBadge("M3U · " + metas.length + " Disketten"));
		main.appendChild(badges);

		var disks = document.createElement("ul");
		disks.className = "lib-playlist-disks";
		metas.forEach(function(meta, idx) {
			var sub = document.createElement("li");
			sub.className = "lib-playlist-disk";
			var num = document.createElement("span");
			num.className = "lib-playlist-index";
			num.textContent = (idx + 1) + ".";
			var nm = document.createElement("span");
			nm.className = "lib-playlist-name";
			nm.textContent = meta.name;
			nm.title = meta.name;
			sub.appendChild(num);
			sub.appendChild(nm);
			for (var u = 0; u < 2; u++) {
				var d = state.drives[u];
				if (d && d.libraryId === meta.id) sub.appendChild(makeBadge("in DF" + u));
			}
			disks.appendChild(sub);
		});
		main.appendChild(disks);

		var actions = document.createElement("div");
		actions.className = "lib-actions";
		actions.appendChild(makeButton("→ DF0", "df0", "M3U-Satz ab Diskette 1 in DF0 einlegen"));
		actions.appendChild(makeButton("→ DF1", "df1", "M3U-Satz ab Diskette 1 in DF1 einlegen"));
		actions.appendChild(makeButton("Löschen", "delete", "Gesamten M3U-Satz aus der Bibliothek löschen", "btn-danger"));

		li.appendChild(main);
		li.appendChild(actions);
		els.list.appendChild(li);
	}

	function renderOwn() {
		if (!app || !els.list) return;
		var state = app.state;
		var available = !!state.storageAvailable;

		if (!available) {
			els.notice.hidden = false;
			els.notice.textContent = "IndexedDB ist nicht verfügbar" +
				(state.storageError ? " (" + state.storageError + ")" : "") +
				". Eigene Disketten können nicht dauerhaft gespeichert werden; geladene ADFs bleiben nur im Arbeitsspeicher der Laufwerke und können dort über „Export“ gesichert werden. Mitgelieferte Software oben bleibt nutzbar.";
		} else {
			els.notice.hidden = true;
			els.notice.textContent = "";
		}
		if (els.hint) els.hint.hidden = !available;

		while (els.list.firstChild) els.list.removeChild(els.list.firstChild);

		var lib = (state.library || []).filter(function(meta) { return !meta.bundledKey; });
		if (els.empty) els.empty.hidden = !(available && lib.length === 0);
		if (!available) return;

		var ordered = [];
		var groupsById = {};
		lib.forEach(function(meta) {
			if (meta.playlistId) {
				var g = groupsById[meta.playlistId];
				if (!g) {
					g = { id: meta.playlistId, name: meta.playlistName || "M3U-Liste", items: [] };
					groupsById[meta.playlistId] = g;
					ordered.push({ kind: "playlist", group: g });
				}
				g.items.push(meta);
			} else {
				ordered.push({ kind: "single", meta: meta });
			}
		});
		ordered.forEach(function(item) {
			if (item.kind === "playlist") renderPlaylistItem(item.group);
			else renderSingleItem(item.meta);
		});
	}

	function render() {
		renderBundled();
		renderOwn();
	}

	function init(a) {
		app = a;
		els.list = $("library-list");
		els.bundledList = $("bundled-list");
		els.empty = $("library-empty");
		els.notice = $("library-notice");
		els.hint = $("library-hint");

		els.list.addEventListener("click", function(ev) {
			var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-action]") : null;
			if (!btn) return;
			var li = btn.closest(".library-item");
			if (!li) return;
			var action = btn.getAttribute("data-action");
			var playlistId = li.getAttribute("data-playlist-id");
			if (playlistId) {
				if (action === "df0") app.mountPlaylistFromLibrary(0, playlistId);
				else if (action === "df1") app.mountPlaylistFromLibrary(1, playlistId);
				else if (action === "delete") app.deleteLibraryPlaylist(playlistId);
				return;
			}
			var id = li.getAttribute("data-id");
			if (action === "df0") app.mountFromLibrary(0, id);
			else if (action === "df1") app.mountFromLibrary(1, id);
			else if (action === "export") app.exportLibraryDisk(id);
			else if (action === "delete") app.deleteLibraryDisk(id);
		});

		if (els.bundledList) {
			els.bundledList.addEventListener("click", function(ev) {
				var btn = ev.target && ev.target.closest ? ev.target.closest("button[data-action]") : null;
				if (!btn) return;
				var card = btn.closest(".bundled-card");
				if (!card) return;
				var diskEl = btn.closest(".bundled-disk");
				var key = (diskEl && diskEl.getAttribute("data-disk-key")) || card.getAttribute("data-key");
				var entry = app.bundledEntry(key);
				if (entry) runBundled(key, btn.getAttribute("data-action"), entry);
			});
		}
	}

	return {
		init: init,
		render: render
	};
})();
