# Operation Bolt

A one-load, flip-screen escape game for a standard 32K BBC Model B, in Mode 1. You break out of a cell,
explore four floors of a castle, and get out by one of three routes. Part arcade shooter (Cybertron
Mission), part stealth game (Castle Wolfenstein): about 60% stealth, 40% action. Tense, with dry humour.

Status: **all five phases built, with phase 5 awaiting review** (plan approved 24 December 2026).

Run `run-editor.bat` for the graphics, room and gameplay editor. It bundles `editor/` into one standalone `editor/index.html` and
opens it from disk; there is no server. The page asks for access to this folder and saves to
`assets/graphics.json` and `assets/rooms.json`. Each floor's colours can be changed in both views. Edit `page.html`, `styles.css` and `js/`, not the generated `index.html`. 

The names of the prisoners and floors, 5 letters at most, are in the editor's Gameplay view, with
what's said of each prisoner, 36 letters at most, and each room's in the Rooms view. Every
other word the game shows is in `assets/text.txt`, to edit by hand. The Gameplay view also has the tuning: how long guards take to
react, how long the alarm lasts, and so on.

The title picture is `assets/title.png`, 320 x 104 in black and three of the Beeb's colours, to edit in any paint program. The
name is there, in `assets/text.txt`, and in `tools/build.py` for the disc and tape. The folder and files are still called Castle.

Once the game has loaded, P leads from the picture to a page of instructions in teletext. It shows only once, and its words are in the editor's
Gameplay view, saved in `assets/rooms.json`. P again leads to the title screen, also in teletext, and so is the choice of prisoner that follows it. The end of a game comes
back to the title. MODE 7's screen is the last 1K of the game's.

The five tunes are in `assets/music.txt`, one for each floor and one for the title, with notes on how to write them. `node tools/listen.mjs` writes them
as WAV files to `build/music`, as the sound chip would play them.

Run `run-beeb.bat` to build `build/castle.ssd` and boot it in BeebEm as a Model B. It also builds `build/castle.uef`, a tape:
`CHAIN""` loads it in 4 and a half minutes, and `python tools/run_beeb.py build/castle.uef` does so in BeebEm.

Run `node --test tests/*.test.mjs` for all the tests (about half a minute). They run the real program on a simulated 6502
(`tests/beeb.mjs`): rooms against the editor pixel for pixel, each behaviour of guards, guns, clothes and light, a robot
playing at random in every room while the screen is checked for leftovers, and a bot (`tests/bot.mjs`) that gets out each of
the three ways with the guards on duty, with and without the talent that helps.

The build also warns if a change to the rooms could shut a way out: `tools/ways.mjs` tries the locked doors in every order the
keys allow.

## Ideas that make it its own game

1. **Clothes against light.** Prison blues stand out in the light but hide you in the dark. A stolen red
   uniform opens the main gate, and gets the Actor past a guard. Each floor has a fuse box; cutting the power draws a guard to fix it.
   Gunfire lights the room for a moment. Lights off is only a palette change: each colour drops a
   step (light to solid, solid to shadow, shadow to black), so walls and blue clothing vanish.
2. **A cosh is a gamble.** Creep up behind a guard and knock him out: half the time. The rest of the time he turns round. Out cold he
   stays there for good, in the way, until he's searched for his uniform and left in his long johns.
3. **Five prisoners, one castle.** Each life is a different prisoner with their own cell and one talent.
   The castle stays as you left it, and dropped kit stays where the last prisoner fell. Being caught costs
   you your kit and returns you to your cell; only death uses up a prisoner.
4. **Three ways out.** Bluff through the main gate with a uniform and papers; dig out through the old tunnel beyond the crypt;
   or build a glider on the roof.

## The five prisoners

The player chooses who goes next from those still alive. A talent makes something faster or safer but is
never required. Each is summed up under the prisoner's name where
the player chooses. Survivors escape too, and the final rank counts them.

| Prisoner | Talent |
|---|---|
| Thief | Picks locked doors without a key, slowly; searches faster; a cosh works 75% of the time |
| Actor | In a stolen uniform, fools each guard for a second |
| Miner | Digs twice as fast and makes less noise; a cosh works 75% of the time |
| Pilot | Needs one fewer glider part |
| Mouse | Runs silently, and dogs don't bark |

## Play

- **Controls:** Z and X move left and right, O and K up and down; Shift runs, and is heard. TAB shows the map. ESCAPE does nothing.
  P: tap to fire; hold to aim (the direction keys then only turn). Close behind a guard it tries to knock him out, and a
  truncheon over his head shows when it would: that's the sprite `knockout_mark`, under Items in the graphics editor.
- **Standing:** if his step doesn't take him anywhere, against a wall for instance, he stands instead of walking on the spot.
- **Pushing:** walk against a thing to use it: doors, chests, barrels, the fuse box, the main gate, the loose stones, the glider.
- **Barrels** want the crowbar, which is in the Boiler room and isn't used up. They take as long to search as chests. One in 8 has food, chosen by chance and by the barrel's place. When some is
  eaten the choice is made afresh, so searching the same empty barrel again is no use and nothing has to be remembered.
- **Bullets** come in twos wherever they're found: lying about, in a chest or on a guard. Nobody can carry more than 9. What a prisoner
  had when he was caught or shot can be picked up whole.
- **Pistols** are empty when found. There are three: in the Ice house, the Guardroom and the Armoury, none of them near the cells.
- **Digging** wants the spade and the headlamp and takes 29 seconds (the Miner 14). It can be done in bits, and by more than one prisoner. Guards
  within 14 cells hear it (5 for the Miner). **The glider** wants 3 parts (2 for the Pilot). The number is set
  in the editor, which wants at least that many in the castle.
- **Hold-ups:** aim at a guard who hasn't seen you and his hands go up for 4 seconds. Touch him to lay him
  out, which always works. Officers never surrender.
- **Coshing** works half the time, 75% for the Thief and Miner. If it fails the guard is after him, half a second later.
- **Bodies:** somebody out cold is in the way. Walk against him to search him, which takes as long as a chest and gives his uniform, and
  2 bullets to a prisoner with a pistol. Then he can be walked over, so a body can't shut a prisoner in. He can always back
  away from one. Guards step over them. The shot aren't in the way, and have nothing.
- **Being seen:** guards see 45 degrees either side of the way they face, until something solid. In the dark, blues hide you
  beyond 3 cells.
- **A uniform** is only good for the main gate, with papers, except on the Actor. It fools each guard for a second (set in the editor) of looking at the Actor, and
  not a word is said. That wears off as fast while the Actor is out of sight. It doesn't fool officers or dogs, a guard already after the Actor, or
  anyone while the Actor is aiming or the alarm is on, and red shows up in the dark. The Actor is drawn as any guard in it, aiming too: the player has
  to keep track of which one that is. The others go on looking like prisoners.
- **Being chased:** a guard who loses sight of you goes to where he last saw you, then follows the way you went, by crumbs you drop every
  4 updates you're moving. He keeps 32 of them, 5 seconds' worth, so to lose him run until he's that far behind, or leave the room. At the
  end of the trail he looks about, then goes back to his patrol. Noises leave no trail. He goes across and then up or down, or the
  other way about: he takes whichever has nothing in the way, and if neither will do, the longer first until one does. A guard who touches you arrests you. He shoots only if he has been after you
  for 4 seconds, or you have fired, or held him up, or the alarm is on; officers always shoot. Bullets fly at 6 pixels an update (2 to 8 in
  the editor: any more and they could pass through a wall), half as fast again as running, so from a few steps away they can be dodged. Three hits kill; food mends one. Officers follow you into the next room.
- **Times:** the alarm, which only the main gate sets off, lasts 30 seconds; lights stay out for 40 unless a guard
  in the room mends the fuse, from 8. Chests take 3 seconds (the Thief 1), picking a lock 3; the three strong locks want a key. All are set
  in the editor, under Gameplay.
- **Enemies:** guards patrol; officers always know you and follow you between rooms; dogs smell you
  in any clothes or light within 7 cells, and their bark brings the guards. A dog is faster than a walk and slower than a run.
  It can't be knocked out or held up, and runs off for good when shot.

## Castle

64 rooms, 16 to a floor, each floor with its own palette.

| Floor | Rooms |
|---|---|
| Vault | Cells, Cell passage, Store room, Boiler room; Wine cellar, Crypt, Ossuary, Coal cellar; Cistern, Chapel vault, Old tunnel, Kennels; Sewer, Catacombs, Laundry, Ice house |
| Main | Larder, Guardroom, Mess hall, Barracks; Kitchen, Courtyard, Main gate, Gatehouse; Tool shed, Garden, Garage, Dog run; Stables, Orchard, Parade ground, Guard post |
| Upper | Quarters, Landing, Map room, Radio room; Officers' mess, Gallery, Commandant, Ante-room; Armoury, Library, Trophy hall, Infirmary; Study, Dining hall, Chapel, Linen room |
| Roof | West attic, Attic, Loft workshop, North tower; West battlements, The leads, Chimneys, East battlements; Water tank, South walk, Launch platform, South tower; Bell tower, Dovecote, Signal post, Flag tower |

| Way out | Where | What it takes |
|---|---|---|
| By the main gate | Main gate | a uniform (any guard's, or a chest in the Wine cellar, Barracks or Guard post) and papers (Commandant) |
| Under the wall | Old tunnel | the spade (Tool shed) and the headlamp (South tower) |
| Over the rooftops | Launch platform | glider parts (Armoury, Loft workshop, South walk) |

The Commandant's office is locked tight. Its door to the Gallery is bolted, so no key or thief opens it from there ("Bolted inside"), and the way in is down the stairs
from the Chimneys, behind a locked door on the Roof. From inside the bolt just opens, and stays open. In the editor it's a tick box on the room: one room can have
bolts, on doors in its west and east walls, and the rooms beside it can't have other locks, as the game goes by which room he's in.

Every way out wants something from the Roof, so everybody goes through all four floors, unless he finds what an earlier prisoner dropped. The build warns if
a change to the rooms lets a way out miss a floor. `node tools/routes.mjs` works out the quickest way for each prisoner by each way out, at a walk and with
nobody about, and a test keeps the slowest within half as long again as the quickest: 152 to 226 seconds with the shortcuts, 193 to 245 without. The
bot, with the guards on duty and no shortcuts, takes about 200 to 270.

The castle is a maze. Each floor is a winding tree of rooms with dead ends, and the open stairs up are far from where he comes in:

| From | To | Stairs open from the start | Shortcut, behind a strong lock |
|---|---|---|---|
| Vault | Main | Kennels to Dog run | Cell passage to Guardroom |
| Main | Upper | Stables to Study (and Mess hall to Map room, which leads only to the Radio room and Ante-room) | Larder to Quarters |
| Upper | Roof | Infirmary to South tower | Landing to Attic. And the Commandant's stairs to the Chimneys, once he has been down them |

- The first way to the roof goes through 21 rooms: Cells, Cell passage, Crypt, Ossuary, Store room, Boiler room, Coal cellar, Kennels;
  Dog run, Garage, Garden, Orchard, Stables; Study, Dining hall, Library, Trophy hall, Chapel, Linen room, Infirmary; South tower.
- With the three shortcuts open it's 7 rooms from the Cells to the Attic. A strong lock takes any key, from either side, but the Thief can't pick it.
- There are 11 keys and 10 locked doors, 3 of them strong, besides the Commandant's bolt. The nearest keys are in the Kennels and Ice house. Without any key 58 rooms are
  open; the others are the Old tunnel, Tool shed, Commandant, Armoury, Chimneys and Launch platform. In any order, the keys always leave all three
  ways out open.

## Technical shape

- Plain Model B, no sideways RAM. One load, so it suits disc or tape.
- Mode 1 cut down to 256x192: 184 lines of room, 8 of status. Screen at &5000-&7FFF (12K), 512 bytes
  per character row. About 18.5K left once loading has finished.
- The status line has 32 columns: a heart and how many he has, up to 12 of kit packed together, an icon that flashes while the
  alarm is on (`hud_alarm`), then the prisoner and the floor. A message covers only those two, for 2 seconds, and so does the room's
  name on the way in, for 10 seconds or until the next message. Both can have 16 letters: the editor and the build check.
- TAB stops the game and shows a map of the floor, until it's pressed again: the rooms the prisoners have been in this game, their doors, stairs
  up and down, and him where he is. A gap that leads nowhere is a door they haven't been through. One with a lock in it (`map_lock`, 4 x 6) is
  locked or bolted, until it's opened.
- Horizontal walls are an 8-pixel cap over a 24-pixel face. A solid wall is a block of caps, of any width and height.
  Where it ends over floor it has 3 rows of brick below it, which aren't counted in its length. The game looks at the cell under its left side,
  so the editor won't have one that ends partly over floor. One that comes up against the face of a wall across goes on to its top. Walls across are drawn first, whole, so this costs nothing.
- Colours: 0 black (transparent in sprites), 1 red, 2 blue, 3 yellow. Left-facing sprites are mirrored
  from right-facing ones.
- Target: 25 updates a second with up to four characters in a room.

| Use | Bytes |
|---|---|
| Code | 9478 |
| Graphics, music, text and tables | 4881 |
| Rooms | 1856 |
| Free below the screen | 44 |

Sprites, tiles, rooms, music, words and code all share what's free: there's no limit for each. The build writes how much there was for
sprites, tiles and rooms to `build/memory.json`, and the editor shows what's left of that as they change.

**How it's kept small**

- Rooms are packed as bits (`packRoom` in `editor/js/rooms.js`) and unpacked one at a time on the way in, to &0960.
  The 64 take 1.8K. The editor counts packed bytes.
- Exomizer was tried first. It took the same rooms from 2223 bytes only to 1996, before adding its unpacker: they have few
  repeats to find.
- Standing figures share strips of 8 lines, so a new frame that keeps an old head or legs costs less. A walk has four frames,
  arms swinging against the legs, with the same passing frame twice.
- Furniture leaves out any line that's the same as the one above (`packLines` in `editor/js/model.js`).
- 64 bytes of the most used variables are in the filing system's zero page, which the game doesn't need once loaded. That
  shortened the code by about 260 bytes.
- Code also goes in the operating system's spare pages, &0A00-&0CFF and &1500-&18FF, and in the disc system's
  &0D00-&0D9E, which starts with an RTI in case the drive still interrupts. The box routine of the map and the prisoner's
  crumbs are in the 32 bytes left over after each guard's trail, in &0E00-&11FF. Set-up code runs once from where the
  screen will be.
- Page 1 is shared: figures are put together at &0100-&012F, 128 bytes of the guards' small routines are at &0130-&01AF, and the
  stack has the 80 above. The game takes 36 at most, with the music. Every test fails if it would leave the OS too little.
- The game remembers what's been opened or taken by its place in the room, 128 at most. The castle uses 119.
- A door between two rooms is stored once, in the room to its west or north, and counts once. At most 6 in a room's own
  west and north walls together.
- The map needs a byte for each room, at &0880: its doors to the east and south and whether they're locked, and its stairs, which the build works out, and a bit for whether
  the prisoners have been there. The loading code puts them there, so only the drawing takes up the game's memory.
- Text is packed with a Huffman code (`tools/text.mjs`): 1109 bytes of upper and lower case, room names
  included, take 656, and 73 for the table.
- Pictures that are the same are stored once.

**Still in reserve.** The furniture could be unpacked by Exomizer while a room is drawn. Tightening the code should also give
something.

**The loader** (`src/title.asm`) is the same on disc and tape. It unpacks the picture into the bottom of a Mode 1 screen 15 rows high,
above everything the game loads over, and moves its last part to page &0C to load the game and wait for P. The instructions are unpacked before
the game loads to &0400-&07FF, which was BASIC's and is where the game then makes its tables, and copied to the MODE 7 screen when they're wanted.
None of this costs the game anything.

If memory runs out, cut the dogs first, then some rooms.

## Drawing furniture

Everything follows `chest_closed`: solid red masses with no outlines. Blue is only shadow: the line along an opening, the right-hand side,
and the shadow on the floor, which spills to the right. Black makes gaps between planks and bricks, and yellow picks out lit
details. Each thing is seen from slightly above, its top going back up and to the right. Fallen figures are drawn the same way,
on their backs with a knee up, lit from above, with a shadow on the floor, and have about as many pixels as a standing figure.

**Figures.** The side standing frames `guard_side` and `officer_side` set the head, hat and colours for all their other frames, and
the prisoner's frames set the poses. The colours below are the Main floor's.

- Guard: red uniform and stahlhelm; blue hair, epaulettes, button, belt, boots and jacket hem; yellow buckle.
- Officer: blue visor cap, jacket and trousers; red badge, hair, armbands, boots, and strap from shoulder to holster.
- Long johns: the guard's helmet and boots, with red buttons.

That shading only works if colour 2 is the darkest and colour 3 the brightest, so every floor's palette goes up in brightness
from shadow to solid to light. The editor says so when one doesn't. The Beeb's colours from dark to bright: blue, red, magenta,
green, cyan, yellow, white.

| Floor | Shadow | Solid | Light |
|---|---|---|---|
| Vault | magenta | green | yellow |
| Main | blue | red | yellow |
| Upper | blue | magenta | white |
| Roof | blue | cyan | white |

## Music

Each floor has its own tune, 33 to 35 seconds long, over and over. It carries on from room to room and changes on the stairs. The title and
the choice of prisoner share one, and the end is quiet. All five are original.

| Floor | Tune |
|---|---|
| Vault | slow and dark: a heartbeat, and a tune that slips by semitones |
| Main | a tiptoe that sneaks, freezes and slithers, then the guards out looking |
| Upper | the officers' march: German style, oom-pah and dotted notes, with a grander middle |
| Roof | wind running up and down the chords, with a long tune climbing over it |
| Title | the plan: a steady tread and a stubborn, climbing tune, with a glimpse of the other side in the middle |

- The music has sound channels 2 and 3. Channel 1 is kept for the effects, and so is 0, the noise.
- It's played from the OS's interrupt at the start of each frame, straight to the sound chip, so it stays steady however busy the game is.
  The effects still go through the OS. Each is up to 5 notes, which the OS plays one after the other.
- A note takes a byte, and passages that come back are stored once (`tools/music.mjs`): 553 notes take 438 bytes, tables and all.
  The player takes 352, 96 of them in the cassette system's workspace, &0380-&03DF. Its variables are in sound buffers 2 and 3.
- The lowest note the chip can play is B2.

## Room rules

- A room is 32x23 cells of 8 pixels, on a 4x4 map per floor. Doors on an edge lead to the next square; stairs
  lead to the same square one floor up or down.
- `editor/js/rooms.js` defines how rooms are drawn, what blocks, and their bytes. `src/castle.asm` follows it.
- The build refuses rooms the editor lists problems for.
- The editor's map shows the ways through each floor: lines from its doors and stairs to the middle of each room, arrows for stairs,
  and red squares for locked doors (a white dot for a strong lock).
- The editor joins walls into as few pieces as it can find after every change, and drops hidden walls, hidden ends and
  second copies, without changing how the room looks (`editor/js/tidy.js`). It also runs solid walls up to the top of any wall across they touch from below. Things pasted or moved by keys are left alone until
  they're let go.
- Pushing against a wall within 8 pixels of an opening slides the prisoner into it. After stairs, movement
  waits until the direction keys are let go.
- An open door is only a gap in the wall, 4 rows high in a wall across and 3 in a side wall, like the shut ones. Someone up to a row above or
  below a side doorway is led into it, so put one next to a wall across no more than a row away from it, or well clear: the game draws nothing there.
- Stairs up are 2 cells wide and 3 high, set in a solid block of wall 4 wide and 5 high, which the game and editor draw by
  themselves: the 2 rows above the stairs are the rest of the stairwell. So they can only be climbed from below. Stairs down can be entered from any side.
- Stairs down, 2 cells by 2, go right above the stairs up they lead to: the same column, 2 rows higher. The editor can move them there.
  Patrols can't cross stairs.
- A patrol that ends where it began goes round; any other goes there and back. At most three guards a room.
- A room can take 63 bytes packed; the busiest now takes 47. Two things to take can't share a place.
- A chest can hold one pickup. Mark five places for the prisoners to start.
- The game notes every door, chest and pickup it changes, so as to put them back for a new game.
- Guards don't always begin at the start of their patrol. When the prisoner walks in, the game walks each one round his patrol, unseen, and
  starts him at the first place where he won't see the prisoner for about 3 seconds and is at least 6 cells away (`station` in
  `src/castle.asm`; `UNSEEN`, `ROUND` and `CLEAR` set how hard it tries). Before that, over a third of the cells he can come in at were in a guard's sight
  within 2 seconds; now none of the 242 is, and `tests/arrive.test.mjs` checks them all. So give patrols somewhere out of sight of each door.
- Guards number 64 at most in the castle, dogs and officers included; there are 62.

## Phases

Each phase ends with something to try before the next one starts.

1. **Graphics editor.** Standalone HTML, as in `da8m`. Imports the PNG cut into sprites; Mode 1 pixel editing, flipping,
   animation preview; lights-off previews; running byte count. Missing frames drawn:
   walking, front doors, stairs, dogs.
2. **Room editor and walking demo.** In the same standalone editor, place walls, doors, furniture, items and patrols, with a floor map and
   checks for mismatched doors. On the Beeb, the prisoner walks between four rooms.
3. **Is it fun?** About eight rooms with guards, shooting, hold-ups, disguise, the fuse box, and the
   Thief, Actor and Mouse's talents. Built, with the main gate as a first way out so that there is something to
   aim for. The point to change the design if it isn't working.
4. **Full castle.** All floors, items and escape routes, the Miner and Pilot, and a check that each route
   can be completed. Built, with dogs.
5. **Finish.** Title screen, sound, tuning, disc and tape versions. Built. Measured with a prisoner who walks blindly across each
   guarded room: he gets through about 90% of the time on the lower two floors and 98% on the upper two, so the castle gets easier
   on the way up. Quicker guards make it all harder but don't change that: it's the patrols.

Tools: ACME, `mkssd.py` (from `da8m`), BeebEm in Model B mode, and `py65` for automated tests that compare
Beeb-drawn rooms with the editor's.
