# Mitgelieferte Disketten

## `amospro-2.0.adf` – AMOS Professional 2.0

- Startbare Amiga-Diskette (OFS, 880 KiB, Standard-Bootblock,
  `S/startup-sequence` startet `DF0:AMOSPro`) für den eingebetteten
  KickSlopStart.
- Inhalt: AMOS-Editor (`AMOSPro`, `APSystem/`), Konfigurationen,
  Compiler-Kern (`APCmp`) und einige Accessories. Nicht enthalten (kein Platz
  auf einer Diskette): Tutorial, Beispiele, Productivity-Disketten und
  Hilfedateien.
- **Lizenz:** MIT – Copyright (c) 1992 Europress Software, Copyright (c)
  2020 Francois Lionet; Lizenztext in [`../licenses/AMOS-MIT.txt`](../licenses/AMOS-MIT.txt).
- **Quelle:** <https://github.com/AOZ-Studio/AMOS-Professional-Official>,
  Commit `533b4b1f5acd604814513f78e02c7b4796cb0531`.
- SHA-256: `522c64afc020b6eb3fb4e49fd9d969c4e48cf305f5593c3ddfc13cb0ae898f49`
- Neu bauen: `python tools/build-amos-adf.py --src <Upstream-Repo oder ZIP>`
  (braucht `amitools`), danach `python tools/verify-embedded.py`.

Die Diskette wird als Base64 in `js/disk-amospro.js` eingebettet, damit A500
Lab auch per `file://` offline funktioniert. Sie ist die einzige ADF im
Repository; alle anderen ADFs bleiben per `.gitignore` und CI-Prüfung
ausgeschlossen.
