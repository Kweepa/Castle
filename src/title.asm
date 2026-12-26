; The title picture, shown while the game loads, and a page of instructions after it, from disc or tape alike.
; tools/build.py assembles this with title.dat: assets/title.png and the instructions, packed by tools/title.py.
; It's a MODE 1 screen cut to its bottom 15 rows, above where the game goes. The last 2 rows are left for words,
; which the OS can print too: "Rewind tape", for one.
!cpu 6502

OSFILE = $ffdd
OSWRCH = $ffee
OSBYTE = $fff4
OSCLI  = $fff7
CRTC   = $fe00

ROWS    = 15
PICTURE = $8000 - ROWS * 640
LAST    = $0c00		; where the last part goes, out of the game's way: 1 page of characters nobody has defined
src = $70
dst = $72
from = $74
GUIDE  = $0400		; the instructions wait here, where BASIC was and the game makes its tables: 4 pages
MODE7  = $7c00

* = $1900
start:
	ldx #0
-	lda setup,x
	jsr OSWRCH
	inx
	cpx #setup_end - setup
	bne -
	ldx #<quiet
	ldy #>quiet
	jsr OSCLI
	lda #19			; at vsync
	jsr OSBYTE
	ldx #4
-	lda crtc_regs,x
	sta CRTC
	lda crtc_values,x
	sta CRTC + 1
	dex
	bpl -
	ldx #<packed
	ldy #>packed
	lda #<PICTURE
	sta dst
	lda #>PICTURE
	jsr unpack
	ldx #<packed_guide
	ldy #>packed_guide
	lda #<GUIDE
	sta dst
	lda #>GUIDE
	jsr unpack
	ldx #0
-	lda last_code,x
	sta LAST,x
	inx
	bne -
	jmp LAST

; Unpack from YX to dst, of which A is the high byte: 1 to 127, that many bytes to copy; 128 or more, copy 3 to 130 from the distance that follows; 0, the end
unpack:
	stx src
	sty src + 1
	sta dst + 1
.next	jsr byte
	tax
	beq .done
	bmi .again
-	jsr byte
	jsr put
	dex
	bne -
	beq .next
.again	and #$7f
	tax
	inx
	inx
	inx
	jsr byte		; the distance, low byte first
	sta from
	jsr byte
	sta from + 1
	lda dst
	sec
	sbc from
	sta from
	lda dst + 1
	sbc from + 1
	sta from + 1
-	lda (from),y
	jsr put
	inc from
	bne +
	inc from + 1
+	dex
	bne -
	beq .next
.done	rts
byte:	ldy #0
	lda (src),y
	inc src
	bne +
	inc src + 1
+	rts
put:	ldy #0
	sta (dst),y
	inc dst
	bne +
	inc dst + 1
+	rts

setup:	!byte 22, 1		; MODE 1, all black for now
	!byte 19, 1, 0, 0, 0, 0, 19, 2, 0, 0, 0, 0, 19, 3, 0, 0, 0, 0
	!byte 23, 1, 0, 0, 0, 0, 0, 0, 0, 0	; no cursor
	!byte 28, 0, 31, 39, 30			; words go in the last 2 rows
setup_end:
quiet:	!text "OPT 1,0", 13	; no "Searching" and "Loading" from the tape
crtc_regs:	!byte 6, 7, 12, 13, 10
crtc_values:	!byte ROWS, 26, >(PICTURE / 8), <(PICTURE / 8), $20

last_code:
!pseudopc LAST {
	ldx #0
	ldy #words_end - words
	jsr say
	lda #$ff
	ldx #<file
	ldy #>file
	jsr OSFILE		; load the game
	ldx #words_end - words
	ldy #ready_end - words
	jsr say
	jsr press_p
	lda #22			; the instructions, in MODE 7
	jsr OSWRCH
	lda #7
	jsr OSWRCH
	lda #10			; no cursor
	sta CRTC
	lda #$20
	sta CRTC + 1
	ldx #0
-	lda GUIDE,x
	sta MODE7,x
	lda GUIDE + $100,x
	sta MODE7 + $100,x
	lda GUIDE + $200,x
	sta MODE7 + $200,x
	lda GUIDE + $300,x
	sta MODE7 + $300,x
	inx
	bne -
	jsr press_p
	lda #15			; and forget it was pressed
	ldx #1
	jsr OSBYTE
	jmp GAME		; build.py says where: only disc systems fill in the block

; Wait until P is pressed and let go
press_p:
-	jsr is_down
	bne -
-	jsr is_down
	beq -
	rts
; Z set if P is down
is_down:
	lda #129
	ldx #<-56
	ldy #$ff
	jsr OSBYTE
	cpx #$ff
	rts
; Print words from X up to Y
say:	sty limit
-	lda words,x
	jsr OSWRCH
	inx
	cpx limit
	bne -
	rts
limit:	!byte 0
name:	!text "GAME", 13
file:	!word name, 0, 0, $ff, 0, 0, 0, 0, 0	; load it where it was saved from
words:	!byte 19, 1, SOLID, 0, 0, 0, 19, 2, SHADOW, 0, 0, 0, 19, 3, LIGHT, 0, 0, 0
	!byte 31, 16, 1
	!text "Loading"
words_end:
	!byte 31, 16, 1
	!text "Press P"
ready_end:
last_end:
}
!if last_end > LAST + $100 { !error "Too much in the last part" }
!source "title.dat"
!if * > PICTURE { !error "The title loads over its own picture" }
