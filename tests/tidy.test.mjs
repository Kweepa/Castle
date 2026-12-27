// The room editor joins walls and clears away what can't be seen, and the room still looks the same, but that blocks go on to the top of the walls they meet.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../editor/js/rooms.js";
import { tidyRoom, wallMap } from "../editor/js/tidy.js";

const json = (f) => JSON.parse(readFileSync(new URL("../assets/" + f, import.meta.url)));
const { sprites } = json("graphics.json"), doc = json("rooms.json");
const find = (n) => sprites.find((s) => s.name === n);
const block = (x, y, w, len) => ({ type: "vwall", x, y, len, w }), across = (x, y, len) => ({ type: "hwall", x, y, len });
const tidied = (objects, walls = true, raises = false) => {
  const r = { name: "A", floor: 0, x: 0, y: 0, walls, objects: structuredClone(objects) }, before = R.renderRoom(r, find);
  tidyRoom(r);
  const after = R.renderRoom(r, find);
  if (before.ragged.length) return Object.assign(r.objects, { ragged: true }); // it can't be drawn well anyway
  assert.equal(after.ragged.length, 0);
  assert.deepEqual(after.solid, before.solid);
  if (!raises) { assert.deepEqual(after.pixels, before.pixels); return r.objects; }
  const cell = (p, i) => Array.from({ length: 8 }, (_, k) => p.subarray(((i >> 5) * 8 + k) * 256 + (i & 31) * 8).slice(0, 8).join("")).join();
  for (let i = 0; i < 32 * 23; i++) {
    const was = cell(before.pixels, i), is = cell(after.pixels, i);
    if (was !== is) assert.deepEqual([was, is, cell(after.pixels, i - 32)], [BRICK, CAP, CAP], "only from face to top, and all the way up");
  }
  const faces = wallMap(r, r.objects.filter((q) => q.type === "hwall"), []);
  for (const o of r.objects.filter((q) => q.type === "vwall" && q.y && q.w === 1)) assert.notEqual(faces[(o.y - 1) * 32 + o.x], 2, "stops short of a wall across");
  return r.objects;
};
const [CAP, BRICK] = [R.CAP, R.BRICK].map((n) => find(n).rows.join());
const key = (o) => JSON.stringify([o.type, o.x, o.y, o.len, o.w]);
const same = (a, b) => assert.deepEqual(a.map(key).sort(), b.map(key).sort());

test("blocks join into as few as will do", () => {
  same(tidied([block(5, 5, 1, 6), block(6, 5, 1, 6), block(7, 5, 1, 6)]), [block(5, 5, 3, 6)]);
  same(tidied([block(5, 5, 4, 4), block(7, 5, 6, 4)]), [block(5, 5, 8, 4)]);
  same(tidied([block(5, 5, 6, 6), block(6, 7, 2, 2)]), [block(5, 5, 6, 6)]);
  same(tidied([block(5, 5, 2, 10), block(5, 13, 8, 2)]), [block(5, 5, 2, 10), block(7, 13, 6, 2)]); // the corner only once
  same(tidied([block(10, 5, 1, 9), block(6, 9, 9, 1)]), [block(10, 5, 1, 9), block(6, 9, 9, 1)]); // a cross is still two
});

test("walls across join, and lose what's hidden", () => {
  same(tidied([across(4, 9, 6), across(10, 9, 5)]), [across(4, 9, 11)]);
  same(tidied([across(4, 9, 6), across(6, 9, 2)]), [across(4, 9, 6)]);
  same(tidied([across(0, 9, 8)]), [across(1, 9, 7)]); // under the outer wall
  same(tidied([across(5, 9, 4), block(4, 8, 8, 6)]), [block(4, 8, 8, 6)]);
  same(tidied([block(0, 4, 1, 8), block(12, 22, 3, 1)]), []);
  same(tidied([across(4, 9, 6), across(4, 11, 6)]), [across(4, 9, 6), across(4, 11, 6)]); // one in front of the other
});

test("uprights go on to the top of the wall above, in as many pieces", () => {
  same(tidied([block(6, 4, 1, 7), across(1, 11, 30)], true, true), [block(6, 1, 1, 10), across(1, 11, 30)]); // as in the cells
  same(tidied([block(6, 13, 1, 5), across(3, 9, 8)], true, true), [block(6, 10, 1, 8), across(3, 9, 8)]);
  same(tidied([block(6, 11, 2, 5), across(3, 9, 8)], true, true), [block(6, 10, 2, 6), across(3, 9, 8)]);
  same(tidied([across(3, 9, 3), block(6, 13, 1, 5), across(6, 9, 5)], true, true), [block(6, 10, 1, 8), across(3, 9, 8)]); // one wall behind it
  same(tidied([block(6, 14, 1, 5), across(3, 9, 8)]), [block(6, 14, 1, 5), across(3, 9, 8)]); // it doesn't reach
  same(tidied([block(10, 13, 2, 5), across(3, 9, 8)]), [block(10, 13, 2, 5), across(3, 9, 8)]); // nor does half of it
  same(tidied([block(10, 13, 2, 5), across(3, 9, 8), across(11, 10, 8)]), [block(10, 13, 2, 5), across(3, 9, 8), across(11, 10, 8)]); // two heights
});

test("blocks with a foot each aren't joined into one that ends half over floor", () => {
  const list = [block(10, 6, 1, 9), block(6, 9, 4, 1), block(11, 9, 4, 1)];
  same(tidied(list), list);
});

test("second copies go, and of two doors in a place the newer stays", () => {
  const bed = { type: "thing", sprite: "bed", x: 4, y: 6, dy: 0 }, door = (state) => ({ type: "door", dir: "side", x: 31, y: 9, state });
  assert.deepEqual(tidied([bed, { ...bed }, { ...bed, x: 5 }]), [bed, { ...bed, x: 5 }]);
  const r = { walls: true, objects: [door("open"), door("locked")] };
  tidyRoom(r);
  assert.deepEqual(r.objects, [door("locked")]);
});

test("500 random rooms look the same but for that, take no more pieces, and need tidying only once", () => {
  let seed = 11;
  const rnd = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  let even = 0;
  for (let i = 0; i < 500; i++) {
    const list = Array.from({ length: 1 + rnd(9) }, () => {
      const x = rnd(32), y = rnd(23);
      return rnd(3) ? block(x, y, 1 + rnd(Math.min(9, 32 - x)), 1 + rnd(Math.min(9, 23 - y))) : across(x, y, 1 + rnd(32 - x));
    });
    const sides = !!rnd(2), out = tidied(list, sides, true);
    if (!out.ragged) even++;
    assert.ok(out.length <= list.length, `${out.length} from ${JSON.stringify(list)}`);
    assert.deepEqual([...tidied(out, sides)], [...out]);
  }
  assert.ok(even > 100, `only ${even}`);
});

test("the castle's rooms are already tidy", () => {
  for (const r of doc.rooms) {
    const t = structuredClone(r);
    tidyRoom(t);
    assert.deepEqual(t, r, r.name);
  }
});
