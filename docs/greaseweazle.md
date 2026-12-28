# Eigenes Laufwerk über Greaseweazle

A500 Lab kann ein echtes 3,5-Zoll-Diskettenlaufwerk am
[Greaseweazle](https://github.com/keirf/greaseweazle)-Adapter über die
Web-Serial-API des Browsers anbinden. Die Karte **„Eigenes Laufwerk“** im
Reiter „Laufwerke“ liest eine echte Amiga-Diskette in ein ADF-Image ein
(direkt in DF0/DF1 und in die Bibliothek) und schreibt ein ADF aus DF0/DF1
auf eine echte Diskette zurück.

## Abgrenzung: Bild-Workflow statt Echtzeit-Laufwerk

Der SAE-Kern wird laut Projektvorgabe nicht verändert; SAE arbeitet
ausschließlich mit Disk-Images (ADF). Ein Echtzeit-Bridge wie FloppyBridge
in WinUAE/Amiberry, bei dem der emulierte Laufwerkscontroller permanent
Flussdaten vom echten Laufwerk liest und schreibt, ist damit nicht möglich.
Stattdessen arbeitet A500 Lab wie ein externer Image-Dienst:

- **Einlesen:** Alle 160 Spuren (80 Zylinder × 2 Seiten) werden als Flux
  gelesen, im Browser als AmigaDOS-DD-Sektoren dekodiert und als ADF
  (901.120 Bytes) abgelegt. Die Diskette verhält sich danach im Emulator wie
  jede andere ADF.
- **Schreiben:** Der aktuelle Inhalt eines ADF aus DF0/DF1 wird Spur für
  Spur als MFM-Flux auf die echte Diskette geschrieben, optional mit
  Rückprüfung jeder Spur.

## Voraussetzungen

- Browser mit Web-Serial-API in einem sicheren Kontext: Chrome, Edge oder
  Firefox; `file://`, `http://127.0.0.1` und `https://` sind sicher.
  Fehlt die API, zeigt die Karte einen Hinweis und deaktiviert „Verbinden“.
- Greaseweazle (Firmware **≥ 0.31**, nicht im Update-Modus) mit angeschlossenem
  3,5-Zoll-DD-Laufwerk (80 Spuren, doppelseitig) und Stromversorgung des
  Laufwerks.
- AmigaDOS-DD-Disketten (80 Spuren, 2 Seiten, 11 Sektoren, MFM, 512 Bytes).
  HD-Disketten (22 Sektoren) und andere Formate werden nicht unterstützt.
- Anschlussart des Laufwerks am Adapter passend wählen: **IBM PC**
  (Laufwerk A/B, 34-polige Pfostenleiste) oder **Shugart** (Laufwerk 0–3,
  z. B. Amiga-/Kryoflux-Adapter).

## Bedienung

1. **Verbinden …** öffnet die Portauswahl des Browsers; der gewählte serielle
   Port wird geöffnet, die Firmware abgefragt (`GetInfo`), der Adapter
   zurückgesetzt (`Reset`), Bustyp und Laufwerk gesetzt (`SetBusType`,
   `Select`) und über eine Fahrt auf Spur 0 sowie den TRK0-Pin geprüft, ob das
   Laufwerk antwortet. Schlägt das fehl, erscheint eine Meldung (z. B. „Spur 0
   nicht gefunden“), und die Verbindung wird wieder geschlossen.
2. **Laufwerk am Adapter** (IBM PC A/B, Shugart 0–3) und **Emulator-Laufwerk**
   (DF0/DF1) wählen. Ein Wechsel des Adapter-Laufwerks ist auch im
   verbundenen Zustand möglich.
3. **Diskette einlesen & einlegen** liest 160 Spuren mit Fortschrittsanzeige.
   „Abbrechen“ bricht nach der laufenden Spur ab. Ergebnis:
   `greaseweazle-JJJJMMTT-HHMMSS.adf` in DF0/DF1 und in der Bibliothek.
   - Sind alle 1760 Sektoren in Ordnung: grüne Erfolgsmeldung.
   - Fehlen Sektoren (Kratzer, kopiergeschützte oder nicht standardkonforme
     Spuren, falsche Einstellungen): Warnung mit Anzahl (vollständige,
     teilweise und leere Spuren, CRC-Fehler). Fehlende Sektoren werden wie
     bei Greaseweazle mit dem Muster `-=[BAD SECTOR]=-` (512 Bytes) gefüllt.
   - Wurden auf der ganzen Diskette 0 Sektoren gefunden, gilt das Format als
     nicht erkannt; es wird nichts eingelegt.
4. **Auf echte Diskette schreiben** schreibt das ADF aus dem gewählten
   Emulator-Laufwerk (vorher wird ein geänderter Stand gesichert) nach einer
   Rückfrage auf die echte Diskette. Mit aktivem Kontrollkästchen wird jede
   Spur direkt nach dem Schreiben zurückgelesen und mit dem ADF verglichen;
   Abweichungen werden als Warnung mit Zylinder/Seite/Sektor gemeldet.
5. **Trennen** schaltet den Motor ab, wählt das Laufwerk ab und schließt den
   Port.

## Protokoll (Greaseweazle-Firmware, USB-CDC)

Pakete zum Gerät: `[cmd, len, payload…]` mit `len` = Gesamtlänge inklusive
`cmd` und `len`. Antwort: `[cmd, ack, daten…]`; `ack = 0` bedeutet Okay,
sonst einer der Fehlercodes (1 Bad Command, 2 No Index, 3 No Trk0,
4 Flux Overflow, 5 Flux Underflow, 6 Wrprot, 7 No Unit, 8 No Bus, 9 Bad Unit,
10 Bad Pin, 11 Bad Cylinder).

| Befehl | Nr. | Nutzlast | Antwort / Hinweis |
|---|---:|---|---|
| `GetInfo` | 0 | `0` (Firmware) | 32 Bytes: Major, Minor, `is_main`, `max_cmd`, Abtastrate (u32 LE, Hz), Hardware-Modell, MCU-Daten |
| `Seek` | 2 | Zylinder (int8) | `BadCylinder` bei > 83 |
| `Head` | 3 | Seite 0/1 | |
| `GetParams` | 5 | `0` (Delays), `10` | 5×u16 LE: Select-/Step-Delay (µs), Settle-/Motor-/Watchdog-Delay (ms) |
| `Motor` | 6 | Laufwerk, Ein/Aus | Motor-Watchdog wird zurückgesetzt |
| `ReadFlux` | 7 | `ticks` (u32 LE), `max_index` (u16 LE) | `ticks` = 0,7 s × Abtastrate, `max_index` = 2; danach Flux-Stream bis `0x00`, dann `GetFluxStatus` |
| `WriteFlux` | 8 | `cue_at_index = 1`, `terminate_at_index = 1` | danach Flux-Stream (Ende `0x00`), 1 Sync-Byte, dann `GetFluxStatus` |
| `GetFluxStatus` | 9 | – | `ack` = Flux-Status, z. B. `NoIndex` ohne Diskette, `FluxOverflow`/`FluxUnderflow`, `Wrprot` |
| `Select` / `Deselect` | 12 / 13 | Laufwerksnummer / – | |
| `SetBusType` | 14 | 1 = IBM PC, 2 = Shugart | |
| `Reset` | 16 | – | |
| `GetPin` | 20 | Pin | 1 Byte; Pin 26 = `/TRK0` (0 = auf Spur 0) |

Flux-Stream: Jeder Flusswechsel ist ein Intervall in Gerätetakten
(`1/Abastrate`), kodiert als 1 Byte (< 250), 2 Bytes (250…63442) oder
`0xFF 0x02` + 28-Bit-Wert („Space“ für lange Intervalle). `0xFF 0x01` +
28-Bit-Wert markiert eine Indexflanke. Beim Schreiben folgt auf lange
Intervalle (> 150 µs) `0xFF 0x03` + 28-Bit-Wert (Astable-Ersatz), am Ende ein
Platzhalter-Intervall (100 µs) und `0x00`.

## AmigaDOS-DD-Codec

Grundlage ist der öffentliche Greaseweazle-AmigaDOS-Codec
(`amigados.py`, `ibm.py`, `track.py`), eigenständig in JavaScript umgesetzt:

- **Spur:** 160 Spuren, Spur `tnr = Zylinder × 2 + Seite`; 12.668 Rohbytes
  (101.344 Bit-Zellen zu ≈ 1,9736 µs = 14/7.093.790 s, entspricht 200 ms bei
  300 U/min).
- **Aufbau je Sektor:** Sync `44 89 44 89`, Header `[0xFF, Spur, Sektor,
  Rest]` (Rest = 11…1), Label (16 Nullbytes), Header-Prüfsumme über Header +
  Label (4 Bytes), Daten-Prüfsumme über 512 Bytes Daten (4 Bytes), 512 Bytes
  Daten, 2 Nullbytes. Datenfelder sind Amiga-typisch MFM-kodiert (erst alle
  „A“-Bytes, dann alle „B“-Bytes; Taktbits werden nach der MFM-Regel ergänzt).
  Vorangestellt ist eine 128-Byte-Lücke, der Rest der Spur bis zum Index ist
  mit `0xAA`-Taktbits gefüllt.
- **Prüfsumme:** XOR der 32-Bit-Big-Endian-Wörter, danach
  `(csum ^ (csum >> 1)) & 0x55555555`.
- **Lesen:** Der Flux-Stream wird mit einer PLL (Periodenkorrektur 5 %,
  Phasenkorrektur 60 %, Taktfenster ±10 %, mittlere Umdrehungsdauer aus den
  Indexabständen auf 200 ms normiert) in einen Bitstrom gewandelt. Im Bitstrom
  werden Sync-Wörter `0x44894489` gesucht und die folgenden 1088 Rohbytes als
  Sektor geprüft (Format `0xFF`, Spur, Sektor 0–10, Rest 11–1, beide
  Prüfsummen, keine doppelten Sektoren). Jeder Sektor wird anhand seiner
  Sektornummer einsortiert, die logische Reihenfolge im ADF ist 0…10.
- **Schreiben:** Aus dem ADF werden die Rohbytes der Spur erzeugt und in
  exakte Flux-Intervalle (`round(Bitposition × 200 ms / 101344 × Abtastrate)`)
  umgerechnet; geschrieben wird ab Index bis zur nächsten Indexflanke.

Die Umsetzung wurde gegen die Greaseweazle-Referenz geprüft: erzeugte
Rohspur-Bytes sind für alle getesteten Spuren byteidentisch, die
Sektor-Dekodierung liefert unter ±5 % Jitter und ±2 % Drehzahlabweichung bei
48 und 72 MHz alle Sektoren bytegenau (siehe `docs/testprotokoll.md`,
Abschnitt 10).

## Verhalten bei Störungen

- **Wiederholungen:** `FluxOverflow` (Lesen) und `FluxUnderflow` (Schreiben)
  werden je Spur bis zu zweimal wiederholt.
- **Motor-Watchdog:** Zwischen den Spuren wird der Motor spätestens jede
  Sekunde per `Motor`-Befehl neu angestoßen; am Ende (auch bei Fehler oder
  Abbruch) wird der Motor abgeschaltet.
- **Abbruch:** „Abbrechen“ setzt ein Flag; die laufende Spur wird noch fertig
  gelesen/geschrieben (maximal ca. 0,7 s), danach endet der Vorgang mit
  „Abgebrochen“. Beim Schreiben kann die echte Diskette dann unvollständig
  beschrieben sein; die Meldung weist darauf hin.
- **Verbindungsverlust:** Fehler der Leseschleife landen als Meldung in der
  Karte; die betroffene Aktion bricht ab.

## Bekannte Grenzen

- **Nicht mit echter Hardware getestet:** Die Entwicklungsumgebung hatte
  keinen Greaseweazle und kein Diskettenlaufwerk. Alle Funktionen wurden mit
  einem protokollgetreuen Simulator über die echte Web-Serial-Schnittstelle
  (`navigator.serial` → Mock-Port) sowie per Codec-Kreuzvergleich mit der
  Greaseweazle-Referenz geprüft. Auf echter Hardware sind Abweichungen bei
  Timing/Flussqualität möglich; bitte zuerst mit einer entbehrlichen Diskette
  testen.
- Kein Echtzeit-Betrieb (siehe oben); kopiergeschützte oder nicht
  standardkonforme Spuren werden nur so weit gelesen, wie sie dem
  AmigaDOS-DD-Format entsprechen.
- Es wird immer die erste Fläche eines 3,5-Zoll-Laufwerks gelesen; Geräte mit
  Flippy-Modifikation (C64-Laufwerke) werden nicht speziell behandelt.
- HD-Disketten (1,76 MB) und andere Formate als AmigaDOS-DD werden nicht
  unterstützt.
