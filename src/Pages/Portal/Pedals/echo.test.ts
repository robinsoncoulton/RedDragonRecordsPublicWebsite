import { Sim } from "./engine";
import { buildNetlist } from "./netlist";
import { shoppingList } from "./parts";
import { PRESETS } from "./presets";

const RATE = 48000;
/** The pedal with some of its knobs moved. */
const turned = (name: string, knobs: Record<string, number>) => {
  const circuit = PRESETS.find((p) => p.name === name)!;
  return buildNetlist({ ...circuit, parts: circuit.parts.map((p) => (p.name && knobs[p.name] !== undefined ? { ...p, pos: knobs[p.name] } : p)) });
};
/** How loud it is in each 10 ms after a 20 ms pluck. */
const pluck = (name: string, knobs: Record<string, number>, seconds: number) => {
  const out = new Sim(turned(name, knobs), RATE).process(Float32Array.from({ length: RATE * seconds }, (_, i) => (i < RATE / 50 ? 0.1 * Math.sin((2 * Math.PI * 500 * i) / RATE) : 0)));
  return Array.from({ length: seconds * 100 }, (_, k) => Math.max(...Array.from(out.slice((k * RATE) / 100, ((k + 1) * RATE) / 100), Math.abs)));
};
const loudest = (levels: number[], from: number, to: number) => Math.max(...levels.slice(from, to));

// Knob, two settings, and when each one's first echo should come, in hundredths of a second.
it.each([
  ["Small Time Delay", "Delay", [0, 4], [1, 58]],
  ["Dragonfish Modulated Delay", "Time", [0, 6], [1, 63]],
  ["Boss DM-2", "Delay", [0.1, 9], [1, 30]],
] as [string, string, number[], number[]][])("sets the echo's time with the %s's %s knob", (name, knob, ...settings) => {
  settings.forEach(([pos, due]) => {
    const levels = pluck(name, { [knob]: pos, Repeats: 0, Mix: 1, Depth: 0 }, 0.8);
    const first = levels.findIndex((v, i) => i > 2 && v > 0.03);
    expect(Math.abs(first - due)).toBeLessThanOrEqual(2);
  });
});

it.each([["Small Time Delay", "Delay"], ["Dragonfish Modulated Delay", "Time"], ["Boss DM-2", "Delay"]])("repeats more with the %s's Repeats up, each one quieter", (name, knob) => {
  const tail = (Repeats: number) => {
    const levels = pluck(name, { [knob]: 0.2, Repeats, Mix: 1, Depth: 0 }, 0.8);
    return [loudest(levels, 4, 25), loudest(levels, 50, 80)];
  };
  const [first, later] = tail(0.55);
  expect(later).toBeGreaterThan(0.0001);
  expect(later).toBeLessThan(first * 0.7);
  expect(tail(0)[1]).toBeLessThan(later / 4);
});

it("rings on and dies away in the reverb, and only when mixed in", () => {
  const wet = pluck("Equinox II Reverb", {}, 1.5);
  expect(loudest(wet, 5, 30)).toBeGreaterThan(0.005);
  expect(loudest(wet, 50, 80)).toBeGreaterThan(loudest(wet, 5, 30) / 100);
  expect(loudest(wet, 120, 150)).toBeLessThan(loudest(wet, 5, 30) / 10);
  expect(loudest(pluck("Equinox II Reverb", { Mix: 0 }, 0.5), 5, 50)).toBeLessThan(0.001);
});

const gainOf = (name: string) => (knobs: Record<string, number>, hz: number) => {
  const seconds = 0.2;
  const out = new Sim(turned(name, knobs), RATE).process(Float32Array.from({ length: RATE * seconds }, (_, i) => 0.02 * Math.sin((2 * Math.PI * hz * i) / RATE)));
  let [a, b] = [0, 0];
  const from = out.length / 2;
  for (let i = from; i < out.length; i++) {
    a += out[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    b += out[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
  }
  return 20 * Math.log10((2 * Math.hypot(a, b)) / from / 0.02);
};

const BANDS = [["100 Hz", 100], ["200 Hz", 200], ["400 Hz", 400], ["800 Hz", 800], ["1.6 kHz", 1600], ["3.2 kHz", 3200]] as [string, number][];
describe.each(["MXR Six Band EQ", "Boss GE-7 EQ"])("%s", (name) => {
  const gain = gainOf(name);

  it.each(BANDS)("is flat in the middle, and its %s knob moves mostly that", (band, hz) => {
    const flat = gain({}, hz);
    expect(Math.abs(flat)).toBeLessThan(1);
    expect(gain({ [band]: 1 }, hz) - flat).toBeGreaterThan(9);
    expect(gain({ [band]: 0 }, hz) - flat).toBeLessThan(-9);
    const far = hz < 600 ? 3200 : 100;
    expect(Math.abs(gain({ [band]: 1 }, far) - gain({}, far))).toBeLessThan(2);
  });
});

// The boost and cut its service manual gives, at 445 Hz, where Frequency is centred.
it.each([["Sharp", { Sharp: 1 }, 20], ["Medium", {}, 15], ["Broad", { Broad: 1 }, 12]] as [string, Record<string, number>, number][])("boosts and cuts as much as the real Maestro does on %s", (_, knobs, decibels) => {
  const gain = gainOf("Maestro Parametric Filter");
  expect(Math.abs(gain({ ...knobs, Height: 1 }, 445) - decibels)).toBeLessThan(1.5);
  expect(Math.abs(gain({ ...knobs, Height: 0 }, 445) + decibels)).toBeLessThan(2);
});

it("turns both halves of a dual pot together", () => {
  const { parts } = turned("Maestro Parametric Filter", { Frequency: 0.2 });
  expect(parts.filter((p) => p.id.startsWith("VR2")).map((p) => [p.id, p.pos])).toEqual([["VR2", 0.2], ["VR2b", 0.2]]);
  const lines = shoppingList({ name: "", parts });
  expect(lines.filter((l) => /dual|two poles/.test(l.value)).map((l) => [l.quantity, l.used])).toEqual([[1, "VR2 (Frequency)"], [2, "SW1 (Sharp), SW2 (Broad)"]]);
});
