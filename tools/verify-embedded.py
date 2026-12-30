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
3. Mitgelieferte AMOS-Professional-Disketten (MIT-Lizenz): Systemdiskette und
   Zusatzdisketten (disks/amospro-*.adf) sowie ihre Einbettungen
   js/disk-amospro*.js muessen groesse- und hashgleich sein (SHA-256 wie in
   THIRD-PARTY.md); licenses/AMOS-MIT.txt muss vorhanden sein.
4. Weitere mitgelieferte Disketten (Eddy: Freeware, Uedit: Public Domain,
   ProTracker 2.3F: BSD-3-Clause, ProTracker-Examples: GPL-2.0-or-later +
   Public Domain): disks/eddy.adf, disks/uedit.adf, disks/protracker23f.adf,
   disks/protracker-examples.adf und ihre Einbettungen js/disk-eddy.js,
   js/disk-uedit.js, js/disk-protracker23f.js, js/disk-protracker-examples.js
   muessen groesse- und hashgleich sein; die Lizenz-/Hinweisdateien in
   licenses/ muessen vorhanden sein.
5. Im Projektordner duerfen keine originalen Amiga-Images liegen
   (*.rom, *.adf, *.adz, *.dms, *.hdf, *.ipf, *.scp). Einzige Ausnahmen sind
   die AMOS-Disketten, HexLab und die vier weiteren mitgelieferten Disketten.

Aufruf (aus dem Projektverzeichnis oder ueberall):
    python tools/verify-embedded.py
Exit-Code 0 = alles in Ordnung, 2 = Fehler.
"""
from __future__ import annotations

import base64
import hashlib
import re
import sys
import zlib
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
EXPECTED_AMOS_DISKS = [
    {
        "label": "AMOS System",
        "adf": "disks/amospro-2.0.adf",
        "js": "js/disk-amospro.js",
        "size": 901120,
        "sha256": "4a55845a13c1392491e7ac0a039020fb7c7da59278bd2ed04f162be7afb1eb43",
    },
    {
        "label": "AMOS Accessories",
        "adf": "disks/amospro-accessories.adf",
        "js": "js/disk-amospro-accessories.js",
        "size": 901120,
        "sha256": "37ff7a5b7c855aa4b296cde6d197309ad4600910522cd628ded0dc0d4a22bb6a",
    },
    {
        "label": "AMOS Tutorial",
        "adf": "disks/amospro-tutorial.adf",
        "js": "js/disk-amospro-tutorial.js",
        "size": 901120,
        "sha256": "923107ce14aba930d4ebd254105b27e30e72836a7827c8fa2e4a4b4d638db251",
    },
    {
        "label": "AMOS Examples",
        "adf": "disks/amospro-examples.adf",
        "js": "js/disk-amospro-examples.js",
        "size": 901120,
        "sha256": "1637c35d21947d91b9bea252685923722810c5beb826ade51d5a2153c7462ac4",
    },
    {
        "label": "AMOS Productivity 1",
        "adf": "disks/amospro-productivity1.adf",
        "js": "js/disk-amospro-productivity1.js",
        "size": 901120,
        "sha256": "77574cc9bf38f5f1a7862749745d6cb104b1b65924fed39eb25df08e0019b4c1",
    },
    {
        "label": "AMOS Productivity 2",
        "adf": "disks/amospro-productivity2.adf",
        "js": "js/disk-amospro-productivity2.js",
        "size": 901120,
        "sha256": "137dcf0a7ceedfe72044d2c9c9b767ec5615b98dcc509be573d9d711865c2e2d",
    },
    {
        "label": "AMOS Compiler",
        "adf": "disks/amospro-compiler.adf",
        "js": "js/disk-amospro-compiler.js",
        "size": 901120,
        "sha256": "8ec58808e4766cbdff919d3afde49bfd87dbf2ca9578693c8bcad103eefdc518",
    },
]
EXPECTED_HEXLAB = {
    "adf": "disks/hexlab.adf",
    "js": "js/disk-hexlab.js",
    "size": 901120,
    "sha256": "5758e89c888d9c66b0d96436766b9e6845015a52e970929d397ae5565b701821",
}
EXPECTED_EXTRA_DISKS = [
    {
        "label": "Eddy 1.01",
        "adf": "disks/eddy.adf",
        "js": "js/disk-eddy.js",
        "size": 901120,
        "sha256": "d4023b9174af3d807b7101344568984b4e632c126396f31279c2967df288d627",
        "license": "licenses/Eddy-Freeware.txt",
        "license_needles": ["Eddy is freeware", "Falco Kirschbein", "unveraenderten Binaries"],
    },
    {
        "label": "Uedit 4.0",
        "adf": "disks/uedit.adf",
        "js": "js/disk-uedit.js",
        "size": 901120,
        "sha256": "f0dce3665e1103454935b4b609905c5a48b35bfc2b5d1584b3e10792e2e6b0a5",
        "license": "licenses/Uedit-PublicDomain.txt",
        "license_needles": ["Uedit 4.0 (Public Domain)", "Rick Stiles", "diskfont.library"],
    },
    {
        "label": "ProTracker 2.3F",
        "adf": "disks/protracker23f.adf",
        "js": "js/disk-protracker23f.js",
        "size": 901120,
        "sha256": "989e4230dcf2138d8ade482b343ee7f09e7a149b8ab5610e50a4027bf5b25a8d",
        "license": "licenses/ProTracker-BSD-3-Clause.txt",
        "license_needles": ["BSD 3-Clause License", "Olav", "Redistributions of source code"],
    },
    {
        "label": "ProTracker Examples",
        "adf": "disks/protracker-examples.adf",
        "js": "js/disk-protracker-examples.js",
        "size": 901120,
        "sha256": "68cf67c05e6907dc10a3be20bacd73ba8e615cac173d2fb31bebfab770a5745f",
        "license": "licenses/ProTracker-Examples.txt",
        "license_needles": ["A500 Lab Demo", "GPL-2.0-or-later", "PUBLIC DOMAIN",
                            "Boris M. Lorenz", "Commercial use is strictly", "prohibited"],
    },
]
EXPECTED_AROS = {
    "main_sha256": "53093f6970720e5baf4b7dd0248a6fa35c04cc8a6c57bf6488226dff1f36f0d2",
    "ext_sha256": "3af08a1a99a5352e32916c3f3cc8276ccc0b4393b91f25b377889569b85dfd92",
    "size": 524288,
}
FORBIDDEN_SUFFIXES = {".rom", ".adf", ".adz", ".dms", ".hdf", ".ipf", ".scp"}
ALLOWED_DIRS = {".git", "node_modules"}
ALLOWED_IMAGES = {d["adf"] for d in EXPECTED_AMOS_DISKS} | {EXPECTED_HEXLAB["adf"]} | {d["adf"] for d in EXPECTED_EXTRA_DISKS}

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


def check_amos_disks() -> None:
    for exp in EXPECTED_AMOS_DISKS:
        adf = ROOT / exp["adf"]
        label = exp["label"]
        if not adf.is_file():
            fail(f"{exp['adf']} fehlt.")
            continue
        data = adf.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        ok = len(data) == exp["size"] and sha == exp["sha256"]
        print(f"ADF  {label:20s} {len(data):7d} Bytes  SHA-256 {sha}  {'OK' if ok else 'ABWEICHUNG'}")
        if not ok:
            fail(f"{exp['adf']} passt nicht zu THIRD-PARTY.md (Groesse/SHA-256).")

        text = read(ROOT / exp["js"])
        if not text:
            fail(f"{exp['js']} fehlt.")
            continue
        b64 = b64_block(text)
        decl_sha = re.search(r'sha256:\s*"([0-9a-f]{64})"', text)
        decl_size = re.search(r"\bsize:\s*(\d+)", text)
        decl_crc = re.search(r"crc32:\s*0x([0-9A-Fa-f]{8})", text)
        js_ok = False
        if b64 and decl_sha and decl_size:
            raw = base64.b64decode(b64)
            crc = zlib.crc32(raw) & 0xFFFFFFFF
            js_ok = (
                len(raw) == exp["size"]
                and hashlib.sha256(raw).hexdigest() == exp["sha256"]
                and decl_sha.group(1) == exp["sha256"]
                and int(decl_size.group(1)) == exp["size"]
                and (decl_crc is None or int(decl_crc.group(1), 16) == crc)
                and raw == data
            )
        print(f"JS   {exp['js']:38s} Base64 == {exp['adf']}  {'OK' if js_ok else 'ABWEICHUNG'}")
        if not js_ok:
            fail(f"{exp['js']} passt nicht zu {exp['adf']} (neu erzeugen: tools/build-amos-adf.py --from-adf).")

    lic = ROOT / "licenses" / "AMOS-MIT.txt"
    lic_ok = False
    if lic.is_file():
        t = lic.read_text(encoding="utf-8", errors="replace")
        lic_ok = all(s in t for s in ("MIT License", "Europress Software", "Francois Lionet"))
    print(f"Lizenz AMOS-MIT.txt  {'OK' if lic_ok else 'FEHLT/UNERWARTET'}")
    if not lic_ok:
        fail("licenses/AMOS-MIT.txt fehlt oder ist unerwartet (MIT-Lizenz von AMOS Professional 2.0).")


def check_hexlab_disk() -> None:
    adf = ROOT / EXPECTED_HEXLAB["adf"]
    if not adf.is_file():
        fail(f"{EXPECTED_HEXLAB['adf']} fehlt.")
        return
    data = adf.read_bytes()
    sha = hashlib.sha256(data).hexdigest()
    ok = len(data) == EXPECTED_HEXLAB["size"] and sha == EXPECTED_HEXLAB["sha256"]
    print(f"ADF  HexLab 1.0     {len(data):7d} Bytes  SHA-256 {sha}  {'OK' if ok else 'ABWEICHUNG'}")
    if not ok:
        fail("disks/hexlab.adf passt nicht zur erwarteten Groesse/SHA-256 (neu bauen: tools/build-hexlab-adf.py --build ...).")

    text = read(ROOT / EXPECTED_HEXLAB["js"])
    if text:
        b64 = b64_block(text)
        decl_sha = re.search(r'sha256:\s*"([0-9a-f]{64})"', text)
        decl_size = re.search(r"\bsize:\s*(\d+)", text)
        decl_crc = re.search(r"crc32:\s*0x([0-9A-Fa-f]{8})", text)
        js_ok = False
        if b64 and decl_sha and decl_size:
            raw = base64.b64decode(b64)
            crc = zlib.crc32(raw) & 0xFFFFFFFF
            js_ok = (
                len(raw) == EXPECTED_HEXLAB["size"]
                and hashlib.sha256(raw).hexdigest() == EXPECTED_HEXLAB["sha256"]
                and decl_sha.group(1) == EXPECTED_HEXLAB["sha256"]
                and int(decl_size.group(1)) == EXPECTED_HEXLAB["size"]
                and (decl_crc is None or int(decl_crc.group(1), 16) == crc)
                and raw == data
            )
        print(f"JS   disk-hexlab.js   Base64 == disks/hexlab.adf  {'OK' if js_ok else 'ABWEICHUNG'}")
        if not js_ok:
            fail("js/disk-hexlab.js passt nicht zu disks/hexlab.adf (neu erzeugen: tools/build-hexlab-adf.py --from-adf).")


def check_extra_disks() -> None:
    for exp in EXPECTED_EXTRA_DISKS:
        adf = ROOT / exp["adf"]
        label = exp["label"]
        if not adf.is_file():
            fail(f"{exp['adf']} fehlt.")
            continue
        data = adf.read_bytes()
        sha = hashlib.sha256(data).hexdigest()
        ok = len(data) == exp["size"] and sha == exp["sha256"]
        print(f"ADF  {label:20s} {len(data):7d} Bytes  SHA-256 {sha}  {'OK' if ok else 'ABWEICHUNG'}")
        if not ok:
            fail(f"{exp['adf']} passt nicht zu THIRD-PARTY.md (Groesse/SHA-256).")
        text = read(ROOT / exp["js"])
        if not text:
            fail(f"{exp['js']} fehlt.")
            continue
        b64 = b64_block(text)
        decl_sha = re.search(r'sha256:\s*"([0-9a-f]{64})"', text)
        decl_size = re.search(r"\bsize:\s*(\d+)", text)
        decl_crc = re.search(r"crc32:\s*0x([0-9A-Fa-f]{8})", text)
        js_ok = False
        if b64 and decl_sha and decl_size:
            raw = base64.b64decode(b64)
            crc = zlib.crc32(raw) & 0xFFFFFFFF
            js_ok = (
                len(raw) == exp["size"]
                and hashlib.sha256(raw).hexdigest() == exp["sha256"]
                and decl_sha.group(1) == exp["sha256"]
                and int(decl_size.group(1)) == exp["size"]
                and (decl_crc is None or int(decl_crc.group(1), 16) == crc)
                and raw == data
            )
        print(f"JS   {exp['js']:28s} Base64 == {exp['adf']}  {'OK' if js_ok else 'ABWEICHUNG'}")
        if not js_ok:
            fail(f"{exp['js']} passt nicht zu {exp['adf']} (neu erzeugen: tools/build-bundled-adf.py --from-adf).")
        lic = ROOT / exp["license"]
        lic_ok = False
        if lic.is_file():
            t = lic.read_text(encoding="utf-8", errors="replace")
            lic_ok = all(s in t for s in exp["license_needles"])
        print(f"Lizenz {exp['license']}  {'OK' if lic_ok else 'FEHLT/UNERWARTET'}")
        if not lic_ok:
            fail(f"{exp['license']} fehlt oder ist unerwartet (Lizenz/Hinweis zu {label}).")


def check_aros_roms() -> None:
    text = read(ROOT / "js" / "rom-aros.js")
    if not text:
        return
    # Haupt-ROM: erster base64-Block; Extended-ROM: Block nach "ext:"
    ext_pos = text.find("ext:")
    main_part = text[:ext_pos] if ext_pos > 0 else text
    ext_part = text[ext_pos:] if ext_pos > 0 else ""
    b_main = b64_block(main_part)
    b_ext = b64_block(ext_part)
    ok = False
    if b_main and b_ext:
        main = base64.b64decode(b_main)
        ext = base64.b64decode(b_ext)
        sha_m = hashlib.sha256(main).hexdigest()
        sha_e = hashlib.sha256(ext).hexdigest()
        ok = (
            len(main) == EXPECTED_AROS["size"] and len(ext) == EXPECTED_AROS["size"]
            and sha_m == EXPECTED_AROS["main_sha256"] and sha_e == EXPECTED_AROS["ext_sha256"]
            and sha_m in text and sha_e in text
        )
        print(f"ROM  AROS 20261229   {len(main)} + {len(ext)} Bytes  SHA-256 {sha_m[:12]}.../{sha_e[:12]}...  {'OK' if ok else 'ABWEICHUNG'}")
    if not ok:
        fail("js/rom-aros.js passt nicht zu den erwarteten AROS-ROMs (tools/embed-aros.py, THIRD-PARTY.md).")
    lic = ROOT / "licenses" / "AROS-APL-1.1.txt"
    lic_ok = lic.is_file() and "AROS PUBLIC LICENSE" in lic.read_text(encoding="utf-8", errors="replace")
    if not lic_ok:
        fail("licenses/AROS-APL-1.1.txt fehlt oder ist unerwartet.")
    ack = ROOT / "licenses" / "AROS-ACKNOWLEDGEMENTS.txt"
    if not ack.is_file():
        fail("licenses/AROS-ACKNOWLEDGEMENTS.txt fehlt.")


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
        print("Images  keine .rom/.adf/.adz/.dms/.hdf/.ipf/.scp-Dateien (ausser den mitgelieferten AMOS-, HexLab-, Eddy-, Uedit-, ProTracker- und ProTracker-Examples-ADFs)  OK")


def main() -> int:
    check_rom()
    check_sounds()
    check_amos_disks()
    check_hexlab_disk()
    check_extra_disks()
    check_aros_roms()
    check_forbidden_files()
    if errors:
        print(f"\n{len(errors)} Problem(e) gefunden.", file=sys.stderr)
        return 2
    print("\nAlle Pruefungen bestanden.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
