// The Rooms view. main.js owns the documents, undo and saving; it passes them in as `app`.
import * as m from "./model.js";
import * as R from "./rooms.js";
import * as T from "./tidy.js";

export function create(app) {
  const $ = (id) => document.getElementById(id);
  const { el, picture, say } = app;
  const edit = (fn) => app.edit(() => { fn(); tidy(); });
  let loose = false; // pasted, or being moved by keys: tidied once it's let go, or it would join what it passes
  const editLoose = (fn) => app.edit(() => { fn(); loose = true; });
  const canvas = $("r-canvas"), EDGE = 16; // pixels of the next rooms shown around this one
  let floor = 0, mx = 0, my = 0;           // the map square being edited
  let tool = { type: "select" };
  let picked = null;                       // index of the selected object in room().objects, or -1 - n for start n
  let many = [];                           // indexes of several objects selected together
  let drag = null, hover = null, clip = null, faults = [], zoom = 2;

  const rooms = () => app.rooms();
  const room = () => R.roomAt(rooms(), floor, mx, my);
  const find = (n) => app.sprites().find((s) => s.name === n);
  const object = () => (picked === null || picked < 0 ? null : room()?.objects[picked]);
  const group = () => many.map((i) => room()?.objects[i]).filter(Boolean);
  /** All that's selected and can be copied: one object or several. */
  const chosen = () => (object() ? [object()] : group());
  const startAt = () => (picked === null || picked >= 0 ? undefined : room()?.starts?.[-1 - picked]);
  const allStarts = () => rooms().flatMap((r) => r.starts ?? []);
  const label = (o) => ({ hwall: "Wall across", vwall: "Solid wall", door: "Door",
    thing: o.sprite, guard: o.kind }[o.type]);

  function go(f, x, y) {
    settle();
    if (f !== floor || x !== mx || y !== my) { picked = null; many = []; }
    [floor, mx, my] = [f, x, y];
    app.refresh();
  }
  /** Open on the prisoner's cell. */
  function home() {
    const r = rooms().find((q) => q.starts?.length) ?? rooms()[0];
    if (r) [floor, mx, my] = [r.floor, r.x, r.y];
    picked = null;
  }

  // ---- drawing ----

  function image(r, dark = false) {
    const c = el("canvas", { width: R.W, height: R.H }), g = c.getContext("2d");
    const pal = app.rgb(r.floor, dark), px = R.renderRoom(r, find).pixels, d = g.createImageData(R.W, R.H);
    for (let i = 0; i < px.length; i++) d.data.set([...pal[px[i]], 255], i * 4);
    g.putImageData(d, 0, 0);
    return c;
  }
  const figure = (g, name, x, y, pal) => {
    const s = find(name);
    if (s) app.paint(g, s.rows, x * 8 - ((s.w - 8) >> 1), y * 8 + 8 - s.h, pal, true);
  };
  const SIDES = { "r-north": [0, -1], "r-south": [0, 1], "r-west": [-1, 0], "r-east": [1, 0] };
  const ARROWS = 72; // screen pixels for the arrows on both sides
  const step = (dx, dy) => { if (mx + dx >= 0 && mx + dx < R.MAP_W && my + dy >= 0 && my + dy < R.MAP_H) go(floor, mx + dx, my + dy); };
  const GUARD_ART = { guard: "guard_front", officer: "officer_front", dog: "dog_stand" };

  function renderCanvas() {
    const r = room(), stage = $("r-stage");
    for (const [id, [dx, dy]] of Object.entries(SIDES)) {
      const b = $(id), n = R.roomAt(rooms(), floor, mx + dx, my + dy), on = mx + dx >= 0 && my + dy >= 0 && mx + dx < R.MAP_W && my + dy < R.MAP_H;
      b.style.visibility = on ? "" : "hidden";
      b.classList.toggle("none", !n);
      b.title = n ? `Go to ${n.name}` : "Go to the empty square next door";
      b.setAttribute("aria-label", b.title);
    }
    $("r-empty").hidden = !!r;
    canvas.hidden = !r;
    if (!r) return;
    const full = [R.W + EDGE * 2, R.H + EDGE * 2];
    zoom = Math.max(1, Math.min(6, Math.floor(Math.min((stage.clientWidth - ARROWS) / full[0], (stage.clientHeight - ARROWS) / full[1]) * 2) / 2));
    canvas.width = full[0] * zoom;
    canvas.height = full[1] * zoom;
    const g = canvas.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.scale(zoom, zoom);
    g.translate(EDGE, EDGE);
    g.globalAlpha = 0.5;
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      const n = R.roomAt(rooms(), floor, mx + dx, my + dy);
      if (n) g.drawImage(image(n, $("r-dark").checked), dx * R.W, dy * R.H);
    }
    g.globalAlpha = 1;
    g.drawImage(image(r, $("r-dark").checked), 0, 0);
    const pal = app.colours(floor, $("r-dark").checked);
    if ($("r-solid").checked) {
      const { solid } = R.renderRoom(r, find);
      g.fillStyle = "#ffffff55";
      solid.forEach((v, i) => v && g.fillRect((i % R.COLS) * 8, (i >> 5) * 8, 8, 8));
    }
    if ($("r-grid").checked) {
      g.fillStyle = "#ffffff20";
      for (let x = 0; x <= R.COLS; x++) g.fillRect(x * 8, 0, 1 / zoom, R.H);
      for (let y = 0; y <= R.ROWS; y++) g.fillRect(0, y * 8, R.W, 1 / zoom);
    }
    r.objects.forEach((o, i) => {
      if (o.type !== "guard") return;
      const pts = [[o.x, o.y], ...o.path];
      g.strokeStyle = i === picked ? "#fff" : "#ffffff80";
      g.lineWidth = 1;
      g.setLineDash([3, 2]);
      g.beginPath();
      pts.forEach(([x, y], k) => g[k ? "lineTo" : "moveTo"](x * 8 + 4, y * 8 + 4));
      g.stroke();
      g.setLineDash([]);
      g.fillStyle = "#fff";
      o.path.forEach(([x, y]) => g.fillRect(x * 8 + 2, y * 8 + 2, 4, 4));
      figure(g, GUARD_ART[o.kind], o.x, o.y, pal);
    });
    for (const p of r.starts ?? []) figure(g, "prisoner_front", p.x, p.y, pal);
    const box = (c, colour) => {
      g.lineWidth = 2 / zoom;
      g.strokeStyle = "#000";
      g.strokeRect(c.x * 8 - 1 / zoom, c.y * 8 - 1 / zoom, c.w * 8 + 2 / zoom, c.h * 8 + 2 / zoom);
      g.strokeStyle = colour;
      g.strokeRect(c.x * 8, c.y * 8, c.w * 8, c.h * 8);
    };
    for (const f of faults) if (f.room === r && f.object) box(R.cellsOf(f.object, find), "#ff5a5a");
    if (startAt()) box({ ...startAt(), w: 1, h: 1 }, "#ffd24a");
    if (object()) box(R.cellsOf(object(), find), "#ffd24a");
    for (const o of group()) box(R.cellsOf(o, find), "#ffd24a");
    if (drag?.band) box(drag.band, "#fff");
    if (!drag && hover && tool.type !== "select") {
      const o = draft(hover);
      if (o) box(tool.type === "start" || tool.type === "point" ? { ...hover, w: 1, h: 1 } : R.cellsOf(o, find), "#7dd3fc");
    }
  }

  // ---- map, tools and properties ----

  function renderMap() {
    $("r-palname").textContent = `Colours: ${app.palettes()[floor].name}`;
    app.renderPalette($("r-palette"), floor);
    $("r-floors").replaceChildren(...app.palettes().map((p, i) => {
      const b = el("button", { textContent: p.name, onclick: () => go(i, mx, my) });
      b.setAttribute("aria-pressed", i === floor);
      return b;
    }));
    const squares = [];
    for (let y = 0; y < R.MAP_H; y++) {
      for (let x = 0; x < R.MAP_W; x++) {
        const r = R.roomAt(rooms(), floor, x, y);
        const b = el("button", { className: "square", title: r ? r.name : "Empty: click to choose, then add a room" });
        b.setAttribute("aria-label", r ? r.name : `Empty square, column ${x + 1}, row ${y + 1}`);
        b.setAttribute("aria-pressed", x === mx && y === my);
        if (r) {
          b.append(image(r));
          b.draggable = true;
          b.ondragstart = (e) => e.dataTransfer.setData("text/plain", `room ${floor} ${x} ${y}`);
          if (faults.some((f) => f.room === r)) b.append(el("span", { className: "badge", textContent: "!" }));
        }
        b.onclick = () => go(floor, x, y);
        b.ondragover = (e) => e.preventDefault();
        b.ondrop = (e) => {
          e.preventDefault();
          const [w, f, fx, fy] = e.dataTransfer.getData("text/plain").split(" ");
          if (w === "room") moveRoom(+f, +fx, +fy, x, y);
        };
        squares.push(b);
      }
    }
    $("r-map").replaceChildren(...squares, ...($("r-paths").checked ? [drawPaths()] : []));
  }
  /** The ways through this floor, over the map: lines from doors and stairs to the middle of each room, locked doors in red, arrows for stairs. */
  function drawPaths() {
    const K = 1.5; // pixels to a cell, on squares 54 by 42 apart
    const c = el("canvas", { className: "paths", width: 424, height: 328 }), g = c.getContext("2d");
    g.scale(2, 2);
    g.lineCap = "round";
    const lines = [], marks = [];
    for (const r of rooms().filter((q) => q.floor === floor)) {
      const x0 = r.x * 54 + 1, y0 = r.y * 42 + 1;
      for (const o of r.objects) {
        const edge = o.type === "door" && R.edgeOf(o), locked = o.state === "locked" || o.state === "strong";
        if (!edge && !locked && !R.isStairs(o)) continue;
        const { w, h } = R.cellsOf(o, find);
        let x = x0 + (o.x + w / 2) * K, y = y0 + (o.y + h / 2) * K;
        if (edge === "west") x = x0 - 3; else if (edge === "east") x = x0 + 51; // half way over the gap, to meet the next room's
        else if (edge === "north") y = y0 - 3; else if (edge === "south") y = y0 + 39;
        if (edge || R.isStairs(o)) lines.push([x, y, x0 + 24, y0 + 17]);
        if (locked || R.isStairs(o)) marks.push({ o, x, y });
      }
    }
    for (const [style, width] of [["#000", 4], ["#fff", 1.75]]) { // edged in black, so that it shows on any colours
      g.strokeStyle = style; g.lineWidth = width;
      g.beginPath();
      for (const [x, y, u, v] of lines) { g.moveTo(x, y); g.lineTo(u, v); }
      g.stroke();
    }
    g.strokeStyle = "#000"; g.lineWidth = 1;
    for (const { o, x, y } of marks) {
      const d = o.sprite === R.UP ? 1 : -1;
      g.fillStyle = R.isStairs(o) ? "#ffd24a" : "#ff4040";
      g.beginPath();
      if (R.isStairs(o)) { g.moveTo(x, y - 5 * d); g.lineTo(x + 5, y + 4 * d); g.lineTo(x - 5, y + 4 * d); g.closePath(); } else g.rect(x - 3, y - 3, 6, 6);
      g.fill(); g.stroke();
      if (o.state === "strong") { g.fillStyle = "#fff"; g.fillRect(x - 1, y - 1, 2, 2); }
    }
    return c;
  }
  function moveRoom(f, fx, fy, x, y) {
    settle();
    edit(() => {
      const a = R.roomAt(rooms(), f, fx, fy), b = R.roomAt(rooms(), floor, x, y);
      if (b) Object.assign(b, { floor: f, x: fx, y: fy });
      Object.assign(a, { floor, x, y });
      [mx, my] = [x, y];
      picked = null;
    });
  }

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  function setTool(t) {
    settle();
    tool = t;
    if (t.type !== "select" && t.type !== "point") picked = null;
    if (t.type !== "select") many = [];
    renderTools();
    renderSide();
    renderCanvas();
  }
  function renderTools() {
    const make = (t, text, art) => {
      const s = art && find(art);
      const b = el("button", { className: "item", onclick: () => setTool(t), title: text },
        el("span", { className: "thumb" }, s ? picture(s.rows, app.fit(s, 36, 30, 2), app.colours(floor)) : ""),
        el("span", { textContent: text }));
      b.setAttribute("aria-pressed", same(tool, t));
      return b;
    };
    const things = R.placeable(app.sprites()), groups = [...new Set(things.map((s) => s.group))];
    $("r-tools").replaceChildren(
      make({ type: "select" }, "Select and move"),
      el("h2", { textContent: "Build" }),
      make({ type: "hwall" }, "Wall across", R.BRICK), make({ type: "vwall" }, "Solid wall", R.CAP),
      make({ type: "door", state: "open" }, "Door", "door_front_closed"),
      ...groups.flatMap((n) => [el("h2", { textContent: n }),
        ...things.filter((s) => s.group === n).map((s) => make({ type: "thing", sprite: s.name }, s.name, s.name))]),
      el("h2", { textContent: "People" }),
      ...R.GUARDS.map((k) => make({ type: "guard", kind: k }, k[0].toUpperCase() + k.slice(1), GUARD_ART[k])),
      make({ type: "start" }, "Prisoner's cell", "prisoner_front"));
  }

  function field(text, input) { return el("label", { className: "row" }, text, input); }
  function choice(options, value, set) {
    const s = el("select", {}, ...options.map(([v, t]) => el("option", { value: v, textContent: t, selected: v === value })));
    s.onchange = () => edit(() => set(s.value));
    return s;
  }
  function number(value, min, max, set) {
    const n = el("input", { type: "number", min, max, value });
    n.onchange = () => edit(() => set(Math.max(min, Math.min(max, Math.round(+n.value || 0)))));
    return n;
  }

  function renderSide() {
    const r = room(), o = object(), box = $("r-props"), kids = [];
    $("r-room").hidden = !r;
    if (r) {
      $("r-name").value = r.name;
      $("r-walls").checked = r.walls;
      $("r-bolted").checked = !!r.bolted;
      $("r-bytes").textContent = `${R.roomCost(r, app.sprites())} bytes, ${r.objects.length} objects`;
    }
    if (startAt()) {
      kids.push(el("p", { textContent: `Where prisoner ${allStarts().indexOf(startAt()) + 1} of ${R.PRISONERS} starts` }),
        el("div", { className: "btns" }, el("button", { textContent: "Delete", onclick: remove })));
    }
    $("r-cut").disabled = $("r-copy").disabled = !chosen().length;
    $("r-paste").disabled = !clip || !r;
    if (many.length) {
      kids.push(el("p", { textContent: `${many.length} things. Drag one or use the arrow keys to move them all.` }),
        el("div", { className: "btns" }, el("button", { textContent: "Delete", onclick: remove })));
    }
    if (o) {
      kids.push(el("p", { textContent: label(o) }));
      if (o.type === "hwall") kids.push(field("Length", number(o.len, 1, R.COLS - o.x, (v) => { o.len = v; })));
      if (o.type === "vwall") {
        kids.push(field("Width", number(o.w ?? 1, 1, R.COLS - o.x, (v) => { o.w = v; })),
          field("Height", number(o.len, 1, R.ROWS - o.y, (v) => { o.len = v; })));
      }
      if (o.type === "door") {
        kids.push(field("Door", choice([["open", "Open"], ["closed", "Closed"], ["locked", "Locked"], ["strong", "Strong lock"]], o.state,
          (v) => { setState(r, o, v); })));
        if (R.edgeOf(o)) kids.push(el("p", { className: "muted", textContent: "Leads to the next room. Changing it changes the other side too." }));
      }
      if (o.type === "thing") {
        kids.push(field("Pixels down", number(o.dy, 0, 7, (v) => { o.dy = v; })));
        if (o.sprite === R.CHEST) {
          kids.push(field("Holds", choice([["", "Nothing"], ...R.ITEMS.map((n) => [n, n.slice(5)])], o.holds ?? "",
            (v) => { if (v) o.holds = v; else delete o.holds; })));
        }
      }
      if (o.type === "guard") {
        kids.push(field("Kind", choice(R.GUARDS.map((k) => [k, k]), o.kind, (v) => { o.kind = v; })));
        const last = o.path.at(-1), loops = last && last[0] === o.x && last[1] === o.y;
        kids.push(el("p", { className: "muted", textContent: !last ? "Stands still. Add points to make a patrol."
          : loops ? `Walks round ${o.path.length} legs.` : "Walks to the last point and back. End on the first point to go round instead." }));
        const add = el("button", { textContent: "Add points", onclick: () => setTool(tool.type === "point" ? { type: "select" } : { type: "point" }) });
        add.setAttribute("aria-pressed", tool.type === "point");
        kids.push(el("div", { className: "btns" }, add,
          el("button", { textContent: "Remove last point", disabled: !last, onclick: () => edit(() => o.path.pop()) })));
      }
      kids.push(el("div", { className: "btns" }, el("button", { textContent: "Delete", onclick: remove })));
    }
    if (!kids.length) kids.push(el("p", { className: "muted", textContent: "Nothing. Click a thing, or drag a rectangle round several. Shift-click adds one or takes it away." }));
    box.replaceChildren(...kids);

    $("r-faults").replaceChildren(...(faults.length ? faults.map((f) => {
      const line = el("li", {}, el("button", { className: "link", textContent: (f.room ? `${f.room.name}: ` : "") + f.text, onclick: () => {
        if (!f.room) return;
        settle();
        [floor, mx, my] = [f.room.floor, f.room.x, f.room.y];
        picked = f.room.objects.includes(f.object) ? f.room.objects.indexOf(f.object) : null;
        many = [];
        tool = { type: "select" };
        app.refresh();
      } }));
      if (f.fix) line.append(" ", el("button", { textContent: ({ door: "Add it", stairs: "Add them", line: "Move those", state: "Match them" })[f.fix], onclick: () => edit(() => mend(f)) }));
      return line;
    }) : [el("li", { className: "muted", textContent: rooms().length ? "No problems found" : "No rooms yet" })]));
    $("r-fault-count").textContent = faults.length || "";
  }

  function setState(r, o, state) {
    const twin = R.edgeOf(o) && R.otherSide(rooms(), r, o);
    o.state = state;
    if (twin) twin.state = state;
  }
  function mend(f) {
    if (f.fix === "stairs" || f.fix === "line") {
      const next = R.roomAt(rooms(), f.room.floor + R.stairsLead(f.object), f.room.x, f.room.y), end = R.otherEnd(f.object);
      const there = next.objects.find((t) => t.sprite === end.sprite);
      if (there) Object.assign(there, end);
      else next.objects.push(end);
      return;
    }
    if (f.fix === "state") return setState(f.room, f.object, f.object.state);
    R.neighbour(rooms(), f.room, R.edgeOf(f.object)).objects.push(R.mirrored(f.object));
  }

  function refresh() {
    faults = R.checkRooms(rooms(), app.sprites(), app.palettes().length, app.parts());
    if (picked >= 0 && picked !== null && !object()) picked = null;
    if (picked < 0 && !startAt()) picked = null;
    if (group().length !== many.length) many = [];
    renderMap();
    renderTools();
    renderSide();
    renderCanvas();
  }

  // ---- placing and moving ----

  function cellAt(e) {
    const b = canvas.getBoundingClientRect(), px = (e.clientX - b.left) / b.width, py = (e.clientY - b.top) / b.height;
    const x = Math.floor((px * (R.W + EDGE * 2) - EDGE) / 8), y = Math.floor((py * (R.H + EDGE * 2) - EDGE) / 8);
    return { x: Math.max(0, Math.min(R.COLS - 1, x)), y: Math.max(0, Math.min(R.ROWS - 1, y)) };
  }

  /** The wall under a cell, outer walls included, so doors and stairs can snap to it. */
  function wallAt({ x, y }) {
    const r = room(), all = r.objects.filter((o) => o.type.endsWith("wall"));
    if (r.walls) {
      all.push({ type: "vwall", x: 0, y: 0, len: R.ROWS }, { type: "vwall", x: R.COLS - 1, y: 0, len: R.ROWS },
        { type: "hwall", x: 0, y: 0, len: R.COLS }, { type: "hwall", x: 0, y: R.ROWS - 1, len: R.COLS });
    }
    const hit = (o) => { const c = R.cellsOf(o); return x >= c.x && y >= c.y && x < c.x + c.w && y < c.y + c.h; };
    return all.find((o) => o.type === "vwall" && hit(o)) ?? all.find(hit);
  }

  /** What the current tool would place at a cell. */
  function draft(c) {
    const t = tool.type;
    if (t === "hwall") return { type: t, ...c, len: 1 };
    if (t === "vwall") return { type: t, ...c, len: 1, w: 1 };
    if (t === "guard") return { type: t, kind: tool.kind, ...c, path: [] };
    if (t === "start" || t === "point") return c;
    if (t === "door") {
      const w = wallAt(c);
      if (!w) return null;
      const lo = (v, a, len, n) => Math.max(a, Math.min(a + len - n, v));
      return w.type === "hwall" ? { type: t, dir: "front", state: tool.state, x: Math.min(lo(c.x, w.x, w.len, 2), R.COLS - 2), y: w.y }
        : { type: t, dir: "side", state: tool.state, x: c.x, y: Math.max(0, lo(c.y - 1, w.y, w.len, 3)) };
    }
    const s = find(tool.sprite);
    if (!s) return null;
    const o = { type: "thing", sprite: tool.sprite, ...c, dy: 0 }, w = wallAt(c);
    if (w?.type === "hwall" && tool.sprite === R.UP) o.y = w.y + 1;
    if (w?.type === "hwall" && s.h === 8 && c.y === w.y + 1) o.dy = 4; // hang small pictures a little below the cap
    return inRoom(o);
  }
  /** Keep an object's cells on the room. Front doors may run off the bottom: that's a door in the south wall. */
  function inRoom(o) {
    const c = R.cellsOf(o, find), offBottom = o.type === "hwall" || (o.type === "door" && o.dir === "front");
    o.x = Math.max(0, Math.min(R.COLS - c.w, o.x));
    o.y = Math.max(0, Math.min(R.ROWS - (offBottom ? 1 : c.h), o.y));
    if (o.sprite === R.UP) { // with its stairwell and a row to step on from
      o.x = Math.max(1, Math.min(R.COLS - 3, o.x));
      o.y = Math.max(R.WELL, Math.min(R.ROWS - 5, o.y));
    }
    return o;
  }

  /** Join walls and drop what's hidden or doubled, keeping hold of what was selected. */
  function tidy() {
    const r = room(), held = chosen().map((o) => ({ o, text: JSON.stringify(o), c: R.cellsOf(o, find) }));
    loose = false;
    if (!r) return;
    T.tidyRoom(r);
    const over = ({ o, c }, i) => { // cells in common, the same kind of wall first
      const p = r.objects[i], q = R.cellsOf(p, find);
      const n = Math.max(0, Math.min(c.x + c.w, q.x + q.w) - Math.max(c.x, q.x)) * Math.max(0, Math.min(c.y + c.h, q.y + q.h) - Math.max(c.y, q.y));
      return n && (p.type === o.type ? n + R.COLS * R.ROWS : n);
    };
    const now = held.map((h) => {
      const i = r.objects.indexOf(h.o);
      if (i >= 0) return i;
      if (!h.o.type.endsWith("wall")) return r.objects.findIndex((q) => JSON.stringify(q) === h.text);
      return r.objects.reduce((best, q, k) => (q.type.endsWith("wall") && over(h, k) > (best < 0 ? 0 : over(h, best)) ? k : best), -1);
    });
    if (held.length) pick([...new Set(now)].filter((i) => i >= 0));
  }

  /** Tidy what was left loose. It needs no undo step of its own: undoing goes back to before it was moved. */
  function settle() {
    if (!loose) return;
    const held = () => JSON.stringify(chosen()), was = held();
    tidy();
    if (chosen().length && held() !== was) pick([]); // it has joined something, and Delete would take that too
    app.refresh();
  }

  function place(o) {
    room().objects.push(o);
    picked = room().objects.length - 1;
    many = [];
  }
  function remove() {
    if (picked === null && !many.length) return;
    edit(() => {
      if (many.length) {
        room().objects = room().objects.filter((_, i) => !many.includes(i));
        many = [];
      } else if (picked < 0) room().starts.splice(-1 - picked, 1);
      else room().objects.splice(picked, 1);
      picked = null;
      if (tool.type === "point") tool = { type: "select" };
    });
  }

  function hitTest(c) {
    const r = room(), over = (q) => c.x >= q.x && c.y >= q.y && c.x < q.x + q.w && c.y < q.y + q.h;
    const n = (r.starts ?? []).findIndex((p) => over({ x: p.x, y: p.y - 2, w: 1, h: 3 }));
    if (n >= 0) return -1 - n;
    const order = R.inOrder(r.objects).reverse();
    const o = order.find((q) => over(q.type === "guard" ? { x: q.x, y: q.y - 2, w: 1, h: 3 } : R.cellsOf(q, find)));
    return o ? r.objects.indexOf(o) : null;
  }

  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    if (drag || e.button !== 0 || !room()) return;
    document.activeElement?.blur();
    const c = cellAt(e), r = room();
    if (!e.shiftKey && !(tool.type === "select" && [...many, picked].includes(hitTest(c)))) settle();
    if (tool.type === "point") {
      const o = object();
      if (!o) return setTool({ type: "select" });
      if (o.path.length >= 15) return say("A patrol can have 15 points at most", true);
      const [lx, ly] = o.path.at(-1) ?? [o.x, o.y];
      const p = Math.abs(c.x - lx) >= Math.abs(c.y - ly) ? [c.x, ly] : [lx, c.y]; // legs run straight
      return p[0] === lx && p[1] === ly ? undefined : edit(() => o.path.push(p));
    }
    canvas.setPointerCapture(e.pointerId);
    drag = { before: app.snapshot(), c, kind: "" };
    if (tool.type === "select") {
      const o = object(), k = o?.type === "guard" ? o.path.findIndex(([x, y]) => x === c.x && y === c.y) : -1;
      if (k >= 0) Object.assign(drag, { kind: "point", k });
      else {
        const hit = hitTest(c);
        if (e.shiftKey) {
          const all = new Set(picked >= 0 && picked !== null ? [picked] : many);
          if (hit >= 0 && hit !== null && !all.delete(hit)) all.add(hit);
          pick([...all]);
        } else if (many.includes(hit)) Object.assign(drag, { kind: "group", was: structuredClone(group()) });
        else {
          picked = hit;
          many = [];
          if (hit === null) drag.kind = "band";
        }
        if (picked !== null && !drag.kind && !e.shiftKey) Object.assign(drag, { kind: "move", was: structuredClone(startAt() ?? object()) });
      }
    } else if (tool.type === "start") {
      if (allStarts().length >= R.PRISONERS) say(`All ${R.PRISONERS} prisoners have a place. Drag one to move it`, true);
      else {
        (r.starts ??= []).push({ x: c.x, y: Math.max(2, c.y) });
        picked = -r.starts.length;
      }
    } else {
      const o = draft(c);
      if (o) {
        place(o);
        if (o.type.endsWith("wall")) drag.kind = "wall";
      } else say("Doors go in a wall: click on one", true);
    }
    renderSide();
    renderCanvas();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!room()) return;
    const c = cellAt(e);
    hover = c;
    $("r-readout").textContent = `column ${c.x}  row ${c.y}`;
    if (!drag) return renderCanvas();
    const o = object(), dx = c.x - drag.c.x, dy = c.y - drag.c.y;
    if (drag.kind === "wall") {
      if (o.type === "hwall") Object.assign(o, { x: Math.min(c.x, drag.c.x), len: Math.abs(dx) + 1 });
      else Object.assign(o, { x: Math.min(c.x, drag.c.x), y: Math.min(c.y, drag.c.y), w: Math.abs(dx) + 1, len: Math.abs(dy) + 1 });
    }
    if (drag.kind === "band") drag.band = { x: Math.min(c.x, drag.c.x), y: Math.min(c.y, drag.c.y), w: Math.abs(dx) + 1, h: Math.abs(dy) + 1 };
    if (drag.kind === "group") shiftAll(group(), drag.was, dx, dy);
    if (drag.kind === "point") o.path[drag.k] = [c.x, c.y];
    if (drag.kind === "move") {
      const w = drag.was;
      if (picked < 0) Object.assign(startAt(), { x: clamp(w.x + dx, R.COLS - 1), y: Math.max(2, clamp(w.y + dy, R.ROWS - 1)) });
      else shift(o, w, dx, dy);
    }
    renderCanvas();
  });
  const clamp = (v, hi) => Math.max(0, Math.min(hi, v));
  function shift(o, from, dx, dy) {
    Object.assign(o, inRoom({ ...structuredClone(from), x: from.x + dx, y: from.y + dy }));
    if (o.type === "guard") o.path = from.path.map(([x, y]) => [clamp(x + o.x - from.x, R.COLS - 1), clamp(y + o.y - from.y, R.ROWS - 1)]);
  }
  /** Move several together, no further than all of them can go. */
  function shiftAll(list, from, dx, dy) {
    for (const o of from) {
      const n = inRoom({ ...structuredClone(o), x: o.x + dx, y: o.y + dy });
      if (Math.abs(n.x - o.x) < Math.abs(dx)) dx = n.x - o.x;
      if (Math.abs(n.y - o.y) < Math.abs(dy)) dy = n.y - o.y;
    }
    list.forEach((o, i) => shift(o, from[i], dx, dy));
  }
  /** Select these objects, by index. */
  function pick(list) {
    many = list.length > 1 ? list : [];
    picked = list.length === 1 ? list[0] : null;
  }
  function copy() {
    if (!chosen().length) return;
    clip = { from: room(), objects: structuredClone(chosen()) };
    renderSide();
    say(`Copied ${clip.objects.length === 1 ? "1 thing" : clip.objects.length + " things"}. Paste puts ${clip.objects.length === 1 ? "it" : "them"} in this room or another`);
  }
  function cut() { copy(); if (chosen().length) remove(); }
  function paste() {
    if (!clip || !room()) return;
    settle();
    editLoose(() => {
      const list = structuredClone(clip.objects), at = room().objects.length;
      if (clip.from === room()) shiftAll(list, clip.objects, 1, 1); // or it would hide the ones it came from
      room().objects.push(...list);
      tool = { type: "select" };
      pick(list.map((_, i) => at + i));
    });
  }
  const end = () => {
    if (!drag) return;
    const { before, band } = drag;
    drag = null;
    if (band) {
      const inside = (q) => q.x >= band.x && q.y >= band.y && q.x + q.w <= band.x + band.w && Math.min(R.ROWS, q.y + q.h) <= band.y + band.h;
      pick(room().objects.flatMap((o, i) => (inside(R.cellsOf(o, find)) ? [i] : [])));
    }
    if (before.json === app.snapshot().json) return refresh(); // app.refresh would wipe a message saying why not
    tidy();
    app.record(before);
    app.refresh();
  };
  canvas.addEventListener("pointerup", end);
  canvas.addEventListener("pointercancel", end);
  canvas.addEventListener("pointerleave", () => { hover = null; if (!drag && room()) renderCanvas(); });

  // ---- wiring ----

  $("r-paths").onchange = renderMap;
  for (const id of ["r-dark", "r-solid", "r-grid"]) $(id).onchange = renderCanvas;
  $("r-name").onchange = () => edit(() => { room().name = $("r-name").value.trim().slice(0, R.MAX_NAME) || "Room"; });
  $("r-walls").onchange = () => edit(() => { room().walls = $("r-walls").checked; });
  $("r-bolted").onchange = () => edit(() => { if ($("r-bolted").checked) room().bolted = true; else delete room().bolted; });
  $("r-add").onclick = () => edit(() => {
    rooms().push({ name: `Room ${rooms().length + 1}`, floor, x: mx, y: my, walls: true, objects: [] });
  });
  $("r-copy").onclick = copy;
  $("r-cut").onclick = cut;
  $("r-paste").onclick = paste;
  for (const [id, d] of Object.entries(SIDES)) $(id).onclick = () => step(...d);
  $("r-delete").onclick = () => {
    const r = room();
    edit(() => { rooms().splice(rooms().indexOf(r), 1); picked = null; });
    say(`Deleted ${r.name}. Undo brings it back`);
  };

  function key(k, ctrl) {
    const o = object(), r = room();
    const nudge = (dx, dy) => () => {
      if (picked === null && !many.length) return step(dx, dy); // nothing to move, so go next door
      if (many.length) editLoose(() => shiftAll(group(), structuredClone(group()), dx, dy));
      else if (o) editLoose(() => shift(o, structuredClone(o), dx, dy));
      else if (startAt()) edit(() => { const p = startAt(); Object.assign(p, { x: clamp(p.x + dx, R.COLS - 1), y: Math.max(2, clamp(p.y + dy, R.ROWS - 1)) }); });
    };
    if (ctrl) return r && { c: copy, x: cut, v: paste, a: () => { tool = { type: "select" }; pick(r.objects.map((_, i) => i)); app.refresh(); } }[k];
    if (!r && !k.startsWith("arrow")) return null;
    return { delete: remove, backspace: remove, escape: () => { picked = null; many = []; setTool({ type: "select" }); },
      s: () => setTool({ type: "select" }),
      arrowleft: nudge(-1, 0), arrowright: nudge(1, 0), arrowup: nudge(0, -1), arrowdown: nudge(0, 1) }[k];
  }

  return { refresh, renderCanvas, settle, key, home, busy: () => !!drag, faultCount: () => faults.length,
    where: () => ({ floor, mx, my, picked }), restore: (w) => { ({ floor, mx, my, picked } = w); many = []; } };
}
