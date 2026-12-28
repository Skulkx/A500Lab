; A500 Lab - SetMap (deutsche Tastaturbelegung)
; Copyright (C) 2026 die A500-Lab-Autoren
; License: GPL-2.0-or-later (see LICENSE and licenses/GPL-2.0.txt)
;
; Kleines eigenstaendiges Hilfsprogramm (kein Commodore-Code): laedt
; DF0:devs/keymaps/d, haengt den KeyMapNode in die kr_List von
; keymap.resource ein und setzt die Standard-KeyMap ueber console.device
; (CD_SETDEFAULTKEYMAP). Damit gilt die deutsche Belegung auch in einer
; Shell/Anwendung, die danach gestartet wird (z. B. AMOSPro), ohne dass
; das Workbench-SetMap mitgeliefert werden muss.
;
; Aufruf: DF0:SetMap   (Name "d" und Pfad sind fest eingebaut; die Diskette
; liegt immer in DF0, wenn sie ueber die AMOS-Karte gebootet wird)
;
; Bauen (vasm 2.0, Motorola-Syntax, 1.3-kompatible Hunks ohne Symbole):
;   vasmm68k_mot -Fhunkexe -kick1hunks -m68000 -nosym -o SetMap SetMap.s
; Die fertige Datei tools/keymap/SetMap wird von tools/build-amos-adf.py
; mit auf die AMOS-Diskette gelegt.

        section code,code
start:
        move.l  ($4).w,a6               ; SysBase
        lea     resname(pc),a1
        jsr     -498(a6)                ; OpenResource("keymap.resource")
        tst.l   d0
        beq     done_ok
        move.l  d0,resource

        lea     dosname(pc),a1
        moveq   #0,d0
        jsr     -552(a6)                ; OpenLibrary("dos.library",0)
        tst.l   d0
        beq     done_ok
        move.l  d0,dosbase
        move.l  a6,sysbase
        move.l  d0,a6                   ; DOSBase
        lea     keypath(pc),a0
        move.l  a0,d1
        jsr     -150(a6)                ; LoadSeg(name in d1) -> BPTR
        move.l  d0,seglist
        move.l  sysbase,a6              ; SysBase
        tst.l   d0
        beq     done_close_dos
        lsl.l   #2,d0                   ; BPTR -> Adresse des Hunk-Links
        addq.l  #4,d0                   ; KeyMapNode = erste Hunk-Daten
        move.l  d0,node
        move.l  resource,a0
        adda.l  #14,a0                  ; kr_List
        move.l  d0,a1
        jsr     -240(a6)                ; AddHead(kr_List, node)

        ; MsgPort initialisieren (mp_SigBit/mp_SigTask fuer die DoIO-Antwort)
        lea     port,a0
        moveq   #0,d1
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.l  d1,(a0)+
        move.w  d1,(a0)
        lea     port,a0
        move.b  #4,8(a0)                ; ln_Type = NT_MSGPORT
        move.b  #0,14(a0)               ; mp_Flags = PA_SIGNAL
        lea     24(a0),a1
        move.l  a1,20(a0)               ; lh_Head = &lh_Tail
        clr.l   24(a0)                  ; lh_Tail = 0
        move.l  a0,28(a0)               ; lh_TailPred = &lh_Head

        suba.l  a0,a0
        jsr     -294(a6)                ; FindTask(NULL)
        move.l  d0,port+16              ; mp_SigTask
        moveq   #-1,d0
        jsr     -330(a6)                ; AllocSignal(-1)
        move.b  d0,port+15              ; mp_SigBit

        ; IOStdReq nullen (48 Bytes)
        lea     ioreq,a0
        moveq   #0,d1
        moveq   #11,d2
.zloop:
        move.l  d1,(a0)+
        dbra    d2,.zloop
        lea     ioreq,a0
        lea     port,a1
        move.l  a1,14(a0)               ; mn_ReplyPort
        move.w  #48,18(a0)              ; mn_Length

        lea     conname(pc),a0
        moveq   #-1,d0                  ; Unit -1
        lea     ioreq,a1
        moveq   #0,d1
        jsr     -444(a6)                ; OpenDevice("console.device",-1,ioreq,0)
        tst.l   d0
        bne     done_close_dos

        lea     ioreq,a0
        move.w  #12,28(a0)              ; io_Command = CD_SETDEFAULTKEYMAP
        move.l  node,a1
        add.l   #14,a1                  ; &kn_KeyMap
        move.l  a1,40(a0)               ; io_Data
        move.l  #32,36(a0)              ; io_Length
        lea     ioreq,a1
        jsr     -456(a6)                ; DoIO(a1=ioreq)

        lea     ioreq,a1
        jsr     -450(a6)                ; CloseDevice(a1=ioreq)
done_close_dos:
        move.l  dosbase,a1
        move.l  sysbase,a6
        jsr     -414(a6)                ; CloseLibrary(dos.library)
done_ok:
        moveq   #0,d0
        rts

resname:        dc.b    "keymap.resource",0
dosname:        dc.b    "dos.library",0
conname:        dc.b    "console.device",0
keypath:        dc.b    "DF0:devs/keymaps/d",0
        even
resource:       dc.l    0
sysbase:        dc.l    0
dosbase:        dc.l    0
seglist:        dc.l    0
node:           dc.l    0
        even
port:           ds.b    34
        even
ioreq:          ds.b    48
