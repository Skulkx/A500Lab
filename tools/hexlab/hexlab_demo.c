/*-------------------------------------------------------------------------
| HexLabDemo - kleines Zielprogramm fuer den HexLab-Scan
| Copyright (C) 2026 die A500-Lab-Autoren
| License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
|
| Wird von HexLab per LoadSeg geladen und mit CreateProc als eigener Prozess
| gestartet. Der Prozess laeuft ohne CLI (pr_CLI = 0); deshalb kommt dieses
| Programm ohne vbcc-Startup aus: Einstieg demo_entry direkt am Codeanfang,
| SysBase aus ($4).w, DOSBase per OpenLibrary. Es belegt seinen Zustand mit
| AllocMem (landet in tc_MemEntry des Prozesses) und veraendert ihn laufend.
|
| Das Muster "DemoWerte" in HexLab (magic = $484C4142 "HLAB", health, score,
| ticks, name[16]) passt genau auf struct DemoState.
-------------------------------------------------------------------------*/
#include <exec/types.h>
#include <exec/memory.h>
#include <proto/exec.h>
#include <proto/dos.h>

struct ExecBase *SysBase;
struct DosLibrary *DOSBase;

struct DemoState {
	ULONG magic;    /* 0: 'HLAB' = $484C4142 */
	ULONG health;   /* 4: 100 - (ticks % 37)  -> faellt, springt dann zurueck */
	ULONG score;    /* 8: steigt um 1..3 pro Runde */
	ULONG ticks;    /* 12: Zaehler */
	char  name[16]; /* 16: "HexLabDemo nnnn" */
};

/* Einstieg: CreateProc springt auf die erste Adresse des ersten Segments.
   Der Zustand liegt als volatile lokale Struktur auf dem Prozess-Stack; der
   Stack ist in tc_MemEntry enthalten, also findet ihn der Scan-Bereich
   "Aufgabe: HexLabDemo" (auch wenn ein ROM AllocMem nicht dort eintraegt). */
void demo_entry(void)
{
	volatile struct DemoState d;
	volatile struct DemoState *pd = &d;
	static const char prefix[] = "HexLabDemo ";
	ULONG t = 0;
	int i;
	volatile char *p;

	SysBase = *(struct ExecBase **)4;
	DOSBase = (struct DosLibrary *)OpenLibrary((STRPTR)"dos.library", 0);
	if (!DOSBase)
		for (;;) { }
	pd->magic = 0x484C4142UL;
	pd->health = 100;
	pd->score = 0;
	pd->ticks = 0;
	for (i = 0; i < 16; i++) pd->name[i] = 0;
	for (i = 0; prefix[i]; i++) pd->name[i] = prefix[i];
	for (;;) {
		Delay(10);
		t++;
		pd->ticks = t;
		pd->score = pd->score + 1UL + (t % 3UL);
		pd->health = 100UL - (t % 37UL);
		p = &pd->name[11];
		p[0] = (char)('0' + (t / 1000) % 10);
		p[1] = (char)('0' + (t / 100) % 10);
		p[2] = (char)('0' + (t / 10) % 10);
		p[3] = (char)('0' + t % 10);
	}
}
