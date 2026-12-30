# A500 Lab – Amiga 500 im Browser

Ein lokal laufendes „Hardware-Labor“ für den Amiga 500: Der Emulator
[SAE (Scripted Amiga Emulator)](https://github.com/naTmeg/ScriptedAmigaEmulator)
läuft mit dem freien Kickstart-Ersatz
[KickSlopStart](https://github.com/Thaolia/KickSlopStart) direkt im Browser.
Die Oberfläche ist deutsch und komplett offline nutzbar – keine CDNs, keine
externen Schriften, keine Telemetrie, kein `fetch()` für lokale Dateien.

| Laufwerke, Monitor & Steuerung | Mainboard & ROM-Auswahl |
|---|---|
| ![A500 Lab – Oberfläche](docs/screenshot.png) | ![A500 Lab – Hardware-Reiter](docs/screenshot-hardware.png) |

- **A500 im Browser:** SAE-Kern mit eingebettetem KickSlopStart-ROM (kein
  originales Kickstart nötig), 68000, OCS, PAL, 512 KiB Chip- + 512 KiB Slow-RAM.
- **DF0/DF1:** ADF und ZIP-Archive sowie M3U-Listen für Mehrdisketten-Spiele
  (z. B. aus EmulationStation) per Dateiauswahl oder Drag & Drop,
  Hot-Swap, ADF-Bibliothek in IndexedDB, Export, Autosave. Die Laufwerke sind
  als breite, flache 3,5-Zoll-Fronten im Monitor-Look mit Diskettenschlitz
  gezeichnet; eingelegte Disketten stecken fast vollständig darin.
- **Bedienung:** Maus/Tastatur (Pointer Lock), Gamepads, Pause (Strg+P), Ton,
  Vollbild mit CRT-Effekten (wahlweise mit Monitorgehäuse), deutsche
  Fehlermeldungen.
- **Monitor-Looks:** Standard (bisheriger Monitor, voreingestellt) sowie
  Beige Klassiker, Anthrazit und Hellgrau – gezeichnete CSS-Gehäuse, frei
  nachempfunden, ohne externe Bilder oder echte Markenzeichen. Die
  Laufwerksfronten DF0/DF1 übernehmen denselben Look.
- **Labor:** anklickbares A500-Mainboard, serielle Konsole mit
  Host-COM-Durchleitung, Kickstart-ROM-Auswahl (eigene ROMs oder AROS).
- **Debugger:** eigener Reiter mit Registern, Disassembler, Hex-Viewer,
  Breakpoints, Einzelschritt und RAM-Schreiben (Details:
  [docs/debugger.md](docs/debugger.md)).
- **Zustand (Snapshots):** drei lokale Slots und Datei `.a500snap` mit CPU,
  RAM, Chips und Laufwerksmechanik. Disketten und ROM werden nur über
  SHA-256/Name referenziert - keine Disketteninhalte im Snapshot. Details:
  [docs/snapshots.md](docs/snapshots.md).
- **Extras:** Laufwerksgeräusche aus dem WinUAE/FS-UAE-Soundsatz und ein
  echtes Diskettenlaufwerk am Greaseweazle-Adapter als ADF-Quelle/-Ziel.
- **Machbarkeitsstudie A600/A1200:** isolierter Test-Harness mit Messwerten und
  Befunden außerhalb der A500-Oberfläche, siehe
  [spike/README.md](spike/README.md) und [spike/RESULTS.md](spike/RESULTS.md).
- **Offline:** reines HTML/CSS/JS ohne Build und Framework – läuft per
  `file://` oder über den mitgelieferten lokalen Server.

## Starten

Es gibt zwei Wege, das Labor zu öffnen:

1. **Direkt per Doppelklick auf `index.html`** (`file://`).
   Der Ton läuft dort über `ScriptProcessorNode`, weil Browser
   `audioWorklet.addModule("sae/audio_worklet.js")` auf `file://` blockieren.
   Der ScriptProcessor-Pfad ist in A500 Lab gepatcht (feste Resampling-Rate
   statt variabler Tonhöhe, siehe `sae/PATCHES.md`).
2. **Über den lokalen Server** (bindet nur an `127.0.0.1`, Basis
   `python -m http.server`):
   - Windows: `.\start.ps1` (optional `-Port 8090`, `-NoBrowser`)
   - Linux/macOS: `./start.sh` (optional Port als erstes Argument)
   - danach <http://127.0.0.1:8080/index.html> öffnen.

Voraussetzung ist lediglich ein aktueller Browser (getestet mit Chrome, Edge
und Firefox) und für den Server Python 3. Node.js wird nur für Entwicklung und
Tests gebraucht, nicht zum Betrieb.

## Bedienung

- **Start / Stop / Reset** oben rechts. „Start“ schaltet den A500 ein
  (KickSlopStart-ROM ist fest eingebettet), „Reset“ macht einen weichen Reset.
- **Laufwerke DF0 und DF1** (Reiter „Laufwerke“): ADF oder ein ZIP-Archiv mit
  ADF per Dateiauswahl oder Drag & Drop auf die Laufwerkskarte legen,
  auswerfen, exportieren. Im laufenden Betrieb werden Disketten sofort
  gewechselt. Jede Karte zeigt Disknamen, Größe/CRC32, LED (grün = Lesen, rot
  = Schreiben), Spur/Seite und den Speicherstatus. Ohne Diskette bootet
  KickSlopStart nicht (siehe Hinweise). Die gezeichnete Laufwerksfront zeigt
  bei geladenem Image die Diskette fast vollständig im Schlitz; beim Auswerfen
  fährt sie sichtbar heraus.
  - **ZIP-Archive:** Unterstützt werden unverschlüsselte ZIPs mit den
    Methoden „gespeichert“ und „Deflate“ (auch Unterordner, `__MACOSX`-Junk
    und mehrere Einträge). Verwendet wird die erste ADF (`.adf`, bevorzugt
    901.120 Bytes; ohne `.adf`-Endung ein Eintrag mit genau 901.120 Bytes).
    Enthält ein Archiv mehrere ADFs, wird die erste geladen und ein Hinweis
    nennt die Anzahl. ZIP64, verschlüsselte Archive und andere
    Kompressionsmethoden werden mit verständlicher Meldung abgelehnt; die ADF
    landet wie gewohnt in der Bibliothek. Enthält das ZIP zusätzlich eine
    M3U-Liste, werden die darin genannten ADFs in Listenreihenfolge als
    Mehrdisketten-Satz geladen.
  - **M3U-Listen (Mehrdisketten-Spiele, z. B. aus EmulationStation):**
    Eine `.m3u`/`.m3u8`-Datei nennt einen Eintrag pro Zeile (Kommentare mit
    `#`, Leerzeilen und `#EXTM3U`/`#EXTINF` werden ignoriert, Pfade relativ
    zur Liste oder Unterordner). Als Einträge dürfen ADF-Dateien oder
    ZIP-Archive mit je einer ADF stehen (auch wenn die Liste `.adf` nennt und
    die Dateien als `.zip` vorliegen oder umgekehrt). Weil der Browser nicht
    selbstständig Nachbardateien öffnen darf, gibt es drei Wege: M3U und
    Disketten (ADF/ZIP) gemeinsam über „ADF/ZIP/M3U laden …“ auswählen, den
    Ordner mit M3U und Disketten auf ein Laufwerk ziehen oder ein ZIP-Archiv
    mit M3U und ADFs/ZIPs laden (auch verschachtelte ZIPs mit je einer ADF).
    Fehlt eine genannte Datei, nennt eine Meldung die fehlenden Einträge.
    Nach dem Laden erscheint im Laufwerk eine Umschaltleiste („◀“ / Auswahl /
    „▶“) für die Disketten des Satzes; der Wechsel funktioniert auch im
    laufenden Betrieb (z. B. wenn das Spiel „Diskette 2“ verlangt). Alle
    Disketten landen in der Bibliothek und werden dort als ein M3U-Satz mit
    gemeinsamer „→ DF0/DF1“- und Löschen-Aktion angezeigt; der zuletzt aktive
    Stand wird beim nächsten Laden wiederhergestellt. Pro Eintrag wird derzeit
    ADF (901.120 Bytes) bzw. ein ZIP mit einer solchen ADF unterstützt.
- **Schnellsteuerung** unter dem Monitor: Pause/Weiter, Ton stumm/an,
  Vollbild, Monitor, Laufwerk-Sounds. **Pause/Weiter** geht per Knopf oder
  Tastenkombination **Strg+P** (verhindert den Druckdialog des Browsers und
  wird nicht an den Amiga weitergegeben). Die **Leertaste** wird während des
  Betriebs immer an den Amiga durchgereicht und löst keine Bedienknöpfe aus –
  auch nicht, wenn ein Knopf den Fokus hat; in Textfeldern (z. B. Serieller
  Konsole) bleibt sie ein normales Leerzeichen. Das Vollbild umfasst die
  gesamte Bildschirmfläche mit
  Canvas, Pause-/Idle-Overlay und CRT-Ebenen (Scanlines, Leuchtkraft, Vignette,
  Flimmern bleiben also auch im Vollbild sichtbar); Esc beendet es im Browser,
  Stop/Fehler verlassen es automatisch. Mit der Option **„Gehäuse im Vollbild
  zeigen“** erscheint statt der reinen Bildfläche der vollständige gewählte
  Monitor (Gehäuse, Bedienleiste, echte LEDs) mittig und proportional
  eingepasst auf schwarzem Hintergrund; das gilt auch für den Standard-Look.
  Geänderte Einstellungen (Eingabe oder
  ROM) zeigen dort einen Hinweis mit "Jetzt neu starten". Ab 1021 px
  Fensterbreite passt der Monitor auf 90 % verkleinert und zentriert
  zusammen mit der Schnellsteuerung ohne Seitenscrollbalken ins Fenster; bei
  flacheren Fenstern wird er zusätzlich etwas kleiner. Die Randspalte scrollt
  dann für sich allein.
- **Bibliothek** (Reiter „Bibliothek“): Oben stehen **mitgelieferte
  Softwaretitel** als aufklappbare Karten (Titel, Badge „Mitgeliefert“,
  Erklärtext, Startoptionen, Aktionen). Sie sind mitgeliefert, nicht löschbar
  und bei Änderungen über „Auf Original zurücksetzen“ wiederherstellbar. Ein
  Export ist eine normale, eigene Kopie. Darunter liegen die eigenen
  ADF-Disketten aus IndexedDB: in DF0/DF1 einlegen, exportieren oder löschen.
  Jede geladene ADF wird automatisch abgelegt; geänderte Disketten werden
  automatisch gespeichert (Schreibzugriffe holt die Oberfläche über
  `sae.getDisk()` aus dem Emulator, siehe
  [docs/schreibzugriffe.md](docs/schreibzugriffe.md)). Einstellungen und
  eingelegte Bibliotheks-Disketten werden beim nächsten Laden
  wiederhergestellt. Ohne IndexedDB läuft alles weiter (auch die
  mitgelieferten Karten), dann aber nur im Arbeitsspeicher – die Seite weist
  oben und in der Bibliothek darauf hin.
- **Eingabe** (Reiter „Eingabe“): Maus einfangen (Pointer Lock), Amiga-Tastatur,
  Port 1 (Maus / Joystick per WASD+1/2 / Joystick per Gamepad) und Port 2
  (Joystick per Pfeiltasten, WASD, Ziffernblock, Gamepad oder Aus). Gamepads
  und USB-Joysticks werden über die Gamepad-API erkannt und mit Namen
  angezeigt; bis zu zwei Geräte lassen sich gleichzeitig an Port 1 und Port 2
  betreiben (dasselbe Gerät nicht doppelt; Mischbetrieb mit Tastatur-Joystick
  möglich). Vor dem Start einmal eine Taste am Controller drücken, damit der
  Browser ihn meldet. Geänderte Einstellungen gelten nach „Jetzt neu starten“.
  Klick in den Monitor gibt Maus und Tastatur an den Amiga, ein Klick in ein
  Bedienfeld gibt die Tastatur an den Browser zurück. Windows-/Meta-Taste =
  Amiga-Taste.
- **Zustand** (Reiter "Zustand"): drei Slots mit Speichern, Laden und
  Löschen sowie Export/Import als `.a500snap`. Ein Snapshot enthält den
  A500-Rechenzustand (CPU, RAM, Chips, Laufwerksmechanik), aber **keine
  Disketteninhalte**. Disketten werden nur über Bibliotheksname und SHA-256
  referenziert; ROM über seine Kennung. Fehlt eine passende Diskette oder
  stimmt das ROM nicht, ist der Snapshot ungültig und wird nicht geladen.
  Speichern geht nur bei laufendem Emulator (Aufnahme an der nächsten
  Bildgrenze ohne Diskettenzugriff); Laden hält den Emulator an. Alte
  Disk-Fassungen werden nur aufbewahrt, solange ein lokaler Snapshot sie
  braucht, und von mehreren Snapshots geteilt. Exportierte Dateien enthalten
  keine Disketten; sie bleiben ladbar, solange die passenden Fassungen in der
  Bibliothek liegen. Details: [docs/snapshots.md](docs/snapshots.md).
- **Hardware** (Reiter „Hardware“): eigene SVG-Mainboard-Grafik mit acht
  anklickbaren Chips (68000, Agnus, Denise, Paula, CIA-A, CIA-B, Kickstart-ROM,
  Gary) und Erklärtexten samt Einstellung im Emulator; der Kickstart-Chip
  zeigt dabei das aktuell gewählte ROM. Darunter **Kickstart-ROM**:
  Standard ist das eingebettete KickSlopStart. **AROS** (m68k-Nightly
  `20261229`, Haupt- und Extended-ROM je 512 KiB) ist **mitgeliefert** und
  lässt sich mit „AROS verwenden (mitgeliefert)“ auswählen (APL-1.1-Hinweise in
  `THIRD-PARTY.md`; bis zum Nachweis mit eigener Software als experimentell
  gekennzeichnet). Eigene ROMs lassen sich weiterhin laden – z. B. originales
  Kickstart 1.3 (256 KiB). Eigene ROMs werden nur lokal in IndexedDB
  gespeichert, nie hochgeladen und nie ins Repository übernommen;
  „KickSlopStart verwenden“ stellt den Standard wieder her. Ein ROM-Wechsel im
  laufenden Betrieb wirkt nach „Jetzt neu starten“.
- **Monitor-Looks** (Aufklapper „▤ Monitor“ in der Schnellsteuerung):
  **Standard** ist der bisherige Monitor und bleibt voreingestellt.
  **Beige Klassiker** (warmes, leicht vergilbtes Gehäuse mit dunkler
  Röhrenmaske, Lautsprecherfeldern und Knopfleiste, angelehnt an einen
  1084S-D1), **Anthrazit** (mattes Schwarz mit schmalen Lautsprecherleisten,
  angelehnt an 1084S-P/Studio-Monitore) und **Hellgrau** (weich gerundetes
  helles Gehäuse mit vorgesetzter Bedienleiste und Farbakzent, angelehnt an
  einen CM 8833). Die Gehäuse sind reine CSS-Zeichnungen ohne echte
  Markenzeichen; nur PWR, DF0 und DF1 sind echte, funktionierende Anzeigen,
  alles andere am Gehäuse ist Dekoration. Die Auswahl wirkt sofort (auch im
  laufenden Betrieb), wird gespeichert und gilt ohne Neustart. Die
  Laufwerksfronten von DF0 und DF1 im Reiter „Laufwerke“ wechseln denselben
  Look mit; ihre LEDs bleiben ebenfalls echte Anzeigen. FPS/CPU stehen bei den
  alternativen Looks als kleine Zeile unter dem Gehäuse.
- **CRT-Effekte:** Scanlines, Leuchtkraft & Farbe, Vignette und Flimmern –
  reine CSS-Ebenen über dem Canvas, einzeln und als Ganzes abschaltbar,
  Einstellung wird gespeichert; sie funktionieren auch im Vollbild.
- **Laufwerksgeräusche** („♪ Laufwerk-Sounds“ in der Schnellsteuerung):
  aufgenommene Klänge des Diskettenlaufwerks aus dem freien WinUAE/FS-UAE-Soundsatz
  („Improved drive sounds“: `drive_click`, `drive_spin`, `drive_spinnd`,
  `drive_startup`, `drive_snatch`), eingebettet in `js/sounds-floppy.js` –
  kein Laden zur Laufzeit, komplett offline. Ein Zustandsautomat wie in
  WinUAE/FS-UAE (`driveclick.cpp`) steuert je Laufwerk Motor an/aus,
  Hochlauf (`startup`), Kopfaufsetzen beim ersten Start mit Diskette
  (`snatch`), Endlosschleife (`spin` mit Diskette, `spinnd` leer) und
  Spurwechsel-Klicks (bis zu 3 gleichzeitig, max. 22 je Spurdifferenz).
  Die Klicks laufen über einen Tiefpass (2,4 kHz) mit leichter Bassanhebung
  und etwas langsamerer Wiedergabe – das Schnarren klingt dadurch tiefer und
  dumpfer als die Rohaufnahme. Einlegen und Auswerfen ergänzt ein kurzer
  synthetischer Rastklang. Kurze Motorabfrage-Impulse von KickSlopStart (LED
  an/aus im Millisekundenabstand, auch mit wechselnder Spurnummer an DF1)
  lösen weder Motorstart noch Schrittmotor-Klicks aus; Schrittgeräusche gibt
  es nur bei tatsächlich drehendem Motor. Bleibt das Motor-Signal nach dem
  Laden dauerhaft anstehen, blendet der Zustandsautomat die Spin-Schleife nach
  1,8 Sekunden ohne Spurwechsel oder Schreibzugriff aus und nimmt sie bei
  neuer Aktivität wieder auf (kein Endlos-Loop im Leerlauf).
  Ein-/ausschaltbar, Lautstärkeregler (Standard 60 %), Einstellung wird
  gespeichert; „Ton: stumm“ und Pause schalten auch diese Geräusche aus.
- **HexLab 1.0 (mitgeliefert):** Die Karte „HexLab 1.0“ in der Bibliothek
  startet den eigenen Speicher-Hexeditor mit Scan-Engine: Snapshots mit
  Filtern nach geänderten/größeren/kleineren Werten, Wertsuche im ganzen RAM,
  Muster-Erkennung mit Hervorhebung, RAM-Patches mit Undo, Lesezeichen,
  Dateninspektor und `.snap`-Dateien. Mitgeliefert ist das Demo-Ziel
  `HexLabDemo`, dessen Werte sich laufend ändern. Bedienung, technische
  Details und Grenzen: [docs/hexlab.md](docs/hexlab.md).
- **AMOS Professional 2.0 (mitgeliefert):** Die Karte „AMOS Professional
  2.0“ in der **Bibliothek** fasst die startbare Systemdiskette und sechs
  Zusatzdisketten als eigene Zeilen zusammen: **Systemdiskette**,
  **Accessories**, **Tutorial**, **Examples**, **Productivity 1**,
  **Productivity 2** und **Compiler**. Die Systemdiskette (Volume
  `AMOSPro`) enthält den AMOS-Editor (`AMOSPro` und `APSystem`),
  Systembibliotheken, Compiler-Kern `APCmp`, Konfigurationen und wie bisher
  die sieben Accessoires im Ordner `Accessories` und wird über
  „AMOS Professional starten“ in DF0 gebootet. Mit angehaktem
  „Turbo“-Kästchen nutzt der Start den schnellen Diskettenzugriff (ca. 20–25 s
  statt etwa einer Minute; gilt nur für diesen einen Start). Die übrigen
  Disketten tragen die Volume-Namen `AMOSPro_Accessories`, `AMOSPro_Tutorial`,
  `AMOSPro_Examples`, `AMOSPro_Productivity1`, `AMOSPro_Productivity2` und
  `AMOSPro_Compiler`. **Wenn AMOS danach fragt** (z. B. nach der
  Accessories-Diskette für Hilfe, Disc Manager oder die Editor-Accessoires),
  die passende Diskette in der Karte über „In DF1 einlegen“ einlegen – auch im
  laufenden Betrieb – und im AMOS-Requester „Retry“ drücken; alternativ die
  Diskette schon vor dem Start in DF1 legen. Die Systemdiskette bleibt in DF0.
  Programme, die in AMOS auf einer Diskette gespeichert werden, landen wie bei
  jeder Diskette in der Bibliothek und werden beim nächsten Einlegen
  wiederverwendet. Die Systemdiskette aktiviert beim Start automatisch eine
  **deutsche Tastaturbelegung** (QWERTZ mit ä/ö/ü/ß; `SetMap` +
  `devs/keymaps/d`, eigenständige KeyMap) – es gibt nichts umzuschalten. Eine
  ältere, unveränderte Kopie der Systemdiskette in der Bibliothek wird beim
  nächsten Start der AMOS-Karte automatisch durch den neuen Stand ersetzt
  (vom Nutzer geänderte Kopien mit gespeicherten Programmen bleiben erhalten).
  AMOS Professional 2.0 steht unter der MIT-Lizenz (© 1992 EuroPress Software,
  2020 François Lionet); die beiden Zusatzprogramme auf der Systemdiskette
  stehen unter GPL-2.0-or-later; siehe [`THIRD-PARTY.md`](THIRD-PARTY.md).
- **Eddy 1.01 (mitgeliefert):** Die Karte "Eddy 1.01" startet den schlanken
  Freeware-Texteditor von Falco Kirschbein (Kickstart 1.3, 68000, deutsche und
  englische Oberfläche) mit Suchen/Ersetzen, Undo/Redo und
  Syntaxhervorhebung. Die Eddy-Dateien sind unverändert; die Diskette heißt
  `ENV`, damit Eddy seine Recent-Liste unter Kickstart 1.3 ohne
  `ENV:`-Assign nach `ENV:Eddy.recent` schreiben kann. Lizenz:
  `licenses/Eddy-Freeware.txt`.
- **Uedit 4.0 (mitgeliefert):** Die Karte "Uedit 4.0" startet den
  Public-Domain-Vollbildeditor von Rick Stiles (Juli 1992) mit Menüs,
  Undo/Redo, Split-Screen und anpassbaren Tastenbelegungen. `UE` ist an drei
  Stellen gepatcht, damit der Editor ohne die Workbench-Bibliothek
  `diskfont.library` startet und auf `graphics.library/OpenFont("topaz.font", 8)`
  zurückfällt; Details stehen in `licenses/Uedit-PublicDomain.txt`, in
  `THIRD-PARTY.md` und in `README.A500LAB` auf der Diskette.
- **ProTracker 2.3F (mitgeliefert):** Die Karte "ProTracker 2.3F" bündelt die
  startbare Programmdiskette und die Zusatzdiskette **Examples** als zwei
  Zeilen. Gestartet wird der klassische 4-Kanal-MOD-Tracker von Olav Sørensen
  (BSD-3-Clause) mit Pattern- und Sample-Editor, Disk-Op und Quadrascope von
  der Programmdiskette in DF0; dort sind keine Samples oder Demo-MODs
  vorbelegt. Die Diskette **Examples** (Volume `Examples`, in DF1 einlegen)
  enthält das eigene Demo-MOD `mod.a500lab_demo` („A500 Lab Demo“,
  GPL-2.0-or-later, mit sieben beschrifteten Samples) sowie fünf unveränderte
  Public-Domain-MODs von Boris M. Lorenz (`mod.revelate!`,
  `mod.steinbert_alein`, `mod.trancedance_true`, `mod.weissbrot_blues`,
  `mod.barnards_star`) mit den Original-Readmes. Im Disk-Op-Bildschirm von
  ProTracker `DF1` wählen und eine MOD-Datei laden. Lizenztexte:
  `licenses/ProTracker-BSD-3-Clause.txt` und
  `licenses/ProTracker-Examples.txt`.
- **Eigenes Laufwerk (Greaseweazle):** Im Reiter „Laufwerke“ lässt sich ein
  echtes 3,5-Zoll-DD-Laufwerk am Greaseweazle-Adapter per Web-Serial-API
  anbinden (Chrome, Edge, Firefox; `file://`, `http://127.0.0.1` oder https).
  „Diskette einlesen & einlegen“ liest die echte Diskette (80 Zylinder × 2
  Seiten, AmigaDOS-DD, 11 Sektoren) als Flux, dekodiert sie im Browser zu
  einem ADF und legt sie direkt in DF0/DF1 und in der Bibliothek ab.
  „Auf echte Diskette schreiben“ schreibt ein ADF aus DF0/DF1 Spur für Spur
  zurück (mit Rückfrage und optionaler Rückprüfung). Details und Grenzen:
  [docs/greaseweazle.md](docs/greaseweazle.md).
- **Konsole** (Reiter „Konsole“): serielle Ausgabe über `cfg.hook.serial`
  (Bytes von `serial.device`), Eingabefeld zum Senden über `cfg.hook.serial.get`
  mit wählbarem Zeilenende (LF, CR, CR+LF, ohne), Empfangs- und Sendezähler
  sowie Ereignisprotokoll. Darunter der **Host-COM-Port (Passthrough)**: Über
  die Web-Serial-API des Browsers wird ein echtes serielles Gerät am Host
  angeschlossen (Baudrate 9600–115200, 8N1). Amiga-Ausgaben gehen an den
  Host-Port, Host-Eingaben landen in der Warteschlange für `serial.device`.
  Ist die API nicht verfügbar, bleiben die Knöpfe deaktiviert und ein Hinweis
  erscheint; die Konsole selbst funktioniert immer.
- **Debugger** (Reiter „Debugger“): Status mit Haltegrund (läuft / Pause /
  Breakpoint bei `$…` / Schritt) und Knöpfen **Pause/Weiter**, **Schritt**,
  **Weiter bis Breakpoint**. Breakpoints lassen sich schon vor dem Start setzen
  und bleiben über Emulator-Neustarts innerhalb der Seitensitzung erhalten.
  Dazu Register (D0–D7, A0–A7, PC, SR mit Flags T/S/IPL/X/N/Z/V/C, USP/ISP,
  IRC, Opcode, stopped), Disassembler ab PC oder freier Adresse (PC-Zeile
  markiert) und ein Hex-Viewer (8×16 Bytes mit ASCII-Spalte, 128-Byte-Seiten).
  Klicks auf A-Register/USP/ISP springen im Hex-Viewer zur Adresse, ein Klick
  auf PC lässt den Disassembler wieder dem PC folgen. I/O- und unbelegte
  Bereiche zeigt der Viewer als „nicht lesbar“ (keine I/O-Seiteneffekte); im
  Haltezustand lassen sich Hex-Bytes in RAM schreiben, Schreibversuche nach
  ROM/I/O werden mit Meldung abgelehnt. Bedienung, Schnittstelle und Grenzen:
  [docs/debugger.md](docs/debugger.md).

## Stand der Umsetzung

| Phase | Inhalt | Status |
|-------|--------|--------|
| 1 | Grundgerüst: SAE-Kern, KickSlopStart eingebettet, Start/Stop/Reset, ADF für DF0 | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) |
| 2 | Bedienung: DF0/DF1, Drag & Drop, LEDs, Spur, Pause, Ton, Vollbild, Maus/Tastatur/Joystick, Fehlermeldungen | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) |
| 3 | Speichern: ADF-Bibliothek und Einstellungen in IndexedDB, geänderte ADFs sichern/exportieren, Fallback ohne IndexedDB | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) und [Schreibzugriffe](docs/schreibzugriffe.md) |
| 4 | Labor: CRT-Monitor mit abschaltbaren Effekten, A500-Mainboard-SVG mit Chips und Erklärtexten, serielle Konsole, Offline-Nachweis | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) |
| 5 | Debugger (optional): Register, Disassembler, Hex-Viewer, Breakpoints, Einzelschritt, RAM-Schreiben (SAE-Patch P3) | umgesetzt, siehe [Debugger-Doku](docs/debugger.md), [Analyse](docs/debugger-analyse.md), [Plan](docs/debugger-plan.md) und [Testprotokoll](docs/testprotokoll.md) |
| Erweiterungen | CRT-Effekte im Vollbild, Kickstart-ROM-Auswahl (Original/AROS), mehrere Joysticks, COM-Port-Terminal + Host-Passthrough, Monitor-Looks (Beige Klassiker, Anthrazit, Hellgrau) und Gehäuse im Vollbild | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) „Nachbesserungen“ |
| Erweiterungen 2 | Aufgenommene Laufwerksgeräusche (WinUAE/FS-UAE), eigenes Laufwerk über Greaseweazle | umgesetzt, siehe Testprotokoll Abschnitte 9–11 |
| Erweiterungen 3 | Bibliothek mit aufklappbaren Karten für mitgelieferte Software (Badge, Löschschutz, Zurücksetzen), AMOS dorthin umgezogen, AROS-ROMs mitgeliefert und auswählbar | umgesetzt (HexLab, Bibliothek, AROS-Auswahl), siehe [docs/hexlab.md](docs/hexlab.md) |
| Erweiterungen 4 | HexLab 1.0: eigener Speicher-Hexeditor mit Snapshots, Scan-Filtern, Wertsuche, Mustern und Demo-Ziel als ADF | umgesetzt, siehe [docs/hexlab.md](docs/hexlab.md) |
| Erweiterungen 5 | Snapshots: drei IndexedDB-Slots und `.a500snap` mit vollständigem A500-Zustand; Disketten nur als SHA-256-Verweis, aufbewahrte Disk-Fassungen ohne Redundanz | umgesetzt, siehe [docs/snapshots.md](docs/snapshots.md) |
| Erweiterungen 6 | Stilisierte Laufwerksfronten mit Diskettenschlitz und fast vollständig eingelegter Diskette im Monitor-Look, Ein-/Ausfahrbewegung; Desktop-Monitor auf 90 % mit fensterhoher Ansicht ohne Seitenscrollbalken | umgesetzt, siehe [Testprotokoll](docs/testprotokoll.md) „Laufwerksfronten“ |

## Offline und Datenschutz

- Es werden keine externen Ressourcen geladen: keine CDNs, keine Webfonts, keine
  Bilder aus dem Netz, keine Telemetrie. Die einzigen Anfragen beim Laden sind
  die lokalen Projektdateien (bei `http://127.0.0.1` an den lokalen Server,
  bei `file://` aus dem Projektordner) sowie ein `data:`-Favicon.
- Getestet mit abgeschaltetem Netzwerk (`context.setOffline(true)`): `file://`
  lädt und spielt vollständig offline; eine über `http://127.0.0.1` geladene
  Seite bleibt nach dem Offline-Schalten voll bedienbar.
- Es gibt keine Netzwerkaufrufe zur Laufzeit; `start.ps1`/`start.sh` starten
  lediglich `python -m http.server` gebunden an `127.0.0.1`.

## Hinweise und bekannte Eigenheiten

- **Workbench-1.3.3-D-ADF:** Nach etwa 12–15 Sekunden erscheint das
  KickSlopStart-Bootfenster („AmigaSlopDOS“) mit dem Workbench-Banner. Die
  Startup-Sequenz dieser Diskette wartet danach in `wait >NIL: 5 mins` auf das
  Ende von `StartupII`; KickSlopStart v0.2.74 bricht dieses Warten nicht durch
  `break 1 C` ab, sodass der Workbench-Desktop erst nach Ablauf der 5
  emulierten Minuten erscheint (im Test mit `cfg.debug.turbo` nach ca. 3
  Minuten echter Zeit nachgewiesen). Das gleiche Verhalten zeigt das
  SAE-Referenzbeispiel `example.htm`; es liegt an KickSlopStart bzw. der
  Diskette, nicht an dieser Oberfläche. Andere Boot-Disketten sind davon nicht
  betroffen.
- **Ohne Diskette** zeigt KickSlopStart v0.2.74 in SAE (auch im
  Upstream-Beispiel) nach dem Start einen weißen Bildschirm statt des
  Insert-Disk-Bildschirms. Mit einer bootfähigen ADF in DF0 bootet er.
- **Vollbild:** Standardmäßig zeigt das Vollbild nur die Bildschirmfläche mit
  CRT-Effekten (schwarze Ränder bei abweichendem Seitenverhältnis);
  Bedienelemente sind dabei nicht sichtbar. Mit „Gehäuse im Vollbild zeigen“
  wird der komplette gewählte Monitor samt Rahmen und LEDs proportional in den
  Bildschirm eingepasst. Esc beendet das Vollbild im Browser, Stop/Fehler
  verlassen es automatisch.
- **Eigene ROMs:** Der A500 bleibt als Hardware fest eingestellt (68000, OCS,
  PAL, 512 KiB Chip + 512 KiB Slow). ROMs, die einen anderen Prozessor
  verlangen (z. B. Kickstart 3.1 für A1200), werden mit passender deutscher
  Meldung abgelehnt. Für AROS muss der Dateiname des Haupt-ROMs „aros“
  enthalten (die Release-Dateien tun das) und das Extended-ROM geladen sein.
- **Host-COM-Port:** Die Web-Serial-API muss der Browser bereitstellen
  (Chrome, Edge, Firefox in sicheren Kontexten, z. B. `http://127.0.0.1` oder
  `https`). Die eingestellte Baudrate ist die Host-Gegenstelle; die
  Amiga-Software bestimmt ihr eigenes serielles Tempo. Mit echter serieller
  Hardware wurde nicht getestet, wohl aber die komplette Brücke mit einem
  simulierten Port.
- **Gamepads** werden über die Gamepad-API des Browsers gelesen; vor dem Start
  einmal eine Taste drücken, damit der Browser den Controller meldet. Mit
  physischen Controllern wurde nicht getestet (Test mit zwei synthetischen
  Gamepads).
- **Serielle Konsole:** KickSlopStart schreibt im Normalbetrieb nichts auf die
  serielle Schnittstelle; die Konsole zeigt Ausgaben von Software, die
  `serial.device` verwendet.
- **M3U-Listen:** M3U wird als reine Textliste gelesen (ein Eintrag pro Zeile,
  `#`-Kommentare, relative Pfade inkl. Unterordner/`..`, absolute Pfade über
  den Dateinamen). Einträge dürfen ADF-Dateien oder ZIP-Archive mit je einer
  ADF sein; nennt die Liste `.adf` und vorhanden ist nur die gleichnamige
  `.zip` (oder umgekehrt), wird passend zugeordnet. Ein automatischer
  Diskettenwechsel anhand der Amiga-Laufwerksanforderung ist nicht möglich; der
  Wechsel erfolgt über die Umschaltleiste im Laufwerk. Werden nur einzelne
  Dateien ausgewählt, müssen M3U und alle referenzierten ADFs/ZIPs gemeinsam
  markiert werden (oder den Ordner bzw. ein ZIP mit M3U und ADFs/ZIPs
  verwenden). Nicht unterstützte Formate wie ADZ/DMS werden mit einer Meldung
  abgelehnt.
- **ZIP-Archive:** Deflate-komprimierte ZIPs brauchen die Browser-API
  `DecompressionStream` (in Chrome, Edge und Firefox vorhanden). Nur
  unverschlüsselte ZIPs mit „gespeichert“ oder „Deflate“ werden unterstützt.
  Archiv mit mehreren ADFs: die erste wird verwendet (Hinweis nennt die
  Anzahl); einzelne Disketten lassen sich weiterhin direkt als ADF laden.
- **AMOS Professional 2.0:** Läuft mit dem eingebetteten KickSlopStart
  direkt von der mitgelieferten System-ADF (OFS, 880 KiB); der erste Start
  dauert mit Turbo-Diskette etwa 20–25 s, mit Originalgeschwindigkeit knapp
  eine Minute. Der Begrüßungs-Splash lässt sich per Klick in den Monitor und
  Enter schließen. Die Zusatzdisketten (Accessories, Tutorial, Examples,
  Productivity 1/2, Compiler) liegen als eigene ADFs in derselben
  Bibliothekskarte und werden bei Bedarf in DF1 eingelegt. Die
  Systemdiskette behält ihren bisherigen `Accessories`-Ordner und ihr
  Maus-/Editor-Verhalten; im AMOSPro-Launcher ist lediglich der Auto-Assign-
  Name für diesen Ordner gepatcht (`AMOSPro_Accessories:` →
  `AMOSPro_AccessoryXX:`), damit AmigaDOS die Volume-Namen `AMOSPro_*` über
  die eingelegten Disketten auflöst und bei Bedarf nach der passenden
  Zusatzdiskette fragt. Die ADFs werden mit `tools/build-amos-adf.py` aus dem
  MIT-lizenzierten Upstream-Repository gebaut (Details und SHA-256 in
  [`disks/README.md`](disks/README.md) und
  [`THIRD-PARTY.md`](THIRD-PARTY.md)).
  - **Deutsche Tastatur:** Die Diskette richtet über `SetMap` und
    `devs/keymaps/d` beim Start die deutsche QWERTZ-Belegung ein (z/ y
    getauscht, ä/ö/ü/ß auf den gewohnten Tasten, Alt/AltGr-Ebene für
    `@ { } [ ] \ | ~`); das gilt auch, wenn die Diskette unter einem
    originalen Kickstart 1.3 gebootet wird.
  - **Maus unter KickSlopStart:** Das eingebettete ROM v0.2.74 trägt einen
    kleinen A500-Lab-Patch (`tools/patches/kickslopstart-relmouse.patch`):
    Mausereignisse setzen `IEQUALIFIER_RELATIVEMOUSE` sowie die Tasten-Bits
    (`LEFTBUTTON`/`RIGHTBUTTON`/`MIDBUTTON`) in `ie_Qualifier`. Ohne das
    Relativmaus-Bit bleibt der AMOS-Zeiger stehen, ohne die Tasten-Bits
    ignoriert AMOS Klicks (es liest den Tastenzustand aus `ie_Qualifier`);
    Workbench nutzt `ie_Code` und war nicht betroffen. Details in
    [`THIRD-PARTY.md`](THIRD-PARTY.md).
  - **Originales Kickstart 1.3:** Die Diskette startet auch mit einem eigenen
    Kickstart-1.3-ROM (A500, 256 KiB). Die `S/startup-sequence` benutzt dafür
    nur LF-Zeilenenden; mit CRLF meldet Kickstart 1.3 `Unknown command` und
    Workbench/AMOS brechen mit Returncode 10 ab.
- **Eigenes Laufwerk (Greaseweazle):** Das echte Laufwerk ist Quelle und Ziel
  für ADF-Images, kein Echtzeit-Laufwerk: Der SAE-Kern arbeitet nur mit
  Disk-Images. Der Greaseweazle muss Firmware ≥ 0.31 im
  Normalmodus haben; unterstützt wird AmigaDOS-DD (80 Spuren, 2 Seiten,
  11 Sektoren). Fehlende Sektoren werden mit „-=[BAD SECTOR]=-“ gefüllt und
  gemeldet. Schreiben überschreibt die echte Diskette nach einer Rückfrage.
  Getestet mit einem protokollgetreuen Simulator (Web-Serial-Mock) und per
  Codec-Kreuzvergleich mit der Greaseweazle-Referenz, nicht auf echter
  Hardware. Der Browser-Zugriff erfolgt über die lokale Web-Serial-API; es
  werden keine Daten an Server übertragen.
- **Laufwerksgeräusche:** Werden nur bei laufendem Emulator abgespielt; der
  erste Start-Klick entsperrt die Audioausgabe des Browsers. Die Geräusche
  reagieren auf SAEs LED-/Spur-Hooks (`hook.led.df`) sowie Ein-/Auswurf in der
  Oberfläche. Sehr kurze Motorimpulse (Laufwerksabfrage durch Kickstart,
  < 20 ms) starten keinen Motor. Die fünf Sample-Aufnahmen stammen aus
  WinUAE/FS-UAE (GPL-2.0-or-later, siehe `THIRD-PARTY.md`); sie liegen als
  Base64 in `js/sounds-floppy.js` und werden nicht von externen Servern
  geladen. Einlegen/Auswerfen ist synthetisch ergänzt.
- **Klang unter `file://`:** Dort läuft SAE über `ScriptProcessorNode` (siehe
  „Starten“). Der A500-Lab-Patch P2 in `sae/audio.js` liest diesen Pfad mit
  fester Rate und regelt den Puffer-Füllstand über die Bildrate, wie es der
  Worklet-Pfad unter `http://127.0.0.1` tut; der frühere Tonhöhen-Wobble ist
  damit behoben (Details und Messwerte in [`sae/PATCHES.md`](sae/PATCHES.md)).

## Verzeichnisstruktur

```text
index.html               Oberfläche (klassische Script-Tags, keine Module)
start.ps1 / start.sh     lokaler Server (127.0.0.1, python -m http.server)
css/app.css              Gestaltung inkl. CRT-Effekte
css/monitors.css         Monitor-Looks, Monitor-Panel und Vollbild-Gehäuse
css/drives.css           Laufwerksfronten DF0/DF1, Diskettenschlitz und Diskette
js/app.js                Start und Verdrahtung der Oberfläche
js/emulator.js           einzige Schicht, die SAE anspricht
js/storage.js            IndexedDB: ADF-Bibliothek, Einstellungen, eigenes ROM
js/sha256.js             SHA-256 (WebCrypto mit JS-Rueckfall) fuer Disketten-/ROM-Kennungen
js/snapshots.js          Snapshot-Dateiformat (.a500snap): Kopf, Pruefsumme, Binaerbloecke
js/zip.js                ZIP-Leser für ADF-Disketten und M3U-Sätze in ZIP-Archiven
js/m3u.js                M3U-Parser und Pfadzuordnung für Mehrdisketten-Spiele
js/serial-bridge.js      Host-COM-Port-Brücke (Web-Serial-API)
js/greaseweazle.js       Eigenes Laufwerk: Greaseweazle-Protokoll, Flux-PLL, AmigaDOS-MFM-Codec
js/hardware-sound.js     Laufwerksgeräusche: Zustandsautomat + WebAudio-Wiedergabe
js/sounds-floppy.js      generiert: WinUAE/FS-UAE-Laufwerks-Samples als Base64
js/crc32.js              CRC32-Hilfe (aus SAEs example.js, GPL-Hinweis)
js/bundled.js            Katalog der mitgelieferten Software (Karten, Erklärtexte, Startoptionen)
js/rom-kickslop.js       generiert: KickSlopStart-ROM als Base64
js/rom-aros.js           generiert: AROS-ROMs (Haupt + Extended) als Base64
js/disk-amospro.js       generiert: AMOS-Professional-2.0-System-ADF als Base64
js/disk-amospro-*.js     generiert: AMOS-Zusatzdisketten (Accessories, Tutorial, Examples, Productivity 1/2, Compiler) als Base64
js/disk-hexlab.js        generiert: HexLab-1.0-ADF als Base64
js/ui/monitor.js         Monitor-Looks, LEDs, Overlays, CRT-Effekte, Vollbild
js/ui/drives.js          Laufwerkskarten DF0/DF1, Drag & Drop, Spur/LED
js/ui/greaseweazle.js    Karte „Eigenes Laufwerk“ (Verbinden, Einlesen, Schreiben)
js/ui/library.js         ADF-Bibliothek (Liste, Einlegen, Export, Löschen)
js/ui/controls.js        Transport, Schnellsteuerung, Eingabe-, Monitor- und CRT-Einstellungen
js/ui/board.js           Mainboard-SVG: Chips und Erklärtexte
js/ui/debug.js           serielle Konsole und Ereignisprotokoll
js/ui/debugger.js        Debugger-Reiter (Register, Disassembler, Hex-Viewer, Breakpoints)
js/ui/snapshots.js       Zustand-Reiter: drei Slots, Datei-Export/Import
sae/                     SAE-Kern (siehe sae/VERSION und sae/PATCHES.md)
tools/embed-rom.py       erzeugt js/rom-kickslop.js aus dem .rom (optional --patch-note)
tools/embed-sounds.py    erzeugt js/sounds-floppy.js aus den WinUAE/FS-UAE-WAVs
tools/embed-aros.py      erzeugt js/rom-aros.js aus aros-rom.bin + aros-ext.bin
tools/build-amos-adf.py  baut disks/amospro-*.adf und js/disk-amospro*.js (AMOS Pro 2.0 + Zusatzdisketten)
tools/build-hexlab-adf.py baut disks/hexlab.adf und js/disk-hexlab.js (HexLab 1.0)
tools/hexlab/            HexLab-Quellen (hexlab.c, hexlab_demo.c, font8x8.h) + README
tools/keymap/            SetMap.s + vorgebautes SetMap, gen_keymap.py (deutsche KeyMap, eigene GPL-Programme)
tools/patches/           kickslopstart-relmouse.patch (A500-Lab-Patch am eingebetteten KickSlopStart-ROM)
disks/amospro-*.adf      mitgelieferte AMOS-Professional-2.0-Disketten (System, Accessories, Tutorial, Examples, Productivity 1/2, Compiler; siehe disks/README.md)
disks/hexlab.adf         mitgelieferte HexLab-1.0-Diskette (eigene Software, GPL-2.0-or-later)
licenses/                GPL-2.0.txt, KickSlopStart-MIT.txt, AMOS-MIT.txt, AROS-APL-1.1.txt, AROS-ACKNOWLEDGEMENTS.txt
docs/hexlab.md           HexLab: Funktionen, Bedienung, Umsetzung, Grenzen
docs/testprotokoll.md    Testprotokolle je Phase
docs/schreibzugriffe.md  Analyse: wie SAE Schreibzugriffe ablegt
docs/debugger.md         Debugger: Bedienung, Schnittstelle, Patch P3, Grenzen
docs/snapshots.md        Snapshots: Inhalt, Disk-Verweise, Slots, Dateiformat, Grenzen
docs/debugger-analyse.md Phase 5: Register-/Speicherzugriff, Vorschlag an SAE
docs/debugger-plan.md    Phase 5: Umsetzungsplan (umgesetzt, historische Planung)
docs/greaseweazle.md     Eigenes Laufwerk über Greaseweazle: Bedienung, Protokoll, Codec, Grenzen
spike/                   isolierte Machbarkeitsstudie A600/A1200 (Harness, Messwerte, Screenshots)
docs/auftrag.md          ursprüngliche Aufgabenbeschreibung (mit erledigten Phasen)
docs/screenshot*.png     Bilder für diese README
tools/verify-embedded.py prüft ROM-/WAV-Hashes und das Verbot von Amiga-Images
.github/workflows/ci.yml Prüfung: Syntax, eingebettete Hashes, keine Amiga-Images
THIRD-PARTY.md           Herkunft, Versionen, SHA-256, Lizenzen
LICENSE                  vollständiger Lizenztext (GNU GPL v2)
```

## Prüfungen (Entwicklung)

- `python tools/verify-embedded.py` prüft die SHA-256-Werte des eingebetteten
  KickSlopStart-ROMs, der beiden AROS-ROMs (samt Lizenztexten), der fünf
  WinUAE/FS-UAE-WAVs, der sieben AMOS-Professional-2.0-Disketten und der
  HexLab-1.0-Diskette (jeweils samt Einbettung) und stellt sicher, dass keine
  originalen Amiga-Images (`.rom`, `.adf`, `.adz`, `.dms`, `.hdf`, `.ipf`,
  `.scp`) im Projektordner liegen – Ausnahmen sind `disks/amospro-*.adf`
  (System- und Zusatzdisketten) und `disks/hexlab.adf`.
- `python -m py_compile tools/*.py` und `node --check js/*.js js/ui/*.js`
  prüfen die Syntax; dieselben Schritte laufen in
  [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
- Die ausführlichen Browser-Tests (Playwright: Chrome/Edge/Firefox ×
  `file://`/`http://127.0.0.1`, u. a. Boot, Speichern, Laufwerksgeräusche,
  Greaseweazle-Simulator) sind im [Testprotokoll](docs/testprotokoll.md)
  dokumentiert. Die Testskripte und Testmedien liegen außerhalb des
  Repositories.

## ROM aktualisieren

`js/rom-kickslop.js` wird nicht von Hand bearbeitet:

```powershell
python tools/embed-rom.py KickSlopStart-vX.Y.Z.rom --sha256sums SHA256SUMS
```

Das Skript prüft Größe (256 KiB) und SHA-256 gegen die `SHA256SUMS` des
Releases und schreibt Version, SHA-256 und Base64 in die JS-Datei. Danach
`THIRD-PARTY.md` aktualisieren und die Änderung committen.

Das derzeit eingebettete ROM ist der Quellstand v0.2.74 **plus** dem Patch
[`tools/patches/kickslopstart-relmouse.patch`](tools/patches/kickslopstart-relmouse.patch)
(Relativmaus-Flag `IEQUALIFIER_RELATIVEMOUSE` und Tasten-Bits in
`ie_Qualifier` für AMOS-Maus und -Klicks). Es wird aus dem
KickSlopStart-Quellbaum mit vasm/vlink gebaut (der ungepatchte Quellstand
ergibt byteidentisch das Release-ROM) und mit
`python tools/embed-rom.py <rom> --version v0.2.74 --sha256 <hash> --patch-note "<text>"`
eingebettet; `tools/verify-embedded.py` und `THIRD-PARTY.md` nennen den
gepatchten Hash.

## Rechtliches und Lizenzen

- **Lizenz:** Das Gesamtprojekt steht unter **GPL-2.0-or-later** (SPDX:
  `GPL-2.0-or-later`), Copyright (C) 2026 die A500-Lab-Autoren. Der
  vollständige Lizenztext der GNU GPL v2 liegt in [`LICENSE`](LICENSE) (Kopie
  in [`licenses/GPL-2.0.txt`](licenses/GPL-2.0.txt)); die Dateiköpfe und
  [`THIRD-PARTY.md`](THIRD-PARTY.md) nennen „Version 2 oder jede spätere
  Fassung“.
- **SAE (Scripted Amiga Emulator):** GPL-2.0-or-later, Copyright (C) 2012
  Rupert Hausberger. `sae/` ist bis auf die dokumentierten Patches P2
  (`sae/audio.js`, Tonhöhen-Wobble) und P3 (Debug-Schnittstelle in `cpu.js`,
  `m68k.js`, `memory.js`, `amiga.js`) unverändert (`sae/VERSION`,
  `sae/PATCHES.md`). Die Änderungen stehen unter derselben Lizenz wie das
  Gesamtprojekt.
- **KickSlopStart:** MIT, Copyright (c) 2026 Thaolia; eingebettet ist ein
  eigener Build aus dem Quellstand v0.2.74 mit dem dokumentierten
  A500-Lab-Patch (Maus- und Tasten-Qualifier, `tools/patches/kickslopstart-relmouse.patch`),
  262.144 Bytes, SHA-256 in [`THIRD-PARTY.md`](THIRD-PARTY.md), Lizenztext in
  [`licenses/KickSlopStart-MIT.txt`](licenses/KickSlopStart-MIT.txt).
- **Laufwerks-Sounds:** „Improved drive sounds“ aus WinUAE/FS-UAE
  (GPL-2.0-or-later, Urheber James Bagg, Toni Wilen und Frode Solheim), als
  Base64 in `js/sounds-floppy.js`; Quellen, Größen und SHA-256 stehen in
  [`THIRD-PARTY.md`](THIRD-PARTY.md).
- **Greaseweazle:** Protokoll und AmigaDOS-Codec wurden nur anhand der
  öffentlichen Referenz (Public Domain/Unlicense) eigenständig in JavaScript
  umgesetzt; es wurde kein Code übernommen.
- **AMOS Professional 2.0:** MIT-Lizenz, Copyright (c) 1992 Europress Software
  und (c) 2020 Francois Lionet; Quelle ist das offizielle Repository
  <https://github.com/AOZ-Studio/AMOS-Professional-Official>
  (Commit `533b4b1f…`). Die Diskette `disks/amospro-2.0.adf` (System) und die
  sechs Zusatzdisketten `disks/amospro-*.adf` sind daraus gebaut; die
  Systemdiskette enthält zusätzlich zwei eigene GPL-2.0-or-later-Programme
  (`SetMap` und `devs/keymaps/d`, Quellen in `tools/keymap/`). Lizenztext in
  [`licenses/AMOS-MIT.txt`](licenses/AMOS-MIT.txt), Größen und SHA-256 in
  [`THIRD-PARTY.md`](THIRD-PARTY.md) und [`disks/README.md`](disks/README.md).
- **e486-web** diente nur als Ideenvorlage; es wurde kein Code übernommen.
- **Keine geschützten Amiga-Images:** Originale Kickstart-ROMs, Workbench-
  und Spiele-ADFs werden **niemals** committet (siehe `.gitignore`);
  `db/aros-*.bin` aus SAE wurde nicht übernommen (die mitgelieferten AROS-ROMs
  stammen aus dem offiziellen Nightly-Build, siehe `THIRD-PARTY.md`). ADFs im
  Repository sind nur die MIT-lizenzierten AMOS-Disketten
  (`disks/amospro-2.0.adf` und `disks/amospro-*.adf`) und die eigene,
  GPL-lizenzierte `disks/hexlab.adf`. Eigene ROMs und ADFs lädt die Oberfläche
  nur lokal im Browser.
- **HexLab:** eigene Software der A500-Lab-Autoren unter GPL-2.0-or-later
  (`tools/hexlab/`, `disks/hexlab.adf`, `js/disk-hexlab.js`); der
  Zeichensatz enthält ASCII-Glyphen aus `font8x8_basic` (Public Domain).
- **AROS:** ROMs unter der AROS Public License 1.1, unverändert eingebettet
  in `js/rom-aros.js`; Lizenztexte in `licenses/AROS-*.txt`.
- **Marken:** Amiga und Kickstart sind Marken ihrer jeweiligen Inhaber;
  dieses Projekt steht in keiner Verbindung zu ihnen.
