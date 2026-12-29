# Ergebnis Machbarkeits-Spike A600 / A1200

Stand: 29.12.2026. Umgebung: Windows (Node 24.16.0), sichtbares Chromium
149.0.7827.55 über Playwright 1.66.1, lokaler Server `127.0.0.1`, SAE 0.9.20
mit den vorhandenen Projekt-Patches (u. a. P2, P3). Rohdaten mit Logs,
Fehlern und Debugger-Ergebnissen: [`results/results-headed.json`](results/results-headed.json).
Die PNGs in `results/` stammen aus diesem Lauf.

Eigene ROMs für die Kickstart-Läufe (liegen außerhalb des Repositories, nicht
mitgeliefert):

- `kick40068.A1200.rom` (Kickstart 3.1, Rev. 40.068, 512 KiB, SHA-256
  `6D43840D4099A74170EA0F0425B6257C3891EBCAA39C4D1840075A9AB22B5707`)
- `kick40063.A600.rom` (Kickstart 3.1, Rev. 40.063, 512 KiB, SHA-256
  `8C8A0CF04F91B88EAF0C4F1126041987067E2286A8EE590BDBAE447A8000C5EE`)

## Messwerte (sichtbares Chromium)

| Fall | Boot-Bild | FPS Ø / min (nach Boot) | CPU max | Debugger | Befund |
|---|---:|---:|---:|---|---|
| A500, 512K Chip + 512K Slow, AROS (`a500-aros`) | 8,77 s | 50,0 / 49,4 | 31 % | OK (68000) | Referenz, AROS-Logo |
| A600, 1 MiB Chip, AROS (`a600-aros-1m`) | 8,76 s | 49,9 / 48,8 | 28 % | OK (68000) | AROS-Logo |
| A600, 2 MiB Chip + 4 MiB Fast + RTC, AROS (`a600-aros-2m-4m`) | 8,76 s | 50,1 / 49,4 | 31 % | OK (68000) | AROS-Logo |
| A1200, 2 MiB Chip, AROS (`a1200-aros-2m`) | 6,01 s | 50,3 / 48,8 | 28 % | OK (68020) | AROS-Logo |
| A1200, 2 MiB Chip + 4 MiB Fast + RTC, AROS (`a1200-aros-2m-4m`) | 6,01 s | 50,1 / 48,9 | 32 % | OK (68020) | AROS-Logo |
| A1200, 2 MiB Chip + 8 MiB Fast-Override, AROS (`a1200-aros-2m-8m`) | 6,01 s | 50,2 / 48,8 | 31 % | OK (68020) | AROS-Logo |
| A1200, SuperHires 1440 × 568, AROS (`a1200-aros-4m-superhires`) | 6,02 s | 50,3 / 49,2 | 31 % | nicht getestet | Logo korrekt im 1440er-Canvas |
| A1200 über `file://`, AROS (`a1200-aros-4m-file`) | 6,01 s | 50,0 / 49,2 | 29 % | nicht getestet | funktioniert, Audio nutzt ScriptProcessor |
| A500 + `hexlab.adf`, AROS (`a500-aros-hexlab`) | 18,01 s | 50,2 / 49,4 | 32 % | – | HexLab-Fenster sichtbar |
| A600 + `hexlab.adf`, AROS (`a600-aros-2m-4m-hexlab`) | 19,76 s | 50,1 / 49,2 | 33 % | – | HexLab-Fenster sichtbar |
| A1200 + `hexlab.adf`, AROS (`a1200-aros-4m-hexlab`) | – | – | – | – | **Absturz**: `RangeError: Maximum call stack size exceeded` |
| A1200 + Kickstart 3.1 A1200 (`a1200-kickstart`) | 3,01 s | 50,2 / 49,1 | 41 % | OK (68020) | Kickstart-3.1-Bildschirm (Rev. 40.068) |
| A1200 + Kickstart 3.1 über `file://` (`a1200-kickstart-file`) | 3,02 s | 50,0 / 49,0 | 40 % | nicht getestet | funktioniert |
| A1200 + Kickstart 3.1 + `hexlab.adf` (`a1200-kickstart-hexlab`) | 10,03 s | 50,2 / 49,5 | 37 % | – | HexLab-Fenster sichtbar, kein Absturz |
| A600 + Kickstart 3.1 A600 (`a600-kickstart`) | 4,77 s | 50,1 / 49,3 | 43 % | OK (68000) | Kickstart-3.1-Bildschirm (Rev. 40.063) |
| A600 + Kickstart 3.1 + `hexlab.adf` (`a600-kickstart-hexlab`) | 13,52 s | 50,2 / 49,1 | 31 % | – | HexLab-Fenster sichtbar |
| A600 mit KickSlopStart (`a600-kickslop-negativ`) | – | – | – | – | startet ohne Fehler, bleibt grau/weiß, kein Boot |
| A1200 mit KickSlopStart (`a1200-kickslop-negativ`) | – | – | – | – | startet ohne Fehler, bleibt grau/weiß, kein Boot |

Zusätzlich (nicht in der Standardmatrix, eigener Lauf): A1200 + AROS + 4 MiB
Fast mit einem per `rdbtool`/`xdftool` erzeugten 16-MiB-HDF (DOS1/FFS,
Partition `DH0`) im IDE-Slot. Der Start läuft ohne Fehler, AROS-Logo bei
6,79 s, 49,9 FPS, CPU max 61 % (`results/a1200-aros-4m-hdf.png`). Ob das OS
die Platte sieht, wurde nicht geprüft.

## Befunde

1. **A600 trägt mit AROS und Kickstart 3.1.** Beide ROMs booten
   (AROS-Logo bei ~8,8 s, Kickstart-3.1-Bildschirm bei 4,8 s), CPU-Last und
   Tempo sind unkritisch, der Debugger funktioniert auf dem 68000. Mit
   Kickstart 3.1 läuft auch `hexlab.adf` (HexLab-Fenster nach 13,5 s).

2. **A1200 trägt mit eigenem Kickstart 3.1.** Kickstart 3.1 (Rev. 40.068)
   bootet bei 3,0 s bis zum bekannten Kickstart-Bildschirm; mit
   `hexlab.adf` erscheint das HexLab-Fenster nach 10,0 s, ebenfalls über
   `file://`. Der 68020-Debugger (Disassembler ab PC, `debugStep()` mit
   Haltegrund `step`) funktioniert. Die Ausgabe ist mit 720 × 568 und mit
   SuperHires 1440 × 568 (AROS) korrekt; AGA-spezifische Spielmodi wurden
   noch nicht getestet.

3. **A1200 + AROS: AGA-Sprite-Rekursion in SAE.** Beim Boot von `hexlab.adf`
   unter A1200/AROS stürzt der Emulator nach ca. 13 s mit einem
   Stack-Overflow ab; unter A500/A600 mit AROS sowie unter A1200 mit
   Kickstart 3.1 tritt er mit derselben Diskette nicht auf:

   ```text
   RangeError: Maximum call stack size exceeded
     at pfield_do_linetoscr_sprite_shdelay (sae/playfield.js:2146)
     at pfield_do_linetoscr_sprite_shdelay (sae/playfield.js:2163) ...
   ```

   `pfield_do_linetoscr_sprite_shdelay` ruft in Zeile 2163 den Alias
   `pfield_do_linetoscr_shdelay_sprite` mit unverändertem `dpix` und
   `dpix + add` auf. Da `pfield_do_linetoscr_sprite` (und damit der Alias)
   in Zeile 2292 auf genau diese Funktion zeigt und `add != 0` ist, ruft sie
   sich rekursiv ohne Basisfall auf. Die Ausnahme läuft aus `m68k_cycle`
   (`sae/m68k.js:319`) heraus. Der Fehler steckt also im AGA-Sprite-Pfad
   (Subpixel-Delay) und wird von AROS auf dem A1200 ausgelöst; ob weitere
   AGA-Software unter Kickstart 3.1 denselben Pfad erreicht, ist offen und
   muss getestet werden. Da AROS die einzige mitgelieferte freie ROM-Option
   ist, sollte der Pfad vor einer A1200-Freigabe mit AROS repariert werden.

4. **KickSlopStart ist auf A600/A1200 nicht nutzbar.** Es startet zwar ohne
   Konfigurationsfehler, liefert aber kein Boot-Bild (grau/weiß). Das ist
   erwartbar (256-KiB-A500-ROM) und bestätigt, dass die Oberfläche modell-
   und ROM-abhängig prüfen bzw. erklären muss.

5. **ROM-Frage:** A600/A1200 funktionieren mit den getesteten Kickstart-3.1-
   ROMs; AROS funktioniert auf beiden Modellen bis auf den genannten
   A1200/AROS-Sprite-Absturz. Die ROMs liegen nur lokal außerhalb des
   Repositories und dürfen nicht mitgeliefert werden.

## Empfehlung

- **A600:** technisch tragfähig (AROS, Kickstart 3.1, HexLab, Debugger OK);
  Aufwand liegt in Modellwahl, ROM-Prüfung, UI/Board und Tests. KickSlopStart
  muss für A600 gesperrt/erklärt werden.
- **A1200:** mit eigenem Kickstart 3.1 bereits gut nutzbar (Boot, HexLab,
  Debugger, ~50 FPS, `file://`). Mit dem mitgelieferten AROS ist der
  AGA-Sprite-Rekursionsfehler ein Blocker für die betroffene Software; der
  Fehler ist präzise lokalisiert und wirkt eng begrenzt, sollte aber vor
  einer Freigabe behoben und mit weiteren AGA-Tests (Sprites, Scroll-Delay,
  Workbench, Spiele/Demos) abgesichert werden.
- **Nächster Schritt:** `playfield.js`-Fehler in einem separaten SAE-Patch
  beheben und die HexLab-/AGA-Fälle mit AROS erneut laufen lassen; danach
  eine kleine AGA-Testdiskette bzw. freie Demo für HAM8/256 Farben/Sprites
  ergänzen.
