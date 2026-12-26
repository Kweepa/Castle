// Walking into a room, by any way there is, doesn't put the prisoner straight in a guard's sights.
import test from "node:test";
import assert from "node:assert/strict";
import { R, game, rooms, roomName } from "./play.mjs";

const first = game("arrive");
/** Go into a room with every guard on duty, as the game would by a door or stairs. */
function enter(r, px, py, face = 0) {
  const b = first.copy();
  for (let s = 1; s < 4; s++) b.set("s_kind", 0, s);
  b.call("empty_room");
  for (const [k, v] of Object.entries({ floor: r.floor, mx: r.x, my: r.y, px, py, face, waiting: 0 })) b.set(k, v);
  const took = b.call("enter_room");
  b.cpu.sp = 0xff;
  b.cpu.pc = b.sym.main;
  b.to("read_keys");
  return Object.assign(b, { took });
}
/** Every cell of every way into a room: { way, px, py, face }. */
function waysIn(r) {
  const b = enter(r, 120, 80), s = b.solid(), out = [];
  const next = (dx, dy, df = 0) => rooms.find((q) => q.floor === r.floor + df && q.x === r.x + dx && q.y === r.y + dy);
  for (let y = 3; y < R.ROWS; y++) {
    if (next(-1, 0) && !s[y * 32]) out.push({ way: "west", px: 0, py: R.feetToTop(y) });
    if (next(1, 0) && !s[y * 32 + 31]) out.push({ way: "east", px: 248, py: R.feetToTop(y) });
  }
  for (let x = 0; x < 32; x++) {
    if (next(0, -1) && !s[x]) out.push({ way: "north", px: x * 8, py: 0 });
    if (next(0, 1) && !s[22 * 32 + x]) out.push({ way: "south", px: x * 8, py: (R.ROWS - 3) * 8 });
  }
  for (const [way, df, i, land, face] of [["stairs from below", -1, 0, -40, 1], ["stairs from above", 1, 1, 24, 0]]) {
    const q = next(0, 0, df), c = q && enter(q, 120, 80);
    if (c && c.get("stair_y", i) !== 0xff) out.push({ way, px: c.get("stair_x", i) + 4, py: (c.get("stair_y", i) + land) & 255, face });
  }
  return out;
}

test("no guard sees the prisoner for 2 seconds after he comes in, or starts close to him", () => {
  let ways = 0, slowest = 0;
  const seen = [];
  for (const r of rooms.filter((q) => q.objects.some((o) => o.type === "guard"))) {
    for (const w of waysIn(r)) {
      const b = enter(r, w.px, w.py, w.face), here = [1, 2, 3].filter((s) => b.get("s_kind", s));
      ways++;
      slowest = Math.max(slowest, b.took / 2e6);
      assert.equal(here.length, r.objects.filter((o) => o.type === "guard").length, r.name);
      const near = Math.min(...here.map((s) => Math.max(Math.abs(b.get("s_x", s) - w.px), Math.abs(b.get("s_y", s) - w.py))));
      let t = 0;
      while (t < 50 && roomName(b) === r.name && !here.some((s) => b.get("g_state", s))) { b.update(); t++; }
      if (t < 50 || near < 40) seen.push(`${r.name} from the ${w.way} at ${w.px},${w.py}: ${near} away, seen after ${t}`);
    }
  }
  console.log(`arrive: ${ways} places to come in at, ${seen.length} of them seen at; ${slowest.toFixed(2)} seconds to go in at the slowest`);
  assert.deepEqual(seen, []);
});

test("a guard set back along his patrol carries on round it", () => {
  const r = rooms.find((q) => q.name === "Courtyard"), corners = new Set(r.objects.filter((o) => o.type === "guard").flatMap((o) => [[o.x, o.y], ...o.path].map(([x, y]) => `${x * 8},${R.feetToTop(y)}`)));
  const b = enter(r, 0, R.feetToTop(12)), been = [new Set(), new Set(), new Set(), new Set()];
  for (let i = 0; i < 2200; i++) {
    b.set("dark", 1, b.get("floor")); // so that they take no notice
    b.set("dark_s", 40, b.get("floor"));
    b.update();
    for (let s = 1; s < 4; s++) if (b.get("s_kind", s)) {
      assert.equal(b.get("g_state", s), 0);
      const at = `${b.get("s_x", s)},${b.get("s_y", s)}`;
      if (corners.has(at)) been[s].add(at);
    }
  }
  assert.deepEqual(been.map((s) => s.size).sort(), [0, 0, 3, 4]);
});
