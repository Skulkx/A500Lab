# HexLab 1.0 – Speicher-Snapshot-, Scan- und Muster-Editor

**Stand:** 29.12.2026. HexLab ist eigene Amiga-Software (GPL-2.0-or-later),
die als startbare Diskette `disks/hexlab.adf` mitgeliefert und in
`js/disk-hexlab.js` eingebettet ist. In der Bibliothek erscheint sie als
aufklappbare Karte „HexLab 1.0“ (Badge „Mitgeliefert“, nicht löschbar).

## Was HexLab kann

- **Hex-Ansicht (F1):** 24 Zeilen × 16 Bytes mit ASCII-Spalte, Dateninspektor
  am Cursor (Byte, u16, u32, ASCII), Live-Aktualisierung, Gehe-zu-Adresse (/g),
  Byte-Suche als Hex oder `t:Text` (n/N), Lesezeichen (m/b), Quellenumschaltung
  Live-RAM / geladene Snapshot-Datei (v), RAM-Patches mit Undo (e/u),
  Diff-Überlagerung zur Scan-Baseline (d), Fenster ab Cursorseite als
  Scan-Bereich (w).
- **Hervorhebung:** Nullbytes, druckbare ASCII-Zeichen, RAM-/ROM-Zeiger
  (amber), Suchtreffer (gelb), Scan-Kandidaten (blau), Abweichungen zur
  Baseline (rot), Musterfelder (nach Feldtyp), Cursor (invers), Marker.
- **Scan-Engine (F2):** drei Bereiche – Aufgabe (alle Speicherblöcke eines
  Tasks aus `tc_MemEntry`), Fenster (zusammenhängender RAM-Bereich, 16–128 KiB,
  mit `[`/`]`), Gesamt-RAM (Wertsuche ohne Puffer).
  - Werttypen u8/s8/u16/s16/u32/s32, ausgerichtet, Big Endian; `w` schaltet
    weiter.
  - Erster Scan (`n`) mit Bedingung `=`, `!=`, `>`, `<`, Bereich `a..b` oder
    leer (unbekannter Wert; nicht bei Gesamt-RAM).
  - Folgescans (`f`): `c` geändert, `u` unverändert, `>`/`<` größer/kleiner
    als vorher, `=Wert`, `!=Wert`. Bei Aufgabe/Fenster speichert der
    Baseline-Puffer (128 KiB) den letzten Stand; nach jedem Filter werden die
    überlebenden Kandidaten (Bitset) aktualisiert.
  - Gesamt-RAM: Kandidatenliste (Adresse + Vorwert, max. 16.384); der erfasste
    Speicher der eigenen Aufgabe (HexLab) wird übersprungen.
  - Trefferliste mit Adresse, Vorher/Nachher (Hex und Dezimal), `i`/`k` und
    `,`/`.` blättern, Enter springt in die Hex-Ansicht.
- **Snapshots:** `S` speichert die Baseline eines Fenster-Scans als
  `DF0:Snapshots/<Name>.snap` (Format `HXSN`: Basisadresse, Länge, Daten, max.
  128 KiB), `L` lädt eine solche Datei als Baseline und Ansichtsquelle. Danach
  vergleicht `f` (z. B. `c`) die geladenen Werte mit dem Live-RAM.
- **Muster (F3):** eingebaute Muster `DemoWerte`, `ExecMemHeader`,
  `MsgPortKopf` und eigene Muster aus `DF0:patterns/user.hpat`. Feldtypen
  `u8 s8 u16 s16 u32 s32 char[N]`; feste Werte (`= Zahl` bzw. `= "Text"`)
  bilden den Suchanker. `s` sucht im aktiven Scan-Bereich (bzw. im geladenen
  Snapshot), `a` wendet das gewählte Muster am Cursor an, `n`/`N` wechseln
  Treffer, Enter springt in die Hex-Ansicht, Esc schaltet die Hervorhebung
  aus, `l` lädt `user.hpat` neu. Der Inspektor zeigt die dekodierten Felder
  live (z. B. `DemoWerte`: magic, health, score, ticks, name).
- **Aufgaben (F4):** Exec-Taskliste mit Namen, Typ, Zustand, Priorität,
  Speichergröße und Blöcken; Enter wählt die Scan-Aufgabe, `r` aktualisiert,
  `z` startet das Demo-Ziel erneut.
- **Hilfe (F5):** Kurzanleitung, scrollbar mit `i`/`k`.

## Demo-Ziel

`HexLab` lädt beim Start `DF0:HexLabDemo` mit `LoadSeg` und startet es per
`CreateProc` als eigenen Prozess. `HexLabDemo` ist freistehend verlinkt (ohne
vbcc-Startup, Einstieg `demo_entry` bei Offset 0), weil der per `CreateProc`
erzeugte Prozess keine CLI-Struktur hat. Der Zustand (`magic = $484C4142`,
`health`, `score`, `ticks`, `name[16]`) liegt als volatile lokale Struktur auf
dem Prozess-Stack; der Stack ist in `tc_MemEntry` enthalten und wird deshalb
vom Bereich „Aufgabe“ erfasst. `health` fällt zyklisch (100 − Takt mod 37),
`score` steigt, `name` zählt mit.

## Steuerung

- Reiter: F1–F5 oder Mausklick auf die Reiterleiste.
- Cursor/Navigation: Pfeiltasten oder `I`/`J`/`K`/`L` (in A500 Lab sind die
  Pfeiltasten standardmäßig vom Joystick-Emu an Port 1 belegt; dort Port 1
  auf „Aus“ stellen oder I/J/K/L nutzen), `,`/`.` blättert seitenweise.
- Texteingaben (Adressen, Werte, Filter, Dateinamen, Muster) laufen über
  Eingabe-Prompts mit der System-KeyMap.
- `q` beendet HexLab nach Rückfrage.

## Umsetzung

- Vorversuche mit einem kleinen Testprogramm bestätigten: eigene
  640×256-Hires-Screen mit vier Bitplanes und mitgeliefertem `CUSTOMBITMAP`,
  16 Farben per `LoadRGB4`,
  randloses Backdrop-Fenster für IDCMP. Die Screen-Bitplanes sind zugleich der
  Zeichenpuffer (kein zusätzlicher Blit nötig).
- Textausgabe über einen 80×32-Zellpuffer und eine eingebettete 8×8-Bitmap-
  schrift (`font8x8.h`: ASCII Public Domain, Umlaute/ß eigene Ergänzung,
  bereits bitgespiegelt für die Amiga-Planes). Gezeichnet werden nur
  geänderte Textzeilen (Zeilenvergleich mit dem zuletzt gezeigten Puffer).
  Fertig umgesetzte Zeichen (Zeichen + Vordergrund/Hintergrund) liegen in
  einem 512 Einträge großen Direkt-Cache als 32 Bitplan-Bytes bereit; pro
  Zelle werden nur noch 4×8 Bytes kopiert (unrolled stores), nichts mehr
  gerechnet. Zeiger-Prüfung, Scan-Kandidaten und Regionszuordnung sind
  zwischengespeichert (keine 4-fache Wertabfrage je Byte mehr).
- **Aufbau/Bedienung:** Die Oberfläche wird vor dem Laden des Demo-Ziels
  gezeichnet, damit der Bildschirm sofort erscheint; Live-Ticks zeichnen nur
  jedes zweite Intuition-Tick neu, Tasten/Maus sofort. Mausbewegungen werden
  nicht abonniert (nur Klicks).
- IDCMP: im Normalbetrieb `RAWKEY` (plus Maus, Intuition-Ticks, Aktivierung);
  KickSlopStart liefert bei gesetztem `VANILLAKEY` keine RAWKEY-Ereignisse für
  Pfeile/F-Tasten, deshalb schaltet `ModifyIDCMP` während Eingabe-Prompts auf
  `VANILLAKEY` um und danach zurück.
- Puffer: Baseline, Dateipuffer und Kandidatenliste werden per `AllocMem`
  belegt (128 KiB + 128 KiB + 16.384×8 Bytes); die Bitset-Größe ist 16 KiB.
- Kein Zugriff auf I/O oder ROM: gelesen/geschrieben wird ausschließlich
  innerhalb der RAM-Bereiche aus `SysBase->MemList`; fremde Task-Blöcke werden
  gegen diese Bereiche geprüft.

## Grenzen

- Baseline/Snapshot und Fenstergröße: max. 128 KiB; ganze-RAM-Suche: max.
  16.384 Kandidaten. Werte mit „unbekanntem Startwert“ brauchen den Bereich
  Aufgabe oder Fenster.
- Gespeicherte Snapshots sind unkomprimiert (bis 128 KiB + 52 Byte Kopf).
- Muster: max. 12 Muster, 20 Felder, 256 Bytes je Muster; der Suchanker ist
  der längste zusammenhängende feste Bytebereich (mind. 2 Bytes für die Suche).
  Keine Enums, Bitfelder, Unions oder Bedingungen.
- Ein Freezer für Spiele, die die Maschine komplett übernehmen, ist nicht
  enthalten (als v2 geplant, ggf. mit Host-Aufnahmen über die
  Debugger-Schnittstelle).
- AROS: HexLab startet und läuft unter dem mitgelieferten AROS-Nightly (Logo,
  eigener Screen, Hilfe-Text im Speicher gesehen); die Darstellung war im
  Test leicht nach links verschoben (erste Zeichenspalte angeschnitten).
  Ursache/Feinabstimmung offen; Kickstart 1.3 ist nur über die verwendeten
  V33-APIs vorbereitet, mit einem eigenen ROM nicht erneut getestet.

## Bauen

`python tools/build-hexlab-adf.py --build --vbcc <vbcc> --ndk <NDK-Include>`
baut `disks/hexlab.adf` und `js/disk-hexlab.js` (Toolchain: vbcc mit
m68k-kick13-Ziel, `vlink`, amitools). `--from-adf` schreibt nur das JS neu.
Siehe `tools/hexlab/README.md`.
