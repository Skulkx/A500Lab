#!/usr/bin/env python3
# A500 Lab - AMOS Professional 2.0 als startbare ADF bauen und einbetten
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
"""Baut aus dem AMOS-Professional-2.0-Repository eine startbare ADF und
erzeugt daraus js/disk-amospro.js (Base64, Herkunft, SHA-256).

AMOS Professional 2.0 steht seit 26.04.2020 unter der MIT-Lizenz
(Copyright (c) 1992 Europress Software, Copyright (c) 2020 Francois Lionet):
  https://github.com/AOZ-Studio/AMOS-Professional-Official
Der Lizenztext wird als licenses/AMOS-MIT.txt uebernommen.

Die ADF ist eine OFS-Diskette (880 KiB) mit Standard-Bootblock und einer
S/startup-sequence, die zuerst DF0:SetMap (deutsche Tastaturbelegung) und
dann DF0:AMOSPro startet. Enthalten sind der AMOS-Editor samt
Systembibliotheken (APSystem), Konfigurationen und einige Accessories;
Tutorial, Beispiele, Hilfedateien und Productivity-Disketten passen nicht
auf eine Diskette und bleiben aussen vor.

Eigene Zusatzdateien (GPL-2.0-or-later, siehe tools/keymap/): SetMap
(tools/keymap/SetMap, gebaut aus SetMap.s) und devs/keymaps/d (mit
tools/keymap/gen_keymap.py erzeugte deutsche KeyMap). Die startup-sequence
benutzt bewusst nur LF-Zeilenenden: das originale Kickstart 1.3 nimmt ein
CR als Teil des Kommandos und meldet sonst "Unknown command".

Aufruf (aus dem Projektverzeichnis):
    python tools/build-amos-adf.py --src <Repo-Ordner oder ZIP>
        baut disks/amospro-2.0.adf und schreibt js/disk-amospro.js neu.
        Braucht das Paket "amitools" (pip install amitools).
    python tools/build-amos-adf.py --from-adf
        schreibt nur js/disk-amospro.js aus der vorhandenen ADF neu
        (braucht kein amitools).

Das Repo-Verzeichnis muss AMOS/AMOSPro, AMOS/APSystem, ... und LICENSE
enthalten (Wurzel des GitHub-Repositories).
"""
from __future__ import annotations

import argparse
import base64
import datetime as _dt
import hashlib
import shutil
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_ADF = ROOT / "disks" / "amospro-2.0.adf"
DEFAULT_JS = ROOT / "js" / "disk-amospro.js"
LICENSE_OUT = ROOT / "licenses" / "AMOS-MIT.txt"

UPSTREAM = "https://github.com/AOZ-Studio/AMOS-Professional-Official"
UPSTREAM_COMMIT = "533b4b1f5acd604814513f78e02c7b4796cb0531"
DISK_NAME = "AMOS Professional 2.0.adf"
DISK_TITLE = "AMOS Professional 2.0"
DISK_FS_NAME = "AMOSPro"
ADF_SIZE = 901120
KEYMAP_DIR = ROOT / "tools" / "keymap"
SETMAP_BIN = KEYMAP_DIR / "SetMap"
# Nur LF! Kickstart 1.3 (originales ROM) behandelt CR als Zeichen des Kommandos.
STARTUP_SEQUENCE = b"DF0:SetMap\nDF0:AMOSPro\n"

# Dateien aus dem AMOS/-Verzeichnis des Upstream-Repositories
TOP_FILES = [
    "AMOSPro", "Editor_Config.AMOS", "Interpreter_Config",
    "AMOSPro_Interpreter_Config", "AMOSPro_Compiler_Config",
]
TOP_DIRS = ["APSystem"]
ACCESSORIES = [
    "AMAL_Editor.AMOS",
    "Object_Editor.AMOS",
    "Sample_Bank_Maker.AMOS",
    "Resource_Bank_Maker.AMOS",
    "Font8x8_Editor.AMOS",
    "IFF_Compactor.AMOS",
    "Menu_Editor.AMOS",
]


def die(msg: str) -> "NoReturn":  # type: ignore[name-defined]
    print(f"FEHLER: {msg}", file=sys.stderr)
    raise SystemExit(2)


def find_src_root(src: Path) -> Path:
    """Liefert das Verzeichnis mit AMOS/ und LICENSE."""
    if src.is_file() and src.suffix.lower() == ".zip":
        tmp = Path(tempfile.mkdtemp(prefix="amos-src-"))
        with zipfile.ZipFile(src) as z:
            z.extractall(tmp)
        src = tmp
    if (src / "AMOS" / "AMOSPro").is_file() and (src / "LICENSE").is_file():
        return src
    # GitHub-ZIP-Archiv: genau ein Unterordner
    if src.is_dir():
        for child in src.iterdir():
            if child.is_dir() and (child / "AMOS" / "AMOSPro").is_file() and (child / "LICENSE").is_file():
                return child
    die("Quellordner unbrauchbar: erwartet AMOS/AMOSPro und LICENSE (Repo-Wurzel oder GitHub-ZIP).")
    raise AssertionError


def stage_tree(src_root: Path, stage: Path) -> None:
    amos = src_root / "AMOS"
    for name in TOP_FILES:
        f = amos / name
        if not f.is_file():
            die(f"Quelldatei fehlt: {f}")
        shutil.copy2(f, stage / name)
    for d in TOP_DIRS:
        s = amos / d
        if not s.is_dir():
            die(f"Quellordner fehlt: {s}")
        shutil.copytree(s, stage / d)
    acc = stage / "Accessories"
    acc.mkdir()
    for name in ACCESSORIES:
        f = amos / "Accessories" / name
        if not f.is_file():
            die(f"Accessoire fehlt: {f}")
        shutil.copy2(f, acc / name)
    (stage / "libs").mkdir()
    shutil.copy2(amos / "APSystem" / "AMOS.library", stage / "libs" / "amos.library")
    (stage / "S").mkdir()
    shutil.copy2(amos / "AMOSPro_Interpreter_Config", stage / "S" / "AMOSPro_Interpreter_Config")
    (stage / "S" / "startup-sequence").write_bytes(STARTUP_SEQUENCE)
    # Eigene Zusatzdateien: deutsche KeyMap und SetMap-Hilfsprogramm.
    import importlib.util
    spec = importlib.util.spec_from_file_location("gen_keymap", KEYMAP_DIR / "gen_keymap.py")
    gen_keymap = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen_keymap)
    if not SETMAP_BIN.is_file():
        die(f"SetMap-Binary fehlt: {SETMAP_BIN} (bauen mit vasm aus tools/keymap/SetMap.s).")
    (stage / "devs" / "keymaps").mkdir(parents=True)
    (stage / "devs" / "keymaps" / "d").write_bytes(gen_keymap.build_hunk())
    shutil.copy2(SETMAP_BIN, stage / "SetMap")


def check_license(src_root: Path) -> bytes:
    lic = (src_root / "LICENSE").read_bytes().replace(b"\r\n", b"\n")
    text = lic.decode("utf-8", errors="replace")
    for needle in ("MIT License", "Europress Software", "Francois Lionet"):
        if needle not in text:
            die(f"Upstream-LICENSE unerwartet (fehlt: {needle!r}).")
    return lic


def build_adf(src_root: Path, adf_path: Path) -> None:
    try:
        import amitools  # noqa: F401
    except Exception:
        die("Das Python-Paket 'amitools' wird zum Bauen der ADF gebraucht (pip install amitools). "
            "Alternativ mit --from-adf nur js/disk-amospro.js aus der vorhandenen ADF erzeugen.")
    lic = check_license(src_root)
    LICENSE_OUT.parent.mkdir(parents=True, exist_ok=True)
    LICENSE_OUT.write_bytes(lic)

    stage = Path(tempfile.mkdtemp(prefix="amos-stage-"))
    try:
        stage_tree(src_root, stage)
        adf_path.parent.mkdir(parents=True, exist_ok=True)
        if adf_path.exists():
            adf_path.unlink()
        cmd = [sys.executable, "-m", "amitools.tools.xdftool", "-f", str(adf_path),
               "create", "+", "format", DISK_FS_NAME, "ofs", "+", "pack", str(stage), "+", "boot", "install",
               "+", "protect", "S/startup-sequence", "0x40"]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            die("xdftool fehlgeschlagen:\n" + res.stdout[-1500:] + res.stderr[-1500:])
        if not adf_path.is_file() or adf_path.stat().st_size != ADF_SIZE:
            die("Die erzeugte ADF hat nicht 901.120 Bytes.")
        # Inhalt pruefen
        res2 = subprocess.run([sys.executable, "-m", "amitools.tools.xdftool", "-r", str(adf_path), "list"],
                              capture_output=True, text=True)
        listing = res2.stdout
        for needle in ("AMOSPro", "APSystem", "AMOSPro_Editor", "AMOSPro.Lib", "S", "startup-sequence",
                       "amos.library", "Editor_Config.AMOS", "AMAL_Editor.AMOS", "SetMap", "keymaps"):
            if needle not in listing:
                die(f"ADF-Inhalt unvollstaendig (fehlt: {needle}).")
        used = "?"
        for line in listing.splitlines():
            if line.startswith("data:"):
                used = line.strip()
        print(f"ADF gebaut: {adf_path}  ({adf_path.stat().st_size} Bytes, OFS, {used})")
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def js_b64(data: bytes) -> str:
    b64 = base64.b64encode(data).decode("ascii")
    chunks = [b64[i : i + 120] for i in range(0, len(b64), 120)]
    return " +\n\t\t".join('"' + c + '"' for c in chunks)


def write_js(adf_path: Path, js_path: Path) -> None:
    if not adf_path.is_file():
        die(f"ADF nicht gefunden: {adf_path}")
    data = adf_path.read_bytes()
    if len(data) != ADF_SIZE:
        die(f"ADF hat {len(data)} Bytes statt {ADF_SIZE}.")
    digest = hashlib.sha256(data).hexdigest()
    today = _dt.date.today().isoformat()
    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettete AMOS-Professional-2.0-Diskette
|
| Automatisch erzeugt von tools/build-amos-adf.py - NICHT von Hand bearbeiten.
|
| {DISK_TITLE} - Copyright (c) 1992 Europress Software,
| Copyright (c) 2020 Francois Lionet. MIT-Lizenz (siehe licenses/AMOS-MIT.txt).
| Quelle: {UPSTREAM}
| Commit:  {UPSTREAM_COMMIT}
|
| Die Diskette enthaelt den AMOS-Editor (AMOSPro/APSystem), Konfigurationen,
| den Compiler-Kern und einige Accessories; gebaut aus dem AMOS/-Verzeichnis
| des Upstream-Repositories (OFS, 880 KiB, Standard-Bootblock).
| Eigene Zusatzdateien (GPL-2.0-or-later, tools/keymap/): SetMap und
| devs/keymaps/d (deutsche Tastaturbelegung); S/startup-sequence:
| "DF0:SetMap" + "DF0:AMOSPro" mit LF-Zeilenenden (Kickstart-1.3-kompatibel).
|
| Quelle:   disks/amospro-2.0.adf
| Groesse:  {len(data)} Bytes
| SHA-256:  {digest}
| Erzeugt:  {today}
--------------------------------------------------------------------------*/

var AMOS_PRO_DISK = {{
\tname: "{DISK_NAME}",
\ttitle: "{DISK_TITLE}",
\tversion: "2.0",
\tlicense: "MIT",
\tcopyright: "Copyright (c) 1992 Europress Software; Copyright (c) 2020 Francois Lionet",
\tsource: "{UPSTREAM}",
\tcommit: "{UPSTREAM_COMMIT}",
\tlicenseFile: "licenses/AMOS-MIT.txt",
\tsize: {len(data)},
\tsha256: "{digest}",
\tbase64:
\t\t{js_b64(data)}
}};
"""
    js_path.parent.mkdir(parents=True, exist_ok=True)
    js_path.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))
    print(f"JS geschrieben: {js_path} ({len(out_js)} Bytes, SHA-256 der ADF {digest})")


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Baut die AMOS-Professional-2.0-ADF und/oder erzeugt js/disk-amospro.js."
    )
    ap.add_argument("--src", type=Path, help="AOZ-Studio-Repo (Ordner oder ZIP)")
    ap.add_argument("--adf", type=Path, default=DEFAULT_ADF, help="Ziel-ADF (Standard: disks/amospro-2.0.adf)")
    ap.add_argument("--js", type=Path, default=DEFAULT_JS, help="Ziel-JS (Standard: js/disk-amospro.js)")
    ap.add_argument("--from-adf", action="store_true", help="nur js/disk-amospro.js aus vorhandener ADF schreiben")
    args = ap.parse_args()

    if args.from_adf:
        adf = args.adf
        if not adf.is_file() and DEFAULT_ADF.is_file():
            adf = DEFAULT_ADF
        write_js(adf, args.js)
        return 0
    if not args.src:
        die("--src <Repo-Ordner oder ZIP> angeben (oder --from-adf nutzen).")
    src_root = find_src_root(args.src)
    build_adf(src_root, args.adf)
    write_js(args.adf, args.js)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
