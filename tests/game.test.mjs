// What guards, guns, clothes, light and talents do.
import test from "node:test";
import assert from "node:assert/strict";
import { darkened } from "../editor/js/model.js";
import { FRAME } from "./beeb.mjs";
import * as P from "./play.mjs";
const { R, post, visit, face, hold, wait, tap, message, checkBackground, game, spriteId, roomName, PATROL, NOTICE, CHASE, SEARCH, RETURN, HELD, AIM, KEYS, PAPERS, GUN, SHOTS, SPADE, PARTS, CROWBAR, LAMP } = P;

// One game, put back to the start for each test
const first = game("game");
const start = (n = 0) => {
  const b = first.copy();
  b.set("who", n);
  b.update(); // P has been let go
  return b;
};
const THIEF = 0, ACTOR = 1, MINER = 2, PILOT = 3, MOUSE = 4;
const arm = (b, n = 9) => { b.set("kit", 1, GUN); b.set("kit", n, SHOTS); };
const state = (b, s = 1) => b.get("g_state", s);

test("a guard sees what's in front of him, not behind or through walls", () => {
  for (const [way, px, py, seen] of [["right", 26, 17, true], ["left", 26, 17, false], ["down", 12, 21, true], ["up", 12, 21, false], ["right", 11, 21, false]]) {
    const b = start();
    visit(b, "Cells", px, py);
    post(b, 1, 2, 10, 17, way);
    wait(b, 6);
    assert.equal(state(b) === NOTICE, seen, `facing ${way}, prisoner at ${px},${py}`);
    if (seen) assert.equal(message(b), "Halt!");
  }
  const b = start();
  visit(b, "Cells", 4, 10); // in the cell
  post(b, 1, 2, 4, 18, "up");
  wait(b, 6);
  assert.equal(state(b), PATROL);
});

test("he chases, arrests, and the kit is left where it happened", () => {
  const b = start();
  visit(b, "Cells", 26, 18);
  post(b, 1, 2, 8, 17, "right");
  b.set("kit", 2, KEYS);
  hold(b, "", () => state(b) === CHASE);
  const n = hold(b, "", () => b.get("px") === 4 * 8);
  assert.ok(n > 40, `${n} updates to cover 18 cells`);
  b.update();
  assert.deepEqual([roomName(b), b.get("px"), b.get("py")], ["Cells", 4 * 8, 64]);
  assert.deepEqual([b.get("kit", KEYS), b.get("health"), b.get("dead")], [0, 3, 0]);
  checkBackground(b);
  visit(b, "Cells", 26, 18); // and can be fetched
  wait(b, 2);
  assert.equal(b.get("kit", KEYS), 2);
  assert.equal(message(b), "Somebody's kit");
  checkBackground(b);
});

test("after a long enough chase a guard shoots, if he sees him in line and isn't still resting", () => {
  const { CHASE_TIME: LONG, REST_TIME, AIM_TIME } = start().sym; // as set in the editor
  const chased = (n, { why = 0, y = 18, cool = 0, kind = 2, sees = 1 } = {}) => {
    const b = start();
    visit(b, "Cells", 20, 18);
    post(b, 1, kind, 8, y, "right");
    for (const [k, v] of Object.entries({ g_state: CHASE, g_why: why, g_time: n, g_cool: cool, g_sees: sees })) b.set(k, v, 1);
    b.set("see_turn", 2); // he doesn't look again just yet
    b.set("g_gx", 160, 1); b.set("g_gy", R.feetToTop(18), 1);
    b.update();
    return b;
  };
  assert.deepEqual([LONG - 2, LONG - 1, LONG].map((n) => state(chased(n))), [CHASE, AIM, AIM]);
  assert.equal(state(chased(LONG, { y: 20 })), CHASE, "not in line");
  assert.equal(state(chased(LONG, { cool: 5 })), CHASE, "resting");
  assert.equal(state(chased(LONG, { sees: 0 })), CHASE, "out of sight");
  assert.equal(state(chased(LONG, { kind: 5 })), CHASE, "a dog");
  // From the start: he's in the way of nothing, and the prisoner is held just out of reach
  const b = start();
  visit(b, "Cells", 26, 18);
  post(b, 1, 2, 8, 18, "right");
  b.set("health", 3);
  const near = () => { if (b.get("px") - b.get("s_x", 1) < 32) b.set("s_x", b.get("px") - 32, 1); };
  hold(b, "", () => state(b) === CHASE, 60);
  const n = hold(b, "", () => { near(); return state(b) === AIM; }, LONG + 30);
  assert.ok(n >= LONG - 2 && n <= LONG + 2, `${n} updates`);
  hold(b, "", () => b.get("b_on", 1) === 1, AIM_TIME + 8);
  assert.equal(b.get("wanted"), 0, "the others aren't after blood");
  const again = hold(b, "", () => { near(); return state(b) === AIM; }, REST_TIME + 25);
  assert.ok(again < REST_TIME + 10, `and again after his rest: ${again}`);
});

test("a dog that sees him over the end of a wall comes round it, not down to be stuck behind it", () => {
  const chase = (room, dog, man, axis) => {
    const b = start();
    visit(b, room, ...man);
    post(b, 1, 5, ...dog, dog[0] > man[0] ? "left" : "right");
    b.set("g_axis", axis, 1);
    const at = b.get("room");
    let saw = false;
    for (let i = 0; i < 200; i++) {
      b.update();
      saw ||= b.get("g_sees", 1);
      if (!saw && i > 4) return "unseen";
      if (b.get("room") !== at) return "caught";
      if (state(b) === SEARCH) return `lost him at ${b.get("s_x", 1) / 8},${(b.get("s_y", 1) + 16) / 8}`;
    }
    return "still at it";
  };
  for (const axis of [0, 1]) assert.equal(chase("Ice house", [22, 7], [16, 14], axis), "caught", `starting ${axis ? "down" : "across"}`);
  // And two places picked at random in every room
  let seed = 3, seen = 0;
  const any = (n) => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  for (const r of P.rooms) {
    const { solid } = R.renderRoom(r, P.find), spot = () => { for (;;) { const x = 1 + any(30), y = 3 + any(19); if (!solid[y * 32 + x]) return [x, y]; } };
    const dog = spot(), man = spot(), end = chase(r.name, dog, man, any(2));
    if (end !== "unseen") { seen++; assert.equal(end, "caught", `${r.name}, from ${dog} to ${man}`); }
  }
  assert.ok(seen > 10, `${seen}`);
});

test("he drops a crumb every 4 updates that he's on the move", () => {
  const b = start();
  visit(b, "Cells", 5, 18);
  const crumb = (back = 0) => { const i = (b.get("crumb_n") - back) & 31; return [b.get("crumb_x", i), b.get("crumb_y", i)]; };
  const from = b.get("crumb_n");
  for (let i = 0; i < 80; i++) b.update("X");
  assert.equal((b.get("crumb_n") - from) & 255, 20);
  assert.ok(b.get("px") - crumb()[0] < 8);
  assert.deepEqual([crumb()[0] - crumb(1)[0], crumb()[1] - crumb(1)[1]], [crumb(1)[0] - crumb(2)[0], 0], "evenly");
  const n = b.get("crumb_n");
  wait(b, 20);
  assert.ok(b.get("crumb_n") - n <= 1, "none standing still");
});

test("losing sight, a guard goes to where he last saw him, then crumb by crumb until he sees him again", () => {
  const b = start();
  visit(b, "Cells", 2, 10); // out of sight in a cell
  post(b, 1, 2, 5, 18, "right");
  const y = R.feetToTop(18), trail = [[96, y], [104, y], [104, y + 8], [120, y + 8]], n = 250; // and past 255
  b.set("crumb_n", n + 10);
  trail.forEach(([x, v], k) => { b.set("crumb_x", x, (n + 7 + k) & 31); b.set("crumb_y", v, (n + 7 + k) & 31); });
  b.set("g_state", CHASE, 1); b.set("g_why", 0, 1); b.set("g_crumb", n + 6, 1);
  b.set("g_gx", 80, 1); b.set("g_gy", y, 1); // where he last saw him
  const been = [];
  hold(b, "", () => { been.push(`${b.get("s_x", 1)},${b.get("s_y", 1)}`); return state(b) !== CHASE; }, 120);
  assert.equal(state(b), SEARCH, "at the end of it he looks about");
  let at = 0;
  for (const [x, v] of [[80, y], ...trail]) { at = been.indexOf(`${x},${v}`, at); assert.ok(at >= 0, `he goes by ${x},${v}`); }
  assert.ok(been.length < 60, `${been.length} updates, straight from one to the next`);
  // Seeing him, he's off after him, and the crumbs until then are forgotten
  const s = start();
  visit(s, "Cells", 20, 18);
  post(s, 1, 2, 5, 18, "right");
  hold(s, "", () => state(s) === CHASE, 60);
  for (let i = 0; i < 30; i++) s.update("X");
  assert.ok(s.get("crumb_n") - s.get("g_crumb", 1) <= 1); // he looks every third update
  assert.ok(Math.abs(s.get("g_gx", 1) - s.get("px")) <= 6);
});

test("he loses a trail that's 32 crumbs old, and noises leave none", () => {
  for (const [behind, why, next] of [[31, 0, CHASE], [32, 0, SEARCH], [200, 0, SEARCH], [0, 0, SEARCH], [5, 1, SEARCH]]) {
    const b = start();
    visit(b, "Cells", 28, 18);
    post(b, 1, 2, 5, 18, "left");
    b.set("g_state", CHASE, 1); b.set("g_why", why, 1);
    b.set("g_gx", 5 * 8, 1); b.set("g_gy", R.feetToTop(18), 1); // he's there
    b.set("g_crumb", b.get("crumb_n") - behind, 1);
    b.update();
    assert.equal(state(b), next, `${behind} crumbs behind, ${why}`);
  }
});

test("losing sight, he looks about and goes back to his patrol", () => {
  const b = start();
  visit(b, "Crypt", 15, 21, true);
  assert.equal(b.get("s_kind", 1) + b.get("s_kind", 2) + b.get("s_kind", 3), 2);
  const s = [1, 2, 3].find((i) => b.get("s_kind", i));
  hold(b, "", () => state(b, s) === CHASE, 900);
  b.set("px", 28 * 8); b.set("py", 24); // gone, to a corner he never looks into
  b.set("uniform", 1);
  hold(b, "", () => state(b, s) === SEARCH, 300);
  hold(b, "", () => state(b, s) === RETURN, 100);
  hold(b, "", () => state(b, s) === PATROL, 300);
  const at = [b.get("s_x", s), b.get("s_y", s)];
  assert.ok(at[0] === 80 || at[0] === 168 || at[1] === 56 || at[1] === 136, `back on his beat at ${at}`);
  const seen = new Set();
  hold(b, "", () => { seen.add(b.get("g_leg", s)); return seen.size === 4; }, 1500);
});

test("running is heard, except the mouse's", () => {
  for (const [who, keys, heard] of [[THIEF, ["X", "SHIFT"], true], [THIEF, ["X"], false], [MOUSE, ["X", "SHIFT"], false]]) {
    const b = start(who);
    visit(b, "Cells", 8, 20);
    post(b, 1, 2, 17, 17, "right");
    for (let i = 0; i < 9; i++) b.update(...keys);
    assert.equal(state(b) !== PATROL, heard, `${who} ${keys}`);
    if (heard) assert.equal(b.get("g_why", 1), 1);
  }
});

test("each falls in his own clothes, and is still there on the way back", () => {
  for (const [kind, stat, sprite] of [[2, 1, "guard_fallen"], [3, 6, "officer_fallen"]]) {
    const b = start();
    visit(b, "Cells", 6, 18);
    arm(b);
    face(b, "right");
    post(b, 1, kind, 20, 18, "right");
    const id = b.get("g_id", 1);
    tap(b);
    hold(b, "", () => b.get("s_kind", 1) === 0, 40);
    assert.equal(b.get("g_stat", id), stat, sprite);
    wait(b, 3);
    checkBackground(b);
    const lies = () => {
      const s = P.find(sprite), p = b.pixels(), x = (b.get("g_bx", id) - 4) >> 3 << 3, y = b.get("g_by", id) + 24 - s.h;
      return s.rows.every((r, j) => p.slice((y + j) * 256 + x, (y + j) * 256 + x + s.w).join("") === r);
    };
    assert.ok(lies(), sprite);
    visit(b, "Cells", 6, 18);
    b.update();
    assert.ok(lies(), `${sprite}, coming back`);
  }
});

test("a tap fires, and the shot kills, once", () => {
  const b = start();
  visit(b, "Cells", 6, 18);
  arm(b);
  face(b, "right");
  post(b, 1, 2, 20, 18, "right");
  tap(b);
  assert.equal(b.get("kit", SHOTS), 8);
  assert.equal(b.get("b_on"), 1);
  hold(b, "", () => b.get("s_kind", 1) === 0, 30);
  const id = b.get("g_id", 1);
  assert.equal(b.get("g_stat", id), 1);
  wait(b, 3);
  checkBackground(b);
  assert.equal(b.get("uniform"), 0);
  visit(b, "Cells", 6, 18, false);
  b.set("g_room", b.get("room"), id);
  b.call("enter_room"); // the body's still there
  assert.equal(b.get("s_kind", 1), 0);
  assert.ok(b.pixels().slice(19 * 8 * 256).some((v) => v), "drawn");
});

test("a bullet is a single pixel, level with the barrel", () => {
  for (const [way, dx, dy] of [["right", 1, 0], ["left", -1, 0], ["up", 0, -1], ["down", 0, 1]]) {
    const b = start();
    visit(b, "Main gate", 16, 12);
    arm(b);
    face(b, way);
    const x = b.get("px") + 4, y = b.get("py") + 11, spots = [];
    tap(b);
    while (b.get("b_on") && spots.length < 4) {
      const clean = b.copy(), at = [];
      clean.call("bullets_off");
      const p = b.pixels(), q = clean.pixels();
      p.forEach((v, i) => { if (v !== q[i]) { at.push([i & 255, i >> 8]); assert.equal(v, 3 - q[i]); } });
      assert.equal(at.length, 1, way);
      spots.push(at[0]);
      b.update();
    }
    assert.ok(spots.length > 1, `${way}: ${spots.length}`);
    for (const [bx, by] of spots) {
      assert.ok(dx ? by === y && (bx - x) * dx > 0 : Math.abs(bx - x) < 4 && (by - y) * dy > 0, `${way}: ${bx},${by}`);
    }
  }
});

test("a guard's shot from across the room can be dodged by stepping aside, but not by standing still", () => {
  const fired = (keys) => {
    const b = start();
    visit(b, "Main gate", 20, 12);
    post(b, 1, 2, 10, 12, "right");
    for (const [k, v] of Object.entries({ g_state: AIM, g_time: 1 })) b.set(k, v, 1);
    b.update();
    assert.equal(b.get("b_on", 1), 1);
    assert.equal(b.get("b_dx", 1), b.sym.BULLET);
    b.set("b_dx", 6, 1); // the usual speed, whatever it's set to
    const x = b.get("b_x", 1), health = b.get("health");
    wait(b, 5); // he takes a moment to see it
    assert.equal(b.get("b_x", 1) - x, 30);
    for (let i = 0; i < 20; i++) b.update(...keys);
    return health - b.get("health");
  };
  assert.deepEqual([fired([]), fired(["O"]), fired(["K"]), fired(["K", "SHIFT"])], [1, 0, 0, 0]);
});

test("bullets at any speed the editor allows leave by the way they were going, and don't come back", () => {
  const [, , , , least, most] = R.TUNING.find(([k]) => k === "bullet"), b = start();
  const plans = P.rooms.map((r) => [r, R.renderRoom(r, P.find).solid]);
  for (const [across, way] of [[true, -1], [true, 1], [false, -1], [false, 1]]) {
    const cells = across ? 32 : R.ROWS, end = cells * 8;
    const clear = (solid, n) => [0, 1, 2, 3, 4, 5].every((i) => { const at = way < 0 ? i : cells - 1 - i; return !solid[across ? n * 32 + at : at * 32 + n]; });
    let room, line;
    for (const [r, solid] of plans) for (let n = 3; !room && n < 23; n++) if (clear(solid, n)) [room, line] = [r, n * 8 + 4];
    assert.ok(room, `a way out ${across} ${way}`);
    visit(b, room.name, 1, 1);
    for (const slot of [1, 2, 3]) b.set("s_kind", 0, slot);
    const [along, other, step, still] = across ? ["b_x", "b_y", "b_dx", "b_dy"] : ["b_y", "b_x", "b_dy", "b_dx"];
    for (let speed = least; speed <= most; speed++) for (let from = 0; from < speed; from++) {
      let at = way < 0 ? 24 + from : end - 25 - from;
      for (const [k, v] of Object.entries({ [along]: at, [other]: line, [step]: way * speed & 255, [still]: 0, b_on: 1 })) b.set(k, v);
      for (let i = 0; b.get("b_on"); i++) {
        b.call("bullets");
        at += way * speed;
        assert.ok(i < 20, `${speed} ${way}: still going at ${b.get(along)}`);
        if (b.get("b_on")) assert.equal(b.get(along), at);
      }
      assert.ok(way < 0 ? at < 0 : at >= end - 8, `${room.name}, ${speed}: gone too soon at ${at}`);
    }
  }
});

test("a guard doesn't fire again until his last bullet has landed", () => {
  const b = start();
  visit(b, "Cells", 20, 18);
  post(b, 1, 2, 8, 18, "right");
  for (const [k, v] of Object.entries({ g_state: CHASE, g_why: 0, g_time: b.sym.CHASE_TIME, g_cool: 0, g_sees: 1, b_on: 1, b_x: 60, b_y: 8, b_dx: 0, b_dy: 0 })) b.set(k, v, 1);
  b.set("see_turn", 2);
  const later = b.copy();
  b.update();
  assert.equal(state(b), CHASE);
  later.set("b_on", 0, 1);
  later.update();
  assert.equal(state(later), AIM);
});

test("bullets stop at walls", () => {
  const b = start();
  visit(b, "Cells", 4, 10);
  arm(b);
  face(b, "down");
  tap(b);
  hold(b, "", () => b.get("b_on") === 0, 20);
  wait(b, 2);
  checkBackground(b);
});

test("holding P aims: guards who haven't seen put their hands up, and touching one lays him out to be searched", () => {
  const b = start();
  visit(b, "Cells", 8, 18);
  arm(b, 3);
  face(b, "right");
  post(b, 1, 2, 16, 18, "right");
  hold(b, "P", () => state(b) === HELD, 20);
  assert.equal(b.get("kit", SHOTS), 3);
  assert.equal(message(b), "Hands up!");
  const x = b.get("px");
  for (let i = 0; i < 20; i++) b.update("P", "X");
  assert.equal(b.get("px"), x, "aiming, he stands still");
  const id = b.get("g_id", 1);
  hold(b, "X", () => b.get("g_stat", id) === 9, 60);
  assert.deepEqual([b.get("s_kind", 1), b.get("uniform"), b.get("kit", SHOTS)], [0, 0, 3], "nothing yet");
  wait(b, 2);
  checkBackground(b);
  hold(b, "X", () => b.get("uniform") === 1, 120);
  assert.deepEqual([b.get("g_stat", id), b.get("kit", SHOTS), message(b)], [3, 5, "A uniform"]);
  wait(b, 2);
  checkBackground(b);
});

test("the alarm sounds at the gate for 30 seconds, and its icon flashes", () => {
  const b = start();
  visit(b, "Cells", 8, 18);
  b.call("raise_alarm");
  b.cpu.sp = 0xff; b.cpu.pc = b.sym.main; b.to("read_keys");
  assert.equal(flashes(b), true);
  const n = hold(b, "", () => b.get("alarm") === 0, 31 * 25);
  assert.ok(n > 28 * 25, `${n}`);
  assert.equal(flashes(b), false);
});

test("held up and left, he goes for his gun; officers never give in, and guards only shoot at someone wanted", () => {
  const b = start();
  visit(b, "Cells", 8, 18);
  arm(b);
  face(b, "right");
  post(b, 1, 2, 18, 18, "right");
  hold(b, "P", () => state(b) === HELD, 20);
  hold(b, "", () => state(b) === CHASE, 110);
  assert.equal(b.get("wanted"), 1);
  hold(b, "", () => state(b) === AIM, 20);
  hold(b, "", () => b.get("health") === 2, 60);
  const c = start();
  visit(c, "Cells", 8, 18);
  arm(c);
  face(c, "right");
  post(c, 1, 3, 18, 18, "right");
  for (let i = 0; i < 20; i++) c.update("P");
  assert.equal(state(c), PATROL);
  for (const [kind, alarm, shoots] of [[2, 0, false], [2, 30, true], [3, 0, true]]) {
    const d = start();
    visit(d, "Cells", 8, 18);
    face(d, "right");
    post(d, 1, kind, 22, 18, "left");
    d.set("alarm", alarm);
    let aimed = false;
    for (let i = 0; i < 40; i++) { d.update(); aimed ||= state(d) === AIM; }
    assert.equal(aimed, shoots, `kind ${kind}, alarm ${alarm}`);
  }
});

/** Behind a guard or officer in the Cells who's facing right, with the dice at timer. */
function creepUp(who, timer, kind = 2, x = 14) {
  const b = start(who);
  visit(b, "Cells", x, 18);
  face(b, "right");
  post(b, 1, kind, 16, 18, "right");
  b.timer = timer;
  return b;
}

test("P close behind a guard knocks him out, some of the time, without a gun", () => {
  const odds = [THIEF, ACTOR, MINER, PILOT, MOUSE].map((who) => {
    let n = 0;
    for (let t = 0; t < 40; t++) {
      const b = creepUp(who, t), id = b.get("g_id", 1);
      b.update("P");
      const down = b.get("g_stat", id) === 9;
      n += down;
      assert.equal(b.get("s_kind", 1), down ? 0 : 2);
      assert.equal(b.get("uniform"), 0, "he hasn't been searched");
      if (!down) assert.deepEqual([state(b), message(b)], [NOTICE, "Halt!"]);
      if (t % 13 === 0) { wait(b, 2); checkBackground(b); }
    }
    return n / 40;
  });
  assert.deepEqual(odds, [0.75, 0.5, 0.75, 0.5, 0.5]);
  const b = creepUp(ACTOR, 39);
  hold(b, "P", () => roomName(b) === "Cells" && b.get("waiting") !== undefined && b.cpu.pc === b.sym.read_keys && b.get("g_time", 1) === 1, 20);
  assert.equal(b.get("s_kind", 1), 2, "holding P doesn't try again");
});

test("somebody out cold stays there, and is in the way until he's searched", () => {
  for (const kind of [2, 3]) for (const who of [THIEF, MINER]) {
    const b = creepUp(who, 0, kind), id = b.get("g_id", 1), was = b.get("px");
    b.update("P");
    b.update();
    assert.equal(b.get("g_stat", id), kind === 2 ? 9 : 14);
    const lies = (sprite) => {
      const s = P.find(sprite), p = b.pixels(), x = (b.get("g_bx", id) - 4) >> 3 << 3, y = b.get("g_by", id) + 24 - s.h, c = b.copy();
      c.call("take_off");
      const q = c.pixels();
      return s.rows.every((r, j) => q.slice((y + j) * 256 + x, (y + j) * 256 + x + s.w).join("") === r);
    };
    assert.ok(lies(kind === 2 ? "guard_fallen" : "officer_fallen"), "in his own clothes");
    // He can always walk away from him, but not over him
    for (const [key, x, y] of [["Z", -1, 0], ["O", 0, -1], ["K", 0, 1]]) {
      const c = b.copy(), at = [c.get("px"), c.get("py")];
      for (let i = 0; i < 12; i++) c.update(key);
      const [dx, dy] = [c.get("px") - at[0], c.get("py") - at[1]];
      if (x) assert.ok(dx * x > 8, `${key} ${dx}`);
      if (key === "K") assert.ok(dy > 4, `${key} ${dy}`);
    }
    const n = hold(b, "X", () => b.get("uniform") === 1, 120);
    assert.ok(who === THIEF ? n < 40 : n > 60, `${n}`);
    assert.ok(b.get("px") - was < 8, "he's in the way");
    assert.deepEqual([b.get("g_stat", id), b.get("kit", SHOTS), message(b)], [3, 0, "A uniform"], "bullets are no use to him");
    b.update();
    checkBackground(b);
    assert.ok(lies("longjohns_fallen"));
    for (let i = 0; i < 24; i++) b.update("X");
    assert.ok(b.get("px") > b.get("g_bx", id) + 16, "now he can step over");
    // A minute and a half later, and after going away
    hold(b, "", () => b.get("g_stat", id) !== 3 || b.get("alarm") > 0 ? assert.fail("he woke") : false || (b.wakes = (b.wakes ?? 0) + 1) > 90 * 25, 90 * 25 + 5);
    visit(b, "Crypt", 15, 21, true);
    visit(b, "Cells", 8, 18, true);
    assert.equal(b.get("g_stat", id), 3);
    assert.ok(![1, 2, 3].some((s) => b.get("s_kind", s)));
    checkBackground(b);
  }
  // From every side, whether walking or running, and he never gets stuck
  for (const [key, x, y] of [["X", 8, 18], ["Z", 24, 18], ["K", 16, 16], ["O", 16, 21]]) for (const run of [[], ["SHIFT"]]) {
    const b = creepUp(MINER, 0), id = b.get("g_id", 1);
    b.update("P");
    visit(b, "Cells", x, y);
    b.set("g_bx", 128, id); b.set("g_by", R.feetToTop(18), id);
    for (let i = 0; i < 160 && !b.get("uniform"); i++) b.update(key, ...run);
    assert.equal(b.get("uniform"), 1, key);
  }
});

test("clothes against light", () => {
  const sees = (o) => {
    const b = start(o.who ?? THIEF);
    visit(b, "Cells", 8 + o.cells, 17);
    if (o.uniform) b.set("uniform", 1);
    if (o.alarm) b.set("alarm", 30);
    if (o.dark) b.set("dark", 1);
    post(b, 1, o.kind ?? 2, 8, 17, "right");
    wait(b, 5);
    return state(b) !== PATROL;
  };
  assert.equal(sees({ cells: 15 }), true);
  assert.equal(sees({ cells: 15, uniform: 1 }), true, "a uniform is only for the gate");
  assert.equal(sees({ cells: 15, uniform: 1, who: ACTOR }), false, "but not the actor's");
  assert.equal(sees({ cells: 3, uniform: 1, who: ACTOR }), false);
  assert.equal(sees({ cells: 15, who: ACTOR }), true);
  assert.equal(sees({ cells: 15, uniform: 1, who: ACTOR, alarm: 1 }), true);
  assert.equal(sees({ cells: 15, dark: 1 }), false);
  assert.equal(sees({ cells: 2, dark: 1 }), true);
  assert.equal(sees({ cells: 15, dark: 1, uniform: 1 }), false, "he's still in his blues");
  assert.equal(sees({ cells: 15, uniform: 1, kind: 3, who: ACTOR }), true, "officers know their men");
});

test("the actor's uniform fools each guard for as long as the editor says, and that wears off out of sight", () => {
  const looks = start().sym.BLUFF_LOOKS, at = (dark = 0) => {
    const b = start(ACTOR);
    visit(b, "Cells", 23, 17);
    b.set("uniform", 1);
    b.set("dark", dark);
    b.set("dark_s", 40);
    post(b, 1, 2, 8, 17, "right");
    return b;
  };
  for (const dark of [0, 1]) { // red shows up in the dark, so it's the same
    const b = at(dark), n = hold(b, "", () => state(b) !== PATROL, looks * 3 + 6);
    assert.ok(Math.abs(n - looks * 3) <= 3, `${n} updates for ${looks} looks`);
    assert.equal(message(b), "Halt!");
  }
  const b = at();
  const glimpse = (n) => { for (let i = 0; i < n; i++) { b.set("g_time", 250, 1); b.update(); } };
  glimpse(looks * 3 - 6);
  assert.equal(state(b), PATROL);
  assert.ok(b.get("g_bluff", 1) >= looks - 3);
  b.set("s_left", 128, 1); // he looks the other way
  glimpse(looks * 3 + 3);
  assert.deepEqual([state(b), b.get("g_bluff", 1)], [PATROL, 0]);
  b.set("s_left", 0, 1);
  glimpse(looks * 3 - 6);
  assert.equal(state(b), PATROL, "as good as new");
  b.set("s_pose", 1); // aiming gives him away at once
  hold(b, "P", () => state(b) !== PATROL, 25);
});

test("the fuse box: lights out, and a guard puts them back on", () => {
  const b = start();
  visit(b, "Cell passage", 11, 7);
  hold(b, "O", () => b.get("dark") === 1, 60);
  assert.equal(message(b), "Lights out");
  assert.equal(b.get("pal", 2), 7, "walls can't be seen");
  b.set("px", 216); b.set("py", 144); // out of his way
  post(b, 1, 2, 4, 17, "down");
  b.set("s_face", 1, 1);
  hold(b, "", () => b.get("g_why", 1) === 2, 9 * 25);
  hold(b, "", () => b.get("dark") === 0, 30 * 25);
  assert.equal(message(b), "Lights on");
  assert.ok(b.get("s_x", 1) === 88, `he went to the box: ${b.get("s_x", 1)}`);
  assert.notEqual(b.get("pal", 2), 7);
  // with nobody there it takes longer
  const c = start();
  visit(c, "Cell passage", 11, 7);
  hold(c, "O", () => c.get("dark") === 1, 60);
  hold(c, "", () => c.get("dark") === 0, 41 * 25);
});

test("a shot lights a dark room for a moment", () => {
  const b = start();
  visit(b, "Cells", 8, 18);
  arm(b);
  b.set("dark", 1);
  face(b, "right");
  tap(b);
  const colours = () => [0, 1, 2, 3].map((i) => b.get("pal", i) ^ 7), lit = P.palettes[0].colours;
  assert.deepEqual(colours(), lit);
  wait(b, 8);
  assert.deepEqual(colours(), [0, lit[2], 0, lit[1]]); // each a step darker
  assert.deepEqual(colours(), darkened(lit));
});

test("doors: shut ones open, locked ones want a key or the thief's patience", () => {
  const patience = start().sym.PICK_TIME; // as set in the editor
  const push = (who, keys, n) => {
    const b = start(who);
    visit(b, "Wine cellar", 24, 15);
    b.set("kit", keys, KEYS);
    for (let i = 0; i < n; i++) b.update("O");
    return b;
  };
  let b = push(MINER, 0, 120);
  assert.equal(b.get("py"), 14 * 8 - 20);
  assert.equal(message(b), "Locked");
  b = push(MINER, 1, 40);
  assert.ok(b.get("py") < 82);
  assert.equal(b.get("kit", KEYS), 0);
  checkBackground(b);
  b = push(THIEF, 0, 12 + (patience >> 1));
  assert.equal(message(b), "Picking the lock");
  assert.ok(b.get("py") >= 92);
  b = push(THIEF, 0, 45 + patience);
  assert.ok(b.get("py") < 82);
  // A strong lock can't be picked, and says so, but any key opens it
  const strong = (keys) => {
    b = start(THIEF);
    visit(b, "Cell passage", 25, 17);
    b.set("kit", keys, KEYS);
    for (let i = 0; i < 150; i++) b.update("O");
    checkBackground(b);
    return b.get("py") < 12 * 8;
  };
  assert.equal(strong(0), false);
  assert.equal(message(b), "Needs a key");
  assert.equal(strong(1), true);
  assert.equal(b.get("kit", KEYS), 0);
  // Between rooms, both sides open
  b = start();
  visit(b, "Courtyard", 29, 13);
  b.set("kit", 1, KEYS);
  hold(b, "X", () => roomName(b) === "Main gate", 60);
  checkBackground(b);
  hold(b, "Z", () => roomName(b) === "Courtyard", 60);
});

test("chests take a while, less for the thief", () => {
  const time = (who) => {
    const b = start(who);
    visit(b, "Guardroom", 27, 5);
    const n = hold(b, "X", () => b.get("kit", GUN) === 1, 120);
    assert.equal(b.get("kit", SHOTS), 0, "it's empty");
    assert.equal(message(b), "A pistol");
    b.update();
    checkBackground(b);
    return n;
  };
  const [slow, quick] = [time(MINER), time(THIEF)];
  assert.ok(slow > 70 && quick < 40, `${slow}, ${quick}`);
});

test("barrels take as long to search, and one in 8 has food", () => {
  const search = (who, luck, health, n = 120) => {
    const b = start(who);
    visit(b, "Wine cellar", 28, 17);
    b.set("kit", 1, CROWBAR);
    b.set("luck", luck); b.set("health", health);
    let took = 0;
    for (let i = 1; i <= n; i++) { b.update("O"); if (!took && ["Food", "Empty"].includes(message(b))) took = i; }
    return { b, took, said: message(b) };
  };
  for (const [who, least, most] of [[MINER, 70, 85], [THIEF, 15, 30]]) {
    const all = Array.from({ length: 8 }, (_, luck) => search(who, luck, 1, most));
    assert.equal(all.filter((s) => s.b.get("health") === 2).length, 1);
    assert.equal(all.filter((s) => s.said === "Food").length, 1);
    for (const s of all) assert.ok(s.took >= least, `${s.took}`);
    all.forEach((s) => checkBackground(s.b));
    const luck = all.findIndex((s) => s.said === "Food"), full = search(who, luck, 3, most);
    assert.deepEqual([full.said, full.b.get("health"), full.b.get("luck")], ["Food", 3, luck], "it stays there until he's hungry");
  }
});

test("barrels want a crowbar, which isn't used up", () => {
  const b = start();
  visit(b, "Boiler room", 30, 7);
  hold(b, "O Z", () => b.get("kit", CROWBAR) === 1, 30);
  assert.equal(message(b), "A crowbar");
  b.update();
  checkBackground(b);
  visit(b, "Wine cellar", 28, 17);
  hold(b, "O", () => ["Food", "Empty"].includes(message(b)), 120);
  assert.equal(b.get("kit", CROWBAR), 1);
  for (let luck = 0; luck < 8; luck++) {
    const c = start();
    visit(c, "Wine cellar", 28, 17);
    c.set("health", 1); c.set("luck", luck);
    for (let i = 0; i < 120; i++) { c.update("O"); assert.notEqual(message(c), "Searching"); }
    assert.deepEqual([message(c), c.get("health"), c.get("luck")], ["Needs a crowbar", 1, luck]);
  }
});

test("six bags keep all that was in them, each its own", () => {
  const b = start(), had = [];
  for (let n = 0; n < 6; n++) {
    visit(b, "Cells", 4 + 3 * n, 18);
    had.push(Array.from({ length: 8 }, (_, i) => 1 + (n * 3 + i * 5) % 9));
    had[n].forEach((v, i) => b.set("kit", v, i));
    b.call("drop_kit");
    for (let i = 0; i < 8; i++) assert.equal(b.get("kit", i), 0);
  }
  for (let n = 0; n < 6; n++) {
    b.set("px", 200); b.set("py", 24);
    const slot = [0, 1, 2, 3, 4, 5].find((i) => b.get("d_ox", i) === 4 + 3 * n);
    b.call("take_bundle", { x: slot });
    assert.deepEqual(Array.from({ length: 8 }, (_, i) => b.get("kit", i)), had[n], `bag ${n}`);
    for (let i = 0; i < 8; i++) b.set("kit", 0, i);
  }
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => b.get("d_room", i)), [0, 0, 0, 0, 0, 0]);
});

test("the commandant's door is bolted: no key or thief gets in, but it opens from inside for nothing", () => {
  for (const [who, keys] of [[MINER, 9], [THIEF, 0]]) {
    const b = start(who);
    visit(b, "Gallery", 29, 11, true);
    for (const s of [1, 2, 3]) b.set("s_kind", 0, s);
    b.set("kit", keys, KEYS);
    for (let i = 0; i < b.sym.PICK_TIME + 60; i++) b.update("X");
    assert.deepEqual([roomName(b), message(b), b.get("kit", KEYS)], ["Gallery", "Bolted inside", keys]);
  }
  const b = start();
  visit(b, "Commandant", 2, 11, true);
  for (const s of [1, 2, 3]) b.set("s_kind", 0, s);
  hold(b, "Z", () => roomName(b) === "Gallery", 60);
  assert.equal(b.get("kit", KEYS), 0);
  hold(b, "X", () => roomName(b) === "Commandant", 60); // and it stays open
  checkBackground(b);
});

test("picking things up", () => {
  const b = start();
  visit(b, "Barracks", 26, 20);
  hold(b, "X", () => b.get("kit", KEYS) === 1, 30);
  b.update();
  checkBackground(b);
  visit(b, "Guardroom", 8, 7);
  for (let i = 0; i < 12; i++) b.update("X");
  assert.equal(b.get("health"), 3); // he isn't hungry
  b.set("health", 1);
  wait(b, 1);
  hold(b, "Z", () => b.get("health") === 2, 20);
  b.update();
  checkBackground(b);
});

test("bullets come in twos, lying about or in a chest", () => {
  for (const [name, x, y, keys] of [["Coal cellar", 20, 7, "Z"], ["Sewer", 5, 20, "Z"], ["Cistern", 5, 20, "Z"], ["Catacombs", 25, 5, "X"]]) {
    const b = start();
    visit(b, name, x, y);
    b.set("kit", 3, SHOTS);
    hold(b, keys, () => b.get("kit", SHOTS) !== 3, 120);
    assert.deepEqual([b.get("kit", SHOTS), message(b)], [5, "Bullets"], name);
    b.update();
    checkBackground(b);
  }
});

test("officers follow from room to room; guards don't", () => {
  for (const kind of [3, 2]) {
    const b = start();
    visit(b, "Cells", 26, 18);
    post(b, 1, kind, 18, 18, "right");
    hold(b, "", () => state(b) === CHASE, 40);
    hold(b, "X SHIFT", () => roomName(b) === "Cell passage", 60);
    for (let i = 0; i < 75; i++) b.update("X");
    const came = [1, 2, 3].some((s) => b.get("s_kind", s) === 3);
    assert.equal(came, kind === 3);
    checkBackground(b);
  }
});

test("shot dead: the next prisoner finds the castle as it was left", () => {
  const b = start(MINER);
  visit(b, "Barracks", 26, 20);
  hold(b, "X", () => b.get("kit", KEYS) === 1, 30);
  arm(b, 4);
  b.set("health", 1);
  post(b, 1, 3, 19, 20, "right");
  b.set("uniform", 0);
  hold(b, "", () => b.get("dead", MINER) === 1, 200);
  b.to("choosing_who");
  b.to("read_keys");
  b.update();
  assert.deepEqual([b.text7(11).text, b.text7(12).text, b.text7(12).codes, b.text7(13).text], ["The Miner", "The Miner", [129, 141], ""]);
  b.update("K");
  b.update();
  b.update("K");
  assert.equal(b.get("who"), 3, "the dead are passed over");
  b.update();
  b.held = new Set(["P"]);
  b.to("main");
  b.held.clear();
  b.to("read_keys");
  assert.deepEqual([b.get("health"), b.get("kit", GUN), b.get("px")], [3, 0, 22 * 8]);
  visit(b, "Barracks", 26, 20);
  hold(b, "X", () => b.get("kit", GUN) === 1, 30);
  assert.deepEqual([b.get("kit", KEYS), b.get("kit", SHOTS)], [1, 4]);
  checkBackground(b);
  // Until nobody's left
  for (const w of [0, 1, 3, 4]) b.set("dead", w === 3 ? 0 : 1, w);
  b.set("health", 1);
  b.held.clear();
  b.cpu.sp = 0xff;
  b.cpu.pc = b.sym.hurt;
  b.to("ending");
  b.until((c) => c.pc === 0xfff4 && c.a === 129);
  assert.equal(b.text(10).text, "Nobody got out");
});

test("the main gate wants a uniform and papers", () => {
  const at = (uniform, papers) => {
    const b = start();
    visit(b, "Main gate", 15, 6);
    b.set("uniform", uniform);
    b.set("kit", papers, PAPERS);
    return b;
  };
  for (const [u, p] of [[0, 0], [1, 0], [0, 1]]) {
    const b = at(u, p);
    hold(b, "O", () => b.get("alarm") > 0, 60);
    assert.equal(message(b), "Papers, please!");
  }
  const b = at(1, 1);
  b.set("dead", 1, 4);
  b.held = new Set(["O"]);
  b.to("ending");
  b.held.clear();
  b.until((c) => c.pc === 0xfff4 && c.a === 129);
  assert.deepEqual([b.text(10).text, b.text(13).text], ["Out by the main gate!", "4 of the 5 are free"]);
});

/** The words on the last screen. */
const theEnd = (b) => {
  b.until((c) => c.pc === 0xfff4 && c.a === 129);
  return b.text(10).text;
};
/** Hold a key against something: the updates it takes to end the game, or null. */
const until = (b, key, limit) => {
  b.held = new Set([key]);
  for (let n = 1, over = false; n <= limit; n++) {
    b.cpu.step();
    b.until((c) => (over = c.pc === b.sym.ending) || c.pc === b.sym.read_keys);
    if (over) { b.held.clear(); return n; }
  }
  b.held.clear();
  return null;
};

test("digging wants a spade, takes the miner half the time, and keeps", () => {
  const at = (who, spade, lamp = 1) => {
    const b = start(who);
    visit(b, "Old tunnel", 14, 4);
    b.set("kit", spade, SPADE);
    b.set("kit", lamp, LAMP);
    return b;
  };
  const none = at(MINER, 0);
  assert.equal(until(none, "O", 60), null);
  assert.equal(message(none), "Loose stones");
  const blind = at(MINER, 1, 0);
  assert.equal(until(blind, "O", 60), null);
  assert.deepEqual([message(blind), blind.get("dug")], ["Too dark to dig", 0]);
  const slow = at(ACTOR, 1), fast = at(MINER, 1), t = [until(slow, "O", 1000), until(fast, "O", 1000)];
  assert.ok(t[0] > 600 && t[0] < 800 && Math.abs(t[0] - 2 * t[1]) < 40, `${t}`);
  assert.equal(theEnd(fast), "Out under the wall!");
  const c = at(ACTOR, 1);
  assert.equal(until(c, "O", 300), null);
  assert.equal(message(c), "Digging");
  const dug = c.get("dug");
  visit(c, "Kennels", 20, 8);
  visit(c, "Old tunnel", 14, 4);
  assert.equal(c.get("dug"), dug);
  assert.equal(until(c, "O", 300), null);
  assert.equal(message(c), "Nearly through");
  checkBackground(c);
  assert.ok(until(c, "O", 200));
});

test("digging is heard, but the miner's only close by", () => {
  for (const [who, hears] of [[ACTOR, true], [MINER, false]]) {
    const b = start(who);
    visit(b, "Old tunnel", 15, 4);
    b.set("kit", 1, SPADE);
    b.set("kit", 1, LAMP);
    post(b, 1, 2, 19, 13, "down");
    for (let i = 0; i < 24; i++) b.update("O");
    assert.equal(state(b) !== PATROL, hears, `prisoner ${who}`);
  }
});

test("the glider wants as many parts as the editor says, or one fewer for the pilot", () => {
  const all = start().sym.PARTS_NEEDED;
  for (const [who, parts, flies] of [[ACTOR, all - 1, false], [ACTOR, all, true], [PILOT, all - 2, false], [PILOT, all - 1, true], [PILOT, all, true]]) {
    const b = start(who);
    visit(b, "Launch platform", 15, 14);
    b.set("kit", parts, PARTS);
    assert.equal(until(b, "O", 30) !== null, flies, `prisoner ${who} with ${parts}`);
    assert.equal(flies ? theEnd(b) : message(b), flies ? "Out over the rooftops!" : "Needs more parts");
  }
});

test("dogs smell him in uniform, in the dark and from behind, unless he's the mouse", () => {
  for (const [who, cells, barks] of [[ACTOR, 5, true], [ACTOR, 9, false], [MOUSE, 5, false]]) {
    const b = start(who);
    visit(b, "Cells", 8, 18);
    b.set("uniform", 1);
    b.set("dark", 1, 0);
    post(b, 1, 5, 8 + cells, 18, "right");
    post(b, 2, 2, 28, 18, "right");
    b.set("s_kind", barks ? 2 : 0, 2);
    let woof = false;
    for (let i = 0; i < 12; i++) { b.update(); woof ||= message(b) === "Woof!"; }
    assert.equal(woof, barks, `prisoner ${who} at ${cells}`);
    if (barks) assert.notEqual(state(b, 2), PATROL, "the guard comes to see");
    checkBackground(b);
  }
});

test("a dog outpaces a walk but not a run, can't be knocked out or held up, and runs off when shot", () => {
  const gap = (...keys) => {
    const b = start();
    visit(b, "Cells", 12, 18);
    post(b, 1, 5, 6, 18, "right");
    b.set("g_state", CHASE, 1);
    const d = () => b.get("px") - b.get("s_x", 1), was = d();
    for (let i = 0; i < 24; i++) b.update("X", ...keys);
    return d() - was;
  };
  assert.ok(gap() < 0 && gap("SHIFT") > 0, `${gap()} ${gap("SHIFT")}`);
  const b = start();
  visit(b, "Cells", 14, 18);
  face(b, "right");
  post(b, 1, 5, 16, 18, "right");
  assert.equal(b.get("blow"), 0);
  arm(b);
  for (let i = 0; i < 10; i++) b.update("P");
  assert.notEqual(state(b), HELD);
  const c = start(MOUSE);
  visit(c, "Cells", 8, 18);
  arm(c);
  face(c, "right");
  post(c, 1, 5, 18, 18, "right");
  const id = c.get("g_id", 1);
  tap(c);
  hold(c, "", () => c.get("s_kind", 1) === 0, 30);
  assert.equal(c.get("g_stat", id), 5);
  checkBackground(c);
  visit(c, "Cells", 8, 18, true);
  assert.ok(![1, 2, 3].some((s) => c.get("s_kind", s) && c.get("g_id", s) === id), "gone for good");
});

test("what's opened or taken stays so, until a new game", () => {
  const b = start(MINER), bytes = () => Buffer.from(b.mem.slice(b.sym.ROOM, b.sym.ROOM + 150)).toString("hex");
  const places = { Barracks: [26, 20], Guardroom: [27, 5], Courtyard: [29, 13], "Main gate": [1, 13] }, was = {}, left = {};
  const look = (into) => { for (const [n, at] of Object.entries(places)) { visit(b, n, ...at); into[n] = bytes(); checkBackground(b); } };
  look(was);
  visit(b, "Barracks", 26, 20);
  hold(b, "X", () => b.get("kit", KEYS) === 1, 30);
  left.Barracks = bytes();
  visit(b, "Guardroom", 27, 5);
  hold(b, "X", () => b.get("kit", GUN) === 1, 120);
  left.Guardroom = bytes();
  visit(b, "Courtyard", 29, 13);
  hold(b, "X", () => { left.Courtyard = roomName(b) === "Courtyard" ? bytes() : left.Courtyard; return roomName(b) === "Main gate"; }, 60);
  left["Main gate"] = bytes();
  const now = {}, size = (n) => 2 * R.encodeRoom(P.rooms.find((r) => r.name === n), () => 0).length; // the last room's is left after it
  look(now);
  for (const n in places) {
    assert.notEqual(now[n].slice(0, size(n)), was[n].slice(0, size(n)), `${n} has changed`);
    assert.equal(now[n].slice(0, size(n)), left[n].slice(0, size(n)), `${n} is as he left it`);
  }
  b.cpu.sp = 0xff;
  b.cpu.pc = b.sym.new_castle;
  b.to("title");
  b.passTitle();
  b.begin(MINER);
  const again = {};
  look(again);
  for (const n in places) assert.equal(again[n].slice(0, size(n)), was[n].slice(0, size(n)), `${n} is put back`);
});

test("an officer who follows and comes home again is still only one officer", () => {
  const b = start();
  visit(b, "Guardroom", 14, 22, true);
  const officers = () => [1, 2, 3].filter((s) => b.get("s_kind", s) === 3);
  const s = officers()[0], id = b.get("g_id", s);
  b.set("s_x", 14 * 8, s); b.set("s_y", R.feetToTop(19), s); b.set("s_face", 0, s); b.set("g_time", 250, s);
  hold(b, "", () => state(b, s) === CHASE, 40);
  hold(b, "K SHIFT", () => roomName(b) === "Courtyard", 90);
  hold(b, "X", () => officers().some((n) => b.get("g_id", n) === id), 90); // here he comes
  b.set("s_y", 60, officers().find((n) => b.get("g_id", n) === id)); // but keep him off
  b.set("px", 14 * 8); b.set("py", 0);
  hold(b, "O SHIFT", () => roomName(b) === "Guardroom", 90);
  assert.deepEqual([officers().length, b.get("follow_t") > 0], [0, true], "not at his post: he's on his way");
  hold(b, "", () => officers().length === 1, 40);
});

test("a mark shows whenever P would knock a guard out, and at no other time", () => {
  const b = start(), art = P.find(R.MARK).rows;
  visit(b, "Cells", 11, 18);
  post(b, 1, 2, 16, 18, "right");
  face(b, "right");
  let shown = 0;
  const drawn = () => {
    if (!b.get("blow_hi")) return false;
    const c = b.copy();
    c.call("blow_off");
    const under = c.pixels(), got = b.pixels(), x = b.get("s_x", 1) & 254, y = b.get("s_sy", 1) - 9;
    art.forEach((r, j) => [...r].forEach((v, i) => { if (+v) under[(y + j) * 256 + x + i] = +v; }));
    assert.deepEqual(got, under, "just the mark, over his head");
    return true;
  };
  for (let i = 0; i < 24; i++) {
    b.update("X");
    const c = b.copy();
    c.timer = 0;
    c.update("P");
    const would = c.get("s_kind", 1) === 0;
    assert.equal(drawn(), would, `at ${b.get("px")}`);
    shown += would;
  }
  assert.ok(shown > 5 && shown < 24, `${shown} times`);
  post(b, 1, 2, 16, 18, "right");
  b.set("px", 14 * 8);
  b.update();
  assert.ok(drawn());
  b.timer = 0;
  b.update("P");
  wait(b, 2);
  assert.deepEqual([b.get("s_kind", 1), b.get("blow_hi")], [0, 0]);
  checkBackground(b);
});

test("in a stolen uniform the actor is drawn as a guard, and nobody else is", () => {
  const b = start(ACTOR), art = (n) => P.find(n).rows.join("");
  visit(b, "Cells", 16, 21);
  const drawn = (w = 8) => {
    const p = b.pixels(), x = b.get("s_sx"), y = b.get("s_sy");
    return Array.from({ length: 24 }, (_, j) => p.slice((y + j) * 256 + x, (y + j) * 256 + x + w).join("")).join("");
  };
  arm(b);
  for (const [who, uniform] of [["prisoner", 0], ["guard", 1]]) {
    b.set("uniform", uniform);
    for (const [way, view] of [["right", "side"], ["down", "front"], ["up", "back"]]) {
      face(b, way);
      wait(b, 3);
      assert.equal(drawn(), art(`${who}_${view}`), `${who} facing ${way}`);
      for (let i = 0; i < 12; i++) b.update("P");
      assert.equal(drawn(view === "side" ? 12 : 8), art(`${who}_aim_${view}`), `${who} aiming ${way}`);
      wait(b, 3);
    }
  }
  const frames = new Set(), walk = P.anims.find((a) => a.name === "guard walk up").frames;
  for (let i = 0; i < 24; i++) { b.update("O"); if (b.get("s_moving") && !(b.get("s_x") & 3)) frames.add(drawn()); }
  const want = walk.map((f) => P.find(f.sprite).rows.map((r) => (f.flip ? [...r].reverse().join("") : r)).join(""));
  assert.ok(want.every((w) => frames.has(w)), "walking");
  for (const [who, fallen] of [[ACTOR, "guard_fallen"], [MINER, "prisoner_fallen"]]) {
    const c = b.copy(), d = b.copy();
    c.set("who", who);
    c.call("own_body");
    d.set("t0", d.get("px"));
    d.call("body", { a: d.get("py"), x: spriteId(fallen) });
    assert.deepEqual(c.pixels(), d.pixels(), "and shot");
  }
  const m = start(MINER);
  visit(m, "Cells", 16, 21);
  m.set("uniform", 1);
  face(m, "right");
  wait(m, 3);
  const p = m.pixels(), x = m.get("s_sx"), y = m.get("s_sy");
  assert.equal(Array.from({ length: 24 }, (_, j) => p.slice((y + j) * 256 + x, (y + j) * 256 + x + 8).join("")).join(""), art("prisoner_side"));
});

test("walking into something, he stands", () => {
  const b = start(), wall = R.renderRoom(P.rooms.find((r) => r.name === "Cells"), P.find).pixels;
  const drawnAs = (n, flip) => { // with the wall behind him wherever the picture is black
    const p = b.pixels(), art = P.find(n).rows.map((r) => (flip ? [...r].reverse().join("") : r)).join("");
    return [...art].every((c, i) => { const at = (b.get("s_sy") + (i >> 3)) * 256 + b.get("s_sx") + (i & 7); return p[at] === (+c || wall[at]); });
  };
  for (const [key, view] of [["Z", "side"], ["K", "front"], ["O", "back"]]) for (const run of [[], ["SHIFT"]]) {
    visit(b, "Cells", 6, 20);
    let still = 0;
    for (let i = 0; i < 60 && still < 6; i++) {
      const x = b.get("px"), y = b.get("py");
      b.update(key, ...run);
      if (b.get("px") !== x || b.get("py") !== y) { still = 0; assert.ok(b.get("s_moving")); continue; }
      if (++still > 1) assert.ok(drawnAs(`prisoner_${view}`, key === "Z"), `${key} ${run}`);
    }
    assert.equal(still, 6, `${key} reaches a wall`);
  }
  visit(b, "Cells", 4, 21);
  b.update("K", "X"); // along the wall he still walks
  assert.ok(b.get("s_moving"));
});

/** Whether the alarm's icon goes on and off. */
function flashes(b) {
  const c = b.copy(), seen = new Set();
  for (let i = 0; i < 32; i++) { c.update(); seen.add(c.text(23, 15, 16).ink > 0); }
  return seen.size === 2;
}

test("one status line: hearts, kit packed together, alarm, who and where, with room for all of it", () => {
  const b = start(MOUSE);
  visit(b, "Cells", 4, 10);
  assert.equal(message(b), "Cells", "the room's name on the way in");
  const left = () => b.pixels(192).slice(184 * 256).filter((_, i) => (i & 255) < 16 * 8).join("");
  b.update(); // with the rest of the line still there, and kept up to date
  const before = left();
  assert.ok(/[1-3]/.test(before));
  b.set("kit", 3, KEYS); b.set("kit_dirty", 1); b.update();
  assert.notEqual(left(), before);
  assert.equal(message(b), "Cells");
  b.set("kit", 0, KEYS); b.set("kit_dirty", 1); b.update();
  assert.equal(left(), before);
  const line = () => { b.set("msg", 0); b.set("msg_t", 1); b.update(); b.update(); const p = b.pixels(192); return Array.from({ length: 32 }, (_, c) => Array.from({ length: 64 }, (_, i) => p[(184 + (i >> 3)) * 256 + c * 8 + (i & 7)]).some(Boolean) ? "#" : ".").join(""); };
  assert.equal(line(), "##...................#####.#####");
  assert.equal(b.text(23, 1, 2).text, String(b.get("health")), "a heart, and how many");
  assert.deepEqual([b.text(23, 21, 26), b.text(23, 27)], [{ text: "Mouse", ink: 3 }, { text: "Vault", ink: 1 }]);
  [9, 1, 1, 9, 1, 9, 1, 1, 1].forEach((n, i) => b.set("kit", n, i));
  b.set("alarm", 30); b.set("kit_dirty", 1);
  const full = new Set([line(), ...Array.from({ length: 15 }, () => { b.update(); return line(); })]);
  assert.deepEqual([...full].sort(), ["##.#############.....#####.#####", "##.############......#####.#####"], "the alarm's icon flashes");
  assert.deepEqual([4, 8, 11].map((c) => b.text(23, c, c + 1).text), ["9", "9", "9"]);
});

test("every room says its name", () => {
  const b = start();
  let slowest = 0;
  for (const r of P.rooms) {
    const t = b.cpu.cycles;
    visit(b, r.name, 5, 20);
    slowest = Math.max(slowest, b.cpu.cycles - t);
    assert.equal(message(b), r.name);
  }
  console.log(`rooms: the slowest to go into takes ${(slowest / FRAME / 50).toFixed(2)} seconds`);
  assert.ok(slowest < 20 * FRAME);
});

test("a room's name stays up for 10 seconds, or until there's something else to say, which stays for 2", () => {
  const stays = (b) => { // updates until the prisoner and floor are back
    const was = message(b);
    for (let i = 1; i < 400; i++) { b.update(); if (b.get("msg") > 127) return i; assert.equal(message(b), was); }
  };
  const b = start();
  visit(b, "Cells", 4, 10);
  assert.ok(Math.abs(stays(b) - 250) <= 1);
  assert.deepEqual([b.text(23, 21, 26).text, b.text(23, 27).text], ["Thief", "Vault"]);
  visit(b, "Cells", 4, 10);
  wait(b, 20);
  b.call("say", { a: b.sym.T_LOCKED });
  assert.equal(message(b), "Locked");
  b.cpu.sp = 0xff; b.cpu.pc = b.sym.main; b.to("read_keys");
  assert.ok(Math.abs(stays(b) - 50) <= 1);
});

test("the status line shows a uniform only when he has one", () => {
  const b = game("uniform icon");
  visit(b, "Cells", 4, 10);
  const icon = (on) => {
    b.set("uniform", on);
    b.set("kit_dirty", 1);
    wait(b, 60);
    b.update();
    const p = b.pixels(192);
    return Array.from({ length: 64 }, (_, i) => p[(23 * 8 + (i >> 3)) * 256 + 3 * 8 + (i & 7)]).filter(Boolean).length;
  };
  assert.equal(icon(0), 0);
  assert.ok(icon(1) > 20);
});
