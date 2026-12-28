# A500 Lab – Amiga 500 im Browser

Ein lokal laufendes „Hardware-Labor“ für den Amiga 500: Der Emulator
[SAE (Scripted Amiga Emulator)](https://github.com/naTmeg/ScriptedAmigaEmulator)
läuft mit dem freien Kickstart-Ersatz
[KickSlopStart](https://github.com/Thaolia/KickSlopStart) direkt im Browser.
Die Oberfläche ist deutsch und komplett offline nutzbar – keine CDNs, keine
externen Schriften, keine Telemetrie, kein `fetch()` für lokale Dateien.

## Starten

Es gibt zwei Wege, das Labor zu öffnen:

1. **Direkt per Doppelklick auf `index.html`** (`file://`).
   Der Ton läuft dort über `ScriptProcessorNode`, weil Browser
   `audioWorklet.addModule("sae/audio_worklet.js")` auf `file://` blockieren.
2. **Über den lokalen Server** (bindet nur an `127.0.0.1`, Basis
   `python -m http.server`):
   - Windows: `.\start.ps1` (optional `-Port 8090`, `-NoBrowser`)
   - Linux/macOS: `./start.sh` (optional Port als erstes Argument)
   - danach <http://127.0.0.1:8080/index.html> öffnen.

Voraussetzung ist lediglich ein aktueller Browser (getestet mit Chrome, Edge
und Firefox) und für den Server Python 3. Node.js wird nur für Entwicklung und
Tests gebraucht, nicht zum Betrieb.

## Stand der Umsetzung

| Phase | Inhalt | Status |
|-------|--------|--------|
| 1 | Grundgerüst: SAE-Kern, KickSlopStart eingebettet, Start/Stop/Reset, ADF für DF0 | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) |
| 2 | Bedienung: DF0/DF1, Drag & Drop, LEDs, Spur, Pause, Ton, Vollbild, Maus/Tastatur/Joystick, Fehlermeldungen | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) |
| 3 | Speichern: ADF-Bibliothek und Einstellungen in IndexedDB, geänderte ADFs sichern/exportieren | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) und [Schreibzugriffe](docs/schreibzugriffe.md) |
| 4 | Labor: CRT-Monitor, A500-Mainboard-SVG mit Chips, serielle Konsole | geplant |
| 5 | Debugger (optional) | nicht begonnen |

## Verzeichnisstruktur

```text
index.html            Oberfläche (klassische Script-Tags, keine Module)
start.ps1 / start.sh  lokaler Server (127.0.0.1, python -m http.server)
css/app.css           Gestaltung
js/app.js             Start und Verdrahtung der Oberfläche
js/emulator.js        einzige Schicht, die SAE anspricht
js/storage.js         IndexedDB: ADF-Bibliothek und Einstellungen
js/crc32.js           CRC32-Hilfe (aus SAEs example.js, GPL-Hinweis)
js/rom-kickslop.js    generiert: KickSlopStart-ROM als Base64
js/ui/                monitor.js, drives.js, library.js, controls.js
sae/                  SAE-Kern (siehe sae/VERSION und sae/PATCHES.md)
tools/embed-rom.py    erzeugt js/rom-kickslop.js aus dem .rom
licenses/             GPL-2.0.txt, KickSlopStart-MIT.txt
docs/testprotokoll.md Testprotokolle je Phase
docs/schreibzugriffe.md  Analyse: wie SAE Schreibzugriffe ablegt
THIRD-PARTY.md        Herkunft, Versionen, SHA-256, Lizenzen
handoff.md            ursprüngliche Aufgabenbeschreibung
```

## ROM aktualisieren

`js/rom-kickslop.js` wird nicht von Hand bearbeitet:

```powershell
python tools/embed-rom.py KickSlopStart-vX.Y.Z.rom --sha256sums SHA256SUMS
```

Das Skript prüft Größe (256 KiB) und SHA-256 gegen die `SHA256SUMS` des
Releases und schreibt Version, SHA-256 und Base64 in die JS-Datei. Danach
`THIRD-PARTY.md` aktualisieren und die Änderung committen.

## Hinweis zur Workbench-1.3.3-ADF

Eigene Workbench- und Spiele-ADFs gehören **nicht** ins Repository
(`.gitignore`). Mit der Workbench-1.3.3-D-Bootdiskette erscheint nach etwa
12–15 Sekunden das KickSlopStart-Bootfenster („AmigaSlopDOS“) mit dem
Workbench-Banner. Die Startup-Sequenz dieser Diskette wartet anschließend in
`wait >NIL: 5 mins` auf das Ende von `StartupII`; KickSlopStart v0.2.74 bricht
dieses Warten nicht durch `break 1 C` ab, sodass der Workbench-Desktop erst
nach Ablauf der 5 emulierten Minuten erscheint. Das gleiche Verhalten zeigt
das SAE-Referenzbeispiel `example.htm`; es liegt also an KickSlopStart bzw.
der Diskette, nicht an dieser Oberfläche. Andere Boot-Disketten sind davon
nicht betroffen.

## Rechtliches

- **SAE:** GPL-2.0-or-later, Copyright (C) 2012 Rupert Hausberger. Das
  Gesamtprojekt steht unter GPL-2.0-or-later (siehe [`LICENSE`](LICENSE) und
  [`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt)).
- **KickSlopStart:** MIT, Copyright (c) 2026 Thaolia; Version, SHA-256 und
  Lizenztext in [`THIRD-PARTY.md`](THIRD-PARTY.md) und
  [`licenses/KickSlopStart-MIT.txt`](licenses/KickSlopStart-MIT.txt).
- **e486-web** diente nur als Ideenvorlage; es wurde kein Code übernommen.
- Originale Kickstart-ROMs, Workbench- und Spiele-ADFs werden **niemals**
  committet. `db/aros-*.bin` aus SAE wurde nicht übernommen.
- Amiga und Kickstart sind Marken ihrer jeweiligen Inhaber; dieses Projekt
  steht in keiner Verbindung zu ihnen.
