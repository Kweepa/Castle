// Every way out of the castle, played from the keyboard with the guards on duty, with and without the talent that helps.
import test from "node:test";
import assert from "node:assert/strict";
import { Bot, NAMES } from "./bot.mjs";
import { checkBackground, rooms, sprites } from "./play.mjs";
import { checkWays } from "../tools/ways.mjs";

test("no order of using the keys closes a way out, and everything can be reached", () => {
  const { problems, keys, locks } = checkWays(rooms, sprites);
  assert.deepEqual(problems, []);
  assert.ok(keys > 0 && locks > 0);
  const without = (name, sprite) => rooms.map((r) => (r.name === name ? { ...r, objects: r.objects.filter((o) => o.sprite !== sprite && o.holds !== sprite) } : r));
  assert.match(checkWays(without("Tool shed", "item_spade"), sprites).problems.join(), /the tunnel/); // it does notice
  assert.match(checkWays(without("Ante-room", "item_key"), sprites).problems.join(), /way out/);
});

const has = (n, v = 1) => (b) => b.get("kit", n) >= v, never = () => false;
const WAYS = {
  "by the main gate": ["Out by the main gate!", (bot) => [
    () => bot.use("Commandant", "item_papers", has(1)),
    () => bot.use("Main gate", "main_gate", never),
  ]],
  "under the wall": ["Out under the wall!", (bot) => [
    () => bot.use("Ice house", "item_key", has(0)),
    () => bot.use("Tool shed", "item_spade", has(4)),
    () => bot.go("the tunnel", [bot.cell("Old tunnel", 30, 10)]),
    () => bot.knockOut(), // he'd hear the digging
    () => bot.use("Old tunnel", "loose_stones", never, 1500),
  ]],
  "over the rooftops": ["Out over the rooftops!", (bot, who) => [
    () => bot.use("Garage", "item_glider", has(5)),
    () => bot.use("Loft workshop", "item_glider", has(5, 2)),
    ...(NAMES[who] === "pilot" ? [] : [
      () => bot.use("Library", "item_key", has(0)),
      () => bot.use("Armoury", "item_glider", has(5, 3)),
    ]),
    () => bot.use("Infirmary", "item_key", has(0)),
    () => bot.use("Launch platform", "glider_frame", never),
  ]],
};
for (const [way, name] of [["by the main gate", "actor"], ["by the main gate", "thief"], ["under the wall", "miner"], ["under the wall", "mouse"],
  ["over the rooftops", "pilot"], ["over the rooftops", "actor"]]) {
  test(`the ${name} can get out ${way}`, () => {
    const who = NAMES.indexOf(name), bot = new Bot(`win ${name} ${way}`.replaceAll(" ", "_"), who), [text, play] = WAYS[way];
    bot.play([
      () => bot.go("the passage", [bot.cell("Cell passage", 3, 18)]),
      () => { bot.knockOut(); checkBackground(bot.b); }, // for his uniform
      () => bot.use("Kennels", "item_key", has(0)),
      ...play(bot, who),
    ]);
    assert.ok(bot.out);
    bot.b.until((c) => c.pc === 0xfff4 && c.a === 129);
    assert.equal(bot.b.text(10).text, text);
    console.log(`${name}: out ${way} in about ${bot.seconds()} seconds of play, ${bot.tries} tries`);
  });
}
