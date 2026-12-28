# Drittkomponenten und Lizenzen

Das Gesamtprojekt „A500 Lab“ steht unter **GPL-2.0-or-later** (SPDX:
`GPL-2.0-or-later`), Copyright (C) 2026 die A500-Lab-Autoren. Der vollständige
Lizenztext der GNU GPL v2 liegt in [`LICENSE`](LICENSE) und
[`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt). Eigener Code (alles außerhalb
von `sae/`, der eingebetteten KickSlopStart-Daten, der eingebetteten
Laufwerks-Samples und der eingebetteten AMOS-Diskette; ausgenommen ist auch
der KickSlopStart-Patch `tools/patches/kickslopstart-relmouse.patch`, der wie
KickSlopStart selbst unter MIT steht) trägt denselben Lizenzhinweis in den
Dateiköpfen.

## Prüfstand (GitHub-Veröffentlichung, 28.12.2026)

- Im Repository und in der gesamten Git-Historie liegen **keine** originalen
  Kickstart-ROMs, Workbench-/Spiele-ADFs oder anderen Amiga-Images
  (`.rom`, `.adf`, `.adz`, `.dms`, `.hdf`, `.ipf`, `.scp`).
- Die eingebetteten Drittinhalte sind per SHA-256 geprüft:
  `python tools/verify-embedded.py` (KickSlopStart-ROM, fünf WAV-Samples,
  AMOS-Professional-2.0-Diskette).
- Einzige ADF im Repository ist die MIT-lizenzierte, mitgelieferte
  `disks/amospro-2.0.adf` (Ausnahme in `.gitignore` und CI-Prüfung; alle
  anderen ADFs bleiben ausgeschlossen).
- `sae/` entspricht dem Upstream-Commit; einzige Abweichung ist der in
  `sae/PATCHES.md` dokumentierte Patch P2 in `sae/audio.js` (löst P1 ab;
  gegen den Upstream-Stand geprüft). `db/aros-*.bin` aus dem
  Upstream-Repository wurde nicht übernommen.
- Das eingebettete KickSlopStart-ROM ist ein eigener Build aus dem
  v0.2.74-Quellstand mit dem dokumentierten Patch
  `tools/patches/kickslopstart-relmouse.patch` (Details unten). Die
  AMOS-Diskette enthält zusätzlich zu den MIT-lizenzierten AMOS-Dateien zwei
  eigene GPL-2.0-or-later-Programme (`SetMap` und `devs/keymaps/d`, Quellen in
  `tools/keymap/`).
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

## AMOS Professional 2.0 (mitgelieferte Diskette)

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
- **Ort im Projekt:** `disks/amospro-2.0.adf` (startbare OFS-Diskette,
  901.120 Bytes, SHA-256 `000bac415f8f21831362fa0a2560a6e6bcefefe551d460adf8e764b4c8f01b67`)
  und als Base64 eingebettet in `js/disk-amospro.js` (erzeugt mit
  `tools/build-amos-adf.py`). Es ist die einzige ADF im Repository
  (Ausnahme in `.gitignore` und CI-Prüfung).
- **Inhalt der Diskette:** AMOSPro-Launcher, `APSystem/` (Editor,
  `AMOS.library`, `AMOSPro.Lib`, Compiler-Kern `APCmp`, Ressourcen),
  Konfigurationen (`Editor_Config.AMOS`, `Interpreter_Config`,
  `AMOSPro_Interpreter_Config`, `AMOSPro_Compiler_Config`),
  `libs/amos.library`, `S/startup-sequence` (`DF0:SetMap` und
  `DF0:AMOSPro`, nur LF-Zeilenenden) und sieben Accessoires (AMAL-Editor,
  Object-Editor, Sample-Bank-Maker, Resource-Bank-Maker, Font-, IFF- und
  Menu-Editor). Nicht enthalten (kein Platz auf einer 880-KiB-Diskette):
  Tutorial, Examples, Productivity 1/2 und die Hilfedateien.
- **Eigene Zusatzdateien (nicht von AMOS, GPL-2.0-or-later):**
  `SetMap` (`tools/keymap/SetMap.s`, gebaut mit vasm, 544 Bytes) und
  `devs/keymaps/d` (deutsche QWERTZ-KeyMap, erzeugt von
  `tools/keymap/gen_keymap.py`). Beide Programme sind eigenständig und
  enthalten keinen Commodore-Code; sie werden von `tools/build-amos-adf.py`
  mit auf die Diskette gelegt. Die AMOS-Dateien selbst bleiben unter der
  MIT-Lizenz; die Diskette als Ganzes wird unter GPL-2.0-or-later
  weitergegeben (MIT ist mit GPL v2 kompatibel).
- **Marke:** AMOS ist ein Produktname von François Lionet/Europress Software;
  die MIT-Lizenz gewährt keine Markenrechte. Die AMOS-Dateien werden
  unverändert als mitgelieferte Entwicklungsdiskette verwendet.

## e486-web (nur Vorbild)

<https://github.com/jandej/e486-web> diente ausschließlich als Ideenvorlage für
die Gestaltung („Hardware-Labor“ mit CRT-Monitor, interaktivem Mainboard und
Bibliothek). Es wurde **kein Code** übernommen; die Oberfläche ist vollständig
eigenständig geschrieben.

## Nicht im Repository

Originale Kickstart-ROMs, Workbench- oder Spiele-ADFs sowie andere
urheberrechtlich geschützte Amiga-Images sind **nicht** Teil dieses
Repositories (siehe `.gitignore`) und dürfen auch nicht eingecheckt werden.
Einzige ADF im Repository ist die MIT-lizenzierte, mitgelieferte
`disks/amospro-2.0.adf`.
Für Tests verwendete eigene Images liegen außerhalb des Projektordners.
