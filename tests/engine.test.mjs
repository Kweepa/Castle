// The Beeb draws every room as the editor does, and the prisoner walks between them.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import * as m from "../editor/js/model.js";
import * as R from "../editor/js/rooms.js";
import { Beeb, build, FRAME, ROOT } from "./beeb.mjs";
import { checkBackground, find, game, hold, roomName, rooms, sprites, spriteId, visit, wait } from "./play.mjs";

/** The doors a room shares with those to its west and north, in the order the game lists them. */
const shared = (list, r) => [["west", "east"], ["north", "south"]].flatMap(([e, back]) => (R.neighbour(list, r, e)?.objects ?? [])
  .filter((o) => o.type === "door" && R.edgeOf(o) === back).map(R.mirrored)).reverse();
const loaded = (list, r) => ({ ...r, objects: [...r.objects.filter((o) => !R.isShared(o)), ...shared(list, r)] });

function compare(b, list) {
  let slowest = 0;
  for (const r of list) {
    b.set("floor", r.floor); b.set("mx", r.x); b.set("my", r.y);
    b.set("changed_n", 0);
    slowest = Math.max(slowest, b.call("load_room") + b.call("draw_room"));
    const bytes = R.encodeRoom(loaded(list, r), spriteId);
    assert.deepEqual([...b.mem.subarray(b.sym.ROOM, b.sym.ROOM + bytes.length)], bytes, `${r.name}: unpacked`);
    const want = R.renderRoom(r, find), got = b.pixels();
    const i = got.findIndex((v, k) => v !== want.pixels[k]);
    assert.equal(i, -1, `${r.name}: pixel ${i & 255},${i >> 8} is ${got[i]} on the Beeb, ${want.pixels[i]} in the editor`);
    assert.deepEqual(b.solid(), [...want.solid], `${r.name}: what blocks`);
  }
  return slowest;
}
const fresh = (made) => { const b = new Beeb(made); b.boot(); return b; };

test("the castle's rooms match the editor", () => {
  const t = compare(fresh(build("rooms")), rooms);
  assert.ok(t < 10 * FRAME, `the slowest takes ${t / 2000} ms`);
});

test("72 random rooms match the editor", () => {
  let seed = 7;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const pick = (a) => a[rnd(a.length)];
  const tiles = R.placeable(sprites);
  let guards = 0;
  const object = (_, i) => {
    if (!i) guards = 0;
    const x = rnd(32), y = rnd(23), type = pick(["hwall", "vwall", "door", "door", "thing", "thing", "guard"]);
    if (type === "hwall") return { type, x, y, len: 1 + rnd(32 - x) };
    if (type === "vwall") return { type, x, y, len: 1 + rnd(23 - y), w: rnd(2) ? 1 : 1 + rnd(Math.min(8, 32 - x)) };
    if (type === "guard" && ++guards < 4) return { type, kind: pick(R.GUARDS), x, y, path: [[x, 9], [x, 3], [7, 3], [7, 12]].slice(0, rnd(5)) };
    if (type === "door") {
      const dir = pick(["front", "side"]);
      return { type, dir, state: pick(R.STATES), x: dir === "front" ? Math.min(x, 30) : x, y: dir === "front" ? y : Math.min(y, R.ROWS - 3) };
    }
    const s = pick(tiles);
    if (s.name === R.UP) return { type: "thing", sprite: s.name, x: 1 + (x % 29), y: 2 + (y % 17), dy: 0 };
    return { type: "thing", sprite: s.name, x: Math.min(x, 32 - Math.ceil(s.w / 8)), y: Math.min(y, 22 - Math.ceil(s.h / 8)), dy: rnd(8) };
  };
  const list = Array.from({ length: 72 }, (_, i) => ({ name: `random ${i}`, floor: (i >> 4) & 3, x: i & 3, y: (i >> 2) & 3, walls: rnd(10) < 7,
    objects: Array.from({ length: 4 + rnd(18) }, object) }));
  mkdirSync(`${ROOT}build/test/random`, { recursive: true });
  for (let half = 0; half < 9; half++) { // a few at a time, to fit in memory
    let part = list.slice(half * 8, half * 8 + 8);
    part = part.map((r) => loaded(part, r)); // doors on the west and north sides come from the rooms there
    part[0].starts = [{ x: 5, y: 5 }];
    writeFileSync(`${ROOT}build/test/random/rooms.json`, JSON.stringify({ rooms: part }));
    compare(fresh(build("random", "build/test/random/rooms.json", false)), part);
  }
});

test("figures come out of their shared strips whole", () => {
  const b = fresh(build("figures")), figures = R.numbered(sprites).filter(m.isFigure);
  assert.ok(figures.length > 25 && m.kindCost(sprites, "sprite") < sprites.filter((s) => s.kind === "sprite" && s.inGame).reduce((n, s) => n + m.byteCost(s), 0));
  for (const s of figures) {
    b.call("use_sprite", { x: spriteId(s.name) });
    const at = b.get("src") + 256 * b.get("src", 1);
    assert.deepEqual([...b.mem.subarray(at, at + 48)], s.rows.flatMap((r) => [m.encodeByte(r.slice(0, 4)), m.encodeByte(r.slice(4))]), s.name);
  }
});

test("the title screen: the name, whose it is, and P goes on, one screen a press", () => {
  const b = new Beeb(build("title7"));
  b.cpu.pc = b.sym.init;
  b.to("no_beep");
  assert.equal(b.get("tele"), 7);
  const rows = Array.from({ length: 25 }, (_, i) => b.text7(i));
  assert.deepEqual(rows.map((r, i) => [i, r.text]).filter(([, t]) => t), [[8, "OPERATION BOLT"], [9, "OPERATION BOLT"], [12, "by Steve McCrea 2026"], [20, "Press P"]]);
  assert.deepEqual([rows[8].codes, rows[9].codes], [[129, 157, 131, 141], [129, 157, 131, 141]], "twice as high, and yellow on red");
  for (const r of rows) if (r.text) assert.ok(Math.abs(r.column * 2 + r.text.length - 40) <= 1, `${r.text} is in the middle`);
  const held = (...keys) => { b.held = new Set(keys); for (let i = 0; i < 50; i++) { b.cpu.step(); b.to("no_beep"); } return b.text7(8).text || b.text7(1).text; };
  assert.equal(held("P"), "OPERATION BOLT", "P was down before it came up");
  assert.equal(held("K"), "OPERATION BOLT");
  held("P");
  const chosen = () => { assert.equal(b.get("tele"), 7); assert.equal(b.text7(1).text, "Who's up?"); };
  chosen();
  held("P");
  chosen();
  held();
  chosen();
  b.held = new Set(["P"]);
  b.to("main");
});

test("the selection screen: names and talents, one move a press, and it wraps", () => {
  const b = fresh(build("choose")), names = ["Thief", "Actor", "Miner", "Pilot", "Mouse"];
  const said = JSON.parse(readFileSync(ROOT + "assets/rooms.json")).talents;
  assert.equal(said.length, 5);
  const check = (who) => {
    assert.equal(b.get("who"), who);
    names.forEach((n, i) => {
      const t = b.text7(5 + i * 4);
      for (const r of [b.text7(3 + i * 4), b.text7(4 + i * 4)]) {
        assert.deepEqual([r.text, r.codes, r.column], [`The ${n}`, i === who ? [132, 157, 131, 141] : [135, 141], 4]); // 141: twice as high
      }
      assert.deepEqual([t.text, t.codes, t.column], [said[i], [134], 4]);
    });
    assert.deepEqual([1, 2, 6, 10, 14, 18, 22, 23].map((i) => b.text7(i).text), ["Who's up?", "", "", "", "", "", "", "O K choose   P start"]);
    assert.deepEqual([b.text7(1).codes, b.text7(23).codes], [[131], [131]]);
  };
  b.update();
  b.update();
  let who = 0;
  check(0);
  for (const k of [..."KKKKKKOOOOOOOO"]) {
    for (let i = 0; i < 12; i++) b.update(k);
    who = (who + (k === "K" ? 1 : 4)) % 5;
    check(who);
    b.update();
  }
  b.begin(3);
  assert.equal(b.get("tele"), 255, "back in MODE 1");
  assert.deepEqual([b.text(23, 16).text, roomName(b), b.get("px")], ["Cells", "Cells", 22 * 8]);
  checkBackground(b);
  for (let i = 0; i < 5; i++) b.update("ESCAPE");
  assert.equal(roomName(b), "Cells", "ESCAPE does nothing");
  checkBackground(b);
  b.cpu.sp = 0xff;
  b.cpu.pc = b.sym.new_castle;
  b.to("title");
  b.passTitle();
  assert.equal(b.get("who"), 0);
});

test("the prisoner walks every kind of way between rooms", () => {
  const b = game("walk");
  const poses = sprites.filter((s) => s.name.startsWith("prisoner_") && s.w === 8).flatMap((s) => [s.rows, s.rows.map((r) => [...r].reverse().join(""))]);
  const check = () => {
    const c = b.copy();
    c.call("lift");
    const bare = c.pixels(), got = b.pixels(), x = b.get("px"), y = b.get("py");
    assert.ok(poses.some((p) => {
      const want = bare.slice();
      p.forEach((r, j) => [...r].forEach((v, i) => { if (+v) want[(y + j) * 256 + x + i] = +v; }));
      return want.every((v, i) => v === got[i]);
    }), `${roomName(b)}: not the room plus the prisoner at ${x},${y}`);
    checkBackground(b);
  };
  const go = (keys, name) => { hold(b, keys, () => roomName(b) === name); check(); };
  visit(b, "Cells", 4, 10);
  check();
  hold(b, "K", () => b.get("py") === 152); // pushes the cell door open on the way
  check();
  go("X SHIFT", "Cell passage"); // from the south wall he must slide up into the side door
  assert.equal(b.get("px"), 0);
  go("Z", "Cells");
  assert.equal(b.get("px"), 248);
  go("X", "Cell passage");
  hold(b, "X", () => b.get("px") === 116);
  go("K", "Crypt");
  hold(b, "K", () => b.get("py") === 40);
  go("O", "Cell passage");
  visit(b, "Kennels", 10, 12);
  hold(b, "X", () => b.get("px") === 114); // 6 short of the stairs: he must slide across
  go("O", "Dog run");
  for (let i = 0; i < 90; i++) b.update("O"); // still holding O at the top must not lead back down
  assert.equal(roomName(b), "Dog run");
  b.update();
  hold(b, "K", () => b.get("floor") === 0);
  wait(b, 2);
  check();
});

test("stairs line up, and are only climbed from below", () => {
  const cells = R.COLS;
  for (const low of rooms) for (const up of low.objects.filter((o) => o.sprite === R.UP)) {
    const high = R.roomAt(rooms, low.floor + 1, low.x, low.y), b = game("stairs " + low.name);
    const solid = R.renderRoom(low, find).solid;
    for (let y = up.y - R.WELL; y < up.y + 3; y++) for (let x = up.x - 1; x < up.x + 3; x++) {
      if (y < up.y || x < up.x || x > up.x + 1) assert.ok(solid[y * cells + x], `${low.name}: a way in at ${x},${y}`);
    }
    visit(b, low.name, up.x, up.y + 3);
    b.set("px", up.x * 8 + 4);
    hold(b, "O", () => roomName(b) === high.name, 20);
    assert.deepEqual([b.get("px"), b.get("py")], [up.x * 8 + 4, R.feetToTop(up.y - R.UNDER - 1)], "beyond the top step");
    for (let i = 0; i < 40; i++) b.update("O");
    assert.equal(roomName(b), high.name);
    checkBackground(b);
    // down from above, and from each side
    for (const [dx, dy, key] of [[0.5, -1, "K"], [-1, 0, "X"], [2, 0, "Z"]]) {
      const x = up.x + dx, y = up.y - R.UNDER + dy;
      const free = R.renderRoom(high, find).solid;
      if ([0, 1].some((i) => free[y * cells + Math.floor(x) + i] && ![up.x, up.x + 1].includes(Math.floor(x) + i))) continue;
      visit(b, high.name, x, y);
      hold(b, key, () => roomName(b) === low.name, 40);
      assert.deepEqual([b.get("px"), b.get("py")], [up.x * 8 + 4, R.feetToTop(up.y + 3)], "at the foot");
      for (let i = 0; i < 5; i++) b.update(key);
      assert.equal(roomName(b), low.name);
    }
  }
});
