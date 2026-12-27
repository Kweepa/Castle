import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../editor/js/rooms.js";

const json = (f) => JSON.parse(readFileSync(new URL("../assets/" + f, import.meta.url)));
const { sprites } = json("graphics.json"), doc = json("rooms.json");
const find = (n) => sprites.find((s) => s.name === n);
const texts = (rooms) => R.checkRooms(rooms, sprites, 4).map((p) => p.text);
const room = (o) => ({ name: "A", floor: 0, x: 0, y: 0, walls: true, objects: [], ...o });
const starts = Array(5).fill({ x: 5, y: 10 });
const door = (dir, x, y, state = "open") => ({ type: "door", dir, x, y, state });

test("rooms.json is usable and has no problems", () => {
  assert.deepEqual(R.badRooms(doc), []);
  assert.deepEqual(texts(doc.rooms), []);
});

test("walls block and open doors don't", () => {
  const { solid } = R.renderRoom(room({ objects: [{ type: "hwall", x: 1, y: 10, len: 30 }, door("front", 5, 10), door("front", 9, 10, "locked")] }), find);
  const at = (x, y) => solid[y * R.COLS + x];
  assert.deepEqual([at(0, 5), at(4, 10), at(4, 13), at(4, 14)], [1, 1, 1, 0]);
  assert.deepEqual([at(5, 10), at(6, 13), at(9, 10), at(10, 13)], [0, 0, 1, 1]);
});

test("a block has three rows of brick under it where it ends over floor", () => {
  const cell = (r, x, y) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => r.pixels.subarray(((y * 8 + k) * 256) + x * 8).slice(0, 8).join("")).join();
  const [cap, brick] = [R.CAP, R.BRICK].map((n) => find(n).rows.join()), floor = Array(8).fill("00000000").join();
  const column = (objects, x, from, n) => { const r = R.renderRoom(room({ objects }), find); return Array.from({ length: n }, (_, i) => ({ [cap]: "#", [brick]: "b", [floor]: "." })[cell(r, x, from + i)] + r.solid[(from + i) * 32 + x]).join(" "); };
  const post = { type: "vwall", x: 9, y: 6, len: 3 };
  assert.equal(column([post], 9, 5, 8), ".0 #1 #1 #1 b1 b1 b1 .0");
  assert.equal(column([post, { type: "hwall", x: 5, y: 9, len: 9 }], 9, 5, 9), ".0 #1 #1 #1 #1 b1 b1 b1 .0"); // on a wall across
  assert.equal(column([post, { type: "vwall", x: 9, y: 9, len: 2 }], 9, 5, 10), ".0 #1 #1 #1 #1 #1 b1 b1 b1 .0"); // it goes on
  assert.equal(column([{ ...post, y: 18, len: 4 }], 9, 17, 6), ".0 #1 #1 #1 #1 #1"); // to the bottom
  const ragged = texts([room({ objects: [{ ...post, w: 3 }, { type: "hwall", x: 11, y: 9, len: 5 }] })]).filter((t) => /over floor/.test(t));
  assert.equal(ragged.length, 1);
});

test("a doorway in a side wall is as high as its door", () => {
  const art = find("door_side_closed"), { pixels, solid } = R.renderRoom(room({ objects: [door("side", 31, 10), door("side", 0, 10, "closed")] }), find);
  assert.equal(R.doorCells(door("side", 31, 10)).h * 8, art.h);
  assert.deepEqual([9, 10, 11, 12, 13].map((y) => solid[y * R.COLS + 31]), [1, 0, 0, 0, 1]);
  assert.deepEqual([9, 10, 11, 12, 13].map((y) => solid[y * R.COLS]), [1, 1, 1, 1, 1]);
  art.rows.forEach((row, j) => assert.equal([...pixels.slice((80 + j) * R.W, (80 + j) * R.W + art.w)].join(""), [...row].join(""), `row ${j}`));
});

test("rooms encode to the bytes the engine reads", () => {
  const r = room({ objects: [{ type: "guard", kind: "officer", x: 3, y: 9, path: [[7, 9]] }, { type: "thing", sprite: "bed", x: 2, y: 5, dy: 3 },
    { type: "thing", sprite: "chest_closed", x: 9, y: 5, dy: 0, holds: "item_key" }, { type: "thing", sprite: "chest_open", x: 9, y: 8, dy: 0 },
    door("side", 31, 18, "closed"), { type: "vwall", x: 4, y: 4, len: 6 }, { type: "vwall", x: 8, y: 4, len: 3, w: 7 }, { type: "hwall", x: 1, y: 12, len: 30 }] });
  assert.deepEqual(R.encodeRoom(r, () => 42),
    [0x80, 0x21, 0x60, 30, 0x44, 0x20, 6, 1, 0x48, 0x20, 3, 7, 0x7f, 0x93, 0x82, 0x2b, 42, 0x89, 0x28, 42, 42, 0x89, 0x40, 42, 0xff, 0xa3, 0x49, 1, 7, 9, 0]);
});

test("rooms are packed, with a limit, and things to take need places of their own", () => {
  assert.deepEqual(R.packRoom(room({}), sprites), [1, 0x80]);
  const total = doc.rooms.reduce((n, r) => n + R.roomCost(r, sprites), 0), plain = doc.rooms.reduce((n, r) => n + R.encodeRoom(r, () => 0).length, 0);
  assert.ok(total < plain * 0.75, `${total} of ${plain}`);
  const wall = { type: "vwall", x: 9, y: 9, len: 2 }, key = { type: "thing", sprite: "item_key", x: 5, y: 12, dy: 0 };
  assert.match(texts([room({ starts, objects: Array(40).fill(wall) })])[0], /Too much in one room/);
  assert.match(texts([room({ starts, objects: [key, { ...key, sprite: "item_food" }] })])[0], /same place/);
});

test("mismatched doors are reported", () => {
  const a = room({ starts, objects: [door("side", 31, 10)] }), b = room({ name: "B", x: 1 });
  assert.match(texts([a])[0], /leads nowhere/);
  assert.match(texts([a, b])[0], /no matching door in B/);
  b.objects.push(door("side", 0, 11));
  assert.equal(texts([a, b]).length, 2);
  b.objects = [R.mirrored(a.objects[0])];
  assert.deepEqual(texts([a, b]), []);
  b.objects[0].state = "locked";
  assert.equal(texts([a, b]).length, 2);
});

test("a door between two rooms is stored once", () => {
  const east = door("side", 31, 10, "closed"), a = room({ objects: [east] }), b = room({ x: 1, objects: [R.mirrored(east)] });
  assert.deepEqual([R.changes(a), R.changes(b)], [1, 0]);
  assert.deepEqual(R.packRoom(b, sprites), R.packRoom(room({}), sprites));
  assert.ok(R.packRoom(a, sprites).length > R.packRoom(b, sprites).length);
  const many = room({ x: 1, objects: [1, 5, 9, 13, 17].flatMap((y) => [door("side", 0, y)]).concat([5, 9].map((x) => door("front", x, 0))) });
  assert.match(texts([many]).join(), /More than 6 doors in the west and north/);
});

test("other mistakes are reported", () => {
  const stairs = { type: "thing", sprite: "stairs_up", x: 5, y: 9, dy: 0 };
  assert.match(texts([room({})])[0], /prisoners start/);
  assert.match(texts([room({ starts, objects: [door("front", 8, 14)] })])[0], /isn't set in a wall/);
  assert.match(texts([room({ starts, objects: [stairs] })])[0], /lead nowhere/);
  assert.match(texts([room({ starts, floor: 3, objects: [stairs] })])[0], /no floor above/);
  assert.match(texts([room({ starts: Array(5).fill({ x: 0, y: 9 }) })])[0], /inside something solid/);
  const g = (path) => [{ type: "guard", kind: "guard", x: 5, y: 9, path }, { type: "vwall", x: 10, y: 4, len: 18 }];
  assert.match(texts([room({ starts, objects: g([[7, 11]]) })])[0], /cuts a corner/);
  assert.match(texts([room({ starts, objects: g([[15, 9]]) })])[0], /blocked/);
});

test("a guard can't start where something will be opened or taken", () => {
  const on = (o) => texts([room({ starts, objects: [{ type: "guard", kind: "guard", x: 5, y: 14, path: [[9, 14]] }, { x: 5, y: 14, ...o }] })]).join();
  for (const sprite of R.ITEMS) {
    assert.match(on({ type: "thing", sprite, dy: 3 }), /starts on top of/);
    assert.equal(on({ type: "thing", sprite, dy: 0, x: 6 }), "", "but he can walk over it");
  }
  for (const sprite of ["chest_closed", "barrel"]) assert.match(on({ type: "thing", sprite, dy: 0 }), /inside something solid/);
  for (const dir of ["front", "side"]) for (const state of ["closed", "locked", "strong"]) assert.match(on({ type: "door", dir, state }), /inside something solid/);
});

test("the castle must have the parts the glider needs", () => {
  const part = { type: "thing", sprite: "item_glider", x: 5, y: 14, dy: 0 }, r = room({ starts, objects: [part, { type: "thing", sprite: "chest_closed", x: 9, y: 14, dy: 0, holds: "item_glider" }] });
  const says = (n) => R.checkRooms([r], sprites, 4, n).map((p) => p.text);
  assert.deepEqual(says(2), []);
  assert.match(says(3)[0], /needs 3 parts and the castle has 2/);
  assert.deepEqual(R.checkRooms(doc.rooms, sprites, 4, R.tuned(doc, "parts")), []);
});

test("chests, starts and older files", () => {
  const chest = (holds) => ({ type: "thing", sprite: "chest_closed", x: 5, y: 14, dy: 0, holds });
  assert.deepEqual(texts([room({ starts, objects: [chest("item_key")] })]), []);
  assert.match(texts([room({ starts, objects: [chest("bed")] })])[0], /can't hold bed/);
  assert.match(texts([room({ starts: starts.slice(1) })])[0], /there are 4/);
  assert.deepEqual(R.upgrade({ rooms: [{ start: { x: 1, y: 2 } }] }), { rooms: [{ starts: [{ x: 1, y: 2 }] }] });
});

test("stairs must line up and have room for the stairwell", () => {
  const up = { type: "thing", sprite: "stairs_up", x: 5, y: 9, dy: 0 }, down = { ...up, sprite: "stairs_down", y: 7 };
  const two = (a, b) => texts([room({ starts, objects: a }), room({ name: "B", floor: 1, objects: b })]);
  assert.deepEqual(R.otherEnd(up), down);
  assert.deepEqual(R.otherEnd(down), up);
  assert.deepEqual(two([up], [down]), []);
  assert.match(two([up], [])[0], /no stairs_down/);
  assert.match(two([up], [{ ...down, x: 6 }])[0], /aren't right above/);
  assert.match(two([{ ...up, y: 1 }], [{ ...down, y: 0 }]).join(), /room for the stairwell/);
  assert.match(two([up, { type: "hwall", x: 4, y: 12, len: 4 }], [down])[0], /blocks the foot/);
  assert.match(two([up], [down, { type: "guard", kind: "guard", x: 2, y: 8, path: [[12, 8]] }])[0], /crosses the stairs/);
});
