# Phase 5 – Debugger: Umsetzungsplan (zur späteren Implementierung)

**Stand:** 29.12.2026, **umgesetzt** (siehe [Debugger-Doku](debugger.md),
[Testprotokoll](testprotokoll.md) und `sae/PATCHES.md`). Grundlage ist die
[Debugger-Analyse](debugger-analyse.md). Der Plan beschreibt Zielbild,
SAE-Patch, Oberfläche, Tests und offene Entscheidungen.

> **Umsetzungshinweis:** Der SAE-Patch heißt in `sae/PATCHES.md` **P3** (P1/P2
> sind die Audio-Patches); im Plan unten steht noch „P2“. Der Disassembler
> nutzt die Befehlstabellen der laufenden CPU-Instanz statt eines zweiten
> `SAEO_CPU`-Objekts; `sae/disassembler.js` wird deshalb nicht geladen.
> Zusätzlich zu den unten genannten Methoden liefert `debugGetState()`/
> `debugIsHalted()` den Haltegrund (Breakpoint/Schritt) für die Statusanzeige.
> Die vier offenen Entscheidungen aus Abschnitt 6 sind wie empfohlen
> entschieden (Patch freigegeben, RAM-Schreiben enthalten, eigener Reiter,
> Breakpoints nur für die Seitensitzung).

## 1. Zielbild

Ein neuer Reiter **„Debugger“** in der Seitenleiste mit Registeranzeige,
Disassembler, Hex-Viewer/Speicher und Ausführungskontrolle (Pause,
Einzelschritt, Breakpoints). Alles im Browser, ohne externe Werkzeuge,
Anbindung ausschließlich über `js/emulator.js`.

## 2. Technische Stolpersteine

1. **Register/Speicher nur über SAE-Interna:** `SAER_CPU_regs`,
   `SAER_Memory_get8/16/32`, `SAER_Memory_getBank` sind nicht öffentlich.
2. **I/O-Seiteneffekte:** Ein Zugriff über `get8` auf `$DFF000`
   (Custom-Chips), CIA, RTC usw. löst Lese-Handler mit Nebenwirkungen aus.
   Der Hex-Viewer braucht einen seiteneffektfreien Zugriff nur auf RAM/ROM.
3. **Disassembler:** `sae/disassembler.js` deklariert `const SAEE_None` usw.
   ein zweites Mal (Syntaxfehler beim Nachladen neben `amiga.js`).
   `new SAEO_CPU()` legt zudem das globale `SAER_CPU_regs` neu an und würde
   das laufende Emulator-Registerobjekt ersetzen. `diss()` liest nur innerhalb
   einer Bank (kein Bankwechsel mitten in einem Listing).
4. **Frame-basierte Ausführung:** Die CPU läuft frame-weise (`m68k_cycle` →
   `runNormal()` in `sae/cpu.js`); Pause/Resume laufen über `SAEV_command`
   und einen 500-ms-Poll (`sae/m68k.js`). Einzelschritt und Breakpoints
   brauchen einen Halt zwischen zwei Instruktionen – ohne kleinen Kern-Patch
   nicht möglich.

## 3. Architektur

### 3.1 SAE-Patch P3 „Debug-Schnittstelle“ (freigegeben und umgesetzt; im ursprünglichen Plan „P2“)

Klein, dokumentiert, standardmäßig wirkungslos (kein Overhead, wenn der
Debugger aus ist):

| Datei | Änderung |
|---|---|
| `sae/cpu.js` | In den drei Interpreter-Schleifen (`runNormal`, `runPrefetch000`, `runPrefetch020`) oben in der Instruktionsschleife: `if (SAED_debug_break !== null && SAED_debug_break(getPC())) { exit = true; break; }`. `SAED_debug_break` ist normalerweise `null` (nur ein Null-Vergleich pro Instruktion). |
| `sae/m68k.js` | Pause-Timer merken und `m68k_debugResume()` ergänzen: `SAEV_command = 0`, `pause_program(0)`, `paused = false`, `prevtime = false`, dann `m68k_cycle(0, 0)` sofort anstoßen. „Schritt“/„Weiter“ reagieren damit ohne die bis zu 500 ms Pause-Poll-Latenz; der normale Pause-Pfad bleibt unverändert. |
| `sae/memory.js` | `debugRead(addr, len)` und `debugWrite(addr, bytes)`: lesen nur aus RAM/ROM-Bänken (Whitelist: Chip-, Slow-/Fast-RAM, Kick-ROM) über deren `baseaddr`/`mask`, schreiben nur in RAM-Bänke; I/O- und unmappte Bereiche werden als „nicht lesbar“ gekennzeichnet statt Seiteneffekte auszulösen. |
| `sae/amiga.js` | Öffentliche Methoden auf `ScriptedAmigaEmulator`: `debugGetRegisters()`, `debugReadMemory(addr, len)`, `debugWriteMemory(addr, bytes)`, `debugDisassemble(addr, count)`, `debugSetBreakpoints([addr…])`, `debugStep()`, `debugContinue()`. Breakpoint-/Step-Zustand (Breakpoint-Liste, Step-Budget, „einmal am Haltepunkt überspringen“) lebt hier. Disassembler-Instanz wird lazy erzeugt, mit Speichern/Wiederherstellen von `SAER_CPU_regs`. |
| `sae/PATCHES.md`, `sae/VERSION` | P3 dokumentieren. |

**Halte-Mechanik:** Trifft ein Breakpoint oder ist der Schritt fertig, setzt
der Hook `SAEV_command = SAEC_command_Pause` und lässt die CPU-Schleife
verlassen. Der nächste Tick läuft in den vorhandenen `m68k_pause`-Pfad
(`paused = true`, `pause_program(1)`, `paused`-Hook). Damit bleibt der
bisherige Pause-/UI-Zustand konsistent (Pause-Knopf zeigt „Weiter“, Ton und
Laufwerk stehen). `debugContinue()`/`debugStep()` nutzen nicht den
500-ms-Poll, sondern `m68k_debugResume()`.

Optional später: denselben Patch als Issue/PR bei SAE upstream anbieten.

### 3.2 Emulator-Schicht (`js/emulator.js`)

Neue Methoden, die nur `sae.debug*` kapseln (bei fehlender API `null`):
`getDebugRegisters()`, `readMemory(addr, len)`, `writeMemory(addr, bytes)`,
`disassemble(addr, count)`, `setDebugBreakpoints(addrs)`, `debugStep()`,
`debugContinue()`, `isDebugSupported()`.

### 3.3 Oberfläche: neuer Reiter „Debugger“ (`js/ui/debugger.js`, `A500Debugger`)

- **Kopf/Status:** „läuft“ / „angehalten (Pause)“ / „angehalten (Breakpoint
  bei $00FC1234)“ / „angehalten (Schritt)“; Knöpfe **Pause/Weiter**,
  **Schritt**, **Weiter bis Breakpoint** (nutzt den vorhandenen
  Pause-Zustand der App mit).
- **Breakpoints:** Adressfeld (`$`-Hex, auch ohne `$`), „Setzen“, Liste mit
  Entfernen-Knopf; bleiben beim Neustart des Emulators erhalten und werden
  neu angewendet. Optional in den Einstellungen persistiert.
- **Register:** D0–D7, A0–A7, **PC** (nächste Instruktion, aus
  `SAER_CPU_getPC()`), **SR** als Hex + Flag-Chips (T, S, IPL, X, N, Z, V, C),
  USP/ISP, Opcode/IRC, `stopped`. Klick auf A-Register/PC/SP setzt die
  Hex-Viewer- bzw. Disassembler-Adresse.
- **Disassembler:** Listing ab PC (ca. 8–10 Instruktionen, PC-Zeile markiert)
  plus freie Adresseingabe; Anzeige `Adresse  Wort(e)  Mnemonic`.
- **Speicher (Hex-Viewer):** Adresseingabe, 8×16 Bytes mit ASCII-Spalte,
  seitenweise vor/zurück; nicht lesbare Bereiche (I/O, unmapped) klar
  markiert; **RAM-Schreibfeld** (Adresse + Hex-Bytes, nur bei Pause,
  Fehlermeldung bei ROM/I/O).
- **Aktualisierung:** im Haltezustand sofort nach jeder Aktion; während die
  Emulation läuft alle ~250 ms (nur wenn der Reiter sichtbar ist). Da
  JavaScript einthreadig ist, sind Werte zwischen zwei Frames konsistent.
- **Zustände:** vor dem Start/ohne Debug-Unterstützung Hinweistext und
  deaktivierte Knöpfe; nach Stop keine Fehler.

### 3.4 Verdrahtung (`js/app.js`, `index.html`, `css/app.css`)

- Reiter `#tab-debugger` + Panel `#panel-debugger` (nach „Konsole“),
  `A500Debugger.init(app)`.
- `app.js`: bei `paused`/`started`/`stopped` und `onTabShown("debugger")`
  das Panel aktualisieren; Breakpoints beim Start neu an SAE übergeben.
- `css/app.css`: Registerraster, Monospace-Listings, Hex-Viewer,
  Breakpoint-Liste, Statusfarben (bestehende Variablen nutzen).

## 4. Tests

- **Deterministisches Test-ROM** (im Playwright-Test erzeugt, 256 KiB, über
  die vorhandene ROM-Auswahl geladen): Vektoren + kleines 68000-Programm an
  fester Adresse, z. B. `MOVEQ #$11,D0; MOVEQ #$22,D1; ADD.L D0,D1;
  MOVE.L D1,$1000; loop: ADDQ.L #1,D0; MOVE.L D0,$1000; BRA loop`. Damit sind
  Register, Speicher und PC exakt prüfbar.
- **Testschritte** (`debugger-test.js`, außerhalb des Repos): Reiter
  vorhanden; Breakpoint auf Einsprungadresse schon vor dem Start → Halt mit
  PC/D0/D1, SR-Flags; Disassembler zeigt die erwartete Instruktion;
  „Schritt“ viermal → PC, D0, D1, Speicherwert `$1000` ändern sich exakt;
  Breakpoint in der Schleife → „Weiter“ hält jedes Mal; Breakpoint löschen →
  freier Lauf; „Pause“ → Register/Hex aktualisieren; Hex-Viewer liest
  ROM-Bytes korrekt, RAM-Schreiben wirkt (und wird vom Programm
  überschrieben), Schreiben nach ROM/I/O wird abgelehnt, I/O-Bereich nur als
  „nicht lesbar“; Funktion auch bei gestopptem Emulator ohne Fehler; keine
  JS-/Konsolenfehler.
- **Regressionen:** bestehende Playwright-Suiten (phase2–4, extras,
  additions, Greaseweazle, Sound-Unit) plus Bootzeit/Leistung mit aktivem
  Null-Hook; Matrix Chrome/Edge/Firefox × `file://`/`http://127.0.0.1`.
- **Doku:** `sae/PATCHES.md`, `docs/testprotokoll.md` (neuer Abschnitt),
  `README.md` (Bedienung), `docs/debugger-analyse.md` als „umgesetzt“
  markieren bzw. durch `docs/debugger.md` ergänzen.

## 5. Aufwand und Risiken

- Kern-Patch P2 ist überschaubar; der Eingriff in die CPU-Schleife ist der
  heikelste Punkt → sorgfältige Regressionstests (Boot, Timing) und Guard
  über `SAED_debug_break === null`.
- Memory-Whitelist muss Kick-ROM, Chip-/Slow-/Fast-RAM sauber treffen; I/O
  bleibt grundsätzlich schreibgeschützt.
- Alles andere spielt sich in `js/` ab und ist wie gewohnt testbar.

## 6. Offene Entscheidungen vor der Umsetzung

1. **SAE-Patch P2 freigeben?** (Empfohlen: ja – sonst gibt es nur Inspektion
   ohne Einzelschritt/Breakpoints.)
2. **Umfang v1:** Register + Disassembler + Hex-Viewer + Pause/Schritt/
   Continue/Breakpoints + RAM-Schreiben wie oben? Oder RAM-Schreiben erst
   später?
3. **Platz:** neuer Reiter „Debugger“ in der Seitenleiste (Empfehlung) oder
   Bereich im Hardware-Reiter bzw. Overlay?
4. **Breakpoints persistieren:** nur für die Seitensitzung (Empfehlung) oder
   in den gespeicherten Einstellungen (IndexedDB)?

## 7. Später denkbare Erweiterungen

Step Over, Watchpoints, Speicher-Suche, Stack-Anzeige, Register-/PC-Änderung,
Symboltabelle, Custom-Chip-/CIA-Registeransicht, Turbo/Frame-Step.
