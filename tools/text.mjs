// Packs everything the game says with a Huffman code: the commoner a letter, the fewer bits it takes.
// In the game, print and next_char in src/castle.asm read it.
import { readFileSync } from "node:fs";

/** assets/text.txt as [name, words] pairs. */
export function readTexts(path) {
  return readFileSync(path, "utf8").split(/\r?\n/).filter((l) => l.trim() && !l.startsWith("#")).map((l) => {
    const at = l.indexOf(" ");
    return [l.slice(0, at), l.slice(at + 1)];
  });
}
/**
 * {letters, count, first, bytes}: the letters from the shortest code to the longest, how many have codes of 1, 2, 3... bits,
 * where each of those lengths starts among the letters, and the packed texts, one after another with a 0 after each.
 */
export function packTexts(texts) {
  const all = texts.map((t) => t + "\0").join(""), uses = new Map();
  for (const c of all) uses.set(c, (uses.get(c) ?? 0) + 1);
  let trees = [...uses].map(([c, n]) => ({ n, codes: [[c, 0]] }));
  while (trees.length > 1) {
    trees.sort((a, b) => a.n - b.n);
    const [a, b] = trees.splice(0, 2);
    trees.push({ n: a.n + b.n, codes: [...a.codes, ...b.codes].map(([c, d]) => [c, d + 1]) });
  }
  const codes = trees[0].codes.sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1)), longest = codes.at(-1)[1];
  const count = Array.from({ length: longest }, (_, i) => codes.filter((c) => c[1] === i + 1).length);
  const first = count.map((_, i) => count.slice(0, i).reduce((n, v) => n + v, 0));
  const bitsOf = new Map();
  let code = 0, was = 0;
  for (const [c, len] of codes) {
    code <<= len - was; was = len;
    bitsOf.set(c, code.toString(2).padStart(len, "0"));
    code++;
  }
  const bits = [...all].map((c) => bitsOf.get(c)).join("");
  const bytes = bits.match(/.{1,8}/g).map((b) => parseInt(b.padEnd(8, "0"), 2));
  return { letters: codes.map(([c]) => c.charCodeAt(0)), count, first, bytes };
}
