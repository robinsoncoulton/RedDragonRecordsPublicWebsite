import { ARDUINO } from "./arduino";
import { BOARDS } from "./boards";
import { checkCircuit } from "./check";
import { planSteps } from "./edits";
import { Sim } from "./engine";
import { drawSchematic } from "./layout";
import { kitOf } from "./lesson";
import { mark } from "./mark";
import { Nano } from "./nano";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";
import { compile } from "./sketch";
import { EXAMPLES, STARTER } from "./sketches";
import { writeStudy } from "./study";

/** Runs some lines in setup() and reads back what they leave in `out`, sent as volts by the duty of eight pins' worth of writes. */
const answer = (lines: string, before = "") => {
  const nano = new Nano(`${before}\nlong out = 0;\nvoid setup() { ${lines} for (byte i = 0; i < 32; i++) { digitalWrite(2, (out >> i) & 1); digitalWrite(3, HIGH); digitalWrite(3, LOW); } }\nvoid loop() { delay(1000); }`);
  let [bit, bits, n] = [0, 0, 0];
  nano.onWrite = (pin, high) => {
    if (pin === 2) bit = Number(high);
    else if (high) bits |= bit << n++;
  };
  // pins 2 and 3 have to be outputs before a write is one
  nano.modes[2] = nano.modes[3] = 1;
  for (let i = 0; i < 2000; i++) nano.step(1e-4, 5);
  expect(nano.fault).toBeUndefined();
  expect(n).toBe(32);
  return bits;
};
const refuses = (code: string) => {
  try {
    compile(code);
  } catch (e) {
    return (e as Error).message;
  }
  return "";
};
const sketch = (setup: string, loop = "", before = "") => `${before}\nvoid setup() {\n${setup}\n}\nvoid loop() {\n${loop}\n}`;

it.each(EXAMPLES)("%s: fits and starts", (_, code) => {
  const nano = new Nano(code);
  nano.volts.fill(0.5);
  for (let i = 0; i < 5000; i++) nano.step(1e-4, 5);
  expect(nano.fault).toBeUndefined();
  expect(nano.modes.some((m) => m === 1)).toBe(true);
});

it("does sums the way the chip does", () => {
  expect(answer("out = 7 / 2;")).toBe(3);
  expect(answer("out = -7 / 2;")).toBe(-3);
  expect(answer("out = 7 / 2.0 * 2;")).toBe(7);
  expect(answer("int a = 32767; a++; out = a;")).toBe(-32768);
  expect(answer("int a = 300; out = a * 200;")).toBe((60000 << 16) >> 16);
  expect(answer("int a = 300; out = (long)a * 200;")).toBe(60000);
  expect(answer("byte b = 250; b += 10; out = b;")).toBe(4);
  expect(answer("unsigned int u = 0; u--; out = u;")).toBe(65535);
  expect(answer("unsigned long u = 0; u--; out = u >> 1;")).toBe(2147483647);
  expect(answer("int a = 3.9; out = a;")).toBe(3);
  expect(answer("out = 2 + 3 * 4 - (1 << 3) % 5;")).toBe(11);
  expect(answer("out = 0b101 | 0x10 & ~0;")).toBe(21);
  expect(answer("out = map(512, 0, 1023, 0, 255) + constrain(400, 0, 255) + max(3, 9);")).toBe(127 + 255 + 9);
  expect(answer("long a = 100000; out = a * 100000;")).toBe(Math.imul(100000, 100000));
});

it("runs loops, lists, functions and what's kept between calls", () => {
  expect(answer("for (int i = 0; i < 10; i++) { if (i == 3) continue; if (i == 6) break; out += i; }")).toBe(12);
  expect(answer("int i = 5; while (i--) out++; do { out += 10; } while (out < 30); ")).toBe(35);
  expect(answer("int i = 0; list[i++] = 5; list[i++] += 7; out = list[0] * 100 + list[1] * 10 + i;", "int list[4] = { 1, 2 };")).toBe(592);
  expect(answer("out = twice(20) + next() + next();", "int next() { static int n = 0; n = n + 1; return n; }\nint twice(int x) { return x * 2; }")).toBe(43);
  expect(answer("switch (3) { case 1: out = 1; break; case 3: out = 30; default: out += 4; }")).toBe(34);
  expect(answer("int x = 5; out = x > 3 && x < 9 ? x++ : 0; out = out * 10 + x;")).toBe(56);
  expect(answer("out = sizeof(list) / sizeof(list[0]);", "#define SIZE 12 // how many\nint list[SIZE];")).toBe(12);
  expect(answer("out = add(list, 3);", "byte list[] = { 200, 100, 50 };\nint add(byte from[], int n) { int sum = 0; for (int i = 0; i < n; i++) sum += from[i]; return sum; }")).toBe(350);
});

it("says what's wrong, and on which line", () => {
  expect(refuses("void setup() {\n  int a = 1\n  a = 2;\n}\nvoid loop() {}")).toBe("Line 2: expected “;” at the end.");
  expect(refuses(sketch("ledPin = 3;"))).toMatch(/^Line 3: there's nothing called ledPin/);
  expect(refuses(sketch("analogWrite(9);"))).toBe("Line 3: analogWrite() takes 2 values, not 1.");
  expect(refuses(sketch("", "", "const int A = 1;\nvoid change() { A = 2; }"))).toMatch(/^Line 2: = needs a variable/);
  expect(refuses("void setup() {}")).toMatch(/needs a loop\(\)/);
  expect(refuses(sketch("", "", "#include <Servo.h>"))).toMatch(/^Line 1: .*Servo\.h/);
  expect(refuses(sketch("", "", "int big[1500];"))).toMatch(/^Line 1: this needs 3009 bytes of memory/);
  expect(refuses(sketch("later();", "", "void later();"))).toMatch(/^Line 3: later\(\) is announced/);
  expect(refuses(sketch("", "", "int* p;"))).toMatch(/pointers/);
  expect(refuses(sketch("if (1) {"))).toBe("Line 2: this { is never closed by a }.");
  expect(refuses(sketch("", "", "ISR(TIMER1_COMPA_vect) { }"))).toMatch(/Interrupts/);
});

it("can't be made to run anything but a sketch", () => {
  // eslint-disable-next-line no-template-curly-in-string
  ["window.x = 1;", "constructor();", "__proto__ = 1;", "`${1}`;", "B.t = 0;", "toString();", "self;", "return this;"].forEach((bad) => expect(refuses(sketch(bad))).not.toBe(""));
});

it("stops when it reads past the end of a list, and keeps the page alive in an endless loop", () => {
  const over = new Nano(sketch("int i = 5; list[i] = 1;", "", "int list[4];"));
  over.step(1e-3, 5);
  expect(over.fault).toMatch(/^Line 3: there's no \[5\]/);
  const stuck = new Nano(sketch("while (true) { }"));
  for (let i = 0; i < 1000; i++) stuck.step(1e-4, 5);
  expect(stuck.fault).toBeUndefined();
});

it("samples at the real one's speed, and faster when it's told to", () => {
  const perSecond = (setup: string) => {
    const nano = new Nano(sketch(`pinMode(2, OUTPUT); ${setup}`, "int x = analogRead(A0); digitalWrite(2, HIGH); digitalWrite(2, LOW);"));
    let n = 0;
    nano.onWrite = (_, high) => high && n++;
    for (let i = 0; i < 1000; i++) nano.step(1e-4, 5);
    return n / 0.1;
  };
  expect(perSecond("")).toBeGreaterThan(8000);
  expect(perSecond("")).toBeLessThan(9700);
  expect(perSecond("ADCSRA = ADCSRA & 0b11111000 | 0x04;")).toBeGreaterThan(24000);
});

it("averages PWM to the voltage asked for, at the usual speed or above hearing", () => {
  const nano = (setup: string) => new Nano(sketch(`${setup} analogWrite(9, 64);`));
  const seen = (n: Nano) => Array.from({ length: 9600 }, () => {
    n.step(1 / 96000, 5);
    return n.levels[9];
  }).slice(100);
  const [slow, fast] = [seen(nano("")), seen(nano("TCCR1B = TCCR1B & 0b11111000 | 0x01;"))];
  const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;
  expect(mean(slow)).toBeCloseTo(64 / 255, 2);
  expect(mean(fast)).toBeCloseTo(64 / 255, 3);
  expect(Math.max(...slow)).toBeCloseTo(1, 6);
  expect(Math.max(...fast)).toBeLessThan(0.3);
  // On and off 490 times a second.
  const rises = slow.filter((v, i) => i && v > 0.5 && slow[i - 1] <= 0.5).length;
  expect(rises / (slow.length / 96000)).toBeGreaterThan(470);
  expect(rises / (slow.length / 96000)).toBeLessThan(510);
});

const board = (name: "ardPot" | "ardBlink", code?: string, change: (p: Part) => Part = (p) => p) => {
  const parts = BOARDS[name].map((p) => change(p.kind === "ARD" ? { ...p, code } : p));
  const netlist = buildNetlist({ name, parts });
  return { netlist, sim: new Sim(netlist, 48000) };
};
const problems = ({ netlist, sim }: ReturnType<typeof board>) => checkCircuit(netlist, { ...sim.resting(), drops: sim.drops }).map((p) => p.text);

it("moves a digital pot's wiper to the number it's sent, and only for a whole command", () => {
  const send = (body: string) => `#include <SPI.h>\nvoid setup() { pinMode(10, OUTPUT); digitalWrite(10, HIGH); SPI.begin(); digitalWrite(10, LOW); ${body} digitalWrite(10, HIGH); }\nvoid loop() { delay(10); }`;
  const level = (body: string) => {
    const [db] = mark(board("ardPot", send(body)).netlist, [{ text: "", of: { gain: 500, volts: 0.1 } }]);
    return 10 ** (db! / 20);
  };
  const full = level("SPI.transfer(0x11); SPI.transfer(255);");
  expect(level("SPI.transfer(0x11); SPI.transfer(64);") / full).toBeCloseTo(0.25, 1);
  // Halfway is where it starts, and where it stays if the message is no good.
  const half = level("");
  expect(half / full).toBeCloseTo(0.5, 1);
  expect(level("SPI.transfer(0x11);")).toBeCloseTo(half, 3);
  expect(level("SPI.transfer(0x21); SPI.transfer(0);")).toBeCloseTo(half, 3);
});

it("warns about no power, too many volts on a pin, and a sketch that stops", () => {
  expect(problems(board("ardBlink", STARTER))).toEqual([]);
  const { netlist } = board("ardBlink", STARTER);
  const vin = netlist.parts.find((p) => p.id === "ARD1")!.at[29];
  const rail = (p: Part) => (p.kind === "WIRE" && p.at.some((h) => h.slice(1) === vin.slice(1)) ? { ...p, at: ["a63", "b63"] } : p);
  expect(problems(board("ardBlink", STARTER, rail)).join(" ")).toMatch(/has no power/);
  // The battery on A0.
  expect(problems(board("ardBlink", STARTER, (p) => (p.id === "W3" ? { ...p, at: ["a17", "t+17"] } : p))).join(" ")).toMatch(/A0\) is at 9 V, which can destroy it/);
  expect(problems(board("ardBlink", "void setup() {}")).join(" ")).toMatch(/sketch has stopped\. Line 1: .*loop/);
});

it("carries on where it was when a part changes, and starts again with a new sketch", () => {
  const count = "int n = 0;\nvoid setup() { pinMode(9, OUTPUT); }\nvoid loop() { n++; if (n > 200) digitalWrite(9, HIGH); delay(10); }";
  const { netlist, sim } = board("ardBlink", count);
  sim.process(new Float32Array(48000 * 3));
  const d9 = netlist.parts.find((p) => p.id === "ARD1")!.nets[11];
  expect(sim.volts(d9)).toBeGreaterThan(4);
  const next = (sketch: string) => {
    const after = new Sim(board("ardBlink", sketch, (p) => (p.id === "R2" ? { ...p, value: 470 } : p)).netlist, 48000, sim);
    after.process(new Float32Array(480));
    return after.volts(d9);
  };
  expect(next(count)).toBeGreaterThan(4);
  expect(next(`${count}\n`)).toBeLessThan(1);
});

it("deals out the sketch a lesson starts with, not the answer's", () => {
  ARDUINO.filter((l) => l.answer && !l.drawn).forEach((l) => kitOf(l).filter((p) => p.kind === "ARD").forEach((p) => expect(p.code).toBe(l.parts.find((o) => o.id === p.id)!.code)));
  const lesson = ARDUINO.find((l) => l.id === "ard-echo")!;
  expect(writeStudy(lesson, { hints: 0, picked: null, solved: false }).text).not.toContain("old");
});

it("lets the assistant load a sketch, but not a broken one", () => {
  const circuit = { name: "", parts: BOARDS.ardBlink };
  const load = (code: string) => planSteps(circuit, [{ do: "change", part: "ARD1", kind: null, value: null, model: null, knob: null, name: null, joins: null, code, why: "" }]);
  expect(load(STARTER).boards[1].find((p) => p.id === "ARD1")!.code).toBe(STARTER);
  expect(load("void setup() { nope(); }\nvoid loop() {}").problem).toMatch(/^Line 1: there's no function called nope/);
  const joins = Array.from({ length: 30 }, (_, i) => (i === 28 ? "gnd" : i === 11 ? "x1" : "open"));
  const added = planSteps({ name: "", parts: BOARDS.ardBlink.filter((p) => p.id !== "ARD1") }, [{ do: "add", part: "ARD2", kind: "ARD", value: null, model: "Arduino Nano", knob: null, name: null, joins, code: STARTER, why: "" }]);
  expect(added.problem).toBeUndefined();
  expect(added.boards[1].find((p) => p.id === "ARD2")!.code).toBe(STARTER);
});

it("draws the Arduino close to what it joins, whatever pins are empty", () => {
  (["ardBlink", "ardTrem", "ardPot", "ardAudio"] as const).forEach((name) => {
    const { symbols, box } = drawSchematic(buildNetlist({ name, parts: BOARDS[name] }));
    expect(box[2]).toBeLessThan(200);
    expect(new Set(symbols.map((s) => s.part.id)).size).toBe(BOARDS[name].filter((p) => p.kind !== "WIRE").length);
  });
});
