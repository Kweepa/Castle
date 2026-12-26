// The castle as one big map of cells, to find ways through it and to check that nobody can be shut in.
import * as R from "../editor/js/rooms.js";

const SIZE = R.COLS * R.ROWS;
export const DIRS = { X: [1, 0], Z: [-1, 0], K: [0, 1], O: [0, -1] }; // by the key that goes that way

export function castle(rooms, sprites) {
  const find = (n) => sprites.find((s) => s.name === n);
  const locks = []; // every locked door once: the cells of both sides
  const index = (r) => rooms.indexOf(r);
  const plan = rooms.map((r, i) => {
    const { solid } = R.renderRoom(r, find), shut = new Map(), stairs = new Map();
    for (const o of r.objects) {
      const c = R.cellsOf(o, find), cells = [];
      for (let y = o.y; y < Math.min(R.ROWS, o.y + c.h); y++) for (let x = o.x; x < o.x + c.w; x++) cells.push(y * R.COLS + x);
      if (o.type === "door" && !R.passable(o)) {
        let lock = -1;
        if (o.state === "locked" || o.state === "strong") {
          const next = R.edgeOf(o) && R.neighbour(rooms, r, R.edgeOf(o));
          lock = locks.findIndex((l) => l.room === next && l.x === R.mirrored(o).x && l.y === R.mirrored(o).y);
          if (lock < 0 || !next) lock = locks.push({ room: r, x: o.x, y: o.y, strong: o.state === "strong", bolted: r.bolted ? r : next?.bolted ? next : null }) - 1;
        }
        for (const p of cells) { shut.set(p, lock); solid[p] = 0; }
      }
      if (o.sprite === R.UP || o.sprite === R.DOWN) {
        const next = R.roomAt(rooms, r.floor + R.stairsLead(o), r.x, r.y), to = R.landing(o);
        if (next) for (const p of cells) stairs.set(p, index(next) * SIZE + to.y * R.COLS + to.x);
      }
    }
    return { solid, shut, stairs, i };
  });
  const at = (room, x, y) => index(room) * SIZE + y * R.COLS + x;
  const where = (c) => ({ room: rooms[Math.floor(c / SIZE)], x: c % R.COLS, y: Math.floor((c % SIZE) / R.COLS) });
  /** Where a step leads, or -1. */
  function next(c, [dx, dy]) {
    const p = plan[Math.floor(c / SIZE)], here = where(c);
    if (p.stairs.has(c % SIZE)) return p.stairs.get(c % SIZE);
    let { room } = here, x = here.x + dx, y = here.y + dy;
    if (x < 0 || y < 0 || x >= R.COLS || y >= R.ROWS) {
      room = R.neighbour(rooms, room, dx ? (dx > 0 ? "east" : "west") : dy > 0 ? "south" : "north");
      if (!room) return -1;
      x = (x + R.COLS) % R.COLS; y = (y + R.ROWS) % R.ROWS;
    }
    return plan[index(room)].solid[y * R.COLS + x] ? -1 : at(room, x, y);
  }
  /** The lock on a cell, -1 for a door that's only shut, or undefined. */
  const lockAt = (c) => plan[Math.floor(c / SIZE)].shut.get(c % SIZE);
  const all = rooms.length * SIZE, ways = Object.values(DIRS), steps = new Int32Array(all * 4), inside = locks.map((l) => (l.bolted ? index(l.bolted) : -1)), lockOf = new Int32Array(all).fill(-1);
  for (let k = 0; k < all; k++) {
    lockOf[k] = lockAt(k) ?? -1;
    for (let d = 0; d < 4; d++) steps[k * 4 + d] = plan[Math.floor(k / SIZE)].solid[k % SIZE] ? -1 : next(k, ways[d]);
  }
  /** Everywhere that can be walked to: for each cell the one before it, -1 for a start, -2 if out of reach. avoid: cells to keep out of. */
  function reach(from, open, avoid) {
    const before = new Int32Array(all).fill(-2), todo = [...from], can = locks.map((_, l) => open(l));
    for (const k of from) before[k] = -1;
    for (let i = 0; i < todo.length; i++) {
      for (let k = todo[i] * 4, d = 0; d < 4; d++) {
        const n = steps[k + d];
        if (n < 0 || before[n] !== -2 || avoid?.has(n) || (lockOf[n] >= 0 && !can[lockOf[n]] && Math.floor(todo[i] / SIZE) !== inside[lockOf[n]])) continue; // a bolt opens from inside
        before[n] = todo[i]; todo.push(n);
      }
    }
    return before;
  }
  /** For each lock, the cells next to it. */
  const doorsteps = locks.map((_, l) => [...Array(all).keys()].filter((k) => lockOf[k] !== l && ways.some((_, d) => steps[k * 4 + d] >= 0 && lockOf[steps[k * 4 + d]] === l)));
  /** Cells to stand in to use a thing, and the key to push it with. A pickup is just walked over. */
  function beside(room, o) {
    const c = R.cellsOf(o, find), out = [], p = plan[index(room)];
    const add = (x, y, key) => { if (x >= 0 && x < R.COLS && y < R.ROWS && !p.solid[y * R.COLS + x]) out.push({ cell: at(room, x, y), key }); };
    if (R.ITEMS.includes(o.sprite)) return [{ cell: at(room, o.x, o.y), key: "" }];
    for (let x = o.x; x < o.x + c.w; x++) add(x, o.y + c.h, "O");
    for (let y = o.y; y < o.y + c.h; y++) { add(o.x - 1, y, "X"); add(o.x + c.w, y, "Z"); }
    return out;
  }
  /** Every cell so near to a patrol, by its row or column. */
  function patrols(room, near) {
    const out = new Set();
    for (const g of room.objects.filter((o) => o.type === "guard")) {
      const pts = [[g.x, g.y], ...g.path];
      for (let i = 0; i < pts.length; i++) for (const [x, y] of R.leg(pts[Math.max(0, i - 1)], pts[i]) ?? []) {
        for (let v = Math.max(0, y - near); v <= Math.min(R.ROWS - 1, y + near); v++) for (let u = Math.max(0, x - near); u <= Math.min(R.COLS - 1, x + near); u++) out.add(at(room, u, v));
      }
    }
    return out;
  }
  const things = rooms.flatMap((room) => room.objects.filter((o) => o.type === "thing").map((o) => ({ room, o, gives: o.sprite === R.CHEST ? o.holds : o.sprite })));
  const starts = rooms.flatMap((r) => (r.starts ?? []).map((p) => at(r, p.x, p.y)));
  return { rooms, locks, starts, things, at, where, next, lockAt, reach, beside, patrols, doorsteps };
}

/**
 * Try the locked doors in every order the keys allow, for prisoners who can't pick locks.
 * Problems: a way out that some order of spending the keys would close for good, and things nobody can get to.
 */
export function checkWays(rooms, sprites, parts = 3) {
  const c = castle(rooms, sprites), out = new Set(), seen = new Set(), todo = [0];
  const spots = new Map(c.things.map((t) => [t, c.beside(t.room, t.o).map((b) => b.cell)]));
  const get = (n) => c.things.filter((t) => t.gives === n);
  const want = { "the main gate": ["main_gate", 1, "item_papers", 1], "the tunnel": [R.STONES, 1, "item_spade", 1, "item_lamp", 1], "the glider": [R.GLIDER, 1, "item_glider", parts] };
  let ends = 0;
  while (todo.length) {
    const mask = todo.pop();
    if (seen.has(mask)) continue;
    seen.add(mask);
    const been = c.reach(c.starts, (l) => mask & (1 << l));
    const can = (t) => spots.get(t).some((k) => been[k] !== -2);
    let keys = get("item_key").filter(can).length;
    for (let m = mask; m; m &= m - 1) keys--;
    const next = c.locks.map((_, l) => l).filter((l) => !c.locks[l].bolted && !(mask & (1 << l)) && c.doorsteps[l].some((k) => been[k] !== -2));
    if (keys > 0 && next.length) { todo.push(...next.map((l) => mask | (1 << l))); continue; }
    ends++; // nothing more can be unlocked
    for (const [name, w] of Object.entries(want)) for (let i = 0; i < w.length; i += 2) {
      const n = get(w[i]).filter(can).length;
      if (n < w[i + 1]) out.add(`A bad choice of locked doors can close the way out by ${name}: ${n} of ${w[i + 1]} ${w[i]} within reach`);
    }
    if (c.locks.every((l, i) => l.bolted || mask & (1 << i))) for (const t of c.things) if (t.gives && (R.ITEMS.includes(t.gives) || (R.PUSHED.includes(t.gives) && t.gives !== R.BARREL)) && !can(t)) out.add(`${t.room.name}: nobody can get to the ${t.gives}`);
  }
  // Every way should want something from each floor, even of a prisoner who needs one part fewer
  const cells = R.COLS * R.ROWS, floors = [...new Set(rooms.map((r) => r.floor))];
  for (const f of floors) {
    const avoid = new Set(rooms.flatMap((r, i) => (r.floor === f ? Array.from({ length: cells }, (_, k) => i * cells + k) : [])));
    if (c.starts.some((k) => avoid.has(k))) continue;
    const been = c.reach(c.starts, (l) => !c.locks[l].bolted, avoid);
    for (const [name, w] of Object.entries(want)) {
      let short = false;
      for (let i = 0; i < w.length; i += 2) short ||= get(w[i]).filter((t) => spots.get(t).some((k) => been[k] !== -2)).length < w[i + 1] - (w[i] === "item_glider" ? 1 : 0);
      if (!short) out.add(`Nobody has to go to floor ${f + 1} to get out by ${name}`);
    }
  }
  return { problems: [...out], orders: seen.size, ends, locks: c.locks.length, keys: get("item_key").length };
}
