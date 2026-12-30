/*-------------------------------------------------------------------------
| A500 Lab - minimaler ZIP-Leser fuer ADF-Disketten in ZIP-Archiven
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Unterstuetzt werden ZIP-Archive mit den Kompressionsmethoden
|  0 = gespeichert (stored)
|  8 = Deflate (entpackt mit DecompressionStream("deflate-raw"))
| sowie mehrere Eintraege. Verschluesselte Archive, ZIP64 und andere
| Kompressionsmethoden werden mit einer verstaendlichen Meldung abgelehnt.
| Gesucht wird die erste ADF-Datei (.adf, bevorzugt 901.120 Bytes); gibt es
| keine .adf mit passender Groesse, wird ein Eintrag mit genau 901.120 Bytes
| verwendet. Enthaelt das Archiv eine M3U/M3U8-Liste, werden die darin
| genannten ADFs in Listenreihenfolge entpackt (extractPlaylist); ein Eintrag
| darf dabei auch ein verschachteltes ZIP mit einer ADF sein.
| Es wird kein Code Dritter verwendet.
-------------------------------------------------------------------------*/

var A500Zip = (function() {
	"use strict";

	var ADF_SIZE = 901120;

	function u16(dv, off) { return dv.getUint16(off, true); }
	function u32(dv, off) { return dv.getUint32(off, true); }

	function decodeName(bytes, start, length, utf8Flag) {
		var slice = bytes.subarray(start, start + length);
		try {
			if (typeof TextDecoder === "function")
				return new TextDecoder(utf8Flag ? "utf-8" : "utf-8").decode(slice);
		} catch (e) {}
		var s = "";
		for (var i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]);
		return s;
	}

	function basename(path) {
		var parts = String(path).split(/[\\\/]/);
		return parts[parts.length - 1];
	}

	/* Sieht der Puffer wie ein ZIP-Archiv aus? (Endung .zip oder Kennung PK) */
	function looksLikeZip(name, bytes) {
		if (/\.zip$/i.test(String(name || ""))) return true;
		return !!(bytes && bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B &&
			(bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07) &&
			(bytes[3] === 0x04 || bytes[3] === 0x06 || bytes[3] === 0x08));
	}

	function findEocd(dv, length) {
		var min = Math.max(0, length - 22 - 65535);
		for (var p = length - 22; p >= min; p--) {
			if (u32(dv, p) === 0x06054b50) return p;
		}
		return -1;
	}

	function readEntries(bytes) {
		var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		if (bytes.length < 22) throw new Error("Die ZIP-Datei ist zu klein oder beschädigt.");
		var eocd = findEocd(dv, bytes.length);
		if (eocd < 0) throw new Error("Die Datei ist kein gültiges ZIP-Archiv (Zentralverzeichnis nicht gefunden).");
		var total = u16(dv, eocd + 10);
		var cdSize = u32(dv, eocd + 12);
		var cdOffset = u32(dv, eocd + 16);
		if (total === 0xFFFF || cdOffset === 0xFFFFFFFF || cdSize === 0xFFFFFFFF)
			throw new Error("ZIP64-Archive werden nicht unterstützt.");
		if (cdOffset + cdSize > bytes.length)
			throw new Error("Die ZIP-Datei ist beschädigt (Zentralverzeichnis außerhalb der Datei).");

		var entries = [];
		var p = cdOffset;
		for (var i = 0; i < total; i++) {
			if (p + 46 > bytes.length || u32(dv, p) !== 0x02014b50)
				throw new Error("Die ZIP-Datei ist beschädigt (Eintrag " + (i + 1) + " ungültig).");
			var flags = u16(dv, p + 8);
			var method = u16(dv, p + 10);
			var crc = u32(dv, p + 16) >>> 0;
			var compSize = u32(dv, p + 20);
			var uncompSize = u32(dv, p + 24);
			var nameLen = u16(dv, p + 28);
			var extraLen = u16(dv, p + 30);
			var commentLen = u16(dv, p + 32);
			var localOffset = u32(dv, p + 42);
			var name = decodeName(bytes, p + 46, nameLen, (flags & 0x800) !== 0);
			entries.push({
				name: name,
				flags: flags,
				method: method,
				crc: crc,
				compSize: compSize,
				uncompSize: uncompSize,
				localOffset: localOffset,
				isDir: /\/$/.test(name)
			});
			p += 46 + nameLen + extraLen + commentLen;
		}
		return entries;
	}

	function ignoreEntry(entry) {
		if (entry.isDir) return true;
		var name = entry.name;
		var base = basename(name);
		if (!base || base.charAt(0) === ".") return true;             /* ._foo.adf, .DS_Store */
		if (/(^|\/)__MACOSX\//i.test(name)) return true;
		if (/(^|\/)\._/.test(name)) return true;
		return false;
	}

	function pickAdf(entries) {
		var files = entries.filter(function(e) { return !ignoreEntry(e); });
		var named = files.filter(function(e) { return /\.adf$/i.test(e.name); });
		var pool = named.length ? named : files;
		/* bevorzugt ein Eintrag mit genau 901.120 Bytes */
		for (var i = 0; i < pool.length; i++)
			if (pool[i].uncompSize === ADF_SIZE) return { entry: pool[i], count: named.length || 1 };
		if (named.length) return { entry: named[0], count: named.length };
		return { entry: null, count: 0 };
	}

	function extractEntry(bytes, entry) {
		return new Promise(function(resolve, reject) {
			if (entry.flags & 0x1) {
				reject(new Error("Verschlüsselte ZIP-Archive werden nicht unterstützt."));
				return;
			}
			if (entry.method !== 0 && entry.method !== 8) {
				reject(new Error("Nicht unterstützte ZIP-Kompressionsmethode (" + entry.method + "). Unterstützt werden nur „gespeichert“ und „Deflate“."));
				return;
			}
			if (entry.compSize === 0xFFFFFFFF || entry.uncompSize === 0xFFFFFFFF || entry.localOffset === 0xFFFFFFFF) {
				reject(new Error("ZIP64-Archive werden nicht unterstützt."));
				return;
			}
			var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
			var lo = entry.localOffset;
			if (lo + 30 > bytes.length || u32(dv, lo) !== 0x04034b50) {
				reject(new Error("Die ZIP-Datei ist beschädigt (lokaler Dateikopf fehlt)."));
				return;
			}
			var nameLen = u16(dv, lo + 26);
			var extraLen = u16(dv, lo + 28);
			var dataStart = lo + 30 + nameLen + extraLen;
			if (dataStart + entry.compSize > bytes.length) {
				reject(new Error("Die ZIP-Datei ist beschädigt (Datenbereich unvollständig)."));
				return;
			}
			var comp = bytes.subarray(dataStart, dataStart + entry.compSize);

			function finish(data) {
				var out = data instanceof Uint8Array ? data : new Uint8Array(data);
				if (entry.uncompSize && out.length !== entry.uncompSize) {
					reject(new Error("Die ZIP-Datei ist beschädigt (entpackte Größe stimmt nicht)."));
					return;
				}
				if (crc32(out) !== entry.crc) {
					reject(new Error("Die ZIP-Datei ist beschädigt (CRC32 stimmt nicht)."));
					return;
				}
				resolve(out);
			}

			if (entry.method === 0) {
				finish(comp.slice());
				return;
			}
			/* Deflate */
			if (typeof DecompressionStream !== "function") {
				reject(new Error("Dieser Browser kann Deflate-komprimierte ZIP-Dateien nicht entpacken (DecompressionStream fehlt). Bitte die ADF vorher entpacken."));
				return;
			}
			var stream, ab;
			try {
				stream = new Blob([comp]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
			} catch (e) {
				reject(new Error("Die ZIP-Datei konnte nicht entpackt werden: " + ((e && e.message) || e)));
				return;
			}
			new Response(stream).arrayBuffer().then(function(buffer) {
				finish(new Uint8Array(buffer));
			}, function(e) {
				reject(new Error("Die ZIP-Datei konnte nicht entpackt werden (beschädigt oder unbekanntes Format)."));
			});
		});
	}

	function pickM3u(entries) {
		var files = entries.filter(function(e) { return !ignoreEntry(e); });
		for (var i = 0; i < files.length; i++)
			if (/\.m3u8?$/i.test(files[i].name)) return files[i];
		return null;
	}

	/* Sucht eine M3U-Liste im Archiv und entpackt die dort genannten ADFs.
	   Liefert Promise<null> (keine M3U vorhanden) oder
	   Promise<{ m3uName, m3uPath, disks: [{ name, path, data }] }>. */
	function extractPlaylist(bytes) {
		return new Promise(function(resolve, reject) {
			var entries;
			try {
				entries = readEntries(bytes);
			} catch (e) { reject(e); return; }
			var m3uEntry = pickM3u(entries);
			if (!m3uEntry) { resolve(null); return; }
			var m3uName = basename(m3uEntry.name);
			extractEntry(bytes, m3uEntry).then(function(m3uBytes) {
				var text = A500M3u.decode(m3uBytes);
				var lines = A500M3u.parse(text);
				if (!lines.length) {
					reject(new Error("Die M3U-Liste „" + m3uName + "“ enthält keine Einträge."));
					return;
				}
				var files = entries.filter(function(e) {
					return !ignoreEntry(e) && e !== m3uEntry;
				}).map(function(e) {
					return { path: e.name, entry: e };
				});
				var resolved = A500M3u.resolve(m3uEntry.name, lines, files);
				if (resolved.missing.length) {
					reject(new Error("Die M3U-Liste „" + m3uName + "“ verweist auf Dateien, die im ZIP fehlen: " +
						resolved.missing.join(", ") + "."));
					return;
				}
				var disks = [];
				var chain = Promise.resolve();
				resolved.matched.forEach(function(m) {
					chain = chain.then(function() {
						var entry = m.file.entry;
						var diskName = basename(m.file.path);
						return extractEntry(bytes, entry).then(function(data) {
							if (looksLikeZip(diskName, data)) {
								return extractAdf(data).then(function(inner) {
									disks.push({ name: inner.adfName, path: m.file.path, data: inner.data });
								}, function(e) {
									throw new Error("„" + diskName + "“ im ZIP: " + ((e && e.message) || e));
								});
							}
							if (data.length !== ADF_SIZE) {
								throw new Error("„" + diskName + "“ im ZIP ist keine gültige ADF-Diskette (erwartet " +
									ADF_SIZE.toLocaleString("de-DE") + " Bytes, erhalten " +
									(data.length || 0).toLocaleString("de-DE") + ").");
							}
							disks.push({ name: diskName, path: m.file.path, data: data });
						});
					});
				});
				return chain.then(function() {
					resolve({ m3uName: m3uName, m3uPath: m3uEntry.name, disks: disks });
				});
			}, reject).catch(reject);
		});
	}

	/* Liefert Promise<{ adfName, data: Uint8Array, adfCount }>.
	   adfCount = Anzahl der .adf-Einträge im Archiv (zur Hinweisanzeige). */
	function extractAdf(bytes) {
		return new Promise(function(resolve, reject) {
			var entries;
			try {
				entries = readEntries(bytes);
			} catch (e) { reject(e); return; }
			var picked = pickAdf(entries);
			if (!picked.entry) {
				reject(new Error("Die ZIP-Datei enthält keine ADF-Diskette (.adf)."));
				return;
			}
			extractEntry(bytes, picked.entry).then(function(data) {
				resolve({ adfName: basename(picked.entry.name), data: data, adfCount: picked.count });
			}, reject);
		});
	}

	return {
		looksLikeZip: looksLikeZip,
		extractAdf: extractAdf,
		extractPlaylist: extractPlaylist
	};
})();
