// The music in assets/music.txt, checked and packed for the player in src/castle.asm.
import { readFileSync } from "node:fs";

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const LOWEST = 47; // B2: the chip can't count long enough for anything lower
const CLOCK = 125000; // the chip's 4 MHz over 32

/** Read the tunes: [{ name, speed, voices: [{ loud, fade, notes: [[MIDI number or 0 to ring on, steps]] }] }], or throw saying why not. */
export function readMusic(text) {
  const tunes = [];
  let tune;
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = raw.replace(/(^|\s)#\s.*|^#.*/, "").trim(), bad = (why) => { throw new Error(`music.txt line ${i + 1}: ${why}`); };
    if (!line) return;
    let m;
    if ((m = line.match(/^\[(.+)\]$/))) { tunes.push(tune = { name: m[1], speed: 0, up: 0, phrases: {}, voices: [] }); return; }
    if (!tune) bad("start with a [Floor]");
    if ((m = line.match(/^speed (\d+)$/))) { tune.speed = +m[1]; return; }
    if ((m = line.match(/^transpose (-?\d+)$/))) { tune.up = +m[1]; return; }
    const notes = (s) => s.split(/[\s|]+/).filter(Boolean).flatMap((w) => {
      if (tune.phrases[w]) return tune.phrases[w];
      const n = w.match(/^(?:([A-G])([#b]?)(\d)|-)(?::(\d+))?$/);
      if (!n) bad(`"${w}" isn't a note or a phrase`);
      const pitch = n[1] ? 12 * (+n[3] + 1) + SEMI[n[1]] + ({ "#": 1, b: -1 }[n[2]] ?? 0) + tune.up : 0, long = +(n[4] ?? 1);
      if (n[1] && (pitch < LOWEST || pitch > LOWEST + 47)) bad(`${w} is ${pitch < LOWEST ? "below B2" : "too high"} once transposed`);
      if (!long) bad(`${w} has no length`);
      return [[pitch, long]];
    });
    if ((m = line.match(/^(high|low) (\d+) (\d+) = (.*)$/))) {
      if (+m[2] < 1 || +m[2] > 15 || +m[3] < 1 || +m[3] > 255) bad("loudness is 1 to 15, and fading 1 or more");
      tune.voices[m[1] === "high" ? 0 : 1] = { loud: +m[2], fade: +m[3], notes: notes(m[4]) };
    } else if ((m = line.match(/^([a-z]+) = (.*)$/))) tune.phrases[m[1]] = notes(m[2]);
    else bad(`can't make sense of "${line}"`);
  });
  for (const t of tunes) {
    if (t.speed < 1 || t.speed > 255 || !t.voices[0] || !t.voices[1]) throw new Error(`music.txt: ${t.name} needs a speed, a high voice and a low one`);
    const [a, b] = t.voices.map(steps);
    if (a !== b) throw new Error(`music.txt: in ${t.name} the high voice lasts ${a} steps and the low one ${b}`);
  }
  return tunes;
}
export const steps = (v) => v.notes.reduce((n, [, l]) => n + l, 0);
export const seconds = (t) => steps(t.voices[0]) * t.speed / 50;
export const loadMusic = () => readMusic(readFileSync(new URL("../assets/music.txt", import.meta.url), "utf8"));

/** Pack tunes into bytes for the player. Each is speed, bases, loudnesses, fades and where the voices start, then their notes. */
export function packMusic(tunes) {
  const all = tunes.flatMap((t) => t.voices.flatMap((v) => v.notes));
  const lengths = [...new Set(all.map(([, l]) => l))].sort((a, b) => a - b);
  if (lengths.length > 8) throw new Error(`music.txt has notes of ${lengths.length} different lengths (${lengths.join(", ")}): 8 at most`);
  while (lengths.length < 8) lengths.push(1);
  if (all.some(([p, l]) => !p && l === lengths[0])) lengths.unshift(lengths.splice(1, 1)[0]); // 0 is the end, not a rest
  // An octave from the lowest note: half its count, less 256
  const periods = Array.from({ length: 12 }, (_, i) => Math.round(CLOCK / (440 * 2 ** ((LOWEST + i - 69) / 12)) / 2) - 256);
  return { lengths, periods, tunes: tunes.map((t) => {
    const bases = t.voices.map((v) => Math.min(...v.notes.map(([p]) => p || 999)) - 1);
    const voices = t.voices.map((v, k) => v.notes.map(([p, l]) => (p ? p - bases[k] : 0) * 8 + lengths.indexOf(l)));
    if (voices.flat().some((b) => b >= 0xf8)) throw new Error(`music.txt: a voice of ${t.name} covers more than 30 semitones`);
    if (voices.flat().includes(0)) throw new Error(`music.txt: ${t.name} has a rest of a length it can't have`);
    const head = [t.speed, ...bases.map((b) => (b - LOWEST) & 255), ...t.voices.map((v) => 15 - v.loud), ...t.voices.map((v) => v.fade), 9, 0];
    let best = null, seed = 1;
    const random = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
    for (let i = 0; i < 300; i++) {
      const got = squeeze(head, voices, i ? () => 4 * random() - 2 : () => 0);
      if (!best || got.length < best.length) best = got;
    }
    if (best.length > 256) throw new Error(`music.txt: ${t.name} takes ${best.length} bytes packed: 256 at most`);
    return best;
  }) };
}
// Passages already written out are repeated by three bytes: $f8 + times - 1, place, length. jitter makes each try different
function squeeze(head, voices, jitter) {
  const out = [...head], plain = head.map(() => false);
  voices.forEach((notes, k) => {
    if (k) out[8] = out.length;
    for (let i = 0; i < notes.length;) {
      let best = null;
      for (let from = head.length; from < out.length; from++) {
        for (let n = 1; plain[from + n - 1] && i + n <= notes.length && out[from + n - 1] === notes[i + n - 1]; n++) {
          let times = 1;
          while (times < 8 && i + (times + 1) * n <= notes.length && notes.slice(i, i + n).every((b, j) => b === notes[i + times * n + j])) times++;
          const gain = n * times - 3 + jitter();
          if (gain > 0 && (!best || gain > best.gain)) best = { gain, from, n, times };
        }
      }
      if (best) { out.push(0xf7 + best.times, best.from, best.n); plain.push(false, false, false); i += best.n * best.times; }
      else { out.push(notes[i++]); plain.push(true); }
    }
    out.push(0);
    plain.push(false);
  });
  return out;
}
