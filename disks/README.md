# Mitgelieferte Disketten

Im Repository liegen genau zwölf erlaubte ADFs: sieben AMOS-Professional-2.0-Disketten
(MIT), `hexlab.adf` (eigene Software, GPL-2.0-or-later), `eddy.adf`
(Freeware), `uedit.adf` (Public Domain), `protracker23f.adf` (BSD-3-Clause)
sowie `protracker-examples.adf` (eigenes Demo-MOD unter GPL-2.0-or-later und
fünf Public-Domain-MODs von Boris M. Lorenz).
Die AMOS-Disketten
werden in der Bibliothek von A500 Lab unter einer gemeinsamen Karte
„AMOS Professional 2.0“ mit einer Zeile pro Diskette dargestellt; ProTracker
2.3F bildet mit seiner Zusatzdiskette „Examples“ eine gemeinsame Karte, HexLab
hat eine eigene Karte. Alle sind mit Badge „Mitgeliefert“ vertreten, nicht löschbar
und über „Auf Original zurücksetzen“ wiederherstellbar. Weitere gebündelte
Titel werden nach demselben Muster ergänzt (Disk-JS, Eintrag in
`js/bundled.js`, Lizenz/Hash in `THIRD-PARTY.md`, Positivliste in
`tools/verify-embedded.py` und CI).

## `hexlab.adf` – HexLab 1.0

- Eigene Software (GPL-2.0-or-later), Quellen in `tools/hexlab/`, gebaut mit
  `tools/build-hexlab-adf.py --build --vbcc <vbcc> --ndk <NDK-Include>`,
  eingebettet in `js/disk-hexlab.js`.
- OFS, 880 KiB, Volume `HLabDisk`, Standard-Bootblock. Inhalt: `HexLab`,
  `HexLabDemo` (Demo-Ziel), `patterns/user.hpat` (Beispielmuster),
  `README`, `S/startup-sequence` (`DF0:HexLab`, nur LF).
- Beschreibung/Bedienung: [`../docs/hexlab.md`](../docs/hexlab.md).
- SHA-256: `5758e89c888d9c66b0d96436766b9e6845015a52e970929d397ae5565b701821`

## AMOS Professional 2.0 – Systemdiskette und Zusatzdisketten

AMOS Pro sucht Zubehör, Hilfe, Tutorial, Beispiele und Productivity-Programme
über die Volume-Namen `AMOSPro_Accessories:`, `AMOSPro_Tutorial:`,
`AMOSPro_Examples:`, `AMOSPro_Productivity1:`, `AMOSPro_Productivity2:` und
`AMOSPro_Compiler:`. Die Zusatzdisketten tragen genau diese Volume-Labels; die
Systemdiskette behält ihr bisheriges Label `AMOSPro`. Alle Disketten sind
OFS-Images mit 880 KiB (901.120 Bytes). Nur die Systemdiskette ist startbar
(Standard-Bootblock, `S/startup-sequence` startet zuerst `DF0:SetMap` und dann
`DF0:AMOSPro`).

Die Systemdiskette enthält wie bisher den Ordner `Accessories` mit den sieben
Accessoires und wird vom AMOSPro-Launcher automatisch als Laufwerk gemountet.
Damit dieser Auto-Assign nicht `AMOSPro_Accessories:` auf die Systemdiskette
statt auf die Zubehördiskette zeigt, ist im AMOSPro-Launcher (`AMOSPro`,
MIT-Lizenz) nur der Name des Auto-Assigns für diesen Ordner gepatcht:
`AMOSPro_Accessories:` → `AMOSPro_AccessoryXX:` (gleiche Länge, 3 geänderte
Bytes). Der harmlose Assign `AMOSPro_AccessoryXX:` zeigt weiter auf
`DF0:Accessories`; `AMOSPro_Accessories:` bleibt frei und wird von AmigaDOS
über die eingelegte Zubehördiskette aufgelöst. So bleibt das bisherige
Maus-/Editor-Verhalten der Systemdiskette unverändert, und AMOS fragt genau
dann nach der passenden Zusatzdiskette, wenn sie gebraucht wird. In A500 Lab
legt man sie dann über „In DF1 einlegen“ in der jeweiligen Zeile der
AMOS-Karte ein (oder vor dem Start in DF1) und bestätigt im AMOS-Requester
mit „Retry“.

| Datei | Volume | Inhalt | SHA-256 |
|---|---|---|---|
| `amospro-2.0.adf` | `AMOSPro` | Startdiskette: `AMOSPro`, `APSystem/` (Editor, Bibliotheken, Compiler-Kern `APCmp`), Konfigurationen, `Accessories/` (bisherige sieben Accessoires), `libs/amos.library`, `S/`, eigene deutsche Tastatur (`SetMap`, `devs/keymaps/d`); Launcher-Patch für den Auto-Assign-Namen | `4a55845a13c1392491e7ac0a039020fb7c7da59278bd2ed04f162be7afb1eb43` |
| `amospro-accessories.adf` | `AMOSPro_Accessories` | alle acht Accessoires (u. a. Disc Manager, Object Editor, Sample-/Resource-Bank-Maker), `AMOSPro_Help/` mit Hilfe und LatestNews, `System_Iffs/` | `37ff7a5b7c855aa4b296cde6d197309ad4600910522cd628ded0dc0d4a22bb6a` |
| `amospro-tutorial.adf` | `AMOSPro_Tutorial` | `Tutorial/`-Dateien, `Extra_Configs/`, `ReTokenise.AMOS` | `923107ce14aba930d4ebd254105b27e30e72836a7827c8fa2e4a4b4d638db251` |
| `amospro-examples.adf` | `AMOSPro_Examples` | `Examples/`-Beispielprogramme, `Iff/`, `Objects/`, `Samples/`, `Music/` | `1637c35d21947d91b9bea252685923722810c5beb826ade51d5a2153c7462ac4` |
| `amospro-productivity1.adf` | `AMOSPro_Productivity1` | `Equates/`, `Planet_Zybex/`, `Fileo'fax.AMOS`, `Menu_Editor.AMOS`, `Quatro.AMOS`, `SuperBlockout.AMOS` | `77574cc9bf38f5f1a7862749745d6cb104b1b65924fed39eb25df08e0019b4c1` |
| `amospro-productivity2.adf` | `AMOSPro_Productivity2` | `Procedures/`, `Wonderland/`, `Font8x8_Editor.AMOS`, `IFF_Compactor.AMOS` | `137dcf0a7ceedfe72044d2c9c9b767ec5615b98dcc509be573d9d711865c2e2d` |
| `amospro-compiler.adf` | `AMOSPro_Compiler` | `Compiler_Shell.AMOS`, `Tiny_Shell.AMOS`, `Compiler_Shell` (+`.info`), `AMOSPro_Help/Compiler_Help.*` | `8ec58808e4766cbdff919d3afde49bfd87dbf2ca9578693c8bcad103eefdc518` |

Hinweise zu den Inhalten:

- Die Accessoires-Diskette enthält die komplette AMOS/Accessories-Ausgabe des
  Upstream-Repositories mit Ausnahme von `Compiler_Help.Map`/`Compiler_Help.Txt`
  (diese liegen auf der Compiler-Diskette, damit alles auf 880-KiB-Disketten
  passt). `AMOSPro_Help` enthält `AMOSPro_Help.AMOS`, `.Map`, `.Txt` sowie
  `LatestNews_112.*` und `LatestNews_200.*`.
- Die Systemdiskette enthält zusätzlich zwei eigene GPL-2.0-or-later-Programme:
  `SetMap` (`tools/keymap/SetMap.s`, gebaut mit vasm) und `devs/keymaps/d`
  (erzeugt von `tools/keymap/gen_keymap.py`). `SetMap` lädt die KeyMap, hängt
  den KeyMapNode in `keymap.resource` ein und setzt die Standard-KeyMap über
  `console.device` (`CD_SETDEFAULTKEYMAP`). Die KeyMap ist eine eigenständige
  deutsche QWERTZ-Belegung (inkl. ä/ö/ü/ß, Alt/AltGr-Ebene für
  `@ { } [ ] \ | ~`); sie enthält keine Commodore-Daten.
- **Zeilenenden:** `S/startup-sequence` benutzt nur LF (`\n`). Originales
  Kickstart 1.3 nimmt ein CR (`\r`) als Zeichen des Kommandos und meldet sonst
  `Unknown command`.
- **Lizenz:** Alle AMOS-Dateien stehen unter MIT – Copyright (c) 1992 Europress
  Software, Copyright (c) 2020 Francois Lionet; Lizenztext in
  [`../licenses/AMOS-MIT.txt`](../licenses/AMOS-MIT.txt). Der 3-Byte-Patch im
  AMOSPro-Launcher ist eine Änderung an einer MIT-lizenzierten Datei; der
  Copyright-Hinweis bleibt erhalten. Die beiden oben genannten
  Zusatzprogramme auf der Systemdiskette stehen unter GPL-2.0-or-later; die
  Systemdiskette als Ganzes wird unter GPL-2.0-or-later weitergegeben. Die
  übrigen AMOS-Disks enthalten nur MIT-Dateien (Details in
  [`../THIRD-PARTY.md`](../THIRD-PARTY.md)).
- **Quelle AMOS:** <https://github.com/AOZ-Studio/AMOS-Professional-Official>,
  Commit `533b4b1f5acd604814513f78e02c7b4796cb0531`.
- Neu bauen: `python tools/build-amos-adf.py --src <Upstream-Repo oder ZIP>`
  (baut alle sieben ADFs und schreibt die JS-Einbettungen neu; braucht
  `amitools`), danach `python tools/verify-embedded.py`. Einzelne Diskette:
  `--disk accessories` (oder `system`, `tutorial`, `examples`, `productivity1`,
  `productivity2`, `compiler`). Nur die JS-Dateien aus vorhandenen ADFs neu
  schreiben: `--from-adf`.

Die Disketten werden als Base64 in `js/disk-amospro.js` sowie
`js/disk-amospro-*.js` eingebettet, damit A500 Lab auch per `file://` offline
funktioniert. Zusammen mit `hexlab.adf`, `eddy.adf`, `uedit.adf`,
`protracker23f.adf` und `protracker-examples.adf` sind sie die einzigen
erlaubten ADFs im Repository; alle anderen ADFs bleiben per `.gitignore` und
CI-Prüfung ausgeschlossen.

## `eddy.adf` - Eddy 1.01 (Freeware)

- Texteditor von Falco Kirschbein, Freeware (Weitergabe unveränderter Binaries
  ausdrücklich erlaubt; siehe `licenses/Eddy-Freeware.txt`).
- OFS, 880 KiB, Volume `ENV`, Standard-Bootblock. Inhalt: `Deutsch/Eddy`,
  `Deutsch/LiesMich.txt`, `English/Eddy`, `English/ReadMe.txt` (unverändert),
  leeres `Eddy.recent`, `README.A500LAB`, `S/startup-sequence` (`DF0:Deutsch/Eddy`).
- Volume `ENV` löst `ENV:Eddy.recent` auf das Wurzelverzeichnis auf; ohne
  `ENV:`-Assign fragt AmigaDOS unter Kickstart 1.3 sonst nach dem Volume `ENV`.
- SHA-256: `d4023b9174af3d807b7101344568984b4e632c126396f31279c2967df288d627`

## `uedit.adf` - Uedit 4.0 (Public Domain)

- Vollbild-Texteditor von Rick Stiles (Public Domain seit Juli 1992;
  `Uedit4-part1.zip`, Quelltext in `Uedit4-part2.zip`).
- OFS, 880 KiB, Volume `Uedit`, Standard-Bootblock. Inhalt: `UE` (angepasst:
  ohne `diskfont.library`, Fallback auf `graphics.library/OpenFont("topaz.font", 8)`),
  `Config!*`, `Data!`, Doku/ReadMe (ohne `Errata`, `apropos.LZH`,
  `Documentation/ManualInProgress.lha`, `libs/`), `Config!*`/`Data!` zusätzlich
  in `S/`, `README.A500LAB`, `S/startup-sequence` (`DF0:UE`).
- Patchdetails: `tools/build-bundled-adf.py` (`UEDIT_PATCHES`) und
  `licenses/Uedit-PublicDomain.txt`; gepatchte `UE`-SHA-256
  `e26ec51d229658715db3e56b5054b14da4ab24f6e3fac2d2556eb43df60552f4`.
- SHA-256: `f0dce3665e1103454935b4b609905c5a48b35bfc2b5d1584b3e10792e2e6b0a5`

## `protracker23f.adf` - ProTracker 2.3F (BSD-3-Clause)

- 4-Kanal-MOD-Tracker von Olav Sørensen, BSD-3-Clause
  (`licenses/ProTracker-BSD-3-Clause.txt`, Quelltext
  <https://github.com/8bitbubsy/pt23f>).
- OFS, 880 KiB, Volume `ProTracker`, Standard-Bootblock. Inhalt: `PT2.3F`,
  `PT.HELP`, `ReadMe.txt` (aus `PT23F.LHA`), `PT.Config-00` (aus dem offiziellen
  `PT23F.ADF`), leere Ordner `modules/` und `songs/`, `LICENSE.BSD`,
  `README.A500LAB`, `S/startup-sequence` (`DF0:PT2.3F`). Keine vorbelegten
  Samples oder Demo-MODs.
- SHA-256: `989e4230dcf2138d8ade482b343ee7f09e7a149b8ab5610e50a4027bf5b25a8d`

## `protracker-examples.adf` - ProTracker 2.3F Examples (Demo + Public Domain)

- Eigene Zusatzdiskette zur ProTracker-2.3F-Diskette, in der Bibliothek unter
  derselben Karte „ProTracker 2.3F“ als Zeile **Examples** geführt. Volume
  `Examples`; zum Laden ProTracker von DF0 starten, Examples in DF1 einlegen
  und im Disk-Op-Bildschirm `DF1` wählen.
- Enthält das eigene Demo-MOD `mod.a500lab_demo` („A500 Lab Demo“,
  GPL-2.0-or-later, 19.552 Bytes, 4 Kanäle, 7 beschriftete Samples, 8 Patterns,
  ca. 77 s), deterministisch erzeugt von `make_demo_mod()` in
  `tools/build-bundled-adf.py`; keine fremden Samples oder Melodien.
- Enthält fünf unveränderte Public-Domain-MODs von Boris M. Lorenz
  („Phat-n-Phunky“) aus Aminet `mods/sets/retro05.lha`, `retro07.lha` und
  `retro08.lha`: `mod.revelate!`, `mod.steinbert_alein`,
  `mod.trancedance_true`, `mod.weissbrot_blues`, `mod.barnards_star`.
  Lizenz laut `distrib.readme` der Pakete: rein PUBLIC DOMAIN, Änderungen an
  Arrangement/Samples nur mit Nennung des Urhebers, kommerzielle Nutzung
  ausgeschlossen. Die Dateien bleiben unverändert; Urheber wird auf der
  Diskette genannt. Original-Readmes liegen als `Retro05.readme`,
  `Retro07.readme`, `Retro08.readme` bei.
- Weitere Dateien: `README.A500LAB`, `LICENSE.TXT` (entspricht
  `licenses/ProTracker-Examples.txt`), `LICENSE.GPL` (GPL-2.0-Wortlaut für
  das Demo-MOD). Nicht startbar (Daten-Diskette ohne `S/startup-sequence`).
- SHA-256: `68cf67c05e6907dc10a3be20bacd73ba8e615cac173d2fb31bebfab770a5745f`

Neu bauen (Eddy, Uedit, ProTracker 2.3F, ProTracker Examples):
`python tools/build-bundled-adf.py --title all` (lädt die Quellen mit
SHA-256-Prüfung in einen Temp-Cache, braucht `amitools` und `7z`; schreibt
ADFs und JS-Einbettungen neu), danach `python tools/verify-embedded.py`. Nur
die JS-Dateien aus vorhandenen ADFs: `--from-adf`. FreePaint (37 ETA, nicht
Public Domain, nur unveränderte Weitergabe unter Bedingungen) wird erst nach
schriftlicher Freigabe des Rechteinhabers gebündelt; die Test-ADFs unter
`tests/tmp/` sind nicht Teil des Repositories.
