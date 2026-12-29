# Snapshots (A500-Zustand)

A500 Lab kann den kompletten Rechenzustand des emulierten A500 in drei lokalen
Slots oder als Datei `.a500snap` sichern und wieder laden. Snapshots sind
keine Screenshots und keine HexLab-Speicherabbilder: Sie enthalten CPU, RAM,
Chipzustände und Laufwerksmechanik.

## Was gespeichert wird

- 68000-Register, Vorfetch-/PC-Zustand und anstehende CPU-Zyklen
- 512 KiB Chip-RAM und 512 KiB Slow-RAM
- Custom-Chip-Steuerbits, Copper, Blitter, Playfield-/Videosteuerung
- CIA A/B, Paula-Audiozustand, serielle Register, RTC-Steuerregister
- geplante Emulatorereignisse (HSYNC, CIA, Audio, Copper/Blitter, Disketten-,
  Seriell- und DMA-Ereignisse) mit Zykluszeitpunkt
- Laufwerksmechanik: Spur, Seite, Motor, Kopflage, DMA-/Indexzustand
- ROM-Kennung, Modellprofil und die Verweise auf eingelegte Disketten

Nicht gespeichert werden ROM-Bytes, Disketteninhalte, Bild-/Audio-Caches des
Hosts, Fenstergröße, CRT-Effekte, Lautstärke oder Debugger-Breakpoints. Diese
kommen aus der aktiven Konfiguration bzw. werden neu aufgebaut.

## Aufnahmepunkt

Der Zustand wird nur an einer sauberen Bildgrenze aufgenommen, nachdem die
CPU-Schleife den Frame beendet hat. Zusätzlich muss der Disketten-DMA still
sein; laufende Diskettenzugriffe oder Schreibvorgänge werden also erst
abgeschlossen. So landen weder halbe Trackpuffer noch Disketteninhalt im
Snapshot.

Speichern ist deshalb nur bei **laufendem** Emulator möglich. Ist der Emulator
angehalten (Pause oder Debugger), muss zuerst fortgesetzt werden. Die
Oberfläche deaktiviert die Speichern-Knöpfe entsprechend und nennt den Grund.

## Laden

Nach der Auswahl wird die Datei zuerst vollständig geprüft: Kennung,
Formatversion, Prüfsumme, Blockgrenzen, A500-Profil, ROM-Kennung und alle
Diskettenverweise. Erst wenn alles passt, wird der laufende Emulator gestoppt,
eine frische SAE-Instanz mit den aufgelösten Disketten gestartet und der
Zustand vor der ersten Instruktion eingesetzt.

Der geladene Emulator bleibt angehalten. Mit **Weiter** (Strg+P) läuft er an
der gespeicherten Stelle weiter. Bei einem Fehler vor dem Laden bleibt der
laufende Zustand unverändert.

## ROM und Disketten

- **ROM:** Der Snapshot speichert nur Name, Größe und SHA-256 (bei AROS
  zusätzlich das Extended-ROM). Beim Laden muss das aktive ROM dieselbe
  Kennung haben. Sonst wird mit Angabe des benötigten und des aktiven ROMs
  abgelehnt.
- **Disketten:** Gespeichert werden je Laufwerk nur Anzeigename, Größe und
  SHA-256 der eingelegten Diskette. Der Hash muss exakt passen. Eine
  gleichnamige, aber veränderte Diskette wird nicht akzeptiert; umgekehrt
  genügt identischer Inhalt auch unter anderem Namen.
- **Bibliothek:** Der SHA-256 wird beim ersten Öffnen der Bibliothek für
  bestehende Einträge gebildet. Aktuelle Bibliotheksfassungen werden nicht
  doppelt gespeichert. Wird eine Diskette geändert oder gelöscht, während ein
  lokaler Slot sie referenziert, wird die alte Fassung **einmal** in
  `diskVersions` aufbewahrt. Mehrere Snapshots teilen sich diese Kopie. Beim
  Löschen oder Überschreiben des letzten referenzierenden Snapshots wird die
  Fassung aufgeräumt, sofern sie nicht noch aktuelle Bibliotheksfassung ist.
- **Geladene Disketten** sind eigenständige Arbeitsexemplare ohne
  Bibliotheksbindung. Sie überschreiben keine vorhandenen Bibliothekseinträge.
  Neue Schreibzugriffe können wie gewohnt zu einem neuen Bibliothekseintrag
  führen.
- **Dateien** enthalten keine Disketten und keine Disk-Fassungen. Eine
  exportierte Datei bleibt nur ladbar, solange die passenden Fassungen in der
  lokalen Bibliothek liegen. Für exportierte Dateien findet keine automatische
  Aufbewahrung statt; wird eine nicht mehr benötigte Fassung später
  aufgeräumt, kann die Datei ungültig werden. Die gleiche ADF kann über den
  Reiter „Laufwerke“ wieder in die Bibliothek aufgenommen werden.

## Drei Slots

Die Slots 1–3 liegen in IndexedDB (`a500lab`, Version 2, Speicher
`snapshots`). Ein Slot enthält den Binärzustand, Metadaten und die
Diskettenverweise. Ein belegter Slot wird erst nach Bestätigung und erst nach
vollständigem Schreiben ersetzt. Ist IndexedDB nicht verfügbar, bleiben die
Slots deaktiviert; Datei speichern und laden funktionieren weiter.

## Dateiformat `.a500snap`

```
0   "A500SNP1"   8 Bytes
8   uint32       Container-Version (1)
12  uint32       Länge des JSON-Kopfs
16  uint32       Länge des Binärkörpers
20  uint32       CRC32 über den Binärkörper
24  JSON-Kopf    UTF-8: Metadaten, Profile, ROM, Diskettenverweise, Blockliste
..  Binärkörper  Zustands-JSON (UTF-8), danach Typed-Array-Blöcke
```

Alle Zahlen im Vorspann sind little endian. Der Zustands-JSON enthält
Typed-Array-Verweise (`$a500bin`), die auf die angehängten Blöcke zeigen;
Nicht-endliche Zahlen werden als `$a500num` abgebildet. Unbekannte
Formatversionen, beschädigte Prüfsummen, falsche Blocklängen und unbekannte
Blocktypen werden abgelehnt. Gespeichert werden ausschließlich die oben
genannten Zustandsdaten, keine Disketteninhalte.

## Grenzen und Hinweise

- Der Snapshot passt nur zum A500-Profil (PAL, 68000, OCS, 512 KiB Chip- +
  512 KiB Slow-RAM). Andere Hardwarekonfigurationen werden nicht unterstützt.
- Die RTC liest weiterhin die Host-Uhrzeit; die Uhrzeit selbst ist nicht Teil
  des Snapshots.
- Die Tonausgabe des Browsers wird beim Laden neu aufgesetzt. Der Paula-Zustand
  ist gespeichert, Host-Puffer und Latenz werden neu aufgebaut.
- Nach dem Laden werden die Bild-Caches der frischen Videoinstanz neu
  aufgebaut; die ersten Bilder können deshalb neu gezeichnet werden.
- Eine Slot-Aufnahme darf nur bei laufendem Emulator erfolgen. Für Dateien gilt
  dasselbe.
