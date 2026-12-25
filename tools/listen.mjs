// node tools/listen.mjs [folder]
// Plays assets/music.txt with the game's own player and writes what the sound chip would make of it, a WAV for each floor.
import { mkdirSync, writeFileSync } from "node:fs";
import { Beeb, build, ROOT } from "../tests/beeb.mjs";
import { loadMusic, steps } from "./music.mjs";

const out = process.argv[2] ?? ROOT + "build/music", RATE = 44100, OVER = 8, tunes = loadMusic();
mkdirSync(out, { recursive: true });
const b = new Beeb(build("listen"));
b.boot();
tunes.forEach((t, floor) => {
  const once = steps(t.voices[0]) * t.speed, frames = once + 100; // and the first two seconds again
  b.set("playing", 0xff);
  b.set("floor", floor);
  b.chip = [];
  b.cpu.cycles = b.nextFrame;
  const first = Math.floor(b.nextFrame / 40000), tones = [0, 1].map(() => ({ low: 0, count: 0, vol: 15, left: 0, sign: 1 })), pcm = new Int16Array(frames * RATE / 50);
  let latch = 0, at = 0, dc = 0;
  for (let f = 0; f < frames; f++) {
    b.cpu.cycles = b.nextFrame;
    b.chip = [];
    b.frame();
    for (const [, v] of b.chip) {
      if (v & 0x80) latch = v;
      const o = tones[(latch >> 5) & 3];
      if (!(v & 0x80)) o.count = o.low | ((v & 63) << 4);
      else if (v & 0x10) o.vol = v & 15;
      else o.low = v & 15;
    }
    for (let i = 0; i < RATE / 50; i++) {
      let sum = 0;
      for (const o of tones) {
        if (!o.count) continue;
        const loud = o.vol === 15 ? 0 : 10 ** (-o.vol / 10);
        for (let k = 0; k < OVER; k++) {
          if ((o.left -= 250000 / RATE / OVER) <= 0) { o.left += o.count; o.sign = -o.sign; }
          sum += o.sign * loud;
        }
      }
      const v = sum / OVER * (f > frames - 50 ? (frames - f) / 50 : 1);
      dc += (v - dc) / 2000;
      pcm[at++] = (v - dc) * 24000;
    }
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + pcm.byteLength, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 2, 28); head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(pcm.byteLength, 40);
  const name = `${out}/${floor + 1} ${t.name}.wav`;
  writeFileSync(name, Buffer.concat([head, Buffer.from(pcm.buffer)]));
  console.log(`${name}: ${(once / 50).toFixed(1)} seconds`);
});
