#!/usr/bin/env node
/*-------------------------------------------------------------------------
| Amiga-Modell-Spike - automatisierter Browserlauf (Playwright)
|
| Beispiele:
|   node spike/run-spike.cjs --headed
|   node spike/run-spike.cjs --headed --filter a1200
|   node spike/run-spike.cjs --headed --ks1200 C:\roms\kick31.rom
|   node spike/run-spike.cjs --headed --ks600  C:\roms\kick205.rom
|   node spike/run-spike.cjs --headed --ks1200-ext C:\roms\kick31.ext
|
| Playwright wird lokal im Projekt oder in einer npx-/npm-Installation
| gesucht; alternativ PLAYWRIGHT_NODE_PATH auf ein node_modules-Verzeichnis
| setzen. Es werden keine Dateien ins Netz geladen; der Server bindet nur
| an 127.0.0.1.
|
| This program is free software; you can redistribute it and/or modify
| it under the terms of the GNU General Public License as published by
| the Free Software Foundation; either version 2 of the License, or
| (at your option) any later version.
-------------------------------------------------------------------------*/

"use strict";

const fs = require("fs");
const path = require("path");
const http = require("http");
const os = require("os");

const ROOT = path.resolve(__dirname, "..");

function loadPlaywright() {
	try { return require("playwright"); } catch (e) { /* weiter suchen */ }
	const candidates = [];
	if (process.env.PLAYWRIGHT_NODE_PATH) candidates.push(process.env.PLAYWRIGHT_NODE_PATH);
	const cacheRoots = [];
	if (process.env.LOCALAPPDATA) cacheRoots.push(path.join(process.env.LOCALAPPDATA, "npm-cache", "_npx"));
	if (process.env.HOME) cacheRoots.push(path.join(process.env.HOME, ".npm", "_npx"));
	if (process.env.APPDATA) cacheRoots.push(path.join(process.env.APPDATA, "npm", "node_modules"));
	for (const root of cacheRoots) {
		try {
			for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
				if (!ent.isDirectory()) continue;
				const nm = root.endsWith("node_modules") ? root : path.join(root, ent.name, "node_modules");
				candidates.push(nm);
			}
		} catch (e) { /* Verzeichnis fehlt */ }
	}
	for (const nm of candidates) {
		try {
			const p = require(path.join(nm, "playwright"));
			if (p && p.chromium) return p;
		} catch (e) { /* naechster Kandidat */ }
	}
	throw new Error("Playwright nicht gefunden. Bitte 'npm install --no-save playwright' im Projekt oder PLAYWRIGHT_NODE_PATH setzen.");
}

function parseArgs(argv) {
	const out = { headed: false, filter: null, outDir: path.join(__dirname, "results"), ks1200: null, ks600: null, ks1200Ext: null, ks600Ext: null, hdf: null, measureMs: null, bootTimeoutMs: null };
	for (let i = 0; i < argv.length; i++) {
		const a = argv[i];
		const next = () => argv[++i];
		if (a === "--headed") out.headed = true;
		else if (a.startsWith("--filter=")) out.filter = a.slice("--filter=".length);
		else if (a === "--filter") out.filter = next();
		else if (a.startsWith("--out=")) out.outDir = path.resolve(a.slice("--out=".length));
		else if (a === "--out") out.outDir = path.resolve(next());
		else if (a.startsWith("--ks1200=")) out.ks1200 = path.resolve(a.slice("--ks1200=".length));
		else if (a === "--ks1200") out.ks1200 = path.resolve(next());
		else if (a.startsWith("--ks600=")) out.ks600 = path.resolve(a.slice("--ks600=".length));
		else if (a === "--ks600") out.ks600 = path.resolve(next());
		else if (a.startsWith("--ks1200-ext=")) out.ks1200Ext = path.resolve(a.slice("--ks1200-ext=".length));
		else if (a === "--ks1200-ext") out.ks1200Ext = path.resolve(next());
		else if (a.startsWith("--ks600-ext=")) out.ks600Ext = path.resolve(a.slice("--ks600-ext=".length));
		else if (a === "--ks600-ext") out.ks600Ext = path.resolve(next());
		else if (a.startsWith("--hdf=")) out.hdf = path.resolve(a.slice("--hdf=".length));
		else if (a === "--hdf") out.hdf = path.resolve(next());
		else if (a.startsWith("--measure=")) out.measureMs = parseInt(a.slice("--measure=".length), 10);
		else if (a.startsWith("--boot-timeout=")) out.bootTimeoutMs = parseInt(a.slice("--boot-timeout=".length), 10);
		else if (a === "--help" || a === "-h") { console.log("Hilfe: siehe Kopf von spike/run-spike.cjs"); process.exit(0); }
		else { console.error("Unbekannte Option: " + a); process.exit(2); }
	}
	return out;
}

const MIME = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".png": "image/png",
	".adf": "application/octet-stream",
	".rom": "application/octet-stream",
	".bin": "application/octet-stream",
	".json": "application/json; charset=utf-8"
};

function startServer() {
	return new Promise((resolve, reject) => {
		const srv = http.createServer((req, res) => {
			try {
				const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
				const rel = urlPath.replace(/^\/+/, "");
				const abs = path.resolve(ROOT, rel);
				if (!abs.startsWith(ROOT + path.sep) && abs !== ROOT) { res.writeHead(403); res.end("forbidden"); return; }
				let stat;
				try { stat = fs.statSync(abs); } catch (e) { res.writeHead(404); res.end("not found"); return; }
				if (stat.isDirectory()) { res.writeHead(404); res.end("not found"); return; }
				res.writeHead(200, { "Content-Type": MIME[path.extname(abs).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-store" });
				fs.createReadStream(abs).pipe(res);
			} catch (e) { res.writeHead(500); res.end(String(e)); }
		});
		srv.on("error", reject);
		srv.listen(0, "127.0.0.1", () => resolve({ server: srv, port: srv.address().port }));
	});
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function findChromiumExecutable() {
	const roots = [];
	if (process.env.LOCALAPPDATA) roots.push(path.join(process.env.LOCALAPPDATA, "ms-playwright"));
	if (process.env.HOME) roots.push(path.join(process.env.HOME, ".cache", "ms-playwright"));
	const found = [];
	for (const root of roots) {
		let ents = [];
		try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch (e) { continue; }
		for (const ent of ents) {
			if (!ent.isDirectory() || !/^chromium-\d+$/.test(ent.name)) continue;
			const dir = path.join(root, ent.name);
			const candidates = [
				path.join(dir, "chrome-win64", "chrome.exe"),
				path.join(dir, "chrome-linux", "chrome"),
				path.join(dir, "chrome-mac", "Chromium.app", "Contents", "MacOS", "Chromium"),
				path.join(dir, "chrome-mac-arm64", "Google Chrome for Testing.app", "Contents", "MacOS", "Google Chrome for Testing")
			];
			for (const c of candidates) { try { if (fs.existsSync(c)) { found.push({ exe: c, rev: parseInt(ent.name.split("-")[1], 10) }); break; } } catch (e) {} }
		}
	}
	found.sort((a, b) => b.rev - a.rev);
	return found.length ? found[0].exe : null;
}

async function launchBrowser(chromium, args) {
	try {
		return await chromium.launch({ headless: !args.headed, args: ["--autoplay-policy=no-user-gesture-required"] });
	} catch (e) {
		const msg = String(e && e.message ? e.message : e);
		if (msg.indexOf("Executable doesn't exist") === -1) throw e;
		const exe = findChromiumExecutable();
		if (!exe) throw e;
		console.log("Hinweis: Playwright-Browser fehlt, nutze vorhandenes Chromium: " + exe);
		return await chromium.launch({ headless: !args.headed, executablePath: exe, args: ["--autoplay-policy=no-user-gesture-required"] });
	}
}

function buildCases(args) {
	const cases = [
		{ name: "a500-aros", model: "A500", config: 0, fastRam: "", rom: "aros", video: "hires", measureMs: 10000, debug: true },
		{ name: "a600-aros-1m", model: "A600", config: 0, fastRam: "", rom: "aros", video: "hires", measureMs: 10000, debug: true },
		{ name: "a600-aros-2m-4m", model: "A600", config: 2, fastRam: "", rom: "aros", video: "hires", measureMs: 10000, debug: true },
		{ name: "a1200-aros-2m", model: "A1200", config: 0, fastRam: "", rom: "aros", video: "hires", measureMs: 10000, debug: true },
		{ name: "a1200-aros-2m-4m", model: "A1200", config: 1, fastRam: "", rom: "aros", video: "hires", measureMs: 12000, debug: true },
		{ name: "a1200-aros-2m-8m", model: "A1200", config: 0, fastRam: "8", rom: "aros", video: "hires", measureMs: 10000, debug: true },
		{ name: "a1200-aros-4m-superhires", model: "A1200", config: 1, fastRam: "", rom: "aros", video: "superhires", measureMs: 8000, debug: false },
		{ name: "a1200-aros-4m-file", model: "A1200", config: 1, fastRam: "", rom: "aros", video: "hires", file: true, measureMs: 6000, debug: false },
		{ name: "a500-aros-hexlab", model: "A500", config: 0, fastRam: "", rom: "aros", video: "hires", adf: path.join(ROOT, "disks", "hexlab.adf"), measureMs: 8000, debug: false },
		{ name: "a600-aros-2m-4m-hexlab", model: "A600", config: 2, fastRam: "", rom: "aros", video: "hires", adf: path.join(ROOT, "disks", "hexlab.adf"), measureMs: 8000, debug: false },
		{ name: "a1200-aros-4m-hexlab", model: "A1200", config: 1, fastRam: "", rom: "aros", video: "hires", adf: path.join(ROOT, "disks", "hexlab.adf"), measureMs: 8000, debug: false },
		{ name: "a600-kickslop-negativ", model: "A600", config: 0, fastRam: "", rom: "kickslop", video: "hires", bootTimeoutMs: 4000, measureMs: 4000, debug: false, negative: true },
		{ name: "a1200-kickslop-negativ", model: "A1200", config: 1, fastRam: "", rom: "kickslop", video: "hires", bootTimeoutMs: 4000, measureMs: 4000, debug: false, negative: true }
	];
	if (args.ks1200) {
		cases.push({ name: "a1200-kickstart", model: "A1200", config: 1, fastRam: "", rom: "custom", customRom: args.ks1200, customExt: args.ks1200Ext, video: "hires", measureMs: 12000, debug: true });
		cases.push({ name: "a1200-kickstart-file", model: "A1200", config: 1, fastRam: "", rom: "custom", customRom: args.ks1200, customExt: args.ks1200Ext, video: "hires", file: true, measureMs: 6000, debug: false });
		cases.push({ name: "a1200-kickstart-hexlab", model: "A1200", config: 1, fastRam: "", rom: "custom", customRom: args.ks1200, customExt: args.ks1200Ext, video: "hires", adf: path.join(ROOT, "disks", "hexlab.adf"), measureMs: 8000, debug: false });
	}
	if (args.ks600) {
		cases.push({ name: "a600-kickstart", model: "A600", config: 2, fastRam: "", rom: "custom", customRom: args.ks600, customExt: args.ks600Ext, video: "hires", measureMs: 12000, debug: true });
		cases.push({ name: "a600-kickstart-hexlab", model: "A600", config: 2, fastRam: "", rom: "custom", customRom: args.ks600, customExt: args.ks600Ext, video: "hires", adf: path.join(ROOT, "disks", "hexlab.adf"), measureMs: 8000, debug: false });
	}
	if (args.hdf) {
		cases.push({ name: "a1200-aros-4m-hdf", model: "A1200", config: 1, fastRam: "", rom: "aros", video: "hires", hdf: args.hdf, measureMs: 6000, debug: false });
	}
	return cases;
}

async function setFileAndWait(page, selector, filePath, hintSelector) {
	await page.setInputFiles(selector, filePath);
	const base = path.basename(filePath);
	const t0 = Date.now();
	while (Date.now() - t0 < 15000) {
		const txt = await page.locator(hintSelector).textContent();
		if (txt && txt.indexOf(base) !== -1 && txt.indexOf("Lade ") === -1) {
			if (txt.indexOf("Abgelehnt") === -1) return;
			throw new Error("Datei abgelehnt: " + txt);
		}
		await sleep(100);
	}
	throw new Error("Datei wurde nicht geladen: " + filePath);
}

async function runCase(browser, baseUrl, c, args) {
	const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
	const page = await context.newPage();
	const consoleErrors = [];
	const pageErrors = [];
	page.on("console", msg => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
	page.on("pageerror", err => pageErrors.push(String(err && err.stack ? err.stack : (err && err.message ? err.message : err))));
	const startedAt = Date.now();
	let result = { name: c.name, case: { ...c }, ok: false, error: null };
	try {
		const url = c.file
			? "file:///" + path.join(ROOT, "spike", "index.html").replace(/\\/g, "/")
			: baseUrl + "/spike/index.html";
		await page.goto(url, { waitUntil: "load", timeout: 30000 });
		await page.waitForFunction(() => window.SPIKE && typeof window.SPIKE.getState === "function", null, { timeout: 15000 });

		await page.selectOption("#model", c.model);
		await page.selectOption("#modelConfig", String(c.config));
		await page.selectOption("#fastRam", c.fastRam || "");
		await page.selectOption("#videoRes", c.video || "hires");
		await page.selectOption("#audioApi", c.audio || "auto");
		await page.selectOption("#rom", c.rom || "aros");
		if (c.rom === "custom") {
			await setFileAndWait(page, "#customRom", c.customRom, "#romHint");
			if (c.customExt) await setFileAndWait(page, "#customExt", c.customExt, "#romHint");
		}
		if (c.adf) await setFileAndWait(page, "#adf", c.adf, "#adfHint");
		if (c.hdf) {
			await page.check("#useHdf");
			await setFileAndWait(page, "#hdf", c.hdf, "#hdfHint");
		}

		await page.click("#btnStart");

		/* Auf Start-Ergebnis warten */
		let st = null;
		const tStart = Date.now();
		while (Date.now() - tStart < 12000) {
			st = await page.evaluate(() => window.SPIKE.getState());
			if (st && (st.phase === "running" || st.phase === "paused" || st.phase === "error" || st.phase === "stopped")) break;
			await sleep(150);
		}
		result.startOutcome = st ? st.phase : "timeout";

		if (st && (st.phase === "running" || st.phase === "paused")) {
			const bootTimeout = args.bootTimeoutMs || c.bootTimeoutMs || 35000;
			const tBoot = Date.now();
			while (Date.now() - tBoot < bootTimeout) {
				st = await page.evaluate(() => window.SPIKE.getState());
				if (st.bootVisibleMs > 0 || st.phase === "error" || st.phase === "stopped") break;
				await sleep(400);
			}
			const measureMs = args.measureMs || c.measureMs || 10000;
			if (st.phase === "running" || st.phase === "paused") {
				if (c.debug) {
					result.debug = await page.evaluate(() => window.SPIKE.debugProbe());
				}
				await sleep(measureMs);
				st = await page.evaluate(() => window.SPIKE.getState());
			}
			const dataUrl = await page.evaluate(() => window.SPIKE.screenshotDataUrl());
			if (dataUrl && dataUrl.startsWith("data:image/png;base64,")) {
				const shotName = c.name + ".png";
				fs.mkdirSync(args.outDir, { recursive: true });
				fs.writeFileSync(path.join(args.outDir, shotName), Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64"));
				result.screenshot = shotName;
			}
			try { await page.click("#btnStop"); } catch (e) {}
			await sleep(300);
			st = await page.evaluate(() => window.SPIKE.getState());
		} else {
			/* Fehlstart / Negativfall: kurz warten, dann Endzustand holen */
			const waitMs = c.negative ? 3000 : 1000;
			await sleep(waitMs);
			st = await page.evaluate(() => window.SPIKE.getState());
			const dataUrl = await page.evaluate(() => window.SPIKE.screenshotDataUrl());
			if (dataUrl && dataUrl.startsWith("data:image/png;base64,")) {
				const shotName = c.name + ".png";
				fs.mkdirSync(args.outDir, { recursive: true });
				fs.writeFileSync(path.join(args.outDir, shotName), Buffer.from(dataUrl.slice("data:image/png;base64,".length), "base64"));
				result.screenshot = shotName;
			}
			try { await page.click("#btnStop"); } catch (e) {}
		}

		result.state = st;
		result.consoleErrors = consoleErrors;
		result.pageErrors = pageErrors;
		result.ok = !!st && (st.phase === "stopped" ? (c.negative ? true : true) : true);
		/* Bewertung: Negativfall gilt als "gestartet", wenn er tatsaechlich laeuft; sonst Startfehler erwartet. */
		result.started = !!(st && (st.running || st.phase === "stopped" && st.frames > 0 || st.frames > 0));
		result.booted = !!(st && st.bootVisibleMs > 0);
	} catch (e) {
		result.error = String(e && e.stack ? e.stack : e);
		result.consoleErrors = consoleErrors;
		result.pageErrors = pageErrors;
	}
	result.durationMs = Date.now() - startedAt;
	await context.close();
	return result;
}

function fmt(x, d) { return (typeof x === "number" && isFinite(x)) ? x.toFixed(d === undefined ? 1 : d) : "–"; }

function printSummary(results) {
	console.log("");
	console.log("Zusammenfassung");
	console.log("--------------");
	for (const r of results) {
		const st = r.state || {};
		const cfg = st.config || {};
		const label = (r.case.model + " · " + (cfg.modelConfigLabel || ("Config " + r.case.config)) + " · " + (r.case.rom || "aros") + " · " + (r.case.video || "hires") + (r.case.file ? " · file://" : ""));
		console.log(label);
		if (r.error) { console.log("  ABBRUCH: " + r.error.split("\n")[0]); continue; }
		console.log("  Start: " + r.startOutcome + " | Canvas aktiv: " + (st.canvasActiveMs ? (st.canvasActiveMs / 1000).toFixed(2) + " s" : "nein") + " | Boot-Bild: " + (st.bootVisibleMs ? (st.bootVisibleMs / 1000).toFixed(2) + " s" : "nein") + " | FPS(Ø nach Boot): " + fmt(st.fpsAvgAfterBoot, 1) + " | min: " + fmt(st.fpsMinAfterBoot, 1) + " | CPU max: " + fmt(st.cpuMaxAfterBoot, 0) + " %" + (st.canvas ? " | Canvas " + st.canvas.width + "×" + st.canvas.height : ""));
		console.log("  Fehler: " + ((st.errors || []).length) + (st.errors && st.errors.length ? " (" + st.errors[0].msg + ")" : "") + " | Debug: " + (r.debug ? (r.debug.ok ? "OK (" + r.debug.cpu + ", " + r.debug.entries.length + " Befehle)" : "FEHLER " + (r.debug.reason || "")) : "nicht getestet") + (r.screenshot ? " | Screenshot: " + r.screenshot : ""));
	}
}

(async function main() {
	const args = parseArgs(process.argv.slice(2));
	const { chromium } = loadPlaywright();
	const cases = buildCases(args).filter(c => !args.filter || c.name.indexOf(args.filter) !== -1);
	if (!cases.length) { console.error("Keine Testfälle für Filter '" + args.filter + "'"); process.exit(2); }
	fs.mkdirSync(args.outDir, { recursive: true });
	const { server, port } = await startServer();
	const baseUrl = "http://127.0.0.1:" + port;
	const browser = await launchBrowser(chromium, args);
	const results = [];
	try {
		for (const c of cases) {
			process.stdout.write("Fall " + c.name + " … ");
			const r = await runCase(browser, baseUrl, c, args);
			results.push(r);
			const st = r.state || {};
			console.log((r.startOutcome || "?") + (st.bootVisibleMs ? " · Boot " + (st.bootVisibleMs / 1000).toFixed(1) + " s" : "") + (r.error ? " · ABBRUCH" : ""));
		}
	} finally {
		await browser.close();
		server.close();
	}
	const stamp = new Date().toISOString().replace(/[:.]/g, "-");
	const meta = { date: new Date().toISOString(), headed: args.headed, browserVersion: browser.version(), baseUrl, cases: cases.map(c => c.name), args: { ...args, ks1200: args.ks1200 ? path.basename(args.ks1200) : null, ks600: args.ks600 ? path.basename(args.ks600) : null, hdf: args.hdf ? path.basename(args.hdf) : null } };
	fs.writeFileSync(path.join(args.outDir, "results-" + (args.headed ? "headed" : "headless") + ".json"), JSON.stringify({ meta, results }, null, 2));
	printSummary(results);
	console.log("\nErgebnisse: " + path.join(args.outDir, "results-" + (args.headed ? "headed" : "headless") + ".json"));
})().catch(e => { console.error(e); process.exit(1); });
