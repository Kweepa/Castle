import * as m from "./model.js";
import * as io from "./io.js";
import * as R from "./rooms.js";
import * as T from "./tidy.js";
import * as roomView from "./roomView.js";

const $ = (id) => document.getElementById(id);
const VIEWS = ["graphics", "rooms", "gameplay"];
const UPDATES_PER_SECOND = 25; // the game's target rate

let doc, castle;       // graphics.json and rooms.json
let saved = {};        // both as last saved
let view = "graphics", roomsUi;
let cur = "";          // selected sprite's name
let animIndex = 0;
let tool = "pencil", colour = 3, floor = 1; // Main: the source art's colours
let sel = null;        // {x, y, w, h} on the current sprite
let clip = null;       // copied rows
let float = null;      // {rows, at, block, base}: the selection as last moved or pasted, and what is beneath it
let undo = [], redo = [];
let playing = true, mockup = null;

const sprite = () => doc.sprites.find((s) => s.name === cur);
const byName = (n) => doc.sprites.find((s) => s.name === n);
const anim = () => doc.anims[animIndex];
const el = (t, props = {}, ...kids) => {
  const e = Object.assign(document.createElement(t), props);
  e.append(...kids);
  return e;
};

// ---- colours and drawing ----

const css = (n) => `rgb(${m.BBC_COLOURS[n].slice(1).join(",")})`;
function colours(dark = false, f = floor) {
  const c = doc.palettes[f].colours;
  return (dark ? m.darkened(c) : c).map(css);
}

function paint(ctx, rows, x, y, pal, transparent = false) {
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) {
      if (transparent && r[i] === "0") continue;
      ctx.fillStyle = pal[r[i]];
      ctx.fillRect(x + i, y + j, 1, 1);
    }
  });
}

function picture(rows, scale, pal = colours()) {
  const c = el("canvas", { width: rows[0].length, height: rows.length });
  c.style.width = rows[0].length * scale + "px";
  paint(c.getContext("2d"), rows, 0, 0, pal);
  return c;
}

const fit = (s, w, h, max) => Math.max(0.5, Math.min(max, Math.floor(Math.min(w / s.w, h / s.h))));

// ---- history ----

const state = () => JSON.stringify({ sprites: doc.sprites, anims: doc.anims, palettes: doc.palettes, prisoners: castle.prisoners, talents: castle.talents, guide: castle.guide, tuning: castle.tuning, rooms: castle.rooms });
const snapshot = () => ({ json: state(), cur, animIndex, view, where: roomsUi.where() });
const texts = () => ({ graphics: JSON.stringify(doc), rooms: JSON.stringify(castle) });

function record(before) {
  if (before.json === state()) return;
  undo.push(before);
  if (undo.length > 200) undo.shift();
  redo = [];
}

function edit(fn) {
  const before = snapshot();
  fn();
  record(before);
  refresh();
}

function travel(from, to) {
  if (!from.length || drag || roomsUi.busy()) return;
  to.push(snapshot());
  const s = from.pop();
  const { rooms, prisoners, talents, guide, tuning, ...graphics } = JSON.parse(s.json);
  Object.assign(doc, graphics);
  castle.prisoners = prisoners;
  castle.talents = talents;
  castle.guide = guide;
  if (tuning) castle.tuning = tuning; else delete castle.tuning;
  castle.rooms = rooms;
  view = s.view;
  roomsUi.restore(s.where);
  cur = s.cur;
  animIndex = s.animIndex;
  sel = null;
  refresh();
}

// ---- status and saving ----

let statusTimer;
function say(text, bad = false) {
  clearTimeout(statusTimer);
  $("status").textContent = text;
  $("status").classList.toggle("bad", bad);
  if (text) statusTimer = setTimeout(showDirty, bad ? 8000 : 4000);
}
const dirty = () => { const t = texts(); return t.graphics !== saved.graphics || t.rooms !== saved.rooms; };
function showDirty() {
  clearTimeout(statusTimer);
  $("status").classList.remove("bad");
  $("status").textContent = dirty() ? "Unsaved changes" : "All changes saved";
}

/** Start editing a document just read from disk. */
function adopt({ graphics: d, rooms }) {
  rooms ??= { format: "castle-rooms", version: 1, prisoners: null, rooms: [] };
  rooms.prisoners ??= [...R.NAMES];
  rooms.talents ??= [...R.TALENTS];
  rooms.guide ??= [...R.GUIDE];
  delete d.budgets; // there used to be a limit for each
  delete rooms.budget;
  R.upgrade(rooms);
  const bad = [...m.problems(d), ...R.badRooms(rooms)];
  if (bad.length) throw new Error(bad.slice(0, 3).join("; "));
  doc = d;
  castle = rooms;
  saved = texts();
  undo = [];
  redo = [];
  sel = null;
  cur = byName(cur) ? cur : doc.sprites[0].name;
  animIndex = Math.min(animIndex, Math.max(0, doc.anims.length - 1));
  roomsUi.home();
  measure();
}
addEventListener("focus", () => { if (doc) measure(); }); // it may have been built since

let saving = false;
async function save(force = false) {
  if (saving || drag || roomsUi.busy()) return;
  roomsUi.settle();
  const bad = [...m.problems(doc), ...R.badRooms(castle)];
  if (bad.length) return say(`Not saved. ${bad[0]}`, true);
  saving = true;
  try {
    const now = texts(), docs = {};
    if (now.graphics !== saved.graphics) docs.graphics = JSON.parse(now.graphics);
    if (now.rooms !== saved.rooms) docs.rooms = JSON.parse(now.rooms);
    if (!(await io.saveDocs(docs, force))) return $("dlg-conflict").showModal();
    saved = now;
    say("Saved");
  } catch (e) {
    say(`Not saved: ${e.message}`, true);
  } finally {
    saving = false;
  }
}

// ---- panels ----

function refresh() {
  document.body.dataset.view = view;
  for (const v of VIEWS) $("view-" + v).setAttribute("aria-pressed", v === view);
  if (view === "graphics") {
    renderList();
    renderCanvas();
    renderSide();
    renderAnim();
  }
  if (view === "gameplay") { renderNames(); renderGuide(); }
  roomsUi.refresh();
  renderBudget();
  $("undo").disabled = !undo.length;
  $("redo").disabled = !redo.length;
  showDirty();
}

// What each can really do, by his place in the list, whatever he's called or said to be good at (see src/castle.asm)
const REALLY = ["Picks locks without a key, searches faster, and is better with a cosh", "His uniform fools a guard for a moment, set under Tuning. On the others it's only good for the main gate",
  "Digs twice as fast, is heard less, and is better with a cosh", "Needs one glider part fewer", "Runs silently, and dogs don't bark at him"];
/** The Gameplay view: what the prisoners and floors are called, what's said of the prisoners, and how long things take. */
function renderNames() {
  const named = (art, name, set, note, rest = el("span", { className: "muted", textContent: note })) => {
    const box = el("input", { value: name, maxLength: m.MAX_SHORT, spellcheck: false, autocomplete: "off" });
    box.setAttribute("aria-label", note);
    box.onchange = () => {
      const v = box.value.trim();
      if (m.isShort(v)) return edit(() => set(v));
      box.value = name;
      say(`A name needs 1 to ${m.MAX_SHORT} plain letters`, true);
    };
    return el("div", { className: "named" }, art, box, rest);
  };
  const described = (i) => {
    const was = castle.talents[i], box = el("input", { value: was, maxLength: R.MAX_TALENT, autocomplete: "off" });
    box.setAttribute("aria-label", `What the game says of ${castle.prisoners[i]}`);
    box.onchange = () => {
      const v = box.value.trim();
      if (R.isTalent(v)) return edit(() => { castle.talents[i] = v; });
      box.value = was;
      say(`A description needs 1 to ${R.MAX_TALENT} plain letters`, true);
    };
    return el("div", { className: "described" }, box, el("span", { className: "muted", textContent: REALLY[i] }));
  };
  const figure = byName("prisoner_front");
  $("n-prisoners").replaceChildren(...castle.prisoners.map((n, i) =>
    named(el("span", {}, figure ? picture(figure.rows, 2) : ""), n, (v) => { castle.prisoners[i] = v; }, `Name of prisoner ${i + 1}`, described(i))));
  $("n-floors").replaceChildren(...doc.palettes.map((p, i) => {
    const blobs = [3, 1, 2].map((k) => { const b = el("span", { className: "blob" }); b.style.background = css(p.colours[k]); return b; });
    return named(el("span", {}, ...blobs), p.name, (v) => { p.name = v; }, ["The lowest floor", "Above that", "Above that", "The top"][i] ?? "");
  }).reverse()); // the top one at the top
  $("n-tuning").replaceChildren(...R.TUNING.map(([key, , label, usual, least, most, per, unit = "seconds"]) => {
    const now = R.tuned(castle, key), whole = per === 1 || unit !== "seconds";
    const box = el("input", { type: "number", min: least, max: most, step: whole ? 1 : 0.1, value: now });
    box.onchange = () => {
      const v = Math.round(Number(box.value) * 10) / 10;
      if (box.value !== "" && v >= least && v <= most && (!whole || Number.isInteger(v))) {
        return edit(() => {
          castle.tuning = { ...castle.tuning, [key]: v };
          if (v === usual) delete castle.tuning[key];
          if (!Object.keys(castle.tuning).length) delete castle.tuning;
        });
      }
      box.value = now;
      say(`${label}: ${whole ? "a whole number, " : ""}${least} to ${most}`, true);
    };
    return el("label", { className: "tuned" }, el("span", { textContent: label }), box,
      el("span", { className: "muted", textContent: `${unit}${now === usual ? "" : ` (was ${usual})`}` }));
  }));
}

// ---- the instructions ----

const guideLines = () => $("n-guide").value.split(/\r?\n/).map((l) => l.trimEnd());
/** The page as the Beeb would show it, and what's wrong with it. */
function showGuide(lines) {
  while (lines.length > 1 && !lines.at(-1)) lines.pop();
  const bad = R.badGuide(lines), page = R.guidePage(lines, "Press P"), rows = [];
  $("n-guide-bad").textContent = bad[0] ?? "";
  for (let y = 0; y < 25; y++) {
    const codes = page.slice(y * 40, y * 40 + 40), tall = codes[3] === 141, row = el("div", { className: tall ? "tall" : "" });
    if (tall && page[(y - 1) * 40 + 3] === 141) continue; // its lower half
    let colour = 7;
    for (const c of codes) {
      if (c > 128 && c < 136) colour = c - 128;
      const s = el("span", { textContent: c < 128 ? String.fromCharCode(c) : " " });
      s.style.color = css(colour);
      row.append(s);
    }
    rows.push(row);
  }
  $("n-guide-page").replaceChildren(...rows);
  return !bad.length;
}
function renderGuide() {
  const box = $("n-guide");
  const now = JSON.stringify(castle.guide);
  if (box.dataset.was !== now) box.value = castle.guide.join("\n"); // or leave what can't be used yet to be put right
  box.dataset.was = now;
  showGuide(guideLines());
}
$("n-guide").oninput = () => showGuide(guideLines());
$("n-guide").onchange = () => {
  const lines = guideLines();
  if (showGuide(lines)) return edit(() => { castle.guide = lines; });
  say("The instructions need putting right before they can be saved", true);
};

let space = null; // for sprites, tiles and rooms together, by the last build
function renderBudget() {
  const used = R.artCost(doc.sprites, castle.rooms), box = $("budget"), [sprites, tiles] = ["sprite", "tile"].map((k) => m.kindCost(doc.sprites, k));
  const parts = [["Sprites", sprites], ["Tiles", tiles], ["Rooms", used - sprites - tiles]];
  box.classList.toggle("over", space !== null && used > space);
  box.title = parts.map(([n, b]) => `${n} ${b}`).join(", ") + (space === null ? ". Build the game with run-beeb.bat to see how much room there is" : `: ${used} of ${space} bytes, by the last build`);
  if (space === null) return box.replaceChildren(`${used} bytes used`);
  box.replaceChildren(used > space ? `${used - space} bytes too many ` : `${space - used} bytes free `,
    el("meter", { min: 0, max: space, high: space * 0.98, optimum: 0, value: used }));
}
async function measure() {
  space = await io.roomForArt();
  if (doc) renderBudget();
}

let listCur = "";
const folded = new Set(); // groups of sprites shut up in the list
function renderList() {
  const nav = $("list"), groups = [...new Set(doc.sprites.map((s) => s.group))];
  const top = nav.scrollTop;
  if (listCur !== cur) folded.delete(sprite().group); // chosen from somewhere else
  nav.replaceChildren(...groups.flatMap((g) => {
    const items = doc.sprites.filter((s) => s.group === g);
    const total = items.filter((s) => s.inGame).reduce((n, s) => n + m.storedCost(s), 0);
    const shut = folded.has(g);
    const fold = el("button", { className: "fold", title: shut ? "Show these sprites" : "Hide these sprites" }, el("i", { textContent: shut ? "▸" : "▾" }), g);
    fold.setAttribute("aria-expanded", !shut);
    fold.dataset.group = g;
    fold.onclick = () => {
      if (!folded.delete(g)) folded.add(g);
      renderList();
      [...nav.querySelectorAll(".fold")].find((b) => b.dataset.group === g).focus();
    };
    return [el("h2", {}, fold, el("span", { textContent: `${total} bytes` })), ...(shut ? [] : items).map((s) => {
      const b = el("button", { className: "item" + (s.inGame ? "" : " out"), title: s.name },
        el("span", { className: "thumb" }, picture(s.rows, fit(s, 36, 30, 2))), el("span", { textContent: s.name }));
      b.setAttribute("aria-pressed", s.name === cur);
      b.onclick = () => select(s.name);
      return b;
    })];
  }));
  nav.scrollTop = top;
  if (listCur !== cur) nav.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: "nearest" });
  listCur = cur;
  $("groups").replaceChildren(...groups.map((g) => el("option", { value: g })));
}

function select(name) {
  cur = name;
  sel = null;
  refresh();
}

/** The colours of floor F, in BOX: a row of the Beeb's eight, dark to bright, for each. Both views have them. */
function renderPalette(box, f) {
  const c = doc.palettes[f].colours, order = m.BBC_COLOURS.map((_, n) => n).sort((a, b) => m.BRIGHTNESS[a] - m.BRIGHTNESS[b]);
  box.replaceChildren(...[["Light", 3], ["Solid", 1], ["Shadow", 2]].map(([name, i]) => {
    const set = (n) => {
      edit(() => { c[i] = n; });
      box.querySelector(`[data-pick="${i} ${n}"]`).focus();
    };
    return el("div", { className: "colours" }, el("span", {}, name), ...order.map((n) => {
      const b = el("button", { className: "chip", title: m.BBC_COLOURS[n][0], onclick: () => set(n) });
      b.style.background = css(n);
      b.dataset.pick = `${i} ${n}`;
      b.setAttribute("aria-label", `${name}: ${m.BBC_COLOURS[n][0]}`);
      b.setAttribute("aria-pressed", c[i] === n);
      return b;
    }));
  }));
  const [, solid, shadow, light] = c.map((n) => m.BRIGHTNESS[n]);
  if (!(shadow < solid && solid < light)) {
    box.append(el("p", { className: "muted", textContent: "The shading only works when the shadow is the darkest and the light the brightest. "
      + "From dark to bright: blue, red, magenta, green, cyan, yellow, white." }));
  }
}

function renderSide() {
  const s = sprite();
  $("floor").replaceChildren(...doc.palettes.map((p, i) => el("option", { value: i, textContent: p.name, selected: i === floor })));
  const k = fit(s, 100, 80, 3);
  const looks = [["Lights on", false], ["Lights off", true]];
  $("looks").replaceChildren(...looks.map(([name, dark]) =>
    el("figure", {}, el("div", {}, picture(s.rows, k, colours(dark))), el("figcaption", { textContent: name }))));
  if (s.kind === "tile" && s.w <= 16 && s.h <= 16) {
    const row = s.rows.map((r) => r.repeat(Math.ceil(32 / s.w)));
    const rows = Array(Math.ceil(24 / s.h)).fill(row).flat();
    $("looks").append(el("figure", {}, el("div", {}, picture(rows, 3)), el("figcaption", { textContent: "Repeated" })));
  }
  renderPalette($("palette"), floor);
  $("p-name").value = s.name;
  $("p-group").value = s.group;
  $("p-kind").value = s.kind;
  $("p-w").value = s.w;
  $("p-h").value = s.h;
  $("p-game").checked = s.inGame;
  $("p-solid").checked = !!s.solid;
  $("p-solid").disabled = s.kind !== "tile";
  $("p-bytes").textContent = `${m.storedCost(s)} bytes${s.inGame ? "" : ", not counted"}`;
  $("restore").disabled = !s.source || !mockup;
  $("del").disabled = doc.sprites.length < 2;
}

// ---- the big canvas ----

const canvas = $("canvas");
let drag = null, ghost = "";

function renderTools() {
  document.querySelectorAll("[data-tool]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tool === tool));
  const names = doc.palettes[floor].colours.map((c) => m.BBC_COLOURS[c][0]);
  $("colours").replaceChildren(...colours().map((c, i) => {
    const b = el("button", { className: "swatch", textContent: i, title: `${names[i]} (${i})` });
    b.style.background = c;
    b.setAttribute("aria-label", names[i]);
    b.setAttribute("aria-pressed", i === colour);
    b.onclick = () => { colour = i; renderTools(); };
    return b;
  }));
  const s = sprite();
  if (!byName(ghost)) ghost = "";
  const groups = [s.group, ...new Set(doc.sprites.map((o) => o.group))].filter((g, i, a) => a.indexOf(g) === i); // this one's first
  $("ghost").replaceChildren(el("option", { value: "", textContent: "none" }), ...groups.map((g) => el("optgroup", { label: g },
    ...doc.sprites.filter((o) => o.group === g).map((o) => el("option", { value: o.name, textContent: o.name, selected: o.name === ghost })))));
  $("paste").disabled = !clip;
}

const GAP = 4; // pixels between the sprite and its ghost
let zoom = 1, top = 0; // screen pixels to one of the sprite's, and where its first line is on the canvas
function renderCanvas() {
  renderTools();
  const s = sprite(), g = byName(ghost), stage = $("stage");
  const w = s.w + (g ? GAP + g.w : 0), h = Math.max(s.h, g?.h ?? 0); // both stand on the same line
  const z = zoom = Math.max(4, Math.min(28, Math.floor(Math.min((stage.clientWidth - 24) / w, (stage.clientHeight - 12) / h))));
  top = h - s.h;
  canvas.width = w * z;
  canvas.height = h * z;
  const c = canvas.getContext("2d"), pal = colours();
  c.save();
  c.scale(z, z);
  if (g) paint(c, g.rows, s.w + GAP, h - g.h, pal);
  c.translate(0, top);
  paint(c, s.rows, 0, 0, pal);
  c.restore();
  c.translate(0, top * z);
  for (let x = 0; x <= s.w; x++) {
    c.fillStyle = x % 4 ? "#ffffff1c" : "#ffffff66"; // brighter every byte
    c.fillRect(Math.min(x * z, s.w * z - 1), 0, 1, s.h * z);
  }
  for (let y = 0; y <= s.h; y++) {
    c.fillStyle = y % 8 ? "#ffffff1c" : "#ffffff66"; // brighter every character row
    c.fillRect(0, Math.min(y * z, s.h * z - 1), s.w * z, 1);
  }
  if (sel) {
    c.lineWidth = 2;
    c.strokeStyle = "#000";
    c.strokeRect(sel.x * z + 1, sel.y * z + 1, sel.w * z - 2, sel.h * z - 2);
    c.setLineDash([5, 5]);
    c.strokeStyle = "#fff";
    c.strokeRect(sel.x * z + 1, sel.y * z + 1, sel.w * z - 2, sel.h * z - 2);
  }
}

function pixelAt(e, clamp = false) {
  const s = sprite(), r = canvas.getBoundingClientRect();
  let x = Math.floor((e.clientX - r.left) / zoom), y = Math.floor((e.clientY - r.top) / zoom) - top;
  if (clamp) {
    x = Math.max(0, Math.min(s.w - 1, x));
    y = Math.max(0, Math.min(s.h - 1, y));
  }
  return [x, y];
}
const inside = (x, y) => sel && x >= sel.x && y >= sel.y && x < sel.x + sel.w && y < sel.y + sel.h;
const without = (rows, q) => m.paste(rows, m.blank(q.w, q.h), q.x, q.y);
/** The selection picked up, and what's left without it: what it was last put down on, or black. */
function lift(s) {
  const { block, base } = float?.rows === s.rows && float.at === sel ? float : { block: m.crop(s.rows, sel.x, sel.y, sel.w, sel.h), base: without(s.rows, sel) };
  return { from: { ...sel }, block, base };
}

canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointerdown", (e) => {
  if (drag || (e.button !== 0 && e.button !== 2)) return;
  document.activeElement?.blur();
  const s = sprite(), g = byName(ghost), [px, py] = pixelAt(e), [x, y] = pixelAt(e, true);
  const out = px !== x || py !== y; // on the ghost, or beside it
  if (e.altKey) {
    const p = out ? g?.rows[py + top - Math.max(s.h, g.h) + g.h]?.[px - s.w - GAP] : s.rows[y][x];
    if (p !== undefined) colour = +p;
    return renderTools();
  }
  if (out && tool !== "select") return;
  canvas.setPointerCapture(e.pointerId);
  const ink = e.button === 2 ? 0 : colour;
  drag = { before: snapshot(), tool, x, y, lx: x, ly: y, ink, base: s.rows };
  if (tool === "pencil" || tool === "line") s.rows = m.setPixels(s.rows, [[x, y]], ink);
  if (tool === "fill") s.rows = m.fill(s.rows, x, y, ink);
  if (tool === "select") {
    if (inside(x, y)) {
      Object.assign(drag, { tool: "move" }, lift(s));
    } else sel = null;
  }
  renderCanvas();
});
canvas.addEventListener("pointermove", (e) => {
  const s = sprite();
  if (!drag) {
    const [x, y] = pixelAt(e, true), b = x & ~3;
    const hex = m.encodeByte(s.rows[y].slice(b, b + 4)).toString(16).toUpperCase().padStart(2, "0");
    $("readout").textContent = `x ${x}  y ${y}  byte &${hex}   ·   ` + (tool !== "select" ? "right-click draws black, Alt-click picks a colour"
      : sel ? `${sel.w} × ${sel.h} selected: drag it or use the arrows to move it, Ctrl+C copies, Ctrl+V pastes, Delete clears, Esc lets go` : "drag out a rectangle, or Ctrl+A for all");
    return;
  }
  const [x, y] = pixelAt(e, drag.tool !== "pencil");
  if (drag.tool === "pencil") s.rows = m.setPixels(s.rows, m.linePoints(drag.lx, drag.ly, x, y), drag.ink);
  if (drag.tool === "line") s.rows = m.setPixels(drag.base, m.linePoints(drag.x, drag.y, x, y), drag.ink);
  if (drag.tool === "select" && (sel || x !== drag.x || y !== drag.y)) {
    sel = { x: Math.min(x, drag.x), y: Math.min(y, drag.y), w: Math.abs(x - drag.x) + 1, h: Math.abs(y - drag.y) + 1 };
  }
  if (drag.tool === "move") moveTo(s, drag, x - drag.x, y - drag.y);
  drag.lx = x;
  drag.ly = y;
  renderCanvas();
});
function moveTo(s, d, dx, dy) {
  // The marquee stays on the sprite; keep at least its own size inside.
  const x = Math.max(0, Math.min(s.w - d.from.w, d.from.x + dx)), y = Math.max(0, Math.min(s.h - d.from.h, d.from.y + dy));
  sel = { ...d.from, x, y };
  s.rows = m.paste(d.base, d.block, x, y);
  float = { rows: s.rows, at: sel, block: d.block, base: d.base };
}
const endDrag = () => {
  if (!drag) return;
  const d = drag;
  drag = null;
  record(d.before);
  refresh();
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

/** Apply a same-size change to the selection, or to the whole sprite. */
function change(fn) {
  edit(() => {
    const s = sprite();
    s.rows = sel ? m.paste(s.rows, fn(m.crop(s.rows, sel.x, sel.y, sel.w, sel.h)), sel.x, sel.y) : fn(s.rows);
  });
}
function arrow(dx, dy) {
  if (!sel) return change((r) => m.nudge(r, dx, dy));
  edit(() => {
    const s = sprite();
    moveTo(s, lift(s), dx, dy);
  });
}
function copy() {
  const s = sprite();
  clip = sel ? m.crop(s.rows, sel.x, sel.y, sel.w, sel.h) : s.rows;
  renderTools();
  say(`Copied ${clip[0].length} × ${clip.length} pixels. Paste puts them on this sprite or another`);
}
/** Clear the selection, back to what it was put down on if it has just been moved or pasted, or the whole sprite. */
function erase() {
  if (!sel) return change((r) => m.blank(r[0].length, r.length));
  edit(() => { const s = sprite(); s.rows = lift(s).base; });
}
function cut() {
  copy();
  const text = $("status").textContent;
  erase();
  say(text.replace("Copied", "Cut"));
}
function selectAll() {
  tool = "select";
  sel = { x: 0, y: 0, w: sprite().w, h: sprite().h };
  renderCanvas();
}
function pasteClip() {
  if (!clip) return;
  edit(() => {
    const s = sprite();
    const w = Math.min(clip[0].length, s.w), h = Math.min(clip.length, s.h);
    const x = Math.min(sel?.x ?? 0, s.w - w), y = Math.min(sel?.y ?? 0, s.h - h);
    const base = s.rows, block = m.crop(clip, 0, 0, w, h);
    s.rows = m.paste(base, block, x, y);
    sel = { x, y, w, h };
    float = { rows: s.rows, at: sel, block, base };
    tool = "select";
  });
}

// ---- sprite actions ----

function freeName(base) {
  base = base.slice(0, 28);
  let n = base;
  for (let i = 2; byName(n); i++) n = `${base}_${i}`;
  return n;
}
function insert(s) {
  edit(() => {
    const at = doc.sprites.findLastIndex((o) => o.group === s.group);
    doc.sprites.splice(at < 0 ? doc.sprites.length : at + 1, 0, s);
    cur = s.name;
    sel = null;
  });
}
function rename() {
  const to = $("p-name").value.trim(), from = cur;
  if (to === from) return;
  if (!m.NAME_RE.test(to)) {
    say("Names use a-z, 0-9 and _, start with a letter, and are 32 characters at most", true);
  } else if (byName(to)) say(`${to} already exists`, true);
  else {
    return edit(() => {
      sprite().name = to;
      for (const a of doc.anims) for (const f of a.frames) if (f.sprite === from) f.sprite = to;
      for (const r of castle.rooms) for (const o of r.objects) if (o.sprite === from) o.sprite = to;
      if (ghost === from) ghost = to;
      cur = to;
    });
  }
  $("p-name").value = from;
}
function setSize() {
  const w = Math.max(4, Math.min(m.MAX_W, Math.ceil((+$("p-w").value || 4) / 4) * 4));
  const h = Math.max(1, Math.min(m.MAX_H, Math.round(+$("p-h").value || 1)));
  edit(() => {
    const s = sprite();
    s.rows = m.resize(s.rows, w, h);
    s.w = w;
    s.h = h;
    sel = null;
  });
}

// ---- animation ----

function renderAnim() {
  const a = anim();
  $("anim").replaceChildren(...doc.anims.map((o, i) => el("option", { value: i, textContent: o.name, selected: i === animIndex })));
  for (const id of ["a-hold", "a-dx", "a-add", "a-rename", "a-del"]) $(id).disabled = !a;
  $("a-hold").value = a?.hold ?? "";
  $("a-dx").value = a?.dx ?? "";
  $("frames").replaceChildren(...(a?.frames ?? []).map((f, i) => {
    const s = byName(f.sprite);
    const btn = (text, label, fn, off = false) => {
      const b = el("button", { textContent: text, title: label, disabled: off, onclick: () => edit(fn) });
      b.setAttribute("aria-label", label);
      return b;
    };
    const pic = el("div", {}, picture(f.flip ? m.flipH(s.rows) : s.rows, fit(s, 72, 48, 2)));
    pic.style.cursor = "pointer";
    pic.title = `Edit ${f.sprite}`;
    pic.onclick = () => select(f.sprite);
    const swapWith = (j) => () => { [a.frames[i], a.frames[j]] = [a.frames[j], a.frames[i]]; };
    return el("div", { className: "frame" }, pic, el("div", {},
      btn("‹", "Move earlier", swapWith(i - 1), i === 0), btn("↔", "Mirror this frame", () => { f.flip = !f.flip; }),
      btn("×", "Remove frame", () => { a.frames.splice(i, 1); }), btn("›", "Move later", swapWith(i + 1), i === a.frames.length - 1)));
  }));
}

let updates = 0, lastTime = 0, owed = 0;
function tick(now) {
  requestAnimationFrame(tick);
  if (playing) owed = Math.min(5, owed + ((now - lastTime) * UPDATES_PER_SECOND) / 1000);
  lastTime = now;
  updates += Math.floor(owed);
  owed %= 1;
  const a = anim(), left = $("a-left").checked;
  for (const id of ["lane-lit", "lane-dark"]) {
    const cv = $(id), c = cv.getContext("2d");
    c.clearRect(0, 0, cv.width, cv.height);
    if (!a?.frames.length) continue;
    const f = a.frames[Math.floor(updates / a.hold) % a.frames.length], s = byName(f.sprite);
    if (!s) continue;
    const rows = f.flip !== left ? m.flipH(s.rows) : s.rows;
    const span = cv.width + s.w, walked = (updates * a.dx) % span;
    const x = !a.dx ? (cv.width - s.w) >> 1 : left ? cv.width - walked : walked - s.w;
    paint(c, rows, x, cv.height - 4 - s.h, colours(id === "lane-dark"), true);
  }
}

function askText(label, value = "") {
  const d = $("dlg-text");
  $("t-label").textContent = label;
  $("t-value").value = value;
  d.returnValue = "";
  d.showModal();
  $("t-value").select();
  return new Promise((done) => d.addEventListener("close",
    () => done(d.returnValue === "ok" ? $("t-value").value.trim() : ""), { once: true }));
}

// ---- PNG import ----

let sheet = null, box = null, boxStart = null;

async function readImage(blob) {
  const bmp = await createImageBitmap(blob);
  const c = el("canvas", { width: bmp.width, height: bmp.height });
  const g = c.getContext("2d");
  g.drawImage(bmp, 0, 0);
  return { canvas: c, pixels: g.getImageData(0, 0, c.width, c.height) };
}
function renderSheet() {
  const z = +$("i-zoom").value, c = $("i-canvas"), g = c.getContext("2d");
  c.width = sheet.canvas.width * z;
  c.height = sheet.canvas.height * z;
  g.imageSmoothingEnabled = false;
  g.drawImage(sheet.canvas, 0, 0, c.width, c.height);
  if (box) {
    g.strokeStyle = "#fff";
    g.strokeRect(box.x * z - 0.5, box.y * z - 0.5, box.w * z + 1, box.h * z + 1);
  }
  const ok = box && box.w <= m.MAX_W && box.h <= m.MAX_H;
  $("i-add").disabled = !ok;
  $("i-info").textContent = !box ? "Nothing selected"
    : `${box.w} × ${box.h} at ${box.x}, ${box.y}${ok ? "" : `. Too big: the limit is ${m.MAX_W} × ${m.MAX_H}`}`;
}
const sheetAt = (e) => {
  const c = $("i-canvas"), r = c.getBoundingClientRect(), { width: w, height: h } = sheet.canvas;
  return [Math.max(0, Math.min(w - 1, Math.floor(((e.clientX - r.left) / r.width) * w))),
    Math.max(0, Math.min(h - 1, Math.floor(((e.clientY - r.top) / r.height) * h)))];
};
$("i-canvas").onpointerdown = (e) => {
  $("i-canvas").setPointerCapture(e.pointerId);
  boxStart = sheetAt(e);
  box = null;
  renderSheet();
};
$("i-canvas").onpointermove = (e) => {
  if (!boxStart) return;
  const [x, y] = sheetAt(e), [a, b] = boxStart;
  box = { x: Math.min(a, x), y: Math.min(b, y), w: Math.abs(x - a) + 1, h: Math.abs(y - b) + 1 };
  renderSheet();
};
$("i-canvas").onpointerup = $("i-canvas").onpointercancel = () => { boxStart = null; };
$("i-zoom").onchange = renderSheet;
$("i-file").onchange = async () => {
  const f = $("i-file").files[0];
  if (!f) return;
  try {
    sheet = await readImage(f);
    box = null;
    renderSheet();
  } catch {
    $("i-info").textContent = "That file isn't a readable image";
  }
};
$("i-add").onclick = () => {
  const name = $("i-name").value.trim();
  if (!m.NAME_RE.test(name)) {
    $("i-info").textContent = "Names use a-z, 0-9 and _, and start with a letter";
    return;
  }
  const rows = m.cutImage(sheet.pixels, box);
  const s = { name: freeName(name), kind: "sprite", group: "Imported", w: rows[0].length, h: rows.length, inGame: true };
  if (sheet === mockup) s.source = { ...box, flip: false };
  insert({ ...s, rows });
  $("i-info").textContent = `Added ${s.name}`;
};
$("i-close").onclick = () => $("dlg-import").close();
$("import").onclick = () => {
  sheet ??= mockup;
  if (!sheet) return say("castlewolf_beeb.png could not be read", true);
  $("dlg-import").showModal();
  renderSheet();
};

// ---- wiring ----

$("undo").onclick = () => travel(undo, redo);
$("redo").onclick = () => travel(redo, undo);
$("save").onclick = () => save();
document.querySelectorAll("[data-tool]").forEach((b) => { b.onclick = () => setTool(b.dataset.tool); });
function setTool(t) {
  tool = t;
  if (t !== "select") sel = null;
  renderCanvas();
}
$("cut").onclick = cut;
$("copy").onclick = copy;
$("paste").onclick = pasteClip;
$("fliph").onclick = () => change(m.flipH);
$("flipv").onclick = () => change(m.flipV);
$("ghost").onchange = () => { ghost = $("ghost").value; renderCanvas(); };
$("floor").onchange = () => { floor = +$("floor").value; refresh(); };
$("p-name").onchange = rename;
$("p-group").onchange = () => edit(() => { sprite().group = $("p-group").value.trim() || "Other"; });
$("p-kind").onchange = () => edit(() => { sprite().kind = $("p-kind").value; });
$("p-game").onchange = () => edit(() => { sprite().inGame = $("p-game").checked; });
$("p-solid").onchange = () => edit(() => {
  if ($("p-solid").checked) sprite().solid = true;
  else delete sprite().solid;
});
$("p-w").onchange = $("p-h").onchange = setSize;
$("new").onclick = () => {
  const { w, h, kind, group } = sprite();
  insert({ name: freeName("new_sprite"), kind, group, w, h, inGame: true, rows: m.blank(w, h) });
};
$("dup").onclick = () => {
  const s = structuredClone(sprite());
  delete s.source;
  insert({ ...s, name: freeName(s.name + "_copy") });
};
$("del").onclick = () => {
  const gone = cur, used = castle.rooms.filter((r) => r.objects.some((o) => o.sprite === gone)).length;
  edit(() => {
    for (const r of castle.rooms) r.objects = r.objects.filter((o) => o.sprite !== gone);
    const i = doc.sprites.findIndex((s) => s.name === gone);
    doc.sprites.splice(i, 1);
    for (const a of doc.anims) a.frames = a.frames.filter((f) => f.sprite !== gone);
    cur = doc.sprites[Math.min(i, doc.sprites.length - 1)].name;
    sel = null;
  });
  say(`Deleted ${gone}${used ? `, and from ${used} room${used > 1 ? "s" : ""}` : ""}. Undo brings it back`);
};
$("restore").onclick = () => edit(() => {
  const s = sprite(), rows = m.cutImage(mockup.pixels, s.source);
  s.rows = m.resize(rows, s.w, s.h);
  sel = null;
});

$("anim").onchange = () => { animIndex = +$("anim").value; updates = 0; renderAnim(); };
$("a-hold").onchange = () => edit(() => { anim().hold = Math.max(1, Math.min(50, Math.round(+$("a-hold").value || 1))); });
$("a-dx").onchange = () => edit(() => { anim().dx = Math.max(0, Math.min(8, Math.round(+$("a-dx").value || 0))); });
$("play").onclick = () => { playing = !playing; $("play").textContent = playing ? "Pause" : "Play"; };
$("a-add").onclick = () => edit(() => { anim().frames.push({ sprite: cur, flip: false }); });
$("a-new").onclick = async () => {
  const name = await askText("Animation name");
  if (!name) return;
  edit(() => {
    doc.anims.push({ name, hold: 4, dx: 0, frames: [{ sprite: cur, flip: false }] });
    animIndex = doc.anims.length - 1;
  });
};
$("a-rename").onclick = async () => {
  const a = anim(), name = await askText("Animation name", a.name);
  if (name) edit(() => { a.name = name; });
};
$("a-del").onclick = () => {
  const { name } = anim();
  edit(() => {
    doc.anims.splice(animIndex, 1);
    animIndex = Math.max(0, Math.min(animIndex, doc.anims.length - 1));
  });
  say(`Deleted ${name}. Undo brings it back`);
};

$("c-mine").onclick = () => { $("dlg-conflict").close(); save(true); };
$("c-theirs").onclick = async () => {
  $("dlg-conflict").close();
  try {
    adopt(await io.reloadDocs());
    refresh();
  } catch (e) {
    say(`Couldn't load it: ${e.message}`, true);
  }
};
$("c-cancel").onclick = () => $("dlg-conflict").close();

document.addEventListener("keydown", (e) => {
  if (!doc || document.querySelector("dialog[open]")) return;
  const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k === "s") {
    e.preventDefault();
    document.activeElement?.blur(); // commits a half-typed field first
    return save();
  }
  if (e.target.matches("input, select, textarea")) return;
  const history = ctrl && { z: () => (e.shiftKey ? travel(redo, undo) : travel(undo, redo)), y: () => travel(redo, undo) }[k];
  const act = history || (view === "gameplay" ? null : view === "rooms" ? roomsUi.key(k, ctrl) : ctrl
    ? { a: selectAll, c: copy, x: cut, v: pasteClip }[k]
    : { p: () => setTool("pencil"), l: () => setTool("line"), f: () => setTool("fill"), s: () => setTool("select"),
        h: () => change(m.flipH), v: () => change(m.flipV),
        delete: () => sel && erase(), escape: () => { sel = null; renderCanvas(); },
        arrowleft: () => arrow(-1, 0), arrowright: () => arrow(1, 0), arrowup: () => arrow(0, -1), arrowdown: () => arrow(0, 1),
        0: () => pick(0), 1: () => pick(1), 2: () => pick(2), 3: () => pick(3) }[k]);
  if (!act) return;
  e.preventDefault();
  if (!drag && !roomsUi.busy()) act();
});
function pick(n) { colour = n; renderTools(); }

window.addEventListener("beforeunload", (e) => { if (doc && dirty()) e.preventDefault(); });
new ResizeObserver(() => doc && view === "graphics" && renderCanvas()).observe($("stage"));
new ResizeObserver(() => doc && view === "rooms" && roomsUi.renderCanvas()).observe($("r-stage"));
for (const v of VIEWS) $("view-" + v).onclick = () => { view = v; refresh(); };

roomsUi = roomView.create({
  el, picture, fit, paint, edit, say, snapshot, record, refresh,
  sprites: () => doc.sprites, rooms: () => castle.rooms, palettes: () => doc.palettes, parts: () => R.tuned(castle, "parts"),
  colours: (f, dark) => colours(dark, f),
  renderPalette,
  rgb: (f, dark) => (dark ? m.darkened(doc.palettes[f].colours) : doc.palettes[f].colours).map((n) => m.BBC_COLOURS[n].slice(1)),
});

// ---- opening the project folder ----

async function start(dir) {
  adopt(await io.openProject(dir));
  mockup = await io.mockupFile().then(readImage).catch(() => null);
  document.body.classList.remove("closed");
  refresh();
  requestAnimationFrame(tick);
}

const remembered = await io.storedProject();
function showGate(stored) {
  $("g-text").textContent = stored
    ? `The browser needs your permission to read and write the ${stored.name} folder.`
    : "Choose the Castle folder, the one that contains castlewolf_beeb.png. The editor saves to the assets folder inside it.";
  $("g-ok").textContent = stored ? `Allow ${stored.name}` : "Open Castle folder…";
  $("g-other").hidden = !stored;
  if (!$("dlg-gate").open) $("dlg-gate").showModal();
}
async function pass(getDir) {
  $("g-error").textContent = "";
  try {
    const dir = await getDir();
    if (!dir) return;
    await start(dir);
    $("dlg-gate").close();
  } catch (e) {
    $("g-error").textContent = e.message;
  }
}
$("g-ok").onclick = () => pass(async () => {
  if (!remembered) return io.pickProject();
  if (await io.askPermission(remembered)) return remembered;
  throw new Error("Permission wasn't given");
});
$("g-other").onclick = () => pass(io.pickProject);
$("dlg-gate").oncancel = (e) => e.preventDefault(); // nothing to show until a folder is open

if (remembered && (await io.isAllowed(remembered))) {
  await start(remembered).catch((e) => {
    showGate(remembered);
    $("g-error").textContent = e.message;
  });
} else showGate(remembered);
