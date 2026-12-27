# Testprotokoll – A500 Lab

Jede Phase endet mit einem lauffähigen Stand, einem Commit und diesem kurzen
Protokoll. Nicht im Browser Ausgeführtes wird nicht als getestet gemeldet.

## Testumgebung

- Windows, 27.12.2026
- Google Chrome 159.0.8154.113
- Microsoft Edge 159.0.4402.78
- Mozilla Firefox 162 (Playwright-Build 1589, Firefox 162.0.1)
- Python 3.12.6 (für `start.ps1` / `start.sh`), Node.js 24.16.0 und Playwright
  1.66.1 nur als Entwicklungs-/Testwerkzeug außerhalb des Projekts
- Testmedien außerhalb des Repositories:
  - Workbench 1.3.3 D (34.34) Boot-ADF (901.120 Bytes, CRC32 `aa7f9b30`),
  - KickSlopStart v0.2.74 (ROM eingebettet, ADF/ROM-SHA-256 siehe `THIRD-PARTY.md`),
  - Test-ADF mit selbst geschriebenem Bootblock, der Paula-Kanal 0 auf ca. 440 Hz
    programmiert (Audio-Nachweis),
  - für die Gegenprobe: originale Kickstart-1.3-ROM (nur zum Vergleich mit dem
    Upstream-Beispiel, nicht im Projekt).

---

## Phase 1 – Grundgerüst

**Stand:** Commit „Phase 1: Grundgerüst …“ (siehe `git log`).

### Umfang

- SAE-Kern (Commit `8ebce7b`, Version 0.9.20) unverändert übernommen, einzige
  dokumentierte Änderung: ScriptProcessor-Patch in `sae/audio.js`
  (`sae/PATCHES.md`, P1).
- `tools/embed-rom.py`: KickSlopStart v0.2.74, Größe 262.144 Bytes, SHA-256
  `0f92627384790fcea2cdb779cb52acf748c7be94468a8b6dad4f5dc2768f5f80` gegen
  die `SHA256SUMS` des Releases geprüft, Base64 in `js/rom-kickslop.js`.
- Minimale Seite: Start, Stop, Reset, ADF-Auswahl für DF0, Fehleranzeige,
  Status, PWR-LED.
- `start.ps1`: `python -m http.server <Port> --bind 127.0.0.1`, Aufruf im Test
  mit `-Port 8091 -NoBrowser`; `http://127.0.0.1:8091/index.html` liefert 200.

### A. Boot der Workbench-ADF (6 Kombinationen)

Ablauf je Lauf: Seite öffnen → Workbench-1.3.3-D-ADF über die Dateiauswahl
laden → „Start“ klicken → 21 s warten → Canvas-Pixel prüfen und Screenshot
ansehen. Geprüft wurde, dass das KickSlopStart-Bootfenster („AmigaSlopDOS“) mit
dem Banner „A500/A2000 Workbench disk. Release 1.3.3 Version 34.34“ erscheint
(5–6 Farben, mittlere Helligkeit ≈ 176 statt weiß 255) und keine JS-Fehler
auftreten.

| Browser | Weg | Audio-Pfad | Bootfenster nach 21 s | Fehler in der Konsole |
|---|---|---|---|---|
| Chrome 159 | `file://` | ScriptProcessor | ja | keine |
| Chrome 159 | `http://127.0.0.1` | AudioWorklet | ja | keine |
| Edge 159 | `file://` | ScriptProcessor | ja | keine |
| Edge 159 | `http://127.0.0.1` | AudioWorklet | ja | keine |
| Firefox 162 | `file://` | ScriptProcessor | ja | keine |
| Firefox 162 | `http://127.0.0.1` | AudioWorklet | ja | keine |

**Desktop-Nachweis:** Die Workbench-1.3.3-D-Startup-Sequenz enthält
`run execute s:StartupII` und danach `wait >NIL: 5 mins`. Unter KickSlopStart
v0.2.74 (ebenso mit v0.2.73 und v0.2.70 geprüft) wird dieses Warten nicht durch
das `break 1 C` am Ende von `StartupII` abgebrochen. Nach Ablauf der 5
emulierten Minuten erscheint der Workbench-Desktop (Screenshot: Titelleiste
„Workbench release. 877816 free memory“, Icons „RAM DISK“ und „Workbench1.3D“).
Das wurde in der eigenen Oberfläche per `file://` mit `cfg.debug.turbo = true`
und `cfg.audio.mode = Off_Emul` verifiziert (ca. 317 emulierte Sekunden in 174 s
echter Zeit). Das gleiche Verhalten zeigt das SAE-Referenzbeispiel
`example.htm` mit derselben ADF; es ist also eine Eigenheit von
KickSlopStart/der Diskette, kein Fehler der Oberfläche. Im Normalbetrieb
entspricht das Warten 5 Minuten.

**Gegenprobe ROM:** Im Upstream-Beispiel `example.htm` mit originaler
Kickstart-1.3-ROM erscheint ohne Diskette der bekannte „Insert disk“-Bildschirm
(Hand mit Diskette) → SAE-Kern und Videoausgabe funktionieren. Mit
KickSlopStart und Workbench-ADF erscheint dort dasselbe Bootfenster wie in
unserer Oberfläche.

### B. Ton-Nachweis (6 Kombinationen)

Die Seite wurde vor dem Laden instrumentiert (AudioContext-, AudioWorkletNode-
und `connect`-Wrapper), um einen `AnalyserNode` hinter den SAE-Ausgang zu
hängen. Eingelegt war die Audio-Test-ADF (Bootblock programmiert Paula-Kanal 0:
Periode 4031, Lautstärke 64, Rechteck 64 Wörter, DMACON `$8201`). Etwa 17 s
nach „Start“ wurde die Wellenform über sechs Messpunkte (alle 250 ms) gelesen.

| Browser | Weg | Pfad | AudioContext | RMS | Spitze | Worklet-Daten |
|---|---|---|---|---|---|---|
| Chrome | `file://` | ScriptProcessor | running, 48 kHz | 0,0430 | 0,0625 | – |
| Chrome | `http://127.0.0.1` | AudioWorklet | running, 48 kHz | 0,0430 | 0,0625 | 366 → 397 Pakete, Peak 4095 |
| Edge | `file://` | ScriptProcessor | running, 48 kHz | 0,0430 | 0,0625 | – |
| Edge | `http://127.0.0.1` | AudioWorklet | running, 48 kHz | 0,0430 | 0,0625 | 364 → 394 Pakete, Peak 4095 |
| Firefox | `file://` | ScriptProcessor | running, 48 kHz | 0,0433 → 0,0429 | 0,0625 | – |
| Firefox | `http://127.0.0.1` | AudioWorklet | running, 48 kHz | 0,0430 | 0,0625 | 364 → 394 Pakete, Peak 4095 |

→ Auf beiden Wegen liefert Paula nicht-stille, stabile PCM-Daten bis in den
WebAudio-Ausgang; auf `file://` greift der ScriptProcessor-Pfad, auf
`http://127.0.0.1` der AudioWorklet-Pfad.

### C. Bedienung (Start, Stop, Reset, ADF-Auswahl, Fehlermeldung)

Automatisierter Ablauf in Chrome `file://`, Chrome `http://`, Edge `file://`,
Edge `http://`, Firefox `file://`, Firefox `http://` – alle Schritte OK:

- Initialzustand „Bereit“, Start aktiv, Stop/Reset inaktiv, Overlay sichtbar.
- „Start“ → Status „Läuft“, Overlay verschwindet, Canvas 720×568, Stop/Reset
  aktiv, PWR-LED leuchtet (nach ca. 1–2 s, von KickSlopStart gesetzt).
- „Reset“ → Emulator läuft weiter, Status kehrt zu „Läuft“ zurück.
- „Stop“ → Status „Bereit“, PWR-LED aus, Overlay wieder sichtbar, Start aktiv.
- Ungültige Datei („kaputt.adf“, 14 Bytes) → Meldung „… ist keine gültige
  ADF-Diskette (erwartet 901.120 Bytes, erhalten 14).“, Diskette wird nicht
  eingelegt.
- Gültige Workbench-ADF → Dateiname wird angezeigt; erneuter Start läuft mit
  eingelegter Diskette.

### Bekannte Einschränkungen nach Phase 1

- Ohne Diskette zeigt KickSlopStart v0.2.74 in SAE (auch im Upstream-Beispiel)
  nach dem Start einen weißen Bildschirm statt des Insert-Disk-Bildschirms;
  mit eingelegter bootfähiger ADF bootet er.
- Die 5-Minuten-Wartezeit der Workbench-1.3.3-D-ADF (siehe oben).
- Schreiben auf Disketten, Bibliothek, Komfortfunktionen und Labor folgen in
  den Phasen 2–4.
