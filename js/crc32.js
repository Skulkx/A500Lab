/*-------------------------------------------------------------------------
| A500 Lab - CRC32-Hilfsfunktion
|
| Uebernommen aus example.js des Scripted Amiga Emulator (SAE),
| https://github.com/naTmeg/ScriptedAmigaEmulator
| Commit 8ebce7b8beb9ebe243e5ea7b5150b3f16f665303
| Copyright (C) 2012 Rupert Hausberger
|
| This program is free software; you can redistribute it and/or
| modify it under the terms of the GNU General Public License
| as published by the Free Software Foundation; either version 2
| of the License, or (at your option) any later version.
|
| This program is distributed in the hope that it will be useful,
| but WITHOUT ANY WARRANTY; without even the implied warranty of
| MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
| GNU General Public License for more details.
|
| Siehe licenses/GPL-2.0.txt und THIRD-PARTY.md.
|
| SAE selbst berechnet CRC32 nur intern (SAEF_crc32). Fuer die
| Config-Felder rom.crc32 / floppy.drive[n].file.crc32 braucht die
| Oberflaeche denselben Wert. Erwartet wird hier ein Uint8Array,
| ArrayBuffer, normales Byte-Array oder ein Binary-String.
-------------------------------------------------------------------------*/

var A500_CRC32_TABLE = (function() {
	var table = new Uint32Array(256);
	var n, c, k;

	for (n = 0; n < 256; n++) {
		c = n;
		for (k = 0; k < 8; k++)
			c = ((c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)) >>> 0;
		table[n] = c;
	}
	return table;
})();

function crc32(data) {
	var length, i, crc = 0xffffffff;

	if (typeof data === "string") {
		length = data.length;
		for (i = 0; i < length; i++)
			crc = A500_CRC32_TABLE[(crc ^ data.charCodeAt(i)) & 0xff] ^ (crc >>> 8);
	} else {
		if (data instanceof ArrayBuffer)
			data = new Uint8Array(data);
		length = data.length;
		for (i = 0; i < length; i++)
			crc = A500_CRC32_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
	}
	return (crc ^ 0xffffffff) >>> 0;
}

/* Kleiner Selbsttest wie im SAE-Beispiel: wirft, wenn die Tabelle falsch ist. */
if (crc32("The quick brown fox jumps over the lazy dog") !== 0x414fa339)
	throw new Error("CRC32-Selbsttest fehlgeschlagen");
