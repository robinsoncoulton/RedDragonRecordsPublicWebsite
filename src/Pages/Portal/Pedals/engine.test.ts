import { Sim } from "./engine";
import { NetPart, Netlist } from "./netlist";
import { Kind, KINDS } from "./parts";

const RATE = 48000;

/** Parts wired straight to numbered nets (0 is ground), without a breadboard. */
const wire = (...parts: [Kind, number | string | null, number[], number?][]): Netlist => ({
  nets: Math.max(...parts.flatMap(([, , nets]) => nets)) + 1,
  strips: {},
  parts: parts.map(([kind, spec, nets, pos], i): NetPart => ({
    id: `${kind}${i}`,
    kind,
    at: [],
    nets,
    pos,
    value: typeof spec === "number" ? spec : KINDS[kind].value,
    model: typeof spec === "string" ? spec : KINDS[kind].model,
  })),
});
const sine = (hz: number, volts: number, seconds: number) =>
  Float32Array.from({ length: RATE * seconds }, (_, i) => volts * Math.sin((2 * Math.PI * hz * i) / RATE));
/** Peak over the second half, once things have settled. */
const peak = (x: Float32Array) => x.slice(x.length / 2).reduce((m, v) => Math.max(m, Math.abs(v)), 0);

it("divides a voltage and reports current and resistance", () => {
  const sim = new Sim(wire(["BAT", 9, [1, 0]], ["R", 20e3, [1, 2]], ["R", 10e3, [2, 0]]), RATE);
  const { nets, currents, ohms } = sim.resting();
  expect(nets[2].dc).toBeCloseTo(3, 2);
  expect(currents[1].dc).toBeCloseTo(0.3e-3, 6);
  expect(ohms[2]).toBeCloseTo(6667, -2);
});

it("rolls off an RC low-pass by 3 dB at its corner", () => {
  // 1 kΩ (the pickup) into 159 nF: 1 kHz.
  const gain = (hz: number) => peak(new Sim(wire(["IN", 1e3, [1, 0]], ["C", 159.15e-9, [1, 0]], ["OUT", 1e9, [1, 0]]), RATE).process(sine(hz, 1, 0.2)));
  expect(gain(1000)).toBeCloseTo(Math.SQRT1_2, 2);
  expect(gain(100)).toBeCloseTo(1, 1);
});

it("rings an LC circuit at its resonance", () => {
  // 100 mH and 253 nF resonate at 1 kHz, where the pair passes the most.
  const gain = (hz: number) =>
    peak(new Sim(wire(["IN", 10e3, [1, 0]], ["L", 0.1, [1, 0]], ["C", 253.3e-9, [1, 0]], ["OUT", 1e9, [1, 0]]), RATE).process(sine(hz, 1, 0.3)));
  expect(gain(1000)).toBeGreaterThan(0.85);
  expect(gain(500)).toBeLessThan(0.1);
  expect(gain(2000)).toBeLessThan(0.1);
});

it("clips at a diode pair's forward voltage", () => {
  const clip = (model: string) =>
    peak(new Sim(wire(["IN", 1e3, [1, 0]], ["D", model, [1, 0]], ["D", model, [0, 1]], ["OUT", 1e6, [1, 0]]), RATE).process(sine(200, 5, 0.1)));
  expect(clip("1N4148")).toBeGreaterThan(0.55);
  expect(clip("1N4148")).toBeLessThan(0.8);
  expect(clip("1N34A (germanium)")).toBeLessThan(clip("1N4148") - 0.15);
  expect(clip("LED red")).toBeGreaterThan(1.4);
});

it("holds a Zener at its voltage", () => {
  const { nets } = new Sim(wire(["BAT", 9, [1, 0]], ["R", 780, [1, 2]], ["D", "Zener 5.1 V", [0, 2]]), RATE).resting();
  expect(nets[2].dc).toBeGreaterThan(4.9);
  expect(nets[2].dc).toBeLessThan(5.3);
});

it("biases NPN and PNP transistors as mirror images", () => {
  // 1 mA emitter follower-style bias: 1.7 V on the base, 1 kΩ emitter resistor.
  const npn = new Sim(wire(["BAT", 9, [1, 0]], ["BAT", 1.7, [2, 0]], ["Q", "2N3904", [3, 2, 4]], ["R", 1e3, [4, 0]], ["R", 1e3, [1, 3]]), RATE).resting();
  const pnp = new Sim(wire(["BAT", 9, [0, 1]], ["BAT", 1.7, [0, 2]], ["Q", "2N3906 (PNP)", [3, 2, 4]], ["R", 1e3, [4, 0]], ["R", 1e3, [1, 3]]), RATE).resting();
  expect(npn.nets[4].dc).toBeCloseTo(1.03, 1);
  expect(npn.nets[3].dc).toBeCloseTo(8, 1);
  expect(pnp.nets[4].dc).toBeCloseTo(-npn.nets[4].dc, 1);
});

it("switches a MOSFET and pinches off a JFET", () => {
  const mosfet = (gate: number) => new Sim(wire(["BAT", 9, [1, 0]], ["R", 1e3, [1, 2]], ["BAT", gate, [3, 0]], ["M", "BS170", [2, 3, 0]]), RATE).resting().nets[2].dc;
  expect(mosfet(0.5)).toBeCloseTo(9, 1);
  expect(mosfet(5)).toBeLessThan(0.1);
  const jfet = (gate: number) => new Sim(wire(["BAT", 9, [1, 0]], ["R", 1e3, [1, 2]], ["BAT", gate, [0, 3]], ["J", "2N5457", [2, 3, 0]]), RATE).resting().nets[2].dc;
  expect(jfet(3)).toBeCloseTo(9, 1);
  expect(jfet(0.001)).toBeLessThan(6.5);
});

it("gives an op-amp the gain its resistors set, until it hits the supply", () => {
  // Non-inverting ×11 around a 4.5 V bias.
  const amp = wire(
    ["BAT", 9, [1, 0]], ["BAT", 4.5, [2, 0]], ["IN", 1e3, [3, 2]],
    ["U", "TL071", [9, 4, 3, 0, 9, 5, 1, 9]], ["R", 10e3, [5, 4]], ["R", 1e3, [4, 2]], ["OUT", 1e6, [5, 2]], ["R", 1e6, [9, 0]]
  );
  expect(peak(new Sim(amp, RATE).process(sine(200, 0.1, 0.1)))).toBeCloseTo(1.1, 2);
  const clipped = peak(new Sim(amp, RATE).process(sine(200, 1, 0.1)));
  expect(clipped).toBeGreaterThan(2.7);
  expect(clipped).toBeLessThan(3.1);
});

it("lowers the LDR when the optocoupler's LED lights", () => {
  const ldr = (volts: number) => {
    const { nets } = new Sim(wire(["BAT", volts, [1, 0]], ["R", 1e3, [1, 2]], ["OPTO", null, [2, 0, 3, 0]], ["BAT", 1, [4, 0]], ["R", 10e3, [4, 3]]), RATE).resting();
    return nets[3].dc;
  };
  expect(ldr(0.5)).toBeGreaterThan(0.95);
  expect(ldr(9)).toBeLessThan(0.1);
});

it("carries charge over an edit, so a knob turn doesn't thump", () => {
  const circuit = (ohms: number) => wire(["BAT", 9, [1, 0]], ["R", 10e3, [1, 2]], ["C", 1e-6, [2, 0]], ["R", ohms, [2, 0]], ["OUT", 1e9, [2, 0]]);
  const before = new Sim(circuit(10e3), RATE);
  before.process(new Float32Array(64));
  const after = new Sim(circuit(20e3), RATE, before).process(new Float32Array(1));
  expect(after[0]).toBeCloseTo(4.5, 1);
});

it("survives a dead short and an empty board", () => {
  const { currents } = new Sim(wire(["BAT", 9, [1, 0]], ["R", 0.01, [1, 0]]), RATE).resting();
  expect(currents[0].dc).toBeGreaterThan(8);
  expect(new Sim({ nets: 1, parts: [], strips: {} }, RATE).process(new Float32Array(4))).toEqual(new Float32Array(4));
});

it("reports the lowest and highest values, to ground and across a part", () => {
  // 1 V of guitar halved onto net 2, while net 3 sits at a steady 3 V.
  const sim = new Sim(wire(["IN", 1, [1, 0]], ["R", 1e4, [1, 2]], ["R", 1e4, [2, 0]], ["BAT", 3, [3, 0]], ["R", 1e6, [3, 2]]), RATE);
  sim.process(sine(200, 1, 0.1));
  sim.read();
  sim.process(sine(200, 1, 0.1));
  const { nets, across } = sim.read();
  expect(nets[2].hi).toBeCloseTo(0.51, 1);
  expect(nets[2].lo).toBeCloseTo(-0.49, 1);
  expect(nets[3].hi - nets[3].lo).toBeLessThan(0.001);
  // The far resistor sees the same swing upside down on top of 3 V.
  const far = across[sim.drops.findIndex((d) => d.partId === "R4")];
  expect(far.lo).toBeCloseTo(2.49, 1);
  expect(far.hi).toBeCloseTo(3.49, 1);
});

/** Non-inverting amplifier at 1 + rf/1k around half the supply; `hz` in, gain out. */
const gainOf = (model: string, rf: number, hz: number, volts: number) => {
  const amp = wire(
    ["BAT", 9, [1, 0]], ["BAT", 4.5, [2, 0]], ["IN", 1e3, [3, 2]],
    ["U", model, [9, 4, 3, 0, 9, 5, 1, 9]], ["R", rf, [5, 4]], ["R", 1e3, [4, 2]], ["OUT", 1e6, [5, 2]], ["R", 1e6, [9, 0]]
  );
  const sim = new Sim(amp, RATE);
  const out = peak(sim.process(sine(hz, volts, 0.1)));
  expect(sim.misses).toBeLessThan(5);
  return out / volts;
};

it("rolls off an op-amp's treble where its gain-bandwidth says", () => {
  // At a gain of 201, a 1 MHz op-amp is 3 dB down at about 5 kHz; a 3 MHz one hardly is.
  expect(gainOf("LM741", 200e3, 100, 0.002) / 201).toBeCloseTo(0.98, 1);
  expect(gainOf("LM741", 200e3, 5000, 0.002) / 201).toBeCloseTo(Math.SQRT1_2, 1);
  expect(gainOf("TL071", 200e3, 5000, 0.002) / 201).toBeGreaterThan(0.9);
});

it("limits how fast an op-amp's output moves", () => {
  // 0.15 V/µs reaches 0.15e6 ÷ 4f in a quarter-cycle: a 2.5 V triangle at 15 kHz.
  // At 48 kHz only its fundamental is left, 8/π² of that, rounded off a little more near the supply.
  const slow = gainOf("LM308", 10, 15000, 2.9) * 2.9;
  expect(slow).toBeGreaterThan(1.4);
  expect(slow).toBeLessThan(2.05);
  expect(gainOf("TL071", 10, 15000, 2.5)).toBeCloseTo(1, 1);
});

it("swings each op-amp as close to its supplies as it should", () => {
  // Fully driven around 4.5 V, the peak is set by the nearer limit; the test reads the larger side.
  expect(gainOf("CA3140", 100e3, 200, 1)).toBeCloseTo(4.4, 0);
  expect(gainOf("LM741", 100e3, 200, 1)).toBeCloseTo(3, 0);
});

it("makes a Darlington out of two transistors", () => {
  const sim = new Sim(wire(["BAT", 9, [1, 0]], ["R", 4.7e6, [1, 2]], ["R", 1e3, [1, 3]], ["Q", "MPSA13 (Darlington)", [3, 2, 0]]), RATE);
  const { nets, currents } = sim.resting();
  expect(nets).toHaveLength(4);
  expect(nets[2].dc).toBeGreaterThan(1.1);
  expect(nets[2].dc).toBeLessThan(1.5);
  // Saturated: the second transistor can't pull its collector below the first one's emitter.
  expect(nets[3].dc).toBeGreaterThan(0.55);
  expect(currents[sim.probes.findIndex((p) => p.label === "collector")].dc).toBeCloseTo((9 - nets[3].dc) / 1e3, 4);
});

it("reports the current an op-amp really delivers", () => {
  // A follower holding 4.5 V across 1 kΩ.
  const sim = new Sim(wire(["BAT", 9, [1, 0]], ["BAT", 4.5, [2, 0]], ["U", "TL071", [4, 3, 2, 0, 4, 3, 1, 4]], ["R", 1e3, [3, 0]], ["R", 1e6, [4, 0]]), RATE);
  expect(sim.resting().currents[sim.probes.findIndex((p) => p.label === "output")].dc).toBeCloseTo(4.5e-3, 4);
});
