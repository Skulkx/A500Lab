/*-------------------------------------------------------------------------
| A500 Lab - Emulatorschicht
|
| Einzige Datei der Oberflaeche, die SAE-Globals und die SAE-API anspricht
| (ScriptedAmigaEmulator, SAEC_*, SAEE_*, cfg, sae.*).
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| API-Referenz: example.htm / example.js sowie sae/amiga.js, sae/config.js
| (Upstream-Commit 8ebce7b8beb9ebe243e5ea7b5150b3f16f665303).
-------------------------------------------------------------------------*/

/* Verstaendliche deutsche Texte zu den SAEE_*-Fehlercodes (sae/amiga.js). */
var A500_FEHLERTEXTE = (function() {
	var t = {};
	t[SAEE_AlreadyRunning] = "Der Emulator läuft bereits.";
	t[SAEE_NotRunning] = "Der Emulator läuft nicht.";
	t[SAEE_NoTimer] = "Dein Browser stellt keine geeigneten Timer bereit. Bitte aktualisiere den Browser.";
	t[SAEE_NoMemory] = "Nicht genügend Arbeitsspeicher für den Emulator.";
	t[SAEE_Assert] = "Interner Prüffehler (Assertion) im Emulator. Bitte die Seite neu laden.";
	t[SAEE_Internal] = "Interner Fehler des Emulators. Bitte die Seite neu laden.";
	t[SAEE_Config_Invalid] = "Die Emulator-Konfiguration ist ungültig.";
	t[SAEE_Config_Compressed] = "ZIP-Dateien werden nicht unterstützt. Bitte die Datei vorher entpacken.";
	t[SAEE_CPU_Internal] = "Interner Fehler der 68000-CPU.";
	t[SAEE_CPU_Requires68020] = "Dieses ROM benötigt einen 68020-Prozessor mit 32-Bit-Adressraum.";
	t[SAEE_CPU_Requires680EC20] = "Dieses ROM benötigt einen 68020-Prozessor.";
	t[SAEE_CPU_Requires68030] = "Dieses ROM benötigt einen 68030-Prozessor.";
	t[SAEE_CPU_Requires68040] = "Dieses ROM benötigt einen 68040/68060-Prozessor.";
	t[SAEE_Memory_NoKickstartRom] = "Es ist kein Kickstart-ROM geladen.";
	t[SAEE_Memory_NoExtendedRom] = "Dieses ROM benötigt ein zusätzliches Extended-ROM (z. B. AROS): bitte im Reiter „Hardware“ unter „Kickstart-ROM“ die Datei aros-amiga-m68k-ext.bin auswählen.";
	t[SAEE_Memory_RomSize] = "Das Kickstart-ROM hat eine ungültige Größe (erwartet werden 256 KiB).";
	t[SAEE_Memory_RomKey] = "Für dieses verschlüsselte ROM wird eine Key-Datei benötigt.";
	t[SAEE_Memory_RomDecode] = "Die Key-Datei für das ROM ist ungültig.";
	t[SAEE_Memory_RomChecksum] = "Die Prüfsumme des ROMs ist falsch. Die Datei ist vermutlich beschädigt.";
	t[SAEE_Memory_RomUnknown] = "Dieses ROM ist dem Emulator unbekannt.";
	t[SAEE_Video_ElementNotFound] = "Die Video-Ausgabefläche wurde nicht gefunden (cfg.video.id).";
	t[SAEE_Video_RequiresCanvas] = "Dein Browser unterstützt kein Canvas. Bitte aktualisiere den Browser.";
	t[SAEE_Video_RequiresWegGl] = "Dein Browser unterstützt kein WebGL. Bitte aktualisiere den Browser.";
	t[SAEE_Video_ComphileShader] = "Der Grafik-Shader konnte nicht übersetzt werden.";
	t[SAEE_Video_LinkShader] = "Der Grafik-Shader konnte nicht verknüpft werden.";
	t[SAEE_Video_RequiresFullscreen] = "Dein Browser unterstützt die Vollbild-API nicht.";
	t[SAEE_Audio_RequiresWebAudio] = "Dein Browser stellt kein WebAudio bereit oder der Audio-Ausgang ließ sich nicht öffnen. Bitte nach einem Klick auf „Start“ erneut versuchen.";
	t[SAEE_Input_GamepadNotReady] = "Der gewählte Gamecontroller ist nicht verbunden. Bitte Controller anschließen und neu starten.";
	return t;
})();

function a500FehlerText(err) {
	if (typeof A500_FEHLERTEXTE[err] === "string")
		return A500_FEHLERTEXTE[err];
	if (err === SAEE_None)
		return "";
	return "Unbekannter Emulatorfehler (Code " + err + ").";
}

/*-------------------------------------------------------------------------*/

function A500Emulator() {
	var self = this;

	var sae = null;
	var cfg = null;
	var inf = null;

	var listeners = {};
	var serialInput = [];

	var currentAudioApi = SAEC_Config_Audio_API_AudioWorklet;
	var audioApiExplicit = false;
	var audioFallbackUsed = false;

	var romCache = null;

	/* Nach einem fehlgeschlagenen Start (z. B. ROM benötigt anderen Prozessor oder
	   Extended-ROM) kann SAE unvollstaendig initialisiert zurueckbleiben. Beim
	   naechsten configure() wird dann eine frische SAE-Instanz angelegt. */
	var needsFreshInstance = false;

	/*---------------------------------------------------------------*/
	/* Ereignisse */

	this.on = function(name, fn) {
		if (!listeners[name]) listeners[name] = [];
		listeners[name].push(fn);
		return self;
	};

	function emit(name) {
		var fns = listeners[name];
		if (!fns) return;
		var args = Array.prototype.slice.call(arguments, 1);
		for (var i = 0; i < fns.length; i++) {
			try {
				fns[i].apply(null, args);
			} catch (e) {
				if (window.console && console.error) console.error("A500Emulator: Fehler im Listener '" + name + "'", e);
			}
		}
	}

	/*---------------------------------------------------------------*/
	/* Hilfsfunktionen */

	function decodeBase64(b64) {
		var bin = atob(b64);
		var len = bin.length;
		var out = new Uint8Array(len);
		for (var i = 0; i < len; i++) out[i] = bin.charCodeAt(i);
		return out;
	}

	function getKickSlopRom() {
		if (romCache === null) {
			if (typeof ROM_KICKSLOP === "undefined")
				throw new Error("ROM_KICKSLOP fehlt (js/rom-kickslop.js nicht geladen?)");
			var data = decodeBase64(ROM_KICKSLOP.base64);
			if (data.length !== ROM_KICKSLOP.size)
				throw new Error("KickSlopStart-ROM ist unvollständig (" + data.length + " statt " + ROM_KICKSLOP.size + " Bytes)");
			romCache = { name: ROM_KICKSLOP.name, data: data, size: data.length, crc32: crc32(data) };
		}
		return romCache;
	}

	function setConfigFile(file, source) {
		file.name = source.name;
		file.data = source.data;
		file.size = source.size;
		file.crc32 = source.crc32;
		file.prot = false;
	}

	function toBytes(value) {
		if (value instanceof Uint8Array) return value;
		if (value instanceof ArrayBuffer) return new Uint8Array(value);
		if (value && value.buffer instanceof ArrayBuffer) return new Uint8Array(value.buffer, value.byteOffset || 0, value.byteLength || value.length);
		return new Uint8Array(value || []);
	}

	/* SAE erkennt AROS am Namen (rom.name muss kleingeschriebenes "aros" enthalten). */
	function romNameFuerSae(name, isMain) {
		name = String(name || (isMain ? "kickstart.rom" : "extended.rom"));
		if (isMain && /aros/i.test(name) && name.indexOf("aros") === -1)
			name = name.replace(/aros/i, "aros");
		return name;
	}

	function isRunning() {
		return !!(sae && sae.running);
	}

	/*---------------------------------------------------------------*/
	/* Hooks: werden einmal bei init() gesetzt und leiten an die Listener weiter. */

	function installHooks(c) {
		c.hook.log.error = function(err, msg) {
			emit("error", err, msg || "");
		};

		c.hook.led.power = function(on) { emit("ledPower", !!on); };
		c.hook.led.hd = function(rw) { emit("ledHd", rw); };
		c.hook.led.df = function(unit, disabled, cylinder, side, rw) {
			emit("ledDf", unit, !!disabled, cylinder, side, rw);
		};
		c.hook.led.fps = function(fps, paused) { emit("ledFps", fps, !!paused); };
		c.hook.led.cpu = function(usage, paused) { emit("ledCpu", usage, !!paused); };

		c.hook.event.started = function() { emit("started"); };
		c.hook.event.stopped = function() { emit("stopped"); };
		c.hook.event.reseted = function(hard) { emit("reseted", !!hard); };
		c.hook.event.paused = function(paused) { emit("paused", !!paused); };
		c.hook.event.screened = function(screened) { emit("screened", !!screened); };
		c.hook.event.diskModified = function(unit) { emit("diskModified", unit); };

		c.hook.serial.get = function() {
			if (serialInput.length) return serialInput.shift() & 0xff;
			return -1;
		};
		c.hook.serial.put = function(charCode) { emit("serial", charCode & 0xff); };

		c.hook.parallel.get = function() { return 0; };
		c.hook.parallel.put = function(charCode) {};
	}

	/*---------------------------------------------------------------*/
	/* Lebenszyklus */

	function createSaeInstance() {
		sae = new ScriptedAmigaEmulator();
		inf = sae.getInfo();
		cfg = sae.getConfig();
		installHooks(cfg);
	}

	this.init = function() {
		if (sae !== null) return;
		createSaeInstance();
	};

	this.configure = function(options) {
		options = options || {};
		if (sae === null) throw new Error("A500Emulator.init() wurde nicht aufgerufen");

		if (needsFreshInstance) {
			try { if (sae.running) sae.stop(); } catch (e) {}
			createSaeInstance();
			needsFreshInstance = false;
		}

		/* Modell zuerst; ROM danach setzen (setModel laesst ROM-/Floppy-Dateien unberuehrt). */
		sae.setModel(SAEC_Model_A500, 0);

		/* A500-Ziel: PAL, 68000, OCS, 512 KiB Chip-RAM + 512 KiB Slow-RAM, kein Fast-RAM.
		   (setModel(A500, 0) setzt das bereits; hier ausdruecklich festgeschrieben.) */
		cfg.chipset.ntsc = false;
		cfg.memory.chipSize = 512 * 1024;
		cfg.memory.bogoSize = 512 * 1024;
		cfg.memory.z2FastSize = 0;
		cfg.memory.z3FastSize = 0;

		/* Diskettenzugriff: Originalgeschwindigkeit oder Turbo. Turbo wird nur
		   fuer einzelne Starts gesetzt (z. B. damit die mitgelieferte
		   AMOS-Diskette schneller laedt) und gilt nicht fuer andere Disketten. */
		cfg.floppy.speed = options.floppyTurbo ? SAEC_Config_Floppy_Speed_Turbo : SAEC_Config_Floppy_Speed_Original;

		/* ROM erst NACH setModel() setzen: eigenes ROM (z. B. Kickstart 1.3, AROS)
		   oder das eingebettete KickSlopStart. options.rom = { name, data, crc32?, ext? } */
		var customRom = options.rom || null;
		cfg.memory.extRom.clr();
		if (customRom && customRom.data) {
			var romBytes = toBytes(customRom.data);
			if (customRom.ext && customRom.ext.data) {
				var extBytes = toBytes(customRom.ext.data);
				setConfigFile(cfg.memory.extRom, {
					name: romNameFuerSae(customRom.ext.name, false),
					data: extBytes,
					size: extBytes.length,
					crc32: (typeof customRom.ext.crc32 === "number") ? (customRom.ext.crc32 >>> 0) : crc32(extBytes)
				});
			}
			setConfigFile(cfg.memory.rom, {
				name: romNameFuerSae(customRom.name, true),
				data: romBytes,
				size: romBytes.length,
				crc32: (typeof customRom.crc32 === "number") ? (customRom.crc32 >>> 0) : crc32(romBytes)
			});
		} else {
			setConfigFile(cfg.memory.rom, getKickSlopRom());
		}

		/* Video: 2D-Canvas, 720x568 (HiRes, doppelte Zeilen), damit Workbench 1.3 passt. */
		cfg.video.enabled = true;
		cfg.video.id = options.videoId || "screen";
		cfg.video.api = SAEC_Config_Video_API_Canvas;
		cfg.video.colorMode = 5; /* 32 Bit; SAE erzwingt das fuer Canvas ohnehin */
		cfg.video.hresolution = SAEC_Config_Video_HResolution_HiRes;
		cfg.video.vresolution = SAEC_Config_Video_VResolution_Double;
		cfg.video.size_win.width = SAEC_Video_DEF_AMIGA_WIDTH << 1;   /* 720 */
		cfg.video.size_win.height = SAEC_Video_DEF_AMIGA_HEIGHT << 1; /* 568 */
		cfg.video.framerate = 1;
		cfg.video.pauseInBackground = true;
		cfg.video.cursor = (options.mouseCapture === false)
			? SAEC_Config_Video_Cursor_Hide
			: SAEC_Config_Video_Cursor_Lock;

		/* Audio: Worklet auf http(s); auf file:// ist addModule() blockiert -> ScriptProcessor.
		   Die App kann zusaetzlich einen festen Pfad waehlen (Dev-Tests). */
		cfg.audio.mode = SAEC_Config_Audio_Mode_On;
		cfg.audio.channels = SAEC_Config_Audio_Channels_Stereo;
		cfg.audio.freq = SAEC_Config_Audio_Freq_Auto;
		cfg.audio.bufferFrames = 2048;
		cfg.audio.latency = 25;
		cfg.audio.filter = SAEC_Config_Audio_Filter_Emul;
		audioApiExplicit = (options.audioApi === "worklet" || options.audioApi === "script");
		audioFallbackUsed = false;
		if (options.audioApi === "worklet")
			currentAudioApi = SAEC_Config_Audio_API_AudioWorklet;
		else if (options.audioApi === "script")
			currentAudioApi = SAEC_Config_Audio_API_ScriptProcessor;
		else if (location.protocol === "file:")
			currentAudioApi = SAEC_Config_Audio_API_ScriptProcessor;
		else
			currentAudioApi = SAEC_Config_Audio_API_AudioWorklet;
		cfg.audio.api = currentAudioApi;

		/* Laufwerke aus dem App-Zustand setzen (wichtig nach einer frisch angelegten
		   SAE-Instanz; sonst bleiben die in cfg eingetragenen Disketten erhalten). */
		if (options.disks) {
			for (var du = 0; du < 2; du++) {
				var disk = options.disks[du];
				if (disk && disk.data) {
					var dbytes = toBytes(disk.data);
					setConfigFile(cfg.floppy.drive[du].file, {
						name: disk.name,
						data: dbytes,
						size: dbytes.length,
						crc32: (typeof disk.crc32 === "number") ? (disk.crc32 >>> 0) : crc32(dbytes)
					});
				} else {
					cfg.floppy.drive[du].file.clr();
				}
			}
		}

		/* Eingabegeraete (Port 1 = Maus, Port 2 = Joystick) */
		applyInput(cfg, options.input || {});

		cfg.keyboard.enabled = (options.keyboard !== false);

		/* Serielle Schnittstelle fuer die Konsole */
		cfg.serial.enabled = true;
		cfg.parallel.enabled = false;

		/* Debug-Ausgaben von SAE auf Fehler begrenzen (Landen in der Browser-Konsole). */
		cfg.debug.level = SAEC_Config_Debug_Level_Error;

		emit("configured");
	};

	function applyInput(c, input) {
		/* Port 0 (Mausbuchse) */
		var p0 = input.port0 || "mouse";
		c.ports[0].type = SAEC_Config_Ports_Type_None;
		c.ports[0].move = SAEC_Config_Ports_Move_WASD;
		c.ports[0].fire = ["Digit1", "Digit2"];
		c.ports[0].device = SAEC_Config_Ports_Device_None;
		if (p0 === "mouse") {
			c.ports[0].type = SAEC_Config_Ports_Type_Mouse;
		} else if (p0 === "joyemu") {
			c.ports[0].type = SAEC_Config_Ports_Type_JoyEmu;
			c.ports[0].move = SAEC_Config_Ports_Move_WASD;
			c.ports[0].fire = ["Digit1", "Digit2"];
		} else if (p0 === "joy") {
			c.ports[0].type = SAEC_Config_Ports_Type_Joy;
			c.ports[0].device = gespeicherterGamepad(input.gamepad0);
		}

		/* Port 1 (Joystickbuchse) */
		var p1 = input.port1 || "joyemu-arrows";
		c.ports[1].type = SAEC_Config_Ports_Type_None;
		c.ports[1].move = SAEC_Config_Ports_Move_Arrows;
		c.ports[1].fire = ["ShiftRight", "ControlRight"];
		c.ports[1].device = SAEC_Config_Ports_Device_None;
		if (p1 === "joyemu-arrows") {
			c.ports[1].type = SAEC_Config_Ports_Type_JoyEmu;
			c.ports[1].move = SAEC_Config_Ports_Move_Arrows;
			c.ports[1].fire = ["ShiftRight", "ControlRight"];
		} else if (p1 === "joyemu-wasd") {
			c.ports[1].type = SAEC_Config_Ports_Type_JoyEmu;
			c.ports[1].move = SAEC_Config_Ports_Move_WASD;
			c.ports[1].fire = ["ShiftLeft", "Space"];
		} else if (p1 === "joyemu-numpad") {
			c.ports[1].type = SAEC_Config_Ports_Type_JoyEmu;
			c.ports[1].move = SAEC_Config_Ports_Move_Numpad;
			c.ports[1].fire = ["Numpad0", "NumpadEnter"];
		} else if (p1 === "joy") {
			c.ports[1].type = SAEC_Config_Ports_Type_Joy;
			c.ports[1].device = gespeicherterGamepad(input.gamepad1);
		}

		/* Maus nur auf Port 0 sinnvoll: SAE unterstuetzt Mausbewegung nur dort. */
		if (c.ports[1].type === SAEC_Config_Ports_Type_Mouse)
			c.ports[1].type = SAEC_Config_Ports_Type_None;
	}

	function gespeicherterGamepad(v) {
		var n = parseInt(v, 10);
		if (isNaN(n) || n < 0) return SAEC_Config_Ports_Device_None;
		return n;
	}

	/* Startet den Emulator. Liefert SAEE_None oder einen SAEE_*-Code.
	   Bei Audio-Fehlschlag des Worklets auf http(s) einmaliger Rueckfall auf ScriptProcessor.
	   restoreState (optional) ist ein roher SAE-Zustand, der noch vor der ersten
	   Instruktion in die frisch gestartete Instanz eingesetzt wird. */
	var lastRestoreError = null;

	function startInternal(restoreState) {
		if (sae === null) return Promise.resolve(SAEE_Internal);
		lastRestoreError = null;
		return sae.start().then(function(err) {
			if (err === SAEE_Audio_RequiresWebAudio && !audioApiExplicit && !audioFallbackUsed &&
				currentAudioApi === SAEC_Config_Audio_API_AudioWorklet) {
				audioFallbackUsed = true;
				currentAudioApi = SAEC_Config_Audio_API_ScriptProcessor;
				cfg.audio.api = currentAudioApi;
				return sae.start();
			}
			if (err !== SAEE_None) {
				needsFreshInstance = true;
				return err;
			}
			if (restoreState) {
				try {
					sae.applySnapshotState(restoreState);
				} catch (e) {
					lastRestoreError = e;
					needsFreshInstance = true;
					/* Der geplante erste Tick darf keine Instruktion mehr ausfuehren. */
					try { sae.pause(true); } catch (e2) {}
					return SAEE_Internal;
				}
			}
			return err;
		}).catch(function(e) {
			var code = (e && typeof e.err === "number") ? e.err : SAEE_Internal;
			needsFreshInstance = true;
			if (restoreState) lastRestoreError = e;
			emit("error", code, (e && e.message) ? e.message : String(e));
			return code;
		});
	}

	this.start = function() {
		return startInternal(null);
	};

	/* Startet neu und setzt den Zustand ein. Vorher muss configure() mit den
	   aufgeloesten Disketten laufen. */
	this.startRestore = function(state) {
		return startInternal(state);
	};

	/* Nimmt den Zustand an der naechsten Bildgrenze auf. */
	var pendingCaptureReject = null;
	function cancelPendingCapture(message) {
		if (!pendingCaptureReject) return;
		var reject = pendingCaptureReject;
		pendingCaptureReject = null;
		if (sae !== null) sae.cancelSnapshot();
		reject(new Error(message || "Die Aufnahme wurde abgebrochen."));
	}

	this.captureState = function() {
		return new Promise(function(resolve, reject) {
			if (sae === null || !isRunning()) {
				reject(new Error("Der Emulator läuft nicht."));
				return;
			}
			if (!sae.canRequestSnapshot()) {
				reject(new Error("Der Emulator ist angehalten. Bitte zuerst fortsetzen."));
				return;
			}
			var done = false;
			pendingCaptureReject = reject;
			sae.requestSnapshot(function(err, state) {
				if (done) return;
				done = true;
				pendingCaptureReject = null;
				if (err) reject(err);
				else resolve(state);
			});
		});
	};

	this.cancelCaptureState = function() {
		if (sae !== null) sae.cancelSnapshot();
	};

	this.getLastRestoreError = function() {
		return lastRestoreError;
	};

	this.stop = function() {
		if (sae === null) return SAEE_NotRunning;
		cancelPendingCapture("Der Emulator wurde gestoppt, bevor der Zustand aufgenommen war.");
		var err = sae.stop();
		/* Nach jedem Halt wird beim naechsten Start eine frische SAE-Instanz angelegt:
		   das vermeidet Alt-Zustaende (Speicherbänke, ROM-Groessen, schneller Stop) und
		   ist unkritisch, weil configure() Modell, ROM, Laufwerke, Video/Audio und
		   Eingabe ohnehin bei jedem Start vollstaendig setzt. */
		if (err === SAEE_None) needsFreshInstance = true;
		return err;
	};

	this.reset = function(hard, keyboard) {
		if (sae === null) return SAEE_NotRunning;
		cancelPendingCapture("Der Emulator wurde zurückgesetzt, bevor der Zustand aufgenommen war.");
		return sae.reset(!!hard, !!keyboard);
	};

	this.pause = function(p) {
		if (sae === null) return SAEE_NotRunning;
		if (p) cancelPendingCapture("Der Emulator wurde angehalten, bevor der Zustand aufgenommen war.");
		return sae.pause(!!p);
	};

	this.mute = function(m) {
		if (sae === null) return SAEE_NotRunning;
		return sae.mute(!!m);
	};

	this.screen = function(s) {
		if (sae === null) return SAEE_NotRunning;
		return sae.screen(!!s);
	};

	/* Holt SAEs Tastaturfreigabe zurueck: SAE gibt die Tastatur frei, sobald ein
	   Klick ausserhalb der Videoflaeche erfolgt. Ein synthetisches pointerdown auf
	   den Canvas setzt SAEs internes "captured" wieder auf true, ohne einen echten
	   Mausklick, eine Scrollbewegung oder Pointer-Lock auszuloesen. */
	this.ensureKeyboardCapture = function() {
		if (sae === null || !isRunning() || !cfg) return;
		var host = document.getElementById(cfg.video.id);
		if (!host) return;
		var canvas = (host.tagName === "CANVAS") ? host : host.querySelector("canvas");
		if (!canvas) return;
		try {
			var ev;
			if (typeof PointerEvent === "function")
				ev = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, pointerType: "mouse", isPrimary: true });
			else
				ev = new MouseEvent("mousedown", { bubbles: true, cancelable: true });
			canvas.dispatchEvent(ev);
		} catch (e) {}
	};

	/*---------------------------------------------------------------*/
	/* Laufwerke */

	/* Legt eine Diskette ein (oder tauscht sie im laufenden Betrieb).
	   disk = { name, data: Uint8Array, size, crc32 } */
	this.insertDisk = function(unit, disk) {
		if (sae === null) return SAEE_NotRunning;
		if (unit < 0 || unit > 3) return SAEE_Config_Invalid;
		if (!disk || !disk.data || !disk.size) {
			this.ejectDisk(unit);
			return SAEE_None;
		}

		/* Im laufenden Betrieb zuerst sauber auswerfen: das leert SAEs Laufwerksname
		   (driveNames) und cfg.floppy.drive[unit].file, damit auch eine Diskette mit
		   gleichem Dateinamen sicher neu eingelegt wird. */
		if (isRunning())
			sae.eject(unit);

		var file = cfg.floppy.drive[unit].file;
		setConfigFile(file, disk);

		if (isRunning())
			return sae.insert(unit);
		return SAEE_None;
	};

	this.ejectDisk = function(unit) {
		if (sae === null) return SAEE_NotRunning;
		if (unit < 0 || unit > 3) return SAEE_Config_Invalid;
		if (isRunning()) {
			return sae.eject(unit); /* leert auch cfg.floppy.drive[unit].file */
		}
		cfg.floppy.drive[unit].file.clr();
		return SAEE_None;
	};

	/* Aktueller Inhalt inklusive aller Schreibzugriffe: { name, data, modified } oder null */
	this.getDisk = function(unit) {
		if (sae === null || !isRunning()) return null;
		return sae.getDisk(unit);
	};

	this.isDiskModified = function(unit) {
		if (sae === null || !isRunning()) return false;
		return sae.isDiskModified(unit);
	};

	this.markDiskSaved = function(unit) {
		if (sae !== null && isRunning())
			sae.markDiskSaved(unit);
	};

	/*---------------------------------------------------------------*/
	/* Serielle Konsole: Senden in die Amiga-Richtung (Warteschlange) */

	this.serialSend = function(bytesOrString) {
		if (typeof bytesOrString === "string") {
			for (var i = 0; i < bytesOrString.length; i++)
				serialInput.push(bytesOrString.charCodeAt(i) & 0xff);
		} else if (bytesOrString && bytesOrString.length) {
			for (var j = 0; j < bytesOrString.length; j++)
				serialInput.push(bytesOrString[j] & 0xff);
		}
	};

	this.serialClearInput = function() {
		serialInput = [];
	};

	/*---------------------------------------------------------------*/
	/* Zustand / Abfragen */

	this.getSae = function() { return sae; };
	this.getConfig = function() { return cfg; };
	this.getInfo = function() { return inf; };
	this.isRunning = isRunning;

	/*---------------------------------------------------------------*/
	/* Debugger (SAE-Patch P3): kapselt nur sae.debug*, sonst null/false */

	function debugApi() {
		return (sae && typeof sae.debugGetRegisters === "function") ? sae : null;
	}

	this.isDebugSupported = function() {
		return debugApi() !== null;
	};

	this.getDebugRegisters = function() {
		var s = debugApi();
		return s ? s.debugGetRegisters() : null;
	};

	this.getDebugState = function() {
		var s = debugApi();
		return s ? s.debugGetState() : null;
	};

	this.isDebugHalted = function() {
		var s = debugApi();
		return !!(s && s.debugIsHalted && s.debugIsHalted());
	};

	this.readMemory = function(addr, len) {
		var s = debugApi();
		return s ? s.debugReadMemory(addr, len) : null;
	};

	this.writeMemory = function(addr, bytes) {
		var s = debugApi();
		return s ? s.debugWriteMemory(addr, bytes) : null;
	};

	this.disassemble = function(addr, count) {
		var s = debugApi();
		return s ? s.debugDisassemble(addr, count) : null;
	};

	this.setDebugBreakpoints = function(addrs) {
		var s = debugApi();
		if (!s) return false;
		s.debugSetBreakpoints(addrs || []);
		return true;
	};

	this.debugStep = function() {
		var s = debugApi();
		return s ? s.debugStep() : false;
	};

	this.debugContinue = function() {
		var s = debugApi();
		return s ? s.debugContinue() : false;
	};

	this.getAudioApi = function() {
		return currentAudioApi === SAEC_Config_Audio_API_AudioWorklet ? "worklet" : "script";
	};

	this.getAudioFallbackUsed = function() { return audioFallbackUsed; };

	this.getVersion = function() {
		return sae ? sae.getVersion(true) : "";
	};

	this.getRomInfo = function() {
		return {
			name: ROM_KICKSLOP.name,
			version: ROM_KICKSLOP.version,
			sha256: ROM_KICKSLOP.sha256,
			size: ROM_KICKSLOP.size,
			license: ROM_KICKSLOP.license
		};
	};
}
