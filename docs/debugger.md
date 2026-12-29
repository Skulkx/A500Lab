# Debugger (Phase 5) – Bedienung und Schnittstelle

**Stand:** 29.12.2026, umgesetzt. Grundlage sind die
[Analyse](debugger-analyse.md) und der [Umsetzungsplan](debugger-plan.md)
(Punkt 6: SAE-Patch freigegeben, RAM-Schreiben enthalten, eigener Reiter in der
Seitenleiste, Breakpoints nur für die Seitensitzung). Der zugehörige SAE-Patch
ist **P3** in [`sae/PATCHES.md`](../sae/PATCHES.md).

## Bedienung

Der Reiter **„Debugger“** sitzt in der Seitenleiste nach „Konsole“. Ohne
laufenden Emulator steht dort ein Hinweis; Breakpoints lassen sich aber schon
vor dem Start setzen. Nach „Start“ werden sie vor dem ersten Emulationsschritt
an SAE übergeben und bleiben über Stop/Neustart der Seite hinweg erhalten
(nicht in IndexedDB, also nur für die Sitzung).

- **Status und Steuerung:** „läuft“, „angehalten (Pause)“, „angehalten
  (Breakpoint bei `$00F80100`)“ oder „angehalten (Schritt)“. Knöpfe: **Pause /
  Weiter**, **Schritt** (eine Instruktion) und **Weiter bis Breakpoint**.
  Nach einem Haltepunkt überspringt „Weiter“ den Haltepunkt am aktuellen PC
  einmal; ein Schritt tut dasselbe. Nach einem Debugger-Halt laufen „Weiter“
  und der normale Pause-Knopf (Strg+P) ohne die 500-ms-Poll-Latenz sofort
  weiter.
- **Breakpoints:** Adresseingabe mit `$`, `0x` oder ohne Präfix, mehrere
  Adressen auch durch Leerzeichen/Komma getrennt; Liste mit Entfernen-Knopf.
  Haltepunkte werden an Instruktionsgrenzen geprüft (`getPC()` vor der
  Ausführung).
- **Register:** D0–D7, A0–A7, PC, SR (`$2700` nach Reset) mit Flag-Chips für
  T, S, IPL, X, N, Z, V, C, außerdem USP/ISP sowie IRC, Opcode und `stopped`.
  ISP/USP zeigen im Supervisor-/User-Modus den aktiven Stackpointer aus A7.
  Klick auf **A0–A7/USP/ISP** setzt die Hex-Viewer-Adresse, Klick auf **PC**
  lässt den Disassembler wieder dem Programmzähler folgen.
- **Disassembler:** zehn Instruktionen ab PC (PC-Zeile hervorgehoben) oder ab
  einer frei eingegebenen Adresse; „Ab PC“ schaltet zurück. Angezeigt werden
  Adresse, Wörter (Hex) und Mnemonic. PC-relative Ziele erscheinen als
  `Versatz(pc)`, weil der SAE-Disassembler mit einem 0-basierten Puffer
  arbeitet. Der Befehlssatz entspricht der laufenden CPU (68000).
- **Speicher (Hex-Viewer):** 8 Zeilen à 16 Bytes mit ASCII-Spalte, Adressfeld
  sowie 128-Byte-Seiten vor/zurück. Nicht lesbare Bereiche (I/O wie `$DFF000`,
  nicht belegte Bänke) werden ausdrücklich als „nicht lesbar“ gezeigt und nie
  über I/O-Handler gelesen. Solange das Kick-ROM-Overlay aktiv ist (z. B. bei
  einem eigenen Test-ROM, das es nicht abschaltet), liegt bei `$000000` ROM
  statt Chip-RAM.
- **RAM schreiben:** Zieladresse und Hex-Bytes (`AA BB CC DD` oder `AABBCCDD`),
  nur im Haltezustand. Geschrieben wird alles oder nichts und nur in
  Chip-/Slow-/Fast-/sonstige RAM-Bänke; ROM, I/O (Custom-Chips, CIA, RTC) und
  unbelegte Bereiche werden mit Meldung abgelehnt. Nach Erfolg springt der
  Hex-Viewer zur Zielseite.
- **Aktualisierung:** im Haltezustand sofort nach jeder Aktion und bei
  Pause-/Schritt-/Breakpoint-Ereignissen; während die Emulation läuft alle
  ~250 ms, nur solange der Reiter sichtbar ist. Im gestoppten oder
  nicht unterstützten Zustand sind die Aktionsknöpfe deaktiviert und die
  Ansichten geleert.

## Schnittstelle

Die Oberfläche (`js/ui/debugger.js`) spricht ausschließlich `app.emu`
(`js/emulator.js`) an; die Emulator-Schicht kapselt nur `sae.debug*` und
liefert `null`/`false`, wenn die API fehlt.

| `A500Emulator` (`js/emulator.js`) | `ScriptedAmigaEmulator` (`sae/amiga.js`, Patch P3) | Rückgabe |
|---|---|---|
| `isDebugSupported()` | – | boolean |
| `getDebugRegisters()` | `debugGetRegisters()` | Objekt oder `null` (nicht laufend) |
| `getDebugState()` | `debugGetState()` | `{ running, paused, haltReason, haltAddr, breakpoints }` |
| `isDebugHalted()` | `debugIsHalted()` | true bei Halt durch Breakpoint/Schritt |
| `readMemory(addr, len)` | `debugReadMemory(addr, len)` | `Uint8Array` oder `null` (auch teilweise nicht lesbar) |
| `writeMemory(addr, bytes)` | `debugWriteMemory(addr, bytes)` | `{ ok }` bzw. `{ ok:false, reason }` |
| `disassemble(addr, count)` | `debugDisassemble(addr, count)` | `{ ok, entries:[{addr, words, text, size}], truncated }` |
| `setDebugBreakpoints(addrs)` | `debugSetBreakpoints(addrs)` | boolean |
| `debugStep()` / `debugContinue()` | `debugStep()` / `debugContinue()` | boolean |

## Umsetzung in SAE (Patch P3)

- `sae/cpu.js`: `SAED_debug_break`-Prüfung zu Beginn jeder Instruktion in
  `runNormal`, `runPrefetch000`, `runPrefetch020`; der Hook ist `null`, solange
  kein Breakpoint gesetzt ist und kein Schritt läuft.
- `sae/m68k.js`: `pause_timer` und `m68k_debugResume()` für sofortiges
  Weiterlaufen ohne den 500-ms-Pause-Poll; der normale Pfad bleibt unverändert.
- `sae/memory.js`: `debugRead`/`debugWrite` auf den `baseaddr`-Arrays einer
  Bank-Whitelist (RAM und ROM lesbar, nur RAM schreibbar; Offset `addr & mask`,
  bei `rom_a8` `addr - start`).
- `sae/amiga.js`: `debug*`-Methoden, Breakpoint-/Schritt-Zustand, Haltegrund,
  SR-Zusammensetzung, Disassembler über die Befehlstabellen der laufenden
  CPU. `sae/disassembler.js` wird nicht geladen (doppelte `const`-Deklarationen
  neben `amiga.js`); ein zweites `SAEO_CPU`-Objekt würde globale Funktionszeiger
  umbiegen und wird deshalb nicht erzeugt.

Details und Rückbauhinweise: [`sae/PATCHES.md`](../sae/PATCHES.md).

## Grenzen

- Breakpoints werden nur an Instruktionsgrenzen wirksam. Während die CPU in
  einer `STOP`-Warteschleife steht, greift der Hook erst wieder beim nächsten
  Instruktionsabruf (z. B. nach einem Interrupt).
- Breakpoints werden nicht persistiert (nur Seitensitzung).
- Register-/PC-Änderung, Step Over, Watchpoints, Speicher-Suche und
  Symboltabellen sind nicht enthalten (siehe Abschnitt 7 des Plans).
- Ein Schreibzugriff auf die aktuell als Nächstes auszuführende Instruktion
  wirkt bei der prefetch-basierten 68000-Schleife erst nach dem nächsten
  Prefetch-Abgleich; Datenzugriffe und bereits geladene Bereiche sind sofort
  sichtbar.

## Tests

Der Browser-Test `debugger-test.js` (Playwright, außerhalb des Repositories)
nutzt ein deterministisches 256-KiB-Test-ROM, das über die vorhandene
ROM-Auswahl geladen wird, und prüft Breakpoint vor dem Start, Register/SR,
Disassembler, vier Einzelschritte mit Speicherwert, Schleifen-Breakpoint,
RAM-Schreiben samt Überschreiben durch das Programm, Ablehnung bei ROM/I/O,
Hex-Viewer (ROM, I/O, Blättern), manuelle Pause, gestoppten Zustand und
Neustart mit erhaltenem Breakpoint. Ergebnis: bestanden auf Chrome, Edge und
Firefox, jeweils `file://` und `http://127.0.0.1`; Regressionsläufe siehe
[Testprotokoll](testprotokoll.md).
