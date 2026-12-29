/*-------------------------------------------------------------------------
| HexLab 1.0 - Speicher-Snapshot-, Scan- und Muster-Editor fuer den Amiga 500
| Copyright (C) 2026 die A500-Lab-Autoren
| License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
|
| Laeuft unter KickSlopStart, Kickstart 1.3 und AROS (68000, OCS, PAL).
| Aufbau: eigene 640x256-Hires-Screen mit 4 Bitplanes (16 Farben, 80x32
| Zeichen), eingebettete 8x8-Bitmapschrift, Bedienung per Maus und Tastatur.
| Grosse Puffer werden zur Laufzeit aus dem freien Speicher allociert.
-------------------------------------------------------------------------*/
#include <exec/types.h>
#include <exec/memory.h>
#include <exec/nodes.h>
#include <exec/lists.h>
#include <exec/tasks.h>
#include <exec/semaphores.h>
#include <dos/dos.h>
#include <dos/dosextens.h>
#include <intuition/intuition.h>
#include <intuition/screens.h>
#include <graphics/gfx.h>
#include <graphics/view.h>
#include <graphics/rastport.h>
#include <devices/inputevent.h>
#include <proto/exec.h>
#include <proto/dos.h>
#include <proto/intuition.h>
#include <proto/graphics.h>
#include <stdio.h>
#include <string.h>
#include <stdarg.h>
#include <stdlib.h>

struct IntuitionBase *IntuitionBase;
struct GfxBase *GfxBase;

/* hinweis: SysBase und DOSBase werden von vc +kick13 (startup.o) bereitgestellt */

#include "font8x8.h"

#ifdef HL_DEBUG
static int dbgOn = 0;
static void dbgLog(const char *s)
{
	static int dbgN = 0;
	char path[24];
	BPTR f;
	if (!dbgOn) return;
	sprintf(path, "DF0:HL%02d.LOG", dbgN++);
	f = Open((STRPTR)path, MODE_NEWFILE);
	if (f) { Write(f, (APTR)s, strlen(s)); Close(f); }
}
#define DBG(s) dbgLog(s)
#else
#define DBG(s) ((void)0)
#endif

/*--------------------------------------------------------------- Konstanten/Zeichen */
#define SCR_W 640
#define SCR_H 256
#define TXT_COLS 80
#define TXT_ROWS 32
#define ROW_TITLE 0
#define ROW_TABS 1
#define ROW_STATUS 30
#define ROW_HELP 31

/* Farbpalette (RGB4) */
enum {
	COL_BLACK = 0, COL_NAVY = 1, COL_SLATE = 2, COL_DIM = 3, COL_GRAY = 4,
	COL_LIGHT = 5, COL_WHITE = 6, COL_AMBER = 7, COL_ORANGE = 8, COL_REDBG = 9,
	COL_GREEN = 10, COL_CYAN = 11, COL_BLUEBG = 12, COL_TEALBG = 13, COL_PURPLEBG = 14,
	COL_YELLOW = 15
};
static UWORD palette[16] = {
	0x000, 0x113, 0x224, 0x334, 0x667, 0x99A, 0xFFF, 0xFA3,
	0xE63, 0x622, 0x5D8, 0x4CE, 0x247, 0x164, 0x528, 0xEE4
};

typedef struct { UWORD ch; UBYTE fg, bg; } Cell;
static Cell cells[TXT_ROWS][TXT_COLS];
static Cell shown[TXT_ROWS][TXT_COLS];
static int cellsValid = 0;
static int forceFull = 1;

enum { TAB_HEX = 0, TAB_SCAN = 1, TAB_PATTERN = 2, TAB_TASKS = 3, TAB_HELP = 4, TAB_COUNT = 5 };
static int activeTab = TAB_HEX;

/* Statuszeile */
static char statusMsg[100];
static int statusKind = 0; /* 0 info, 1 ok, 2 warn, 3 err */

/* IDCMP-Flags: im Normalbetrieb nur RAWKEY (dann kommen auch Pfeile und F-Tasten an);
   waehrend Texteingaben schaltet doPrompt auf VANILLAKEY um (KickSlopStart liefert
   bei gesetztem VANILLAKEY sonst keine RAWKEY-Ereignisse). */
#define HL_IDCMP_NORMAL (IDCMP_RAWKEY | IDCMP_MOUSEBUTTONS | IDCMP_INTUITICKS | IDCMP_CLOSEWINDOW | IDCMP_ACTIVEWINDOW)
#define HL_IDCMP_PROMPT (IDCMP_VANILLAKEY | IDCMP_MOUSEBUTTONS | IDCMP_CLOSEWINDOW | IDCMP_ACTIVEWINDOW)

/* Eingabe-Prompt */
static int promptActive = 0;
static const char *promptLabel = "";
static char *promptBuf = NULL;
static int promptLen = 0, promptMax = 0;

/* Bildschirm/Fenster */
static struct Screen *scr = NULL;
static struct Window *win = NULL;
static struct BitMap scrBM;
static UBYTE *planes[4] = { NULL, NULL, NULL, NULL };

/*--------------------------------------------------------------- Speicherbereiche/Aufgaben */
#define MAX_REGIONS 12
#define MAX_TASKS 20
#define MAX_TASK_BLOCKS 48
typedef struct { ULONG start, end; } Region;
static Region regions[MAX_REGIONS];
static int regionCount = 0;

typedef struct { ULONG addr; ULONG len; } Block;
typedef struct {
	struct Task *task;
	char name[20];
	UBYTE type, state;
	BYTE pri;
	ULONG memSize;
	int blockCount;
	int isSelf;
} TaskInfo;
static TaskInfo tasks[MAX_TASKS];
static int taskCount = 0;
static int taskSel = 0, taskScroll = 0;
static Block ownBlocks[MAX_TASK_BLOCKS];
static int ownBlockCount = 0;
static int demoStarted = 0;

/*--------------------------------------------------------------- Scan-Engine */
#define SNAP_MAX (128 * 1024)
#define MAX_CANDS 16384
#define SCAN_MAX_W 4
#define MAX_SCAN_W 4

enum { SCOPE_WINDOW = 0, SCOPE_TASK = 1, SCOPE_ALL = 2 };
enum {
	COND_UNKNOWN = 0, COND_EQ = 1, COND_NE = 2, COND_GT = 3, COND_LT = 4, COND_RANGE = 5,
	COND_CHANGED = 6, COND_UNCHANGED = 7, COND_PREV_GT = 8, COND_PREV_LT = 9
};
typedef struct { int kind; ULONG v1, v2; } ScanCond;
typedef struct { ULONG addr; ULONG prev; } Cand;
typedef struct { Block b[MAX_TASK_BLOCKS]; ULONG off[MAX_TASK_BLOCKS]; int count; ULONG total; } ScopeBlocks;

static UBYTE *snapBuf = NULL;
static UBYTE *candBits = NULL;
static UBYTE *fileBuf = NULL;
static Cand *cands = NULL;
static int scopeType = SCOPE_WINDOW;
static ULONG winBase = 0x00000000, winLen = 65536;
static int scanW = 2;           /* Breite in Bytes: 1, 2 oder 4 */
static int scanSigned = 0;
static int snapValid = 0;       /* snapBuf enthaelt gueltige Baseline fuer snapBlocks */
static ScopeBlocks snapBlocks;  /* Bloecke, auf die sich snapBuf bezieht */
static int scanHasFirst = 0;    /* erster Scan gelaufen (Bitset/Cands gueltig) */
static ULONG scanHits = 0;
static int scanSel = 0, scanResultScroll = 0;
static ULONG candCount = 0;
static char scanInfo[96];       /* letzte Scan-Meldung */
static ScanCond lastFirstCond, lastFilterCond;
static int hasLastFirst = 0, hasLastFilter = 0;
static ULONG hitAddrTmp[24], hitOldTmp[24], hitNewTmp[24];

/* Task-Auswahl fuer Scan */
static struct Task *scanTask = NULL;
static char scanTaskName[20] = "";

/*--------------------------------------------------------------- Hex-Ansicht */
#define HEX_ROWS 24
#define HEX_PAGE (HEX_ROWS * 16)
static ULONG hexCursor = 0;
static ULONG hexPageBase = 0;
static int viewFile = 0;        /* 0 = Live-RAM, 1 = geladene Snapshot-Datei */
static int fileLoaded = 0;
static ULONG fileBase = 0, fileLen = 0;
static char fileName[48] = "";
static int baselineDiff = 0;

#define MAX_PATCHES 64
typedef struct { ULONG addr; UBYTE oldv, newv; } Patch;
static Patch patches[MAX_PATCHES];
static int patchCount = 0;

#define MAX_BOOKMARKS 32
static ULONG bookmarks[MAX_BOOKMARKS];
static int bookmarkCount = 0;

#define MAX_SEARCH 128
static ULONG searchHits[MAX_SEARCH];
static int searchHitCount = 0, searchHitSel = 0;
static UBYTE searchPattern[32];
static int searchPatternLen = 0;

/*--------------------------------------------------------------- Muster */
#define MAX_PATTERNS 12
#define MAX_FIELDS 20
#define MAX_PAT_BYTES 256
#define MAX_PAT_HITS 64

enum { FT_U8 = 1, FT_S8, FT_U16, FT_S16, FT_U32, FT_S32, FT_CHAR };
typedef struct {
	char name[18];
	UBYTE type;
	UWORD count;
	UWORD off, len;
	UBYTE isFixed;      /* 0 nein, 1 Zahl, 2 Zeichenkette */
	ULONG fixedVal;
	UBYTE fixedStr[24];
	UWORD fixedStrLen;
} PatField;
typedef struct {
	char name[20];
	UWORD size;
	UWORD nfields;
	PatField fields[MAX_FIELDS];
	UBYTE hasAnchor;
	UWORD anchorOff;
	UBYTE anchor[32];
	UWORD anchorLen;
} Pattern;

static Pattern pats[MAX_PATTERNS];
static int patCount = 0;
static int patSel = 0, patScroll = 0;
static int activePat = -1;
static ULONG activePatAddr = 0;
static char patMsg[100] = "";

static ULONG patHits[MAX_PAT_HITS];
static int patHitCount = 0, patHitSel = 0;

/*--------------------------------------------------------------- Hilfsfunktionen */
static void copyStr(char *dst, const char *src, int max)
{
	int i = 0;
	if (max <= 0) return;
	if (src) { while (src[i] && i < max - 1) { dst[i] = src[i]; i++; } }
	dst[i] = 0;
}

static void appendStr(char *dst, const char *src, int max)
{
	int n = (int)strlen(dst), i = 0;
	while (src[i] && n < max - 1) dst[n++] = src[i++];
	dst[n] = 0;
}

static void setStatus(int kind, const char *fmt, ...)
{
	va_list ap;
	va_start(ap, fmt);
	vsprintf(statusMsg, fmt, ap);
	va_end(ap);
	statusKind = kind;
}

static int ciEq(char a, char b)
{
	if (a >= 'A' && a <= 'Z') a += 32;
	if (b >= 'A' && b <= 'Z') b += 32;
	return a == b;
}

static char upperChar(char c) { return (c >= 'a' && c <= 'z') ? (char)(c - 32) : c; }

static ULONG be16(const UBYTE *p) { return ((ULONG)p[0] << 8) | p[1]; }
static ULONG be32(const UBYTE *p) { return ((ULONG)p[0] << 24) | ((ULONG)p[1] << 16) | ((ULONG)p[2] << 8) | p[3]; }
static ULONG readBE(const UBYTE *p, int w)
{
	if (w == 1) return p[0];
	if (w == 2) return be16(p);
	return be32(p);
}
static void writeBE(UBYTE *p, int w, ULONG v)
{
	if (w == 1) p[0] = (UBYTE)v;
	else if (w == 2) { p[0] = (UBYTE)(v >> 8); p[1] = (UBYTE)v; }
	else { p[0] = (UBYTE)(v >> 24); p[1] = (UBYTE)(v >> 16); p[2] = (UBYTE)(v >> 8); p[3] = (UBYTE)v; }
}

static char hexDigit(int n) { n &= 15; return (char)(n < 10 ? '0' + n : 'A' + n - 10); }
static int hexNibble(char c)
{
	if (c >= '0' && c <= '9') return c - '0';
	if (c >= 'a' && c <= 'f') return c - 'a' + 10;
	if (c >= 'A' && c <= 'F') return c - 'A' + 10;
	return -1;
}

/* Parst Dezimal, $hex oder 0xhex; vorzeichenlos. 1 = ok */
static int parseNum(const char *s, ULONG *out)
{
	ULONG v = 0; int any = 0, base = 10, d;
	while (*s == ' ' || *s == '\t') s++;
	if (*s == '$') { base = 16; s++; }
	else if (s[0] == '0' && (s[1] == 'x' || s[1] == 'X')) { base = 16; s += 2; }
	while (*s) {
		if (base == 16) { d = hexNibble(*s); if (d < 0) return 0; }
		else { if (*s < '0' || *s > '9') return 0; d = *s - '0'; }
		v = v * (ULONG)base + (ULONG)d;
		any = 1; s++;
	}
	if (!any) return 0;
	*out = v;
	return 1;
}

static int parseSignedNum(const char *s, ULONG *out, int w)
{
	ULONG v; int neg = 0; int bits = w * 8;
	if (!s) return 0;
	while (*s == ' ' || *s == '\t') s++;
	if (*s == '-') { neg = 1; s++; }
	if (!parseNum(s, &v)) return 0;
	if (neg) v = (ULONG)(-(LONG)v);
	if (w < 4) v &= (1UL << bits) - 1;
	*out = v;
	return 1;
}

/*--------------------------------------------------------------- UI-Zellen */
static UWORD glyphFor(UWORD cp, const UBYTE **out)
{
	int i;
	if (cp >= 0x20 && cp <= 0x7E) { *out = FONT_ASCII[cp - 0x20]; return 0; }
	for (i = 0; i < FONT_EXTRA_COUNT; i++) {
		if (FONT_EXTRA[i].cp == cp) { *out = FONT_EXTRA[i].rows; return 0; }
	}
	*out = FONT_ASCII['?' - 0x20];
	return 0;
}

/* naechstes UTF-8-Zeichen; fuer deutsche Umlaute in den Quelltexten */
static UWORD utf8Next(const char **pp)
{
	const unsigned char *p = (const unsigned char *)*pp;
	UWORD cp;
	if (*p < 0x80) { cp = *p; *pp = (const char *)(p + 1); return cp; }
	if ((*p & 0xE0) == 0xC0 && (p[1] & 0xC0) == 0x80) {
		cp = (UWORD)(((*p & 0x1F) << 6) | (p[1] & 0x3F));
		*pp = (const char *)(p + 2); return cp;
	}
	if ((*p & 0xF0) == 0xE0 && (p[1] & 0xC0) == 0x80 && (p[2] & 0xC0) == 0x80) {
		cp = (UWORD)(((*p & 0x0F) << 12) | ((p[1] & 0x3F) << 6) | (p[2] & 0x3F));
		*pp = (const char *)(p + 3); return cp;
	}
	*pp = (const char *)(p + 1);
	return '?';
}

/* setzt ein Zeichen an Position; eine Zelle besteht aus einem Codepoint */
static void putCh(int row, int col, UWORD ch, UBYTE fg, UBYTE bg)
{
	if (row < 0 || row >= TXT_ROWS || col < 0 || col >= TXT_COLS) return;
	cells[row][col].ch = ch; cells[row][col].fg = fg; cells[row][col].bg = bg;
}

static void putStr(int row, int col, const char *s, UBYTE fg, UBYTE bg)
{
	const char *p = s;
	while (*p && col < TXT_COLS) {
		UWORD cp = utf8Next(&p);
		if (cp == '\n') break;
		putCh(row, col++, cp, fg, bg);
	}
}

/* schreibt Text und fuellt den Rest der Zeile mit bg */
static void rowText(int row, int col, const char *s, UBYTE fg, UBYTE bg)
{
	const char *p = s;
	while (*p && col < TXT_COLS) {
		UWORD cp = utf8Next(&p);
		putCh(row, col++, cp, fg, bg);
	}
	while (col < TXT_COLS) putCh(row, col++, ' ', bg, bg);
}

static void fillRow(int row, UBYTE bg)
{
	int c;
	for (c = 0; c < TXT_COLS; c++) putCh(row, c, ' ', COL_WHITE, bg);
}

static void fmtAt(int row, int col, UBYTE fg, UBYTE bg, const char *fmt, ...)
{
	char buf[200];
	va_list ap;
	va_start(ap, fmt);
	vsprintf(buf, fmt, ap);
	va_end(ap);
	putStr(row, col, buf, fg, bg);
}

/*--------------------------------------------------------------- Bitmap-Ausgabe */
/* Zwischenspeicher fuer fertig in Bitplan-Bytes umgesetzte Zeichen (Zeichen + Vorder-/
   Hintergrundfarbe). Ein Vollbild besteht aus 2560 Zellen, aber nur wenigen hundert
   verschiedenen Kombinationen; so wird pro Zelle nur noch kopiert statt gerechnet. */
typedef struct {
	UWORD ch;
	UBYTE fg, bg;
	UBYTE bits[32];   /* 4 Planes x 8 Zeilen */
} GlyphCache;
static GlyphCache glyphCache[512];

#define STORE_PLANE(q, e) do { \
	(q)[0] = (e)[0]; (q)[80] = (e)[1]; (q)[160] = (e)[2]; (q)[240] = (e)[3]; \
	(q)[320] = (e)[4]; (q)[400] = (e)[5]; (q)[480] = (e)[6]; (q)[560] = (e)[7]; \
} while (0)

/* Schreibt eine Textzeile (8 Bitplan-Zeilen) direkt in die Screen-Planes.
   Die Glyphen sind bereits bitgespiegelt (Bit 7 = linkes Pixel). */
static void encodeRow(int r)
{
	int c, y, p;
	UBYTE *p0 = planes[0] + r * 8 * TXT_COLS;
	UBYTE *p1 = planes[1] + r * 8 * TXT_COLS;
	UBYTE *p2 = planes[2] + r * 8 * TXT_COLS;
	UBYTE *p3 = planes[3] + r * 8 * TXT_COLS;
	for (c = 0; c < TXT_COLS; c++) {
		UWORD ch = cells[r][c].ch;
		UBYTE fg = cells[r][c].fg & 15, bg = cells[r][c].bg & 15;
		GlyphCache *gc = &glyphCache[(ch + (UWORD)(fg << 4) + (UWORD)(bg << 8)) & 511];
		if (gc->ch != ch || gc->fg != fg || gc->bg != bg) {
			/* Fehlgriff: Glyphe holen und die 4x8 Bitplan-Bytes einmal berechnen. */
			const UBYTE *g;
			glyphFor(ch, &g);
			gc->ch = ch; gc->fg = fg; gc->bg = bg;
			for (p = 0; p < 4; p++) {
				UBYTE fm = (fg & (1 << p)) ? 0xFF : 0, bm = (bg & (1 << p)) ? 0xFF : 0;
				for (y = 0; y < 8; y++) {
					UBYTE bits = g[y];
					gc->bits[p * 8 + y] = (UBYTE)((bits & fm) | ((UBYTE)~bits & bm));
				}
			}
		}
		/* Treffer: 32 Bytes kopieren (4 Planes x 8 Zeilen, Zeilenabstand 80). */
		STORE_PLANE(p0, gc->bits);
		STORE_PLANE(p1, gc->bits + 8);
		STORE_PLANE(p2, gc->bits + 16);
		STORE_PLANE(p3, gc->bits + 24);
		p0++; p1++; p2++; p3++;
	}
}

/* Zeigt nur geänderte Textzeilen neu an (bei forceFull alle 32). */
static void flushScreen(void)
{
	int r, changed = 0;
	for (r = 0; r < TXT_ROWS; r++) {
		if (forceFull || memcmp(cells[r], shown[r], sizeof(cells[r])) != 0) {
			encodeRow(r);
			memcpy(shown[r], cells[r], sizeof(cells[r]));
			changed = 1;
		}
	}
	forceFull = 0;
	if (changed) cellsValid = 1;
}

/*--------------------------------------------------------------- Speicher lesen/schreiben */
static int ownAddr(ULONG addr)
{
	int i;
	for (i = 0; i < ownBlockCount; i++)
		if (addr >= ownBlocks[i].addr && addr < ownBlocks[i].addr + ownBlocks[i].len) return 1;
	return 0;
}

static int regionCache = -1;

static int regionOf(ULONG addr)
{
	int i;
	if (regionCache >= 0 && regionCache < regionCount) {
		if (addr >= regions[regionCache].start && addr < regions[regionCache].end) return regionCache;
	}
	for (i = 0; i < regionCount; i++) {
		if (addr >= regions[i].start && addr < regions[i].end) { regionCache = i; return i; }
	}
	return -1;
}

/* 1, wenn [addr, addr+len) vollstaendig in RAM-Bereichen liegt (keine I/O) */
static int rangeInRam(ULONG addr, ULONG len)
{
	ULONG a = addr, end = addr + len;
	if (end < addr) return 0;
	if (len == 0) return 1;
	while (a < end) {
		int r = regionOf(a);
		if (r < 0) return 0;
		if (regions[r].end <= a) return 0;
		a = regions[r].end;
	}
	return 1;
}

static void refreshRegions(void)
{
	struct MemHeader *mh;
	regionCount = 0;
	regionCache = -1;
	Forbid();
	mh = (struct MemHeader *)SysBase->MemList.lh_Head;
	while (mh && (struct Node *)mh->mh_Node.ln_Succ && regionCount < MAX_REGIONS) {
		ULONG lo = (ULONG)mh->mh_Lower, hi = (ULONG)mh->mh_Upper;
		if (hi > lo) { regions[regionCount].start = lo; regions[regionCount].end = hi; regionCount++; }
		mh = (struct MemHeader *)mh->mh_Node.ln_Succ;
	}
	Permit();
}

static int liveRead8(ULONG addr)
{
	int r = regionOf(addr);
	if (r < 0) return -1;
	return *(volatile UBYTE *)addr;
}

static int liveWritable(ULONG addr)
{
	int r = regionOf(addr);
	if (r < 0) return 0;
	/* niemals in eigenen Puffern oder unserer Aufgaben-Memory schreiben? RAM ist erlaubt;
	   Custom-Chip-/I/O-Bereiche sind nicht in den MemHeadern enthalten. */
	return 1;
}

static int viewRead8(ULONG addr)
{
	if (viewFile) {
		if (addr >= fileBase && addr - fileBase < fileLen) return fileBuf[addr - fileBase];
		return -1;
	}
	return liveRead8(addr);
}

static ULONG viewVal(ULONG addr, int w, int *ok)
{
	ULONG v = 0; int i, b;
	*ok = 1;
	for (i = 0; i < w; i++) {
		b = viewRead8(addr + (ULONG)i);
		if (b < 0) { *ok = 0; return 0; }
		v = (v << 8) | (ULONG)b;
	}
	return v;
}

static LONG signedExt(ULONG v, int w)
{
	if (w == 1) return (LONG)(signed char)v;
	if (w == 2) return (LONG)(short)v;
	return (LONG)v;
}

static int cmpVals(ULONG a, ULONG b, int w, int isSigned)
{
	if (isSigned) {
		LONG x = signedExt(a, w), y = signedExt(b, w);
		return x < y ? -1 : (x > y ? 1 : 0);
	}
	return a < b ? -1 : (a > b ? 1 : 0);
}

static int validRamPtr(ULONG addr)
{
	return rangeInRam(addr, 4);
}

/*--------------------------------------------------------------- Aufgaben */
static int collectTaskBlocks(struct Task *t, Block *out, int maxOut, ULONG *totalOut)
{
	int count = 0;
	ULONG total = 0;
	struct MemList *ml;
	if (!t) return 0;
	ml = (struct MemList *)t->tc_MemEntry.lh_Head;
	while (ml && (struct Node *)ml->ml_Node.ln_Succ && count < maxOut) {
		UWORD n = ml->ml_NumEntries, i;
		if (n > 64) break;
		for (i = 0; i < n && count < maxOut; i++) {
			ULONG a = (ULONG)ml->ml_ME[i].me_Un.meu_Addr;
			ULONG l = ml->ml_ME[i].me_Length;
			if (l == 0) continue;
			if (!rangeInRam(a, l)) continue;
			out[count].addr = a; out[count].len = l; total += l; count++;
		}
		ml = (struct MemList *)ml->ml_Node.ln_Succ;
	}
	if (totalOut) *totalOut = total;
	return count;
}

static void copyTaskName(struct Task *t, char *dst, int max)
{
	const char *n = (const char *)t->tc_Node.ln_Name;
	if (n) copyStr(dst, n, max); else copyStr(dst, "(unbenannt)", max);
}

static void addTaskInfo(struct Task *t, int isSelf)
{
	int i;
	Block blk[MAX_TASK_BLOCKS];
	ULONG total = 0;
	if (!t || taskCount >= MAX_TASKS) return;
	for (i = 0; i < taskCount; i++) if (tasks[i].task == t) return;
	tasks[taskCount].task = t;
	copyTaskName(t, tasks[taskCount].name, 20);
	tasks[taskCount].type = t->tc_Node.ln_Type;
	tasks[taskCount].state = t->tc_State;
	tasks[taskCount].pri = t->tc_Node.ln_Pri;
	tasks[taskCount].isSelf = isSelf;
	{
		int nb = collectTaskBlocks(t, blk, MAX_TASK_BLOCKS, &total);
		tasks[taskCount].blockCount = nb;
		tasks[taskCount].memSize = total;
	}
	taskCount++;
}

static void refreshTasks(void)
{
	struct Task *t;
	int selfIdx = 0;
	taskCount = 0;
	Forbid();
	selfIdx = taskCount;
	addTaskInfo(SysBase->ThisTask, 1);
	t = (struct Task *)SysBase->TaskReady.lh_Head;
	while (t && (struct Node *)t->tc_Node.ln_Succ && taskCount < MAX_TASKS) {
		addTaskInfo(t, t == SysBase->ThisTask);
		t = (struct Task *)t->tc_Node.ln_Succ;
	}
	t = (struct Task *)SysBase->TaskWait.lh_Head;
	while (t && (struct Node *)t->tc_Node.ln_Succ && taskCount < MAX_TASKS) {
		addTaskInfo(t, t == SysBase->ThisTask);
		t = (struct Task *)t->tc_Node.ln_Succ;
	}
	Permit();
	if (selfIdx < taskCount) ownBlockCount = collectTaskBlocks(SysBase->ThisTask, ownBlocks, MAX_TASK_BLOCKS, NULL);
	if (taskSel >= taskCount) taskSel = taskCount ? taskCount - 1 : 0;
	/* Demo-Ziel bevorzugen, falls noch keine Scan-Aufgabe gewaehlt */
	if (!scanTask) {
		int i;
		for (i = 0; i < taskCount; i++) {
			if (ciEq(tasks[i].name[0], 'h') && strstr(tasks[i].name, "HexLabDemo")) {
				scanTask = tasks[i].task; copyStr(scanTaskName, tasks[i].name, 20); break;
			}
		}
	}
}

static void launchDemo(void)
{
	BPTR seg;
	struct MsgPort *mp;
	seg = LoadSeg((STRPTR)"DF0:HexLabDemo");
	DBG(seg ? "Demo: LoadSeg ok\n" : "Demo: LoadSeg fehlgeschlagen\n");
	if (!seg) { demoStarted = 0; return; }
	DBG("Demo: rufe CreateProc\n");
	mp = CreateProc((STRPTR)"HexLabDemo", 0, seg, 4096);
	DBG(mp ? "Demo: CreateProc ok\n" : "Demo: CreateProc fehlgeschlagen\n");
	if (mp) demoStarted = 1;
	else { UnLoadSeg(seg); demoStarted = 0; }
}

/*--------------------------------------------------------------- Scan-Engine */
static void bitsClear(void) { memset(candBits, 0, SNAP_MAX / 8); }
static int bitGet(ULONG i) { return (candBits[i >> 3] >> (i & 7)) & 1; }
static void bitSet(ULONG i) { candBits[i >> 3] |= (UBYTE)(1 << (i & 7)); }
static void bitClr(ULONG i) { candBits[i >> 3] &= (UBYTE)~(1 << (i & 7)); }

static int getScopeBlocks(ScopeBlocks *sb)
{
	int i;
	sb->count = 0; sb->total = 0;
	if (scopeType == SCOPE_WINDOW) {
		if (!rangeInRam(winBase, winLen)) return 0;
		sb->b[0].addr = winBase; sb->b[0].len = winLen; sb->off[0] = 0; sb->count = 1; sb->total = winLen;
		return 1;
	}
	if (scopeType == SCOPE_TASK) {
		Block blk[MAX_TASK_BLOCKS];
		int nb, j;
		if (!scanTask) return 0;
		Forbid();
		nb = collectTaskBlocks(scanTask, blk, MAX_TASK_BLOCKS, NULL);
		Permit();
		if (nb <= 0) return 0;
		for (j = 0; j < nb; j++) {
			sb->b[j] = blk[j]; sb->off[j] = sb->total; sb->total += blk[j].len;
			if (sb->total > SNAP_MAX) return -1;
		}
		sb->count = nb;
		return 1;
	}
	return 0;
}

static int offsetToAddr(const ScopeBlocks *sb, ULONG off, ULONG *addr)
{
	int j;
	for (j = 0; j < sb->count; j++) {
		if (off >= sb->off[j] && off < sb->off[j] + sb->b[j].len) { *addr = sb->b[j].addr + (off - sb->off[j]); return 1; }
	}
	return 0;
}

static int addrToOffset(const ScopeBlocks *sb, ULONG addr, ULONG *off)
{
	int j;
	for (j = 0; j < sb->count; j++) {
		if (addr >= sb->b[j].addr && addr < sb->b[j].addr + sb->b[j].len) { *off = sb->off[j] + (addr - sb->b[j].addr); return 1; }
	}
	return 0;
}

/* Kandidatenstatus fuer Hex-Ansicht: liefert 1 und alt/neu, wenn Adresse Kandidat ist */
static int scanAddrCandidate(ULONG addr, ULONG *oldOut, ULONG *newOut)
{
	if (!scanHasFirst) return 0;
	if (scopeType == SCOPE_ALL) {
		ULONG lo = 0, hi = candCount;
		while (lo < hi) {
			ULONG mid = (lo + hi) >> 1;
			if (cands[mid].addr == addr) {
				int ok = 0; ULONG cur = viewVal(addr, scanW, &ok);
				*oldOut = cands[mid].prev; *newOut = ok ? cur : 0; return 1;
			}
			if (cands[mid].addr < addr) lo = mid + 1; else hi = mid;
		}
		return 0;
	}
	if (snapValid) {
		ULONG off;
		if (addrToOffset(&snapBlocks, addr, &off) && bitGet(off)) {
			int ok = 0; ULONG cur = viewVal(addr, scanW, &ok);
			*oldOut = (off + (ULONG)scanW <= SNAP_MAX) ? readBE(snapBuf + off, scanW) : 0;
			*newOut = ok ? cur : 0; return 1;
		}
	}
	return 0;
}

/* Schnelle Variante fuer die Hervorhebung: nur Ja/Nein, ohne alte/neue Werte zu lesen. */
static int scanIsCandidateAddr(ULONG addr)
{
	if (!scanHasFirst) return 0;
	if (scopeType == SCOPE_ALL) {
		ULONG lo = 0, hi = candCount;
		while (lo < hi) {
			ULONG mid = (lo + hi) >> 1;
			if (cands[mid].addr == addr) return 1;
			if (cands[mid].addr < addr) lo = mid + 1; else hi = mid;
		}
		return 0;
	}
	if (snapValid) {
		ULONG off;
		if (addrToOffset(&snapBlocks, addr, &off) && bitGet(off)) return 1;
	}
	return 0;
}

static int hitIndexToAddr(ULONG idx, ULONG *addr, ULONG *oldv, ULONG *newv)
{
	if (scopeType == SCOPE_ALL) {
		int ok;
		if (idx >= candCount) return 0;
		*addr = cands[idx].addr; *oldv = cands[idx].prev; *newv = viewVal(cands[idx].addr, scanW, &ok);
		return 1;
	}
	if (!snapValid) return 0;
	{
		ULONG seen = 0, off = 0, total = snapBlocks.total;
		ULONG i;
		for (i = 0; i < total; i++) {
			if (bitGet(i)) {
				if (seen == idx) {
					int ok;
					if (!offsetToAddr(&snapBlocks, i, addr)) return 0;
					*oldv = readBE(snapBuf + i, scanW);
					*newv = viewVal(*addr, scanW, &ok);
					return 1;
				}
				seen++;
			}
		}
	}
	return 0;
}

/* Sammelt Treffer idxStart..idxStart+count-1 fuer die Anzeige. */
static int collectHits(ULONG idxStart, int count, ULONG *addrs, ULONG *olds, ULONG *news)
{
	ULONG seen = 0, i;
	int n = 0;
	if (!scanHasFirst) return 0;
	if (scopeType == SCOPE_ALL) {
		for (i = idxStart; i < candCount && n < count; i++) {
			int ok;
			addrs[n] = cands[i].addr; olds[n] = cands[i].prev; news[n] = viewVal(cands[i].addr, scanW, &ok); n++;
		}
		return n;
	}
	if (!snapValid) return 0;
	for (i = 0; i < snapBlocks.total && n < count; i++) {
		if (bitGet(i)) {
			if (seen >= idxStart) {
				ULONG a; int ok;
				if (offsetToAddr(&snapBlocks, i, &a)) {
					addrs[n] = a; olds[n] = readBE(snapBuf + i, scanW); news[n] = viewVal(a, scanW, &ok); n++;
				}
			}
			seen++;
		}
	}
	return n;
}

static int parseFirstCond(const char *input, ScanCond *c, int allowUnknown)
{
	char buf[80]; char *p = buf; int i = 0;
	ULONG a, b; char *dots;
	while (*input == ' ') input++;
	if (!*input) {
		if (allowUnknown) { c->kind = COND_UNKNOWN; return 1; }
		return 0;
	}
	while (input[i] && i < 79) { buf[i] = input[i]; i++; }
	buf[i] = 0;
	while (i > 0 && buf[i - 1] == ' ') buf[--i] = 0;
	c->kind = COND_EQ; c->v1 = 0; c->v2 = 0;
	if (p[0] == '!' && p[1] == '=') { c->kind = COND_NE; p += 2; }
	else if (p[0] == '>') { c->kind = COND_GT; p += 1; }
	else if (p[0] == '<') { c->kind = COND_LT; p += 1; }
	else if (p[0] == '=') { c->kind = COND_EQ; p += 1; }
	else {
		dots = strstr(p, "..");
		if (dots) {
			*dots = 0;
			if (!parseSignedNum(p, &a, scanW) || !parseSignedNum(dots + 2, &b, scanW)) return 0;
			c->kind = COND_RANGE; c->v1 = a; c->v2 = b; return 1;
		}
	}
	if (c->kind == COND_RANGE || c->kind == COND_GT || c->kind == COND_LT || c->kind == COND_EQ || c->kind == COND_NE) {
		dots = strstr(p, "..");
		if (dots && c->kind == COND_EQ) {
			*dots = 0;
			if (!parseSignedNum(p, &a, scanW) || !parseSignedNum(dots + 2, &b, scanW)) return 0;
			c->kind = COND_RANGE; c->v1 = a; c->v2 = b; return 1;
		}
	}
	if (!parseSignedNum(p, &a, scanW)) return 0;
	c->v1 = a;
	return 1;
}

static int parseNextCond(const char *input, ScanCond *c)
{
	char buf[80]; char *p = buf; int i = 0;
	while (*input == ' ') input++;
	if (!*input) return 0;
	while (input[i] && i < 79) { buf[i] = input[i]; i++; }
	buf[i] = 0;
	while (i > 0 && buf[i - 1] == ' ') buf[--i] = 0;
	c->v1 = 0; c->v2 = 0;
	if (ciEq(p[0], 'c') && !p[1]) { c->kind = COND_CHANGED; return 1; }
	if (ciEq(p[0], 'u') && !p[1]) { c->kind = COND_UNCHANGED; return 1; }
	if (p[0] == '>') { c->kind = COND_PREV_GT; return 1; }
	if (p[0] == '<') { c->kind = COND_PREV_LT; return 1; }
	if (p[0] == '!' && p[1] == '=') {
		if (!parseSignedNum(p + 2, &c->v1, scanW)) return 0;
		c->kind = COND_NE; return 1;
	}
	if (p[0] == '=') {
		if (!parseSignedNum(p + 1, &c->v1, scanW)) return 0;
		c->kind = COND_EQ; return 1;
	}
	if (ciEq(p[0], 'g') && !p[1]) { c->kind = COND_PREV_GT; return 1; }
	if (ciEq(p[0], 'k') && !p[1]) { c->kind = COND_PREV_LT; return 1; }
	if (ciEq(p[0], 'v') && !p[1]) { c->kind = COND_CHANGED; return 1; }
	if (ciEq(p[0], 'g') && ciEq(p[1], 'l') && ciEq(p[2], 'e') && ciEq(p[3], 'i') && ciEq(p[4], 'c') && ciEq(p[5], 'h') && !p[6]) { c->kind = COND_EQ; return 1; }
	return 0;
}

static int matchFirst(ULONG v, const ScanCond *c)
{
	int cmp;
	if (c->kind == COND_UNKNOWN) return 1;
	if (scopeType == SCOPE_ALL && c->kind == COND_UNKNOWN) return 0;
	if (c->kind == COND_EQ) return cmpVals(v, c->v1, scanW, scanSigned) == 0;
	if (c->kind == COND_NE) return cmpVals(v, c->v1, scanW, scanSigned) != 0;
	if (c->kind == COND_GT) return cmpVals(v, c->v1, scanW, scanSigned) > 0;
	if (c->kind == COND_LT) return cmpVals(v, c->v1, scanW, scanSigned) < 0;
	if (c->kind == COND_RANGE) {
		return cmpVals(v, c->v1, scanW, scanSigned) >= 0 && cmpVals(v, c->v2, scanW, scanSigned) <= 0;
	}
	return 0;
}

static int matchNext(ULONG cur, ULONG prev, const ScanCond *c)
{
	int cmp;
	if (c->kind == COND_CHANGED) return cur != prev;
	if (c->kind == COND_UNCHANGED) return cur == prev;
	if (c->kind == COND_PREV_GT) return cmpVals(cur, prev, scanW, scanSigned) > 0;
	if (c->kind == COND_PREV_LT) return cmpVals(cur, prev, scanW, scanSigned) < 0;
	if (c->kind == COND_EQ) return cmpVals(cur, c->v1, scanW, scanSigned) == 0;
	if (c->kind == COND_NE) return cmpVals(cur, c->v1, scanW, scanSigned) != 0;
	cmp = 0;
	return cmp;
}

static void condToString(const ScanCond *c, int isNext, char *out)
{
	char a[24], b[24];
	if (isNext) {
		if (c->kind == COND_CHANGED) { copyStr(out, "geändert", 40); return; }
		if (c->kind == COND_UNCHANGED) { copyStr(out, "unverändert", 40); return; }
		if (c->kind == COND_PREV_GT) { copyStr(out, "größer als vorher", 40); return; }
		if (c->kind == COND_PREV_LT) { copyStr(out, "kleiner als vorher", 40); return; }
		if (c->kind == COND_EQ) { sprintf(out, "= $%lX", (unsigned long)c->v1); return; }
		if (c->kind == COND_NE) { sprintf(out, "!= $%lX", (unsigned long)c->v1); return; }
	} else {
		if (c->kind == COND_UNKNOWN) { copyStr(out, "unbekannt", 40); return; }
		sprintf(a, "$%lX", (unsigned long)c->v1); sprintf(b, "$%lX", (unsigned long)c->v2);
		if (c->kind == COND_EQ) sprintf(out, "= %s", a);
		else if (c->kind == COND_NE) sprintf(out, "!= %s", a);
		else if (c->kind == COND_GT) sprintf(out, "> %s", a);
		else if (c->kind == COND_LT) sprintf(out, "< %s", a);
		else if (c->kind == COND_RANGE) sprintf(out, "%s..%s", a, b);
		else strcpy(out, "?");
	}
}

static const char *widthName(int w, int sgn)
{
	if (w == 1) return sgn ? "s8" : "u8";
	if (w == 2) return sgn ? "s16" : "u16";
	return sgn ? "s32" : "u32";
}

static void doResetScan(void)
{
	scanHasFirst = 0; scanHits = 0; scanSel = 0; scanResultScroll = 0; candCount = 0;
	bitsClear();
	snapValid = 0; snapBlocks.count = 0; snapBlocks.total = 0;
	hasLastFirst = 0; hasLastFilter = 0;
	scanInfo[0] = 0;
}

static void doFirstScan(const char *input)
{
	ScanCond c;
	int w = scanW, sgn = scanSigned;
	ScopeBlocks sb;
	int nb;
	ULONG total, hits = 0, count, addr;
	int overflow = 0, ok = 0;
	if (!parseFirstCond(input, &c, scopeType != SCOPE_ALL)) {
		setStatus(3, "Ungültige Bedingung. Beispiel: =100, '>100', '<50', '10..200', leer = unbekannt (nicht bei Gesamt-RAM).");
		return;
	}
	if (scopeType == SCOPE_ALL) {
		int r;
		Forbid();
		count = 0;
		for (r = 0; r < regionCount && !overflow; r++) {
			ULONG a = regions[r].start;
			ULONG rem = a % (ULONG)w;
			if (rem) a += (ULONG)w - rem;
			for (; a + (ULONG)w <= regions[r].end; a += (ULONG)w) {
				ULONG v;
				if (ownAddr(a)) continue;
				v = (w == 1) ? *(volatile UBYTE *)a : (w == 2 ? (ULONG)(*(volatile UWORD *)a) : (ULONG)(*(volatile ULONG *)a));
				if (matchFirst(v, &c)) {
					if (count >= MAX_CANDS) { overflow = 1; break; }
					cands[count].addr = a; cands[count].prev = v; count++;
				}
			}
		}
		Permit();
		if (overflow) {
			doResetScan();
			setStatus(3, "Zu viele Treffer (mehr als %ld) im ganzen RAM - Aufgabe oder Fenster als Bereich wählen.", (long)MAX_CANDS);
			return;
		}
		candCount = count; scanHasFirst = 1; scanHits = count; scanSel = 0; scanResultScroll = 0;
		snapValid = 0; snapBlocks.count = 0; snapBlocks.total = 0;
		lastFirstCond = c; hasLastFirst = 1; hasLastFilter = 0;
		condToString(&c, 0, scanInfo);
		setStatus(count ? 1 : 2, "Erster Scan (Gesamt-RAM, %s): %lu Treffer.", widthName(w, sgn), (unsigned long)count);
		return;
	}
	nb = getScopeBlocks(&sb);
	if (nb == 0) { setStatus(3, "Kein gültiger Bereich. Bei Aufgabe: zuerst unter F4 eine Aufgabe wählen; bei Fenster: gültiges RAM-Fenster."); return; }
	if (nb < 0) { setStatus(3, "Die gewählte Aufgabe belegt mehr als %ld KiB - bitte den Bereich 'Fenster' verwenden.", (long)(SNAP_MAX / 1024)); return; }
	Forbid();
	total = sb.total;
	{
		int j;
		for (j = 0; j < sb.count; j++) memcpy(snapBuf + sb.off[j], (APTR)sb.b[j].addr, sb.b[j].len);
	}
	bitsClear();
	hits = 0;
	{
		int j; ULONG i;
		for (j = 0; j < sb.count; j++) {
			UBYTE *p = snapBuf + sb.off[j];
			ULONG len = sb.b[j].len;
			ULONG off = 0;
			ULONG rem = (sb.b[j].addr) % (ULONG)w;
			if (rem) off = (ULONG)w - rem;
			for (i = off; i + (ULONG)w <= len; i += (ULONG)w) {
				ULONG v = readBE(p + i, w);
				if (matchFirst(v, &c)) { bitSet(sb.off[j] + i); hits++; }
			}
		}
	}
	Permit();
	snapBlocks = sb; snapValid = 1; scanHasFirst = 1; scanHits = hits; scanSel = 0; scanResultScroll = 0;
	lastFirstCond = c; hasLastFirst = 1; hasLastFilter = 0;
	condToString(&c, 0, scanInfo);
	setStatus(hits ? 1 : 2, "Erster Scan (%s, %ld Bytes): %lu Treffer.", widthName(w, sgn), (long)total, (unsigned long)hits);
}

static void doNextScan(const char *input, int haveInput)
{
	ScanCond c;
	int w = scanW, sgn = scanSigned;
	ULONG hits = 0, i;
	if (!haveInput) {
		setStatus(3, "Filter angeben: c = geändert, u = unverändert, > oder < (gegen vorher), =Wert, !=Wert.");
		return;
	}
	if (!parseNextCond(input, &c)) {
		setStatus(3, "Ungültiger Filter. Beispiele: c, u, >, <, =100, !=0 (Groß/klein egal).");
		return;
	}
	if (!scanHasFirst) {
		/* Snapshot geladen? Dann alle ausgerichteten Stellen als Kandidaten anlegen. */
		if (scopeType == SCOPE_WINDOW && snapValid && snapBlocks.count == 1) {
			bitsClear();
			for (i = 0; i + (ULONG)w <= snapBlocks.total; i += (ULONG)w) {
				ULONG rem = (snapBlocks.b[0].addr + i) % (ULONG)w;
				if (!rem) bitSet(i);
			}
			scanHasFirst = 1;
		} else if (scopeType == SCOPE_TASK && snapValid) {
			int j;
			bitsClear();
			for (j = 0; j < snapBlocks.count; j++) {
				for (i = 0; i + (ULONG)w <= snapBlocks.b[j].len; i += (ULONG)w) {
					if (((snapBlocks.b[j].addr + i) % (ULONG)w) == 0) bitSet(snapBlocks.off[j] + i);
				}
			}
			scanHasFirst = 1;
		} else {
			setStatus(3, "Noch kein erster Scan vorhanden - zuerst 'n' drücken (oder mit 'L' einen Snapshot laden).");
			return;
		}
	}
	if (scopeType == SCOPE_ALL) {
		ULONG n = 0;
		Forbid();
		for (i = 0; i < candCount; i++) {
			ULONG a = cands[i].addr, cur;
			if (!rangeInRam(a, (ULONG)w)) continue;
			cur = (w == 1) ? *(volatile UBYTE *)a : (w == 2 ? (ULONG)(*(volatile UWORD *)a) : (ULONG)(*(volatile ULONG *)a));
			if (matchNext(cur, cands[i].prev, &c)) {
				cands[n].addr = a; cands[n].prev = cur; n++;
			}
		}
		Permit();
		candCount = n; hits = n;
	} else {
		if (!snapValid || snapBlocks.count == 0) { setStatus(3, "Keine Baseline vorhanden."); return; }
		Forbid();
		{
			int j;
			for (j = 0; j < snapBlocks.count; j++) {
				UBYTE *live = (UBYTE *)snapBlocks.b[j].addr;
				ULONG len = snapBlocks.b[j].len;
				for (i = 0; i + (ULONG)w <= len; i += (ULONG)w) {
					ULONG goff = snapBlocks.off[j] + i;
					if (!bitGet(goff)) continue;
					{
						ULONG cur = readBE(live + i, w), prev = readBE(snapBuf + goff, w);
						if (matchNext(cur, prev, &c)) { writeBE(snapBuf + goff, w, cur); hits++; }
						else bitClr(goff);
					}
				}
			}
		}
		Permit();
	}
	scanHits = hits;
	if (scanSel >= (int)hits) scanSel = hits ? (int)hits - 1 : 0;
	lastFilterCond = c; hasLastFilter = 1;
	condToString(&c, 1, scanInfo);
	setStatus(hits ? 1 : 2, "Filter (%s, %s): %lu Treffer.", widthName(w, sgn), scanInfo, (unsigned long)hits);
}

/*--------------------------------------------------------------- Snapshot-Dateien */
typedef struct {
	char magic[4];
	ULONG version;
	ULONG base;
	ULONG len;
	ULONG flags;
	char label[32];
} SnapHdr;

static void makeSnapPath(const char *in, char *out, int max)
{
	char name[64];
	int i = 0, hasDot = 0, hasColon = 0;
	while (*in == ' ') in++;
	while (in[i] && i < 50) { name[i] = in[i]; if (in[i] == ':' || in[i] == '/') hasColon = 1; if (in[i] == '.') hasDot = 1; i++; }
	name[i] = 0;
	while (i > 0 && name[i - 1] == ' ') name[--i] = 0;
	if (hasColon) { copyStr(out, name, max); return; }
	if (!i) copyStr(name, "snap", 50);
	if (!hasDot) appendStr(name, ".snap", 64);
	copyStr(out, "DF0:Snapshots/", max);
	appendStr(out, name, max);
}

static void doSaveSnapshot(const char *input)
{
	BPTR f;
	SnapHdr h;
	LONG wr;
	char path[96];
	if (!(snapValid && snapBlocks.count == 1 && scopeType == SCOPE_WINDOW)) {
		setStatus(3, "Zum Speichern zuerst einen Scan im Bereich 'Fenster' ausführen (Baseline) oder einen Snapshot laden.");
		return;
	}
	makeSnapPath(input, path, 96);
	/* Verzeichnis erst beim Speichern anlegen, damit reines Starten/Betrachten die
	   mitgelieferte Diskette nicht als "geändert" markiert. */
	if (strncmp(path, "DF0:Snapshots/", 14) == 0) CreateDir((STRPTR)"DF0:Snapshots");
	f = Open((STRPTR)path, MODE_NEWFILE);
	if (!f) { setStatus(3, "Snapshot konnte nicht angelegt werden: %s", path); return; }
	memcpy(h.magic, "HXSN", 4); h.version = 1; h.base = snapBlocks.b[0].addr; h.len = snapBlocks.b[0].len;
	h.flags = 0; memset(h.label, 0, sizeof(h.label)); copyStr(h.label, "HexLab Snapshot", 32);
	wr = Write(f, &h, (LONG)sizeof(h));
	if (wr == (LONG)sizeof(h)) wr = Write(f, snapBuf, (LONG)h.len);
	Close(f);
	if (wr != (LONG)h.len) { setStatus(3, "Schreiben von %s fehlgeschlagen.", path); return; }
	setStatus(1, "Snapshot gespeichert: %s (%ld Bytes ab $%08lX).", path, (long)h.len, (unsigned long)h.base);
}

static void doLoadSnapshot(const char *input)
{
	BPTR f;
	SnapHdr h;
	LONG rd;
	char path[96];
	makeSnapPath(input, path, 96);
	f = Open((STRPTR)path, MODE_OLDFILE);
	if (!f) { setStatus(3, "Snapshot nicht gefunden: %s", path); return; }
	rd = Read(f, &h, (LONG)sizeof(h));
	if (rd != (LONG)sizeof(h) || memcmp(h.magic, "HXSN", 4) != 0 || h.version != 1 || h.len == 0 || h.len > SNAP_MAX) {
		Close(f); setStatus(3, "%s ist keine gültige HexLab-Snapshot-Datei (oder zu groß).", path); return;
	}
	rd = Read(f, fileBuf, (LONG)h.len);
	Close(f);
	if (rd != (LONG)h.len) { setStatus(3, "Snapshot-Datei unvollständig: %s", path); return; }
	/* Datei-Puffer und Baseline fuellen */
	memcpy(snapBuf, fileBuf, h.len);
	fileLoaded = 1; fileBase = h.base; fileLen = h.len; copyStr(fileName, path, 48);
	snapBlocks.count = 1; snapBlocks.b[0].addr = h.base; snapBlocks.b[0].len = h.len; snapBlocks.off[0] = 0; snapBlocks.total = h.len;
	snapValid = 1; scanHasFirst = 0;
	scanHits = 0; scanSel = 0; scanResultScroll = 0; candCount = 0; bitsClear();
	scopeType = SCOPE_WINDOW; winBase = h.base; winLen = h.len;
	viewFile = 1; hexCursor = h.base; hexPageBase = h.base & ~0xFUL;
	hasLastFirst = 0; hasLastFilter = 0; scanInfo[0] = 0;
	setStatus(1, "Snapshot geladen: %s (%ld Bytes, Basis $%08lX). 'f' filtert gegen das Live-RAM.", path, (long)h.len, (unsigned long)h.base);
}

/*--------------------------------------------------------------- Muster: Parser */
static void trimLine(char *s)
{
	int n = (int)strlen(s);
	while (n > 0 && (s[n - 1] == ' ' || s[n - 1] == '\t' || s[n - 1] == '\r' || s[n - 1] == '\n')) s[--n] = 0;
}

static int typeSize(UBYTE t)
{
	if (t == FT_U8 || t == FT_S8 || t == FT_CHAR) return 1;
	if (t == FT_U16 || t == FT_S16) return 2;
	return 4;
}

static void finishPattern(Pattern *p)
{
	UBYTE mask[MAX_PAT_BYTES], bytes[MAX_PAT_BYTES];
	int i, f, b, bestLen = 0, bestOff = 0, curLen = 0, curOff = 0;
	memset(mask, 0, sizeof(mask)); memset(bytes, 0, sizeof(bytes));
	for (f = 0; f < p->nfields; f++) {
		PatField *pf = &p->fields[f];
		if (!pf->isFixed) continue;
		if (pf->isFixed == 1) {
			int w = typeSize(pf->type);
			for (b = 0; b < w && pf->off + b < MAX_PAT_BYTES; b++) {
				bytes[pf->off + b] = (UBYTE)(pf->fixedVal >> (8 * (w - 1 - b)));
				mask[pf->off + b] = 1;
			}
		} else {
			for (b = 0; b < pf->fixedStrLen && pf->off + b < MAX_PAT_BYTES; b++) {
				bytes[pf->off + b] = pf->fixedStr[b]; mask[pf->off + b] = 1;
			}
		}
	}
	for (i = 0; i < (int)p->size && i < MAX_PAT_BYTES; i++) {
		if (mask[i]) { if (curLen == 0) curOff = i; curLen++; if (curLen > bestLen) { bestLen = curLen; bestOff = curOff; } }
		else curLen = 0;
	}
	if (bestLen > 32) bestLen = 32;
	p->hasAnchor = bestLen > 0 ? 1 : 0;
	p->anchorOff = (UWORD)bestOff; p->anchorLen = (UWORD)bestLen;
	for (i = 0; i < bestLen; i++) p->anchor[i] = bytes[bestOff + i];
}

/* Parst Mustertext (zeilenweise). Rueckgabe: Anzahl neuer Muster oder -1 bei Fehler. */
static int parsePatterns(const char *text, int maxNew, char *errOut)
{
	int added = 0;
	int state = 0; /* 0 aussen, 1 in struct */
	int i;
	Pattern *p = NULL;
	char line[200];
	const char *s = text;
	int lineNo = 0;
	while (*s) {
		int n = 0;
		while (*s && *s != '\n' && n < 199) line[n++] = *s++;
		if (*s == '\n') s++;
		line[n] = 0; lineNo++;
		/* Kommentar entfernen (nicht in Anfuehrungszeichen) */
		{
			int inq = 0;
			for (i = 0; i < n; i++) {
				if (line[i] == '"') inq = !inq;
				if (line[i] == '#' && !inq) { line[i] = 0; break; }
			}
		}
		trimLine(line);
		{
			char *q = line;
			while (*q == ' ' || *q == '\t') q++;
			if (!*q) continue;
			if (state == 0) {
				if (strncmp(q, "struct", 6) == 0 && (q[6] == ' ' || q[6] == '\t')) {
					char *nm = q + 7; int k = 0;
					while (*nm == ' ' || *nm == '\t') nm++;
					if (patCount >= MAX_PATTERNS || added >= maxNew) { if (errOut) sprintf(errOut, "zu viele Muster (max. %d)", MAX_PATTERNS); return -1; }
					p = &pats[patCount];
					memset(p, 0, sizeof(Pattern));
					while (*nm && *nm != ' ' && *nm != '\t' && *nm != '{' && k < 19) p->name[k++] = *nm++;
					p->name[k] = 0;
					while (*nm == ' ' || *nm == '\t') nm++;
					if (*nm != '{') { if (errOut) sprintf(errOut, "Zeile %d: '{' nach struct-Name erwartet", lineNo); return -1; }
					if (!p->name[0]) { if (errOut) sprintf(errOut, "Zeile %d: Muster ohne Namen", lineNo); return -1; }
					state = 1;
				} else { if (errOut) sprintf(errOut, "Zeile %d: 'struct Name {' erwartet", lineNo); return -1; }
			} else {
				if (*q == '}') {
					if (p->nfields == 0 || p->size == 0) { if (errOut) sprintf(errOut, "Zeile %d: Muster '%s' ohne Felder", lineNo, p->name); return -1; }
					finishPattern(p);
					patCount++; added++; state = 0; p = NULL;
					continue;
				}
				{
					/* Feld: name: typ[N] [= wert] ; */
					char fname[20], tname[16];
					int fi = 0, ti = 0, cnt = 1;
					UBYTE ftype = 0; ULONG fval = 0; UBYTE isFixed = 0; UBYTE fstr[24]; int fstrLen = 0;
					char *z = q;
					if (p->nfields >= MAX_FIELDS) { if (errOut) sprintf(errOut, "Zeile %d: zu viele Felder (max. %d)", lineNo, MAX_FIELDS); return -1; }
					while (*z && *z != ':' && *z != ' ' && *z != '\t' && fi < 19) fname[fi++] = *z++;
					fname[fi] = 0;
					while (*z == ' ' || *z == '\t') z++;
					if (*z != ':') { if (errOut) sprintf(errOut, "Zeile %d: 'name: typ' erwartet", lineNo); return -1; }
					z++;
					while (*z == ' ' || *z == '\t') z++;
					while (*z && ((*z >= 'a' && *z <= 'z') || (*z >= '0' && *z <= '9')) && ti < 15) tname[ti++] = *z++;
					tname[ti] = 0;
					if (!strcmp(tname, "u8")) ftype = FT_U8;
					else if (!strcmp(tname, "s8")) ftype = FT_S8;
					else if (!strcmp(tname, "u16")) ftype = FT_U16;
					else if (!strcmp(tname, "s16")) ftype = FT_S16;
					else if (!strcmp(tname, "u32")) ftype = FT_U32;
					else if (!strcmp(tname, "s32")) ftype = FT_S32;
					else if (!strcmp(tname, "char")) ftype = FT_CHAR;
					else { if (errOut) sprintf(errOut, "Zeile %d: unbekannter Typ '%s' (u8,s8,u16,s16,u32,s32,char)", lineNo, tname); return -1; }
					while (*z == ' ' || *z == '\t') z++;
					if (*z == '[') {
						z++; cnt = 0;
						while (*z >= '0' && *z <= '9') { cnt = cnt * 10 + (*z - '0'); z++; }
						while (*z == ' ' || *z == '\t') z++;
						if (*z != ']' || cnt <= 0 || cnt > 64) { if (errOut) sprintf(errOut, "Zeile %d: ungültige Feldgröße", lineNo); return -1; }
						z++;
					}
					if (ftype == FT_CHAR) {
						Pattern *pp = p;
						UWORD off = pp->size, len = (UWORD)cnt;
						if (off + len > MAX_PAT_BYTES) { if (errOut) sprintf(errOut, "Zeile %d: Muster '%s' größer als %d Bytes", lineNo, pp->name, MAX_PAT_BYTES); return -1; }
						while (*z == ' ' || *z == '\t') z++;
						if (*z == '=') {
							z++; while (*z == ' ' || *z == '\t') z++;
							if (*z == '"') {
								z++; isFixed = 2;
								while (*z && *z != '"' && fstrLen < 23) fstr[fstrLen++] = (UBYTE)*z++;
								if (*z != '"') { if (errOut) sprintf(errOut, "Zeile %d: Anfuehrungszeichen fehlt", lineNo); return -1; }
								if (fstrLen != (int)len) { if (errOut) sprintf(errOut, "Zeile %d: fester Text muss genau %d Zeichen haben", lineNo, (int)len); return -1; }
							} else { if (errOut) sprintf(errOut, "Zeile %d: char[N]-Festwert nur als \"Text\"", lineNo); return -1; }
						}
						if (p->nfields >= MAX_FIELDS) return -1;
						{
							PatField *pf = &p->fields[p->nfields];
							memset(pf, 0, sizeof(PatField));
							copyStr(pf->name, fname, 18); pf->type = ftype; pf->count = (UWORD)cnt; pf->off = off; pf->len = len;
							pf->isFixed = isFixed; pf->fixedStrLen = (UWORD)fstrLen; if (fstrLen) memcpy(pf->fixedStr, fstr, fstrLen);
							p->size = (UWORD)(off + len); p->nfields++;
						}
					} else {
						int w = typeSize(ftype);
						UWORD off, len;
						while (*z == ' ' || *z == '\t') z++;
						len = (UWORD)(w * cnt);
						off = p->size;
						if (off + len > MAX_PAT_BYTES) { if (errOut) sprintf(errOut, "Zeile %d: Muster '%s' größer als %d Bytes", lineNo, p->name, MAX_PAT_BYTES); return -1; }
						if (*z == '=') {
							if (cnt != 1) { if (errOut) sprintf(errOut, "Zeile %d: Festwert nur für einzelne Zahlenfelder", lineNo); return -1; }
							z++; while (*z == ' ' || *z == '\t') z++;
							{
								char vbuf[32]; int vi = 0;
								while (*z && *z != ' ' && *z != '\t' && *z != ';' && vi < 31) vbuf[vi++] = *z++;
								vbuf[vi] = 0;
								if (!parseSignedNum(vbuf, &fval, w)) { if (errOut) sprintf(errOut, "Zeile %d: ungültiger Festwert '%s'", lineNo, vbuf); return -1; }
								isFixed = 1;
							}
						}
						{
							PatField *pf = &p->fields[p->nfields];
							memset(pf, 0, sizeof(PatField));
							copyStr(pf->name, fname, 18); pf->type = ftype; pf->count = (UWORD)cnt; pf->off = off; pf->len = len;
							pf->isFixed = isFixed; pf->fixedVal = fval;
							p->size = (UWORD)(off + len); p->nfields++;
						}
					}
				}
			}
		}
	}
	if (state == 1) { if (errOut) sprintf(errOut, "Muster '%s' nicht mit '}' abgeschlossen", p ? p->name : "?"); return -1; }
	return added;
}

static const char *builtinPatterns =
	"# HexLab-Muster (eingebaut). Format: struct Name { feld: typ[N] [= festwert]; };\n"
	"struct DemoWerte {\n"
	"  magic: u32 = $484C4142;\n"
	"  health: u32;\n"
	"  score: u32;\n"
	"  ticks: u32;\n"
	"  name: char[16];\n"
	"};\n"
	"struct ExecMemHeader {\n"
	"  ln_Succ: u32;\n"
	"  ln_Pred: u32;\n"
	"  ln_Type: u8 = 10;\n"
	"  ln_Pri: u8;\n"
	"  ln_Name: u32;\n"
	"  mh_Attributes: u16;\n"
	"  mh_First: u32;\n"
	"  mh_Lower: u32;\n"
	"  mh_Upper: u32;\n"
	"  mh_Free: u32;\n"
	"};\n"
	"struct MsgPortKopf {\n"
	"  ln_Succ: u32;\n"
	"  ln_Pred: u32;\n"
	"  ln_Type: u8 = 4;\n"
	"  ln_Pri: u8;\n"
	"  ln_Name: u32;\n"
	"  mp_Flags: u8 = 0;\n"
	"  mp_SigBit: u8;\n"
	"  mp_SigTask: u32;\n"
	"};\n";

static void loadPatterns(int reload)
{
	char *err = patMsg;
	int n;
	patCount = 0;
	patSel = 0; patScroll = 0; activePat = -1; patHitCount = 0;
	patMsg[0] = 0;
	DBG("Muster: builtin parsen\n");
	n = parsePatterns(builtinPatterns, MAX_PATTERNS, err);
	DBG("Muster: builtin fertig\n");
	if (n < 0) { copyStr(patMsg, "Interner Musterfehler", 100); return; }
	{
		BPTR f = Open((STRPTR)"DF0:patterns/user.hpat", MODE_OLDFILE);
		DBG(f ? "Muster: user.hpat offen\n" : "Muster: keine user.hpat\n");
		if (f) {
			static char ubuf[4096];
			LONG rd = Read(f, ubuf, 4095);
			Close(f);
			DBG("Muster: user gelesen\n");
			if (rd > 0) {
				int before = patCount;
				ubuf[rd] = 0;
				n = parsePatterns(ubuf, MAX_PATTERNS - before, err);
				DBG("Muster: user geparst\n");
				if (n < 0) {
					patCount = before;
					setStatus(2, "Musterdatei user.hpat: %s", patMsg);
				} else if (reload) setStatus(1, "Muster neu geladen (%d insgesamt).", patCount);
			} else if (rd < 0) setStatus(2, "patterns/user.hpat konnte nicht gelesen werden.");
		} else if (reload) setStatus(1, "Muster neu geladen (%d insgesamt, keine user.hpat).", patCount);
	}
}

static ULONG patReadValue(const Pattern *p, const PatField *pf, ULONG addr, int *ok)
{
	int valid = 1, i;
	ULONG v = 0;
	UBYTE *base = (UBYTE *)addr;
	ULONG off = pf->off;
	ULONG a = addr + off;
	if (viewFile ? !(a >= fileBase && a - fileBase + pf->len <= fileLen) : !rangeInRam(a, pf->len)) { *ok = 0; return 0; }
	for (i = 0; i < typeSize(pf->type); i++) {
		int b = viewRead8(a + (ULONG)i);
		if (b < 0) { valid = 0; b = 0; }
		v = (v << 8) | (ULONG)b;
	}
	*ok = valid;
	return v;
}

static int patMatchesAt(const Pattern *p, ULONG addr)
{
	int f, b;
	ULONG a;
	if (viewFile) { if (addr < fileBase || addr - fileBase + p->size > fileLen) return 0; }
	else if (!rangeInRam(addr, p->size)) return 0;
	for (f = 0; f < p->nfields; f++) {
		PatField *pf = &p->fields[f];
		a = addr + pf->off;
		if (pf->isFixed == 1) {
			int w = typeSize(pf->type);
			for (b = 0; b < w; b++) {
				int v = viewRead8(a + (ULONG)b);
				if (v != ((pf->fixedVal >> (8 * (w - 1 - b))) & 0xFF)) return 0;
			}
		} else if (pf->isFixed == 2) {
			for (b = 0; b < pf->fixedStrLen; b++) {
				int v = viewRead8(a + (ULONG)b);
				if (v != pf->fixedStr[b]) return 0;
			}
		}
	}
	return 1;
}

static void patternSearch(int idx)
{
	Pattern *p = &pats[idx];
	ULONG a;
	int n = 0;
	patHitCount = 0; patHitSel = 0;
	if (!p->hasAnchor || p->anchorLen < 2) {
		setStatus(2, "Muster '%s' hat keinen Suchanker (mind. 2 feste Bytes) - nur 'a' am Cursor möglich.", p->name);
		return;
	}
	if (viewFile) {
		if (fileBuf && fileLen >= p->size) {
			ULONG end = fileLen - p->anchorLen;
			for (a = 0; a <= end && n < MAX_PAT_HITS; a++) {
				if (memcmp(fileBuf + a, p->anchor, p->anchorLen) != 0) continue;
				if (patMatchesAt(p, fileBase + a)) patHits[n++] = fileBase + a;
			}
		}
	} else {
		/* Suchbereich: aktiver Scan-Bereich (Aufgabe/Fenster), bei Gesamt-RAM alles. */
		Block blk[MAX_TASK_BLOCKS];
		int nb = 0, j, r0 = 0, r1 = regionCount;
		if (scopeType == SCOPE_TASK && scanTask) {
			Forbid(); nb = collectTaskBlocks(scanTask, blk, MAX_TASK_BLOCKS, NULL); Permit();
		} else if (scopeType == SCOPE_WINDOW && rangeInRam(winBase, winLen)) {
			blk[0].addr = winBase; blk[0].len = winLen; nb = 1;
		}
		Forbid();
		if (nb > 0) {
			for (j = 0; j < nb && n < MAX_PAT_HITS; j++) {
				ULONG start = blk[j].addr, end;
				if (blk[j].len < (ULONG)p->size) continue;
				end = blk[j].addr + blk[j].len - (ULONG)p->size;
				for (a = start; a <= end && n < MAX_PAT_HITS; a++) {
					if (*(volatile UBYTE *)a != p->anchor[0]) continue;
					if (p->anchorLen > 1 && memcmp((APTR)a, p->anchor, p->anchorLen) != 0) continue;
					if (patMatchesAt(p, a)) patHits[n++] = a;
				}
			}
		} else {
			for (; r0 < r1 && n < MAX_PAT_HITS; r0++) {
				ULONG start = regions[r0].start, end = regions[r0].end;
				if (end >= (ULONG)p->size) end -= (ULONG)p->size;
				else continue;
				for (a = start; a <= end && n < MAX_PAT_HITS; a++) {
					if (*(volatile UBYTE *)a != p->anchor[0]) continue;
					if (p->anchorLen > 1 && memcmp((APTR)a, p->anchor, p->anchorLen) != 0) continue;
					if (patMatchesAt(p, a)) patHits[n++] = a;
				}
			}
		}
		Permit();
	}
	patHitCount = n;
	if (n > 0) {
		activePat = idx; activePatAddr = patHits[0];
		setStatus(1, "Muster '%s': %d Treffer, erster bei $%08lX (n/N wechselt, Enter zeigt in Hex).", p->name, n, (unsigned long)patHits[0]);
	} else {
		setStatus(2, "Muster '%s': keine Treffer im %s.", p->name, viewFile ? "Snapshot" : "RAM");
	}
}

/*--------------------------------------------------------------- Hex-Hilfsfunktionen */
static void hexJumpTo(ULONG addr, int center)
{
	hexCursor = addr;
	if (center) {
		ULONG base = addr & ~0xFUL;
		ULONG shift = 8 * 16;
		hexPageBase = base > shift ? ((base - shift) & ~0xFUL) : 0;
	} else hexPageBase = addr & ~0xFUL;
}

static void hexMove(long delta)
{
	ULONG newc = (ULONG)((LONG)hexCursor + delta);
	if (delta < 0 && (LONG)hexCursor + delta < 0) newc = 0;
	hexCursor = newc;
	if (delta >= HEX_PAGE || delta <= -HEX_PAGE) {
		hexPageBase = hexCursor & ~0xFUL;
		return;
	}
	if (hexCursor < hexPageBase) {
		LONG d = (LONG)(hexPageBase - (hexCursor & ~0xFUL));
		hexPageBase = (d > (LONG)hexPageBase) ? 0 : hexPageBase - (ULONG)d;
	} else if (hexCursor >= hexPageBase + HEX_PAGE) {
		ULONG rows = (hexCursor - hexPageBase) / 16 - (HEX_ROWS - 1);
		hexPageBase += rows * 16;
	}
}

static int isBookmarked(ULONG addr)
{
	int i;
	for (i = 0; i < bookmarkCount; i++) if (bookmarks[i] == addr) return 1;
	return 0;
}

static void toggleBookmark(ULONG addr)
{
	int i;
	for (i = 0; i < bookmarkCount; i++) {
		if (bookmarks[i] == addr) {
			int j; for (j = i + 1; j < bookmarkCount; j++) bookmarks[j - 1] = bookmarks[j];
			bookmarkCount--; setStatus(1, "Marker bei $%08lX entfernt.", (unsigned long)addr); return;
		}
	}
	if (bookmarkCount >= MAX_BOOKMARKS) { setStatus(2, "Zu viele Marker (max. %d).", MAX_BOOKMARKS); return; }
	bookmarks[bookmarkCount++] = addr;
	setStatus(1, "Marker bei $%08lX gesetzt (%d Marker).", (unsigned long)addr, bookmarkCount);
}

static void nextBookmark(void)
{
	int i, best = -1; ULONG bestAddr = 0xFFFFFFFFUL;
	if (!bookmarkCount) { setStatus(2, "Keine Marker gesetzt (m setzt einen)."); return; }
	for (i = 0; i < bookmarkCount; i++) {
		if (bookmarks[i] > hexCursor && bookmarks[i] < bestAddr) { bestAddr = bookmarks[i]; best = i; }
	}
	if (best < 0) { bestAddr = bookmarks[0]; for (i = 1; i < bookmarkCount; i++) if (bookmarks[i] < bestAddr) bestAddr = bookmarks[i]; }
	hexJumpTo(bestAddr, 0);
	setStatus(1, "Marker: $%08lX", (unsigned long)bestAddr);
}

static void jumpToSearchHit(int sel)
{
	ULONG a;
	if (searchHitCount <= 0) return;
	searchHitSel = sel;
	a = searchHits[searchHitSel];
	hexJumpTo(a, 0);
	setStatus(1, "Suchtreffer %d/%d bei $%08lX", searchHitSel + 1, searchHitCount, (unsigned long)a);
}

static int parseSearchInput(const char *in, UBYTE *out, int *outLen)
{
	int n = 0;
	while (*in == ' ') in++;
	if (!*in) return 0;
	if (in[0] == 't' && in[1] == ':') {
		in += 2;
		while (*in && n < 32) { out[n++] = (UBYTE)*in++; }
		*outLen = n; return n > 0;
	}
	while (*in) {
		int hi, lo;
		if (*in == ' ' || *in == '\t' || *in == ',') { in++; continue; }
		hi = hexNibble(*in++); if (hi < 0) return 0;
		if (!*in) return 0;
		lo = hexNibble(*in++); if (lo < 0) return 0;
		if (n >= 32) return 0;
		out[n++] = (UBYTE)((hi << 4) | lo);
	}
	*outLen = n;
	return n > 0;
}

static void doSearch(const char *input)
{
	UBYTE pat[32]; int plen = 0;
	if (!parseSearchInput(input, pat, &plen)) { setStatus(3, "Suche: Hex-Bytes (z. B. '48 65 6C 6C', auch '48656C6C') oder 't:Text'."); return; }
	memcpy(searchPattern, pat, plen); searchPatternLen = plen; searchHitCount = 0; searchHitSel = 0;
	if (viewFile) {
		ULONG i;
		if (fileBuf) for (i = 0; i + (ULONG)plen <= fileLen && searchHitCount < MAX_SEARCH; i++)
			if (memcmp(fileBuf + i, pat, plen) == 0) searchHits[searchHitCount++] = fileBase + i;
	} else {
		int r; ULONG i;
		Forbid();
		for (r = 0; r < regionCount && searchHitCount < MAX_SEARCH; r++) {
			UBYTE *base = (UBYTE *)regions[r].start; ULONG len = regions[r].end - regions[r].start;
			for (i = 0; i + (ULONG)plen <= len && searchHitCount < MAX_SEARCH; i++)
				if (memcmp(base + i, pat, plen) == 0) searchHits[searchHitCount++] = regions[r].start + i;
		}
		Permit();
	}
	if (!searchHitCount) { setStatus(2, "Suchmuster (%d Bytes) nicht gefunden.", plen); return; }
	{
		int sel = 0, i;
		for (i = 0; i < searchHitCount; i++) if (searchHits[i] > hexCursor) { sel = i; break; }
		jumpToSearchHit(sel);
	}
	setStatus(1, "Suche: %d Treffer (max. %d angezeigt) - n/N springt weiter.", searchHitCount, MAX_SEARCH);
}

static void doEditByte(const char *input)
{
	ULONG v; int hi, lo;
	char s[8]; int i = 0;
	if (viewFile) { setStatus(2, "Im schreibgeschützten Snapshot wird nicht editiert (v schaltet zu Live-RAM)."); return; }
	while (*input == ' ') input++;
	while (*input && *input != ' ' && i < 7) s[i++] = *input++;
	s[i] = 0;
	if (i != 2) { setStatus(3, "Bitte genau zwei Hex-Ziffern eingeben (z.B. 4F)."); return; }
	hi = hexNibble(s[0]); lo = hexNibble(s[1]);
	if (hi < 0 || lo < 0) { setStatus(3, "Ungültige Hex-Ziffern."); return; }
	v = (ULONG)((hi << 4) | lo);
	if (!liveWritable(hexCursor)) { setStatus(3, "Adresse $%08lX ist kein beschreibbares RAM.", (unsigned long)hexCursor); return; }
	if (patchCount >= MAX_PATCHES) { setStatus(2, "Zu viele Patches (max. %d) - bitte mit u rückgängig machen.", MAX_PATCHES); return; }
	patches[patchCount].addr = hexCursor; patches[patchCount].oldv = *(volatile UBYTE *)hexCursor; patches[patchCount].newv = (UBYTE)v; patchCount++;
	*(volatile UBYTE *)hexCursor = (UBYTE)v;
	setStatus(1, "Patch: $%08lX  %02lX -> %02lX (%d Patches, u = Undo).", (unsigned long)hexCursor, (unsigned long)patches[patchCount - 1].oldv, (unsigned long)v, patchCount);
}

static void doUndoPatch(void)
{
	if (!patchCount) { setStatus(2, "Kein Patch zum Rückgängigmachen."); return; }
	patchCount--;
	if (liveWritable(patches[patchCount].addr)) *(volatile UBYTE *)patches[patchCount].addr = patches[patchCount].oldv;
	hexJumpTo(patches[patchCount].addr, 0);
	setStatus(1, "Patch rückgängig: $%08lX = %02lX (%d übrig).", (unsigned long)patches[patchCount].addr, (unsigned long)patches[patchCount].oldv, patchCount);
}

/*--------------------------------------------------------------- Texteingabe (modal) */
static void renderAll(void);
static void flushScreen(void);

static int doPrompt(const char *label, char *buf, int max)
{
	int done = 0, accepted = 0;
	promptActive = 1; promptLabel = label; promptBuf = buf; promptLen = 0; promptMax = max;
	if (!buf || max < 1) { promptActive = 0; return 0; }
	buf[0] = 0;
	if (win) ModifyIDCMP(win, HL_IDCMP_PROMPT);
	while (!done) {
		struct IntuiMessage *msg;
		renderAll(); flushScreen();
		WaitPort(win->UserPort);
		while ((msg = (struct IntuiMessage *)GetMsg(win->UserPort))) {
			ULONG cls = msg->Class;
			UWORD code = msg->Code;
			ReplyMsg((struct Message *)msg);
			if (cls == IDCMP_VANILLAKEY) {
				UBYTE ch = (UBYTE)(code & 0xFF);
				if (ch == 13) { done = 1; accepted = 1; }
				else if (ch == 27) { done = 1; accepted = 0; }
				else if (ch == 8 || ch == 127) { if (promptLen > 0) buf[--promptLen] = 0; }
				else if (ch >= 32 && ch < 127 && promptLen < promptMax - 1) { buf[promptLen++] = (char)ch; buf[promptLen] = 0; }
			} else if (cls == IDCMP_RAWKEY) {
				UWORD raw = (UWORD)(code & 0x7F);
				if (!(code & 0x80) && raw == 0x45) { done = 1; accepted = 0; }
			}
		}
	}
	promptActive = 0; promptBuf = NULL;
	if (win) ModifyIDCMP(win, HL_IDCMP_NORMAL);
	return accepted;
}

/*--------------------------------------------------------------- Tabs/Ansichten */
static void setTab(int t) { if (t < 0 || t >= TAB_COUNT) return; activeTab = t; cellsValid = 0; }

static void renderTitleAndTabs(void)
{
	static const char *tabNames[TAB_COUNT] = { "F1 Hex", "F2 Scan", "F3 Muster", "F4 Aufgaben", "F5 Hilfe" };
	static const int tabCol[TAB_COUNT] = { 1, 10, 20, 32, 46 };
	int k;
	(void)tabNames;
	fillRow(ROW_TITLE, COL_NAVY);
	putStr(ROW_TITLE, 1, "HexLab 1.0 - Speicher-Snapshot- & Muster-Editor", COL_AMBER, COL_NAVY);
	putStr(ROW_TITLE, 60, "A500  68000  1 MB", COL_GRAY, COL_NAVY);
	fillRow(ROW_TABS, COL_SLATE);
	for (k = 0; k < TAB_COUNT; k++) {
		char buf[24];
		sprintf(buf, "[%s]", tabNames[k]);
		if (k == activeTab) putStr(ROW_TABS, tabCol[k], buf, COL_BLACK, COL_AMBER);
		else putStr(ROW_TABS, tabCol[k], buf, COL_LIGHT, COL_SLATE);
	}
	putStr(ROW_TABS, 58, "Maus: Tabs anklicken", COL_GRAY, COL_SLATE);
}

/* liefert Feldindex am Cursor fuer aktives Muster, oder -1 */
static int patternFieldAt(ULONG addr, int *patIdxOut)
{
	int f;
	if (activePat < 0 || activePat >= patCount) return -1;
	{
		Pattern *p = &pats[activePat];
		if (addr < activePatAddr || addr >= activePatAddr + p->size) return -1;
		for (f = 0; f < p->nfields; f++) {
			PatField *pf = &p->fields[f];
			if (addr >= activePatAddr + pf->off && addr < activePatAddr + pf->off + pf->len) { if (patIdxOut) *patIdxOut = f; return f; }
		}
	}
	return -1;
}

static void decodeCellColors(ULONG addr, int v, int isPtr, UBYTE *fg, UBYTE *bg)
{
	int i;
	/* Grundfarbe */
	*fg = COL_CYAN; *bg = COL_BLACK;
	if (v == 0) *fg = COL_DIM;
	else if (v >= 32 && v < 127) *fg = COL_GREEN;
	/* Zeigerartige 32-Bit-Werte (vom Aufrufer vorab je 4-Byte-Wort bestimmt) */
	if (isPtr) *fg = COL_AMBER;
	/* Suchtreffer */
	for (i = 0; i < searchHitCount; i++) {
		if (addr >= searchHits[i] && addr < searchHits[i] + (ULONG)searchPatternLen) {
			*bg = (i == searchHitSel) ? COL_YELLOW : COL_AMBER;
			*fg = COL_BLACK;
			break;
		}
	}
	/* Musterfeld */
	{
		int pf = patternFieldAt(addr, NULL);
		if (pf >= 0) {
			Pattern *p = &pats[activePat];
			PatField *f = &p->fields[pf];
			if (f->isFixed) { *bg = COL_REDBG; *fg = COL_ORANGE; }
			else if (f->type == FT_CHAR) { *bg = COL_TEALBG; *fg = COL_WHITE; }
			else if (pf & 1) { *bg = COL_NAVY; *fg = COL_CYAN; }
			else { *bg = COL_PURPLEBG; *fg = COL_WHITE; }
		}
	}
	/* Scan-Kandidat */
	if (scanIsCandidateAddr(addr)) { *bg = COL_BLUEBG; *fg = COL_WHITE; }
	/* Abweichung zur Baseline */
	if (baselineDiff && snapValid && snapBlocks.count == 1 && !viewFile) {
		ULONG base = snapBlocks.b[0].addr, len = snapBlocks.b[0].len;
		if (addr >= base && addr - base < len) {
			int lv = liveRead8(addr);
			if (lv >= 0 && (UBYTE)lv != snapBuf[addr - base]) { *bg = COL_REDBG; *fg = COL_ORANGE; }
		}
	}
}

static void renderHexTab(void)
{
	int r, i;
	char line[160];
	UBYTE fg, bg;
	ULONG a;
	for (r = 2; r <= 27; r++) fillRow(r, COL_BLACK);
	/* Zeile 2: Quelle */
	sprintf(line, "Quelle: ");
	if (viewFile) { appendStr(line, "Datei ", 160); appendStr(line, fileName, 160); sprintf(line + strlen(line), " ($%08lX)", (unsigned long)fileBase); }
	else appendStr(line, "RAM live", 160);
	sprintf(line + strlen(line), "  | Diff:%s | Muster:%s", baselineDiff ? "AN" : "aus", activePat >= 0 ? pats[activePat].name : "-");
	if (strlen(line) > 80) line[80] = 0;
	rowText(2, 0, line, COL_LIGHT, COL_NAVY);
	/* Zeile 3: Spaltenkopf */
	fillRow(3, COL_SLATE);
	putStr(3, 0, "ADRESSE ", COL_AMBER, COL_SLATE);
	for (i = 0; i < 16; i++) { line[0] = hexDigit(i >> 4); line[1] = hexDigit(i); line[2] = 0; putStr(3, 9 + i * 3, line, COL_CYAN, COL_SLATE); }
	putStr(3, 58, "ASCII", COL_AMBER, COL_SLATE);
	putStr(3, 75, "M", COL_AMBER, COL_SLATE);
	/* Hex-Zeilen 4..27 */
	for (r = 0; r < HEX_ROWS; r++) {
		int row = 4 + r;
		ULONG lineAddr = hexPageBase + (ULONG)r * 16;
		UWORD ptrMask = 0;
		sprintf(line, "%08lX", (unsigned long)lineAddr);
		putStr(row, 0, line, COL_AMBER, COL_BLACK);
		/* Zeigerartige 32-Bit-Werte einmal je Wort pruefen (statt je Byte). */
		if (!viewFile) {
			int w;
			for (w = 0; w < 4; w++) {
				ULONG wa = lineAddr + (ULONG)w * 4;
				int b0 = viewRead8(wa), b1 = viewRead8(wa + 1), b2 = viewRead8(wa + 2), b3 = viewRead8(wa + 3);
				if (b0 >= 0 && b1 >= 0 && b2 >= 0 && b3 >= 0) {
					ULONG pv = ((ULONG)b0 << 24) | ((ULONG)b1 << 16) | ((ULONG)b2 << 8) | (ULONG)b3;
					if (validRamPtr(pv)) ptrMask |= (UWORD)(0x000FUL << (w * 4));
				}
			}
		}
		for (i = 0; i < 16; i++) {
			int v;
			a = lineAddr + (ULONG)i;
			v = viewRead8(a);
			if (v < 0) {
				putCh(row, 9 + i * 3, '-', COL_DIM, COL_BLACK);
				putCh(row, 10 + i * 3, '-', COL_DIM, COL_BLACK);
				putCh(row, 58 + i, '.', COL_DIM, COL_BLACK);
				putCh(row, 11 + i * 3, ' ', COL_LIGHT, COL_BLACK);
			} else {
				UBYTE afg;
				decodeCellColors(a, v, (ptrMask & (1U << i)) != 0, &fg, &bg);
				if (a == hexCursor) { fg = COL_BLACK; bg = COL_WHITE; }
				putCh(row, 9 + i * 3, hexDigit(v >> 4), fg, bg);
				putCh(row, 10 + i * 3, hexDigit(v), fg, bg);
				putCh(row, 11 + i * 3, ' ', COL_LIGHT, COL_BLACK);
				afg = (v >= 32 && v < 127) ? COL_GREEN : COL_DIM;
				/* ASCII-Zelle mit gleichem Hintergrund wie Hexzelle, damit Muster/Treffer sichtbar bleiben */
				putCh(row, 58 + i, (UWORD)((v >= 32 && v < 127) ? v : '.'), (a == hexCursor) ? COL_BLACK : afg, (a == hexCursor) ? COL_WHITE : bg);
			}
		}
		if (isBookmarked(lineAddr)) putCh(row, 75, '*', COL_YELLOW, COL_BLACK);
		else if (isBookmarked(lineAddr + 16)) putCh(row, 75, '*', COL_YELLOW, COL_BLACK);
		for (i = 0; i < 16; i++) if (isBookmarked(lineAddr + (ULONG)i)) { putStr(row, 76, "M", COL_YELLOW, COL_BLACK); break; }
	}
	/* Inspector Zeile 28/29 */
	fillRow(28, COL_BLACK); fillRow(29, COL_BLACK);
	{
		int v = viewRead8(hexCursor), ok;
		ULONG v16 = viewVal(hexCursor & ~1UL, 2, &ok), v32 = viewVal(hexCursor & ~3UL, 4, &ok);
		if (v < 0) sprintf(line, "Cursor $%08lX: nicht belegt / kein RAM", (unsigned long)hexCursor);
		else {
			sprintf(line, "Cursor $%08lX: %02lX '%c' | u16@%04lX=$%04lX | u32@%04lX=$%08lX",
				(unsigned long)hexCursor, (unsigned long)v, (v >= 32 && v < 127) ? v : '.',
				(unsigned long)(hexCursor & ~1UL), (unsigned long)v16, (unsigned long)(hexCursor & ~3UL), (unsigned long)v32);
		}
		putStr(28, 0, line, COL_LIGHT, COL_BLACK);
	}
	/* Zeile 29: Kandidat/Diff/Musterinfo */
	line[0] = 0;
	{
		ULONG oldv, newv; int pf; 
		if (patternFieldAt(hexCursor, &pf) >= 0) {
			Pattern *p = &pats[activePat]; PatField *f = &p->fields[pf];
			sprintf(line, "Muster %s.%s (Offset +%lu, %lu Bytes)", p->name, f->name, (unsigned long)f->off, (unsigned long)f->len);
		} else if (scanAddrCandidate(hexCursor, &oldv, &newv)) {
			sprintf(line, "Scan-Kandidat: vorher $%lX  jetzt $%lX  (%s)", (unsigned long)oldv, (unsigned long)newv, widthName(scanW, scanSigned));
		} else if (baselineDiff && snapValid && snapBlocks.count == 1 && !viewFile) {
			ULONG base = snapBlocks.b[0].addr, len = snapBlocks.b[0].len;
			if (hexCursor >= base && hexCursor - base < len) {
				int lv = liveRead8(hexCursor);
				if (lv >= 0) sprintf(line, "Baseline $%02lX -> live $%02lX%s", (unsigned long)snapBuf[hexCursor - base], (unsigned long)lv,
					(snapBuf[hexCursor - base] != (UBYTE)lv) ? "  (geändert)" : "  (gleich)");
			}
		}
		if (!line[0] && isBookmarked(hexCursor)) copyStr(line, "Marker an dieser Adresse", 150);
		if (line[0]) putStr(29, 0, line, COL_YELLOW, COL_BLACK);
	}
	/* Hilfezeile */
	if (!promptActive) {
		rowText(ROW_HELP, 0, "IJKL Cursor g Gehe / Suche e Edit u Undo m/b Marker d Diff v Quelle q Ende", COL_GRAY, COL_SLATE);
	}
}

static void renderScanTab(void)
{
	int r;
	char line[160], line2[80];
	for (r = 2; r <= 29; r++) fillRow(r, COL_BLACK);
	/* Zeile 2: Bereich */
	line[0] = 0;
	if (scopeType == SCOPE_TASK) {
		sprintf(line, "Scan-Bereich (t): [Aufgabe] %s%s", scanTask ? scanTaskName : "(keine gewählt)", "");
	} else if (scopeType == SCOPE_WINDOW) {
		sprintf(line, "Scan-Bereich (t): [Fenster] $%08lX - $%08lX (%lu KiB, [ ] ändert die Größe)", (unsigned long)winBase, (unsigned long)(winBase + winLen - 1), (unsigned long)(winLen / 1024));
	} else {
		sprintf(line, "Scan-Bereich (t): [Gesamt-RAM] %d Bereiche (Wertsuche, kein Puffer)", regionCount);
	}
	rowText(2, 0, line, COL_LIGHT, COL_NAVY);
	/* Zeile 3: Werttyp */
	sprintf(line, "Werttyp (w): %s  (%s)   Auflösung: %d Byte(s), %s", widthName(scanW, scanSigned), scanSigned ? "vorzeichenbehaftet" : "vorzeichenlos", scanW, "ausgerichtet");
	putStr(3, 0, line, COL_CYAN, COL_BLACK);
	/* Zeile 4: Status */
	if (scopeType == SCOPE_ALL) sprintf(line, "Kandidaten: %lu / max. %ld   Erster Scan: %s   Filter: %s", (unsigned long)candCount, (long)MAX_CANDS, scanHasFirst ? "ja" : "nein", hasLastFilter ? scanInfo : "-");
	else sprintf(line, "Baseline: %s (%ld Bytes)   Treffer: %lu   Erster Scan: %s   Filter: %s", snapValid ? "gültig" : "leer", (long)snapBlocks.total, (unsigned long)scanHits, scanHasFirst ? "ja" : "nein", hasLastFilter ? scanInfo : "-");
	if (strlen(line) > 80) line[80] = 0;
	putStr(4, 0, line, COL_AMBER, COL_BLACK);
	/* Zeile 5: Bedienung */
	rowText(5, 0, "n Scan f Filter r Reset t Bereich w Typ [ ] Fenster S Snapshot L Laden Enter Hex", COL_GRAY, COL_SLATE);
	/* Zeile 6: Kopf */
	fillRow(6, COL_SLATE);
	putStr(6, 0, "   #   Adresse    Vorher      Jetzt       Hex -> Dezimal", COL_AMBER, COL_SLATE);
	/* Ergebnisliste 7..24 (18 Zeilen) */
	r = collectHits((ULONG)scanResultScroll, 18, hitAddrTmp, hitOldTmp, hitNewTmp);
	{
		int i, w = scanW, digits = w * 2;
		for (i = 0; i < 18; i++) {
			int row = 7 + i;
			if (i < r) {
				UBYTE fg = COL_LIGHT, bg = COL_BLACK;
				ULONG idx = (ULONG)scanResultScroll + (ULONG)i;
				if ((int)idx == scanSel) { fg = COL_BLACK; bg = COL_AMBER; }
				if (hitOldTmp[i] != hitNewTmp[i] && (int)idx != scanSel) fg = COL_ORANGE;
				sprintf(line, " %5lu  $%08lX  $%0*lX -> $%0*lX", (unsigned long)idx + 1, (unsigned long)hitAddrTmp[i], digits, (unsigned long)hitOldTmp[i], digits, (unsigned long)hitNewTmp[i]);
				if (w == 1) sprintf(line + strlen(line), "   %ld -> %ld", scanSigned ? (long)signedExt(hitOldTmp[i], 1) : (long)hitOldTmp[i], scanSigned ? (long)signedExt(hitNewTmp[i], 1) : (long)hitNewTmp[i]);
				else if (w == 2) sprintf(line + strlen(line), "  %ld -> %ld", scanSigned ? (long)signedExt(hitOldTmp[i], 2) : (long)hitOldTmp[i], scanSigned ? (long)signedExt(hitNewTmp[i], 2) : (long)hitNewTmp[i]);
				else sprintf(line + strlen(line), "  %ld -> %ld", scanSigned ? (long)signedExt(hitOldTmp[i], 4) : (long)hitOldTmp[i], scanSigned ? (long)signedExt(hitNewTmp[i], 4) : (long)hitNewTmp[i]);
				rowText(row, 0, line, fg, bg);
			}
		}
	}
	/* Hinweiszeilen 26..29 */
	if (!scanHasFirst) putStr(27, 0, "Noch kein Scan. 'n' startet den ersten Scan; leer = unbekannter Wert.", COL_GRAY, COL_BLACK);
	else if (scopeType == SCOPE_ALL && !hasLastFirst) putStr(27, 0, "Snapshot geladen: 'f' vergleicht die geladenen Werte mit dem Live-RAM.", COL_GRAY, COL_BLACK);
	putStr(28, 0, "Tipp: Ziel laufen lassen, dann 'f': c=geändert, <=kleiner, >=größer, =Wert.", COL_GRAY, COL_BLACK);
	putStr(29, 0, "Enter springt zum markierten Treffer in die Hex-Ansicht; 't' wechselt den Bereich.", COL_GRAY, COL_BLACK);
	(void)line2;
	if (!promptActive) rowText(ROW_HELP, 0, "n Scan f Filter r Reset t Bereich w Typ [ ] Fenster S Snapshot L Laden Enter Hex", COL_GRAY, COL_SLATE);
}

static int formatPatField(const Pattern *p, int fi, ULONG base, char *out, int max)
{
	PatField *pf = &p->fields[fi];
	int ok = 1;
	if (pf->type == FT_CHAR) {
		int i, pos = 0;
		pos += sprintf(out + pos, "char[%u] = \"", (unsigned)pf->count);
		for (i = 0; i < pf->count && pos < max - 4; i++) {
			int b = viewRead8(base + pf->off + (ULONG)i);
			out[pos++] = (b >= 32 && b < 127) ? (char)b : '.';
		}
		out[pos++] = '"'; out[pos] = 0;
		return 1;
	}
	{
		ULONG v = patReadValue(p, pf, base, &ok);
		int w = typeSize(pf->type);
		if (!ok) { copyStr(out, "(nicht lesbar)", max); return 0; }
		if (pf->type == FT_S8 || pf->type == FT_S16 || pf->type == FT_S32)
			sprintf(out, "%s = $%0*lX (%ld)", widthName(w, 1), w * 2, (unsigned long)v, (long)signedExt(v, w));
		else
			sprintf(out, "%s = $%0*lX (%lu)", widthName(w, 0), w * 2, (unsigned long)v, (unsigned long)v);
		return 1;
	}
}

static void renderPatternTab(void)
{
	int r, i;
	char line[160];
	for (r = 2; r <= 29; r++) fillRow(r, COL_BLACK);
	rowText(2, 0, "Muster: a anwenden  s suchen  n/N Treffer  Enter Hex  Esc aus  l laden", COL_LIGHT, COL_NAVY);
	fillRow(3, COL_SLATE);
	putStr(3, 0, "   Muster              Größe  Felder  Anker", COL_AMBER, COL_SLATE);
	/* Liste 4..12 (9 Zeilen) */
	for (i = 0; i < 9; i++) {
		int idx = patScroll + i;
		if (idx >= patCount) break;
		Pattern *p = &pats[idx];
		if (p->hasAnchor) sprintf(line, " %c %-18s  %3u    %2u     @+%u: %02lX %02lX%s", idx == patSel ? '>' : ' ', p->name, (unsigned)p->size, (unsigned)p->nfields, (unsigned)p->anchorOff, (unsigned long)p->anchor[0], (unsigned long)p->anchor[1], (p->anchorLen < 2) ? "" : "..");
		else sprintf(line, " %c %-18s  %3u    %2u     (kein Anker)", idx == patSel ? '>' : ' ', p->name, (unsigned)p->size, (unsigned)p->nfields);
		rowText(4 + i, 0, line, (idx == patSel) ? COL_BLACK : COL_LIGHT, (idx == patSel) ? COL_AMBER : COL_BLACK);
	}
	/* Info 13 */
	if (patSel < patCount) {
		Pattern *p = &pats[patSel];
		sprintf(line, "Gewählt: %s (%u Bytes, %u Felder)%s%s", p->name, (unsigned)p->size, (unsigned)p->nfields,
			(activePat == patSel) ? "  - angewendet bei " : "", (activePat == patSel) ? "" : "");
		if (activePat == patSel) sprintf(line + strlen(line), "$%08lX", (unsigned long)activePatAddr);
		putStr(13, 0, line, COL_CYAN, COL_BLACK);
	}
	/* Felder 14..21 (8 Zeilen) */
	fillRow(14, COL_SLATE);
	putStr(14, 0, "   Offset  Feld          Typ/Größe      Wert", COL_AMBER, COL_SLATE);
	if (patSel < patCount) {
		Pattern *p = &pats[patSel];
		for (i = 0; i < 8 && i < p->nfields; i++) {
			PatField *pf = &p->fields[i];
			char val[80];
			UBYTE fg = (pf->isFixed) ? COL_ORANGE : COL_LIGHT;
			sprintf(line, "   +%03u   %-12s  %s", (unsigned)pf->off, pf->name, pf->type == FT_CHAR ? "char" : widthName(typeSize(pf->type), pf->type == FT_S8 || pf->type == FT_S16 || pf->type == FT_S32));
			if (pf->count > 1) sprintf(line + strlen(line), "[%u]", (unsigned)pf->count);
			if (activePat == patSel) {
				sprintf(val, "  %s", pf->isFixed ? "(fest)" : "");
				if (!pf->isFixed) { formatPatField(p, i, activePatAddr, val, 80); sprintf(line + strlen(line), "  %s", val); }
				else { copyStr(val, pf->isFixed == 2 ? "= \"Text\"" : "= Zahl", 30); sprintf(line + strlen(line), "  %s", val); }
			}
			if (strlen(line) > 80) line[80] = 0;
			rowText(15 + i, 0, line, fg, COL_BLACK);
			(void)fg;
		}
	}
	/* Treffer 23..27 */
	fillRow(23, COL_SLATE);
	if (patHitCount > 0) sprintf(line, "Suchtreffer von %s: %d (n/N wechselt, Enter springt in Hex)", pats[patSel].name, patHitCount);
	else copyStr(line, "Suchtreffer: noch keine Suche mit 's'", 150);
	putStr(23, 0, line, COL_AMBER, COL_SLATE);
	for (i = 0; i < 4 && i < patHitCount; i++) {
		int idx = i;
		sprintf(line, "  Treffer %d: $%08lX%s", idx + 1, (unsigned long)patHits[idx], idx == patHitSel ? "  <=" : "");
		putStr(24 + i, 0, line, idx == patHitSel ? COL_YELLOW : COL_LIGHT, COL_BLACK);
	}
	if (patMsg[0]) putStr(29, 0, patMsg, COL_ORANGE, COL_BLACK);
	if (!promptActive) rowText(ROW_HELP, 0, "i/k Muster  a anwenden  s suchen  n/N Treffer  Enter Hex  Esc aus  l neu laden", COL_GRAY, COL_SLATE);
}

static void renderTasksTab(void)
{
	int r, i;
	char line[160];
	for (r = 2; r <= 29; r++) fillRow(r, COL_BLACK);
	rowText(2, 0, "Aufgaben: Enter = Scan-Aufgabe  r = aktualisieren  z = Demo starten", COL_LIGHT, COL_NAVY);
	fillRow(3, COL_SLATE);
	putStr(3, 0, "   Name                 Typ     Zust.  Prio   Speicher    Blöcke", COL_AMBER, COL_SLATE);
	for (i = 0; i < 18; i++) {
		int idx = taskScroll + i;
		if (idx >= taskCount) break;
		TaskInfo *t = &tasks[idx];
		sprintf(line, " %c %-20s %-7s %-5s %4d   %7lu B   %d%s", idx == taskSel ? '>' : ' ', t->name,
			t->type == NT_PROCESS ? "Prozess" : "Task", t->state == 2 ? "läuft" : (t->state == 1 ? "bereit" : "wartet"),
			(int)t->pri, (unsigned long)t->memSize, t->blockCount, t->isSelf ? "  [HexLab]" : "");
		if (strlen(line) > 80) line[80] = 0;
		rowText(4 + i, 0, line, (idx == taskSel) ? COL_BLACK : COL_LIGHT, (idx == taskSel) ? COL_AMBER : COL_BLACK);
	}
	/* Details */
	fillRow(23, COL_SLATE);
	if (taskSel < taskCount) {
		TaskInfo *t = &tasks[taskSel];
		Block blk[MAX_TASK_BLOCKS]; ULONG total = 0; int nb, j;
		sprintf(line, "Details: %s  (Task-Struktur $%08lX, Typ %u, Zustand %u)", t->name, (unsigned long)t->task, (unsigned)t->type, (unsigned)t->state);
		putStr(23, 0, line, COL_AMBER, COL_SLATE);
		Forbid(); nb = collectTaskBlocks(t->task, blk, MAX_TASK_BLOCKS, &total); Permit();
		sprintf(line, "Speicher: %d Block/Blöcke, %lu Bytes", nb, (unsigned long)total);
		putStr(24, 0, line, COL_LIGHT, COL_BLACK);
		for (j = 0; j < nb && j < 4; j++) {
			sprintf(line, "  $%08lX - $%08lX  (%lu Bytes)", (unsigned long)blk[j].addr, (unsigned long)(blk[j].addr + blk[j].len - 1), (unsigned long)blk[j].len);
			putStr(25 + j, 0, line, COL_CYAN, COL_BLACK);
		}
		if (nb > 4) putStr(29, 0, "  ... weitere Blöcke vorhanden", COL_GRAY, COL_BLACK);
	}
	{
		int found = 0;
		for (i = 0; i < taskCount; i++) if (strstr(tasks[i].name, "HexLabDemo")) found = 1;
		sprintf(line, "Demo-Ziel HexLabDemo: %s%s", found ? "läuft" : "nicht gefunden", demoStarted ? "" : "  (z startet DF0:HexLabDemo)");
		putStr(28, 0, line, found ? COL_GREEN : COL_GRAY, COL_BLACK);
	}
	if (!promptActive) rowText(ROW_HELP, 0, "i/k waehlen  Enter Scan-Aufgabe  r aktualisieren  z Demo starten  F2 Scan", COL_GRAY, COL_SLATE);
}

static const char *helpLines[] = {
	"HexLab 1.0 - Speicher-Snapshot- & Muster-Editor für den Amiga 500",
	"",
	"ALLGEMEIN",
	"  F1..F5 wechseln die Reiter (auch Mausklick auf die Reiter oben).",
	"  q beendet HexLab (Rückfrage), Esc bricht Eingaben ab.",
	"",
	"HEX-ANSICHT (F1)",
	"  Pfeiltasten bewegen den Cursor, Shift+Pfeil hoch/runter blättert seitenweise.",
	"  Klick in das Hexraster setzt den Cursor. g: Gehe zu Adresse, /: Suche.",
	"  Suche nach Hex-Bytes (z. B. '48 65 6C 6C') oder 't:Text'. n/N: nächster/vorheriger Treffer.",
	"  e: Byte patchen (nur Live-RAM), u: letzten Patch rückgängig machen.",
	"  m: Marker setzen/entfernen, b: nächster Marker, d: Diff zur Scan-Baseline an/aus.",
	"  v: Quelle umschalten (Live-RAM / geladene Snapshot-Datei).",
	"",
	"SCAN (F2) - Werte im Speicher finden",
	"  1. Bereich wählen: 't' schaltet Aufgabe -> Fenster -> Gesamt-RAM.",
	"     Aufgabe (F4): Speicherblöcke eines Tasks (z. B. HexLabDemo).",
	"     Fenster: zusammenhängender RAM-Bereich ab 'winBase'; Größe mit [ und ] (16/32/64/128 KiB);",
	"     Startadresse mit Cursor in Hex-Ansicht und dort 'w' (Fenster ab Cursor-Seite).",
	"     Gesamt-RAM: Wertsuche in allem RAM (nur konkrete Werte, kein 'unbekannt').",
	"  2. Werttyp mit w einstellen: u8, s8, u16, s16, u32, s32 (ausgerichtet, Big Endian).",
	"  3. n: Erster Scan. Eingabe: '=100', '>50', '<200', '!=0', '10..200' oder leer (unbekannt).",
	"  4. Zielprogramm laufen lassen (Werte ändern sich) und mit f filtern:",
	"     c = geändert, u = unverändert, > / < = größer/kleiner als vorher, =Wert, !=Wert.",
	"     Jeder Filter vergleicht mit dem letzten Stand (Baseline) und aktualisiert sie.",
	"  5. Enter springt zum markierten Treffer in die Hex-Ansicht; r setzt den Scan zurück.",
	"  S speichert die Baseline des Fensters als Snapshot, L lädt eine Snapshot-Datei (DF0:Snapshots/name.snap).",
	"  Nach L vergleicht f (z. B. c) die geladenen Werte mit dem Live-RAM.",
	"",
	"MUSTER (F3)",
	"  Eingebaute Muster + DF0:patterns/user.hpat. Feldtypen u8,s8,u16,s16,u32,s32,char[N];",
	"  '= Wert' bzw. '= \"Text\"' markiert feste Bytes und bildet den Suchanker.",
	"  s sucht das Muster, Enter springt zum Treffer; a wendet es am Hex-Cursor an;",
	"  n/N wechselt Treffer; Esc schaltet die Hervorhebung aus; l lädt user.hpat neu.",
	"",
	"AUFGABEN (F4)",
	"  Zeigt Tasks mit Speicherblöcken (aus tc_MemEntry). Enter wählt die Scan-Aufgabe.",
	"  Das Demo-Ziel DF0:HexLabDemo wird beim Start automatisch als Prozess gestartet.",
	"  z startet es erneut, falls nötig. r aktualisiert die Liste.",
	"",
	"GRENZEN",
	"  Baseline/Snapshot: 128 KiB, ganze-RAM-Suche: 16384 Kandidaten. Kein I/O-Zugriff (nur RAM).",
	"  Schreiben nur in RAM; ROM und Custom-Chips werden nie gelesen oder beschrieben.",
	NULL
};

static int helpScroll = 0;

static void renderHelpTab(void)
{
	int r, i = 0;
	const char **p = helpLines;
	for (r = 2; r <= 29; r++) { fillRow(r, COL_BLACK); }
	for (i = 0; i < helpScroll && helpLines[i]; i++) ;
	r = 2;
	while (helpLines[i] && r < 30) {
		const char *s = helpLines[i++];
		if (s[0] == 0) fillRow(r, COL_BLACK);
		else if (s[0] != ' ') putStr(r, 1, s, COL_AMBER, COL_BLACK);
		else putStr(r, 1, s, COL_LIGHT, COL_BLACK);
		r++;
	}
	if (!promptActive) rowText(ROW_HELP, 0, "i/k scrollt  q beendet HexLab  F1..F4 wechselt den Reiter", COL_GRAY, COL_SLATE);
}

static void renderPromptRow(void)
{
	int c;
	char buf[120];
	fillRow(ROW_HELP, COL_NAVY);
	putStr(ROW_HELP, 0, promptLabel, COL_AMBER, COL_NAVY);
	sprintf(buf, "%s", promptBuf ? promptBuf : "");
	putStr(ROW_HELP, (int)strlen(promptLabel), buf, COL_WHITE, COL_NAVY);
	c = (int)strlen(promptLabel) + promptLen;
	if (c < TXT_COLS) putCh(ROW_HELP, c, '_', COL_BLACK, COL_AMBER);
}

static void renderAll(void)
{
	int i;
	memset(cells, 0, sizeof(cells));
	for (i = 0; i < TXT_ROWS; i++) fillRow(i, COL_BLACK);
	renderTitleAndTabs();
	DBG("Titel/Tabs ok\n");
	switch (activeTab) {
		case TAB_HEX: renderHexTab(); DBG("HexTab ok\n"); break;
		case TAB_SCAN: renderScanTab(); break;
		case TAB_PATTERN: renderPatternTab(); break;
		case TAB_TASKS: renderTasksTab(); break;
		case TAB_HELP: renderHelpTab(); break;
	}
	/* Statuszeile */
	{
		UBYTE fg = COL_CYAN, bg = COL_BLACK;
		if (statusKind == 1) fg = COL_GREEN; else if (statusKind == 2) fg = COL_YELLOW; else if (statusKind == 3) fg = COL_ORANGE;
		fillRow(ROW_STATUS, COL_BLACK);
		putStr(ROW_STATUS, 0, statusMsg, fg, COL_BLACK);
		(void)bg;
	}
	if (promptActive) renderPromptRow();
}

/*--------------------------------------------------------------- Aktionen */
static void actionGoto(void)
{
	char buf[24]; ULONG v;
	if (!doPrompt("Gehe zu Adresse (hex, z.B. C01234): ", buf, 20)) return;
	if (!parseNum(buf, &v)) { setStatus(3, "Ungültige Adresse (Hex, mit oder ohne $)."); return; }
	hexJumpTo(v, 0);
	setStatus(1, "Adresse $%08lX", (unsigned long)v);
}

static void actionSearch(void)
{
	char buf[64];
	if (!doPrompt("Suche (/): Hex-Bytes '48 65 6C' oder 't:Text': ", buf, 60)) return;
	doSearch(buf);
}

static void actionEdit(void)
{
	char buf[12];
	if (!doPrompt("Byte patchen - zwei Hex-Ziffern: ", buf, 8)) return;
	doEditByte(buf);
}

static void actionFirstScan(void)
{
	char buf[48];
	if (!doPrompt("Erster Scan - Wert (leer=unbekannt; = > < != a..b): ", buf, 44)) return;
	doFirstScan(buf);
}

static void actionFilter(void)
{
	char buf[48];
	if (!doPrompt("Filter: c=geändert, u=unverändert, >=größer, <=kleiner, =Wert, !=Wert: ", buf, 44)) return;
	doNextScan(buf, 1);
}

static void actionSaveSnap(void)
{
	char buf[64];
	if (!doPrompt("Snapshot speichern als (DF0:Snapshots/<Name>.snap): ", buf, 56)) return;
	doSaveSnapshot(buf);
}

static void actionLoadSnap(void)
{
	char buf[64];
	if (!doPrompt("Snapshot laden aus (DF0:Snapshots/<Name>.snap): ", buf, 56)) return;
	doLoadSnapshot(buf);
}

static void actionApplyPatternAtCursor(void)
{
	if (patSel >= patCount) return;
	if (patMatchesAt(&pats[patSel], hexCursor)) {
		activePat = patSel; activePatAddr = hexCursor;
		setStatus(1, "Muster '%s' angewendet bei $%08lX.", pats[activePat].name, (unsigned long)hexCursor);
	} else {
		setStatus(2, "Muster '%s' passt an $%08lX nicht (feste Felder weichen ab).", pats[patSel].name, (unsigned long)hexCursor);
	}
}

static void switchTabFromClick(int col, int row);
static void handleMouse(int mx, int my, int button);
static void handleVanilla(UBYTE ch);
static void handleRaw(UWORD raw, UWORD qual);

static void handleTabKeys(int raw, UWORD qual, UBYTE ch, int *handled)
{
	*handled = 0;
	if (raw) {
		int shift = (qual & 3) != 0;
		if (raw >= 0x50 && raw <= 0x54) {
			int k = raw - 0x50, old = activeTab;
			setTab(k);
			if (k == TAB_TASKS) refreshTasks();
			if (k != old) statusMsg[0] = 0;
			if (k == TAB_SCAN && scopeType == SCOPE_WINDOW) { /* Fensterdaten unveraendert */ }
			*handled = 1;
			return;
		}
		if (activeTab == TAB_HEX) {
			if (raw == 0x4C) { hexMove(shift ? -HEX_PAGE : -16); *handled = 1; }
			else if (raw == 0x4D) { hexMove(shift ? HEX_PAGE : 16); *handled = 1; }
			else if (raw == 0x4E) { hexMove(1); *handled = 1; }
			else if (raw == 0x4F) { hexMove(-1); *handled = 1; }
		} else if (activeTab == TAB_SCAN) {
			if (raw == 0x4C) { scanSel--; if (scanSel < 0) scanSel = 0; if (scanSel < scanResultScroll) scanResultScroll = scanSel; *handled = 1; }
			else if (raw == 0x4D) { scanSel++; if (scanSel >= (int)scanHits) scanSel = scanHits ? (int)scanHits - 1 : 0; if (scanSel >= scanResultScroll + 18) scanResultScroll = scanSel - 17; *handled = 1; }
			else if (raw == 0x4E) { scanResultScroll += 18; if (scanResultScroll >= (int)scanHits) scanResultScroll = scanHits > 18 ? (int)scanHits - 18 : 0; *handled = 1; }
			else if (raw == 0x4F) { scanResultScroll -= 18; if (scanResultScroll < 0) scanResultScroll = 0; *handled = 1; }
		} else if (activeTab == TAB_PATTERN) {
			if (raw == 0x4C) { patSel--; if (patSel < 0) patSel = patCount ? patCount - 1 : 0; if (patSel < patScroll) patScroll = patSel; *handled = 1; }
			else if (raw == 0x4D) { patSel++; if (patSel >= patCount) patSel = 0; if (patSel >= patScroll + 9) patScroll = patSel - 8; *handled = 1; }
		} else if (activeTab == TAB_TASKS) {
			if (raw == 0x4C) { taskSel--; if (taskSel < 0) taskSel = taskCount ? taskCount - 1 : 0; if (taskSel < taskScroll) taskScroll = taskSel; *handled = 1; }
			else if (raw == 0x4D) { taskSel++; if (taskSel >= taskCount) taskSel = 0; if (taskSel >= taskScroll + 18) taskScroll = taskSel - 17; *handled = 1; }
		} else if (activeTab == TAB_HELP) {
			if (raw == 0x4C) { helpScroll -= 4; if (helpScroll < 0) helpScroll = 0; *handled = 1; }
			else if (raw == 0x4D) { helpScroll += 4; if (helpScroll > 44) helpScroll = 44; *handled = 1; }
		}
		/* Pfeiltasten sind in A500 Lab standardmaessig vom Joystick-Emu an Port 1
		   belegt; deshalb zusaetzlich I/J/K/L und ','/'.' als Navigation: */
		if (!ch) return;
	}
	if (!ch) return;
	/* Navigationsbuchstaben (auch im RAWKEY-Betrieb) */
	if (activeTab == TAB_HEX) {
		if (ch == 'i') { hexMove(-16); *handled = 1; return; }
		if (ch == 'k') { hexMove(16); *handled = 1; return; }
		if (ch == 'j') { hexMove(-1); *handled = 1; return; }
		if (ch == 'l') { hexMove(1); *handled = 1; return; }
		if (ch == ',') { hexMove(-HEX_PAGE); *handled = 1; return; }
		if (ch == '.') { hexMove(HEX_PAGE); *handled = 1; return; }
	} else if (activeTab == TAB_SCAN) {
		if (ch == 'i' || ch == 'I') { scanSel--; if (scanSel < 0) scanSel = 0; if (scanSel < scanResultScroll) scanResultScroll = scanSel; *handled = 1; return; }
		if (ch == 'k' || ch == 'K') { scanSel++; if (scanSel >= (int)scanHits) scanSel = scanHits ? (int)scanHits - 1 : 0; if (scanSel >= scanResultScroll + 18) scanResultScroll = scanSel - 17; *handled = 1; return; }
		if (ch == ',') { scanResultScroll -= 18; if (scanResultScroll < 0) scanResultScroll = 0; *handled = 1; return; }
		if (ch == '.') { scanResultScroll += 18; if (scanResultScroll >= (int)scanHits) scanResultScroll = scanHits > 18 ? (int)scanHits - 18 : 0; *handled = 1; return; }
	} else if (activeTab == TAB_PATTERN) {
		if (ch == 'i' || ch == 'I') { patSel--; if (patSel < 0) patSel = patCount ? patCount - 1 : 0; if (patSel < patScroll) patScroll = patSel; *handled = 1; return; }
		if (ch == 'k' || ch == 'K') { patSel++; if (patSel >= patCount) patSel = 0; if (patSel >= patScroll + 9) patScroll = patSel - 8; *handled = 1; return; }
	} else if (activeTab == TAB_TASKS) {
		if (ch == 'i' || ch == 'I') { taskSel--; if (taskSel < 0) taskSel = taskCount ? taskCount - 1 : 0; if (taskSel < taskScroll) taskScroll = taskSel; *handled = 1; return; }
		if (ch == 'k' || ch == 'K') { taskSel++; if (taskSel >= taskCount) taskSel = 0; if (taskSel >= taskScroll + 18) taskScroll = taskSel - 17; *handled = 1; return; }
	} else if (activeTab == TAB_HELP) {
		if (ch == 'i' || ch == 'I') { helpScroll -= 4; if (helpScroll < 0) helpScroll = 0; *handled = 1; return; }
		if (ch == 'k' || ch == 'K') { helpScroll += 4; if (helpScroll > 44) helpScroll = 44; *handled = 1; return; }
	}
	*handled = 1;
	if (ch == 'q' || ch == 'Q') {
		char buf[4];
		if (doPrompt("HexLab beenden? (j/nein): ", buf, 4) && (ciEq(buf[0], 'j') || ciEq(buf[0], 'y'))) { extern int quitRequested; quitRequested = 1; }
		return;
	}
	switch (activeTab) {
		case TAB_HEX:
			if (ch == 'g' || ch == 'G') { *handled = 1; actionGoto(); }
			else if (ch == '/') actionSearch();
			else if (ch == 'n') { if (searchHitCount) jumpToSearchHit((searchHitSel + 1) % searchHitCount); else setStatus(2, "Keine Suchtreffer - '/' startet eine Suche."); }
			else if (ch == 'N') { if (searchHitCount) jumpToSearchHit((searchHitSel + searchHitCount - 1) % searchHitCount); }
			else if (ch == 'e' || ch == 'E') actionEdit();
			else if (ch == 'u' || ch == 'U') doUndoPatch();
			else if (ch == 'm' || ch == 'M') toggleBookmark(hexCursor);
			else if (ch == 'b' || ch == 'B') nextBookmark();
			else if (ch == 'd' || ch == 'D') {
				baselineDiff = !baselineDiff;
				if (baselineDiff && !(snapValid && snapBlocks.count == 1 && !viewFile)) setStatus(2, "Diff benötigt eine Fenster-Baseline (Scan im Fenster-Modus) und die Live-Ansicht (v).");
				else setStatus(0, "Diff zur Baseline: %s", baselineDiff ? "an" : "aus");
			}
			else if (ch == 'v' || ch == 'V') {
				if (!fileLoaded) setStatus(2, "Keine Snapshot-Datei geladen (F2: L lädt eine Datei).");
				else { viewFile = !viewFile; setStatus(0, "Ansicht: %s", viewFile ? "Snapshot-Datei" : "Live-RAM"); }
			}
			else if (ch == 'w' || ch == 'W') {
				ULONG base = hexPageBase & ~0xFFFUL;
				winBase = base; scopeType = SCOPE_WINDOW;
				if (winLen > SNAP_MAX) winLen = 65536;
				setStatus(1, "Fenster ab $%08lX (%lu KiB) als Scan-Bereich gesetzt (F2).", (unsigned long)winBase, (unsigned long)(winLen / 1024));
			}
			else if (ch == '?') setTab(TAB_HELP);
			else *handled = 0;
			break;
		case TAB_SCAN:
			if (ch == 'n' || ch == 'N') { *handled = 1; actionFirstScan(); }
			else if (ch == 'f' || ch == 'F') { *handled = 1; actionFilter(); }
			else if (ch == 'r' || ch == 'R') { *handled = 1; doResetScan(); setStatus(0, "Scan zurückgesetzt."); }
			else if (ch == 't' || ch == 'T') {
				scopeType = (scopeType + 1) % 3; cellsValid = 0;
				if (scopeType == SCOPE_TASK) { refreshTasks(); if (!scanTask) { int i; for (i = 0; i < taskCount; i++) if (!tasks[i].isSelf) { scanTask = tasks[i].task; copyStr(scanTaskName, tasks[i].name, 20); break; } }
					setStatus(scanTask ? 0 : 2, scanTask ? "Bereich: Aufgabe '%s' - Bereichswechsel setzt Baseline/Treffer nicht zurück; 'r' für Neustart." : "Keine andere Aufgabe gefunden - bitte F4.", scanTaskName); }
				else if (scopeType == SCOPE_WINDOW) setStatus(0, "Bereich: Fenster $%08lX-$%08lX (%lu KiB).", (unsigned long)winBase, (unsigned long)(winBase + winLen - 1), (unsigned long)(winLen / 1024));
				else setStatus(0, "Bereich: Gesamt-RAM (Wertsuche). 'r' für Neustart.");
			}
			else if (ch == 'w' || ch == 'W') {
				if (scanW == 1 && !scanSigned) { scanW = 1; scanSigned = 1; }
				else if (scanW == 1) { scanW = 2; scanSigned = 0; }
				else if (scanW == 2 && !scanSigned) { scanW = 2; scanSigned = 1; }
				else if (scanW == 2) { scanW = 4; scanSigned = 0; }
				else if (!scanSigned) { scanW = 4; scanSigned = 1; }
				else { scanW = 1; scanSigned = 0; }
				setStatus(0, "Werttyp: %s (%d Byte(s), ausgerichtet).", widthName(scanW, scanSigned), scanW);
			}
			else if (ch == '[') { if (winLen > 16384) { winLen /= 2; winBase &= ~(winLen - 1); } setStatus(0, "Fenster: %lu KiB ab $%08lX", (unsigned long)(winLen / 1024), (unsigned long)winBase); }
			else if (ch == ']') { if (winLen < 131072) { winLen *= 2; winBase &= ~(winLen - 1); } setStatus(0, "Fenster: %lu KiB ab $%08lX", (unsigned long)(winLen / 1024), (unsigned long)winBase); }
			else if (ch == 'S') actionSaveSnap();
			else if (ch == 'L') actionLoadSnap();
			else if (ch == 13) {
				ULONG a, o, n;
				if (hitIndexToAddr((ULONG)scanSel, &a, &o, &n)) { setTab(TAB_HEX); hexJumpTo(a, 1); setStatus(0, "Treffer bei $%08lX (vorher $%lX, jetzt $%lX).", (unsigned long)a, (unsigned long)o, (unsigned long)n); }
				else setStatus(2, "Kein Treffer markiert.");
			}
			else *handled = 0;
			break;
		case TAB_PATTERN:
			if (ch == 'a' || ch == 'A') { *handled = 1; actionApplyPatternAtCursor(); }
			else if (ch == 's' || ch == 'S') { *handled = 1; if (patSel < patCount) patternSearch(patSel); }
			else if (ch == 'n' || ch == 'N') {
				if (patHitCount > 0) {
					patHitSel = (ch == 'n') ? (patHitSel + 1) % patHitCount : (patHitSel + patHitCount - 1) % patHitCount;
					activePat = patSel; activePatAddr = patHits[patHitSel];
					setStatus(1, "Muster-Treffer %d/%d bei $%08lX.", patHitSel + 1, patHitCount, (unsigned long)activePatAddr);
				} else setStatus(2, "Keine Muster-Treffer - 's' sucht mit dem gewählten Muster.");
			}
			else if (ch == 13) {
				if (patHitCount > 0) {
					activePat = patSel; activePatAddr = patHits[patHitSel];
					setTab(TAB_HEX); hexJumpTo(activePatAddr, 1);
					setStatus(1, "Muster '%s' bei $%08lX angewendet.", pats[activePat].name, (unsigned long)activePatAddr);
				} else setStatus(2, "Kein Muster-Treffer - 's' sucht zuerst.");
			}
			else if (ch == 27) { activePat = -1; setStatus(0, "Muster-Hervorhebung aus."); }
			else if (ch == 'l' || ch == 'L') loadPatterns(1);
			else *handled = 0;
			break;
		case TAB_TASKS:
			if (ch == 'r' || ch == 'R') { refreshTasks(); setStatus(0, "Aufgabenliste aktualisiert (%d Aufgaben).", taskCount); }
			else if (ch == 'z' || ch == 'Z') { launchDemo(); Delay(10); refreshTasks(); setStatus(demoStarted ? 1 : 3, demoStarted ? "Demo-Ziel gestartet (DF0:HexLabDemo)." : "DF0:HexLabDemo konnte nicht gestartet werden."); }
			else if (ch == 13) {
				if (taskSel < taskCount) {
					scanTask = tasks[taskSel].task; copyStr(scanTaskName, tasks[taskSel].name, 20); scopeType = SCOPE_TASK;
					setTab(TAB_SCAN); setStatus(1, "Scan-Aufgabe: %s (%lu Bytes in %d Blöcken).", scanTaskName, (unsigned long)tasks[taskSel].memSize, tasks[taskSel].blockCount);
				}
			}
			else *handled = 0;
			break;
		case TAB_HELP:
			if (ch == 27) setTab(TAB_HEX);
			else *handled = 0;
			break;
	}
}

/* Uebersetzt Amiga-Rohcodes (physische Tastenpositionen, US-Layout) in Zeichen.
   Wird im RAWKEY-Betrieb fuer Kuerzel und Navigation (I/J/K/L) gebraucht; die
   deutschen Umlaute und Sonderzeichen tippt man in den Eingabe-Prompts, die
   ueber VANILLAKEY und die System-KeyMap laufen. */
static char rawToChar(UWORD raw, UWORD qual)
{
	static const char row1[] = "qwertyuiop";
	static const char row2[] = "asdfghjkl";
	static const char row3[] = "zxcvbnm";
	char c = 0;
	int shift = (qual & 3) != 0;
	if (raw >= 0x10 && raw <= 0x19) c = row1[raw - 0x10];
	else if (raw >= 0x20 && raw <= 0x28) c = row2[raw - 0x20];
	else if (raw >= 0x31 && raw <= 0x37) c = row3[raw - 0x31];
	else if (raw >= 0x01 && raw <= 0x09) c = (char)('1' + (raw - 0x01));
	else if (raw == 0x0A) c = '0';
	else if (raw == 0x0B) c = '-';
	else if (raw == 0x0C) c = '=';
	else if (raw == 0x1A) c = '[';
	else if (raw == 0x1B) c = ']';
	else if (raw == 0x38) c = ',';
	else if (raw == 0x39) c = '.';
	else if (raw == 0x3A) c = '/';
	else if (raw == 0x40) c = ' ';
	else if (raw == 0x41) c = 8;      /* Backspace */
	else if (raw == 0x42) c = 9;      /* Tab */
	else if (raw == 0x44) c = 13;     /* Return */
	else if (raw == 0x45) c = 27;     /* Escape */
	if (shift && c >= 'a' && c <= 'z') c = (char)(c - 32);
	return c;
}

static void handleVanilla(UBYTE ch)
{
	int handled;
	handleTabKeys(0, 0, ch, &handled);
}

static void handleRaw(UWORD raw, UWORD qual)
{
	int handled;
	char ch = rawToChar(raw, qual);
	handleTabKeys((int)raw, qual, (UBYTE)ch, &handled);
}

static void switchTabFromClick(int col, int row)
{
	static const int tabCol[TAB_COUNT] = { 1, 10, 20, 32, 46 };
	static const int tabLen[TAB_COUNT] = { 8, 9, 11, 13, 9 };
	int k;
	if (row != ROW_TABS) return;
	for (k = 0; k < TAB_COUNT; k++) {
		if (col >= tabCol[k] && col < tabCol[k] + tabLen[k]) {
			int old = activeTab;
			setTab(k);
			if (k == TAB_TASKS) refreshTasks();
			if (k != old) statusMsg[0] = 0;
			return;
		}
	}
}

static void handleMouse(int mx, int my, int button)
{
	int col = mx / 8, row = my / 8;
	if (!button) return; /* nur linke Taste (SELECTDOWN) */
	if (row == ROW_TABS) { switchTabFromClick(col, row); return; }
	if (row >= 4 && row <= 27) {
		if (activeTab == TAB_HEX) {
			int r = row - 4;
			if (col >= 9 && col <= 56) {
				int i = (col - 9) / 3;
				hexCursor = hexPageBase + (ULONG)r * 16 + (ULONG)i;
				return;
			}
			if (col >= 58 && col <= 73) {
				hexCursor = hexPageBase + (ULONG)r * 16 + (ULONG)(col - 58);
				return;
			}
		} else if (activeTab == TAB_SCAN) {
			int i = row - 7;
			ULONG idx = (ULONG)scanResultScroll + (ULONG)i;
			if (i >= 0 && i < 18 && idx < scanHits) { scanSel = (int)idx; return; }
		} else if (activeTab == TAB_PATTERN) {
			int i = row - 4;
			int idx = patScroll + i;
			if (i >= 0 && i < 9 && idx < patCount) { patSel = idx; return; }
		} else if (activeTab == TAB_TASKS) {
			int i = row - 4;
			int idx = taskScroll + i;
			if (i >= 0 && i < 18 && idx < taskCount) { taskSel = idx; return; }
		}
	}
}

/*--------------------------------------------------------------- Initialisierung */
int quitRequested = 0;

static int openDisplay(void)
{
	struct NewScreen ns;
	struct NewWindow nw;
	int p;
	InitBitMap(&scrBM, 4, SCR_W, SCR_H);
	for (p = 0; p < 4; p++) {
		planes[p] = (UBYTE *)AllocRaster(SCR_W, SCR_H);
		if (!planes[p]) return 0;
		scrBM.Planes[p] = (PLANEPTR)planes[p];
		memset(planes[p], 0, 256 * 80);
	}
	memset(&ns, 0, sizeof(ns));
	ns.LeftEdge = 0; ns.TopEdge = 0; ns.Width = SCR_W; ns.Height = SCR_H; ns.Depth = 4;
	ns.DetailPen = 0; ns.BlockPen = 0; ns.ViewModes = HIRES; ns.Type = CUSTOMSCREEN | CUSTOMBITMAP;
	ns.DefaultTitle = NULL; ns.CustomBitMap = &scrBM;
	DBG("OpenScreen...\n");
	scr = OpenScreen(&ns);
	DBG("OpenScreen zurueck\n");
	if (!scr) return 0;
	LoadRGB4(&scr->ViewPort, palette, 16);
	DBG("Palette geladen\n");
	memset(&nw, 0, sizeof(nw));
	nw.LeftEdge = 0; nw.TopEdge = 0; nw.Width = SCR_W; nw.Height = SCR_H;
	nw.DetailPen = 0; nw.BlockPen = 0;
	nw.IDCMPFlags = HL_IDCMP_NORMAL;
	nw.Flags = WFLG_BORDERLESS | WFLG_BACKDROP | WFLG_ACTIVATE;
	nw.Type = CUSTOMSCREEN; nw.Screen = scr;
	DBG("OpenWindow...\n");
	win = OpenWindow(&nw);
	DBG("OpenWindow zurueck\n");
	if (!win) return 0;
	return 1;
}

int main(void)
{
	struct IntuiMessage *msg;
	int i, needRefresh;

	IntuitionBase = (struct IntuitionBase *)OpenLibrary((STRPTR)"intuition.library", 0);
	GfxBase = (struct GfxBase *)OpenLibrary((STRPTR)"graphics.library", 0);
	if (!IntuitionBase || !GfxBase) {
		if (IntuitionBase) CloseLibrary((struct Library *)IntuitionBase);
		if (GfxBase) CloseLibrary((struct Library *)GfxBase);
		return 20;
	}
	DBG("HexLab start\n");
	snapBuf = (UBYTE *)AllocMem(SNAP_MAX, MEMF_CLEAR);
	candBits = (UBYTE *)AllocMem(SNAP_MAX / 8, MEMF_CLEAR);
	fileBuf = (UBYTE *)AllocMem(SNAP_MAX, MEMF_CLEAR);
	cands = (Cand *)AllocMem((ULONG)(MAX_CANDS * sizeof(Cand)), MEMF_CLEAR);
	if (!snapBuf || !candBits || !fileBuf || !cands) {
		CloseLibrary((struct Library *)IntuitionBase); CloseLibrary((struct Library *)GfxBase);
		return 21;
	}
	refreshRegions();
	loadPatterns(0);
	winBase = 0x00000000UL; winLen = 65536;
	scopeType = SCOPE_WINDOW;
	{
		ULONG lo = 0xFFFFFFFFUL;
		for (i = 0; i < regionCount; i++) if (regions[i].start < lo) lo = regions[i].start;
		hexCursor = (lo != 0xFFFFFFFFUL) ? lo : 0;
		hexPageBase = hexCursor & ~0xFUL;
	}
#ifdef HL_DEBUG
	dbgOn = 1;
#endif
	DBG("Oeffne Display\n");
	if (!openDisplay()) {
		CloseLibrary((struct Library *)IntuitionBase); CloseLibrary((struct Library *)GfxBase);
		return 22;
	}
	DBG("Display offen\n");
	/* Erst das Bild aufbauen, dann erst das Demo-Ziel von Diskette laden:
	   so erscheint die Oberflaeche sofort, statt waehrend des Diskettenzugriffs
	   leer zu bleiben. */
	setStatus(0, "Bereit. Demo-Ziel wird gestartet ...");
	renderAll();
	flushScreen();
	DBG("Erste Anzeige\n");

	launchDemo();
	Delay(10);
	refreshTasks();
	if (scanTask) scopeType = SCOPE_TASK;
	else {
		scanTask = SysBase->ThisTask; copyStr(scanTaskName, "HexLab", 20);
		scopeType = SCOPE_WINDOW;
	}
	setStatus(0, "Bereit. F4 zeigt Aufgaben (Demo-Ziel), F2 startet den ersten Scan.");
	renderAll();
	flushScreen();

	{
		int tickSkip = 0;
		while (!quitRequested) {
			ULONG winsig = 1UL << win->UserPort->mp_SigBit;
			ULONG got = Wait(winsig | SIGBREAKF_CTRL_C);
			int refresh = 0;
			if (got & SIGBREAKF_CTRL_C) { quitRequested = 1; break; }
			while ((msg = (struct IntuiMessage *)GetMsg(win->UserPort))) {
				ULONG cls = msg->Class;
				UWORD code = msg->Code, qual = msg->Qualifier;
				WORD mx = msg->MouseX, my = msg->MouseY;
				ReplyMsg((struct Message *)msg);
				if (cls == IDCMP_CLOSEWINDOW) { quitRequested = 1; break; }
				else if (cls == IDCMP_ACTIVEWINDOW) { forceFull = 1; refresh = 1; }
				else if (cls == IDCMP_INTUITICKS) {
					/* Live-Aktualisierung nur jedes zweite Intuition-Tick: spart
					   Zeichenarbeit, ohne die Bedienung zu bremsen (Tasten und Maus
					   werden sofort verarbeitet). */
					tickSkip++;
					if ((tickSkip & 1) == 0) refresh = 1;
				}
				else if (cls == IDCMP_RAWKEY) {
					if (!(code & 0x80)) { handleRaw((UWORD)(code & 0x7F), qual); refresh = 1; }
				}
				else if (cls == IDCMP_VANILLAKEY) {
					if (promptActive) { handleVanilla((UBYTE)(code & 0xFF)); refresh = 1; }
				}
				else if (cls == IDCMP_MOUSEBUTTONS) {
					if (code == SELECTDOWN) { handleMouse((int)mx, (int)my, 1); refresh = 1; }
				}
			}
			if (refresh && !quitRequested) { renderAll(); flushScreen(); }
		}
	}
	(void)needRefresh;
	DBG("HexLab Ende\n");
	if (win) CloseWindow(win);
	if (scr) CloseScreen(scr);
	CloseLibrary((struct Library *)IntuitionBase);
	CloseLibrary((struct Library *)GfxBase);
	return 0;
}
