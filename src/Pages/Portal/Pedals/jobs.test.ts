import { Sim } from "./engine";
import { jobOf } from "./jobs";
import { BJTS, CHIPS, DIODES, JFETS, MOSFETS, OPAMPS, SHEETS } from "./library";
import { buildNetlist } from "./netlist";
import { PRESETS } from "./presets";

const jobs = (name: string) => {
  const netlist = buildNetlist(PRESETS.find((p) => p.name === name)!);
  const rest = new Sim(netlist, 48000).resting();
  return (id: string) => jobOf(id, netlist, rest);
};

it.each([
  ["ProCo RAT", "VR2", "cuts treble"],
  ["Big Muff", "Q1", "amplifier"],
  ["MOSFET Booster", "C4", "raises the gain"],
  ["Vox V847 Wah", "L1", "one band"],
  ["Parallel Mixer", "U1", "gain is R20 divided by its own resistor: 1.0, 1.0 and 1.0"],
  ["Parallel Mixer", "R18", "One of the inputs"],
  ["Parallel Mixer", "U2", "It's upright now"],
  ["Parallel Mixer", "SW1", "upside down"],
  ["ProCo RAT", "U1", "1700 times bigger, set by VR1 against R6, C6, R7 and C7"],
  ["MXR Distortion+", "U1", "16 times bigger, set by R5 against C5, R6 and VR1"],
  ["Ibanez Tube Screamer TS-808", "D1", "Clips softly"],
])("works out what a part does: %s %s", (name, id, says) => {
  expect(jobs(name)(id)).toContain(says);
});

it.each(PRESETS.map((p) => p.name))("explains every part of %s", (name) => {
  const job = jobs(name);
  const parts = PRESETS.find((p) => p.name === name)!.parts.filter((p) => ["R", "C", "POT", "D", "Q", "J", "M", "U", "L"].includes(p.kind));
  expect(parts.filter((p) => !job(p.id)).map((p) => p.id)).toEqual([]);
});

it("links datasheets only to parts in the library", () => {
  const models = Object.keys({ ...DIODES, ...BJTS, ...JFETS, ...MOSFETS, ...OPAMPS, ...CHIPS });
  expect(Object.keys(SHEETS).filter((m) => !models.includes(m))).toEqual([]);
});

it("recognises a mixer whose inputs share a capacitor", () => {
  const netlist = buildNetlist(PRESETS.find((p) => p.name === "Parallel Mixer")!);
  const minus = netlist.parts.find((p) => p.id === "U1")!.nets[5];
  const parts = netlist.parts.map((p) => (["R17", "R18", "R19"].includes(p.id) ? { ...p, nets: p.nets.map((n) => (n === minus ? netlist.nets : n)) } : p));
  parts.push({ id: "C99", kind: "C", value: 1e-5, nets: [minus, netlist.nets], at: [] });
  const shared = { ...netlist, nets: netlist.nets + 1, parts };
  expect(jobOf("U1", shared, new Sim(shared, 48000).resting())).toContain("mixes what comes through R17, R18 and R19");
});
