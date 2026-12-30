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
| Vollbild | `document.fullscreenElement` = CANVAS, `cfg.hook.event.screened` → Status/Knopf „⛶ Fenster“; Verlassen über `document.exitFullscreen()` → Knopf „⛶ Vollbild“ (im echten Browser beendet Esc das Vollbild; im Headless-Browser löst Esc die Browser-Vollbildtaste nicht aus). **Hinweis:** Später umgestellt auf Vollbild der gesamten Bildschirmfläche inklusive CRT-Ebenen – siehe „Nachbesserungen“ unten. |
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
| Beim Laden angefragte Ressourcen | 41 Anfragen (http bis 42), ausschließlich lokal (`file:///…/index.html` bzw. `http://127.0.0.1:8091/…`) und `data:`-Favicon; keine externen Hosts |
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

- ~~Im Vollbild (SAE-`screen()`) ist nur der Canvas im Vollbild; die
  CSS-CRT-Ebenen und Bedienelemente sind dort nicht sichtbar.~~ **Behoben:**
  Vollbild wird jetzt auf die Bildschirmfläche inklusive CRT-Ebenen angefordert
  (siehe „Nachbesserungen“ unten). Esc beendet das Vollbild im echten Browser.
- Die Mainboard-Grafik ist eine stilisierte eigene Darstellung, kein
  maßstabsgetreuer Nachbau; die serielle Konsole zeigt nur Daten, die
  emulierte Software über `serial.device` sendet (KickSlopStart schweigt im
  Normalbetrieb auf der seriellen Schnittstelle).

---

## Phase 5 – Debugger (optional)

**Ursprünglicher Stand (28.12.2026):** Nur Analyse, keine Umsetzung.
[`debugger-analyse.md`](debugger-analyse.md) beschreibt, wie SAE intern
CPU-Register (`SAER_CPU_regs`) und Speicher (`SAER_Memory_get32` …) zugänglich
macht, was `sae/disassembler.js` leistet, und macht einen Änderungsvorschlag
für eine öffentliche Debug-Schnittstelle in SAE. Der ausgearbeitete Plan steht
in [`debugger-plan.md`](debugger-plan.md). Die Umsetzung erfolgte am 29.12.2026
– siehe den folgenden Abschnitt.

---

## Nachbesserungen (28.12.2026)

Vier Erweiterungen auf Wunsch, geprüft mit dem Skript `extras-test.js`
(Playwright) auf **allen sechs Kombinationen** Chrome/Edge/Firefox ×
`file://`/`http://127.0.0.1` – **alle bestanden, keine unerwarteten
JS-/Konsolenfehler**. Zusätzlich Regression der bestehenden Skripte
(`phase2-test.js`, `phase3-test.js`, `phase4-test.js`) auf Chrome `file://` und
`http://`, Firefox `file://` und `http://` (Schnelllauf), Edge `file://`
(Schnelllauf) – bestanden.

### 1. CRT-Effekte im Vollbild

- Das Vollbild wird nicht mehr über SAEs `sae.screen()` auf den Canvas allein
  angefordert, sondern über die Fullscreen-API auf die neue Bildschirmfläche
  `#crt-bezel` (enthält `.screen-wrap` mit Canvas, `.crt-fx`-Ebenen, Pause- und
  Idle-Overlay). `js/ui/monitor.js` verwaltet `enterFullscreen()`,
  `exitFullscreen()` und den `fullscreenchange`-Handler; `js/app.js` schaltet
  nur noch um. Stop/Fehler verlassen das Vollbild automatisch.
- CSS: `#crt-bezel:fullscreen` füllt den Bildschirm schwarz, `.screen-wrap`
  wird mittig mit Seitenverhältnis 720:568 dargestellt
  (`width: min(100vw, calc(100vh * 720 / 568))`). Die Ebenen `.screen-idle`,
  `.screen-pause` und `.crt-fx` liegen jetzt passend zu `.screen-wrap`
  (`inset: 0`), sodass sie in jedem Modus deckungsgleich mit dem Canvas sind.

| Prüfung | Ergebnis |
|---|---|
| `document.fullscreenElement` nach Klick auf „Vollbild“ | `#crt-bezel`; Status „Fenster“; Canvas und CRT-Ebenen liegen darin |
| Geometrie (Chrome, 1440 × 1000) | Rahmen 1440 × 1000; Bildschirmfläche 1268 × 1000 bei (86, 0) – 720:568 mittig; `.crt-fx` exakt gleiche Maße/Position; Canvas füllt die Fläche |
| CRT-Ebenen im Vollbild | alle vier aktiv (`hidden=false`, `display≠none`), Canvas-Filter `saturate(1.14) contrast(1.04) brightness(1.04)`; Screenshot zeigt Scanlines, Vignette, Leuchtkraft |
| Leuchtkraft im Vollbild umschalten | aus → Filter `none`, wieder an → Filter zurück |
| Stop im Vollbild | Vollbild wird verlassen, Status „Bereit“, Knopf „Vollbild“ |
| Erneut starten → Vollbild → `document.exitFullscreen()` | Status/Knopf aktualisiert |

### 2. Kickstart-ROM auswählen (Original-ROM, AROS)

- Reiter „Hardware“ → „Kickstart-ROM“: aktuelles ROM (Name, Größe, CRC32/SHA-256,
  Quelle), optionales Extended-ROM, Knöpfe „Kickstart-ROM wählen …“ (256 KiB,
  512 KiB oder 1 MiB), „Extended-ROM wählen …“ (256/512 KiB, nur bei eigenem
  ROM), „Extended entfernen“, „KickSlopStart verwenden“ (zurück zum
  eingebetteten ROM). Eigene ROMs werden nur lokal in IndexedDB (`rom`)
  gespeichert und nie hochgeladen; ohne IndexedDB gelten sie für die Sitzung.
- `js/emulator.js`: `configure({ rom })` setzt `cfg.memory.rom` und optional
  `cfg.memory.extRom` (Name mit kleingeschriebenem „aros“ wird für SAE
  normalisiert, damit der AROS-Pfad greift). Ohne `rom` bleibt KickSlopStart.
- `js/app.js`: Prüfung der Größen, Vorabprüfung „AROS ohne Extended-ROM“ mit
  verständlicher Meldung (bevor SAE gestartet wird), ROM-Wechsel im laufenden
  Betrieb setzt `configDirty` → Hinweis „Einstellungen geändert …“ in der
  Schnellsteuerung und im Eingabe-Reiter mit „Jetzt neu starten“.
- **SAE-Stabilität:** Nach jedem Stop sowie nach einem fehlgeschlagenen Start
  wird beim nächsten Start eine frische `ScriptedAmigaEmulator`-Instanz
  angelegt und Modell, ROM, Laufwerke (aus dem App-Zustand), Video, Audio und
  Eingabe neu gesetzt. Grund: Wurde der Emulator sehr kurz nach einem Neustart
  wieder gestoppt, blieb SAE beim nächsten AROS-Start in einem Alt-Zustand
  hängen (PC `fe9878`, dunkler Bildschirm). Mit frischer Instanz bootet AROS
  in dieser Abfolge zuverlässig (PC `fe8f1a`, Logo).

| Prüfung | Ergebnis |
|---|---|
| Standard | „KickSlopStart v0.2.74 (eingebettet)“, 262.144 Bytes, SHA-256, MIT; Extended-/Reset-Knopf deaktiviert |
| Ungültiges ROM (1.000 Bytes) | Meldung „… kein gültiges Kickstart-ROM (erwartet 256 KiB, 512 KiB oder 1 MiB …)“; Auswahl bleibt eingebettet |
| Originales Kickstart 1.3 (256 KiB, CRC32 `C4F0F55F`) | geladen, UI + Mainboard-Beschriftung aktualisiert; Start → Insert-Disk-Bildschirm (Hand mit Diskette, 4 Farben, Helligkeit 244 statt weiß 255), `cfg.memory.rom.crc32` passt, kein Extended-ROM |
| ROM-Wechsel im Lauf (Reset auf eingebettet) | `configDirty=true`, Hinweis in Schnellsteuerung (`#restart-hint`) und Eingabe-Reiter; „Jetzt neu starten“ übernimmt das eingebettete ROM |
| AROS-Haupt-ROM ohne Extended-ROM | Start wird mit Meldung abgelehnt („Für das AROS-ROM wird zusätzlich das Extended-ROM benötigt (aros-amiga-m68k-ext.bin) …“), Status „Fehler“ |
| AROS (`aros-amiga-m68k-rom.bin` + `aros-amiga-m68k-ext.bin`, je 512 KiB) | geladen, Extended-Anzeige + CRC32; Start → AROS-Logo erscheint (15 Farben, Helligkeit ≈ 1), `cfg.memory.rom.name` = `aros-amiga-m68k-rom.bin`, `extRom.name` = `aros-amiga-m68k-ext.bin`, Größe 524.288 |
| Reload | AROS-Paar aus IndexedDB wiederhergestellt; „Extended entfernen“ → kein Extended-ROM; „KickSlopStart verwenden“ + Reload → wieder eingebettet |
| Abfolge KickSlopStart → Kickstart 1.3 → Reset/Neustart → Stop → AROS | AROS bootet (frische SAE-Instanz) |

Getestet mit eigenen ROM-Dateien außerhalb des Repositories (Kickstart 1.3 aus
dem eigenen Bestand, AROS-Builds `aros-amiga-m68k-rom.bin`/`-ext.bin` aus dem
SAE-Repository); im Repository liegen nur KickSlopStart und `embed-rom.py`.

### 3. Ein bis mehrere Joysticks

- Reiter „Eingabe“: Statuszeile „Erkannt: Joystick 1 – <Name> · Joystick 2 –
  <Name>“ (bzw. Hinweis, wenn keiner erkannt ist), Auswahllisten für Port 1
  (Mausbuchse) und Port 2 (Joystickbuchse) mit allen von
  `navigator.getGamepads()` gelieferten Geräten (Indizes 0…n, mindestens vier
  Plätze, nicht verbundene mit „(nicht verbunden)“). Aktualisierung bei
  `gamepadconnected`/`gamepaddisconnected` (mit Protokolleintrag) und alle
  1,5 s; Erkennung/Änderungen werden nur bei tatsächlicher Änderung neu
  aufgebaut.
- Beide Ports können gleichzeitig auf Joystick (Gamepad) stehen. Gleicher
  Geräte-Index auf beiden Ports wird vor dem Start mit klarer Meldung
  abgelehnt; ein nicht verbundenes Gerät liefert weiterhin die deutsche
  SAE-Fehlermeldung. Mischbetrieb (Gamepad + Tastatur-Joystick) funktioniert.
- Persistenz: Gamepad-Indizes 0…15 werden gespeichert/geladen.

Automatisiert mit zwei synthetischen Gamepads (Gamepad-API überschrieben):

| Prüfung | Ergebnis |
|---|---|
| Erkennung | „Erkannt: Joystick 1 – Fake Pad Alpha (Vendor: 1234) · Joystick 2 – Fake Pad Beta (Vendor: 5678)“; Protokoll: „Joystick erkannt: … (Index 1)“ |
| Auswahllisten | Einträge „Joystick 1: Fake Pad Alpha …“, „Joystick 2: Fake Pad Beta …“, „Joystick 3/4 (nicht verbunden)“ |
| Gleicher Index an beiden Ports | Start abgelehnt: „Dasselbe Gamepad kann nicht gleichzeitig an Port 1 und Port 2 verwendet werden. …“, Status bleibt „Bereit“ |
| Zwei Gamepads (Index 0 an Port 1, Index 1 an Port 2) | Start läuft; `cfg.ports[0/1].type = Joy`, `device` 0 bzw. 1 |
| Eingaben | Linke Richtung + Feuer auf Pad 1, oben + Feuer auf Pad 2 → `SAER.input.JOY0DAT()` 0 → 0xFF00 (65280), `JOY1DAT()` 0 → 0x0100 (256) |
| Trennen von Pad 2 im Lauf | Status zeigt nur noch Pad 1, Liste „Joystick 2 (nicht verbunden)“ |
| Nicht verbundenes Gerät (Index 3/„Joystick 4“) | „Der gewählte Gamecontroller ist nicht verbunden. …“, Status „Fehler“ |
| Mischbetrieb | Gamepad an Port 1 + Pfeiltasten-Joystick an Port 2 startet (`type` 2/3) |

Nicht mit physischer Hardware getestet (kein Controller im Testsystem).

### 4. COM-Port: Terminal und Host-Passthrough

**Terminal (Serielle Konsole):**
- Zeilenenden: CR, LF und CRLF werden als ein Umbruch dargestellt (CR-only-
  Ausgaben erzeugen ebenfalls Zeilenumbrüche); Backspace und nicht druckbare
  Bytes wie bisher.
- Senden: Auswahl des Zeilenendes (LF, CR, CR+LF, ohne) neben dem Eingabefeld;
  Empfangs- und Sendezähler getrennt („26 Bytes“ / „0 gesendet“); „Leeren“
  setzt beide zurück; Protokolleintrag nennt Bytezahl und Zeilenende.

**Host-COM-Port (Web-Serial-Brücke, `js/serial-bridge.js`):**
- „Host-COM-Port verbinden …“ öffnet die Port-Auswahl des Browsers
  (`navigator.serial.requestPort()`), öffnet den Port mit der gewählten
  Baudrate (9600 … 115200, 8N1), liest Host→Amiga in einer Schleife und
  schreibt Amiga→Host gebündelt (4 ms) in den WritableStream. Host→Amiga-Bytes
  gehen über `emu.serialSend()` in die Warteschlange von
  `cfg.hook.serial.get()`, Amiga→Host-Bytes stammen aus dem `serial`-Event
  (`cfg.hook.serial.put`). Statuszeile mit Gerät, Baudrate und Zählern
  (Host→Amiga / Amiga→Host), „Trennen“, Fehleranzeige, Protokoll.
- Ist die Web-Serial-API nicht verfügbar, sind die Knöpfe deaktiviert und ein
  Hinweis wird angezeigt (Konsole bleibt nutzbar). In der Testumgebung meldeten
  Chrome 159, Edge 159 und Firefox 162 `navigator.serial` sowohl auf `file://`
  als auch auf `http://127.0.0.1` als verfügbar.

| Prüfung | Ergebnis |
|---|---|
| Terminal CR/LF/CRLF | Eingabe `"Zeile1\rZeile2\r\nZeile3\n\nZeile4"` → Anzeige `"Zeile1\nZeile2\nZeile3\n\nZeile4"` |
| Senden LF / CR / CR+LF / ohne | `cfg.hook.serial.get()` liefert `[65,84,10]`, `[65,84,13]`, `[65,84,13,10]`, `[65,84]`; Sendezähler 3 → 12 gesendet; Protokoll „(3 Bytes, LF)“, „(3 Bytes, CR)“, „(4 Bytes, CR+LF)“, „(2 Bytes, ohne Zeilenende)“ |
| Brücke mit gemocktem seriellen Port (Web-Streams) | Verbinden: `open({baudRate:19200, dataBits:8, stopBits:1, parity:'none', …})`; Status „Verbunden: Fake USB-Serial · VID 0403 · PID 6001 · 19200 Baud · Host→Amiga 0 B · Amiga→Host 0 B“ |
| Amiga → Host | `serial.put("Hallo Host!")` → Host erhielt 11 Bytes „Hallo Host!“; Status „Amiga→Host 11 B“ |
| Host → Amiga | Host sendet „PING“ → `serial.get()` liefert 80, 73, 78, 71, dann −1; Status „Host→Amiga 4 B“ |
| Binärbytes | Host sendet `00 FF 0A 41` → Warteschlange liefert 0, 255, 10, 65 unverändert |
| Trennen | Port geschlossen, Status „Nicht verbunden“, Knöpfe zurückgesetzt, Protokoll „… verbunden: Fake USB-Serial (19200 Baud, 8N1)“ / „Host-COM-Port getrennt“; danach keine weiteren Bytes an den Host-Port |

**Nicht mit echter serieller Hardware getestet** (kein COM-Gerät angeschlossen);
die Brücke ist mit gemocktem `navigator.serial` (echte ReadableStream/
WritableStream-Objekte) end-to-end geprüft. Baudrate ist die Host-Einstellung;
die emulierte Amiga-Serialgeschwindigkeit richtet sich weiterhin nach der
Amiga-Software.

### Regressionsstand nach den Nachbesserungen

- `extras-test.js`: Chrome `file://`/`http://`, Edge `file://`/`http://`,
  Firefox `file://`/`http://` – alle bestanden.
- `phase2-test.js` (Chrome `file://`, Chrome `http://` vollständig; Firefox
  `file://`/`http://`, Edge `file://` Schnelllauf), `phase3-test.js`
  (Chrome `file://` und `http://`), `phase4-test.js` (Chrome `file://`/`http://`,
  Firefox `file://`, Edge `file://`) – alle bestanden.

---

## Weitere Ergänzungen (28.12.2026, zweite Runde)

Geprüft mit `additions-test.js` (Playwright) auf **allen sechs Kombinationen**
Chrome/Edge/Firefox × `file://`/`http://127.0.0.1` – **alle bestanden, keine
unerwarteten JS-/Konsolenfehler**. Regression danach:
`phase2-test.js`, `phase3-test.js`, `phase4-test.js` (Chrome `file://`,
`phase4-test.js` zusätzlich `http://`) und `extras-test.js` (Chrome `file://`)
bestanden; `phase4-test.js` wurde auf acht anklickbare Chips angepasst.

### 5. ADF aus ZIP-Archiven laden

- Neuer eigener ZIP-Leser `js/zip.js` (kein Fremdcode): liest das
  Zentralverzeichnis, unterstützt Methode 0 (gespeichert) und 8 (Deflate via
  `DecompressionStream("deflate-raw")`), prüft entpackte Größe und CRC32.
  Ignoriert Ordner, `__MACOSX`, `._*`-Junk und versteckte Dateien. Bevorzugt
  `.adf`-Einträge mit 901.120 Bytes; ohne `.adf`-Endung wird ein Eintrag mit
  genau 901.120 Bytes verwendet. Verschlüsselte Archive, ZIP64 und andere
  Methoden werden mit deutscher Meldung abgelehnt.
- `js/app.js`: `loadDiskFile()` erkennt ZIPs an Endung `.zip` oder Kennung
  `PK…`, entpackt die ADF und übergibt sie an denselben Weg wie eine direkte
  ADF (Größenprüfung, Bibliothek, Laufwerk, Protokoll mit ZIP-Herkunft). Bei
  mehreren ADFs erscheint ein Hinweis; geladen wird die erste. Dateiauswahl
  (`accept=".adf,.ADF,.zip,.ZIP"`), Drag & Drop und Hinweistexte angepasst.

| Prüfung (Test-ZIPs mit Python erzeugt) | Ergebnis |
|---|---|
| Deflate-ZIP mit `disks/audio-from-zip.adf`, `readme.txt` und `__MACOSX/._audio-from-zip.adf` | Diskette `audio-from-zip.adf`, 901.120 Bytes, CRC32 `E51CF50B` (= Original-ADF), in Bibliothek, Protokoll: „… (aus ZIP „zip-audio-deflate.zip“)“ |
| Gespeichertes ZIP (`stored-disk.adf`) | geladen, CRC32 identisch |
| ZIP mit zwei ADFs (`alpha.adf`, `beta.adf`) | `alpha.adf` verwendet; Hinweis „Die ZIP-Datei „zip-multi.zip“ enthält 2 ADF-Disketten – verwendet wird „alpha.adf“.“ |
| ZIP per Drag & Drop auf DF1 | geladen |
| ZIP ohne `.adf`-Endung (Eintrag `diskimage`, 901.120 Bytes) | verwendet (`diskimage`, SAE meldet `diskimage.adf`) |
| ZIP ohne ADF | „ZIP „zip-noadf.zip“: Die ZIP-Datei enthält keine ADF-Diskette (.adf).“ |
| ZIP mit BZip2 (Methode 12) | „Nicht unterstützte ZIP-Kompressionsmethode (12). Unterstützt werden nur „gespeichert“ und „Deflate“.“ |
| Verschlüsseltes ZIP (Flag-Bit gesetzt) | „Verschlüsselte ZIP-Archive werden nicht unterstützt.“ |
| ZIP mit manipuliertem Datenbyte | „Die ZIP-Datei ist beschädigt (CRC32 stimmt nicht).“ |
| Datei `fake.zip` mit Textinhalt | „Die Datei ist kein gültiges ZIP-Archiv (Zentralverzeichnis nicht gefunden).“ |
| Emulator-Start mit der zuletzt geladenen ZIP-Diskette | `sae.getDisk(0)` liefert die Diskette (901.120 Bytes) |

Bei allen Fehlerfällen bleibt die bisher eingelegte Diskette unverändert.

### 6. Laufwerksgeräusche

- Neues Modul `js/hardware-sound.js`: eigene WebAudio-AudioContext (aus dem
  Start-Klick heraus entsperrt, unabhängig von SAEs Paula-Audio), Master-Gain
  folgt Ein/Aus, Lautstärke (0–100 %, Standard 60 %) und „Ton: stumm“.
  Synthese ohne Audiodateien: pro Laufwerk Motorbrummen (Sägezahn ~98/104 Hz,
  Tiefpass) + Sirren (gefiltertes Rauschen), Lese-/Schreibknistern
  (Bandpass-Rauschen, Pegel je nach `rw`), Schrittmotor-Klicks (Rausch-Impuls
  + tiefer Thump, Folge von Klicks bei Spurdifferenz) und Einlege-/Auswurf-
  Geräusch. Quelle der Laufwerksereignisse: `hook.led.df` (Spurwechsel,
  `rw` = 1/2) mit Motornachlauf (380 ms) sowie Einlegen/Auswerfen in der
  Oberfläche. Bedienung: „♪ Laufwerk-Sounds“ in der Schnellsteuerung
  (Checkbox + Lautstärkeregler, Persistenz in IndexedDB).

| Prüfung (Pegel über AnalyserNode hinter dem Master-Gain) | Ergebnis |
|---|---|
| Nach Start ohne Diskette | AudioContext `running`, `running=true`, Stille (Pegel < 0,0008) |
| Diskette im Lauf einlegen | `inserts=1`, Pegelspitze 0,033 (Chrome) / 0,041 (Firefox) |
| Echter Bootvorgang (Audio-Test-ADF) | `hook.led.df` treibt die Synthese: 40 Schritt-Klicks, 118 LED-Aufrufe, Motor an |
| Simulierter Spurwechsel 60 + Lesen (`rw=1`) | Motor an, Pegelspitze 0,067 |
| Danach Stillstand (0,9 s) | Motor aus, Pegel < 0,0008 |
| „Ton: stumm“ | Pegel 0 trotz Spurwechsel; nach erneutem Ton-an wieder 0,031 |
| Lautstärke 30 % | Pegelspitze 0,017 gegenüber 0,031 bei 60 %; Regleranzeige „30 %“ |
| Geräusche deaktivieren | keine weiteren Klicks (`steps` bleibt stehen), Pegel 0, Regler deaktiviert |
| Auswerfen im Lauf | `ejects=1`, Pegelspitze 0,024–0,03 |
| Stop | `running=false`, Motor aus, Pegel 0 |
| Reload | Einstellungen (aus, 30 %) wiederhergestellt |

Die Klänge wurden über den AnalyserNode (Pegel) und Zustandsgrößen geprüft;
eine subjektive Hörprüfung mit Lautsprechern/Kopfhörern fand im Testsystem
nicht statt.

### 7. Leertaste durchreichen, Pause per Strg+P

- `js/app.js` → `bindKeyboardShortcuts()`:
  - **Strg+P** (Capture-Phase, nur bei laufendem/pausiertem Emulator): ruft
    `preventDefault()` + `stopPropagation()` (kein Druckdialog, kein P an SAE)
    und schaltet Pause/Weiter um – auch wenn der Fokus in einem Eingabefeld
    steht. `P` landet nicht im Amiga-Tastaturpuffer.
  - **Leertaste** (Bubble-Phase auf `window`, also nach SAEs document-Listener):
    In Textfeldern (INPUT/TEXTAREA/SELECT/contenteditable) bleibt sie normal.
    Sonst: Hat SAE die Taste bereits angenommen (Tastatur eingefangen, Ereignis
    per `preventDefault` markiert), ist nichts zu tun – der fokussierte Knopf
    wird nicht ausgelöst. Hat SAE die Tastatur nach einem Klick außerhalb des
    Monitors freigegeben, wird die Standardaktion verhindert, über
    `emu.ensureKeyboardCapture()` (synthetisches `pointerdown` auf den Canvas)
    zurückgeholt und eine saubere Kopie des Ereignisses an SAEs Listener
    geschickt. So kommt die Leertaste immer beim Amiga an, ohne Bedienknöpfe
    (z. B. „Pause“/„Weiter“) oder `<details>`-Umschalter zu betätigen.
- Hinweistexte (Schnellsteuerung, Pause-Knopf-Tooltip) nennen Strg+P.

| Prüfung | Ergebnis |
|---|---|
| Fokus auf `#btn-pause`, Leertaste (laufend) | Phase bleibt `running`, kein Klick-Ereignis am Knopf, `defaultPrevented=true`; Taste kommt im Amiga-Puffer an (RAWKEY_SPACE up `0x81`; im pausierten Fall down `0x80` + up `0x81`) |
| Strg+P | pausiert (`phase=paused`, Knopf „▶ Weiter“), `defaultPrevented=true` (Capture-Listener), kein Button-Klick; im Amiga-Puffer nur Ctrl (`0xC6/0xC7`), kein P (`0x32/0x33`) |
| Pausiert + Leertaste | bleibt pausiert, Leertaste landet im Amiga-Puffer (`0x80`, `0x81`) |
| Strg+P erneut | setzt fort (`running`), Knopf „Pause“ |
| Leertaste in der Seriellen Konsole (Textfeld) | schreibt „a b“ ins Feld, keine Pause |
| Maus-Klick auf „Pause“, danach Leertaste | bleibt pausiert (bisheriges Fehlverhalten behoben) |

### 8. Kickstart-ROM- und Gary-Chip anklickbar

- `js/ui/board.js`: Die zuvor rein dekorativen Chips **KICKSTART-ROM** und
  **GARY** sind jetzt anklickbar (Maus, Fokus + Enter/Leertaste) und liefern
  Titel, Rolle, Erklärtext und Spezifikationen. Der Kickstart-Chip zeigt in
  den Spezifikationen das aktuell gewählte ROM (eingebettet oder eigene Datei
  samt Größe/Extended-ROM); seine Beschriftung auf der Platine folgt weiterhin
  der ROM-Auswahl. Damit sind alle 8 Chips der SVG-Platine interaktiv
  (zuvor 6).

| Prüfung | Ergebnis |
|---|---|
| SVG-Platine | 8 anklickbare Chips (`role="button"`, `tabindex="0"`): CPU, Agnus, Denise, Paula, CIA-A, CIA-B, ROM, Gary; keine reinen Deko-Chips mehr |
| Gary | Titel „Gary“, Rolle „Gate-Array für Adressdecodierung und Buststeuerung“, Erklärtext (> 120 Zeichen), 3 Spezifikationen; per Klick und per Tastatur auswählbar |
| Kickstart-ROM | Titel „Kickstart-ROM“, Rolle „Firmware des Amiga (austauschbar)“, Erklärtext (> 120 Zeichen), 3 Spezifikationen inkl. „KickSlopStart (eingebettet) – wechselbar im Bereich Kickstart-ROM“ |

### 9. Laufwerksgeräusche: aufgenommene Samples nach WinUAE/FS-UAE-Vorbild

Ausgangslage: Die bisherige rein synthetische Klangerzeugung (Sägezahn-Motorbrummen,
Rauschfilter, Oszillator-Klicks) klang laut Nutzerrückmeldung nicht überzeugend.

Recherche (Stand 28.12.2026), wie andere Amiga-Emulatoren das lösen:

- **WinUAE / FS-UAE / Amiberry** (`driveclick.cpp`, GPL-2.0-or-later): fünf
  aufgenommene WAV-Samples `drive_click.wav` (0,204 s), `drive_spin.wav`
  (0,228 s, Schleife mit Diskette), `drive_spinnd.wav` (ohne Diskette; im
  Upstream-Satz byteidentisch mit `drive_spin.wav`), `drive_startup.wav`
  (0,493 s, Hochlauf) und `drive_snatch.wav` (0,451 s, Kopf setzt auf).
  Zustandsautomat je Laufwerk: `drv_starting`, `drv_spinning`, `drv_has_spun`,
  `drv_has_disk`; `driveclick_motor()`, `driveclick_click(drive, cyl)`
  (Klicktabelle je Spur, Schwelle `> 0x6ff0`, halbe Restlänge), getrennte
  Lautstärken für „Diskette“/`leer“, Mischung leiser als Paula.
  Die Dateien sind in FS-UAE (`od-win32/resources`), WinUAE
  (`od-win32/resources`) und Amiberry (`data/floppy_sounds`) byteidentisch.
- **vAmiga** (Desktop): AIFF-Aufnahmen (`insert`, `eject`, `drive_head`,
  `hdr_click`) über einen Pool von AVAudioPlayern, getrennte Lautstärken.
- **vAmigaWeb**: `sounds/insert.mp3`, `eject.mp3`, `step.mp3`,
  `stephd.mp3`; `step.mp3` je `MSG_DRIVE_STEP`/`MSG_DRIVE_POLL`, höchstens
  3 gleichzeitig; `insert`/`eject` bei Disk-Ereignissen.

Umsetzung:

- `tools/embed-sounds.py` lädt die fünf WAVs aus FS-UAE, prüft Größe, Format
  (PCM, mono, 16 Bit, 44,1 kHz) und SHA-256 und erzeugt `js/sounds-floppy.js`
  (Base64, Herkunft, Lizenz). Die WAV-Dateien selbst sind nicht im Repository.
- `js/hardware-sound.js` ist neu als Sample-Engine gebaut (API von `A500Sound`
  kompatibel: `init`, `configure`, `unlock`, `setRunning`, `setPaused`,
  `onDriveLed`, `onDiskInserted`, `onDiskEjected`, `getLevel`, `getStats`):
  - Zustandsautomat je Laufwerk wie `getsample()`/`driveclick_motor()`:
    Motor an (LED `rw != 0`) → erster Start mit Diskette: `snatch`, sonst
    `startup` (leer: erster Start ohne Vorlauf), danach Endlosschleife
    `spin` bzw. `spinnd`. Nach `snatch` gilt der Kopf als aufgesetzt
    (`hasSpun`), erst nach Auswurf läuft wieder `snatch`.
  - Klick-Tabelle je Spur wie `processclicks()`; bei Spurdifferenz bis zu
    22 Klicks im Abstand von 12–26 ms, höchstens 3 Stimmen gleichzeitig
    (wie vAmigaWeb); `prevCyl` bleibt beim Motorhalt erhalten.
  - Spinf-Schleife mit 10-ms-Überblendung an der Loop-Naht (kein Knacken).
  - Sehr kurze Motorimpulse (< 20 ms, Laufwerksabfrage durch Kickstart mit
    LED-Ein/Aus im Millisekundenabstand) starten keinen Motor.
  - Einlegen/Auswerfen bleibt ein kurzer synthetischer Rastklang (nicht Teil
    des WinUAE-Soundsatzes).
  - Ein-/Ausblenden beim Motorestopp; Master-Gain folgt Lautstärke, „Ton:
    stumm“, Laufwerks-Schalter, Stop und Pause; Pegelbegrenzung über feste
    Stimmen-Gains (Motor 0.9, Klicks 0.55, Master 0.6 × Lautstärke), damit
    `snatch` + 3 Klicks nicht übersteuern.
- `js/app.js`: `A500Sound.setPaused()` im `paused`-Hook (Laufwerk steht bei
  Pause still wie Paulas Audio). `index.html`: Skript `js/sounds-floppy.js`
  vor `js/hardware-sound.js` eingebunden, Hinweistext im SoundFX-Panel
  aktualisiert. SAE-Kern unverändert.
- Lizenz/Herkunft: `THIRD-PARTY.md` (Quellen, Urheber, SHA-256) und
  `README.md` aktualisiert; GPL-2.0-or-later bleibt gewahrt.

Tests (Playwright 1.66.1, headless; Testskripte außerhalb des Repos):

**(a) Deterministischer Unit-Test der Engine** (`sound-unit-test.js` über
`out/sound-unit.html` mit `sounds-floppy.js` + `hardware-sound.js` ohne SAE):

| Prüfung | Ergebnis (Chrome, Edge, Firefox) |
|---|---|
| Samples geladen | 5 Puffer, 44.100 Hz, Frames click 8.977 / spin 10.068 / spinnd 10.068 / startup 21.724 / snatch 19.892, Klick-Tabelle 1 Klick |
| 20 LED-Impulse (1 ms) auf DF1 | kein Motorstart, kein Pegel |
| Leeres DF0, Motor an | `motorOn`, kein `snatch`, `hasSpun` sofort, `spinnd` hörbar (RMS-Peak ≈ 0,026) |
| Spurwechsel 0 → 6 | 6 Klicks gezählt, RMS-Peak ≈ 0,21 |
| Spurwechsel 6 → 60 | auf 22 Klicks begrenzt, RMS-Peak ≈ 0,25 |
| Motor aus | Schleife verstummt, Pegel 0 |
| Diskette + Motorstart | `snatch` läuft (`starting`), Pegel ≈ 0,36; danach `hasSpun`, `spin` ≈ 0,026 |
| Zweiter Motorstart gleiche Spur | `startup` statt `snatch` (Pegel ≈ 0,05), keine Klicks |
| Auswerfen im Lauf | Auswurf-Klang, Schleife läuft danach leise weiter (leer) |
| Stumm / deaktiviert | kein Pegel, `steps` zählt nicht; Zustand läuft weiter |
| Lautstärke 100 % vs. 30 % | 0,21 vs. 0,06 (skaliert), Klicks gezählt |
| Pause / Stop | Motor aus, Pegel 0 |
| Konsole | keine Fehler |

**(b) Integrierter Test in der App** (`additions-test.js`, Abschnitt 2 um
Engine-/Zustandsprüfungen erweitert: `engine === "samples"`, 5 Puffer,
`hasDisk`/`hasSpun`, `motorStarts`/`snatches` beim echten KickSlopStart-Boot):

| Browser | `file://` | `http://127.0.0.1:8091` |
|---|---|---|
| Chrome | bestanden | bestanden |
| Edge | bestanden | bestanden |
| Firefox | bestanden | bestanden |

Gemessene Werte (Chrome, `file://`): Einlegen im Lauf (Rastklang) 0,040;
echter Boot: `steps` 36, `ledCalls` 114, `motorStarts` 1, `snatches` 1;
Stummschaltung 0; 30 % ≈ 0,11 vs. 60 % ≈ 0,15–0,27; Stop 0.
Echter Boot mit KickSlopStart + `audio-test.adf` über 14 s (Chrome):
max. RMS-Pegel 0,35 bei Standardlautstärke 60 % (kein Übersteuern), 127
Klicks, 1 Motorstart, 1 `snatch`, Pause → Motor aus, Pegel 0, keine Fehler.

**(c) Regressionsläufe** (alle bestanden):

| Test | Chrome file | Edge file | Firefox file | Chrome http | Firefox http |
|---|---|---|---|---|---|
| `phase2-test.js` | ok | ok | ok | ok | – |
| `phase3-test.js` | ok (storage=true) | ok (storage=true) | ok (storage=true) | ok (storage=true) | – |
| `phase4-test.js` | ok | ok | ok | ok | – |
| `extras-test.js` | ok | ok | ok | ok | ok |

(Testserver Port 8091 nach den Läufen beendet.)

### 10. Eigenes Laufwerk über Greaseweazle

Ziel: ein echtes 3,5-Zoll-Laufwerk am Greaseweazle-Adapter direkt an A500 Lab
anbinden. Da der SAE-Kern unverändert bleibt und nur Disk-Images liest, ist
das echte Laufwerk als Quelle und Ziel für ADF-Images angebunden (kein
Echtzeit-FloppyBridge): echte Diskette → ADF in Bibliothek/DF0/DF1 und ADF →
echte Diskette. Umsetzung: `js/greaseweazle.js` (Web-Serial-Transport,
Greaseweazle-Protokoll, Flux-Stream-Kodierung, Flux-PLL, AmigaDOS-MFM-Codec),
`js/ui/greaseweazle.js` (Karte „Eigenes Laufwerk“ im Reiter „Laufwerke“),
`app.importDiskBytes()` in `js/app.js`; Details in
[docs/greaseweazle.md](greaseweazle.md).

**(a) Codec-Kreuzvergleich mit der Greaseweazle-Referenz** (`gw-crosscheck.js`:
JS-Modul gegen eine Python-Portierung von `amigados.py`/`ibm.py`/`track.py`):

| Prüfung | Ergebnis |
|---|---|
| `encodeTrackRaw` für die Spuren 0, 1, 2, 17, 60, 159 | 6/6 byteidentisch zur Referenz (je 12.668 Rohbytes) |
| `trackFluxTicks` | Intervallanzahl identisch zur Referenz |
| Referenz-Decoder mit ±4 % Jitter | 6/6 Spuren 11/11 Sektoren, Bytes gleich |
| JS-Decoder mit idealem Flux | 6/6 Spuren 11/11 Sektoren bytegleich |
| `encodeFluxStream`/`decodeFluxStream` | Rundlauf exakt (inkl. 100-µs-Platzhalter und 0-Ende) |
| JS-Decoder mit Jitter 3–5 %, Tempo ×0,98/×1,02, 48 und 72 MHz | 11/11 Sektoren bytegleich |

Gesamt: 33 Prüfungen, 0 Fehler.

**(b) Simulierter Greaseweazle über die echte Web-Serial-Schnittstelle**
(`greaseweazle-test.js` + `gw-mock.js`: injiziertes `navigator.serial` mit
Mock-Port, der das Greaseweazle-Protokoll spricht, Flux mit Jitter liefert und
geschriebenen Flux wieder dekodiert):

| Prüfung | Ergebnis (Chrome, Edge, Firefox × file/http) |
|---|---|
| Karte initial: Status „Nicht verbunden“, Knopfzustände, Hinweis, LED aus | ok |
| Verbinden: Status „Verbunden: Greaseweazle 1.0 · 72 MHz · IBM PC · Laufwerk A · …“, LED an, Knopfzustände | ok |
| Protokollfolge beim Verbinden | exakt `GetInfo, Reset, GetParams(Delays,10), SetBusType(1), Select(0), Seek(0), Head(0), Motor(1), GetPin(26), Motor(0)` |
| Einlesen: Fortschritt sichtbar, Abbrechen aktiv, andere Knöpfe gesperrt | ok |
| Einlesen: 1760/1760 Sektoren, ADF (901.120 Bytes) bytegleich in DF0, Name `greaseweazle-JJJJMMTT-HHMMSS.adf` | ok |
| ADF zusätzlich in der Bibliothek (IndexedDB), Ereignisprotokoll enthält Zusammenfassung | ok |
| Laufwerk am Adapter wechseln (IBM PC B) | `Deselect`, `SetBusType(1)`, `Select(1)`, TRK0-Probe; Status angepasst |
| Emulator-Laufwerk DF1 (leer) / DF0 (belegt) | „Schreiben“ deaktiviert mit Hinweis / aktiv |
| Schreiben: Rückfrage nennt Überschreiben, Quelle und Laufwerk | ok |
| Schreiben: 160 Spuren in Reihenfolge 0…159, jede mit 11/11 Sektoren dekodiert | ok |
| Schreiben: simulierte echte Diskette enthält danach exakt das ADF | ok |
| Rückprüfung: 160/160 Spuren OK, Erfolgsmeldung | ok |
| Schreibschutz: Meldung „Die Diskette ist schreibgeschützt.“, Abbruch nach dem ersten `WriteFlux`, Bedienung danach frei | ok |
| Abgelehnte Rückfrage: nichts gesendet | ok |
| Teilweise lesbare Diskette (2 + 11 Sektoren fehlen): Warnung „158 Spuren vollständig, 1 teilweise, 1 leer, 0 CRC-Fehler“, fehlende Sektoren mit `-=[BAD SECTOR]=-` gefüllt, übrige Bytes gleich, zusätzlich in der Bibliothek | ok |
| Keine Diskette (`NoIndex`): Fehlermeldung, Laufwerk und Bibliothek unverändert | ok |
| Unformatierte Diskette: 160 Spuren gelesen, 0 Sektoren → „Kein AmigaDOS-DD-Format erkannt“, nichts eingelegt | ok |
| `FluxOverflow` einmalig: automatische Wiederholung (161 Lesevorgänge), danach ADF korrekt | ok |
| Abbrechen während des Einlesens: Fortschritt lief, Abbruch ohne Einlegen, Bedienung frei | ok |
| Trennen: Motor aus, `Deselect`, Port geschlossen, Status „Nicht verbunden“ | ok |
| Verbindungsfehler: TRK0 fehlt, Firmware 0.20 (zu alt), Update-Modus | je klare Meldung, Verbindung nicht aufgebaut |
| Geräteauswahl abgebrochen (`NotFoundError`) | kein Fehler, „Geräteauswahl abgebrochen.“ |
| Erneutes Verbinden nach Fehlern/Abbruch | ok |
| Ohne Web Serial (`navigator.serial` entfernt): Hinweis, „Verbinden“ deaktiviert | ok |
| JS-/Konsolenfehler | keine |

Web-Serial-Verfügbarkeit in der Testumgebung (echte Browser, ohne Mock):
Chrome, Edge und Firefox melden `navigator.serial` als Objekt und
`isSecureContext = true` für `file://` und `http://127.0.0.1`.

**Einschränkung:** Es stand kein Greaseweazle und kein physisches Laufwerk zur
Verfügung; getestet wurde gegen den protokollgetreuen Simulator und die
Greaseweazle-Referenz, nicht auf echter Hardware.

### 11. Laufwerksgeräusche: Spurwechsel-Klicks tiefer und dumpfer

Rückmeldung: Die Samples klingen insgesamt besser, im Original wirke
insbesondere das „Schnarren“ beim Spurwechsel etwas tiefer und dumpfer.
Die Klick-Stimmen laufen deshalb in `js/hardware-sound.js` über einen
Tiefpass (2,4 kHz, Q 0,7) und eine Bassanhebung (+2 dB bei 450 Hz) und werden
mit `playbackRate = 0,92` etwas langsamer abgespielt. Motor-, Kopf- und
Spin-Samples bleiben unverändert.

Analyse des Klick-Samples (`drive_click.wav`, Spektralschwerpunkt und
Effektivwert, Simulation mit RBJ-Biquads und Tiefpass):

| Variante | Schwerpunkt | RMS | Peak | Dauer |
|---|---:|---:|---:|---:|
| Rohaufnahme | 1453 Hz | 0,212 | 1,000 | 0,204 s |
| Tiefpass 2400 Hz + Bassanhebung 2 dB/450 Hz + Rate 0,92 | ~729 Hz | 0,210 (×0,99) | 1,01 | 0,221 s |

Tests: `sound-unit-test.js` (Chrome, Edge, Firefox) bestanden – u. a.
Klick-RMS-Peak bei 100 % Lautstärke 0,24–0,28 (vorher 0,21), Leerlauf-
Schleife 0,026, `snatch` 0,36, `startup` 0,05; Maximalpegel beim echten
KickSlopStart-Boot bei Standardlautstärke 60 % unverändert ca. 0,35 (kein
Übersteuern). `additions-test.js` (6 Kombinationen) sowie Regressionen
`phase2`, `phase3`, `phase4`, `extras` (Chrome/Edge/Firefox × file/http)
bestanden.

### 12. AMOS Professional 2.0 als mitgelieferte Diskette

Recherche und Voruntersuchung (28.12.2026):

- **Rechtslage:** Das offizielle Repository
  <https://github.com/AOZ-Studio/AMOS-Professional-Official> (François Lionet /
  AOZ Studio, Commit `533b4b1f5acd604814513f78e02c7b4796cb0531`) enthält
  Quellcode und Build-Baum von AMOS Professional 2.0 unter der **MIT-Lizenz**
  (Copyright (c) 1992 Europress Software, Copyright (c) 2020 Francois Lionet);
  die `LICENSE`-Datei wurde in `licenses/AMOS-MIT.txt` übernommen. Die
  „Public Domain“-Ankündigung vom 01.12.2012 betraf die Quellcode-Freigabe;
  maßgeblich ist die ausdrückliche MIT-Lizenz seit 26.04.2020. Der Bootscreen
  („© 1992 EuroPress Software Ltd.“) bleibt unverändert erhalten.
- **Machbarkeit:** Aus dem `AMOS/`-Verzeichnis wurde mit `amitools`
  (`xdftool`) eine OFS-Boot-ADF gebaut und in A500 Lab mit dem eingebetteten
  KickSlopStart v0.2.74 (A500, 1 MB) gestartet: AMOS Professional 2.00 zeigt
  den Splash („5 extensions loaded“) und den Editor; Tastatureingaben kommen
  an. Ladezeit mit Original-Diskettengeschwindigkeit ca. 55–60 s, mit
  `cfg.floppy.speed = 0` (Turbo) ca. 15–25 s. Der Test lief zunächst als
  Experiment außerhalb des Repos; die temporäre Änderung an `js/emulator.js`
  wurde zurückgenommen.

Umsetzung:

- `tools/build-amos-adf.py`: baut aus einem Upstream-Ordner/-ZIP die
  Diskette `disks/amospro-2.0.adf` (880 KiB, OFS, Standard-Bootblock,
  `S/startup-sequence` = `DF0:AMOSPro`) und erzeugt `js/disk-amospro.js`
  (Base64, Herkunft, SHA-256). Inhalt: `AMOSPro`, `APSystem/` (Editor,
  `AMOS.library`, `AMOSPro.Lib`, `APCmp`, Ressourcen), Konfigurationen,
  `libs/amos.library`, `S/AMOSPro_Interpreter_Config` und sieben Accessoires
  (AMAL-Editor, Object-Editor, Sample-Bank-Maker, Resource-Bank-Maker, Font-,
  IFF-, Menu-Editor); 839 KiB belegt. Nicht enthalten: Tutorial, Examples,
  Productivity 1/2, Hilfedateien. `--from-adf` erzeugt nur die JS-Einbettung.
- Daten: ADF 901.120 Bytes, SHA-256
  `522c64afc020b6eb3fb4e49fd9d969c4e48cf305f5593c3ddfc13cb0ae898f49`;
  `js/disk-amospro.js` 1.273.003 Bytes.
- `js/app.js`: `app.insertBundledAmos({ start, turbo })` legt die Diskette in
  DF0 (nutzt eine vorhandene Bibliothekskopie samt gespeicherter AMOS-Programme
  oder legt eine neue an) und startet den Emulator bzw. startet ihn neu;
  `state.floppyTurbo` wird beim nächsten Start einmalig verbraucht.
- `js/emulator.js`: `options.floppyTurbo` setzt `cfg.floppy.speed` auf
  Turbo (0) bzw. Original (100).
- `js/ui/amos.js`, `index.html`, `css/app.css`: Karte „AMOS
  Professional 2.0“ im Reiter „Laufwerke“ mit „AMOS Professional starten“,
  „Nur in DF0 einlegen“ und Turbo-Kästchen.
- Repo: `disks/amospro-2.0.adf` ist die einzige ADF im Repository
  (Ausnahmen in `.gitignore` und CI-Prüfung); `disks/README.md`,
  `THIRD-PARTY.md`, `README.md`, `licenses/AMOS-MIT.txt`;
  `tools/verify-embedded.py` prüft ADF, JS-Einbettung und Lizenztext.

Tests:

- `python tools/verify-embedded.py`: ROM, fünf WAVs, AMOS-ADF, JS-Einbettung
  und `AMOS-MIT.txt` OK; keine weiteren Amiga-Images im Projektordner.
- `amos-test.js` (Chrome, Edge, Firefox × `file://`/`http://127.0.0.1`):

| Prüfung | Ergebnis (alle 6 Kombinationen) |
|---|---|
| Karte, Knöpfe, Turbo-Kästchen, Metadaten/SHA-256 der eingebetteten Diskette | ok |
| „Nur in DF0 einlegen“: Diskette in DF0 (CRC32 `5FD602F7`), in der Bibliothek, Emulator bleibt aus | ok |
| „AMOS Professional starten“: startet mit Turbo-Diskette, Schalter danach verbraucht, keine Dublette in der Bibliothek | ok |
| AMOS-Bildschirm erkannt (Bildanalyse: Teal-Anteil > 0,4) | ok, nach 23,1–23,7 s (Turbo) |
| Boot-Splash „AMOS Professional Version 2.00“ sichtbar | ok |
| Enter (nach Klick in den Monitor) schließt den Splash, Editor sichtbar | ok |
| Tastatureingabe `PRINT "HALLO A500"` erscheint im Editor (helle Bildpunkte 0 → 136) | ok |
| Erneuter Klick auf „AMOS Professional starten“ startet den Emulator neu (Diskette bleibt in DF0) | ok |
| Nach Auswurf nutzt „Nur in DF0 einlegen“ die vorhandene Bibliothekskopie (gleiche libraryId, keine zweite Kopie) | ok |
| JS-/Konsolenfehler | keine |

- Regressionsläufe: `phase2` (Chrome/Firefox file, Chrome http), `phase3`
  (Chrome/Firefox file), `phase4` (Chrome file; Firefox file in einem
  Einzellauf bestanden – ein Parallellauf mit dem AMOS-Test hatte einen
  Audio-Pegel-Check wegen CPU-Last verfehlt), `extras` (Chrome/Firefox file,
  Chrome http), `additions-test.js` (Chrome/Firefox file, Chrome http),
  `greaseweazle-test.js` (Chrome file, Firefox http), `sound-unit-test.js`
  (Chrome, Firefox): bestanden.
- **Einschränkung:** Der AMOS-Start wurde mit dem eingebetteten KickSlopStart
  getestet (nicht mit eigenen ROMs/AROS). `Run`-Taste/Prorammausführung wurde
  im automatisierten Test nicht geprüft; Editor, Splash und Tastatureingabe
  schon.
## Nachbesserungen (28.12.2026, dritte Runde): vier gemeldete Probleme

Gemeldet wurden: (1) AMOS bricht mit originalem Kickstart-ROM in Workbench mit
`failed returncode 10` ab, (2) unter KickSlopStart ist in AMOS die Maus nicht
steuerbar, (3) das Keyboardlayout ist englisch (deutsches Layout gewünscht),
(4) der Klang aller Spiele ist „wobbly“. Alle vier Punkte sind geklärt und
behoben; die Änderungen sind wie folgt belegt.

### 1. AMOS + originales Kickstart 1.3: `Unknown command` / Returncode 10

**Ursache:** Die Startup-Sequenz der AMOS-Diskette hatte CRLF-Zeilenenden
(`DF0:AMOSPro\r\n`). KickSlopStart ignoriert das `\r`, das originale
Kickstart 1.3 nicht: die Shell liest `DF0:AMOSPro\r` und meldet `Unknown
command DF0:AMOSPro` (Returncode 10). Dieselbe Ursache traf eigene
Test-Startup-Sequenzen (z. B. `cd c:\r` → „Can't find c:“).

**Änderung:** `tools/build-amos-adf.py` schreibt `S/startup-sequence` nur noch
mit LF (`DF0:SetMap\nDF0:AMOSPro\n`) und setzt das Script-Bit (`-s--rwed`);
die ADF und `js/disk-amospro.js` wurden neu gebaut.

**Test:** `disks/amospro-2.0.adf` mit eigenem Kickstart 1.3 (34.5, 256 KiB)
gebootet (`file://`, A500, 512 KiB Chip + 512 KiB Slow): AMOS-Bildschirm und
Splash erscheinen nach 39,6 s (Original-Diskettengeschwindigkeit), `teal
0,732`, keine JS-Fehler. Workbench-ADF mit originalem Kickstart 1.3 und
`DF0:SetMap`/`DF0:AMOSPro` wurde zusätzlich mit der Testkopie `amos-lf.adf`
(45 s) geprüft: AMOS startet. Mit `crlf`-Startup-Sequenz erfolgte dagegen
reproduzierbar `Unknown command DF0:AMOSPro`.

### 2. Maus und Klicks in AMOS unter KickSlopStart

**Ursache:** AMOS hängt einen eigenen `input.device`-Handler mit Priorität 100
ein (`+W.s`, `IoHandler`). Für `RAWMOUSE`-Events prüft er
`IEQUALIFIER_RELATIVEMOUSE` (Bit 15 in `ie_Qualifier`) und verwirft das Event
ansonsten („Event to trash“), bevor Intuitions Pointer-Handler (Priorität 50)
es sieht. KickSlopStart v0.2.74 setzte in `src/exec/gameport.s` (`gp_emit`)
nur die Tastatur-Qualifier (`KBD_QUAL`) in `ie_Qualifier`, nicht das
Relativmaus-Flag. Unter originalem Kickstart 1.3 setzt `input.device` das
Flag; unter KickSlopStart blieben AMOS' `T_MouseX/Y` und der Zeiger darum
eingefroren (Mausbewegung kam als `JOY0DAT`-Änderung an, `SAER.input`-Events
wurden registriert, aber die Sprite-Daten änderten sich nicht).

**Zweite Ursache (Klicks):** AMOS' `MBout`/`MRout` lesen den Tastenzustand aus
`T_MouXOld`, das `IoHandler` aus `ie_Qualifier` übernimmt. KickSlopStart setzte
auch die Tasten-Bits `IEQUALIFIER_LEFTBUTTON`/`RIGHTBUTTON`/`MIDBUTTON`
(`$4000`/`$2000`/`$1000`) nicht in `ie_Qualifier` (nur `ie_Code` wurde
gesetzt). Intuition/Workbench nutzt `ie_Code`, deshalb gingen Klicks dort; in
AMOS bewegte sich der Zeiger nach dem ersten Patch, aber Klicks wurden
ignoriert.

**Änderung:** `tools/patches/kickslopstart-relmouse.patch` setzt in `gp_emit`
zusätzlich zum Relativmaus-Flag die drei Tasten-Bits (aus `d6`: CIAA PRA
Bit 6 links aktiv low, Bit 8 rechts, Bit 9 Mitte) und macht aus einem
`beq.s` ein `beq.w`, damit der Zweig nach dem eingefügten Block in Reichweite
bleibt. Das eingebettete ROM `KickSlopStart-v0.2.74-a500lab.rom` wurde aus
dem Quellstand v0.2.74 mit vasm 2.0g/vlink (wie im Release: `-DPROD=1`,
`kick.ld`, `mkrom.py`) gebaut. Der ungepatchte Quellstand ergab byteidentisch
das Release-ROM (SHA-256 `0f926273…f5f80`); mit Patch:
`020056d0432da986700e58d989a530692fb9dffc6d194c8e908872f8629649f9`.
`tools/embed-rom.py` (`--patch-note`), `tools/verify-embedded.py`,
`THIRD-PARTY.md`, `js/rom-kickslop.js` und `README.md` wurden aktualisiert.

**Test Maus (Chrome, `file://`, AMOS-Karte mit Turbo-Diskette):**
- Vorher (v0.2.74): Mausbewegung (+200, +100 CSS-Pixel) änderte nur 65
  Bildpunkte (Editor-Cursor), kein Zeiger; `JOY0DAT` änderte sich, die
  Sprite-Daten (POS/CTL) blieben unverändert (`0x3440/0x3F01`).
- Nachher (gepatchtes ROM, eingebettet): 945 geänderte Bildpunkte, der
  gelbe AMOS-Zeiger ist sichtbar und wandert mit der Maus (Screenshot
  `amosm2-patched-1-after-move.png` / `amosm2-embedded-1-after-move.png`).

**Test Klicks (Chrome, `file://`, AMOS-Karte mit Turbo-Diskette, Skript
`amos-click2.js`):** Maus wird per Pointer Lock in die obere linke Ecke
gefahren (AMOS-Menüknopf) und links geklickt; gemessen werden die
Bildpunkt-Änderungen vor/nach dem Klick:
- originales Kickstart 1.3: 467.056 geänderte Bildpunkte (AMOS-Menü/
  Direktmodus öffnet sich, Screenshot `amosclick2-ks13-1-afterclick.png`).
- v0.2.74 mit nur Relativmaus-Patch (Stand c65c854): 0 Pixel – Klick wirkte
  nicht.
- finaler Patch (Relativmaus + Tasten-Bits), als Datei und eingebettet:
  467.334 bzw. 467.419 Pixel – Klick öffnet das AMOS-Menü wie unter
  Kickstart 1.3.
- Die AMOS-Karte startet mit dem gepatchten ROM weiterhin in 24,8 s (Turbo),
  Splash und Editor erscheinen, keine JS-Fehler.

### 3. Deutsches Keyboardlayout

**Änderung:** Eigene, von Hand gepflegte deutsche QWERTZ-KeyMap
(`tools/keymap/gen_keymap.py` → `devs/keymaps/d`, 1008 Bytes) und eigenes
`SetMap`-Hilfsprogramm (`tools/keymap/SetMap.s` → `tools/keymap/SetMap`,
544 Bytes, vasm `-Fhunkexe -kick1hunks -m68000 -nosym`). `SetMap` lädt
`DF0:devs/keymaps/d`, hängt den KeyMapNode in `keymap.resource` → `kr_List`
(`AddHead`) und sendet `CD_SETDEFAULTKEYMAP` an `console.device` (Unit -1).
Die KeyMap belegt die physischen PC-Tastenpositionen (die `sae/input.js` auf
Amiga-Rawcodes abbildet) deutsch: z/y getauscht, ä/ö/ü/ß auf den gewohnten
Tasten, Ziffern mit deutschen Shift-Zeichen (§, ", /, ), =), Sonderzeichen
(`+ * # ' < > , ; . : - _ ^ ° ` ´`), Cursor-/Funktionstasten und Ziffernblock
wie in KickSlopStart; Alt/AltGr-Ebene für `@ { } [ ] \ | ~` ist definiert
(AltGr-Ebene nicht automatisiert getestet). Tote Tasten (Akzent-Komposition)
sind bewusst nicht enthalten; `^ `´` `` ` `` sind direkte Zeichen.
Die Diskette enthält beide Dateien; `S/startup-sequence` ruft
`DF0:SetMap` vor `DF0:AMOSPro` auf. Keine Commodore-Daten, keine
Workbench-Dateien nötig.

**Tests:**
- `kr_List` von `keymap.resource` nach dem Boot: Kopf `d`, dahinter `usa`
  (KeyMapNode mit Namen `d`); vor der Änderung nur `usa`.
- KickSlopStart-CLI (Test-ADF nur mit `DF0:SetMap`): Tippen von physisch
  `y`, `z`, `;` ergibt `zyö` (Screenshot `wbsh-setmapok-1.png`).
- AMOS Professional 2.0, eingebettete ADF, KickSlopStart (Turbo, 24,1 s):
  physische Tasten `y`, `z`, `Shift+y`, `Shift+z`, `;`, `Shift+;`, `'`,
  `Shift+'`, `[`, `Shift+[`, `-`, `Shift+-`, `Shift+.`, `.`, `Shift+2`, `\`,
  `Shift+\` ergeben im Editor `zyZYöÖäÄüÜß?::"#\_` (Screenshot
  `amosde-final-1-typed.png`): z/y getauscht, Umlaute und ß werden als
  AMOS-Glyphen dargestellt.
- AMOS Professional 2.0 mit originalem Kickstart 1.3 (39,6 s): gleiche
  Tastenfolge ergibt `zyZY` und die deutschen Sonderzeichen; der
  Original-Kickstart-Font stellt ä/ö/ü/ß im AMOS-Editor als Kästchen dar
  (Keycodes korrekt, Sichtbarkeit hängt vom ROM-Font ab).
- **Alte Bibliothekskopie (häufige Ursache für „noch US“):** In der
  Bibliothek liegt die mitgelieferte Diskette aus einer früheren Sitzung
  (Name `AMOS Professional 2.0.adf`, CRC32 `5FD602F7`, alte Startup-Sequenz
  ohne `SetMap`). `app.js` erkennt diese alte unveränderte Kopie an der CRC32
  und aktualisiert sie beim Klick auf „AMOS Professional starten“ in place
  (gleiche Bibliotheks-ID, kein Duplikat). Test `amos-migrate-test.js`
  (Chrome, `file://`): alte Diskette (CRC32 `5FD602F7`) in die Bibliothek
  gelegt, Seite neu geladen, AMOS-Karte gestartet → Bibliothek und DF0 haben
  danach CRC32 `0311181A` (neue ADF), ein Eintrag, gleiche ID; AMOS bootet
  (27,0 s inkl. Migration), Tippen physisch `y`, `z`, `;` ergibt `zyö`
  (Screenshot `amos-migrate-after.png`). Vom Nutzer geänderte Kopien (andere
  CRC32, z. B. mit gespeicherten AMOS-Programmen) werden weiterhin verwendet
  und nicht überschrieben.

### 4. „Wobbly“-Klang (Tonhöhen-Wobble)

**Ursache:** Auf `file://` nutzt SAE den ScriptProcessor-Pfad. Dessen
`process_sound_buffer_scriptprocessor()` berechnete `scale_frames` aus dem
gleitenden 10er-Mittel von `paula.currrent` (erzeugte Samples seit dem letzten
Callback) und resampelte mit `step = scale_frames / outputLength`. Kleine
Takt-Schwankungen zwischen Emulation und Audio-Callback änderten damit
ständig die Wiedergaberate (Tonhöhe). Der Worklet-Pfad unter `http://` hat
das Problem nicht (feste Rate + Ringpuffer + `docorrection` nur auf die
Bildrate).

**Änderung:** Patch P2 in `sae/audio.js` (Doku: `sae/PATCHES.md`,
`sae/VERSION`): feste Quellpuffergröße `round(outputLength * used_freq /
sampleRate)` (bei Auto 1:1), Vorlauf von 2 Puffern (~85 ms), Füllstandsregelung
über `docorrection((fill - target) * 100 / target)` solange der Cache nicht
überläuft, Vorlauf-Reset bei Pause/Reset. Der Worklet-Pfad und
`sae/audio_worklet.js` sind unverändert. Der frühere Patch P1 ist in P2
aufgegangen.

**Messung (Chrome, `file://`, synthetischer Testton über eine ADF:
Testprogramm `tone3.s` spielt über Paula-DMA Kanal 0 eine 32-Sample-Periode
mit AUD0PER 428 → ca. 259 Hz; aufgenommene ScriptProcessor-Ausgabe, 94
Puffer à 2048 Samples bei 48 kHz, Frequenz je Puffer über positive
Nulldurchgänge):**

| | Mittel | min–max | Standardabw. | p-p / Mittel |
|---|---:|---:|---:|---:|
| vorher (P1-Stand) | 260,03 Hz | 255,18–267,70 Hz | 5,92 Hz | 48.143 ppm (±2,4 %) |
| nachher (P2) | 259,80 Hz | 259,74–259,88 Hz | 0,05 Hz | 521 ppm (±0,026 %) |

Zusätzlich Pause/Weiter (`audio-pause-probe.js`, gleicher Ton): Spitzenpegel
vor Pause 0,4039, während Pause 0,0, nach Weiter 0,4039; keine JS-Fehler.
Regressionslauf `additions-test.js` (Chrome `file://` und
`http://127.0.0.1`) sowie `amos-test.js` (Chrome `file://` und `http://`)
bestanden; Worklet-Pfad unter http weiterhin ohne Fehler.

### Weitere Prüfungen dieser Runde

- `python tools/verify-embedded.py`: ROM (gepatcht), fünf WAVs, AMOS-ADF,
  JS-Einbettung, `AMOS-MIT.txt`, keine weiteren Amiga-Images: OK.
- `python -m py_compile tools/build-amos-adf.py tools/embed-rom.py
  tools/embed-sounds.py tools/verify-embedded.py tools/keymap/gen_keymap.py`:
  OK; `node --check js/*.js js/ui/*.js`: 0 Fehler; Link-Prüfung: 43 Links,
  0 fehlend.
- `amos-test.js` Chrome `file://` und `http://127.0.0.1`: bestanden
  (Boot 24,1 s mit Turbo, Splash, Editor, Tastatureingabe, Neustart,
  Bibliothekskopie; keine JS-Fehler).
- `additions-test.js` Chrome `file://` und `http://`: bestanden.
- `extras-test.js` Chrome `file://`: bestanden.
- `sound-unit-test.js` Chrome: bestanden.
- `phase2-test.js` Chrome `file://`: bestanden (`failed: false`).
- **Einschränkungen:** Der Testton ist ein synthetisches Testprogramm
  außerhalb des Repositories; gemessen wurde die ScriptProcessor-Ausgabe in
  Chrome. Andere Browser/Worklet-Aufnahmen wurden in dieser Runde nicht
  neu vermessen. Die Alt/AltGr-Ebene der KeyMap und tote Tasten sind nicht
  automatisiert getestet. Originale Kickstart-1.3- und Workbench-ADF-Tests
  nutzen eigene Testmedien außerhalb des Repositories.

---

## Phase 5 – Debugger: Umsetzung (29.12.2026)

**Freigaben/Entscheidungen:** SAE-Patch freigegeben (keine nachteiligen
Lizenzfolgen: Änderungen unter GPL-2.0-or-later wie das Gesamtprojekt, in
`sae/PATCHES.md` dokumentiert); Umfang v1 inklusive RAM-Schreiben; eigener
Reiter „Debugger“ in der Seitenleiste; Breakpoints nur für die Seitensitzung.

**Umfang:**

- **SAE-Patch P3** (`sae/cpu.js`, `sae/m68k.js`, `sae/memory.js`,
  `sae/amiga.js`; Doku `sae/PATCHES.md`, Hinweis in `sae/VERSION`): Hook
  `SAED_debug_break` in den drei CPU-Schleifen (Standard `null`),
  `pause_timer` + `m68k_debugResume()` für sofortiges Weiterlaufen,
  seiteneffektfreies `debugRead`/`debugWrite` per Bank-Whitelist,
  `debug*`-Methoden samt Breakpoint-/Schritt-Zustand und Haltegrund in
  `ScriptedAmigaEmulator`, Disassembler über die Befehlstabellen der laufenden
  CPU (68000). `sae/disassembler.js` bleibt ungeladen (doppelte
  `const`-Deklarationen neben `amiga.js`).
- **Emulator-Schicht** (`js/emulator.js`): `isDebugSupported`,
  `getDebugRegisters`, `getDebugState`, `isDebugHalted`, `readMemory`,
  `writeMemory`, `disassemble`, `setDebugBreakpoints`, `debugStep`,
  `debugContinue` (kapseln nur `sae.debug*`, sonst `null`/`false`).
- **Oberfläche:** `js/ui/debugger.js` (`A500Debugger`), Reiter
  `#tab-debugger`/Panel `#panel-debugger` in `index.html`, Styles in
  `css/app.css`; Verdrahtung in `js/app.js` (Breakpoints vor dem ersten
  Emulationsschritt übergeben, Panel bei `started`/`stopped`/`reseted`/`paused`
  und `onTabShown("debugger")` aktualisieren, „Weiter“ nach Debugger-Halt
  über `debugContinue()` ohne 500-ms-Poll).
- **Doku:** `docs/debugger.md` (Bedienung, Schnittstelle, Grenzen),
  `README.md`, `docs/auftrag.md`, `docs/debugger-analyse.md`,
  `docs/debugger-plan.md`.

**Deterministisches Test-ROM** (im Testskript `debugger-test.js` außerhalb des
Repositories erzeugt, 256 KiB, über die vorhandene ROM-Auswahl geladen):
Reset-Vektor SSP `$00070000`, PC `$00F80100`; ab `$00F80100`:
`moveq #$11,d0` (`7011`), `moveq #$22,d1` (`7222`), `add.l d0,d1` (`D280`),
`move.l d1,$00C00000` (`23C1 00C0 0000`), `addq.l #1,d0` (`5280`),
`move.l d0,$00C00000` (`23C0 00C0 0000`), `bra.s $00F8010C` (`60F6`). Als
Datenziel dient Slow-RAM bei `$00C00000`, weil das Kick-ROM-Overlay bei
`$000000` im Test-ROM aktiv bleibt (dort lehnt der Debugger Schreiben als ROM
ab – zugleich der ROM-Schutztest).

**Ergebnis `debugger-test.js` (Playwright):** bestanden auf **allen sechs
Kombinationen** Chrome/Edge/Firefox × `file://`/`http://127.0.0.1`, keine
JS-/Konsolenfehler. Geprüft: Reiter vorhanden und sichtbar; Zustand vor dem
Start (Hinweis, deaktivierte Knöpfe, API `null`/`false`); Breakpoint vor dem
Start setzbar (`$` optional); Start hält vor der ersten Instruktion mit
PC/D0/D1/SR (`$2700`, S=1, IPL=7, T=0), ISP = A7 = `$00070000`; Disassembler
ab PC mit PC-Markierung; vier Einzelschritte (`PC 00F80102/04/06/0C`,
`D0=0x11`, `D1=0x22→0x33`, Flags aus, `$00C00000 = 00 00 00 33`); Hex-Viewer
8×16 mit ASCII-Spalte; zweiter Breakpoint in der Schleife (`$00F8010E`) –
„Weiter bis Breakpoint“ und Quickbar „Pause/Weiter“ halten jedes Mal
(`D0 0x12→0x13→0x14`, Speicher wird vom Programm überschrieben); RAM-Schreiben
`AA BB CC DD` wirkt und wird vom Programm durch `0x14` ersetzt; Schreiben nach
ROM (`$00F80100`) → „ROM ist schreibgeschützt“, nach I/O (`$00DFF000`) →
„I/O-Bereich ist schreibgeschützt“, in unbelegten Bereich → „kein RAM“,
ungerade Byte-Eingabe → Meldung; Laufender Zustand deaktiviert
Schritt/Weiter/Schreiben, `writeMemory` liefert `not_paused`; Polling ~250 ms
ändert die Registeranzeige; manuelle Pause → „angehalten (Pause)“ mit
stehenden Registern; Disassembler freie Adresse, ungültige Adresse, „Ab PC“,
Klick auf PC/A7; Hex-Viewer liest ROM-Bytes (`70 11 72 22 D2 80 23 C1 00 C0 00
00 …`), I/O- und unbelegte Bereiche „nicht lesbar“, Blättern 128 Bytes
vor/zurück; Schritt aus manueller Pause; Stop → Ansichten geleert,
Breakpoint-Liste bleibt, wiederholtes Aktualisieren ohne Fehler; Neustart wendet
den erhaltenen Breakpoint wieder an; Schritt an einem Breakpoint auf dem
aktuellen PC überspringt ihn einmal; Tabwechsel; keine Fehler.

**Regressionen** (`run-regress.js`, Chrome, `file://`): `sound-unit-test.js`,
`phase4-test.js`, `phase2-test.js`, `phase3-test.js` (`storage=true`),
`extras-test.js`, `additions-test.js`, `greaseweazle-test.js` – alle
`failed=false`.

**Weitere Prüfungen:** `python tools/verify-embedded.py` – alle Prüfungen
bestanden; `node --check js/*.js js/ui/*.js` – 0 Syntaxfehler.

**Grenzen:** Breakpoints nur für die Seitensitzung (nicht in IndexedDB);
Haltepunkte nur an Instruktionsgrenzen (eine `STOP`-Warteschleife wird erst
beim nächsten Instruktionsabruf erfasst); keine Register-/PC-Änderung, kein
Step Over, keine Watchpoints. Die Testskripte und das Test-ROM liegen außerhalb
des Repositories.

## Bibliothek mit mitgelieferten Titeln, AROS und HexLab (29.12.2026)

**Geprüft (Chrome headless, `http://127.0.0.1`):**

- **Bibliothek:** Im Reiter „Bibliothek“ erscheinen zwei aufklappbare Karten
  („HexLab 1.0“, „AMOS Professional 2.0“) mit Badge „Mitgeliefert“ und
  Versions-Badge; aufgeklappt zeigen sie Erklärtext, Turbo-Option und Aktionen
  (Starten, In DF0/DF1 einlegen, Export). Im Reiter „Laufwerke“ gibt es keine
  AMOS-Karte mehr. Eigene Disketten bleiben darunter.
- **Gebündelte Diskette:** Klick auf „Mit HexLab starten“ legt `HexLab.adf`
  als Bibliothekseintrag mit `bundledKey` an, startet den Emulator und zeigt
  die Karte mit „in DF0“; ohne Speichern auf die Diskette bleibt der Status
  „Original“ (kein „Geändert“). Die AMOS-Karte startet entsprechend mit
  `bundledKey: "amos"` in DF0.
- **Löschschutz/Zurücksetzen (direkte API-Prüfung):** Gebündelter Eintrag
  mit manipuliertem Inhalt wird von `deleteLibraryDisk` nicht gelöscht;
  `resetBundledDisk("hexlab")` stellt den Original-CRC wieder her und behält
  `bundledKey`; eigene Diskette bleibt unverändert in der Bibliothek.
- **AROS:** „AROS verwenden (mitgeliefert)“ zeigt Namen, Version, SHA-256,
  APL-1.1 und Extended-ROM; Start bootet bis zum AROS-Logo (12 s). Mit
  eingelegter `hexlab.adf` startet HexLab unter AROS (eigener Screen,
  Hilfe-Text im RAM sichtbar); die Darstellung war im Test um wenige Pixel
  nach links verschoben (erste Zeichenspalte angeschnitten) – Feinschliff offen.
- **HexLab unter KickSlopStart (aus der gebündelten Karte):** Titelreiter
  F1–F5, Hex-Ansicht mit ASCII/Inspektor/Zeiger-Hervorhebung, Aufgabenliste
  mit `shell`, Handlern, `HexLabDemo` und `intuition.input`.
- **Scan-Ablauf mit `HexLabDemo` (finale ADF):** F2 zeigt Bereich
  „Aufgabe: HexLabDemo“; `w` schaltet auf u32; `n` + Enter (unbekannter Wert)
  liefert 1084 Treffer; nach Wartezeit `f` + `<` (Shift+Kommata) ergibt
  „Filter (u32, kleiner als vorher): 3 Treffer“ (u. a. Health 93 → 73);
  Enter springt in die Hex-Ansicht zu `$00C6CF10` mit Statuszeile und
  Kandidatenhinweis; dort ist die Struktur `HLAB`, Health, Score, Ticks,
  „HexLabDemo nnnn“ sichtbar.
- **Muster:** F3 listet `DemoWerte`, `ExecMemHeader`, `MsgPortKopf` und das
  Benutzermuster `DemoName` aus `patterns/user.hpat`; `s` findet `DemoWerte`
  bei `$00C6CF50` (Anker `48 4C 41 42`) und dekodiert die Felder live
  (`health = 77 (0x4D)`, `name = "HexLabDemo 0491"`); Enter springt in die
  Hex-Ansicht mit farbigen Feldbereichen (magic rot, Zahlen blau/grau, name
  grün) und Feldanzeige in Zeile 29.
- **Prüfungen:** `python tools/verify-embedded.py` – alle Prüfungen bestanden
  (inkl. AROS-ROMs, HexLab-ADF und Einbettung); `node --check` für alle
  JS-Dateien und `python -m py_compile` für die Skripte ohne Fehler;
  `tools/build-hexlab-adf.py --build` erzeugt `disks/hexlab.adf` (901.120
  Bytes, OFS) und `js/disk-hexlab.js`.

**Nicht bzw. nur eingeschränkt getestet:** Kickstart 1.3 mit eigenem ROM
(HexLab nutzt ausschließlich V33-APIs, aber kein erneuter Lauf mit 1.3-ROM);
Speichern/Laden von `.snap`-Dateien und Byte-Patches nur im Code vorhanden,
nicht per Screenshot-Test; Mausklick-Steuerung in HexLab nicht automatisiert
(im Test wurde die Tastatur verwendet; Mausereignisse sind über IDCMP
angebunden). Die Emulationsgeschwindigkeit im Headless-Test war deutlich
langsamer als Echtzeit, daher lange Wartezeiten in den Testskripten.

### AMOS-Zusatzdisketten (Accessories, Tutorial, Examples, Productivity 1/2, Compiler)

- **Bau/Pruefung:** `tools/build-amos-adf.py --src <Upstream>` baut alle sieben
  OFS-Disketten (je 901.120 Bytes) und schreibt `js/disk-amospro*.js`;
  `python tools/verify-embedded.py` bestaetigt Groesse/SHA-256 aller ADFs und
  Base64-Einbettungen (System, Accessories, Tutorial, Examples, Productivity 1,
  Productivity 2, Compiler) sowie HexLab/AROS/Samples. `node --check` und
  `python -m py_compile` ohne Fehler.
- **Volume-Namen/Inhalt:** `xdftool list` zeigt `AMOSPro` (Systemdiskette,
  weiterhin mit `Accessories/` und den sieben bisherigen Accessoires) sowie
  `AMOSPro_Accessories`, `AMOSPro_Tutorial`, `AMOSPro_Examples`,
  `AMOSPro_Productivity1`, `AMOSPro_Productivity2`, `AMOSPro_Compiler`.
  Im AMOSPro-Launcher ist nur der Auto-Assign-Name fuer den
  `Accessories`-Ordner gepatcht (`AMOSPro_Accessories:` ->
  `AMOSPro_AccessoryXX:`, 3 Bytes), damit er die Zubehoerdiskette nicht
  ueberdeckt, aber das bisherige System-/Mausverhalten erhalten bleibt.
- **Bibliothek (Headless-Chromium):** Die Karte „AMOS Professional 2.0“
  enthaelt sieben Diskette-Zeilen (Systemdiskette, Accessories, Tutorial,
  Examples, Productivity 1, Productivity 2, Compiler) mit je „In DF0/DF1
  einlegen“ und „Export“; nur die Systemzeile hat „AMOS Professional starten“.
  „Accessories -> In DF1 einlegen“ legt
  `AMOS Professional - Accessories.adf` in DF1 und setzt das Badge
  „Accessories in DF1“; keine JS-Fehler.
- **Start:** Mit der Systemdiskette allein (DF0) und mit zusaetzlich in DF1
  eingelegter Accessories-Diskette bootet AMOS Professional 2.00 unter
  KickSlopStart bis zum Splash („5 extensions loaded.“); nach Klick + Enter
  erscheint der leere Editor. Keine JS-Fehler, Phase `running`.
- **Nicht automatisiert getestet:** das tatsaechliche Nachladen einer
  Zusatzdiskette ueber den AMOS-Requester (z. B. Hilfe-Menue oder Disc Manager
  antippen, ggf. "Retry") sowie einzelne Programme der Tutorial-/Examples-/
  Productivity-Disks.

### Monitor-Looks und Gehäuse im Vollbild (2026-12-29)

- **Standard bleibt Standard:** `#crt` ist jetzt der äußere Rahmen für Fenster
  und Vollbild, das sichtbare Standardgehäuse liegt unverändert in
  `.monitor-body`. Die neuen Looks (`beige`, `anthracite`, `grey`) sind reine
  CSS-Ergänzungen in `css/monitors.css`; Bildfläche, Canvas, CRT-Ebenen und die
  echten LEDs (PWR, DF0, DF1) werden nicht vervielfacht. Dekorative Knöpfe,
  Lautsprecher und Buchsen sind `aria-hidden` und nicht interaktiv.
- **Einstellungen:** `monitor.look` (Standard, Beige Klassiker, Anthrazit,
  Hellgrau) und `monitor.fullscreenCase` werden in IndexedDB gespeichert;
  unbekannte Werte werden ignoriert, fehlende Werte (alte Konfigurationen)
  fallen auf `standard` / `false` zurück. Wechsel wirken sofort und ohne
  Emulator-Neustart. Das Panel „▤ Monitor“ enthält Gehäuseauswahl,
  Vollbild-Häkchen und die bisherigen CRT-Schalter.
- **Vollbild:** Standardmäßig wird wie bisher nur die Bildfläche angefordert
  (Ziel jetzt `#crt`, ohne Gehäuse). Mit „Gehäuse im Vollbild zeigen“ wird
  `.monitor-body` mit fester Entwurfsbreite (1120 px) gelayoutet und über
  `--fs-scale` proportional in den Viewport eingepasst (3 % Rand); das gilt
  für alle vier Looks. `js/ui/monitor.js` berechnet den Faktor bei
  Vollbildwechsel, Größenänderung und Look-Wechsel neu.

Getestet mit Headless-Chrome (Google Chrome) über `http://127.0.0.1`, ohne
JS-/Konsolenfehler:

| Prüfung | Ergebnis |
|---|---|
| Standard vorher/nachher (1440 × 1000) | Rechtecke von `#crt`, `#crt-bezel`, `.crt-chin`, `#screen-wrap` und `.quickbar` pixelgleich; im Monitorbereich größte Farbabweichung 1/255 durch Compositing, keine sichtbare Änderung; neue Optionen standardmäßig aus |
| Panel / Tastatur | Radio-Gruppe „Gehäuse“ mit vier Optionen; Pfeiltaste wechselt von Beige zu Anthrazit; Häkchen „Gehäuse im Vollbild zeigen“; ungültige Werte (`gold`, `"yes"`) werden ignoriert |
| Speichern / Laden | Anthrazit + Vollbild-Gehäuse nach Reload wieder aktiv (`data-monitor="anthracite"`, Klasse `fs-case`, Radio und Häkchen gesetzt) |
| Vollbild ohne Gehäuse | `document.fullscreenElement` = `#crt`; Bildfläche 1267,6 × 1000 bei (86,2, 0) in 1440 × 1000 (720:568 mittig); `.crt-chin`, `.monitor-decor`, `.meter` ausgeblendet |
| Vollbild mit Gehäuse | alle vier Looks (auch Standard) vollständig innerhalb des Viewports, mittig, mit LEDs und Bedienleiste, ohne FPS/CPU-Zeile; z. B. Anthrazit in 1920 × 1080: 1395,1 × 1047,4 bei Faktor 1,246 |
| Weitere Formate | Beige in 1024 × 768 (Faktor 0,887), Hellgrau in 1366 × 768 (Faktor 0,793): vollständig sichtbar, kein Abschneiden |
| Laufender Betrieb | Start → Vollbild mit Gehäuse → Verlassen → Look-Wechsel im Fenster: Phase bleibt `running`, Status/Knopf wechseln korrekt, CRT-Ebenen bleiben aktiv |
| Überlappungen | Deko-Bedienung, Buchse, Markenaufdruck und LED-Gruppe überlappen sich in keinem Look (Abstände ≥ 8 px); FPS/CPU-Zeile liegt unter dem Gehäuse und oberhalb der Schnellsteuerung |
| Schmale Fenster | 900 px: Gehäuse passt in die einspaltige Ansicht; 390 × 844: Deko und Lautsprecher ausgeblendet, LEDs und Beschriftung bleiben lesbar, Monitor-Panel erscheint als festes Panel (10 … 380 px) mit Schließen-Knopf; Knopf bleibt auch bei gescrolltem Panel sichtbar und schließt es |

**Nur eingeschränkt getestet:** Esc wurde wie im bisherigen Protokoll nicht
im Headless-Browser geprüft (dort löst Esc die Browser-Vollbildtaste nicht
aus); das Verlassen erfolgte über `document.exitFullscreen()`. Firefox und
Edge wurden für die neuen Looks nicht separat getestet.


### Laufwerksfronten mit Diskettenschlitz (2026-12-29)

- **Umfang:** DF0 und DF1 im Reiter „Laufwerke“ sind jetzt gezeichnete
  3,5-Zoll-Laufwerke in `css/drives.css`. Die Fronten übernehmen den Monitor-Look
  (`data-monitor` am Panel, gesetzt von `A500Monitor.applyMonitor`). Schlitz,
  Diskette und Lüftungsschlitze sind dekorativ und `aria-hidden`; Name, Meta,
  Spur, Status, LED, Knöpfe und Drag & Drop bleiben die bisherigen echten
  Elemente. Die Greaseweazle-Karte ist nicht Teil der Gestaltung.
- **Zustand:** `A500Drives.renderDisk` setzt zusätzlich `has-disk` an der Karte
  und beschriftet das dekorative Diskettiketikett. Ohne Diskette bleibt der
  Schlitz leer („LEER“, „Keine Diskette eingelegt“). Mit Diskette steckt sie
  fast vollständig im Laufwerk, nur das untere Etikett schaut aus dem Schlitz.
  Beim Auswerfen fährt sie nach unten aus dem Schlitz heraus, bevor sie
  ausblendet. Die Animationsdauer ist bei `prefers-reduced-motion` aus.
- **Kompakte Front:** Die Laufwerksfront ist 96 px hoch und rund 314 px breit
  (Seitenverhältnis etwa 3,3 : 1); der Diskettenschlitz nimmt 60 % der Breite
  ein und ist nur wenig breiter als die 172 × 74 px große Diskette. Karten,
  Anzeigen und Knöpfe sind enger gesetzt; eine Karte ist rund 250–280 px hoch
  statt bisher 330–350 px. Der Monitor bleibt dabei unverändert.

Geprüft mit Headless-Chrome über `http://127.0.0.1` (1440 × 1100 und
390 × 844), ohne JS-Fehler:

| Prüfung | Ergebnis |
|---|---|
| Startzustand | DF0 und DF1 leer, Schlitz sichtbar leer, Diskette unsichtbar, „Auswerfen“/„Export“ deaktiviert; zwei echte LEDs innerhalb der Fronten, beide Fronten `aria-hidden`, GW-Karte unverändert |
| Monitor-Look wechseln | Beige, Anthrazit, Hellgrau und Standard ändern `data-monitor` an `#crt` und `#panel-drives`; Radien, Etikettfarbe und Kopfzeile werden ohne Emulator-Neustart übernommen |
| Echte ADF-Dateien | `hexlab.adf` in DF0 und `amospro-2.0.adf` in DF1 geladen: Diskette steckt fast vollständig im Schlitz (53 von 74 px im Gehäuse, 21 px sichtbar), Etikett und Anzeige nennen den Dateinamen, Metadaten vorhanden, „Auswerfen“/„Export“ aktiv; Diskette endet innerhalb der 96-px-Front |
| Etikett und lange Namen | Dateiname mit 90 Zeichen und langer Metatext: weder Karte noch Etikett laufen über; Name wird im schmalen Etikett einzeilig mit Auslassung gekürzt, die vollständige Anzeige bleibt darunter |
| LED und Spur | `setLed` mit Lesen (DF0) und Schreiben (DF1): Laufwerks-LEDs und Monitor-LEDs zeigen grün/rot, die Spurzeile wechselt passend die Farbe |
| Auswerfen | Nach dem Auswerfen wandert die Diskette sichtbar nach unten aus dem Schlitz (80 ms nach dem Klick bereits rund 21 px weiter unten, Unterkante bei 68 von 96 px), das Etikett bleibt währenddessen lesbar; danach blendet sie aus, „LEER“ erscheint verzögert, das Etikett wird nach 420 ms geleert und „Auswerfen“ ist deaktiviert |
| Drag & Drop | `drag-over` legt die dunkle Ablagefläche mit Amber-Rahmen über die gesamte Karte; Text „ADF hier ablegen“ bleibt lesbar |
| Schmale Fenster | 390 × 844 (Beige, DF0 mit `hexlab.adf`, DF1 leer): Karten 313 px breit, Bedienknöpfe umbrechen ohne Überlauf, Diskette und Etikett bleiben vollständig sichtbar |

**Nur eingeschränkt getestet:** Ein- und Ausfahrbewegung wurden über
Zwischenstände (80, 180 und 420 ms), Sichtbarkeit und Endposition sowie
Stichprobenbilder geprüft, nicht Bild für Bild vermessen. Firefox, Edge und
Screenreader wurden nicht separat getestet.


### Kompaktes Desktop-Layout (2026-12-29)

- **Umfang:** Ab 1021 px Fensterbreite ist die Seite auf die Fensterhöhe
  begrenzt (`100dvh`); Monitor und Schnellsteuerung stehen zentriert in einer
  höchstens 90 % breiten Bühne. Die Breite folgt zusätzlich der verfügbaren
  Layouthöhe (`cqh`), damit auch flache Fenster nichts abschneiden. Die
  Randspalte scrollt für sich allein, der Fußbereich wird auf dem Desktop
  ausgeblendet. Unter 1021 px bleibt das bisherige einspaltige Seitenlayout
  mit normalem Seitenscrollen erhalten.
- **Regeln:** `css/app.css`, Abschnitt „Responsiv“ (`@media (min-width: 1021px)`
  sowie eine Höhenregel bis 919 px für flache Fenster).

Geprüft mit Headless-Chrome, jeweils ohne horizontalen oder vertikalen
Seitenscrollbalken (`scrollWidth` = Fensterbreite, `scrollHeight` =
Fensterhöhe):

| Fenster | Look | Monitorbreite | Unterkante Schnellsteuerung | Randspalte |
|---|---|---|---|---|
| 1440 × 1000 | Standard | 891 px (90 %) | 938,4 px | 102–978 px, eigener Scrollbereich (1653 px Inhalt) |
| 1440 × 1000 | Hellgrau | 891 px | 978,2 px | wie oben; Gehäuse mit 32 px Fußabstand passt noch |
| 1366 × 768 | Standard | 634,2 px (höhenbegrenzt) | 735,8 px | 102–746 px |
| 1366 × 768 | Hellgrau | 634,2 px | 761,2 px | 102–761 px |
| 1440 × 900 | Beige Klassiker | 772,8 px (höhenbegrenzt) | 756,3 px | 102–878 px |
| 1440 × 900 | Hellgrau | 772,8 px | 884,9 px | 102–878 px |
| 1920 × 1080 | Anthrazit | 927 px (90 % der Maximalspalte) | 908,1 px | 102–1058 px |
| 1024 × 768 | Standard / Hellgrau | 516,6 px (90 % der schmalen Spalte) | 688,5 / 714 px | 102–746 px |
| 900 × 900 | Standard | 837 px | 895,8 px | einspaltig, Seite scrollt wie bisher (Dokument 2239 px) |

**Nur eingeschränkt getestet:** Die angezeigten Looks wurden bei 1440 × 1000
und 1366 × 768 geprüft; eine zusätzliche Hinweiszeile (Alert) wurde nicht
eingeblendet. Firefox und Edge wurden nicht separat getestet.


## Snapshots (29.12.2026)

**Umfang:** Drei IndexedDB-Slots und `.a500snap`-Dateien; Aufnahme nur an der
Bildgrenze bei stillstehendem Disketten-DMA. Disketteninhalte sind weder in
Slots noch in Dateien, nur SHA-256/Name/Groesse. Alte Disk-Fassungen werden
nur bei Bedarf und einmalig aufbewahrt.

Automatisiert mit Headless-Chrome ueber `http://127.0.0.1` geprueft:

| Pruefung | Ergebnis |
|---|---|
| Aufnahme/Wiederherstellung HexLab | Slot 1 gespeichert (1.075.865 Bytes inkl. Zustand, 901.120-Byte-Diskette nur als Verweis); nach Seiten-Neuladen geladen, Emulator angehalten, mit Weiter weitergelaufen |
| Folgebilder nach Laden | ausgehend vom selben Snapshot liefen Original und Wiederherstellung ueber vier aufeinanderfolgende Bildgrenzen exakt gleich: Zykluszeitpunkt, CPU-Register, PC und Chip-/Slow-RAM stimmten in jedem Bild ueberein; Custom/CIA/Audio/Copper/Blitter/Laufwerk ebenfalls, nur absichtliche Neuzeichnen-Flags und Darstellungs-Caches unterscheiden sich |
| Keine Disketten im Snapshot | ADF mit eindeutiger Zeichenkette bei Offset 500.000 eingelegt; Zeichenkette weder im Slot noch in der exportierten `.a500snap` zu finden, Datei 1.075.866 Bytes |
| Datei Export/Import | Export erzeugt `A500SNP1`-Datei; Import in frischem Browserprofil ohne Diskette wird mit Nennung von DF0, Name und SHA-256 abgelehnt (Emulator bleibt aus); nach Aufnahme derselben ADF in die Bibliothek laedt die Datei und haelt an |
| Geaenderte Bibliotheksdiskette | Slot gespeichert, Bibliotheksfassung ueberschrieben; alte Fassung liegt einmal in `diskVersions`, Slot laedt weiterhin genau diese Fassung; nach Loeschen des Slots wird die alte Fassung aufgeraeumt |
| Geloeschte Bibliotheksdiskette | Wird eine von einem Slot referenzierte Diskette geloescht, bleibt ihre Fassung erhalten und der Slot laedt weiterhin |
| ROM-Pruefung | Slot mit KickSlopStart gespeichert, auf AROS umgestellt: Laden wird mit Meldung ueber benoetigtes und aktives ROM abgelehnt, Zustand bleibt unveraendert |
| Datenbank-Migration | Bestehende v1-Datenbank mit ADF wird auf v2 erweitert; Stores `diskVersions`/`snapshots` und SHA-256-Index angelegt, altes ADF-Byte bleibt unveraendert, SHA-256 nachgetragen |
| Oberflaeche | Reiter "Zustand" mit drei Karten, Speichern/Laden/Loeschen, Datei-Export/Import; Speichern im Pausenzustand deaktiviert und mit Hinweis begruendet; Fehlermeldungen im bestehenden Hinweisfeld |
| Formatpruefung | Roundtrip grosser Typed Arrays, CRC32-Erkennung einer manipulierten Datei, Ablehnung falscher Kennung/Version/Blocklaengen; reine JS-SHA-256 stimmt mit Node/OpenSSL ueberein |

**Vom Nutzer bestaetigt:** Ein Spiel mit laufender Audioausgabe liess sich
speichern und wieder laden und lief anschliessend weiter.

**Nicht abschliessend geprueft:** Copper-/Blitter-Sonderfaelle und
Diskettenzugriff genau waehrend des Aufnahmezeitpunkts wurden nicht mit
eigenen Titeln durchgespielt; die Mechanik ist fuer diese Faelle implementiert,
aber nicht so breit wie HexLab erprobt. Firefox/Edge wurden fuer die
Snapshot-Oberflaeche nicht separat getestet.

## ProTracker 2.3F Examples (30.12.2026)

**Umfang:** Zusatzdiskette `disks/protracker-examples.adf` (Volume `Examples`,
OFS, 901.120 Bytes) zur ProTracker-2.3F-Diskette, in der Bibliothek unter der
Karte „ProTracker 2.3F“ als Zeile **Examples** geführt. Enthält das eigene
Demo-MOD `mod.a500lab_demo` (GPL-2.0-or-later, deterministisch in
`tools/build-bundled-adf.py` synthetisiert) sowie fünf unveränderte
Public-Domain-MODs von Boris M. Lorenz aus Aminet `retro05`/`retro07`/`retro08`.

| Pruefung | Ergebnis |
|---|---|
| Bau | `python tools/build-bundled-adf.py --title protracker-examples` baut ADF und `js/disk-protracker-examples.js`; SHA-256 `68cf67c05e6907dc10a3be20bacd73ba8e615cac173d2fb31bebfab770a5745f`, CRC32 `45CF2372` |
| ADF-Inhalt | `xdftool list`: sechs MOD-Dateien, `README.A500LAB`, `LICENSE.TXT`, `LICENSE.GPL`, `Retro05.readme`, `Retro07.readme`, `Retro08.readme`; belegt 726 KiB von 880 KiB |
| Demo-MOD | 19.552 Bytes, Signatur `M.K.`, 4 Kanäle, 7 beschriftete Samples (Kick, Snare, Hihat, OpenHat, Bass, Pad, Lead), 8 Patterns, 12 Order-Einträge, 76,8 s; SHA-256 `a9613403ae13311e0bca4ee4214b63e55a8c82f192f1383a7c63f2a4a0fb4714` |
| Demo-MOD dekodiert | mit ffmpeg/libmodplug ohne Fehler gelesen; `volumedetect` mean -19,6 dB, max -5,7 dB (kein Clipping) |
| PD-MODs | alle fünf aus dem ADF extrahiert; SHA-256 identisch mit den Originalen aus `retro05.lha`/`retro07.lha`/`retro08.lha`; mit ffmpeg/libmodplug dekodierbar (Dauer 276,4 s bis 325,4 s) |
| Lizenzprüfung | `licenses/ProTracker-Examples.txt` enthält Urheber, Public-Domain-Zitat, Bedingungen und Hashes; Original-`distrib.readme` der drei Pakete auf der Diskette |
| Projektprüfungen | `python tools/verify-embedded.py`: alle Prüfungen bestanden (inkl. ADF == JS-Base64 und Positivliste); `node --check js/bundled.js js/disk-protracker-examples.js`; `python -m py_compile tools/build-bundled-adf.py tools/verify-embedded.py` |
| Bibliothek (Headless-Chrome, `file://`) | Karte „ProTracker 2.3F“ zeigt zwei Diskette-Zeilen: „Programmdiskette“ (mit Startknopf) und „Examples“ (DF0/DF1/Export, kein Startknopf); Metadaten CRC32/SHA-256/Lizenz und Beschreibung werden gerendert; keine JavaScript-Fehler |

**Nicht separat geprüft:** Laden und Abspielen der MOD-Dateien im emulierten
ProTracker 2.3F (nur Format-/Decoder-Prüfung mit ffmpeg/libmodplug und
ADF-Inhaltsprüfung); Firefox/Edge wurden für die Bibliothekskarte nicht
separat getestet.

## M3U-Mehrdisketten-Spiele (30.12.2026)

**Umfang:** M3U-/M3U8-Listen (z. B. aus EmulationStation) für DF0/DF1:
ADF- oder ZIP-Einträge, Zuordnung `.adf` <-> `.zip`, M3U + ADFs/ZIPs per
Mehrfachauswahl, Ordner-Drop und ZIP mit M3U (auch verschachtelte ZIPs mit je
einer ADF). Die Disketten werden als Bibliotheksgruppe geführt und lassen sich
über die Umschaltleiste im Laufwerk wechseln (auch im laufenden Betrieb).

| Prüfung | Ergebnis |
|---|---|
| Parser/Pfadzuordnung (Node) | Kommentare, `#EXTM3U`/`#EXTINF`, Leerzeilen, relative Pfade, Unterordner, `..`, Backslashes, URL-Codierung und `.adf`/`.zip`-Wechselzuordnung aufgelöst |
| ZIP mit M3U (Node) | `extractPlaylist` liefert ADFs in Listenreihenfolge; normales ZIP ohne M3U liefert weiterhin `null` und die erste ADF |
| M3U + ZIPs (Headless-Chrome) | M3U mit `.adf`-Einträgen und ausgewählten `.zip`-Dateien lädt zwei Disketten als M3U-Satz; M3U mit `.zip`-Einträgen funktioniert ebenso |
| Ordner-Drop (Headless-Chrome, Mock) | Ordner mit M3U und ADFs in Unterordnern wird rekursiv gelesen und korrekt zugeordnet |
| ZIP mit M3U + inneren ZIPs (Headless-Chrome) | Äußeres ZIP mit M3U und zwei ZIP-Disketten lädt beide ADFs als M3U-Satz |
| Umschalten/Bibliothek/Reload | ◀/▶/Auswahl wechseln die Diskette; Bibliotheksgruppe zeigt beide Disketten, Eject und erneutes Einlegen aus der Gruppe funktionieren; nach Reload wird der aktive Stand inklusive M3U-Leiste wiederhergestellt; Löschen entfernt den ganzen Satz |
| Fehlende Dateien | Einzelne M3U ohne Disketten meldet die fehlenden Einträge mit Hinweis auf Mehrfachauswahl, Ordner-Drop oder ZIP |
| Projektprüfungen | `node --check` für geänderte JS-Dateien; `python tools/verify-embedded.py` alle Prüfungen bestanden |

**Nicht separat geprüft:** Firefox/Edge; sehr große Sammlungen mit vielen
Einträgen; Einträge in ZIP-Archiven mit anderen Formaten als ADF/ZIP.
