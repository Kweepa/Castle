// The quickest way out of the castle for each prisoner by each way, at a walk and with nobody in it, and the floors that
// takes him to: node tools/routes.mjs
// It finds them all, so it says how the places of things compare, not how long a player will take.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import * as R from "../editor/js/rooms.js";
import { castle } from "./ways.mjs";

const THIEF = 0, MINER = 2, PILOT = 3;
export const WAYS = { "by the main gate": ["main_gate", ["item_papers"]], "under the wall": [R.STONES, ["item_spade", "item_lamp"]], "over the rooftops": [R.GLIDER, ["item_glider"]] };
const STEP = 8 / 2 / 25, DOOR = 1.3, UNIFORM = 6; // seconds to walk a cell, to unlock and go through, and to knock a guard out and search him
const count = (v) => { let n = 0; for (; v; v &= v - 1) n++; return n; };

/** Everything worth walking to, and how far each is from each without unlocking anything. */
export function survey({ rooms, tuning }, sprites) {
  const c = castle(rooms, sprites), wanted = new Set(["item_key", ...Object.values(WAYS).flatMap(([end, kit]) => [end, ...kit])]);
  const spots = [{ is: "start", cells: [c.starts[0]] }];
  for (const t of c.things) if (wanted.has(t.gives)) spots.push({ is: t.gives, chest: t.o.sprite === R.CHEST, cells: c.beside(t.room, t.o).map((b) => b.cell) });
  c.locks.forEach((l, lock) => { // a spot on each side
    if (l.bolted) return; // nothing to it from inside, and no way in from outside
    const sides = [];
    for (const k of c.doorsteps[lock]) {
      const a = c.where(k), side = sides.find((s) => s.some((q) => { const b = c.where(q); return a.room === b.room && Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= 1; }));
      if (side) side.push(k); else sides.push([k]);
    }
    for (const cells of sides) spots.push({ is: "lock", lock, strong: l.strong, cells });
  });
  for (const s of spots) s.room = c.where(s.cells[0]).room;
  const paths = spots.map((s) => {
    const before = c.reach(s.cells, () => false), far = new Map();
    const steps = (k) => {
      const back = [];
      for (; k >= 0 && !far.has(k); k = before[k]) back.push(k);
      let n = k < 0 ? -1 : far.get(k);
      while (back.length) far.set(back.pop(), ++n);
      return n;
    };
    return spots.map((to) => {
      const can = to.cells.filter((k) => before[k] !== -2);
      if (to === s || !can.length) return null;
      const end = can.reduce((a, b) => (steps(b) < steps(a) ? b : a)), floors = new Set();
      for (let k = end; k >= 0; k = before[k]) floors.add(c.where(k).room.floor);
      return { steps: steps(end), floors };
    });
  });
  return { spots, paths, tuning: (k) => R.tuned({ tuning }, k) };
}

/** {time, floors, stops} of prisoner who's quickest way, or null. shortcuts: whether he finds the strong locks. */
export function quickest({ spots, paths, tuning }, who, way, shortcuts = true) {
  const [end, kit] = WAYS[way], need = kit[0] === "item_glider" ? tuning("parts") - (who === PILOT) : kit.length;
  const bit = new Map(spots.flatMap((s, i) => (s.is === "item_key" || kit.includes(s.is) ? [i] : [])).map((i, b) => [i, 1 << b]));
  const keyBits = [...bit].reduce((n, [i, b]) => (spots[i].is === "item_key" ? n | b : n), 0);
  const queue = [], seen = new Set(), later = (s) => (queue[Math.round(s.time * 20)] ??= []).push(s); // by the twentieth of a second
  later({ at: 0, got: 0, open: 0, spent: 0, time: end === "main_gate" ? UNIFORM : 0 });
  for (let t = 0; t < queue.length; t++) for (const s of queue[t] ?? []) {
    if (s.out) {
      const stops = [], floors = new Set([spots[0].room.floor]);
      for (let q = s; q.from; q = q.from) { stops.unshift(spots[q.near ?? q.at]); for (const f of paths[q.from.at][q.near ?? q.at].floors) floors.add(f); }
      return { time: s.time, floors: [...floors].sort(), stops };
    }
    const name = `${s.at},${s.got},${s.open}`;
    if (seen.has(name)) continue;
    seen.add(name);
    const keys = count(s.got & keyBits) - s.spent, has = count(s.got & ~keyBits);
    spots.forEach((to, i) => {
      const path = paths[s.at][i];
      if (!path) return;
      const time = s.time + path.steps * STEP;
      if (bit.has(i)) {
        if (s.got & bit.get(i) || (to.is !== "item_key" && has >= need)) return;
        later({ ...s, from: s, near: undefined, at: i, got: s.got | bit.get(i), time: time + (to.chest ? (who === THIEF ? 1 : tuning("chest")) : 0) });
      } else if (to.is === "lock") {
        const opened = s.open & (1 << to.lock), pick = who === THIEF && !to.strong && !keys;
        if (!opened && ((to.strong && !shortcuts) || !(keys || pick))) return;
        const beyond = spots.findIndex((q, k) => k !== i && q.lock === to.lock);
        if (beyond >= 0) later({ ...s, from: s, near: i, at: beyond, open: s.open | (1 << to.lock), spent: s.spent + (opened || pick ? 0 : 1), time: time + (opened ? 0.4 : DOOR) + (pick && !opened ? tuning("pick") : 0) });
      } else if (to.is === end && has >= need) {
        later({ ...s, from: s, near: undefined, at: i, out: true, time: time + (to.is === R.STONES ? tuning("dig") / (who === MINER ? 2 : 1) : 1) });
      }
    });
  }
  return null;
}

/** Every way for every prisoner. */
export function allRoutes(doc, sprites) {
  const map = survey(doc, sprites), out = [];
  for (const way of Object.keys(WAYS)) for (const shortcuts of [true, false]) {
    let usual;
    for (let who = 0; who < R.PRISONERS; who++) {
      const own = who === THIEF || (who === MINER && way === "under the wall") || (who === PILOT && way === "over the rooftops"); // the rest are all alike
      const best = own ? quickest(map, who, way, shortcuts) : (usual ??= quickest(map, who, way, shortcuts));
      out.push({ way, who, shortcuts, ...(best ?? { time: Infinity, floors: [], stops: [] }) });
    }
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const read = (n) => JSON.parse(readFileSync(new URL(`../assets/${n}.json`, import.meta.url))), doc = read("rooms"), gfx = read("graphics");
  const routes = allRoutes(doc, gfx.sprites);
  for (const shortcuts of [true, false]) {
    const some = routes.filter((r) => r.shortcuts === shortcuts), times = some.map((r) => r.time);
    console.log(shortcuts ? "With the shortcuts" : "Without them");
    for (const way of Object.keys(WAYS)) console.log(`  ${way}: ${some.filter((r) => r.way === way).map((r) => `${(doc.prisoners ?? R.NAMES)[r.who]} ${Math.round(r.time)}s${r.floors.length < gfx.palettes.length ? ` (only ${r.floors.map((f) => gfx.palettes[f].name)})` : ""}`).join(", ")}`);
    console.log(`  the slowest takes ${(Math.max(...times) / Math.min(...times)).toFixed(2)} times as long as the quickest`);
  }
}
