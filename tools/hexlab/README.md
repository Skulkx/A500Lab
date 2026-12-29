# HexLab – Quellen

Eigene Amiga-Software (GPL-2.0-or-later), die als `disks/hexlab.adf` und
`js/disk-hexlab.js` mitgeliefert wird. Beschreibung und Bedienung:
[`docs/hexlab.md`](../../docs/hexlab.md).

| Datei | Inhalt |
|---|---|
| `hexlab.c` | HexLab 1.0: Screen/Fenster, Zell-Renderer, Hex-Ansicht, Scan-Engine, Snapshots, Muster-Parser/-Suche, Aufgabenliste, Eingabe-Prompts |
| `hexlab_demo.c` | Demo-Ziel `HexLabDemo` (freistehend, ohne Startup; Zustand auf dem Prozess-Stack) |
| `font8x8.h` | 8×8-Zeichensatz (ASCII aus `font8x8_basic.h`, Public Domain; Umlaute/ß eigene Ergänzung) |

## Bauen

Voraussetzungen (nur zum Bauen, nicht zum Betrieb):

- vbcc mit m68k-kick13-Ziel (`vc`, `vlink`, `targets/m68k-kick13/lib`,
  z. B. `vbcc_win_x64.zip` + `vbcc_target_m68k-amiga.lha` von Aminet)
- NDK-Include-Header (`intuition/intuition.h` usw., z. B. `NDK3.2.lha` von Aminet)
- Python 3 mit `amitools` (`pip install amitools`)

Aus dem Projektverzeichnis:

```powershell
python tools/build-hexlab-adf.py --build `
  --vbcc C:\path\to\vbcc --ndk C:\path\to\ndk\include
```

Das Skript kompiliert `hexlab.c` mit `vc +kick13` zu `HexLab`, kompiliert
`hexlab_demo.c` und linkt es ohne `startup.o` mit `vlink` zu `HexLabDemo`
(erste Funktion `demo_entry` liegt bei Offset 0), packt beides mit
`patterns/user.hpat`, `README` und `S/startup-sequence` (`DF0:HexLab`) in eine
OFS-ADF (Volume `HLabDisk`) und schreibt `js/disk-hexlab.js` mit Base64,
CRC32 und SHA-256. `--from-adf` erzeugt nur das JS neu.

Zum Debuggen kann `hexlab.c` mit `-DHL_DEBUG` gebaut werden; dann schreibt
HexLab bei jedem `DBG(...)` eine Datei `DF0:HLnn.LOG` auf die Diskette (nicht
für die ausgelieferte ADF verwenden).

## Lizenz

Copyright (C) 2026 die A500-Lab-Autoren, GPL-2.0-or-later (siehe `LICENSE`
und `licenses/GPL-2.0.txt`). Die ASCII-Glyphen in `font8x8.h` stammen aus
`font8x8_basic.h` von Daniel Hepper (Public Domain).
