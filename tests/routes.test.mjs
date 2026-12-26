// Every way out takes in every floor, and none is much quicker than another.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { allRoutes } from "../tools/routes.mjs";
import { checkWays } from "../tools/ways.mjs";
import { ROOT } from "./beeb.mjs";
import * as R from "../editor/js/rooms.js";

const read = (n) => JSON.parse(readFileSync(`${ROOT}assets/${n}.json`)), doc = read("rooms"), { sprites } = read("graphics");

test("each prisoner's quickest way out takes in all four floors, by any way, and the slowest is no more than half as long again", () => {
  const routes = allRoutes(doc, sprites);
  assert.equal(routes.length, 30);
  for (const shortcuts of [true, false]) {
    const some = routes.filter((r) => r.shortcuts === shortcuts), times = some.map((r) => r.time);
    for (const r of some) assert.deepEqual(r.floors, [0, 1, 2, 3], `${r.way}, prisoner ${r.who}`);
    assert.ok(Math.max(...times) <= 1.5 * Math.min(...times), `${some.map((r) => `${r.who} ${r.way} ${Math.round(r.time)}`)}`);
  }
});

test("bolts: one room's, in its side walls, with no other locks next door", () => {
  const faults = (fn) => { const d = structuredClone(doc.rooms), of = (n) => d.find((r) => r.name === n); fn(of); return R.checkRooms(d, sprites, 4, 3).map((f) => f.text); };
  assert.deepEqual(faults(() => {}), []);
  assert.deepEqual(faults((of) => { of("Launch platform").bolted = true; }), ["Bolts have to be on doors in the west or east wall", "Only one room can have bolts"].reverse());
  const lock = { type: "door", dir: "side", state: "locked", x: 20, y: 18 };
  assert.ok(faults((of) => of("Commandant").objects.push(lock)).includes("Bolts have to be on doors in the west or east wall"));
  for (const n of ["Gallery", "Ante-room"]) assert.ok(faults((of) => of(n).objects.push(lock)).includes("No other door can be locked here, next to Commandant's bolts"), n);
});

test("the build says so when a way out could miss a floor", () => {
  const moved = structuredClone(doc.rooms), of = (n) => moved.find((r) => r.name === n).objects;
  assert.deepEqual(checkWays(moved, sprites).problems, []);
  const at = of("South tower").findIndex((o) => o.sprite === "item_lamp");
  of("Garden").push({ ...of("South tower").splice(at, 1)[0], x: 28, y: 19 });
  const { problems } = checkWays(moved, sprites);
  assert.deepEqual(problems, ["Nobody has to go to floor 3 to get out by the tunnel", "Nobody has to go to floor 4 to get out by the tunnel"]);
});
