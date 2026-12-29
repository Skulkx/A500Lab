/*-------------------------------------------------------------------------
| SAE - Scripted Amiga Emulator
| https://github.com/naTmeg/ScriptedAmigaEmulator
|
| Copyright (C) 2012 Rupert Hausberger
|
| This program is free software; you can redistribute it and/or
| modify it under the terms of the GNU General Public License
| as published by the Free Software Foundation; either version 2
| of the License, or (at your option) any later version.
|
| This program is distributed in the hope that it will be useful,
| but WITHOUT ANY WARRANTY; without even the implied warranty of
| MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
| GNU General Public License for more details.
|
| Notes on the global-namespace
| -----------------------------
| Global object:
| function SAEO_<name>() {}
|
| Global error constant:
| const SAEE_<object_name>_<name>;
|
| Global constant:
| const SAEC_<object_name>_<name>;
|
| Global variable:
| var SAEV_<object_name>_<name>;
|
| Global function:
| function SAEF_<object_name>_<name>() {}
|
| Global reference (pointer) to another object:
| var SAER_<object_name>_<name>;
|
|
| Tags that may appear in comments (use full-word, case-sensitive text-search)
| --------------------------------
| OWN   Own code added.
| ATT   Attention, possible source of error or problem.
| FIX   Need to be fixed or implemented.
| OPT   Need or can be optimized.
| ORG   Original code, e.g. something required to be disabled.
| SECT  Code section.
-------------------------------------------------------------------------*/

const SAEC_Version = 0;
const SAEC_Revision = 9;
const SAEC_Patch = 20;

/*---------------------------------*/
/* errors */

function SAEO_Error(err, msg) {
	this.err = err;
	this.msg = msg;
}
SAEO_Error.prototype = new Error;

const SAEE_None = 0;

const SAEE_AlreadyRunning = 1;
const SAEE_NotRunning = 2;
const SAEE_NoTimer = 3;
const SAEE_NoMemory = 4;
const SAEE_Assert = 5;
const SAEE_Internal = 6;

const SAEE_Config_Invalid = 10;
const SAEE_Config_Compressed = 11;

const SAEE_CPU_Internal = 20;
const SAEE_CPU_Requires68020 = 21;
const SAEE_CPU_Requires680EC20 = 22;
const SAEE_CPU_Requires68030 = 23;
const SAEE_CPU_Requires68040 = 24;

const SAEE_Memory_NoKickstartRom = 30;
const SAEE_Memory_NoExtendedRom = 31;
const SAEE_Memory_RomSize = 32;
const SAEE_Memory_RomKey = 33;
const SAEE_Memory_RomDecode = 34;
const SAEE_Memory_RomChecksum = 35;
const SAEE_Memory_RomUnknown = 36;

const SAEE_Video_ElementNotFound = 40;
const SAEE_Video_RequiresCanvas = 41;
const SAEE_Video_RequiresWegGl = 42;
const SAEE_Video_ComphileShader = 43;
const SAEE_Video_LinkShader = 44;
const SAEE_Video_RequiresFullscreen = 45;

const SAEE_Audio_RequiresWebAudio = 50;

const SAEE_Input_GamepadNotReady = 60;

/*-----------------------------------------------------------------------*/
/* global references */

var SAER = null;

/*---------------------------------*/
/* global constants */

const SAEC_spcflag_STOP = 2;
const SAEC_spcflag_COPPER = 4;
const SAEC_spcflag_INT = 8;
const SAEC_spcflag_BRK = 16;
//const SAEC_spcflag_UAEINT = 32;
const SAEC_spcflag_TRACE = 64;
const SAEC_spcflag_DOTRACE = 128;
const SAEC_spcflag_DOINT = 256;
const SAEC_spcflag_BLTNASTY = 512;
//const SAEC_spcflag_EXEC = 1024;
//const SAEC_spcflag_ACTION_REPLAY = 2048;
//const SAEC_spcflag_TRAP = 4096; /* enforcer-hack */
const SAEC_spcflag_MODE_CHANGE = 8192;
const SAEC_spcflag_CHECK = 32768;

const SAEC_command_Quit = 1;
const SAEC_command_Reset = 2;
const SAEC_command_KeyboardReset = 3;
const SAEC_command_HardReset = 4;
const SAEC_command_Pause = 5;
const SAEC_command_Resume = 6;

/*---------------------------------*/

const SAEC_Info_Brower_ID_Unknown = 0;
const SAEC_Info_Brower_ID_Chrome = 1;
const SAEC_Info_Brower_ID_Safari = 2;
const SAEC_Info_Brower_ID_Opera = 3;
const SAEC_Info_Brower_ID_Firefox = 4;
const SAEC_Info_Brower_ID_InternetExplorer = 5;

const SAEC_info = (function() {
	var info = {
		browser: {
			id: SAEC_Info_Brower_ID_Unknown,
			name: "Unknown",
			plat: "Unknown",
			lang: "en"
		},
		memory: {
			maxSize: 0
		},
		audio: {
			webAudio: false
		},
		video: {
			canvas: false,
			webGL: false,
			pointerLock: false,
			requestFullScreen: false
		},
		input: {
			gamepad: false
		}
	};

	/* browser */
	if (navigator.userAgent.indexOf("Chrome") > -1) {
		info.browser.id = SAEC_Info_Brower_ID_Chrome;
		info.browser.name = "Google Chrome";
	}
	else if (navigator.userAgent.indexOf("Safari") > -1) {
		info.browser.id = SAEC_Info_Brower_ID_Safari;
		info.browser.name = "Apple Safari";
	}
	else if (navigator.userAgent.indexOf("Opera") > -1) {
		info.browser.id = SAEC_Info_Brower_ID_Opera;
		info.browser.name = "Opera";
	}
	else if (navigator.userAgent.indexOf("Firefox") > -1) {
		info.browser.id = SAEC_Info_Brower_ID_Firefox;
		info.browser.name = "Mozilla Firefox";
	}
	else if (navigator.userAgent.indexOf("MSIE") > -1) {
		info.browser.id = SAEC_Info_Brower_ID_InternetExplorer;
		info.browser.name = "Microsoft Internet Explorer";
	}
	info.browser.plat = navigator.platform;
	info.browser.lang = navigator.language;

	/* max memory */
	if (0) {
		var size = 1048576;
		while (true) {
			try {
				var data = new Uint8Array(size);
				data = null;
				info.memory.maxSize = size;
			} catch (e) {
				break;
			}
			size *= 2;
		}
	} else
		info.memory.maxSize = 1073741824; //1G

	/* audio */
	if (typeof window.webkitAudioContext != "undefined" || typeof window.AudioContext != "undefined" )
		info.audio.webAudio = true;
	/* disabled because audioContextDriver() does require user-initiation
	var audioContext = null;
	try {
		var audioContextDriver = window.AudioContext || window.webkitAudioContext;
		audioContext = new audioContextDriver();
		var audioProcessor = audioContext.createScriptProcessor(1024, 2, 2);

		info.audio.webAudio = true;

		if (audioContext.close) audioContext.close().then(function() {});
		audioContext = null;
	} catch (e) {
		if (audioContext) {
			if (audioContext.close) audioContext.close().then(function() {});
			audioContext = null;
		}
	}*/

	/* video */
	var canvas = document.createElement("canvas");
	if (canvas && canvas.getContext) {
		try {
			var ctx = canvas.getContext("2d");
			var imageData = ctx.createImageData(16, 16);
			info.video.canvas = true;

			try {
				const glParams = {
					alpha: false,
					depth: true,
					stencil: false,
					antialias: false,
					premultipliedAlpha: false,
					preserveDrawingBuffer: true,
					failIfMajorPerformanceCaveat: false
				};
				/* a canvas of its own: this one already has a 2d context, so "webgl" would always be null.
				   getContext returns null when WebGL is blocked or unavailable, it does not throw. */
				var glCanvas = document.createElement("canvas");
				ctx = glCanvas.getContext("webgl", glParams) || glCanvas.getContext("experimental-webgl", glParams);
				info.video.webGL = !!ctx;
				if (ctx && ctx.getExtension("WEBGL_lose_context"))
					ctx.getExtension("WEBGL_lose_context").loseContext(); /* browsers allow only a few live contexts */
			} catch(e) {}

			/* pointerLock API */
			if (canvas.webkitRequestPointerLock !== undefined ||
				canvas.mozRequestPointerLock !== undefined ||
				canvas.msRequestPointerLock !== undefined ||
				canvas.requestPointerLock !== undefined
			) info.video.pointerLock = true;

			/* fullScreen API: the standard one first, a browser without prefixes counted as none */
			if (canvas.requestFullscreen !== undefined ||
				canvas.webkitRequestFullscreen !== undefined ||
				canvas.mozRequestFullScreen !== undefined ||
				canvas.msRequestFullscreen !== undefined ||
				canvas.requestFullScreen !== undefined
			) info.video.requestFullScreen = true;
		} catch(e) {}
	}

	/* gamepad API */
	if (navigator.webkitGetGamepads !== undefined || navigator.getGamepads !== undefined)
		info.input.gamepad = true;

	return info;
})();

/*---------------------------------*/
/* global variables */

var SAEV_spcflags = 0;
var SAEV_command = 0;

/* A500 Lab, Patch P3: Haltepunkt-/Schritt-Hook der CPU-Schleifen (cpu.js).
   null = inaktiv (kein Aufruf, nur der Vergleich in der Schleife).
   Wird ausschliesslich von der Debug-Schnittstelle dieses Objekts gesetzt. */
var SAED_debug_break = null;

/* A500 Lab, Patch P4: ausstehende Snapshot-Anforderung. Die Aufnahme erfolgt
   ausschliesslich in m68k.js an einer Bildgrenze, nie mitten in einem Aufruf. */
var SAEV_snapshotRequest = null;

/*---------------------------------*/
/* global functions */

function SAEF_setSpcFlags(x) { SAEV_spcflags |= x; };
function SAEF_clrSpcFlags(x) { SAEV_spcflags &= ~x; };

/*---------------------------------*/

function SAEF_now() {
	return Math.floor(performance.now() * 1000); /* micro-seconds since page-load */
}
function SAEF_sleep(ms) {
	var start = performance.now();
	while ((performance.now() - start) < ms) {} /* pretty nasty */
}

/*---------------------------------*/
/* debug */

function SAEF_log() {
	if (SAEV_config.debug.level >= SAEC_Config_Debug_Level_Log && arguments.length) {
		var str = sprintf.apply(this, arguments);
		if (console.log) console.log(str);
	}
}
function SAEF_info() {
	if (SAEV_config.debug.level >= SAEC_Config_Debug_Level_Info && arguments.length) {
		var str = sprintf.apply(this, arguments);
		if (console.info) console.info(str);
	}
}
function SAEF_warn() {
	if (SAEV_config.debug.level >= SAEC_Config_Debug_Level_Warn && arguments.length) {
		var str = sprintf.apply(this, arguments);
		if (console.warn) console.warn(str);

	}
}
function SAEF_error() {
	if (SAEV_config.debug.level >= SAEC_Config_Debug_Level_Error && arguments.length) {
		var str = sprintf.apply(this, arguments);
		if (console.error) console.error(str);
	}
}
function SAEF_fatal() {
	var argumentsArray = Array.prototype.slice.call(arguments);
	var err = argumentsArray[0];
	var str = sprintf.apply(this, argumentsArray.slice(1));
	if (console.error) console.error(str);
	throw new SAEO_Error(err, str);
}

function SAEF_assert(cond) {
	if (!cond) {
		var err = SAEE_Assert;
		var str = "Assertion failed. This is a bug in SAE.";
		if (console.error) console.error(str);
		throw new SAEO_Error(err, str);
	}
}

/*---------------------------------*/

function ScriptedAmigaEmulator() {
	SAER = this;

	this.audio = new SAEO_Audio();
	this.autoconf = new SAEO_AutoConf();
	this.blitter = new SAEO_Blitter();
	this.cia = new SAEO_CIA();
	this.config = new SAEO_Configuration();
	this.copper = new SAEO_Copper();
	this.cpu = new SAEO_CPU();
	this.custom = new SAEO_Custom();
	this.devices = new SAEO_Devices();
	this.disk = new SAEO_Disk();
	this.dongle = new SAEO_Dongle();
	this.events = new SAEO_Events();
	this.expansion = new SAEO_Expansion();
	this.filesys = new SAEO_Filesys();
	this.gayle = new SAEO_Gayle();
	this.gui = new SAEO_GUI();
	this.hardfile = new SAEO_Hardfile();
	this.ide = new SAEO_IDE();
	this.input = new SAEO_Input();
	this.m68k = new SAEO_M68K();
	this.memory = new SAEO_Memory();
	this.parallel = new SAEO_Parallel();
	this.playfield = new SAEO_Playfield();
	this.roms = new SAEO_Roms();
	this.rtc = new SAEO_RTC();
	this.serial = new SAEO_Serial();
	this.video = new SAEO_Video();

	/*---------------------------------*/

	this.running = false;
	this.paused = false;

	/* Debugger-Zustand (Patch P3) */
	SAED_debug_break = null;
	var debugBreakpoints = [];
	var debugBpMap = Object.create(null);
	var debugStepLeft = null;      /* null = kein Einzelschritt; 0 = Ziel erreicht, 1 = eine Instruktion laeuft */
	var debugIgnorePc = null;      /* Haltepunkt am aktuellen PC einmal ueberspringen */
	var debugHaltReason = null;    /* null | "breakpoint" | "step" */
	var debugHaltAddr = null;
	var debugResuming = false;     /* true waehrend m68k_debugResume() (externer Resume darf Zustand nicht loeschen) */

	/*-----------------------------------------------------------------------*/

	this.dump = function () {
		this.m68k.dump();
		//this.memory.dump();
		//this.cia.dump();
	};

	/*-----------------------------------------------------------------------*/

	this.do_start_program = function() {
		if (SAEV_command >= 0)
			SAEV_command = SAEC_command_Reset;

		this.m68k.m68k_go(true);
	}

	this.do_leave_program = function() {
		//sampler_free();
		this.video.cleanup();
		this.input.cleanup();
		this.disk.cleanup();
		this.audio.cleanup();
		//dump_counts();
		this.serial.cleanup();
		/*#ifdef CDTV
		cdtv_free();
		cdtvcr_free();
		#endif
		#ifdef CD32
		akiko_free();
		cd32_fmv_free();
		#endif*/
		//this.gui.cleanup(); //empty
		//#ifdef AUTOCONFIG
		this.expansion.cleanup();
		//#endif
		//#ifdef FILESYS
		this.filesys.cleanup();
		//#endif
		this.gayle.cleanup();
		/*idecontroller_free();
		device_func_reset();
		#ifdef WITH_TOCCATA
		sndboard_free();
		#endif*/
		this.memory.cleanup();
		//free_shm();
		this.autoconf.cleanup();
	}

	this.start_program = function() {
		this.do_start_program();

		if (typeof SAEV_config.hook.event.started === "function")
			SAEV_config.hook.event.started();
	}

	this.leave_program = function() {
		this.dump();
		this.do_leave_program();

		if (typeof SAEV_config.hook.event.stopped === "function")
			SAEV_config.hook.event.stopped();
	}

	this.pause_program = function(p) {
		this.audio.pauseResume(p);
		this.events.pauseResume(p);

		if (typeof SAEV_config.hook.event.paused === "function")
			SAEV_config.hook.event.paused(p);

		/* Wird die Pause auf dem normalen Weg (SAEV_command = Resume) beendet,
		   einen eventuell noch offenen Debug-Schritt/Haltegrund verwerfen. */
		if (!p && !debugResuming)
			debugResetRunState();
	}

	/*---------------------------------*/
	/* API */

	this.getVersion = function(str) {
		if (str)
			return sprintf("%d.%d.%d", SAEC_Version, SAEC_Revision, SAEC_Patch);
		else
			return [SAEC_Version, SAEC_Revision, SAEC_Patch];
	}
	this.getInfo = function() {
		return SAEC_info;
	}
	this.getConfig = function() {
		return SAEV_config;
	}

	this.setDefaults = function() {
		return this.config.setDefaults();
	}
	this.setModel = function(model, config) {
		return this.config.setModel(model, config);
	}

	this.setMountInfoDefaults = function(num) {
		var ci = SAEV_config.mount.config[num].ci;
		this.filesys.uci_set_defaults(ci, false);
	}

	/* cfg.video.pauseInBackground: pause through the normal pause() while the page is
	 * hidden. Only a pause made here is undone on return, so a pause by the user stays. */
	var autoPaused = false, visibilityHooked = false;
	function onVisibilityChange() {
		if (!SAER.running)
			return;
		if (document.hidden) {
			if (SAEV_config.video.pauseInBackground && !SAER.paused && SAEV_command == 0) {
				SAEF_info("sae: page hidden, pausing");
				autoPaused = true;
				SAER.pause(true);
			}
		} else if (autoPaused) {
			SAEF_info("sae: page visible again, resuming");
			autoPaused = false;
			if (!SAER.paused && SAEV_command == SAEC_command_Pause)
				SAEV_command = 0; /* the pause was not taken yet: cancel it */
			else
				SAER.pause(false);
		}
	}

	this.start = async function() {
		if (SAER.running) {
			SAEF_warn("sae.start() emulation already running");
			return SAEE_AlreadyRunning;
		}
		autoPaused = false;
		if (!visibilityHooked && typeof document !== "undefined" && document.addEventListener) {
			document.addEventListener("visibilitychange", onVisibilityChange);
			visibilityHooked = true;
		}
		SAEF_info("sae.start() starting...");

		var err;
		if ((err = this.config.setup()) != SAEE_None)
			return err;
		if ((err = this.video.obtain()) != SAEE_None)
			return err;
		if ((err = this.audio.obtain()) != SAEE_None)
			return err;
		if ((err = this.input.setup()) != SAEE_None) //inputdevice_init();
			return err;
		if ((err = this.gui.setup()) != SAEE_None)
			return err;

		/*#ifdef PICASSO96
		picasso_reset();
		#endif*/

		//this.config.fixup_prefs(currprefs, true);
		//SAEV_config.audio.mode = 0; /* force sound settings change */

		this.memory.hardreset(2);
		if ((err = this.memory.reset(true)) == SAEE_None)
		{
			/*#ifdef AUTOCONFIG
			native2amiga_install();
			#endif*/
			this.custom.setup(); //OWN
			this.blitter.setup(); //OWN
			this.playfield.setup(); //custom_init();
			//this.serial.setup(); //empty
			this.disk.setup();

			this.events.reset_frame_rate_hack();
			if ((err = this.m68k.setup()) == SAEE_None) /* m68k_init() must come after reset_frame_rate_hack() */
			{
				//this.gui.update(); //empty
				if ((err = this.video.setup(true)) == SAEE_None)
				{
					if ((err = await this.audio.setup()) == SAEE_None)
					{
						this.start_program();
						SAEF_info("sae.start() ...done");
						return SAEE_None;
					}
					this.video.cleanup();
				}
			}
		}
		this.input.cleanup();
		SAEF_error("sae.start() ...error %d", err);
		return err;
	}

	this.stop = function() { //uae_quit()
		if (this.running) {
			SAEF_info("sae.stop()");
			if (SAEV_command != -SAEC_command_Quit)
				SAEV_command = -SAEC_command_Quit;

			return SAEE_None;
		} else {
			SAEF_warn("sae.stop() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.reset = function(hard, keyboard) { //uae_reset(hard, keyboard)
		if (typeof hard == "undefined") var hard = false;
		if (typeof keyboard == "undefined") var keyboard = false;
		if (this.running) {
			SAEF_info("sae.reset() hard %d, keyboard %d", hard?1:0, keyboard?1:0);
			if (SAEV_command == 0) {
				SAEV_command = -SAEC_command_Reset; /* soft */
				if (keyboard)
					SAEV_command = -SAEC_command_KeyboardReset;
				if (hard)
					SAEV_command = -SAEC_command_HardReset;
			}
			return SAEE_None;
		} else {
			SAEF_warn("sae.reset() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.pause = function(pause) {
		if (this.running) {
			if (!this.paused && pause) {
				SAEF_info("sae.pause() pausing emulation");
				SAEV_command = SAEC_command_Pause;
			}
			else if (this.paused && !pause) {
				SAEF_info("sae.pause() resuming emulation");
				SAEV_command = SAEC_command_Resume;
			}
			return SAEE_None;
		} else {
			SAEF_warn("sae.pause() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.mute = function(mute) {
		if (this.running) {
			this.audio.mute(mute);
			if (mute)
				SAEF_log("sae.mute() audio muted");
			else
				SAEF_log("sae.mute() playing audio");
			return SAEE_None;
		} else {
			SAEF_warn("sae.mute() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.screen = function(screen) {
		if (this.running) {
			if (SAEC_info.video.requestFullScreen) {
				this.video.screen(screen);
				if (screen)
					SAEF_log("sae.screen() screen-mode");
				else
					SAEF_log("sae.screen() window-mode");
				return SAEE_None;
			} else {
				SAEF_error("sae.screen() screen-api not supported");
				return SAEE_Video_RequiresFullscreen;
			}
		} else {
			SAEF_warn("sae.screen() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.insert = function(unit) {
		if (this.running) {
			var file = SAEV_config.floppy.drive[unit].file;
			this.disk.insert(unit, file);
			SAEF_info("sae.insert() unit %d inserted, name '%s', size %d, protected %d", unit, file.name, file.size, file.prot?1:0);
			return SAEE_None;
		} else {
			SAEF_warn("sae.insert() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.eject = function(unit) {
		if (this.running) {
			this.disk.eject(unit);
			SAEF_info("sae.eject() unit %d ejected", unit);
			return SAEE_None;
		} else {
			SAEF_warn("sae.eject() emulation not running");
			return SAEE_NotRunning;
		}
	};

	this.getRomInfo = function(ri, file) {
		return this.roms.examine(ri, file);
	};

	/* image of a floppy drive including all writes: { name, data, modified } or null */
	this.getDisk = function(unit) {
		return this.running ? this.disk.getData(unit) : null;
	};
	/* true if the disk in the drive was written to since it was inserted */
	this.isDiskModified = function(unit) {
		return this.running ? this.disk.isModified(unit) : false;
	};
	/* call after the image from getDisk() was saved */
	this.markDiskSaved = function(unit) {
		if (this.running)
			this.disk.clearModified(unit);
	};

	/*-----------------------------------------------------------------------*/
	/* Debugger-Schnittstelle (A500 Lab, Patch P3)
	   Zustand (Breakpoints, Schritt, Haltegrund) lebt hier; die CPU-Schleife in
	   cpu.js ruft debugBreakHook ueber SAED_debug_break auf, solange er aktiv ist. */

	function debugUpdateHook() {
		SAED_debug_break = (debugBreakpoints.length > 0 || debugStepLeft !== null) ? debugBreakHook : null;
	}

	function debugResetRunState() {
		debugStepLeft = null;
		debugIgnorePc = null;
		debugHaltReason = null;
		debugHaltAddr = null;
		debugUpdateHook();
	}

	function debugHalt(reason, pc) {
		debugHaltReason = reason;
		debugHaltAddr = pc >>> 0;
		SAEV_command = SAEC_command_Pause;
	}

	/* Wird vor jeder Instruktion aufgerufen (nur wenn SAED_debug_break gesetzt ist).
	   true = CPU-Schleife verlassen; der naechste Tick laeuft in den normalen
	   m68k_pause-Pfad (paused = true, pause_program(1), paused-Hook). */
	function debugBreakHook(pc) {
		pc = pc >>> 0;
		if (SAEV_command !== 0)
			return false;

		var ignored = false;
		if (debugIgnorePc !== null) {
			if (debugIgnorePc === pc)
				ignored = true;
			debugIgnorePc = null;
		}
		if (!ignored && debugBpMap[pc]) {
			debugHalt("breakpoint", pc);
			return true;
		}
		if (debugStepLeft !== null) {
			if (debugStepLeft === 0) {
				debugHalt("step", pc);
				return true;
			}
			debugStepLeft--;
		}
		return false;
	}

	function debugResumeNow() {
		debugResuming = true;
		try {
			return SAER.m68k.m68k_debugResume();
		} finally {
			debugResuming = false;
		}
	}

	/* Momentaufnahme der CPU-Register; null, wenn der Emulator nicht laeuft. */
	this.debugGetRegisters = function() {
		var r = SAER_CPU_regs;
		if (!SAER.running || !r)
			return null;
		var intmask = r.intmask & 7;
		var sr = ((r.t1 ? 1 : 0) << 15) | ((r.t0 ? 1 : 0) << 14) | ((r.s ? 1 : 0) << 13) |
			((r.m ? 1 : 0) << 12) | (intmask << 8) |
			((r.x ? 1 : 0) << 4) | ((r.n ? 1 : 0) << 3) | ((r.z ? 1 : 0) << 2) |
			((r.v ? 1 : 0) << 1) | (r.c ? 1 : 0);
		/* Wie cpu.dump(): der aktive Stackpointer steckt in a[7], nicht immer
		   in usp/isp (nach Reset ist z. B. isp noch 0, a[7] aber der Initial-SSP). */
		var usp = r.s ? (r.usp >>> 0) : (r.a[7] >>> 0);
		var isp = (r.s && !r.m) ? (r.a[7] >>> 0) : (r.isp >>> 0);
		var msp = (r.s && r.m) ? (r.a[7] >>> 0) : (r.msp >>> 0);
		return {
			d: Array.prototype.slice.call(r.d),
			a: Array.prototype.slice.call(r.a),
			pc: SAER_CPU_getPC() >>> 0,
			sr: sr >>> 0,
			flags: {
				t: !!r.t1, t0: !!r.t0, s: !!r.s, ipl: intmask,
				x: !!r.x, n: !!r.n, z: !!r.z, v: !!r.v, c: !!r.c
			},
			usp: usp,
			isp: isp,
			msp: msp,
			vbr: r.vbr >>> 0,
			irc: r.irc & 0xffff,
			opcode: r.opcode & 0xffff,
			stopped: !!(SAER.m68k && SAER.m68k.stopped),
			halted: (SAER.m68k && SAER.m68k.halted) || 0
		};
	};

	this.debugGetState = function() {
		return {
			running: !!SAER.running,
			paused: !!SAER.paused,
			haltReason: debugHaltReason,
			haltAddr: debugHaltAddr,
			breakpoints: debugBreakpoints.slice()
		};
	};

	this.debugIsHalted = function() {
		return !!(SAER.running && SAER.paused &&
			(debugHaltReason === "breakpoint" || debugHaltReason === "step"));
	};

	/* Seiteneffektfreies Lesen aus RAM/ROM; null, wenn der Bereich (teilweise)
	   nicht lesbar ist oder der Emulator nicht laeuft. */
	this.debugReadMemory = function(addr, len) {
		if (!SAER.running || !SAER.memory || typeof SAER.memory.debugRead !== "function")
			return null;
		return SAER.memory.debugRead(addr, len);
	};

	/* Schreiben nur in RAM und nur im Haltezustand. { ok, reason? } */
	this.debugWriteMemory = function(addr, bytes) {
		if (!SAER.running || !SAER.paused)
			return { ok: false, reason: "not_paused" };
		if (!SAER.memory || typeof SAER.memory.debugWrite !== "function")
			return { ok: false, reason: "internal" };
		return SAER.memory.debugWrite(addr, bytes);
	};

	/* Disassembliert ab addr. Nutzt die vorhandene Disassembler-Logik der
	   laufenden CPU-Instanz (deren Befehlstabellen fuer das aktive Modell, also
	   68000, aufgebaut sind). So wird weder ein zweites SAEO_CPU-Objekt noch
	   sae/disassembler.js benoetigt; dessen globale const-Deklarationen wuerden
	   ohnehin mit amiga.js kollidieren. */
	this.debugDisassemble = function(addr, count) {
		if (!SAER.running)
			return { ok: false, reason: "not_running", entries: [] };
		addr = addr >>> 0;
		count = count | 0;
		if (count <= 0) count = 10;
		if (count > 64) count = 64;
		var maxLen = count * 10; /* laengste 68000-Instruktion: 5 Woerter */
		var avail = maxLen;
		var bytes = SAER.memory.debugRead(addr, maxLen);
		if (bytes === null) {
			avail = 0;
			while (avail < maxLen) {
				if (SAER.memory.debugRead((addr + avail) >>> 0, 1) === null)
					break;
				avail++;
			}
			if (avail < 2)
				return { ok: false, reason: "unreadable", entries: [] };
			bytes = SAER.memory.debugRead(addr, avail);
		}
		var cpu = SAER.cpu;
		if (!cpu || typeof cpu.getConfig_da !== "function" || typeof cpu.disassemble !== "function")
			return { ok: false, reason: "internal", entries: [] };

		var code = "";
		var padded = avail + 10; /* genug Nullbytes fuer die letzte (evtl. abgeschnittene) Instruktion */
		for (var i = 0; i < padded; i++)
			code += String.fromCharCode(i < avail ? bytes[i] : 0);

		var cfg = cpu.getConfig_da();
		cfg.code = code;
		cfg.offset = 0;
		cfg.limit = Math.min(count, Math.max(1, Math.floor(avail / 2)));
		cfg.radix = 16;
		cfg.prefx = "$";
		cfg.width = 0;
		/* reloc=false: PC-relative Ziele erscheinen als Versatz(pc) statt als
		   absolute Adresse relativ zum Listing-Anfang (die Disassembler-Logik
		   rechnet mit einem 0-basierten Puffer). */
		cfg.reloc = false;

		var out;
		try {
			out = cpu.disassemble();
		} catch (e) {
			return { ok: false, reason: "internal", entries: [] };
		}
		var entries = [];
		for (i = 0; i < out.length; i++) {
			var rel = out[i][0] >>> 0;
			var allWords = out[i][1];
			var wordCount = out[i][2];
			if (wordCount <= 0 || rel + wordCount * 2 > avail)
				break;
			var ws = [];
			for (var j = 0; j < wordCount; j++)
				ws.push(allWords[j] & 0xffff);
			entries.push({ addr: (addr + rel) >>> 0, words: ws, text: out[i][3], size: wordCount * 2 });
		}
		if (!entries.length)
			return { ok: false, reason: "unreadable", entries: [] };
		return { ok: true, entries: entries, truncated: entries.length < count };
	};

	/* Breakpoints uebernehmen (Adressen werden als 32-Bit-Werte normalisiert). */
	this.debugSetBreakpoints = function(addrs) {
		debugBreakpoints = [];
		debugBpMap = Object.create(null);
		if (addrs && addrs.length) {
			for (var i = 0; i < addrs.length; i++) {
				var a = Number(addrs[i]) >>> 0;
				if (!debugBpMap[a]) {
					debugBpMap[a] = true;
					debugBreakpoints.push(a);
				}
			}
		}
		debugBreakpoints.sort(function(x, y) { return x - y; });
		debugUpdateHook();
		return debugBreakpoints.slice();
	};

	/* Einen Befehl ausfuehren, dann wieder anhalten. Nur im Haltezustand. */
	this.debugStep = function() {
		if (!SAER.running || !SAER.paused)
			return false;
		debugIgnorePc = SAER_CPU_getPC() >>> 0;
		debugStepLeft = 1;
		debugHaltReason = null;
		debugHaltAddr = null;
		debugUpdateHook();
		return debugResumeNow();
	};

	/* Laufen lassen; ein Haltepunkt am aktuellen PC wird einmal uebersprungen. */
	this.debugContinue = function() {
		if (!SAER.running || !SAER.paused)
			return false;
		if (debugHaltReason === "breakpoint" || debugHaltReason === "step")
			debugIgnorePc = SAER_CPU_getPC() >>> 0;
		else
			debugIgnorePc = null;
		debugStepLeft = null;
		debugHaltReason = null;
		debugHaltAddr = null;
		debugUpdateHook();
		return debugResumeNow();
	};

	this.getDiskInfo = function(di, unit) {
		return this.disk.examine(di, unit);
	};

	this.createDisk = function(unit, name, mode, type, label, ffs, bootable) {
		if (!this.disk.create(unit, name, mode, type, label, ffs, bootable))
			return SAEE_NoMemory;
		return SAEE_None;
	};

	this.keyPress = function(e, down) {
		this.input.keyPress(e, down);
		return SAEE_None;
	};

	/*---------------------------------*/
	/* A500 Lab, Patch P4: vollstaendiger Maschinenzustand fuer Snapshots.
	   Die Aufnahme laeuft nur zwischen zwei Bildern (m68k_cycle), wenn kein
	   Diskettenzugriff und kein nicht abbildbares Ereignis aussteht. */

	this.isSnapshotCapturing = function() {
		return SAER.running && !SAER.paused && SAEV_command === 0 &&
			SAEV_snapshotRequest === null && !(SAEV_spcflags & (SAEC_spcflag_BRK | SAEC_spcflag_MODE_CHANGE));
	};
	this.canRequestSnapshot = function() {
		return SAER.running && !SAER.paused && SAEV_command === 0 && SAEV_snapshotRequest === null;
	};
	this.canCaptureSnapshot = function() {
		return SAER.running && !SAER.paused && SAEV_command === 0 &&
			this.disk.isSnapshotIdle() && this.events.isSnapshotEventIdle();
	};
	this.requestSnapshot = function(callback) {
		if (!SAER.running || SAER.paused || SAEV_command !== 0) {
			setTimeout(function() { callback(new Error("Der Emulator laeuft nicht.")); }, 0);
			return;
		}
		SAEV_snapshotRequest = callback;
	};
	this.cancelSnapshot = function() {
		SAEV_snapshotRequest = null;
	};
	this.takeSnapshotState = function() {
		return {
			format: 1,
			profile: "a500-pal-68000-ocs-512k-512k",
			spcflags: SAEV_spcflags,
			m68k: this.m68k.getSnapshotState(),
			cpu: this.cpu.getSnapshotState(),
			memory: this.memory.getSnapshotState(),
			custom: this.custom.getSnapshotState(),
			copper: this.copper.getSnapshotState(),
			blitter: this.blitter.getSnapshotState(),
			events: this.events.getSnapshotState(),
			playfield: this.playfield.getSnapshotState(),
			cia: this.cia.getSnapshotState(),
			audio: this.audio.getSnapshotState(),
			disk: this.disk.getSnapshotState(),
			input: this.input.getSnapshotState(),
			serial: this.serial.getSnapshotState(),
			rtc: this.rtc.getSnapshotState()
		};
	};
	this.applySnapshotState = function(st) {
		if (!st || st.format !== 1 || st.profile !== "a500-pal-68000-ocs-512k-512k")
			throw new Error("Der Snapshot passt nicht zu dieser A500-Konfiguration.");
		/* Reihenfolge: erst Zeitbasis und Speicher (Overlay kann PC normalisieren),
		   dann Peripherie, zuletzt CPU-Register und CPU-Flags. */
		this.events.setSnapshotState(st.events);
		this.memory.setSnapshotState(st.memory);
		this.custom.setSnapshotState(st.custom);
		this.copper.setSnapshotState(st.copper);
		this.blitter.setSnapshotState(st.blitter);
		this.playfield.setSnapshotState(st.playfield);
		this.audio.setSnapshotState(st.audio);
		this.cia.setSnapshotState(st.cia);
		this.rtc.setSnapshotState(st.rtc);
		this.input.setSnapshotState(st.input);
		this.serial.setSnapshotState(st.serial);
		this.disk.setSnapshotState(st.disk);
		this.m68k.setSnapshotState(st.m68k);
		this.cpu.setSnapshotState(st.cpu);
		SAEV_spcflags = st.spcflags | 0;
		/* Der bereits geplante erste m68k_cycle-Tick findet die Pause vor und
		   fuehrt keine einzige Instruktion aus. */
		SAEV_command = SAEC_command_Pause;
		SAEV_snapshotRequest = null;
	};
	this.getSnapshotStateSize = function(st) {
		return (st && st.memory) ? (st.memory.chipSize + (st.memory.bogo ? st.memory.bogoSize : 0)) : 0;
	};

	/*---------------------------------*/

	SAEF_info("SAE %d.%d.%d", SAEC_Version, SAEC_Revision, SAEC_Patch);
}
