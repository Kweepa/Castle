// Every way out of the castle, played from the keyboard with the guards on duty, with and without the talent that helps.
import test from "node:test";
import assert from "node:assert/strict";
import { Bot, NAMES } from "./bot.mjs";
import { checkBackground, LAMP, PAPERS, PARTS, R, rooms, SPADE, sprites } from "./play.mjs";
import { checkWays } from "../tools/ways.mjs";

test("no order of using the keys closes a way out, and everything can be reached", () => {
  const { problems, keys, locks } = checkWays(rooms, sprites);
  assert.deepEqual(problems, []);
  assert.ok(keys > 0 && locks > 0);
  const without = (name, sprite) => rooms.map((r) => (r.name === name ? { ...r, objects: r.objects.filter((o) => o.sprite !== sprite && o.holds !== sprite) } : r));
  assert.match(checkWays(without("Tool shed", "item_spade"), sprites).problems.join(), /the tunnel/); // it does notice
  const few = rooms.map((r) => (["Kennels", "Ice house"].includes(r.name) ? r : { ...r, objects: r.objects.filter((o) => o.sprite !== "item_key" && o.holds !== "item_key") }));
  assert.match(checkWays(few, sprites).problems.join(), /bad choice of locked doors/);
});

const has = (n, v = 1) => (b) => b.get("kit", n) >= v, never = () => false, got = () => true;
const anywhere = (bot, name) => Array.from({ length: R.COLS * R.ROWS }, (_, i) => bot.cell(name, i % R.COLS, Math.floor(i / R.COLS)));
const WAYS = {
  "by the main gate": ["Out by the main gate!", (bot) => [
    () => bot.use("Commandant", "item_papers", has(PAPERS)),
    () => bot.use("Main gate", "main_gate", never),
  ]],
  "under the wall": ["Out under the wall!", (bot) => [
    () => bot.use("Tool shed", "item_spade", has(SPADE)),
    () => bot.use("South tower", "item_lamp", has(LAMP)),
    () => bot.go("the tunnel", [bot.cell("Old tunnel", 30, 10)]),
    () => bot.knockOut(), // he'd hear the digging
    () => bot.use("Old tunnel", "loose_stones", never, 1500),
  ]],
  "over the rooftops": ["Out over the rooftops!", (bot, name) => [
    () => bot.use("Library", "item_key", got),
    ...(name === "thief" ? [] : [() => bot.go("get out of the guard's sight", [bot.cell("Armoury", 14, 9)])]), // he comes up towards the door
    () => bot.use("Armoury", "item_glider", has(PARTS)),
    ...(name === "pilot" ? [] : [
      ...(name === "thief" ? [] : [() => bot.go("the workshop", anywhere(bot, "Loft workshop")), () => bot.knockOut()]), // he walks right past the chest
      () => bot.use("Loft workshop", "item_glider", has(PARTS, 2)),
      () => bot.use("Loft workshop", "item_key", got),
    ]),
    () => bot.use("South walk", "item_glider", has(PARTS, name === "pilot" ? 2 : 3)),
    () => bot.use("Launch platform", "glider_frame", never),
  ]],
};
for (const [way, [text, play]] of Object.entries(WAYS)) for (const [who, name] of NAMES.entries()) {
  test(`the ${name} can get out ${way}`, () => {
    const bot = new Bot(`win ${name} ${way}`.replaceAll(" ", "_"), who);
    bot.play([
      () => bot.go("the passage", [bot.cell("Cell passage", 3, 18)]),
      ...(way === "by the main gate" ? [() => { bot.knockOut(); checkBackground(bot.b); }] : []), // for his uniform
      () => bot.use("Kennels", "item_key", got),
      () => bot.use("Garage", "item_key", got),
      ...play(bot, name),
    ]);
    assert.ok(bot.out);
    bot.b.until((c) => c.pc === 0xfff4 && c.a === 129);
    assert.equal(bot.b.text(10).text, text);
    console.log(`${name}: out ${way} in about ${bot.seconds()} seconds of play, ${bot.tries} tries`);
  });
}
