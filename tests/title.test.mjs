// The loader and its picture, the disc and the tape, and the numbers set under Gameplay in the editor.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Cpu, ROOT } from "./beeb.mjs";
import * as R from "../editor/js/rooms.js";

const OUT = "build/test/title";
const python = (code) => execFileSync("python", ["-c", `import sys; sys.path.insert(0, "tools"); from pathlib import Path\n${code}`], { cwd: ROOT, maxBuffer: 1 << 24 });
execFileSync("python", ["tools/build.py", "--out", OUT], { cwd: ROOT });
const symbols = (f) => Object.fromEntries([...readFileSync(`${ROOT}${OUT}/${f}.sym`, "utf8").matchAll(/^\s*(\w+)\s*=\s*\$([0-9a-f]+)/gm)].map(([, k, v]) => [k, parseInt(v, 16)]));
const title = readFileSync(`${ROOT}${OUT}/title.bin`), code = readFileSync(`${ROOT}${OUT}/castle.bin`), sym = symbols("title"), game = symbols("castle");

test("the title shows its picture, loads the game under it, waits for P and starts it", () => {
  const picture = python('from title import picture; sys.stdout.buffer.write(picture(Path("assets/title.png"))[0])');
  const mem = new Uint8Array(0x10000).fill(0xa5), c = new Cpu(mem), wrote = [], commands = [];
  const intact = (when) => assert.ok(Buffer.from(mem.subarray(sym.PICTURE, sym.PICTURE + picture.length)).equals(picture), when);
  mem.set(title, 0x1900);
  Object.assign(c, { pc: sym.start, sp: 0xf0 });
  let loaded = 0, asked = 0, mode = 0, presses = 0, was = false;
  const words = (at) => { let s = ""; while (mem[at] !== 13) s += String.fromCharCode(mem[at++]); return s; };
  const os = {
    0xffee: () => {
      if (wrote.at(-1) === 22 && [1, 7].includes(c.a)) {
        if (c.a === 7) { intact("until it's replaced"); assert.deepEqual([loaded, presses], [1, 1]); }
        mode = c.a;
        mem.fill(0, mode === 7 ? 0x7c00 : 0x3000, 0x8000);
      }
      wrote.push(c.a);
    },
    0xfff7: () => commands.push(words(c.x + 256 * c.y)),
    0xffdd: () => { // as the tape does it, which leaves the block alone
      const at = c.x + 256 * c.y;
      assert.equal(c.a, 0xff);
      assert.equal(words(mem[at] + 256 * mem[at + 1]), "GAME");
      assert.notEqual(mem[at + 6], 0, "it loads where it was saved from");
      intact("before loading");
      mem.fill(0xee, 0xd00, 0x1900); // the disc system's
      mem.set(code, 0x1900);
      loaded++;
    },
    0xfff4: () => {
      if (c.a === 129) { const down = asked % 10 > 5 && asked % 10 < 9; asked++; if (was && !down) presses++; was = down; c.x = c.y = down ? 0xff : 0; } else assert.ok([15, 19].includes(c.a), `OSBYTE ${c.a}`);
    },
  };
  while (c.pc !== game.init) {
    if (c.pc >= 0xff00) {
      assert.ok(os[c.pc], `call to ${c.pc.toString(16)}`);
      os[c.pc]();
      c.pc = ((c.pull() | (c.pull() << 8)) + 1) & 0xffff;
    } else c.step();
    assert.ok(c.cycles < 20e6, `stuck near ${c.pc.toString(16)}`);
  }
  assert.deepEqual([mode, presses], [7, 2], "it waits for P, shows the instructions, and waits for it again");
  const screen = Array.from({ length: 25 }, (_, y) => [...mem.subarray(0x7c00 + y * 40, 0x7c28 + y * 40)]);
  assert.deepEqual(screen.flat(), R.guidePage(JSON.parse(readFileSync(`${ROOT}assets/rooms.json`)).guide ?? R.GUIDE, "Press P"));
  assert.match(String.fromCharCode(...screen[23]), /^ +\x86Press P +$/);
  assert.equal(loaded, 1);
  assert.deepEqual(commands, ["OPT 1,0"]);
  const said = String.fromCharCode(...wrote);
  assert.ok(said.indexOf("Loading") > 0 && said.indexOf("Press P") > said.indexOf("Loading"));
  assert.ok(Buffer.from(mem.subarray(0x1900, 0x1900 + code.length)).equals(code));
});

test("the disc and the tape hold the same game, and the tape's blocks are sound", () => {
  const files = JSON.parse(python(`import json
from mkssd import read_ssd
from mkuef import read_uef
show = lambda fs: {f.name.split(".")[-1]: [f.load & 0xffff, f.exec_ & 0xffff, f.data.hex()] for f in fs}
print(json.dumps([show(read_ssd("${OUT}/castle.ssd")), show(read_uef("${OUT}/castle.uef"))]))`));
  for (const [n, set] of files.entries()) {
    assert.deepEqual(set.TITLE, [0x1900, sym.start, title.toString("hex")], n ? "tape" : "disc");
    assert.deepEqual(set.GAME, [0x1900, game.init, code.toString("hex")], n ? "tape" : "disc");
  }
  assert.equal(Buffer.from(files[0]["!BOOT"][2], "hex").toString(), "*RUN TITLE\r");
  assert.deepEqual(Object.keys(files[1]), ["BOLT", "TITLE", "GAME"]); // CHAIN"" gets the first
});

test("the picture packs and unpacks, whatever is in it", () => {
  python(`import random
from title import pack, unpack
r = random.Random(1)
for n in (1, 2, 3, 127, 128, 129, 400):
    for d in (bytes(n), bytes(r.randrange(256) for _ in range(n)), bytes(r.randrange(2) for _ in range(n)), bytes(range(7)) * n):
        assert unpack(pack(d)) == d, (n, d[:9])`);
});

test("instructions that teletext can't show, or that don't fit, are refused", () => {
  assert.deepEqual(R.badGuide(R.GUIDE), []);
  const doc = JSON.parse(readFileSync(`${ROOT}assets/rooms.json`)), full = Array(R.GUIDE_LINES).fill("x".repeat(R.GUIDE_WIDTH));
  assert.deepEqual(R.badRooms({ ...doc, guide: ["x".repeat(R.GUIDE_TITLE), ...full] }), []);
  assert.equal(R.guidePage(["x".repeat(R.GUIDE_TITLE), ...full], "Press P").length, 1000);
  for (const guide of [[], [""], ["a|b"], ["T", ...full, ""], ["T", "x".repeat(40)], ["T", "a # b"], ["T", "caf\u00e9"], ["T", "a_b"], ["T", 3], "T", ["x".repeat(33)]])
    assert.equal(R.badRooms({ ...doc, guide }).length, 1, JSON.stringify(guide));
  const [key] = [R.guidePage(["T", "P |fire |O |up"], "Press P").slice(160, 200)];
  assert.deepEqual(key.filter((c) => c > 127), [131, 135, 131, 135], "yellow, white, yellow, white");
});

test("the numbers under Gameplay reach the game, and silly ones are refused", () => {
  const doc = JSON.parse(readFileSync(`${ROOT}assets/rooms.json`));
  for (const [name, v] of R.tuningConstants(doc)) assert.equal(game[name], v, name);
  const usual = Object.fromEntries(R.tuningConstants({}));
  assert.deepEqual([usual.PICK_TIME, usual.REACT_TIME, usual.REST_TIME, usual.DIG_TIME, usual.COSH, usual.GOOD_COSH, usual.CHASE_TIME, usual.BULLET, usual.PARTS_NEEDED], [75, 12, 35, 90, 20, 30, 100, 6, 3]);
  for (const [key, , , , least, most] of R.TUNING) {
    for (const v of [least, most]) {
      assert.deepEqual(R.badRooms({ ...doc, tuning: { [key]: v } }), []);
      for (const [name, n] of R.tuningConstants({ tuning: { [key]: v } })) assert.ok(n >= (v ? 1 : 0) && n <= 254, name);
    }
    for (const v of [least - 1, most + 1, "3", null]) assert.equal(R.badRooms({ ...doc, tuning: { [key]: v } }).length, v === null ? 0 : 1, `${key} ${v}`);
  }
});
