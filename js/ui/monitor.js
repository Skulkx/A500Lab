/*-------------------------------------------------------------------------
| A500 Lab - Monitorbereich (Statusanzeigen, Overlays, spaeter CRT-Effekte)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
-------------------------------------------------------------------------*/

var A500Monitor = (function() {
	"use strict";

	var els = {};
	var last = { power: false, fps: null, cpu: null, driveLed: [0, 0] };

	function init() {
		els.idle = document.getElementById("screen-idle");
		els.pause = document.getElementById("screen-pause");
		els.power = document.getElementById("led-power");
		els.df = [document.getElementById("led-df0"), document.getElementById("led-df1")];
		els.fps = document.getElementById("fps-readout");
		els.cpu = document.getElementById("cpu-readout");
	}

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
