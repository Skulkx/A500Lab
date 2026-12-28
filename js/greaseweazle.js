/*-------------------------------------------------------------------------
| A500 Lab - eigenes Diskettenlaufwerk ueber Greaseweazle (Web Serial)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Verbindet ein echtes 3,5-Zoll-DD-Laufwerk (80 Spuren, doppelseitig) am
| Greaseweazle-Adapter ueber die Web-Serial-API des Browsers mit A500 Lab:
|   - "Diskette einlesen": liest beide Seiten aller 80 Spuren als Flux ein,
|     dekodiert das AmigaDOS-DD-Format (MFM, 11 Sektoren je Spur) und liefert
|     ein ADF-Image (901.120 Bytes) fuer die Bibliothek bzw. DF0/DF1.
|   - "Diskette schreiben": schreibt ein ADF aus DF0/DF1 Spur fuer Spur als
|     MFM-Flux auf die echte Diskette und prueft optional das Ergebnis.
|
| Protokoll (Greaseweazle-Firmware, USB-CDC, Pakete [cmd, len, payload...],
| Antwort [cmd, ack, daten...]): GetInfo, Reset, GetParams, SetBusType,
| Select/Deselect, Motor, Seek, Head, GetPin (TRK0), ReadFlux, WriteFlux,
| GetFluxStatus. Flux-Stream-Kodierung (28-Bit-Werte, Space-/Index-Opcodes)
| und das Flux-PLL-/MFM-Verfahren (AmigaDOS-Codec) folgen der oeffentlichen
| Greaseweazle-Referenz von Keir Fraser (Public Domain / Unlicense,
| https://github.com/keirf/greaseweazle); der Code hier ist eine eigene
| JavaScript-Umsetzung. Siehe docs/greaseweazle.md.
|
| Die Web-Serial-API gibt es nur in Chromium-Browsern (Chrome, Edge) in einem
| sicheren Kontext (file://, http://127.0.0.1 oder https). Fehlt sie, bleibt
| supported = false und die Oberflaeche zeigt einen Hinweis.
|
| Hinweis: Gemaess Projektvorgabe bleibt der SAE-Kern unveraendert; SAE kann
| nur mit Disk-Images arbeiten. Daher ist das echte Laufwerk als Quelle und
| Ziel fuer ADF-Images angebunden (kein Echtzeit-FloppyBridge).
--------------------------------------------------------------------------*/

var A500Greaseweazle = (function() {
	"use strict";

	/*--------------------------------------------------------------- Konstanten */

	var ADF_TRACKS = 160;          /* 80 Zylinder x 2 Seiten */
	var ADF_SECTORS = 11;
	var ADF_SIZE = 901120;         /* 160 * 11 * 512 */
	var SECTOR_SIZE = 512;
	/* Rohbytes (MFM-Bits) je Spur: (int(0.2 / (14/7093790)) + 31) & ~31 Bits / 8 = 12668
	   (wie amigados.py in Greaseweazle). */
	var TRACK_BYTES = 12668;
	var TRACK_BITS = TRACK_BYTES * 8;
	var TRACK_TIME = 0.2;          /* 300 U/min */
	var MFM_CLOCK = 14 / 7093790;  /* Sekunden je Rohbit (Amiga-PAL-Takt / 14) */
	var SYNC = [0x44, 0x89, 0x44, 0x89];
	var BAD_SECTOR = (function() {
		var pat = "-=[BAD SECTOR]=-", out = new Uint8Array(SECTOR_SIZE);
		for (var i = 0; i < out.length; i++) out[i] = pat.charCodeAt(i % pat.length);
		return out;
	})();

	var Cmd = {
		GetInfo: 0, Update: 1, Seek: 2, Head: 3, SetParams: 4, GetParams: 5,
		Motor: 6, ReadFlux: 7, WriteFlux: 8, GetFluxStatus: 9, GetIndexTimes: 10,
		Select: 12, Deselect: 13, SetBusType: 14, SetPin: 15, Reset: 16, GetPin: 20
	};
	var Ack = {
		Okay: 0, BadCommand: 1, NoIndex: 2, NoTrk0: 3, FluxOverflow: 4, FluxUnderflow: 5,
		Wrprot: 6, NoUnit: 7, NoBus: 8, BadUnit: 9, BadPin: 10, BadCylinder: 11
	};
	var ACK_TEXT = {
		1: "Der Greaseweazle kennt diesen Befehl nicht (Bad Command). Firmware zu alt?",
		2: "Keine Diskette im Laufwerk oder kein Indexsignal (No Index).",
		3: "Spur 0 wurde nicht gefunden (No Track 0).",
		4: "Flux-Überlauf beim Lesen (Flux Overflow).",
		5: "Flux-Unterlauf beim Schreiben (Flux Underflow).",
		6: "Die Diskette ist schreibgeschützt.",
		7: "Kein Laufwerk am Adapter ausgewählt (No Unit).",
		8: "Kein Laufwerkstyp eingestellt (No Bus).",
		9: "Ungültige Laufwerksnummer am Adapter (Bad Unit).",
		10: "Ungültiger Pin (Bad Pin).",
		11: "Ungültige Spur (Bad Cylinder)."
	};
	var BUS_IBM = 1, BUS_SHUGART = 2;
	var PIN_TRK0 = 26;
	var BAUD = 115200;             /* USB-CDC: Wert wird vom Greaseweazle ignoriert */
	var FLUX_MAX_SECONDS = 0.7;    /* Obergrenze fuer einen Track-Lesevorgang */
	var MAX_STREAM_BYTES = 3 * 1024 * 1024;
	var MIN_FIRMWARE = [0, 31];

	var DRIVE_CHOICES = {
		"ibm:0": { bus: BUS_IBM, unit: 0, label: "IBM PC · Laufwerk A" },
		"ibm:1": { bus: BUS_IBM, unit: 1, label: "IBM PC · Laufwerk B" },
		"shugart:0": { bus: BUS_SHUGART, unit: 0, label: "Shugart · Laufwerk 0" },
		"shugart:1": { bus: BUS_SHUGART, unit: 1, label: "Shugart · Laufwerk 1" },
		"shugart:2": { bus: BUS_SHUGART, unit: 2, label: "Shugart · Laufwerk 2" },
		"shugart:3": { bus: BUS_SHUGART, unit: 3, label: "Shugart · Laufwerk 3" }
	};

	function gwError(message, code) {
		var e = new Error(message);
		e.gwCode = (code === undefined) ? null : code;
		return e;
	}

	function ackError(code) {
		var text = ACK_TEXT[code] || ("Der Greaseweazle meldete Fehler " + code + ".");
		return gwError(text, code);
	}

	function gwerrText(e) {
		return (e && e.message) ? e.message : String(e || "unbekannter Fehler");
	}

	/*--------------------------------------------------------------- Codec: AmigaDOS-MFM */

	/* Pruefsumme wie in AmigaDOS/Greaseweazle: XOR der 32-Bit-Big-Endian-Woerter,
	   danach (csum ^ (csum >> 1)) & 0x55555555. */
	function amigaChecksum(bytes, off, len) {
		off = off || 0;
		len = (len === undefined) ? bytes.length : len;
		var csum = 0;
		for (var i = 0; i < len; i += 4) {
			csum ^= ((bytes[off + i] << 24) | (bytes[off + i + 1] << 16) | (bytes[off + i + 2] << 8) | bytes[off + i + 3]) >>> 0;
		}
		csum = (csum ^ (csum >>> 1)) & 0x55555555;
		return csum >>> 0;
	}

	/* MFM-Datenkodierung eines Feldes: erst alle "A"-Bytes, dann alle "B"-Bytes
	   (Amiga-Rohformat; die Taktbits setzt mfmEncode()). */
	function putField(out, pos, data) {
		var n = data.length;
		for (var i = 0; i < n; i++) {
			out[pos + i] = (data[i] >> 1) & 0x55;
			out[pos + n + i] = data[i] & 0x55;
		}
		return pos + 2 * n;
	}

	/* MFM-Taktbits in 16-Bit-Rohwoertern ergaenzen (ibm.mfm_encode aus Greaseweazle):
	   Ein Taktbit ist 0 nur dann, wenn benachbartes Datenbit und aktuelles Datenbit
	   beide 0 sind. */
	function mfmEncode(bytes) {
		var out = new Uint8Array(bytes.length);
		var y = 0;
		for (var i = 0; i < bytes.length; i++) {
			var x = bytes[i];
			y = ((y << 8) | x) & 0xffff;
			if ((x & 0xaa) === 0) y |= (~((y >>> 1) | (y << 1))) & 0xaaaa;
			y &= 0xff;
			out[i] = y;
		}
		return out;
	}

	/* Baut die Rohbytes (12664) einer AmigaDOS-DD-Spur aus dem ADF: Vorspann-Luecke,
   je Sektor Sync 0x44894489 + Header (0xff, Spur, Sektor, Rest) + Label (16 Nullbytes)
   + Header-Pruefsumme + Daten-Pruefsumme + 512 Datenbytes + 2 Nullbytes, danach
   Restluecke bis zur Spurlaenge, alles MFM-kodiert. tracknr = Zylinder*2 + Seite. */
	function encodeTrackRaw(tracknr, adf, trackOff) {
		if (trackOff === undefined) trackOff = tracknr * ADF_SECTORS * SECTOR_SIZE;
		var t = new Uint8Array(TRACK_BYTES);
		var pos = putField(t, 0, new Uint8Array(128));
		var label = new Uint8Array(16);
		var hl = new Uint8Array(20);
		var two = new Uint8Array(2);
		for (var nr = 0; nr < ADF_SECTORS; nr++) {
			var secId = nr;
			var data = adf.subarray(trackOff + secId * SECTOR_SIZE, trackOff + (secId + 1) * SECTOR_SIZE);
			var header = new Uint8Array([0xff, tracknr & 0xff, secId, ADF_SECTORS - nr]);
			hl.set(header, 0);
			hl.set(label, 4);
			var hsum = amigaChecksum(hl);
			var dsum = amigaChecksum(data);
			t[pos++] = SYNC[0]; t[pos++] = SYNC[1]; t[pos++] = SYNC[2]; t[pos++] = SYNC[3];
			pos = putField(t, pos, header);
			pos = putField(t, pos, label);
			pos = putField(t, pos, new Uint8Array([(hsum >>> 24) & 0xff, (hsum >>> 16) & 0xff, (hsum >>> 8) & 0xff, hsum & 0xff]));
			pos = putField(t, pos, new Uint8Array([(dsum >>> 24) & 0xff, (dsum >>> 16) & 0xff, (dsum >>> 8) & 0xff, dsum & 0xff]));
			pos = putField(t, pos, data);
			pos = putField(t, pos, two);
		}
		/* Rest bis TRACK_BYTES bleibt 0 und wird zu 0xAA-Taktbits (Luecke vor dem Index). */
		return mfmEncode(t);
	}

	/* Rohbytes (MFM-Bits) -> Flux-Intervalle in Geraetetakten, beginnend am Index.
	   Jedes 1-Bit ist ein Flusswechsel; die Bitzeit ist TRACK_TIME / TRACK_BITS. */
	function trackFluxTicks(raw, sampleFreq) {
		var tickPerBit = (TRACK_TIME * sampleFreq) / TRACK_BITS;
		var total = Math.round(TRACK_TIME * sampleFreq);
		var flux = [];
		var prev = 0;
		for (var byteIdx = 0; byteIdx < raw.length; byteIdx++) {
			var b = raw[byteIdx];
			if (!b) continue;
			var base = byteIdx * 8;
			for (var bit = 0; bit < 8; bit++) {
				if (b & (0x80 >> bit)) {
					var pos = Math.round((base + bit) * tickPerBit);
					var d = pos - prev;
					if (d > 0) { flux.push(d); prev = pos; }
				}
			}
		}
		var rest = total - prev;
		if (rest > 0) flux.push(rest);
		return flux;
	}

	/* Flux-Intervalle -> Bytes fuer WriteFlux (wie _encode_flux in greaseweazle/usb.py):
	   kurze Werte 1 Byte, bis 63442 zwei Bytes, laengere als Space-Opcode; am Ende
	   ein Platzhalter-Intervall (100 us) und die 0 als Stream-Ende. */
	function write28(dat, x) {
		dat.push(1 | ((x << 1) & 255));
		dat.push(1 | ((x >>> 6) & 255));
		dat.push(1 | ((x >>> 13) & 255));
		dat.push(1 | ((x >>> 20) & 255));
	}

	function encodeFluxStream(flux, sampleFreq) {
		var nfaThresh = Math.round(150e-6 * sampleFreq);
		var nfaPeriod = Math.round(1.25e-6 * sampleFreq);
		var dummy = Math.round(100e-6 * sampleFreq);
		var dat = [];
		var list = flux.concat([dummy]);
		for (var i = 0; i < list.length; i++) {
			var val = list[i];
			if (!val) continue;
			if (val < 250) {
				dat.push(val);
			} else if (val > nfaThresh) {
				dat.push(255, 2); write28(dat, val);
				dat.push(255, 3); write28(dat, nfaPeriod);
			} else {
				var high = Math.floor((val - 250) / 255);
				if (high < 5) {
					dat.push(250 + high, 1 + ((val - 250) % 255));
				} else {
					dat.push(255, 2); write28(dat, val - 249);
					dat.push(249);
				}
			}
		}
		dat.push(0);
		return new Uint8Array(dat);
	}

	function read28(dat, p) {
		return ((dat[p] & 254) >> 1) + ((dat[p + 1] & 254) << 6) + ((dat[p + 2] & 254) << 13) + ((dat[p + 3] & 254) << 20);
	}

	/* Flux-Stream vom Greaseweazle (bis 0x00) -> { flux: Intervalle, index: absolute
	   Indexpositionen } in Geraetetakten (wie _decode_flux in usb.py). */
	function decodeFluxStream(dat) {
		var flux = [], index = [];
		var ticks = 0, ticksSinceIndex = 0;
		var p = 0, n = dat.length;
		while (p < n) {
			var i = dat[p++];
			if (i === 0) break;
			if (i === 255) {
				if (p >= n) throw gwError("Flux-Stream ist unvollständig.");
				var op = dat[p++];
				if (op === 1) {
					if (p + 4 > n) throw gwError("Flux-Stream ist unvollständig.");
					var val = read28(dat, p); p += 4;
					index.push(ticksSinceIndex + ticks + val);
					ticksSinceIndex = -(ticks + val);
				} else if (op === 2) {
					if (p + 4 > n) throw gwError("Flux-Stream ist unvollständig.");
					ticks += read28(dat, p); p += 4;
				} else {
					throw gwError("Ungültiger Opcode im Flux-Stream (" + op + ").");
				}
			} else {
				var v;
				if (i < 250) {
					v = i;
				} else {
					if (p >= n) throw gwError("Flux-Stream ist unvollständig.");
					v = 250 + (i - 250) * 255 + (dat[p++] - 1);
				}
				ticks += v;
				flux.push(ticks);
				ticksSinceIndex += ticks;
				ticks = 0;
			}
		}
		return { flux: flux, index: index };
	}

	/* Flux -> Bitstrom (0/1 je Bit-Zelle) mit dem PLL aus Greaseweazle (track.py,
	   flux_to_bitcells, Standardparameter period=5 %, phase=60 %). Die mittlere
	   Umdrehungsdauer (Indexabstand) wird wie in PLLTrack auf 200 ms normiert. */
	function fluxToBits(flux, index, sampleFreq, opts) {
		opts = opts || {};
		var sumFlux = 0, i;
		for (i = 0; i < flux.length; i++) sumFlux += flux[i];
		var timePerRev = 0;
		if (index && index.length >= 2) {
			timePerRev = (index[index.length - 1] - index[0]) / (index.length - 1) / sampleFreq;
		}
		if (!(timePerRev > 0.15 && timePerRev < 0.27)) timePerRev = TRACK_TIME;
		var freqEff = sampleFreq * (timePerRev / TRACK_TIME);
		var clockCentre = opts.clock || MFM_CLOCK;
		var clockMin = clockCentre * 0.90, clockMax = clockCentre * 1.10;
		var periodAdj = (opts.periodAdj !== undefined) ? opts.periodAdj : 0.05;
		var phaseAdj = (opts.phaseAdj !== undefined) ? opts.phaseAdj : 0.60;
		var sumIndex = 0;
		if (index) for (i = 0; i < index.length; i++) sumIndex += index[i];
		var tail = Math.max(0, sumIndex - sumFlux + clockCentre * freqEff * 2);
		if (tail === 0) tail = clockCentre * freqEff * 4;
		var cap = Math.max(1024, Math.ceil((sumFlux + tail) / freqEff / clockCentre * 1.6) + 2048);
		var bits = new Uint8Array(cap);
		var nb = 0;
		var ticks = 0, clock = clockCentre;
		for (i = 0; i <= flux.length; i++) {
			var x = (i < flux.length) ? flux[i] : tail;
			if (i === flux.length && tail <= 0) break;
			ticks += x / freqEff;
			if (ticks < clock / 2) continue;
			var zeros = 0;
			for (;;) {
				ticks -= clock;
				if (ticks < clock / 2) break;
				zeros++;
				if (nb >= bits.length) { var g = new Uint8Array(bits.length * 2); g.set(bits); bits = g; }
				bits[nb++] = 0;
			}
			if (nb >= bits.length) { var g2 = new Uint8Array(bits.length * 2); g2.set(bits); bits = g2; }
			bits[nb++] = 1;
			var newTicks = ticks * (1 - phaseAdj);
			if (zeros <= 3) clock += ticks * periodAdj;
			else clock += (clockCentre - clock) * periodAdj;
			if (clock < clockMin) clock = clockMin; else if (clock > clockMax) clock = clockMax;
			ticks = newTicks;
		}
		return { bits: bits, length: nb };
	}

	function readBitsByte(bits, p) {
		return (bits[p] << 7) | (bits[p + 1] << 6) | (bits[p + 2] << 5) | (bits[p + 3] << 4) |
			(bits[p + 4] << 3) | (bits[p + 5] << 2) | (bits[p + 6] << 1) | bits[p + 7];
	}

	/* Liest ein MFM-kodiertes Feld (nRaw Rohbytes = 2n logische Bytes) ab Bitposition. */
	function decodeFieldBits(bits, bitOff, nRaw) {
		var half = nRaw >> 1;
		var out = new Uint8Array(half);
		for (var i = 0; i < half; i++) {
			var a = readBitsByte(bits, bitOff + i * 8);
			var b = readBitsByte(bits, bitOff + (half + i) * 8);
			out[i] = ((a << 1) & 0xaa) | (b & 0x55);
		}
		return out;
	}

	function be32(b) {
		return ((b[0] << 24) | (b[1] << 16) | (b[2] << 8) | b[3]) >>> 0;
	}

	/* Sucht im Bitstrom nach Sync-Woertern 0x44894489 und dekodiert die AmigaDOS-
	   Sektoren einer Spur (Format 0xff, Spur, Sektor 0..10, Rest 11..1, Pruefsummen
	   fuer Header+Label und Daten wie amigados.py). Liefert je Sektor 512 Bytes oder
	   null sowie Zaehler fuer gefundene und CRC-fehlerhafte Sektoren. */
	function decodeAmigaBits(bits, len, tracknr) {
		var sectors = new Array(ADF_SECTORS), map = new Array(ADF_SECTORS);
		for (var k = 0; k < ADF_SECTORS; k++) { sectors[k] = null; map[k] = null; }
		var found = 0, badCrc = 0;
		function exists(secId, togo) {
			return sectors[secId] !== null || map[ADF_SECTORS - togo] !== null;
		}
		var SECTOR_BITS = 1088 * 8;
		var win = 0;
		var scan = 0;
		for (var j = 0; j < len; j++) {
			win = ((win << 1) | bits[j]) >>> 0;
			if (win !== 0x44894489) continue;
			var s = j - 31;
			if (s + SECTOR_BITS > len) break;
			var header = decodeFieldBits(bits, s + 4 * 8, 8);
			if (header[0] !== 0xff || header[1] !== (tracknr & 0xff)) continue;
			var secId = header[2], togo = header[3];
			if (!(secId < ADF_SECTORS && togo > 0 && togo <= ADF_SECTORS)) continue;
			if (exists(secId, togo)) continue;
			var label = decodeFieldBits(bits, s + 12 * 8, 32);
			var hsumRaw = decodeFieldBits(bits, s + 44 * 8, 8);
			var dsumRaw = decodeFieldBits(bits, s + 52 * 8, 8);
			var data = decodeFieldBits(bits, s + 60 * 8, 1024);
			var hl = new Uint8Array(20);
			hl.set(header, 0); hl.set(label, 4);
			if (be32(hsumRaw) !== amigaChecksum(hl)) { badCrc++; continue; }
			if (be32(dsumRaw) !== amigaChecksum(data)) { badCrc++; continue; }
			sectors[secId] = data;
			map[ADF_SECTORS - togo] = secId;
			found++;
			if (found === ADF_SECTORS) break;
		}
		return { sectors: sectors, found: found, badCrc: badCrc };
	}

	/* Kompletter Track-Dekoder: Flux + Indexpositionen -> Sektoren. */
	function decodeTrackFlux(flux, index, sampleFreq, tracknr) {
		var pll = fluxToBits(flux, index, sampleFreq);
		return decodeAmigaBits(pll.bits, pll.length, tracknr);
	}

	/*--------------------------------------------------------------- Bytestrom vom seriellen Port */

	function ByteQueue() {
		this.chunks = [];
		this.length = 0;
		this.waiter = null;
		this.error = null;
		this.closed = false;
	}

	ByteQueue.prototype.push = function(chunk) {
		this.chunks.push(chunk);
		this.length += chunk.length;
		this.wake();
	};

	ByteQueue.prototype.wake = function() {
		if (this.waiter) { var w = this.waiter; this.waiter = null; w(); }
	};

	ByteQueue.prototype.fail = function(err) {
		this.error = err;
		this.closed = true;
		this.wake();
	};

	ByteQueue.prototype.close = function() {
		this.closed = true;
		this.wake();
	};

	ByteQueue.prototype.waitChange = function(timeoutMs) {
		var self = this;
		return new Promise(function(resolve) {
			var done = false;
			var timer = setTimeout(function() {
				if (done) return;
				done = true;
				self.waiter = null;
				resolve(false);
			}, Math.max(1, timeoutMs));
			self.waiter = function() {
				if (done) return;
				done = true;
				clearTimeout(timer);
				resolve(true);
			};
		});
	};

	ByteQueue.prototype.read = async function(n, timeoutMs) {
		var deadline = Date.now() + (timeoutMs || 3000);
		while (this.length < n) {
			if (this.error) throw this.error;
			if (this.closed) throw gwError("Die Verbindung zum Greaseweazle wurde getrennt.", "closed");
			var left = deadline - Date.now();
			if (left <= 0) throw gwError("Zeitüberschreitung: keine Antwort vom Greaseweazle.", "timeout");
			await this.waitChange(left);
		}
		return this.take(n);
	};

	ByteQueue.prototype.take = function(n) {
		var out = new Uint8Array(n), off = 0;
		while (off < n) {
			var c = this.chunks[0];
			var take = Math.min(c.length, n - off);
			out.set(c.subarray(0, take), off);
			off += take;
			if (take === c.length) this.chunks.shift();
			else this.chunks[0] = c.subarray(take);
			this.length -= take;
		}
		return out;
	};

	/* Liest einen Flux-Stream bis zum Nullbyte (ohne dieses). */
	ByteQueue.prototype.readUntilZero = async function(maxBytes, timeoutMs) {
		var deadline = Date.now() + (timeoutMs || 6000);
		var parts = [];
		var got = 0;
		for (;;) {
			while (this.chunks.length) {
				var c = this.chunks[0];
				var idx = c.indexOf(0);
				if (idx >= 0) {
					if (idx > 0) {
						parts.push(c.subarray(0, idx));
						got += idx;
						c = c.subarray(idx);
					}
					this.chunks[0] = c.subarray(1);
					this.length -= (idx + 1);
					var out = new Uint8Array(got), p = 0;
					for (var i = 0; i < parts.length; i++) { out.set(parts[i], p); p += parts[i].length; }
					return out;
				}
				parts.push(c);
				got += c.length;
				this.chunks.shift();
				this.length -= c.length;
				if (got > maxBytes) throw gwError("Der Flux-Stream ist unerwartet groß (" + got + " Bytes).");
			}
			if (this.error) throw this.error;
			if (this.closed) throw gwError("Die Verbindung zum Greaseweazle wurde getrennt.", "closed");
			var left = deadline - Date.now();
			if (left <= 0) throw gwError("Zeitüberschreitung beim Lesen des Flux-Streams.", "timeout");
			await this.waitChange(left);
		}
	};

	ByteQueue.prototype.clear = function() {
		this.chunks = [];
		this.length = 0;
	};

	/*--------------------------------------------------------------- Geraet (Protokoll) */

	function GwDevice(port, queue, reader, writer, portLabel) {
		this.port = port;
		this.q = queue;
		this.reader = reader;
		this.writer = writer;
		this.portLabel = portLabel || "Serieller Port";
		this.info = null;
		this.delays = { select: 0, step: 0, settle: 0, motor: 750, watchdog: 0 };
		this.sampleFreq = 0;
		this.busType = 0;
		this.unit = 0;
		this.selected = false;
		this.cyl = -1;
		this.side = -1;
		this.motor = false;
		this.motorAt = 0;
		this.closed = false;
	}

	GwDevice.prototype.writeRaw = async function(bytes, timeoutMs) {
		if (this.closed) throw gwError("Die Verbindung zum Greaseweazle wurde getrennt.", "closed");
		var w = this.writer;
		var p = w.write(bytes);
		var timeout = new Promise(function(resolve, reject) {
			setTimeout(function() { reject(gwError("Zeitüberschreitung beim Senden an den Greaseweazle.", "timeout")); }, timeoutMs || 4000);
		});
		await Promise.race([p, timeout]);
	};

	/* Sendet einen Befehl und liest die Antwort [cmd, ack, ...]. */
	GwDevice.prototype.cmd = async function(cmd, payload, readN, timeoutMs) {
		payload = payload || [];
		var pkt = new Uint8Array(2 + payload.length);
		pkt[0] = cmd;
		pkt[1] = pkt.length;
		for (var i = 0; i < payload.length; i++) pkt[2 + i] = payload[i];
		await this.writeRaw(pkt, timeoutMs || 3000);
		var hdr = await this.q.read(2, timeoutMs || 3000);
		if (hdr[0] !== cmd) {
			throw gwError("Unerwartete Antwort vom Greaseweazle (Befehl " + hdr[0] + " statt " + cmd + ") – ist das Gerät wirklich ein Greaseweazle?");
		}
		if (hdr[1] !== 0) throw ackError(hdr[1]);
		if (readN) return await this.q.read(readN, timeoutMs || 3000);
		return null;
	};

	GwDevice.prototype.getInfo = async function() {
		var raw = await this.cmd(Cmd.GetInfo, [0], 32, 2500);
		var dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
		var info = {
			major: raw[0], minor: raw[1],
			isMain: raw[2], maxCmd: raw[3],
			sampleFreq: dv.getUint32(4, true),
			hwModel: raw[8], hwSubModel: raw[9], usbSpeed: raw[10],
			mcuId: raw[11], mcuMhz: dv.getUint16(12, true), mcuSramKb: dv.getUint16(14, true), usbBufKb: dv.getUint16(16, true)
		};
		if (info.isMain === 0) {
			throw gwError("Der Greaseweazle befindet sich im Update-Modus. Bitte zuerst die normale Firmware starten (z. B. „gw firmwareupdate“).");
		}
		if (info.major < MIN_FIRMWARE[0] || (info.major === MIN_FIRMWARE[0] && info.minor < MIN_FIRMWARE[1])) {
			throw gwError("Die Greaseweazle-Firmware ist zu alt (Version " + info.major + "." + info.minor +
				", benötigt wird mindestens " + MIN_FIRMWARE[0] + "." + MIN_FIRMWARE[1] + ").");
		}
		if (!(info.sampleFreq >= 1000000 && info.sampleFreq <= 300000000)) {
			throw gwError("Unerwartete Abtastrate des Greaseweazle (" + info.sampleFreq + " Hz).");
		}
		return info;
	};

	GwDevice.prototype.getDelays = async function() {
		var raw = await this.cmd(Cmd.GetParams, [0, 10], 10, 2500);
		var dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
		return {
			select: dv.getUint16(0, true), step: dv.getUint16(2, true), settle: dv.getUint16(4, true),
			motor: dv.getUint16(6, true), watchdog: dv.getUint16(8, true)
		};
	};

	GwDevice.prototype.getPin = async function(pin) {
		var raw = await this.cmd(Cmd.GetPin, [pin], 1, 2500);
		return raw[0];
	};

	GwDevice.prototype.getFluxStatus = async function() {
		await this.cmd(Cmd.GetFluxStatus, [], 0, 4000);
	};

	/* Richtet Bustyp, Laufwerk, Motor und Spur 0 ein (Aufruf nach GetInfo/Reset). */
	GwDevice.prototype.setup = async function(choiceKey) {
		var ch = DRIVE_CHOICES[choiceKey] || DRIVE_CHOICES["ibm:0"];
		if (this.selected) {
			try { await this.cmd(Cmd.Deselect, [], 0, 2000); } catch (e) {}
			this.selected = false;
		}
		if (this.motor) { try { await this.motorOff(); } catch (e) {} }
		await this.cmd(Cmd.SetBusType, [ch.bus], 0, 2500);
		await this.cmd(Cmd.Select, [ch.unit], 0, 2500);
		this.selected = true;
		this.busType = ch.bus;
		this.unit = ch.unit;
		this.choice = choiceKey;
		this.cyl = -1;
		this.side = -1;
		/* Probe: Motor an, auf Spur 0 fahren, TRK0-Pin pruefen (0 = Spur 0 erreicht). */
		await this.position(0, 0);
		await this.motorOn();
		await sleep(Math.max(250, Math.min(1200, this.delays.motor || 750)) + 100);
		var trk0;
		try {
			trk0 = await this.getPin(PIN_TRK0);
		} finally {
			try { await this.motorOff(); } catch (e) {}
		}
		if (trk0 !== 0) {
			throw gwError("Spur 0 nicht gefunden. Bitte Laufwerkstyp (IBM PC oder Shugart), Anschluss und Stromversorgung des Laufwerks prüfen.");
		}
	};

	GwDevice.prototype.motorOn = async function() {
		await this.cmd(Cmd.Motor, [this.unit, 1], 0, 2500);
		this.motor = true;
		this.motorAt = Date.now();
		if (!this._spun) {
			this._spun = true;
			await sleep(this.delays.motor > 0 ? this.delays.motor : 750);
		}
	};

	GwDevice.prototype.motorOff = async function() {
		this.motor = false;
		this._spun = false; /* naechster Motorstart wartet wieder die Hochlaufzeit ab */
		await this.cmd(Cmd.Motor, [this.unit, 0], 0, 2500);
	};

	/* Haelt den Motor waehrend laengerer Lese-/Schreibvorgaenge am Leben (Watchdog). */
	GwDevice.prototype.motorKeepAlive = async function() {
		if (!this.motor) { await this.motorOn(); this._spun = true; return; }
		var elapsed = Date.now() - this.motorAt;
		if (elapsed > 1000) {
			await this.cmd(Cmd.Motor, [this.unit, 1], 0, 2500);
			this.motorAt = Date.now();
		}
	};

	/* Kopf auf Zylinder/Seite positionieren (nur bei Aenderung). */
	GwDevice.prototype.position = async function(cyl, side) {
		if (this.cyl !== cyl) {
			await this.cmd(Cmd.Seek, [cyl & 0xff], 0, 6000);
			this.cyl = cyl;
		}
		if (this.side !== side) {
			await this.cmd(Cmd.Head, [side & 1], 0, 2500);
			this.side = side;
		}
	};

	/* Liest Flux fuer die aktuelle Spur: zwei Indexflanken (eine volle Umdrehung),
	   begrenzt auf FLUX_MAX_SECONDS. */
	GwDevice.prototype.readFlux = async function() {
		var freq = this.sampleFreq;
		var ticks = Math.round(freq * FLUX_MAX_SECONDS);
		var header = [
			ticks & 0xff, (ticks >>> 8) & 0xff, (ticks >>> 16) & 0xff, (ticks >>> 24) & 0xff,
			2, 0 /* max_index = 2 */
		];
		await this.cmd(Cmd.ReadFlux, header, 0, 3000);
		var data = await this.q.readUntilZero(MAX_STREAM_BYTES, 7000);
		await this.getFluxStatus();
		if (!data.length) throw gwError("Der Greaseweazle lieferte keine Flussdaten.", Ack.NoIndex);
		var res = decodeFluxStream(data);
		if (!res.index.length) throw gwError(ACK_TEXT[2], Ack.NoIndex);
		return res;
	};

	/* Schreibt eine Spur als Flux (ab Index, Ende an der naechsten Indexflanke). */
	GwDevice.prototype.writeFlux = async function(flux) {
		var stream = encodeFluxStream(flux, this.sampleFreq);
		await this.cmd(Cmd.WriteFlux, [1, 1], 0, 3000);
		for (var off = 0; off < stream.length; off += 4096) {
			await this.writeRaw(stream.subarray(off, Math.min(stream.length, off + 4096)), 5000);
		}
		await this.q.read(1, 6000); /* Sync-Byte nach dem Schreiben */
		await this.getFluxStatus();
	};

	GwDevice.prototype.close = async function() {
		if (this.closed) return;
		try {
			if (this.motor || this._spun) { try { await this.motorOff(); } catch (e) {} }
			if (this.selected) { try { await this.cmd(Cmd.Deselect, [], 0, 1500); } catch (e) {} }
		} catch (e) {}
		this.closed = true;
	};

	/*--------------------------------------------------------------- Modulzustand */

	var current = null;
	var pumpPromise = null;
	var supported = false;
	var cancelFlag = false;
	var state = {
		supported: false, connected: false, busy: false, mode: "",
		choice: "ibm:0", portLabel: "", info: null, lastError: null,
		progress: { active: false, fraction: 0, text: "" }
	};
	var listeners = [];

	function sleep(ms) {
		return new Promise(function(resolve) { setTimeout(resolve, ms); });
	}

	function isSupported() {
		return typeof navigator !== "undefined" && !!navigator.serial &&
			typeof navigator.serial.requestPort === "function";
	}

	function getPortLabel(p) {
		try {
			var inf = (typeof p.getInfo === "function") ? (p.getInfo() || {}) : {};
			var parts = [];
			if (inf.displayName) parts.push(String(inf.displayName));
			if (typeof inf.vendorId === "number") {
				var vid = ("0000" + (inf.vendorId & 0xffff).toString(16).toUpperCase()).slice(-4);
				parts.push("VID " + vid);
			}
			if (typeof inf.productId === "number") {
				var pid = ("0000" + (inf.productId & 0xffff).toString(16).toUpperCase()).slice(-4);
				parts.push("PID " + pid);
			}
			return parts.length ? parts.join(" · ") : "Serieller Port";
		} catch (e) {
			return "Serieller Port";
		}
	}

	function getState() {
		return {
			supported: state.supported,
			connected: state.connected,
			busy: state.busy,
			mode: state.mode,
			choice: state.choice,
			portLabel: state.portLabel,
			info: state.info,
			lastError: state.lastError,
			progress: { active: state.progress.active, fraction: state.progress.fraction, text: state.progress.text },
			drives: DRIVE_CHOICES
		};
	}

	function emitChange() {
		var snapshot = getState();
		for (var i = 0; i < listeners.length; i++) {
			try { listeners[i](snapshot); } catch (e) {}
		}
	}

	function onChange(fn) {
		if (typeof fn === "function") listeners.push(fn);
	}

	function setProgress(fraction, text) {
		state.progress.active = true;
		state.progress.fraction = Math.max(0, Math.min(1, fraction));
		state.progress.text = text || "";
		emitChange();
	}

	function clearProgress() {
		state.progress = { active: false, fraction: 0, text: "" };
	}

	function init() {
		supported = isSupported();
		state.supported = supported;
	}

	/*--------------------------------------------------------------- Verbinden / Trennen */

	async function connect(choiceKey) {
		if (choiceKey && DRIVE_CHOICES[choiceKey]) state.choice = choiceKey;
		if (!isSupported()) {
			state.supported = false;
			state.lastError = "Die Web-Serial-API ist in diesem Browser bzw. auf diesem Weg nicht verfügbar. Bitte Chrome oder Edge verwenden (file://, http://127.0.0.1 oder https).";
			emitChange();
			throw gwError(state.lastError, "unsupported");
		}
		if (state.connected || state.busy) return false;

		state.lastError = null;
		emitChange();

		var p = null;
		try {
			p = await navigator.serial.requestPort();
		} catch (e) {
			if (e && (e.name === "NotFoundError" || e.name === "AbortError")) {
				emitChange();
				return false; /* Auswahl abgebrochen */
			}
			state.lastError = "Gerät konnte nicht ausgewählt werden: " + gwerrText(e);
			emitChange();
			throw gwError(state.lastError);
		}
		try {
			await p.open({ baudRate: BAUD, dataBits: 8, stopBits: 1, parity: "none", bufferSize: 65536, flowControl: "none" });
		} catch (e) {
			state.lastError = "Der serielle Port konnte nicht geöffnet werden (belegt, Update-Modus oder kein Greaseweazle): " + gwerrText(e);
			emitChange();
			throw gwError(state.lastError);
		}

		var q = new ByteQueue();
		var reader, writer;
		try {
			reader = p.readable.getReader();
			writer = p.writable.getWriter();
		} catch (e) {
			try { await p.close(); } catch (e2) {}
			state.lastError = "Die Datenströme des Ports konnten nicht geöffnet werden: " + gwerrText(e);
			emitChange();
			throw gwError(state.lastError);
		}
		current = new GwDevice(p, q, reader, writer, getPortLabel(p));

		/* Hintergrund-Leseschleife: alles in die Warteschlange schieben. */
		pumpPromise = (async function() {
			try {
				for (;;) {
					var res = await reader.read();
					if (!res || res.done) break;
					if (res.value && res.value.length) q.push(res.value.slice());
				}
				q.close();
			} catch (e) {
				q.fail(gwError("Die Verbindung zum Greaseweazle wurde getrennt: " + gwerrText(e), "closed"));
			}
		})();

		try {
			var dev = current;
			dev.info = await dev.getInfo();
			await dev.cmd(Cmd.Reset, [], 0, 2500);
			dev.sampleFreq = dev.info.sampleFreq;
			try { dev.delays = await dev.getDelays(); } catch (e) { /* Standardwerte behalten */ }
			await dev.setup(state.choice);

			state.connected = true;
			state.portLabel = dev.portLabel;
			state.info = {
				major: dev.info.major, minor: dev.info.minor, firmware: dev.info.major + "." + dev.info.minor,
				sampleFreq: dev.info.sampleFreq, sampleMhz: Math.round(dev.info.sampleFreq / 10000) / 100,
				hwModel: dev.info.hwModel, hwSubModel: dev.info.hwSubModel, usbSpeed: dev.info.usbSpeed,
				mcuMhz: dev.info.mcuMhz
			};
			emitChange();
			return true;
		} catch (e) {
			state.lastError = gwerrText(e);
			await teardown(true); /* Motor aus, Deselect, Port schliessen (jeweils mit Timeout) */
			emitChange();
			throw gwError(state.lastError, e && e.gwCode);
		}
	}

	/* Trennt (nur wenn gerade kein Lese-/Schreibvorgang laeuft). */
	async function disconnect() {
		if (!current) return;
		if (state.busy) {
			cancelFlag = true;
			return;
		}
		await teardown(true);
		emitChange();
	}

	async function teardown(graceful) {
		var dev = current;
		current = null;
		state.connected = false;
		if (dev) {
			if (graceful) { try { await dev.close(); } catch (e) {} }
			try { dev.reader.cancel(); } catch (e) {}
			try { await pumpPromise; } catch (e) {}
			try { dev.reader.releaseLock(); } catch (e) {}
			try { dev.writer.releaseLock(); } catch (e) {}
			try { await dev.port.close(); } catch (e) {}
		}
		pumpPromise = null;
	}

	/* Wechselt das Laufwerk am Adapter (Bus/Laufwerksnummer) im verbundenen Zustand. */
	async function setDriveChoice(choiceKey) {
		if (!DRIVE_CHOICES[choiceKey]) return false;
		state.choice = choiceKey;
		if (!current || state.busy) { emitChange(); return false; }
		state.busy = true;
		state.lastError = null;
		emitChange();
		try {
			await current.setup(choiceKey);
			return true;
		} catch (e) {
			state.lastError = gwerrText(e);
			throw gwError(state.lastError, e && e.gwCode);
		} finally {
			state.busy = false;
			emitChange();
		}
	}

	/*--------------------------------------------------------------- Diskette lesen / schreiben */

	function cancel() {
		if (state.busy) {
			cancelFlag = true;
			state.progress.text = "Wird abgebrochen …";
			emitChange();
		}
	}

	/* Liest eine ganze Diskette (160 Spuren) und liefert ein ADF-Image samt
	   Statistik. Fehlende Sektoren werden mit dem Greaseweazle-Muster
	   "-=[BAD SECTOR]=-" gefuellt. */
	async function readDisk(opts) {
		opts = opts || {};
		if (!current || !state.connected) throw gwError("Kein Greaseweazle verbunden.");
		if (state.busy) throw gwError("Es läuft bereits ein Lese- oder Schreibvorgang.");
		var dev = current;
		state.busy = true;
		state.mode = "read";
		state.lastError = null;
		cancelFlag = false;
		var adf = new Uint8Array(ADF_SIZE);
		var res = {
			data: adf, tracksOk: 0, tracksPartial: 0, tracksEmpty: 0,
			sectorsFound: 0, missingSectors: 0, badCrc: 0, missingTracks: []
		};
		var motorOn = false;
		setProgress(0, "Motor startet …");
		try {
			await dev.motorKeepAlive();
			motorOn = true;
			for (var tnr = 0; tnr < ADF_TRACKS; tnr++) {
				if (cancelFlag) throw gwError("Abgebrochen.", "abort");
				await dev.motorKeepAlive();
				var cyl = tnr >> 1, side = tnr & 1;
				setProgress(tnr / ADF_TRACKS, "Lese Zylinder " + cyl + ", Seite " + side + " (" + (tnr + 1) + " von " + ADF_TRACKS + ") …");
				await dev.position(cyl, side);
				var tr = null, attempt = 0;
				for (;;) {
					try {
						var fx = await dev.readFlux();
						tr = decodeTrackFlux(fx.flux, fx.index, dev.sampleFreq, tnr);
						break;
					} catch (e) {
						if (e && e.gwCode === Ack.FluxOverflow && attempt < 2) { attempt++; continue; }
						throw e;
					}
				}
				var base = tnr * ADF_SECTORS * SECTOR_SIZE;
				for (var s = 0; s < ADF_SECTORS; s++) {
					var sec = tr.sectors[s];
					if (sec) adf.set(sec, base + s * SECTOR_SIZE);
					else adf.set(BAD_SECTOR, base + s * SECTOR_SIZE);
				}
				res.sectorsFound += tr.found;
				res.missingSectors += (ADF_SECTORS - tr.found);
				res.badCrc += tr.badCrc;
				if (tr.found === ADF_SECTORS) res.tracksOk++;
				else if (tr.found > 0) res.tracksPartial++;
				else res.tracksEmpty++;
				if (tr.found < ADF_SECTORS) {
					res.missingTracks.push({ track: tnr, cyl: cyl, side: side, found: tr.found });
				}
				if (opts.onProgress) { try { opts.onProgress((tnr + 1) / ADF_TRACKS, res); } catch (e) {} }
				/* Nach dem Lesen kurz Luft lassen, damit die Oberflaeche zeichnen kann. */
				if ((tnr & 3) === 3) await sleep(0);
			}
			if (res.sectorsFound === 0) {
				throw gwError("Kein AmigaDOS-DD-Format erkannt: Auf der Diskette wurden 0 von 1760 Sektoren gefunden. Ist es eine Amiga-Diskette (80 Spuren, 11 Sektoren, MFM)?");
			}
			setProgress(1, "Fertig: " + res.sectorsFound + " von 1760 Sektoren gelesen.");
			return res;
		} catch (e) {
			if (e && e.gwCode !== "abort") state.lastError = gwerrText(e);
			throw e;
		} finally {
			if (motorOn) { try { await dev.motorOff(); } catch (e) {} }
			state.busy = false;
			state.mode = "";
			cancelFlag = false;
			clearProgress();
			emitChange();
		}
	}

	/* Schreibt ein ADF (901.120 Bytes) Spur fuer Spur auf die echte Diskette.
	   Mit opts.verify wird jede Spur direkt nach dem Schreiben zurueckgelesen
	   und mit dem ADF verglichen. */
	async function writeDisk(adf, opts) {
		opts = opts || {};
		if (!current || !state.connected) throw gwError("Kein Greaseweazle verbunden.");
		if (state.busy) throw gwError("Es läuft bereits ein Lese- oder Schreibvorgang.");
		if (!adf || adf.length !== ADF_SIZE) throw gwError("Ungültiges ADF-Image (erwartet " + ADF_SIZE + " Bytes).");
		var dev = current;
		state.busy = true;
		state.mode = "write";
		state.lastError = null;
		cancelFlag = false;
		var res = { tracksWritten: 0, tracksVerified: 0, verifyFailed: [], verify: !!opts.verify };
		var motorOn = false;
		setProgress(0, "Motor startet …");
		try {
			await dev.motorKeepAlive();
			motorOn = true;
			for (var tnr = 0; tnr < ADF_TRACKS; tnr++) {
				if (cancelFlag) throw gwError("Abgebrochen.", "abort");
				await dev.motorKeepAlive();
				var cyl = tnr >> 1, side = tnr & 1;
				setProgress(tnr / ADF_TRACKS, "Schreibe Zylinder " + cyl + ", Seite " + side + " (" + (tnr + 1) + " von " + ADF_TRACKS + ") …");
				await dev.position(cyl, side);
				var flux = trackFluxTicks(encodeTrackRaw(tnr, adf), dev.sampleFreq);
				var attempt = 0;
				for (;;) {
					try { await dev.writeFlux(flux); break; }
					catch (e) {
						if (e && e.gwCode === Ack.FluxUnderflow && attempt < 2) { attempt++; continue; }
						throw e;
					}
				}
				res.tracksWritten++;
				if (opts.verify) {
					setProgress((tnr + 0.5) / ADF_TRACKS, "Prüfe Zylinder " + cyl + ", Seite " + side + " …");
					var fx = await dev.readFlux();
					var tr = decodeTrackFlux(fx.flux, fx.index, dev.sampleFreq, tnr);
					var base = tnr * ADF_SECTORS * SECTOR_SIZE, bad = [];
					for (var s = 0; s < ADF_SECTORS; s++) {
						var sec = tr.sectors[s];
						if (!sec) { bad.push(s); continue; }
						for (var k = 0; k < SECTOR_SIZE; k++) {
							if (sec[k] !== adf[base + s * SECTOR_SIZE + k]) { bad.push(s); break; }
						}
					}
					if (bad.length) res.verifyFailed.push({ track: tnr, cyl: cyl, side: side, sectors: bad });
					else res.tracksVerified++;
				}
				if (opts.onProgress) { try { opts.onProgress((tnr + 1) / ADF_TRACKS, res); } catch (e) {} }
				if ((tnr & 3) === 3) await sleep(0);
			}
			setProgress(1, "Fertig: " + res.tracksWritten + " Spuren geschrieben" +
				(res.verify ? (", " + res.tracksVerified + " davon geprüft OK") : "") + ".");
			return res;
		} catch (e) {
			if (e && e.gwCode !== "abort") state.lastError = gwerrText(e);
			throw e;
		} finally {
			if (motorOn) { try { await dev.motorOff(); } catch (e) {} }
			state.busy = false;
			state.mode = "";
			cancelFlag = false;
			clearProgress();
			emitChange();
		}
	}

	init();

	return {
		init: init,
		isSupported: isSupported,
		onChange: onChange,
		getState: getState,
		connect: connect,
		disconnect: disconnect,
		setDriveChoice: setDriveChoice,
		readDisk: readDisk,
		writeDisk: writeDisk,
		cancel: cancel,
		/* Fuer Tests und Entwicklung (reine Funktionen, kein Geraet noetig) */
		_codec: {
			ADF_SIZE: ADF_SIZE, TRACK_BYTES: TRACK_BYTES, TRACK_BITS: TRACK_BITS, MFM_CLOCK: MFM_CLOCK,
			BAD_SECTOR: BAD_SECTOR,
			amigaChecksum: amigaChecksum,
			mfmEncode: mfmEncode,
			encodeTrackRaw: encodeTrackRaw,
			trackFluxTicks: trackFluxTicks,
			encodeFluxStream: encodeFluxStream,
			decodeFluxStream: decodeFluxStream,
			fluxToBits: fluxToBits,
			decodeAmigaBits: decodeAmigaBits,
			decodeTrackFlux: decodeTrackFlux
		}
	};
})();
