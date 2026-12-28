# Änderungen am SAE-Kern

Übernommen von <https://github.com/naTmeg/ScriptedAmigaEmulator>, Commit
`8ebce7b8beb9ebe243e5ea7b5150b3f16f665303` (SAE 0.9.20, 27.12.2026).

## Patchliste

| Datum | Datei | Änderung |
|-------|-------|----------|
| 2026-12-27 | `sae/audio.js` | **P1 (durch P2 abgelöst):** `process_sound_buffer_scriptprocessor()` fing beim Start Ausreißer des gleitenden Mittelwerts ab (verhinderte `RangeError` in `cacheread()`). |
| 2026-12-28 | `sae/audio.js` | **P2:** ScriptProcessor-Pfad (`file://`) liest mit fester Resampling-Rate (wie der Worklet-Pfad) und regelt den Puffer-Füllstand über `docorrection()` (Bildrate). Beseitigt das Tonhöhen-Wobble; P1 wird dadurch gegenstandslos. |

Alle Anpassungen der Oberfläche liegen außerhalb von `sae/` (in `js/`).
`sae/audio_worklet.js` und die übrigen SAE-Dateien sind unverändert.

## P2 (aktuell) – `sae/audio.js`: Tonhöhen-Wobble im ScriptProcessor-Pfad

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
