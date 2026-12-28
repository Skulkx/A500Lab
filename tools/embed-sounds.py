#!/usr/bin/env python3
# A500 Lab - WinUAE/FS-UAE-Laufwerkssounds als Base64 einbetten
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
"""Bettet die WinUAE/FS-UAE-Laufwerkssounds als Base64 in js/sounds-floppy.js ein.

Die fuenf WAV-Dateien (drive_click, drive_spin, drive_spinnd, drive_startup,
drive_snatch) stammen aus dem freien WinUAE/FS-UAE-Soundsatz ("Improved drive
sounds") und sind in WinUAE, FS-UAE und Amiberry byteidentisch:

  * FS-UAE:  https://github.com/FrodeSolheim/fs-uae/tree/main/od-win32/resources
  * WinUAE:  https://github.com/tonioni/WinUAE/tree/master/od-win32/resources
  * Lizenz:  GPL-2.0-or-later (siehe THIRD-PARTY.md, licenses/GPL-2.0.txt)

Das Skript
  * prueft Groesse, WAV-Format (PCM, mono, 16 Bit, 44,1 kHz) und SHA-256 jeder
    Datei gegen die hier hinterlegten Werte,
  * schreibt js/sounds-floppy.js mit Herkunft, Lizenzhinweis und Base64.

Aufruf (aus dem Projektverzeichnis):
    python tools/embed-sounds.py --dir <Ordner mit den drive_*.wav>
    python tools/embed-sounds.py --dir <Ordner> --out js/sounds-floppy.js

Die WAV-Dateien selbst werden nicht mitversioniert (siehe .gitignore); das
erzeugte js/sounds-floppy.js dagegen schon.
"""
from __future__ import annotations

import argparse
import base64
import datetime as _dt
import hashlib
import struct
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "js" / "sounds-floppy.js"

# Reihenfolge wie in js/hardware-sound.js (Schluessel -> Dateiname, Groesse, SHA-256).
# Die Hashes sind in WinUAE, FS-UAE und Amiberry identisch.
SOUNDS = [
    ("click", "drive_click.wav", 17998, "5af419a5d606a1f0c23205f1f0a3ae27718bf0c01ad8bcc77b539e186280bc5e"),
    ("spin", "drive_spin.wav", 20180, "b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b"),
    ("spinnd", "drive_spinnd.wav", 20180, "b53f0f063c418ba5eec19d5f7ab3fe97df146e951127631aee5765a1a441486b"),
    ("startup", "drive_startup.wav", 43492, "db98bbdea142379ed60466cd3a9d8d0160f91d9549cf155e8f320d7d1ddde29c"),
    ("snatch", "drive_snatch.wav", 39828, "d533bf4c79ddbc73d2c7a7eeb4be3107507b3160ad5b75ceaec87c00fe0f4de8"),
]
EXPECTED_RATE = 44100
EXPECTED_CHANNELS = 1
EXPECTED_BITS = 16


def die(msg: str) -> "NoReturn":  # type: ignore[name-defined]
    print(f"FEHLER: {msg}", file=sys.stderr)
    raise SystemExit(2)


def check_wav(name: str, data: bytes) -> int:
    """Prueft das WAV-Format und liefert die Anzahl der Frames."""
    if len(data) < 44 or data[0:4] != b"RIFF" or data[8:12] != b"WAVE":
        die(f"{name}: kein RIFF/WAVE-Header.")
    pos = 12
    fmt = None
    data_len = None
    while pos + 8 <= len(data):
        cid = data[pos : pos + 4]
        size = struct.unpack_from("<I", data, pos + 4)[0]
        body = pos + 8
        if cid == b"fmt ":
            tag, channels, rate, _byte_rate, _align, bits = struct.unpack_from("<HHIIHH", data, body)
            fmt = (tag, channels, rate, bits)
        elif cid == b"data":
            data_len = min(size, len(data) - body)
            break
        pos = body + size + (size & 1)
    if fmt is None or data_len is None:
        die(f"{name}: fmt- oder data-Chunk fehlt.")
    tag, channels, rate, bits = fmt
    if tag != 1 or channels != EXPECTED_CHANNELS or bits != EXPECTED_BITS or rate != EXPECTED_RATE:
        die(f"{name}: unerwartetes Format (tag={tag}, ch={channels}, rate={rate}, bits={bits}).")
    return data_len // (bits // 8)


def js_b64(data: bytes) -> str:
    b64 = base64.b64encode(data).decode("ascii")
    chunks = [b64[i : i + 120] for i in range(0, len(b64), 120)]
    return " +\n\t\t\t".join('"' + c + '"' for c in chunks)


def main() -> int:
    ap = argparse.ArgumentParser(
        description="Erzeugt js/sounds-floppy.js aus den WinUAE/FS-UAE-Laufwerkssounds."
    )
    ap.add_argument("--dir", type=Path, required=True, help="Ordner mit drive_click.wav usw.")
    ap.add_argument(
        "--out", type=Path, default=DEFAULT_OUT, help="Zieldatei (Standard: js/sounds-floppy.js)"
    )
    args = ap.parse_args()

    if not args.dir.is_dir():
        die(f"Ordner nicht gefunden: {args.dir}")

    entries = []
    for key, fname, size, sha in SOUNDS:
        path: Path = args.dir / fname
        if not path.is_file():
            die(f"Datei fehlt: {path}")
        data = path.read_bytes()
        if len(data) != size:
            die(f"{fname}: unerwartete Groesse {len(data)} Bytes (erwartet {size}).")
        digest = hashlib.sha256(data).hexdigest()
        if digest != sha:
            die(
                f"{fname}: SHA-256 stimmt nicht ueberein!\n"
                f"  erwartet:  {sha}\n  berechnet: {digest}\n"
                "Abbruch, es wurde nichts geschrieben."
            )
        frames = check_wav(fname, data)
        entries.append((key, fname, size, sha, frames, data))

    today = _dt.date.today().isoformat()
    parts = []
    for key, fname, size, sha, frames, data in entries:
        parts.append(
            f'\t\t{key}: {{\n'
            f'\t\t\tfile: "{fname}",\n'
            f"\t\t\tsize: {size},\n"
            f"\t\t\tframes: {frames},\n"
            f'\t\t\tsha256: "{sha}",\n'
            f"\t\t\tbase64:\n"
            f"\t\t\t\t{js_b64(data)}\n"
            f"\t\t}}"
        )
    samples_js = ",\n".join(parts)

    out_js = f"""/*-------------------------------------------------------------------------
| A500 Lab - eingebettete Laufwerks-Sounds (WinUAE/FS-UAE)
|
| Automatisch erzeugt von tools/embed-sounds.py - NICHT von Hand bearbeiten.
|
| Soundsatz "Improved drive sounds" aus WinUAE/FS-UAE, in WinUAE, FS-UAE und
| Amiberry byteidentisch. Copyright James Bagg und Toni Wilen (WinUAE),
| Copyright Frode Solheim (FS-UAE). Lizenz: GPL-2.0-or-later.
|
| Quelle:  https://github.com/FrodeSolheim/fs-uae/tree/main/od-win32/resources
|          (drive_click.wav, drive_spin.wav, drive_spinnd.wav,
|           drive_startup.wav, drive_snatch.wav)
| Format:  WAV, PCM, mono, 16 Bit, {EXPECTED_RATE} Hz
| Erzeugt: {today}
|
| Hinweis: drive_spin.wav und drive_spinnd.wav sind im Upstream-Soundsatz
| byteidentisch (gleiche SHA-256); beide bleiben fuer den Zustandsautomaten
| getrennt erhalten. Siehe THIRD-PARTY.md und licenses/GPL-2.0.txt.
--------------------------------------------------------------------------*/

var A500FloppySamples = {{
\tengine: "samples",
\tset: "WinUAE/FS-UAE Improved drive sounds",
\tlicense: "GPL-2.0-or-later",
\tcopyright: "Copyright James Bagg, Toni Wilen (WinUAE); Copyright Frode Solheim (FS-UAE)",
\tsource: "https://github.com/FrodeSolheim/fs-uae/tree/main/od-win32/resources",
\tgenerated: "{today}",
\tsamples: {{
{samples_js}
\t}}
}};
"""
    args.out.parent.mkdir(parents=True, exist_ok=True)
    # Immer LF, damit der generierte Stand diffbar bleibt.
    args.out.write_bytes(out_js.replace("\r\n", "\n").encode("utf-8"))

    total = sum(e[2] for e in entries)
    for key, fname, size, sha, frames, _data in entries:
        print(f"{key:8s} {fname:18s} {size:6d} Bytes  {frames:5d} Frames  SHA-256 {sha}")
    print(f"Geschrieben: {args.out} ({len(out_js)} Bytes, Base64 fuer {total} WAV-Bytes)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
