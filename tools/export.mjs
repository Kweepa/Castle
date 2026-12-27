// node tools/export.mjs graphics.json rooms.json out.asm [--unchecked]
// Turns the editor's files into ACME data, using the editor's own encoder, and writes guide.bin beside it.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import * as m from "../editor/js/model.js";
import * as R from "../editor/js/rooms.js";
import { artCost } from "../editor/js/rooms.js";
import { checkWays } from "./ways.mjs";
import { packTexts, readTexts } from "./text.mjs";
import { loadMusic, packMusic } from "./music.mjs";

const [gfxPath, roomsPath, outPath] = process.argv.slice(2);
const gfx = JSON.parse(readFileSync(gfxPath)), castle = JSON.parse(readFileSync(roomsPath));
const die = (lines) => {
  console.error(lines.join("\n"));
  process.exit(1);
};
const unusable = [...m.problems(gfx), ...R.badRooms(castle)];
if (unusable.length) die(unusable);
R.upgrade(castle);
const faults = process.argv.includes("--unchecked") ? [] : R.checkRooms(castle.rooms, gfx.sprites, gfx.palettes.length, R.tuned(castle, "parts"));
if (faults.length) die(["Fix these in the room editor first:", ...faults.map((f) => `  ${f.room ? f.room.name + ": " : ""}${f.text}`)]);

if (!process.argv.includes("--unchecked")) for (const p of checkWays(castle.rooms, gfx.sprites, R.tuned(castle, "parts")).problems) console.log("Warning: " + p);

const artUsed = artCost(gfx.sprites, castle.rooms); // as the editor counts it
// The lock on the map is stored in the middle of 8 pixels, so that it can go in the middle of a doorway of 8 or 16
const lock = gfx.sprites.find((s) => s.name === R.LOCK);
if (lock?.w !== 4 || lock.h !== 6) die([`${R.LOCK} must be 4 x 6`]);
Object.assign(lock, { w: 8, rows: lock.rows.map((r) => `00${r}00`) });
const find = (n) => gfx.sprites.find((s) => s.name === n);
const sprites = R.numbered(gfx.sprites), id = (n) => sprites.findIndex((s) => s.name === n);
if (sprites.length > 127) die(["More than 127 sprites"]);
const bytesOf = (row) => Array.from({ length: row.length / 4 }, (_, i) => m.encodeByte(row.slice(i * 4, i * 4 + 4)));
const byRow = (s) => s.rows.flatMap(bytesOf);
const byColumn = (s) => [0, 1].flatMap((c) => s.rows.map((r) => bytesOf(r)[c])); // screen order, for wall cells
const hex = (b) => "$" + b.toString(16).padStart(2, "0");
const out = ["; Made by tools/export.mjs from the editor's files. Don't edit."];
const data = (label, bytes) => {
  out.push(`${label}:`);
  for (let i = 0; i < bytes.length; i += 24) out.push("\t!byte " + bytes.slice(i, i + 24).map(hex).join(","));
};
const table = (label, values) => out.push(`${label}:`, ...values.map((v) => `\t!byte ${v}`));

for (const n of ["dog_stand", "dog_run_a", "dog_run_b"]) if (find(n).w !== 16 || find(n).h !== 12) die([`${n} must be 16 x 12`]);
for (const n of [R.CAP, R.BRICK, R.MARK, "hud_heart", "hud_alarm", "item_kit", ...R.ITEMS]) if (find(n).w !== 8 || find(n).h !== 8) die([`${n} must be 8 x 8`]);
out.push("data_graphics:");
data("cell_cap", byColumn(find(R.CAP)));
data("cell_brick", byColumn(find(R.BRICK)));
// The figures are first, with three strips each in strips_of. The rest have an address and a size
const { strips, lists } = m.shareStrips(sprites), shared = (s) => lists.has(s.name), rest = sprites.slice(lists.size);
if (rest.some(shared) || lists.size > 85 || strips.length > 253) die(["Too many figures"]);
data("strips", strips.flatMap((rows) => rows.flatMap(bytesOf)));
data("strips_of", [...lists.values()].flatMap((l) => l.map((n, k) => n + 2 - k))); // use_sprite allows for this
const picture = (s) => sprites.indexOf(m.samePicture(sprites, s));
sprites.forEach((s, i) => { if (!shared(s) && picture(s) === i) data(`spr${i}`, m.isPacked(s) ? m.packLines(s) : byRow(s)); });
table("spr_lo", rest.map((s) => `<spr${picture(s)}`));
table("spr_hi", rest.map((s) => `>spr${picture(s)}`));
if (rest.some((s) => s.w > 28 || s.h > 31)) die(["Pictures can be up to 28 x 31 in the game"]);
data("spr_size", rest.map((s) => (s.w / 4) * 32 + s.h));
data("spr_flags", sprites.filter((s) => s.kind === "tile").map((s) => (s.solid ? 1 : 0) | (s.name === R.UP ? 2 : 0) | (s.name === R.DOWN ? 4 : 0)
  | (R.ITEMS.includes(s.name) ? 8 : 0) | (s.name === "fuse_box" ? 16 : 0)
  | (R.PUSHED.includes(s.name) ? 32 : 0)));
// Figures: three facings (0 down, 1 up, 2 side) each for prisoner, guard and officer.
const figure = (n, wide = false) => {
  const s = find(n);
  if (!s?.inGame || (s.w !== 8 && !(wide && s.w === 12)) || s.h !== 24) die([`The game needs ${n}, 8 x 24 pixels${wide ? " or 12 x 24" : ""}`]);
  return id(n);
};
const WHO = ["prisoner", "guard", "officer"], VIEWS = ["front", "back", "side"];
data("stand_art", WHO.flatMap((w) => VIEWS.map((v) => `${w}_${v}`)).map((n) => figure(n)));
data("aim_art", WHO.flatMap((w) => VIEWS.map((v) => `${w}_aim_${v}`)).map((n) => figure(n, true)));
const walks = WHO.flatMap((w) => ["down", "up", "side"].map((d) => `${w} walk ${d}`)).map((n) => {
  const a = gfx.anims.find((o) => o.name === n);
  if (!a?.frames.length) die([`The game needs an animation called "${n}"`]);
  return a;
});
data("item_spr", [...R.ITEMS, "item_kit"].map(id));
data("dog_art", ["dog_stand", "dog_run_a", "dog_run_b", "dog_run_a"].map(id));
data("walk_hold", walks.map((a) => a.hold));
data("walk_count", walks.map((a) => a.frames.length));
data("walk_first", walks.map((_, i) => walks.slice(0, i).reduce((n, a) => n + a.frames.length, 0)));
data("walk_frames", walks.flatMap((a) => a.frames.map((f) => figure(f.sprite) | (f.flip ? 0x80 : 0))));

data("palettes", gfx.palettes.flatMap((p) => p.colours.map((c) => c ^ 7)));
// The words. The game steps through them to the one it wants, so the status line's come first, and the rooms last
const words = readTexts(new URL("../assets/text.txt", import.meta.url));
const squares = Array.from({ length: gfx.palettes.length * R.MAP_H * R.MAP_W }, (_, k) =>
  R.roomAt(castle.rooms, Math.floor(k / (R.MAP_H * R.MAP_W)), k % R.MAP_W, Math.floor(k / R.MAP_W) % R.MAP_H));
const said = [...(castle.prisoners ?? R.NAMES).map((n, i) => [`WHO${i}`, n]), ...gfx.palettes.map((p, i) => [`FLOOR${i}`, p.name]),
  ["THE", "The "], ...words.map(([k, t]) => [k, k === "TITLE" ? " ".repeat(Math.max(0, 16 - (t.length >> 1))) + t : t]), ...(castle.talents ?? R.TALENTS).map((t, i) => [`TALENT${i}`, t]), ...squares.map((r, i) => [`ROOM${i}`, r?.name ?? "?"])];
const odd = said.filter(([k, t]) => !/^[A-Z]\w*$/.test(k) || !(k.startsWith("TALENT") ? R.isTalent(t) : /^[ -~]{1,30}$/.test(t)));
if (odd.length) die(odd.map(([k, t]) => `"${t}" (${k}) needs to be 1 to ${k.startsWith("TALENT") ? R.MAX_TALENT : 30} plain letters`));
const screens = words.findIndex(([k]) => k === "TITLE"), long = words.slice(0, screens).filter(([, t]) => t.length > R.MAX_NAME);
if (long.length) die(long.map(([k, t]) => `"${t}" (${k}) can have ${R.MAX_NAME} letters, to fit in the status line`));
writeFileSync(join(dirname(outPath), "guide.bin"), Buffer.from(R.guidePage(castle.guide ?? R.GUIDE, words.find(([k]) => k === "PRESS")[1]))); // for the loader
data("floor_col", gfx.palettes.map((p) => R.COLS - p.name.length)); // at the right of the status line
const texts = packTexts(said.map(([, t]) => t));
data("letters", texts.letters);
data("code_count", texts.count);
data("code_first", texts.first);
data("texts", texts.bytes);
for (const k of ["BY", "PRESS", "NEXT", "CHOOSE"]) out.push(`${k}_COL = ${(40 - said.find(([n]) => n === k)[1].length) >> 1}`); // in the middle, in teletext
said.forEach(([k], i) => { if (!/[A-Z][1-9]\d*$/.test(k)) out.push(`T_${k} = ${i}`); });

let music;
try { music = packMusic(loadMusic()); } catch (e) { die([e.message]); }
if (music.tunes.length !== gfx.palettes.length + 1) die([`music.txt has ${music.tunes.length} tunes for ${gfx.palettes.length} floors and the title`]);
out.push(`TITLE_TUNE = ${gfx.palettes.length}`);
out.push("data_music:");
music.tunes.forEach((bytes, i) => data(`tune${i}`, bytes));
table("tunes_lo", music.tunes.map((_, i) => `<tune${i}`));
table("tunes_hi", music.tunes.map((_, i) => `>tune${i}`));
out.push("!macro music_tables {"); // for the low code
data("m_lengths", music.lengths);
data("m_periods", music.periods);
out.push("}");

// For the map: a door to the east and the south, 2 bits each, then stairs up and down. $80 is for once he has been there.
// A door's bits are 2 if it isn't locked, 1 if it is, and 3 once it has been opened
const ways = (r) => r.objects.reduce((n, o) => n | (o.type === "door" ? ({ east: 0x20, south: 8 }[R.edgeOf(o)] ?? 0) * (R.STATES.indexOf(o.state) < 2 ? 2 : 1) : { [R.UP]: 4, [R.DOWN]: 2 }[o.sprite] ?? 0), 0);
out.push("!macro plan_table {"); // for init to copy
data("plan", squares.map((r) => (r ? ways(r) : 0)));
out.push("}");

// Every square of the map in turn, by floor, row and column
out.push("data_rooms:", "packed_rooms:");
const guards = castle.rooms.flatMap((r) => r.objects.filter((o) => o.type === "guard")).length;
squares.forEach((r, k) => data(`square${k}`, r ? R.packRoom(r, gfx.sprites) : [0]));
out.push("data_end:");
const starts = castle.rooms.flatMap((r) => (r.starts ?? []).map((p) => [r.floor, r.x, r.y, p.x * 8, R.feetToTop(p.y)]));
if (!starts.length) die(["Mark where the prisoners start"]);
while (starts.length < R.PRISONERS) starts.push(starts.at(-1));
["floor", "mx", "my", "x", "y"].forEach((n, k) => data(`start_${n}`, starts.map((s) => s[k])));
const lying = ["prisoner_fallen", "guard_fallen", "officer_fallen", "longjohns_fallen"].map(find);
if (lying.some((s) => s.w > 24 || s.h !== lying[0].h || s.h > 24)) die(["The four fallen figures must be the same height as each other, and no more than 24 x 24"]);
const bolted = castle.rooms.find((r) => r.bolted), constants = { BOLTED: bolted ? bolted.floor * R.MAP_W * R.MAP_H + bolted.y * R.MAP_W + bolted.x : 128, FIGURES: lists.size, BODY_H: lying[0].h, FLOORS: gfx.palettes.length, N_GUARDS: Math.min(R.MAX_GUARDS, Math.max(1, guards)), SPR_CHEST: id(R.CHEST), SPR_CHEST_OPEN: id(R.CHEST_OPEN),
  SPR_FUSE: id("fuse_box"), SPR_BARREL: id(R.BARREL), SPR_FOOD: id("item_food"), SPR_DOOR_FRONT: id("door_front_closed"), SPR_DOOR_SIDE: id("door_side_closed"), SPR_UP: id(R.UP), SPR_DOWN: id(R.DOWN), SPR_LOCK: id(R.LOCK), SPR_GLIDER: id(R.GLIDER), SPR_DIG: id(R.STONES), SPR_HEART: id("hud_heart"), SPR_ALARM: id("hud_alarm"), SPR_KIT: id("item_kit"), SPR_MARK: id(R.MARK), FIRST_PACKED: sprites.findIndex(m.isPacked), FIRST_TILE: sprites.findIndex((s) => s.kind === "tile"), TILE_BITS: R.tileBits(sprites), SPR_HANDS: figure("guard_hands_up"),
  SPR_PRISONER_DOWN: id("prisoner_fallen"), SPR_GUARD_DOWN: id("guard_fallen"), SPR_OFFICER_DOWN: id("officer_fallen"), SPR_JOHNS_DOWN: id("longjohns_fallen") };
const editors = { ART: artUsed }; // for build.py to tell the editor how much room there is
for (const [k, v] of [...Object.entries(constants), ...Object.entries(editors), ...R.tuningConstants(castle)]) out.push(`${k} = ${v}`);
writeFileSync(outPath, out.join("\n") + "\n");
