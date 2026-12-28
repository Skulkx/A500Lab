/*-------------------------------------------------------------------------
| A500 Lab - Monitorbereich (Statusanzeigen, Overlays, CRT-Effekte, Vollbild)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Vollbild: Der Vollbildmodus wird ueber die Fullscreen-API auf die
| Bildschirmflaeche (#crt-bezel, enthaelt Canvas + Overlays + CRT-Ebenen)
| angefordert - nicht auf den Canvas allein. So bleiben Scanlines, Vignette,
| Leuchtkraft und Flimmern auch im Vollbild sichtbar.
-------------------------------------------------------------------------*/

var A500Monitor = (function() {
	"use strict";

	var appRef = null;
	var els = {};
	var last = { power: false, fps: null, cpu: null, driveLed: [0, 0] };
	var lastFullscreen = false;

	function init(app) {
		appRef = app || null;
		els.crt = document.getElementById("crt");
		els.bezel = document.getElementById("crt-bezel");
		els.wrap = document.getElementById("screen-wrap");
		els.idle = document.getElementById("screen-idle");
		els.pause = document.getElementById("screen-pause");
		els.power = document.getElementById("led-power");
		els.df = [document.getElementById("led-df0"), document.getElementById("led-df1")];
		els.fps = document.getElementById("fps-readout");
		els.cpu = document.getElementById("cpu-readout");
		els.fx = {
			scanlines: document.getElementById("fx-scanlines"),
			glow: document.getElementById("fx-glow"),
			vignette: document.getElementById("fx-vignette"),
			flicker: document.getElementById("fx-flicker")
		};
		document.addEventListener("fullscreenchange", onFullscreenChange);
		document.addEventListener("webkitfullscreenchange", onFullscreenChange);
	}

	/* CRT-Effekte: reine CSS-Ebenen ueber dem Canvas, einzeln abschaltbar.
	   crt = { enabled, scanlines, glow, vignette, flicker } */
	function applyCrt(crt) {
		crt = crt || {};
		var on = crt.enabled !== false;
		if (els.crt)
			els.crt.classList.toggle("fx-glow-on", on && crt.glow !== false);
		if (!els.fx) return;
		for (var k in els.fx) {
			if (Object.prototype.hasOwnProperty.call(els.fx, k) && els.fx[k])
				els.fx[k].hidden = !(on && crt[k] !== false);
		}
	}

	/*--------------------------------------------------------------- Vollbild */

	function fullscreenElement() {
		return document.fullscreenElement || document.webkitFullscreenElement || null;
	}

	function isFullscreen() {
		return !!els.bezel && fullscreenElement() === els.bezel;
	}

	function onFullscreenChange() {
		var active = isFullscreen();
		if (active === lastFullscreen) return;
		lastFullscreen = active;
		if (appRef) {
			appRef.state.fullscreen = active;
			appRef.log(active ? "Vollbild ein (mit CRT-Effekten)" : "Vollbild aus", "info");
			if (appRef.refreshUI) appRef.refreshUI();
		}
	}

	function enterFullscreen() {
		var el = els.bezel;
		if (!el) return Promise.reject(new Error("Bildschirmfläche nicht gefunden."));
		var req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen;
		if (!req) return Promise.reject(new Error("Dieser Browser unterstützt das Vollbild nicht."));
		try {
			return Promise.resolve(req.call(el));
		} catch (e) {
			return Promise.reject(e);
		}
	}

	function exitFullscreen() {
		if (!fullscreenElement()) return Promise.resolve();
		var ex = document.exitFullscreen || document.webkitExitFullscreen || document.mozCancelFullScreen || document.msExitFullscreen;
		if (!ex) return Promise.resolve();
		try {
			return Promise.resolve(ex.call(document));
		} catch (e) {
			return Promise.reject(e);
		}
	}

	/*--------------------------------------------------------------- Anzeigen */

	function setRunning(running) {
		if (els.idle) els.idle.hidden = !!running;
		if (!running) setPaused(false);
	}

	function setPaused(paused) {
		if (els.pause) els.pause.hidden = !paused;
	}

	function setPower(on) {
		last.power = !!on;
		if (els.power) els.power.classList.toggle("on", !!on);
	}

	/* rw: 0 = aus, 1 = Lesen (gruen), 2 = Schreiben (rot) */
	function setDriveLed(unit, rw) {
		if (unit < 0 || unit > 1) return;
		last.driveLed[unit] = rw;
		var el = els.df[unit];
		if (!el) return;
		el.classList.toggle("read", rw === 1);
		el.classList.toggle("write", rw === 2);
	}

	function setFps(fps, paused) {
		last.fps = { fps: fps, paused: !!paused };
		if (els.fps) els.fps.textContent = paused ? "0,0" : Number(fps).toFixed(1).replace(".", ",");
	}

	function setCpu(usage, paused) {
		last.cpu = { usage: usage, paused: !!paused };
		if (els.cpu) els.cpu.textContent = paused ? "0 %" : Math.round(usage) + " %";
	}

	function reset() {
		setPower(false);
		setDriveLed(0, 0);
		setDriveLed(1, 0);
		last.fps = null;
		last.cpu = null;
		if (els.fps) els.fps.textContent = "–";
		if (els.cpu) els.cpu.textContent = "–";
		setPaused(false);
	}

	return {
		init: init,
		applyCrt: applyCrt,
		isFullscreen: isFullscreen,
		enterFullscreen: enterFullscreen,
		exitFullscreen: exitFullscreen,
		setRunning: setRunning,
		setPaused: setPaused,
		setPower: setPower,
		setDriveLed: setDriveLed,
		setFps: setFps,
		setCpu: setCpu,
		reset: reset,
		getLast: function() { return last; }
	};
})();
