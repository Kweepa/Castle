// Every room of the castle, played at random.
import test from "node:test";
import assert from "node:assert/strict";
import { FRAME } from "./beeb.mjs";
import * as P from "./play.mjs";
const { visit, checkBackground, game, roomName, GUN, SHOTS } = P;

const first = game("robot");
const start = (n) => {
  const b = first.copy();
  b.set("who", n);
  b.update();
  return b;
};
const arm = (b) => { b.set("kit", 1, GUN); b.set("kit", 9, SHOTS); };

test("a robot plays at random: nothing is left on the screen, and it keeps up 25 updates a second", () => {
  let seed = 3, slow = 0, updates = 0, most = 0;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  const been = new Set(), states = new Set(), late = {};
  for (let life = 0; life < P.rooms.length; life++) {
    const b = start(rnd(5)), r = P.rooms[life % P.rooms.length];
    const stairs = r.objects.filter(P.R.isStairs).map((o) => ({ ...o, ...P.R.cellsOf(o, P.find) }));
    let x, y;
    do { x = 1 + rnd(30); y = 4 + rnd(17); } while (P.R.renderRoom(r, P.find).solid[y * 32 + x] || stairs.some((s) => Math.abs(x - s.x) < 3 && y >= s.y - 1 && y <= s.y + s.h));
    visit(b, r.name, x, y, true);
    if (rnd(2)) arm(b);
    if (rnd(3) === 0) b.set("uniform", 1);
    if (rnd(3) === 0) b.set("dark", 1, r.floor);
    b.update();
    been.add(roomName(b));
    checkBackground(b, `on the way in, life ${life}`); // he may be off again at once
    for (let i = 0; i < 35; i++) {
      const keys = ["X", "Z", "K", "O", "SHIFT", "P"].filter(() => rnd(3) === 0);
      for (let n = 1 + rnd(16); n--;) {
        const t = b.cpu.cycles;
        b.held = new Set(keys);
        b.cpu.step();
        b.to("read_keys");
        const took = b.cpu.cycles - t;
        updates++;
        if (took > 2.5 * FRAME && took < 6 * FRAME) { slow++; late[roomName(b)] = (late[roomName(b)] ?? 0) + 1; }
        most = Math.max(most, b.get("s_kind", 1) && b.get("s_kind", 2) && b.get("s_kind", 3) ? 4 : 0);
        for (let s = 1; s < 4; s++) if (b.get("s_kind", s)) states.add(b.get("g_state", s));
      }
      if (b.get("s_kind") === 1 && b.text(5, 4).text !== "Thief") { been.add(roomName(b)); checkBackground(b, `in life ${life}, turn ${i}`); }
    }
  }
  console.log(`robot: ${updates} updates in ${been.size} rooms, ${states.size} of 7 guard states, ${slow} updates late`, late);
  assert.equal(been.size, P.rooms.length);
  assert.ok(slow < updates / 50, `${slow} of ${updates} late`);
});
