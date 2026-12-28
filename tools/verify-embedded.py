#!/usr/bin/env python3
# A500 Lab - eingebettete Drittinhalte und Projektregeln pruefen
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
"""Prueft die eingebetteten Drittinhalte und die Repository-Regeln.

1. js/rom-kickslop.js: Base64-ROM muss 262.144 Bytes gross sein und die in
   THIRD-PARTY.md dokumentierte SHA-256 haben.
2. js/sounds-floppy.js: die fuenf WinUAE/FS-UAE-WAVs muessen Groesse und
   SHA-256 aus THIRD-PARTY.md haben (die deklarierten Werte und die hier
   hinterlegte Erwartung).
3. Im Projektordner duerfen keine originalen Amiga-Images liegen
   (*.rom, *.adf, *.adz, *.dms, *.hdf, *.ipf, *.scp).

Aufruf (aus dem Projektverzeichnis oder ueberall):
    python tools/verify-embedded.py
Exit-Code 0 = alles in Ordnung, 2 = Fehler.
"""
from __future__ import annotations

import base64
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

EXPECTED_ROM = {
    "size": 262144,
    "sha256": "0f92627384790fcea2cdb779cb52acf748c7be94468a8b6dad4f5dc2768f5f80",
}
EXPECTED_SOUNDS = {
    "click": ("drive_click.wav", 17998, "5af419a5d606a1f0c23205f1f0a3ae27718bf0c01ad8bcc77b539e186280bc5e"),
    "spin": ("drive_spin.wav", 20180, "b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b"),
    "spinnd": ("drive_spinnd.wav", 20180, "b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b"),
    "startup": ("drive_startup.wav", 43492, "db98bbdea142379ed60466cd3a9d8d0160f91d9549cf155e8f320d7d1ddde29c"),
    "snatch": ("drive_snatch.wav", 39828, "d533bf4c79ddbc73d2c7a7eeb4be3107507b3160ad5b75ceaec87c00fe0f4de8"),
}
FORBIDDEN_SUFFIXES = {".rom", ".adf", ".adz", ".dms", ".hdf", ".ipf", ".scp"}
ALLOWED_DIRS = {".git", "node_modules"}

errors: list[str] = []


def fail(msg: str) -> None:
    errors.append(msg)
    print(f"FEHLER: {msg}", file=sys.stderr)


def read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except OSError as exc:
        fail(f"{path.relative_to(ROOT)} nicht lesbar: {exc}")
        return ""


def concat_strings(expr: str) -> str:
    """Fuegt eine JS-Kette aus "...\" + \"..." zu einem String zusammen."""
    parts = re.findall(r'"([^"]*)"', expr)
    return "".join(parts)


def b64_block(text: str, key: str | None = None) -> str | None:
    """Liest den Base64-Block (evtl. mehrzeilig mit + verkettet)."""
    pattern = r"base64:\s*((?:\s*\"[^\"]*\"\s*\+?)+)"
    if key:
        m = re.search(r"\b" + re.escape(key) + r":\s*\{.*?base64:\s*((?:\s*\"[^\"]*\"\s*\+?)+)", text, re.S)
    else:
        m = re.search(pattern, text, re.S)
    return concat_strings(m.group(1)) if m else None


def check_rom() -> None:
    text = read(ROOT / "js" / "rom-kickslop.js")
    if not text:
        return
    b64 = b64_block(text)
    if not b64:
        fail("js/rom-kickslop.js: kein Base64-Block gefunden.")
        return
    data = base64.b64decode(b64)
    sha = hashlib.sha256(data).hexdigest()
    ok = len(data) == EXPECTED_ROM["size"] and sha == EXPECTED_ROM["sha256"]
    print(f"ROM  KickSlopStart  {len(data):7d} Bytes  SHA-256 {sha}  {'OK' if ok else 'ABWEICHUNG'}")
    if not ok:
        fail("js/rom-kickslop.js passt nicht zu THIRD-PARTY.md (Groesse/SHA-256).")


def check_sounds() -> None:
    text = read(ROOT / "js" / "sounds-floppy.js")
    if not text:
        return
    for key, (fname, size, sha) in EXPECTED_SOUNDS.items():
        m = re.search(r"\b" + re.escape(key) + r":\s*\{(.*?)\n\t\t\}", text, re.S)
        if not m:
            fail(f"js/sounds-floppy.js: Eintrag '{key}' fehlt.")
            continue
        block = m.group(1)
        decl_sha = re.search(r'sha256:\s*"([0-9a-f]{64})"', block)
        decl_size = re.search(r"size:\s*(\d+)", block)
        decl_file = re.search(r'file:\s*"([^"]+)"', block)
        b64 = b64_block(block)
        if not b64:
            fail(f"js/sounds-floppy.js: Base64 fuer '{key}' fehlt.")
            continue
        data = base64.b64decode(b64)
        got = hashlib.sha256(data).hexdigest()
        ok = (
            len(data) == size == (int(decl_size.group(1)) if decl_size else -1)
            and got == sha == (decl_sha.group(1) if decl_sha else "")
            and (decl_file.group(1) if decl_file else "") == fname
        )
        print(f"WAV  {key:8s} {fname:16s} {len(data):6d} Bytes  SHA-256 {got[:16]}...  {'OK' if ok else 'ABWEICHUNG'}")
        if not ok:
            fail(f"js/sounds-floppy.js: '{key}' passt nicht zu THIRD-PARTY.md (Groesse/SHA-256/Datei).")


def check_forbidden_files() -> None:
    found: list[str] = []
    for p in ROOT.rglob("*"):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT)
        if any(part in ALLOWED_DIRS for part in rel.parts):
            continue
        if p.suffix.lower() in FORBIDDEN_SUFFIXES:
            found.append(rel.as_posix())
    if found:
        for f in found:
            fail(f"Verbotene Image-Datei im Projektordner: {f}")
    else:
        print("Images  keine .rom/.adf/.adz/.dms/.hdf/.ipf/.scp-Dateien im Projektordner  OK")


def main() -> int:
    check_rom()
    check_sounds()
    check_forbidden_files()
    if errors:
        print(f"\n{len(errors)} Problem(e) gefunden.", file=sys.stderr)
        return 2
    print("\nAlle Pruefungen bestanden.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
