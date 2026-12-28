#!/usr/bin/env python3
# A500 Lab - deutsche KeyMap-Datei (devs/keymaps/d) erzeugen
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
"""Erzeugt die KeyMap-Datei devs/keymaps/d fuer die AMOS-Diskette.

Die Belegung ist eine eigenstaendige, von Hand gepflegte deutsche QWERTZ-Belegung
fuer die physischen PC-Tastenpositionen, die die A500-Lab-Tastatur (sae/input.js)
auf Amiga-Rawcodes abbildet.  Sie enthaelt keine Daten aus Commodore-KeyMaps:
Grundbelegung, Shift- und Alt-Zeichen (Alt/AltGr) sind hier frei festgelegt.

Dateiformat (siehe KickSlopStart docs/analysis/setmap-13.md):
  HUNK_HEADER (1 Hunk), HUNK_CODE mit KeyMapNode (14 Byte Node + 32 Byte KeyMap)
  und den Tabellen, HUNK_RELOC32 auf alle Zeiger, HUNK_END.

Aufruf:
  python tools/keymap/gen_keymap.py <ziel-datei d>
build-amos-adf.py ruft build_hunk() direkt auf und legt die Datei auf die ADF.
"""
from __future__ import annotations

import struct
import sys
from pathlib import Path

# --- Tastaturbelegung -------------------------------------------------------
# Rawcode -> (unshifted, shifted).  Zeichen sind Latin-1-Codepunkte.
# QWERTZ: physische US-Tastenpositionen (SAE code2rawkey) -> deutsche Zeichen.
LAYOUT: dict[int, tuple[int, int]] = {}

def put(code: int, lo: str, hi: str) -> None:
    LAYOUT[code] = (ord(lo) & 0xFF, ord(hi) & 0xFF)

put(0x00, "^", "\xb0")                 # ^ / ° (Taste links neben 1)
put(0x01, "1", "!")
put(0x02, "2", '"')
put(0x03, "3", "\xa7")                 # §
put(0x04, "4", "$")
put(0x05, "5", "%")
put(0x06, "6", "&")
put(0x07, "7", "/")
put(0x08, "8", "(")
put(0x09, "9", ")")
put(0x0A, "0", "=")
put(0x0B, "\xdf", "?")                 # ß / ?
put(0x0C, "`", "\xb4")                 # ` / ´ (rechts neben ß)
put(0x0D, "#", "'")                    # # / ' (rechts neben Ä)
# obere Reihe QWERTZ: Q W E R T Z U I O P Ü + (Amiga: 0x15=Z, 0x31=Y)
put(0x10, "q", "Q")
put(0x11, "w", "W")
put(0x12, "e", "E")
put(0x13, "r", "R")
put(0x14, "t", "T")
put(0x15, "z", "Z")
put(0x16, "u", "U")
put(0x17, "i", "I")
put(0x18, "o", "O")
put(0x19, "p", "P")
put(0x1A, "\xfc", "\xdc")              # ü / Ü
put(0x1B, "+", "*")
# Grundreihe A S D F G H J K L Ö Ä
put(0x20, "a", "A")
put(0x21, "s", "S")
put(0x22, "d", "D")
put(0x23, "f", "F")
put(0x24, "g", "G")
put(0x25, "h", "H")
put(0x26, "j", "J")
put(0x27, "k", "K")
put(0x28, "l", "L")
put(0x29, "\xf6", "\xd6")              # ö / Ö
put(0x2A, "\xe4", "\xc4")              # ä / Ä
# untere Reihe < Y X C V B N M , . -
put(0x30, "<", ">")
put(0x31, "y", "Y")
put(0x32, "x", "X")
put(0x33, "c", "C")
put(0x34, "v", "V")
put(0x35, "b", "B")
put(0x36, "n", "N")
put(0x37, "m", "M")
put(0x38, ",", ";")
put(0x39, ".", ":")
put(0x3A, "-", "_")

# Alt/AltGr-Ebene (deutsche PC-Tastatur: @ { } [ ] \ | ~ u. a.); Latin-1 only.
ALT: dict[int, tuple[str, str]] = {
    0x07: ("{", "{"),
    0x08: ("[", "["),
    0x09: ("]", "]"),
    0x0A: ("}", "}"),
    0x0B: ("\\", "\\"),
    0x10: ("@", "@"),
    0x1B: ("~", "~"),
    0x30: ("|", "|"),
}

KEYPAD = {
    0x0F: "0", 0x1D: "1", 0x1E: "2", 0x1F: "3", 0x2D: "4", 0x2E: "5",
    0x2F: "6", 0x3D: "7", 0x3E: "8", 0x3F: "9", 0x3C: ".",
    0x4A: "-", 0x5A: "(", 0x5B: ")", 0x5C: "/", 0x5D: "*", 0x5E: "+",
}
SINGLE = {0x40: 0x20, 0x41: 0x08, 0x45: 0x1B, 0x46: 0x7F}   # Space, Backspace, Esc, Del
CTRLKEYS = {0x43: (0x0D, 0x0A), 0x44: (0x0D, 0x0A)}          # Enter/Return: CR, Ctrl -> LF
CSI = 0x9B
STRINGS = {
    0x42: (b"\t", bytes([CSI]) + b"Z"),                        # Tab / Shift-Tab
    0x4C: (bytes([CSI]) + b"A", bytes([CSI]) + b"T"),          # hoch
    0x4D: (bytes([CSI]) + b"B", bytes([CSI]) + b"S"),          # runter
    0x4E: (bytes([CSI]) + b"C", bytes([CSI]) + b" @"),         # rechts
    0x4F: (bytes([CSI]) + b"D", bytes([CSI]) + b" A"),         # links
    0x5F: (bytes([CSI]) + b"?~", bytes([CSI]) + b"?~"),        # Help
}
for _n in range(10):                                            # F1 .. F10
    STRINGS[0x50 + _n] = (bytes([CSI]) + ("%d~" % _n).encode(), bytes([CSI]) + ("1%d~" % _n).encode())

KC_VANILLA, KCF_SHIFT, KCF_CONTROL, KCF_STRING, KCF_NOP = 7, 1, 4, 0x40, 0x80


def bits(keys: set[int], base: int, nbytes: int) -> bytes:
    out = bytearray(nbytes)
    for k in keys:
        if base <= k < base + 8 * nbytes:
            out[(k - base) >> 3] |= 1 << ((k - base) & 7)
    return bytes(out)


def build_hunk() -> bytes:
    types = [KCF_NOP] * 0x78
    vals: list[int | bytes] = [0] * 0x78       # bytes = noch zu relokalisierender Zeiger
    caps: set[int] = set()
    rep: set[int] = set()
    descriptors: list[bytes] = []
    for k, (lo, hi) in LAYOUT.items():
        types[k] = KC_VANILLA
        alt, altshift = ALT.get(k, (chr(lo), chr(hi)))
        vals[k] = ((ord(altshift) & 0xFF) << 24) | ((ord(alt) & 0xFF) << 16) | (hi << 8) | lo
        if lo in (0xE4, 0xF6, 0xFC) or 0x61 <= lo <= 0x7A:
            caps.add(k)
    for k, c in KEYPAD.items():
        types[k] = 0
        vals[k] = ord(c)
    for k, c in SINGLE.items():
        types[k] = 0
        vals[k] = c
    for k, (n, c) in CTRLKEYS.items():
        types[k] = KCF_CONTROL
        vals[k] = (c << 8) | n
    for k in sorted(STRINGS):
        s0, s1 = STRINGS[k]
        types[k] = KCF_STRING | KCF_SHIFT
        # Platzhalter: wird unten als Zeiger auf Deskriptor aufgeloest
        vals[k] = ("str", k)  # type: ignore[assignment]
        descriptors.append(bytes([len(s0), 4, len(s1), 4 + len(s0)]) + s0 + s1)
    for k in range(0x78):
        if types[k] != KCF_NOP:
            rep.add(k)

    out = bytearray()
    relocs: list[int] = []          # Byte-Offsets von Langzeigern (auf Hunk 0)

    def align(n: int = 4) -> None:
        while len(out) % n:
            out.append(0)

    def put32(v: int) -> None:
        out.extend(struct.pack(">I", v))

    # KeyMapNode (14 Byte) + KeyMap (32 Byte) -> 46 (0x2E) Byte
    node = bytearray(0x2E)
    out.extend(node)
    name_off_placeholder = 0x0A
    keymap_ptrs = [0x0E, 0x12, 0x16, 0x1A, 0x1E, 0x22, 0x26, 0x2A]

    # Name "d"
    name_off = len(out)
    out.extend(b"d\x00")
    align(4)

    def table(blob: bytes) -> int:
        nonlocal out
        align(4)
        off = len(out)
        out.extend(blob)
        return off

    lo_types = table(bytes(types[:0x40]))
    hi_types = table(bytes(types[0x40:0x78]))
    lo_caps = table(bits(caps, 0, 8))
    hi_caps = table(bits(caps, 0x40, 7))
    lo_rep = table(bits(rep, 0, 8))
    hi_rep = table(bits(rep, 0x40, 7))

    # Deskriptoren der STRING-Tasten (Adressen vor den Map-Tabellen festlegen)
    desc_off: dict[int, int] = {}
    for (k_tag, desc) in zip(sorted(STRINGS), descriptors):
        align(2)
        desc_off[k_tag] = len(out)
        out.extend(desc)
    align(4)

    def map_table(vals_slice: list, base: int) -> int:
        nonlocal out
        align(4)
        start = len(out)
        for i, v in enumerate(vals_slice):
            pos = len(out)
            if isinstance(v, tuple):
                out.extend(struct.pack(">I", desc_off[v[1]]))
                relocs.append(pos)
            else:
                out.extend(struct.pack(">I", v))
        return start

    lo_map = map_table(vals[:0x40], 0)
    hi_map = map_table(vals[0x40:0x78], 0)

    # Kopfzeiger jetzt eintragen
    struct.pack_into(">I", out, name_off_placeholder, name_off)
    relocs.append(name_off_placeholder)
    for idx, ptr in enumerate((lo_types, lo_map, lo_caps, lo_rep, hi_types, hi_map, hi_caps, hi_rep)):
        pos = keymap_ptrs[idx]
        struct.pack_into(">I", out, pos, ptr)
        relocs.append(pos)

    # auf Longwort auffuellen
    align(4)
    nlongs = len(out) // 4
    relocs.sort()

    hunk = bytearray()
    hunk.extend(struct.pack(">IIIIII", 0x3F3, 0, 1, 0, 0, nlongs))
    hunk.extend(struct.pack(">II", 0x3E9, nlongs))
    hunk.extend(out)
    hunk.extend(struct.pack(">III", 0x3EC, len(relocs), 0))
    for r in relocs:
        hunk.extend(struct.pack(">I", r))
    hunk.extend(struct.pack(">II", 0, 0x3F2))
    return bytes(hunk)


def main() -> int:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("d")
    data = build_hunk()
    out.write_bytes(data)
    print(f"{out}: {len(data)} Bytes, KeyMapNode + Relocs geschrieben")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
