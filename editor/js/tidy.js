// Keeps a room's walls down to as few pieces as will draw the same picture, and runs blocks up to the top of the walls they meet.
import * as R from "./rooms.js";

const CAP = 1, BRICK = 2, SIZE = R.COLS * R.ROWS;

/** What shows in each cell from walls alone, by the rules of R.renderRoom: 0, CAP or BRICK. The brick under blocks is left out: it goes by what's here. */
export function wallMap(room, across, blocks) {
  const map = new Uint8Array(SIZE);
  const fill = (x, y, w, h, v) => {
    for (let j = y; j < Math.min(R.ROWS, y + h); j++) map.fill(v, j * R.COLS + x, j * R.COLS + Math.min(R.COLS, x + w));
  };
  const face = (o) => { fill(o.x, o.y, o.len, 1, CAP); fill(o.x, o.y + 1, o.len, 3, BRICK); };
  if (room.walls) for (const y of [0, R.ROWS - 1]) face({ x: 0, y, len: R.COLS });
  across.forEach(face);
  if (room.walls) for (const x of [0, R.COLS - 1]) fill(x, 0, 1, R.ROWS - 1, CAP);
  for (const o of blocks) fill(o.x, o.y, o.w ?? 1, o.len, CAP);
  return map;
}
const alike = (a, b) => a.every((v, i) => v === b[i]);

/** Blocks that come up against the face of a wall across go on to its top, if that's level all along them. */
function raised(room, across, blocks) {
  const map = wallMap(room, across, blocks);
  const all = (o, y, v) => map.subarray(y * R.COLS + o.x, y * R.COLS + Math.min(R.COLS, o.x + (o.w ?? 1))).every((c) => c === v);
  for (const o of blocks) {
    let y = o.y;
    while (y && all(o, y - 1, BRICK)) y--;
    if (y < o.y && all(o, y - 1, CAP)) { o.len += o.y - y; o.y = y; }
  }
}

/** Take out walls across that can't be seen, join those that run on, and cut off hidden ends. */
function tidyAcross(room, across, blocks, want) {
  const fits = (list) => alike(wallMap(room, list, blocks), want);
  const without = (o) => across.filter((q) => q !== o);
  for (const o of [...across].sort((a, b) => a.len - b.len)) if (fits(without(o))) across = without(o);
  const join = () => {
    for (const a of across) {
      for (const b of across) {
        if (a === b || a.y !== b.y || a.len < b.len || a.x > b.x + b.len || b.x > a.x + a.len) continue;
        const x = Math.min(a.x, b.x), one = { ...a, x, len: Math.max(a.x + a.len, b.x + b.len) - x };
        for (const at of [a, b]) { // in either's turn to be drawn
          if (!fits(across.flatMap((o) => (o === at ? [one] : o === a || o === b ? [] : [o])))) continue;
          across = across.flatMap((o) => (o === at ? [a] : o === a || o === b ? [] : [o]));
          return Object.assign(a, one);
        }
      }
    }
    return null;
  };
  while (join());
  for (const o of across) {
    for (const from of [1, 0]) {
      while (o.len > 1 && fits(across.map((q) => (q === o ? { ...o, x: o.x + from, len: o.len - 1 } : q)))) { o.x += from; o.len--; }
    }
  }
  return across;
}

/** Blocks for the cells that need one, found greedily: whichever covers the most, then the next. */
function blocksFor(need, may) {
  const left = Uint8Array.from(need), out = [];
  while (left.includes(1)) {
    let best = null;
    for (let y = 0; y < R.ROWS; y++) {
      for (let x = 0; x < R.COLS; x++) {
        const count = new Uint8Array(R.COLS); // cells still needed in each column so far
        for (let h = 1, wide = R.COLS - x; y + h <= R.ROWS && wide; h++) {
          const row = (y + h - 1) * R.COLS;
          for (let i = 0, n = 0; i < wide; i++) {
            if (!may[row + x + i]) { wide = i; break; }
            n += count[i] += left[row + x + i];
            const area = (i + 1) * h;
            if (n && (!best || n > best.n || (n === best.n && area < best.area))) best = { n, area, x, y, w: i + 1, len: h };
          }
        }
      }
    }
    for (let j = 0; j < best.len; j++) left.fill(0, (best.y + j) * R.COLS + best.x, (best.y + j) * R.COLS + best.x + best.w);
    out.push({ x: best.x, y: best.y, len: best.len, w: best.w });
  }
  return out;
}
/** The blocks as drawn, with those that fit in one rectangle joined, and what the others cover cut off. */
function joined(blocks, need, may) {
  let list = blocks.map((b) => ({ x: b.x, y: b.y, len: b.len, w: b.w ?? 1 }));
  const every = (b, test) => {
    for (let y = b.y; y < b.y + b.len; y++) for (let x = b.x; x < b.x + b.w; x++) if (!test(y * R.COLS + x)) return false;
    return true;
  };
  const pair = () => {
    for (const a of list) {
      for (const b of list) {
        if (a === b) continue;
        const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
        const one = { x, y, len: Math.max(a.y + a.len, b.y + b.len) - y, w: Math.max(a.x + a.w, b.x + b.w) - x };
        if (every(one, (i) => may[i])) { list = [one, ...list.filter((o) => o !== a && o !== b)]; return true; }
      }
    }
    return false;
  };
  while (pair());
  const times = new Uint8Array(SIZE); // blocks over each cell
  const add = (b, n) => every(b, (i) => { times[i] += n; return true; });
  list.forEach((b) => add(b, 1));
  for (const b of [...list].sort((p, q) => p.len * p.w - q.len * q.w)) {
    const spare = (part) => every(part, (i) => !need[i] || times[i] > 1);
    for (let cut = true; cut && b.len && b.w;) {
      cut = [{ ...b, len: 1 }, { ...b, y: b.y + b.len - 1, len: 1 }, { ...b, w: 1 }, { ...b, x: b.x + b.w - 1, w: 1 }].find(spare);
      if (!cut) break;
      add(cut, -1);
      if (cut.w === b.w && cut.len === 1) { b.len--; if (cut.y === b.y) b.y++; } else { b.w--; if (cut.x === b.x) b.x++; }
    }
  }
  return list.filter((b) => b.len && b.w);
}
const shared = (a, b) => Math.max(0, Math.min(a.x + (a.w ?? 1), b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.len, b.y + b.len) - Math.max(a.y, b.y));

/**
 * Tidy a room in place, without changing what blocks, or how it looks but for blocks going on up the walls they meet: join walls into as few as will do, and drop those that
 * are hidden, second copies of the same thing, and doors with a newer one in the same place. Walls that live on stay the same objects.
 */
export function tidyRoom(room) {
  const list = room.objects, door = (o) => o.type === "door" && `${o.dir} ${o.x} ${o.y}`;
  const kept = list.filter((o, i) => {
    if (o.type.endsWith("wall")) return false;
    if (door(o)) return !list.some((q, k) => k > i && door(q) === door(o));
    const text = JSON.stringify(o);
    return list.findIndex((q) => JSON.stringify(q) === text) === i;
  });
  let across = list.filter((o) => o.type === "hwall"), blocks = list.filter((o) => o.type === "vwall");
  const ragged = () => R.renderRoom({ walls: room.walls, objects: [...across, ...blocks] }, () => null).ragged.length;
  const first = [across, blocks], sizes = first.flat().map((o) => [o, { ...o }]), wasRagged = ragged();
  for (let was = null, now = ""; was !== now; was = now, now = JSON.stringify([across, blocks])) {
    raised(room, across, blocks);
    const want = wallMap(room, across, blocks), may = want.map((v) => +(v === CAP));
    across = tidyAcross(room, across, blocks, want);
    const bare = wallMap(room, across, []), spare = [...blocks];
    const need = want.map((v, i) => +(v !== bare[i])), found = blocksFor(need, may), drawn = joined(blocks, need, may);
    blocks = (drawn.length < found.length ? drawn : found).map((b) => {
      const old = spare.reduce((a, o) => (shared(o, b) > (a ? shared(a, b) : 0) ? o : a), null);
      if (old) spare.splice(spare.indexOf(old), 1);
      return Object.assign(old ?? { type: "vwall" }, b);
    });
  }
  if (ragged() > wasRagged) { // better in more pieces than with a foot half over floor
    for (const [o, size] of sizes) Object.assign(o, size);
    [across, blocks] = first;
    raised(room, across, blocks);
  }
  // Walls across first, in their own order, as one can lie over another
  room.objects = [...across, ...list.filter((o) => kept.includes(o) || blocks.includes(o)), ...blocks.filter((o) => !list.includes(o))];
}
