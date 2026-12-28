import { BLOCKS, addBlock } from "./blocks";
import { checkCircuit } from "./check";
import { Sim } from "./engine";
import { drawSchematic } from "./layout";
import { columnsOf, buildNetlist, isFree, plusRails } from "./netlist";
import { Circuit, Part } from "./parts";
import { BLANK, PRESETS } from "./presets";

const RATE = 48000;
const block = (name: string) => BLOCKS.find((b) => b.name === name)!;
/** The pedal with blocks added one after another; throws the reason if one can't be. */
const build = (names: string[], from: Circuit = BLANK, where: "start" | "end" = "end"): Circuit =>
  names.reduce((circuit, name) => {
    const result = addBlock(circuit, block(name), where);
    if ("problem" in result) throw new Error(result.problem);
    return { ...circuit, parts: result.parts };
  }, from);
const problems = (circuit: Circuit) => {
  const net = buildNetlist(circuit);
  const sim = new Sim(net, RATE);
  return checkCircuit(net, { ...sim.resting(), drops: sim.drops }).map((p) => p.text);
};
const gain = (circuit: Circuit, hz: number, volts = 0.01, knobs: Record<string, number> = {}) => {
  const parts = circuit.parts.map((p): Part => (p.name && knobs[p.name] !== undefined ? { ...p, pos: knobs[p.name] } : p));
  const sim = new Sim(buildNetlist({ ...circuit, parts }), RATE);
  const out = sim.process(Float32Array.from({ length: RATE * 0.5 }, (_, i) => volts * Math.sin((2 * Math.PI * hz * i) / RATE)));
  expect(sim.misses).toBe(0);
  let [a, b] = [0, 0];
  for (let i = RATE * 0.3; i < out.length; i++) {
    a += out[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    b += out[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
  }
  return (Math.hypot(a, b) * 2) / (RATE * 0.2) / volts;
};

it.each(BLOCKS.filter((b) => b.ends.length > 1).map((b) => b.name))("makes a working pedal of %s alone", (name) => {
  const circuit = build([name]);
  circuit.parts.forEach((p) => expect(isFree(circuit, p.at, p.id)).toBe(true));
  expect(problems(circuit)).toEqual([]);
  expect(gain(circuit, 700)).toBeGreaterThan(0.2);
});

it("passes everything through the buffers unchanged", () => {
  ["Buffer, transistor", "Buffer, op-amp"].forEach((name) => [100, 1000, 8000].forEach((hz) => {
    expect(gain(build([name]), hz)).toBeGreaterThan(0.9);
    expect(gain(build([name]), hz)).toBeLessThan(1.02);
  }));
});

it("filters where it says it does, 12 dB an octave", () => {
  const db = (name: string, hz: number) => 20 * Math.log10(gain(build(["Buffer, op-amp", name]), hz));
  expect(db("Low-pass, Sallen-Key", 2320)).toBeCloseTo(-3, 0);
  expect(db("Low-pass, Sallen-Key", 4640) - db("Low-pass, Sallen-Key", 9280)).toBeGreaterThan(10);
  expect(db("Low-pass, Sallen-Key", 300)).toBeGreaterThan(-0.8);
  expect(db("High-pass, Sallen-Key", 232)).toBeCloseTo(-3, 0);
  expect(db("High-pass, Sallen-Key", 100) - db("High-pass, Sallen-Key", 50)).toBeGreaterThan(10);
});

it("boosts and clips by its knob", () => {
  expect(gain(build(["Clean boost"]), 700, 0.01, { Gain: 1 })).toBeGreaterThan(18);
  expect(gain(build(["Clean boost"]), 700, 0.01, { Gain: 0 })).toBeLessThan(1.1);
  const drive = build(["Overdrive"]);
  expect(gain(drive, 700, 0.3, { Gain: 1 })).toBeLessThan(gain(drive, 700, 0.003, { Gain: 1 }) / 5);
});

it("chains blocks in the order they're added, each doing the same as alone", () => {
  const chain = build(["Buffer, op-amp", "Clean boost", "Low-pass, Sallen-Key", "Volume knob"]);
  expect(problems(chain)).toEqual([]);
  const alone = ["Buffer, op-amp", "Clean boost", "Low-pass, Sallen-Key"].reduce((all, name) => all * gain(build([name]), 700), 1);
  expect(gain(chain, 700, 0.01, { Volume: 1 }) / alone).toBeCloseTo(1, 1);
});

it("adds to either end of a finished pedal", () => {
  const face = PRESETS.find((p) => p.name === "Fuzz Face")!;
  (["start", "end"] as const).forEach((where) => {
    const circuit = build(["Buffer, transistor"], face, where);
    expect(problems(circuit)).toEqual([]);
    const net = buildNetlist(circuit);
    const jack = net.parts.find((p) => p.kind === (where === "start" ? "IN" : "OUT"))!;
    const added = net.parts.filter((p) => !face.parts.some((o) => o.id === p.id));
    expect(net.parts.filter((p) => p !== jack && p.nets.includes(jack.nets[0])).every((p) => added.includes(p))).toBe(true);
    circuit.parts.forEach((p) => expect(isFree(circuit, p.at, p.id)).toBe(true));
  });
});

it("filters the supply of a finished pedal without changing its sound or how it's drawn", () => {
  const screamer = PRESETS.find((p) => p.name === "Ibanez Tube Screamer TS-808")!;
  const circuit = build(["Power filter"], screamer);
  expect(problems(circuit)).toEqual([]);
  expect(gain(circuit, 700) / gain(screamer, 700)).toBeCloseTo(1, 1);
  const net = buildNetlist(circuit);
  const rails = plusRails(net);
  expect(rails).toHaveLength(2);
  // Everything that ran on the battery now runs on the filtered rail.
  const before = buildNetlist(screamer);
  const fed = before.parts.filter((p) => p.kind !== "BAT" && p.nets.includes(plusRails(before)[0])).map((p) => p.id);
  fed.forEach((id) => expect(net.parts.find((p) => p.id === id)!.nets).toContain(rails[1]));
  expect(drawSchematic(net).power.filter((p) => p.net === rails[1]).length).toBeGreaterThanOrEqual(fed.length);
  // More blocks still find their power, and a second filter is refused.
  expect(problems(build(["Power filter", "Buffer, op-amp", "Volume knob"]))).toEqual([]);
  expect(() => build(["Power filter", "Power filter"])).toThrow(/already filtered/);
});

it("takes an adapter's hum down to about a seventh", () => {
  const filter = build(["Power filter"]);
  const [plus, minus] = filter.parts.find((p) => p.kind === "BAT")!.at;
  // The hum on its own, from a stiff source where the battery was.
  const parts = filter.parts.filter((p) => !["BAT", "IN", "OUT"].includes(p.kind));
  const hum = { ...filter, parts: [...parts, { id: "IN1", kind: "IN" as const, value: 1, at: [plus, minus] }, { id: "OUT1", kind: "OUT" as const, value: 1e6, at: ["t+60", "t-60"] }] };
  expect(gain(hum, 120)).toBeLessThan(1 / 7);
});

it("says why when a block can't go in", () => {
  expect(columnsOf(build(["Clean boost"]).parts)).toBe(63);
  expect(columnsOf(build(Array(12).fill("Clean boost")).parts)).toBeGreaterThan(63);
  expect(() => build(Array(120).fill("Clean boost"))).toThrow(/no room.*9 empty columns/);
  expect(() => build(["Volume knob"], { ...BLANK, parts: BLANK.parts.slice(1) })).toThrow(/top rails/);
});
