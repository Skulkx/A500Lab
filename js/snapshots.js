/*-------------------------------------------------------------------------
| A500 Lab - Snapshot-Dateiformat (.a500snap)
|
| Eine Datei enthaelt ausschliesslich den Maschinenzustand, Metadaten und
| Verweise auf Disketten (Name, Groesse, SHA-256). Disketteninhalte sind
| weder direkt noch komprimiert Bestandteil der Datei.
|
| Aufbau (little endian):
|   0  "A500SNP1"       8 Bytes Kennung + Formatversion
|   8  uint32           Container-Version (1)
|  12  uint32           Laenge des JSON-Kopfs
|  16  uint32           Laenge des Binaerkoerpers
|  20  uint32           CRC32 ueber den Binaerkoerper
|  24  JSON-Kopf        UTF-8: Metadaten, state.jsonLength, state.bins[]
|  ..  Binaerkoerper    UTF-8-Zustands-JSON, danach die Typed-Array-Bloecke
--------------------------------------------------------------------------*/

var A500SnapshotCodec = (function() {
	"use strict";

	var MAGIC = "A500SNP1";
	var CONTAINER_VERSION = 1;
	var MAX_FILE = 24 * 1024 * 1024;
	var MAX_HEADER = 1024 * 1024;
	var MAX_BINS = 4096;
	var TYPES = {
		Uint8Array: typeof Uint8Array !== "undefined" ? Uint8Array : null,
		Int8Array: typeof Int8Array !== "undefined" ? Int8Array : null,
		Uint16Array: typeof Uint16Array !== "undefined" ? Uint16Array : null,
		Int16Array: typeof Int16Array !== "undefined" ? Int16Array : null,
		Uint32Array: typeof Uint32Array !== "undefined" ? Uint32Array : null,
		Int32Array: typeof Int32Array !== "undefined" ? Int32Array : null,
		Float32Array: typeof Float32Array !== "undefined" ? Float32Array : null,
		Float64Array: typeof Float64Array !== "undefined" ? Float64Array : null
	};

	function toBytes(value) {
		if (value instanceof Uint8Array) return value;
		if (value instanceof ArrayBuffer) return new Uint8Array(value);
		if (value && value.buffer instanceof ArrayBuffer) return new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength || value.length);
		throw new Error("Ungültiger Snapshot-Puffer.");
	}

	function encodeText(text) {
		if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text);
		var s = unescape(encodeURIComponent(text));
		var out = new Uint8Array(s.length);
		for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
		return out;
	}

	function decodeText(bytes) {
		if (typeof TextDecoder !== "undefined") return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
		var s = "";
		for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
		try { return decodeURIComponent(escape(s)); } catch (e) { throw new Error("Der Snapshot-Kopf ist kein gültiges UTF-8."); }
	}

	function u32(view, off) { return view.getUint32(off, true); }

	function viewType(value) {
		if (!ArrayBuffer.isView(value) || value instanceof DataView) return null;
		var name = Object.prototype.toString.call(value).slice(8, -1);
		return TYPES[name] && TYPES[name].BYTES_PER_ELEMENT ? name : null;
	}

	/* Ersetzt Typed Arrays durch Verweise in den Binaerkoerper. */
	function packValue(value, sections) {
		if (value === null) return null;
		var t = typeof value;
		if (t === "string" || t === "boolean") return value;
		if (t === "number") {
			if (isFinite(value)) return value;
			return { $a500num: String(value) };
		}
		if (t === "undefined") return null;
		if (ArrayBuffer.isView(value) && !(value instanceof DataView)) {
			var type = viewType(value);
			if (!type) throw new Error("Nicht unterstützter Typ im Zustand: " + Object.prototype.toString.call(value));
			var raw = new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
			var index = sections.length;
			sections.push({ type: type, bytes: raw });
			return { $a500bin: index };
		}
		if (Array.isArray(value)) {
			var arr = new Array(value.length);
			for (var i = 0; i < value.length; i++) arr[i] = packValue(value[i], sections);
			return arr;
		}
		if (t === "object") {
			var out = {};
			for (var k in value) {
				if (!Object.prototype.hasOwnProperty.call(value, k)) continue;
				if (typeof value[k] === "function") throw new Error("Funktion im Zustand kann nicht gespeichert werden.");
				out[k] = packValue(value[k], sections);
			}
			return out;
		}
		throw new Error("Nicht speicherbarer Wert im Zustand: " + t);
	}

	function unpackValue(value, chunks) {
		if (value === null || typeof value !== "object") return value;
		if (Array.isArray(value)) {
			for (var i = 0; i < value.length; i++) value[i] = unpackValue(value[i], chunks);
			return value;
		}
		if (Object.prototype.hasOwnProperty.call(value, "$a500num")) {
			return Number(value.$a500num);
		}
		if (Object.prototype.hasOwnProperty.call(value, "$a500bin")) {
			var idx = value.$a500bin | 0;
			var c = chunks[idx];
			if (!c) throw new Error("Fehlender Binaerblock im Snapshot.");
			return c;
		}
		for (var k in value) if (Object.prototype.hasOwnProperty.call(value, k))
			value[k] = unpackValue(value[k], chunks);
		return value;
	}

	function encode(meta, state) {
		if (!meta || typeof meta !== "object") throw new Error("Snapshot-Metadaten fehlen.");
		var sections = [];
		var packed = packValue(state, sections);
		if (sections.length > MAX_BINS) throw new Error("Der Zustand besteht aus zu vielen Teilblöcken.");
		var stateJson = encodeText(JSON.stringify(packed));
		var header = {};
		for (var k in meta) if (Object.prototype.hasOwnProperty.call(meta, k)) header[k] = meta[k];
		header.schema = CONTAINER_VERSION;
		header.state = {
			jsonLength: stateJson.length,
			bins: sections.map(function(s) { return { type: s.type, length: s.bytes.length }; })
		};
		/* Doppelte Metadaten innerhalb des Kopfes gibt es nicht; meta.drives ist die Diskliste. */
		var headerJson = encodeText(JSON.stringify(header));
		if (headerJson.length > MAX_HEADER) throw new Error("Der Snapshot-Kopf ist zu groß.");
		var bodyLength = stateJson.length;
		for (var b = 0; b < sections.length; b++) bodyLength += sections[b].bytes.length;
		var total = 24 + headerJson.length + bodyLength;
		if (total > MAX_FILE) throw new Error("Der Snapshot ist zu groß.");
		var out = new Uint8Array(total);
		for (var m = 0; m < 8; m++) out[m] = MAGIC.charCodeAt(m);
		var dv = new DataView(out.buffer);
		dv.setUint32(8, CONTAINER_VERSION, true);
		dv.setUint32(12, headerJson.length, true);
		dv.setUint32(16, bodyLength, true);
		var pos = 24;
		out.set(headerJson, pos); pos += headerJson.length;
		var bodyStart = pos;
		out.set(stateJson, pos); pos += stateJson.length;
		for (var s = 0; s < sections.length; s++) {
			out.set(sections[s].bytes, pos);
			pos += sections[s].bytes.length;
		}
		dv.setUint32(20, crc32(out.subarray(bodyStart, bodyStart + bodyLength)) >>> 0, true);
		return out;
	}

	function decode(input) {
		var bytes = toBytes(input);
		if (bytes.length < 24) throw new Error("Die Datei ist kein gültiger A500-Snapshot (zu kurz).");
		for (var m = 0; m < 8; m++)
			if (bytes[m] !== MAGIC.charCodeAt(m)) throw new Error("Die Datei ist kein A500-Snapshot (falsche Kennung).");
		var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
		var ver = u32(dv, 8);
		if (ver !== CONTAINER_VERSION) throw new Error("Diese Snapshot-Formatversion wird nicht unterstützt (gefunden: " + ver + ").");
		var headerLen = u32(dv, 12), bodyLen = u32(dv, 16), bodyCrc = u32(dv, 20);
		if (headerLen < 2 || headerLen > MAX_HEADER) throw new Error("Der Snapshot-Kopf ist ungültig.");
		if (bodyLen > MAX_FILE || 24 + headerLen + bodyLen !== bytes.length) throw new Error("Der Snapshot ist unvollständig oder beschädigt.");
		var headerBytes = bytes.subarray(24, 24 + headerLen);
		var body = bytes.subarray(24 + headerLen, 24 + headerLen + bodyLen);
		var actualCrc = crc32(body) >>> 0;
		if (actualCrc !== bodyCrc) throw new Error("Die Prüfsumme des Snapshots stimmt nicht. Die Datei ist beschädigt.");
		var header;
		try { header = JSON.parse(decodeText(headerBytes)); }
		catch (e) { throw new Error("Der Snapshot-Kopf konnte nicht gelesen werden."); }
		if (!header || header.schema !== CONTAINER_VERSION || !header.state)
			throw new Error("Der Snapshot-Kopf ist unvollständig.");
		if (header.profile !== "a500-pal-68000-ocs-512k-512k")
			throw new Error("Der Snapshot gehört nicht zu einem A500 mit PAL, 68000, OCS und 512 KiB Chip- plus 512 KiB Slow-RAM.");
		var jsonLen = header.state.jsonLength | 0;
		var bins = header.state.bins;
		if (!Array.isArray(bins) || bins.length > MAX_BINS) throw new Error("Die Blockliste des Snapshots ist ungültig.");
		var expected = jsonLen;
		for (var i = 0; i < bins.length; i++) {
			if (!bins[i] || !TYPES[bins[i].type] || !(bins[i].length >= 0)) throw new Error("Unbekannter Blocktyp im Snapshot.");
			expected += bins[i].length | 0;
		}
		if (expected !== bodyLen) throw new Error("Die Blocklängen im Snapshot passen nicht.");
		var stateJson;
		try { stateJson = JSON.parse(decodeText(body.subarray(0, jsonLen))); }
		catch (e) { throw new Error("Der Zustand im Snapshot konnte nicht gelesen werden."); }
		var pos = jsonLen, chunks = [];
		for (var b = 0; b < bins.length; b++) {
			var info = bins[b], Ctor = TYPES[info.type], len = info.length | 0;
			if (len % Ctor.BYTES_PER_ELEMENT !== 0) throw new Error("Blockgröße im Snapshot ist ungültig.");
			var copy = new Uint8Array(len);
			copy.set(body.subarray(pos, pos + len));
			pos += len;
			chunks.push(new Ctor(copy.buffer));
		}
		var state = unpackValue(stateJson, chunks);
		return { meta: header, state: state };
	}

	return {
		MAGIC: MAGIC,
		encode: encode,
		decode: decode
	};
})();
