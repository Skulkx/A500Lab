#!/usr/bin/env python3
# A500 Lab - weitere mitgelieferte Disketten (Eddy, Uedit, ProTracker 2.3F) bauen
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
"""Baut die zusaetzlichen mitgelieferten ADFs und erzeugt die eingebetteten
JS-Dateien (Base64, Herkunft, SHA-256, CRC32).

Titel:
  eddy           Eddy 1.01 (Freeware, Falco Kirschbein), unveraenderte
                 Binaries, S/startup-sequence -> DF0:Deutsch/Eddy.
                 Volume heisst ENV, damit Eddy seine Recent-Liste unter
                 ENV:Eddy.recent ohne ENV-Assign ablegen kann (KickSlipStart
                 legt nur SYS/C/S/L/DEVS/LIBS/FONTS automatisch an).
  uedit          Uedit 4.0 (Public Domain, Rick Stiles, Juli 1992),
                 Vollbild-Editor. UE ist an drei Stellen gepatcht, damit es
                 ohne die Workbench-Bibliothek diskfont.library startet und
                 auf graphics.library/OpenFont("topaz.font", 8) zurueckfaellt
                 (Details: UEDIT_PATCHES und licenses/Uedit-PublicDomain.txt).
                 Config!* und Data! liegen zusaetzlich in S/, weil Uedit sie
                 dort sucht.
  protracker23f  ProTracker 2.3F (BSD-3-Clause, Olav Soerensen), aus
                 PT23F.LHA neu als bootbare OFS-Diskette gebaut (PT2.3F,
                 PT.HELP, ReadMe.txt, LICENSE.BSD, README.A500LAB).

Quellen (Originale, mit SHA-256 geprueft, Cache im System-Tempverzeichnis):
  Eddy:          https://aminet.net/text/edit/Eddy-1.0.lha
  Uedit:         http://paulkienitz.net/amiga/Uedit4-part1.zip
  ProTracker:    https://16-bits.org/PT23F.LHA (Stand 29.12.2026)

Aufruf (aus dem Projektverzeichnis):
    python tools/build-bundled-adf.py [--title all|eddy|uedit|protracker23f]
        laedt die Quellen in den Cache, baut disks/<titel>.adf und schreibt
        js/disk-<titel>.js. Braucht amitools (python -m amitools.tools.xdftool)
        und 7-Zip (7z) fuer die LHA-Archive.
    python tools/build-bundled-adf.py --from-adf [--title ...]
        schreibt nur die JS-Dateien aus den vorhandenen ADFs neu (kein
        amitools, kein Netz, kein 7z).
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
import urllib.request
import zipfile
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CACHE_DEFAULT = Path(tempfile.gettempdir()) / "a500lab-bundle-src"
ADF_SIZE = 901120

SOURCES = {
    "eddy": {
        "url": "https://aminet.net/text/edit/Eddy-1.0.lha",
        "file": "Eddy-1.0.lha",
        "sha256": "7ef13a14b3fc568a1973677aed84e1e1ef9cf67fbebf2fcaf029ae7d6e1e79ae",
    },
    "uedit": {
        "url": "http://paulkienitz.net/amiga/Uedit4-part1.zip",
        "file": "Uedit4-part1.zip",
        "sha256": "134efc21886783de0c61124c8e2d0e631dfda23d461bd1a89168c8c3445c089e",
    },
    "protracker23f": {
        "url": "https://16-bits.org/PT23F.LHA",
        "file": "PT23F.LHA",
        "sha256": "350dd2a69329cbeee1b7f66da23cf54c6df6bb02822cbd2fb65325e3cbc69a5d",
    },
    # Offizielles bootfaehiges ADF nur als Quelle fuer PT.Config-00 (1024 Bytes);
    # ohne diese Voreinstellung bleibt die ProTracker-Oberflaeche leer.
    "protracker23f_adf": {
        "url": "https://16-bits.org/PT23F.ADF",
        "file": "PT23F.ADF",
        "sha256": "408f632b2d99dcebfdd5657b89e615155cc46fac80b8c31807977f1d5702fc8e",
    },
}

SPECS = {
    "eddy": {
        "title": "Eddy 1.01",
        "version": "1.01",
        "license": "Freeware",
        "copyright": "Falco Kirschbein",
        "source": "https://aminet.net/text/edit/Eddy-1.0",
        "license_file": "licenses/Eddy-Freeware.txt",
        "volume": "ENV",
        "adf": "disks/eddy.adf",
        "js": "js/disk-eddy.js",
        "global": "EDDY_DISK",
        "js_description": (
            "Eddy 1.01 - Freeware-Texteditor (Falco Kirschbein) fuer Kickstart 1.3 / 68000.\n"
            "| Enthaelt Deutsch/Eddy, Deutsch/LiesMich.txt, English/Eddy, English/ReadMe.txt\n"
            "| (unveraendert), eine leere Eddy.recent, README.A500LAB und S/startup-sequence.\n"
            "| Volume ENV stellt ENV:Eddy.recent ohne ENV-Assign bereit."
        ),
    },
    "uedit": {
        "title": "Uedit 4.0",
        "version": "4.0",
        "license": "Public Domain",
        "copyright": "Rick Stiles, 1992 (Public Domain)",
        "source": "http://paulkienitz.net/amiga.html",
        "license_file": "licenses/Uedit-PublicDomain.txt",
        "volume": "Uedit",
        "adf": "disks/uedit.adf",
        "js": "js/disk-uedit.js",
        "global": "UEDIT_DISK",
        "js_description": (
            "Uedit 4.0 - Vollbild-Texteditor (Rick Stiles, Public Domain seit Juli 1992).\n"
            "| UE ist gepatcht (ohne diskfont.library, Fallback auf graphics.library/OpenFont\n"
            "| mit topaz.font 8); Config!* und Data! liegen in S/. Enthaelt ausserdem\n"
            "| README.A500LAB und S/startup-sequence (DF0:UE)."
        ),
    },
    "protracker23f": {
        "title": "ProTracker 2.3F",
        "version": "2.3F",
        "license": "BSD-3-Clause",
        "copyright": "Copyright (c) 2020-2025 Olav S\u00f8rensen",
        "source": "https://github.com/8bitbubsy/pt23f",
        "license_file": "licenses/ProTracker-BSD-3-Clause.txt",
        "volume": "ProTracker",
        "adf": "disks/protracker23f.adf",
        "js": "js/disk-protracker23f.js",
        "global": "PROTRACKER23F_DISK",
        "js_description": (
            "ProTracker 2.3F - 4-Kanal-MOD-Tracker fuer Amiga 68k (BSD-3-Clause).\n"
            "| Enthaelt PT2.3F, PT.HELP, ReadMe.txt, LICENSE.BSD, README.A500LAB und\n"
            "| S/startup-sequence (DF0:PT2.3F). Keine vorbelegten Samples/Module."
        ),
    },
}

# Byte-Patches in UE (Datei-Offsets; Offset im ersten Hunk + 0x28 Hunk-Header).
# Public Domain erlaubt Aenderungen; Details in licenses/Uedit-PublicDomain.txt.
UEDIT_PATCHES = [
    # 0x26E im Hunk: tst.l -$1b48(a4); bne.b +10  ->  bra.b +0x0e; nops
    (0x296, "4a ac e4 b8 66 0a", "60 0e 4e 71 4e 71 4e 71"),
    # 0x6C8 im Hunk: movea.l a2,a0; movea.l -$1b48(a4),a6; jsr -$1e(a6)
    # -> movea.l -$1b48(a4),a6; tst.l a6; beq.b +0x1e; nop
    (0x6F0, "20 4a 2c 6c e4 b8 4e ae ff e2", "2c 6c e4 b8 4a 86 67 1e 4e 71"),
    # 0x476C im Hunk: CloseLibrary(diskfont) -> bei Base 0 ueberspringen (hier: immer)
    (0x4794, "22 6c e4 b8 2c 6c ae ae 4e ae fe 62", "22 6c e4 b8 4a 89 67 04 4e 71 4e 71"),
]

UEDIT_SKIP = {"Errata", "apropos.LZH", "Documentation/ManualInProgress.lha", "libs"}

README_EDDY = """Eddy 1.01 - Texteditor fuer den Amiga 500 (Freeware)
====================================================

Diese Diskette enthaelt Eddy 1.01 von Falco Kirschbein unveraendert:
  Deutsch/Eddy, Deutsch/LiesMich.txt, English/Eddy, English/ReadMe.txt
Dazu kommen S/startup-sequence und die leere Datei Eddy.recent.

Start: DF0:Deutsch/Eddy (deutsche Oberflaeche) oder DF0:English/Eddy.
Das Volume heisst absichtlich ENV: Eddy legt seine Liste zuletzt geoeffneter
Dateien unter Kickstart 1.3 in ENV:Eddy.recent ab; ohne ENV-Assign fragt
AmigaDOS sonst nach dem Volume ENV. So loest ENV:Eddy.recent auf das
Wurzelverzeichnis dieser Diskette auf.

Lizenz: Freeware. Die unveraenderten Binaries duerfen frei genutzt, kopiert
und weitergegeben werden (Abschnitt 9 der ReadMe/LiesMich.txt). Eddy ist
kein quelloffenes Projekt; es werden nur die unveraenderten Binaries
weitergegeben. Siehe auch licenses/Eddy-Freeware.txt im Projekt.
"""

README_UEDIT = """Uedit 4.0 - Texteditor (Public Domain, Rick Stiles, Juli 1992)
=============================================================

Diese Diskette enthaelt Uedit 4.0 aus dem Public-Domain-Release von 1992
(Uedit4-part1.zip, Paul Kienitz / Fred-Fish-Disketten 768-770). Aus Platz-
gruenden weggelassen: Errata, apropos.LZH, Documentation/ManualInProgress.lha
und libs/. UE ist gepatcht; alle uebrigen Dateien sind unveraendert.

Warum gepatcht? Uedit oeffnet beim Start die Workbench-Bibliothek
diskfont.library und bricht ohne sie mit Fehlercode 10 ab. Kickstart 1.3,
KickSlopStart und AROS fuehren diese Bibliothek nicht im ROM mit; sie darf
auch nicht mitgeliefert werden. Uedit nutzt diskfont nur fuer OpenDiskFont
und faellt bei fehlender Bibliothek selbst auf graphics.library/OpenFont
mit "topaz.font" 8 zurueck. Da Uedit 4.0 unter Public Domain steht, ist UE
an drei Stellen gepatcht:
  1. Die Pflichtpruefung auf diskfont.library beim Start entfaellt.
  2. OpenDiskFont wird nur bei vorhandener Bibliotheksbasis aufgerufen.
  3. CloseLibrary wird nur bei vorhandener Bibliotheksbasis aufgerufen.
Die genauen Offsets und Bytes stehen in tools/build-bundled-adf.py und in
licenses/Uedit-PublicDomain.txt im Projekt.

Start: S/startup-sequence startet DF0:UE. Uedit sucht Config! und Data! in
S:; deshalb liegen Config!*, Data! usw. sowohl im Wurzelverzeichnis als auch
in S/. Die Datei READPlease und die ReadMe nennen den Public-Domain-Status
und den urspruenglichen Autor Rick Stiles. Quelltext: Uedit4-part2.zip
(UESource.lha) von http://paulkienitz.net/amiga.html.
"""

README_PT = """ProTracker 2.3F - 4-Kanal-MOD-Tracker (BSD-3-Clause)
====================================================

Diese Diskette enthaelt ProTracker 2.3F von Olav "8bitbubsy" Soerensen
(Stand 29.12.2026): PT2.3F, PT.HELP, ReadMe.txt und LICENSE.BSD. Sie ist
eine neu gebaute, bootfaehige OFS-Diskette aus dem offiziellen PT23F.LHA;
PT.Config-00 und die leeren Ordner modules/ und songs/ entsprechen dem
offiziellen ADF. S/startup-sequence startet DF0:PT2.3F.

ProTracker ist ein klassischer 4-Kanal-Tracker fuer den Amiga 500 mit
Sample-Editor und Disk-Op. Es sind keine Samples und keine Demo-Module
vorbelegt; MOD-Dateien ladt man ueber den Disk-Op-Bildschirm von Diskette
oder aus der Bibliothek.

Lizenz: BSD-3-Clause (Copyright (c) 2020-2025 Olav Soerensen). Quelltext:
https://github.com/8bitbubsy/pt23f . Der vollstaendige Lizenztext liegt als
LICENSE.BSD auf dieser Diskette und als licenses/ProTracker-BSD-3-Clause.txt
im Projekt (siehe auch THIRD-PARTY.md).
"""


def die(msg: str) -> "None":
    print(f"FEHLER: {msg}", file=sys.stderr)
    raise SystemExit(2)


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_source(title: str, cache_dir: Path) -> Path:
    src = SOURCES[title]
    dest = cache_dir / src["file"]
    if dest.is_file() and sha256_file(dest) == src["sha256"]:
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    print(f"  lade {src['url']}")
    req = urllib.request.Request(src["url"], headers={"User-Agent": "A500-Lab-Build/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=180) as r, open(dest, "wb") as f:
            shutil.copyfileobj(r, f)
    except Exception as exc:  # noqa: BLE001
        die(f"Download fehlgeschlagen ({src['url']}): {exc}")
    got = sha256_file(dest)
    if got != src["sha256"]:
        die(f"SHA-256 von {dest.name} passt nicht: {got} (erwartet {src['sha256']}). "
            f"Upstream-Fassung geaendert? Bitte pruefen und SOURCES aktualisieren.")
    return dest


def find_7z() -> Path:
    for cand in (Path(r"C:\Program Files\7-Zip\7z.exe"), Path(r"C:\Program Files (x86)\7-Zip\7z.exe")):
        if cand.is_file():
            return cand
    exe = shutil.which("7z") or shutil.which("7za") or shutil.which("7zz")
    if exe:
        return Path(exe)
    die("7-Zip (7z) nicht gefunden - wird zum Entpacken der LHA-Archive gebraucht.")


def extract_7z(archive: Path, target: Path) -> None:
    seven = find_7z()
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    r = subprocess.run([str(seven), "x", str(archive), f"-o{target}", "-y"],
                       capture_output=True, text=True, errors="replace")
    if r.returncode != 0:
        die(f"7z x fehlgeschlagen ({archive.name}):\n{r.stdout[-1500:]}\n{r.stderr[-1500:]}")


def stage_eddy(stage: Path, cache_dir: Path) -> None:
    lha = fetch_source("eddy", cache_dir)
    raw = stage.parent / "raw-eddy"
    extract_7z(lha, raw)
    for name in ("Deutsch", "English"):
        src = raw / name
        if not src.is_dir():
            die(f"Eddy: Ordner {name}/ fehlt im Archiv.")
        shutil.copytree(src, stage / name)
    (stage / "S").mkdir()
    (stage / "S" / "startup-sequence").write_bytes(b"DF0:Deutsch/Eddy\n")
    (stage / "Eddy.recent").write_bytes(b"")
    (stage / "README.A500LAB").write_bytes(README_EDDY.replace("\r\n", "\n").encode("latin-1", errors="replace"))


def stage_uedit(stage: Path, cache_dir: Path) -> None:
    zpath = fetch_source("uedit", cache_dir)
    raw = stage.parent / "raw-uedit"
    if raw.exists():
        shutil.rmtree(raw)
    raw.mkdir(parents=True)
    try:
        with zipfile.ZipFile(zpath) as z:
            z.extractall(raw)
    except zipfile.BadZipFile as exc:
        die(f"Uedit-ZIP unlesbar: {exc}")
    base = raw / "uedit"
    if not (base / "UE").is_file():
        die("Uedit: uedit/UE fehlt im ZIP.")
    for p in sorted(base.rglob("*")):
        rel = p.relative_to(base)
        relposix = rel.as_posix()
        if any(relposix == s or relposix.startswith(s + "/") for s in UEDIT_SKIP):
            continue
        dst = stage / rel
        if p.is_dir():
            dst.mkdir(parents=True, exist_ok=True)
        else:
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, dst)
    ue = bytearray((stage / "UE").read_bytes())
    for off, old_hex, new_hex in UEDIT_PATCHES:
        old = bytes.fromhex(old_hex.replace(" ", ""))
        new = bytes.fromhex(new_hex.replace(" ", ""))
        if bytes(ue[off:off + len(old)]) != old:
            die(f"UE-Patchstelle {off:#x} unerwartet: {bytes(ue[off:off + len(old)]).hex(' ')}")
        ue[off:off + len(new)] = new
    (stage / "UE").write_bytes(ue)
    sdir = stage / "S"
    sdir.mkdir()
    for p in sorted(stage.iterdir()):
        if p.is_file() and not p.name.endswith(".info") and (p.name.startswith("Config!") or p.name == "Data!"):
            shutil.copy2(p, sdir / p.name)
    (sdir / "startup-sequence").write_bytes(b"DF0:UE\n")
    (stage / "README.A500LAB").write_bytes(README_UEDIT.replace("\r\n", "\n").encode("latin-1", errors="replace"))


def stage_protracker(stage: Path, cache_dir: Path) -> None:
    lha = fetch_source("protracker23f", cache_dir)
    raw = stage.parent / "raw-pt"
    extract_7z(lha, raw)
    base = raw / "PT23F"
    if not (base / "PT2.3F").is_file():
        die("ProTracker: PT23F/PT2.3F fehlt im Archiv.")
    for name in ("PT2.3F", "PT.HELP", "ReadMe.txt"):
        if not (base / name).is_file():
            die(f"ProTracker: {name} fehlt im Archiv.")
        shutil.copy2(base / name, stage / name)
    # PT.Config-00 aus dem offiziellen ADF uebernehmen (ohne sie bleibt der
    # ProTracker-Bildschirm nach dem Titel leer). modules/ und songs/ wie im
    # Original als leere Ordner anlegen.
    adf_src = fetch_source("protracker23f_adf", cache_dir)
    cfg = stage / "PT.Config-00"
    r = subprocess.run([sys.executable, "-m", "amitools.tools.xdftool", "-r", str(adf_src),
                        "read", "PT.Config-00", str(cfg)], capture_output=True, text=True, errors="replace")
    if r.returncode != 0 or not cfg.is_file() or cfg.stat().st_size != 1024:
        die("ProTracker: PT.Config-00 konnte nicht aus dem offiziellen ADF gelesen werden.")
    (stage / "modules").mkdir()
    (stage / "songs").mkdir()
    lic = (ROOT / SPECS["protracker23f"]["license_file"]).read_bytes()
    (stage / "LICENSE.BSD").write_bytes(lic)
    (stage / "S").mkdir()
    (stage / "S" / "startup-sequence").write_bytes(b"DF0:PT2.3F\n")
    (stage / "README.A500LAB").write_bytes(README_PT.replace("\r\n", "\n").encode("latin-1", errors="replace"))


STAGERS = {
    "eddy": stage_eddy,
    "uedit": stage_uedit,
    "protracker23f": stage_protracker,
}


def build_adf(title: str, cache_dir: Path, adf: Path | None = None) -> Path:
    spec = SPECS[title]
    adf = adf or (ROOT / spec["adf"])
    adf.parent.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix=f"a500lab-{title}-"))
    try:
        stage = tmp / "stage"
        stage.mkdir()
        STAGERS[title](stage, cache_dir)
        if adf.exists():
            adf.unlink()
        cmd = [sys.executable, "-m", "amitools.tools.xdftool", "-f", str(adf),
               "create", "+", "format", spec["volume"], "ofs", "+", "pack", str(stage), "+", "boot", "install"]
        r = subprocess.run(cmd, capture_output=True, text=True, errors="replace")
        if r.returncode != 0:
            die(f"xdftool fehlgeschlagen ({title}):\n{r.stdout[-1500:]}\n{r.stderr[-1500:]}")
        if adf.stat().st_size != ADF_SIZE:
            die(f"{adf} hat {adf.stat().st_size} Bytes statt {ADF_SIZE}.")
        r2 = subprocess.run([sys.executable, "-m", "amitools.tools.xdftool", "-r", str(adf), "list"],
                            capture_output=True, text=True, errors="replace")
        if r2.returncode != 0 or "startup-sequence" not in r2.stdout.lower():
            die(f"{adf}: S/startup-sequence fehlt im ADF.")
        print(f"ADF gebaut: {adf.relative_to(ROOT)}  ({adf.stat().st_size} Bytes, OFS, Volume {spec['volume']})")
        return adf
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def js_b64(data: bytes) -> str:
    b64 = base64.b64encode(data).decode("ascii")
    chunks = [b64[i:i + 120] for i in range(0, len(b64), 120)]
    return " +\n\t\t".join('"' + c + '"' for c in chunks)


def write_js(title: str, adf: Path | None = None) -> None:
    spec = SPECS[title]
    adf = adf or (ROOT / spec["adf"])
    js_path = ROOT / spec["js"]
    if not adf.is_file():
        die(f"ADF nicht gefunden: {adf}")
    data = adf.read_bytes()
    if len(data) != ADF_SIZE:
        die(f"{adf} hat {len(data)} Bytes statt {ADF_SIZE}.")
    digest = sha256_file(adf)
    crc = zlib.crc32(data) & 0xFFFFFFFF
    today = _dt.date.today().isoformat()
    try:
        adf_display = adf.relative_to(ROOT).as_posix()
    except ValueError:
        adf_display = adf.name
    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettete {spec["title"]}-Diskette
|
| Automatisch erzeugt von tools/build-bundled-adf.py - NICHT von Hand bearbeiten.
|
| {spec["js_description"]}
|
| Lizenz:   {spec["license"]} ({spec["license_file"]})
| Quelle:   {spec["source"]}
| ADF:      {adf_display}
| Groesse:  {len(data)} Bytes
| CRC32:    0x{crc:08X}
| SHA-256:  {digest}
| Erzeugt:  {today}
--------------------------------------------------------------------------*/

var {spec["global"]} = {{
\tname: "{adf.name}",
\ttitle: "{spec["title"]}",
\tversion: "{spec["version"]}",
\tlicense: "{spec["license"]}",
\tcopyright: "{spec["copyright"]}",
\tsource: "{spec["source"]}",
\tlicenseFile: "{spec["license_file"]}",
\tvolume: "{spec["volume"]}",
\tsize: {len(data)},
\tcrc32: 0x{crc:08X},
\tsha256: "{digest}",
\tbase64:
\t\t{js_b64(data)}
}};
"""
    js_path.parent.mkdir(parents=True, exist_ok=True)
    js_path.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))
    print(f"JS geschrieben: {js_path.relative_to(ROOT)} ({len(out_js)} Bytes, CRC32 0x{crc:08X}, SHA-256 {digest})")


def main() -> int:
    ap = argparse.ArgumentParser(description="Baut die zusaetzlichen mitgelieferten ADFs (Eddy, Uedit, ProTracker 2.3F) und/oder erzeugt die JS-Einbettungen.")
    ap.add_argument("--title", choices=["all", *SPECS.keys()], default="all")
    ap.add_argument("--adf", type=Path, help="abweichender ADF-Pfad (nur bei einem einzelnen Titel)")
    ap.add_argument("--src-dir", type=Path, default=CACHE_DEFAULT, help="Cache fuer Quellarchive (Standard: a500lab-bundle-src im System-Tempverzeichnis)")
    ap.add_argument("--from-adf", action="store_true", help="nur JS aus vorhandenen ADFs schreiben")
    args = ap.parse_args()
    titles = list(SPECS.keys()) if args.title == "all" else [args.title]
    if args.adf and len(titles) != 1:
        die("--adf geht nur zusammen mit einem einzelnen --title.")
    if args.from_adf:
        for title in titles:
            write_js(title, args.adf)
        return 0
    cache = args.src_dir.resolve()
    for title in titles:
        adf = build_adf(title, cache, args.adf)
        write_js(title, adf)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
