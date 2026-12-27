# Änderungen am SAE-Kern

Übernommen von <https://github.com/naTmeg/ScriptedAmigaEmulator>, Commit
`8ebce7b8beb9ebe243e5ea7b5150b3f16f665303` (SAE 0.9.20, 27.12.2026).

## Patchliste

| Datum | Datei | Änderung |
|-------|-------|----------|
| 2026-12-27 | `sae/audio.js` | ScriptProcessor-Pfad (gebraucht für `file://`): `process_sound_buffer_scriptprocessor()` begrenzt `scale_frames` auf ganze Zahlen im gültigen Bereich und verwirft Ausreißer des gleitenden Mittelwerts. |

Alle Anpassungen der Oberfläche liegen außerhalb von `sae/` (in `js/`).

## P1 – `sae/audio.js`: ScriptProcessor-Absturz beim Start

**Symptom:** Beim Start über `file://` (dort ist `audioWorklet.addModule("sae/audio_worklet.js")`
blockiert, also `cfg.audio.api = SAEC_Config_Audio_API_ScriptProcessor`) wirft
`process_sound_buffer_scriptprocessor()` wiederholt
`Uncaught RangeError: offset is out of bounds` in `cacheread()`.

**Ursache:** Der Emulator erzeugt beim Start mehrere 2048-Sample-Puffer, bevor der
erste `onaudioprocess`-Callback läuft. `paula.currrent` ist dann ein Vielfaches von
`paula.frames` (gemessen: 26738, 14327, 10190, …). Der Mittelwert
`paula.average.set(paula.currrent)` liegt damit über `scale.frames` (8192) und ist
nicht ganzzahlig. `cacheread()` und `scaleplay()` in `sae/audio.js` gehen aber von
ganzzahligen Frame-Zahlen ≤ `scale.frames` aus.

**Änderung:** In `process_sound_buffer_scriptprocessor()` wird ein Mittelwert über
`2 * paula.frames` verworfen (Mittelwert neu starten, `scale_frames = paula.frames`),
sonst auf eine ganze Zahl im Bereich `1 … scale.frames` begrenzt.

**Diff (sinngemäß):**

```diff
 		else
 			var scale_frames = paula.average.set(paula.currrent);
 
+		if (!(scale_frames > 0) || scale_frames > paula.frames * 2) {
+			paula.average.clr();
+			paula.average.set(paula.frames);
+			scale_frames = paula.frames;
+		} else
+			scale_frames = Math.max(1, Math.min(scale.frames, Math.round(scale_frames)));
+
 		paula.currrent = 0;
```

**Rückbau:** Sobald Upstream den ScriptProcessor-Pfad selbst absichert (z. B.
`scale_frames` begrenzt), kann der Block entfernt und `sae/audio.js` wieder
unverändert übernommen werden.
