#!/usr/bin/env python3
# A500 Lab - KickSlopStart-ROM als Base64 einbetten
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
"""Bettet ein KickSlopStart-ROM als Base64 in js/rom-kickslop.js ein.

KickSlopStart ist ein Clean-Room-Kickstart-1.3-Ersatz (MIT-Lizenz) von Thaolia:
https://github.com/Thaolia/KickSlopStart

Das Skript
  * prueft die ROM-Groesse (256 KiB),
  * prueft die SHA-256 des ROMs gegen SHA256SUMS (Datei neben dem ROM, per
    --sha256sums oder per --sha256),
  * liest die Version aus dem Dateinamen (oder --version),
  * schreibt js/rom-kickslop.js mit Version, SHA-256, MIT-Hinweis und Base64.

Aufruf (aus dem Projektverzeichnis):
    python tools/embed-rom.py KickSlopStart-v0.2.74.rom
    python tools/embed-rom.py KickSlopStart-v0.2.74.rom --sha256sums SHA256SUMS
    python tools/embed-rom.py KickSlopStart-v0.2.74.rom --sha256 <hex> --version v0.2.74
    python tools/embed-rom.py <rom> --sha256 <hex> --patch-note "<Hinweis auf A500-Lab-Patch>"

Das erzeugte js/rom-kickslop.js wird mitversioniert; das .rom selbst nie
(siehe .gitignore).
"""
from __future__ import annotations

import argparse
import base64
import datetime as _dt
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "js" / "rom-kickslop.js"
EXPECTED_SIZE = 256 * 1024  # KickSlopStart ist ein 256-KiB-ROM ($FC0000)
VERSION_RE = re.compile(r"v\d+\.\d+\.\d+")


def die(msg: str) -> "NoReturn":  # type: ignore[name-defined]
    print(f"FEHLER: {msg}", file=sys.stderr)
    raise SystemExit(2)


def parse_version(rom: Path, explicit: str | None) -> str:
    if explicit:
        version = explicit if explicit.startswith("v") else "v" + explicit
        if not VERSION_RE.fullmatch(version):
            die(f"Ungueltige Versionsangabe: {explicit!r} (erwartet z. B. v0.2.74)")
        return version
    m = VERSION_RE.search(rom.name)
    if not m:
        die(
            "Version nicht erkennbar. Datei nach dem Release benennen "
            "(KickSlopStart-vX.Y.Z.rom) oder --version angeben."
        )
    return m.group(0)


def expected_from_sums(sums_file: Path, rom_name: str) -> str | None:
    """Liest die SHA-256 fuer das ROM aus einer SHA256SUMS-Datei."""
    if not sums_file.is_file():
        die(f"SHA256SUMS-Datei nicht gefunden: {sums_file}")
    for line in sums_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line:
            continue
        parts = line.split(None, 1)
        if len(parts) != 2:
            continue
        digest, name = parts[0].lower(), parts[1].lstrip("*").strip()
        if name == rom_name or (name.endswith(".rom") and rom_name.endswith(".rom")):
            if re.fullmatch(r"[0-9a-f]{64}", digest):
                return digest
    return None


def js_string(value: str) -> str:
    return '"' + value.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Erzeugt js/rom-kickslop.js aus einem KickSlopStart-ROM."
    )
    ap.add_argument("rom", type=Path, help="Pfad zur KickSlopStart-vX.Y.Z.rom")
    ap.add_argument("--version", help="ROM-Version, z. B. v0.2.74")
    ap.add_argument("--sha256", help="erwartete SHA-256 (Hex) des ROMs")
    ap.add_argument(
        "--sha256sums",
        type=Path,
        help="SHA256SUMS aus dem Release (Standard: Datei neben dem ROM, falls vorhanden)",
    )
    ap.add_argument(
        "--out", type=Path, default=DEFAULT_OUT, help="Zieldatei (Standard: js/rom-kickslop.js)"
    )
    ap.add_argument(
        "--patch-note",
        default="",
        help="Hinweis auf einen dokumentierten A500-Lab-Patch (landet im Header und als Feld patch)",
    )
    args = ap.parse_args()

    rom_path: Path = args.rom
    if not rom_path.is_file():
        die(f"ROM-Datei nicht gefunden: {rom_path}")

    version = parse_version(rom_path, args.version)
    data = rom_path.read_bytes()
    if len(data) != EXPECTED_SIZE:
        die(f"Unerwartete ROM-Groesse: {len(data)} Bytes (erwartet {EXPECTED_SIZE}).")

    digest = hashlib.sha256(data).hexdigest()

    expected = args.sha256.lower().strip() if args.sha256 else None
    sums_path: Path | None = args.sha256sums
    if sums_path is None:
        candidate = rom_path.parent / "SHA256SUMS"
        if candidate.is_file():
            sums_path = candidate
    if sums_path is not None:
        from_sums = expected_from_sums(sums_path, rom_path.name)
        if from_sums is None:
            die(f"Keine passende .rom-Zeile in {sums_path} gefunden.")
        if expected is not None and expected != from_sums:
            die("--sha256 und SHA256SUMS widersprechen sich.")
        expected = from_sums
    if expected is None:
        die(
            "Keine erwartete SHA-256 vorhanden. SHA256SUMS aus dem Release neben das ROM "
            "legen oder --sha256sums/--sha256 angeben."
        )
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        die(f"Ungueltige SHA-256: {expected!r}")
    if digest != expected:
        die(
            "SHA-256 stimmt nicht ueberein!\n"
            f"  erwartet:  {expected}\n  berechnet: {digest}\n"
            "Abbruch, es wurde nichts geschrieben."
        )

    b64 = base64.b64encode(data).decode("ascii")
    chunks = [b64[i : i + 120] for i in range(0, len(b64), 120)]
    b64_js = " +\n\t\t".join('"' + c + '"' for c in chunks)
    today = _dt.date.today().isoformat()
    patch_header = f"| A500-Lab-Patch: {args.patch_note}\n" if args.patch_note else ""
    patch_field = f"\tpatch: {js_string(args.patch_note)},\n" if args.patch_note else ""

    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettetes KickSlopStart-ROM
|
| Automatisch erzeugt von tools/embed-rom.py - NICHT von Hand bearbeiten.
|
| KickSlopStart {version} - Clean-Room-Kickstart-1.3-Ersatz fuer den Amiga 500
| Copyright (c) 2026 Thaolia - MIT-Lizenz (siehe licenses/KickSlopStart-MIT.txt)
| https://github.com/Thaolia/KickSlopStart
{patch_header}|
| Quelle:   {rom_path.name}
| Groesse:  {len(data)} Bytes
| SHA-256:  {digest}
| Geprueft gegen: {"--sha256" if args.sha256 and args.sha256sums is None else (sums_path.name if sums_path else "--sha256")}
| Erzeugt:  {today}
|
| Das ROM ist frei (MIT) und darf als Base64 in diesem Projekt liegen.
| Originale Kickstart-ROMs und Workbench-ADFs gehoeren NICHT ins Repository.
-------------------------------------------------------------------------*/

var ROM_KICKSLOP = {{
\tname: {js_string(rom_path.name)},
\tversion: {js_string(version)},
\tlicense: "MIT",
\tcopyright: "Copyright (c) 2026 Thaolia",
\tsource: "https://github.com/Thaolia/KickSlopStart",
{patch_field}\tsize: {len(data)},
\tsha256: "{digest}",
\tbase64:
\t\t{b64_js}
}};
"""
    args.out.parent.mkdir(parents=True, exist_ok=True)
    # Immer LF, damit der generierte Stand diffbar bleibt.
    args.out.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))

    print(f"ROM:      {rom_path.name}")
    print(f"Version:  {version}")
    print(f"Groesse:  {len(data)} Bytes")
    print(f"SHA-256:  {digest}")
    print(f"Geprueft gegen: {expected}")
    print(f"Geschrieben:    {args.out} ({len(out_js)} Bytes, Base64 {len(b64)} Zeichen)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
