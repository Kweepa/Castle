// Helpers for tests that play the game.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as R from "../editor/js/rooms.js";
export { R };
import { Beeb, build, ROOT } from "./beeb.mjs";

const json = (f) => JSON.parse(readFileSync(ROOT + f));
export const { sprites, anims, palettes } = json("assets/graphics.json");
export const { rooms } = json("assets/rooms.json");
export const find = (n) => sprites.find((s) => s.name === n);
export const spriteId = (n) => R.numbered(sprites).findIndex((s) => s.name === n);
export const [PATROL, NOTICE, CHASE, SEARCH, RETURN, HELD, AIM] = [0, 1, 2, 3, 4, 5, 6];
export const [KEYS, PAPERS, GUN, SHOTS, SPADE, PARTS, CROWBAR, LAMP] = [0, 1, 2, 3, 4, 5, 6, 7];
const square = (r) => (r.floor * R.MAP_H + r.y) * R.MAP_W + r.x; // which is also its number in the game
export const roomName = (b) => rooms.find((r) => square(r) === b.get("room")).name;

/** A game just begun as prisoner n. */
export function game(name, n = 0) {
  const b = new Beeb(build(name));
  b.begin(n);
  return b;
}
const resume = (b) => {
  b.cpu.sp = 0xff;
  b.cpu.pc = b.sym.main;
  b.to("read_keys");
};
const AWAY = 0xfe; // lying dead in no room at all
/** Put the prisoner in a named room, feet at a cell. The castle has no guards on duty unless they are asked for. */
export function visit(b, name, x, y, guards = false) {
  const r = rooms.find((q) => q.name === name);
  for (let s = 1; s < 4; s++) b.set("s_kind", 0, s);
  b.call("empty_room");
  for (let g = 0; g < b.sym.N_GUARDS; g++) {
    if (guards && b.get("g_room", g) === AWAY) b.set("g_stat", 0, g);
    if (!guards && !b.get("g_stat", g)) { b.set("g_stat", 1, g); b.set("g_room", AWAY, g); }
  }
  for (const [k, v] of Object.entries({ floor: r.floor, mx: r.x, my: r.y, px: x * 8, py: R.feetToTop(y), waiting: 0 })) b.set(k, v);
  b.call("enter_room");
  resume(b);
}
/** Stand a guard in the room: slot, kind (2 guard, 3 officer, 5 dog), cell, facing down, up, left or right. */
export function post(b, slot, kind, x, y, way) {
  const id = guardOf({ 3: "officer", 5: "dog" }[kind] ?? "guard");
  for (const [k, v] of Object.entries({ g_id: id + slot - 1, s_x: x * 8, s_y: R.feetToTop(y), s_face: { down: 0, up: 1 }[way] ?? 2, s_left: way === "left" ? 128 : 0,
    s_pose: 0, s_moving: 0, s_frame: 0, s_held: 0, g_state: PATROL, g_time: 250, g_sees: 0, g_why: 0, g_trail: 0, g_cool: 0, g_axis: 0, g_leg: 0, g_dir: 1, g_data: b.sym.NOWHERE & 255, s_kind: kind })) b.set(k, v, slot);
  b.set("g_stat", 0, id + slot - 1);
  b.call("prep", { x: slot });
  resume(b);
}
const guardOf = (kind) => [...rooms].sort((a, b) => square(a) - square(b)).flatMap((r) => r.objects.filter((o) => o.type === "guard")).findIndex((g) => g.kind === kind);

export function face(b, way) {
  b.set("face", { down: 0, up: 1 }[way] ?? 2);
  b.set("left", way === "left" ? 128 : 0);
}
/** Hold keys until something is true. */
export function hold(b, keys, until, limit = 300) {
  const k = keys.split(" ").filter(Boolean);
  for (let i = 0; i < limit; i++) {
    b.update(...k);
    if (until()) return i + 1;
  }
  assert.fail(`${keys || "waiting"}: nothing after ${limit} updates; ${roomName(b)} ${b.get("px")},${b.get("py")}`);
}
export const wait = (b, n) => { for (let i = 0; i < n; i++) b.update(); };
/** A quick press of P. */
export const tap = (b) => { b.update("P"); b.update("P"); b.update(); };
export const message = (b) => b.text(23, 16).text; // over the prisoner and floor

const diff = (a, b) => a.findIndex((v, i) => v !== b[i]);
/** With the figures lifted off, the screen must be the room as it now is and nothing else. */
export function checkBackground(b, when = "") {
  const lifted = b.copy(), fresh = b.copy();
  lifted.call("lift");
  fresh.call("draw_room");
  fresh.call("show_drops");
  const i = diff(lifted.pixels(), fresh.pixels());
  assert.equal(i, -1, `${roomName(b)}: pixel ${i & 255},${i >> 8} is left behind ${when}`);
  const s = diff(lifted.solid(), fresh.solid());
  assert.equal(s, -1, `${roomName(b)}: cell ${s & 31},${s >> 5} blocks wrongly ${when}`);
}
