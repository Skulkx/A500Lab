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

---

## Phase 2 – Bedienung

**Stand:** Commit „Phase 2: Bedienung …“ (siehe `git log`).

### Umfang

- Laufwerke DF0 und DF1: ADF per Dateiauswahl oder Drag & Drop, Auswerfen,
  Diskname + Größe/CRC32, Laufwerks-LEDs (grün = Lesen, rot = Schreiben) in
  Karte und Monitorblende, Spuranzeige („Spur: n · Seite: s · Lesen/Schreiben/
  Leerlauf“).
- Schnellsteuerung: Pause/Weiter, Stummschalten, Vollbild (über `sae.pause()`,
  `sae.mute()`, `sae.screen()` und die `cfg.hook.event.*`-Hooks).
- Eingabe-Seite: Maus einfangen (Pointer Lock), Amiga-Tastatur, Port 1
  (Mausbuchse: Maus / Joystick per WASD+1/2 / Gamepad) und Port 2
  (Joystickbuchse: Pfeiltasten, WASD, Ziffernblock, Gamepad, Aus), Gamepad-
  Auswahl, Hinweis mit „Jetzt neu starten“ bei geänderter Eingabe.
- Deutsche Fehlermeldungen für alle `SAEE_*`-Codes (`js/emulator.js`), u. a.
  nicht verbundenes Gamepad, Audio-/Grafikfehler, ROM-/Speicherfehler.

### Automatisierter Ablauf

Skript `phase2-test.js` (Playwright, außerhalb des Repositories). Vollständig
auf Chrome `file://` und Chrome `http://127.0.0.1`; als Schnelllauf (ohne die
letzten beiden Schritte) auf Edge `file://`/`http://` und Firefox
`file://`/`http://`. **Alle sechs Läufe: bestanden, keine unerwarteten
JS-/Konsolenfehler.**

Geprüfte Schritte (Ergebnis in Chrome `file://` bzw. `http://`):

| Prüfung | Ergebnis |
|---|---|
| Start ohne Diskette, DF0 zeigt „Spur: – · Seite: – · Leerlauf“ | OK |
| Stop/Pause/Vollbild aktiv, Start inaktiv, Reset aktiv | OK |
| Workbench-ADF im laufenden Betrieb über Dateiauswahl in DF0 | Name, „901.120 Bytes · CRC32 AA7F9B30“, Auswerfen aktiv, `getDisk(0)` liefert die Diskette |
| Reset danach (ohne Neustart des Emulators) | Bootfenster erscheint (mittlere Helligkeit 176, 5 Farben) – die hot eingelegte Diskette wird gelesen |
| **Diskettenwechsel im laufenden Betrieb:** DF0 auf Audio-Test-ADF getauscht, Reset | `getDisk(0)` liefert `audio-test.adf`; Bootblock wird ausgeführt, Ton messbar (RMS 0,043) |
| LEDs/Spur während des Bootens | DF0-LED und Monitor-LED „Lesen“ (grün) gesehen; Spuranzeige u. a. „Spur: 0 · Seite: 0 · Lesen“, „Spur: 1 …“, „Spur: 4 …“ |
| Pause | Status „Pause“, Frame-Zähler steht (879 → 879 über 1 s), Audio-RMS 0, Overlay „PAUSE“ sichtbar, Knopf „▶ Weiter“ |
| Weiter | Status „Läuft“, Frame-Zähler läuft weiter (879 → 911) |
| Stummschalten bei laufendem Ton | RMS 0,0425 → 0,0000 (stumm) → 0,0433 (wieder an); Knopf „Ton: stumm“, `aria-pressed="true"` |
| DF1: Drag & Drop (synthetisches `drop`-Event mit `DataTransfer`/`File`) | Diskette eingelegt, Name „drag-drop.adf“, `getDisk(1)` liefert sie |
| DF1 auswerfen im Lauf / erneut einlegen | `getDisk(1)` null, UI „Keine Diskette eingelegt“, Eject deaktiviert; danach wieder eingelegt und von SAE erkannt |
| DF0 auswerfen im Lauf | `getDisk(0)` null, Spuranzeige zurück auf „–“ |
| Vollbild | `document.fullscreenElement` = CANVAS, `cfg.hook.event.screened` → Status/Knopf „⛶ Fenster“; Verlassen über `document.exitFullscreen()` → Knopf „⛶ Vollbild“ (im echten Browser beendet Esc das Vollbild; im Headless-Browser löst Esc die Browser-Vollbildtaste nicht aus) |
| Eingabe ändern im Lauf (Mausfang aus) | `configDirty` = true, Hinweis „… erst nach einem Neustart …“ sichtbar |
| „Jetzt neu starten“ | Emulator stoppt und startet neu, Status „Läuft“; `cfg.video.cursor = SAEC_Config_Video_Cursor_Hide` |
| Gamepad an Port 2 = Index 3 (nicht verbunden) | Fehlermeldung „Der gewählte Gamecontroller ist nicht verbunden. Bitte Controller anschließen und neu starten.“, Status „Fehler“; danach ohne Gamepad wieder startbar und stoppbar |

Zusätzliche Eingabeprüfung (Chrome `file://`, `input-probe.js`):

- Klick in den Monitor fordert Pointer Lock an (`document.pointerLockElement`
  = CANVAS), `cfg.video.cursor = Lock`.
- Taste `A` kam im SAE-Tastaturpuffer an (Key-up-Code `0x41` = `(RAWKEY_A << 1) |
  1` nachgestellt; Key-down wurde während der 120 ms Wartezeit bereits vom
  emulierten System aus dem Puffer gelesen).

### Nicht automatisiert geprüft / offen

- Physischer Gamecontroller und echte Mausbewegung mit Pointer Lock wurden
  nicht mit Hardware getestet (im Headless-Browser nicht verfügbar); die
  Anbindung erfolgt über SAEs `SAEC_Config_Ports_*`-Pfade.
- Vollbild in Firefox/Edge nicht gezielt geprüft (nur Chrome); Firefox/Edge
  liefen im Schnelllauf bis einschließlich Eingabe/Neustart.
- Disketten-Schreibzugriffe werden noch nicht gespeichert (Phase 3).

---

## Phase 3 – Speichern

**Stand:** Commit „Phase 3: Speichern …“ (siehe `git log`).

### Umfang

- `js/storage.js`: IndexedDB `a500lab` (Version 1) mit den Stores `disks`
  (ADF-Images) und `settings`. Öffnen mit Timeout (2,5 s); bei fehlendem oder
  blockiertem IndexedDB meldet `open()` `available: false` samt Begründung.
- ADF-Bibliothek: Jede über Dateiauswahl oder Drag & Drop geladene ADF wird
  automatisch in die Bibliothek übernommen. Reiter „Bibliothek“ mit Liste
  (Name, Größe, CRC32, Datum), Aktionen „→ DF0“, „→ DF1“, „Export“,
  „Löschen“ (mit Rückfrage; eingelegte Disketten werden ausgeworfen).
- Einstellungen in IndexedDB: Ton stumm, Mausfang, Tastatur, Port-Belegung,
  Gamepads und die in DF0/DF1 eingelegten Bibliotheks-Disketten. Sie werden
  beim Laden der Seite wiederhergestellt; Laufwerke werden automatisch aus der
  Bibliothek bestückt.
- Schreibzugriffe: Analyse in [`docs/schreibzugriffe.md`](schreibzugriffe.md).
  Autosave 700 ms nach dem ersten Schreibzugriff, Sicherheitsprüfung alle
  1,5 s, Abholung vor Stop/Neustart/Auswurf/Tabwechsel; Statuszeile an jeder
  Laufwerkskarte; Export als ADF-Download vom Laufwerk und aus der Bibliothek.
- Ohne IndexedDB: deutlicher Hinweis oben (`#storage-warning`) und im
  Bibliothek-Bereich; die Seite läuft weiter, ADFs liegen nur im
  Arbeitsspeicher („ohne Bibliothek“, „nur im Arbeitsspeicher“), Export
  funktioniert.

### Testaufbau

Testmedium ist eine **Temporärkopie** der Workbench-1.3.3-D-ADF (nicht im
Repository), in der `s/startup-sequence` durch ein kurzes Skript ersetzt wurde:

```text
copy s:startup-sequence df0:a500lab.txt
echo FERTIG
```

Die Diskette enthält dadurch anfangs **keine** Datei `a500lab.txt`. KickSlopStart
bootet die Diskette, die AmigaDOS-Shell führt `copy` aus und legt so über den
echten OFS-Schreibpfad (dos.library → OFS-Handler → trackdisk.device) eine Datei
auf DF0 an. Geprüft wird die gespeicherte ADF anschließend außerhalb des
Browsers mit einem kleinen OFS-Leser (Header-Block vorhanden, Inhalt exakt
`"copy s:startup-sequence df0:a500lab.txt\necho FERTIG\n"`).

Skript `phase3-test.js` (Playwright, außerhalb des Repositories), je Browser ×
Weg (Chrome, Edge, Firefox; `file://` und `http://127.0.0.1`):

| Prüfung | Ergebnis |
|---|---|
| IndexedDB auf `file://` und `http://` | in allen drei Browsern verfügbar |
| ADF laden → automatisch in Bibliothek (Name, Größe 901.120, CRC32) | OK |
| Start → AmigaDOS schreibt `df0:a500lab.txt`; Autosave | OK, ca. 19–22 s nach Start („In Bibliothek gespeichert (HH:MM:SS)“) |
| Gespeicherte ADF aus IndexedDB enthält `a500lab.txt` mit erwartetem Inhalt | OK (Header-Block 1389, Inhalt exakt) |
| Ausgangs-ADF enthält die Datei noch nicht | OK (Header-Block 0) |
| Bibliothek-UI: Eintrag, Badge „in DF0“ | OK |
| Export aus Bibliothek (Download) | 901.120 Bytes, byteidentisch mit dem IndexedDB-Stand, Dateiname `wb-simplewrite.adf` |
| Export vom Laufwerk DF0 | 901.120 Bytes, byteidentisch |
| Einstellungen ändern (Ton stumm, Mausfang aus, Port 2 aus) → Reload | wiederhergestellt; UI (Knopf „Ton: stumm“, Checkbox, Select) passend |
| Reload → Bibliothek enthält Diskette; DF0 automatisch belegt | OK |
| **Reload → `a500lab.txt` noch vorhanden** | OK – bereits im wiederhergestellten Laufwerks-Datensatz, Inhalt exakt |
| Reload + Start → SAE lädt die Diskette mit der Datei | OK (`sae.getDisk(0)`, Datei vorhanden) |
| Neue Einstellungen aktiv (Cursor versteckt, Port 2 = Aus) | OK |
| Bibliothek „→ DF1“ | OK, Diskette in DF1 eingelegt |
| Löschen mit Rückfrage | Dialogtext nennt DF0 und DF1; beide Laufwerke ausgeworfen, Bibliothek leer |
| Reload nach Löschen | Bibliothek und Laufwerke bleiben leer |
| Hauptkontext ohne JS-/Konsolenfehler | OK |

**Alle sechs Kombinationen (Chrome/Edge/Firefox × `file://`/`http://`) haben
das vollständige Skript ohne Fehler bestanden.**

### Fallback ohne IndexedDB (simuliert)

In einem eigenen Browserkontext wurde `window.indexedDB` vor dem Laden der
Seite entfernt (Chrome `file://` und `http://`, Edge und Firefox ebenso im
obigen Skript):

| Prüfung | Ergebnis |
|---|---|
| App läuft weiter; Warnhinweis `#storage-warning` sichtbar | OK („IndexedDB ist nicht verfügbar (Dieser Browser stellt kein IndexedDB bereit.). …“) |
| Bibliothek-Bereich zeigt Hinweis, kein Leer-Text | OK |
| ADF laden → Laufwerk funktioniert, „ohne Bibliothek“, „Nur im Arbeitsspeicher – nicht dauerhaft gespeichert“ | OK |
| Emulator startet und stoppt | OK |
| Export vom Laufwerk | OK, 901.120 Bytes identisch mit der Quelldatei |
| Reload | weiterhin Hinweis, Bibliothek leer, keine Fehler |

### Hinweise

- Der Autosave kann während laufender Schreibvorgänge (z. B. mitten im
  `copy`) einen Zwischenstand sichern; weitere Schreibzugriffe lösen erneut
  `diskModified` und damit weitere Speicherungen aus. Der Test wartet auf den
  vollständigen Dateiinhalt, nicht nur auf das erste „Gespeichert“.
- Die Workbench-ADF mit Original-Startup-Sequenz wartet weiterhin 5 Minuten
  (siehe Phase 1); die Kurzsequenz-Kopie dient nur dem automatisierten Test.

---

## Phase 4 – Labor-Oberfläche

**Stand:** Commit „Phase 4: Labor …“ (siehe `git log`).

### Umfang

- **CRT-Monitor:** Vier reine CSS-Ebenen über dem Canvas (`js/ui/monitor.js`,
  `css/app.css`): Scanlines, Leuchtkraft & Farbe (Overlay + Canvas-Filter
  `saturate/contrast/brightness`), Vignette, Flimmern (Animation; bei
  `prefers-reduced-motion` aus). Ein-/ausschaltbar über „▤ CRT-Effekte“ in der
  Schnellsteuerung: ein Master-Schalter und vier Einzeloptionen; Zustand wird
  in IndexedDB gespeichert.
- **Mainboard-SVG:** Eigene SVG-Grafik (`index.html` + `js/ui/board.js`),
  Platine mit Leiterbahnen, Quarz, Zorro-II-Goldfingern sowie sechs
  anklickbaren Chips (CPU 68000, Agnus, Denise, Paula, CIA-A, CIA-B) und zwei
  Dekorations-Chips (Kickstart-ROM, Gary). Jeder anklickbare Chip ist per
  Maus und Tastatur (Fokus + Enter/Leertaste) auswählbar und zeigt Titel,
  Rolle, Erklärtext und Spezifikationen (inkl. Einstellung im Emulator).
- **Serielle Konsole:** `js/ui/debug.js`; `cfg.hook.serial.put` speist die
  Ausgabe (CR/LF-Normalisierung, Backspace, nicht druckbare Bytes als „·“,
  Bündelung alle 30 ms), „Senden“ schickt Text + LF über `cfg.hook.serial.get`
  (`emu.serialSend`), Zähler, Leeren, Auto-Scroll. Dazu ein Ereignisprotokoll
  der Oberfläche (Start/Stop/Reset, Laufwerke, Speichern, Fehler).

### Automatisierter Ablauf `phase4-test.js`

Vollständig auf **allen sechs Kombinationen** Chrome/Edge/Firefox ×
`file://`/`http://127.0.0.1` ausgeführt; **alle bestanden, keine
unerwarteten JS-/Konsolenfehler**:

| Prüfung | Ergebnis |
|---|---|
| Beim Laden angefragte Ressourcen | 41 Anfragen (http bis 42), ausschließlich lokal (`file:///C:/Ablage/Projekte/AmigaEmulatorLab/…` bzw. `http://127.0.0.1:8091/…`) und `data:`-Favicon; keine externen Hosts |
| Mainboard-SVG | `viewBox="0 0 640 440"`, 6 anklickbare Chips (`role="button"`, `tabindex="0"`): CPU, Agnus, Denise, Paula, CIA-A, CIA-B; 2 Deko-Chips, 18 Leiterbahn-Pfade, 40 Goldfinger |
| Chip-Details | jeder Chip liefert Titel, Rolle, Text (> 80 Zeichen) und ≥ 3 Spezifikationen; genau ein Chip markiert |
| Tastaturbedienung | Fokus auf Paula + Enter → Paula ausgewählt und beschrieben |
| Serielle Konsole initial | leer, 0 Bytes |
| `cfg.hook.serial.put` mit `"Hallo Amiga!\r\nZeile 2\nEnde"` | Konsole zeigt `"Hallo Amiga!\nZeile 2\nEnde"`, Zähler 26 Bytes |
| Backspace / nicht druckbares Byte | Backspace löscht Zeichen; Byte 1 wird als „·“ dargestellt (`…En·A`) |
| Senden von „PING“ (Eingabetaste) | `cfg.hook.serial.get()` liefert nacheinander 80, 73, 78, 71, 10, −1, −1; Eingabefeld geleert; Protokolleintrag „Seriell gesendet: „PING“ (5 Bytes)“ |
| Leeren / Ereignisprotokoll | Konsole und Protokoll lassen sich leeren; Einträge werden gezählt |
| CRT-Standard | alle vier Effekte aktiv; Canvas-Filter `saturate(1.14) contrast(1.04) brightness(1.04)` |
| Einzeloptionen | Scanlines aus → nur diese Ebene weg; Leuchtkraft aus → Klasse und Canvas-Filter weg; weitere einzeln schaltbar |
| Master aus/an | Master aus versteckt alle Ebenen und deaktiviert die vier Unteroptionen; Master an lässt zuvor abgeschaltete Optionen aus |
| Persistenz über Reload | `{enabled:true, scanlines:true, glow:true, vignette:false, flicker:false}` bleibt erhalten, DOM-Zustand passend |
| **Offline `file://`** (Netzwerk vor dem Laden abgeschaltet) | Seite lädt, 41 Anfragen nur `file://`, Tabs/Chips funktionieren, Audio-Test-ADF bootet, Ton läuft (RMS 0,042), Stop funktioniert, keine Fehler |
| **Offline `http://127.0.0.1`** (nach dem Laden offline geschaltet) | Start, Ton (RMS 0,043), Tab-Wechsel, Chip-Klick, Konsole und Stop funktionieren weiter; keine externen Anfragen |

**Hinweis Firefox offline über http:** Im simulierten Offline-Modus kann
Firefox das Worklet-Skript nicht mehr nachladen (`sae/audio_worklet.js`);
SAE meldet einmal `error 50` in der Konsole, `js/emulator.js` fällt dann
automatisch auf `ScriptProcessor` zurück (RMS 0,0433, Status „Läuft“). Im
normalen Betrieb mit erreichbarem lokalem Server tritt das nicht auf.

Die Playwright-Anfrageliste entspricht dem Netzwerk-Tab der
Entwicklerwerkzeuge; zusätzlich wurden die Seiten mit `context.setOffline(true)`
bei abgeschaltetem Netzwerk betrieben.

**Startskripte (nachgeprüft):** `start.ps1 -Port 8091 -NoBrowser` (PowerShell 7)
und `start.sh 8092` (Git Bash unter Windows) liefern beide HTTP 200 auf
`http://127.0.0.1:<Port>/index.html` und binden nur an `127.0.0.1`.

### Nicht geprüft / Einschränkungen

- Im Vollbild (SAE-`screen()`) ist nur der Canvas im Vollbild; die
  CSS-CRT-Ebenen und Bedienelemente sind dort nicht sichtbar (Esc beendet das
  Vollbild im echten Browser).
- Die Mainboard-Grafik ist eine stilisierte eigene Darstellung, kein
  maßstabsgetreuer Nachbau; die serielle Konsole zeigt nur Daten, die
  emulierte Software über `serial.device` sendet (KickSlopStart schweigt im
  Normalbetrieb auf der seriellen Schnittstelle).

---

## Phase 5 – Debugger (optional)

Nur Analyse, keine Umsetzung: [`debugger-analyse.md`](debugger-analyse.md)
beschreibt, wie SAE intern CPU-Register (`SAER_CPU_regs`) und Speicher
(`SAER_Memory_get32` …) zugänglich macht, was `sae/disassembler.js` leistet,
und macht einen Änderungsvorschlag für eine öffentliche Debug-Schnittstelle in
SAE. Es wurde kein Kern-Patch vorgenommen; die Umsetzung wartet auf Freigabe.
Keine Tests, da nichts implementiert wurde.
