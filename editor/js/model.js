// Pure functions on sprites. A sprite's rows are strings of "0".."3" (Mode 1 logical colours).

export const BBC_COLOURS = [
  ["Black", 0, 0, 0], ["Red", 255, 0, 0], ["Green", 0, 255, 0], ["Yellow", 255, 255, 0],
  ["Blue", 0, 0, 255], ["Magenta", 255, 0, 255], ["Cyan", 0, 255, 255], ["White", 255, 255, 255],
];
/** How bright each looks, black 0 to white 1. */
export const BRIGHTNESS = [0, 0.3, 0.59, 0.89, 0.11, 0.41, 0.7, 1];
/** A floor's colours with the lights off: each drops a step, light to solid, solid to shadow, and shadow to black. */
export const darkened = ([black, solid, shadow]) => [black, shadow, black, solid];
/** Names on the status line, which has just room for them: prisoners and floors. */
export const MAX_SHORT = 5;
export const isShort = (n) => typeof n === "string" && n.length <= MAX_SHORT && /^[!-~]([ -~]*[!-~])?$/.test(n);
export const NAME_RE = /^[a-z][a-z0-9_]{0,31}$/;
export const MAX_W = 64;
export const MAX_H = 64;

export const byteCost = (s) => (s.w / 4) * s.h;

/** Standing figures are stored as 3 strips of 8 lines, and any strips that are the same only once. */
export const STRIP_H = 8;
export const isFigure = (s) => s.kind === "sprite" && s.inGame && s.w === 8 && s.h === 24;
export function shareStrips(sprites) {
  const strips = [], lists = new Map();
  for (const s of sprites.filter(isFigure)) {
    lists.set(s.name, [0, 1, 2].map((k) => {
      const rows = s.rows.slice(k * STRIP_H, (k + 1) * STRIP_H), at = strips.findIndex((t) => t.join() === rows.join());
      return at < 0 ? strips.push(rows) - 1 : at;
    }));
  }
  return { strips, lists };
}
/** Tiles bigger than 8 x 8 leave out any line that's the same as the one above. */
export const isPacked = (s) => s.kind === "tile" && s.w * s.h > 64;
/** Each 8 lines have a byte first, with a 1 for every line left out, from the top bit down. */
export function packLines(s) {
  const out = [];
  let head = 0;
  s.rows.forEach((r, y) => {
    if (y % 8 === 0) { head = out.length; out.push(0); }
    if (y && r === s.rows[y - 1]) out[head] |= 0x80 >> (y % 8);
    else for (let i = 0; i < s.w; i += 4) out.push(encodeByte(r.slice(i, i + 4)));
  });
  return out;
}
/** Bytes for one sprite in the game, on its own. */
export const storedCost = (s) => (isPacked(s) ? packLines(s).length : byteCost(s));
/** The first of these with the same picture: the game stores it once for them all. */
export const samePicture = (sprites, s) => sprites.find((o) => !isFigure(o) && isPacked(o) === isPacked(s) && o.rows.join() === s.rows.join());
/** Bytes for all the sprites or all the tiles in the game. */
export function kindCost(sprites, kind) {
  const alone = sprites.filter((s) => s.kind === kind && s.inGame && !isFigure(s));
  const whole = alone.reduce((n, s) => n + (samePicture(alone, s) === s ? storedCost(s) : 0), 0);
  if (kind !== "sprite") return whole;
  const { strips, lists } = shareStrips(sprites);
  return whole + strips.length * STRIP_H * 2 + lists.size * 3;
}

/** One Mode 1 byte from 4 pixels: high nibble holds each colour's bit 1, low nibble bit 0. */
export function encodeByte(px) {
  let b = 0;
  for (let i = 0; i < 4; i++) {
    const c = +px[i];
    b |= (c >> 1) << (7 - i);
    b |= (c & 1) << (3 - i);
  }
  return b;
}

export const blank = (w, h) => Array(h).fill("0".repeat(w));
export const flipH = (rows) => rows.map((r) => [...r].reverse().join(""));
export const flipV = (rows) => [...rows].reverse();

export function resize(rows, w, h) {
  const out = rows.slice(0, h).map((r) => r.slice(0, w).padEnd(w, "0"));
  while (out.length < h) out.push("0".repeat(w));
  return out;
}

export function nudge(rows, dx, dy) {
  const h = rows.length, w = rows[0].length;
  return rows.map((_, y) => {
    const r = rows[(y - dy + h) % h];
    const k = (((-dx) % w) + w) % w;
    return r.slice(k) + r.slice(0, k);
  });
}

export function setPixels(rows, points, colour) {
  const g = rows.map((r) => [...r]);
  for (const [x, y] of points) if (g[y]?.[x] !== undefined) g[y][x] = String(colour);
  return g.map((r) => r.join(""));
}

export function linePoints(x0, y0, x1, y1) {
  const pts = [], dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  for (let e = dx + dy; ;) {
    pts.push([x0, y0]);
    if (x0 === x1 && y0 === y1) return pts;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}

export function fill(rows, x, y, colour) {
  const from = rows[y][x], to = String(colour);
  if (from === to) return rows;
  const g = rows.map((r) => [...r]), todo = [[x, y]];
  while (todo.length) {
    const [a, b] = todo.pop();
    if (g[b]?.[a] !== from) continue;
    g[b][a] = to;
    todo.push([a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]);
  }
  return g.map((r) => r.join(""));
}

export const crop = (rows, x, y, w, h) => rows.slice(y, y + h).map((r) => r.slice(x, x + w));

/** Lay a block over rows at (x, y), clipped. Black overwrites too. */
export function paste(rows, block, x, y) {
  const g = rows.map((r) => [...r]);
  block.forEach((r, j) => [...r].forEach((c, i) => {
    if (g[y + j]?.[x + i] !== undefined) g[y + j][x + i] = c;
  }));
  return g.map((r) => r.join(""));
}

/** Nearest of black, red, blue, yellow: the colours the source art is drawn in. */
export function nearestColour(r, g, b, a = 255) {
  if (a < 128) return 0;
  let best = 0, bestD = Infinity;
  [[0, 0, 0], [255, 0, 0], [0, 0, 255], [255, 255, 0]].forEach((p, i) => {
    const d = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

/** Cut a rectangle from ImageData-like pixels, padded on the right to whole bytes. */
export function cutImage(img, src) {
  const w = Math.ceil(src.w / 4) * 4;
  const rows = [];
  for (let j = 0; j < src.h; j++) {
    let r = "";
    for (let i = 0; i < w; i++) {
      const x = src.x + i, y = src.y + j;
      const inside = i < src.w && x >= 0 && y >= 0 && x < img.width && y < img.height;
      const k = (y * img.width + x) * 4;
      r += inside ? nearestColour(img.data[k], img.data[k + 1], img.data[k + 2], img.data[k + 3]) : 0;
    }
    rows.push(r);
  }
  return src.flip ? flipH(rows) : rows;
}

/** Problems that would stop a document being used; empty when it is sound. */
export function problems(doc) {
  const out = [], seen = new Set();
  for (const s of doc.sprites) {
    if (!NAME_RE.test(s.name)) out.push(`${s.name}: bad name`);
    if (seen.has(s.name)) out.push(`${s.name}: name used twice`);
    seen.add(s.name);
    if (s.w % 4 || s.w < 4 || s.w > MAX_W || s.h < 1 || s.h > MAX_H) out.push(`${s.name}: bad size`);
    if (s.rows.length !== s.h || s.rows.some((r) => r.length !== s.w || /[^0-3]/.test(r))) {
      out.push(`${s.name}: pixels don't match its size`);
    }
  }
  for (const p of doc.palettes ?? []) if (!isShort(p.name)) out.push(`floor ${p.name}: 1 to ${MAX_SHORT} plain letters`);
  for (const a of doc.anims) {
    for (const f of a.frames) if (!seen.has(f.sprite)) out.push(`${a.name}: no sprite called ${f.sprite}`);
  }
  return out;
}
