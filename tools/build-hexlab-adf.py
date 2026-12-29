#!/usr/bin/env python3
# A500 Lab - HexLab als startbare ADF bauen und einbetten
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
"""Baut HexLab (Speicher-Snapshot-, Scan- und Muster-Editor) und erzeugt
disks/hexlab.adf sowie js/disk-hexlab.js (Base64, Herkunft, SHA-256).

HexLab ist eigene Software (GPL-2.0-or-later) und laeuft unter KickSlopStart,
Kickstart 1.3 und AROS. Die Diskette ist eine OFS-Diskette (880 KiB) mit
Standard-Bootblock; S/startup-sequence (nur LF) startet DF0:HexLab.

Aufruf (aus dem Projektverzeichnis):
    python tools/build-hexlab-adf.py --build --vbcc <vbcc> --ndk <NDK-Include>
        kompiliert tools/hexlab/*.c mit vc/vlink (Ziel +kick13, 68000) und
        baut disks/hexlab.adf und js/disk-hexlab.js.
    python tools/build-hexlab-adf.py --from-adf
        schreibt nur js/disk-hexlab.js aus der vorhandenen ADF neu
        (braucht weder Toolchain noch amitools).

Toolchain: vbcc mit m68k-kick13-Ziel (vc, vlink) und NDK-Include-Header.
Die ADF wird mit amitools (xdftool) gebaut (pip install amitools).
"""
from __future__ import annotations

import argparse
import base64
import datetime as _dt
import hashlib
import os
import shutil
import subprocess
import sys
import tempfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "tools" / "hexlab"
DEFAULT_ADF = ROOT / "disks" / "hexlab.adf"
DEFAULT_JS = ROOT / "js" / "disk-hexlab.js"
DISK_NAME = "HexLab.adf"
DISK_TITLE = "HexLab"
DISK_FS_NAME = "HLabDisk"
DISK_VERSION = "1.0"
ADF_SIZE = 901120
STARTUP_SEQUENCE = b"DF0:HexLab\n"

USER_HPAT = b"""# Eigene Muster fuer HexLab (Beispiele)
# Format: struct Name { feld: typ[N] [= festwert]; };
# Typen: u8, s8, u16, s16, u32, s32, char[N]; feste Werte bilden den Suchanker.
struct DemoName {
  text: char[8] = "HexLabDe";
  rest: char[8];
};
"""

README_DE = """HexLab 1.0 - Speicher-Snapshot- & Muster-Editor fuer den Amiga 500

Start: Die Diskette bootet HexLab und startet zugleich das Demo-Ziel
HexLabDemo (eigener Prozess). Bedienung: Maus oder Tastatur.

  F1 Hex     Speicheransicht (Hex/ASCII), Cursor mit Pfeilen oder I/J/K/L,
             ','/'.' blaettert, 'g' Gehe zu, '/' Suche, 'e' Byte patchen,
             'u' Undo, 'm' Marker, 'b' naechster Marker, 'd' Diff zur
             Scan-Baseline, 'v' Quelle (Live-RAM / geladene Datei),
             'w' Fenster ab Cursorseite als Scan-Bereich.
  F2 Scan    't' Bereich (Aufgabe/Fenster/Gesamt-RAM), 'w' Werttyp,
             'n' Erster Scan, 'f' Filter (c, u, >, <, =Wert, !=Wert),
             'r' Reset, 'S' Snapshot speichern, 'L' Snapshot laden,
             'i'/'k' und ','/'.' blaettern in der Trefferliste, Enter
             springt zum Treffer in die Hex-Ansicht.
  F3 Muster  'a' Muster am Cursor anwenden, 's' suchen, 'n'/'N' Treffer
             wechseln, Enter zeigt den Treffer in Hex, Esc schaltet die
             Hervorhebung aus, 'l' laedt DF0:patterns/user.hpat neu.
  F4 Aufgaben  Taskliste mit Speicherbloecken, Enter waehlt die Scan-Aufgabe,
             'r' aktualisiert, 'z' startet HexLabDemo erneut.
  F5 Hilfe   Kurzanleitung (i/k scrollt).

Schnelldurchlauf fuer HexLabDemo: F2, 'w' bis u32, 'n' + Enter (unbekannter
Wert), Demo einige Zeit laufen lassen, 'f' + '<' (kleiner als vorher)
mehrfach wiederholen, Enter springt zur Trefferadresse. In F3 findet 's' mit
dem Muster DemoWerte die Struktur des Demo-Ziels und zeigt die Felder.

Snapshots: DF0:Snapshots/<Name>.snap (Basisadresse, Laenge, 128 KiB max.).
Grenzen: Baseline/Snapshot 128 KiB, Gesamt-RAM-Suche 16384 Kandidaten, nur
RAM (kein I/O, kein ROM). Schreiben nur in RAM, Undo mit 'u'.

HexLab ist eigene Software unter GPL-2.0-or-later (siehe LICENSE).
"""


def die(msg: str) -> "NoReturn":  # type: ignore[name-defined]
    print(f"FEHLER: {msg}", file=sys.stderr)
    raise SystemExit(2)


def run(cmd: list[str], cwd: Path | None = None, env: dict | None = None) -> subprocess.CompletedProcess:
    res = subprocess.run(cmd, cwd=str(cwd) if cwd else None, env=env, capture_output=True, text=True)
    if res.returncode != 0:
        die("Befehl fehlgeschlagen:\n  " + " ".join(cmd) + "\n" + (res.stdout or "")[-2000:] + (res.stderr or "")[-2000:])
    return res


def build_binaries(vbcc: Path, ndk: Path, out_dir: Path) -> tuple[Path, Path]:
    bin_dir = vbcc / "bin"
    vc = bin_dir / ("vc.exe" if os.name == "nt" else "vc")
    vlink = bin_dir / ("vlink.exe" if os.name == "nt" else "vlink")
    for exe in (vc, vlink):
        if not exe.is_file():
            die(f"Toolchain unvollstaendig: {exe} fehlt (--vbcc <vbcc-Verzeichnis> angeben).")
    env = dict(os.environ)
    env["VBCC"] = str(vbcc)
    env["PATH"] = str(bin_dir) + os.pathsep + env.get("PATH", "")

    def vc_run(*args: str) -> None:
        res = subprocess.run([str(vc), "+kick13", f"-I{ndk}", *args], cwd=str(SRC), env=env, capture_output=True, text=True)
        if res.returncode != 0 or not (out_dir / args[-1]).exists():
            die("vc fehlgeschlagen:\n" + (res.stdout or "")[-2500:] + (res.stderr or "")[-2500:])

    # HexLab: normales CLI-Programm mit vbcc-Startup (Kickstart-1.3-Target)
    vc_run("hexlab.c", "-o", str(out_dir / "HexLab"))
    # HexLabDemo: freistehendes Programm ohne Startup (CreateProc ohne CLI):
    # erst kompilieren, dann ohne startup.o linken; demo_entry liegt bei 0.
    obj = out_dir / "HexLabDemo.o"
    vc_run("-c", "hexlab_demo.c", "-o", str(obj))
    lib = vbcc / "targets" / "m68k-kick13" / "lib"
    res = subprocess.run(
        [str(vlink), "-bamigahunk", "-x", "-Bstatic", "-Cvbcc", "-nostdlib", "-mrel", str(obj),
         f"-L{lib}", "-lvc", "-o", str(out_dir / "HexLabDemo")],
        env=env, capture_output=True, text=True,
    )
    if res.returncode != 0:
        die("vlink (HexLabDemo) fehlgeschlagen:\n" + (res.stdout or "")[-1500:] + (res.stderr or "")[-1500:])
    return out_dir / "HexLab", out_dir / "HexLabDemo"


def stage_tree(stage: Path, hexlab: Path, demo: Path) -> None:
    (stage / "S").mkdir(parents=True, exist_ok=True)
    (stage / "patterns").mkdir(parents=True, exist_ok=True)
    shutil.copy2(hexlab, stage / "HexLab")
    shutil.copy2(demo, stage / "HexLabDemo")
    (stage / "S" / "startup-sequence").write_bytes(STARTUP_SEQUENCE)
    (stage / "patterns" / "user.hpat").write_bytes(USER_HPAT)
    (stage / "README").write_bytes(README_DE.replace("\r\n", "\n").encode("latin-1", errors="replace"))


def build_adf(hexlab: Path, demo: Path, adf_path: Path) -> None:
    try:
        import amitools  # noqa: F401
    except Exception:
        die("Das Python-Paket 'amitools' wird zum Bauen der ADF gebraucht (pip install amitools). "
            "Alternativ mit --from-adf nur js/disk-hexlab.js aus der vorhandenen ADF erzeugen.")
    stage = Path(tempfile.mkdtemp(prefix="hexlab-stage-"))
    try:
        stage_tree(stage, hexlab, demo)
        adf_path.parent.mkdir(parents=True, exist_ok=True)
        if adf_path.exists():
            adf_path.unlink()
        cmd = [sys.executable, "-m", "amitools.tools.xdftool", "-f", str(adf_path),
               "create", "+", "format", DISK_FS_NAME, "ofs", "+", "pack", str(stage), "+", "boot", "install"]
        res = subprocess.run(cmd, capture_output=True, text=True)
        if res.returncode != 0:
            die("xdftool fehlgeschlagen:\n" + res.stdout[-1500:] + res.stderr[-1500:])
        if not adf_path.is_file() or adf_path.stat().st_size != ADF_SIZE:
            die("Die erzeugte ADF hat nicht 901.120 Bytes.")
        res2 = subprocess.run([sys.executable, "-m", "amitools.tools.xdftool", "-r", str(adf_path), "list"],
                              capture_output=True, text=True)
        for needle in ("HexLab", "HexLabDemo", "startup-sequence", "user.hpat", "README"):
            if needle not in res2.stdout:
                die(f"ADF-Inhalt unvollstaendig (fehlt: {needle}).")
        print(f"ADF gebaut: {adf_path}  ({adf_path.stat().st_size} Bytes, OFS, HLabDisk)")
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
    crc = zlib.crc32(data) & 0xFFFFFFFF
    today = _dt.date.today().isoformat()
    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettete HexLab-Diskette
|
| Automatisch erzeugt von tools/build-hexlab-adf.py - NICHT von Hand bearbeiten.
|
| HexLab {DISK_VERSION} - Speicher-Snapshot-, Scan- und Muster-Editor fuer den
| Amiga 500. Eigene Software der A500-Lab-Autoren unter GPL-2.0-or-later
| (siehe LICENSE). Quelle: tools/hexlab/ (hexlab.c, hexlab_demo.c, font8x8.h).
|
| Die Diskette (OFS, 880 KiB, Standard-Bootblock, Volume HLabDisk) enthaelt
| HexLab, HexLabDemo, patterns/user.hpat, README und S/startup-sequence.
|
| Quelle:   disks/hexlab.adf
| Groesse:  {len(data)} Bytes
| CRC32:    0x{crc:08X}
| SHA-256:  {digest}
| Erzeugt:  {today}
-------------------------------------------------------------------------*/

var HEXLAB_DISK = {{
\tname: "{DISK_NAME}",
\ttitle: "{DISK_TITLE}",
\tversion: "{DISK_VERSION}",
\tlicense: "GPL-2.0-or-later",
\tcopyright: "Copyright (C) 2026 die A500-Lab-Autoren",
\tsource: "tools/hexlab/",
\tsize: {len(data)},
\tcrc32: 0x{crc:08X},
\tsha256: "{digest}",
\tbase64:
\t\t{js_b64(data)}
}};
"""
    js_path.parent.mkdir(parents=True, exist_ok=True)
    js_path.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))
    print(f"JS geschrieben: {js_path} ({len(out_js)} Bytes, CRC32 0x{crc:08X}, SHA-256 {digest})")


def main() -> int:
    ap = argparse.ArgumentParser(description="Baut die HexLab-ADF und/oder erzeugt js/disk-hexlab.js.")
    ap.add_argument("--build", action="store_true", help="HexLab aus tools/hexlab/*.c kompilieren (braucht vbcc/NDK)")
    ap.add_argument("--vbcc", type=Path, help="vbcc-Verzeichnis (mit bin/vc, bin/vlink, targets/m68k-kick13)")
    ap.add_argument("--ndk", type=Path, help="NDK-Include-Verzeichnis (intuition/intuition.h usw.)")
    ap.add_argument("--adf", type=Path, default=DEFAULT_ADF, help="Ziel-ADF (Standard: disks/hexlab.adf)")
    ap.add_argument("--js", type=Path, default=DEFAULT_JS, help="Ziel-JS (Standard: js/disk-hexlab.js)")
    ap.add_argument("--from-adf", action="store_true", help="nur js/disk-hexlab.js aus vorhandener ADF schreiben")
    args = ap.parse_args()

    if args.from_adf:
        adf = args.adf if args.adf.is_file() else DEFAULT_ADF
        write_js(adf, args.js)
        return 0
    if not args.build:
        die("--build (mit --vbcc und --ndk) oder --from-adf angeben.")
    if not args.vbcc or not args.ndk:
        die("Fuer --build bitte --vbcc <vbcc-Verzeichnis> und --ndk <NDK-Include> angeben.")
    tmp = Path(tempfile.mkdtemp(prefix="hexlab-bin-"))
    try:
        hexlab, demo = build_binaries(args.vbcc.resolve(), args.ndk.resolve(), tmp)
        build_adf(hexlab, demo, args.adf)
        write_js(args.adf, args.js)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
