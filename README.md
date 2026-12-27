# Operation Bolt

A stealth and action escape game for the 32K BBC Micro Model B, by Steve McCrea, 2026.

![The title picture: Operation Bolt, with guards, dogs and searchlights](docs/title.png)

Five prisoners are locked in the cells of a castle full of guards. There are 64 rooms on four floors between them and the
outside, and three ways out. Sneak, steal, bluff, dig, fly, or shoot your way through, one prisoner at a time.

It's a flip-screen game somewhere between *Cybertron Mission* and *Castle Wolfenstein*: more stealth than shooting, but the
shooting is there when the stealth goes wrong. The whole castle loads in one go, from disc or tape.

| | |
|---|---|
| ![The cells, where everyone starts](docs/cells.png) | ![Behind a guard in the crypt, with a truncheon showing over his head](docs/creep.png) |
| Everyone starts in the cells | Close enough to try the cosh |
| ![A guard with his hands up at the main gate](docs/held.png) | ![A room with the lights out](docs/dark.png) |
| Hands up, at the main gate | Lights out: the guard is still there, somewhere |
| ![An officer spots the prisoner beside the glider on the roof](docs/roof.png) | ![The map of the main floor, with stairs and locked doors](docs/map.png) |
| So close to the glider | The map fills in as you explore |

## Getting out

- **By the main gate.** Walk out of the front door, dressed as a guard and with the right papers. Try it without them and
  the alarm goes off.
- **Under the wall.** Somewhere in the vaults is an old tunnel. You'll need something to dig with and something to see by, and
  digging is slow and noisy.
- **Over the rooftops.** Find the parts of a glider and put it together on the roof.

Whichever you choose, what you need is spread over all four floors: the vault, the main floor, the upper floor and the roof.
Each floor is a maze with its own colours and its own tune. Some locked doors are shortcuts, which make the way back much quicker once
you have a key.

## The five prisoners

![Choosing a prisoner](docs/prisoners.png)

You choose who goes next. Each has a talent, but anybody can escape by any route.

| Prisoner | Talent |
|---|---|
| **The Thief** | Picks locks without a key, searches quickly, and is good with a cosh |
| **The Actor** | Can slip past a guard in a stolen uniform, if he doesn't get a long look |
| **The Miner** | Digs fast and quietly, and is good with a cosh |
| **The Pilot** | Needs one part fewer for the glider |
| **The Mouse** | Runs without a sound, and dogs don't bark |

If you're **caught**, you go back to your cell without your kit, which stays where you dropped it. If you're **shot dead**, the next
prisoner takes over in the castle as you left it: doors still open, chests still empty, and your kit there to be picked up. The game is
over when nobody is left inside, and you're told how many got away.

## Controls

| Key | |
|---|---|
| **Z** **X** | left, right |
| **O** **K** | up, down |
| **Shift** | run, but the guards may hear |
| **P** | tap to fire, or hold to aim. Behind a guard, try to cosh him |
| **Tab** | show or hide the map |

Walk into things to use them: doors, chests, barrels, fuse boxes, guards who are out cold.

## Staying alive

- **Guards see what's in front of them**, until a wall gets in the way. Watch the patrol, then go behind his back.
- **A cosh is a gamble.** Creep right up behind a guard and a truncheon appears over his head. Press P. About half the time he drops, and stays down
  for good. The other half he turns round.
- **Hold them up.** Aim a pistol at a guard who hasn't seen you and his hands go up, for a few seconds. Walk up and touch him to knock
  him out. This always works, except on officers, who never surrender. Pistols are empty when you find them, and bullets are scarce.
- **Search the ones you've knocked out** for a uniform, and for bullets if you have a pistol. They won't be needing the uniform.
- **Lights out.** Each floor has a fuse box. In the dark a guard won't see your prison clothes unless he's close, but it's
  the reverse for the Actor in uniform. It doesn't last: the lights come back by themselves, or a guard mends the fuse.
- **If you're chased**, get out of sight and keep moving. A guard goes to where he last saw you and then follows your trail. Lose him by getting
  well ahead or leaving the room. If he touches you, you're caught. If the chase goes on too long, he shoots. You can dodge a bullet if you're
  quick.
- **Officers** aren't fooled by a uniform, shoot on sight, and follow you from room to room.
- **Dogs** smell you in any clothes and any light, and their bark brings the guards. They're faster than you walk, and slower than you
  run.
- **Three hits kill.** Food mends one. Barrels sometimes have some, if you've found something to open them with.

## How it works

It's written in 6502 assembly for an unexpanded Model B, with no sideways RAM, and updates 25 times a second.

- **Screen:** MODE 1's four colours, cut down to 256 x 192 so that it takes 12K. The instructions and title pages are teletext.
  That size also makes the game suitable for a port to most other machines of the time: it's exactly the ZX Spectrum's screen, for example.
- **Memory:** about 9.5K of code, 5K of graphics, music and text, and less than 2K for all 64 rooms. A few dozen bytes are left. Some of the code
  lives in corners of memory that the operating system and disc system can spare.
- **Rooms** are packed as bits and unpacked one at a time on the way in. Text is Huffman coded, and standing figures share any parts that are the same.
- **Music:** five original tunes, played on two channels from an interrupt. The others are kept for sound effects.
- **Editor:** graphics, rooms, patrols, colours and the game's tuning are all edited in one web page that runs straight from disk. It draws rooms just as
  the game does and points out mistakes, such as doors that lead nowhere.
- **Tests** run the real program on a simulated 6502. They compare every room with the editor pixel by pixel, and a bot escapes by each of the three
  ways as each prisoner, with the guards on duty.

| Folder | |
|---|---|
| `src/` | the game and its loader |
| `assets/` | graphics, rooms, music, text and the title picture |
| `editor/` | the editor |
| `tools/` | the build, and what makes the disc and tape |
| `tests/` | the simulator, the bot and the tests |

[PLAN.md](PLAN.md) has the design in detail. It gives away where everything is.

## Building it

You need:

- [Python](https://www.python.org/) 3.12 or later, with Pillow (`pip install pillow`)
- [Node.js](https://nodejs.org/) 22.7 or later
- the [ACME](https://sourceforge.net/projects/acme-crossass/) assembler
- [BeebEm](http://www.mkw.me.uk/beebem/), to run it

The scripts look for `C:\app\acme\acme.exe` and `C:\app\BeebEm\BeebEm.exe`. If yours are somewhere else, make a file called `setup-env.bat`
beside this one, which git ignores:

```bat
set ACME=C:\path\to\acme.exe
set BEEBEM=C:\path\to\BeebEm.exe
```

Then, on Windows:

- **`run-beeb.bat`** builds the game and starts it in BeebEm.
- **`run-editor.bat`** opens the editor. It asks for access to this folder, so use Chrome or Edge.

To build without running it, set `ACME` if you need to, and:

```
python tools/build.py
```

That makes `build/castle.ssd`, a disc that starts with Shift+Break, and `build/castle.uef`, a tape that loads with `CHAIN""` in about four and a half minutes.

To run the tests, which also need ACME and take a few minutes:

```
node --test tests/*.test.mjs
```
