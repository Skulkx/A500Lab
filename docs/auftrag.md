# Auftrag: Amiga 500 im Browser („A500 Lab“)

> Ursprünglicher Auftrag, für die Veröffentlichung archiviert; erledigte Punkte sind abgehakt.

## 1. Auftrag
Baue eine lokal im Browser laufende Amiga-500-Umgebung im Stil eines „Hardware-Labors“.

- **Emulator-Kern:** SAE (Scripted Amiga Emulator), https://github.com/naTmeg/ScriptedAmigaEmulator
- **Kickstart-Ersatz:** KickSlopStart, https://github.com/Thaolia/KickSlopStart (Releases)
- **UI-Vorbild:** https://github.com/jandej/e486-web. Nur als Ideenvorlage nutzen, **keinen Code kopieren**.
- **Sprache der Oberfläche:** Deutsch.

## 2. Stand
- Manuell getestet: Workbench bootet mit SAE + KickSlopStart.
- Noch nicht geprüft: Start per `file://`, Spiele-Kompatibilität, Schreiben auf Disketten.

## 3. Harte Anforderungen
1. Läuft vollständig lokal. **Keine** CDNs, externen Fonts, Telemetrie oder Netzwerkzugriffe zur Laufzeit.
2. Startbar auf zwei Wegen:
   - Doppelklick auf `index.html` (`file://`)
   - lokaler Server: `start.ps1` (Windows) und `start.sh` (Linux/macOS), Basis `python -m http.server`, gebunden an `127.0.0.1`
3. Reines HTML, CSS und JavaScript mit klassischen `<script>`-Tags. **Keine ES-Module, kein Build-Schritt, kein Framework**, kein `fetch()` für lokale Dateien.
4. Node.js ist nur für Entwicklung und Tests erlaubt.

## 4. Rechtliches
- SAE: GPL-2.0-or-later. Das Gesamtprojekt steht unter GPL, Copyright-Header bleiben erhalten.
- KickSlopStart: MIT. Lizenztext beilegen, Version und SHA-256 dokumentieren.
- **Niemals committen:** originale Kickstart-ROMs, Workbench- oder Spiele-ADFs (`.gitignore`).
- `db/aros-*.bin` aus SAE nicht übernehmen.

## 5. Bekannte Fakten zu SAE (Commit `8ebce7b`, vor Nutzung prüfen)
- Referenz für die API: `example.htm` und `example.js`. Die Reihenfolge der Script-Tags muss exakt übernommen werden.
- Ablauf: `sae = new ScriptedAmigaEmulator()`, `cfg = sae.getConfig()`, `sae.setModel(SAEC_Model_A500, 0)`, anpassen, `await sae.start()`.
- **ROM erst nach `setModel()` setzen**, Felder: `cfg.memory.rom.{name,data,size,crc32}`. `data` ist String oder `Uint8Array`.
- Disketten: `cfg.floppy.drive[n].file.{name,data,size,crc32}`, im laufenden Betrieb `sae.insert(n)` / `sae.eject(n)`.
- Ausgabe: `cfg.video.id`. LEDs, Ereignisse, Fehler und serielle Schnittstelle über `cfg.hook.*`.
- `crc32()` steckt in `example.js`, nicht im Kern. In eine eigene Hilfsdatei übernehmen (mit GPL-Hinweis).
- **Falle bei `file://`:** Standard-Audio ist AudioWorklet, `addModule("sae/audio_worklet.js")` schlägt dort voraussichtlich fehl. Dann `cfg.audio.api = SAEC_Config_Audio_API_ScriptProcessor` setzen.
- Der Worklet-Pfad ist relativ zum HTML-Dokument. Das Verzeichnis `sae/` bleibt deshalb im Projektwurzelverzeichnis.
- Audio startet in Browsern erst nach Klick oder Tastendruck.
- A500-Ziel: PAL, 68000, OCS, 512 KB Chip-RAM + 512 KB Slow-RAM, kein Fast-RAM.

## 6. Struktur
```
index.html
start.ps1 / start.sh
css/app.css
js/app.js            Start und Verdrahtung
js/emulator.js       einzige Schicht, die SAE anspricht
js/rom-kickslop.js   ROM als Base64 (generiert)
js/storage.js        IndexedDB
js/ui/               monitor.js, drives.js, controls.js, debug.js, debugger.js
sae/                 Kern, möglichst unverändert
tools/embed-rom.py   erzeugt js/rom-kickslop.js aus der .rom
licenses/
```

## 7. Phasen
Jede Phase endet mit lauffähigem Stand, Commit und kurzem Testprotokoll. Erst bei erfüllten Kriterien weitermachen.

### Phase 1: Grundgerüst
- [x] SAE-Kern übernehmen, Commit-Hash in `sae/VERSION` notieren
- [x] `embed-rom.py` schreiben, ROM-Version und SHA-256 prüfen und festhalten
- [x] Minimale Seite: Start, Stop, Reset, ADF-Auswahl für DF0

**Fertig, wenn:** Eine eigene Workbench-1.3.3-ADF per `file://` und per Server bootet, in Chrome/Edge und Firefox, mit Ton auf beiden Wegen.

### Phase 2: Bedienung
- [x] Laufwerke DF0 und DF1 mit Drag & Drop, Auswerfen, LEDs und Spuranzeige
- [x] Pause, Stummschalten, Vollbild, Maus, Tastatur, Joystick
- [x] Verständliche Fehlermeldungen (`SAEE_*`)

**Fertig, wenn:** Ein Diskettenwechsel im laufenden Betrieb funktioniert.

### Phase 3: Speichern
- [x] ADF-Bibliothek und Einstellungen in IndexedDB
- [x] Untersuchen, wie SAE Schreibzugriffe auf Disketten ablegt; geänderte ADFs speichern und exportieren
- [x] Ohne IndexedDB (mögliche Einschränkung bei `file://`) weiterlaufen und darauf hinweisen

**Fertig, wenn:** Eine auf Diskette gespeicherte Datei nach Neuladen noch vorhanden ist.

### Phase 4: Labor-Oberfläche
- [x] CRT-Monitor mit abschaltbaren Effekten (nur CSS oder eigener Code)
- [x] A500-Gehäuse bzw. Mainboard als eigene SVG-Grafik mit anklickbaren Chips (CPU, Agnus, Denise, Paula, CIAs) und Erklärtexten
- [x] Serielle Konsole über `cfg.hook.serial`

**Fertig, wenn:** Alles ohne Netzwerk funktioniert (Netzwerk-Tab der Entwicklerwerkzeuge prüfen).

### Phase 5: Debugger (optional)
- [x] Zuerst nur analysieren: Wie kommt man an CPU-Register und Speicher?
- [x] Änderungsvorschlag an SAE vorlegen und **Freigabe abwarten** (Plan: [debugger-plan.md](debugger-plan.md)); freigegeben und als Patch P3 umgesetzt (ein Upstream-Issue/PR ist optional)
- [x] Register-Ansicht, Hex-Viewer, Disassembler, Breakpoints, Einzelschritt, RAM-Schreiben (siehe [debugger.md](debugger.md))

## 8. Arbeitsregeln während der Entwicklung
- Vor dem Coden den SAE-Quellcode lesen, keine API erraten.
- Bei unklaren Architekturentscheidungen **erst fragen**.
- Änderungen in `sae/` minimal halten und in `sae/PATCHES.md` dokumentieren.
- Bei Bootfehlern mit AROS- oder eigenem Original-ROM gegenprüfen, um ROM- und Emulatorfehler zu trennen.
- Nichts als getestet melden, was nicht im Browser ausgeführt wurde.
