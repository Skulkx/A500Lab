#!/usr/bin/env bash
# A500 Lab - lokaler Test- und Bedien-Webserver (Linux/macOS)
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
# Aufruf: ./start.sh [Port]        (Standard: 8080)
# Bindet nur an 127.0.0.1. Beenden mit Strg+C.
set -eu

cd "$(dirname "$0")"

PORT="${1:-8080}"
case "$PORT" in
	''|*[!0-9]*) echo "Fehler: Port muss eine Zahl sein (z. B. ./start.sh 8080)." >&2; exit 2 ;;
esac

if command -v python3 >/dev/null 2>&1; then
	PY=python3
elif command -v python >/dev/null 2>&1; then
	PY=python
else
	echo "Fehler: Python 3 wurde nicht gefunden." >&2
	exit 1
fi

echo ""
echo "  A500 Lab - lokaler Server"
echo "  Adresse: http://127.0.0.1:${PORT}/index.html"
echo "  Wurzel:  $(pwd)"
echo "  Beenden mit Strg+C."
echo ""

exec "$PY" -m http.server "$PORT" --bind 127.0.0.1
