// The map on TAB.
import test from "node:test";
import assert from "node:assert/strict";
import * as P from "./play.mjs";
const { R, rooms, find, visit, post, hold, game, roomName, checkBackground } = P;

const first = game("map");
const room = (n) => rooms.find((r) => r.name === n);
const looks = (b, n) => { for (let i = 0; i < n; i++) { b.to("no_beep"); b.cpu.step(); } }; // at the keyboard, by the map
/** Press TAB and let it go, and give the map's pixels. */
function show(b) {
  b.held = new Set(["TAB"]);
  looks(b, 4);
  b.held = new Set();
  looks(b, 20); // it stays up
  return b.pixels(R.ROWS * 8);
}
/** Press TAB again to go on. */
function release(b) {
  b.held = new Set(["TAB"]);
  b.to("light_up");
  looks(b, 20); // and it doesn't come back while TAB is still down
  b.held = new Set();
  b.to("read_keys");
}

/** What it should be, by cell: "#" wall, " " nothing, "u", "d", "p" for stairs and the prisoner. */
function plan(floor, seen, here) {
  const g = Array(32 * R.ROWS).fill(" "), put = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) g[j * 32 + i] = c; };
  const at = (r) => [1 + 7 * r.x, 1 + 5 * r.y], known = rooms.filter((r) => r.floor === floor && seen.includes(r.name));
  for (const r of known) put(...at(r), 8, 6, "#");
  for (const r of known) { const [x, y] = at(r); put(x + 1, y + 1, 6, 4, " "); }
  for (const r of known) {
    const [x, y] = at(r);
    for (const o of r.objects) {
      const e = o.type === "door" && R.edgeOf(o);
      if (e === "west" || e === "east") put(x + (e === "east" ? 7 : 0), y + 2, 1, 2, " ");
      if (e === "north" || e === "south") put(x + 3, y + (e === "south" ? 5 : 0), 2, 1, " ");
      if (o.sprite === R.UP) put(x + 1, y + 1, 2, 3, "u");
      if (o.sprite === R.DOWN) put(x + 5, y + 1, 2, 2, "d");
    }
    if (r.name === here) put(x + 3, y + 1, 2, 3, "p");
  }
  return g;
}
/** Pixels of the locks in the doorways of rooms seen, in the middle to the pixel. opened: "room,edge" as the room to its west or north has it. */
function locks(floor, seen, opened = []) {
  const px = new Map(), s = find(R.LOCK);
  let n = 0;
  for (const r of rooms.filter((q) => q.floor === floor)) for (const o of r.objects) {
    const e = o.type === "door" && ["locked", "strong"].includes(o.state) && R.edgeOf(o);
    if (!["east", "south"].includes(e) || opened.includes(`${r.name},${e}`) || ![r, R.neighbour(rooms, r, e)].some((q) => seen.includes(q.name))) continue;
    const [x, y] = e === "east" ? [(8 + 7 * r.x) * 8 + 2, (3 + 5 * r.y) * 8 + 5] : [(4 + 7 * r.x) * 8 + 6, (6 + 5 * r.y) * 8 + 1];
    n++;
    s.rows.forEach((row, j) => [...row].forEach((v, i) => px.set((y + j) * 256 + x + i, +v)));
  }
  return Object.assign(px, { n });
}
function check(b, seen, when = "", opened = []) {
  const here = roomName(b), want = plan(room(here).floor, seen, here), p = show(b), art = { "#": find(R.CAP), u: find(R.UP), d: find(R.DOWN), p: find("prisoner_front") };
  const corner = {}, lock = locks(room(here).floor, seen, opened); // of each picture
  corner.locks = lock.n;
  want.forEach((c, i) => {
    const x = i % 32, y = i >> 5, s = art[c];
    let ox = x, oy = y;
    if (c !== "#" && c !== " ") { while (want[oy * 32 + ox - 1] === c) ox--; while (want[(oy - 1) * 32 + ox] === c) oy--; corner[c] = true; }
    for (let k = 0; k < 64; k++) {
      const px = (x - ox) * 8 + (k & 7), py = (y - oy) * 8 + (k >> 3), at = (y * 8 + (k >> 3)) * 256 + x * 8 + (k & 7), v = lock.get(at) ?? (s && py < s.h && px < s.w ? +s.rows[py][px] : 0);
      assert.equal(p[at], v, `${when} "${c}" at ${x},${y}`);
    }
  });
  return corner;
}
/** Somewhere with space to stand. */
function goTo(b, name, guards = false) {
  const s = R.renderRoom(room(name), find).solid, k = s.findIndex((_, i) => i >> 5 > 7 && i % 32 > 2 && i % 32 < 28 && [-1, 0, 1, 2].every((d) => !s[i + d] && !s[i - 32 + d]));
  visit(b, name, k % 32, k >> 5, guards);
}

test("it has the rooms he's been in and no others, on all four floors", () => {
  const b = first.copy(), seen = [roomName(b)];
  check(b, seen, "at the start");
  release(b);
  let n = 7;
  const order = [...rooms].sort(() => ((n = (n * 73 + 41) % 1009) & 1) - 0.5), pictures = {};
  for (const [i, r] of order.entries()) {
    goTo(b, r.name);
    if (!seen.includes(r.name)) seen.push(r.name);
    if (i % 5 && i < 60) continue;
    Object.assign(pictures, check(b, seen, `${i} rooms, in ${r.name}`));
    release(b);
  }
  for (let f = 0; f < 4; f++) { goTo(b, rooms.find((r) => r.floor === f).name); n = check(b, seen, `all of floor ${f}`).locks; assert.equal(n, [1, 2, 2, 2][f], "locks on each floor"); release(b); }
  assert.deepEqual(Object.keys(pictures).sort(), ["d", "locks", "p", "u"]);
});

test("walking into a room puts it on the map", () => {
  const b = first.copy();
  visit(b, "Cells", 28, 20);
  check(b, ["Cells"]);
  release(b);
  hold(b, "X", () => roomName(b) === "Cell passage", 80);
  check(b, ["Cells", "Cell passage"]);
});

test("everything stops for it, and then goes on as if it hadn't been there", () => {
  for (const dark of [0, 1]) for (const name of ["Barracks", "Guardroom", "Commandant", "Kennels", "Wine cellar"]) {
    const b = first.copy();
    goTo(b, name, true);
    b.set("dark", dark, room(name).floor);
    b.set("d_room", b.get("room") + 1); b.set("d_ox", 14); b.set("d_y", 144); // dropped kit
    b.set("g_stat", 8, 0); b.set("g_room", b.get("room"), 0); b.set("g_bx", 160, 0); b.set("g_by", 128, 0); // and a body
    b.set("uniform", 1);
    b.call("enter_room");
    b.cpu.sp = 0xff; b.cpu.pc = b.sym.main; b.to("read_keys");
    b.set("kit", 1, P.GUN); b.set("kit", 9, P.SHOTS);
    for (let i = 0; i < 4; i++) b.update("X", "P");
    b.update();
    b.update(); // a bullet or two on the way
    const other = b.copy();
    assert.notDeepEqual(show(b), other.pixels(R.ROWS * 8));
    release(b);
    other.to("map"); other.to("read_keys");
    const keep = ["s_x", "s_y", "s_kind", "s_face", "g_state", "g_time", "b_x", "b_y", "b_on", "it_x", "it_y", "it_spr"];
    const state = (q) => keep.map((k) => [0, 1, 2, 3].map((i) => q.get(k, i)));
    assert.deepEqual(state(b), state(other), name);
    assert.deepEqual(b.pixels(), other.pixels(), `${name}, back again`);
    assert.deepEqual(b.solid(), other.solid(), name);
    b.update(); other.update();
    assert.deepEqual(state(b), state(other), `${name}, going on`);
    assert.deepEqual(b.pixels(), other.pixels(), `${name}, going on`);
    checkBackground(b, name);
  }
});

test("a lock goes when its door is opened, from either side, and no other door's does", () => {
  const cases = [["Chapel vault", 29, 15, "X", "Chapel vault,east"], ["Old tunnel", 2, 15, "Z", "Chapel vault,east"], ["Chimneys", 17, 20, "K", "Chimneys,south"],
    ["Launch platform", 17, 3, "O", "Chimneys,south"], ["Commandant", 2, 11, "Z", "Gallery,east"], ["Commandant", 21, 8, "X", null], ["Cell passage", 26, 17, "O", null]];
  for (const [name, x, y, key, which] of cases) {
    const b = first.copy();
    visit(b, name, x, y);
    b.set("kit", 5, P.KEYS);
    const seen = ["Cells", name], there = check(b, seen, name).locks;
    release(b);
    const opened = () => Array.from({ length: 64 }, (_, i) => b.get("seen", i) & 127).join();
    const was = opened(), doors = b.get("changed_n");
    hold(b, key, () => b.get("changed_n") > doors, 60);
    if (!which) { assert.equal(opened(), was, `${name}: inside the room`); check(b, seen, name); continue; }
    assert.equal(check(b, seen, `${name}, opened`, [which]).locks, there - 1);
    release(b);
    b.cpu.sp = 0xff; b.cpu.pc = b.sym.new_castle; b.to("title");
    assert.equal(opened(), was, `${name}: locked again`);
  }
});

test("the next prisoner has the map, and a new game starts without one", () => {
  const b = first.copy(), known = () => Array.from({ length: 64 }, (_, i) => b.get("seen", i)).filter((v) => v & 128).length;
  const ways = Array.from({ length: 64 }, (_, i) => b.get("seen", i) & 127);
  for (const n of ["Crypt", "Garden", "Library"]) goTo(b, n);
  assert.equal(known(), 4);
  b.set("health", 1);
  b.cpu.sp = 0xff; b.cpu.pc = b.sym.died; b.to("choosing_who");
  assert.equal(known(), 4);
  b.cpu.sp = 0xff; b.cpu.pc = b.sym.new_castle; b.to("title");
  assert.equal(known(), 0);
  assert.deepEqual(Array.from({ length: 64 }, (_, i) => b.get("seen", i)), ways);
});
