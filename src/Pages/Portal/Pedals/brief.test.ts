import { TONES, compare, writeBrief } from "./brief";
import { checkCircuit } from "./check";
import { Sim } from "./engine";
import { measureTones } from "./measure";
import { buildNetlist } from "./netlist";
import { PRESETS } from "./presets";
import { sectionsOf } from "./sections";

const brief = (name: string, measured = false) => {
  const netlist = buildNetlist(PRESETS.find((p) => p.name === name)!);
  const sim = new Sim(netlist, 48000);
  const rest = { ...sim.resting(), drops: sim.drops };
  return writeBrief(name, netlist, rest, checkCircuit(netlist, rest), sectionsOf(netlist, rest), measured ? measureTones(netlist, TONES) : undefined);
};

it("tells the assistant what's joined to what, and what the simulator measured", () => {
  const text = brief("ProCo RAT", true);
  expect(text).toMatch(/^R\d+ 47Ω: n\d+ \S+$/m);
  expect(text).toMatch(/^VR1 150kΩ .*at 70%: 1=n\d+ wiper=n\d+ 3=n\d+$/m);
  expect(text).toMatch(/^U1 LM308.*: .*2 − input=n\d+, 3 \+ input=n\d+, 4 − supply=gnd, 5 spare=n\d+\(open\)/m);
  expect(text).toMatch(/^Gain, quiet: 82Hz -?[\d.]+dB, .*5000Hz/m);
  expect(text).toMatch(/^Played hard .*% added harmonics$/m);
  expect(text).toContain("Mistakes found by the simulator: none");
  expect(text).not.toMatch(/NaN|undefined|null/);
});

it.each(PRESETS.map((p) => p.name))("keeps %s well within what the server takes", (name) => {
  expect(brief(name).length).toBeLessThan(12000);
});

it("says what a change does, and nothing about what can't be heard", () => {
  const rat = PRESETS.find((p) => p.name === "ProCo RAT")!;
  const points = (id: string, value: number) => measureTones(buildNetlist({ ...rat, parts: rat.parts.map((p) => (p.id === id ? { ...p, value } : p)) }), TONES);
  const before = measureTones(buildNetlist(rat), TONES);
  expect(compare(before, points("C6", 10e-6))[0]).toEqual(["Low E (82 Hz)", expect.stringMatching(/^\+[89]\.\d dB$/)]);
  expect(compare(before, points("C1", 47e-9))).toEqual([]);
});
