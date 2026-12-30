/*-------------------------------------------------------------------------
| A500 Lab - Start und Verdrahtung der Oberflaeche
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
-------------------------------------------------------------------------*/

(function() {
	"use strict";

	var ADF_SIZE = 901120;
	var MONITOR_LOOKS = ["standard", "beige", "anthracite", "grey"];
	var AUTOSAVE_DELAY = 700;      /* ms nach dem ersten Schreibzugriff */
	var SAFETY_INTERVAL = 1500;    /* ms: regelmaessige Kontrolle auf ungespeicherte Aenderungen */
	var PERSIST_DELAY = 150;       /* ms: Einstellungen entprellen */

	var emu = null;
	var saveTimers = [null, null];
	var persistTimer = null;
	var playlistSwitching = [false, false];

	var state = {
		phase: "stopped",       /* stopped | starting | running | paused | stopping | error */
		statusLabel: null,
		paused: false,
		fullscreen: false,
		drives: [null, null],   /* je Laufwerk: { name, data, size, crc32, libraryId, bundledKey, dirty, pendingSaves, savedAt } */
		configDirty: false,     /* Eingabe geaendert, gilt erst nach Neustart */
		restartPending: false,
		floppyTurbo: false,     /* einmalig fuer den naechsten Start: Turbo-Diskettenzugriff (mitgelieferte Disketten) */
		lastError: null,
		storageReady: false,
		storageAvailable: false,
		storageError: null,
		restoreFailed: false,
		snapshots: [],          /* Metadaten der drei Snapshot-Slots (ohne Daten) */
		snapshotBusy: false,
		snapshotAction: "",
		library: [],            /* Metadaten der ADF-Bibliothek (IndexedDB) */
		settings: {
			muted: false,
			mouseCapture: true,
			keyboard: true,
			input: {
				port0: "mouse",
				port1: "joyemu-arrows",
				gamepad0: 0,
				gamepad1: 0
			},
			monitor: {
				look: "standard",       /* standard | beige | anthracite | grey */
				fullscreenCase: false   /* im Vollbild das gewählte Gehäuse zeigen */
			},
			crt: {
				enabled: true,
				scanlines: true,
				glow: true,
				vignette: true,
				flicker: true
			},
			soundFx: {
				enabled: true,
				volume: 60
			}
		},
		/* Aktives Kickstart-ROM: eingebettetes KickSlopStart oder eigene Datei (z. B. Kickstart 1.3, AROS). */
		rom: makeEmbeddedRom()
	};

	var appliedConfig = null; /* Schnappschuss der Eingabe/ROM beim letzten Start */

	var ROM_SIZES_MAIN = [262144, 524288, 1048576];
	var ROM_SIZES_EXT = [262144, 524288];

	function $(id) { return document.getElementById(id); }

	/*---------------------------------------------------------------*/
	/* Hilfsfunktionen */

	function formatBytes(n) {
		return Number(n).toLocaleString("de-DE");
	}

	function hex8(n) {
		var s = (n >>> 0).toString(16).toUpperCase();
		while (s.length < 8) s = "0" + s;
		return s;
	}

	function formatTime(ts) {
		try {
			return new Date(ts).toLocaleTimeString("de-DE", { hour12: false });
		} catch (e) {
			return "";
		}
	}

	function runningish() {
		return state.phase === "running" || state.phase === "paused";
	}

	/*---------------------------------------------------------------*/
	/* Kickstart-ROM */

	function makeEmbeddedRom() {
		return {
			mode: "embedded",
			name: (typeof ROM_KICKSLOP !== "undefined") ? ROM_KICKSLOP.name : "KickSlopStart",
			size: (typeof ROM_KICKSLOP !== "undefined") ? ROM_KICKSLOP.size : 262144,
			crc32: null,
			data: null,
			ext: null,
			version: (typeof ROM_KICKSLOP !== "undefined") ? ROM_KICKSLOP.version : "",
			sha256: (typeof ROM_KICKSLOP !== "undefined") ? ROM_KICKSLOP.sha256 : ""
		};
	}

	/* Mitgelieferte AROS-ROMs (js/rom-aros.js, AROS Public License 1.1). Die
	   ROM-Daten werden erst beim ersten Bedarf aus Base64 dekodiert und dann
	   wiederverwendet. */
	var arosRomCache = null;

	function makeBundledArosRom() {
		if (typeof ROM_AROS === "undefined" || !ROM_AROS || !ROM_AROS.base64) return null;
		if (!arosRomCache) {
			try {
				var main = base64ToBytes(ROM_AROS.base64);
				var ext = base64ToBytes(ROM_AROS.ext.base64);
				arosRomCache = {
					main: main,
					ext: {
						name: ROM_AROS.ext.name,
						data: ext,
						size: ext.length,
						crc32: (typeof ROM_AROS.ext.crc32 === "number") ? (ROM_AROS.ext.crc32 >>> 0) : crc32(ext)
					}
				};
			} catch (e) {
				return null;
			}
		}
		return {
			mode: "aros",
			name: ROM_AROS.name,
			title: ROM_AROS.title || "AROS (mitgeliefert)",
			size: ROM_AROS.size,
			data: arosRomCache.main,
			crc32: (typeof ROM_AROS.crc32 === "number") ? (ROM_AROS.crc32 >>> 0) : crc32(arosRomCache.main),
			version: ROM_AROS.version || "",
			sha256: ROM_AROS.sha256 || "",
			license: ROM_AROS.license || "",
			source: ROM_AROS.source || "",
			ext: arosRomCache.ext
		};
	}

	function romSnapshotKey() {
		var r = state.rom;
		if (!r) return "embedded";
		if (r.mode === "aros") return "aros|" + (r.version || "");
		if (r.mode !== "custom") return "embedded";
		return "custom|" + r.name + "|" + r.size + "|" + (r.crc32 >>> 0) + "|" +
			(r.ext ? (r.ext.name + ":" + r.ext.size + ":" + (r.ext.crc32 >>> 0)) : "-");
	}

	function shortText(s, max) {
		s = String(s || "");
		return s.length > max ? s.slice(0, max - 1) + "…" : s;
	}

	function romDisplayName() {
		var r = state.rom;
		if (r.mode === "aros") return (r.title || "AROS") + " " + (r.version || "") + " + Extended-ROM";
		if (r.mode !== "custom") return "KickSlopStart " + (r.version || "") + " (eingebettet)";
		return r.name + (r.ext ? " + " + r.ext.name : "");
	}

	function romShortLabel() {
		var r = state.rom;
		if (r.mode === "aros") return "AROS (mitgeliefert)";
		if (r.mode !== "custom") return "KickSlopStart · 256K";
		var kb = Math.round(r.size / 1024);
		var nm = r.name.replace(/\.(rom|bin)$/i, "");
		return shortText(nm + " · " + kb + "K", 24);
	}

	/*---------------------------------------------------------------*/
	/* Statusanzeige und Meldungen */

	function setPhase(phase, label) {
		state.phase = phase;
		state.statusLabel = label || null;
		if (!runningish() && phase !== "starting") {
			state.configDirty = false;
		}
		refreshUI();
	}

	function refreshUI() {
		if (window.A500Monitor && A500Monitor.applyMonitor) A500Monitor.applyMonitor(state.settings.monitor);
		if (window.A500Monitor && A500Monitor.applyCrt) A500Monitor.applyCrt(state.settings.crt);
		if (window.A500Sound) A500Sound.configure(state.settings.soundFx, state.settings.muted);
		if (window.A500Controls) A500Controls.refresh();
		if (window.A500SnapshotsUI) A500SnapshotsUI.refresh();
	}

	function log(msg, level) {
		if (window.A500Debug && A500Debug.addLog) A500Debug.addLog(msg, level);
	}

	function showError(text, detail) {
		state.lastError = text;
		var kind = $("alert-kind");
		if (kind) kind.textContent = "Fehler:";
		$("alert").classList.remove("alert-info");
		$("alert-text").textContent = text;
		$("alert").hidden = false;
		log("FEHLER: " + text + (detail ? " (" + detail + ")" : ""), "error");
	}

	function notify(text) {
		var kind = $("alert-kind");
		if (kind) kind.textContent = "Hinweis:";
		$("alert").classList.add("alert-info");
		$("alert-text").textContent = text;
		$("alert").hidden = false;
		log(text, "info");
	}

	function clearError() {
		state.lastError = null;
		$("alert").hidden = true;
		$("alert-text").textContent = "";
		$("alert").classList.remove("alert-info");
	}

	function showStorageWarning() {
		var el = $("storage-warning");
		var txt = $("storage-warning-text");
		if (!el || !txt) return;
		txt.textContent = "IndexedDB ist nicht verfügbar" + (state.storageError ? " (" + state.storageError + ")" : "") +
			". Bibliothek und Einstellungen bleiben nur bis zum Schließen der Seite erhalten. " +
			"ADFs können weiterhin geladen und über „Export“ gesichert werden.";
		el.hidden = false;
	}

	function hideStorageWarning() {
		var el = $("storage-warning");
		if (el) el.hidden = true;
	}

	/*---------------------------------------------------------------*/
	/* Einstellungen fuer SAE */

	function buildConfigOptions() {
		var r = state.rom;
		return {
			videoId: "screen",
			audioApi: "auto",
			mouseCapture: state.settings.mouseCapture !== false,
			keyboard: state.settings.keyboard !== false,
			input: {
				port0: state.settings.input.port0,
				port1: state.settings.input.port1,
				gamepad0: state.settings.input.gamepad0,
				gamepad1: state.settings.input.gamepad1
			},
			rom: (r.mode === "custom" || r.mode === "aros") ? {
				name: r.name,
				data: r.data,
				crc32: r.crc32,
				ext: r.ext ? { name: r.ext.name, data: r.ext.data, crc32: r.ext.crc32 } : null
			} : null,
			disks: [state.drives[0] || null, state.drives[1] || null],
			floppyTurbo: !!state.floppyTurbo
		};
	}

	function snapshotInput() {
		return JSON.stringify({
			mouseCapture: state.settings.mouseCapture !== false,
			keyboard: state.settings.keyboard !== false,
			input: state.settings.input,
			rom: romSnapshotKey()
		});
	}

	function updateDirtyState() {
		state.configDirty = runningish() && appliedConfig !== null && appliedConfig !== snapshotInput();
	}

	/* Wird von der Eingabe-Seite aufgerufen, z. B. { mouseCapture: false } oder { input: { port1: "none" } } */
	function updateSettings(patch) {
		if (!patch) return;
		if (typeof patch.muted === "boolean") state.settings.muted = patch.muted;
		if (typeof patch.mouseCapture === "boolean") state.settings.mouseCapture = patch.mouseCapture;
		if (typeof patch.keyboard === "boolean") state.settings.keyboard = patch.keyboard;
		if (patch.input) {
			for (var k in patch.input) {
				if (Object.prototype.hasOwnProperty.call(patch.input, k))
					state.settings.input[k] = patch.input[k];
			}
		}
		if (patch.monitor) {
			if (MONITOR_LOOKS.indexOf(patch.monitor.look) >= 0) state.settings.monitor.look = patch.monitor.look;
			if (typeof patch.monitor.fullscreenCase === "boolean") state.settings.monitor.fullscreenCase = patch.monitor.fullscreenCase;
		}
		if (patch.crt) {
			for (var c in patch.crt) {
				if (Object.prototype.hasOwnProperty.call(patch.crt, c) && typeof patch.crt[c] === "boolean")
					state.settings.crt[c] = patch.crt[c];
			}
		}
		if (patch.soundFx) {
			if (typeof patch.soundFx.enabled === "boolean") state.settings.soundFx.enabled = patch.soundFx.enabled;
			if (patch.soundFx.volume !== undefined) {
				var sv = Number(patch.soundFx.volume);
				if (!isNaN(sv)) state.settings.soundFx.volume = Math.max(0, Math.min(100, Math.round(sv)));
			}
		}
		updateDirtyState();
		refreshUI();
		persistSettingsSoon();
	}

	/*---------------------------------------------------------------*/
	/* Einstellungen und Laufwerke speichern (IndexedDB) */

	function settingsBlob() {
		return {
			version: 1,
			muted: !!state.settings.muted,
			mouseCapture: state.settings.mouseCapture !== false,
			keyboard: state.settings.keyboard !== false,
			input: {
				port0: state.settings.input.port0,
				port1: state.settings.input.port1,
				gamepad0: state.settings.input.gamepad0,
				gamepad1: state.settings.input.gamepad1
			},
			drives: {
				df0: state.drives[0] && state.drives[0].libraryId ? state.drives[0].libraryId : null,
				df1: state.drives[1] && state.drives[1].libraryId ? state.drives[1].libraryId : null
			},
			monitor: {
				look: state.settings.monitor.look,
				fullscreenCase: !!state.settings.monitor.fullscreenCase
			},
			crt: {
				enabled: state.settings.crt.enabled !== false,
				scanlines: state.settings.crt.scanlines !== false,
				glow: state.settings.crt.glow !== false,
				vignette: state.settings.crt.vignette !== false,
				flicker: state.settings.crt.flicker !== false
			},
			soundFx: {
				enabled: state.settings.soundFx.enabled !== false,
				volume: state.settings.soundFx.volume
			}
		};
	}

	function persistSettingsSoon() {
		if (!state.storageAvailable || !state.storageReady) return;
		if (persistTimer) clearTimeout(persistTimer);
		persistTimer = setTimeout(persistSettingsNow, PERSIST_DELAY);
	}

	function persistSettingsNow() {
		if (!state.storageAvailable || !state.storageReady) return;
		if (persistTimer) { clearTimeout(persistTimer); persistTimer = null; }
		A500Storage.setSetting("settings", settingsBlob()).catch(function(err) {
			log("Einstellungen konnten nicht gespeichert werden: " + ((err && err.message) || err), "warn");
		});
	}

	function mergeSettings(saved) {
		var s = state.settings;
		if (typeof saved.muted === "boolean") s.muted = saved.muted;
		if (typeof saved.mouseCapture === "boolean") s.mouseCapture = saved.mouseCapture;
		if (typeof saved.keyboard === "boolean") s.keyboard = saved.keyboard;
		if (saved.input && typeof saved.input === "object") {
			if (["mouse", "joyemu", "joy"].indexOf(saved.input.port0) >= 0) s.input.port0 = saved.input.port0;
			if (["joyemu-arrows", "joyemu-wasd", "joyemu-numpad", "joy", "none"].indexOf(saved.input.port1) >= 0) s.input.port1 = saved.input.port1;
			["gamepad0", "gamepad1"].forEach(function(k) {
				var n = parseInt(saved.input[k], 10);
				if (!isNaN(n) && n >= 0 && n <= 15) s.input[k] = n;
			});
		}
		if (saved.monitor && typeof saved.monitor === "object") {
			if (MONITOR_LOOKS.indexOf(saved.monitor.look) >= 0) s.monitor.look = saved.monitor.look;
			if (typeof saved.monitor.fullscreenCase === "boolean") s.monitor.fullscreenCase = saved.monitor.fullscreenCase;
		}
		if (saved.crt && typeof saved.crt === "object") {
			["enabled", "scanlines", "glow", "vignette", "flicker"].forEach(function(k) {
				if (typeof saved.crt[k] === "boolean") s.crt[k] = saved.crt[k];
			});
		}
		if (saved.soundFx && typeof saved.soundFx === "object") {
			if (typeof saved.soundFx.enabled === "boolean") s.soundFx.enabled = saved.soundFx.enabled;
			var sv = Number(saved.soundFx.volume);
			if (!isNaN(sv)) s.soundFx.volume = Math.max(0, Math.min(100, Math.round(sv)));
		}
	}

	/*---------------------------------------------------------------*/
	/* Kickstart-ROM: Auswahl, Anzeige, lokale Ablage */

	function renderRomUI() {
		var r = state.rom;
		var custom = r.mode === "custom";
		var aros = r.mode === "aros";
		var nameEl = $("rom-name"), metaEl = $("rom-meta");
		if (nameEl) nameEl.textContent = custom ? r.name
			: aros ? ((r.title || "AROS") + " " + (r.version || "") + " (mitgeliefert)")
			: ("KickSlopStart " + (r.version || "") + " (eingebettet)");
		if (metaEl) {
			metaEl.textContent = custom
				? (formatBytes(r.size) + " Bytes · CRC32 " + hex8(r.crc32) +
					((state.storageAvailable && state.storageReady) ? " · lokal gespeichert" : " · nur diese Sitzung"))
				: aros
					? (formatBytes(r.size) + " Bytes · SHA-256 " + String(r.sha256 || "").slice(0, 16) + "… · APL 1.1 · in A500 Lab enthalten")
					: (formatBytes(r.size) + " Bytes · SHA-256 " + String(r.sha256 || "").slice(0, 16) + "… · MIT-Lizenz");
		}
		var ext = (custom || aros) ? r.ext : null;
		var extName = $("rom-ext-name"), extMeta = $("rom-ext-meta");
		if (extName) extName.textContent = ext ? ext.name : "kein Extended-ROM";
		if (extMeta) extMeta.textContent = ext ? (formatBytes(ext.size) + " Bytes · CRC32 " + hex8(ext.crc32)) : "\u00a0";

		var extFile = $("rom-ext-file");
		if (extFile) extFile.disabled = !custom;
		var extButton = $("rom-ext-button");
		if (extButton) {
			extButton.classList.toggle("is-disabled", !custom);
			extButton.title = custom ? "Extended-ROM für AROS (aros-amiga-m68k-ext.bin, 512 KiB)" : "Zuerst ein eigenes Kickstart-ROM wählen";
		}
		var extClear = $("rom-ext-clear");
		if (extClear) extClear.disabled = !(custom && ext);
		var reset = $("rom-reset");
		if (reset) reset.disabled = !(custom || aros);
		var arosBtn = $("rom-aros");
		if (arosBtn) {
			arosBtn.disabled = aros || !makeBundledArosRom();
			arosBtn.textContent = aros ? "AROS ist gewählt" : "AROS verwenden";
		}

		var facts = $("board-rom-info");
		if (facts) {
			facts.textContent = custom
				? (r.name + (ext ? " + " + ext.name : "") + " (" + Math.round(r.size / 1024) + " KiB)")
				: aros
					? ((r.title || "AROS") + " " + (r.version || "") + " + Extended (" + Math.round(r.size / 1024) + " KiB + " + Math.round(ext.size / 1024) + " KiB)")
					: ("KickSlopStart " + (r.version || "") + " (256 KiB)");
		}
		if (window.A500Board && A500Board.setRomLabel) A500Board.setRomLabel(romShortLabel());
	}

	function persistRom() {
		if (!state.storageAvailable || !state.storageReady) return;
		var r = state.rom;
		var payload = null;
		if (r.mode === "custom") {
			payload = {
				mode: "custom",
				name: r.name,
				size: r.size,
				crc32: r.crc32,
				data: r.data,
				ext: r.ext ? { name: r.ext.name, size: r.ext.size, crc32: r.ext.crc32, data: r.ext.data } : null
			};
		} else if (r.mode === "aros") {
			payload = { mode: "aros" };
		}
		A500Storage.setSetting("rom", payload).catch(function(err) {
			log("ROM-Auswahl konnte nicht gespeichert werden: " + ((err && err.message) || err), "warn");
		});
	}

	function useBundledAros() {
		var rom = makeBundledArosRom();
		if (!rom) { showError("Die mitgelieferten AROS-ROMs sind nicht geladen."); return; }
		state.rom = rom;
		updateDirtyState();
		renderRomUI();
		refreshUI();
		persistRom();
		log("AROS " + (rom.version || "") + " (mitgeliefert, " + (rom.license || "APL") + ") gewählt – gilt ab dem nächsten Start", "info");
	}

	function resetRom() {
		state.rom = makeEmbeddedRom();
		updateDirtyState();
		renderRomUI();
		refreshUI();
		persistRom();
		log("Wieder eingebettetes KickSlopStart-ROM gewählt (gilt ab dem nächsten Start)", "info");
	}

	function clearRomExt() {
		if (state.rom.mode !== "custom" || !state.rom.ext) return;
		state.rom.ext = null;
		updateDirtyState();
		renderRomUI();
		refreshUI();
		persistRom();
		log("Extended-ROM entfernt", "info");
	}

	function restoreRom(saved) {
		try {
			if (saved && saved.mode === "aros") {
				var rom = makeBundledArosRom();
				if (!rom) return false;
				state.rom = rom;
				return true;
			}
			if (!saved || saved.mode !== "custom" || !saved.data) return false;
			var data = A500Storage.toBytes(saved.data);
			if (ROM_SIZES_MAIN.indexOf(data.length) < 0) return false;
			var ext = null;
			if (saved.ext && saved.ext.data) {
				var edata = A500Storage.toBytes(saved.ext.data);
				if (ROM_SIZES_EXT.indexOf(edata.length) >= 0) {
					ext = {
						name: String(saved.ext.name || "extended.rom"),
						data: edata,
						size: edata.length,
						crc32: (typeof saved.ext.crc32 === "number") ? (saved.ext.crc32 >>> 0) : crc32(edata)
					};
				}
			}
			state.rom = {
				mode: "custom",
				name: String(saved.name || "kickstart.rom"),
				data: data,
				size: data.length,
				crc32: (typeof saved.crc32 === "number") ? (saved.crc32 >>> 0) : crc32(data),
				ext: ext
			};
			return true;
		} catch (e) {
			return false;
		}
	}

	function loadRomFile(kind, file) {
		if (!file) return;
		clearError();
		readFileBytes(file, function(err, bytes) {
			if (err) { showError(err.message); return; }
			var name = file.name || (kind === "ext" ? "extended.rom" : "kickstart.rom");
			var size = bytes ? bytes.length : 0;

			if (kind === "ext") {
				if (state.rom.mode !== "custom") {
					showError("Bitte zuerst ein eigenes Kickstart-ROM wählen, bevor ein Extended-ROM geladen wird.");
					return;
				}
				if (ROM_SIZES_EXT.indexOf(size) < 0) {
					showError("„" + name + "“ ist kein gültiges Extended-ROM (erwartet 256 KiB oder 512 KiB, erhalten " + formatBytes(size) + " Bytes).");
					return;
				}
				state.rom.ext = { name: name, data: bytes, size: size, crc32: crc32(bytes) };
				log("Extended-ROM geladen: „" + name + "“ (" + formatBytes(size) + " Bytes, CRC32 " + hex8(state.rom.ext.crc32) + ")", "info");
			} else {
				if (ROM_SIZES_MAIN.indexOf(size) < 0) {
					showError("„" + name + "“ ist kein gültiges Kickstart-ROM (erwartet 256 KiB, 512 KiB oder 1 MiB, erhalten " + formatBytes(size) + " Bytes). Für AROS gehört das 512-KiB-Haupt-ROM (aros-amiga-m68k-rom.bin) hierher.");
					return;
				}
				/* Ein AROS-Extended-ROM nur behalten, wenn das neue Haupt-ROM ebenfalls ein AROS-ROM ist. */
				var keepExt = (state.rom.mode === "custom" && /aros/i.test(name)) ? state.rom.ext : null;
				state.rom = { mode: "custom", name: name, data: bytes, size: size, crc32: crc32(bytes), ext: keepExt };
				log("Kickstart-ROM geladen: „" + name + "“ (" + formatBytes(size) + " Bytes, CRC32 " + hex8(state.rom.crc32) + ")", "info");
				if (/aros/i.test(name) && !keepExt)
					log("Hinweis: Für AROS wird zusätzlich das Extended-ROM (aros-amiga-m68k-ext.bin) benötigt.", "warn");
			}

			updateDirtyState();
			renderRomUI();
			refreshUI();
			persistRom();
		});
	}

	function bindRomUi() {
		var main = $("rom-main-file"), ext = $("rom-ext-file"), reset = $("rom-reset"), extClear = $("rom-ext-clear");
		var aros = $("rom-aros");
		if (aros) aros.addEventListener("click", useBundledAros);
		if (main) main.addEventListener("change", function() {
			var f = main.files && main.files[0];
			main.value = "";
			if (f) loadRomFile("main", f);
		});
		if (ext) ext.addEventListener("change", function() {
			var f = ext.files && ext.files[0];
			ext.value = "";
			if (f) loadRomFile("ext", f);
		});
		if (reset) reset.addEventListener("click", resetRom);
		if (extClear) extClear.addEventListener("click", clearRomExt);
	}

	/*---------------------------------------------------------------*/
	/* Steuerung */

	/* Gemeinsamer Start fuer frischen Start und Snapshot-Wiederherstellung.
	   restoreState ist null oder der rohe SAE-Zustand, der vor der ersten
	   Instruktion eingesetzt wird. */
	function runStart(restoreState) {
		if (!(state.phase === "stopped" || state.phase === "error")) return Promise.resolve();
		clearError();

		/* Laufwerksgeraeusche: AudioContext aus der Nutzeraktion (Start-Klick) heraus
		   anlegen/fortsetzen, damit die Autoplay-Regeln der Browser es erlauben. */
		if (window.A500Sound) {
			A500Sound.configure(state.settings.soundFx, state.settings.muted);
			A500Sound.unlock();
		}

		/* Zwei Gamepad-Ports duerfen nicht dasselbe Geraet verwenden (SAE lehnt das sonst ab). */
		var inp = state.settings.input;
		if (inp.port0 === "joy" && inp.port1 === "joy" && Number(inp.gamepad0) === Number(inp.gamepad1)) {
			showError("Dasselbe Gamepad kann nicht gleichzeitig an Port 1 und Port 2 verwendet werden. Bitte zwei verschiedene Joysticks auswählen oder einen Port auf Tastatur-Joystick stellen.");
			return Promise.resolve();
		}

		/* AROS braucht zusaetzlich das Extended-ROM; vorab pruefen, damit SAE gar nicht
		   erst mit fehlenden ROM-Dateien initialisiert wird. */
		if (state.rom.mode === "custom" && /aros/i.test(state.rom.name) && !state.rom.ext) {
			showError("Für das AROS-ROM wird zusätzlich das Extended-ROM benötigt (aros-amiga-m68k-ext.bin). Bitte im Reiter „Hardware“ unter „Kickstart-ROM“ auswählen.");
			setPhase("error");
			return Promise.resolve();
		}

		setPhase("starting", "Startet …");

		try {
			emu.configure(buildConfigOptions());
			state.floppyTurbo = false; /* einmaliger Turbo-Schalter ist mit diesem Start verbraucht */
		} catch (e) {
			showError("Der Emulator konnte nicht konfiguriert werden: " + (e && e.message ? e.message : e));
			setPhase("error");
			return Promise.resolve();
		}
		/* Breakpoints der Seitensitzung vor dem ersten Emulationsschritt an SAE übergeben. */
		if (window.A500Debugger && A500Debugger.onBeforeStart) A500Debugger.onBeforeStart();
		appliedConfig = snapshotInput();
		state.configDirty = false;
		refreshUI();

		var starter = restoreState ? emu.startRestore(restoreState) : emu.start();
		return starter.then(function(err) {
			var restoreError = restoreState ? emu.getLastRestoreError() : null;
			if (restoreError) {
				showError("Der Snapshot konnte nicht angewendet werden: " + ((restoreError && restoreError.message) || restoreError));
				state.restoreFailed = true;
				setPhase("error");
				try { emu.stop(); } catch (e) {}
				return;
			}
			if (err !== SAEE_None) {
				showError(a500FehlerText(err));
				setPhase("error");
			}
		});
	}

	function start() {
		return runStart(null);
	}

	function stop() {
		if (!runningish()) return;
		setPhase("stopping", "Stoppt …");
		flushAllDrives();
		var err = emu.stop();
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
			setPhase("error");
		}
	}

	function reset() {
		if (state.phase !== "running") return;
		clearError();
		var err = emu.reset(false, false);
		if (err !== SAEE_None) {
			showError(a500FehlerText(err));
		} else {
			state.statusLabel = "Reset …";
			refreshUI();
		}
	}

	function restart() {
		if (runningish()) {
			state.restartPending = true;
			stop();
		} else if (state.phase === "stopped" || state.phase === "error") {
			start();
		}
	}

	function togglePause() {
		if (state.phase === "running") {
			var err = emu.pause(true);
			if (err !== SAEE_None) showError(a500FehlerText(err));
		} else if (state.phase === "paused") {
			/* Nach einem Debugger-Halt (Breakpoint/Schritt) sofort und ohne 500-ms-Poll weiterlaufen. */
			if (emu.isDebugHalted && emu.isDebugHalted() && emu.debugContinue())
				return;
			var err2 = emu.pause(false);
			if (err2 !== SAEE_None) showError(a500FehlerText(err2));
		}
	}

	function toggleMute() {
		var m = !state.settings.muted;
		state.settings.muted = m;
		if (runningish()) {
			var err = emu.mute(m);
			if (err !== SAEE_None) {
				showError(a500FehlerText(err));
				return;
			}
			log(m ? "Ton stummgeschaltet" : "Ton eingeschaltet", "info");
		}
		refreshUI();
		persistSettingsSoon();
	}

	/* Vollbild ueber die Fullscreen-API auf dem aeusseren Rahmen (#crt):
	   Canvas, CRT-Ebenen und Pause-/Idle-Overlays sind darin enthalten.
	   Ob zusaetzlich das Gehaeuse erscheint, steuert A500Monitor. */
	function toggleFullscreen() {
		if (!runningish()) return;
		if (state.fullscreen || A500Monitor.isFullscreen()) {
			A500Monitor.exitFullscreen().catch(function(err) {
				showError("Vollbild konnte nicht beendet werden: " + ((err && err.message) || String(err || "unbekannter Fehler")));
			});
		} else {
			A500Monitor.enterFullscreen().catch(function(err) {
				showError("Vollbild konnte nicht geöffnet werden: " + ((err && err.message) || String(err || "unbekannter Fehler")));
			});
		}
	}

	/*---------------------------------------------------------------*/
	/* Laufwerke, Bibliothek, Speichern */

	function readFileBytes(file, callback) {
		var reader = new FileReader();
		reader.onload = function() { callback(null, new Uint8Array(reader.result)); };
		reader.onerror = function() { callback(new Error("Die Datei konnte nicht gelesen werden.")); };
		reader.readAsArrayBuffer(file);
	}

	function readFileBytesAsync(file) {
		return new Promise(function(resolve, reject) {
			readFileBytes(file, function(err, bytes) {
				if (err) reject(err); else resolve(bytes);
			});
		});
	}

	function validateAdf(name, bytes) {
		if (!bytes || bytes.length !== ADF_SIZE) {
			return "„" + name + "“ ist keine gültige ADF-Diskette (erwartet " + formatBytes(ADF_SIZE) +
				" Bytes, erhalten " + formatBytes(bytes ? bytes.length : 0) + ").";
		}
		return null;
	}

	function makeDisk(name, bytes, bundledKey) {
		var d = { name: name, data: bytes, size: bytes.length, crc32: crc32(bytes) };
		if (bundledKey) d.bundledKey = bundledKey;
		return d;
	}

	function base64ToBytes(b64) {
		var bin = atob(b64);
		var out = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	}

	function diskMeta(disk) {
		var base = formatBytes(disk.size) + " Bytes · CRC32 " + hex8(disk.crc32);
		if (disk.bundledKey) base += " · Mitgeliefert";
		if (disk.libraryId) base += " · Bibliothek";
		else if (state.storageReady) base += " · ohne Bibliothek";
		if (disk.playlist) {
			var pl = disk.playlist;
			base += " · M3U „" + pl.name + "“ " + ((pl.index | 0) + 1) + "/" + pl.entries.length;
		}
		return base;
	}

	/* Zustandszeile unter der Spuranzeige */
	function driveStatus(disk) {
		if (disk.pendingSaves > 0)
			return { text: "Speichert in Bibliothek …", kind: "warn" };
		if (disk.dirty)
			return state.storageAvailable
				? { text: "Geändert – wird gespeichert …", kind: "warn" }
				: { text: "Geändert – nicht dauerhaft gespeichert (Export möglich)", kind: "warn" };
		if (disk.savedAt) {
			var t = formatTime(disk.savedAt);
			return state.storageAvailable
				? { text: "In Bibliothek gespeichert (" + t + ")", kind: "ok" }
				: { text: "Im Arbeitsspeicher gesichert (" + t + ") – Export möglich", kind: "warn" };
		}
		if (!state.storageAvailable && state.storageReady)
			return { text: "Nur im Arbeitsspeicher – nicht dauerhaft gespeichert", kind: "warn" };
		return { text: "", kind: "" };
	}

	function renderDrive(unit) {
		var d = state.drives[unit];
		if (!d) {
			A500Drives.renderDisk(unit, null);
			A500Drives.renderPlaylist(unit, null);
		} else {
			A500Drives.renderDisk(unit, { name: d.name, meta: diskMeta(d) });
			var st = driveStatus(d);
			A500Drives.renderStatus(unit, st.text, st.kind);
			if (d.playlist) {
				A500Drives.renderPlaylist(unit, {
					name: d.playlist.name,
					index: d.playlist.index,
					entries: d.playlist.entries,
					busy: !!playlistSwitching[unit]
				});
			} else {
				A500Drives.renderPlaylist(unit, null);
			}
		}
		/* Karte "Eigenes Laufwerk": Schreib-Knopf haengt davon ab, ob im gewaehlten
		   Emulator-Laufwerk eine Diskette liegt. */
		if (window.A500GreaseUI && A500GreaseUI.refresh) A500GreaseUI.refresh();
	}

	function renderLibrary() {
		if (window.A500Library) A500Library.render();
	}

	function refreshLibrary() {
		if (!state.storageAvailable) {
			state.library = [];
			renderLibrary();
			return Promise.resolve();
		}
		return A500Storage.listDisks().then(function(list) {
			state.library = list;
			return adoptLegacyBundled();
		}).then(function(list) {
			state.library = list || state.library;
			return ensureLibraryHashes();
		}).then(function() {
			renderLibrary();
		}).catch(function(err) {
			log("Bibliothek konnte nicht gelesen werden: " + ((err && err.message) || err), "warn");
		});
	}

	/* Legt eine Diskette ein (oder wechselt sie im laufenden Betrieb). */
	function insertDisk(unit, disk, opts) {
		opts = opts || {};
		disk.libraryId = disk.libraryId || null;
		disk.dirty = false;
		disk.pendingSaves = 0;
		disk.savedAt = disk.savedAt || null;
		var err = emu.insertDisk(unit, disk);
		if (typeof err === "number" && err !== SAEE_None) {
			showError(a500FehlerText(err));
			return false;
		}
		state.drives[unit] = disk;
		renderDrive(unit);
		if (runningish() && window.A500Sound) A500Sound.onDiskInserted(unit);
		if (opts.persist !== false) persistSettingsSoon();
		renderLibrary();
		return true;
	}

	/* Gepruefte ADF-Bytes in die Bibliothek uebernehmen und ins Laufwerk legen.
	   sourceZip/adfCount beschreiben die Herkunft aus einem ZIP-Archiv;
	   originNote ist ein freier Herkunftstext (z. B. "vom echten Laufwerk gelesen"). */
	function acceptDiskBytes(unit, name, bytes, sourceZip, adfCount, originNote) {
		var problem = validateAdf(name, bytes);
		if (problem) { showError(problem); return; }
		var disk = makeDisk(name, bytes);
		var origin = originNote
			? (" (" + originNote + ")")
			: (sourceZip
				? (" (aus ZIP „" + sourceZip + "“" + (adfCount > 1 ? ", " + adfCount + " ADFs im Archiv – erste verwendet" : "") + ")")
				: "");

		if (state.storageAvailable && state.storageReady) {
			A500Storage.addDisk({ name: disk.name, data: disk.data, crc32: disk.crc32 }).then(function(rec) {
				disk.libraryId = rec.id;
				if (insertDisk(unit, disk)) {
					log("DF" + unit + ": „" + disk.name + "“ eingelegt (" + diskMeta(disk) + ")" + origin, "info");
					return refreshLibrary();
				}
			}).catch(function(e) {
				log("Übernahme in die Bibliothek fehlgeschlagen: " + ((e && e.message) || e), "warn");
				if (insertDisk(unit, disk))
					log("DF" + unit + ": „" + disk.name + "“ nur im Arbeitsspeicher eingelegt" + origin, "info");
				notify("Die Diskette „" + disk.name + "“ konnte nicht in die Bibliothek übernommen werden und liegt nur im Arbeitsspeicher.");
			});
		} else {
			if (insertDisk(unit, disk))
				log("DF" + unit + ": „" + disk.name + "“ eingelegt (" + diskMeta(disk) + ")" + origin, "info");
		}
	}

	function fileNameBase(path) {
		if (window.A500M3u && A500M3u.basename) return A500M3u.basename(path);
		var parts = String(path || "").replace(/\\/g, "/").split("/");
		return parts[parts.length - 1] || "";
	}

	function makePlaylistId() {
		return "m" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
	}

	function makePlaylistRuntime(id, name, entries, index) {
		return { id: id, name: name, index: index | 0, entries: entries };
	}

	/* Liefert die Bytes eines M3U-Eintrags aus dem Laufzeit-Cache oder der Bibliothek. */
	function playlistEntryDisk(entry) {
		return Promise.resolve(entry).then(function(en) {
			if (en.data) return en;
			if (!en.libraryId) throw new Error("Die Diskette „" + en.name + "“ ist nicht mehr verfügbar.");
			return A500Storage.getDisk(en.libraryId).then(function(rec) {
				if (!rec) throw new Error("Die Diskette „" + en.name + "“ fehlt in der Bibliothek.");
				en.data = A500Storage.toBytes(rec.data);
				en.size = en.data.length;
				en.crc32 = rec.crc32 >>> 0;
				en.sha256 = rec.sha256 || "";
				if (rec.name) en.name = rec.name;
				return en;
			});
		});
	}

	function insertPlaylistDisk(unit, pl, index, opts) {
		return playlistEntryDisk(pl.entries[index]).then(function(en) {
			pl.index = index;
			var disk = {
				name: en.name,
				data: en.data,
				size: en.data.length,
				crc32: (typeof en.crc32 === "number") ? (en.crc32 >>> 0) : crc32(en.data),
				sha256: en.sha256 || "",
				libraryId: en.libraryId || null,
				playlist: pl
			};
			var ok = insertDisk(unit, disk, opts || {});
			if (ok) log("DF" + unit + ": M3U „" + pl.name + "“ – Diskette " + (index + 1) + "/" + pl.entries.length +
				" „" + disk.name + "“ eingelegt (" + diskMeta(disk) + ")", "info");
			return ok;
		});
	}

	/* Mehrere geprüfte ADFs als M3U-Satz in die Bibliothek übernehmen und die
	   erste Diskette einlegen. Ohne Bibliothek bleibt der Satz in der Sitzung. */
	function importPlaylist(unit, m3uName, disks, sourceNote) {
		if (!disks || !disks.length) {
			showError("Die M3U-Liste „" + fileNameBase(m3uName) + "“ enthält keine Disketten.");
			return Promise.resolve(false);
		}
		for (var i = 0; i < disks.length; i++) {
			var problem = validateAdf(disks[i].name, disks[i].bytes);
			if (problem) { showError("M3U „" + fileNameBase(m3uName) + "“: " + problem); return Promise.resolve(false); }
		}
		var playlistName = fileNameBase(m3uName) || "M3U-Liste";
		var playlistId = makePlaylistId();
		var cur = state.drives[unit];
		if (cur && runningish() && emu.isDiskModified(unit)) saveDrive(unit, "vor Wechsel");

		function memoryEntries() {
			return disks.map(function(d) {
				return {
					name: d.name, data: d.bytes, size: d.bytes.length,
					crc32: crc32(d.bytes), sha256: "", libraryId: null
				};
			});
		}

		function mountWithEntries(entries) {
			var pl = makePlaylistRuntime(playlistId, playlistName, entries, 0);
			return insertPlaylistDisk(unit, pl, 0, { persist: true }).then(function(ok) {
				if (ok) {
					var extra = sourceNote ? " (" + sourceNote + ")" : "";
					log("M3U-Liste „" + playlistName + "“ mit " + disks.length + " " +
						(disks.length === 1 ? "Diskette" : "Disketten") + " geladen, in DF" + unit +
						" beginnt „" + entries[0].name + "“" + extra, "info");
					if (disks.length > 1)
						notify("M3U-Liste „" + playlistName + "“ mit " + disks.length + " Disketten geladen – im Laufwerk DF" + unit + " lässt sich die Diskette umschalten.");
				}
				return ok;
			});
		}

		if (state.storageAvailable && state.storageReady) {
			var addedIds = [];
			var recs = [];
			var chain = Promise.resolve();
			disks.forEach(function(d, idx) {
				chain = chain.then(function() {
					return A500Storage.addDisk({
						name: d.name, data: d.bytes, crc32: crc32(d.bytes),
						playlistId: playlistId, playlistName: playlistName, playlistIndex: idx
					}).then(function(rec) {
						addedIds.push(rec.id);
						recs.push(rec);
					});
				});
			});
			var addPromise = chain.then(function() {
				var entries = disks.map(function(d, idx) {
					return {
						name: d.name, data: d.bytes, size: d.bytes.length,
						crc32: crc32(d.bytes), sha256: "", libraryId: recs[idx].id
					};
				});
				return refreshLibrary().then(function() { return entries; });
			}, function(e) {
				log("Übernahme des M3U-Satzes „" + playlistName + "“ in die Bibliothek fehlgeschlagen: " +
					((e && e.message) || e), "warn");
				var cleanup = addedIds.map(function(id) {
					return A500Storage.deleteDisk(id).catch(function() {});
				});
				return Promise.all(cleanup).then(function() {
					notify("Der M3U-Satz „" + playlistName + "“ konnte nicht in die Bibliothek übernommen werden und bleibt nur im Arbeitsspeicher.");
					return null;
				});
			});
			return addPromise.then(function(entries) {
				if (entries) return mountWithEntries(entries);
				return mountWithEntries(memoryEntries());
			});
		}
		return mountWithEntries(memoryEntries());
	}

	/* Diskette innerhalb eines geladenen M3U-Satzes wechseln (auch im laufenden Betrieb). */
	function selectPlaylistDisk(unit, index) {
		var d = state.drives[unit];
		if (!d || !d.playlist) return Promise.resolve(false);
		var pl = d.playlist;
		index = parseInt(index, 10);
		if (isNaN(index) || index < 0 || index >= pl.entries.length) return Promise.resolve(false);
		if (index === pl.index) return Promise.resolve(true);
		if (playlistSwitching[unit]) return Promise.resolve(false);
		playlistSwitching[unit] = true;
		renderDrive(unit);
		return Promise.resolve().then(function() {
			var cur = state.drives[unit];
			if (cur && cur.playlist === pl) {
				if ((runningish() && emu.isDiskModified(unit)) || cur.dirty) saveDrive(unit, "vor Diskettenwechsel");
				var ce = pl.entries[pl.index];
				if (ce && cur.data) {
					ce.data = cur.data;
					ce.size = cur.size;
					ce.crc32 = cur.crc32;
					ce.sha256 = cur.sha256 || ce.sha256 || "";
				}
			}
			return insertPlaylistDisk(unit, pl, index, { persist: true });
		}).catch(function(e) {
			showError("Diskettenwechsel in M3U „" + pl.name + "“ fehlgeschlagen: " + ((e && e.message) || e));
			return false;
		}).then(function(ok) {
			playlistSwitching[unit] = false;
			renderDrive(unit);
			renderLibrary();
			return ok;
		});
	}

	function playlistStep(unit, delta) {
		var d = state.drives[unit];
		if (!d || !d.playlist) return Promise.resolve(false);
		return selectPlaylistDisk(unit, (d.playlist.index | 0) + (delta | 0));
	}

	/* M3U-Einträge gegen die mitgelieferten Dateien auflösen und laden. */
	function loadM3uLines(unit, m3uEntry, lines, allEntries) {
		if (!lines.length) {
			showError("Die M3U-Liste „" + m3uEntry.name + "“ enthält keine Einträge.");
			return Promise.resolve(false);
		}
		var files = allEntries.filter(function(e) { return e !== m3uEntry; }).map(function(e) {
			return { path: e.path, name: e.name, entry: e };
		});
		var res = A500M3u.resolve(m3uEntry.path, lines, files);
		if (res.missing.length) {
			showError("Die M3U-Liste „" + m3uEntry.name + "“ verweist auf Dateien, die nicht mitgeliefert wurden: " +
				res.missing.join(", ") + ". Bitte die M3U zusammen mit den Disketten (ADF oder ZIP mit ADF) auswählen, den Ordner mit M3U und Disketten auf das Laufwerk ziehen oder ein ZIP-Archiv mit M3U und ADFs laden.");
			return Promise.resolve(false);
		}
		var disks = [];
		var zipNotes = [];
		var chain = Promise.resolve();
		res.matched.forEach(function(m) {
			chain = chain.then(function() {
				var src = m.file.entry;
				return readFileBytesAsync(src.file).then(function(data) {
					var name = src.name || fileNameBase(m.path);
					if (window.A500Zip && A500Zip.looksLikeZip(name, data)) {
						return A500Zip.extractAdf(data).then(function(resZip) {
							var problem = validateAdf(resZip.adfName, resZip.data);
							if (problem) throw new Error("„" + name + "“: " + problem);
							disks.push({ name: resZip.adfName, bytes: resZip.data });
							if (resZip.adfCount > 1)
								zipNotes.push("„" + name + "“ enthält " + resZip.adfCount +
									" ADF-Disketten – verwendet wird „" + resZip.adfName + "“");
						}, function(e) {
							throw new Error("„" + name + "“: " + ((e && e.message) || e));
						});
					}
					var problem = validateAdf(name, data);
					if (problem) throw new Error(problem);
					disks.push({ name: name, bytes: data });
				});
			});
		});
		return chain.then(function() {
			if (zipNotes.length) notify("M3U-Liste „" + m3uEntry.name + "“: " + zipNotes.join("; ") + ".");
			return importPlaylist(unit, m3uEntry.name, disks, "M3U-Liste");
		}).catch(function(e) {
			showError("M3U „" + m3uEntry.name + "“: " + ((e && e.message) || e));
			return false;
		});
	}

	function loadM3uFromEntry(unit, m3uEntry, allEntries) {
		return readFileBytesAsync(m3uEntry.file).then(function(bytes) {
			return loadM3uLines(unit, m3uEntry, A500M3u.parse(A500M3u.decode(bytes)), allEntries);
		}).catch(function(e) {
			showError("M3U „" + m3uEntry.name + "“: " + ((e && e.message) || e));
			return false;
		});
	}

	/* Einzelne ADF, ZIP (mit oder ohne M3U) oder M3U-Textdatei verarbeiten. */
	function processDiskEntry(unit, entry) {
		return readFileBytesAsync(entry.file).then(function(bytes) {
			var fname = entry.name || fileNameBase(entry.path) || "diskette.adf";
			if (window.A500M3u && A500M3u.looksLikeM3u(fname, bytes))
				return loadM3uLines(unit, entry, A500M3u.parse(A500M3u.decode(bytes)), [entry]);
			if (!(window.A500Zip && A500Zip.looksLikeZip(fname, bytes))) {
				acceptDiskBytes(unit, fname, bytes, null, 0);
				return true;
			}
			return A500Zip.extractPlaylist(bytes).then(function(pl) {
				if (pl) {
					var disks = pl.disks.map(function(d) { return { name: d.name, bytes: d.data }; });
					return importPlaylist(unit, pl.m3uName, disks, "ZIP „" + fname + "“");
				}
				return A500Zip.extractAdf(bytes).then(function(res) {
					if (res.adfCount > 1)
						notify("Die ZIP-Datei „" + fname + "“ enthält " + res.adfCount + " ADF-Disketten – verwendet wird „" + res.adfName + "“.");
					acceptDiskBytes(unit, res.adfName, res.data, fname, res.adfCount);
					return true;
				});
			}).catch(function(e) {
				showError("ZIP „" + fname + "“: " + ((e && e.message) || e));
				return false;
			});
		}).catch(function(e) {
			showError((e && e.message) || String(e));
			return false;
		});
	}

	function loadDiskEntries(unit, entries) {
		if (!entries || !entries.length) return Promise.resolve(false);
		clearError();
		var m3us = entries.filter(function(e) { return /\.m3u8?$/i.test(e.name || ""); });
		if (!m3us.length) {
			if (entries.length > 1)
				notify("Mehrere Dateien ausgewählt oder abgelegt – es wird nur die erste verwendet: „" + entries[0].name +
					"“. Für eine M3U-Liste bitte die M3U-Datei mit auswählen.", "info");
			return processDiskEntry(unit, entries[0]);
		}
		if (m3us.length > 1)
			notify("Mehrere M3U-Listen gefunden – verwendet wird „" + m3us[0].name + "“.", "info");
		return loadM3uFromEntry(unit, m3us[0], entries);
	}

	/* ADF, ZIP oder M3U (mit den zugehoerigen ADFs) aus einer Dateiauswahl laden. */
	function loadDiskFiles(unit, files) {
		var entries = [];
		for (var i = 0; i < (files ? files.length : 0); i++) {
			var f = files[i];
			if (!f) continue;
			var path = f.__a500Path || f.webkitRelativePath || f.name || ("datei-" + i);
			entries.push({ name: f.name || fileNameBase(path), path: path, file: f });
		}
		return loadDiskEntries(unit, entries);
	}

	/* Einzeldatei-Variante (bisherige Schnittstelle). */
	function loadDiskFile(unit, file) {
		if (!file) return Promise.resolve(false);
		return loadDiskFiles(unit, [file]);
	}

	function stripLeadingSlash(path) {
		return String(path || "").replace(/^\/+/, "");
	}

	function collectDropTargets(dt) {
		var targets = [];
		if (!dt) return targets;
		if (dt.items && dt.items.length) {
			for (var i = 0; i < dt.items.length; i++) {
				var item = dt.items[i];
				if (!item || item.kind !== "file") continue;
				var entry = null;
				try { entry = (typeof item.webkitGetAsEntry === "function") ? item.webkitGetAsEntry() : null; } catch (e) {}
				if (entry) { targets.push(entry); continue; }
				var f = null;
				try { f = item.getAsFile ? item.getAsFile() : null; } catch (e2) {}
				if (f) targets.push(f);
			}
		}
		if (!targets.length && dt.files) {
			for (var j = 0; j < dt.files.length; j++) if (dt.files[j]) targets.push(dt.files[j]);
		}
		return targets;
	}

	/* Verzeichnisse eines Drag & Drop rekursiv einlesen (Pfade bleiben erhalten). */
	function walkDroppedEntry(entry) {
		if (!entry) return Promise.resolve([]);
		if (entry.isFile) {
			return new Promise(function(resolve) {
				try {
					entry.file(function(f) {
						var path = stripLeadingSlash(entry.fullPath) || f.name || entry.name || "datei";
						resolve([{ name: f.name || entry.name || "datei", path: path, file: f }]);
					}, function() { resolve([]); });
				} catch (e) { resolve([]); }
			});
		}
		if (entry.isDirectory) {
			var reader;
			try { reader = entry.createReader(); } catch (e) { return Promise.resolve([]); }
			function readBatch() {
				return new Promise(function(resolve) {
					try {
						reader.readEntries(function(batch) { resolve(batch || []); }, function() { resolve([]); });
					} catch (e) { resolve([]); }
				});
			}
			function drain(all) {
				return readBatch().then(function(batch) {
					if (!batch.length) return all;
					return drain(all.concat(batch));
				});
			}
			return drain([]).then(function(children) {
				var chain = Promise.resolve();
				var collected = [];
				children.forEach(function(ch) {
					chain = chain.then(function() {
						return walkDroppedEntry(ch).then(function(arr) { collected = collected.concat(arr); });
					});
				});
				return chain.then(function() { return collected; });
			});
		}
		return Promise.resolve([]);
	}

	/* Drag & Drop: Dateien, Ordner (M3U + ADFs) und mehrere Dateien. */
	function loadDiskDrop(unit, dt) {
		var targets = collectDropTargets(dt);
		if (!targets.length) return Promise.resolve(false);
		clearError();
		var chain = Promise.resolve();
		var collected = [];
		targets.forEach(function(t) {
			chain = chain.then(function() {
				if (t && (t.isFile || t.isDirectory)) {
					return walkDroppedEntry(t).then(function(arr) { collected = collected.concat(arr); });
				}
				if (t && t.name)
					collected.push({ name: t.name, path: t.webkitRelativePath || t.name, file: t });
			});
		});
		return chain.then(function() {
			if (!collected.length) {
				notify("Im abgelegten Ordner wurden keine passenden Dateien gefunden.");
				return false;
			}
			return loadDiskEntries(unit, collected);
		});
	}

	/* Baut aus den Bibliothekseintraegen mit derselben playlistId den
	   M3U-Satz (sortiert nach Listenposition) fuer ein Laufwerk auf. */
	function playlistFromLibraryRecord(rec) {
		if (!rec || !rec.playlistId) return Promise.resolve(null);
		return A500Storage.listDisks().then(function(all) {
			var metas = (all || []).filter(function(m) { return m.playlistId === rec.playlistId; });
			if (!metas.length) return null;
			metas.sort(function(a, b) {
				return ((a.playlistIndex | 0) - (b.playlistIndex | 0));
			});
			var idx = -1;
			for (var i = 0; i < metas.length; i++) if (metas[i].id === rec.id) { idx = i; break; }
			if (idx < 0) return null;
			var entries = metas.map(function(m) {
				return {
					libraryId: m.id, name: m.name, size: m.size,
					crc32: m.crc32 >>> 0, sha256: m.sha256 || ""
				};
			});
			return { id: rec.playlistId, name: rec.playlistName || "M3U-Liste", index: idx, entries: entries };
		}).catch(function() { return null; });
	}

	/* Diskette aus der Bibliothek in ein Laufwerk legen (auch beim Wiederherstellen). */
	function mountFromLibrary(unit, id, opts) {
		opts = opts || {};
		return A500Storage.getDisk(id).then(function(rec) {
			if (!rec) {
				if (!opts.quiet) { showError("Diese Diskette ist nicht mehr in der Bibliothek."); refreshLibrary(); }
				return false;
			}
			var cur = state.drives[unit];
			if (cur && cur.libraryId === id && (cur.playlist || !rec.playlistId)) {
				renderLibrary();
				return true;
			}
			if (cur && runningish() && emu.isDiskModified(unit)) saveDrive(unit, "vor Wechsel");
			var disk = {
				name: rec.name,
				data: A500Storage.toBytes(rec.data),
				size: rec.size,
				crc32: rec.crc32 >>> 0,
				sha256: rec.sha256 || "",
				libraryId: rec.id,
				bundledKey: rec.bundledKey || null
			};
			return playlistFromLibraryRecord(rec).then(function(pl) {
				if (pl) {
					var entry = pl.entries[pl.index];
					if (entry) {
						entry.data = disk.data;
						entry.size = disk.size;
						entry.crc32 = disk.crc32;
						entry.sha256 = disk.sha256;
					}
					disk.playlist = pl;
				}
				var ok = insertDisk(unit, disk, { persist: opts.persist !== false });
				if (ok) log("DF" + unit + ": „" + disk.name + "“ aus Bibliothek eingelegt (" + diskMeta(disk) + ")", "info");
				renderLibrary();
				return ok;
			});
		}).catch(function(err) {
			if (!opts.quiet) showError("Diskette konnte nicht aus der Bibliothek geladen werden: " + ((err && err.message) || err));
			return false;
		});
	}

	/* M3U-Satz aus der Bibliothek in ein Laufwerk legen (beginnt bei Diskette 1). */
	function mountPlaylistFromLibrary(unit, playlistId, opts) {
		opts = opts || {};
		var metas = (state.library || []).filter(function(m) {
			return m.playlistId === playlistId && !m.bundledKey;
		});
		if (!metas.length) {
			showError("Dieser M3U-Satz ist nicht mehr in der Bibliothek.");
			refreshLibrary();
			return Promise.resolve(false);
		}
		metas.sort(function(a, b) { return ((a.playlistIndex | 0) - (b.playlistIndex | 0)); });
		return mountFromLibrary(unit, metas[0].id, opts);
	}

	/*---------------------------------------------------------------*/
	/* Mitgelieferte Software (Katalog in js/bundled.js) */

	function bundledCatalog() {
		return (window.A500BUNDLED_CATALOG && window.A500BUNDLED_CATALOG.length) ? window.A500BUNDLED_CATALOG : [];
	}

	function bundledEntry(key) {
		var cat = bundledCatalog();
		for (var i = 0; i < cat.length; i++) if (cat[i].key === key) return cat[i];
		return null;
	}

	var bundledInfoCache = {};

	/* Liefert die dekodierten Daten eines Katalogeintrags (einmalig dekodiert). */
	function bundledInfo(key) {
		var entry = bundledEntry(key);
		if (!entry) return null;
		var img = window[entry.diskGlobal];
		if (!img || !img.base64) return null;
		var cached = bundledInfoCache[key];
		if (cached && cached.sha256 === img.sha256 && cached.size === img.size) return cached;
		var bytes;
		try { bytes = base64ToBytes(img.base64); }
		catch (e) { return null; }
		cached = {
			key: key,
			name: img.name,
			title: img.title || entry.title || img.name,
			version: img.version || "",
			license: img.license || "",
			size: bytes.length,
			sha256: img.sha256 || "",
			bytes: bytes,
			crc32: crc32(bytes) >>> 0
		};
		bundledInfoCache[key] = cached;
		return cached;
	}

	function findBundledRecord(key) {
		var lib = state.library || [];
		for (var i = 0; i < lib.length; i++) if (lib[i].bundledKey === key) return lib[i];
		return null;
	}

	/* Alte AMOS-Bibliothekseintraege (vor der Bibliotheks-Neustrukturierung)
	   anhand bekannter Original-CRCs als mitgelieferten Titel kennzeichnen. */
	function adoptLegacyBundled() {
		if (!state.storageAvailable || !state.storageReady) return Promise.resolve(state.library);
		var cat = bundledCatalog();
		var jobs = [];
		(state.library || []).forEach(function(meta) {
			if (meta.bundledKey || meta.playlistId) return;
			var crc = meta.crc32 >>> 0;
			for (var i = 0; i < cat.length; i++) {
				var info = bundledInfo(cat[i].key);
				if (!info) continue;
				var old = cat[i].oldCrcs || [];
				if (crc === info.crc32 || old.indexOf(crc) >= 0) {
					jobs.push(A500Storage.setDiskBundled(meta.id, cat[i].key));
					break;
				}
			}
		});
		if (!jobs.length) return Promise.resolve(state.library);
		return Promise.all(jobs).then(function() { return A500Storage.listDisks(); });
	}

	/* Mitgelieferte Diskette in ein Laufwerk legen und optional sofort starten.
	   opts = { start: true|false, unit: 0|1, options: { turbo: true|false } }.
	   Eine vorhandene Kopie in der Bibliothek wird verwendet: unveraendert,
	   automatisch auf den aktuellen Originalstand gebracht (oldCrcs) oder als
	   vom Nutzer geaenderte Kopie (z. B. mit gespeicherten Programmen) erhalten.
	   Liefert ein Promise mit { ok, message? }. */
	function insertBundled(key, opts) {
		opts = opts || {};
		var entry = bundledEntry(key);
		var info = entry ? bundledInfo(key) : null;
		if (!info) return Promise.resolve({ ok: false, message: "Die mitgelieferte Diskette ist nicht geladen." });
		if (state.phase === "starting" || state.phase === "stopping") {
			return Promise.resolve({ ok: false, message: "Der Emulator startet oder stoppt gerade – bitte kurz warten." });
		}
		clearError();
		var unit = (opts.unit === 1 && !opts.start) ? 1 : 0;
		var optIn = opts.options || {};
		var bytes = info.bytes;
		var embeddedCrc = info.crc32;

		function isOldBundled(crc) {
			crc = crc >>> 0;
			var old = entry.oldCrcs || [];
			for (var i = 0; i < old.length; i++) if (crc === (old[i] >>> 0)) return true;
			return false;
		}

		function finish(ok) {
			if (!ok) return { ok: false, message: "„" + info.title + "“ konnte nicht in DF" + unit + " eingelegt werden." };
			log("DF" + unit + ": „" + info.name + "“ (mitgelieferte Diskette" +
				(info.license ? ", " + info.license + "-Lizenz" : "") + ")", "info");
			if (opts.start) {
				var hasTurbo = false;
				(entry.options || []).forEach(function(o) { if (o.id === "turbo") hasTurbo = true; });
				if (hasTurbo) state.floppyTurbo = optIn.turbo !== false;
				if (runningish()) restart(); else start();
			}
			return { ok: true };
		}

		function insertFresh() {
			var disk = makeDisk(info.name, bytes.slice(0), key);
			if (state.storageAvailable && state.storageReady) {
				return A500Storage.addDisk({ name: disk.name, data: disk.data, crc32: disk.crc32, bundledKey: key }).then(function(rec) {
					disk.libraryId = rec.id;
					var ok = insertDisk(unit, disk);
					if (ok) refreshLibrary();
					return finish(ok);
				}).catch(function(e) {
					log("Übernahme von „" + info.name + "“ in die Bibliothek fehlgeschlagen: " + ((e && e.message) || e), "warn");
					return finish(insertDisk(unit, disk));
				});
			}
			return Promise.resolve(finish(insertDisk(unit, disk)));
		}

		var cur = state.drives[unit];
		if (cur && cur.bundledKey === key) return Promise.resolve(finish(true));

		if (state.storageAvailable && state.storageReady) {
			var meta = findBundledRecord(key);
			if (meta) {
				if ((meta.crc32 >>> 0) === embeddedCrc) {
					return mountFromLibrary(unit, meta.id, { quiet: true }).then(function(ok) {
						return ok ? finish(true) : insertFresh();
					});
				}
				if (isOldBundled(meta.crc32)) {
					return A500Hash.sha256(bytes).then(function(sha) {
						return A500Storage.updateDiskData(meta.id, bytes.slice(0), embeddedCrc, sha);
					}).then(function() {
						return mountFromLibrary(unit, meta.id, { quiet: true });
					}).then(function(ok) {
						refreshLibrary();
						return ok ? finish(true) : insertFresh();
					}).catch(function(e) {
						log("Aktualisierung von „" + info.name + "“ in der Bibliothek fehlgeschlagen: " + ((e && e.message) || e), "warn");
						return insertFresh();
					});
				}
				/* vom Nutzer geänderte Kopie verwenden */
				return mountFromLibrary(unit, meta.id, { quiet: true }).then(function(ok) {
					return ok ? finish(true) : insertFresh();
				});
			}
		}
		return insertFresh();
	}

	/* Kompatibilitaets-Wrapper fuer aeltere Aufrufer/Tests: AMOS in DF0 einlegen. */
	function insertBundledAmos(opts) {
		opts = opts || {};
		return insertBundled("amos", { start: !!opts.start, options: { turbo: opts.turbo !== false } });
	}

	/* Geaenderte Kopie eines mitgelieferten Titels durch den eingebetteten
	   Originalstand ersetzen (gleicher Bibliothekseintrag, kein Loeschen). */
	function resetBundledDisk(key) {
		var entry = bundledEntry(key);
		var info = bundledInfo(key);
		if (!entry || !info) return Promise.resolve({ ok: false, message: "Die mitgelieferte Diskette ist nicht geladen." });
		var meta = findBundledRecord(key);
		if (!meta) return Promise.resolve({ ok: false, message: "Keine Kopie in der Bibliothek vorhanden." });
		if ((meta.crc32 >>> 0) === info.crc32) return Promise.resolve({ ok: false, message: "Die Kopie entspricht bereits dem Originalstand." });
		if (!state.storageAvailable || !state.storageReady) return Promise.resolve({ ok: false, message: "IndexedDB ist nicht verfügbar." });
		for (var u = 0; u < 2; u++) {
			var d = state.drives[u];
			if (d && d.libraryId === meta.id) {
				if (saveTimers[u]) { clearTimeout(saveTimers[u]); saveTimers[u] = null; }
				emu.ejectDisk(u);
				state.drives[u] = null;
				renderDrive(u);
				A500Drives.resetLed(u);
			}
		}
		persistSettingsSoon();
		return A500Hash.sha256(info.bytes).then(function(sha) {
			return A500Storage.updateDiskData(meta.id, info.bytes.slice(0), info.crc32, sha);
		}).then(function() {
			log("Bibliothek: „" + info.name + "“ auf den mitgelieferten Originalstand zurückgesetzt", "info");
			return refreshLibrary();
		}).then(function() {
			return { ok: true };
		}).catch(function(err) {
			showError("Zurücksetzen fehlgeschlagen: " + ((err && err.message) || err));
			return { ok: false, message: (err && err.message) || String(err) };
		});
	}

	/* Mitgelieferte Diskette exportieren (Bibliothekskopie, sonst eingebetteter Stand). */
	function exportBundledDisk(key) {
		var info = bundledInfo(key);
		if (!info) { showError("Die mitgelieferte Diskette ist nicht geladen."); return; }
		var meta = findBundledRecord(key);
		if (meta) { exportLibraryDisk(meta.id); return; }
		downloadBytes(info.name, info.bytes);
		log("Bibliothek: „" + info.name + "“ (mitgeliefert) exportiert (" + formatBytes(info.bytes.length) + " Bytes)", "info");
	}

	/* Schreibzugriff: SAE hat den ersten Schreibzugriff auf die Diskette gemeldet. */
	function onDiskModified(unit) {
		var disk = state.drives[unit];
		if (!disk) return;
		disk.dirty = true;
		log("DF" + unit + ": Schreibzugriff auf „" + disk.name + "“", "info");
		renderDrive(unit);
		if (saveTimers[unit]) clearTimeout(saveTimers[unit]);
		saveTimers[unit] = setTimeout(function() {
			saveTimers[unit] = null;
			saveDrive(unit, "automatisch");
		}, AUTOSAVE_DELAY);
	}

	/* Holt den aktuellen Inhalt (inkl. Schreibzugriffe) aus SAE und legt ihn in der
	   Bibliothek ab. synchron: getDisk/markDiskSaved; Hashing und IndexedDB laufen danach. */
	function saveDrive(unit, reason) {
		var disk = state.drives[unit];
		if (!disk) return false;
		var modified = runningish() && emu.isDiskModified(unit);
		if (!modified && !disk.dirty) return false;

		var oldData = disk.data;
		var oldSha = disk.sha256 || "";
		if (modified) {
			var current = emu.getDisk(unit);
			if (current && current.data) {
				disk.data = current.data;
				disk.size = current.data.length;
				disk.crc32 = crc32(current.data);
				disk.sha256 = "";
			}
			emu.markDiskSaved(unit);
		}
		disk.dirty = false;
		disk.savedAt = Date.now();
		if (saveTimers[unit]) { clearTimeout(saveTimers[unit]); saveTimers[unit] = null; }
		if (disk.playlist) {
			var pe = disk.playlist.entries[disk.playlist.index];
			if (pe) {
				pe.data = disk.data;
				pe.size = disk.size;
				pe.crc32 = disk.crc32;
				pe.sha256 = disk.sha256 || "";
			}
		}

		if (state.storageAvailable && state.storageReady) {
			disk.pendingSaves = (disk.pendingSaves || 0) + 1;
			renderDrive(unit);
			var dataCopy = disk.data;
			var crc = disk.crc32;
			var newShaPromise = A500Hash.sha256(dataCopy);
			var p = newShaPromise.then(function(newSha) {
				disk.sha256 = newSha;
				if (disk.playlist) {
					var pe2 = disk.playlist.entries[disk.playlist.index];
					if (pe2) pe2.sha256 = newSha;
				}
				if (disk.libraryId) {
					/* updateDiskData sichert die alte Fassung in diskVersions, bevor
					   der Bibliothekseintrag ueberschrieben wird, sofern ein Snapshot
					   sie referenziert. */
					return A500Storage.updateDiskData(disk.libraryId, dataCopy, crc, newSha);
				}
				return A500Storage.addDisk({
					name: disk.name, data: dataCopy, crc32: crc, sha256: newSha,
					bundledKey: disk.bundledKey || null
				}).then(function(rec) {
					disk.libraryId = rec.id;
					return rec;
				});
			});
			p.then(function() {
				disk.pendingSaves = Math.max(0, (disk.pendingSaves || 1) - 1);
				disk.savedAt = Date.now();
				renderDrive(unit);
				refreshLibrary();
				log("DF" + unit + ": " + disk.name + " in Bibliothek gespeichert" + (reason ? " (" + reason + ")" : ""), "ok");
				persistSettingsSoon();
			}).catch(function(err) {
				disk.pendingSaves = Math.max(0, (disk.pendingSaves || 1) - 1);
				disk.dirty = true;
				renderDrive(unit);
				showError("Die Diskette " + disk.name + " konnte nicht in der Bibliothek gespeichert werden: " + ((err && err.message) || err));
			});
		} else {
			renderDrive(unit);
			log("DF" + unit + ": " + disk.name + " ge�ndert - IndexedDB nicht verf�gbar, nur im Arbeitsspeicher", "warn");
		}
		return true;
	}

	/* Vor Stop/Neustart/Tabwechsel: alle geaenderten Disketten aus SAE holen. */
	function flushAllDrives() {
		for (var u = 0; u < 2; u++) {
			if (saveTimers[u]) { clearTimeout(saveTimers[u]); saveTimers[u] = null; }
			if (state.drives[u] && runningish() && emu.isDiskModified(u)) saveDrive(u, "vor Stop");
		}
	}

	function safetyTick() {
		if (!runningish()) return;
		for (var u = 0; u < 2; u++) {
			if (state.drives[u] && saveTimers[u] === null && emu.isDiskModified(u)) saveDrive(u, "Sicherung");
		}
	}

	function ejectDisk(unit) {
		var d = state.drives[unit];
		if (!d) return;
		if (saveTimers[unit]) { clearTimeout(saveTimers[unit]); saveTimers[unit] = null; }
		if (runningish() && emu.isDiskModified(unit)) saveDrive(unit, "vor Auswurf");
		else if (d.dirty) saveDrive(unit, "vor Auswurf");
		emu.ejectDisk(unit);
		if (runningish() && window.A500Sound) A500Sound.onDiskEjected(unit);
		state.drives[unit] = null;
		renderDrive(unit);
		A500Drives.resetLed(unit);
		log("DF" + unit + ": „" + d.name + "“ ausgeworfen", "info");
		persistSettingsSoon();
		renderLibrary();
	}

	/*---------------------------------------------------------------*/
	/* Export und Bibliotheksverwaltung */

	function downloadBytes(name, bytes) {
		var blob = new Blob([bytes], { type: "application/octet-stream" });
		var url = URL.createObjectURL(blob);
		var a = document.createElement("a");
		a.href = url;
		a.download = name;
		a.style.display = "none";
		document.body.appendChild(a);
		a.click();
		document.body.removeChild(a);
		setTimeout(function() { URL.revokeObjectURL(url); }, 10000);
	}

	function exportDrive(unit) {
		var d = state.drives[unit];
		if (!d) return;
		var data = d.data;
		if (runningish() && emu.isDiskModified(unit)) {
			var cur = emu.getDisk(unit);
			if (cur && cur.data) data = cur.data;
		}
		var name = /\.adf$/i.test(d.name) ? d.name : d.name.replace(/\.[^.\/]*$/, "") + ".adf";
		downloadBytes(name, data);
		log("DF" + unit + ": „" + name + "“ exportiert (" + formatBytes(data.length) + " Bytes)", "info");
	}

	function exportLibraryDisk(id) {
		for (var u = 0; u < 2; u++) {
			if (state.drives[u] && state.drives[u].libraryId === id) {
				exportDrive(u);
				return;
			}
		}
		A500Storage.getDisk(id).then(function(rec) {
			if (!rec) { showError("Diese Diskette ist nicht mehr in der Bibliothek."); refreshLibrary(); return; }
			downloadBytes(rec.name, rec.data);
			log("Bibliothek: „" + rec.name + "“ exportiert (" + formatBytes(rec.size) + " Bytes)", "info");
		}).catch(function(err) {
			showError("Export fehlgeschlagen: " + ((err && err.message) || err));
		});
	}

	function isDiskInMetas(id, metas) {
		if (!id) return false;
		for (var i = 0; i < metas.length; i++) if (metas[i].id === id) return true;
		return false;
	}

	/* Entfernt eine aus der Bibliothek geloeschte Diskette aus den M3U-Saetzen
	   anderer eingelegter Laufwerke (das aktive Laufwerk wird separat ausgeworfen). */
	function removeLibraryDiskFromMountedPlaylists(diskId) {
		for (var u = 0; u < 2; u++) {
			var d = state.drives[u];
			if (!d || !d.playlist || d.libraryId === diskId) continue;
			var pl = d.playlist;
			var idx = -1;
			for (var i = 0; i < pl.entries.length; i++)
				if (pl.entries[i].libraryId === diskId) { idx = i; break; }
			if (idx < 0) continue;
			pl.entries.splice(idx, 1);
			if (idx < pl.index) pl.index--;
			if (pl.index >= pl.entries.length) pl.index = Math.max(0, pl.entries.length - 1);
			renderDrive(u);
		}
	}

	function deleteLibraryDisk(id) {
		var meta = null;
		for (var i = 0; i < state.library.length; i++)
			if (state.library[i].id === id) meta = state.library[i];
		if (meta && meta.bundledKey) {
			var info = bundledInfo(meta.bundledKey);
			var msg = "Mitgelieferte Disketten lassen sich nicht aus der Bibliothek löschen" +
				(info ? " („" + info.title + "“)" : "") + ". Geänderte Kopien lassen sich in der Karte auf den Originalstand zurücksetzen.";
			notify(msg);
			log(msg, "warn");
			return;
		}
		var name = meta ? meta.name : "Diskette";
		var mountedIn = [];
		for (var u = 0; u < 2; u++)
			if (state.drives[u] && state.drives[u].libraryId === id) mountedIn.push("DF" + u);

		var question = "Diskette „" + name + "“ wirklich aus der Bibliothek löschen?" +
			(mountedIn.length ? " Sie ist zurzeit in " + mountedIn.join(" und ") + " eingelegt und wird dort ausgeworfen." : "");
		if (!window.confirm(question)) return;

		for (var u2 = 0; u2 < 2; u2++) {
			var d = state.drives[u2];
			if (d && d.libraryId === id) {
				if (saveTimers[u2]) { clearTimeout(saveTimers[u2]); saveTimers[u2] = null; }
				emu.ejectDisk(u2);
				state.drives[u2] = null;
				renderDrive(u2);
				A500Drives.resetLed(u2);
			}
		}
		removeLibraryDiskFromMountedPlaylists(id);
		persistSettingsSoon();
		A500Storage.deleteDisk(id).then(function() {
			log("Bibliothek: „" + name + "“ gelöscht", "info");
			return refreshLibrary();
		}).catch(function(err) {
			showError("Löschen fehlgeschlagen: " + ((err && err.message) || err));
			refreshLibrary();
		});
	}

	function deleteLibraryPlaylist(playlistId) {
		var metas = (state.library || []).filter(function(m) {
			return m.playlistId === playlistId && !m.bundledKey;
		});
		if (!metas.length) { refreshLibrary(); return; }
		var name = metas[0].playlistName || "M3U-Liste";
		var mountedIn = [];
		for (var u = 0; u < 2; u++) {
			var d = state.drives[u];
			if (d && ((d.playlist && d.playlist.id === playlistId) || isDiskInMetas(d.libraryId, metas)))
				mountedIn.push("DF" + u);
		}
		var question = "M3U-Satz „" + name + "“ mit " + metas.length + " " +
			(metas.length === 1 ? "Diskette" : "Disketten") + " wirklich aus der Bibliothek löschen?" +
			(mountedIn.length ? " Er ist zurzeit in " + mountedIn.join(" und ") + " eingelegt und wird dort ausgeworfen." : "");
		if (!window.confirm(question)) return;

		for (var u2 = 0; u2 < 2; u2++) {
			var d2 = state.drives[u2];
			if (d2 && ((d2.playlist && d2.playlist.id === playlistId) || isDiskInMetas(d2.libraryId, metas))) {
				if (saveTimers[u2]) { clearTimeout(saveTimers[u2]); saveTimers[u2] = null; }
				emu.ejectDisk(u2);
				state.drives[u2] = null;
				renderDrive(u2);
				A500Drives.resetLed(u2);
			}
		}
		persistSettingsSoon();
		var chain = Promise.resolve();
		metas.forEach(function(m) {
			chain = chain.then(function() {
				return A500Storage.deleteDisk(m.id).catch(function() {});
			});
		});
		chain.then(function() {
			for (var i = 0; i < metas.length; i++) removeLibraryDiskFromMountedPlaylists(metas[i].id);
			log("Bibliothek: M3U-Satz „" + name + "“ mit " + metas.length + " " +
				(metas.length === 1 ? "Diskette" : "Disketten") + " gelöscht", "info");
			return refreshLibrary();
		}).catch(function(err) {
			showError("Löschen fehlgeschlagen: " + ((err && err.message) || err));
			refreshLibrary();
		});
	}

	/*---------------------------------------------------------------*/
	/* Snapshots: Maschinenzustand plus Diskette nur als SHA-256-Verweis.
	   Disketteninhalte werden weder in Slots noch in Dateien geschrieben. */

	function snapshotNotifyUI() {
		if (window.A500SnapshotsUI && A500SnapshotsUI.refresh) A500SnapshotsUI.refresh();
	}

	function snapshotFormatTime(ts) {
		try { return new Date(ts).toLocaleString("de-DE"); } catch (e) { return ""; }
	}

	function snapshotFileName(ts) {
		var d = new Date(ts || Date.now());
		function p2(n) { return (n < 10 ? "0" : "") + n; }
		return "A500-Snapshot-" + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + "-" +
			p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + ".a500snap";
	}

	function snapshotUsesHash(sha256) {
		if (!sha256) return false;
		for (var i = 0; i < state.snapshots.length; i++) {
			var refs = state.snapshots[i].refs || [];
			if (refs.indexOf(sha256) >= 0) return true;
		}
		return false;
	}

	/* Bestehende Bibliotheksdisketten bekommen einmalig ihre SHA-256-Kennung.
	   Ohne sie koennte ein Snapshot eine Fassung nicht eindeutig referenzieren. */
	var hashLibraryJob = Promise.resolve();
	function ensureLibraryHashes() {
		if (!state.storageAvailable || !state.storageReady) return hashLibraryJob;
		hashLibraryJob = hashLibraryJob.then(function() {
			var pending = state.library.filter(function(m) { return m && !m.sha256; });
			var chain = Promise.resolve();
			pending.forEach(function(meta) {
				chain = chain.then(function() {
					return A500Storage.getDisk(meta.id).then(function(rec) {
						if (!rec) return;
						return A500Hash.sha256(rec.data).then(function(sha) {
							meta.sha256 = sha;
							return A500Storage.setDiskSha(rec.id, sha);
						});
					});
				});
			});
			return chain;
		}).catch(function(e) {
			log("SHA-256 der Bibliotheksdisketten konnte nicht vollständig gebildet werden: " + ((e && e.message) || e), "warn");
		});
		return hashLibraryJob;
	}

	function getWorkingDiskCopy(unit) {
		var d = state.drives[unit];
		if (!d || !d.data) return null;
		var cur = null;
		if (runningish() && emu.isRunning()) cur = emu.getDisk(unit);
		var data = (cur && cur.data ? cur.data : A500Storage.toBytes(d.data)).slice();
		return { unit: unit, name: (cur && cur.name) || d.name || ("df" + unit + ".adf"), data: data, size: data.length };
	}

	function hashDiskCopies(copies) {
		return Promise.all(copies.map(function(c) {
			return A500Hash.sha256(c.data).then(function(sha) {
				return { unit: c.unit, name: c.name, data: c.data, size: c.size, sha256: sha };
			});
		}));
	}

	function romIdentity() {
		var r = state.rom;
		if (!r) return Promise.reject(new Error("Kein ROM ausgewählt."));
		var main;
		if (r.mode === "embedded" && typeof ROM_KICKSLOP !== "undefined" && ROM_KICKSLOP.sha256) main = Promise.resolve(ROM_KICKSLOP.sha256);
		else if (r.mode === "aros" && r.sha256) main = Promise.resolve(r.sha256);
		else if (r.sha256) main = Promise.resolve(r.sha256);
		else if (r.data) main = A500Hash.sha256(r.data).then(function(sha) { r.sha256 = sha; return sha; });
		else main = Promise.reject(new Error("Das aktive ROM hat keine Kennung."));
		var ext = null;
		if (r.ext && r.ext.data) {
			ext = (r.ext.sha256 ? Promise.resolve(r.ext.sha256) : A500Hash.sha256(r.ext.data).then(function(sha) { r.ext.sha256 = sha; return sha; }))
				.then(function(sha) { return { name: r.ext.name, size: r.ext.size, sha256: sha }; });
		}
		return Promise.all([main, ext]).then(function(a) {
			return { name: romDisplayName(), mode: r.mode, size: r.size, sha256: a[0], ext: a[1] || null };
		});
	}

	/* Aufnahme: zuerst der synchron kopierte Maschinenzustand an der Bildgrenze,
	   unmittelbar danach die Arbeitskopien der eingelegten Disketten. */
	function captureSnapshotData() {
		if (state.phase !== "running" || !emu.isRunning()) {
			return Promise.reject(new Error("Speichern ist nur bei laufendem Emulator möglich. Bitte zuerst fortsetzen (Strg+P)."));
		}
		return emu.captureState().then(function(rawState) {
			var copies = [];
			for (var u = 0; u < 2; u++) {
				var c = getWorkingDiskCopy(u);
				if (c) copies.push(c);
			}
			return hashDiskCopies(copies).then(function(disks) {
				return romIdentity().then(function(rom) {
					var now = Date.now();
					var meta = {
						createdAt: now,
						label: "Snapshot vom " + snapshotFormatTime(now),
						profile: rawState.profile,
						rom: rom,
						disks: disks.map(function(d) { return { unit: d.unit, name: d.name, size: d.size, sha256: d.sha256 }; }),
						floppyTurbo: !!(emu.getConfig() && emu.getConfig().floppy.speed === SAEC_Config_Floppy_Speed_Turbo)
					};
					return { state: rawState, meta: meta, disks: disks };
				});
			});
		});
	}

	/* Jede Disk-Version existiert hoechstens einmal. Ist die Arbeitskopie bereits
	   aktuelle Bibliotheksfassung, wird nichts zusaetzlich gespeichert. */
	function ensureSnapshotDiskVersions(snap) {
		if (!state.storageAvailable || !state.storageReady) return Promise.resolve();
		var chain = Promise.resolve();
		snap.disks.forEach(function(d) {
			chain = chain.then(function() {
				return A500Storage.findDiskContent(d.sha256, d.size).then(function(found) {
					if (found) return;
					return A500Storage.ensureDiskVersion(d.sha256, d.data, d.size);
				});
			});
		});
		return chain;
	}

	function gcSnapshotVersions() {
		if (!state.storageAvailable || !state.storageReady) return Promise.resolve(0);
		var keep = {};
		state.snapshots.forEach(function(s) { (s.refs || []).forEach(function(h) { if (h) keep[h] = true; }); });
		state.library.forEach(function(m) { if (m && m.sha256) keep[m.sha256] = true; });
		return A500Storage.gcDiskVersions(Object.keys(keep)).catch(function(e) {
			log("Alte Disk-Versionen konnten nicht aufgeräumt werden: " + ((e && e.message) || e), "warn");
			return 0;
		});
	}

	function refreshSnapshots() {
		if (!state.storageAvailable || !state.storageReady) {
			state.snapshots = [];
			snapshotNotifyUI();
			return Promise.resolve();
		}
		return A500Storage.listSnapshots().then(function(list) {
			state.snapshots = list || [];
			snapshotNotifyUI();
		}).catch(function(e) {
			log("Snapshots konnten nicht gelesen werden: " + ((e && e.message) || e), "warn");
			snapshotNotifyUI();
		});
	}

	function setSnapshotBusy(busy, action) {
		state.snapshotBusy = busy;
		state.snapshotAction = busy ? (action || "") : "";
		snapshotNotifyUI();
	}

	function withSnapshotBusy(action, fn) {
		if (state.snapshotBusy) return Promise.reject(new Error("Es läuft bereits eine Snapshot-Aktion."));
		setSnapshotBusy(true, action);
		return Promise.resolve().then(fn).then(function(res) {
			setSnapshotBusy(false, "");
			return res;
		}, function(err) {
			setSnapshotBusy(false, "");
			throw err;
		});
	}

	function snapshotFailure(err) {
		var msg = (err && err.message) ? err.message : String(err);
		showError("Snapshot: " + msg);
		log("Snapshot fehlgeschlagen: " + msg, "error");
		return false;
	}

	function currentDiskCopyBySha(ref) {
		var chain = Promise.resolve(null);
		for (var u = 0; u < 2; u++) {
			(function(unit) {
				chain = chain.then(function(found) {
					if (found) return found;
					var c = getWorkingDiskCopy(unit);
					if (!c || c.size !== ref.size) return null;
					return A500Hash.sha256(c.data).then(function(sha) {
						return sha === ref.sha256 ? { data: c.data, name: c.name } : null;
					});
				});
			})(u);
		}
		return chain;
	}

	function findSnapshotDisk(ref) {
		if (!ref || !ref.sha256) return Promise.reject(new Error("Der Snapshot enthält einen ungültigen Diskettenverweis."));
		var viaStore = (state.storageAvailable && state.storageReady)
			? A500Storage.findDiskContent(ref.sha256, ref.size).catch(function() { return null; })
			: Promise.resolve(null);
		return viaStore.then(function(found) {
			if (found) return { data: found.data, name: ref.name };
			return currentDiskCopyBySha(ref).then(function(cur) {
				if (cur) return cur;
				return { missing: true };
			});
		});
	}

	function resolveSnapshotDisks(meta) {
		var refs = meta.disks || [];
		return Promise.all(refs.map(function(ref) {
			return findSnapshotDisk(ref).then(function(found) {
				return { ref: ref, found: found };
			});
		})).then(function(results) {
			var resolved = [null, null], missing = [];
			results.forEach(function(r) {
				if (r.found && r.found.missing) missing.push(r.ref);
				else if (r.ref.unit === 0 || r.ref.unit === 1) resolved[r.ref.unit] = { ref: r.ref, data: r.found.data };
			});
			if (missing.length) {
				var lines = missing.map(function(m) { return "DF" + m.unit + ": " + m.name + " (SHA-256 " + A500Hash.short(m.sha256) + "…)"; });
				var err = new Error("Folgende Disketten fehlen in der Bibliothek oder passen nicht: " + lines.join("; ") +
					". Der Snapshot ist ungültig und wurde nicht geladen.");
				err.missing = missing;
				throw err;
			}
			return resolved;
		});
	}

	function verifySnapshotRom(rom) {
		return romIdentity().then(function(cur) {
			var same = rom && cur.sha256 === rom.sha256 &&
				!!cur.ext === !!rom.ext &&
				(!cur.ext || (cur.ext.sha256 === rom.ext.sha256 && cur.ext.size === rom.ext.size));
			if (!same) {
				var need = rom ? (rom.name || ("ROM " + A500Hash.short(rom.sha256))) : "ein anderes ROM";
				throw new Error("Der Snapshot benötigt " + need + ", aktiv ist " + cur.name + ". Bitte das passende ROM wählen und erneut laden.");
			}
		});
	}

	function waitForPhase(pred, timeoutMs) {
		return new Promise(function(resolve) {
			var start = Date.now();
			(function poll() {
				if (pred()) { resolve(true); return; }
				if (Date.now() - start >= timeoutMs) { resolve(false); return; }
				setTimeout(poll, 25);
			})();
		});
	}

	function stopForSnapshotLoad() {
		if (!runningish()) return Promise.resolve(true);
		var wait = waitForPhase(function() { return state.phase === "stopped" || state.phase === "error"; }, 5000);
		stop();
		return wait;
	}

	function applySnapshotRuntime(decoded, resolved) {
		var meta = decoded.meta;
		return stopForSnapshotLoad().then(function() {
			if (runningish()) throw new Error("Der laufende Emulator konnte nicht angehalten werden.");
			for (var u = 0; u < 2; u++) {
				var item = resolved[u];
				if (!item) {
					state.drives[u] = null;
					renderDrive(u);
					continue;
				}
				var data = item.data;
				state.drives[u] = {
					name: item.ref.name,
					data: data,
					size: data.length,
					crc32: crc32(data),
					sha256: item.ref.sha256 || "",
					libraryId: null,
					bundledKey: null,
					dirty: false,
					pendingSaves: 0,
					savedAt: null
				};
				renderDrive(u);
			}
			state.floppyTurbo = !!meta.floppyTurbo;
			state.restoreFailed = false;
			refreshUI();
			return runStart(decoded.state);
		}).then(function() {
			return waitForPhase(function() {
				return state.phase === "paused" || state.phase === "error" || state.phase === "stopped";
			}, 2500);
		}).then(function() {
			if (state.phase !== "paused" || !state.paused) {
				if (!state.restoreFailed) {
					showError("Der wiederhergestellte Zustand konnte nicht angehalten werden.");
				}
				return false;
			}
			persistSettingsSoon();
			return true;
		});
	}

	function loadSnapshotBytes(bytes, source) {
		var decoded;
		try {
			decoded = A500SnapshotCodec.decode(bytes);
		} catch (e) {
			return Promise.reject(e);
		}
		return verifySnapshotRom(decoded.meta.rom).then(function() {
			return resolveSnapshotDisks(decoded.meta);
		}).then(function(resolved) {
			return applySnapshotRuntime(decoded, resolved);
		}).then(function(ok) {
			if (ok) {
				var used = (decoded.meta.disks || []).map(function(d) { return d.name; }).join(", ");
				log("Snapshot geladen (" + source + "): " + decoded.meta.label + (used ? " · Disketten: " + used : " · ohne Diskette") +
					". Emulator angehalten; mit Weiter fortsetzen.", "ok");
			}
			return ok;
		});
	}

	function saveSnapshotSlot(slot) {
		return withSnapshotBusy("Snapshot wird in Slot " + slot + " gespeichert .", function() {
			if (!state.storageAvailable || !state.storageReady) {
				throw new Error("IndexedDB ist nicht verfügbar. Die drei Slots stehen nicht zur Verfügung; bitte den Snapshot als Datei speichern.");
			}
			return captureSnapshotData().then(function(snap) {
				return ensureSnapshotDiskVersions(snap).then(function() {
					var bytes = A500SnapshotCodec.encode(snap.meta, snap.state);
					var rec = {
						savedAt: snap.meta.createdAt,
						label: snap.meta.label,
						profile: snap.meta.profile,
						rom: snap.meta.rom,
						disks: snap.meta.disks,
						refs: snap.meta.disks.map(function(d) { return d.sha256; }),
						data: bytes
					};
					return A500Storage.saveSnapshot(slot, rec);
				}).then(function() {
					return refreshSnapshots();
				}).then(function() {
					return gcSnapshotVersions();
				}).then(function() { return snap; });
			}).then(function(snap) {
				notify("A500-Zustand in Slot " + slot + " gespeichert (" + snap.meta.label + ").");
				log("Snapshot in Slot " + slot + " gespeichert: " + snap.meta.label +
					(snap.meta.disks.length ? " · Diskettenverweise: " + snap.meta.disks.map(function(d) { return d.name; }).join(", ") : " · ohne Diskette"), "ok");
				return true;
			});
		}).catch(snapshotFailure);
	}

	function deleteSnapshotSlot(slot) {
		return withSnapshotBusy("Snapshot in Slot " + slot + " wird gelöscht .", function() {
			if (!state.storageAvailable || !state.storageReady) throw new Error("IndexedDB ist nicht verfügbar.");
			return A500Storage.deleteSnapshot(slot).then(function() {
				return refreshSnapshots();
			}).then(function() {
				return gcSnapshotVersions();
			}).then(function() {
				notify("Snapshot in Slot " + slot + " gelöscht.");
				return true;
			});
		}).catch(snapshotFailure);
	}

	function loadSnapshotSlot(slot) {
		return withSnapshotBusy("Snapshot aus Slot " + slot + " wird geladen .", function() {
			if (!state.storageAvailable || !state.storageReady) throw new Error("IndexedDB ist nicht verfügbar.");
			return A500Storage.getSnapshot(slot).then(function(rec) {
				if (!rec) throw new Error("Slot " + slot + " ist leer.");
				return loadSnapshotBytes(rec.data, "Slot " + slot);
			}).then(function(ok) {
				if (ok) {
					notify("Snapshot aus Slot " + slot + " geladen. Der Emulator ist angehalten; mit „Weiter“ fortsetzen.");
					return true;
				}
				return false;
			});
		}).catch(snapshotFailure);
	}

	function exportSnapshotFile() {
		return withSnapshotBusy("Snapshot wird aufgenommen .", function() {
			return captureSnapshotData().then(function(snap) {
				var bytes = A500SnapshotCodec.encode(snap.meta, snap.state);
				var prep;
				if (state.storageAvailable && state.storageReady) {
					prep = ensureSnapshotDiskVersions(snap).catch(function(e) {
						log("Disk-Versionen konnten nicht zusätzlich lokal gesichert werden: " + ((e && e.message) || e), "warn");
					});
				} else prep = Promise.resolve();
				return prep.then(function() {
					var name = snapshotFileName(snap.meta.createdAt);
					downloadBytes(name, bytes);
					log("Snapshot als Datei exportiert: " + name + " (" + formatBytes(bytes.length) + " Bytes, ohne Disketteninhalte).", "ok");
					notify("Snapshot als Datei exportiert. Die Datei enthält keine Disketten; zum Laden müssen die passenden Disketten in der Bibliothek liegen.");
					return true;
				});
			});
		}).catch(snapshotFailure);
	}

	function importSnapshotFile(file) {
		if (!file) return Promise.resolve(false);
		return withSnapshotBusy("Snapshot-Datei wird geladen .", function() {
			return new Promise(function(resolve, reject) {
				readFileBytes(file, function(err, bytes) { if (err) reject(err); else resolve(bytes); });
			}).then(function(bytes) {
				return loadSnapshotBytes(bytes, "Datei " + (file.name || ""));
			}).then(function(ok) {
				if (ok) {
					notify("Snapshot-Datei geladen. Der Emulator ist angehalten; mit „Weiter“ fortsetzen.");
					return true;
				}
				return false;
			});
		}).catch(snapshotFailure);
	}

	function loadPersistedState() {
		var savedSettings = null;
		return A500Storage.getSetting("settings", null).then(function(saved) {
			savedSettings = saved;
			if (saved && typeof saved === "object") mergeSettings(saved);
			return A500Storage.getSetting("rom", null);
		}).then(function(savedRom) {
			if (restoreRom(savedRom)) {
				if (state.rom.mode === "aros")
					log("AROS " + (state.rom.version || "") + " (mitgeliefert) als ROM-Auswahl wiederhergestellt", "info");
				else
					log("Eigenes Kickstart-ROM aus lokaler Ablage geladen: „" + state.rom.name + "“", "info");
			}
			A500Controls.renderSettings(state.settings);
			if (window.A500Monitor && A500Monitor.applyMonitor) A500Monitor.applyMonitor(state.settings.monitor);
			if (window.A500Monitor && A500Monitor.applyCrt) A500Monitor.applyCrt(state.settings.crt);
			renderRomUI();
			var mounts = [];
			if (savedSettings && savedSettings.drives) {
				if (typeof savedSettings.drives.df0 === "string" && savedSettings.drives.df0)
					mounts.push(mountFromLibrary(0, savedSettings.drives.df0, { persist: false, quiet: true }));
				if (typeof savedSettings.drives.df1 === "string" && savedSettings.drives.df1)
					mounts.push(mountFromLibrary(1, savedSettings.drives.df1, { persist: false, quiet: true }));
			}
			return Promise.all(mounts);
		});
	}

	function initStorage() {
		A500Storage.open().then(function(res) {
			if (!res.available) {
				state.storageAvailable = false;
				state.storageError = res.error || null;
				state.storageReady = true;
				showStorageWarning();
				renderLibrary();
				renderDrive(0);
				renderDrive(1);
				refreshSnapshots();
				log("IndexedDB nicht verfügbar" + (res.error ? ": " + res.error : "") +
					" – Bibliothek und Einstellungen bleiben nur für diese Sitzung.", "warn");
				return;
			}
			state.storageAvailable = true;
			state.storageError = null;
			hideStorageWarning();
			return loadPersistedState().then(function() {
				state.storageReady = true;
				return refreshLibrary();
			}).then(function() {
				return refreshSnapshots();
			}).then(function() {
				renderDrive(0);
				renderDrive(1);
				log("Bibliothek und Einstellungen geladen (IndexedDB).", "ok");
			});
		}).catch(function(err) {
			state.storageAvailable = false;
			state.storageError = (err && err.message) ? err.message : String(err);
			state.storageReady = true;
			showStorageWarning();
			renderLibrary();
			renderDrive(0);
			renderDrive(1);
			refreshSnapshots();
			log("IndexedDB-Fehler: " + state.storageError + " – Betrieb ohne dauerhafte Bibliothek.", "warn");
		});
	}

	/*---------------------------------------------------------------*/
	/* Emulator-Ereignisse */

	function bindEmulatorEvents() {
		emu.on("started", function() {
			state.paused = false;
			state.fullscreen = false;
			state.restartPending = false;
			setPhase("running", "Läuft");
			A500Monitor.setRunning(true);
			if (window.A500Sound) A500Sound.setRunning(true);
			if (window.A500Debugger) A500Debugger.refresh();
			if (state.settings.muted) emu.mute(true);
			var via = emu.getAudioApi() === "worklet" ? "AudioWorklet" : "ScriptProcessor";
			log("Emulator gestartet – ROM: " + romDisplayName() + ", Audio über " + via +
				(emu.getAudioFallbackUsed() ? " (Worklet-Rückfall)" : ""), "ok");
		});

		emu.on("stopped", function() {
			state.paused = false;
			if (window.A500Sound) A500Sound.setRunning(false);
			if (A500Monitor.isFullscreen()) A500Monitor.exitFullscreen().catch(function() {});
			state.fullscreen = false;
			A500Monitor.reset();
			A500Monitor.setRunning(false);
			A500Drives.resetAll();
			setPhase("stopped", "Bereit");
			if (window.A500Debugger) A500Debugger.refresh();
			log("Emulator gestoppt", "info");
			if (state.restartPending) {
				state.restartPending = false;
				/* Erst nach dem Fehler-Hook entscheiden: bei einem fatalen Fehler nicht neu starten. */
				setTimeout(function() {
					if (state.phase === "stopped") start();
				}, 40);
			}
		});

		emu.on("reseted", function() {
			state.statusLabel = null;
			if (state.phase === "paused") {
				state.phase = "running";
				state.paused = false;
				A500Monitor.setPaused(false);
			}
			refreshUI();
			if (window.A500Debugger) A500Debugger.refresh();
			log("Reset ausgeführt", "info");
		});

		emu.on("paused", function(p) {
			state.paused = !!p;
			state.phase = p ? "paused" : "running";
			state.statusLabel = null;
			A500Monitor.setPaused(!!p);
			if (window.A500Sound) A500Sound.setPaused(!!p);
			refreshUI();
			if (window.A500Debugger) A500Debugger.refresh();
			log(p ? "Emulation angehalten (Pause)" : "Emulation fortgesetzt", "info");
		});

		emu.on("ledPower", function(on) {
			A500Monitor.setPower(on);
		});

		emu.on("ledDf", function(unit, disabled, cylinder, side, rw) {
			if (unit !== 0 && unit !== 1) return;
			A500Drives.setLed(unit, disabled, cylinder, side, rw);
			if (window.A500Sound) A500Sound.onDriveLed(unit, disabled, cylinder, side, rw);
		});

		emu.on("ledFps", function(fps, paused) {
			A500Monitor.setFps(fps, paused);
		});

		emu.on("ledCpu", function(usage, paused) {
			A500Monitor.setCpu(usage, paused);
		});

		emu.on("diskModified", function(unit) {
			onDiskModified(unit);
		});

		emu.on("serial", function(charCode) {
			if (window.A500Debug) A500Debug.serialByte(charCode);
			if (window.A500SerialBridge) A500SerialBridge.onAmigaByte(charCode);
		});

		emu.on("error", function(err, msg) {
			showError(a500FehlerText(err), msg || "");
			state.restartPending = false;
			setPhase("error");
		});
	}

	/*---------------------------------------------------------------*/
	/* Oeffentliche App-Schnittstelle (auch fuer UI-Module und Tests) */

	var app = {
		emu: null,
		state: state,
		start: start,
		stop: stop,
		reset: reset,
		restart: restart,
		togglePause: togglePause,
		toggleMute: toggleMute,
		toggleFullscreen: toggleFullscreen,
		loadDiskFile: loadDiskFile,
		loadDiskFiles: loadDiskFiles,
		loadDiskDrop: loadDiskDrop,
		selectPlaylistDisk: selectPlaylistDisk,
		playlistStep: playlistStep,
		mountPlaylistFromLibrary: mountPlaylistFromLibrary,
		deleteLibraryPlaylist: deleteLibraryPlaylist,
		/* Fuer externe Quellen (z. B. Greaseweazle): gepruefte ADF-Bytes in ein
		   Laufwerk legen und in die Bibliothek uebernehmen. */
		importDiskBytes: function(unit, name, bytes, originNote) {
			clearError();
			acceptDiskBytes(unit, name, bytes, null, 0, originNote || "");
		},
		/* Mitgelieferte Software (Katalog js/bundled.js): einlegen/starten, zuruecksetzen, exportieren. */
		insertBundled: insertBundled,
		insertBundledAmos: insertBundledAmos,
		resetBundledDisk: resetBundledDisk,
		exportBundledDisk: exportBundledDisk,
		bundledCatalog: bundledCatalog,
		bundledEntry: bundledEntry,
		bundledInfo: bundledInfo,
		findBundledRecord: findBundledRecord,
		ejectDisk: ejectDisk,
		insertDisk: insertDisk,
		mountFromLibrary: mountFromLibrary,
		exportDrive: exportDrive,
		exportLibraryDisk: exportLibraryDisk,
		deleteLibraryDisk: deleteLibraryDisk,
		refreshLibrary: refreshLibrary,
		saveDrive: saveDrive,
		flushAllDrives: flushAllDrives,
		persistSettings: persistSettingsSoon,
		persistSettingsNow: persistSettingsNow,
		updateSettings: updateSettings,
		loadRomFile: loadRomFile,
		useBundledAros: useBundledAros,
		resetRom: resetRom,
		clearRomExt: clearRomExt,
		persistRom: persistRom,
		renderRomUI: renderRomUI,
		snapshotSaveSlot: saveSnapshotSlot,
		snapshotLoadSlot: loadSnapshotSlot,
		snapshotDeleteSlot: deleteSnapshotSlot,
		snapshotExportFile: exportSnapshotFile,
		snapshotImportFile: importSnapshotFile,
		snapshotRefresh: refreshSnapshots,
		notify: notify,
		showError: showError,
		clearError: clearError,
		log: log,
		refreshUI: refreshUI,
		onTabShown: null
	};

	/*---------------------------------------------------------------*/
	/* Tastenkombinationen der Oberflaeche (nur waehrend der Emulator laeuft) */

	function bindKeyboardShortcuts() {
		/* Strg+P: Pause/Weiter (Capture-Phase, damit der Browser keinen Druckdialog oeffnet
		   und SAE die Kombination nicht als Amiga-Tasten sieht). Gilt auch in Eingabefeldern. */
		window.addEventListener("keydown", function(ev) {
			if (!runningish()) return;
			if (!(ev.ctrlKey && !ev.altKey && !ev.metaKey && (ev.code === "KeyP" || (ev.key && String(ev.key).toLowerCase() === "p")))) return;
			ev.preventDefault();
			ev.stopPropagation();
			if (!ev.repeat) togglePause();
		}, true);

		/* Leertaste: immer an den Amiga durchreichen, statt einen fokussierten Bedienknopf
		   (z. B. „Pause“) auszuloesen oder die Seite zu scrollen. In Textfeldern (z. B.
		   Serielle Konsole) bleibt sie ein normales Leerzeichen.
		   Bubble-Phase auf window: SAEs eigener Tastatur-Listener (document, Bubble) laeuft
		   vorher. Hat SAE die Taste angenommen (Tastatur eingefangen), ist das Ereignis
		   bereits per preventDefault verarbeitet. Hat SAE die Tastatur nach einem Klick
		   ausserhalb des Monitors freigegeben, holen wir sie hier zurueck und schicken eine
		   saubere Kopie des Ereignisses an SAEs Listener. */
		window.addEventListener("keydown", function(ev) {
			if (!runningish() || ev.__a500Synthetic) return;
			if (ev.code !== "Space" && ev.key !== " ") return;
			var t = ev.target;
			if (t && (t.isContentEditable || t.nodeName === "INPUT" || t.nodeName === "TEXTAREA" || t.nodeName === "SELECT")) return;
			if (ev.defaultPrevented) return;

			ev.preventDefault();
			if (emu && emu.ensureKeyboardCapture) emu.ensureKeyboardCapture();
			try {
				var copy = new KeyboardEvent("keydown", {
					key: ev.key, code: ev.code, location: ev.location, repeat: ev.repeat,
					bubbles: true, cancelable: true
				});
				copy.__a500Synthetic = true;
				document.dispatchEvent(copy);
			} catch (e) {}
		}, false);
	}

	/*---------------------------------------------------------------*/

	function bindPageLifecycle() {
		/* Beim Verlassen/Verstecken der Seite geaenderte Disketten noch aus SAE holen. */
		window.addEventListener("pagehide", function() {
			flushAllDrives();
			persistSettingsNow();
		});
		document.addEventListener("visibilitychange", function() {
			if (document.hidden) {
				flushAllDrives();
				persistSettingsNow();
			}
		});
		window.addEventListener("beforeunload", function(e) {
			var unsaved = false;
			for (var u = 0; u < 2; u++) {
				if (state.drives[u] && (state.drives[u].dirty || (runningish() && emu.isDiskModified(u))))
					unsaved = true;
			}
			if (unsaved) {
				e.preventDefault();
				e.returnValue = "";
			}
		});
	}

	function init() {
		emu = new A500Emulator();
		app.emu = emu;
		emu.init();

		A500Monitor.init(app);
		A500SerialBridge.init(app);
		A500Sound.init(app);
		A500Debug.init(app);
		if (window.A500Debugger) A500Debugger.init(app);
		A500Board.init(app);
		app.onTabShown = function(name) {
			if (name === "debugger" && window.A500Debugger) A500Debugger.refresh();
			if (name === "snapshots" && window.A500SnapshotsUI) A500SnapshotsUI.refresh();
		};
		bindRomUi();
		bindEmulatorEvents();
		bindPageLifecycle();
		bindKeyboardShortcuts();
		A500Controls.init(app);
		A500Drives.init(app);
		if (window.A500GreaseUI) A500GreaseUI.init(app);
		A500Library.init(app);
		if (window.A500SnapshotsUI) A500SnapshotsUI.init(app);
		A500Controls.renderSettings(state.settings);
		renderRomUI();

		var info = emu.getRomInfo();
		log("A500 Lab bereit – KickSlopStart " + info.version + ", SAE " + emu.getVersion(), "ok");

		updateDirtyState();
		refreshUI();
		A500Monitor.setRunning(false);
		renderDrive(0);
		renderDrive(1);
		renderLibrary();

		/* Fuer manuelle Kontrolle in der Entwicklerkonsole und automatisierte Tests. */
		window.A500Lab = app;

		initStorage();
		setInterval(safetyTick, SAFETY_INTERVAL);
	}

	if (document.readyState === "loading")
		document.addEventListener("DOMContentLoaded", init);
	else
		init();
})();
