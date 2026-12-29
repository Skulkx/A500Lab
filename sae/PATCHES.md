# Änderungen am SAE-Kern

Übernommen von <https://github.com/naTmeg/ScriptedAmigaEmulator>, Commit
`8ebce7b8beb9ebe243e5ea7b5150b3f16f665303` (SAE 0.9.20, 27.12.2026).

## Patchliste

| Datum | Datei | Änderung |
|-------|-------|----------|
| 2026-12-27 | `sae/audio.js` | **P1 (durch P2 abgelöst):** `process_sound_buffer_scriptprocessor()` fing beim Start Ausreißer des gleitenden Mittelwerts ab (verhinderte `RangeError` in `cacheread()`). |
| 2026-12-28 | `sae/audio.js` | **P2:** ScriptProcessor-Pfad (`file://`) liest mit fester Resampling-Rate (wie der Worklet-Pfad) und regelt den Puffer-Füllstand über `docorrection()` (Bildrate). Beseitigt das Tonhöhen-Wobble; P1 wird dadurch gegenstandslos. |
| 2026-12-29 | `sae/cpu.js`, `sae/m68k.js`, `sae/memory.js`, `sae/amiga.js` | **P3:** Debug-Schnittstelle (Register, seiteneffektfreier RAM-/ROM-Zugriff, Disassembler, Breakpoints, Einzelschritt, sofortiges Wiederanlaufen). Standardmäßig wirkungslos. |

| 2026-12-29 | `sae/cpu.js`, `m68k.js`, `memory.js`, `custom.js`, `copper.js`, `blitter.js`, `events.js`, `playfield.js`, `cia.js`, `audio.js`, `disk.js`, `input.js`, `serpar.js`, `rtc.js`, `amiga.js` | **P4:** vollstaendiger Maschinenzustand fuer Snapshots (`getSnapshotState`/`setSnapshotState` je Modul, Aufnahme an der Bildgrenze, Wiederherstellung vor der ersten Instruktion). Ohne Snapshot-Nutzung keine Verhaltensaenderung. |

Alle Anpassungen der Oberfläche liegen außerhalb von `sae/` (in `js/`).
`sae/audio_worklet.js`, `sae/disassembler.js` und die übrigen SAE-Dateien sind
unverändert. (Der Debug-Patch heißt **P3**, weil P1/P2 bereits durch die
Audio-Patches belegt sind; im ursprünglichen Debugger-Plan hieß er noch P2.)

## P3 – Debug-Schnittstelle (`cpu.js`, `m68k.js`, `memory.js`, `amiga.js`)

**Zweck:** Der Reiter „Debugger“ in A500 Lab braucht Register, einen
seiteneffektfreien Speicherzugriff, Disassemblierung sowie Haltepunkte und
Einzelschritte. Die öffentliche API steckt ausschließlich in
`ScriptedAmigaEmulator` (`sae/amiga.js`); die Oberfläche spricht nur über
`js/emulator.js` mit ihr. Der Patch ändert nichts am normalen Emulationsablauf,
solange der Debugger nicht genutzt wird.

**`sae/cpu.js`** – In den drei Interpreter-Schleifen (`runPrefetch000`,
`runPrefetch020`, `runNormal`) steht am Anfang der Instruktionsschleife nach
`regs.instruction_pc = getPC()`:

```js
if (SAED_debug_break !== null && SAED_debug_break(regs.instruction_pc)) {
    exit = true;
    break;
}
```

`SAED_debug_break` (deklariert in `amiga.js`, Standard `null`) wird nur gesetzt,
während Breakpoints existieren oder ein Einzelschritt läuft. Ohne Debugger
bleibt es bei einem `null`-Vergleich je Instruktion, sonst bei einem
Funktionsaufruf.

**`sae/amiga.js`** – Globale Variable `SAED_debug_break` (im Konstruktor auf
`null` zurückgesetzt) und der Debug-Zustand je Instanz: Breakpoint-Liste,
Schrittbudget, „aktuellen PC einmal überspringen“, Haltegrund/-adresse. Der Hook
`debugBreakHook` prüft Breakpoints und Einzelschritt; bei Treffer setzt er
`SAEV_command = SAEC_command_Pause` und liefert `true`, sodass die CPU-Schleife
verlassen wird. Der folgende Tick läuft in den bestehenden `m68k_pause`-Pfad
(`paused = true`, `pause_program(1)`, `paused`-Hook) – Pause-Zustand, Ton und
Laufwerk der Oberfläche bleiben konsistent. Bricht jemand die Pause auf dem
normalen Weg (`SAEV_command = Resume`, z. B. Strg+P) ab, verwirft
`pause_program(0)` einen offenen Debug-Schritt/Haltegrund.

Neue Methoden auf `ScriptedAmigaEmulator`:

- `debugGetRegisters()` – Momentaufnahme (D0–D7, A0–A7, PC, SR samt Flags,
  USP/ISP/MSP, IRC, Opcode, `stopped`); `null`, wenn der Emulator nicht läuft.
- `debugGetState()`, `debugIsHalted()` – Lauf-/Pausezustand, Haltegrund
  (`"breakpoint"`/`"step"`), Halteadresse, Breakpoints.
- `debugReadMemory(addr, len)` – `Uint8Array` oder `null`.
- `debugWriteMemory(addr, bytes)` – nur im Haltezustand und nur in RAM;
  `{ ok }` bzw. `{ ok: false, reason: "rom" | "io" | "unmapped" | "not_paused" | ... }`.
- `debugDisassemble(addr, count)` – `{ ok, entries: [{ addr, words, text, size }], truncated }`.
- `debugSetBreakpoints(addrs)`, `debugStep()`, `debugContinue()`.

**Disassembler:** `debugDisassemble` nutzt die bereits in `SAEO_CPU`
vorhandenen Funktionen der laufenden CPU-Instanz (`getConfig_da()`,
`disassemble()`), die deren für das aktive Modell (68000) aufgebauten
Befehlstabellen verwenden. Dafür wird der Puffer über `config_da.code` mit den
über `debugRead` gelesenen Bytes gefüllt. Ein zweites `SAEO_CPU`-Objekt oder
das Nachladen von `sae/disassembler.js` ist nicht nötig: Letzteres deklariert
`SAEE_*`/`SAEO_Error` ein zweites Mal (Syntaxfehler neben `amiga.js`), und
`new SAEO_CPU()` würde globale Funktionszeiger (`SAER_CPU_getPC` …) auf die
neue Instanz umbiegen. `config_da.reloc = false`, weil die
Disassembler-Logik mit einem 0-basierten Puffer rechnet und PC-relative Ziele
sonst relativ zum Listing-Anfang statt zur echten Adresse erschienen.

**`sae/m68k.js`** – Der 500-ms-Pause-Poll merkt sich seinen Timer
(`pause_timer`). Neu ist `m68k_debugResume()`: bricht den Poll ab (sonst
entstünde eine zweite `m68k_cycle`-Kette), setzt `SAEV_command = 0`, ruft
`pause_program(0)`, setzt `paused = false` und `prevtime = false` und stößt
`m68k_cycle(0, 0)` sofort an. `debugStep()`/`debugContinue()` reagieren damit
ohne die bis zu 500 ms des normalen Polls; der normale Pause-/Resume-Pfad
bleibt unverändert.

**`sae/memory.js`** – `debugRead(addr, len)` und `debugWrite(addr, bytes)`
arbeiten direkt auf den `baseaddr`-Arrays der aktiven Speicher-Map und nur für
eine Whitelist von Bank-Labels (Offset wie in den `get8`-Routinen über
`addr & mask`, bei `rom_a8` über `addr - bank.start`):

- lesbar: `chip`, `bogo`, `fast`, `fast2`, `z3`, `z3_2`, `kick`, `rom_e0`,
  `rom_f0`, `rom_a8`, `custmem1`, `custmem2`, `ramsey_low`, `ramsey_high`,
  `25bitmem`;
- beschreibbar (nur RAM): dieselbe Liste ohne die ROM-Bänke.

I/O- und Dummy-Bänke (Custom-Chips `$DFF000`, CIA, RTC …) werden nie über ihre
Lese-/Schreib-Handler angesprochen: Lesen liefert `null`, Schreiben lehnt mit
`"io"`/`"rom"`/`"unmapped"` ab; geschrieben wird alles oder nichts. Ohne
aktive Overlay-/Bank-Zuordnung (z. B. Kick-ROM-Overlay bei `$000000`) gilt
ebenfalls die aktive Map – ein Schreibversuch dorthin wird als ROM abgelehnt.

**Nicht geändert:** `sae/disassembler.js`, `sae/audio.js` (P2) und die übrigen
SAE-Dateien; `sae/VERSION` nennt P3 zusätzlich in der Umfangszeile. Der Kernel
bleibt unter GPL-2.0-or-later; die Änderungen stehen unter derselben Lizenz wie
das übrige Projekt.

**Rückbau:** Sollte Upstream eine eigene Debug-Schnittstelle bieten, können die
Hook-Prüfungen in `cpu.js`, `m68k_debugResume`, `debugRead`/`debugWrite` und
die `debug*`-Methoden in `amiga.js` gemeinsam entfernt und `js/emulator.js`
sowie `js/ui/debugger.js` auf die Upstream-API umgestellt werden.

## P2 (durch P3 ergänzt) – `sae/audio.js`: Tonhöhen-Wobble im ScriptProcessor-Pfad

**Symptom:** Beim Start über `file://` (dort blockiert der Browser
`audioWorklet.addModule("sae/audio_worklet.js")`, SAE nutzt deshalb den
ScriptProcessor-Pfad) klingen alle Spiele und Töne „wobbly“; die Tonhöhe
schwankt hörbar. Über `http://127.0.0.1` (Worklet-Pfad) tritt das nicht auf.

**Ursache:** `process_sound_buffer_scriptprocessor()` bestimmte die Anzahl der
je Audio-Callback gelesenen Paula-Samples aus dem gleitenden Mittel der
zuletzt erzeugten Samples (`paula.average.set(paula.currrent)` mit 10
Werten). Der Emulator erzeugt die Puffer jedoch nicht exakt im Takt des
Audio-Callbacks; schon kleine Schwankungen ändern `scale_frames`. `scaleplay()`
resampelt dann `scale_frames` Quellsamples auf die feste Ausgabelänge, mit
`step = frames / z`. Variiert `step`, ändert sich die Wiedergabegeschwindigkeit
und damit die Tonhöhe. Gemessen mit einem konstanten Testton (ca. 260 Hz,
2048-Sample-Puffer, 48 kHz): Tonhöhe je Puffer 255,2–267,7 Hz (Standard-
abweichung 5,9 Hz, ±2,4 %). Der Worklet-Pfad (`sae/audio_worklet.js`) nutzt
dagegen eine feste Rate und einen Ringpuffer; `docorrection()` regelt nur die
emulierte Bildrate (`vsynctimebase`, max. ±0,6 %), nie die Tonhöhe.

**Änderung:** Der ScriptProcessor-Pfad arbeitet jetzt genauso:

- Feste Quellpuffergröße pro Callback: `srcFrames = round(z * used_freq /
  sampleRate)` (bei `Freq_Auto` ist das Verhältnis 1,0), begrenzt auf
  `1 .. scale.frames`. `scaleplay()` bekommt damit einen konstanten `step`.
- Vorlauf: Es wird erst abgespielt, wenn `SP_TARGET_BUFFERS = 2` Puffer
  (ca. 85 ms) im Cache liegen; bei Unterlauf (`cacheread()` liefert nichts)
  wird erneut vorgeladen.
- Füllstandsregelung nach dem Lesen: `docorrection((fill - target) * 100 /
  target)`, solange der Cache nicht überläuft (`fill < cache.frames / 4`, weil
  `cachewrite()` ab dort Puffer verwirft). Positiver Füllstand bremst die
  Bildrate leicht, negativer beschleunigt sie – wie im Worklet-Pfad.
- Bei Pause/Reset (`paused`/`cache.wait`) wird der Vorlauf zurückgesetzt.

**Messung nach der Änderung** (gleicher Testton, `file://`): 259,74–259,88 Hz
je Puffer (Standardabweichung 0,05 Hz, ±0,026 %; die Restbreite ist
Messauflösung/Restart-Artefakt des Testtons). Der Worklet-Pfad bleibt
unberührt.

**Diff (sinngemäß):**

```diff
+ const SP_TARGET_BUFFERS = 2;
+ var sp_playing = false;
+
  function process_sound_buffer_scriptprocessor(e) {
-   if (paused || cache.wait || paula.currrent == 0)
-     var scale_frames = paula.frames;
-   else
-     var scale_frames = paula.average.set(paula.currrent);
-   ... (P1-Grenzen) ...
-   paula.currrent = 0;
-   cacheread(scale.buffer, scale_frames);
-   scaleplay(e, scale.buffer, scale_frames);
+   var z = e.outputBuffer.length;
+   var ratio = (used_freq > 0 && driver.context && driver.context.sampleRate > 0)
+     ? used_freq / driver.context.sampleRate : 1.0;
+   var srcFrames = Math.max(1, Math.min(scale.frames, Math.round(z * ratio)));
+   var target = srcFrames * SP_TARGET_BUFFERS;
+   if (paused || cache.wait) sp_playing = false;
+   if (!sp_playing) { /* erst ab target Füllstand ausgeben, sonst Stille */ }
+   paula.currrent = 0;
+   var got = cacheread(scale.buffer, srcFrames);
+   scaleplay(e, scale.buffer, srcFrames);
+   var fill = cachediff(cache.writeoffset, cache.readoffset);
+   if (!paused && have_sound && fill < (cache.frames >> 2))
+     docorrection((fill - target) * 100 / target);
+   if (!got) sp_playing = false;
  }
```

**Rückbau:** Sobald Upstream den ScriptProcessor-Pfad selbst auf feste Rate
mit Füllstandsregelung umstellt (oder ihn zugunsten des Worklets aufgibt),
kann der Block entfernt und `sae/audio.js` unverändert übernommen werden.

## P1 (historisch, durch P2 abgelöst) – `sae/audio.js`: ScriptProcessor-Absturz beim Start

**Symptom:** Beim Start über `file://` warf
`process_sound_buffer_scriptprocessor()` wiederholt
`Uncaught RangeError: offset is out of bounds` in `cacheread()`.

**Ursache:** Der Emulator erzeugt beim Start mehrere 2048-Sample-Puffer, bevor
der erste `onaudioprocess`-Callback läuft. `paula.currrent` ist dann ein
Vielfaches von `paula.frames` (gemessen: 26738, 14327, 10190, …). Der Mittelwert
`paula.average.set(paula.currrent)` lag über `scale.frames` (8192) und war
nicht ganzzahlig; `cacheread()`/`scaleplay()` erwarten ganzzahlige Werte bis
`scale.frames`.

**Änderung (P1):** In `process_sound_buffer_scriptprocessor()` wurde ein
Mittelwert über `2 * paula.frames` verworfen (Mittelwert neu starten,
`scale_frames = paula.frames`), sonst auf eine ganze Zahl im Bereich
`1 .. scale.frames` begrenzt.

P2 liest `scale_frames` nicht mehr aus `paula.average` und begrenzt
`srcFrames` direkt auf `1 .. scale.frames`; der P1-Block ist in P2
aufgegangen.

## P4 - Snapshot-Zustand (`cpu.js`, `m68k.js`, `memory.js`, `custom.js`, `copper.js`, `blitter.js`, `events.js`, `playfield.js`, `cia.js`, `audio.js`, `disk.js`, `input.js`, `serpar.js`, `rtc.js`, `amiga.js`)

**Zweck:** Der Reiter "Zustand" speichert den kompletten A500-Rechenzustand in
drei IndexedDB-Slots oder als Datei `.a500snap`. Der Kern stellt dafuer je
Modul `getSnapshotState()` und `setSnapshotState()` bereit; `amiga.js`
koordiniert Reihenfolge und Bildgrenze.

- **Aufnahme:** `requestSnapshot()` merkt einen Callback. `m68k_cycle()` ruft
  ihn unmittelbar nach `SAER_CPU_run_func()` und vor dem naechsten Frame auf,
  wenn `disk.isSnapshotIdle()` und `events.isSnapshotEventIdle()` erfuellt
  sind. Die Aufnahme kopiert nur Daten (Typed Arrays als Kopien), keine
  Funktionsreferenzen.
- **Wiederherstellung:** `applySnapshotState()` setzt zuerst Ereignisse und
  Speicher (Overlay kann den PC normalisieren), dann Peripherie und zuletzt
  CPU-Register und `SAEV_spcflags`. Der bereits geplante erste Tick findet
  `SAEV_command = Pause` vor und fuehrt keine Instruktion aus. Ein Flag in
  `events.pauseResume()` verhindert, dass das erste Fortsetzen die
  wiederhergestellten `dmal`-/Frame-Zaehler loescht.
- **Ereignisse:** `eventtab` wird vollstaendig mit Zeiten gesichert.
  Dynamische `eventtab2`-Eintraege (Blitter, Diskette, DMAL-Burst, serieller
  Sender, CIA-TOD, Motorverzoegerung) tragen feste Kennungen
  (`__snapshotKind` bzw. Slot 0/1) und werden beim Laden ueber ihre frisch
  eingerichteten Handler wieder eingesetzt.
- **Playfield:** Gesichert werden Beam-/Timing-Variablen, Register-Schatten,
  Sprite- und Farbzustand, DMA-/Fetch-Zaehler sowie die aktuelle
  Zeilenentscheidung. Abgeleitete Tabellen (`setup_fmodes`,
  `init_row_map`, `init_aspect_maps`) werden aus den Registern neu aufgebaut;
  `estimated_last_fetch_cycle` und `cycle_diagram_shift` werden eigens
  gesichert, weil sie den Copper-/DMA-Takt der Folgebilder beeinflussen.
  Zwei volle Bilder werden nach dem Laden neu gezeichnet.
- **Disketten:** Gespeichert wird nur die Mechanik, nie `bigmfmbuf`,
  `writebuffer`, FIFOs oder `diskfile.data`. Aufgenommen wird nur bei
  stillstehendem Disketten-DMA (`dskdmaen == 0`, `linecounter == 0`, kein
  `writtento`). Beim Laden liefert die Anwendung die Disk-Fassung anhand des
  SHA-256-Verweises; die Trackpuffer werden daraus neu erzeugt.
- **Host-Anteile:** AudioContext/Worklet, Canvas, DOM-Listener,
  Debugger-Haltepunktzustand und `prevtime` sind nicht Teil des Zustands.
  Die Host-Audioausgabe wird beim Laden neu aufgesetzt.

**Rueckbau:** Ohne Aufruf der Snapshot-API bleiben alle Erweiterungen
wirkungslos. Die getrennten `getSnapshotState`/`setSnapshotState`-Bloecke
lassen sich bei einem Upstream-Wechsel einzeln entfernen; Voraussetzung ist
die zentrale Koordination in `amiga.js`/`m68k.js`.
