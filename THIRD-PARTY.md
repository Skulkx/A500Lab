# Drittkomponenten und Lizenzen

Das Gesamtprojekt „A500 Lab“ steht unter **GPL-2.0-or-later** (SPDX:
`GPL-2.0-or-later`). Der vollständige Lizenztext liegt in
[`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt). Eigener Code (alles außerhalb
von `sae/` und der eingebetteten KickSlopStart-Daten) trägt denselben
Lizenzhinweis in den Dateiköpfen.

## Scripted Amiga Emulator (SAE)

- **Upstream:** <https://github.com/naTmeg/ScriptedAmigaEmulator>
- **Commit:** `8ebce7b8beb9ebe243e5ea7b5150b3f16f665303` (Version 0.9.20, Stand 27.12.2026)
- **Ort im Projekt:** `sae/` (unverändert übernommen, siehe `sae/VERSION` und `sae/PATCHES.md`)
- **Lizenz:** GPL-2.0-or-later (SPDX-Lizenzkennung im Upstream-Repository)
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
- **ROM (eingebettet):** `KickSlopStart-v0.2.74.rom`, 262.144 Bytes
  - SHA-256: `0f92627384790fcea2cdb779cb52acf748c7be94468a8b6dad4f5dc2768f5f80`
  - geprüft gegen die `SHA256SUMS` des GitHub-Releases
  - liegt als Base64 in [`js/rom-kickslop.js`](js/rom-kickslop.js), erzeugt mit
    `tools/embed-rom.py`
- **ADF (nicht im Repository):** `KickSlopStart-v0.2.74.adf`, 901.120 Bytes
  - SHA-256: `af0f1ac7f1ac0ce2b461f0ebeb67b828f4de25afd2740c0f4d858f0696f75850`
  - dient nur als Testmedium (Soft-Kick-/Diagnose-Diskette)

KickSlopStart enthält keinen Commodore-Code und ist kein originales
Kickstart-ROM. Amiga und Kickstart sind Marken ihrer jeweiligen Inhaber; dieses
Projekt steht in keiner Verbindung zu ihnen.

## e486-web (nur Vorbild)

<https://github.com/jandej/e486-web> diente ausschließlich als Ideenvorlage für
die Gestaltung („Hardware-Labor“ mit CRT-Monitor, interaktivem Mainboard und
Bibliothek). Es wurde **kein Code** übernommen; die Oberfläche ist vollständig
eigenständig geschrieben.

## Nicht im Repository

Originale Kickstart-ROMs, Workbench- oder Spiele-ADFs sowie andere
urheberrechtlich geschützte Amiga-Images sind **nicht** Teil dieses
Repositories (siehe `.gitignore`) und dürfen auch nicht eingecheckt werden.
Für Tests verwendete eigene Images liegen außerhalb des Projektordners.
