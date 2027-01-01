import { Sim } from "./engine";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";
import { PRESETS } from "./presets";
import { sectionsOf } from "./sections";
import { measureThrough, readingOf } from "./stages";

const read = (name: string, change: (parts: Part[]) => Part[] = (p) => p) => {
  const pedal = PRESETS.find((p) => p.name === name)!;
  const net = buildNetlist({ ...pedal, parts: change(pedal.parts) });
  const steady = sectionsOf(net, new Sim(net, 48000).resting()).filter((s) => s.through);
  const found = measureThrough(net, steady.map((s) => s.through!));
  return Object.fromEntries(steady.map((s, i) => [s.name, { ...found[i], ...readingOf(s, found[i]) }]));
};

it("agrees with the sums for a Tube Screamer", () => {
  const all = read("Ibanez Tube Screamer TS-808");
  expect(all["Buffer 1"].middle).toBeCloseTo(1, 1);
  // 1 + (51k + half of 500k, audio taper) / |4.7k + 47 nF|: bass gets less, and the diodes hold a loud note back.
  const drive = all["Clipping stage (Drive)"];
  expect(drive.middle! / drive.bass!).toBeGreaterThan(2.5);
  expect(drive.hard! * 4).toBeLessThan(drive.middle!);
  expect(drive.figures).toMatch(/^×\d+ at 440 Hz \(\+\d+ dB\)\. Next to that, 110 Hz −\d+ dB.* with 300 mV from the guitar\.$/);
});

it("says a transistor fuzz distorts, though it has no diodes", () => {
  expect(read("Fuzz Face")["Gain stage (Fuzz)"].plain).toMatch(/flattens the peaks/);
  expect(read("MOSFET Booster")["Gain stage"].plain).toBe("Makes the signal bigger.");
});

it("says so when an amplifier isn't making anything bigger", () => {
  // Its drain resistor swapped for a tiny one.
  const broken = read("Electra Distortion", (parts) => parts.map((p) => (p.id === "R2" ? { ...p, value: 100 } : p)));
  expect(broken["Gain stage"].plain).toMatch(/no bigger/);
});

it("says nothing when it can't tell", () => {
  const stage = { kind: "Controls", about: "" };
  expect(readingOf(stage, { bass: 1, middle: null, treble: 1, hard: 1 })).toBeNull();
  // Knobs alone can't make a signal bigger, so something else reaches the same place.
  expect(readingOf(stage, { bass: 1, middle: 8, treble: 11, hard: 1 })).toBeNull();
  // What comes after a delay line has the past mixed in.
  const net = buildNetlist(PRESETS.find((p) => p.name === "Boss DM-2")!);
  const all = sectionsOf(net, new Sim(net, 48000).resting());
  expect(all.slice(all.findIndex((s) => s.kind === "Delay line")).filter((s) => s.through)).toEqual([]);
});
