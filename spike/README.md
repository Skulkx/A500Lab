# Amiga-Modell-Spike (Machbarkeitsstudie A600 / A1200)

Isolierter Harness für die Frage, ob der vorhandene SAE-Kern im Projektkontext
Amiga 600 und Amiga 1200 ausreichend gut trägt. Es wird **nichts** an der
A500-Lab-Oberfläche (`js/`, `index.html`, `css/`) geändert; der Spike lädt den
SAE-Kern aus `sae/` unverändert und nutzt nur `js/rom-aros.js`,
`js/rom-kickslop.js` und `js/crc32.js` als Hilfsdaten.

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | manuelle Testseite: Modell, RAM-Variante, ROM, Video, Audio, ADF/HDF, Start/Stop/Pause/Screenshot/Debugger-Probe, Protokoll und Messwerte |
| `spike.js` | Konfiguration der SAE-Modelle, Hooks, Messung, Boot-Erkennung, Debugger-Probe |
| `run-spike.cjs` | automatisierter Browserlauf (Playwright), Testmatrix, JSON-Ergebnis und PNG-Screenshots |
| `RESULTS.md` | aktueller Testbericht mit Messwerten und Befunden |
| `results/` | erzeugte Screenshots und `results-headed.json`/`results-headless.json` |

## Manuell starten

Im Projektverzeichnis einen lokalen Server starten und
`http://127.0.0.1:8080/spike/index.html` öffnen:

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

Alternativ direkt `spike/index.html` per Doppelklick (`file://`) öffnen; dort
läuft der Ton wie in A500 Lab über den ScriptProcessor-Pfad. Die Seite nutzt
`<base href="../">`, damit SAE sein AudioWorklet-Modul unter
`sae/audio_worklet.js` findet.

## Automatisiert prüfen

Voraussetzung ist Node.js und Playwright (`playwright` wird im Projekt, in
einer npx-Installation oder über `PLAYWRIGHT_NODE_PATH` gesucht; fehlt der
passende Browser, wird ein vorhandenes Chromium aus `ms-playwright` genutzt):

```powershell
node spike/run-spike.cjs --headed
node spike/run-spike.cjs --headed --filter a1200
node spike/run-spike.cjs --headed --ks1200 C:\roms\kickstart-3.1-a1200.rom
node spike/run-spike.cjs --headed --ks600  C:\roms\kickstart-2.05-a600.rom
```

Optionen: `--headed` (sichtbares Browserfenster, für belastbare FPS-Werte),
`--filter <teilname>`, `--out <verzeichnis>`, `--measure <ms>` (Messdauer nach
dem Boot-Bild), `--boot-timeout <ms>`, `--ks1200 <rom>`, `--ks600 <rom>`,
`--ks1200-ext <rom>`, `--ks600-ext <rom>`, `--hdf <datei>`.

Der Lauf schreibt `spike/results/results-headed.json` (bzw. `-headless.json`)
mit allen Zuständen, Fehlern, Logs und Debugger-Ergebnissen sowie PNGs je Fall.

## Standard-Testmatrix

- `a500-aros`: A500, 512 KiB Chip + 512 KiB Slow, AROS (Referenz)
- `a600-aros-1m`, `a600-aros-2m-4m`: A600 mit 1 MiB Chip bzw. 2 MiB Chip + 4 MiB Fast
- `a1200-aros-2m`, `a1200-aros-2m-4m`, `a1200-aros-2m-8m`: A1200 mit 2 MiB Chip, 4 MiB Modell-Fast bzw. 8 MiB Fast-Override
- `a1200-aros-4m-superhires`: A1200 mit 1440 × 568 statt 720 × 568
- `a1200-aros-4m-file`: A1200 über `file://`
- `a500-aros-hexlab`, `a600-aros-2m-4m-hexlab`, `a1200-aros-4m-hexlab`: Boot von `disks/hexlab.adf` unter AROS
- `a600-kickslop-negativ`, `a1200-kickslop-negativ`: KickSlopStart auf A600/A1200
- optional mit `--ks1200`/`--ks600`: eigene Kickstart-ROMs auf A1200/A600
  (Kickstart-Bildschirm, A1200 zusätzlich über `file://`, jeweils mit `hexlab.adf`)

## Messgrößen

- **Canvas aktiv:** erstes Bild mit sichtbarem, nicht-schwarzem Anteil (früher
  Grau-/Bootbildschirm).
- **Boot-Bild:** erstes farbiges/komplexes Bild (mehr als vier Farbtöne bzw.
  kleinflächig mehrfarbig); bei AROS das Logo, bei HexLab das HexLab-Fenster.
  Die Erkennung ist eine Heuristik und ersetzt keinen Blick auf die Screenshots.
- **FPS (Ø/min nach Boot):** über `cfg.hook.led.fps` nach Erkennung des
  Boot-Bildes; **CPU max** über `cfg.hook.led.cpu`.
- **Debugger-Probe:** pausiert, liest PC/Register, disassembliert 6 Befehle,
  führt `debugStep()` aus und prüft, ob die CPU mit Haltegrund `step` anhält.

## Grenzen des Spikes

- Keine Persistenz (ROMs, ADFs, HDFs und Einstellungen bleiben nur im
  Arbeitsspeicher der Seite); keine Speicherung in IndexedDB.
- Noch keine AGA-spezifische Testdiskette (HAM8, 256 Farben, SuperHires,
  Sprites). HexLab ist eine 68000-/OCS-Anwendung, die unter A1200/AROS/AGA
  einen AGA-Sprite-Pfad auslöst (siehe `RESULTS.md`).
- Der HDF-Mount ist nur ein flüchtiger Machbarkeitstest; ob das OS die Platte
  erkennt, wird nicht automatisch geprüft.
- Der Spike ändert keine Datei in `sae/`; gefundene Kernfehler werden nur
  dokumentiert.
