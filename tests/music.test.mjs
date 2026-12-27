// The tunes, as the sound chip gets them, against assets/music.txt.
import test from "node:test";
import assert from "node:assert/strict";
import { Beeb, build, FRAME } from "./beeb.mjs";
import { game, visit, wait, rooms } from "./play.mjs";
import { loadMusic, readMusic, packMusic, steps, seconds } from "../tools/music.mjs";

const first = game("music"), tunes = loadMusic();
const frames = (b, n) => { for (; n--;) { b.cpu.cycles = b.nextFrame; b.frame(); } };
/** The tune for a floor from its beginning, n frames of it. */
function play(floor, n) {
  const b = first.copy();
  b.set("playing", 0xff);
  b.set("floor", floor);
  frames(b, n);
  return b;
}
/** What was heard from each voice: [frame, MIDI number to a hundredth] for each note, and the loudness each frame. */
function heard(b) {
  const at = b.chip[0][0], voices = [0, 1].map(() => ({ notes: [], low: 0, vol: 15, loud: [] }));
  let latch = 0;
  for (const [n, byte] of b.chip) {
    const f = n - at;
    if (byte & 0x80) latch = byte;
    const v = voices[(latch >> 5) & 3];
    assert.ok(v, "only channels 2 and 3");
    if (!(byte & 0x80)) v.count = v.low | ((byte & 63) << 4);
    else if (!(byte & 0x10)) v.low = byte & 15;
    else {
      const vol = byte & 15;
      if (v.count) { v.notes.push([f, 69 + 12 * Math.log2(125000 / v.count / 440)]); v.count = 0; }
      else assert.ok(!v.notes.length || vol === v.vol + 1, "fading a step at a time"); // first the last tune dies away
      v.vol = vol;
      v.loud[f] = 15 - vol;
    }
  }
  return voices;
}

test("each floor has a tune of 20 to 40 seconds, and so has the title", () => {
  assert.equal(tunes.length, 5);
  for (const t of tunes) assert.ok(seconds(t) >= 20 && seconds(t) <= 40, `${t.name}: ${seconds(t)}`);
});

test("the chip plays every note in music.txt, in time and in tune, and starts again without a gap", () => {
  tunes.forEach((t, floor) => {
    const long = steps(t.voices[0]) * t.speed, voices = heard(play(floor, long + 100));
    t.voices.forEach((v, k) => {
      const want = [];
      let at = 0;
      for (const [p, l] of [...v.notes, ...v.notes]) { if (p && at < long + 100) want.push([at, p]); at += l * t.speed; }
      const got = voices[k].notes;
      assert.deepEqual(got.map(([f, p]) => [f, Math.round(p)]), want, `${t.name}, voice ${k}`);
      for (const [, p] of got) assert.ok(Math.abs(p - Math.round(p)) < 0.2, `${t.name} out of tune: ${p}`);
      for (const [f] of got) assert.equal(voices[k].loud[f], v.loud);
    });
  });
});

test("the title and the choice of prisoner have a tune of their own, and the end has none", () => {
  const loud = (b) => { // what's still to be heard after a second and a half, once the last notes have died away
    frames(b, 75);
    b.chip = [];
    frames(b, 100);
    return b.chip.length;
  };
  const b = new Beeb(build("quiet"));
  b.cpu.pc = b.sym.init;
  b.to("let_go");
  assert.equal(b.get("tele"), 7);
  assert.ok(loud(b) > 0, "title");
  assert.deepEqual([b.get("playing"), b.get("m_speed")], [4, tunes[4].speed]);
  const at = b.get("m_pos");
  b.passTitle();
  assert.equal(b.get("playing"), 4);
  assert.ok(b.get("m_pos") >= at, "it carries on from one to the other");
  assert.ok(loud(b) > 0, "choice");
  b.begin(1);
  assert.ok(loud(b) > 0, "cells");
  assert.equal(b.get("playing"), 0);
  b.cpu.sp = 0xff;
  b.cpu.pc = b.sym.new_castle;
  b.to("title");
  b.to("let_go");
  frames(b, 1);
  assert.equal(b.get("playing"), 4, "title again");
  b.passTitle();
  b.begin(2);
  b.cpu.a = b.sym.T_LOST;
  b.cpu.pc = b.sym.ending;
  b.to("let_go");
  assert.equal(b.text(10).text, "Nobody got out");
  assert.equal(loud(b), 0, "the end");
});

test("the tune changes with the floor and carries on from room to room", () => {
  const b = first.copy(), names = [0, 1, 2, 3].map((f) => rooms.filter((r) => r.floor === f).slice(0, 2).map((r) => r.name));
  for (const [f, [one, other]] of names.entries()) {
    visit(b, one, 16, 12);
    wait(b, 3);
    assert.equal(b.get("playing"), f);
    assert.equal(b.get("m_speed"), tunes[f].speed);
    const at = b.get("m_pos", 1) + b.get("m_count", 1);
    visit(b, other, 16, 12);
    wait(b, 3);
    assert.equal(b.get("playing"), f);
    assert.ok(b.get("m_pos", 1) + b.get("m_count", 1) !== at || b.get("m_left", 1), "not begun again");
  }
});

test("going into rooms and playing the game leave the tune alone", () => {
  for (const t of [0, 1, 2, 3]) {
    const b = first.copy(), here = rooms.filter((r) => r.floor === t);
    b.set("playing", 0xff);
    b.chip = [];
    let kept = [];
    walk: for (const r of here) {
      visit(b, r.name, 16, 12, true);
      for (let i = 0; i < 25; i++) {
        b.update(["X", "Z", "K", "O"][(i >> 2) & 3], "SHIFT");
        if (b.get("floor") !== t) break walk; // up some stairs, to another tune
        kept = [...b.chip];
      }
    }
    b.chip = kept;
    heard(b).forEach((v, k) => {
      const want = tunes[t].voices[k].notes.map(([p]) => p).filter(Boolean), got = v.notes.map(([, p]) => Math.round(p));
      assert.ok(got.length > 5, `${tunes[t].name}, voice ${k}: ${got.length} notes`);
      got.forEach((p, i) => assert.equal(p, want[i % want.length], `${tunes[t].name}, voice ${k}, note ${i}`));
    });
  }
});

test("the effects keep to the other channels, and the music takes little of each frame", () => {
  const b = play(1, 2000);
  assert.ok(b.longest < FRAME / 25, `${b.longest} cycles`);
  const effects = Object.keys(b.sym).filter((k) => /^S_[A-Z]+$/.test(k));
  assert.equal(effects.length, 11);
  for (const name of effects) {
    b.sounds = [];
    b.call("sfx", { a: b.sym[name] });
    assert.ok(b.sounds.length > 0 && b.sounds.length <= 5, `${name} fits the OS's buffer`);
    b.sounds.forEach(([channel, , loud, , pitch, , length], i) => {
      assert.equal(channel & 0xee, 0, name);
      assert.equal(channel & 1, b.sounds[0][0] & 1, `${name} is all on one channel`);
      assert.equal(channel >> 4, i ? 0 : 1, `${name}: only its start interrupts`);
      assert.ok(loud >= 0xf1 && (channel & 1 || pitch < 8) && length > 0, name);
    });
  }
});

test("mistakes in music.txt are explained", () => {
  const good = "[A]\nspeed 5\nhigh 9 2 = C4 D4:2\nlow 9 2 = C3:3";
  assert.equal(packMusic(readMusic(good)).tunes.length, 1);
  for (const [text, why] of [["C4 D4:2|C4 D4", /lasts 2 steps/], ["C4 |H4", /isn't a note/], ["C3:3|A2:3", /below B2/], ["speed 5|sped 5", /make sense/], ["D4:2|D4:0", /no length/]]) {
    const [a, b] = text.split("|");
    assert.throws(() => readMusic(good.replace(a, b)), why);
  }
});
