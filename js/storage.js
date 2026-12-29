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
| Datenbank "a500lab", Version 1:
|   disks    (keyPath "id")  { id, name, size, crc32, addedAt, updatedAt, data: Uint8Array }
|   settings (keyPath "key") { key, value }
|
| Ist IndexedDB nicht verfuegbar (z. B. vom Browser auf file:// blockiert),
| meldet open() available=false mit Begruendung; die Oberflaeche laeuft dann
| ohne dauerhafte Bibliothek weiter.
-------------------------------------------------------------------------*/

var A500Storage = (function() {
	"use strict";

	var DB_NAME = "a500lab";
	var DB_VERSION = 1;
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
					if (!d.objectStoreNames.contains("disks")) d.createObjectStore("disks", { keyPath: "id" });
					if (!d.objectStoreNames.contains("settings")) d.createObjectStore("settings", { keyPath: "key" });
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
			addedAt: rec.addedAt || 0,
			updatedAt: rec.updatedAt || rec.addedAt || 0,
			/* Schluessel eines mitgelieferten Titels (z. B. "amos", "hexlab") oder null */
			bundledKey: rec.bundledKey || null
		};
	}

	/*--------------------------------------------------------------- Laufwerks-Images */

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
			addedAt: now,
			updatedAt: now,
			bundledKey: entry.bundledKey || null,
			data: data
		};
		if (!rec.bundledKey) delete rec.bundledKey;
		return run("disks", "readwrite", function(s) { return s.add(rec); }).then(function() { return rec; });
	}

	function updateDiskData(id, data, crc32) {
		if (!available || !db) return Promise.reject(unavailable());
		var bytes = toBytes(data);
		var now = Date.now();
		return run("disks", "readwrite", function(s) { return s.get(id); }).then(function(rec) {
			if (!rec) throw new Error("Diskette ist nicht mehr in der Bibliothek.");
			rec.data = bytes;
			rec.size = bytes.length;
			rec.crc32 = (crc32 === undefined ? rec.crc32 : crc32) >>> 0;
			rec.updatedAt = now;
			return run("disks", "readwrite", function(s) { return s.put(rec); }).then(function() { return rec; });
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
		return run("disks", "readwrite", function(s) { return s.delete(id); });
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
		setSetting: setSetting
	};
})();
