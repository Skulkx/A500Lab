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
3. Mitgelieferte AMOS-Professional-Diskette (MIT-Lizenz): disks/amospro-2.0.adf
   und die Einbettung js/disk-amospro.js muessen groesse- und hashgleich sein
   (SHA-256 wie in THIRD-PARTY.md); licenses/AMOS-MIT.txt muss vorhanden sein.
4. Im Projektordner duerfen keine originalen Amiga-Images liegen
   (*.rom, *.adf, *.adz, *.dms, *.hdf, *.ipf, *.scp). Einzige Ausnahme ist
   die MIT-lizenzierte disks/amospro-2.0.adf.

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
    # KickSlopStart v0.2.74 + A500-Lab-Patch: RELATIVEMOUSE + Tasten-Qualifier
    # (tools/patches/kickslopstart-relmouse.patch)
    "sha256": "020056d0432da986700e58d989a530692fb9dffc6d194c8e908872f8629649f9",
}
EXPECTED_SOUNDS = {
    "click": ("drive_click.wav", 17998, "5af419a5d606a1f0c23205f1f0a3ae27718bf0c01ad8bcc77b539e186280bc5e"),
    "spin": ("drive_spin.wav", 20180, "b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b"),
    "spinnd": ("drive_spinnd.wav", 20180, "b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b"),
    "startup": ("drive_startup.wav", 43492, "db98bbdea142379ed60466cd3a9d8d0160f91d9549cf155e8f320d7d1ddde29c"),
    "snatch": ("drive_snatch.wav", 39828, "d533bf4c79ddbc73d2c7a7eeb4be3107507b3160ad5b75ceaec87c00fe0f4de8"),
}
EXPECTED_AMOS = {
    "adf": "disks/amospro-2.0.adf",
    "size": 901120,
    "sha256": "000bac415f8f21831362fa0a2560a6e6bcefefe551d460adf8e764b4c8f01b67",
}
FORBIDDEN_SUFFIXES = {".rom", ".adf", ".adz", ".dms", ".hdf", ".ipf", ".scp"}
ALLOWED_DIRS = {".git", "node_modules"}
ALLOWED_IMAGES = {EXPECTED_AMOS["adf"]}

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


def check_amos_disk() -> None:
    adf = ROOT / EXPECTED_AMOS["adf"]
    if not adf.is_file():
        fail(f"{EXPECTED_AMOS['adf']} fehlt.")
        return
    data = adf.read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    ok = len(data) == EXPECTED_AMOS["size"] and sha == EXPECTED_AMOS["sha256"]
    print(f"ADF  AMOS Prof. 2.0  {len(data):7d} Bytes  SHA-256 {sha}  {'OK' if ok else 'ABWEICHUNG'}")
    if not ok:
        fail(f"{EXPECTED_AMOS['adf']} passt nicht zu THIRD-PARTY.md (Groesse/SHA-256).")

    text = read(ROOT / "js" / "disk-amospro.js")
    if text:
        b64 = b64_block(text)
        decl_sha = re.search(r'sha256:\s*"([0-9a-f]{64})"', text)
        decl_size = re.search(r"\bsize:\s*(\d+)", text)
        js_ok = False
        if b64 and decl_sha and decl_size:
            raw = base64.b64decode(b64)
            js_ok = (
                len(raw) == EXPECTED_AMOS["size"]
                and hashlib.sha256(raw).hexdigest() == EXPECTED_AMOS["sha256"]
                and decl_sha.group(1) == EXPECTED_AMOS["sha256"]
                and int(decl_size.group(1)) == EXPECTED_AMOS["size"]
                and raw == data
            )
        print(f"JS   disk-amospro.js  Base64 == disks/amospro-2.0.adf  {'OK' if js_ok else 'ABWEICHUNG'}")
        if not js_ok:
            fail("js/disk-amospro.js passt nicht zu disks/amospro-2.0.adf (neu erzeugen: tools/build-amos-adf.py --from-adf).")

    lic = ROOT / "licenses" / "AMOS-MIT.txt"
    lic_ok = False
    if lic.is_file():
        t = lic.read_text(encoding="utf-8", errors="replace")
        lic_ok = all(s in t for s in ("MIT License", "Europress Software", "Francois Lionet"))
    print(f"Lizenz AMOS-MIT.txt  {'OK' if lic_ok else 'FEHLT/UNERWARTET'}")
    if not lic_ok:
        fail("licenses/AMOS-MIT.txt fehlt oder ist unerwartet (MIT-Lizenz von AMOS Professional 2.0).")


def check_forbidden_files() -> None:
    found: list[str] = []
    for p in ROOT.rglob("*"):
        if not p.is_file():
            continue
        rel = p.relative_to(ROOT)
        if any(part in ALLOWED_DIRS for part in rel.parts):
            continue
        posix = rel.as_posix()
        if p.suffix.lower() in FORBIDDEN_SUFFIXES and posix.lower() not in ALLOWED_IMAGES:
            found.append(posix)
    if found:
        for f in found:
            fail(f"Verbotene Image-Datei im Projektordner: {f}")
    else:
        print("Images  keine .rom/.adf/.adz/.dms/.hdf/.ipf/.scp-Dateien (ausser disks/amospro-2.0.adf)  OK")


def main() -> int:
    check_rom()
    check_sounds()
    check_amos_disk()
    check_forbidden_files()
    if errors:
        print(f"\n{len(errors)} Problem(e) gefunden.", file=sys.stderr)
        return 2
    print("\nAlle Pruefungen bestanden.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
