// Pure functions on rooms. The Beeb engine (src/castle.asm) draws rooms by exactly these rules, and
// tests/engine.test.mjs holds the two to the same pixels.
import * as m from "./model.js";
const { isPacked } = m;

export const COLS = 32; // cells of 8 pixels
export const ROWS = 23;
export const W = COLS * 8;
export const H = ROWS * 8;
export const MAP_W = 4;
export const MAP_H = 4;
export const TYPES = ["", "hwall", "vwall", "door", "thing", "guard"]; // position is the code in the room data
export const STATES = ["open", "closed", "locked", "strong"]; // an open one is just a gap, and the thief can't pick a strong lock
export const GUARDS = ["guard", "officer", "dog"];
export const CAP = "wall_cap";
export const BRICK = "wall_brick";
export const UP = "stairs_up";
export const DOWN = "stairs_down";
export const WELL = 2; // rows of solid wall above the stairs up: the rest of the stairwell
export const UNDER = 2; // stairs up are this many rows below the stairs down that they lead to
export const CHEST = "chest_closed";
export const CHEST_OPEN = "chest_open";
export const MARK = "knockout_mark"; // shown over a guard who can be knocked out
export const LOCK = "map_lock"; // on the map, in the doorway of a door that's still locked
export const STONES = "loose_stones"; // where to dig
export const GLIDER = "glider_frame"; // where to fly from
export const BARREL = "barrel"; // may have food in it
export const PUSHED = ["chest_closed", "fuse_box", "main_gate", STONES, GLIDER, BARREL]; // used by walking against them
export const PRISONERS = 5; // and as many places to start
export const NAMES = ["Thief", "Actor", "Miner", "Pilot", "Mouse"]; // until the file has its own
/** What the game says of each, under his name as the player chooses: teletext, and in columns 4 to 39. Teletext has no [ \ ] ^ { | } ~ */
export const TALENTS = ["Picks locks, quick search, hits hard", "Slips past guards in a uniform", "Digs fast and quietly, hits hard",
  "Needs one part fewer for the glider", "Runs silently, and dogs don't bark"];
export const MAX_TALENT = 36;
export const isTalent = (t) => typeof t === "string" && t.length <= MAX_TALENT && /^[!-Z_a-z]([ -Z_a-z]*[!-Z_a-z])?$/.test(t);
/**
 * The page of instructions the loader shows once, in teletext: a title, then up to 18 lines. A line with a | in it starts
 * yellow, and each | is a space that swaps to white or back. Other lines are cyan. Teletext has its own ideas about # and _
 */
export const GUIDE = ["HOW TO ESCAPE",
  "You are locked in a castle. Get out by",
  "the main gate, under the wall, or over",
  "the rooftops. Each way needs some kit.",
  "",
  "Z X   |left, right     |O K|up, down",
  "SHIFT |run, but the guards may hear",
  "P     |fire, or hold it to aim",
  "TAB   |map of where you've been",
  "",
  "Walk into things to use or search them.",
  "Behind a guard, P may knock him out.",
  "Aim before he sees you: he'll give up.",
  "The gate wants a uniform and papers.",
  "Fuse boxes put the lights out: hide.",
  "Officers follow you, and dogs smell you",
  "",
  "If caught, you lose your kit. If shot,",
  "the next prisoner has to try."];
export const GUIDE_LINES = 18;
export const GUIDE_WIDTH = 39;
export const GUIDE_TITLE = 32;
/** What's wrong with a page of instructions, if anything. */
export function badGuide(lines) {
  if (!Array.isArray(lines) || lines.some((l) => typeof l !== "string")) return ["the instructions aren't lines of text"];
  const out = [], [title = "", ...rest] = lines;
  if (title.length < 1 || title.length > GUIDE_TITLE || title.includes("|")) out.push(`instructions: the title needs 1 to ${GUIDE_TITLE} letters`);
  if (rest.length > GUIDE_LINES) out.push(`instructions: ${rest.length} lines after the title, and there's room for ${GUIDE_LINES}`);
  lines.forEach((l, i) => {
    if (i && l.length > GUIDE_WIDTH) out.push(`instructions, line ${i + 1}: ${l.length} letters, and there's room for ${GUIDE_WIDTH}`);
    const odd = l.match(/[^ !"$-Za-z|]/u);
    if (odd) out.push(`instructions, line ${i + 1}: teletext has no ${odd[0]}`);
  });
  return out;
}
/** That page as teletext, 25 rows of 40 codes, with what to press at the bottom. */
export function guidePage(lines, press) {
  const row = (codes) => [...codes, ...Array(40).fill(32)].slice(0, 40), chars = (t) => [...t].map((c) => c.charCodeAt(0));
  const [title, ...rest] = lines, bar = row([129, 157, 131, 141, ...chars(" ".repeat(Math.max(0, 16 - (title.length >> 1))) + title)]); // yellow on red, double height
  const body = rest.map((l) => {
    let white = false;
    return row([l.includes("|") ? 131 : 134, ...[...l].map((c) => (c === "|" ? ((white = !white) ? 135 : 131) : c.charCodeAt(0)))]);
  });
  while (body.length < GUIDE_LINES) body.push(row([]));
  return [row([]), bar, bar, row([]), ...body, row([]), row([...chars(" ".repeat(((40 - press.length) >> 1) - 1)), 134, ...chars(press)]), row([])].flat();
}
/**
 * How long things take and the like: key, the program's name for it, what it's called here, the usual, least and most,
 * how many of the program's units there are to one of these, and what these are. The program does 25 updates a second, and
 * 8 to each step of a dig. Each guard looks about at every third. Its dice are the OS's timer, which goes from 39 down to 0.
 */
export const TUNING = [
  ["hearts", "HEARTS", "Hearts to begin with", 3, 1, 3, 1, ""],
  ["cosh", "COSH", "Coshing a guard works", 50, 0, 100, 0.4, "% of the time"],
  ["goodCosh", "GOOD_COSH", "And for the thief and miner", 75, 0, 100, 0.4, "% of the time"],
  ["bluff", "BLUFF_LOOKS", "The actor's uniform fools a guard for", 1, 0, 10, 25 / 3],
  ["react", "REACT_TIME", "A guard takes to react", 0.5, 0.1, 10, 25],
  ["chase", "CHASE_TIME", "A guard chases before he'll shoot", 4, 0, 10, 25],
  ["aim", "AIM_TIME", "A guard takes to aim", 0.5, 0.1, 10, 25],
  ["rest", "REST_TIME", "And before he shoots again", 1.4, 0.1, 10, 25],
  ["bullet", "BULLET", "Bullets fly", 6, 2, 8, 1, "pixels, 25 times a second"],
  ["alarm", "ALARM_SECS", "The alarm lasts", 30, 1, 250, 1],
  ["dark", "DARK_SECS", "The lights stay out for", 40, 1, 250, 1],
  ["mend", "MEND_SECS", "Or, with a guard in the room", 8, 1, 250, 1],
  ["pick", "PICK_TIME", "The thief takes to pick a lock", 3, 0.2, 10, 25],
  ["chest", "FUMBLE", "Everyone else takes to search", 3, 0.2, 10, 25],
  ["dig", "DIG_TIME", "Digging out takes, or half for the miner", 29, 1, 80, 25 / 8],
  ["parts", "PARTS_NEEDED", "The glider needs", 3, 2, 9, 1, "parts, and one fewer for the pilot"],
];
export const tuned = (doc, key) => doc.tuning?.[key] ?? TUNING.find((t) => t[0] === key)[3];
/** What the program calls each, and its value there. */
export const tuningConstants = (doc) => TUNING.map(([key, name, , , , , per]) => [name, Math.floor(tuned(doc, key) * per + 1e-6)]);
export const MAX_NAME = 16; // letters in a room's name, which shows in the status line over the prisoner's and floor's
/** Pickups, in the order the game keeps them. */
export const ITEMS = ["item_key", "item_papers", "item_pistol", "item_bullets", "item_spade", "item_glider", "item_crowbar", "item_lamp", "item_uniform", "item_food"];
export const MAX_PACKED = 63; // bytes for one room in the program
export const MAX_UNPACKED = 156; // and once unpacked
/** What the sprites, tiles and rooms take of the game's memory, which they share with everything else. */
export const artCost = (sprites, rooms) => m.kindCost(sprites, "sprite") + m.kindCost(sprites, "tile") + rooms.reduce((n, r) => n + roomCost(r, sprites), 0);
export const MAX_CHANGES = 128; // shut doors, chests and pickups: the game remembers each one used
export const MAX_GUARDS = 64; // in the castle, dogs and officers included
export const MAX_SHARED = 6; // doors in the west and north walls together
export const REQUIRED = [CAP, BRICK, UP, DOWN, "door_front_closed", "door_side_closed", "prisoner_side", "prisoner_front", "prisoner_back", CHEST, CHEST_OPEN, "fuse_box", "main_gate",
  "item_kit", "hud_heart", "hud_alarm", LOCK, MARK, STONES, GLIDER, "dog_stand", "dog_run_a", "dog_run_b", "prisoner_fallen", "guard_fallen", "officer_fallen", "longjohns_fallen", "guard_hands_up", ...ITEMS];

export const passable = (door) => door.state === "open";
export const doorCells = (d) => (d.dir === "front" ? { w: 2, h: 4 } : { w: 1, h: 3 });

/**
 * Drawing order: across walls, blocks of wall (vwall: len down, and w across if more than 1), doors, things, guards; otherwise as placed,
 * but for blocks, which go from the lowest foot up, as each one looks at what's under it.
 */
export const inOrder = (objects) => TYPES.slice(1).flatMap((t) => {
  const list = objects.filter((o) => o.type === t);
  return t === "vwall" ? list.sort((a, b) => b.y + b.len - a.y - a.len) : list;
});

/** Sprites given a number in the game: all but the two wall cells, which are stored separately. */
export function numbered(sprites) {
  const used = sprites.filter((s) => s.inGame && s.name !== CAP && s.name !== BRICK);
  // Figures first, as the game works out where those are and how big. Then tiles together, so that rooms can count from
  // the first, and those the game stores packed at the end
  return [...used.filter(m.isFigure), ...used.filter((s) => s.kind !== "tile" && !m.isFigure(s)), ...used.filter((s) => s.kind === "tile" && !isPacked(s)), ...used.filter(isPacked)];
}
/** Sprites that can be put in a room as things. */
export const placeable = (sprites) => numbered(sprites).filter((s) => s.kind === "tile" && !s.name.startsWith("door_"));

/** The picture of a shut door. */
export const doorArt = (d) => `door_${d.dir}_closed`;

/** Cells an object covers, unclipped. */
export function cellsOf(o, find) {
  if (o.type === "hwall") return { x: o.x, y: o.y, w: o.len, h: 4 };
  if (o.type === "vwall") return { x: o.x, y: o.y, w: o.w ?? 1, h: o.len };
  if (o.type === "door") return { x: o.x, y: o.y, ...doorCells(o) };
  if (o.type === "guard") return { x: o.x, y: o.y, w: 1, h: 1 };
  const s = find(o.sprite);
  if (!s) return { x: o.x, y: o.y, w: 1, h: 1 };
  return { x: o.x, y: o.y, w: Math.ceil(s.w / 8), h: ((o.dy + s.h - 1) >> 3) + 1 };
}

/** Draw a room. pixels: 256x184 colours 0-3. solid: 32x23, 1 where feet can't go. ragged: blocks that end partly over floor, which the game can't draw well. */
export function renderRoom(room, find) {
  const pixels = new Uint8Array(W * H), solid = new Uint8Array(COLS * ROWS), ragged = [];
  const mark = (x, y, w, h, v) => {
    for (let j = y; j < Math.min(ROWS, y + h); j++) for (let i = x; i < Math.min(COLS, x + w); i++) solid[j * COLS + i] = v;
  };
  const art = (name, px, py) => {
    const s = name && find(name);
    if (!s) return;
    for (let j = 0; j < s.h && py + j < H; j++) {
      for (let i = 0; i < s.w && px + i < W; i++) pixels[(py + j) * W + px + i] = +s.rows[j][i];
    }
  };
  const cells = (name, x, y, n) => {
    if (y >= ROWS) return;
    for (let i = x; i < Math.min(COLS, x + n); i++) {
      if (name) art(name, i * 8, y * 8);
      else for (let j = 0; j < 8; j++) pixels.fill(0, (y * 8 + j) * W + i * 8, (y * 8 + j) * W + i * 8 + 8);
    }
  };
  const face = (x, y, n) => {
    for (let r = 0; r < 3; r++) cells(BRICK, x, y + r, n);
    mark(x, y, n, 3, 1);
  };
  const hwall = (x, y, n) => {
    cells(CAP, x, y, n);
    mark(x, y, n, 1, 1);
    face(x, y + 1, n);
  };
  const vwall = (x, y, n, w = 1) => {
    for (let r = 0; r < n; r++) cells(CAP, x, y + r, w);
    mark(x, y, w, n, 1);
    if (y + n >= ROWS) return true;
    const under = solid.slice((y + n) * COLS + x, (y + n) * COLS + Math.min(COLS, x + w));
    if (!under[0]) face(x, y + n, w); // it ends over floor
    return under.every((v) => v === under[0]);
  };
  let sides = room.walls;
  const outerSides = () => {
    if (sides) { vwall(0, 0, ROWS - 1); vwall(COLS - 1, 0, ROWS - 1); }
    sides = false;
  };
  if (room.walls) { hwall(0, 0, COLS); hwall(0, ROWS - 1, COLS); }
  for (const o of inOrder(room.objects)) {
    if (o.type === "hwall") { hwall(o.x, o.y, o.len); continue; }
    outerSides(); // after every across wall, so their brick faces don't cover the outer walls
    if (o.type === "vwall" && !vwall(o.x, o.y, o.len, o.w)) ragged.push(o);
    if (o.type === "door") {
      const { w, h } = doorCells(o), front = o.dir === "front";
      for (let r = 0; r < h; r++) cells("", o.x, o.y + r, w);
      if (passable(o)) { // just the gap
      } else if (front && o.y === ROWS - 1) {
        art(doorArt(o), o.x * 8, o.y * 8); // only its top shows
      } else if (front) {
        cells(CAP, o.x, o.y, w);
        art(doorArt(o), o.x * 8, o.y * 8 + 8);
      } else art(doorArt(o), o.x * 8, o.y * 8);
      mark(o.x, o.y, w, h, passable(o) ? 0 : 1);
    }
    if (o.type === "thing") {
      const s = find(o.sprite);
      if (!s) continue;
      if (o.sprite === UP) for (let y = o.y - WELL; y < o.y; y++) hwall(o.x - 1, y, 4); // set in the face of a solid block
      art(o.sprite, o.x * 8, o.y * 8 + o.dy);
      const c = cellsOf(o, find);
      if (s.solid) mark(c.x, c.y, c.w, c.h, 1);
      if (o.sprite === UP || o.sprite === DOWN) mark(c.x, c.y, c.w, c.h, 0);
    }
  }
  outerSides();
  return { pixels, solid, ragged };
}

const isChest = (o) => o.type === "thing" && (o.sprite === CHEST || o.sprite === CHEST_OPEN);
/** A door in the west or north wall is stored with the room on its other side. */
export const isShared = (o) => o.type === "door" && ["west", "north"].includes(edgeOf(o));
/** Things the game may change in a room while it is played. */
export const changes = (r) => r.objects.filter((o) => (o.type === "door" && !passable(o) && !isShared(o)) || o.sprite === CHEST || ITEMS.includes(o.sprite)).length;

/** Bytes for one room: flags, objects, 0. idOf gives a sprite's number. */
export function encodeRoom(room, idOf) {
  const out = [room.walls ? 0x80 : 0];
  for (const o of inOrder(room.objects)) {
    const head = (TYPES.indexOf(o.type) << 5) | o.x;
    if (o.type === "hwall") out.push(head, o.y << 3, o.len);
    if (o.type === "vwall") out.push(head, o.y << 3, o.len, o.w ?? 1);
    if (o.type === "door") out.push(head, (o.y << 3) | (STATES.indexOf(o.state) << 1) | (o.dir === "side" ? 1 : 0));
    if (o.type === "thing") out.push(head, (o.y << 3) | o.dy, idOf(o.sprite));
    if (isChest(o)) out.push(o.holds && o.sprite === CHEST ? idOf(o.holds) : 0xff); // open ones too: chests open in place
    if (o.type === "guard") out.push(head, (o.y << 3) | GUARDS.indexOf(o.kind), o.path.length, ...o.path.flat());
  }
  out.push(0);
  return out;
}
const bitsFor = (n) => Math.max(1, Math.ceil(Math.log2(n)));
export const tileBits = (sprites) => bitsFor(numbered(sprites).filter((s) => s.kind === "tile").length);

/**
 * The same room as it's stored in the game, a stream of bits that load_room in src/castle.asm turns into encodeRoom's bytes.
 * First whether it has outer walls. Then for each type in turn, a 1 and an object, over and over, then a 0.
 * An object is x and y in 5 bits each, and then
 *   walls: length - 1 in 5, and for a block a 0, or a 1 and width - 1 in 5
 *   doors: state 2, side 1       guards: kind 3, points 4, and for each point: down 1, where to 5
 *   things: a 0, or a 1 and dy in 3; the tile; and for a chest a 0, or a 1 and what it holds in 4
 * Doors in the west and north walls are left out: the game finds them in the rooms on the other side.
 * In front goes a byte: guards * 64 + the number of bytes that follow. A square with no room has just a 0.
 */
export function packRoom(room, sprites) {
  const bits = [], tiles = numbered(sprites).filter((s) => s.kind === "tile").map((s) => s.name), size = tileBits(sprites);
  const put = (v, n) => { while (n--) bits.push((v >> n) & 1); };
  put(room.walls ? 1 : 0, 1);
  for (const type of TYPES.slice(1)) {
    for (const o of inOrder(room.objects).filter((q) => q.type === type && !isShared(q))) {
      put(1, 1); put(o.x, 5); put(o.y, 5);
      if (type.endsWith("wall")) put(o.len - 1, 5);
      if (type === "vwall") if (o.w > 1) put(32 + o.w - 1, 6); else put(0, 1);
      if (type === "door") { put(STATES.indexOf(o.state), 2); put(o.dir === "side" ? 1 : 0, 1); }
      if (type === "thing") {
        if (o.dy) put(8 + o.dy, 4); else put(0, 1);
        put(Math.max(0, tiles.indexOf(o.sprite)), size);
      }
      if (isChest(o)) if (o.holds && o.sprite === CHEST) put(16 + ITEMS.indexOf(o.holds), 5); else put(0, 1);
      if (type === "guard") {
        put(GUARDS.indexOf(o.kind), 3); put(o.path.length, 4);
        let [x, y] = [o.x, o.y];
        for (const [a, b] of o.path) {
          put(b !== y ? 1 : 0, 1); put(b !== y ? b : a, 5);
          [x, y] = b !== y ? [x, b] : [a, y];
        }
      }
    }
    put(0, 1);
  }
  while (bits.length % 8) bits.push(0);
  const bytes = Array.from({ length: bits.length / 8 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  return [room.objects.filter((o) => o.type === "guard").length * 64 + bytes.length, ...bytes];
}
export const roomCost = (room, sprites) => packRoom(room, sprites).length;

// ---- how rooms join up ----

export const roomAt = (rooms, floor, x, y) => rooms.find((r) => r.floor === floor && r.x === x && r.y === y);

/** The edge a door leads through, or "" for one inside the room. */
export function edgeOf(d) {
  if (d.dir === "front") return d.y === 0 ? "north" : d.y === ROWS - 1 ? "south" : "";
  return d.x === 0 ? "west" : d.x === COLS - 1 ? "east" : "";
}
const STEP = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] };
export const neighbour = (rooms, r, edge) => roomAt(rooms, r.floor, r.x + STEP[edge][0], r.y + STEP[edge][1]);

/** The same door seen from the room on the other side. */
export function mirrored(d) {
  const e = edgeOf(d);
  return { ...d, x: e === "west" ? COLS - 1 : e === "east" ? 0 : d.x, y: e === "north" ? ROWS - 1 : e === "south" ? 0 : d.y };
}
const samePlace = (a, b) => a.type === "door" && a.dir === b.dir && a.x === b.x && a.y === b.y;
export const otherSide = (rooms, r, d) => neighbour(rooms, r, edgeOf(d))?.objects.find((o) => samePlace(o, mirrored(d)));

export const stairsLead = (o) => (o.sprite === UP ? 1 : -1);
export const isStairs = (o) => o.type === "thing" && (o.sprite === UP || o.sprite === DOWN);
/** The other end of some stairs, in the room above or below: the same column, and in line with the stairwell. */
export const otherEnd = (o) => ({ type: "thing", sprite: o.sprite === UP ? DOWN : UP, x: o.x, y: o.y - UNDER * stairsLead(o), dy: 0 });
/** The cell where somebody who has taken these stairs steps off: beyond the top step, or at the foot. */
export const landing = (o) => { const e = otherEnd(o); return { x: e.x, y: o.sprite === UP ? e.y - 1 : e.y + 3 }; };
/** Where stairs fit in a room: up with the whole stairwell, down with a row to step off on to. */
export const stairsFit = (o) => (o.sprite === UP ? o.x >= 1 && o.x <= COLS - 3 && o.y >= WELL && o.y <= ROWS - 5 : o.x <= COLS - 2 && o.y >= 1 && o.y <= ROWS - 3);

/** Feet positions are cells; the figure stands with its feet in the bottom half of the cell. */
export const feetToTop = (y) => y * 8 - 16;

/** Cells along the leg from one patrol point to the next, or null when it isn't straight. */
export function leg([x0, y0], [x1, y1]) {
  if (x0 !== x1 && y0 !== y1) return null;
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  return Array.from({ length: n + 1 }, (_, i) => [x0 + Math.sign(x1 - x0) * i, y0 + Math.sign(y1 - y0) * i]);
}

/** Problems across the whole castle: {room, object, text, fix}. fix is "door", "state" or undefined. parts: how many the glider needs. */
export function checkRooms(rooms, sprites, floors, parts = 0) {
  const find = (n) => sprites.find((s) => s.name === n), out = [];
  for (const n of REQUIRED) if (!find(n)?.inGame) out.push({ text: `The game needs a sprite called ${n}` });
  const starts = rooms.reduce((n, r) => n + (r.starts?.length ?? 0), 0);
  if (rooms.length && starts !== PRISONERS) out.push({ text: `Mark ${PRISONERS} places where prisoners start: there are ${starts}` });
  const about = rooms.flatMap((r) => r.objects).filter((o) => o.sprite === "item_glider" || o.holds === "item_glider").length;
  if (about < parts) out.push({ text: `The glider needs ${parts} parts and the castle has ${about}: put some more in, or change the number under Gameplay` });
  if (rooms.reduce((n, r) => n + changes(r), 0) > MAX_CHANGES) out.push({ text: `More than ${MAX_CHANGES} shut doors, chests and pickups` });
  if (rooms.reduce((n, r) => n + r.objects.filter((o) => o.type === "guard").length, 0) > MAX_GUARDS) out.push({ text: `More than ${MAX_GUARDS} guards` });
  for (const r of rooms) {
    const add = (object, text, fix) => out.push({ room: r, object, text, fix });
    const { solid, ragged } = renderRoom(r, find);
    for (const o of ragged) add(o, "Only part of this wall's foot is over floor: change its size, or use a wall across");
    const bare = renderRoom({ ...r, objects: r.objects.filter((o) => o.type.endsWith("wall")) }, find).solid;
    const at = (map, x, y) => x < 0 || y < 0 || x >= COLS || y >= ROWS || map[y * COLS + x];
    if (rooms.some((o) => o !== r && roomAt([o], r.floor, r.x, r.y))) add(null, "Another room has the same place on the map");
    if (r.starts?.some((p) => at(solid, p.x, p.y))) add(null, "A prisoner starts inside something solid");
    if (r.bolted) { // the game goes by which room he's in
      const beside = ["west", "east"].map((e) => neighbour(rooms, r, e)).filter(Boolean), locks = (q) => q.objects.filter((o) => o.type === "door" && (o.state === "locked" || o.state === "strong"));
      if (rooms.find((q) => q.bolted) !== r) add(null, "Only one room can have bolts");
      for (const o of locks(r)) if (o.dir !== "side" || !edgeOf(o)) add(o, "Bolts have to be on doors in the west or east wall");
      for (const q of beside) for (const o of locks(q)) if (neighbour(rooms, q, edgeOf(o) || "north") !== r || !edgeOf(o)) out.push({ room: q, object: o, text: `No other door can be locked here, next to ${r.name}'s bolts` });
    }
    if (r.objects.filter(isShared).length > MAX_SHARED) add(null, `More than ${MAX_SHARED} doors in the west and north walls`);
    if (r.objects.filter((o) => o.type === "guard").length > 3) add(null, "More than three guards");
    if (r.name.length > MAX_NAME) add(null, `The name can have ${MAX_NAME} letters at most`);
    if (roomCost(r, sprites) - 1 > MAX_PACKED || encodeRoom(r, () => 0).length > MAX_UNPACKED) add(null, "Too much in one room");
    const used = r.objects.filter((o) => o.sprite === CHEST || ITEMS.includes(o.sprite)); // the game knows them by their places
    for (const o of used) if (used.find((q) => q.x === o.x && q.y === o.y) !== o) add(o, `${o.sprite} is in the same place as another thing to take`);
    for (const o of r.objects) {
      const c = cellsOf(o, find);
      if (o.type === "thing" && !placeable(sprites).some((s) => s.name === o.sprite)) add(o, `${o.sprite} isn't a tile in the game`);
      if (o.type === "thing" && (c.x + c.w > COLS || c.y + c.h > ROWS)) add(o, `${o.sprite} hangs off the room`);
      if (o.holds && !(o.sprite === CHEST && ITEMS.includes(o.holds) && find(o.holds)?.inGame)) add(o, `${o.sprite} can't hold ${o.holds}`);
      if (o.type === "door") {
        const wall = [];
        for (let j = 0; j < c.h; j++) for (let i = 0; i < c.w; i++) if (o.y + j < ROWS) wall.push(at(bare, o.x + i, o.y + j));
        if (!wall.every(Boolean) || (o.dir === "side" && o.y + c.h > ROWS)) add(o, "Door isn't set in a wall");
        const e = edgeOf(o);
        if (e) {
          const next = neighbour(rooms, r, e), twin = next && otherSide(rooms, r, o);
          if (!next) add(o, `The ${e} door leads nowhere: there's no room there`);
          else if (!twin) add(o, `The ${e} door has no matching door in ${next.name}`, "door");
          else if (twin.state !== o.state) add(o, `The ${e} door is ${o.state} here but ${twin.state} in ${next.name}`, "state");
        }
      }
      if (o.type === "thing" && (o.sprite === UP || o.sprite === DOWN)) {
        const to = r.floor + stairsLead(o), next = roomAt(rooms, to, r.x, r.y), back = o.sprite === UP ? DOWN : UP;
        if (to < 0 || to >= floors) add(o, `There's no floor ${o.sprite === UP ? "above" : "below"} this one`);
        else if (!next) add(o, "The stairs lead nowhere: there's no room at this place on that floor");
        else {
          const twin = next.objects.find((t) => t.sprite === back), e = otherEnd(o);
          if (!twin) add(o, `${next.name} has no ${back} to arrive at`, "stairs");
          else if (o.sprite === UP && (twin.x !== e.x || twin.y !== e.y)) add(o, `The stairs down in ${next.name} aren't right above these`, "line");
        }
        if (r.objects.find((t) => t.sprite === o.sprite) !== o) add(o, `Only one ${o.sprite} per room`);
        if (!stairsFit(o)) add(o, o.sprite === UP ? "There's no room for the stairwell above the stairs" : "There's no room to step off the top of the stairs");
        const step = o.sprite === UP ? o.y + c.h : o.y - 1;
        if (at(solid, o.x, step) || at(solid, o.x + 1, step)) add(o, `Something blocks the ${o.sprite === UP ? "foot" : "top"} of the stairs`);
      }
      if (o.type === "guard") {
        const pts = [[o.x, o.y], ...o.path];
        // The game would take him for the thing, once it's gone. Doors and chests are solid, so can't be under him
        const under = used.find((t) => t.x === o.x && t.y === o.y);
        if (under) add(o, `The ${o.kind} starts on top of ${under.sprite}`);
        if (pts.some(([x, y]) => at(solid, x, y))) add(o, `The ${o.kind}'s patrol has a point inside something solid`);
        for (let i = 1; i < pts.length; i++) {
          const cells = leg(pts[i - 1], pts[i]);
          if (!cells) add(o, `The ${o.kind}'s patrol cuts a corner between points ${i} and ${i + 1}`);
          else if (cells.slice(1, -1).some(([x, y]) => at(solid, x, y))) add(o, `The ${o.kind}'s patrol is blocked between points ${i} and ${i + 1}`);
          else if (cells.some(([x, y]) => r.objects.some((t) => isStairs(t) && x >= t.x && x < t.x + 2 && y >= t.y && y < t.y + cellsOf(t, find).h))) add(o, `The ${o.kind}'s patrol crosses the stairs between points ${i} and ${i + 1}`);
        }
      }
    }
  }
  return out;
}

/** Bring an older file up to date: it had one start for everybody, and archways as well as open doors. */
export function upgrade(doc) {
  for (const r of doc?.rooms ?? []) {
    if (r.start) r.starts = [r.start];
    delete r.start;
    for (const o of r.objects ?? []) if (o.state === "arch") o.state = "open";
  }
  return doc;
}

const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
/** Faults that would stop the file being used at all. */
export function badRooms(doc) {
  const out = [];
  if (!Array.isArray(doc?.rooms)) return ["not a rooms file"];
  if (doc.prisoners && doc.prisoners.length !== PRISONERS) out.push(`there must be ${PRISONERS} prisoners`);
  if (doc.talents && doc.talents.length !== PRISONERS) out.push(`there must be ${PRISONERS} descriptions of prisoners`);
  for (const t of doc.talents ?? []) if (!isTalent(t)) out.push(`description ${t}: 1 to ${MAX_TALENT} plain letters`);
  if (doc.guide) out.push(...badGuide(doc.guide));
  for (const n of doc.prisoners ?? []) if (!m.isShort(n)) out.push(`prisoner ${n}: 1 to ${m.MAX_SHORT} plain letters`);
  for (const [key, , label, , least, most] of TUNING) {
    const v = tuned(doc, key);
    if (typeof v !== "number" || !(v >= least && v <= most)) out.push(`${label}: ${least} to ${most}`);
  }
  for (const r of doc.rooms) {
    const bad = (t) => out.push(`${r.name}: ${t}`);
    if (!int(r.floor, 0, 3) || !int(r.x, 0, MAP_W - 1) || !int(r.y, 0, MAP_H - 1)) bad("bad place on the map");
    if (r.starts?.some((p) => !int(p.x, 0, COLS - 1) || !int(p.y, 2, ROWS - 1))) bad("bad start");
    for (const o of r.objects) {
      const ok = TYPES.indexOf(o.type) > 0 && int(o.x, 0, COLS - 1) && int(o.y, 0, ROWS - 1) && {
        hwall: () => int(o.len, 1, COLS - o.x), vwall: () => int(o.len, 1, ROWS - o.y) && int(o.w ?? 1, 1, COLS - o.x),
        door: () => STATES.includes(o.state) && (o.dir === "front" ? o.x < COLS - 1 : o.dir === "side"),
        thing: () => m.NAME_RE.test(o.sprite) && int(o.dy, 0, 7),
        guard: () => GUARDS.includes(o.kind) && o.path.length < 16 && o.path.every(([x, y]) => int(x, 0, COLS - 1) && int(y, 0, ROWS - 1)),
      }[o.type]();
      if (!ok) bad(`bad ${o.type}`);
    }
  }
  return out;
}
