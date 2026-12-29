/*-------------------------------------------------------------------------
| A500 Lab - Debugger-Reiter (Register, Disassembler, Hex-Viewer, Breakpoints)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Anbindung ausschliesslich ueber app.emu (js/emulator.js); die SAE-Interna
| bleiben hinter der Debug-Schnittstelle aus sae/amiga.js (Patch P3).
| Breakpoints gelten nur fuer die Seitensitzung und werden bei jedem
| Emulatorstart erneut an SAE uebergeben.
-------------------------------------------------------------------------*/

var A500Debugger = (function() {
	"use strict";

	var REG_COUNT = 8;
	var MEM_PAGE = 128;      /* 8 Zeilen x 16 Bytes */
	var DIS_COUNT = 10;      /* Instruktionen ab PC / ab Adresse */
	var POLL_MS = 250;

	var app = null;
	var els = {};
	var pollTimer = null;

	var breakpoints = [];    /* sortierte uint32-Adressen, nur Seitensitzung */
	var disasmAddr = null;   /* null = PC folgen, sonst feste Adresse */
	var memAddr = 0;         /* Anfang der angezeigten 128-Byte-Seite (128-aligned) */
	var lastRegs = null;
	var lastPhase = null;
	var bpNoteTimer = null;

	function $(id) { return document.getElementById(id); }

	/*---------------------------------------------------------------*/
	/* Hilfsfunktionen */

	function emu() { return (app && app.emu) ? app.emu : null; }

	function phase() { return (app && app.state) ? app.state.phase : "stopped"; }

	function hex(n, digits) {
		var s = (n >>> 0).toString(16).toUpperCase();
		while (s.length < digits) s = "0" + s;
		return s.length > digits ? s.slice(s.length - digits) : s;
	}

	function hex8(n) { return hex(n, 8); }
	function hex4(n) { return hex(n, 4); }
	function hex2(n) { return hex(n, 2); }

	/* "$00FC1234", "0xfc1234", "00FC1234" oder "FC1234" -> uint32, sonst null */
	function parseAddress(str) {
		var s = String(str == null ? "" : str).trim();
		if (s.charAt(0) === "$") s = s.slice(1);
		else if (/^0x/i.test(s)) s = s.slice(2);
		if (!/^[0-9a-fA-F]{1,8}$/.test(s)) return null;
		return parseInt(s, 16) >>> 0;
	}

	/* Beliebige Folge von Hex-Bytes: "11 22 AB", "11,22,ab" oder "1122AB" */
	function parseHexBytes(str) {
		var compact = String(str == null ? "" : str).replace(/[\s,]+/g, "");
		if (!compact.length) return { error: "Keine Bytes angegeben." };
		if (!/^[0-9a-fA-F]+$/.test(compact)) return { error: "Ungültige Hex-Bytes (nur 0–9, A–F)." };
		if (compact.length % 2 !== 0) return { error: "Hex-Bytes brauchen eine gerade Anzahl Ziffern." };
		if (compact.length > 2048) return { error: "Zu viele Bytes (höchstens 1024)." };
		var out = [];
		for (var i = 0; i < compact.length; i += 2)
			out.push(parseInt(compact.substr(i, 2), 16));
		return { bytes: out };
	}

	function escapeHtml(s) {
		return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
	}

	function alignPage(addr) {
		return ((addr >>> 0) & 0xFFFFFF80) >>> 0;
	}

	/*---------------------------------------------------------------*/
	/* Breakpoints (nur Seitensitzung; bleiben ueber Neustarts erhalten) */

	function setBpNote(text, isError) {
		if (!els.bpNote) return;
		els.bpNote.textContent = text || "";
		els.bpNote.classList.toggle("is-error", !!isError);
		if (bpNoteTimer) { clearTimeout(bpNoteTimer); bpNoteTimer = null; }
		if (text && !isError) {
			bpNoteTimer = setTimeout(function() {
				bpNoteTimer = null;
				if (els.bpNote) els.bpNote.textContent = "";
			}, 2500);
		}
	}

	function syncBreakpoints() {
		var e = emu();
		if (e && e.isDebugSupported && e.isDebugSupported() && e.setDebugBreakpoints)
			e.setDebugBreakpoints(breakpoints.slice());
	}

	function renderBreakpoints() {
		if (!els.bpList) return;
		if (!breakpoints.length) {
			els.bpList.innerHTML = '<li class="dbg-bp-empty">Keine Breakpoints gesetzt.</li>';
		} else {
			var html = "";
			for (var i = 0; i < breakpoints.length; i++) {
				var a = breakpoints[i];
				html += '<li class="dbg-bp-item" data-addr="' + hex8(a) + '">' +
					'<span class="dbg-bp-addr">$' + hex8(a) + '</span>' +
					'<button type="button" class="dbg-bp-remove" data-bp="' + hex8(a) + '" title="Breakpoint entfernen" aria-label="Breakpoint bei $' + hex8(a) + ' entfernen">×</button>' +
					'</li>';
			}
			els.bpList.innerHTML = html;
		}
		if (els.bpCount) {
			els.bpCount.textContent = breakpoints.length === 1 ? "1 Breakpoint" : breakpoints.length + " Breakpoints";
		}
	}

	function addBreakpointsFromInput() {
		if (!els.bpInput) return;
		var raw = String(els.bpInput.value || "").trim();
		if (!raw) {
			setBpNote("Bitte eine Adresse eingeben (z. B. $00FC1234).", true);
			return;
		}
		var tokens = raw.split(/[\s,;]+/);
		var added = 0, bad = null;
		for (var i = 0; i < tokens.length; i++) {
			if (!tokens[i]) continue;
			var a = parseAddress(tokens[i]);
			if (a === null) { bad = tokens[i]; continue; }
			if (breakpoints.indexOf(a) === -1) {
				breakpoints.push(a);
				added++;
			}
		}
		if (added) breakpoints.sort(function(x, y) { return x - y; });
		renderBreakpoints();
		syncBreakpoints();
		if (bad !== null) {
			setBpNote("Ungültige Adresse: " + bad, true);
		} else {
			els.bpInput.value = "";
			setBpNote(added ? added + (added === 1 ? " Breakpoint gesetzt." : " Breakpoints gesetzt.") : "Bereits gesetzt.", false);
		}
		refresh();
	}

	function removeBreakpoint(addr) {
		var idx = breakpoints.indexOf(addr);
		if (idx === -1) return;
		breakpoints.splice(idx, 1);
		renderBreakpoints();
		syncBreakpoints();
		refresh();
	}

	/*---------------------------------------------------------------*/
	/* Darstellung: Zustand und Steuerung */

	function statusText(st, regs) {
		var ph = phase();
		if (ph === "running") return "läuft";
		if (ph !== "paused") return "gestoppt";
		if (st && st.haltReason === "breakpoint")
			return "angehalten (Breakpoint bei $" + hex8(st.haltAddr) + ")";
		if (st && st.haltReason === "step")
			return "angehalten (Schritt)";
		return "angehalten (Pause)";
	}

	function setStatus(text, state) {
		if (!els.status) return;
		els.status.textContent = text;
		els.status.setAttribute("data-state", state || "stopped");
	}

	function showHint(text) {
		if (!els.hint) return;
		els.hint.textContent = text || "";
		els.hint.hidden = !text;
	}

	function disableActionControls(disabled) {
		var buttons = [els.pause, els.step, els.continueBtn, els.disShow, els.disPc, els.memShow, els.memPrev, els.memNext, els.writeBtn];
		for (var i = 0; i < buttons.length; i++)
			if (buttons[i]) buttons[i].disabled = disabled;
		var fields = ["disAddr", "memAddr", "writeAddr", "writeBytes"];
		for (var j = 0; j < fields.length; j++)
			if (els[fields[j]]) els[fields[j]].disabled = disabled;
	}

	function clearPanelViews() {
		lastRegs = null;
		for (var i = 0; i < REG_COUNT; i++) {
			if (els["d" + i]) els["d" + i].textContent = "–";
			if (els["a" + i]) els["a" + i].textContent = "–";
		}
		if (els.pc) els.pc.textContent = "–";
		if (els.sr) els.sr.textContent = "–";
		if (els.usp) els.usp.textContent = "–";
		if (els.isp) els.isp.textContent = "–";
		if (els.irc) els.irc.textContent = "–";
		if (els.opcode) els.opcode.textContent = "–";
		if (els.stopped) els.stopped.textContent = "–";
		var flags = ["t", "s", "x", "n", "z", "v", "c"];
		for (var f = 0; f < flags.length; f++) {
			var el = els["flag_" + flags[f]];
			if (el) {
				el.classList.remove("is-on");
				el.setAttribute("data-on", "0");
			}
		}
		if (els.flag_ipl) {
			els.flag_ipl.textContent = "IPL 0";
			els.flag_ipl.classList.remove("is-on");
			els.flag_ipl.setAttribute("data-on", "0");
		}
		if (els.disasm) els.disasm.innerHTML = "";
		if (els.disNote) els.disNote.textContent = "";
		if (els.mem) els.mem.innerHTML = "";
		if (els.memNote) els.memNote.textContent = "";
		if (els.writeMsg) {
			els.writeMsg.textContent = "";
			els.writeMsg.classList.remove("is-ok", "is-err");
		}
		if (els.pause) els.pause.textContent = "Pause";
	}

	function renderStopped(ph) {
		setStatus("gestoppt", "stopped");
		showHint(ph === "starting" ? "Der Emulator startet …" :
			ph === "stopping" ? "Der Emulator stoppt …" :
			ph === "error" ? "Der Emulator ist im Fehlerzustand. Nach einem Neustart stehen die Debug-Daten wieder bereit." :
			"Der Emulator ist ausgeschaltet. Starte ihn, um Register, Disassembler und Speicher zu sehen. Breakpoints kannst du schon jetzt setzen.");
		disableActionControls(true);
		clearPanelViews();
		lastPhase = ph;
	}

	function renderUnsupported() {
		setStatus("nicht verfügbar", "stopped");
		showHint("Der Debugger wird von diesem Emulator-Stand nicht unterstützt.");
		disableActionControls(true);
		if (els.bpInput) els.bpInput.disabled = true;
		if (els.bpAdd) els.bpAdd.disabled = true;
		clearPanelViews();
	}

	/*---------------------------------------------------------------*/
	/* Darstellung: Register */

	function renderRegisters(regs) {
		lastRegs = regs;
		for (var i = 0; i < REG_COUNT; i++) {
			if (els["d" + i]) els["d" + i].textContent = hex8(regs.d[i]);
			if (els["a" + i]) els["a" + i].textContent = hex8(regs.a[i]);
		}
		if (els.pc) els.pc.textContent = hex8(regs.pc);
		if (els.sr) els.sr.textContent = hex4(regs.sr);
		if (els.usp) els.usp.textContent = hex8(regs.usp);
		if (els.isp) els.isp.textContent = hex8(regs.isp);
		if (els.irc) els.irc.textContent = hex4(regs.irc);
		if (els.opcode) els.opcode.textContent = hex4(regs.opcode);
		if (els.stopped) els.stopped.textContent = regs.stopped ? "ja" : "nein";

		var f = regs.flags;
		var flags = ["t", "s", "x", "n", "z", "v", "c"];
		for (var k = 0; k < flags.length; k++) {
			var el = els["flag_" + flags[k]];
			if (!el) continue;
			var on = !!f[flags[k]];
			el.classList.toggle("is-on", on);
			el.setAttribute("data-on", on ? "1" : "0");
		}
		if (els.flag_ipl) {
			els.flag_ipl.textContent = "IPL " + f.ipl;
			els.flag_ipl.classList.toggle("is-on", f.ipl > 0);
			els.flag_ipl.setAttribute("data-on", f.ipl > 0 ? "1" : "0");
		}
	}

	/*---------------------------------------------------------------*/
	/* Darstellung: Disassembler */

	function renderDisasm(regs) {
		var e = emu();
		if (!e || !els.disasm) return;
		var following = (disasmAddr === null);
		var base = following ? regs.pc : disasmAddr;
		if (following && els.disAddr && document.activeElement !== els.disAddr)
			els.disAddr.value = hex8(base);

		var res = e.disassemble(base, DIS_COUNT);
		if (!res || !res.ok) {
			els.disasm.innerHTML = "";
			if (els.disNote) els.disNote.textContent = (res && res.reason === "not_running") ? "" : "Bereich nicht lesbar (I/O oder nicht belegt).";
			return;
		}
		var html = "";
		for (var i = 0; i < res.entries.length; i++) {
			var en = res.entries[i];
			var words = "";
			for (var w = 0; w < en.words.length; w++) {
				if (w) words += " ";
				words += hex4(en.words[w]);
			}
			var isPc = (en.addr === regs.pc);
			html += '<div class="dbg-dis-row' + (isPc ? " is-pc" : "") + '" data-addr="' + hex8(en.addr) + '">' +
				'<span class="dbg-dis-addr">' + hex8(en.addr) + '</span>' +
				'<span class="dbg-dis-words">' + words + '</span>' +
				'<span class="dbg-dis-text">' + escapeHtml(en.text) + '</span>' +
				'</div>';
		}
		els.disasm.innerHTML = html;
		if (els.disNote) {
			els.disNote.textContent = res.truncated ? "Ende des lesbaren Bereichs erreicht." :
				(following ? "" : "Feste Adresse – „Ab PC“ folgt wieder dem Programmzähler.");
		}
	}

	/*---------------------------------------------------------------*/
	/* Darstellung: Speicher (Hex-Viewer) */

	function renderMemory() {
		var e = emu();
		if (!e || !els.mem) return;
		if (els.memAddr && document.activeElement !== els.memAddr)
			els.memAddr.value = hex8(memAddr);

		var html = "";
		var anyUnreadable = false;
		for (var r = 0; r < 8; r++) {
			var rowAddr = (memAddr + r * 16) >>> 0;
			var bytes = e.readMemory(rowAddr, 16);
			if (!bytes) {
				anyUnreadable = true;
				html += '<div class="dbg-mem-row is-unreadable" data-addr="' + hex8(rowAddr) + '">' +
					'<span class="dbg-mem-addr">' + hex8(rowAddr) + '</span>' +
					'<span class="dbg-mem-hex">nicht lesbar (I/O oder nicht belegt)</span>' +
					'<span class="dbg-mem-ascii"></span>' +
					'</div>';
				continue;
			}
			var hexText = "", ascii = "";
			for (var i = 0; i < 16; i++) {
				if (i) hexText += " ";
				hexText += hex2(bytes[i]);
				var c = bytes[i];
				ascii += (c >= 0x20 && c <= 0x7e) ? escapeHtml(String.fromCharCode(c)) : ".";
			}
			html += '<div class="dbg-mem-row" data-addr="' + hex8(rowAddr) + '">' +
				'<span class="dbg-mem-addr">' + hex8(rowAddr) + '</span>' +
				'<span class="dbg-mem-hex">' + hexText + '</span>' +
				'<span class="dbg-mem-ascii">' + ascii + '</span>' +
				'</div>';
		}
		els.mem.innerHTML = html;
		if (els.memNote)
			els.memNote.textContent = anyUnreadable ? "Nicht lesbare Bereiche werden nicht gelesen (keine I/O-Handler, kein Seiteneffekt)." : "";
	}

	/*---------------------------------------------------------------*/
	/* Darstellung: RAM-Schreiben */

	function clearWriteMsg() {
		if (!els.writeMsg) return;
		els.writeMsg.textContent = "";
		els.writeMsg.classList.remove("is-ok", "is-err");
	}

	function setWriteMsg(text, isError) {
		if (!els.writeMsg) return;
		els.writeMsg.textContent = text;
		els.writeMsg.classList.toggle("is-err", !!isError);
		els.writeMsg.classList.toggle("is-ok", !isError);
	}

	function doWrite() {
		var e = emu();
		if (!e) return;
		if (phase() !== "paused") {
			setWriteMsg("Schreiben ist nur im Haltezustand möglich (Pause, Breakpoint oder Schritt).", true);
			return;
		}
		var addr = parseAddress(els.writeAddr ? els.writeAddr.value : "");
		if (addr === null) {
			setWriteMsg("Ungültige Zieladresse (Hex, z. B. $00001000).", true);
			return;
		}
		var parsed = parseHexBytes(els.writeBytes ? els.writeBytes.value : "");
		if (parsed.error) {
			setWriteMsg(parsed.error, true);
			return;
		}
		var res = e.writeMemory(addr, parsed.bytes);
		if (!res) {
			setWriteMsg("Debugger wird nicht unterstützt.", true);
			return;
		}
		if (!res.ok) {
			var reason = res.reason;
			if (reason === "rom") setWriteMsg("Abgelehnt: ROM ist schreibgeschützt.", true);
			else if (reason === "io") setWriteMsg("Abgelehnt: I/O-Bereich ist schreibgeschützt.", true);
			else if (reason === "unmapped") setWriteMsg("Abgelehnt: Bereich ist kein RAM (nicht belegt).", true);
			else if (reason === "not_paused") setWriteMsg("Schreiben ist nur im Haltezustand möglich.", true);
			else setWriteMsg("Schreiben fehlgeschlagen (" + reason + ").", true);
			return;
		}
		setWriteMsg(parsed.bytes.length + (parsed.bytes.length === 1 ? " Byte geschrieben." : " Bytes geschrieben."), false);
		memAddr = alignPage(addr);
		refresh();
	}

	/*---------------------------------------------------------------*/
	/* Aktionen */

	function onPauseClick() {
		var e = emu();
		if (!e || !app) return;
		var ph = phase();
		if (ph === "running") {
			app.togglePause();
		} else if (ph === "paused") {
			if (e.isDebugHalted && e.isDebugHalted() && e.debugContinue())
				return; /* paused-Hook aktualisiert die Anzeige */
			app.togglePause();
		}
	}

	function onStepClick() {
		var e = emu();
		if (!e || phase() !== "paused") return;
		clearWriteMsg();
		e.debugStep();
		/* Die Anzeige aktualisiert der paused-Hook, sobald der Haltepunkt der
		   Schritt-Ausführung den Emulator wieder angehalten hat. */
	}

	function onContinueClick() {
		var e = emu();
		if (!e || phase() !== "paused") return;
		clearWriteMsg();
		if (!e.debugContinue())
			app.togglePause();
	}

	function onShowDisasm() {
		var a = parseAddress(els.disAddr ? els.disAddr.value : "");
		if (a === null) {
			if (els.disNote) els.disNote.textContent = "Ungültige Adresse (Hex, z. B. $00FC1234).";
			return;
		}
		disasmAddr = a;
		refresh();
	}

	function onShowPc() {
		disasmAddr = null;
		if (els.disAddr) els.disAddr.value = "";
		refresh();
	}

	function onShowMem() {
		var a = parseAddress(els.memAddr ? els.memAddr.value : "");
		if (a === null) {
			if (els.memNote) els.memNote.textContent = "Ungültige Adresse (Hex, z. B. $00001000).";
			return;
		}
		memAddr = alignPage(a);
		if (els.memAddr) els.memAddr.value = hex8(memAddr);
		renderMemory();
	}

	function onMemStep(delta) {
		memAddr = alignPage((memAddr + delta) >>> 0);
		if (els.memAddr) els.memAddr.value = hex8(memAddr);
		renderMemory();
	}

	function onRegsClick(ev) {
		var t = ev.target;
		while (t && t !== els.regs && !(t.getAttribute && t.getAttribute("data-reg"))) t = t.parentNode;
		if (!t || t === els.regs || !lastRegs) return;
		var reg = t.getAttribute("data-reg");
		var ph = phase();
		if (ph !== "running" && ph !== "paused") return;
		if (reg === "pc") {
			disasmAddr = null;
			if (els.disAddr) els.disAddr.value = "";
			refresh();
			return;
		}
		var val = null;
		if (/^a[0-7]$/.test(reg)) val = lastRegs.a[parseInt(reg.charAt(1), 10)];
		else if (reg === "usp") val = lastRegs.usp;
		else if (reg === "isp") val = lastRegs.isp;
		if (val === null || val === undefined) return;
		memAddr = alignPage(val);
		if (els.memAddr) els.memAddr.value = hex8(memAddr);
		renderMemory();
		t.blur && t.blur();
	}

	/*---------------------------------------------------------------*/
	/* Aktualisierung */

	function refresh() {
		if (!app || !els.panel) return;
		var e = emu();
		var supported = !!(e && e.isDebugSupported && e.isDebugSupported());
		if (!supported) {
			renderUnsupported();
			return;
		}
		if (els.bpInput) els.bpInput.disabled = false;
		if (els.bpAdd) els.bpAdd.disabled = false;

		var ph = phase();
		if (ph !== "running" && ph !== "paused") {
			renderStopped(ph);
			return;
		}
		var regs = e.getDebugRegisters();
		var st = e.getDebugState ? e.getDebugState() : null;
		if (!regs) {
			renderStopped(ph);
			return;
		}
		var paused = (ph === "paused");

		if (lastPhase !== ph) clearWriteMsg();
		lastPhase = ph;

		setStatus(statusText(st, regs), ph);
		showHint("");

		if (els.pause) {
			els.pause.textContent = paused ? "Weiter" : "Pause";
			els.pause.disabled = false;
		}
		if (els.step) els.step.disabled = !paused;
		if (els.continueBtn) els.continueBtn.disabled = !paused;

		if (els.disAddr) els.disAddr.disabled = false;
		if (els.disShow) els.disShow.disabled = false;
		if (els.disPc) els.disPc.disabled = false;
		if (els.memAddr) els.memAddr.disabled = false;
		if (els.memShow) els.memShow.disabled = false;
		if (els.memPrev) els.memPrev.disabled = false;
		if (els.memNext) els.memNext.disabled = false;
		if (els.writeAddr) els.writeAddr.disabled = false;
		if (els.writeBytes) els.writeBytes.disabled = false;
		if (els.writeBtn) els.writeBtn.disabled = !paused;
		if (els.writeHint) {
			els.writeHint.textContent = paused ? "" : "Nur im Haltezustand (Pause, Breakpoint oder Schritt) möglich.";
		}
		if (!paused) clearWriteMsg();

		renderRegisters(regs);
		renderDisasm(regs);
		renderMemory();
	}

	/* Wird von app.start() nach emu.configure() und vor emu.start() aufgerufen:
	   Breakpoints auch nach einem Emulator-Neustart wieder an SAE uebergeben. */
	function onBeforeStart() {
		syncBreakpoints();
	}

	/*---------------------------------------------------------------*/
	/* Initialisierung */

	function init(a) {
		app = a;
		els.panel = $("panel-debugger");
		els.hint = $("dbg-hint");
		els.status = $("dbg-status");
		els.pause = $("dbg-pause");
		els.step = $("dbg-step");
		els.continueBtn = $("dbg-continue");

		els.bpInput = $("dbg-bp-input");
		els.bpAdd = $("dbg-bp-add");
		els.bpList = $("dbg-bp-list");
		els.bpNote = $("dbg-bp-note");
		els.bpCount = $("dbg-bp-count");

		els.regs = $("dbg-regs");
		for (var i = 0; i < REG_COUNT; i++) {
			els["d" + i] = $("dbg-d" + i);
			els["a" + i] = $("dbg-a" + i);
		}
		els.pc = $("dbg-pc");
		els.sr = $("dbg-sr");
		els.usp = $("dbg-usp");
		els.isp = $("dbg-isp");
		els.irc = $("dbg-irc");
		els.opcode = $("dbg-opcode");
		els.stopped = $("dbg-stopped");
		var flags = ["t", "s", "x", "n", "z", "v", "c", "ipl"];
		for (var f = 0; f < flags.length; f++)
			els["flag_" + flags[f]] = $("dbg-flag-" + flags[f]);

		els.disAddr = $("dbg-dis-addr");
		els.disShow = $("dbg-dis-show");
		els.disPc = $("dbg-dis-pc");
		els.disasm = $("dbg-disasm");
		els.disNote = $("dbg-dis-note");

		els.memAddr = $("dbg-mem-addr");
		els.memShow = $("dbg-mem-show");
		els.memPrev = $("dbg-mem-prev");
		els.memNext = $("dbg-mem-next");
		els.mem = $("dbg-mem");
		els.memNote = $("dbg-mem-note");

		els.writeAddr = $("dbg-write-addr");
		els.writeBytes = $("dbg-write-bytes");
		els.writeBtn = $("dbg-write-btn");
		els.writeMsg = $("dbg-write-msg");
		els.writeHint = $("dbg-write-hint");

		if (els.pause) els.pause.addEventListener("click", onPauseClick);
		if (els.step) els.step.addEventListener("click", onStepClick);
		if (els.continueBtn) els.continueBtn.addEventListener("click", onContinueClick);

		if (els.bpAdd) els.bpAdd.addEventListener("click", addBreakpointsFromInput);
		if (els.bpInput) els.bpInput.addEventListener("keydown", function(ev) {
			if (ev.key === "Enter") { ev.preventDefault(); addBreakpointsFromInput(); }
		});
		if (els.bpList) els.bpList.addEventListener("click", function(ev) {
			var t = ev.target;
			if (t && t.getAttribute && t.getAttribute("data-bp")) {
				var a = parseAddress(t.getAttribute("data-bp"));
				if (a !== null) removeBreakpoint(a);
			}
		});

		if (els.regs) els.regs.addEventListener("click", onRegsClick);

		if (els.disShow) els.disShow.addEventListener("click", onShowDisasm);
		if (els.disPc) els.disPc.addEventListener("click", onShowPc);
		if (els.disAddr) els.disAddr.addEventListener("keydown", function(ev) {
			if (ev.key === "Enter") { ev.preventDefault(); onShowDisasm(); }
		});

		if (els.memShow) els.memShow.addEventListener("click", onShowMem);
		if (els.memAddr) els.memAddr.addEventListener("keydown", function(ev) {
			if (ev.key === "Enter") { ev.preventDefault(); onShowMem(); }
		});
		if (els.memPrev) els.memPrev.addEventListener("click", function() { onMemStep(-MEM_PAGE); });
		if (els.memNext) els.memNext.addEventListener("click", function() { onMemStep(MEM_PAGE); });

		if (els.writeBtn) els.writeBtn.addEventListener("click", doWrite);

		if (els.memAddr) els.memAddr.value = hex8(memAddr);
		renderBreakpoints();
		refresh();

		/* Waehrend die Emulation laeuft, nur bei sichtbarem Reiter aktualisieren.
		   Im Haltezustand aktualisieren Ereignisse und Aktionen sofort. */
		if (pollTimer) clearInterval(pollTimer);
		pollTimer = setInterval(function() {
			if (!els.panel || els.panel.hidden) return;
			if (phase() === "running") refresh();
		}, POLL_MS);
	}

	return {
		init: init,
		refresh: refresh,
		onBeforeStart: onBeforeStart,
		getBreakpoints: function() { return breakpoints.slice(); }
	};
})();
