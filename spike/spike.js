/*-------------------------------------------------------------------------
| Amiga-Modell-Spike (Machbarkeitsstudie A600/A1200) - Harness-Logik
|
| Nutzt ausschliesslich den vorhandenen SAE-Kern und die ROM-Hilfsdateien.
| Keine Aenderung an der A500-Lab-Oberflaeche (js/).
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe ../LICENSE, ../licenses/GPL-2.0.txt und ../THIRD-PARTY.md.
-------------------------------------------------------------------------*/

(function() {
	"use strict";

	var MODELS = {
		A500: {
			constName: "SAEC_Model_A500",
			label: "Amiga 500 (OCS, 68000)",
			configs: [
				{ value: 0, label: "512 KiB Chip + 512 KiB Slow (A500-Standard)" }
			]
		},
		A600: {
			constName: "SAEC_Model_A600",
			label: "Amiga 600 (ECS, 68000, Gayle-IDE)",
			configs: [
				{ value: 0, label: "1 MiB Chip, kein Fast-RAM" },
				{ value: 1, label: "2 MiB Chip + RTC" },
				{ value: 2, label: "2 MiB Chip + 4 MiB Fast + RTC" }
			]
		},
		A1200: {
			constName: "SAEC_Model_A1200",
			label: "Amiga 1200 (AGA, 68020, Gayle-IDE)",
			configs: [
				{ value: 0, label: "2 MiB Chip, kein Fast-RAM" },
				{ value: 1, label: "2 MiB Chip + 4 MiB Fast + RTC" }
			]
		}
	};

	var VIDEO_MODES = {
		hires: { label: "HiRes 720 × 568 (A500-Lab-Standard)", hresName: "SAEC_Config_Video_HResolution_HiRes", vresName: "SAEC_Config_Video_VResolution_Double", width: 720, height: 568 },
		superhires: { label: "SuperHiRes 1440 × 568", hresName: "SAEC_Config_Video_HResolution_SuperHiRes", vresName: "SAEC_Config_Video_VResolution_Double", width: 1440, height: 568 },
		lores: { label: "LoRes 360 × 284", hresName: "SAEC_Config_Video_HResolution_LoRes", vresName: "SAEC_Config_Video_VResolution_NonDouble", width: 360, height: 284 }
	};

	var els = {};
	var fileData = { customRom: null, customExt: null, adf: null, hdf: null };
	var arosCache = null;
	var kickslopCache = null;

	var S = {
		sae: null,
		cfg: null,
		phase: "stopped", /* stopped | starting | running | paused | error */
		running: false,
		paused: false,
		startedAt: 0,
		startResolveMs: 0,
		canvasActiveMs: 0,
		bootVisibleMs: 0,
		frames: 0,
		fps: 0,
		fpsSum: 0,
		fpsCount: 0,
		fpsMin: Infinity,
		fpsMinAfterBoot: Infinity,
		fpsSamplesAfterBoot: 0,
		fpsSumAfterBoot: 0,
		fpsCountAfterBoot: 0,
		cpu: 0,
		cpuMax: 0,
		cpuMaxAfterBoot: 0,
		errors: [],
		logs: [],
		configSummary: null,
		debugResult: null,
		audioFallbackUsed: false,
		lastCanvas: null,
		uiTimer: null,
		startT0: 0
	};

	function $(id) { return document.getElementById(id); }

	function modelConst(name) {
		switch (name) {
			case "A500": return SAEC_Model_A500;
			case "A600": return SAEC_Model_A600;
			case "A1200": return SAEC_Model_A1200;
			default: throw new Error("Unbekanntes Modell: " + name);
		}
	}

	function decodeBase64(b64) {
		var bin = atob(b64);
		var out = new Uint8Array(bin.length);
		for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
		return out;
	}

	function bytesToMiB(n) {
		return (n / (1024 * 1024)).toFixed(n % (1024 * 1024) === 0 ? 0 : 1) + " MiB";
	}

	function timeTag() {
		var t = S.startedAt ? (performance.now() - S.startedAt) / 1000 : 0;
		return t.toFixed(1).padStart(5, " ") + "s";
	}

	function log(msg, level) {
		var line = timeTag() + "  " + msg;
		S.logs.push({ t: timeTag().trim(), level: level || "info", msg: msg });
		if (S.logs.length > 600) S.logs.shift();
		if (els.log) {
			els.log.textContent += (els.log.textContent ? "\n" : "") + line;
			els.log.scrollTop = els.log.scrollHeight;
		}
	}

	function logError(msg, detail) {
		var text = msg + (detail ? ": " + detail : "");
		S.errors.push({ t: timeTag().trim(), msg: text });
		log("FEHLER " + text, "error");
	}

	function fehlerText(err) {
		var names = [
			["SAEE_AlreadyRunning", "Der Emulator läuft bereits."],
			["SAEE_NotRunning", "Der Emulator läuft nicht."],
			["SAEE_NoTimer", "Keine geeigneten Timer verfügbar."],
			["SAEE_NoMemory", "Nicht genügend Arbeitsspeicher."],
			["SAEE_Assert", "Interner Prüffehler (Assertion)."],
			["SAEE_Internal", "Interner Emulatorfehler."],
			["SAEE_Config_Invalid", "Ungültige Emulator-Konfiguration."],
			["SAEE_Config_Compressed", "Komprimierte Dateien werden nicht unterstützt."],
			["SAEE_CPU_Internal", "Interner Fehler der CPU."],
			["SAEE_CPU_Requires68020", "ROM benötigt 68020 mit 32-Bit-Adressraum."],
			["SAEE_CPU_Requires680EC20", "ROM benötigt einen 68020."],
			["SAEE_CPU_Requires68030", "ROM benötigt einen 68030."],
			["SAEE_CPU_Requires68040", "ROM benötigt einen 68040/68060."],
			["SAEE_Memory_NoKickstartRom", "Kein Kickstart-ROM geladen."],
			["SAEE_Memory_NoExtendedRom", "Extended-ROM fehlt."],
			["SAEE_Memory_RomSize", "ROM hat eine ungültige Größe."],
			["SAEE_Memory_RomKey", "Verschlüsseltes ROM benötigt eine Key-Datei."],
			["SAEE_Memory_RomDecode", "ROM-Key-Datei ist ungültig."],
			["SAEE_Memory_RomChecksum", "ROM-Prüfsumme ist falsch."],
			["SAEE_Memory_RomUnknown", "ROM ist dem Emulator unbekannt."],
			["SAEE_Video_ElementNotFound", "Video-Zielelement nicht gefunden."],
			["SAEE_Video_RequiresCanvas", "Browser unterstützt kein Canvas."],
			["SAEE_Video_RequiresWegGl", "Browser unterstützt kein WebGL."],
			["SAEE_Audio_RequiresWebAudio", "WebAudio ist nicht verfügbar oder ließ sich nicht öffnen."],
			["SAEE_Input_GamepadNotReady", "Gamecontroller ist nicht verbunden."]
		];
		var name = "SAEE_Unbekannt";
		var text = "Unbekannter Emulatorfehler (Code " + err + ").";
		for (var i = 0; i < names.length; i++) {
			if (typeof window[names[i][0]] === "number" && window[names[i][0]] === err) {
				name = names[i][0];
				text = names[i][1];
				break;
			}
		}
		return { name: name, text: text };
	}

	function setConfigFile(file, source) {
		file.name = source.name;
		file.data = source.data;
		file.size = source.size;
		file.crc32 = source.crc32;
		file.prot = false;
	}

	function makeFile(name, data) {
		return { name: name, data: data, size: data.length, crc32: crc32(data) >>> 0 };
	}

	function getArosRom() {
		if (arosCache === null) {
			if (typeof ROM_AROS === "undefined") throw new Error("ROM_AROS fehlt (js/rom-aros.js nicht geladen?)");
			var main = decodeBase64(ROM_AROS.base64);
			var ext = decodeBase64(ROM_AROS.ext.base64);
			if (main.length !== ROM_AROS.size) throw new Error("AROS-Haupt-ROM unvollständig");
			if (ext.length !== ROM_AROS.ext.size) throw new Error("AROS-Extended-ROM unvollständig");
			arosCache = {
				label: "AROS " + (ROM_AROS.version || "") + " (Haupt + Extended)",
				main: makeFile(ROM_AROS.name, main),
				ext: makeFile(ROM_AROS.ext.name, ext)
			};
		}
		return arosCache;
	}

	function getKickslopRom() {
		if (kickslopCache === null) {
			if (typeof ROM_KICKSLOP === "undefined") throw new Error("ROM_KICKSLOP fehlt (js/rom-kickslop.js nicht geladen?)");
			var main = decodeBase64(ROM_KICKSLOP.base64);
			if (main.length !== ROM_KICKSLOP.size) throw new Error("KickSlopStart-ROM unvollständig");
			kickslopCache = {
				label: "KickSlopStart " + (ROM_KICKSLOP.version || "") + " (A500)",
				main: makeFile(ROM_KICKSLOP.name, main),
				ext: null
			};
		}
		return kickslopCache;
	}

	function getSelectedRom() {
		var sel = els.rom.value;
		if (sel === "aros") return getArosRom();
		if (sel === "kickslop") return getKickslopRom();
		if (!fileData.customRom) throw new Error("Eigenes ROM gewählt, aber keine ROM-Datei geladen.");
		return {
			label: fileData.customRom.name + (fileData.customExt ? " + " + fileData.customExt.name : ""),
			main: fileData.customRom,
			ext: fileData.customExt || null
		};
	}

	function romNameFuerSae(name, isMain) {
		name = String(name || (isMain ? "kickstart.rom" : "extended.rom"));
		if (isMain && /aros/i.test(name) && name.indexOf("aros") === -1)
			name = name.replace(/aros/i, "aros");
		return name;
	}

	/*---------------------------------------------------------------*/
	/* Dateiauswahl */

	function readInputFile(input, key, hintEl, accept) {
		var f = input.files && input.files[0];
		if (!f) {
			fileData[key] = null;
			if (hintEl) hintEl.textContent = "";
			return;
		}
		if (hintEl) hintEl.textContent = "Lade " + f.name + " …";
		f.arrayBuffer().then(function(buf) {
			var data = new Uint8Array(buf);
			if (accept && !accept(data)) {
				fileData[key] = null;
				if (hintEl) hintEl.textContent = "Abgelehnt: " + f.name + " (unerwartete Größe " + data.length + " Bytes)";
				log("Datei abgelehnt: " + f.name + " (" + data.length + " Bytes)", "warn");
				return;
			}
			fileData[key] = makeFile(f.name, data);
			if (hintEl) hintEl.textContent = f.name + " · " + data.length.toLocaleString("de-DE") + " Bytes · CRC32 " + fileData[key].crc32.toString(16).toUpperCase().padStart(8, "0");
			log("Datei geladen: " + f.name + " (" + data.length + " Bytes)");
			updateRomHint();
		}).catch(function(e) {
			fileData[key] = null;
			if (hintEl) hintEl.textContent = "Fehler beim Lesen: " + (e && e.message ? e.message : e);
			logError("Datei lesen", f.name, e);
		});
	}

	function adfAccept(data) {
		return data.length === 901120 || (data.length >= 901120 && data.length <= 1802240);
	}

	function updateRomHint() {
		if (!els.romHint) return;
		var sel = els.rom.value;
		var text = "";
		if (sel === "aros") text = "Mitgeliefert: aros-amiga-m68k-rom.bin (512 KiB) + aros-amiga-m68k-ext.bin (512 KiB).";
		else if (sel === "kickslop") text = "Mitgeliefert: KickSlopStart, 256 KiB, für A500 (68000/OCS). Auf A600/A1200 nur als Negativtest.";
		else if (!fileData.customRom) text = "Bitte eigene ROM-Datei wählen (512 KiB für Kickstart 2.x/3.x; 256 KiB z. B. Kickstart 1.3).";
		else text = fileData.customRom.name + " (" + fileData.customRom.size + " Bytes)" + (fileData.customExt ? " + " + fileData.customExt.name + " (" + fileData.customExt.size + " Bytes)" : "");
		els.romHint.textContent = text;
		els.customRom.disabled = (sel !== "custom");
		els.customExt.disabled = (sel !== "custom");
	}

	/*---------------------------------------------------------------*/
	/* Konfiguration */

	function fillModelConfigs() {
		var m = MODELS[els.model.value];
		els.modelConfig.innerHTML = "";
		for (var i = 0; i < m.configs.length; i++) {
			var o = document.createElement("option");
			o.value = String(m.configs[i].value);
			o.textContent = m.configs[i].label;
			els.modelConfig.appendChild(o);
		}
		els.modelConfig.value = String(m.configs.length > 1 ? 1 : 0);
	}

	function buildConfig() {
		var modelName = els.model.value;
		var sub = parseInt(els.modelConfig.value, 10) || 0;
		var videoMode = VIDEO_MODES[els.videoRes.value] || VIDEO_MODES.hires;

		var sae = new ScriptedAmigaEmulator();
		var cfg = sae.getConfig();

		sae.setModel(modelConst(modelName), sub);

		/* A500 wie in A500 Lab festschreiben; A600/A1200 mit Modellvorgaben. */
		cfg.chipset.ntsc = false;
		if (modelName === "A500") {
			cfg.memory.chipSize = 512 * 1024;
			cfg.memory.bogoSize = 512 * 1024;
			cfg.memory.z2FastSize = 0;
			cfg.memory.z3FastSize = 0;
		}
		if (els.fastRam.value !== "")
			cfg.memory.z2FastSize = parseInt(els.fastRam.value, 10) * 1024 * 1024;

		cfg.floppy.speed = (typeof SAEC_Config_Floppy_Speed_Original === "number") ? SAEC_Config_Floppy_Speed_Original : 100;

		/* ROM */
		var rom = getSelectedRom();
		cfg.memory.extRom.clr();
		if (rom.ext) setConfigFile(cfg.memory.extRom, rom.ext);
		setConfigFile(cfg.memory.rom, rom.main);

		/* Video */
		cfg.video.enabled = true;
		cfg.video.id = "screen";
		cfg.video.api = SAEC_Config_Video_API_Canvas;
		cfg.video.colorMode = 5;
		cfg.video.hresolution = window[videoMode.hresName];
		cfg.video.vresolution = window[videoMode.vresName];
		cfg.video.size_win.width = videoMode.width;
		cfg.video.size_win.height = videoMode.height;
		cfg.video.framerate = 1;
		cfg.video.pauseInBackground = true;
		cfg.video.cursor = SAEC_Config_Video_Cursor_Hide;

		/* Audio */
		var selAudio = els.audioApi.value;
		var api;
		if (selAudio === "worklet") api = SAEC_Config_Audio_API_AudioWorklet;
		else if (selAudio === "script") api = SAEC_Config_Audio_API_ScriptProcessor;
		else api = (location.protocol === "file:") ? SAEC_Config_Audio_API_ScriptProcessor : SAEC_Config_Audio_API_AudioWorklet;
		cfg.audio.mode = SAEC_Config_Audio_Mode_On;
		cfg.audio.channels = SAEC_Config_Audio_Channels_Stereo;
		cfg.audio.freq = SAEC_Config_Audio_Freq_Auto;
		cfg.audio.bufferFrames = 2048;
		cfg.audio.latency = 25;
		cfg.audio.filter = SAEC_Config_Audio_Filter_Emul;
		cfg.audio.api = api;

		/* Disketten */
		for (var du = 0; du < 2; du++) cfg.floppy.drive[du].file.clr();
		if (fileData.adf) setConfigFile(cfg.floppy.drive[0].file, fileData.adf);

		/* Optionales IDE-Hardfile (nur flüchtig, ohne Persistenz) */
		var hdfMounted = false;
		if (els.useHdf.checked && fileData.hdf) {
			try {
				sae.setMountInfoDefaults(0);
				var ci = cfg.mount.config[0].ci;
				ci.controller_type = SAEC_Config_Mount_Controller_Type_MB_IDE;
				ci.controller_unit = 0;
				ci.unit_feature_level = SAEC_Config_Mount_Controller_Level_ATA_2;
				setConfigFile(ci.file, fileData.hdf);
				ci.readonly = false;
				cfg.mount.items = 1;
				hdfMounted = true;
			} catch (e) {
				logError("IDE-Hardfile konnte nicht konfiguriert werden", e && e.message ? e.message : e);
			}
		}

		/* Eingabe: Maus an Port 0, Joystick-Emulation (Pfeile) an Port 1 */
		try {
			cfg.ports[0].type = SAEC_Config_Ports_Type_Mouse;
			cfg.ports[0].move = SAEC_Config_Ports_Move_WASD;
			cfg.ports[0].fire = ["Digit1", "Digit2"];
			cfg.ports[0].device = SAEC_Config_Ports_Device_None;
			cfg.ports[1].type = SAEC_Config_Ports_Type_JoyEmu;
			cfg.ports[1].move = SAEC_Config_Ports_Move_Arrows;
			cfg.ports[1].fire = ["ShiftRight", "ControlRight"];
			cfg.ports[1].device = SAEC_Config_Ports_Device_None;
		} catch (e) { log("Eingabe-Konfiguration nicht gesetzt: " + e, "warn"); }
		cfg.keyboard.enabled = true;
		cfg.serial.enabled = true;
		cfg.parallel.enabled = false;
		cfg.debug.level = SAEC_Config_Debug_Level_Error;

		var configLabel = MODELS[modelName].configs[sub] ? MODELS[modelName].configs[sub].label : String(sub);
		if (els.fastRam.value !== "")
			configLabel += " · Fast-RAM-Override " + els.fastRam.value + " MiB";
		S.configSummary = {
			model: modelName,
			modelLabel: MODELS[modelName].label,
			modelConfig: sub,
			modelConfigLabel: configLabel,
			cpuModel: cfg.cpu.model,
			chipsetMask: cfg.chipset.mask,
			chipSize: cfg.memory.chipSize,
			bogoSize: cfg.memory.bogoSize,
			z2FastSize: cfg.memory.z2FastSize,
			z3FastSize: cfg.memory.z3FastSize,
			ide: cfg.chipset.ide,
			pcmcia: !!cfg.chipset.pcmcia,
			rtc: cfg.chipset.rtc.type,
			romLabel: rom.label,
			romName: rom.main.name,
			romSize: rom.main.size,
			romCrc32: rom.main.crc32,
			extName: rom.ext ? rom.ext.name : null,
			extSize: rom.ext ? rom.ext.size : null,
			extCrc32: rom.ext ? rom.ext.crc32 : null,
			adfName: fileData.adf ? fileData.adf.name : null,
			hdfName: hdfMounted ? fileData.hdf.name : null,
			hdfSize: hdfMounted ? fileData.hdf.size : null,
			videoMode: els.videoRes.value,
			videoLabel: videoMode.label,
			videoHRes: cfg.video.hresolution,
			videoVRes: cfg.video.vresolution,
			videoWidth: cfg.video.size_win.width,
			videoHeight: cfg.video.size_win.height,
			audioApi: (api === SAEC_Config_Audio_API_AudioWorklet) ? "worklet" : "script",
			audioApiRequested: selAudio
		};
		return { sae: sae, cfg: cfg };
	}

	/*---------------------------------------------------------------*/
	/* Hooks */

	function installHooks(cfg) {
		cfg.hook.log.error = function(err, msg) {
			var t = fehlerText(err);
			logError("SAE " + t.name + " (" + err + "): " + t.text, msg);
		};
		cfg.hook.led.power = function(on) {};
		cfg.hook.led.hd = function(rw) {};
		cfg.hook.led.df = function(unit, disabled, cylinder, side, rw) {};
		cfg.hook.led.fps = function(fps, paused) {
			fps = Number(fps) || 0;
			S.fps = fps;
			if (!paused && fps > 0) {
				S.frames++;
				S.fpsSum += fps;
				S.fpsCount++;
				if (S.fpsCount > 1 && fps < S.fpsMin) S.fpsMin = fps;
				if (S.bootVisibleMs) {
					S.fpsSamplesAfterBoot++;
					S.fpsSumAfterBoot += fps;
					S.fpsCountAfterBoot++;
					if (S.fpsSamplesAfterBoot > 2 && fps < S.fpsMinAfterBoot) S.fpsMinAfterBoot = fps;
				}
			}
		};
		cfg.hook.led.cpu = function(usage, paused) {
			usage = Number(usage) || 0;
			S.cpu = usage;
			if (!paused && usage > S.cpuMax) S.cpuMax = usage;
			if (!paused && S.bootVisibleMs && usage > S.cpuMaxAfterBoot) S.cpuMaxAfterBoot = usage;
		};
		cfg.hook.event.started = function() { log("Ereignis: SAE gestartet"); };
		cfg.hook.event.stopped = function() { log("Ereignis: SAE gestoppt"); if (S.phase !== "error") setPhase("stopped"); };
		cfg.hook.event.reseted = function(hard) { log("Ereignis: Reset" + (hard ? " (hart)" : " (weich)")); };
		cfg.hook.event.paused = function(paused) {
			S.paused = !!paused;
			if (S.running) setPhase(paused ? "paused" : "running");
			log("Ereignis: " + (paused ? "Pause" : "Weiter"));
		};
		cfg.hook.event.screened = function(screened) {};
		cfg.hook.event.diskModified = function(unit) { log("Ereignis: Diskette in DF" + unit + " geändert (nur im Speicher)"); };
		cfg.hook.serial.get = function() { return -1; };
		cfg.hook.serial.put = function(charCode) {};
		cfg.hook.parallel.get = function() { return 0; };
		cfg.hook.parallel.put = function(charCode) {};
	}

	/*---------------------------------------------------------------*/
	/* Laufzeit / Messung */

	function setPhase(p) {
		S.phase = p;
		S.running = (p === "running" || p === "paused");
		S.paused = (p === "paused");
		updateButtons();
		updateMetrics();
	}

	function updateButtons() {
		var active = S.phase === "starting" || S.phase === "running" || S.phase === "paused";
		els.btnStart.disabled = active;
		els.btnStop.disabled = !active;
		els.btnReset.disabled = !(S.phase === "running" || S.phase === "paused");
		els.btnPause.disabled = !(S.phase === "running" || S.phase === "paused");
		els.btnShot.disabled = !S.running;
		els.btnDebug.disabled = !S.running;
		els.btnPause.textContent = S.phase === "paused" ? "▶ Weiter" : "⏸ Pause";
	}

	function canvasStats() {
		var c = document.querySelector("#screen canvas");
		if (!c || !c.width || !c.height) return null;
		var ctx = null;
		try { ctx = c.getContext("2d"); } catch (e) {}
		if (!ctx) return null;
		var w = c.width, h = c.height;
		var nonBlack = 0, total = 0;
		var seen = {};
		var colors = 0;
		var hash = 2166136261 >>> 0;
		var step = Math.max(2, Math.round(Math.max(w, h) / 180));
		try {
			var img = ctx.getImageData(0, 0, w, h).data;
			for (var y = 0; y < h; y += step) {
				for (var x = 0; x < w; x += step) {
					var o = (y * w + x) * 4;
					var r = img[o], g = img[o + 1], b = img[o + 2];
					var lum = r + g + b;
					if (lum > 24) nonBlack++;
					var key = (r >> 4) + "," + (g >> 4) + "," + (b >> 4);
					if (!seen[key]) { seen[key] = 1; colors++; }
					hash ^= (r + g * 3 + b * 7) & 0xff;
					hash = Math.imul(hash, 16777619) >>> 0;
					hash ^= (r * 5 + g * 11 + b * 13 + x) & 0xff;
					hash = Math.imul(hash, 16777619) >>> 0;
					total++;
				}
			}
		} catch (e) {
			return null;
		}
		return { width: w, height: h, nonBlackRatio: nonBlack / total, colors: colors, hash: hash };
	}

	function pollBoot() {
		if (!S.running) return;
		var st = canvasStats();
		if (!st) return;
		if (!S.lastCanvas || S.lastCanvas.hash !== st.hash) {
			S.lastCanvas = { hash: st.hash, at: performance.now() - S.startedAt, nonBlackRatio: st.nonBlackRatio, colors: st.colors, width: st.width, height: st.height };
		}
		if (!S.canvasActiveMs && st.nonBlackRatio >= 0.005 && st.colors >= 2) {
			S.canvasActiveMs = Math.max(1, Math.round(performance.now() - S.startedAt));
			log("Canvas aktiv nach " + (S.canvasActiveMs / 1000).toFixed(2) + " s (nicht-schwarz " + Math.round(st.nonBlackRatio * 100) + " %, Farben " + st.colors + ")");
		}
		/* Erst ein farbiges/komplexes Bild gilt als Boot-Bild (z. B. AROS-Logo,
		   Workbench). Der einfarbige Grau-Bildschirm waehrend des fruehen Bootens
		   (fuellt ~26 % des Canvas mit 2-4 Farbtoenen) zaehlt nicht. */
		if (!S.bootVisibleMs && st.nonBlackRatio >= 0.005 && (st.colors >= 5 || (st.nonBlackRatio < 0.10 && st.colors >= 3))) {
			S.bootVisibleMs = Math.max(1, Math.round(performance.now() - S.startedAt));
			log("Boot-Bild sichtbar nach " + (S.bootVisibleMs / 1000).toFixed(2) + " s (Canvas " + st.width + "×" + st.height + ", nicht-schwarz " + Math.round(st.nonBlackRatio * 100) + " %, Farben " + st.colors + ")");
		}
	}

	function updateMetrics() {
		if (!els.mState) return;
		var stateText = { stopped: "gestoppt", starting: "startet …", running: "läuft", paused: "Pause", error: "Fehler" }[S.phase] || S.phase;
		els.mState.textContent = stateText;
		els.mState.className = "v small" + (S.phase === "error" ? " bad" : (S.phase === "running" ? " good" : (S.phase === "paused" ? " warn" : "")));
		els.mBoot.textContent = S.bootVisibleMs ? (S.bootVisibleMs / 1000).toFixed(2) + " s" : "–";
		els.mFps.textContent = S.fps ? S.fps.toFixed(1) : "–";
		var avg = S.fpsCount ? (S.fpsSum / S.fpsCount) : 0;
		els.mFpsAvg.textContent = S.fpsCount ? (avg.toFixed(1) + " / " + (isFinite(S.fpsMin) ? S.fpsMin.toFixed(1) : "–")) : "–";
		els.mCpu.textContent = S.cpu ? S.cpu.toFixed(0) + " %" : "–";
		els.mFrames.textContent = String(S.frames);
		els.mErrors.textContent = String(S.errors.length);
		els.mErrors.className = "v" + (S.errors.length ? " bad" : "");
		els.mUptime.textContent = S.running && S.startedAt ? ((performance.now() - S.startedAt) / 1000).toFixed(1) + " s" : "0 s";
	}

	function cpuName(m) {
		switch (m) {
			case SAEC_Config_CPU_Model_68000: return "68000";
			case SAEC_Config_CPU_Model_68010: return "68010";
			case SAEC_Config_CPU_Model_68020: return "68020";
			case SAEC_Config_CPU_Model_68030: return "68030";
			case SAEC_Config_CPU_Model_68040: return "68040";
			case SAEC_Config_CPU_Model_68060: return "68060";
			default: return String(m);
		}
	}

	function chipsetName(mask) {
		var s = [];
		if (mask & SAEC_Config_Chipset_Mask_AGA) s.push("AGA");
		if (mask & SAEC_Config_Chipset_Mask_ECS_AGNUS) s.push("ECS-Agnus");
		if (mask & SAEC_Config_Chipset_Mask_ECS_DENISE) s.push("ECS-Denise");
		if (!s.length) s.push("OCS");
		return s.join(" + ");
	}

	function updateDiag() {
		if (!els.diag) return;
		var c = S.configSummary;
		if (!c) { els.diag.innerHTML = '<tr><td colspan="2">Noch nicht gestartet.</td></tr>'; return; }
		var cvs = document.querySelector("#screen canvas");
		var avg = S.fpsCount ? (S.fpsSum / S.fpsCount) : 0;
		var rows = [
			["Modell", c.modelLabel + " · " + c.modelConfigLabel],
			["CPU", cpuName(c.cpuModel)],
			["Chipset", chipsetName(c.chipsetMask)],
			["RAM", "Chip " + bytesToMiB(c.chipSize) + " · Slow " + bytesToMiB(c.bogoSize) + " · Fast(Z2) " + bytesToMiB(c.z2FastSize) + " · Fast(Z3) " + bytesToMiB(c.z3FastSize)],
			["Gayle", "IDE=" + c.ide + " · PCMCIA=" + (c.pcmcia ? "ja" : "nein") + " · RTC-Typ=" + c.rtc],
			["ROM", c.romLabel + " (" + c.romSize + " B)" + (c.extName ? " + Ext " + c.extSize + " B" : "")],
			["ADF / HDF", (c.adfName || "–") + " / " + (c.hdfName ? c.hdfName + " (" + c.hdfSize + " B)" : "–")],
			["Video", c.videoLabel + " · Canvas " + (cvs ? cvs.width + "×" + cvs.height : "–")],
			["Audio", c.audioApi + (S.audioFallbackUsed ? " (Rückfall von Worklet)" : "")],
			["FPS", S.fpsCount ? ("Ø " + avg.toFixed(1) + " · min " + (isFinite(S.fpsMin) ? S.fpsMin.toFixed(1) : "–") + (isFinite(S.fpsMinAfterBoot) ? " · min nach Boot " + S.fpsMinAfterBoot.toFixed(1) : "")) : "–"],
			["CPU-Last", S.cpu ? (S.cpu.toFixed(0) + " % · max " + S.cpuMax.toFixed(0) + " %") : "–"],
			["Letztes Canvas", S.lastCanvas ? (Math.round(S.lastCanvas.at) + " ms · " + Math.round(S.lastCanvas.nonBlackRatio * 100) + " % nicht-schwarz · " + S.lastCanvas.colors + " Farben") : "–"]
		];
		var html = "";
		for (var i = 0; i < rows.length; i++) {
			html += "<tr><td>" + escapeHtml(rows[i][0]) + "</td><td>" + escapeHtml(String(rows[i][1])) + "</td></tr>";
		}
		els.diag.innerHTML = html;
	}

	function escapeHtml(s) {
		return String(s).replace(/[&<>"]/g, function(ch) {
			return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch];
		});
	}

	function uiTick() {
		pollBoot();
		updateMetrics();
		updateDiag();
	}

	function resetMetrics() {
		S.startedAt = 0;
		S.startResolveMs = 0;
		S.canvasActiveMs = 0;
		S.bootVisibleMs = 0;
		S.frames = 0;
		S.fps = 0;
		S.fpsSum = 0;
		S.fpsCount = 0;
		S.fpsMin = Infinity;
		S.fpsMinAfterBoot = Infinity;
		S.fpsSamplesAfterBoot = 0;
		S.fpsSumAfterBoot = 0;
		S.fpsCountAfterBoot = 0;
		S.cpu = 0;
		S.cpuMax = 0;
		S.cpuMaxAfterBoot = 0;
		S.errors = [];
		S.debugResult = null;
		S.lastCanvas = null;
		S.audioFallbackUsed = false;
	}

	function startUiTimer() {
		if (S.uiTimer) clearInterval(S.uiTimer);
		S.uiTimer = setInterval(uiTick, 250);
	}

	function stopUiTimer() {
		if (S.uiTimer) { clearInterval(S.uiTimer); S.uiTimer = null; }
	}

	/*---------------------------------------------------------------*/
	/* Lebenszyklus */

	function start() {
		if (S.phase === "starting" || S.running) return;
		if (S.phase === "stopped") {
			/* Protokoll nicht loeschen, nur Messwerte zuruecksetzen */
		}
		resetMetrics();
		S.phase = "starting";
		updateButtons();
		updateMetrics();

		var built;
		try {
			built = buildConfig();
		} catch (e) {
			logError("Start nicht möglich", e && e.message ? e.message : e);
			setPhase("error");
			setStatus("Konfigurationsfehler: " + (e && e.message ? e.message : e), "bad");
			return;
		}
		var sae = built.sae;
		var cfg = built.cfg;
		S.sae = sae;
		S.cfg = cfg;
		installHooks(cfg);

		log("Start: " + S.configSummary.modelLabel + " · " + S.configSummary.modelConfigLabel + " · CPU " + cpuName(S.configSummary.cpuModel) + " · Chipset " + chipsetName(S.configSummary.chipsetMask));
		log("ROM: " + S.configSummary.romLabel + " (" + S.configSummary.romSize + " B)" + (S.configSummary.extName ? " + Ext " + S.configSummary.extSize + " B" : ""));
		log("Video: " + S.configSummary.videoLabel + " · Audio: " + S.configSummary.audioApi);
		if (S.configSummary.hdfName) log("IDE-Hardfile: " + S.configSummary.hdfName + " (" + S.configSummary.hdfSize + " B)");
		if (S.configSummary.adfName) log("ADF in DF0: " + S.configSummary.adfName);
		setStatus("Start läuft …", "warn");

		S.startT0 = performance.now();
		S.startedAt = S.startT0;
		startUiTimer();

		var p = sae.start();
		p.then(function(err) {
			if (err === SAEE_Audio_RequiresWebAudio &&
				cfg.audio.api === SAEC_Config_Audio_API_AudioWorklet &&
				S.configSummary.audioApiRequested === "auto" &&
				!S.audioFallbackUsed) {
				S.audioFallbackUsed = true;
				log("AudioWorklet nicht verfügbar, Rückfall auf ScriptProcessor", "warn");
				cfg.audio.api = SAEC_Config_Audio_API_ScriptProcessor;
				S.configSummary.audioApi = "script";
				return sae.start();
			}
			return err;
		}).then(function(err) {
			if (err !== SAEE_None) {
				var t = fehlerText(err);
				logError("Start fehlgeschlagen: " + t.name + " (" + err + ")", t.text);
				setStatus("Start fehlgeschlagen: " + t.name + " – " + t.text, "bad");
				S.phase = "error";
				S.running = false;
				stopUiTimer();
				S.errors.push({ t: timeTag().trim(), msg: "Startfehler " + t.name });
				updateButtons();
				updateMetrics();
				return;
			}
			S.startResolveMs = Math.round(performance.now() - S.startT0);
			S.startedAt = performance.now() - S.startResolveMs;
			S.phase = "running";
			S.running = true;
			S.paused = false;
			log("SAE gestartet (" + S.startResolveMs + " ms bis start() aufgelöst)");
			setStatus("Läuft: " + S.configSummary.modelLabel + " · " + S.configSummary.romLabel, "good");
			updateButtons();
			updateMetrics();
		}).catch(function(e) {
			var code = (e && typeof e.err === "number") ? e.err : null;
			var t = code !== null ? fehlerText(code) : null;
			logError("Ausnahme beim Start", (e && e.message ? e.message : String(e)) + (t ? " [" + t.name + "]" : ""));
			setStatus("Start fehlgeschlagen: " + (t ? t.name + " – " + t.text : (e && e.message ? e.message : String(e))), "bad");
			S.phase = "error";
			S.running = false;
			stopUiTimer();
			updateButtons();
			updateMetrics();
		});
	}

	function stop() {
		stopUiTimer();
		if (S.sae) {
			try {
				var err = S.sae.stop();
				if (err !== SAEE_None) log("Stop lieferte Code " + err, "warn");
			} catch (e) {
				logError("Ausnahme bei Stop", e && e.message ? e.message : e);
			}
		}
		S.sae = null;
		S.phase = "stopped";
		S.running = false;
		S.paused = false;
		setStatus("Gestoppt.", "");
		updateButtons();
		updateMetrics();
		updateDiag();
	}

	function reset(hard) {
		if (!S.sae || !(S.phase === "running" || S.phase === "paused")) return;
		var err = S.sae.reset(!!hard, false);
		log("Reset (" + (hard ? "hart" : "weich") + ") → Code " + err);
	}

	function togglePause() {
		if (!S.sae || !(S.phase === "running" || S.phase === "paused")) return;
		S.sae.pause(S.phase === "running");
	}

	function setStatus(text, cls) {
		if (!els.statusLine) return;
		els.statusLine.textContent = text;
		els.statusLine.className = "status-line" + (cls ? " " + cls : "");
	}

	function screenshotDataUrl() {
		var c = document.querySelector("#screen canvas");
		if (!c) return null;
		try { return c.toDataURL("image/png"); } catch (e) { return null; }
	}

	function showScreenshot() {
		var url = screenshotDataUrl();
		if (!url) { log("Screenshot nicht möglich (kein Canvas)", "warn"); return; }
		els.shot.src = url;
		els.shot.style.display = "block";
		log("Screenshot erzeugt (" + Math.round(url.length / 1024) + " KiB Data-URL)");
		var a = document.createElement("a");
		a.href = url;
		a.download = "spike-" + (S.configSummary ? S.configSummary.model : "amiga") + "-" + Date.now() + ".png";
		a.click();
	}

	/*---------------------------------------------------------------*/
	/* Debugger-Probe (P3) auf dem aktiven Modell */

	function sleep(ms) { return new Promise(function(resolve) { setTimeout(resolve, ms); }); }

	async function waitFor(fn, timeoutMs) {
		var t0 = performance.now();
		while (performance.now() - t0 < timeoutMs) {
			try { if (fn()) return true; } catch (e) {}
			await sleep(25);
		}
		try { return !!fn(); } catch (e) { return false; }
	}

	async function debugProbe() {
		if (!S.running || !S.sae) return { ok: false, reason: "not_running" };
		var sae = S.sae;
		if (typeof sae.debugGetRegisters !== "function") {
			var noApi = { ok: false, reason: "no_debug_api" };
			S.debugResult = noApi;
			return noApi;
		}
		var wasPaused = S.phase === "paused" || !!sae.paused;
		if (!wasPaused) {
			sae.pause(true);
			await waitFor(function() { return !!sae.paused; }, 3000);
		}
		if (!sae.paused) {
			var pt = { ok: false, reason: "pause_timeout" };
			S.debugResult = pt;
			log("Debugger-Probe: Pause nicht erreicht", "warn");
			return pt;
		}
		var r0 = sae.debugGetRegisters();
		var da = sae.debugDisassemble(r0.pc, 8);
		var result = {
			ok: false,
			model: S.configSummary ? S.configSummary.model : null,
			cpu: S.configSummary ? cpuName(S.configSummary.cpuModel) : null,
			pc0: r0 ? r0.pc : null,
			pc1: null,
			sr0: r0 ? r0.sr : null,
			msp0: r0 ? r0.msp : null,
			vbr0: r0 ? r0.vbr : null,
			disasmOk: !!(da && da.ok),
			entries: (da && da.entries) ? da.entries.slice(0, 6).map(function(e) { return { addr: e.addr, text: e.text, size: e.size }; }) : [],
			stepOk: false,
			halted: false,
			haltReason: null,
			haltAddr: null
		};
		if (typeof sae.debugSetBreakpoints === "function") sae.debugSetBreakpoints([]);
		if (typeof sae.debugStep === "function") {
			result.stepOk = !!sae.debugStep();
			result.halted = await waitFor(function() { return sae.debugIsHalted && sae.debugIsHalted(); }, 2000);
			var r1 = sae.debugGetRegisters();
			var st = sae.debugGetState();
			result.pc1 = r1 ? r1.pc : null;
			result.haltReason = st ? st.haltReason : null;
			result.haltAddr = st ? st.haltAddr : null;
		}
		result.ok = !!(result.disasmOk && result.stepOk && result.halted && result.pc0 !== null && result.pc1 !== null);
		/* Aufraeumen und weiterlaufen lassen */
		try {
			if (typeof sae.debugSetBreakpoints === "function") sae.debugSetBreakpoints([]);
			if (result.halted && typeof sae.debugContinue === "function") {
				sae.debugContinue();
				await waitFor(function() { return !sae.paused; }, 1500);
			}
			if (sae.paused && !wasPaused) await new Promise(function(resolve) { sae.pause(false); setTimeout(resolve, 300); });
		} catch (e) {}
		S.debugResult = result;
		log("Debugger-Probe (" + result.cpu + "): " + (result.ok ? "OK" : "FEHLER") + " · PC $" + (result.pc0 !== undefined ? Number(result.pc0).toString(16) : "?") + " → $" + (result.pc1 !== null ? Number(result.pc1).toString(16) : "?") + " · Halt " + result.haltReason + " · Disasm " + result.entries.length + " Befehle" + (result.entries[0] ? " (" + result.entries[0].text + ")" : ""), result.ok ? "info" : "warn");
		updateDiag();
		return result;
	}

	/*---------------------------------------------------------------*/
	/* Zustandsabfrage fuer Automatisierung */

	function getState() {
		var frameCount = S.frames;
		var avg = S.fpsCount ? (S.fpsSum / S.fpsCount) : 0;
		var cvs = document.querySelector("#screen canvas");
		return {
			phase: S.phase,
			running: !!S.running,
			paused: !!S.paused,
			startResolveMs: S.startResolveMs,
			canvasActiveMs: S.canvasActiveMs,
			bootVisibleMs: S.bootVisibleMs,
			uptimeMs: S.running && S.startedAt ? Math.round(performance.now() - S.startedAt) : 0,
			frames: frameCount,
			fpsCurrent: S.fps,
			fpsAvg: avg,
			fpsMin: isFinite(S.fpsMin) ? S.fpsMin : null,
			fpsMinAfterBoot: isFinite(S.fpsMinAfterBoot) ? S.fpsMinAfterBoot : null,
			fpsAvgAfterBoot: S.fpsCountAfterBoot ? (S.fpsSumAfterBoot / S.fpsCountAfterBoot) : 0,
			fpsSamplesAfterBoot: S.fpsCountAfterBoot,
			cpuCurrent: S.cpu,
			cpuMax: S.cpuMax,
			cpuMaxAfterBoot: S.cpuMaxAfterBoot,
			errors: S.errors.slice(),
			config: S.configSummary,
			canvas: cvs ? { width: cvs.width, height: cvs.height } : null,
			lastCanvas: S.lastCanvas,
			debug: S.debugResult,
			audioFallbackUsed: S.audioFallbackUsed,
			logs: S.logs.slice(-80)
		};
	}

	/*---------------------------------------------------------------*/
	/* Initialisierung */

	function init() {
		els.log = $("log");
		els.model = $("model");
		els.modelConfig = $("modelConfig");
		els.fastRam = $("fastRam");
		els.videoRes = $("videoRes");
		els.audioApi = $("audioApi");
		els.rom = $("rom");
		els.customRom = $("customRom");
		els.customExt = $("customExt");
		els.romHint = $("romHint");
		els.adf = $("adf");
		els.adfHint = $("adfHint");
		els.useHdf = $("useHdf");
		els.hdf = $("hdf");
		els.hdfHint = $("hdfHint");
		els.btnStart = $("btnStart");
		els.btnStop = $("btnStop");
		els.btnReset = $("btnReset");
		els.btnPause = $("btnPause");
		els.btnShot = $("btnShot");
		els.btnDebug = $("btnDebug");
		els.btnClearLog = $("btnClearLog");
		els.statusLine = $("statusLine");
		els.mState = $("mState");
		els.mBoot = $("mBoot");
		els.mFps = $("mFps");
		els.mFpsAvg = $("mFpsAvg");
		els.mCpu = $("mCpu");
		els.mFrames = $("mFrames");
		els.mErrors = $("mErrors");
		els.mUptime = $("mUptime");
		els.diag = $("diag");
		els.shot = $("shot");

		fillModelConfigs();
		updateRomHint();
		updateDiag();

		els.model.addEventListener("change", function() { fillModelConfigs(); updateDiag(); });
		els.rom.addEventListener("change", updateRomHint);
		els.customRom.addEventListener("change", function() { readInputFile(els.customRom, "customRom", els.romHint, function(d) { return d.length === 262144 || d.length === 524288 || d.length === 1048576; }); });
		els.customExt.addEventListener("change", function() { readInputFile(els.customExt, "customExt", els.romHint, function(d) { return d.length === 262144 || d.length === 524288; }); });
		els.adf.addEventListener("change", function() { readInputFile(els.adf, "adf", els.adfHint, adfAccept); });
		els.useHdf.addEventListener("change", function() {
			els.hdf.disabled = !els.useHdf.checked;
			if (!els.useHdf.checked) { fileData.hdf = null; els.hdfHint.textContent = ""; }
		});
		els.hdf.addEventListener("change", function() { readInputFile(els.hdf, "hdf", els.hdfHint, function(d) { return d.length >= 512 && d.length % 512 === 0; }); });

		els.btnStart.addEventListener("click", start);
		els.btnStop.addEventListener("click", stop);
		els.btnReset.addEventListener("click", function() { reset(false); });
		els.btnPause.addEventListener("click", togglePause);
		els.btnShot.addEventListener("click", showScreenshot);
		els.btnDebug.addEventListener("click", function() { debugProbe(); });
		els.btnClearLog.addEventListener("click", function() { S.logs = []; els.log.textContent = ""; });

		window.addEventListener("error", function(ev) {
			var msg = (ev && ev.message ? ev.message : "unbekannt") + (ev && ev.filename ? " (" + ev.filename + ":" + ev.lineno + ")" : "");
			logError("JavaScript-Fehler", msg);
			if (S.phase === "running" || S.phase === "paused" || S.phase === "starting") {
				S.phase = "error";
				S.running = false;
				stopUiTimer();
				setStatus("Abgebrochen durch JavaScript-Fehler: " + msg, "bad");
				updateButtons();
				updateMetrics();
			}
		});
		window.addEventListener("unhandledrejection", function(ev) {
			var r = ev && ev.reason;
			logError("Unbehandelte Promise-Ablehnung", r && r.message ? r.message : String(r));
		});

		window.SPIKE = {
			start: start,
			stop: stop,
			reset: reset,
			togglePause: togglePause,
			debugProbe: debugProbe,
			getState: getState,
			screenshotDataUrl: screenshotDataUrl,
			setRom: function(main, ext, label) {
				/* Fuer automatisierte Laeufe ohne Dateidialog (nur im Speicher). */
				if (!main) { fileData.customRom = null; fileData.customExt = null; return; }
				fileData.customRom = makeFile(label + ".bin", main);
				fileData.customExt = ext ? makeFile(label + "-ext.bin", ext) : null;
				els.rom.value = "custom";
				updateRomHint();
			}
		};
	}

	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
	else init();
})();
