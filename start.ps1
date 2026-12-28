# A500 Lab - lokaler Test- und Bedien-Webserver (Windows)
# Copyright (C) 2026 die A500-Lab-Autoren
# License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
# Third-party components: see THIRD-PARTY.md
<#
.SYNOPSIS
	Startet das lokale Test- und Bedien-Webserver fuer A500 Lab.

.DESCRIPTION
	Ruft "python -m http.server" auf, gebunden an 127.0.0.1 (nur lokal
	erreichbar). Es werden keine Dateien veraendert und keine Abhaengigkeiten
	installiert. Beenden mit Strg+C.

.PARAMETER Port
	TCP-Port (Standard: 8080).

.PARAMETER NoBrowser
	Browser nicht automatisch oeffnen.

.EXAMPLE
	.\start.ps1
	.\start.ps1 -Port 8090
#>
[CmdletBinding()]
param(
	[ValidateRange(1, 65535)]
	[int]$Port = 8080,
	[switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
Set-Location -LiteralPath $PSScriptRoot

# Python finden: bevorzugt "python", dann der Windows-Py-Launcher.
$python = $null
$pythonArgs = @()
if (Get-Command python -ErrorAction SilentlyContinue) {
	$python = "python"
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
	$python = "py"
	$pythonArgs = @("-3")
} else {
	Write-Host "Fehler: Python 3 wurde nicht gefunden. Bitte von https://www.python.org/ installieren." -ForegroundColor Red
	exit 1
}

$url = "http://127.0.0.1:$Port/index.html"
Write-Host ""
Write-Host "  A500 Lab - lokaler Server" -ForegroundColor Yellow
Write-Host "  Adresse: $url"
Write-Host "  Wurzel:  $PSScriptRoot"
Write-Host "  Beenden mit Strg+C."
Write-Host ""

if (-not $NoBrowser) {
	try { Start-Process $url | Out-Null } catch { }
}

$serverArgs = $pythonArgs + @("-m", "http.server", "$Port", "--bind", "127.0.0.1")
& $python @serverArgs
