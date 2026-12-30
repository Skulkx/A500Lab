# Drittkomponenten und Lizenzen

Das Gesamtprojekt „A500 Lab“ steht unter **GPL-2.0-or-later** (SPDX:
`GPL-2.0-or-later`), Copyright (C) 2026 die A500-Lab-Autoren. Der vollständige
Lizenztext der GNU GPL v2 liegt in [`LICENSE`](LICENSE) und
[`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt). Eigener Code (alles außerhalb
von `sae/`, der eingebetteten KickSlopStart-Daten, der eingebetteten
Laufwerks-Samples, der eingebetteten AMOS-Disketten, der eingebetteten
weiteren Disketten (Eddy, Uedit, ProTracker 2.3F, ProTracker Examples; deren
Public-Domain-MODs stehen unter den Bedingungen von Boris M. Lorenz) und der
eingebetteten AROS-ROMs; ausgenommen ist auch der KickSlopStart-Patch
`tools/patches/kickslopstart-relmouse.patch`, der wie KickSlopStart selbst
unter MIT steht) trägt denselben Lizenzhinweis in den Dateiköpfen. Die
HexLab-Quellen (`tools/hexlab/`, Diskette `disks/hexlab.adf`) sind eigene
Software der A500-Lab-Autoren unter GPL-2.0-or-later; die HexLab-Schrift
enthält ASCII-Glyphen aus `font8x8_basic` (Public Domain, Daniel Hepper).

## Prüfstand (GitHub-Veröffentlichung, 28.12.2026)

- Im Repository und in der gesamten Git-Historie liegen **keine** originalen
  Kickstart-ROMs, Workbench-/Spiele-ADFs oder anderen Amiga-Images
  (`.rom`, `.adf`, `.adz`, `.dms`, `.hdf`, `.ipf`, `.scp`).
- Die eingebetteten Inhalte sind per SHA-256 geprüft:
  `python tools/verify-embedded.py` (KickSlopStart-ROM, AROS-ROMs, fünf
  WAV-Samples, sieben AMOS-Professional-2.0-Disketten, HexLab-Diskette sowie
  die Disketten Eddy, Uedit, ProTracker 2.3F und ProTracker 2.3F Examples).
- ADFs im Repository sind ausschließlich die MIT-lizenzierten,
  mitgelieferten AMOS-Disketten `disks/amospro-2.0.adf` sowie
  `disks/amospro-{accessories,tutorial,examples,productivity1,productivity2,compiler}.adf`,
  die eigene, GPL-2.0-or-later-lizenzierte `disks/hexlab.adf` und die vier
  weiteren mitgelieferten Disketten `disks/eddy.adf` (Freeware),
  `disks/uedit.adf` (Public Domain), `disks/protracker23f.adf`
  (BSD-3-Clause) und `disks/protracker-examples.adf` (eigenes Demo-MOD unter
  GPL-2.0-or-later sowie fünf Public-Domain-MODs; Ausnahmen in `.gitignore`
  und CI-Prüfung; alle anderen ADFs bleiben ausgeschlossen).
- `sae/` entspricht dem Upstream-Commit; einzige Abweichung ist der in
  `sae/PATCHES.md` dokumentierte Patch P2 in `sae/audio.js` (löst P1 ab;
  gegen den Upstream-Stand geprüft). `db/aros-*.bin` aus dem
  Upstream-Repository wurde nicht übernommen.
- Das eingebettete KickSlopStart-ROM ist ein eigener Build aus dem
  v0.2.74-Quellstand mit dem dokumentierten Patch
  `tools/patches/kickslopstart-relmouse.patch` (Details unten). Die
  AMOS-Systemdiskette enthält zusätzlich zu den MIT-lizenzierten AMOS-Dateien
  zwei eigene GPL-2.0-or-later-Programme (`SetMap` und `devs/keymaps/d`,
  Quellen in `tools/keymap/`).
- Lizenztexte: `LICENSE` = `licenses/GPL-2.0.txt` (kanonischer GPL-2.0-Text
  der FSF), `licenses/KickSlopStart-MIT.txt` = Upstream-Lizenz von
  KickSlopStart.

## Scripted Amiga Emulator (SAE)

- **Upstream:** <https://github.com/naTmeg/ScriptedAmigaEmulator>
- **Commit:** `8ebce7b8beb9ebe243e5ea7b5150b3f16f665303` (Version 0.9.20, Stand 27.12.2026)
- **Ort im Projekt:** `sae/` (übernommen bis auf den dokumentierten Patch P2 in `sae/audio.js`, der P1 ablöst; siehe `sae/VERSION` und `sae/PATCHES.md`)
- **Lizenz:** GPL-2.0-or-later – im Upstream-Repository deklariert über
  `package.json` (`"license": "GPL-2.0-or-later"`) und die Dateiköpfe
  („GNU General Public License … version 2 … or (at your option) any later
  version“). Eine eigene `LICENSE`-Datei liegt im Upstream nicht bei (GitHub
  zeigt deshalb keine Lizenz an); der Lizenztext ist dort als `gpl.htm`
  beigelegt. Im Projekt gilt der kanonische Text in `LICENSE`.
- **Copyright:** Copyright (C) 2012 Rupert Hausberger
- **Lizenztext:** [`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt)
- **Herkunft von `js/crc32.js`:** Die CRC32-Berechnung stammt aus `example.js`
  des SAE-Projekts (nicht aus dem Kern) und wurde mit GPL-Hinweis in eine
  eigene Hilfsdatei übernommen.

Die Dateiköpfe in `sae/*.js` sind unverändert erhalten. Nicht übernommen
wurden die Test- und Demo-Dateien des Upstream-Repositories sowie `db/aros-*.bin`.

## KickSlopStart

- **Upstream:** <https://github.com/Thaolia/KickSlopStart>
- **Release:** `v0.2.74` (veröffentlicht am 27.12.2026)
- **Lizenz:** MIT – Copyright (c) 2026 Thaolia
- **Lizenztext:** [`licenses/KickSlopStart-MIT.txt`](licenses/KickSlopStart-MIT.txt)
- **ROM (eingebettet):** `KickSlopStart-v0.2.74-a500lab.rom`, 262.144 Bytes
  – eigener Build aus dem Quellstand `v0.2.74` mit dem unten beschriebenen
  A500-Lab-Patch; **nicht** das unveränderte Release-ROM.
  - SHA-256: `020056d0432da986700e58d989a530692fb9dffc6d194c8e908872f8629649f9`
  - unverändertes Release `KickSlopStart-v0.2.74.rom`: SHA-256
    `0f92627384790fcea2cdb779cb52acf748c7be94468a8b6dad4f5dc2768f5f80`
    (geprüft gegen `SHA256SUMS`). Der Quellstand v0.2.74 ließ sich mit vasm
    2.0g/vlink 0.18a (Release nutzt vasm 2.0f/vlink 0.18) byteidentisch
    reproduzieren; erst der Patch ändert das ROM.
  - **A500-Lab-Patch:** [`tools/patches/kickslopstart-relmouse.patch`](tools/patches/kickslopstart-relmouse.patch)
    (Änderung in `src/exec/gameport.s`, `gp_emit`: `RAWMOUSE`-Events setzen
    zusätzlich `IEQUALIFIER_RELATIVEMOUSE` `$8000` sowie
    `IEQUALIFIER_LEFTBUTTON`/`RIGHTBUTTON`/`MIDBUTTON`
    `$4000`/`$2000`/`$1000` in `ie_Qualifier`, außerdem wird dort ein
    kurzer `beq.s` zu `beq.w`, damit der Zweig nach dem eingefügten Block in
    Reichweite bleibt). Ohne das Relativmaus-Flag verwirft AMOS (eigener
    `IoHandler`, Priorität 100) die Mausereignisse, bevor Intuition sie sieht;
    der AMOS-Mauszeiger blieb unter KickSlopStart unsichtbar/eingefroren. Ohne
    die Tasten-Bits liest AMOS' `MBout`/`MRout` immer „nicht gedrückt“ (es
    verwendet `ie_Qualifier`, nicht `ie_Code`) – Mausbewegung ging, Klicks
    wurden ignoriert; Intuition/Workbench nutzt `ie_Code` und war nicht
    betroffen. Mit Patch funktionieren AMOS-Maus und -Klicks wie unter
    Kickstart 1.3. Der Patch ist eine eigenständige A500-Lab-Änderung und
    bewusst unter derselben MIT-Lizenz wie KickSlopStart gestellt
    (Copyright (c) 2026 die A500-Lab-Autoren); das gepatchte ROM bleibt damit
    insgesamt unter der MIT-Lizenz, die Copyright- und Lizenzhinweise von
    KickSlopStart bleiben erhalten (siehe `licenses/KickSlopStart-MIT.txt`).
  - liegt als Base64 in [`js/rom-kickslop.js`](js/rom-kickslop.js), erzeugt mit
    `tools/embed-rom.py --patch-note ...`
- **ADF (nicht im Repository):** `KickSlopStart-v0.2.74.adf`, 901.120 Bytes
  - SHA-256: `af0f1ac7f1ac0ce2b461f0ebeb67b828f4de25afd2740c0f4d858f0696f75850`
  - dient nur als Testmedium (Soft-Kick-/Diagnose-Diskette)

KickSlopStart enthält keinen Commodore-Code und ist kein originales
Kickstart-ROM. Amiga und Kickstart sind Marken ihrer jeweiligen Inhaber; dieses
Projekt steht in keiner Verbindung zu ihnen.

## AROS (mitgelieferte ROMs)

- **Upstream:** AROS Research Operating System, m68k-Nightly-Build
  `20261229` (<https://sourceforge.net/projects/aros/files/nightly2/20261229/Binaries/AROS-20261229-amiga-m68k-boot-iso.zip/download>,
  Quellen: <https://github.com/aros-development-team/AROS>).
- **Lizenz:** AROS Public License 1.1 (APL, MPL-artig). Die unveränderten
  ROM-Binaries werden als Teil eines größeren Werks (A500 Lab,
  GPL-2.0-or-later) weitergegeben; die APL bleibt für die ROMs maßgeblich.
  Lizenztext: [`licenses/AROS-APL-1.1.txt`](licenses/AROS-APL-1.1.txt)
  (aus dem Nightly-Archiv), Hinweise auf enthaltene Drittkomponenten:
  [`licenses/AROS-ACKNOWLEDGEMENTS.txt`](licenses/AROS-ACKNOWLEDGEMENTS.txt)
  (University of California Berkeley, Independent JPEG Group, FreeType,
  Catharon Productions).
- **Dateien (aus dem ISO `aros-amiga-m68k.iso`, Unterordner `boot/amiga/`):**
  - `aros-rom.bin` → eingebettet als `aros-amiga-m68k-rom.bin`, 524.288
    Bytes, SHA-256 `53093f6970720e5baf4b7dd0248a6fa35c04cc8a6c57bf6488226dff1f36f0d2`,
    CRC32 `EB463479`
  - `aros-ext.bin` → eingebettet als `aros-amiga-m68k-ext.bin`, 524.288
    Bytes, SHA-256 `3af08a1a99a5352e32916c3f3cc8276ccc0b4393b91f25b377889569b85dfd92`,
    CRC32 `A1560646`
- **Ort im Projekt:** als Base64 in [`js/rom-aros.js`](js/rom-aros.js),
  erzeugt mit `tools/embed-aros.py` (unveränderte ROMs, Quellen- und
  Lizenzhinweis im Dateikopf). Die Rohdateien `aros-*.bin` sind per
  `.gitignore` ausgeschlossen. In A500 Lab ist AROS im Reiter „Hardware“
  unter „Kickstart-ROM“ auswählbar (Standard bleibt KickSlopStart); der
  Wechsel gilt nach einem Neustart und ist als experimentell gekennzeichnet.
- **Hinweis:** AROS ist eine Marke bzw. ein Projekt seiner jeweiligen
  Urheber; dieses Projekt steht in keiner Verbindung zu ihm.

## HexLab (eigene Software, mitgelieferte Diskette)

- **Urheber/Lizenz:** Copyright (C) 2026 die A500-Lab-Autoren,
  GPL-2.0-or-later. Quellen: `tools/hexlab/hexlab.c`, `hexlab_demo.c`,
  `font8x8.h`; Bau: `tools/build-hexlab-adf.py`.
- **Ort im Projekt:** `disks/hexlab.adf` (OFS, 901.120 Bytes, Volume
  `HLabDisk`, SHA-256 `5758e89c888d9c66b0d96436766b9e6845015a52e970929d397ae5565b701821`)
  und als Base64 in [`js/disk-hexlab.js`](js/disk-hexlab.js).
- **Schrift:** `tools/hexlab/font8x8.h` enthält die ASCII-Glyphen
  0x20–0x7E aus `font8x8_basic.h` von Daniel Hepper
  (<https://github.com/dhepper/font8x8>, **Public Domain**, basierend auf dem
  IBM-VGA-Zeichensatz von Marcel Sondaar); die Umlaute ä ö ü Ä Ö Ü und ß sind
  eigene Ergänzungen unter GPL-2.0-or-later.

## Eddy 1.01 (Texteditor, mitgelieferte Diskette)

- **Upstream:** <https://aminet.net/text/edit/Eddy-1.0> (Paket
  `Eddy-1.0.lha`, SHA-256
  `7ef13a14b3fc568a1973677aed84e1e1ef9cf67fbebf2fcaf029ae7d6e1e79ae`)
- **Autor:** Falco Kirschbein
- **Lizenz:** Freeware. Die ReadMe (Abschnitt 9) erlaubt ausdrücklich:
  *"Eddy is freeware. The unmodified binaries may be used, copied and passed
  on freely. Distribution via Aminet and other archives is expressly
  permitted."* Eddy ist kein quelloffenes Projekt; es werden nur die
  unveränderten Binaries weitergegeben. Lizenz/Hinweis:
  [`licenses/Eddy-Freeware.txt`](licenses/Eddy-Freeware.txt).
- **Ort im Projekt:** `disks/eddy.adf` (OFS, 901.120 Bytes, Volume `ENV`,
  CRC32 `A68D6BBD`, SHA-256
  `d4023b9174af3d807b7101344568984b4e632c126396f31279c2967df288d627`) und als
  Base64 in [`js/disk-eddy.js`](js/disk-eddy.js); Bau:
  `tools/build-bundled-adf.py --title eddy`.
- **Inhalt:** unverändert `Deutsch/Eddy`, `Deutsch/LiesMich.txt`,
  `English/Eddy`, `English/ReadMe.txt`; dazu eigene Dateien
  (`S/startup-sequence` mit `DF0:Deutsch/Eddy`, leeres `Eddy.recent`,
  `README.A500LAB`).
- **Besonderheit ENV:** Eddy schreibt seine Liste zuletzt geöffneter Dateien
  unter Kickstart 1.3 nach `ENV:Eddy.recent`. KickSlopStart legt kein
  `ENV:`-Assign an; deshalb heißt das Volume der Diskette `ENV`, sodass
  `ENV:Eddy.recent` auf das Wurzelverzeichnis der Diskette aufgelöst wird
  (kein Requester *Please insert volume ENV*).

## Uedit 4.0 (Texteditor, mitgelieferte Diskette)

- **Upstream/Bezugsquelle:** <http://paulkienitz.net/amiga.html>
  (`Uedit4-part1.zip`, SHA-256
  `134efc21886783de0c61124c8e2d0e631dfda23d461bd1a89168c8c3445c089e`;
  Quelltext und Rechtschreibprüfung in `Uedit4-part2.zip`). Ursprünglich
  Fred-Fish-Disketten 768-770 (November 1992).
- **Autor/Rechtsstatus:** Rick Stiles, Version 4.0, **Public Domain seit Juli
  1992** (Originalhinweise: `READPlease`: *"This program was put into the
  public domain at the request of its author, Rick Stiles"*; `Config!`:
  *"Placed in the public domain July 92 Rick Stiles."*). Hinweis und
  Patchbeschreibung: [`licenses/Uedit-PublicDomain.txt`](licenses/Uedit-PublicDomain.txt).
- **Ort im Projekt:** `disks/uedit.adf` (OFS, 901.120 Bytes, Volume `Uedit`,
  CRC32 `875CA985`, SHA-256
  `f0dce3665e1103454935b4b609905c5a48b35bfc2b5d1584b3e10792e2e6b0a5`) und als
  Base64 in [`js/disk-uedit.js`](js/disk-uedit.js); Bau:
  `tools/build-bundled-adf.py --title uedit`.
- **Inhalt:** `UE`, `Config!*`, `Data!`, Doku/ReadMe (aus Platzgründen ohne
  `Errata`, `apropos.LZH`, `Documentation/ManualInProgress.lha` und `libs/`);
  `Config!*` und `Data!` liegen zusätzlich in `S/` (Uedit sucht sie in `S:`);
  eigene Dateien `S/startup-sequence` (`DF0:UE`) und `README.A500LAB`.
- **Patch an `UE` (Public Domain erlaubt Änderungen):** Uedit öffnet beim
  Start die Workbench-Bibliothek `diskfont.library` und beendet sich ohne sie
  mit Fehlercode 10. `diskfont.library` ist nicht Teil des Kickstart-ROMs bzw.
  von KickSlopStart und wird nicht mitgeliefert. Uedit nutzt `diskfont` nur
  für `OpenDiskFont` und fällt bei fehlender Bibliothek selbst auf
  `graphics.library/OpenFont("topaz.font", 8)` zurück. Daher ist `UE` an drei
  Stellen im Datei-Offset gepatcht (Details und Bytes in
  `tools/build-bundled-adf.py`, `UEDIT_PATCHES`):
  - `0x296`: Pflichtprüfung auf `diskfont.library` wird übersprungen.
  - `0x6F0`: `OpenDiskFont` wird nur bei vorhandener Bibliotheksbasis
    aufgerufen.
  - `0x4794`: `CloseLibrary` wird nur bei vorhandener Bibliotheksbasis
    aufgerufen (hier: übersprungen).
  Die gepatchte `UE` hat die SHA-256
  `e26ec51d229658715db3e56b5054b14da4ab24f6e3fac2d2556eb43df60552f4`; alle
  übrigen Dateien sind unverändert.

## ProTracker 2.3F (Tracker, mitgelieferte Diskette)

- **Upstream:** <https://github.com/8bitbubsy/pt23f> (Olav "8bitbubsy"
  Sørensen); Releases <https://16-bits.org/other.php>
  (`PT23F.LHA`, SHA-256
  `350dd2a69329cbeee1b7f66da23cf54c6df6bb02822cbd2fb65325e3cbc69a5d`, Stand
  29.12.2026; offizielles `PT23F.ADF`, SHA-256
  `408f632b2d99dcebfdd5657b89e615155cc46fac80b8c31807977f1d5702fc8e`, nur als
  Quelle für `PT.Config-00`).
- **Lizenz:** BSD-3-Clause, Copyright (c) 2020-2025 Olav Sørensen.
  Lizenztext: [`licenses/ProTracker-BSD-3-Clause.txt`](licenses/ProTracker-BSD-3-Clause.txt).
  Der Quelltext ist im obigen GitHub-Repository verfügbar.
- **Ort im Projekt:** `disks/protracker23f.adf` (OFS, 901.120 Bytes, Volume
  `ProTracker`, CRC32 `3D5062BB`, SHA-256
  `989e4230dcf2138d8ade482b343ee7f09e7a149b8ab5610e50a4027bf5b25a8d`) und als
  Base64 in [`js/disk-protracker23f.js`](js/disk-protracker23f.js); Bau:
  `tools/build-bundled-adf.py --title protracker23f`.
- **Inhalt:** `PT2.3F`, `PT.HELP`, `ReadMe.txt` (aus `PT23F.LHA`),
  `PT.Config-00` (aus dem offiziellen ADF; ohne diese Voreinstellung bleibt die
  Oberfläche nach dem Titel leer), leere Ordner `modules/` und `songs/`,
  `LICENSE.BSD`, `README.A500LAB` sowie `S/startup-sequence` (`DF0:PT2.3F`).
  Es sind keine Samples und keine Demo-MODs enthalten; `PT2.3F` selbst ist
  unverändert. Beispiel-MODs liegen auf der eigenen Zusatzdiskette
  `disks/protracker-examples.adf` (siehe unten).

## ProTracker 2.3F Examples (Zusatzdiskette mit MOD-Beispielen)

- **Zugehörigkeit:** Eigene Zusatzdiskette zur ProTracker-2.3F-Diskette, in
  der Bibliothek unter der Karte „ProTracker 2.3F“ als Zeile **Examples**
  geführt.
- **Ort im Projekt:** `disks/protracker-examples.adf` (OFS, 901.120 Bytes,
  Volume `Examples`, CRC32 `45CF2372`, SHA-256
  `68cf67c05e6907dc10a3be20bacd73ba8e615cac173d2fb31bebfab770a5745f`) und als
  Base64 in [`js/disk-protracker-examples.js`](js/disk-protracker-examples.js);
  Bau: `tools/build-bundled-adf.py --title protracker-examples`.
- **Eigenes Demo-MOD (GPL-2.0-or-later):** `mod.a500lab_demo` („A500 Lab
  Demo“, 19.552 Bytes, 4 Kanäle, 7 beschriftete Samples, 8 Patterns, ca. 77 s,
  SHA-256
  `a9613403ae13311e0bca4ee4214b63e55a8c82f192f1383a7c63f2a4a0fb4714`).
  Es wird deterministisch von `make_demo_mod()` in
  `tools/build-bundled-adf.py` synthetisiert (eigene Samples und Notenfolge,
  keine fremden Inhalte) und steht unter GPL-2.0-or-later wie das
  Gesamtprojekt; Copyright (C) 2026 die A500-Lab-Autoren.
- **Fünf Public-Domain-MODs von Boris M. Lorenz („Phat-n-Phunky“),**
  unverändert aus drei Aminet-Paketen:

  | Datei auf der Diskette | Quellpaket | Bytes | SHA-256 |
  |---|---|---:|---|
  | `mod.revelate!` | `mods/sets/retro05.lha` | 142.884 | `7ec0cf7be5b1e10ac205b0513215c1061c640a6e4c52eb188879be74e4ea4df1` |
  | `mod.steinbert_alein` | `mods/sets/retro05.lha` | 74.724 | `5859e2c1ceae2add354e17fc033656f74869b9b38050efa401e7dde6a22c2452` |
  | `mod.trancedance_true` | `mods/sets/retro07.lha` | 153.250 | `799a7264d96dba88ccaeddeb9521c8e1c2b0f96039ca3b48a974776415125db9` |
  | `mod.weissbrot_blues` | `mods/sets/retro07.lha` | 147.676 | `4db01a4e4e192e1ca780bcf71f2ded817177f2667ab631e213d04b1715247486` |
  | `mod.barnards_star` | `mods/sets/retro08.lha` | 123.388 | `1274bfe8d24af948b13792e15efda6fae7a3e08f71d3c9a7bc193800cd1668c5` |

  Quellen: <https://aminet.net/mods/sets/retro05>,
  <https://aminet.net/mods/sets/retro07>, <https://aminet.net/mods/sets/retro08>
  (`retro05.lha` SHA-256
  `824853912cee3cd34e640f49abfaea1e1612da87b09c6bfa832a556067d9ec79`,
  `retro07.lha` `bcdc7a901444ad73afacdcfce760ffe087e9acbca4ea7aed88ee3ec60af6497e`,
  `retro08.lha` `9d130e8a9abb72c02c208f13a2223461a82b338d5dbbf2563f54738664f52c95`).
- **Lizenz der PD-MODs:** Laut `distrib.readme` der drei Pakete sind die
  Module *„herewith purely PUBLIC DOMAIN“*; Änderungen an Arrangement oder
  Samples in einer weitergegebenen Aufnahme sind nur mit Nennung des
  Urhebers erlaubt, kommerzielle Nutzung ist ausgeschlossen. Die Dateien
  werden unverändert weitergegeben, der Urheber wird auf der Diskette
  (`README.A500LAB`, `Retro05.readme`, `Retro07.readme`, `Retro08.readme`)
  genannt, und die Diskette wird nicht kommerziell eingesetzt. Vollständige
  Hinweise, Originalzitat und Hashes: [`licenses/ProTracker-Examples.txt`](licenses/ProTracker-Examples.txt);
  die Original-Readmes liegen zudem auf der Diskette.
- **Weitere Inhalte:** `README.A500LAB`, `LICENSE.TXT` (entspricht
  `licenses/ProTracker-Examples.txt`), `LICENSE.GPL` (vollständiger
  GPL-2.0-Wortlaut für das eigene Demo-MOD), `Retro05.readme`,
  `Retro07.readme`, `Retro08.readme` sowie die sechs MOD-Dateien im
  Wurzelverzeichnis.

## Laufwerks-Sounds aus WinUAE/FS-UAE („Improved drive sounds“)

- **Upstream (Bezugsquelle):** <https://github.com/FrodeSolheim/fs-uae/tree/main/od-win32/resources>
  - `drive_click.wav`, `drive_spin.wav`, `drive_spinnd.wav`, `drive_startup.wav`,
    `drive_snatch.wav`
- **Byteidentisch in:** WinUAE (<https://github.com/tonioni/WinUAE/tree/master/od-win32/resources>)
  und Amiberry (<https://github.com/BlitterStudio/amiberry/tree/master/data/floppy_sounds>);
  geprüft per SHA-256 gegen die Dateien aus allen drei Repositories.
- **Lizenz:** GPL-2.0-or-later (FS-UAE: COPYING GPL-2.0, Programmhinweis
  „either version 2 of the License, or (at your option) any later version“;
  WinUAE: COPYING GPL-2.0). Damit kompatibel zur Gesamtlizenz dieses Projekts.
  Lizenztext: [`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt).
- **Urheber:** WinUAE – Copyright James Bagg und Toni Wilen (`driveclick.cpp`:
  „Copyright 2004 James Bagg, Toni Wilen“); FS-UAE – Copyright Frode Solheim.
- **Format:** WAV, PCM, mono, 16 Bit, 44.100 Hz.
- **Dateien (Größe, Frames, SHA-256):**

| Schlüssel | Datei | Bytes | Frames | SHA-256 |
|---|---|---:|---:|---|
| `click` | `drive_click.wav` | 17.998 | 8.977 | `5af419a5d606a1f0c23205f1f0a3ae27718bf0c01ad8bcc77b539e186280bc5e` |
| `spin` | `drive_spin.wav` | 20.180 | 10.068 | `b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b` |
| `spinnd` | `drive_spinnd.wav` | 20.180 | 10.068 | `b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b` |
| `startup` | `drive_startup.wav` | 43.492 | 21.724 | `db98bbdea142379ed60466cd3a9d8d0160f91d9549cf155e8f320d7d1ddde29c` |
| `snatch` | `drive_snatch.wav` | 39.828 | 19.892 | `d533bf4c79ddbc73d2c7a7eeb4be3107507b3160ad5b75ceaec87c00fe0f4de8` |

- **Ort im Projekt:** als Base64 eingebettet in
  [`js/sounds-floppy.js`](js/sounds-floppy.js), erzeugt mit
  `tools/embed-sounds.py` (prüft Größe, WAV-Format und SHA-256). Die WAV-Dateien
  selbst werden nicht mitversioniert; die abspielende Logik steht in
  `js/hardware-sound.js`.
- **Hinweise:** `drive_spin.wav` und `drive_spinnd.wav` sind im Upstream-Satz
  byteidentisch (gleiche SHA-256). Das Ein-/Auswurf-Geräusch (Rastklang) ist
  **nicht** Teil dieses Soundsatzes; es wird in `js/hardware-sound.js` weiterhin
  kurz mit WebAudio synthetisiert. Der Zustandsautomat (Motor an/aus, `snatch`,
  `startup`, `spin`/`spinnd`, Klick-Tabelle je Spur) ist eine eigenständige
  JavaScript-Umsetzung nach dem Vorbild von `driveclick.cpp` aus
  WinUAE/FS-UAE (kein C-Code übernommen).

## Greaseweazle (nur Protokoll-/Codec-Referenz)

- **Upstream:** <https://github.com/keirf/greaseweazle> (Keir Fraser)
- **Lizenz:** Public Domain / Unlicense (<https://unlicense.org>)
- **Verwendung:** Kein Code übernommen. Die Greaseweazle-Anbindung in
  `js/greaseweazle.js` (USB-CDC-Befehlssatz, Flux-Stream-Kodierung,
  Flux-PLL und AmigaDOS-MFM-Codec) ist eine eigenständige JavaScript-Umsetzung
  nach den öffentlichen Referenzen des Projekts (`greaseweazle/usb.py`,
  `codec/amiga/amigados.py`, `codec/ibm/ibm.py`, `track.py`). Die
  Kompatibilität des Codecs mit der Referenz (Rohspur-Bytes, Sektor-Dekodierung
  unter Jitter) wurde per Kreuzvergleich geprüft, siehe
  `docs/testprotokoll.md`.
- **Hardware:** Greaseweazle ist ein separates Open-Hardware-Projekt; dieses
  Repository enthält weder Firmware noch Schaltplandaten.

## AMOS Professional 2.0 (mitgelieferte Disketten)

- **Upstream:** <https://github.com/AOZ-Studio/AMOS-Professional-Official>
  (offizielles Repository von François Lionet / AOZ Studio)
- **Commit:** `533b4b1f5acd604814513f78e02c7b4796cb0531` (Stand 01.05.2020)
- **Lizenz:** MIT – Copyright (c) 1992 Europress Software, Copyright (c) 2020
  Francois Lionet. Lizenztext: [`licenses/AMOS-MIT.txt`](licenses/AMOS-MIT.txt)
  (identisch mit der `LICENSE`-Datei des Upstream-Repositories).
- **Vorgeschichte:** Am 01.12.2012 wurde der Quellcode von AMOS Professional
  als „Public Domain“ angekündigt; seit 26.04.2020 steht das offizielle
  Repository (Quellcode und Build-Baum) ausdrücklich unter der MIT-Lizenz.
  Der Bootscreen der Anwendung nennt weiterhin „© 1992 EuroPress Software
  Ltd.“ (Bedingung des Upstream-README: Copyright-Hinweis im Bootscreen und
  in den Quellen erhalten). Die Quellen von AMOS 1.x, Easy AMOS und AMOS
  Compiler wurden bereits 2000 von Clickteam unter einer BSD-artigen Lizenz
  freigegeben; sie werden hier nicht verwendet.
- **Ort im Projekt:** Sieben OFS-Disketten zu je 901.120 Bytes in `disks/`,
  als Base64 eingebettet in `js/disk-amospro.js` und
  `js/disk-amospro-*.js` (alle erzeugt mit `tools/build-amos-adf.py` aus dem
  obigen Commit). Die Systemdiskette ist startbar, die Zusatzdisketten sind
  reine Daten-Disketten mit den Volume-Namen, nach denen AMOS Pro fragt:

  | ADF | Volume | SHA-256 |
  |---|---|---|
  | `amospro-2.0.adf` | `AMOSPro` | `4a55845a13c1392491e7ac0a039020fb7c7da59278bd2ed04f162be7afb1eb43` |
  | `amospro-accessories.adf` | `AMOSPro_Accessories` | `37ff7a5b7c855aa4b296cde6d197309ad4600910522cd628ded0dc0d4a22bb6a` |
  | `amospro-tutorial.adf` | `AMOSPro_Tutorial` | `923107ce14aba930d4ebd254105b27e30e72836a7827c8fa2e4a4b4d638db251` |
  | `amospro-examples.adf` | `AMOSPro_Examples` | `1637c35d21947d91b9bea252685923722810c5beb826ade51d5a2153c7462ac4` |
  | `amospro-productivity1.adf` | `AMOSPro_Productivity1` | `77574cc9bf38f5f1a7862749745d6cb104b1b65924fed39eb25df08e0019b4c1` |
  | `amospro-productivity2.adf` | `AMOSPro_Productivity2` | `137dcf0a7ceedfe72044d2c9c9b767ec5615b98dcc509be573d9d711865c2e2d` |
  | `amospro-compiler.adf` | `AMOSPro_Compiler` | `8ec58808e4766cbdff919d3afde49bfd87dbf2ca9578693c8bcad103eefdc518` |

  Zusammen mit der eigenen HexLab-Diskette sowie den Disketten Eddy, Uedit,
  ProTracker 2.3F und ProTracker Examples sind dies die einzigen erlaubten
  ADFs im Repository (Ausnahmen in `.gitignore` und CI-Prüfung).
- **Inhalt der Systemdiskette (`amospro-2.0.adf`):** AMOSPro-Launcher,
  `APSystem/` (Editor, `AMOS.library`, `AMOSPro.Lib`, Compiler-Kern `APCmp`,
  Ressourcen), Konfigurationen (`Editor_Config.AMOS`, `Interpreter_Config`,
  `AMOSPro_Interpreter_Config`, `AMOSPro_Compiler_Config`),
  `libs/amos.library`, `S/startup-sequence` (`DF0:SetMap` und
  `DF0:AMOSPro`, nur LF-Zeilenenden), die eigene deutsche Tastatur sowie wie
  bisher `Accessories/` mit den sieben Accessoires. Der AMOSPro-Launcher
  wurde dafür minimal gepatcht (MIT-Lizenz erlaubt Änderungen; der
  Copyright-Hinweis bleibt erhalten): Im Auto-Assign-Tabellenstring wurde
  `AMOSPro_Accessories:` durch `AMOSPro_AccessoryXX:` ersetzt (gleiche Länge,
  3 geänderte Bytes). Der Launcher bindet damit weiterhin `DF0:Accessories`
  unter dem harmlosen Namen `AMOSPro_AccessoryXX:` ein, überdeckt aber nicht
  mehr `AMOSPro_Accessories:`; dieser Volume-Name löst nun über die
  eingelegte Zubehördiskette auf, und AmigaDOS fragt gezielt nach der
  passenden Zusatzdiskette. Das bisherige Maus-/Editor-Verhalten der
  Systemdiskette bleibt unverändert.
- **Inhalt der Zusatzdisketten (alle unverändert aus `AMOS/` des Upstreams):**
  `accessories` enthält die acht Accessoires (AMAL-Editor, Disc Manager,
  Font-/IFF-/Menu-Editor, Object-Editor, Sample-/Resource-Bank-Maker),
  `AMOSPro_Help/` mit `AMOSPro_Help.AMOS/.Map/.Txt` und
  `LatestNews_112/200.*` sowie `System_Iffs/` (`AMOSPro.Iff`,
  `Default_Resource.Iff`, `Tutor_Buttons.Iff`); `Compiler_Help.Map/.Txt`
  liegt aus Platzgründen auf der Compiler-Diskette. `tutorial` enthält
  `Tutorial/` samt `ReTokenise.AMOS`; `examples` enthält `Examples/` mit
  Grafiken, Objects, Samples und Musik; `productivity1` enthält `Equates/`,
  `Planet_Zybex/`, `Fileo'fax.AMOS`, `Menu_Editor.AMOS`, `Quatro.AMOS` und
  `SuperBlockout.AMOS`; `productivity2` enthält `Procedures/`, `Wonderland/`,
  `Font8x8_Editor.AMOS` und `IFF_Compactor.AMOS`; `compiler` enthält
  `Compiler_Shell.AMOS`, `Tiny_Shell.AMOS`, das Binary `Compiler_Shell`
  (mit `.info`) und `AMOSPro_Help/Compiler_Help.*`.
- **Eigene Zusatzdateien (nicht von AMOS, GPL-2.0-or-later):** Nur auf der
  Systemdiskette liegen `SetMap` (`tools/keymap/SetMap.s`, gebaut mit vasm,
  544 Bytes) und `devs/keymaps/d` (deutsche QWERTZ-KeyMap, erzeugt von
  `tools/keymap/gen_keymap.py`). Beide Programme sind eigenständig und
  enthalten keinen Commodore-Code; sie werden von `tools/build-amos-adf.py`
  mit auf die Diskette gelegt. Die AMOS-Dateien selbst bleiben unter der
  MIT-Lizenz; die Systemdiskette als Ganzes wird unter GPL-2.0-or-later
  weitergegeben (MIT ist mit GPL v2 kompatibel). Die übrigen sechs
  AMOS-Disks enthalten ausschließlich MIT-lizenzierte Dateien.
- **Marke:** AMOS ist ein Produktname von François Lionet/Europress Software;
  die MIT-Lizenz gewährt keine Markenrechte. Die AMOS-Dateien werden
  unverändert als mitgelieferte Entwicklungsdisketten verwendet.

## e486-web (nur Vorbild)

<https://github.com/jandej/e486-web> diente ausschließlich als Ideenvorlage für
die Gestaltung („Hardware-Labor“ mit CRT-Monitor, interaktivem Mainboard und
Bibliothek). Es wurde **kein Code** übernommen; die Oberfläche ist vollständig
eigenständig geschrieben.

## Nicht im Repository

Originale Kickstart-ROMs, Workbench- oder Spiele-ADFs sowie andere
urheberrechtlich geschützte Amiga-Images sind **nicht** Teil dieses
Repositories (siehe `.gitignore`) und dürfen auch nicht eingecheckt werden.
ADFs im Repository sind ausschließlich die MIT-lizenzierten, mitgelieferten
AMOS-Disketten (`disks/amospro-2.0.adf` und `disks/amospro-*.adf` mit
Accessories, Tutorial, Examples, Productivity 1/2 und Compiler) sowie die
eigene, GPL-2.0-or-later-lizenzierte `disks/hexlab.adf`; dazu kommen die
eingebetteten, unveränderten AROS-ROMs (APL 1.1) in `js/rom-aros.js`.
Für Tests verwendete eigene Images (z. B. originales Kickstart 1.3) liegen
außerhalb des Projektordners.
