import { TONES, writeBrief } from "./brief";
import { glowOf } from "./heat";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";
import { PRESETS } from "./presets";
import { Rig, planRig } from "./rig";
import { describeSignal } from "./signal";

const RATE = 48000;
const play = (parts: Part[], volts: number, seconds = 1) => {
  const netlist = buildNetlist({ name: "", parts });
  const rig = new Rig(planRig(netlist, () => undefined), RATE);
  rig.process(new Float32Array(RATE / 2));
  const output = rig.process(Float32Array.from({ length: RATE * seconds }, (_, i) => volts * Math.sin((2 * Math.PI * 220 * i) / RATE)));
  const main = rig.main;
  return { netlist, heard: { guitar: rig.traces[0], output: rig.traces[1] }, now: { ...rig.read(), probes: main.probes, drops: main.drops, ohms: [], live: true }, output };
};
/** Two red LEDs back to back after a resistor. */
const CLIPPER: Part[] = [
  { id: "IN1", kind: "IN", value: 1, at: ["a1", "t-1"] },
  { id: "R1", kind: "R", value: 1e3, at: ["b1", "b5"] },
  { id: "D1", kind: "D", model: "LED red", at: ["c5", "t-5"] },
  { id: "D2", kind: "D", model: "LED red", at: ["t-7", "d5"] },
  { id: "OUT1", kind: "OUT", value: 1e6, at: ["a5", "t-9"] },
];

it("tells the assistant what the scope and spectrum show", () => {
  const { netlist, heard, now } = play(CLIPPER, 5);
  const text = describeSignal(heard, RATE, netlist, now).join("\n");
  expect(text).toMatch(/^Guitar: 3\.5\dV rms, -5 to 5V, sitting at 0V, peak over rms at its loudest 3\.0dB, strongest at 2(19|20|21)Hz$/m);
  // Clipped nearly square: hardly any peak over its average, and harmonics the guitar hasn't.
  expect(Number(/^Output: .*loudest ([\d.]+)dB/m.exec(text)![1])).toBeLessThan(1.5);
  const at500 = (name: string) => Number(new RegExp(`^${name} by octave.* 500Hz (-?\\d+)`, "m").exec(text)![1]);
  expect(at500("Output")).toBeGreaterThan(at500("Guitar") + 30);
  // 5 V peak is 11 dBV.
  expect(text).toMatch(/^Guitar level every 0\.1s, dBV: 11 11/m);
  expect(text).toMatch(/250Hz 11,/);
  expect(text).toMatch(/^Average current through diodes: D1 5\d\d µA, D2 5\d\d µA$/m);
  expect(text).not.toMatch(/NaN|undefined|Infinity/);
});

it("says nothing when nothing has played", () => {
  const { netlist, heard, now } = play(CLIPPER, 1);
  expect(describeSignal(undefined, RATE, netlist, now)).toEqual([]);
  expect(describeSignal({ guitar: heard.guitar.slice(0, 2048), output: heard.output.slice(0, 2048) }, RATE, netlist, now)).toEqual([]);
});

it("fits in what the server takes, for the biggest pedal", () => {
  const biggest = [...PRESETS].sort((a, b) => b.parts.length - a.parts.length)[0];
  const { netlist, heard, now } = play(biggest.parts, 0.3, 0.6);
  const signal = describeSignal({ ...heard, probe: { net: 1, trace: heard.output } }, RATE, netlist, now);
  expect(writeBrief(biggest.name, netlist, now, [], [], TONES.map((t) => ({ ...t, re: 1, im: 0, added: 0, even: 0 })), signal).length).toBeLessThan(20000);
});

it("lights LEDs by the current through them", () => {
  const glow = (volts: number) => { const { now } = play(CLIPPER, volts, 0.1); return glowOf(CLIPPER, now); };
  expect(glow(0.5)).toEqual({});
  const [soft, hard] = [glow(2), glow(8)];
  expect(soft.D1).toBeGreaterThan(0);
  expect(hard.D1).toBeGreaterThan(soft.D1);
  expect(hard.D2).toBeCloseTo(hard.D1, 1);
  // Only LEDs, and only the way round they conduct.
  const steady = (at: string[], model = "LED red"): Part[] => [{ id: "BAT1", kind: "BAT", value: 9, at: ["t+1", "t-1"] }, { id: "R1", kind: "R", value: 4.7e3, at: ["t+3", "a3"] }, { id: "D1", kind: "D", model, at }, { id: "IN1", kind: "IN", value: 1, at: ["a20", "t-20"] }, { id: "OUT1", kind: "OUT", value: 1e6, at: ["b20", "t-22"] }];
  const lit = (parts: Part[]) => glowOf(parts, play(parts, 0.1, 0.1).now).D1;
  expect(lit(steady(["b3", "t-5"]))).toBeGreaterThan(0.6);
  expect(lit(steady(["t-5", "b3"]))).toBeUndefined();
  expect(lit(steady(["b3", "t-5"], "1N4148"))).toBeUndefined();
  // Pulsed a tenth of the time, it's dimmer, though each pulse is as strong.
  const pulsed = (share: number) => glowOf(steady(["b3", "t-5"]), { probes: [{ partId: "D1", label: "" }], currents: [{ dc: 3e-3 * share, rms: 0, lo: 0, hi: 3e-3 }] }).D1;
  expect(pulsed(0.1)).toBeLessThan(pulsed(1) * 0.6);
  // An optocoupler shines by its LED's current, not its LDR's.
  const opto = (at: string[]) => { const parts = steady(["b3", "t-5"]).map((p): Part => (p.id === "D1" ? { id: "VT1", kind: "OPTO", at } : p)); return glowOf(parts, play(parts, 0.1, 0.1).now).VT1; };
  expect(opto(["b3", "t-5", "e30", "e31"])).toBeGreaterThan(0.5);
  expect(opto(["e30", "e31", "b3", "t-5"])).toBeUndefined();
});
