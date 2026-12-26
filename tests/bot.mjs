// A bot that plays from the keyboard, with the guards on duty. Told what to fetch and where to go, it finds the way itself.
// When it's caught it goes back to its last success and tries again after a different wait.
import assert from "node:assert/strict";
import { castle, DIRS } from "../tools/ways.mjs";
import { game, PATROL, R, roomName, rooms, sprites } from "./play.mjs";

const GOES = 39; // 13 waits, and after each he walks, runs, or runs keeping clear of the patrols
class Caught extends Error {}
const map = castle(rooms, sprites);

export class Bot {
  constructor(name, who) {
    this.b = game(name, who);
    this.opened = new Set(); // locks
    this.tries = 0;
    this.log = []; // how the last goes ended
  }
  /** Hold keys for one update; being caught or shot ends the attempt. */
  step(...keys) {
    const { b } = this;
    b.held = new Set(keys);
    b.cpu.step();
    b.until((c) => {
      if (c.pc === b.sym.caught || c.pc === b.sym.died) throw new Caught();
      if (c.pc === b.sym.ending) this.out = true;
      return c.pc === b.sym.read_keys || this.out;
    });
  }
  here() {
    const { b } = this, room = rooms.find((r) => r.name === roomName(b));
    return map.at(room, Math.round(b.get("px") / 8), Math.round((b.get("py") + 16) / 8));
  }
  /** Cells from here to the nearest of some others, by doors that are open or that there's a key for. */
  route(goals) {
    const from = this.here(), keys = this.b.get("kit", 0), thief = this.b.get("who") === 0;
    const can = map.locks.map((_, l) => l).filter((l) => !map.locks[l].bolted && !this.opened.has(l) && (keys > 0 || (thief && !map.locks[l].strong)));
    for (const spend of [[[]], can.map((l) => [l]), [can]]) { // the fewest locks he can: none, any one, or whatever it takes
      for (const near of this.wary ? [5, 3, 1, 0] : [0]) {
        const avoid = near ? map.patrols(map.where(from).room, near) : undefined;
        const paths = spend.flatMap((some) => {
          const before = map.reach([from], (l) => this.opened.has(l) || some.includes(l), avoid);
          return goals.filter((g) => before[g] !== -2).map((g) => { const p = []; for (let c = g; c >= 0; c = before[c]) p.unshift(c); return p; });
        });
        if (paths.length) return paths.sort((a, b) => a.length - b.length)[0];
      }
    }
    return assert.fail(`${roomName(this.b)}: no way to ${goals.map((g) => JSON.stringify([map.where(g).room.name, map.where(g).x, map.where(g).y]))}`);
  }
  /** Walk to the nearest of these cells, or as far as the next room. True when there. */
  walk(goals) {
    const { b } = this, path = this.route(goals), room = b.get("room");
    for (let i = 1; i < path.length; i++) {
      const [c, was] = [map.where(path[i]), map.where(path[i - 1])], lock = map.lockAt(path[i]);
      if (c.room !== was.room) {
        let key = Object.keys(DIRS).find((k) => map.next(path[i - 1], DIRS[k]) === path[i]);
        if (map.where(path[i - 2] ?? path[i - 1]).room === was.room && i > 1) key = Object.keys(DIRS).find((k) => map.next(path[i - 2], DIRS[k]) === path[i - 1]) ?? key;
        for (let n = 0; b.get("room") === room; n++) { if (n > 60) throw new Caught(); this.step(key, ...(this.run ? ["SHIFT"] : [])); }
        return false;
      }
      const x = c.x * 8, y = R.feetToTop(c.y);
      for (let n = 0; b.get("px") !== x || b.get("py") !== y; n++) {
        if (b.get("room") !== room) return false;
        if (n > (lock === undefined ? 40 : 400)) throw new Caught();
        const dx = x - b.get("px"), dy = y - b.get("py");
        this.step(dx > 0 ? "X" : dx < 0 ? "Z" : dy > 0 ? "K" : "O", ...(this.run && Math.abs(dx || dy) >= 4 ? ["SHIFT"] : []));
      }
      if (lock >= 0) this.opened.add(lock);
    }
    return true;
  }
  push(key, done, limit) {
    for (let i = 0; i < limit; i++) { this.step(key); if (this.out || done()) return; }
    throw new Caught();
  }
  /** Do something that may take several goes, starting from the first'th. The best end to it is with nobody after him. The go that worked, or -1. */
  attempt(fn, first = 0) {
    let second = null;
    this.log = [];
    for (let k = first; k < GOES; k++) {
      this.tries++;
      const wait = Math.floor(k / 3), way = k % 3;
      const c = this.after(wait);
      if (!c) break; // caught while waiting
      c.run = way > 0;
      c.wary = way > 1;
      try {
        fn(c);
        const after = !c.out && [1, 2, 3].some((n) => c.b.get("s_kind", n) && c.b.get("g_state", n) !== PATROL);
        if (after) { second ??= { c, k }; continue; }
        this.become(c);
        return k;
      } catch (e) {
        if (!(e instanceof Caught)) throw e;
        this.log.push(`${c.run ? "ran" : "walked"} to ${c.place()}; ${[1, 2, 3].filter((n) => c.b.get("s_kind", n)).map((n) => `kind ${c.b.get("s_kind", n)} state ${c.b.get("g_state", n)} at ${c.b.get("s_x", n) >> 3},${(c.b.get("s_y", n) + 16) >> 3}`).join(", ")}`);
      }
    }
    if (second) this.become(second.c);
    return second ? GOES : -1;
  }
  copy() { return Object.assign(Object.create(Bot.prototype), { b: this.b.copy(), opened: new Set(this.opened), out: false }); }
  /** Himself after waiting so many times 37 updates, or null if somebody gets him first. */
  after(n) {
    if (this.waits?.b !== this.b) this.waits = { b: this.b, list: [this.copy()] };
    const { list } = this.waits;
    while (list.length <= n) {
      const c = list.at(-1)?.copy() ?? null;
      try { for (let i = 37; c && i--;) c.step(); list.push(c); } catch (e) { if (!(e instanceof Caught)) throw e; list.push(null); }
    }
    return list[n] && list[n].copy();
  }
  become(c) { Object.assign(this, { b: c.b, opened: c.opened, out: c.out }); }
  place() { const w = map.where(this.here()); return `${w.room.name} ${w.x},${w.y}`; }
  cell(name, x, y) { return map.at(rooms.find((r) => r.name === name), x, y); }
  /** Go to a place, a room at a time, and then do something there. When nothing works he tries the step before again, another way. */
  go(what, goals, then) {
    const before = [];
    let first = this.skip ?? 0;
    this.skip = 0;
    for (let left = 250; ;) {
      assert.ok(left-- > 0, `lost: ${what}\n${this.log.slice(-6).join("\n")}`);
      if (process.env.BOT) console.log(this.place(), first, before.length, this.log.at(-1));
      const was = { b: this.b, opened: this.opened, out: false, place: this.place() }, there = goals.includes(this.here());
      if (there && !then) return;
      const k = this.attempt(there ? then : (c) => { c.walk(goals); }, first);
      if (k >= 0 && there) return;
      if (k >= 0 && before.some((e) => e.was.place === this.place())) { this.become(was); first = k + 1; continue; } // round in a circle
      if (k >= 0) { before.push({ was, k }); first = 0; continue; }
      do {
        assert.ok(before.length, `never managed to ${what}\n${this.log.slice(-6).join("\n")}`);
        const last = before.pop();
        this.become(last.was);
        first = last.k + 1;
      } while (first >= GOES);
    }
  }
  /** Go to a thing in a room and take it, open it or use it, until done(beeb). */
  use(roomNamed, sprite, done, limit = 200) {
    const t = map.things.find((q) => q.room.name === roomNamed && (q.gives === sprite || q.o.sprite === sprite));
    assert.ok(t, `no ${sprite} in ${roomNamed}`);
    const spots = map.beside(t.room, t.o), what = `use the ${sprite} in ${roomNamed}`, pickup = t.o.sprite.startsWith("item_");
    this.go(what, spots.map((s) => s.cell), pickup ? undefined : (c) => {
      const at = c.here();
      c.push(spots.find((s) => s.cell === at).key, () => done(c.b), limit);
    });
    assert.ok(this.out || done(this.b), what);
  }
  /** Do these in order. When one can't be done, as when an officer has cornered him, he does the one before again another way. */
  play(steps) {
    const was = [];
    for (let i = 0, skip = 0; i < steps.length;) {
      was[i] ??= { b: this.b, opened: this.opened, out: false, skip };
      this.skip = was[i].skip;
      try { steps[i](); i++; skip = 0; } catch (e) {
        if (!i || e.code !== "ERR_ASSERTION" || (was[i - 1].skip += 1) > 12) throw e;
        was.length = i--;
        this.become(was[i]);
      }
    }
  }
  /** Creep up on a guard in this room while his back is turned, and knock him out. */
  knockOut() {
    const k = this.attempt((c) => {
      const { b } = c, room = b.get("room");
      for (let i = 0; i < 900 && b.get("room") === room; i++) {
        const s = [1, 2, 3].find((n) => b.get("s_kind", n) === 2);
        if (!s) throw new Caught();
        if (b.get("blow")) {
          const id = b.get("g_id", b.get("blow"));
          c.step("P");
          if (b.get("g_stat", id) < 8) throw new Caught(); // bad luck
          c.search(id);
          return;
        }
        if (b.get("g_state", s) !== PATROL) throw new Caught();
        const dx = b.get("s_x", s) - b.get("px"), dy = b.get("s_y", s) - b.get("py"), way = b.get("s_face", s);
        const behind = way === 0 ? dy > 0 : way === 1 ? dy < 0 : b.get("s_left", s) ? dx < 0 : dx > 0;
        if (!behind) { c.step(); continue; }
        const { room: r } = map.where(c.here()), goal = map.at(r, Math.round(b.get("s_x", s) / 8), Math.round((b.get("s_y", s) + 16) / 8));
        const next = c.route([goal])[1];
        if (next === undefined) { c.step(); continue; }
        const n = map.where(next), x = n.x * 8 - b.get("px"), y = R.feetToTop(n.y) - b.get("py");
        c.step(x > 0 ? "X" : x < 0 ? "Z" : y > 0 ? "K" : "O");
      }
      throw new Caught();
    });
    assert.ok(k >= 0, `never managed to knock out the guard\n${this.log.slice(-6).join("\n")}`);
  }
  /** Walk into a body until he has what's on it. */
  search(id) {
    const { b } = this;
    for (let i = 0; b.get("g_stat", id) !== 3; i++) {
      if (i > 160) throw new Caught();
      const dx = b.get("g_bx", id) - b.get("px"), dy = b.get("g_by", id) - b.get("py");
      this.step(Math.abs(dx) >= 14 && Math.abs(dy) < 2 ? (dx > 0 ? "X" : "Z") : dy > 0 ? "K" : "O"); // level with him, or from above or below
    }
    this.step();
  }
  seconds() { return Math.round(this.b.cpu.cycles / 80000 / 25); }
}
export const NAMES = ["thief", "actor", "miner", "pilot", "mouse"];
