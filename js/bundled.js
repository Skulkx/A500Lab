/*-------------------------------------------------------------------------
| A500 Lab - Katalog der mitgelieferten Software (Bibliothek)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Jeder Eintrag beschreibt eine gebuendelte Diskette. Die Bilddaten selbst
| stehen in den eingebetteten Disk-Dateien (js/disk-*.js, erzeugt von den
| Build-Skripten in tools/). Neue mitgelieferte Software braucht nur einen
| Disk-JS, einen Eintrag hier, Lizenz/Hash in THIRD-PARTY.md und die
| Ausnahme in tools/verify-embedded.py; die Bibliothek zeigt sie dann
| automatisch als aufklappbare Karte an.
|
| Felder:
|   key              eindeutiger Schluessel (wird als bundledKey in IndexedDB gespeichert)
|   diskGlobal       Name der globalen Disk-Variablen (z. B. "AMOS_PRO_DISK")
|   title            Anzeigename der Karte bzw. Diskette
|   summary          kurze Zeile in der eingeklappten Karte
|   description      HTML-Erklaertext (nur statische, eigene Texte)
|   startLabel       Beschriftung des Start-Knopfs (null = kein Start-Knopf)
|   options          Startoptionen [{ id, label, default }]
|   requires         optionaler Hinweis (z. B. "Benötigt Workbench"), erscheint
|                    als Warn-Badge in der Karte und als Hinweis im Text
|   oldCrcs          fruehere Originalstaende (CRC32), werden automatisch aktualisiert
|
| Mehrere Disketten unter einer Karte:
|   group            gemeinsamer Karten-Schluessel (z. B. "amos")
|   groupTitle       Titel der Karte (nur am ersten Eintrag der Gruppe)
|   groupSummary     kurze Zeile der Karte (nur am ersten Eintrag)
|   groupDescription HTML-Erklaertext der Karte (nur am ersten Eintrag)
|   diskLabel        Name der einzelnen Diskette innerhalb der Karte
|   diskDescription  kurzer HTML-Text der einzelnen Diskette
| Eintraege mit gleichem group-Wert werden als eine Karte mit mehreren
| Diskette-Zeilen dargestellt; ohne group bleibt es eine Einzelkarte.
--------------------------------------------------------------------------*/

window.A500BUNDLED_CATALOG = [
	{
		key: "hexlab",
		diskGlobal: "HEXLAB_DISK",
		title: "HexLab 1.0",
		summary: "Speicher-Snapshots, Wertsuche, Muster-Erkennung und Hex-Editor",
		startLabel: "Mit HexLab starten",
		options: [
			{ id: "turbo", label: "Schneller Diskettenzugriff (Turbo) für diesen Start", "default": true }
		],
		oldCrcs: [],
		description:
			'<p><strong>HexLab</strong> ist ein eigener Speicher-Hexeditor mit Scan-Engine für den Amiga 500 (eigene Software der A500-Lab-Autoren, GPL-2.0-or-later). ' +
			'Es startet mit der Diskette und legt das Demo-Ziel <code>HexLabDemo</code> als eigenen Prozess an, dessen Werte (Health, Score, Takt, Text) sich laufend ändern.</p>' +
			'<p><strong>Snapshots &amp; Suche:</strong> Im Reiter „Scan“ (F2) einen Bereich wählen (Aufgabe, Fenster oder ganzes RAM), Werttyp und Bedingung angeben und den ersten Scan starten. ' +
			'Danach das Ziel laufen lassen und mit Filtern wie <em>geändert</em>, <em>größer</em> oder <em>kleiner als vorher</em> die Treffer eingrenzen; Enter springt zur Adresse in die Hex-Ansicht. ' +
			'Snapshots lassen sich als <code>DF0:Snapshots/Name.snap</code> speichern und wieder laden.</p>' +
			'<p><strong>Muster &amp; Hervorhebung:</strong> Eingebaute Muster (u. a. <code>DemoWerte</code>) und eigene Muster in <code>DF0:patterns/user.hpat</code> suchen und färben Strukturfelder in der Hex-Ansicht; ' +
			'ASCII-Bereiche, Nullbytes, RAM-Zeiger, Suchtreffer, Scan-Kandidaten und Baseline-Abweichungen werden automatisch hervorgehoben. Bytes im Live-RAM lassen sich patchen (mit Undo).</p>' +
			'<p><strong>Steuerung:</strong> F1 Hex, F2 Scan, F3 Muster, F4 Aufgaben, F5 Hilfe; Cursor mit Pfeiltasten oder I/J/K/L (in A500 Lab sind die Pfeiltasten standardmäßig vom Joystick an Port 1 belegt). ' +
			'Die vollständige Kurzanleitung steht auf der Diskette (<code>README</code>) und im Reiter „Hilfe“. Läuft unter KickSlopStart, Kickstart 1.3 und AROS.</p>'
	},
	{
		key: "amos",
		group: "amos",
		groupTitle: "AMOS Professional 2.0",
		groupSummary: "Systemdiskette und Zusatzdisketten: Accessories, Tutorial, Examples, Productivity 1/2, Compiler",
		groupDescription:
			'<p><strong>AMOS Professional 2.0</strong> (© 1992 EuroPress Software, Copyright © 2020 François Lionet, MIT-Lizenz) ' +
			'besteht aus der startbaren Systemdiskette und mehreren Zusatzdisketten, die hier unter einer Karte zusammengefasst sind. ' +
			'AMOS sucht Dateien über die Volume-Namen <code>AMOSPro_Accessories:</code>, <code>AMOSPro_Tutorial:</code>, <code>AMOSPro_Examples:</code>, ' +
			'<code>AMOSPro_Productivity1:</code>, <code>AMOSPro_Productivity2:</code> und <code>AMOSPro_Compiler:</code>.</p>' +
			'<p><strong>Wenn AMOS nach einer Diskette fragt:</strong> Die passende Diskette in <strong>DF1</strong> einlegen – am einfachsten im laufenden Betrieb über den Knopf ' +
			'„In DF1 einlegen“ in der jeweiligen Zeile, danach im AMOS-Requester „Retry“ drücken. Alternativ die Diskette schon vor dem Start in DF1 legen. ' +
			'Die Systemdiskette gehört immer in DF0. So bleiben zum Beispiel <em>Hilfe</em>, <em>Disc Manager</em>, die Editor-Accessoires, Tutorial, Beispiele und Productivity-Programme erreichbar.</p>' +
			'<p><strong>Start:</strong> Der Start von der Systemdiskette dauert mit normaler Geschwindigkeit etwa eine Minute, mit Turbo rund 20–25 Sekunden. ' +
			'Beim Start wird automatisch die deutsche Tastaturbelegung aktiviert (QWERTZ mit ä/ö/ü/ß). ' +
			'In AMOS gespeicherte Programme landen wie bei jeder Diskette in dieser Bibliothek; die Karten bleiben als mitgelieferte Titel erhalten ' +
			'und lassen sich nicht löschen. Über <em>„Auf Original zurücksetzen“</em> (erscheint bei geändertem Stand) wird der ausgelieferte Stand wiederhergestellt.</p>',
		diskLabel: "Systemdiskette",
		diskGlobal: "AMOS_PRO_DISK",
		title: "AMOS Professional 2.0",
		summary: "AMOS Basic – Editor, Interpreter, Compiler-Kern und deutsche Tastatur",
		startLabel: "AMOS Professional starten",
		options: [
			{ id: "turbo", label: "Schneller Diskettenzugriff (Turbo) für diesen Start", "default": true }
		],
		oldCrcs: [0x5FD602F7, 0x0311181A, 0x80EF5601],
		description:
			'<p><strong>Systemdiskette</strong> (Volume <code>AMOSPro</code>): AMOS-Editor (<code>AMOSPro</code>, <code>APSystem/</code> mit Bibliotheken und ' +
			'Compiler-Kern <code>APCmp</code>), Konfigurationen, <code>SetMap</code> und deutsche KeyMap sowie die sieben bisherigen Accessoires. ' +
			'Startet AMOS Professional in DF0. Im AMOSPro-Launcher ist nur der Auto-Assign für den <code>Accessories</code>-Ordner auf einen ' +
			'harmlosen Namen umgebogen, damit <code>AMOSPro_Accessories:</code> auf die Zubehördiskette aufgelöst wird; Hilfe, Disc Manager, ' +
			'Tutorial, Beispiele, Productivity und Compiler-Shells liegen auf den Zusatzdisketten dieser Karte.</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro</code>: AMOS-Editor, Systembibliotheken, Compiler-Kern <code>APCmp</code>, Konfigurationen, deutsche Tastaturbelegung ' +
			'und die sieben bisherigen Accessoires. Immer in <strong>DF0</strong> einlegen bzw. über „AMOS Professional starten“ booten.</p>'
	},
	{
		key: "amos-accessories",
		group: "amos",
		diskLabel: "Accessories",
		diskGlobal: "AMOS_PRO_ACCESSORIES_DISK",
		title: "AMOS Professional 2.0 – Accessories",
		summary: "Accessoires, AMOSPro-Hilfe und System-IFFs",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Zubehördiskette</strong> (Volume <code>AMOSPro_Accessories</code>): Disc Manager, Object Editor, Sample- und Resource-Bank-Maker, ' +
			'AMAL-Editor, Font-, IFF- und Menu-Editor, die AMOSPro-Hilfe (<code>AMOSPro_Help/AMOSPro_Help.Txt</code>, <code>.Map</code>, <code>LatestNews</code>) ' +
			'und die System-IFFs. Wird unter anderem für <em>Hilfe</em>, <em>Disc Manager</em> und die Editor-Accessoires verlangt.</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro_Accessories</code>: alle Accessoires, AMOSPro-Hilfe und System-IFFs. ' +
			'Für Hilfe, Disc Manager und Editor-Accessoires in <strong>DF1</strong> einlegen, sobald AMOS danach fragt.</p>'
	},
	{
		key: "amos-tutorial",
		group: "amos",
		diskLabel: "Tutorial",
		diskGlobal: "AMOS_PRO_TUTORIAL_DISK",
		title: "AMOS Professional 2.0 – Tutorial",
		summary: "Tutorial-Dateien, Extra-Konfigurationen und ReTokenise",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Tutorial-Diskette</strong> (Volume <code>AMOSPro_Tutorial</code>): die Tutorial-Dateien samt Extra-Konfigurationen und ' +
			'<code>ReTokenise.AMOS</code> (Eintrag im Editor-Menü).</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro_Tutorial</code>: Tutorial-Dateien, Extra-Konfigurationen und <code>ReTokenise.AMOS</code>. Bei Bedarf in <strong>DF1</strong> einlegen.</p>'
	},
	{
		key: "amos-examples",
		group: "amos",
		diskLabel: "Examples",
		diskGlobal: "AMOS_PRO_EXAMPLES_DISK",
		title: "AMOS Professional 2.0 – Examples",
		summary: "Beispielprogramme, Grafiken, Objects, Samples und Musik",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Examples-Diskette</strong> (Volume <code>AMOSPro_Examples</code>): die Beispielprogramme samt Grafiken, Objects, Samples und Musik.</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro_Examples</code>: Beispielprogramme, Grafiken, Objects, Samples und Musik. Bei Bedarf in <strong>DF1</strong> einlegen.</p>'
	},
	{
		key: "amos-productivity1",
		group: "amos",
		diskLabel: "Productivity 1",
		diskGlobal: "AMOS_PRO_PRODUCTIVITY1_DISK",
		title: "AMOS Professional 2.0 – Productivity 1",
		summary: "Equates, Fileo'fax, Quatro, SuperBlockout, Menu-Editor und Planet Zybex",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Productivity-1-Diskette</strong> (Volume <code>AMOSPro_Productivity1</code>): Equates (u. a. <code>AMOSPro_System_Equates</code>) ' +
			'und die Programme <code>Fileo\'fax.AMOS</code>, <code>Quatro.AMOS</code>, <code>SuperBlockout.AMOS</code>, <code>Menu_Editor.AMOS</code> und <code>Planet_Zybex</code>.</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro_Productivity1</code>: Equates, Fileo\'fax, Quatro, SuperBlockout, Menu-Editor und Planet Zybex. Bei Bedarf in <strong>DF1</strong> einlegen.</p>'
	},
	{
		key: "amos-productivity2",
		group: "amos",
		diskLabel: "Productivity 2",
		diskGlobal: "AMOS_PRO_PRODUCTIVITY2_DISK",
		title: "AMOS Professional 2.0 – Productivity 2",
		summary: "Procedures, Wonderland, Font8x8_Editor und IFF_Compactor",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Productivity-2-Diskette</strong> (Volume <code>AMOSPro_Productivity2</code>): Procedures (u. a. AMAL, Bobs, Audio) ' +
			'und <code>Wonderland</code>, <code>Font8x8_Editor.AMOS</code> und <code>IFF_Compactor.AMOS</code>.</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro_Productivity2</code>: Procedures, Wonderland, Font8x8_Editor und IFF_Compactor. Bei Bedarf in <strong>DF1</strong> einlegen.</p>'
	},
	{
		key: "amos-compiler",
		group: "amos",
		diskLabel: "Compiler",
		diskGlobal: "AMOS_PRO_COMPILER_DISK",
		title: "AMOS Professional 2.0 – Compiler",
		summary: "Compiler-Shells, Compiler_Shell-Binary und Compiler-Hilfe",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Compiler-Diskette</strong> (Volume <code>AMOSPro_Compiler</code>): <code>Compiler_Shell.AMOS</code>, <code>Tiny_Shell.AMOS</code>, ' +
			'das Binary <code>Compiler_Shell</code> (mit <code>.info</code>) und die Compiler-Hilfedateien. ' +
			'Der Compiler-Kern <code>APCmp</code> liegt auf der Systemdiskette.</p>',
		diskDescription:
			'<p>Volume <code>AMOSPro_Compiler</code>: Compiler_Shell.AMOS, Tiny_Shell.AMOS, Compiler_Shell (Binary) und Compiler-Hilfe. ' +
			'Der Compiler-Kern <code>APCmp</code> bleibt auf der Systemdiskette in DF0. Bei Bedarf in <strong>DF1</strong> einlegen.</p>'
	},
	{
		key: "eddy",
		diskGlobal: "EDDY_DISK",
		title: "Eddy 1.01",
		summary: "Schlanker Texteditor für Kickstart 1.3 (Freeware, deutsch/englisch)",
		startLabel: "Eddy starten",
		options: [
			{ id: "turbo", label: "Schneller Diskettenzugriff (Turbo) für diesen Start", "default": true }
		],
		oldCrcs: [],
		description:
			'<p><strong>Eddy 1.01</strong> (Freeware, Falco Kirschbein) ist ein schlanker Texteditor für Kickstart 1.3 und 68000: Suchen und Ersetzen, Undo/Redo, ' +
			'Syntaxhervorhebung und eine deutsche Oberfläche. Die Diskette enthält die unveränderten Binaries <code>Deutsch/Eddy</code> und <code>English/Eddy</code>; ' +
			'gestartet wird die deutsche Fassung.</p>' +
			'<p>Das Volume heißt <code>ENV</code>, damit Eddy seine Liste zuletzt geöffneter Dateien unter Kickstart 1.3 in <code>ENV:Eddy.recent</code> ablegen kann, ' +
			'ohne nach dem Volume ENV zu fragen. Lizenz: Freeware, Weitergabe unveränderter Binaries erlaubt (siehe <code>THIRD-PARTY.md</code> und ' +
			'<code>licenses/Eddy-Freeware.txt</code>).</p>'
	},
	{
		key: "uedit",
		diskGlobal: "UEDIT_DISK",
		title: "Uedit 4.0",
		summary: "Vollbild-Texteditor (Public Domain, 1992) - angepasst ohne Workbench-Bibliothek",
		startLabel: "Uedit starten",
		options: [
			{ id: "turbo", label: "Schneller Diskettenzugriff (Turbo) für diesen Start", "default": true }
		],
		oldCrcs: [],
		description:
			'<p><strong>Uedit 4.0</strong> (Public Domain, Rick Stiles, Juli 1992) ist ein Vollbild-Texteditor im Textmodus mit Menüs, Undo/Redo, Split-Screen, ' +
			'Learn-Modus und anpassbaren Tastenbelegungen. Die Diskette enthält <code>UE</code>, die Konfigurationen <code>Config!*</code>, <code>Data!</code> ' +
			'und die Dokumentation aus dem Public-Domain-Release von 1992.</p>' +
			'<p><strong>Angepasste <code>UE</code>:</strong> Uedit verlangt beim Start die Workbench-Bibliothek <code>diskfont.library</code>, die KickSlopStart, ' +
			'Kickstart 1.3 und AROS nicht mitbringen. Da Uedit unter Public Domain steht, ist <code>UE</code> an drei Stellen gepatcht: Ohne ' +
			'<code>diskfont.library</code> nutzt es den eingebauten Fallback auf <code>graphics.library/OpenFont("topaz.font", 8)</code>. Einzelheiten stehen in ' +
			'<code>README.A500LAB</code> auf der Diskette und in <code>THIRD-PARTY.md</code>.</p>'
	},
	{
		key: "protracker23f",
		group: "protracker",
		groupTitle: "ProTracker 2.3F",
		groupSummary: "4-Kanal-MOD-Tracker (BSD-3-Clause) mit eigener Examples-Diskette: Demo-MOD und fünf Public-Domain-MODs",
		groupDescription:
			'<p><strong>ProTracker 2.3F</strong> (BSD-3-Clause, Olav Sørensen) ist der klassische 4-Kanal-MOD-Tracker für den Amiga 500: Pattern-Editor, ' +
			'Sample-Editor, Disk-Op und Quadrascope. Die Programmdiskette wurde aus dem offiziellen <code>PT23F.LHA</code> gebaut und enthält <code>PT2.3F</code>, ' +
			'<code>PT.HELP</code>, <code>ReadMe.txt</code> und <code>LICENSE.BSD</code>.</p>' +
			'<p><strong>Examples-Diskette:</strong> Die Zusatzdiskette (Volume <code>Examples</code>) gehört zu ProTracker und enthält ein eigenes Demo-MOD ' +
			'(<code>mod.a500lab_demo</code>, GPL-2.0-or-later) mit sieben benannten Samples sowie fünf unveränderte Public-Domain-MODs von Boris M. Lorenz ' +
			'(<code>mod.revelate!</code>, <code>mod.steinbert_alein</code>, <code>mod.trancedance_true</code>, <code>mod.weissbrot_blues</code>, ' +
			'<code>mod.barnards_star</code>) samt Original-Readmes.</p>' +
			'<p><strong>Laden:</strong> ProTracker von der Programmdiskette in <strong>DF0</strong> starten und die Examples-Diskette in <strong>DF1</strong> einlegen ' +
			'(über „In DF1 einlegen“ in der Zeile <em>Examples</em>). Im Disk-Op-Bildschirm von ProTracker <code>DF1</code> wählen und eine MOD-Datei laden. ' +
			'Lizenztexte: <code>licenses/ProTracker-BSD-3-Clause.txt</code>, <code>licenses/ProTracker-Examples.txt</code>; Quelltext ProTracker: ' +
			'<code>github.com/8bitbubsy/pt23f</code>.</p>',
		diskLabel: "Programmdiskette",
		diskGlobal: "PROTRACKER23F_DISK",
		title: "ProTracker 2.3F",
		summary: "Klassischer 4-Kanal-MOD-Tracker mit Sample-Editor (BSD-3-Clause)",
		startLabel: "ProTracker 2.3F starten",
		options: [
			{ id: "turbo", label: "Schneller Diskettenzugriff (Turbo) für diesen Start", "default": true }
		],
		oldCrcs: [],
		description:
			'<p><strong>ProTracker 2.3F</strong> (BSD-3-Clause, Olav Sørensen) ist der klassische 4-Kanal-MOD-Tracker für den Amiga 500: Pattern-Editor, ' +
			'Sample-Editor, Disk-Op und Quadrascope. Die Diskette wurde aus dem offiziellen <code>PT23F.LHA</code> gebaut und enthält <code>PT2.3F</code>, ' +
			'<code>PT.HELP</code>, <code>ReadMe.txt</code> und <code>LICENSE.BSD</code>.</p>' +
			'<p><strong>Samples:</strong> Es sind keine Samples und keine Demo-MODs vorbelegt; MOD-Dateien lädst du im Disk-Op-Bildschirm von Diskette oder aus ' +
			'der Bibliothek. Lizenztext: <code>licenses/ProTracker-BSD-3-Clause.txt</code>, Quelltext: <code>github.com/8bitbubsy/pt23f</code>.</p>',
		diskDescription:
			'<p>Volume <code>ProTracker</code>: ProTracker 2.3F (<code>PT2.3F</code>), <code>PT.HELP</code>, <code>ReadMe.txt</code>, ' +
			'<code>PT.Config-00</code>, leere Ordner <code>modules/</code> und <code>songs/</code> sowie <code>LICENSE.BSD</code>. ' +
			'Startet in <strong>DF0</strong>; die Beispiel-MODs liegen auf der Zeile <em>Examples</em>.</p>'
	},
	{
		key: "protracker-examples",
		group: "protracker",
		diskLabel: "Examples",
		diskGlobal: "PROTRACKER_EXAMPLES_DISK",
		title: "ProTracker 2.3F – Examples",
		summary: "Eigenes Demo-MOD und fünf Public-Domain-MODs für ProTracker",
		startLabel: null,
		options: [],
		oldCrcs: [],
		description:
			'<p><strong>Examples-Diskette</strong> (Volume <code>Examples</code>): Zusatzdiskette zu ProTracker 2.3F mit MOD-Dateien für den Disk-Op-Bildschirm.</p>' +
			'<p><strong>Eigenes Demo-MOD:</strong> <code>mod.a500lab_demo</code> („A500 Lab Demo“, GPL-2.0-or-later) ist ein für A500 Lab synthetisiertes ' +
			'4-Kanal-MOD mit sieben benannten Samples (Kick, Snare, Hihat, OpenHat, Bass, Pad, Lead) und zeigt Arpeggio-, Tempo- und Lautstärke-Effekte.</p>' +
			'<p><strong>Public-Domain-MODs:</strong> <code>mod.revelate!</code>, <code>mod.steinbert_alein</code> (aus <code>retro05</code>), ' +
			'<code>mod.trancedance_true</code>, <code>mod.weissbrot_blues</code> (aus <code>retro07</code>) und <code>mod.barnards_star</code> ' +
			'(aus <code>retro08</code>) von Boris M. Lorenz („Phat-n-Phunky“). Die Dateien sind unverändert; laut Original-Readme sind sie ' +
			'<em>Public Domain</em>, Änderungen an Arrangement oder Samples nur mit Nennung des Urhebers, kommerzielle Nutzung ausgeschlossen. ' +
			'Die Original-Readmes liegen als <code>Retro05.readme</code>, <code>Retro07.readme</code> und <code>Retro08.readme</code> bei.</p>',
		diskDescription:
			'<p>Volume <code>Examples</code>: <code>mod.a500lab_demo</code> (eigenes Demo-MOD, GPL-2.0-or-later) und fünf Public-Domain-MODs von ' +
			'Boris M. Lorenz, dazu <code>README.A500LAB</code>, <code>LICENSE.TXT</code> und die drei Original-Readmes. ' +
			'ProTracker 2.3F von der Programmdiskette in <strong>DF0</strong> starten, diese Diskette in <strong>DF1</strong> einlegen und im ' +
			'Disk-Op-Bildschirm <code>DF1</code> wählen.</p>'
	}
];
