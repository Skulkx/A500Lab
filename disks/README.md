# Mitgelieferte Disketten

## `amospro-2.0.adf` – AMOS Professional 2.0

- Startbare Amiga-Diskette (OFS, 880 KiB, Standard-Bootblock,
  `S/startup-sequence` startet zuerst `DF0:SetMap` und dann `DF0:AMOSPro`)
  für KickSlopStart und für originale Kickstart-1.3-ROMs.
- Inhalt: AMOS-Editor (`AMOSPro`, `APSystem/`), Konfigurationen,
  Compiler-Kern (`APCmp`) und einige Accessories. Nicht enthalten (kein Platz
  auf einer Diskette): Tutorial, Beispiele, Productivity-Disketten und
  Hilfedateien.
- **Deutsche Tastatur:** `SetMap` (`tools/keymap/SetMap.s`, gebaut mit vasm)
  lädt `devs/keymaps/d` (erzeugt von `tools/keymap/gen_keymap.py`), hängt den
  KeyMapNode in `keymap.resource` ein und setzt die Standard-KeyMap über
  `console.device` (`CD_SETDEFAULTKEYMAP`). Die KeyMap ist eine eigenständige
  deutsche QWERTZ-Belegung (inkl. ä/ö/ü/ß, Alt/AltGr-Ebene für `@ { } [ ] \ |
  ~`); sie enthält keine Commodore-Daten. `SetMap` und die KeyMap sind eigene
  Programme unter GPL-2.0-or-later (Copyright (C) 2026 die A500-Lab-Autoren)
  und werden von `tools/build-amos-adf.py` mit auf die Diskette gelegt.
- **Zeilenenden:** `S/startup-sequence` benutzt nur LF (`\n`). Originales
  Kickstart 1.3 nimmt ein CR (`\r`) als Zeichen des Kommandos und meldet sonst
  `Unknown command`.
- **Lizenz:** Die AMOS-Dateien stehen unter MIT – Copyright (c) 1992 Europress
  Software, Copyright (c) 2020 Francois Lionet; Lizenztext in
  [`../licenses/AMOS-MIT.txt`](../licenses/AMOS-MIT.txt). Die beiden oben
  genannten Zusatzprogramme stehen unter GPL-2.0-or-later; die Diskette als
  Ganzes wird unter GPL-2.0-or-later weitergegeben (Details in
  [`../THIRD-PARTY.md`](../THIRD-PARTY.md)).
- **Quelle AMOS:** <https://github.com/AOZ-Studio/AMOS-Professional-Official>,
  Commit `533b4b1f5acd604814513f78e02c7b4796cb0531`.
- SHA-256: `000bac415f8f21831362fa0a2560a6e6bcefefe551d460adf8e764b4c8f01b67`
- Neu bauen: `python tools/build-amos-adf.py --src <Upstream-Repo oder ZIP>`
  (braucht `amitools`), danach `python tools/verify-embedded.py`.

Die Diskette wird als Base64 in `js/disk-amospro.js` eingebettet, damit A500
Lab auch per `file://` offline funktioniert. Sie ist die einzige ADF im
Repository; alle anderen ADFs bleiben per `.gitignore` und CI-Prüfung
ausgeschlossen.
