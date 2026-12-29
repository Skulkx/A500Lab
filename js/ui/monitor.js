/*-------------------------------------------------------------------------
| A500 Lab - Monitorbereich (Gehaeuse-Looks, Statusanzeigen, Overlays,
| CRT-Effekte, Vollbild)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Vollbild: Der Vollbildmodus wird ueber die Fullscreen-API auf dem
| aeusseren Rahmen (#crt) angefordert. Darin liegen Canvas, Overlays,
| CRT-Ebenen und das Gehaeuse. Je nach Einstellung zeigt der Vollbild-
| modus nur die Bildflaeche oder das vollstaendige gewaehlte Gehaeuse.
| Fuer Letzteres wird das Gehaeuse in fester Entwurfsbreite gelayoutet
| und proportional in den Viewport skaliert.
-------------------------------------------------------------------------*/

var A500Monitor = (function() {
	"use strict";

	var LOOK_LABELS = {
		standard: "Standard",
		beige: "Beige Klassiker",
		anthracite: "Anthrazit",
		grey: "Hellgrau"
	};
	var FS_MARGIN = 0.97; /* kleiner schwarzer Rand um das Gehaeuse */

	var appRef = null;
	var els = {};
	var last = { power: false, fps: null, cpu: null, driveLed: [0, 0] };
	var lastFullscreen = false;
	var monitor = { look: "standard", fullscreenCase: false };
	var fitFrame = 0;

	function init(app) {
		appRef = app || null;
		els.crt = document.getElementById("crt");
		els.drives = document.getElementById("panel-drives");
		els.body = document.getElementById("monitor-body");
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
		window.addEventListener("resize", scheduleFullscreenFit);
		window.addEventListener("orientationchange", scheduleFullscreenFit);
	}

	/* Gehaeuse-Look und Vollbild-Option: reine Oberflaeche, kein Emulator-Neustart.
	   monitor = { look: "standard"|"beige"|"anthracite"|"grey", fullscreenCase: boolean } */
	function applyMonitor(next) {
		next = next || {};
		var look = Object.prototype.hasOwnProperty.call(LOOK_LABELS, next.look) ? next.look : "standard";
		monitor.look = look;
		monitor.fullscreenCase = !!next.fullscreenCase;
		if (els.crt) {
			els.crt.setAttribute("data-monitor", look);
			els.crt.classList.toggle("fs-case", monitor.fullscreenCase);
		}
		/* Die Laufwerksfronten im Seitenbereich tragen denselben Look. */
		if (els.drives) els.drives.setAttribute("data-monitor", look);
		if (isFullscreen()) scheduleFullscreenFit();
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
		return !!els.crt && fullscreenElement() === els.crt;
	}

	/* Das Gehaeuse wird bei fester Entwurfsbreite (CSS) gemessen und so skaliert,
	   dass es samt Rahmen und Bedienleiste vollstaendig in den Viewport passt. */
	function fitFullscreenCase() {
		if (!els.crt || !els.body) return;
		if (!isFullscreen() || !monitor.fullscreenCase) {
			els.crt.style.removeProperty("--fs-scale");
			return;
		}
		var availW = els.crt.clientWidth || window.innerWidth;
		var availH = els.crt.clientHeight || window.innerHeight;
		var bodyW = els.body.offsetWidth;
		var bodyH = els.body.offsetHeight;
		if (!availW || !availH || !bodyW || !bodyH) return;
		var scale = Math.min((availW * FS_MARGIN) / bodyW, (availH * FS_MARGIN) / bodyH);
		els.crt.style.setProperty("--fs-scale", String(Math.max(0.05, scale)));
	}

	function scheduleFullscreenFit() {
		if (fitFrame) cancelAnimationFrame(fitFrame);
		fitFrame = requestAnimationFrame(function() {
			fitFrame = 0;
			fitFullscreenCase();
			/* Nach dem Vollbild-Uebergang kann sich die Viewportgroesse noch setzen. */
			fitFrame = requestAnimationFrame(function() {
				fitFrame = 0;
				fitFullscreenCase();
			});
		});
	}

	function onFullscreenChange() {
		var active = isFullscreen();
		if (active === lastFullscreen) return;
		lastFullscreen = active;
		if (!active && els.crt) els.crt.style.removeProperty("--fs-scale");
		if (appRef) {
			appRef.state.fullscreen = active;
			var message;
			if (!active) message = "Vollbild aus";
			else if (monitor.fullscreenCase) message = "Vollbild ein (Gehäuse: " + LOOK_LABELS[monitor.look] + ")";
			else message = "Vollbild ein (nur Bildfläche)";
			appRef.log(message, "info");
			if (appRef.refreshUI) appRef.refreshUI();
		}
		scheduleFullscreenFit();
		if (active) setTimeout(scheduleFullscreenFit, 150);
	}

	function enterFullscreen() {
		var el = els.crt;
		if (!el) return Promise.reject(new Error("Monitor nicht gefunden."));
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
		applyMonitor: applyMonitor,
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
