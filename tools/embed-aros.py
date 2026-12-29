#!/usr/bin/env python3
# A500 Lab - AROS-ROMs (Haupt- und Extended-ROM) einbetten
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
"""Erzeugt js/rom-aros.js aus aros-rom.bin und aros-ext.bin.

Die ROMs stammen aus einem offiziellen AROS-Nightly-Build (amiga-m68k) und
stehen unter der AROS Public License 1.1 (APL, MPL-artig); sie werden
unveraendert als Base64 eingebettet. Lizenz- und Quellenhinweise landen im
Kopf der JS-Datei und in THIRD-PARTY.md.

Aufruf:
    python tools/embed-aros.py <aros-rom.bin> <aros-ext.bin> \
        [--version "Nightly 20261229"] [--source URL]
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "js" / "rom-aros.js"
ROM_SIZE = 524288
DEFAULT_VERSION = "Nightly 20261229"
DEFAULT_SOURCE = "https://sourceforge.net/projects/aros/files/nightly2/20261229/Binaries/AROS-20261229-amiga-m68k-boot-iso.zip/download"


def js_b64(data: bytes) -> str:
    b64 = base64.b64encode(data).decode("ascii")
    chunks = [b64[i : i + 120] for i in range(0, len(b64), 120)]
    return " +\n\t\t".join('"' + c + '"' for c in chunks)


def read_rom(path: Path, what: str) -> bytes:
    data = path.read_bytes()
    if len(data) != ROM_SIZE:
        raise SystemExit(f"FEHLER: {what} muss {ROM_SIZE} Bytes haben (gefunden: {len(data)}): {path}")
    return data


def main() -> int:
    ap = argparse.ArgumentParser(description="AROS-ROMs in js/rom-aros.js einbetten")
    ap.add_argument("main_rom", type=Path, help="aros-rom.bin (512 KiB)")
    ap.add_argument("ext_rom", type=Path, help="aros-ext.bin (512 KiB)")
    ap.add_argument("--version", default=DEFAULT_VERSION)
    ap.add_argument("--source", default=DEFAULT_SOURCE)
    ap.add_argument("--out", type=Path, default=OUT)
    args = ap.parse_args()

    main = read_rom(args.main_rom, "Haupt-ROM")
    ext = read_rom(args.ext_rom, "Extended-ROM")
    msha = hashlib.sha256(main).hexdigest()
    esha = hashlib.sha256(ext).hexdigest()
    mcrc = zlib.crc32(main) & 0xFFFFFFFF
    ecrc = zlib.crc32(ext) & 0xFFFFFFFF

    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettete AROS-ROMs (Haupt- und Extended-ROM)
|
| Automatisch erzeugt von tools/embed-aros.py - NICHT von Hand bearbeiten.
|
| AROS (AROS Research Operating System), m68k-Build. Die ROMs stehen unter
| der AROS Public License 1.1 (APL, MPL-artig; siehe licenses/AROS-APL-1.1.txt)
| und werden hier unveraendert weitergegeben. Der Quelltext von AROS ist
| unter der genannten Upstream-Adresse verfuegbar; Hinweise auf enthaltene
| Drittkomponenten stehen in licenses/AROS-ACKNOWLEDGEMENTS.txt und
| THIRD-PARTY.md.
|
| Build:    {args.version}
| Quelle:   {args.source}
| Haupt:    {main and "aros-amiga-m68k-rom.bin"}  {len(main)} Bytes  SHA-256 {msha}
| Extended: aros-amiga-m68k-ext.bin  {len(ext)} Bytes  SHA-256 {esha}
| Erzeugt:  automatisch
-------------------------------------------------------------------------*/

var ROM_AROS = {{
\tname: "aros-amiga-m68k-rom.bin",
\ttitle: "AROS",
\tversion: "{args.version}",
\tlicense: "AROS Public License 1.1 (APL)",
\tlicenseFile: "licenses/AROS-APL-1.1.txt",
\tsource: "{args.source}",
\tsize: {len(main)},
\tsha256: "{msha}",
\tcrc32: 0x{mcrc:08X},
\tbase64:
\t\t{js_b64(main)},
\text: {{
\t\tname: "aros-amiga-m68k-ext.bin",
\t\tsize: {len(ext)},
\t\tsha256: "{esha}",
\t\tcrc32: 0x{ecrc:08X},
\t\tbase64:
\t\t\t{js_b64(ext)}
\t}}
}};
"""
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))
    print(f"JS geschrieben: {args.out} ({len(out_js)} Bytes)")
    print(f"  Haupt-ROM:    {msha}  CRC32 {mcrc:08X}")
    print(f"  Extended-ROM: {esha}  CRC32 {ecrc:08X}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
