// A 6502 and the few OS calls the game makes, fast enough to play whole games in the tests.
// Not a whole Beeb: BeebEm covers the rest.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../", import.meta.url));
export const LOAD = 0x1900, SCREEN = 0x5000, FRAME = 40000; // cycles of a 2 MHz 6502 in a 50 Hz frame
/** What the OS puts on the stack beyond what's done here: 15 bytes in a call for a sound, and up to 9 more in an interrupt. */
const OS_STACK = 24;
export const KEYS = { X: 0xbd, Z: 0x9e, K: 0xb9, O: 0xc9, SHIFT: 0xff, P: 0xc8, ESCAPE: 0x8f, TAB: 0x9f };

// Opcode -> [operation, addressing, cycles]; + marks one more cycle across a page
const OPS = {};
const def = (name, list) => list.split(" ").forEach((t) => {
  const [, op, mode, cyc, plus] = t.match(/^(..)(\w+?)(\d)(\+?)$/);
  OPS[parseInt(op, 16)] = [name, mode, +cyc, !!plus];
});
const alu = (base) => [["i", 9, "2"], ["z", 5, "3"], ["zx", 0x15, "4"], ["a", 0x0d, "4"], ["ax", 0x1d, "4+"], ["ay", 0x19, "4+"], ["ix", 1, "6"], ["iy", 0x11, "5+"]]
  .map(([m, o, c]) => (base + o).toString(16).padStart(2, "0") + m + c).join(" ");
def("ORA", alu(0)); def("AND", alu(0x20)); def("EOR", alu(0x40)); def("ADC", alu(0x60));
def("LDA", alu(0xa0)); def("CMP", alu(0xc0)); def("SBC", alu(0xe0));
def("STA", "85z3 95zx4 8da4 9dax5 99ay5 81ix6 91iy6");
def("LDX", "a2i2 a6z3 b6zy4 aea4 beay4+"); def("LDY", "a0i2 a4z3 b4zx4 aca4 bcax4+");
def("STX", "86z3 96zy4 8ea4"); def("STY", "84z3 94zx4 8ca4");
def("CPX", "e0i2 e4z3 eca4"); def("CPY", "c0i2 c4z3 cca4"); def("BIT", "24z3 2ca4");
for (const [n, b] of [["ASL", 0], ["ROL", 0x20], ["LSR", 0x40], ["ROR", 0x60]]) {
  const h = (o) => (b + o).toString(16).padStart(2, "0");
  def(n, `${h(0x0a)}acc2 ${h(6)}z5 ${h(0x16)}zx6 ${h(0x0e)}a6 ${h(0x1e)}ax7`);
}
def("INC", "e6z5 f6zx6 eea6 feax7"); def("DEC", "c6z5 d6zx6 cea6 deax7");
for (const [n, o, c] of [["INX", "e8", 2], ["INY", "c8", 2], ["DEX", "ca", 2], ["DEY", "88", 2], ["TAX", "aa", 2], ["TAY", "a8", 2], ["TXA", "8a", 2],
  ["TYA", "98", 2], ["TSX", "ba", 2], ["TXS", "9a", 2], ["PHA", "48", 3], ["PLA", "68", 4], ["PHP", "08", 3], ["PLP", "28", 4], ["RTS", "60", 6],
  ["CLC", "18", 2], ["SEC", "38", 2], ["CLI", "58", 2], ["SEI", "78", 2], ["CLD", "d8", 2], ["NOP", "ea", 2]]) def(n, `${o}imp${c}`);
def("JMP", "4ca3 6cind5"); def("JSR", "20a6");
def("BPL", "10rel2"); def("BMI", "30rel2"); def("BVC", "50rel2"); def("BVS", "70rel2");
def("BCC", "90rel2"); def("BCS", "b0rel2"); def("BNE", "d0rel2"); def("BEQ", "f0rel2");

export class Cpu {
  constructor(mem) { Object.assign(this, { mem, a: 0, x: 0, y: 0, sp: 0xff, pc: 0, n: 0, v: 0, z: 0, c: 0, i: 0, cycles: 0 }); }
  flags(v) { this.n = v >> 7; this.z = v === 0 ? 1 : 0; return v; }
  push(v) {
    if (0x100 + this.sp < this.lowest) throw new Error(`The stack is too deep, at ${this.pc.toString(16)}`);
    this.mem[0x100 + this.sp] = v;
    this.sp = (this.sp - 1) & 255;
  }
  pull() { this.sp = (this.sp + 1) & 255; return this.mem[0x100 + this.sp]; }
  step() {
    const m = this.mem, at = this.pc, op = OPS[m[at]];
    if (!op) throw new Error(`Not an instruction: ${m[at].toString(16)} at ${at.toString(16)}`);
    const [name, mode, cyc, plus] = op, lo = m[at + 1], w = lo | (m[at + 2] << 8);
    let ea = 0, len = 2;
    switch (mode) {
      case "imp": case "acc": len = 1; break;
      case "i": ea = at + 1; break;
      case "z": ea = lo; break;
      case "zx": ea = (lo + this.x) & 255; break;
      case "zy": ea = (lo + this.y) & 255; break;
      case "a": ea = w; len = 3; break;
      case "ax": ea = (w + this.x) & 0xffff; len = 3; if (plus && (ea ^ w) & 0xff00) this.cycles++; break;
      case "ay": ea = (w + this.y) & 0xffff; len = 3; if (plus && (ea ^ w) & 0xff00) this.cycles++; break;
      case "ix": { const p = (lo + this.x) & 255; ea = m[p] | (m[(p + 1) & 255] << 8); break; }
      case "iy": { const b = m[lo] | (m[(lo + 1) & 255] << 8); ea = (b + this.y) & 0xffff; if (plus && (ea ^ b) & 0xff00) this.cycles++; break; }
      case "ind": ea = m[w] | (m[(w & 0xff00) | ((w + 1) & 255)] << 8); len = 3; break;
      case "rel": ea = (at + 2 + (lo << 24 >> 24)) & 0xffff; break;
    }
    this.pc = at + len;
    this.cycles += cyc;
    const branch = (t) => { if (t) { this.cycles += (ea ^ this.pc) & 0xff00 ? 2 : 1; this.pc = ea; } };
    const add = (v) => {
      const s = this.a + v + this.c;
      this.v = (~(this.a ^ v) & (this.a ^ s) & 0x80) >> 7;
      this.c = s >> 8;
      this.a = this.flags(s & 255);
    };
    const cmp = (r) => { this.c = r >= m[ea] ? 1 : 0; this.flags((r - m[ea]) & 255); };
    const shift = (f) => {
      const v = mode === "acc" ? this.a : m[ea], [r, c] = f(v);
      this.c = c;
      this.flags(r);
      if (mode === "acc") this.a = r; else m[ea] = r;
    };
    switch (name) {
      case "LDA": this.a = this.flags(m[ea]); break;
      case "LDX": this.x = this.flags(m[ea]); break;
      case "LDY": this.y = this.flags(m[ea]); break;
      case "STA": m[ea] = this.a; break;
      case "STX": m[ea] = this.x; break;
      case "STY": m[ea] = this.y; break;
      case "ORA": this.a = this.flags(this.a | m[ea]); break;
      case "AND": this.a = this.flags(this.a & m[ea]); break;
      case "EOR": this.a = this.flags(this.a ^ m[ea]); break;
      case "ADC": add(m[ea]); break;
      case "SBC": add(m[ea] ^ 255); break;
      case "CMP": cmp(this.a); break;
      case "CPX": cmp(this.x); break;
      case "CPY": cmp(this.y); break;
      case "BIT": this.n = m[ea] >> 7; this.v = (m[ea] >> 6) & 1; this.z = this.a & m[ea] ? 0 : 1; break;
      case "ASL": shift((v) => [(v << 1) & 255, v >> 7]); break;
      case "LSR": shift((v) => [v >> 1, v & 1]); break;
      case "ROL": shift((v) => [((v << 1) & 255) | this.c, v >> 7]); break;
      case "ROR": shift((v) => [(v >> 1) | (this.c << 7), v & 1]); break;
      case "INC": m[ea] = this.flags((m[ea] + 1) & 255); break;
      case "DEC": m[ea] = this.flags((m[ea] - 1) & 255); break;
      case "INX": this.x = this.flags((this.x + 1) & 255); break;
      case "INY": this.y = this.flags((this.y + 1) & 255); break;
      case "DEX": this.x = this.flags((this.x - 1) & 255); break;
      case "DEY": this.y = this.flags((this.y - 1) & 255); break;
      case "TAX": this.x = this.flags(this.a); break;
      case "TAY": this.y = this.flags(this.a); break;
      case "TXA": this.a = this.flags(this.x); break;
      case "TYA": this.a = this.flags(this.y); break;
      case "TSX": this.x = this.flags(this.sp); break;
      case "TXS": this.sp = this.x; break;
      case "PHA": this.push(this.a); break;
      case "PLA": this.a = this.flags(this.pull()); break;
      case "PHP": this.push((this.n << 7) | (this.v << 6) | 0x30 | (this.i << 2) | (this.z << 1) | this.c); break;
      case "PLP": { const p = this.pull(); this.n = p >> 7; this.v = (p >> 6) & 1; this.i = (p >> 2) & 1; this.z = (p >> 1) & 1; this.c = p & 1; break; }
      case "JSR": this.push((at + 2) >> 8); this.push((at + 2) & 255); this.pc = ea; break;
      case "RTS": this.pc = ((this.pull() | (this.pull() << 8)) + 1) & 0xffff; break;
      case "JMP": this.pc = ea; break;
      case "CLC": this.c = 0; break;
      case "SEC": this.c = 1; break;
      case "CLI": this.i = 0; break;
      case "SEI": this.i = 1; break;
      case "BPL": branch(!this.n); break;
      case "BMI": branch(this.n); break;
      case "BVC": branch(!this.v); break;
      case "BVS": branch(this.v); break;
      case "BCC": branch(!this.c); break;
      case "BCS": branch(this.c); break;
      case "BNE": branch(!this.z); break;
      case "BEQ": branch(this.z); break;
    }
  }
}

/** Build into build/test/<name> and return what a Beeb needs to run it. */
export function build(name, rooms = "assets/rooms.json", check = true) {
  const out = `${ROOT}build/test/${name}`;
  mkdirSync(out, { recursive: true });
  const acme = process.env.ACME ?? "C:\\app\\acme\\acme.exe", run = (...c) => execFileSync(c[0], c.slice(1), { cwd: ROOT, stdio: ["ignore", "ignore", "pipe"] });
  run("node", "tools/export.mjs", "assets/graphics.json", rooms, `${out}/data.asm`, ...(check ? [] : ["--unchecked"]));
  run(acme, "-f", "plain", "-I", out, "-o", `${out}/castle.bin`, "--symbollist", `${out}/castle.sym`, "src/castle.asm");
  const sym = {};
  for (const [, k, v] of readFileSync(`${out}/castle.sym`, "utf8").matchAll(/^\s*(\w+)\s*=\s*\$([0-9a-f]+)/gm)) sym[k] = parseInt(v, 16);
  return { sym, code: readFileSync(`${out}/castle.bin`) };
}

export class Beeb {
  constructor({ sym, code }) {
    this.sym = sym;
    this.mem = new Uint8Array(0x10000).fill(0xa5); // whatever was there before
    this.mem.set(code, LOAD);
    this.cpu = new Cpu(this.mem);
    this.cpu.lowest = sym.STACK + OS_STACK; // there is code below STACK
    this.held = new Set();
    this.sounds = [];
    this.vdu = [];
    this.chip = []; // what the music tells the sound chip: [frame, byte]
    this.events = false;
    this.nextFrame = FRAME;
  }
  os() {
    const c = this.cpu, m = this.mem;
    c.cycles += 100; // roughly
    m[0xfe45] = this.timer ?? 39 - Math.floor(c.cycles / 512) % 40; // the game's dice. A test can set them
    if (c.pc === 0xfff4) {
      if (c.a === 129) { const down = [...this.held].some((k) => KEYS[k] === c.x); c.x = c.y = down ? 0xff : 0; }
      else if (c.a === 19) c.cycles = (Math.floor(c.cycles / FRAME) + 1) * FRAME;
      else if (c.a === 176) c.x = 255 - (Math.floor(c.cycles / FRAME) & 255);
      else if (c.a === 14 && c.x === 4) this.events = true;
      else if (![21, 154, 229].includes(c.a)) throw new Error(`OSBYTE ${c.a}`);
    } else if (c.pc === 0xfff1 && c.a === 10) {
      // The letter's code in the first line of its shape, so that tests can read the screen
      const at = c.x + 256 * c.y, ch = m[at];
      for (let i = 0; i < 8; i++) m[at + 1 + i] = i ? (ch === 32 ? 0 : 0x3c) : ch === 32 ? 0 : ch;
      c.cycles += 400;
    } else if (c.pc === 0xffee) {
      this.vdu.push(c.a);
      const [n, x, y] = this.vdu, left = { 22: 2, 31: 3 }[n] ?? 1;
      if (this.vdu.length === left) {
        this.vdu = [];
        if (n === 22) { if (x !== 7) throw new Error(`MODE ${x}`); m.fill(32, 0x7c00, 0x8000); this.at7 = 0x7c00; }
        else if (n === 31) { if (x > 39 || y > 24) throw new Error(`TAB(${x},${y})`); this.at7 = 0x7c00 + y * 40 + x; }
        else if (n < 32) throw new Error(`VDU ${n}`);
        else m[this.at7++] = n;
      }
    } else if (c.pc === 0xfff1 && c.a === 7) this.sounds.push([...m.subarray(c.x + 256 * c.y, c.x + 256 * c.y + 8)]);
    else throw new Error(`Call to ${c.pc.toString(16)}, A = ${c.a}`);
    c.pc = ((c.pull() | (c.pull() << 8)) + 1) & 0xffff;
  }
  /** The OS's interrupt at the start of a frame, which calls the game's music. */
  frame() {
    const c = this.cpu, m = this.mem, was = { ...c };
    if (c.i) return; // it waits until it's allowed
    const n = Math.floor(c.cycles / FRAME);
    this.nextFrame = (n + 1) * FRAME;
    if (!this.events) return;
    c.cycles += 150; // roughly
    for (const b of [c.pc >> 8, c.pc & 255, 0, 0, 0, 0, 0, 0, 0x02, 0xff]) c.push(b); // and what the OS keeps there
    Object.assign(c, { pc: m[0x220] | (m[0x221] << 8), i: 1, a: 4, x: 0xaa, y: 0x55 });
    let strobe = m[0xfe40] = 8;
    while (c.pc !== 0x300) {
      c.step();
      if (m[0xfe40] !== strobe && !(strobe = m[0xfe40])) this.chip.push([n, m[0xfe4f]]);
      if (c.cycles - was.cycles > FRAME) throw new Error("The music never ends");
    }
    const cycles = c.cycles;
    this.longest = Math.max(this.longest ?? 0, cycles - was.cycles);
    Object.assign(c, was, { cycles });
  }
  until(stop, limit = 60e6) {
    const c = this.cpu, t = c.cycles;
    while (!stop(c)) {
      if (c.cycles >= this.nextFrame) this.frame();
      if (c.pc >= 0xff00) this.os(); else c.step();
      if (c.cycles - t > limit) throw new Error(`Stuck near ${c.pc.toString(16)}`);
    }
    return c.cycles - t;
  }
  to(label) { return this.until((c) => c.pc === this.sym[label]); }
  /** Call a routine on its own, with a stack below whatever is in use. */
  call(label, regs = {}) {
    const c = this.cpu;
    c.sp = 0xfd;
    this.mem[0x1fe] = 0xff;
    this.mem[0x1ff] = 0x02;
    Object.assign(c, regs, { pc: this.sym[label] });
    return this.until(() => c.pc === 0x300);
  }
  get(name, i = 0) { return this.mem[this.sym[name] + i]; }
  set(name, v, i = 0) { this.mem[this.sym[name] + i] = v; }
  copy() {
    const b = Object.create(Beeb.prototype);
    Object.assign(b, this, { mem: this.mem.slice(), held: new Set(this.held), sounds: [], vdu: [], chip: [] });
    b.cpu = Object.assign(new Cpu(b.mem), { ...this.cpu, mem: b.mem });
    return b;
  }
  /** Colours 0-3 of the room, 256 x 184. */
  pixels(rows = 184) {
    const out = new Uint8Array(256 * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < 256; x++) {
        const b = this.mem[SCREEN + (y >> 3) * 512 + (y & 7) + (x >> 2) * 8], k = x & 3;
        out[y * 256 + x] = ((b >> (7 - k)) & 1) * 2 + ((b >> (3 - k)) & 1);
      }
    }
    return out;
  }
  solid() { return Array.from({ length: 736 }, (_, i) => (this.get("solid", i >> 3) >> (7 - (i & 7))) & 1); }
  /** The text on a character row, trimmed, read from the made-up font; ink is the colour of what's there. */
  text(row, from = 0, to = 32) {
    let s = "", ink = 0;
    for (let c = from; c < to; c++) {
      const at = SCREEN + row * 512 + c * 16, v = this.mem[at] | this.mem[at + 8];
      const nib = (b) => (b >> 4) | (b & 15);
      const ch = (nib(this.mem[at]) << 4) | nib(this.mem[at + 8]);
      s += ch ? String.fromCharCode(ch) : " ";
      if (v) ink |= ((v >> 4 ? 2 : 0) | (v & 15 ? 1 : 0));
    }
    return { text: s.trim(), ink };
  }
  /** A row of the teletext screen: its codes, and its words. */
  text7(row) {
    const at = [...this.mem.subarray(0x7c00 + row * 40, 0x7c28 + row * 40)];
    return { codes: at.filter((v) => v >= 128), text: String.fromCharCode(...at.map((v) => (v < 128 ? v : 32))).trim(), column: at.findIndex((v) => v < 128 && v !== 32) };
  }
  boot() {
    this.cpu.pc = this.sym.init;
    this.passTitle();
  }
  passTitle() {
    this.held.clear();
    this.to("let_go");
    for (let i = 0; i < 2; i++) { this.to("p_down"); this.cpu.step(); } // it's up, and now it waits
    this.held = new Set(["P"]);
    this.to("choose");
    this.held.clear();
    this.to("read_keys");
  }
  /** Run to the next reading of the keys, holding the given ones. */
  update(...keys) {
    this.held = new Set(keys);
    this.cpu.step();
    return this.to("read_keys");
  }
  /** Start playing as prisoner n. */
  begin(n = 0) {
    if (this.cpu.pc !== this.sym.read_keys) this.boot();
    this.update();
    while (this.get("who") !== n) { this.update("K"); this.update(); }
    this.held = new Set(["P"]);
    this.to("main");
    this.held.clear();
    this.to("read_keys");
  }
}
