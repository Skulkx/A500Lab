/*-------------------------------------------------------------------------
| A500 Lab - Bruecke zwischen der emulierten seriellen Schnittstelle und
| einem echten seriellen Host-Port (Web-Serial-API)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Richtungen:
|   Amiga -> Host : emu-Event "serial" (cfg.hook.serial.put) -> onAmigaByte()
|                   -> gebuendelt (4 ms) in den WritableStream des Host-Ports
|   Host -> Amiga : readLoop() liest aus dem ReadableStream -> emu.serialSend()
|                   -> Warteschlange fuer cfg.hook.serial.get()
|
| Die Web-Serial-API ist nur in Chromium-Browsern in einem sicheren Kontext
| (https oder http://127.0.0.1) verfuegbar. Fehlt sie, bleibt supported=false;
| die Oberflaeche weist darauf hin und deaktiviert die Knoepfe.
-------------------------------------------------------------------------*/

var A500SerialBridge = (function() {
	"use strict";

	var TX_FLUSH_MS = 4;

	var app = null;
	var supported = false;

	var port = null;
	var reader = null;
	var writer = null;
	var readLoopPromise = null;
	var writeChain = Promise.resolve();
	var txQueue = [];
	var txTimer = null;

	var connected = false;
	var opening = false;
	var lastError = null;

	var baudRate = 0;
	var portLabel = "";
	var rxBytes = 0;
	var txBytes = 0;

	var listeners = [];

	function isSupported() {
		return typeof navigator !== "undefined" && !!navigator.serial &&
			typeof navigator.serial.requestPort === "function";
	}

	function hex4(n) {
		var s = (n & 0xffff).toString(16).toUpperCase();
		while (s.length < 4) s = "0" + s;
		return s;
	}

	function getPortLabel(p) {
		try {
			var inf = (typeof p.getInfo === "function") ? (p.getInfo() || {}) : {};
			var parts = [];
			if (inf.displayName) parts.push(String(inf.displayName));
			if (typeof inf.vendorId === "number") parts.push("VID " + hex4(inf.vendorId));
			if (typeof inf.productId === "number") parts.push("PID " + hex4(inf.productId));
			return parts.length ? parts.join(" · ") : "Serieller Host-Port";
		} catch (e) {
			return "Serieller Host-Port";
		}
	}

	function getState() {
		return {
			supported: supported,
			connected: connected,
			opening: opening,
			lastError: lastError,
			name: portLabel,
			baudRate: baudRate,
			rx: rxBytes,
			tx: txBytes
		};
	}

	function emitChange() {
		var state = getState();
		for (var i = 0; i < listeners.length; i++) {
			try { listeners[i](state); } catch (e) {}
		}
	}

	function onChange(fn) {
		if (typeof fn === "function") listeners.push(fn);
	}

	function init(a) {
		app = a;
		supported = isSupported();
		try {
			if (supported && navigator.serial.addEventListener)
				navigator.serial.addEventListener("disconnect", onDeviceDisconnect);
		} catch (e) {}
	}

	/*--------------------------------------------------------------- Verbinden / Trennen */

	async function connect(baud) {
		if (!isSupported()) {
			lastError = "Die Web-Serial-API ist in diesem Browser bzw. auf diesem Weg nicht verfügbar.";
			emitChange();
			throw new Error(lastError);
		}
		if (connected || opening) return false;

		opening = true;
		lastError = null;
		emitChange();

		var p = null;
		try {
			p = await navigator.serial.requestPort();
			await p.open({
				baudRate: baud,
				dataBits: 8,
				stopBits: 1,
				parity: "none",
				bufferSize: 4096,
				flowControl: "none"
			});
		} catch (e) {
			opening = false;
			if (p && p.readable) { try { await p.close(); } catch (e2) {} }
			/* Auswahl abgebrochen: kein Fehler, nur wieder "nicht verbunden" */
			if (e && (e.name === "NotFoundError" || e.name === "AbortError")) {
				lastError = null;
				emitChange();
				return false;
			}
			lastError = "Host-COM-Port konnte nicht geöffnet werden: " + ((e && e.message) || e || "unbekannter Fehler");
			emitChange();
			throw e;
		}

		port = p;
		baudRate = baud;
		portLabel = getPortLabel(p);
		rxBytes = 0;
		txBytes = 0;
		txQueue = [];
		writeChain = Promise.resolve();
		connected = true;
		opening = false;
		try {
			writer = p.writable ? p.writable.getWriter() : null;
		} catch (e) {
			writer = null;
		}
		readLoopPromise = readLoop(p);
		emitChange();
		return true;
	}

	async function readLoop(p) {
		try {
			while (connected && p.readable) {
				reader = p.readable.getReader();
				try {
					while (connected) {
						var res = await reader.read();
						if (res.done) break;
						if (res.value && res.value.length) {
							rxBytes += res.value.length;
							if (app && app.emu) app.emu.serialSend(new Uint8Array(res.value));
							emitChange();
						}
					}
				} catch (e) {
					if (connected) lastError = "Lesefehler am Host-COM-Port: " + ((e && e.message) || e);
				} finally {
					try { reader.releaseLock(); } catch (e2) {}
					reader = null;
				}
				break;
			}
		} catch (e) {
			if (connected) lastError = "Lesefehler am Host-COM-Port: " + ((e && e.message) || e);
		}
		if (connected) await disconnectInternal(true);
	}

	function onDeviceDisconnect(ev) {
		try {
			if (connected && port && ev && ev.target === port) disconnectInternal(true);
		} catch (e) {}
	}

	async function disconnect() {
		await disconnectInternal(false);
	}

	async function disconnectInternal(deviceGone) {
		if (!connected && !opening) return;
		connected = false;
		opening = false;
		if (txTimer !== null) { clearTimeout(txTimer); txTimer = null; }
		txQueue = [];

		var r = reader;
		if (r) { try { r.cancel(); } catch (e) {} }
		if (readLoopPromise) {
			await Promise.race([
				readLoopPromise.catch(function() {}),
				new Promise(function(resolve) { setTimeout(resolve, 500); })
			]);
			readLoopPromise = null;
		}
		try { await writeChain; } catch (e) {}

		var w = writer;
		writer = null;
		if (w) {
			try { await w.close(); } catch (e) {}
			try { w.releaseLock(); } catch (e) {}
		}
		var p = port;
		port = null;
		reader = null;
		if (p) { try { await p.close(); } catch (e) {} }

		lastError = deviceGone ? "Der Host-COM-Port wurde getrennt (Gerät entfernt oder Verbindung verloren)." : null;
		emitChange();
	}

	/*--------------------------------------------------------------- Datenrichtungen */

	/* Amiga -> Host: wird fuer jedes Byte aus cfg.hook.serial.put aufgerufen. */
	function onAmigaByte(code) {
		if (!connected || !writer) return;
		txQueue.push(code & 0xff);
		txBytes++;
		if (txTimer === null) txTimer = setTimeout(flushTx, TX_FLUSH_MS);
	}

	function flushTx() {
		txTimer = null;
		if (!connected || !writer || !txQueue.length) return;
		var chunk = new Uint8Array(txQueue);
		txQueue = [];
		var w = writer;
		writeChain = writeChain.then(function() {
			if (writer !== w) return null;
			return w.write(chunk);
		}).catch(function(err) {
			if (connected) {
				lastError = "Schreiben auf den Host-COM-Port fehlgeschlagen: " + ((err && err.message) || err);
				emitChange();
			}
		});
		emitChange();
	}

	return {
		init: init,
		onChange: onChange,
		getState: getState,
		isSupported: isSupported,
		connect: connect,
		disconnect: disconnect,
		onAmigaByte: onAmigaByte
	};
})();
