; Operation Bolt: BBC Model B, MODE 1 cut to 256 x 208.
; tools/build.py assembles this with data.asm, made from the editor's files.
!cpu 6502

OSWRCH = $ffee
OSWORD = $fff1
OSBYTE = $fff4
CRTC   = $fe00
PALETTE = $fe21
VIA    = $fe40		; the system's: keyboard and sound chip
EVENTS = $0220		; where the OS sends word of each frame
TIMER  = $fe45		; the high byte of the one that ticks 100 times a second

SCREEN = $5000		; 24 rows of 512 bytes, to $7fff
HUD    = SCREEN + ROWS * 512
ROWS   = 23		; of the room
ALL_ROWS = ROWS + 1
ALARM_COL = 15
NAMES_COL = 16		; the right half of the status line has the prisoner and floor, or a message

; Workspace BASIC and the cassette system don't need while we run
FLIP   = $0400		; a byte with its 4 pixels reversed
MASK   = $0500		; 1s where a pixel is colour 0
SHR    = $0600		; pixels moved right by 2
SHL    = $0700		; the 2 pixels that fall off, for the next byte
solid  = $0900		; 32 x 23 bits: where feet can't go
ROOM   = $0960		; this room, unpacked by load_room, as it now is
ROOM_SIZE = 160
NOWHERE = ROOM + ROOM_SIZE - 3	; 3 zeros: the patrol of a guard who's away from his own room
LOW2   = $0a00		; and up to $0cff, code moved there by init
LOW3   = $0d00		; and up to $0d9e, some more
LOW4   = $0380		; and up to $03df, the cassette system's: part of the music
FIGURE = $0100		; 48 bytes at the far end of the stack: use_sprite puts figures together here
; and the disc system's, once we've loaded
PICS   = $0e00		; a page a figure: picture, the screen beneath it at UNDER, and a guard's TRAIL. Then 32 bytes over: see crumb_x
UNDER  = 96
TRAIL  = 192
CORNERS = 16
LOW6   = PICS + TRAIL	; the prisoner has no trail: up to $0eff, some small routines
LOW7   = PICS + $3e0	; after the last guard's trail: one small routine
LOW    = $14e4		; and up to $18ff, more code moved there by init

FIG_H  = 24
LOW5   = FIGURE + FIG_H * 2	; and up to STACK, some small routines
STACK  = $01b0		; the lowest the stack may go: 80 bytes, of which the OS may want 36
FEET   = 20		; feet are the bottom 4 lines of the figure
MAX_X  = 248
MAX_Y  = (ROWS - 3) * 8

RED    = $0f		; inks: which of a pixel's two bits to keep
BLUE   = $f0
YELLOW = $ff
YELLOW7 = 131		; and in teletext
CYAN7  = 134
PRISONERS = 5
LIST_ROW = 3		; the first prisoner on the selection screen, then every 4 rows

THIEF = 0
ACTOR  = 1
MINER  = 2
PILOT  = 3
MOUSE = 4

; What a guard is doing
PATROL = 0
NOTICE = 1		; a moment's surprise
CHASE  = 2		; after the prisoner, a noise or the fuse box
SEARCH = 3
RETURN = 4		; back along the trail
HELD   = 5
AIM    = 6

; How long things take is set in the editor, under Gameplay: see TUNING in editor/js/rooms.js

; Where a guard is on his patrol when the prisoner walks in: see station. In strides of a cell, which take 16 updates
UNSEEN = 5		; how long he shouldn't see the prisoner for, if he can help it
ROUND = 48		; how far round to look for such a place
CLEAR = 6 * 8		; and how far away he should stay

!addr {
src = $00
dst = $02
ptr = $04
cell_src = $06
cx = $08		; cells: column, row, count
cy = $09
cn = $0a
wx = $0b		; walls and marking: column, row, length
wy = $0c
wn = $0d
mw = $0e
mh = $0f
ox = $10		; the object being looked at
oy = $11
o_low = $12
o_type = $13
o_b1 = $14
o_b2 = $15
sides = $16
bit_buf = $16		; while unpacking
plot_y = $17
sp_w = $18
sp_h = $19
t0 = $1a
t1 = $1b
t2 = $1c
t3 = $1d
sdx = $1e		; $80 when the prisoner is to the left of a guard
sdy = $1f		; $80 when above
floor = $20
mx = $21
my = $22
moving = $23
flip = $24
kx = $25		; 0, 1 right, 2 left
ky = $26		; 0, 1 down, 2 up
steps = $27
shift = $29
; The music's own, as it plays from the interrupt 50 times a second
m_voice = $28
m_low = $31
m_ptr = $36		; the tune's data
playing = $38		; the floor it's for
b0 = $2a
b1 = $2b
b2 = $2c
o_len = $2d
eorer = $2e		; $ff to plot by exclusive or
adx = $2f		; from a guard to the prisoner
ady = $30
stair_x = $32		; 2 bytes: up, down
stair_y = $34		; 2 more: $ff when the room has none
tx = $39
ty = $3a
waiting = $3b		; the ky to ignore until it's let go
who = $3c		; the chosen prisoner
ink = $3d
axis = $3e
room = $3f
; Figures: slot 0 is the prisoner, 1 to 3 the guards here
s_kind = $40		; 0 nobody, 1 prisoner, 2 guard, 3 officer, 5 dog
s_x = $44
s_y = $48
s_face = $4c		; 0 down, 1 up, 2 side
s_left = $50		; $80 when a side view faces left
s_pose = $54		; 0 standing or walking, 1 aiming, 2 hands up
s_moving = $58		; 0 if he got nowhere, or $80 + 2-pixel steps taken
s_frame = $5c
s_held = $60
s_have = $64		; bytes across of the screen saved from under them, or 0
s_atl = $68
s_ath = $6c
s_wide = $70		; bytes across of the picture
s_sx = $74		; where the picture goes
s_sy = $78
g_state = $7c
g_time = $80
g_gx = $84		; where a guard is making for
g_gy = $88
cur = $8c
pic = $8d		; 2 bytes
changed_n = $8f

px = s_x
py = s_y
face = s_face
left = s_left

; The filing system's and the network's zero page, once we've loaded
push_t = $90
victim = $91
entry_x = $92
p_l = $93
p_t = $94
kit_dirty = $95
gi = $96
flash = $97
fire_t = $98
alarm = $99
itm = $9a
follow_t = $9b		; updates until an officer comes through after the prisoner
msg = $9c
cnt = $9d
wanted = $9e		; he has fired, or held a guard up: they shoot
shoot_t = $9f
p_r = $a0
ly = $a1		; and lx: these are in pairs for los, y then x
lx = $a2
it_n = $a3
health = $a4
bul = $a5
tick = $a6
p_b = $a7
guard_count = $a9		; and how many belong here
fuse_y = $aa
blow_hi = $ab		; 0 when it isn't
see_turn = $ac
sec_t = $ad
ps = $ae
ln = $af
follow_id = $b0
ey = $b1
ex = $b2
blow = $b3		; the slot of a guard who could be knocked out now, or 0
order = $b4		; figures from the back of the room to the front
g_why = $b8		; 0 saw the prisoner, 1 heard something, 2 off to mend the fuse
g_trail = $bc		; corners to retrace, or $ff if there were too many
g_sees = $c0
b_on = $c4		; bullets: the player's, then one for each guard in the room
push_at = $c8
vs0 = $ca
old_y = $cb
old_x = $1497
msg_t = $a8
lny = $ce
lnx = $cf
iy = $cc
ix = $cd
zp_end = $d0

; The buffers of sound channels 2 and 3, which only the music uses. By voice: the high one, then the low
m_speed = $0860		; frames a step. This and the next 4 are copied from the start of the tune
m_base = $0861		; what to add to its notes
m_loud = $0863		; how far from the loudest a note starts
m_fade = $0865		; frames for each step quieter
m_start = $0867
m_pos = $0869
m_left = $086b		; steps until the next note
m_count = $086d		; notes until the end of a repeated passage, or 0
m_times = $086f
m_from = $0871
m_len = $0873
m_back = $0875		; where to go on from after it
m_vol = $0877
m_dec = $0879
m_tick = $087b

CHANGED = $1200		; what has been opened or taken, by place: see where. 128 of them, in two halves
g_stat = $1300		; every guard: 0 on duty, 1 dead, 3 searched, in his long johns, 5 a dog run off, 6 a dead officer, + 8 if only out cold
g_room = $1340		; where they fell: room and place
seen = $0880		; in the printer's buffer: the ways out of each room, for the map, and $80 once he has been there. See plan in export.mjs
g_bx = $1380
g_by = $08c0		; in the envelopes
CRUMBS = 32
crumb_x = PICS + $1e0	; where the prisoner has just been, every 4 updates, round and round. After the guards' trails
crumb_y = PICS + $2e0
door_n = $13c0		; doors this room shares with the ones to its west and north
door_x = $13c1		; 6 of them, as in ROOM
door_y = $13c7
b_x = $13cd
b_y = $13d1
b_dx = $13d5
b_dy = $13d9
b_lo = $13dd
b_hi = $13e1
g_bluff = $13e5		; looks a guard has had at the actor in a uniform, before he knows better
it_x = $13f0		; pickups in this room
it_y = $13f8
it_spr = $1400
it_lo = $1408		; where in ROOM, or which bundle
fuse_x = $1418
d_room = $1419		; kit dropped by prisoners: room + 1, or 0 when unused
d_ox = $141f
d_y = $1425
d_kit = $142b		; 8 each
kit = $145b		; keys, papers, pistol, bullets, spade, glider parts, crowbar, headlamp
uniform = kit + 8	; next, as show_kit goes along them all
dead = $1467
dark = $146c		; floors with the power cut
dark_s = $1470
g_id = $1474		; the guards in this room, by slot (0 is the prisoner)
g_axis = $1478
g_leg = $147c
g_dir = $1480
g_cool = $1484
g_dist = $1488
dug = $14b9
range = $14ba
entry_y = $1493
gi2 = $1494
lx1 = $1495
ly1 = $1496
guard_base = $1498		; the number of this room's first guard
g_at = $1499		; the low byte of where each one's data is in ROOM
g_data = $149c		; and of the guard's in each slot
blow_lo = $14a0		; where the mark over him was drawn
BLOW_UNDER = $14a1		; 24 bytes of screen from beneath it
blank = $14bb		; 16 zeros, for an empty cell
pal = $14cb
glyph = $14cf		; 9: a letter, or a line of a picture
luck = $14d8		; which barrels have food
state_end = $14d9
; For station: strides round the patrol, the first of this spell unseen, and the best spell so far
st_n = $14d9
st_from = $14da
st_best = $14db
st_long = $14dc
tele = $14dd		; $ff in MODE 1, 7 in MODE 7
bump = $14de		; the body he has just walked into, or $ff
crumb_n = $14df		; how many crumbs he has dropped, and so which is the last
g_crumb = $14e0		; and the last when each guard last saw him, or since then the one he's making for
keys = kit
papers = kit + 1
gun = kit + 2
shots = kit + 3
spade = kit + 4
parts = kit + 5
crowbar = kit + 6
lamp = kit + 7
}

* = $1900

!zone start
; Everything as it was at the start
new_castle:
	ldx #$ff
	txs
	lda #>CHANGED
	ldx #>(state_end - CHANGED)
	jsr clear		; which leaves A = 0
	ldx #<state_end
-	sta state_end - <state_end - 1,x
	dex
	bne -
	ldx #zp_end - changed_n
-	sta changed_n - 1,x
	dex
	bne -
	ldx #3
-	txa
	sta order,x
	dex
	bpl -
	stx msg
	lda #25
	sta sec_t
	lda TIMER
	sta luck
	ldx #63			; a blank map, with the locks back on
-	lda seen,x
	and #$28
	asl
	eor #$7f
	and seen,x
	sta seen,x
	dex
	bpl -

!zone title
; ---- the title, and choosing who goes next: both in teletext ----

title:
	jsr teletext
	ldy #8
	jsr .title_row
	ldy #9
	jsr .title_row
	lda #T_BY
	ldx #BY_COL - 1
	ldy #12
	jsr cyan
	lda #T_PRESS
	ldx #PRESS_COL - 1
	ldy #20
	jsr cyan
	jsr let_go
-	jsr p_down
	bne -

choose:
	ldx #$ff
	txs
	jsr teletext
	lda ky
	sta waiting
	lda #T_NEXT
	ldx #NEXT_COL - 1
	ldy #1
	jsr yellow
	lda #T_CHOOSE
	ldx #CHOOSE_COL - 1
	ldy #23
	jsr yellow
	lda #PRISONERS - 1
	sta who
.each	ldy who
	ldx #late - styles
	lda dead,y
	bne +
	jsr row_of
	iny
	iny
	ldx #3
	lda who
	adc #T_TALENT0		; carry is clear
	jsr cyan
	ldx #plain - styles
+	jsr .name
	dec who
	bpl .each
	lda #1			; from -1 to the first still alive
	jsr .step
	jsr .choose
	jsr let_go		; of the P that got him here
choosing_who:
	jsr vsync
	jsr read_keys
	lda ky
	beq +
	sta waiting		; one move for each press
	ldx #plain - styles
	jsr .name
	lda ky			; 1 down, 2 up
	cmp #2
	bcc ++
	lda #PRISONERS - 1
++	jsr .step
	jsr .choose
+	jsr p_down
	bne choosing_who
	jsr black_out
; Start, in MODE 1 set by hand: VDU 22 would clear from &3000, over the program
	lda #154		; video ULA control, and the OS's copy
	ldx #$d8
	jsr OSBYTE
	sei
	ldx #13
-	stx CRTC
	lda crtc_values,x
	sta CRTC + 1
	dex
	bpl -
	cli
	stx tele
	jmp new_life
crtc_values:
	!byte 127, 64, 90, $28, 38, 0, ALL_ROWS, 30, 0, 7, $20, 0, >(SCREEN / 8), <(SCREEN / 8)

.title_row
	ldx #red_bar - styles
	jsr codes
	lda #T_TITLE		; it starts with spaces, to be in the middle
	jmp print_on

; Go on 1 place, or 4, which is back 1, and past the dead
.step	sta cn
	lda who
-	clc
	adc cn
	cmp #PRISONERS
	bcc +
	sbc #PRISONERS
+	tax
	ldy dead,x
	bne -
	stx who
	rts

; Print who's name, twice as high, in a style
.choose	ldx #chosen - styles
.name	stx cn
	jsr row_of
	iny
	jsr .half
	jsr row_of
.half	ldx cn
	jsr codes
	lda #T_THE
	jsr print_on
	lda who
	jmp print_on
; The last of each, 141, is for twice the height
styles:
red_bar: !byte 129, 157, 131, 141	; yellow on red
chosen:	!byte 132, 157, 131, 141	; yellow on blue
plain:	!byte " ", " ", 135, 141	; white
late:	!byte " ", " ", 129, 141	; red

!zone map
; ---- the map ----

; TAB stops everything until it's pressed again, and shows a plan of this floor: the rooms he has been in, with their doors and
; stairs, and him in the one he's in. Rooms are 8 cells by 6, and share the walls between them
.tab	jsr no_beep
	ldx #<-97
	jmp key
.no_map	rts
map:
	jsr .tab
	bne .no_map
	jsr lift
	jsr palette_black
	jsr clear_room
	lda room
	ora #15			; from the last on this floor back to the first
	sta gi
	lda #1 + 3 * 5
	sta lny
.down	lda #1 + 3 * 7
	sta lnx
.across	ldx gi
	lda seen,x
	bmi +
	and #$78		; all that matters of any other are the gaps it shares with the next
+	sta b0			; from the top: seen, 2 for a door to the east, 2 to the south, stairs up, down
	asl b0
	bcc +
	jsr use_cap
	ldx #0
	jsr map_part
+	jsr use_blank		; over black it makes no difference
	ldx #1
	jsr map_part
	ldy gi
	lda seen + 1,y
	ldx #2
	jsr .way
	ldy gi
	lda seen + 4,y
	ldx #3
	jsr .way
	asl b0
	bcc +
	ldx #SPR_UP
	lda #1
	jsr .place
+	asl b0
	bcc +
	ldx #SPR_DOWN
	lda #5
	jsr .place
+	lda gi
	cmp room
	bne +
	lda #3
	ldx stand_art
	jsr .place
+	dec gi
	lda lnx
	sec
	sbc #7
	sta lnx
	bcs .across
	lda lny
	sbc #4			; and the carry
	sta lny
	bcs .down
	jsr palette_floor
-	jsr .tab
	beq -
-	jsr .tab
	bne -
	jsr palette_black
	jsr draw_room
	jsr show_drops
	jsr settle
	jsr light_up
-	jsr .tab		; or it would be back at once
	beq -
	rts

; Part X is a doorway if either of the next 2 bits is set, and has a lock in the middle if it's just the second. A = the
; other room's byte, and Y = this one: nothing shows if he has been in neither
.way	ora seen,y
	tay
	lda b0
	asl b0
	asl b0
	cmp #$40
	bcc .no_way
	cpy #$80
	bcc .no_way
	pha
	jsr map_part
	pla
	bmi .no_way
	lda wy
	asl
	adc wn
	asl
	asl
	sbc #2			; 3, with the carry
	sta plot_y
	lda wx
	asl
	adc mw
	asl
	asl
	sbc #3			; 4
	ldx #SPR_LOCK
	jmp plot_at
.no_way	rts

; Sprite X goes A cells along in this room
.place	clc
	adc lnx
	sta ox
	lda lny
	asl
	asl
	asl
	adc #8
	sta plot_y
	jmp plot

; For map_part: its walls, the space inside, a gap to the east, one to the south
map_dx	!byte 0, 1, 7, 3
map_dy	!byte 0, 1, 2, 5
map_w	!byte 8, 6, 1, 2
map_h	!byte 6, 4, 2, 1

!zone unpacking
; ---- finding a room and unpacking it ----

; Unpack this square's room into ROOM, with what has been opened or taken. packRoom in editor/js/rooms.js
; explains the bits, and encodeRoom what they become
load_room:
	jsr map_index
	stx room
	lda #0
	sta door_n
	tay			; west: the doors in the east wall there
	lda mx
	beq +
	dex
	jsr .share
+	ldy #1			; north: the doors in the south wall there
	lda my
	beq +
	lda room
	sec
	sbc #4
	tax
	jsr .share
+	ldx room
	jsr find_room
	jsr .unpack

; Now what has changed
	jsr room_at
	beq .same
.each3	lda o_type
	cmp #3
	bcc .done3		; walls stay
	lda ox
	ldy oy
	ldx room
	jsr where
	ldx changed_n
-	dex
	bmi .done3
	lda CHANGED,x
	cmp t0
	bne -
	lda CHANGED + 128,x
	cmp t1
	bne -
	ldy #2
	ldx o_b2
	lda o_type
	cmp #3
	beq .opened
	lda #SPR_CHEST_OPEN
	cpx #SPR_CHEST
	beq .now
	lda spr_flags - FIRST_TILE,x
	and #8
	beq .done3		; not a pickup: something else in the same place
	lda #$ff
	bne .now
.opened	dey
	lda o_b1
	and #$f9
.now	sta (ptr),y
.done3	jsr next_object
	bne .each3
.same	rts

; A door between two rooms is packed only in the one to the west or north. Unpack room X, if there is one, and list
; those that are ours too, as they are from our side. Y = 0: from its east wall, 1: its south
.share	sty p_l
	jsr find_room
	beq .same
	jsr .unpack
	jsr room_at
-	beq .same
	ldx p_l
	lda ox,x		; or oy
	cmp .edges,x
	bne +
	lda o_type
	cmp #3
	bne +
	lda #0
	sta ox,x
	ldx door_n
	inc door_n
	lda oy
	asl
	asl
	asl
	ora o_low
	sta door_y,x
	lda ox
	ora #3 << 5
	sta door_x,x
+	jsr next_object
	jmp -
.edges	!byte 31, ROWS - 1

; The packed room at ptr into ROOM, with the doors listed
.unpack	lda t2
	sta guard_base
	lda #0
	sta guard_count
	sta o_len		; bytes so far
	lda #$80
	sta bit_buf
	jsr one_bit
	lsr
	ror			; walls: $80
	jsr .put
	ldx #1
.object2
	jsr one_bit
	bne +
	jmp .next_type
+
	txa			; type * 32 + x
	jsr .five
	sta ox
	jsr .put
	lda #0
	jsr .five		; y, and in 3 more bits:
	sta oy
	cpx #3
	bcc .none		; nothing for walls
	cpx #4
	bne .three
	ldy #1
	jsr bits_in
	lsr
	bcs .three		; or for a thing that isn't moved down
.none	asl
	asl
	asl
	bcc .second
.three	ldy #3
	jsr bits_in
.second	jsr .put
	lda #0
	cpx #3
	beq .object2
	bcs .longer
	jsr .five
	adc #1			; carry is clear after any of these
	cpx #2
	bne .last
	jsr .put		; a block of wall has its width too
	jsr one_bit
	beq +
	lda #0
	jsr .five
+	adc #1
.last	jsr .put
	jmp .object2
.longer	cpx #5
	beq .patrol
	ldy #TILE_BITS
	jsr bits_in
	adc #FIRST_TILE
	jsr .put
	cmp #SPR_CHEST
	beq +
	cmp #SPR_CHEST_OPEN
	bne .object2
+	jsr one_bit
	beq .bare
	lda #0
	ldy #4
	jsr bits_in
	tay
	lda item_spr,y
	bpl .last
.bare	lda #$ff
	bne .last
.patrol	ldy guard_count
	inc guard_count
	lda o_len
	adc #<(ROOM - 3)	; carry is set
	sta g_at,y
	lda ox
	and #31
	sta ox
	lda #0
	ldy #4
	jsr bits_in
	sta cnt
	jsr .put
-	dec cnt
	bpl +
	jmp .object2
+	jsr one_bit		; along or down
	tax
	lda #0
	jsr .five
	sta ox,x
	ldx #5
	lda ox
	jsr .put
	lda oy
	jsr .put
	jmp -
.next_type
	inx
	cpx #4
	bne .no_doors		; after its own doors, those listed
	lda door_n
	sta cnt
-	dec cnt
	bmi .no_doors
	ldy cnt
	lda door_x,y
	jsr .put
	ldy cnt
	lda door_y,y
	jsr .put
	jmp -
.no_doors
	cpx #6
	beq +
	jmp .object2
+	lda #0
.put	ldy o_len
	sta ROOM,y
	inc o_len
	rts
.five	ldy #5
	bne bits_in

; A = the next bit
one_bit:
	lda #0
	ldy #1
; Shift the next Y bits into A. Keeps X
bits_in:
	asl bit_buf
	bne +
	pha
	inc ptr
	bne ++
	inc ptr + 1
++	sty t0
	ldy #0
	lda (ptr),y
	ldy t0
	sec			; marks the end of this byte
	rol
	sta bit_buf
	pla
+	rol
	dey
	bne bits_in
	tay			; for Z
	rts

!zone rooms
; ---- drawing a room ----
; The same rules as renderRoom in editor/js/rooms.js

; Leave this room, with nothing to be seen
black_out:
	jsr leave_room
	jsr vsync
	jsr palette_black
	jmp empty_room

; Go into the room at mx, my on this floor
enter_room:
	jsr black_out
	jsr load_room
	jsr draw_room
	lda #1
	sta s_kind
	lda px
	sta entry_x
	lda py
	sta entry_y
	jsr show_drops
	jsr bodies
	ldx #N_GUARDS - 1
-	lda follow_t		; an officer coming home after the prisoner arrives later
	beq ++
	cpx follow_id
	beq +
++	jsr belongs
	bcs +
	stx gi
	txa
	jsr add_guard
	bcs +++
	jsr station
+++	ldx gi
+	dex
	bpl -
	ldx room
	lda seen,x
	ora #$80
	sta seen,x
	txa
	clc
	adc #T_ROOM0
	jsr say			; its name, for 10 seconds unless there's something else to say
	lda #250
	sta msg_t
	jsr prep_all
	jsr draw_all
light_up:
	jsr vsync
	jmp palette_floor

; The guards go back to their posts, unless an officer is close behind the prisoner
leave_room:
	ldx #3
	lda #0
	sta follow_t
-	lda s_kind,x
	beq .away
	cmp #3
	bne .away
	ldy g_id,x
	jsr engaged
	bcc .away
	lda g_dist,x
	cmp #120
	bcs .away
	lsr
	adc #10
	sta follow_t
	tya
	sta follow_id
.away	dex
	bne -
	rts

; Forget the figures and bullets on the screen
empty_room:
	ldx #3
	lda #0
	sta blow
	sta blow_hi
-	sta s_have,x
	sta b_on,x
	sta b_hi,x
	cpx #0
	beq +
	sta s_kind,x
+	dex
	bpl -
	rts

clear_room:
	lda #>SCREEN
	ldx #ROWS * 2
; Clear X pages from page A
clear:
	sta dst + 1
	lda #0
	sta dst
	tay
-	sta (dst),y
	iny
	sta (dst),y
	iny
	bne -
	inc dst + 1
	dex
	bne -
	rts

draw_room:
	jsr clear_room
	lda #0
	sta it_n
	ldx #ROWS * 4 - 1
-	sta solid,x
	dex
	bpl -
	stx stair_y		; X = $ff: none yet
	stx stair_y + 1
	stx fuse_y

	jsr room_at
	php
	bit sides
	bpl +
	lda #0
	sta wx			; the outer walls across; the upright ones wait for outer_sides
	sta wy
	lda #32
	sta wn
	jsr hwall
	lda #ROWS - 1
	sta wy
	jsr hwall
+	plp

.object	bne +
	jmp outer_sides
+	ldx o_type
	dex
	beq +
	jsr outer_sides
+	lda ox
	sta wx
	lda oy
	sta wy
	lda o_b2
	sta wn
	ldx o_type
	dex
	bne +
	jsr hwall
	jmp .next
+	dex
	bne +
	ldy #3
	lda (ptr),y
	sta mw
	jsr vwall
	jmp .next
+	dex
	bne +
	jsr door
	jmp .next
+	dex
	bne .next		; guards are add_guard's business
	jsr thing
.next	jsr next_object
	jmp .object

; Look at the room's first object. Z set if it has none
room_at:
	lda #<ROOM
	sta ptr
	lda #>ROOM
	sta ptr + 1
	ldy #0
	lda (ptr),y
	sta sides
	lda #1
	bne +
; and at the one after
next_object:
	lda o_len
+	clc
	adc ptr
	sta ptr			; ROOM is all in one page
	ldy #0
	lda (ptr),y
	beq .end
	tax
	and #31
	sta ox
	txa
	lsr
	lsr
	lsr
	lsr
	lsr
	sta o_type
	tax
	iny
	lda (ptr),y
	sta o_b1
	and #7
	sta o_low
	lda o_b1
	lsr
	lsr
	lsr
	sta oy
	iny
	lda (ptr),y
	sta o_b2
	ldy lengths - 1,x
	cpx #4
	bcc .length
	beq .thing_length
	asl			; a guard has 2 more for each point of the patrol
	adc #3
	tay
	bne .length
.thing_length
	cmp #SPR_CHEST
	beq +
	cmp #SPR_CHEST_OPEN
	bne .length
+	iny
.length	sty o_len
	tya			; Z clear
.end	rts
lengths: !byte 3, 4, 2, 3, 3

; The upright outer walls go on after every wall across, whose bricks would cover them
outer_sides:
	bit sides
	bpl .none
	lda #0
	sta sides
	sta wx
	sta wy
	lda #ROWS - 1		; the bottom row is there already
	sta wn
	lda #1
	sta mw
	jsr vwall
	lda #31
	sta wx
	bne vwall
.none	rts

use_cap:
	lda #<cell_cap
	ldx #>cell_cap
	bne use_cell
use_brick:
	lda #<cell_brick
	ldx #>cell_brick
use_cell:
	sta cell_src
	stx cell_src + 1
	rts

; wn cells across from wx, wy: a cap and three rows of brick. Adds 1 to wy
hwall:
	lda wn
	sta mw
	lda #1
	jsr .caps
.face	lda cy
	sta wy
	jsr use_brick
	lda #3
	sta mh
	bne fill

; mw cells across by wn down from wx, wy: all cap, with three rows of brick below if it ends over floor
vwall:
	lda wn
	jsr .caps
	lda wx
	ldy cy
	jsr cell_solid
	beq .face
	rts
.caps	sta mh
	jsr use_cap
; mw cells across by mh down
fill:
	lda wx
	sta cx
	lda wy
	sta cy
	lda mw
	sta cn
	lda mh
	sta t0
-	jsr cells
	inc cy
	dec t0
	bne -
	lda #$ff

; Set (A = $ff) or clear (A = 0) solid for mw x mh cells at wx, wy
mark:
	sta t0
	ldy wy
.row	cpy #ROWS
	bcs .marked
	sty t1
	lda wx
	sta t2
	lda mw
	sta t3
.col	lda t2
	and #7
	tax
	lda t2
	lsr
	lsr
	lsr
	sta tx
	lda t1
	asl
	asl
	ora tx
	tay
	lda solid,y
	ora bits,x
	bit t0
	bmi +
	eor bits,x
+	sta solid,y
	inc t2
	dec t3
	bne .col
	ldy t1
	iny
	dec mh
	bne .row
.marked	rts
bits:	!byte 128, 64, 32, 16, 8, 4, 2, 1

; Copy one 8 x 8 cell cn times across from cx, cy
cells:
	lda cy
	cmp #ROWS
	bcs .off
	asl
	adc #>SCREEN
	sta dst + 1
	lda cx
	asl
	asl
	asl
	asl
	sta dst
	bcc +
	inc dst + 1
+	ldx cn
--	ldy #15
-	lda (cell_src),y
	sta (dst),y
	dey
	bpl -
	lda dst
	clc
	adc #16
	sta dst
	bcc +
	inc dst + 1
+	dex
	bne --
.off	rts

; o_low = state * 2 + side. States: 0 open, 1 shut, 2 locked, 3 with a strong lock
door:
	jsr use_blank
	jsr door_size
	sta t0
	lda mw
	sta cn
	lda ox
	sta cx
	lda oy
	sta cy
-	jsr cells
	inc cy
	dec t0
	bne -
	lda o_low		; open: feet can pass
	cmp #2
	lda #0
	bcc +
	lda #$ff
+	jsr mark
	lda o_low
	lsr
	beq .done		; an open one is just the gap
	bcs .side
	lda oy
	cmp #ROWS - 1
	bne .in_face
	lda #(ROWS - 1) * 8	; in the south wall only the top of a shut door shows
	bne .front
.in_face
	sta cy
	jsr use_cap
	jsr cells
	lda oy
	asl
	asl
	asl
	adc #8
.front	ldx #SPR_DOOR_FRONT
	bne .art
.side	lda oy
	asl
	asl
	asl
	ldx #SPR_DOOR_SIDE
.art	sta plot_y
	jmp plot
.done	rts

; mw x mh, which is also A: 2 cells by 4 from the front, 1 by 3 from the side
door_size:
	lda o_low
	and #1
	eor #1
	clc
	adc #1
	sta mw
	adc #2
	sta mh
	rts

; o_b1 = pixel row, o_b2 = sprite, or $ff if it has been taken
thing:
	ldx o_b2
	bmi .plain
	cpx #SPR_UP
	bne +
	ldy ox			; stairs up go in the face of a block of wall, 4 cells by 5, with the stairwell inside
	dey
	sty wx
	lda oy
	sbc #2			; carry is set
	sta wy
	lda #4
	sta wn
	jsr hwall
	jsr hwall
	lda oy
	sta wy
	inc wx
	ldx o_b2
+
	lda o_b1
	sta plot_y
	jsr plot
	ldx o_b2
	lda spr_flags - FIRST_TILE,x
	beq .plain
	pha
	jsr thing_size
	pla
	lsr
	bcs .blocks
	ldy #0
	lsr
	bcs .stairs
	iny
	lsr
	bcs .stairs
	lsr
	bcs .pickup
	lda ox			; the fuse box: where to stand to reach it
	asl
	asl
	asl
	sta fuse_x
	lda o_b1
	clc
	adc #16 + 7
	and #$f8
	sec
	sbc #FEET
	sta fuse_y
.plain	rts
.blocks	lda #$ff
	jmp mark
.stairs	lda ox
	asl
	asl
	asl
	sta stair_x,y
	lda o_b1
	sta stair_y,y
	lda #0
	jmp mark
.pickup	ldy it_n
	cpy #8
	bcs .plain
	lda ptr
	sta it_lo,y
	lda o_b1

; Note sprite X at column ox, line A among the things to pick up
add_item:
	sta it_y,y
	lda ox
	asl
	asl
	asl
	sta it_x,y
	txa
	sta it_spr,y
	inc it_n
	rts

; mw x mh = the cells sprite X covers, o_low lines down
thing_size:
	lda spr_size - FIGURES,x
	lsr
	lsr
	lsr
	lsr
	lsr
	lsr
	adc #0			; whole cells
	sta mw
	lda spr_size - FIGURES,x
	and #31
	clc
	adc o_low
	sbc #0
	lsr
	lsr
	lsr
	clc
	adc #1
	sta mh
	rts

; The prisoner's own, in what he was wearing
own_body:
	lda px
	sta t0
	ldx #SPR_PRISONER_DOWN
	jsr in_disguise
	beq +
	ldx #SPR_GUARD_DOWN
+	lda py
; Sprite X on the floor where a figure at t0, A stood
body:
	clc
	adc #FIG_H - BODY_H	; so its foot is where his feet were
	sta plot_y
	lda t0
	sec
	sbc #4
	bcs +
	lda #0
+	lsr
	lsr
	lsr
	cmp #30
	bcc +
	lda #29
+	sta ox
; Plot sprite X, or rub it out
plot_eor:
	lda #$ff
	sta eorer
	jsr plot
	lda #0
	sta eorer
	rts

; src = the picture of sprite X. Figures are put together from strips of 8 lines, which they share. Keeps X
use_sprite:
	cpx #FIGURES
	bcs .whole
	stx t0
	txa
	asl
	adc t0
	tax
	ldy #0
.strip	lda strips_of,x		; its number, less how many are above it, + 2: so that Y runs on
	pha
	lsr
	lsr
	lsr
	lsr
	sta dst + 1
	pla
	asl
	asl
	asl
	asl
	clc
	adc #<(strips - 32)
	sta dst
	lda dst + 1
	adc #>(strips - 32)
	sta dst + 1
-	lda (dst),y
	sta FIGURE,y
	iny
	tya
	and #15
	bne -
	inx
	cpy #FIG_H * 2
	bne .strip
	lda #<FIGURE
	sta src
	lda #>FIGURE
	sta src + 1
	ldx t0
	rts
.whole	lda spr_lo - FIGURES,x
	sta src
	lda spr_hi - FIGURES,x
	sta src + 1
	rts

; Draw sprite X at column ox, line plot_y, black included, cut off at the bottom of the room. From FIRST_PACKED on, each
; 8 lines start with a byte that has a 1 for every line that's the same as the one above, and so isn't stored
plot:
	lda ox
	asl
	asl
	asl
; or at pixel A, a multiple of 4
plot_at:
	sta t1
	jsr use_sprite
	cpx #FIRST_PACKED
	ror b2			; top bit: packed
	lda #2 * 32 + FIG_H
	cpx #FIGURES
	bcc +
	lda spr_size - FIGURES,x	; bytes across * 32 + lines
+	sta sp_w
	and #31
	sta sp_h
	lda sp_w
	lsr
	lsr
	lsr
	lsr
	lsr
	sta sp_w
	lda #ROWS * 8
	sec
	sbc plot_y
	cmp sp_h
	bcs +
	sta sp_h
+
	lda t1
	ldy plot_y
	jsr screen_at
	lda #0
	sta t0			; lines done
.line	ldy #0
	bit b2
	bpl .new
	lda t0
	inc t0
	and #7
	bne +
	lda (src),y
	sta b1
	inc src
	bne +
	inc src + 1
+	asl b1
	bcs .same
.new	lda (src),y
	sta glyph,y
	iny
	cpy sp_w
	bne .new
	tya
	clc
	adc src
	sta src
	bcc .same
	inc src + 1
.same	ldx #0
	ldy #0
	clc
-	lda (dst),y
	and eorer
	eor glyph,x
	sta (dst),y
	tya
	adc #8			; carry stays clear
	tay
	inx
	cpx sp_w
	bcc -
	jsr next_line
	dec sp_h
	bne .line
	rts

; Move dst down one line
next_line:
	lda dst
	and #7
	cmp #7
	beq +
	inc dst
	rts
+	lda dst
	and #$f8
	sta dst
	inc dst + 1
	inc dst + 1
	rts

!zone keys
; ---- moving about ----

; Z set when the key with this negative INKEY number is down
key:
	ldy #$ff
	lda #129
	jsr OSBYTE
	cpx #$ff
	rts

read_keys:
	ldx #<-67		; X: right
	lda #<-98		; Z: left
	jsr .pair
	sta kx
	ldx #<-71		; K: down
	lda #<-55		; O: up
	jsr .pair
	sta ky
	lda #1			; walk 2 pixels an update, or run 4
	sta steps
	ldx #<-1		; SHIFT
	jsr key
	bne +
	inc steps
+	lda waiting
	beq +
	cmp ky
	beq ++
	lda #0
	sta waiting
	beq +
++	lda #0
	sta ky
+	ldx #0			; which way to face
	stx moving
	lda ky
	beq +
	lsr			; 1 down -> 0, 2 up -> 1
	sta face
	inc moving
+	lda kx
	beq +
	ldy #2
	sty face
	lsr
	lsr			; carry: nothing. A = 0
	ldy kx
	cpy #2
	bne ++
	lda #$80
++	sta left
	inc moving
+	lda moving
	beq +
	lda steps
	ora #$80
+	sta s_moving
	rts
; A = 1 if key X is down, 2 if key A is, or 0 for neither or both
.pair	pha
	jsr key
	txa			; $ff or 0
	and #1
	sta t0
	pla
	tax
	jsr key
	txa
	and #2
	ora t0
	cmp #3
	bne +
	lda #0
+	rts

move:
	ldx #$ff
	stx bump
	lda steps
	sta wn
.step	jsr step
	bcs .moved		; into another room
	dec wn
	bne .step
.moved	rts

; One 2-pixel step. Carry set if it led to another room
step:
	lda kx
	beq .vertical
	ldx px
	ldy py
	cmp #1
	bne .west
	cpx #MAX_X
	bne +
	jmp .exit_east
+	inx
	inx
	bne .try_x
.west	cpx #0
	bne +
	jmp .exit_west
+	dex
	dex
.try_x	jsr blocked
	bne .slide_y
	jsr body_at
	bmi +
	lda tx
	sec
	sbc g_bx,x
	eor kx			; he can always walk away from the middle of it
	bpl +
	stx bump
	bmi .vertical
+	lda tx
	sta px
	jmp .vertical
.slide_y			; blocked: is there an opening just below or above?
	lda ky
	bne .vertical
	jsr touching		; don't slip off something he may want to use
	bcs .vertical
	ldx tx
	lda py
	clc
	adc #8
	tay
	cpy #MAX_Y + 1
	bcs +
	jsr blocked
	bne +
	ldy py
	iny
	iny
	bne ++
+	lda py
	sec
	sbc #8
	bcc .vertical
	tay
	ldx tx
	jsr blocked
	bne .vertical
	ldy py
	dey
	dey
++	ldx px
	jsr blocked
	bne .vertical
	lda ty
	sta py
.vertical
	lda ky
	beq .stairs
	ldx px
	ldy py
	cmp #1
	bne .north
	cpy #MAX_Y
	bne +
	jmp .exit_south
+	iny
	iny
	bne .try_y
.north	cpy #0
	bne +
	jmp .exit_north
+	dey
	dey
.try_y	jsr blocked
	bne .slide_x
	jsr body_at
	bmi +
	lda ty
	sec
	sbc g_by,x
	adc #1
	eor ky
	bpl +
	stx bump
	bmi .to_stairs
+	lda ty
	sta py
.to_stairs
	jmp .stairs
.slide_x			; likewise to the right or left
	lda kx
	bne .stairs
	jsr touching
	bcs .stairs
	ldy ty
	lda px
	clc
	adc #8
	tax
	cpx #MAX_X + 1
	bcs +
	jsr blocked
	bne +
	ldx px
	inx
	inx
	bne ++
+	lda px
	sec
	sbc #8
	bcc .stairs
	tax
	ldy ty
	jsr blocked
	bne .stairs
	ldx px
	dex
	dex
++	ldy py
	jsr blocked
	bne .stairs
	lda tx
	sta px
.stairs	ldx #1			; standing on any?
-	lda stair_y,x
	cmp #$ff
	beq .not
	lda py
	clc
	adc #FEET
	sec
	sbc stair_y,x
	bcc .not
	cmp #14
	bcs .not
	lda px
	adc #4
	sec
	sbc stair_x,x
	bcc .not
	cmp #16
	bcc .taken
.not	dex
	bpl -
	clc
	rts

.exit_east
	ldx #1
	lda #0
	beq +
.exit_west
	ldx #<-1
	lda #MAX_X
+	pha
	ldy #0
	jsr go
	pla
	bcs +
	jmp .vertical
+	sta px
	bcs .enter
.exit_south
	ldy #1
	lda #0
	beq +
.exit_north
	ldy #<-1
	lda #MAX_Y
+	pha
	ldx #0
	jsr go
	pla
	bcc .stairs
	sta py
	bcs .enter
.taken	lda stair_x,x		; the other end is right above or below: see UNDER in rooms.js
	clc
	adc #4
	sta px
	lda stair_y,x
	adc .landing,x
	sta py
	txa
	beq .climb
	dec floor
	lda ky			; if he walked down backwards, don't go straight up again
	and #2
	sta waiting
	lda #0
	beq +
.climb	inc floor
	lda #1
+	sta face
.enter	jsr enter_room
	sec
	rts
.landing
	!byte <-40, 24		; up, to beyond the top step; down, to the foot

; Move X, Y squares on the map. Carry clear, and no move, if there's no room there
go:
	lda mx
	pha
	txa
	clc
	adc mx
	sta mx
	lda my
	pha
	tya
	clc
	adc my
	sta my
	ora mx
	cmp #4
	bcs .back
	jsr map_index
	jsr find_room
	beq .back
	pla
	pla
	sec
	rts
.back	pla
	sta my
	pla
	sta mx
	clc
	rts

; Would feet at X, Y touch anything solid? Z clear if so. Leaves them in tx, ty, not in X, Y
blocked:
	stx tx
	sty ty
	tya
	clc
	adc #FEET
	jsr .line_test
	bne .touches
	lda ty
	clc
	adc #FEET + 3
.line_test			; both ends of the feet, on line A
	lsr
	and #$fc
	sta t0
	lda tx
	jsr .point
	bne .touches
	lda tx
	clc
	adc #7
.point	lsr
	lsr
	lsr
	pha
	and #7
	tax
	jmp in_row
.touches
	rts


!zone hands
; ---- what the prisoner does ----

; P. A tap fires; holding it aims, and the direction keys then only turn. Close behind a guard it knocks him out
trigger:
	lda shoot_t
	beq +
	dec shoot_t
+	ldx #<-56
	jsr key
	beq .down
	lda fire_t
	beq .stand
	bmi .let_go
	cmp #6
	bcs .let_go
	jsr shoot
.let_go	lda #0
	sta fire_t
.stand	lda shoot_t
	beq .pose
	lda #1
	bne .pose
.down	lda fire_t
	bmi .stand
	bne +
	jsr cosh
	bcc +
	lda #$ff
	sta fire_t
	rts
+	lda fire_t
	cmp #6
	bcs .hold
	inc fire_t
	lda #0
	beq .pose
.hold	lda gun
	beq .pose
	jsr hold_up
	lda #1
.pose	sta s_pose
	tax
	beq +
	lda #0
	sta s_moving
+	rts

shoot:
	lda gun
	beq .no
	lda b_on
	bne .no
	lda shots
	bne +
	lda #S_CLICK
	jmp sfx
+	dec shots
	lda #1
	sta kit_dirty
	sta wanted
	lda #5
	sta shoot_t
	ldx #0
	jsr launch
	lda #255		; everyone in the room hears it
	jmp noise
.no	rts

; Slot X fires the way it faces
launch:
	lda #0
	sta b_dx,x
	sta b_dy,x
	lda #1
	sta b_on,x
	lda s_x,x
	clc
	adc #4
	sta b_x,x
	lda s_y,x
	clc
	adc #22
	sta b_y,x
	lda s_face,x
	cmp #2
	beq .across
	tay
	lda .way,y
	sta b_dy,x
	bne .bang
.across	lda s_left,x
	asl
	lda #0
	rol
	tay
	lda .way,y
	sta b_dx,x
.bang	stx t3
	ldy floor
	lda dark,y
	beq +
	lda #6			; the flash lights the room
	sta flash
	jsr palette_floor
+	lda #S_SHOT
	jsr sfx
	ldx t3
	rts
.way	!byte BULLET, <-BULLET	; pixels an update: 8 at most, or they could miss a wall

; Is guard X in front of the prisoner, near enough in line? Carry set if so. Call near first
in_front:
	lda face
	cmp #2
	beq .side
	lsr
	ror
	eor sdy
	bpl .out
	lda adx
	jmp +
.side	lda left
	eor sdx
	bpl .out
	lda ady
+	cmp #9
	bcs .out
	sec
	rts
.out	clc
	rts

; Try to knock out a guard who hasn't noticed. If it fails he does. Carry set if one was near enough
cosh:
	jsr behind
	clc
	beq +
	stx victim
	jsr thump
	ldy who
	lda TIMER		; 0 to 39
	cmp .odds,y
	ldx victim
	bcs .missed
	jsr floor_him
	sec
+	rts
.missed	lda #0
	jsr alert
	sec
	rts
.odds	!byte GOOD_COSH, COSH, GOOD_COSH, COSH, COSH

; X = the slot of a guard the prisoner could knock out, or 0. Z set if there isn't one
behind:
	ldx #3
.each	lda s_kind,x
	beq .not
	cmp #4
	bcs .not
	jsr engaged
	bcs .not
	jsr near
	jsr in_front
	bcc .not
	jsr distance
	cmp #17
	bcs .not
	txa
	rts
.not	dex
	bne .each
	txa
	rts

; Guards in front who haven't seen the prisoner put their hands up. Officers never do
hold_up:
	ldx #3
.each2	lda s_kind,x
	cmp #2
	bne .not2
	lda g_state,x
	cmp #HELD
	beq +
	jsr engaged
	bcs .not2
+	jsr near
	jsr in_front
	bcc .not2
	jsr distance
	cmp #97
	bcs .not2
	jsr los
	bne .not2
	lda g_state,x
	cmp #HELD
	beq +
	jsr set_out
	lda #HELD
	sta g_state,x
	stx victim
	ldy #S_HALT
	lda #T_HANDS
	jsr tell
	ldx victim
+	lda #100
	sta g_time,x
.not2	dex
	bne .each2
	rts

; Guard X goes down: out cold, or for good
floor_him:
	lda #8
fell:
	pha
	stx victim
	jsr lift
	ldx victim
	ldy s_kind,x
	pla
	ora .fallen - 2,y
	jsr lay_down
	jmp settle
.fallen	!byte 1, 6, 0, 5

; Take the uniform and 2 bullets from the body at bump, which he can then walk over
search_body:
	jsr lift
	ldx bump
	lda #3
	sta g_stat,x
	lda gun
	beq +
	lda shots
	clc
	adc #2
	jsr nine
	sta shots
+	lda #1
	sta uniform
	sta kit_dirty
	jsr settle
	ldy #S_TAKE
	lda #T_UNIFORM
	jmp tell

; Guard in slot X goes down, with g_stat A. Y = his number
lay_down:
	ldy g_id,x
	sta g_stat,y
	lda room
	sta g_room,y
	lda s_x,x
	sta g_bx,y
	lda s_y,x
	sta g_by,y
	lda #0
	sta s_kind,x
	rts

; Anything under his feet to take?
pick_up:
	ldx it_n
	beq .nothing
.item	dex
	lda it_spr,x
	bmi .not3
	lda it_x,x
	sec
	sbc px
	clc
	adc #7
	cmp #15
	bcs .not3
	lda it_y,x
	sec
	sbc py
	sbc #7			; within 9 lines of py + 16
	cmp #19
	bcs .not3
	stx itm
	lda it_spr,x
	jsr take
	ldx itm
	bcs .took
.not3	txa
	bne .item
.nothing
	rts
.took	jsr lift
	ldx itm
	lda it_x,x
	lsr
	lsr
	lsr
	sta ox
	lda it_y,x
	sta plot_y
	lda it_spr,x
	tax
	jsr plot_eor
	ldx itm
	lda #$ff
	sta it_spr,x
	ldy it_lo,x
	cpy #<ROOM
	bcc +			; a bundle isn't in the room's data
	sty ptr
	ldy #>ROOM
	sty ptr + 1
	ldy #2
	jsr change
+	jmp settle

; Take a thing with sprite A; itm says which bundle. Carry clear if he can't use it
take:
	ldx #10
-	cmp item_spr,x
	beq +
	dex
	bpl -
	bmi .cant
+	stx t3
	cpx #9
	bcc .kit
	beq .food
	ldx itm
	lda it_lo,x
	tax
	jsr take_bundle
	jmp .got
.food	lda health
	cmp #HEARTS
	bcs .cant
	inc health
	bne .got
.kit	cpx #8
	bne +
	lda uniform
	bne .cant
	inc uniform
	bne .got
+	lda kit,x
	clc
	adc .amount,x
	jsr nine
	sta kit,x		; a pistol comes empty
.got	inc kit_dirty
	lda t3
	clc
	adc #T_KEY
	ldy #S_TAKE
	jsr tell
	sec
	rts
.cant	clc
	rts
.amount	!byte 1, 1, 1, 2, 1, 1, 1, 1	; bullets come in twos

!zone pushing
; Walking against something for a while uses it: doors, chests, barrels, fuse box, main gate
pushing:
	lda s_pose
	bne .idle
	lda px
	cmp old_x
	bne .idle
	lda py
	cmp old_y
	bne .idle
	lda #0			; he got nowhere, so he stands
	sta s_moving
	lda kx
	ora ky
	beq .idle
	jsr touching
	bcc .idle
	jmp .use
.idle	lda #0
	sta push_t
	rts

; Carry set if he's up against a shut door, a chest, the fuse box or the gate, now at ptr, or somebody out cold, whose number is there
touching:
	lda bump
	bmi +
	sta ptr
	sec
	rts
+	lda px			; the cells just beyond his feet
	lsr
	lsr
	lsr
	sta p_l
	lda px
	clc
	adc #7
	lsr
	lsr
	lsr
	sta p_r
	lda py
	clc
	adc #FEET
	lsr
	lsr
	lsr
	sta p_t
	sta p_b
	ldx kx
	beq .up_down
	dex
	bne +
	inc p_r
	lda p_r
	sta p_l
	bne .find
+	dec p_l
	lda p_l
	sta p_r
	jmp .find
.up_down
	ldx ky
	dex
	bne +
	inc p_t
	inc p_b
	bne .find
+	dec p_t
	dec p_b
.find	jsr room_at
	bne .object
	clc
	rts
.object	lda o_type
	cmp #3
	beq .door
	cmp #4
	bne .no
	ldx o_b2
	bmi .no
	lda spr_flags - FIRST_TILE,x
	and #32
	beq .no
	jsr thing_size
	jmp .touch
.door	lda o_low
	cmp #2
	bcc .no			; open
	jsr door_size
.touch	lda p_r
	cmp ox
	bcc .no
	lda ox
	clc
	adc mw
	cmp p_l
	bcc .no
	beq .no
	lda p_b
	cmp oy
	bcc .no
	lda oy
	clc
	adc mh
	cmp p_t
	beq .no
	bcs .touched		; with carry set
.no	jsr next_object
	bne .object
	clc
.touched
	rts
.use	lda ptr			; the same thing as last time?
	cmp push_at
	beq +
	sta push_at
	lda #0
	sta push_t
+	inc push_t
	bne +
	dec push_t
+	lda bump
	bmi +
	jmp .search
+	lda o_type
	cmp #3
	bne .not_door
	lda o_low
	cmp #4
	bcs .locked
	lda push_t
	cmp #3
	beq .open_up
	rts
.locked	lda push_t
	cmp #4
	bcc .wait
	lda room		; one room's locks are bolts, to undo from inside. Rooms beside it have no other locks
	sbc #BOLTED - 1
	cmp #1
	beq .open_up
	cmp #3
	lda #T_BOLTED
	bcc .say
	lda keys
	beq .no_key
	dec keys
	inc kit_dirty
	bne .open_up
.no_key	lda o_low		; a strong lock can't be picked
	cmp #6
	lda #T_STRONG
	bcs .say
	lda who
	cmp #THIEF
	bne .shut
	lda push_t
	cmp #PICK_TIME
	lda #T_PICKING
	bcc .effort
.open_up
	jmp open_door
.shut	lda #T_LOCKED
.say	jmp say
; Say A, with a small sound every so often
.effort	jsr say
	lda push_t
	and #7
	bne .wait
	lda #S_TICK
	jmp sfx
.wait	rts
.not_door
	lda o_b2
	cmp #SPR_CHEST
	beq .chest
	cmp #SPR_BARREL
	bne +
	lda crowbar
	bne .chest
	lda #T_CROWBAR
	bne .say
+
	cmp #SPR_DIG
	bne +
	jmp .dig
+
	ldx push_t
	cpx #20
	bne .wait
	cmp #SPR_FUSE
	bne .gate
	ldx floor
	lda dark,x
	bne +
	jmp lights_out
+	jmp lights_on
.gate	cmp #SPR_GLIDER
	bne +
	jmp .fly
+
	lda uniform
	beq +
	lda papers
	beq +
	lda #T_GATE
	jmp escaped
+	lda #T_PAPERS
	jsr say
	jmp raise_alarm
.search
.chest	ldx #20
	lda who
	cmp #THIEF
	beq +
	ldx #FUMBLE
+	cpx push_t
	beq .open
	bcc .wait
	lda #T_SEARCH
	bne .effort
.open	lda bump
	bmi +
	jmp search_body
+	lda o_b2
	cmp #SPR_BARREL
	beq .barrel
	ldy #2
	lda #SPR_CHEST_OPEN
	jsr change
	ldy #3
	lda (ptr),y
	pha
	jsr lift
	lda o_b1
	sta plot_y
	ldx #SPR_CHEST_OPEN
	jsr plot
	jsr settle
	lda #S_DOOR
	jsr sfx
	pla
	cmp #$ff
	beq .empty
	jsr take
	bcc .empty
	rts
.empty	lda #T_EMPTY
	bne .tell
; One barrel in 8 has food, by its place. Once it's eaten others do, so nothing needs to be remembered
.barrel	lda ox
	adc oy
	adc room
	adc luck
	and #7
	bne .empty
	lda #SPR_FOOD
	jsr take
	lda TIMER
	bcs +
	lda #T_FOOD		; he isn't hungry: it stays there
	bne .tell
+	sta luck
	rts

.fly	lda parts
	ldx who
	cpx #PILOT
	bne +
	adc #0			; and 1 in the carry
+	cmp #PARTS_NEEDED
	lda #T_GLIDER
	bcs .out
	lda #T_PARTS
.tell	jmp say
.dig	lda #T_LOOSE
	ldx spade
	beq .tell
	lda #T_NO_LAMP
	ldx lamp
	beq .tell
	lda dug
	cmp #DIG_TIME / 2
	lda #T_DIGGING
	adc #0			; nearly through
	jsr say
	lda tick
	and #7
	bne .dug
	jsr thump
	inc dug
	lda #112		; how far off it's heard
	ldx who
	cpx #MINER
	bne +
	inc dug
	lda #40
+	jsr noise
	lda dug
	cmp #DIG_TIME
	bcc .dug
	lda #T_TUNNEL
.out	jmp escaped
.dug	rts

; Open the door at ptr
open_door:
	lda o_b1
	and #$f9
	sta o_b1
	ldy #1
	jsr change
	lda t0			; which leaves the room whose east or south wall it's in: take the lock off the map
	lsr
	lsr
	tax
	lda ox
	beq .upright
	cmp #31
	beq .upright
	lda oy
	beq .across2
	cmp #ROWS - 1
	bne .inside
.across2
	lda #$10
	bne +
.upright
	lda #$40
+	ora seen,x
	sta seen,x
.inside	lda o_b1
	and #7
	sta o_low
	lda ox
	sta wx
	lda oy
	sta wy
	jsr lift
	jsr door
	jsr settle
	lda #S_DOOR
	jmp sfx

!zone guards
; ---- the guards ----

guards:
	dec see_turn		; one of them looks about each update
	bpl +
	lda #2
	sta see_turn
+	ldx #3
-	stx cur
	lda s_kind,x
	beq +
	jsr think
	ldx cur
+	dex
	bne -
	rts

think:
	lda #0
	sta s_moving,x
	sta s_pose,x
	lda g_cool,x
	beq +
	dec g_cool,x
+	dex
	cpx see_turn
	bne +
	inx
	jsr look
	jsr bluff
+	ldx cur
	ldy g_state,x
	lda .hi,y
	pha
	lda .lo,y
	pha
	rts
.lo	!byte <(patrol-1), <(notice-1), <(chase-1), <(search-1), <(return-1), <(held-1), <(aim-1)
.hi	!byte >(patrol-1), >(notice-1), >(chase-1), >(search-1), >(return-1), >(held-1), >(aim-1)

patrol:
	lda g_sees,x
	beq +
.saw	lda #0
	jmp alert
+	lda g_time,x
	beq +
	dec g_time,x
	rts
+	lda tick
	and #1
	ldy s_kind,x
	cpy #5
	bne .walk
	ora tick		; a dog trots
	jsr dog_speed
.walk	jsr walk
	bcc .on
	jsr next_leg
	lda #15
	sta g_time,x
.on	rts

notice:
	jsr face_prisoner
	dec g_time,x
	bne .on
	lda #CHASE
	sta g_state,x
	rts

chase:
	lda g_time,x		; how long this has gone on: 0 when it begins
	cmp #CHASE_TIME
	bcs +
	inc g_time,x
+	lda g_sees,x
	beq .blind
	lda g_why,x
	bne .saw
	dex
	cpx see_turn
	bne +			; he hasn't looked again since
	inx
	jsr target_prisoner
+	ldx cur
	jsr touches
	bcs +
	jmp caught
+	lda g_cool,x
	ora b_on,x		; one shot at a time
	bne .blind
	lda s_kind,x
	cmp #3			; officers always shoot
	beq +
	bcs .blind		; and dogs never
	lda wanted
	ora alarm
	bne +
	lda g_time,x		; he has had enough of running
	cmp #CHASE_TIME
	bcc .blind
+	jsr in_line
	bcs .blind
	jsr face_prisoner
	lda #AIM
	sta g_state,x
	lda #AIM_TIME
	sta g_time,x
	rts
.blind	lda s_kind,x
	cmp #3
	bcc +			; a guard
	bne .bound
	lda tick		; an officer takes another step every other time
	lsr
+	lda #1
	adc #0
.pace	jsr walk
	bcc .on2
	lda g_sees,x
	beq +
	jmp face_prisoner
; He's where he last saw the prisoner, and now goes by the crumbs dropped since: to the last, unless they've been trodden over
+	lda g_why,x
	bne +
	lda crumb_n
	sec
	sbc g_crumb,x
	beq +
	cmp #CRUMBS
	bcs +
	inc g_crumb,x
	lda g_crumb,x
	and #CRUMBS - 1
	tay
	lda crumb_x,y
	sta g_gx,x
	lda crumb_y,y
	sta g_gy,x
	rts
+	lda #SEARCH
	sta g_state,x
	lda #64
	sta g_time,x
	lda g_why,x
	cmp #2
	bne .on2
	lda #1			; up at the fuse box
	sta s_face,x
.on2	rts
.bound	lda tick		; faster than walking, slower than running
	jsr dog_speed
	eor #2
	jmp .pace
search:
	lda g_sees,x
	bne .saw2
	dec g_time,x
	beq .give_up
	lda g_why,x
	cmp #2
	beq .on2
	lda g_time,x
	and #15
	bne .on2
; Look another way
turn:
	lda s_face,x
	cmp #2
	beq +
	lsr			; from up to left, from down to right
	ror
	jmp face_side
+	lda s_left,x		; from left to down, from right to up
	eor #$80
	jmp face_along
.saw2	jmp .saw
.give_up
	lda g_why,x
	cmp #2
	bne +
	ldx floor
	jsr lights_on
	ldx cur
+	lda #RETURN
	sta g_state,x
	bne retrace

return:
	lda g_sees,x
	bne .saw2
	lda #1
	jsr walk
	bcc .on2
; Make for the last corner on the trail
retrace:
	lda g_trail,x
	beq .home
	bmi .home		; too far to remember: find his own way
	dec g_trail,x
	jsr trail_at
	lda (pic),y
	sta g_gx,x
	iny
	lda (pic),y
	sta g_gy,x
	rts
.home	lda g_data,x
	cmp #<NOWHERE
	bne +
	lda #0			; an officer who came after the prisoner goes back out
	sta s_kind,x
	rts
+	lda #PATROL
	sta g_state,x
	sta g_time,x
	jmp set_leg

; Carry clear if the prisoner is up against guard X
touches:
	jsr near
	lda adx
	cmp #11
	bcs +
	lda ady
	cmp #9
+	rts

held:
	lda #2
	sta s_pose,x
	jsr touches
	bcs +
	jsr thump
	ldx cur
	jmp floor_him
+	dec g_time,x
	bne .on3
	lda #1
	sta wanted
	lda #0
	sta g_why,x
	lda #CHASE
	sta g_state,x
target_prisoner:
	lda px
	sta g_gx,x
	lda py
	sta g_gy,x
	lda crumb_n
	sta g_crumb,x
	jmp route
.on3	rts

; Z set if guard X can start along axis A, 0 across, and then finish along the other. ex = the shorter of them. Keeps X
way_clear:
	sta ln
	stx .guard + 1
	jsr gauge
	cmp lny
	lda #0
	rol
	sta ex
	jsr leg
	bne .guard
	jsr leg
.guard	ldx #0
	tay
	rts
; Go the other way than ln: 0 up or down, 1 across. A = 0 if it's clear
leg:
	lda ln
	eor #1
	sta ln
-	ldx ln
	dec lny,x
	bmi +
	lda ly,x
	clc
	adc iy,x
	sta ly,x
	ldy ly
	lda lx
	jsr cell_solid
	beq -
	rts
+	lda #0
	rts

; ly and lx = the cell guard X is in, and how far the prisoner is from it and which way. A = how far across
gauge:
	lda s_x,x
	jsr .column
	sta lx
	lda s_y,x
	jsr .line
	sta ly
	ldx #0
	lda py
	jsr .line
	jsr .apart
	inx
	lda px
	jsr .column
.apart	ldy #1
	sec
	sbc ly,x
	bcs +
	eor #$ff
	adc #1
	ldy #$ff
+	sta lny,x
	sty iy,x
	rts
.line	clc
	adc #18
.column	clc
	adc #4
	lsr
	lsr
	lsr
	rts

aim:
	lda #1
	sta s_pose,x
	dec g_time,x
	bne .on3
	lda #REST_TIME
	sta g_cool,x
	lda #CHASE_TIME		; and he goes on shooting
	sta g_time,x
	lda #CHASE
	sta g_state,x
	jmp launch

; Guard X heads off after the prisoner: A = 0 seen, 1 heard
alert:
	sta g_why,x
	jsr set_out
	lda #NOTICE
	sta g_state,x
	lda #REACT_TIME
	sta g_time,x
	jsr target_prisoner
	lda g_why,x
	bne +
	stx victim
	lda s_kind,x
	cmp #5
	beq .bark
	ldy #S_HALT
	lda #T_HALT
	jsr tell
	jmp .heard
.bark	ldy #S_BARK
	lda #T_WOOF
	jsr tell
	lda #255		; and the guards come
	jsr noise
.heard	ldx victim
+	rts

; Note where guard X was before he goes anywhere else
set_out:
	lda g_state,x
	bne +
	sta g_trail,x
+	jmp push_corner

; Can guard X see him, and would he care?
look:
	lda #0
	sta g_sees,x
	jsr near
	jsr distance
	sta g_dist,x
	lda s_kind,x
	cmp #4
	bcs .smells
	lda s_face,x		; he sees 45 degrees each side of the way he faces, and a little more
	cmp #2
	beq .sideways
	lsr
	ror
	cmp sdy
	bne .unseen
	lda adx
	sec
	sbc #8
	bcc .in_view
	cmp ady
	bcc .in_view
	rts
.sideways
	lda s_left,x
	cmp sdx
	bne .unseen
	lda ady
	sec
	sbc #8
	bcc .in_view
	cmp adx
	bcs .unseen
.in_view
	jsr visible
.within	cmp g_dist,x
	bcc .unseen
	jsr los
	bne .unseen
	inc g_sees,x
.unseen	rts
.smells	lda who			; a dog knows him in any clothes and any light, but it won't bark at the mouse
	cmp #MOUSE
	beq .unseen
	lda #56
	bne .within

; A = how far off guard X would know the prisoner for one
visible:
	ldy floor
	lda dark,y
	beq .far
	lda flash
	bne .far
	jsr in_disguise		; red shows up in the dark
	bne .far
	jsr engaged
	lda #24
	bcc +
	lda #48
+	rts
.far	lda #255
	rts

; Z clear if he's the actor in a uniform. On anybody else it's only good for the main gate
in_disguise:
	lda who
	eor #ACTOR
	bne +
	lda uniform
	rts
+	lda #0
	rts

; Guard X has just looked. The actor's uniform fools him for so many looks, which wear off while he sees nothing. It
; doesn't fool an officer or a dog, or anybody who's after him already, or while he's aiming or the alarm is on
bluff:
	ldx cur
	lda g_sees,x
	beq .wears_off
	lda s_kind,x
	cmp #3
	bcs .knows
	lda alarm
	ora s_pose
	bne .knows
	jsr engaged
	bcs .knows
	jsr in_disguise
	beq .knows
	lda g_bluff,x
	cmp #BLUFF_LOOKS
	bcs .knows
	inc g_bluff,x
	lda #0
	sta g_sees,x
.knows	rts
.wears_off
	lda g_bluff,x
	beq .knows
	dec g_bluff,x
	rts

; Guard X makes for the next point of his patrol
next_leg:
	jsr his_data
	ldy #2
	lda (ptr),y
	beq turn2		; a sentry
	sta t3
	lda g_leg,x
	clc
	adc g_dir,x
	bmi .there		; back at the first
	sta g_leg,x
	cmp t3
	beq set_leg
	bcc set_leg
	lda #0			; past the last. Is that where he began?
	sta g_leg,x
	jsr set_leg
	lda g_gx,x
	cmp s_x,x
	bne .back
	lda g_gy,x
	cmp s_y,x
	beq .there
.back	lda #$ff
	sta g_dir,x
	ldy t3
	dey
	tya
	sta g_leg,x
	jmp set_leg
.there	lda #1
	sta g_dir,x
	sta g_leg,x
set_leg:
	jsr his_data
	lda g_leg,x
	beq .first
	asl
	tay
	iny
	lda (ptr),y
	pha
	iny
	lda (ptr),y
	jmp .point
.first	tay
	lda (ptr),y
	and #31
	pha
	iny
	lda (ptr),y
	lsr
	lsr
	lsr
.point	asl
	asl
	asl
	sec
	sbc #16
	sta g_gy,x
	pla
	asl
	asl
	asl
	sta g_gx,x
	rts
turn2:	lda #45
	sta g_time,x
	jmp turn
; Guard X takes A steps towards g_gx, g_gy, along one axis until that's done or blocked and then the other.
; Carry set if he's there, or can't get nearer
walk:
	sta wn
	ora #$80
	sta s_moving,x
	lda wn
	beq .walked
.step	ldx cur
	lda g_axis,x
	jsr .try
	bcc +
	ldx cur
	lda g_axis,x
	eor #1
	jsr .try
	bcs .stopped
+	dec wn
	bne .step
.walked	ldx cur
	clc
	rts
.stopped
	ldx cur
	lda #0
	sta s_moving,x
	rts
.try	sta axis
	tay
	bne .down
	ldy s_y,x
	lda g_gx,x
	cmp s_x,x
	beq .cannot		; with carry set
	lda s_x,x
	bcc +
	adc #1			; and the carry
	bcs .cannot
	tax
	lda #0
	beq ++
+	sbc #1
	tax
	lda #$80
++	pha
	jsr blocked
	bne .bumped
	jsr .turned
	pla
	sta s_left,x
	lda #2
	sta s_face,x
	clc
	rts
.down	lda g_gy,x
	cmp s_y,x
	beq .cannot
	lda s_y,x
	bcc +
	adc #1
	tay
	lda #0
	beq ++
+	sbc #1
	tay
	lda #1
++	pha
	lda s_x,x
	tax
	jsr blocked
	bne .bumped
	jsr .turned
	pla
	sta s_face,x
	clc
	rts
.bumped	pla
	sec
.cannot	rts
.turned	ldx cur			; remember the corner, then step
	lda axis
	cmp g_axis,x
	beq +
	sta g_axis,x
	lda g_state,x
	cmp #CHASE
	bne +
	jsr push_corner
+	lda tx
	sta s_x,x
	lda ty
	sta s_y,x
	rts

; Put guard A in a free slot, at the start of his patrol. X = the slot; carry set if there isn't one
add_guard:
	tay
	lda g_stat,y
	bne .full
	ldx #3
-	lda s_kind,x
	ora s_have,x
	beq .free
	dex
	bne -
.full	sec
	rts
.free	tya
	sta g_id,x
	lda #0
	sta g_bluff,x
	stx cur
-	sta s_face,x		; each of these and the 3 tables after it: s_left, s_pose, s_moving
	sta s_frame,x		; s_held, and 2 that don't matter
	sta g_state,x		; g_time, and 2 to be set later
	sta g_why,x		; g_trail, g_sees, b_on
	sta g_axis,x		; g_leg, g_dir, g_cool
	inx
	inx
	inx
	inx
	cpx #16
	bcc -
	ldx cur
	lda #1
	sta g_dir,x
	tya
	tax
	jsr belongs
	ldx cur
	bcs .visitor
	tay
	lda g_at,y
	sta g_data,x
	jsr his_data
	ldy #1
	lda (ptr),y
	and #7
	cmp #2
	adc #2			; and 1 in the carry for a dog
	sta s_kind,x
	jsr set_leg
	lda g_gx,x
	sta s_x,x
	lda g_gy,x
	sta s_y,x
	jsr next_leg		; and already on his way, so that he faces it
	lda #1
	jsr walk
.ready	jsr prep
	clc
	rts
.visitor			; an officer after the prisoner. follow says where
	lda #<NOWHERE
	sta g_data,x
	lda #3
	sta s_kind,x
	bne .ready
; Running can be heard, unless it's the mouse
footsteps:
	lda tick
	and #3
	bne .quiet
	lda s_moving
	beq .quiet
	inc crumb_n
	lda crumb_n
	and #CRUMBS - 1
	tay
	lda px
	sta crumb_x,y
	lda py
	sta crumb_y,y
	lda tick
	and #4
	bne .quiet
	lda who
	cmp #MOUSE
	beq .quiet
	lda s_moving
	cmp #$82
	bne .quiet
	lda #96
; Guards with nothing better to do come to see, if they're nearer than A
noise:
	sta range
	ldx #3
-	lda s_kind,x
	beq +
	cmp #4
	bcs +
	lda g_state,x
	beq .hears
	cmp #SEARCH
	beq .hears
	cmp #RETURN
	bne +
.hears	jsr near
	jsr distance
	cmp range
	bcs +
	lda #1
	jsr alert
+	dex
	bne -
.quiet	rts

; An officer comes through after the prisoner
follow:
	lda follow_t
	beq .quiet
	dec follow_t
	bne .quiet
	lda follow_id
	jsr add_guard
	bcs .quiet
	lda entry_x
	sta s_x,x
	lda entry_y
	sta s_y,x
	jsr push_corner
	lda #CHASE
	sta g_state,x
	jsr target_prisoner
	jmp prep

!zone station
; Start guard X, who has just been put in the room, where he won't see the prisoner come in: walk him round his patrol
; until he has gone UNSEEN strides without, then put him back where that began. If he never does, his best will do
station:
	lda #0
	sta st_n
	sta st_from
	sta st_best
	sta st_long
.look	jsr look
	ldx cur
	lda g_sees,x
	bne .seen
	lda g_dist,x
	cmp #CLEAR
	bcc .seen
	lda st_n
	sbc st_from
	cmp st_long
	bcc .on
	sta st_long
	ldy st_from
	sty st_best
	cmp #UNSEEN
	bcc .on
	bcs .found
.seen	ldy st_n
	iny
	sty st_from
.on	jsr .stride
	inc st_n
	lda st_n
	cmp #ROUND
	bne .look
.found	lda #0
	sta s_kind,x
	lda g_id,x
	jsr add_guard
-	dec st_best
	bmi +
	jsr .stride
	jmp -
.stride	lda #8
	jsr walk
	ldx cur
	bcc +
	jsr next_leg
	ldx cur
+	rts

!zone bullets
; ---- bullets ----

bullets:
	ldx #3
.each	lda b_on,x
	beq .next
	stx bul
	lda b_x,x
	clc
	adc b_dx,x
	sta b_x,x
	cmp #248		; off either side, at any speed
	bcs .gone
	lda b_y,x
	adc b_dy,x
	sta b_y,x
	cmp #ROWS * 8
	bcs .gone
	lsr
	lsr
	lsr
	tay
	lda b_x,x
	lsr
	lsr
	lsr
	jsr cell_solid
	bne .gone
	ldx bul
	beq .ours
	ldy #0
	jsr .hits
	bcc .done
	lda #0
	sta b_on,x
	jsr hurt
	jmp .done
.ours	ldy #3
-	lda s_kind,y
	beq +
	jsr .hits
	bcs .kill
+	dey
	bne -
.done	ldx bul
.next	dex
	bpl .each
	rts
.gone	ldx bul
	lda #0
	sta b_on,x
	beq .next
.kill	lda #0
	sta b_on
	tya
	tax
	lda #0
	jsr fell
	jsr thump
	bne .done		; as sfx always leaves it
; Carry set if bullet X is on figure Y
.hits	lda b_x,x
	sec
	sbc s_x,y
	clc
	adc #3			; from 3 pixels left of him to 3 right
	cmp #14
	bcs .miss
	lda b_y,x
	sec
	sbc s_y,y
	sec
	sbc #12
	cmp #20
	bcs .miss
	sec
	rts
.miss	clc
	rts

hurt:
	jsr thump
	inc kit_dirty
	dec health
	bne +
	jmp died
+	rts

; Every bullet is one pixel in the light colour, drawn and rubbed out by exclusive or
bullets_off:
	jsr blow_off
	ldx #3
-	lda b_hi,x
	beq +
	sta dst + 1
	lda b_lo,x
	sta dst
	jsr .dot
	lda #0
	sta b_hi,x
+	dex
	bpl -
	rts
bullets_on:
	ldx #3
-	lda b_on,x
	beq +
	lda b_y,x		; level with the barrel
	sec
	sbc #11
	tay
	lda b_x,x
	jsr screen_at
	lda dst
	sta b_lo,x
	lda dst + 1
	sta b_hi,x
	jsr .dot
+	dex
	bpl -
	jmp blow_on
.dot	ldy #0
	lda (dst),y
	eor #$88
	sta (dst),y
	rts

blow_off:
	lda blow_hi
	beq .no_blow
	sta dst + 1
	lda blow_lo
	sta dst
	ldx #0
	stx blow_hi
-	ldy #0
	jsr .under
	ldy #8
	jsr .under
	ldy #16
	jsr .under
	jsr next_line
	cpx #24
	bne -
.no_blow	rts
.under	lda BLOW_UNDER,x
	sta (dst),y
	inx
	rts

; dst = the byte holding pixel A of line Y
screen_at:
	pha
	tya
	lsr
	lsr
	lsr
	asl
	adc #>SCREEN
	sta dst + 1
	tya
	and #7
	sta dst
	pla
	bpl +
	inc dst + 1
+	and #$7c
	asl
	ora dst
	sta dst
	rts

!zone figures
; ---- drawing figures ----

; Choose the picture for slot X, and get it ready to draw. Keeps X
prep:
	stx ps
	txa
	clc
	adc #>PICS
	sta pic + 1
	lda #0
	sta pic
	lda s_kind,x
	cmp #5
	bne +
	jmp dog
+	asl
	adc s_kind,x
	adc s_face,x
	tay			; 3 more than the place in the tables
	txa
	bne +
	jsr in_disguise		; the actor in a stolen uniform looks like any guard
	beq +
	iny
	iny
	iny
+	lda s_pose,x
	beq .on_foot
	lsr
	beq .aiming
	lda #SPR_HANDS
	bne .chosen
.aiming	lda aim_art - 3,y
	jmp .chosen
.on_foot
	lda s_moving,x
	bne .walking
	sta s_frame,x
	sta s_held,x
	lda stand_art - 3,y
	jmp .chosen
.walking
	and #$7f
	clc
	adc s_held,x
	cmp walk_hold - 3,y
	bcc +
	sbc walk_hold - 3,y
	inc s_frame,x
+	sta s_held,x
	lda s_frame,x
	cmp walk_count - 3,y
	bcc +
	lda #0
	sta s_frame,x
+	clc
	adc walk_first - 3,y
	tay
	lda walk_frames,y
.chosen	sta flip		; top bit: mirrored
	lda s_face,x
	cmp #2
	bne +
	lda s_left,x
	eor flip
	sta flip
+	lda flip
	and #$7f
	tax
	jsr use_sprite
	lda #2			; or 3 with an arm out
	cpx #FIGURES
	bcc +
	lda spr_size - FIGURES,x
	lsr
	lsr
	lsr
	lsr
	lsr
+	sta sp_w
	ldx ps
	ldy s_y,x
	sty s_sy,x
	clc
	adc #1
	sta s_wide,x
	tay
	lda s_x,x
	cpy #3
	beq +
	bit flip
	bmi .leftward
	cmp #245
	bcc +
	lda #244
	bne +
.leftward
	sec
	sbc #4
	bcs +
	lda #0
+	sta s_sx,x
	and #2
	sta shift

	ldy #0
	sty t1			; along the picture
	lda #FIG_H
	sta t2
.line	lda (src),y
	iny
	sta b0
	lda (src),y
	iny
	sta b1
	ldx sp_w
	cpx #2
	beq +
	lda (src),y
	iny
	sta b2
+	sty t3
	bit flip
	bpl .forward
	ldy b0
	cpx #2
	bne +
	ldx b1
	stx b0			; two bytes: exchange them
	sty b1
	jmp ++
+	ldx b2
	stx b0
	sty b2
++	ldx #2
-	ldy b0,x
	lda FLIP,y
	sta b0,x
	dex
	bpl -
.forward
	ldy t1
	lda shift
	bne .between
	lda b0
	sta (pic),y
	iny
	lda b1
	sta (pic),y
	iny
	lda sp_w
	lsr			; carry: 3 bytes
	bcc +
	lda b2
	sta (pic),y
	iny
+	lda #0
	beq .last
.between
	ldx b0
	lda SHR,x
	sta (pic),y
	iny
	lda SHL,x
	ldx b1
	ora SHR,x
	sta (pic),y
	iny
	lda sp_w
	lsr
	lda SHL,x
	bcc .last
	ldx b2
	ora SHR,x
	sta (pic),y
	iny
	lda SHL,x
.last	sta (pic),y
	iny
	sty t1
	ldy t3
	dec t2
	beq +
	jmp .line
+	ldx ps
	rts
; A dog is 16 x 12 pixels, at the foot of a figure's 24 lines, and always on a whole byte
dog:
	lda s_y,x
	sta s_sy,x
	lda #4
	sta s_wide,x
	lda s_x,x
	sec
	sbc #4
	bcs +
	lda #0
+	cmp #240
	bcc +
	lda #240
+	and #$fc
	sta s_sx,x
	lda s_left,x
	sta flip
	lda s_moving,x
	beq +
	lda tick
	lsr
	lsr
	and #1
	adc #1			; bit 1 of the tick may make it 2 or 3: see dog_art
+	and #3
	tay
	lda dog_art,y
	tax
	jsr use_sprite
	ldy #47
.pair	lda #0			; nothing above it
	sta (pic),y
	sty t1
	tya
	bit flip
	bpl +
	eor #3
	tay
	lda (src),y
	tay
	lda FLIP,y
	jmp ++
+	lda (src),y
++	sta t2
	lda t1
	clc
	adc #48
	tay
	lda t2
	sta (pic),y
	ldy t1
	dey
	bpl .pair
	ldx ps
	rts

; After lift
settle:
	jsr bodies
; Everything drawn since the last frame comes off and goes back on in its new place. Call at vsync.
; Apart from each other, one figure at a time, so that none is missing for long. If any may
; touch, all come off, last drawn first, before any goes on
draw_all:
	jsr bullets_off
	jsr crowded
	bcc +
	jsr take_off
+	jsr by_depth
	ldx #0
-	stx cn
	ldy order,x
	jsr restore		; does nothing if it's off already
	ldx cn
	ldy order,x
	jsr draw
	ldx cn
	inx
	cpx #4
	bne -
	jmp bullets_on

; Clear the figures and bodies away to change the room itself, then put them back
lift:
	jsr bullets_off
	jsr take_off
	jmp bodies

take_off:
	ldx #3
-	stx cn
	ldy order,x
	jsr restore
	ldx cn
	dex
	bpl -
	rts

; Move the figures towards order by height on the screen
by_depth:
	ldx #0
-	ldy order + 1,x
	lda s_sy,y
	ldy order,x
	cmp s_sy,y
	bcs +
	lda order + 1,x
	sta order,x
	tya
	sta order + 1,x
+	inx
	cpx #3
	bne -
	rts

; Carry set if any two figures are near enough to touch
crowded:
	ldx #3
.first	lda s_kind,x
	ora s_have,x
	beq .alone
	txa
	tay
.second	dey
	bmi .alone
	lda s_kind,y
	ora s_have,y
	beq .second
	lda s_sx,x
	sec
	sbc s_sx,y
	bcs +
	eor #$ff
	adc #1
+	cmp #32
	bcs .second
	lda s_sy,x
	sec
	sbc s_sy,y
	bcs +
	eor #$ff
	adc #1
+	cmp #32
	bcs .second
	sec
	rts
.alone	dex
	bne .first
	clc
	rts

; Put back what was under slot Y
restore:
	ldx s_have,y
	beq .none
	stx t1
	lda s_atl,y
	sta dst
	lda s_ath,y
	sta dst + 1
	lda #0
	sta s_have,y
	tya
	clc
	adc #>PICS
	sta .u0 + 2
	sta .u1 + 2
	sta .u2 + 2
	sta .u3 + 2
	lda #FIG_H
	sta t2
	ldx #0
.back	ldy #0
.u0	lda PICS + UNDER,x
	sta (dst),y
	inx
	ldy #8
.u1	lda PICS + UNDER,x
	sta (dst),y
	inx
	ldy #16
.u2	lda PICS + UNDER,x
	sta (dst),y
	inx
	lda t1
	lsr
	bcs +			; 3 bytes
	ldy #24
.u3	lda PICS + UNDER,x
	sta (dst),y
	inx
+	jsr next_line
	dec t2
	bne .back
.none	rts

; Draw slot Y, saving what's beneath
draw:
	lda s_kind,y
	beq .none
	tya
	tax
	clc
	adc #>PICS
	sta .p0 + 2
	sta .p1 + 2
	sta .p2 + 2
	lda s_sy,x
	tay
	lda s_sx,x
	jsr screen_at
	lda dst
	sta s_atl,x
	lda dst + 1
	sta s_ath,x
	lda s_wide,x
	sta s_have,x
	sta t1
	lda #FIG_H
	sta t2
	ldx #0
.on	ldy #0
	jsr .byte
	ldy #8
	jsr .byte
	ldy #16
	jsr .byte
	lda t1
	lsr
	bcs +
	ldy #24
	jsr .byte
+	jsr next_line
	dec t2
	bne .on
	rts
.byte	lda (dst),y
.p0	sta PICS + UNDER,x
	sty t0
.p1	ldy PICS,x
	and MASK,y
.p2	ora PICS,x
	ldy t0
	sta (dst),y
	inx
	rts


!zone music
; ---- music ----
; The OS's own sound comes only from channels 0 and 1, and it leaves idle ones alone, so 2 and 3 are free to be written to here

; Fifty times a second, from the OS's interrupt
music:
	lda floor
	bpl +			; $ff: quiet, for the end
	sta playing
	bmi m_fades
+	cmp playing
	beq .same
	sta playing
	tax
	lda tunes_lo,x
	sta m_ptr
	lda tunes_hi,x
	sta m_ptr + 1
	ldy #8
-	lda (m_ptr),y
	sta m_speed,y
	dey
	bpl -
	ldx #1
	stx m_tick
-	lda m_start,x
	sta m_pos,x
	lda #0
	sta m_count,x
	lda #1
	sta m_left,x
	sta m_dec,x
	dex
	bpl -
.same	dec m_tick
	beq .step
; The notes fade
m_fades:
	ldx #1
-	dec m_dec,x
	bne +
	lda m_fade,x
	sta m_dec,x
	lda m_vol,x
	cmp #15
	bcs +
	inc m_vol,x
	jsr m_volume
+	dex
	bpl -
	rts
.step	lda m_speed
	sta m_tick
	ldx #1
-	dec m_left,x
	bne +
	jsr .note
+	dex
	bpl -
	bmi m_fades

; Voice X's next note. A byte is 8 * the note + which of 8 lengths, note 0 being to let the last one ring on.
; 0 is the end. From $f8 it's a passage to repeat: 1 to 8 times, then where it is, then its length
.note	stx m_voice
.next	ldy m_pos,x
	inc m_pos,x
	lda (m_ptr),y
	bne +
	lda m_start,x
	sta m_pos,x
	bne .next
+	cmp #$f8
	bcc .plain
	and #7
	sta m_times,x
	iny
	lda (m_ptr),y
	sta m_from,x
	sta m_pos,x
	iny
	lda (m_ptr),y
	sta m_len,x
	sta m_count,x
	iny
	tya
	sta m_back,x
	bne .next
.plain	pha
	ldy m_count,x
	beq .on
	dec m_count,x
	bne .on
	lda m_len,x
	sta m_count,x
	lda m_from,x
	dec m_times,x
	bpl +
	lda #0
	sta m_count,x
	lda m_back,x
+	sta m_pos,x
.on	pla
	pha
	and #7
	tay
	lda m_lengths,y
	sta m_left,x
	pla
	lsr
	lsr
	lsr
	beq +
	jmp m_play
m_volume:
	lda m_vol,x
	ora m_channel,x
	ora #$10
; Give A to the sound chip, as the OS does. Interrupts must be off
m_chip:	ldy #$ff
	sty VIA + 3
	sta VIA + 15
	iny
	sty VIA
	ldy #2
-	dey
	bne -
	ldy #8
	sty VIA
+	rts
m_channel:	!byte $80, $a0

code_end:
!source "data.asm"

; What each sound is made of. Channel (+ $10 to interrupt, without which it follows the one before), - loudness, pitch, length
; in twentieths of a second. Channels 0 and 1 only: 2 and 3 are the music's. No more than 5 to a sound, or the OS waits
sounds:
S_SHOT = * - sounds
	!byte $10, <-15, 6, 2
	!byte $00, <-9, 6, 3
S_TAKE = * - sounds
	!byte $11, <-10, 130, 1
	!byte $01, <-10, 150, 2
S_DOOR = * - sounds
	!byte $10, <-8, 2, 1
	!byte $00, <-10, 6, 2
S_HALT = * - sounds
	!byte $11, <-13, 200, 2
	!byte $01, <-13, 184, 3
S_THUMP = * - sounds
	!byte $10, <-13, 5, 2
S_CAUGHT = * - sounds
	!byte $11, <-13, 60, 4
	!byte $01, <-13, 40, 4
	!byte $01, <-13, 20, 10
S_ALARM = * - sounds
	!byte $11, <-9, 180, 4
	!byte $01, <-9, 152, 4
S_TICK = * - sounds
	!byte $11, <-6, 90, 1
S_CLICK = * - sounds
	!byte $11, <-6, 30, 1
S_BARK = * - sounds
	!byte $10, <-12, 4, 3
S_FREE = * - sounds
	!byte $11, <-12, 101, 3
	!byte $01, <-12, 117, 3
	!byte $01, <-12, 129, 3
	!byte $01, <-12, 149, 10
	!byte $10		; the end

!if * > SCREEN { !error "The program runs into the screen by ", * - SCREEN, " bytes" }
; From here on it may load over the screen: init moves some of it down, and is itself done with before that's used
low_code:
!pseudopc LOW {
!zone lives
; ---- the ups and downs of a prisoner ----

new_life:
	ldx #7
	lda #0
	sta flash
-	sta kit,x
	dex
	bpl -
	lda #HEARTS
	sta health
	jsr go_to_cell
	jmp main

go_to_cell:
	lda ky
	sta waiting
	lda #0
	sta uniform
	sta alarm
	sta wanted
	sta kx
	sta ky
	sta face
	sta left
	sta s_pose
	sta s_moving
	sta shoot_t
	sta push_t
	lda #1
	sta kit_dirty
	lda #$ff
	sta fire_t		; until P is let go
	jsr leave_room
	ldx who
	lda start_floor,x
	sta floor
	lda start_mx,x
	sta mx
	lda start_my,x
	sta my
	lda start_x,x
	sta px
	lda start_y,x
	sta py
	jsr empty_room
	lda #0
	sta follow_t
	jmp enter_room

; Arrested: back to the cell, leaving the kit behind
caught:
	ldx #$ff
	txs
	lda #T_CAUGHT
	ldy #S_CAUGHT
	jsr announce
	jsr drop_kit
	jsr go_to_cell
	jmp main

died:
	ldx #$ff
	txs
	jsr lift
	jsr own_body
	lda #0
	sta s_kind
	jsr settle
	lda #T_SHOT
	ldy #S_CAUGHT
	jsr announce
	jsr drop_kit
	ldx who
	inc dead,x
	ldx #PRISONERS - 1
-	lda dead,x
	beq .others
	dex
	bpl -
	lda #T_LOST
	bne ending
.others	jmp choose

; Out! A = how
escaped:
	pha
	lda #S_FREE
	jsr sfx
	pla
; The game's over: A = the reason
ending:
	ldx #$ff
	txs
	pha
	jsr black_out
	lda #>SCREEN
	ldx #ALL_ROWS * 2
	jsr clear
	lda #YELLOW
	sta ink
	pla
	ldx #4
	ldy #10
	jsr print
	ldx #4
	ldy #13
	jsr at
	ldy #"0"		; how many are still alive
	ldx #PRISONERS - 1
-	lda dead,x
	bne +
	iny
+	dex
	bpl -
	tya
	jsr print_char
	lda #T_FREE
	jsr print_on
	lda #T_PRESS
	ldx #4
	ldy #20
	jsr print
	lda #1
	sta flash
	jsr palette_floor
	lda #$ff
	sta floor		; quiet
	jsr let_go
-	jsr p_down
	bne -
	jmp new_castle
; Z set if P is down
p_down:
	jsr no_beep
	ldx #<-56
	jmp key
; Say A, with sound Y
tell:
	pha
	tya
	jsr sfx
	pla
	jmp say
; and let it sink in
announce:
	jsr tell
	jsr prep_all
	jsr vsync
	jsr draw_all
	lda #75
	sta t2
-	jsr vsync
	jsr no_beep
	dec t2
	bne -
	rts

; Leave what the prisoner carries where he is
drop_kit:
	ldx #7
	lda #0
-	ora kit,x
	dex
	bpl -
	tax
	beq .none
	ldx #5
-	lda d_room,x
	beq +
	dex
	bne -			; if all are used, add to the first
+	ldy room
	iny
	tya
	sta d_room,x
	lda px
	clc
	adc #4
	lsr
	lsr
	lsr
	sta d_ox,x
	lda py
	clc
	adc #16
	sta d_y,x
	jsr .first		; Y = the last byte of its contents
	ldx #7
-	lda kit,x
	clc
	adc d_kit,y
	jsr nine
	sta d_kit,y
	lda #0
	sta kit,x
	dey
	dex
	bpl -
.none	rts
.first	txa			; 8X + 7
	asl
	asl
	asl
	adc #7
	tay
	rts

; Take over bundle X
take_bundle:
	lda #0
	sta d_room,x
	jsr .first
	ldx #7
-	lda kit,x
	clc
	adc d_kit,y
	jsr nine
	sta kit,x
	lda #0
	sta d_kit,y
	dey
	dex
	bpl -
	rts
nine:	cmp #10
	bcc +
	lda #9
+	rts

; Change byte Y of the object at ptr to A, and remember that it's been opened or taken
change:
	sta (ptr),y
	ldy #0
	lda (ptr),y
	and #31
	sta t2
	iny
	lda (ptr),y
	lsr
	lsr
	lsr
	tay
	lda t2
	ldx room
note:
	jsr where
	ldx changed_n
	lda t0
	sta CHANGED,x
	lda t1
	sta CHANGED + 128,x
	inc changed_n
	rts
; t0, t1 = cell A, Y of room X: room * 4 + the last 2 bits of the column, then row * 8 + the rest of it.
; In the west and north walls are only doors, which go by their places in the next room
where:
	cpy #0
	bne +
	ldy #ROWS - 1
	dex
	dex
	dex
	dex
+	cmp #0
	bne +
	lda #31
	dex
+
	sta t1
	and #3
	sta t0
	txa
	asl
	asl
	ora t0
	sta t0
	tya
	asl
	asl
	asl
	lsr t1
	lsr t1
	ora t1
	sta t1
	rts

!zone main
; ---- 25 times a second ----

main:
	jsr vsync
	jsr draw_all
	jsr frames
	stx vs0
	jsr update
	jsr prep_all
	jsr hud_update
	jsr map			; which keeps the key buffer empty too
	jsr frames		; two frames an update, unless this one took longer
	cpx vs0
	bne main
	jsr vsync
	jmp main

; X = a count that goes down each frame
frames:
	lda #176
	ldx #0
	ldy #255
	jmp OSBYTE

no_beep:
	lda #21			; keep the key buffer empty, or it beeps when full
	ldx #0
	jmp OSBYTE

vsync:
	lda #19
	jmp OSBYTE

update:
	inc tick
	jsr read_keys
	jsr trigger
	lda px
	sta old_x
	lda py
	sta old_y
	lda s_pose
	bne +
	jsr move
+	jsr pushing
	jsr pick_up
	jsr footsteps
	jsr follow
	jsr guards
	jsr bullets
	jsr seconds
	ldx #0			; show whether P would now knock somebody out
	lda fire_t
	bne ++
	jsr behind
++	stx blow
	lda flash
	beq +
	dec flash
	bne +
	jsr palette_floor
+	rts

!zone seconds
seconds:
	dec sec_t
	bne .not_yet
	lda #25
	sta sec_t
	lda alarm
	beq .lights
	lda #S_ALARM
	jsr sfx
	dec alarm
	bne +
	inc kit_dirty
+
.lights	ldx #3
-	lda dark,x
	beq +
	inc dark_s,x
	lda dark_s,x
	cmp #DARK_SECS
	bcc +
	stx gi
	jsr lights_on
	ldx gi
+	dex
	bpl -
	ldx floor		; is there a guard here to mend it?
	lda dark,x
	beq .not_yet
	lda fuse_y
	cmp #$ff
	beq .not_yet
	lda dark_s,x
	cmp #MEND_SECS
	bcc .not_yet
	ldx #3
-	lda s_kind,x
	beq +
	cmp #4
	bcs +
	lda g_state,x
	beq .mend
	cmp #CHASE
	bne +
	lda g_why,x
	cmp #2
	beq .not_yet		; already on his way
+	dex
	bne -
.not_yet
	rts
.mend	jsr set_out
	lda #CHASE
	sta g_state,x
	lda #2
	sta g_why,x
	lda fuse_x
	sta g_gx,x
	lda fuse_y
	sta g_gy,x
	rts

raise_alarm:
	lda #ALARM_SECS
	sta alarm
	lda #S_ALARM
	inc kit_dirty
	jmp sfx

lights_on:			; floor X
	lda #0
	sta dark,x
	sta dark_s,x
	cpx floor
	bne +
	jsr palette_floor
	lda #T_LIGHT
	jmp say
+	rts
lights_out:
	ldx floor
	lda #0
	sta dark_s,x
	lda #1
	sta dark,x
	jsr palette_floor
	ldy #S_CLICK
	lda #T_DARK
	jmp tell


!zone drops
; X = this square's number: the room's
map_index:
	lda floor
	asl
	asl
	adc my
	asl
	asl
	adc mx
	tax
	rts

; The kit prisoners have dropped here
show_drops:
	ldx #5
-	ldy room
	iny
	tya
	cmp d_room,x
	bne +
	ldy it_n
	cpy #8
	bcs +
	stx itm
	txa
	sta it_lo,y
	lda d_ox,x
	sta ox
	lda d_y,x
	sta plot_y
	ldx #SPR_KIT
	jsr add_item
	jsr plot_eor
	ldx itm
+	dex
	bpl -
	rts

; Draw, or rub out, everyone lying in this room
bodies:
	lda ox			; which a door or chest may be waiting to use
	pha
	ldx #N_GUARDS - 1
-	lda g_room,x
	cmp room
	bne +
	lda g_stat,x
	and #7
	beq +
	cmp #5
	beq +
	stx gi2
	ldy g_bx,x
	sty t0
	ldy g_by,x
	ldx #SPR_GUARD_DOWN
	cmp #1
	beq ++
	ldx #SPR_OFFICER_DOWN
	cmp #6
	beq ++
	ldx #SPR_JOHNS_DOWN
++	tya
	jsr body
	ldx gi2
+	dex
	bpl -
	pla
	sta ox
	rts

; X = somebody out cold whom feet at tx, ty would be on. N set if there's nobody
body_at:
	ldx #N_GUARDS - 1
-	lda g_stat,x
	cmp #8
	bcc +
	lda g_room,x
	cmp room
	bne +
	lda tx
	sec
	sbc g_bx,x
	bcs ++
	eor #$ff
++	cmp #16
	bcs +
	lda ty
	sec
	sbc g_by,x
	clc
	adc #7
	cmp #11
	bcc ++
+	dex
	bpl -
++	txa
	rts

; Guard X's trail so far, and here
push_corner:
	lda g_trail,x
	bmi +
	cmp #CORNERS
	bcs ++
	jsr trail_at
	lda s_x,x
	sta (pic),y
	iny
	lda s_y,x
	sta (pic),y
	inc g_trail,x
+	rts
++	lda #$ff
	sta g_trail,x
	rts

; MODE 7, whose screen is the end of the game's
teletext:
	jsr black_out
	lda #TITLE_TUNE		; the music goes by the floor
	sta floor
	lda #22
	jsr OSWRCH
	lda #7
	sta tele
	jsr OSWRCH
	lda #10			; no cursor
	sta CRTC
	lda #$20
	sta CRTC + 1
	rts

prep_all:
	ldx #3
-	lda s_kind,x
	beq +
	jsr prep
+	dex
	bpl -
	rts
low_end:
}
!if low_end > $1900 { !error "Too much in the low code by ", low_end - $1900, " bytes" }
low2_code:
!pseudopc LOW2 {
!zone hud
; ---- status lines ----

; One line: hearts, what he has, an icon for the alarm, and who and where he is or for a couple of seconds a message
print_who:
	lda who			; T_WHO0 is 0
	jmp print

.bell	lda #ALARM_COL
	sta cx
	ldx #SPR_ALARM
	jmp icon

hud_update:
	lda alarm		; its icon flashes
	beq +
	lda tick
	and #15
	beq .bell
	cmp #8
	bne +
	ldx #15
	lda #0
-	sta HUD + ALARM_COL * 16,x
	dex
	bpl -
+	lda kit_dirty
	bne show_kit
	lda msg
	bmi .wait
	dec msg_t
	bne .wait
	lda #$ff
	sta msg
	jsr wipe_names
	ldx #21
	ldy #ROWS
	jsr print_who
	lda #RED
	sta ink
	ldy floor
	ldx floor_col,y
	tya
	clc
	adc #T_FLOOR0
	ldy #ROWS
	jmp print
.wait	rts
show_kit:
	lda #YELLOW
	sta ink
	lda #>HUD
	ldx #1
	jsr clear
	lda #0
	sta kit_dirty
	sta cx
	ldx #SPR_HEART
	jsr icon
	inc cx
	lda health
	jsr .digit
	inc cx			; and a space
	ldy #0
.each	sty t3
	lda kit,y		; the uniform comes last
	beq .none
	ldx item_spr,y
	jsr icon
	inc cx
	ldy t3
	ldx counted,y
	beq .none
	lda kit,y
	jsr .digit
.none	ldy t3
	iny
	cpy #9
	bne .each
	lda alarm
	beq .none_on
	jmp .bell
.none_on
	rts
.digit	ora #"0"
	pha
	ldx cx
	ldy #ROWS
	jsr at
	pla
	jsr print_char
	inc cx
	rts
counted: !byte 1, 0, 0, 1, 0, 1, 0, 0, 0

; 8 x 8 sprite X at column cx of the status line
icon:
	jsr use_sprite
	lda cx
	asl
	asl
	asl
	asl
	sta dst
	lda #>HUD
	adc #0
	sta dst + 1
	ldy #0
	ldx #0
-	stx t0
	lda (src),y
	iny
	pha
	lda (src),y
	iny
	sty t1
	pha
	txa
	ora #8
	tay
	pla
	sta (dst),y
	ldy t0
	pla
	sta (dst),y
	ldy t1
	inx
	cpx #8
	bne -
	rts

; Show text A for a couple of seconds
say:
	ldx #50
	stx msg_t
	cmp msg
	beq .said
	sta msg
	jsr wipe_names
	lda msg
	ldx #NAMES_COL
	ldy #ROWS
	jmp print
wipe_names:
	lda #YELLOW
	sta ink
	lda #(>HUD) + 1
	ldx #1
	jmp clear

; Print text A from column X of row Y in the current ink
print:
	pha
	jsr at
	pla
; or straight after what's just been printed
print_on:
	sta plot_y
	lda #<(texts - 1)
	sta ptr
	lda #>(texts - 1)
	sta ptr + 1
	lda #$80
	sta bit_buf
.skip	dec plot_y
	bmi .next
-	jsr next_char
	bne -
	beq .skip
.next	jsr next_char
	beq .said
	jsr print_char
	jmp .next
.said	rts

; A = the next character of the packed texts, or 0 at the end of each. A code of so many bits counts on from the
; codes of that length before it, and then from those that are shorter
next_char:
	ldx #0
	txa
-	ldy #1
	jsr bits_in
	cmp code_count,x
	bcc +
	sbc code_count,x
	inx
	bne -
+	adc code_first,x
	tay
	lda letters,y
	rts

; Print at column X of row Y from now on
at:
	txa
	asl
	asl
	asl
	asl
	sta dst
	tya
	rol			; row * 2, and 1 more from column 16
	adc #>SCREEN
	sta dst + 1
	rts

print_char:
	bit tele
	bmi +
	jmp OSWRCH
+	sta glyph
	lda #10			; the character's 8 rows of pixels
	ldx #<glyph
	ldy #>glyph
	jsr OSWORD
	ldx #7
-	txa
	tay
	lda glyph + 1,x
	and #$f0
	sta t0
	lsr
	lsr
	lsr
	lsr
	ora t0
	and ink
	sta (dst),y
	tya
	ora #8
	tay
	lda glyph + 1,x
	and #$0f
	sta t0
	asl
	asl
	asl
	asl
	ora t0
	and ink
	sta (dst),y
	dex
	bpl -
	lda dst
	clc
	adc #16
	sta dst
	bcc +
	inc dst + 1
+	rts

!zone mark
; The mark over a guard who can be knocked out. It goes on last and comes off first
blow_on:
	ldx blow
	beq .no_mark
	lda s_kind,x
	beq .no_mark
	lda s_x,x
	and #2
	sta shift
	lda s_sy,x
	sec
	sbc #9
	bcs +
	lda #0
+	tay
	lda s_x,x
	jsr screen_at
	lda dst + 1
	sta blow_hi
	lda dst
	sta blow_lo
	ldx #SPR_MARK
	jsr use_sprite
	ldx #0
	stx t1
.line2	ldy t1
	lda (src),y
	sta b0
	iny
	lda (src),y
	sta b1
	iny
	sty t1
	lda #0
	sta b2
	lda shift
	beq +
	ldy b1
	lda SHL,y
	sta b2
	lda SHR,y
	ldy b0
	ora SHL,y
	sta b1
	lda SHR,y
	sta b0
+	ldy #0
	lda b0
	jsr .over
	ldy #8
	lda b1
	jsr .over
	ldy #16
	lda b2
	jsr .over
	jsr next_line
	cpx #24
	bne .line2
.no_mark
	rts
.over	sta t0			; its black is see-through
	lda (dst),y
	sta BLOW_UNDER,x
	inx
	sty t2
	ldy t0
	and MASK,y
	ora t0
	ldy t2
	sta (dst),y
	rts
!zone sound
thump:
	lda #S_THUMP
; Make sound A, stopping the one before
sfx:
	tax
.next	ldy #0
-	lda sounds,x
	sta .block,y
	inx
	iny
	iny
	cpy #8
	bne -
	stx .on + 1
	lda #7
	ldx #<.block
	ldy #>.block
	jsr OSWORD
.on	ldx #0
	lda sounds,x
	and #$10
	beq .next		; this one follows it
	rts
.block	!word $10, $fff1, 0, 0

; Find room X among the packed ones, at ptr. A = its first byte, and Z is set if there's no such room.
; t2 = the number of guards in the rooms before it
find_room:
	lda #<packed_rooms
	sta ptr
	lda #>packed_rooms
	sta ptr + 1
	ldy #0
	sty t2
-	lda (ptr),y
	dex
	bmi +
	pha
	and #63
	sec
	adc ptr
	sta ptr
	bcc ++
	inc ptr + 1
++	pla
	asl
	rol
	rol
	and #3
	clc
	adc t2
	sta t2
	bne -
	beq -
+	tay
	rts

!zone setup
; ---- setting up ----

palette_black:
	lda #7
	sta t0
	ldx #3
-	sta pal,x
	dex
	bpl -
	bmi write_palette
palette_floor:
	lda floor
	asl
	asl
	tay
	ldx #0
-	lda palettes,y
	sta pal,x
	iny
	inx
	cpx #4
	bne -
	ldy floor
	lda dark,y
	beq write_palette
	lda flash
	bne write_palette
	lda pal + 1		; in the dark each colour drops a step: light to solid, solid to shadow
	sta pal + 3
	lda pal + 2
	sta pal + 1
	lda #7			; and shadow to black
	sta pal + 2
write_palette:
	ldy #15
-	tya
	lsr
	and #1
	sta t0
	tya
	lsr
	lsr
	and #2
	ora t0
	tax
	tya
	asl
	asl
	asl
	asl
	ora pal,x
	sta PALETTE
	dey
	bpl -
	rts

; The row of who's name
row_of:
	lda who
	asl
	asl
	adc #LIST_ROW
	tay
	rts
low2_end:
}
!if low2_end > $0d00 { !error "Too much in the second low code by ", low2_end - $0d00, " bytes" }

; Where the disc system answers interrupts from the drive, which come no more once we've loaded
low3_code:
!pseudopc LOW3 {
	rti
!zone sight
; Z set if nothing solid stands between guard X and the prisoner
los:
	stx .slot + 1
	jsr gauge
	cmp lny
	bcs +
	lda lny
+	sta ln
	sta cnt
	lsr
	sta ex
	sta ey
.along	dec cnt
	bmi .clear		; he's in the same cell
	beq .clear
	ldx #1
-	lda ey,x
	sec
	sbc lny,x
	bcs +
	adc ln
	pha
	lda ly,x
	clc
	adc iy,x
	sta ly,x
	pla
+	sta ey,x
	dex
	bpl -
	lda lx
	ldy ly
	jsr cell_solid
	beq .along
	bne .slot
.clear	lda #0
.slot	ldx #0
	cmp #0
	rts

; Guard X will go one way and then the other. If something's in the way like that, have him start with the other. When that's
; no good either he takes the longer way, which keeps him facing the prisoner, until something better turns up. Keeps X
route:
	lda g_axis,x
	jsr way_clear
	beq +
	lda g_axis,x
	eor #1
	jsr way_clear
	beq ++
	lda ex
	cmp g_axis,x
	bne +
++	lda g_axis,x
	eor #1
	sta g_axis,x
	jmp push_corner
+	rts

; Z clear if cell A, Y is solid
cell_solid:
	pha
	and #7
	tax
	tya
	asl
	asl
	sta t0
in_row:				; column on the stack, 4 * the row in t0, X = the bit
	pla
	lsr
	lsr
	lsr
	ora t0
	tay
	lda solid,y
	and bits,x
	rts

; A = 2 steps, which is a whole byte, one time in 4, by A
dog_speed:
	and #3
	bne +
	lda #2
	rts
+	lda #0
	rts
his_data:
	lda g_data,x
	sta ptr
	lda #>ROOM
	sta ptr + 1
	rts
; Fill in black from now on
use_blank:
	lda #<blank
	ldx #>blank
	jmp use_cell
low3_end:
}
!if low3_end > $0d9f { !error "Too much in the third low code by ", low3_end - $0d9f, " bytes" }
low4_code:
!pseudopc LOW4 {
; Start note A of voice X
m_play:	clc
	adc m_base,x
	ldy #$ff
	sec
-	iny			; Y = octaves above the lowest
	sbc #12
	bcs -
	adc #12
	tax
	lda m_periods,x
	sta m_low
	lda #1
	asl m_low
	rol
-	dey
	bmi +
	lsr
	ror m_low
	jmp -
+	pha
	lda m_low		; its low 4 bits, then the high 6
	and #15
	ldx m_voice
	ora m_channel,x
	jsr m_chip
	pla
	lsr
	ror m_low
	lsr
	ror m_low
	lda m_low
	lsr
	lsr
	jsr m_chip
	lda m_fade,x
	sta m_dec,x
	lda m_loud,x
	sta m_vol,x
	jmp m_volume
	+music_tables
low4_end:
}
!if low4_end > $03e0 { !error "Too much in the fourth low code by ", low4_end - $03e0, " bytes" }

; Under the stack. The tests see that it never gets near
low5_code:
!pseudopc LOW5 {
!zone small
; Where guard X's trail goes on: pic, and Y along it
trail_at:
	lda #0
	sta pic
	txa
	clc
	adc #>PICS
	sta pic + 1
	lda g_trail,x
	asl
	adc #TRAIL
	tay
	rts

; Carry set if guard X has seen the prisoner and is after him
engaged:
	lda g_why,x
	bne .no
	lda g_state,x
	beq .no
	cmp #SEARCH
	bcc .yes
	cmp #AIM
	rts
.yes	sec
	rts
.no	clc
	rts

; adx, ady, sdx, sdy: from guard X to the prisoner
near:
	lda px
	sec
	sbc s_x,x
	jsr .size
	sta adx
	sty sdx
	lda py
	sec
	sbc s_y,x
	jsr .size
	sta ady
	sty sdy
	rts
.size	ldy #0
	bcs +
	eor #$ff
	adc #1
	ldy #$80
+	rts

; A = the longer
distance:
	lda adx
	cmp ady
	bcs +
	lda ady
+	rts

; Carry clear if guard X could hit the prisoner by firing straight. Call near first
in_line:
	lda ady
	cmp #7
	bcc +
	lda adx
	cmp #6
+	rts

face_prisoner:
	jsr near
	lda adx
	cmp ady
	bcc +
	lda sdx
face_side:			; left if A is $80
	sta s_left,x
	lda #2
	sta s_face,x
	rts
+	lda sdy
face_along:			; up if A is $80
	asl
	lda #0
	rol
	sta s_face,x
	rts

; Carry clear if guard X belongs to this room, and A = which of its guards he is
belongs:
	txa
	sec
	sbc guard_base
	cmp guard_count
	rts

low5_end:
}
!if low5_end > STACK { !error "Too much under the stack by ", low5_end - STACK, " bytes" }
low6_code:
!pseudopc LOW6 {
!zone teletext_print
; Print text A at column X + 1 of row Y, in yellow or cyan: the code for that goes first
yellow:
	pha
	jsr tab
	lda #YELLOW7
	bne .colour
cyan:
	pha
	jsr tab
	lda #CYAN7
.colour	jsr OSWRCH
	pla
	jmp print_on
; Start row Y with 4 codes, from X in the styles
codes:
	stx cx
	ldx #0
	jsr tab
	ldx cx
	ldy #4
-	lda styles,x
	jsr OSWRCH
	inx
	dey
	bne -
	rts
tab:
	lda #31
	jsr OSWRCH
	txa
	jsr OSWRCH
	tya
	jmp OSWRCH
; Wait until P is up
let_go:
-	jsr p_down
	beq -
	rts
low6_end:
}
!if low6_end > PICS + $100 { !error "Too much after the prisoner's picture by ", low6_end - PICS - $100, " bytes" }
low7_code:
!pseudopc LOW7 {
!zone map_parts
; Part X of this room on the map
map_part:
	lda lnx
	clc
	adc map_dx,x
	sta wx
	lda lny
	adc map_dy,x
	sta wy
	lda map_w,x
	sta mw
	lda map_h,x
	sta wn
	sta mh
	jmp fill
low7_end:
}
!if low7_end > PICS + $400 { !error "Too much after the last guard's trail by ", low7_end - PICS - $400, " bytes" }
!zone init
; ---- the program starts here ----

init:
	ldx #$ff
	txs
	cld
	inx
-	lda low_code,x
	sta LOW,x
	lda low_code + $100,x
	sta LOW + $100,x
	lda low_code + $200,x
	sta LOW + $200,x
	lda low_code + $300,x
	sta LOW + $300,x
	lda low_code + low_end - LOW - $100,x	; the end
	sta low_end - $100,x
	lda low2_code,x
	sta LOW2,x
	lda low2_code + $100,x
	sta LOW2 + $100,x
	lda low2_code + $200,x
	sta LOW2 + $200,x
	inx
	bne -
	ldx #low3_end - LOW3
-	lda low3_code - 1,x
	sta LOW3 - 1,x
	dex
	bne -
	ldx #low4_end - LOW4
-	lda low4_code - 1,x
	sta LOW4 - 1,x
	dex
	bne -
	ldx #low5_end - LOW5
-	lda low5_code - 1,x
	sta LOW5 - 1,x
	dex
	bne -
	ldx #low6_end - LOW6
-	lda low6_code - 1,x
	sta LOW6 - 1,x
	dex
	bne -
	ldx #low7_end - LOW7
-	lda low7_code - 1,x
	sta LOW7 - 1,x
	dex
	bne -
	lda #15			; nothing to fade
	sta m_vol
	sta m_vol + 1
	stx NOWHERE
	stx NOWHERE + 1
	stx NOWHERE + 2
	stx eorer
	lda #229		; ESCAPE is an ordinary key, and does nothing
	inx
	ldy #0
	jsr OSBYTE
	jsr make_tables
	jsr palette_black
	lda #$ff
	sta playing
	sei
	lda #<music
	sta EVENTS
	lda #>music
	sta EVENTS + 1
	cli
	lda #14			; call it at the start of every frame
	ldx #4
	jsr OSBYTE
	ldx #63
-	lda plan,x
	sta seen,x
	dex
	bpl -
	jmp new_castle
	+plan_table

make_tables:
	ldx #0
.byte	stx t0
	lda #0
	ldy #4
.rev	sta t1
	lda t0
	and #$11
	sta t2
	lda t1
	asl
	ora t2
	lsr t0
	dey
	bne .rev
	sta FLIP,x
	txa
	lsr
	lsr
	and #$33
	sta SHR,x
	txa
	asl
	asl
	and #$cc
	sta SHL,x
	stx t0
	txa
	lsr
	lsr
	lsr
	lsr
	ora t0
	and #$0f
	sta t0
	asl
	asl
	asl
	asl
	ora t0
	eor #$ff
	sta MASK,x
	inx
	bne .byte
	rts

!if * > $7c00 { !error "The program loads over the MODE 7 screen" }
!if >ROOM != >(ROOM + ROOM_SIZE - 1) { !error "ROOM must be in one page" }
!if N_GUARDS > <ROOM { !error "Too many guards to tell from places in ROOM" }
!if s_moving - s_face != 12 or s_atl - s_frame != 12 or g_gy - g_state != 12 or b_on - g_why != 12 or g_cool - g_axis != 12 { !error "add_guard clears tables that aren't together" }
