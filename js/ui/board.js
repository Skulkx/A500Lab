/*-------------------------------------------------------------------------
| A500 Lab - A500-Mainboard (eigene SVG-Grafik, anklickbare Chips, Erklaertexte)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Die SVG-Grundflaeche (Platine, Leiterbahnen, Beschriftung) steht in
| index.html. Dieses Modul ergaenzt Chips, Kristall und Steckleiste als
| SVG-Elemente und zeigt zu jedem anklickbaren Chip einen Erklaertext.
-------------------------------------------------------------------------*/

var A500Board = (function() {
	"use strict";

	var SVG_NS = "http://www.w3.org/2000/svg";

	var CHIPS = [
		{
			id: "rom", clickable: true, label: "KICKSTART", sub: "256 KiB · KickSlopStart", labelSize: 9,
			x: 55, y: 44, w: 116, h: 40, pins: 14,
			name: "Kickstart-ROM",
			role: "Firmware des Amiga (austauschbar)",
			text: "Der Kickstart ist das ROM des Amiga. Es enthält den Betriebssystemkern (exec.library), die Gerätetreiber für Tastatur, Diskette und serielle Schnittstelle, Intuition, AmigaDOS und die Grafik-Bibliotheken. Beim Einschalten wird es an der Adresse $FC0000 eingeblendet (256 KiB); der A500 hat einen 256-KiB-ROM-Sockel. A500 Lab startet standardmäßig mit dem freien KickSlopStart; im Bereich „Kickstart-ROM“ weiter unten lässt sich auch ein eigenes Kickstart 1.3 oder AROS laden.",
			getSpecs: function() {
				var r = app && app.state && app.state.rom;
				var mode = "KickSlopStart (eingebettet)";
				if (r && r.mode === "custom") {
					mode = r.name + " (" + Math.round(r.size / 1024) + " KiB)" + (r.ext ? " + Extended-ROM" : "");
				}
				return [
					["Aufgabe", "Firmware: exec, Gerätetreiber, Intuition, AmigaDOS, Grafik"],
					["Einbaugröße", "256 KiB im A500 (256/512 KiB möglich)"],
					["Im Emulator", mode + " – wechselbar im Bereich Kickstart-ROM"]
				];
			}
		},
		{
			id: "gary", clickable: true, label: "GARY", sub: "Chip-Select", labelSize: 10,
			x: 262, y: 44, w: 88, h: 40, pins: 10,
			name: "Gary",
			role: "Gate-Array für Adressdecodierung und Buststeuerung",
			text: "Gary (CSG 5719) ist das Gate-Array, das die Adressen der CPU auswertet und daraus die Chip-Select-Signale für ROM, Chip- und Slow-RAM, die Custom-Chips, die beiden CIAs und den Erweiterungssteckplatz erzeugt. Er steuert außerdem die Bustreiber zwischen CPU-Bus und Chip-Bus. Ohne Gary findet die CPU weder ROM noch RAM – der Rechner würde nicht booten.",
			specs: [
				["Aufgabe", "Adressdecodierung, Chip-Selects, Steuerung der Bustreiber"],
				["Typ", "CSG 5719 Gate-Array"],
				["Im Emulator", "A500-Adressdecodierung: 512 KiB Chip-RAM, 512 KiB Slow-RAM, ROM, Custom-Chips, CIA"]
			]
		},
		{
			id: "denise", clickable: true, label: "DENISE", sub: "OCS · 8362",
			x: 414, y: 44, w: 112, h: 64, pins: 12,
			name: "Denise (OCS 8362)",
			role: "Videobaustein",
			text: "Denise setzt die Bitplanes des Amiga in Farben um, mischt Playfields und Sprites nach ihren Prioritäten und erzeugt daraus das Bild für den Monitor. Der OCS-Denise beherrscht Auflösungen bis 640 Pixel Breite, Interlace, die 12-Bit-Farbpalette mit 4.096 Farben sowie HAM- und Extra-Half-Brite-Modi.",
			specs: [
				["Aufgabe", "Bildaufbau, Sprites, Farbpalette, Kollisionserkennung"],
				["Typ", "OCS Denise, 48-Pin-DIP"],
				["Im Emulator", "OCS-Chipsatz (SAEC_Config_Chipset_Mask_OCS), Ausgabe über 2D-Canvas 720 × 568"]
			]
		},
		{
			id: "cpu", clickable: true, label: "68000", sub: "CPU · 7,09 MHz", labelSize: 18,
			x: 50, y: 136, w: 152, h: 92, pins: 16,
			name: "Motorola 68000",
			role: "Hauptprozessor",
			text: "Der MC68000 ist der Hauptprozessor des A500. Im PAL-Gerät läuft er mit 7,09 MHz (NTSC: 7,16 MHz) und besitzt einen 24-Bit-Adressbus (16 MiB Adressraum) sowie einen 16-Bit-Datenbus; intern arbeitet er mit 32-Bit-Registern. Er teilt sich den Zugriff auf das Chip-RAM mit Agnus, Blitter, Copper und den Sprites.",
			specs: [
				["Modell", "Motorola MC68000, 64-Pin-DIP"],
				["Takt", "7,09 MHz (PAL) · 7,16 MHz (NTSC)"],
				["Adress-/Datenbus", "24 Bit / 16 Bit"],
				["Im Emulator", "68000 im Originaltakt (SAEC_Config_CPU_Model_68000)"]
			]
		},
		{
			id: "agnus", clickable: true, label: "AGNUS", sub: "OCS · DMA",
			x: 262, y: 136, w: 112, h: 64, pins: 12,
			name: "Agnus (OCS)",
			role: "DMA-Controller und Adressgenerator",
			text: "Agnus ist das Herz des Chipsatzes. Er verwaltet die Direct Memory Access (DMA) genannten Zugriffe von Blitter, Copper, Sprites, Diskette und Audio auf das Chip-RAM und erzeugt das PAL-Bildsignal mit 50 Hz und 312 Zeilen je Halbbild. Der OCS-Agnus im A500 (512 KiB) besitzt 24 Adressleitungen; ECS-Versionen unterstützen 1–2 MiB Chip-RAM.",
			specs: [
				["Aufgabe", "DMA, Chip-RAM-Zugriff, Beam-/Blitter-Steuerung, Videotiming"],
				["Bildformat", "PAL, 50 Hz, 312 Zeilen, 15,625 kHz Zeilenfrequenz"],
				["Im Emulator", "OCS-Konfiguration 0: 512 KiB Chip-RAM + 512 KiB Slow-RAM, kein Fast-RAM"]
			]
		},
		{
			id: "cia-a", clickable: true, label: "CIA-A", sub: "8520 · Eingabe",
			x: 50, y: 300, w: 118, h: 62, pins: 12,
			name: "CIA-A (8520)",
			role: "Complex Interface Adapter A",
			text: "CIA-A verbindet Tastatur sowie Maus- und Joystick-Anschlüsse mit dem System und wickelt die serielle Schnittstelle ab. Jede CIA bietet zwei 8-Bit-E/A-Ports, zwei programmierbare Timer und eine 24-Bit-Echtzeituhr (Time of Day), die im PAL-A500 mit dem Bildtakt von 50 Hz läuft.",
			specs: [
				["Aufgabe", "Tastatur, Maus-/Joystick-Ports, serielle Schnittstelle"],
				["Bausteine", "zwei 8-Bit-Ports, zwei Timer, TOD-Uhr"],
				["Im Emulator", "Eingaben und serielle Konsole (cfg.hook.serial), 50-Hz-TOD"]
			]
		},
		{
			id: "cia-b", clickable: true, label: "CIA-B", sub: "8520 · Laufwerke",
			x: 248, y: 300, w: 118, h: 62, pins: 12,
			name: "CIA-B (8520)",
			role: "Complex Interface Adapter B",
			text: "CIA-B steuert das Diskettenlaufwerk (Motordrehzahl, Laufwerksauswahl, Diskwechsel und Schreibschutz) und bedient die parallele Schnittstelle sowie die Handshake-Leitungen der seriellen Schnittstelle. Wie CIA-A enthält er zwei Timer und eine TOD-Uhr.",
			specs: [
				["Aufgabe", "Diskettensteuerung, parallele Schnittstelle, Handshake seriell"],
				["Bausteine", "zwei 8-Bit-Ports, zwei Timer, TOD-Uhr"],
				["Im Emulator", "Laufwerke DF0/DF1 mit LED-, Spur- und Schreibanzeige"]
			]
		},
		{
			id: "paula", clickable: true, label: "PAULA", sub: "8364 · Ton/DMA",
			x: 414, y: 304, w: 112, h: 64, pins: 12,
			name: "Paula (8364)",
			role: "Ton, Disketten-DMA, Interrupts",
			text: "Paula erzeugt den Amiga-Ton aus vier unabhängigen 8-Bit-PCM-Kanälen (zwei für links, zwei für rechts) und ist außerdem für den Disketten-DMA, die Interrupt-Verwaltung (INTENA/INTREQ) und die Analog-Eingänge für Maus und Paddel zuständig. Der Ton wird mit bis zu 28 kHz abgetastet.",
			specs: [
				["Aufgabe", "4 Audiokanäle, Disketten-DMA, Interrupts, Pot-Ports"],
				["Audio", "4 × 8 Bit PCM, links/rechts getrennt"],
				["Im Emulator", "WebAudio mit 48 kHz (AudioWorklet bzw. ScriptProcessor auf file://), stummschaltbar"]
			]
		}
	];

	var app = null;
	var els = {};
	var selectedId = null;
	var chipGroups = {};
	var romSubEl = null;

	function svgEl(name, attrs) {
		var el = document.createElementNS(SVG_NS, name);
		if (attrs) {
			for (var k in attrs) {
				if (Object.prototype.hasOwnProperty.call(attrs, k))
					el.setAttribute(k, attrs[k]);
			}
		}
		return el;
	}

	function buildDip(chip) {
		var g = svgEl("g", { "class": "chip " + (chip.clickable ? "chip-clickable" : "chip-deco") });
		if (chip.clickable) {
			g.setAttribute("data-chip", chip.id);
			g.setAttribute("tabindex", "0");
			g.setAttribute("role", "button");
			g.setAttribute("aria-label", chip.name + " – " + chip.role + ". Details anzeigen.");
		} else {
			g.setAttribute("aria-hidden", "true");
		}

		/* Pins oben und unten */
		var pins = chip.pins || 12;
		var span = chip.w - 20;
		var pinW = 4, pinH = 7;
		for (var side = 0; side < 2; side++) {
			var py = side === 0 ? chip.y - pinH : chip.y + chip.h;
			for (var i = 0; i < pins; i++) {
				var px = chip.x + 10 + (pins === 1 ? span / 2 : (span * i / (pins - 1))) - pinW / 2;
				g.appendChild(svgEl("rect", {
					x: px.toFixed(1), y: py, width: pinW, height: pinH, rx: 1,
					"class": "chip-pin"
				}));
			}
		}

		/* Gehaeuse */
		g.appendChild(svgEl("rect", {
			x: chip.x, y: chip.y, width: chip.w, height: chip.h, rx: 6,
			"class": "chip-body"
		}));
		g.appendChild(svgEl("circle", { cx: chip.x + 11, cy: chip.y + 11, r: 2.6, "class": "chip-dot" }));

		/* Beschriftung */
		var cx = chip.x + chip.w / 2;
		var label = svgEl("text", {
			x: cx, y: (chip.y + chip.h * 0.52).toFixed(1), "text-anchor": "middle",
			"class": "chip-label", "font-size": chip.labelSize || 14
		});
		label.textContent = chip.label;
		g.appendChild(label);

		var sub = svgEl("text", {
			x: cx, y: (chip.y + chip.h * 0.52 + 15).toFixed(1), "text-anchor": "middle",
			"class": "chip-sub", "font-size": 7.6
		});
		sub.textContent = chip.sub;
		g.appendChild(sub);

		return g;
	}

	function buildDeco() {
		var deco = els.deco;
		if (!deco) return;

		/* Quarz 28,375 MHz */
		deco.appendChild(svgEl("rect", { x: 574, y: 150, width: 34, height: 52, rx: 5, "class": "board-crystal" }));
		var t1 = svgEl("text", { x: 591, y: 174, "text-anchor": "middle", "class": "board-deco-text", "font-size": 8 });
		t1.textContent = "28,375";
		deco.appendChild(t1);
		var t2 = svgEl("text", { x: 591, y: 185, "text-anchor": "middle", "class": "board-deco-text", "font-size": 7 });
		t2.textContent = "MHz";
		deco.appendChild(t2);

		/* Zorro-II-Erweiterungsslots (Goldfingers) */
		for (var i = 0; i < 40; i++) {
			deco.appendChild(svgEl("rect", {
				x: 140 + i * 9, y: 406, width: 5, height: 20, rx: 1, "class": "board-finger"
			}));
		}
		var t3 = svgEl("text", { x: 320, y: 399, "text-anchor": "middle", "class": "board-deco-text", "font-size": 8 });
		t3.textContent = "ERWEITERUNGSSLOT (ZORRO II)";
		deco.appendChild(t3);

		/* Kleine Kondensatoren / Widerstaende als Deko */
		var caps = [[384, 216], [398, 216], [412, 216], [384, 238], [398, 238], [412, 238], [560, 300], [560, 322]];
		caps.forEach(function(c) {
			deco.appendChild(svgEl("circle", { cx: c[0], cy: c[1], r: 5, "class": "board-cap" }));
		});
	}

	function build() {
		els.chips = document.getElementById("board-chips");
		els.deco = document.getElementById("board-deco");
		if (!els.chips) return;
		buildDeco();
		CHIPS.forEach(function(chip) {
			var g = buildDip(chip);
			els.chips.appendChild(g);
			if (chip.clickable) chipGroups[chip.id] = g;
			if (chip.id === "rom") romSubEl = g.querySelector(".chip-sub");
		});
	}

	/* Beschriftung des ROM-Chips auf dem Mainboard aktualisieren. */
	function setRomLabel(text) {
		if (romSubEl) romSubEl.textContent = text;
	}

	function selectChip(id) {
		var chip = null;
		for (var i = 0; i < CHIPS.length; i++)
			if (CHIPS[i].clickable && CHIPS[i].id === id) chip = CHIPS[i];
		if (!chip) return;

		selectedId = id;
		for (var k in chipGroups) {
			if (Object.prototype.hasOwnProperty.call(chipGroups, k))
				chipGroups[k].classList.toggle("is-selected", k === id);
		}
		renderInfo(chip);
	}

	function isSelected(id) { return selectedId === id; }

	function renderInfo(chip) {
		var box = els.info;
		if (!box) return;
		while (box.firstChild) box.removeChild(box.firstChild);

		var title = document.createElement("h3");
		title.className = "chip-title";
		title.textContent = chip.name;
		box.appendChild(title);

		var role = document.createElement("p");
		role.className = "chip-role";
		role.textContent = chip.role;
		box.appendChild(role);

		var text = document.createElement("p");
		text.className = "chip-text";
		text.textContent = chip.text;
		box.appendChild(text);

		var dl = document.createElement("dl");
		dl.className = "chip-specs";
		var specs = (typeof chip.getSpecs === "function") ? chip.getSpecs() : chip.specs;
		specs.forEach(function(pair) {
			var dt = document.createElement("dt");
			dt.textContent = pair[0];
			var dd = document.createElement("dd");
			dd.textContent = pair[1];
			dl.appendChild(dt);
			dl.appendChild(dd);
		});
		box.appendChild(dl);
	}

	function init(a) {
		app = a;
		els.svg = document.getElementById("board-svg");
		els.chips = document.getElementById("board-chips");
		els.info = document.getElementById("chip-info");
		if (!els.chips || !els.info) return;

		build();

		els.chips.addEventListener("click", function(ev) {
			var node = ev.target;
			while (node && node !== els.chips) {
				if (node.getAttribute && node.getAttribute("data-chip")) {
					selectChip(node.getAttribute("data-chip"));
					return;
				}
				node = node.parentNode;
			}
		});
		els.chips.addEventListener("keydown", function(ev) {
			if (ev.key !== "Enter" && ev.key !== " " && ev.key !== "Spacebar") return;
			var node = ev.target;
			while (node && node !== els.chips) {
				if (node.getAttribute && node.getAttribute("data-chip")) {
					ev.preventDefault();
					selectChip(node.getAttribute("data-chip"));
					return;
				}
				node = node.parentNode;
			}
		});

		if (app && app.emu) {
			var info = app.emu.getRomInfo();
			var rom = document.getElementById("board-rom-info");
			if (rom) rom.textContent = "KickSlopStart " + info.version + " (256 KiB)";
		}
	}

	return {
		init: init,
		selectChip: selectChip,
		isSelected: isSelected,
		setRomLabel: setRomLabel
	};
})();
