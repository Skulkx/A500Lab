/*-------------------------------------------------------------------------
| A500 Lab - Persistenz mit IndexedDB (ADF-Bibliothek und Einstellungen)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Datenbank "a500lab", Version 2:
|   disks        (keyPath "id")       { id, name, size, crc32, sha256, addedAt, updatedAt, data: Uint8Array }
|   diskVersions (keyPath "sha256")   { sha256, size, addedAt, data: Uint8Array }
|   snapshots    (keyPath "slot")     { slot, savedAt, size, label, profile, rom, disks, refs, data: Uint8Array }
|   settings     (keyPath "key")      { key, value }
|
| Disketten-Versionen werden nur von Snapshots referenziert und enthalten
| niemals die Snapshot-Datei selbst. Snapshots speichern ausschliesslich
| Verweise (Name, Groesse, SHA-256) auf diese Fassungen.
|
| Ist IndexedDB nicht verfuegbar (z. B. vom Browser auf file:// blockiert),
| meldet open() available=false mit Begruendung; die Oberflaeche laeuft dann
| ohne dauerhafte Bibliothek weiter.
-------------------------------------------------------------------------*/

var A500Storage = (function() {
	"use strict";

	var DB_NAME = "a500lab";
	var DB_VERSION = 2;
	var OPEN_TIMEOUT_MS = 2500;

	var db = null;
	var available = false;
	var lastError = null;

	function toBytes(value) {
		if (!value) return new Uint8Array(0);
		if (value instanceof Uint8Array) return value;
		if (value instanceof ArrayBuffer) return new Uint8Array(value);
		if (value.buffer instanceof ArrayBuffer) return new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength || value.length);
		return new Uint8Array(value);
	}

	function newId() {
		return "d" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
	}

	/* Oeffnet die Datenbank. Liefert immer ein Promise<{available, error?}>. */
	function open() {
		return new Promise(function(resolve) {
			if (available && db) { resolve({ available: true }); return; }
			if (!window.indexedDB) {
				lastError = "Dieser Browser stellt kein IndexedDB bereit.";
				resolve({ available: false, error: lastError });
				return;
			}
			var settled = false;
			var timer = null;
			var req;
			try {
				req = window.indexedDB.open(DB_NAME, DB_VERSION);
			} catch (e) {
				lastError = (e && e.message) ? e.message : "IndexedDB konnte nicht geöffnet werden.";
				resolve({ available: false, error: lastError });
				return;
			}

			timer = setTimeout(function() {
				if (settled) return;
				settled = true;
				lastError = "IndexedDB hat nicht rechtzeitig geantwortet (auf file:// manchmal blockiert).";
				resolve({ available: false, error: lastError });
			}, OPEN_TIMEOUT_MS);

			req.onupgradeneeded = function() {
				var d = req.result;
				try {
					var disks;
					if (!d.objectStoreNames.contains("disks")) disks = d.createObjectStore("disks", { keyPath: "id" });
					else disks = req.transaction.objectStore("disks");
					if (disks && !disks.indexNames.contains("sha256")) disks.createIndex("sha256", "sha256", { unique: false });
					if (!d.objectStoreNames.contains("settings")) d.createObjectStore("settings", { keyPath: "key" });
					if (!d.objectStoreNames.contains("diskVersions")) d.createObjectStore("diskVersions", { keyPath: "sha256" });
					if (!d.objectStoreNames.contains("snapshots")) d.createObjectStore("snapshots", { keyPath: "slot" });
				} catch (e) {
					lastError = (e && e.message) ? e.message : "Datenbankstruktur konnte nicht angelegt werden.";
				}
			};

			req.onsuccess = function() {
				var d = req.result;
				if (settled) { try { d.close(); } catch (e) {} return; }
				settled = true;
				clearTimeout(timer);
				db = d;
				available = true;
				lastError = null;
				db.onversionchange = function() {
					try { db.close(); } catch (e) {}
					db = null;
					available = false;
				};
				db.onclose = function() {
					db = null;
					available = false;
				};
				resolve({ available: true });
			};

			req.onerror = function() {
				if (settled) return;
				settled = true;
				clearTimeout(timer);
				lastError = (req.error && req.error.message) ? req.error.message : "IndexedDB konnte nicht geöffnet werden.";
				resolve({ available: false, error: lastError });
			};

			req.onblocked = function() {
				/* Eine andere Instanz blockiert das Upgrade; auf onsuccess/Timeout warten. */
				lastError = "IndexedDB ist durch eine andere Seite blockiert.";
			};
		});
	}

	function unavailable() {
		var e = new Error(lastError || "IndexedDB ist nicht verfügbar.");
		e.code = "A500_STORAGE_UNAVAILABLE";
		return e;
	}

	/* Fuehrt eine Transaktion aus. work(store) gibt einen IDBRequest zurueck, dessen
	   result nach t.oncomplete aufgeloest wird. */
	function run(storeName, mode, work) {
		return new Promise(function(resolve, reject) {
			if (!available || !db) { reject(unavailable()); return; }
			var t;
			try {
				t = db.transaction(storeName, mode);
			} catch (e) { reject(e); return; }
			var store = t.objectStore(storeName);
			var req;
			try { req = work(store); } catch (e) { reject(e); return; }
			t.oncomplete = function() { resolve(req ? req.result : undefined); };
			t.onerror = function() { reject(t.error || (req && req.error) || new Error("IndexedDB-Transaktion fehlgeschlagen.")); };
			t.onabort = function() { reject(t.error || new Error("IndexedDB-Transaktion abgebrochen.")); };
		});
	}

	function metaOf(rec) {
		return {
			id: rec.id,
			name: rec.name,
			size: rec.size,
			crc32: rec.crc32 >>> 0,
			sha256: rec.sha256 || "",
			addedAt: rec.addedAt || 0,
			updatedAt: rec.updatedAt || rec.addedAt || 0,
			/* Schluessel eines mitgelieferten Titels (z. B. "amos", "hexlab") oder null */
			bundledKey: rec.bundledKey || null,
			/* Zugehoerigkeit zu einer M3U-Liste (Mehrdisketten-Satz) oder null */
			playlistId: rec.playlistId || null,
			playlistName: rec.playlistName || "",
			playlistIndex: (typeof rec.playlistIndex === "number") ? rec.playlistIndex : 0
		};
	}

	/*--------------------------------------------------------------- Laufwerks-Images */

	/* Bewahrt eine aeltere Diskettenfassung nur dann auf, wenn ein lokaler
	   Snapshot sie referenziert. Mehrere Snapshots teilen sich diese eine Kopie. */
	function snapshotUsesHash(sha256) {
		if (!sha256 || !available || !db) return Promise.resolve(false);
		return run("snapshots", "readonly", function(s) { return s.getAll(); }).then(function(all) {
			for (var i = 0; i < (all || []).length; i++) {
				var refs = all[i].refs || [];
				if (refs.indexOf(sha256) >= 0) return true;
			}
			return false;
		});
	}

	function preserveRecordVersion(rec) {
		if (!rec || !rec.sha256 || !rec.data) return Promise.resolve(false);
		var sha = rec.sha256;
		return snapshotUsesHash(sha).then(function(used) {
			if (!used) return false;
			return run("diskVersions", "readonly", function(s) { return s.get(sha); }).then(function(existing) {
				if (existing) return false;
				var bytes = toBytes(rec.data);
				var record = { sha256: sha, size: bytes.length, addedAt: Date.now(), data: bytes };
				return run("diskVersions", "readwrite", function(s) { return s.put(record); }).then(function() { return true; });
			});
		});
	}

	function listDisks() {
		if (!available || !db) return Promise.resolve([]);
		return run("disks", "readonly", function(s) { return s.getAll(); }).then(function(all) {
			var out = (all || []).map(metaOf);
			out.sort(function(a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
			return out;
		});
	}

	function getDisk(id) {
		if (!available || !db) return Promise.resolve(null);
		return run("disks", "readonly", function(s) { return s.get(id); }).then(function(rec) {
			if (!rec) return null;
			rec.data = toBytes(rec.data);
			rec.crc32 = rec.crc32 >>> 0;
			return rec;
		});
	}

	function addDisk(entry) {
		if (!available || !db) return Promise.reject(unavailable());
		var now = Date.now();
		var data = toBytes(entry.data);
		var rec = {
			id: entry.id || newId(),
			name: entry.name || "diskette.adf",
			size: data.length,
			crc32: (entry.crc32 === undefined ? 0 : entry.crc32) >>> 0,
			sha256: entry.sha256 || "",
			addedAt: now,
			updatedAt: now,
			bundledKey: entry.bundledKey || null,
			playlistId: entry.playlistId || null,
			playlistName: entry.playlistName || "",
			playlistIndex: (typeof entry.playlistIndex === "number") ? entry.playlistIndex : 0,
			data: data
		};
		if (!rec.bundledKey) delete rec.bundledKey;
		if (!rec.playlistId) { delete rec.playlistId; delete rec.playlistName; delete rec.playlistIndex; }
		return run("disks", "readwrite", function(s) { return s.add(rec); }).then(function() { return rec; });
	}

	function updateDiskData(id, data, crc32, sha256) {
		if (!available || !db) return Promise.reject(unavailable());
		var bytes = toBytes(data);
		var now = Date.now();
		return run("disks", "readonly", function(s) { return s.get(id); }).then(function(rec) {
			if (!rec) throw new Error("Diskette ist nicht mehr in der Bibliothek.");
			var preserve = (rec.sha256 && rec.sha256 !== sha256) ? preserveRecordVersion(rec) : Promise.resolve(false);
			return preserve.then(function() {
				rec.data = bytes;
				rec.size = bytes.length;
				rec.crc32 = (crc32 === undefined ? rec.crc32 : crc32) >>> 0;
				rec.sha256 = sha256 || "";
				rec.updatedAt = now;
				return run("disks", "readwrite", function(s) { return s.put(rec); }).then(function() { return rec; });
			});
		});
	}

	/* Markiert eine bereits vorhandene Kopie als mitgelieferten Titel (Migration
	   alter AMOS-Bestaende, die vor der Bibliotheks-Neustrukturierung angelegt wurden). */
	function setDiskBundled(id, bundledKey) {
		if (!available || !db) return Promise.reject(unavailable());
		return run("disks", "readwrite", function(s) { return s.get(id); }).then(function(rec) {
			if (!rec) throw new Error("Diskette ist nicht mehr in der Bibliothek.");
			rec.bundledKey = bundledKey || null;
			if (!rec.bundledKey) delete rec.bundledKey;
			return run("disks", "readwrite", function(s) { return s.put(rec); }).then(function() { return rec; });
		});
	}

	function deleteDisk(id) {
		if (!available || !db) return Promise.reject(unavailable());
		return run("disks", "readonly", function(s) { return s.get(id); }).then(function(rec) {
			if (!rec) return null;
			return preserveRecordVersion(rec);
		}).then(function() {
			return run("disks", "readwrite", function(s) { return s.delete(id); });
		});
	}

	/*--------------------------------------------------------------- Einstellungen */

	function getSetting(key, fallback) {
		if (!available || !db) return Promise.resolve(fallback);
		return run("settings", "readonly", function(s) { return s.get(key); }).then(function(rec) {
			return rec ? rec.value : fallback;
		});
	}

	function setSetting(key, value) {
		if (!available || !db) return Promise.reject(unavailable());
		return run("settings", "readwrite", function(s) { return s.put({ key: key, value: value }); });
	}

	/*---------------------------------------------------------------*/
	/* Disketten-Versionen (fuer Snapshots, ohne Disketten im Snapshot) */

	function setDiskSha(id, sha256) {
		if (!available || !db) return Promise.reject(unavailable());
		return run("disks", "readonly", function(s) { return s.get(id); }).then(function(rec) {
			if (!rec) return null;
			rec.sha256 = sha256 || "";
			return run("disks", "readwrite", function(s) { return s.put(rec); }).then(function() { return rec; });
		});
	}

	function getDiskVersion(sha256) {
		if (!available || !db || !sha256) return Promise.resolve(null);
		return run("diskVersions", "readonly", function(s) { return s.get(sha256); }).then(function(rec) {
			if (!rec) return null;
			rec.data = toBytes(rec.data);
			return rec;
		});
	}

	function getDiskBySha(sha256) {
		if (!available || !db || !sha256) return Promise.resolve(null);
		return run("disks", "readonly", function(s) { return s.index("sha256").get(sha256); }).then(function(rec) {
			if (!rec) return null;
			rec.data = toBytes(rec.data);
			rec.crc32 = rec.crc32 >>> 0;
			return rec;
		});
	}

	/* Sucht eine Fassung zuerst in den aufbewahrten Versionen, dann unter den
	   aktuellen Bibliothekseintraegen. Liefert { sha256, size, data, source }. */
	function findDiskContent(sha256, size) {
		if (!available || !db || !sha256) return Promise.resolve(null);
		return getDiskVersion(sha256).then(function(v) {
			if (v && (!size || v.size === size)) return { sha256: sha256, size: v.size, data: v.data, source: "version" };
			return getDiskBySha(sha256).then(function(rec) {
				if (!rec || (size && rec.size !== size)) return null;
				return { sha256: sha256, size: rec.size, data: rec.data, source: "library" };
			});
		});
	}

	/* Legt eine Diskette unter ihrem Hash ab, falls sie nicht schon als aktuelle
	   Bibliotheksfassung existiert. So teilen sich alle Snapshots eine Kopie. */
	function ensureDiskVersion(sha256, data, size) {
		if (!available || !db) return Promise.reject(unavailable());
		if (!sha256) return Promise.reject(new Error("Diskette ohne SHA-256 kann nicht referenziert werden."));
		var bytes = toBytes(data);
		return getDiskVersion(sha256).then(function(v) {
			if (v) return { sha256: sha256, stored: false, source: "version" };
			return getDiskBySha(sha256).then(function(rec) {
				if (rec && rec.size === bytes.length) return { sha256: sha256, stored: false, source: "library" };
				return run("diskVersions", "readonly", function(s) { return s.get(sha256); }).then(function(existing) {
					if (existing) return { sha256: sha256, stored: false, source: "version" };
					var record = { sha256: sha256, size: bytes.length, addedAt: Date.now(), data: bytes };
					return run("diskVersions", "readwrite", function(s) { return s.put(record); }).then(function() {
						return { sha256: sha256, stored: true, source: "version" };
					});
				});
			});
		});
	}

	function listDiskVersions() {
		if (!available || !db) return Promise.resolve([]);
		return run("diskVersions", "readonly", function(s) { return s.getAllKeys(); }).then(function(keys) {
			return keys || [];
		});
	}

	function gcDiskVersions(keepHashes) {
		if (!available || !db) return Promise.resolve(0);
		var keep = {};
		(keepHashes || []).forEach(function(h) { if (h) keep[h] = true; });
		return new Promise(function(resolve, reject) {
			var removed = 0, t;
			try { t = db.transaction("diskVersions", "readwrite"); } catch (e) { reject(e); return; }
			var store = t.objectStore("diskVersions");
			var req;
			try { req = store.getAllKeys(); } catch (e) { reject(e); return; }
			req.onsuccess = function() {
				var keys = req.result || [];
				for (var i = 0; i < keys.length; i++) {
					if (!keep[keys[i]]) { store.delete(keys[i]); removed++; }
				}
			};
			t.oncomplete = function() { resolve(removed); };
			t.onerror = function() { reject(t.error || new Error("Aufraeumen der Disk-Versionen fehlgeschlagen.")); };
			t.onabort = function() { reject(t.error || new Error("Aufraeumen der Disk-Versionen abgebrochen.")); };
		});
	}

	/*---------------------------------------------------------------*/
	/* Snapshots: drei feste Slots, Daten als ArrayBuffer/Uint8Array */

	function snapshotMeta(rec) {
		return {
			slot: rec.slot,
			savedAt: rec.savedAt || 0,
			size: rec.size || 0,
			label: rec.label || "",
			profile: rec.profile || "",
			rom: rec.rom || null,
			disks: (rec.disks || []).map(function(d) { return d ? { unit: d.unit, name: d.name, size: d.size, sha256: d.sha256 } : null; }),
			refs: (rec.refs || []).slice()
		};
	}

	function listSnapshots() {
		if (!available || !db) return Promise.resolve([]);
		return run("snapshots", "readonly", function(s) { return s.getAll(); }).then(function(all) {
			return (all || []).map(snapshotMeta).sort(function(a, b) { return a.slot - b.slot; });
		});
	}

	function getSnapshot(slot) {
		if (!available || !db) return Promise.resolve(null);
		return run("snapshots", "readonly", function(s) { return s.get(slot | 0); }).then(function(rec) {
			if (!rec) return null;
			rec.data = toBytes(rec.data);
			return rec;
		});
	}

	function saveSnapshot(slot, rec) {
		if (!available || !db) return Promise.reject(unavailable());
		slot = slot | 0;
		if (slot < 1 || slot > 3) return Promise.reject(new Error("Unbekannter Snapshot-Slot."));
		var data = toBytes(rec.data);
		var record = {
			slot: slot,
			savedAt: rec.savedAt || Date.now(),
			size: data.length,
			label: rec.label || "",
			profile: rec.profile || "",
			rom: rec.rom || null,
			disks: rec.disks || [],
			refs: rec.refs || [],
			data: data
		};
		return run("snapshots", "readwrite", function(s) { return s.put(record); }).then(function() {
			return snapshotMeta(record);
		});
	}

	function deleteSnapshot(slot) {
		if (!available || !db) return Promise.reject(unavailable());
		return run("snapshots", "readwrite", function(s) { return s.delete(slot | 0); });
	}

	return {
		open: open,
		isAvailable: function() { return available; },
		getError: function() { return lastError; },
		toBytes: toBytes,
		listDisks: listDisks,
		getDisk: getDisk,
		addDisk: addDisk,
		updateDiskData: updateDiskData,
		setDiskBundled: setDiskBundled,
		deleteDisk: deleteDisk,
		getSetting: getSetting,
		setSetting: setSetting,
		setDiskSha: setDiskSha,
		getDiskVersion: getDiskVersion,
		getDiskBySha: getDiskBySha,
		findDiskContent: findDiskContent,
		ensureDiskVersion: ensureDiskVersion,
		listDiskVersions: listDiskVersions,
		gcDiskVersions: gcDiskVersions,
		listSnapshots: listSnapshots,
		getSnapshot: getSnapshot,
		saveSnapshot: saveSnapshot,
		deleteSnapshot: deleteSnapshot
	};
})();
