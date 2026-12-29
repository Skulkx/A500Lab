#!/usr/bin/env python3
# A500 Lab - AMOS Professional 2.0 und Zusatzdisketten als startbare ADFs bauen
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
"""Baut aus dem AMOS-Professional-2.0-Repository die AMOS-Disketten und
erzeugt daraus die eingebetteten JS-Dateien (Base64, Herkunft, SHA-256).

AMOS Professional 2.0 steht seit 26.04.2020 unter der MIT-Lizenz
(Copyright (c) 1992 Europress Software, Copyright (c) 2020 Francois Lionet):
  https://github.com/AOZ-Studio/AMOS-Professional-Official
Der Lizenztext wird als licenses/AMOS-MIT.txt uebernommen.

Gebaut werden die Systemdiskette (Volume AMOSPro, startbar) und die
Zusatzdisketten, nach denen AMOS Professional bei Bedarf fragt:

  accessories    AMOSPro_Accessories   Accessoires, AMOSPro-Hilfe, System-IFFs
  tutorial       AMOSPro_Tutorial      Tutorial-Dateien, ReTokenise
  examples       AMOSPro_Examples      Beispiele, Grafiken, Samples, Musik
  productivity1  AMOSPro_Productivity1 Equates, Fileo'fax, Quatro, SuperBlockout ...
  productivity2  AMOSPro_Productivity2 Procedures, Wonderland, Font-/IFF-Editor
  compiler       AMOSPro_Compiler      Compiler_Shell.AMOS, Tiny_Shell.AMOS ...

Die Systemdiskette ist eine OFS-Diskette (880 KiB) mit Standard-Bootblock
und einer S/startup-sequence, die zuerst DF0:SetMap (deutsche
Tastaturbelegung) und dann DF0:AMOSPro startet. Enthalten sind der
AMOS-Editor samt Systembibliotheken (APSystem), Konfigurationen und die
bisherigen sieben Accessoires im Ordner Accessories (wie in der bisherigen
Fassung).

Damit AMOSPro_Accessories: & Co. die Volumes ueber die eingelegten Disketten
aufloesen und AMOS genau dann nach der passenden Zusatzdiskette fragt, wenn
sie gebraucht wird, ist im AMOSPro-Launcher (AMOSPro, MIT-Lizenz) nur der
Name des Auto-Assigns fuer den Accessories-Ordner gepatcht: statt
"AMOSPro_Accessories:" wird ein harmloser Name "AMOSPro_AccessoryXX:"
auf denselben Ordner gelegt. Alles andere (Volume-Label AMOSPro, die sieben
Accessoires, AMOSPro_System-Assign auf das Wurzelverzeichnis) bleibt wie in
der bisherigen, laufenden Fassung.

Eigene Zusatzdateien (GPL-2.0-or-later, siehe tools/keymap/): SetMap
(tools/keymap/SetMap, gebaut aus SetMap.s) und devs/keymaps/d (mit
tools/keymap/gen_keymap.py erzeugte deutsche KeyMap). Die startup-sequence
benutzt bewusst nur LF-Zeilenenden: das originale Kickstart 1.3 nimmt ein
CR als Teil des Kommandos und meldet sonst "Unknown command".

Aufruf (aus dem Projektverzeichnis):
    python tools/build-amos-adf.py --src <Repo-Ordner oder ZIP>
        baut alle AMOS-ADFs und schreibt alle js/disk-amospro*.js neu.
        Braucht das Paket "amitools" (pip install amitools).
    python tools/build-amos-adf.py --src <Repo> --disk accessories
        baut nur eine bestimmte Diskette (system, accessories, tutorial,
        examples, productivity1, productivity2, compiler).
    python tools/build-amos-adf.py --from-adf
        schreibt nur die JS-Dateien aus den vorhandenen ADFs neu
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
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LICENSE_OUT = ROOT / "licenses" / "AMOS-MIT.txt"

UPSTREAM = "https://github.com/AOZ-Studio/AMOS-Professional-Official"
UPSTREAM_COMMIT = "533b4b1f5acd604814513f78e02c7b4796cb0531"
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
# Minimaler Patch im AMOSPro-Launcher: verhindert, dass der Auto-Assign
# AMOSPro_Accessories: auf DF0:Accessories zeigt und die Zusatzdiskette
# ueberdeckt. Beide Namen sind exakt 20 Bytes lang (gleiche Datenlage).
LAUNCHER_ASSIGN_OLD = b"AMOSPro_Accessories:"
LAUNCHER_ASSIGN_NEW = b"AMOSPro_AccessoryXX:"

DISK_ORDER = [
    "system", "accessories", "tutorial", "examples",
    "productivity1", "productivity2", "compiler",
]

DISK_SPECS = {
    "system": {
        "adf": ROOT / "disks" / "amospro-2.0.adf",
        "js": ROOT / "js" / "disk-amospro.js",
        "global": "AMOS_PRO_DISK",
        "name": "AMOS Professional 2.0.adf",
        "title": "AMOS Professional 2.0",
        "version": "2.0",
        "fs_name": "AMOSPro",
        "bootable": True,
        "description": (
            "Die startbare Systemdiskette enthaelt AMOSPro, APSystem mit Editor,\n"
            "Bibliotheken und Compiler-Kern, Konfigurationen, die deutsche\n"
            "Tastaturbelegung (SetMap + devs/keymaps/d) und die sieben bisherigen\n"
            "Accessoires. Im AMOSPro-Launcher ist nur der Auto-Assign-Name fuer den\n"
            "Accessories-Ordner gepatcht (AMOSPro_AccessoryXX: statt\n"
            "AMOSPro_Accessories:), damit AMOSPro_Accessories: auf die\n"
            "Zubehoerdiskette aufgeloest wird."
        ),
        "check": (
            "AMOSPro", "APSystem", "AMOSPro_Editor", "AMOSPro.Lib", "S",
            "startup-sequence", "amos.library", "Editor_Config.AMOS",
            "SetMap", "keymaps", "Accessories", "AMAL_Editor.AMOS",
        ),
    },
    "accessories": {
        "adf": ROOT / "disks" / "amospro-accessories.adf",
        "js": ROOT / "js" / "disk-amospro-accessories.js",
        "global": "AMOS_PRO_ACCESSORIES_DISK",
        "name": "AMOS Professional - Accessories.adf",
        "title": "AMOS Professional 2.0 - Accessories",
        "version": "2.0",
        "fs_name": "AMOSPro_Accessories",
        "bootable": False,
        "description": (
            "Die Zubehoerdiskette (Volume AMOSPro_Accessories) enthaelt alle\n"
            "Accessoires (Disc Manager, Object Editor, Sample-/Resource-Bank-Maker,\n"
            "AMAL-Editor, Font-/IFF- und Menu-Editor), die AMOSPro-Hilfe samt\n"
            "LatestNews-Dateien und die System-IFFs."
        ),
        "check": (
            "AMOSPro_Help", "AMOSPro_Help.Txt", "AMOSPro_Help.Map",
            "LatestNews_200.Txt", "Disc_Manager.AMOS", "Object_Editor.AMOS",
            "Sample_Bank_Maker.AMOS", "Resource_Bank_Maker.AMOS",
            "AMAL_Editor.AMOS", "System_Iffs", "AMOSPro.Iff",
        ),
    },
    "tutorial": {
        "adf": ROOT / "disks" / "amospro-tutorial.adf",
        "js": ROOT / "js" / "disk-amospro-tutorial.js",
        "global": "AMOS_PRO_TUTORIAL_DISK",
        "name": "AMOS Professional - Tutorial.adf",
        "title": "AMOS Professional 2.0 - Tutorial",
        "version": "2.0",
        "fs_name": "AMOSPro_Tutorial",
        "bootable": False,
        "description": (
            "Die Tutorial-Diskette (Volume AMOSPro_Tutorial) enthaelt die\n"
            "Tutorial-Dateien, Extra-Konfigurationen und ReTokenise.AMOS."
        ),
        "check": ("Tutorials", "ReTokenise.AMOS", "Extra_Configs"),
    },
    "examples": {
        "adf": ROOT / "disks" / "amospro-examples.adf",
        "js": ROOT / "js" / "disk-amospro-examples.js",
        "global": "AMOS_PRO_EXAMPLES_DISK",
        "name": "AMOS Professional - Examples.adf",
        "title": "AMOS Professional 2.0 - Examples",
        "version": "2.0",
        "fs_name": "AMOSPro_Examples",
        "bootable": False,
        "description": (
            "Die Examples-Diskette (Volume AMOSPro_Examples) enthaelt die\n"
            "Beispielprogramme samt Grafiken, Objects, Samples und Musik."
        ),
        "check": ("Examples", "Help_1.AMOS"),
    },
    "productivity1": {
        "adf": ROOT / "disks" / "amospro-productivity1.adf",
        "js": ROOT / "js" / "disk-amospro-productivity1.js",
        "global": "AMOS_PRO_PRODUCTIVITY1_DISK",
        "name": "AMOS Professional - Productivity 1.adf",
        "title": "AMOS Professional 2.0 - Productivity 1",
        "version": "2.0",
        "fs_name": "AMOSPro_Productivity1",
        "bootable": False,
        "description": (
            "Die Productivity-1-Diskette (Volume AMOSPro_Productivity1) enthaelt\n"
            "Equates und die Programme Fileo'fax, Quatro, SuperBlockout,\n"
            "Menu_Editor und Planet Zybex."
        ),
        "check": ("Equates", "Quatro.AMOS", "SuperBlockout.AMOS", "Menu_Editor.AMOS"),
    },
    "productivity2": {
        "adf": ROOT / "disks" / "amospro-productivity2.adf",
        "js": ROOT / "js" / "disk-amospro-productivity2.js",
        "global": "AMOS_PRO_PRODUCTIVITY2_DISK",
        "name": "AMOS Professional - Productivity 2.adf",
        "title": "AMOS Professional 2.0 - Productivity 2",
        "version": "2.0",
        "fs_name": "AMOSPro_Productivity2",
        "bootable": False,
        "description": (
            "Die Productivity-2-Diskette (Volume AMOSPro_Productivity2) enthaelt\n"
            "Procedures, Wonderland, Font8x8_Editor und IFF_Compactor."
        ),
        "check": ("Procedures", "Font8x8_Editor.AMOS", "IFF_Compactor.AMOS"),
    },
    "compiler": {
        "adf": ROOT / "disks" / "amospro-compiler.adf",
        "js": ROOT / "js" / "disk-amospro-compiler.js",
        "global": "AMOS_PRO_COMPILER_DISK",
        "name": "AMOS Professional - Compiler.adf",
        "title": "AMOS Professional 2.0 - Compiler",
        "version": "2.0",
        "fs_name": "AMOSPro_Compiler",
        "bootable": False,
        "description": (
            "Die Compiler-Diskette (Volume AMOSPro_Compiler) enthaelt\n"
            "Compiler_Shell.AMOS, Tiny_Shell.AMOS, Compiler_Shell (Binary) sowie\n"
            "die Compiler-Hilfedateien. Der Compiler-Kern (APCmp) liegt auf der\n"
            "Systemdiskette."
        ),
        "check": ("Compiler_Shell.AMOS", "Tiny_Shell.AMOS", "Compiler_Shell"),
    },
}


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


def _copy_contents(src: Path, stage: Path) -> None:
    if not src.is_dir():
        die(f"Quellordner fehlt: {src}")
    for child in src.iterdir():
        if child.name == ".DS_Store":
            continue
        dst = stage / child.name
        if child.is_dir():
            shutil.copytree(child, dst, dirs_exist_ok=True)
        else:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(child, dst)


def stage_tree(disk: str, src_root: Path, stage: Path) -> None:
    amos = src_root / "AMOS"
    if disk == "system":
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
        # Bisherige sieben Accessoires wie in der laufenden Fassung behalten.
        acc = stage / "Accessories"
        acc.mkdir()
        for name in ACCESSORIES:
            f = amos / "Accessories" / name
            if not f.is_file():
                die(f"Accessoire fehlt: {f}")
            shutil.copy2(f, acc / name)
        # Minimaler Launcher-Patch gegen das Ueberdecken der Zusatzdiskette.
        launcher = stage / "AMOSPro"
        data = launcher.read_bytes()
        if data.count(LAUNCHER_ASSIGN_OLD) != 1:
            die("AMOSPro-Launcher unerwartet: Auto-Assign-String nicht eindeutig gefunden.")
        launcher.write_bytes(data.replace(LAUNCHER_ASSIGN_OLD, LAUNCHER_ASSIGN_NEW))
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
        return

    if disk == "accessories":
        acc = amos / "Accessories"
        if not acc.is_dir():
            die(f"Quellordner fehlt: {acc}")
        for f in sorted(acc.iterdir()):
            if f.is_file() and f.suffix.lower() == ".amos":
                shutil.copy2(f, stage / f.name)
        helpdir = acc / "AMOSPro_Help"
        if not helpdir.is_dir():
            die(f"Quellordner fehlt: {helpdir}")
        (stage / "AMOSPro_Help").mkdir()
        for f in sorted(helpdir.iterdir()):
            if f.is_file() and not f.name.startswith("Compiler_Help."):
                shutil.copy2(f, stage / "AMOSPro_Help" / f.name)
        shutil.copytree(acc / "System_Iffs", stage / "System_Iffs")
        return

    if disk in ("tutorial", "examples", "productivity1", "productivity2"):
        src_dir = {
            "tutorial": "Tutorial",
            "examples": "Examples",
            "productivity1": "Productivity1",
            "productivity2": "Productivity2",
        }[disk]
        _copy_contents(amos / src_dir, stage)
        return

    if disk == "compiler":
        comp = amos / "Compiler"
        if not comp.is_dir():
            die(f"Quellordner fehlt: {comp}")
        for f in sorted(comp.glob("*.AMOS")):
            shutil.copy2(f, stage / f.name)
        for name in ("Compiler_Shell", "Compiler_Shell.info"):
            f = amos / name
            if not f.is_file():
                die(f"Quelldatei fehlt: {f}")
            shutil.copy2(f, stage / name)
        # Die Compiler-Hilfe passt nicht mehr auf die Accessoires-Diskette.
        helpdir = amos / "Accessories" / "AMOSPro_Help"
        (stage / "AMOSPro_Help").mkdir()
        for name in ("Compiler_Help.Map", "Compiler_Help.Txt"):
            f = helpdir / name
            if not f.is_file():
                die(f"Quelldatei fehlt: {f}")
            shutil.copy2(f, stage / "AMOSPro_Help" / name)
        return

    die(f"Unbekannte Diskette: {disk}")


def check_license(src_root: Path) -> bytes:
    lic = (src_root / "LICENSE").read_bytes().replace(b"\r\n", b"\n")
    text = lic.decode("utf-8", errors="replace")
    for needle in ("MIT License", "Europress Software", "Francois Lionet"):
        if needle not in text:
            die(f"Upstream-LICENSE unerwartet (fehlt: {needle!r}).")
    return lic


def build_adf(disk: str, src_root: Path, adf_path: Path) -> None:
    spec = DISK_SPECS[disk]
    try:
        import amitools  # noqa: F401
    except Exception:
        die("Das Python-Paket 'amitools' wird zum Bauen der ADF gebraucht (pip install amitools). "
            "Alternativ mit --from-adf nur die JS-Dateien aus den vorhandenen ADFs erzeugen.")
    lic = check_license(src_root)
    LICENSE_OUT.parent.mkdir(parents=True, exist_ok=True)
    LICENSE_OUT.write_bytes(lic)

    stage = Path(tempfile.mkdtemp(prefix=f"amos-{disk}-stage-"))
    try:
        stage_tree(disk, src_root, stage)
        adf_path.parent.mkdir(parents=True, exist_ok=True)
        if adf_path.exists():
            adf_path.unlink()
        cmd = [sys.executable, "-m", "amitools.tools.xdftool", "-f", str(adf_path),
               "create", "+", "format", spec["fs_name"], "ofs", "+", "pack", str(stage)]
        if spec.get("bootable"):
            cmd += ["+", "protect", "S/startup-sequence", "0x40", "+", "boot", "install"]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            die(f"xdftool fehlgeschlagen ({disk}):\n" + res.stdout[-1500:] + res.stderr[-1500:])
        if not adf_path.is_file() or adf_path.stat().st_size != ADF_SIZE:
            die(f"Die erzeugte ADF ({disk}) hat nicht 901.120 Bytes.")
        # Inhalt pruefen
        res2 = subprocess.run([sys.executable, "-m", "amitools.tools.xdftool", "-r", str(adf_path), "list"],
                              capture_output=True, text=True)
        listing = res2.stdout
        for needle in spec["check"]:
            if needle not in listing:
                die(f"ADF-Inhalt unvollstaendig ({disk}, fehlt: {needle}).")
        for needle in spec.get("forbidden", ()):
            if needle in listing:
                die(f"ADF-Inhalt unerwartet ({disk}, enthaelt: {needle}).")
        if spec["fs_name"] not in listing.splitlines()[0]:
            die(f"ADF-Volume falsch ({disk}): {listing.splitlines()[0] if listing else '?'}")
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


def write_js(disk: str, adf_path: Path, js_path: Path) -> None:
    spec = DISK_SPECS[disk]
    if not adf_path.is_file():
        die(f"ADF nicht gefunden: {adf_path}")
    data = adf_path.read_bytes()
    if len(data) != ADF_SIZE:
        die(f"ADF hat {len(data)} Bytes statt {ADF_SIZE}.")
    digest = hashlib.sha256(data).hexdigest()
    crc = zlib.crc32(data) & 0xFFFFFFFF
    today = _dt.date.today().isoformat()
    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettete {spec["title"]}-Diskette
|
| Automatisch erzeugt von tools/build-amos-adf.py - NICHT von Hand bearbeiten.
|
| {spec["title"]} - Copyright (c) 1992 Europress Software,
| Copyright (c) 2020 Francois Lionet. MIT-Lizenz (siehe licenses/AMOS-MIT.txt).
| Quelle: {UPSTREAM}
| Commit:  {UPSTREAM_COMMIT}
|
| {spec["description"]}
|
| Quelle:   {adf_path.relative_to(ROOT).as_posix() if adf_path.is_relative_to(ROOT) else adf_path.name}
| Groesse:  {len(data)} Bytes
| SHA-256:  {digest}
| CRC32:    {crc:08X}
| Erzeugt:  {today}
--------------------------------------------------------------------------*/

var {spec["global"]} = {{
\tname: "{spec["name"]}",
\ttitle: "{spec["title"]}",
\tversion: "{spec["version"]}",
\tlicense: "MIT",
\tcopyright: "Copyright (c) 1992 Europress Software; Copyright (c) 2020 Francois Lionet",
\tsource: "{UPSTREAM}",
\tcommit: "{UPSTREAM_COMMIT}",
\tvolume: "{spec["fs_name"]}",
\tlicenseFile: "licenses/AMOS-MIT.txt",
\tsize: {len(data)},
\tsha256: "{digest}",
\tcrc32: 0x{crc:08X},
\tbase64:
\t\t{js_b64(data)}
}};
"""
    js_path.parent.mkdir(parents=True, exist_ok=True)
    js_path.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))
    print(f"JS geschrieben: {js_path} ({len(out_js)} Bytes, SHA-256 der ADF {digest})")


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Baut die AMOS-Professional-2.0-Disketten und/oder erzeugt die JS-Einbettungen."
    )
    ap.add_argument("--src", type=Path, help="AOZ-Studio-Repo (Ordner oder ZIP)")
    ap.add_argument("--disk", choices=["all"] + DISK_ORDER, default="all",
                    help="einzelne Diskette bauen (Standard: all)")
    ap.add_argument("--adf", type=Path, help="abweichender ADF-Pfad (nur bei einer einzelnen Diskette)")
    ap.add_argument("--js", type=Path, help="abweichender JS-Pfad (nur bei einer einzelnen Diskette)")
    ap.add_argument("--from-adf", action="store_true", help="nur JS aus vorhandenen ADFs schreiben")
    args = ap.parse_args()

    selected = DISK_ORDER if args.disk == "all" else [args.disk]
    if (args.adf or args.js) and len(selected) != 1:
        die("--adf/--js gehen nur zusammen mit einer einzelnen --disk.")
    if args.from_adf:
        for disk in selected:
            spec = DISK_SPECS[disk]
            adf = args.adf or spec["adf"]
            js = args.js or spec["js"]
            if not adf.is_file():
                if args.adf:
                    die(f"ADF nicht gefunden: {adf}")
                print(f"uebersprungen (ADF fehlt): {adf}", file=sys.stderr)
                continue
            write_js(disk, adf, js)
        return 0
    if not args.src:
        die("--src <Repo-Ordner oder ZIP> angeben (oder --from-adf nutzen).")
    src_root = find_src_root(args.src)
    for disk in selected:
        spec = DISK_SPECS[disk]
        adf = args.adf or spec["adf"]
        js = args.js or spec["js"]
        build_adf(disk, src_root, adf)
        write_js(disk, adf, js)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
