# Phase 5 – Debugger: Analyse (nur Untersuchung, keine Umsetzung)

**Stand:** Analyse abgeschlossen. Es wurde **nichts** für den Debugger
implementiert und **kein** Patch an SAE vorgenommen. Ein Änderungsvorschlag
liegt unten; die Umsetzung wartet auf Freigabe (siehe [Auftrag](auftrag.md), Phase 5).
Der ausgearbeitete Umsetzungsplan steht in [debugger-plan.md](debugger-plan.md).

## Fragen

1. Wie kommt man an CPU-Register?
2. Wie kommt man an den Speicher?
3. Was kann `sae/disassembler.js`?

## 1. CPU-Register

In `sae/cpu.js` gibt es eine gemeinsame Registerstruktur (`regstruct`), die im
Konstruktor von `SAEO_CPU` in die globale Variable `SAER_CPU_regs` gelegt wird
(`sae/cpu.js`: `SAER_CPU_regs = regs;`):

- `d[0..7]`, `a[0..7]` (`Uint32Array`),
- `pc`, `instruction_pc`, `opcode`, `irc`, `ir`, `db`,
- Flags `s`, `m`, `x`, `n`, `z`, `v`, `c`, `t0`, `t1` sowie `intmask` und
  `stopped`/`halted`,
- `usp`, `isp`, `msp`, `vbr` u. a.

**Zugang heute:** nur über die globalen Interna `SAER_CPU_regs` bzw.
`SAER.cpu`. Das ist **keine** öffentliche API von SAE (`sae/amiga.js` bietet
dafür nichts), sondern Implementierungsdetail; Namen und Struktur können sich
mit jedem Upstream-Update ändern. Zudem sind die Werte nur zwischen zwei
Emulationsschritten konsistent – ein Debugger muss den Emulator anhalten
(`sae.pause(true)`) oder die Werte im `hook`-Kontext lesen.

## 2. Speicher

`sae/memory.js` kapselt die Speicherbänke (`chipmem_bank`, Slow-/Fast-RAM,
ROM-Bänke, Custom-Chip-Bereich …) in einer Closure. Nach außen gibt es:

- Funktionszeiger `SAER_Memory_get32/get16/get8` und `put32/put16/put8`
  (globale Variablen, in `memory.js` gesetzt) – sie lesen/schreiben über die
  aktuelle Speicher-Map.
- `SAER_Memory_getBank(addr)` (liefert `{ baseaddr, start, … }`; wird z. B.
  vom Disassembler benutzt).
- `SAER.memory` selbst stellt keine öffentliche `read(addr, len)`-Schnittstelle
  bereit.

**Vorbehalte für einen Hex-Viewer:** Zugriffe auf den Custom-Chip-Bereich
(`$DFF000`…) können Seiteneffekte auslösen; für eine reine Anzeige sollte man
deshalb auf RAM/ROM-Bereiche begrenzen oder eine seiteneffektfreie
Debug-Lesefunktion im Kern vorsehen. ROM-Overlays (z. B. Kickstart an
`$FC0000`) und Speicher-Erweiterungen müssen über die aktive Map gelesen
werden.

## 3. Disassembler

`sae/disassembler.js` ist nur ein kleiner Wrapper: `new ScriptedDisAssembler()`
erzeugt einen eigenen `SAEO_CPU`, ruft `setup_da(68030)` auf und bietet
`disassemble()` (konfigurierbar über `getConfig()`, z. B. Offset/Limit) sowie
über `cpu.diss(addr, limit)` eine Adress-basierte Auflistung
(`[addr, codeWords, wordCount, text]`). Der Wrapper ist nicht in
`example.htm` eingebunden (die Script-Tag-Reihenfolge von SAE enthält
`disassembler.js` nicht); er müsste zusätzlich geladen werden. Die
Konfiguration ist auf die Bedürfnisse von SAE abgestimmt und nicht als
stabile öffentliche API dokumentiert.

## Bewertung

- Ein Debugger **nur in `js/`** wäre möglich (globale Interna
  `SAER_CPU_regs`, `SAER_Memory_get32`, `SAER_Memory_getBank`), würde aber
  gegen die Regel „keine API erraten“ verstoßen und wäre empfindlich gegenüber
  SAE-Updates.
- Sauberer ist eine kleine, dokumentierte Debug-Schnittstelle in SAE selbst.

## Änderungsvorschlag an SAE (nicht umgesetzt, wartet auf Freigabe)

Neue öffentliche Methoden auf `ScriptedAmigaEmulator` (in `sae/amiga.js`),
gekapselt um die vorhandenen Interna, ohne das Laufzeitverhalten zu ändern:

```js
/* Momentaufnahme der CPU-Register (nur bei laufendem oder pausiertem Emulator) */
this.getCpuRegs = function() {
    if (!this.running) return null;
    return {
        d: Array.from(SAER_CPU_regs.d),
        a: Array.from(SAER_CPU_regs.a),
        pc: SAER_CPU_regs.pc >>> 0,
        sr: /* aus den vorhandenen Flag-Feldern zusammengesetzt */ 0,
        irc: SAER_CPU_regs.irc & 0xffff
    };
};

/* Seiteneffektfreies Lesen aus RAM/ROM (keine Custom-Chip-Adressen) */
this.readMemory = function(addr, len) { /* Uint8Array; nutzt die aktive Speicher-Map */ };

/* Optional: Disassemblierung ab Adresse (Wrapper um SAEO_CPU.diss) */
this.disassemble = function(addr, count) { /* [{addr, words, text}, ...] */ };
```

Dazu gehören: Doku in `example.js`/`readme.htm`, Tests (z. B. Register nach
Reset, Speicherbytes an bekannten Adressen) und ein Eintrag im Changelog.

## Nächste Schritte (nach Freigabe)

1. Vorschlag mit dem SAE-Projekt abstimmen (Issue/PR) und Freigabe abwarten.
2. Erst danach in A500 Lab: `js/ui/debugger.js` (Register-Ansicht, Hex-Viewer,
   Disassembler), Anbindung ausschließlich über `js/emulator.js`; Pause beim
   Lesen, damit Register und Speicher konsistent sind; Testprotokoll für
   Phase 5.
