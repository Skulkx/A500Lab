/*-------------------------------------------------------------------------
| A500 Lab - M3U-Listen (Mehrdisketten-Spiele, z. B. aus EmulationStation)
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
|
| Siehe LICENSE, licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| Liest einfache M3U/M3U8-Textlisten: eine Datei pro Zeile, Kommentare
| beginnen mit "#" (#EXTM3U, #EXTINF usw. werden ignoriert), Leerzeilen
| werden uebersprungen. Die Eintraege sind Pfade relativ zur M3U-Datei
| (auch Unterordner und "..") oder absolute Pfade; aufgeloest wird
| bevorzugt ueber den relativen Pfad, ersatzweise ueber einen eindeutigen
| Dateinamen (fuer Mehrfachauswahl ohne Ordnerpfad). Es wird kein Code
| Dritter verwendet.
-------------------------------------------------------------------------*/

var A500M3u = (function() {
	"use strict";

	function basename(path) {
		var parts = String(path || "").replace(/\\/g, "/").split("/");
		return parts[parts.length - 1] || "";
	}

	function stripQuotes(s) {
		s = String(s || "").trim();
		if (s.length >= 2) {
			var a = s.charAt(0), b = s.charAt(s.length - 1);
			if ((a === "\"" && b === "\"") || (a === "'" && b === "'"))
				return s.slice(1, -1).trim();
		}
		return s;
	}

	/* Vereinheitlicht Pfade: Backslash -> Slash, entfernt fuehrendes "./",
	   leere Segmente und loest "." bzw. ".." auf. */
	function normalizePath(path) {
		var p = stripQuotes(path).replace(/\\/g, "/");
		var absolute = p.charAt(0) === "/";
		var parts = p.split("/");
		var out = [];
		for (var i = 0; i < parts.length; i++) {
			var part = parts[i];
			if (!part || part === ".") continue;
			if (part === "..") {
				if (out.length && out[out.length - 1] !== "..") out.pop();
				else if (!absolute) out.push("..");
				continue;
			}
			out.push(part);
		}
		return (absolute ? "/" : "") + out.join("/");
	}

	/* Text einer M3U-Datei dekodieren (UTF-8 mit Windows-1252-Rueckfall). */
	function decode(bytes) {
		var slice = (bytes instanceof Uint8Array) ? bytes : new Uint8Array(bytes || []);
		if (typeof TextDecoder === "function") {
			try {
				return new TextDecoder("utf-8", { fatal: true }).decode(slice);
			} catch (e) {
				try {
					return new TextDecoder("windows-1252").decode(slice);
				} catch (e2) {}
			}
		}
		var s = "";
		for (var i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]);
		return s;
	}

	function parse(text) {
		var out = [];
		var lines = String(text || "").replace(/^\uFEFF/, "").split(/\r\n|\n|\r/);
		for (var i = 0; i < lines.length; i++) {
			var line = lines[i].trim();
			if (!line || line.charAt(0) === "#") continue;
			line = stripQuotes(line);
			if (line) out.push(line);
		}
		return out;
	}

	function looksLikeM3u(name, bytes) {
		if (/\.m3u8?$/i.test(String(name || ""))) return true;
		if (!bytes || !bytes.length) return false;
		var head = decode(bytes.subarray(0, Math.min(bytes.length, 64))).replace(/^\uFEFF/, "").replace(/^\s+/, "").toUpperCase();
		return head.indexOf("#EXTM3U") === 0;
	}

	/* Ordnet die Listeneintraege den vorhandenen Dateien zu.
	   m3uPath: Pfad der M3U-Datei (z. B. "Game/Game.m3u" oder "Game.m3u")
	   entries:  geparste Zeilen aus parse()
	   files:    [{ path: "...", ... }] (beliebige Objekte mit einem Feld path)
	   Ergebnis: { matched: [{ raw, file, path }], missing: [raw, ...] }
	   Die Reihenfolge der Liste bleibt erhalten. */
	function resolve(m3uPath, entries, files) {
		var m3uNorm = normalizePath(m3uPath || "");
		var slash = m3uNorm.lastIndexOf("/");
		var baseDir = slash >= 0 ? m3uNorm.slice(0, slash) : "";

		var prepared = (files || []).map(function(f) {
			var np = normalizePath(f.path || f.name || "");
			var rel = np;
			if (baseDir) {
				var prefix = baseDir.toLowerCase() + "/";
				if (np.toLowerCase().indexOf(prefix) === 0) rel = np.slice(prefix.length);
				else if (np.toLowerCase() === baseDir.toLowerCase()) rel = basename(np);
			}
			return {
				file: f,
				path: np,
				rel: rel,
				relLc: rel.toLowerCase(),
				pathLc: np.toLowerCase(),
				baseLc: basename(np).toLowerCase()
			};
		});

		var matched = [], missing = [];
		(entries || []).forEach(function(raw) {
			var candidates = [];
			function addCandidate(value) {
				var norm = normalizePath(value);
				if (!norm) return;
				if (candidates.indexOf(norm) < 0) candidates.push(norm);
				/* Auch .adf <-> .zip zuordnen: manche Sammlungen listen die ADF-Namen,
				   liegen aber gezippt vor (oder umgekehrt). */
				var alt = null;
				if (/\.adf$/i.test(norm)) alt = norm.replace(/\.adf$/i, ".zip");
				else if (/\.zip$/i.test(norm)) alt = norm.replace(/\.zip$/i, ".adf");
				if (alt && candidates.indexOf(alt) < 0) candidates.push(alt);
			}
			addCandidate(raw);
			if (String(raw).indexOf("%") >= 0) {
				try {
					var dec = decodeURIComponent(String(raw));
					if (dec !== String(raw)) addCandidate(dec);
				} catch (e) {}
			}
			var found = null;
			for (var c = 0; c < candidates.length && !found; c++) {
				var cand = candidates[c];
				if (!cand) continue;
				var lc = cand.toLowerCase();
				var base = basename(cand).toLowerCase();
				var i;
				for (i = 0; i < prepared.length; i++)
					if (prepared[i].relLc === lc) { found = prepared[i]; break; }
				if (found) break;
				for (i = 0; i < prepared.length; i++)
					if (prepared[i].pathLc === lc || prepared[i].pathLc.slice(-(lc.length + 1)) === "/" + lc) { found = prepared[i]; break; }
				if (found) break;
				var byBase = [];
				for (i = 0; i < prepared.length; i++)
					if (prepared[i].baseLc === base) byBase.push(prepared[i]);
				if (byBase.length === 1) found = byBase[0];
			}
			if (found) matched.push({ raw: raw, file: found.file, path: found.path });
			else missing.push(raw);
		});
		return { matched: matched, missing: missing };
	}

	return {
		basename: basename,
		normalizePath: normalizePath,
		decode: decode,
		parse: parse,
		looksLikeM3u: looksLikeM3u,
		resolve: resolve
	};
})();
