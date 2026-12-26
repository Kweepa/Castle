// node --test tests/*.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import * as m from "../editor/js/model.js";

const root = new URL("..", import.meta.url);
const doc = JSON.parse(readFileSync(new URL("assets/graphics.json", root)));

test("graphics.json is sound", () => assert.deepEqual(m.problems(doc), []));

test("Mode 1 bytes match known values", () => {
  assert.equal(m.encodeByte("0000"), 0x00);
  assert.equal(m.encodeByte("1111"), 0x0f);
  assert.equal(m.encodeByte("2222"), 0xf0);
  assert.equal(m.encodeByte("3333"), 0xff);
  assert.equal(m.encodeByte("3000"), 0x88);
  assert.equal(m.encodeByte("0012"), 0x12);
});

test("edits keep the shape and undo themselves", () => {
  const r = ["0123", "3210", "0011"];
  assert.deepEqual(m.flipH(m.flipH(r)), r);
  assert.deepEqual(m.nudge(r, 1, 0), ["3012", "0321", "1001"]);
  assert.deepEqual(m.nudge(r, 0, 1), ["0011", "0123", "3210"]);
  assert.deepEqual(m.nudge(m.nudge(r, 1, -1), -1, 1), r);
  assert.deepEqual(m.resize(r, 8, 2), ["01230000", "32100000"]);
  assert.deepEqual(m.fill(["000", "010", "000"], 0, 0, 2), ["222", "212", "222"]);
  assert.deepEqual(m.paste(r, ["33", "33"], 2, -1), ["0133", "3210", "0011"]);
  assert.equal(m.linePoints(0, 0, 5, 2).length, 6);
});

test("sprites marked as from the PNG can be cut from it again", () => {
  const py = "import sys,json;from PIL import Image;i=Image.open(sys.argv[1]).convert('RGBA');" +
    "print(json.dumps([i.width,i.height,list(i.tobytes())]))";
  const [width, height, data] = JSON.parse(execFileSync("python",
    ["-c", py, new URL("castlewolf_beeb.png", root).pathname.replace(/^\/(\w:)/, "$1")], { maxBuffer: 1 << 26 }));
  const cut = doc.sprites.filter((s) => s.source);
  assert.ok(cut.length > 10);
  for (const s of cut) {
    const rows = m.cutImage({ width, height, data }, s.source);
    assert.ok(rows.length === s.source.h && rows[0].length >= s.source.w, s.name);
    const fitted = m.resize(rows, s.w, s.h); // as the editor does, since he may have made it another size
    assert.ok(fitted.length === s.h && fitted.every((r) => r.length === s.w), s.name);
  }
});
