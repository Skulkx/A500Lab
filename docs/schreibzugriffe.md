# Wie SAE Schreibzugriffe auf Disketten ablegt

Untersuchung am SAE-Kern (Commit `8ebce7b`, Version 0.9.20, `sae/disk.js` und
`sae/utils.js`). Grundlage für Autosave, Bibliothek und Export in Phase 3.

## Kurzfassung

SAE schreibt Disketten-Änderungen **in die Kopie des Diskbilds im Arbeitsspeicher**
(die `ZFile`-Daten des Laufwerks), nicht in die Datei auf der Festplatte und
nicht automatisch in `cfg.floppy.drive[n].file.data`. Die Oberfläche muss den
geänderten Stand über `sae.getDisk(unit)` abholen, selbst speichern und mit
`sae.markDiskSaved(unit)` quittieren.

## Ablauf im Kern

1. **Einlegen** – `disk.insert(unit, file)` → `disk_insert_2()` → nach kurzer
   Verzögerung (`disk.vsync()` setzt ein) `drive_insert()`. Dort wird
   `SAEF_ZFile_fopen_file(file)` aufgerufen (`sae/utils.js`): Die `ZFile`
   erhält eine **eigene Kopie** von `file.data` (`l.data.set(file.data)`).
   `cfg.floppy.drive[n].file.data` bleibt also unverändert.
2. **Schreiben** – Läuft eine Amiga-Schreiboperation auf das Laufwerk, ruft
   `drive_write_data()` je nach Format `drive_write_adf_amigados(drv)` auf.
   Diese dekodiert die Sektoren aus dem MFM-Puffer und schreibt sie mit
   `SAEF_ZFile_fwrite()` direkt in `drv.diskfile.data` (also in die
   Arbeitsspeicher-Kopie der `ZFile`). Danach wird `drive_set_modified(drv)`
   ausgeführt.
3. **Benachrichtigung** – `drive_set_modified()` setzt `drv.modified = true` und
   ruft **einmal** `cfg.hook.event.diskModified(unit)` auf (bei weiteren
   Schreibzugriffen erst wieder nach `markDiskSaved`).
4. **Auswerfen/Stoppen** – `disk.eject()` bzw. `disk.cleanup()` rufen
   `drive_image_free(drv)` auf und geben die `ZFile` frei. Nicht abgeholte
   Schreibzugriffe sind dann verloren.

## API der Oberfläche (SAE 0.9.20)

| Aufruf | Verhalten |
|---|---|
| `sae.getDisk(unit)` | liefert `{ name, data: Uint8Array, modified }` – eine Kopie des aktuellen Diskbilds **inklusive** aller Schreibzugriffe – oder `null`, wenn kein Laufwerk geladen ist. Nur bei laufendem Emulator (`sae.running`). |
| `sae.isDiskModified(unit)` | `true`, wenn seit dem Einlegen bzw. seit dem letzten `markDiskSaved` geschrieben wurde. |
| `sae.markDiskSaved(unit)` | setzt `drv.modified = false`; der nächste Schreibzugriff löst `hook.event.diskModified` erneut aus. |
| `sae.insert(unit)` / `sae.eject(unit)` | Diskette im laufenden Betrieb wechseln bzw. auswerfen. |

`getDisk()` liefert bei ADF-Images den Namen mit `.adf`-Endung (bei
gepackten DMS/ADZ-Images ggf. umbenannt). Der Rückgabewert ist eine Kopie;
Änderungen an `data` wirken nicht zurück in den Emulator.

## Umsetzung in A500 Lab

- **Schreib-Hook:** `diskModified(unit)` markiert die Diskette als geändert und
  startet einen Autosave-Timer (700 ms).
- **Autosave (`saveDrive`):** `sae.getDisk(unit)` holen, Bytes und CRC32 in den
  Laufwerks-Datensatz übernehmen, `sae.markDiskSaved(unit)` aufrufen und die
  Bytes in IndexedDB schreiben (`disks`-Store: `updateDiskData` bzw. `addDisk`,
  falls die Diskette noch nicht in der Bibliothek liegt).
- **Sicherheitsnetz:** Alle 1,5 s prüft `safetyTick()`, ob
  `sae.isDiskModified(unit)` gesetzt ist, und speichert dann sofort.
- **Vor Stop, Neustart, Auswurf und beim Verlassen/Verstecken der Seite:**
  `flushAllDrives()` holt geänderte Disketten synchron aus SAE, bevor die
  Laufwerks-Images freigegeben werden. Ein `beforeunload`-Hinweis warnt, falls
  doch einmal ungespeicherte Änderungen offen sind.
- **Statuszeile** an jeder Laufwerkskarte: „Geändert – wird gespeichert …“,
  „Speichert in Bibliothek …“, „In Bibliothek gespeichert (HH:MM:SS)“ bzw.
  ohne IndexedDB „Im Arbeitsspeicher gesichert … – Export möglich“.
- **Export:** `exportDrive(unit)` lädt den aktuellen Stand (bei geändertem
  Laufwerk direkt aus `sae.getDisk`) als Blob mit dem ADF-Namen herunter;
  `exportLibraryDisk(id)` exportiert aus der Bibliothek (bzw. vom Laufwerk,
  falls die Diskette gerade eingelegt ist).
- **Ohne IndexedDB:** Schreibzugriffe bleiben im Arbeitsspeicher des
  Laufwerks erhalten (bis zum Auswerfen/Neuladen), der Export funktioniert
  weiterhin; die Seite weist oben und im Bibliothek-Bereich darauf hin.

## Testnachweis

Siehe `docs/testprotokoll.md`, Phase 3: Eine per KickSlopStart/AmigaDOS
(`copy s:startup-sequence df0:a500lab.txt`) auf DF0 geschriebene Datei ist nach
dem automatischen Speichern und einem Seiten-Reload in der Bibliothek und auf
der wieder eingelegten Diskette vorhanden (OFS-Prüfung mit einem eigenen
Parser der Testumgebung).
