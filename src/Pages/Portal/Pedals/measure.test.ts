import { FREQUENCIES, QUIET, band, decibels, measureSpecs, measureTones } from "./measure";
import { NetPart, Netlist, buildNetlist } from "./netlist";
import { Kind } from "./parts";
import { PRESETS } from "./presets";
import { planRig, Rig } from "./rig";

const wire = (...parts: [Kind, number | string, number[]][]): Netlist => ({
  nets: Math.max(...parts.flatMap(([, , nets]) => nets)) + 1,
  strips: {},
  parts: parts.map(([kind, spec, nets], i): NetPart => ({ id: `${kind}${i}`, kind, at: [], nets, ...(typeof spec === "number" ? { value: spec } : { model: spec }) })),
});
const preset = (name: string) => buildNetlist(PRESETS.find((p) => p.name === name)!);
const at = (netlist: Netlist, volts: number, ...hz: number[]) => measureTones(netlist, hz.map((f) => ({ hz: f, volts })));

it("draws a simple filter where theory puts it, up to the top of hearing", () => {
  // 10 k and 10 nF: 3 dB down at 1592 Hz, then 6 dB an octave.
  const filter = wire(["IN", 1, [1, 0]], ["R", 10e3, [1, 2]], ["C", 10e-9, [2, 0]], ["OUT", 1e9, [2, 0]]);
  at(filter, 0.1, 20, 200, 1591.5, 5000, 15000).forEach((p) => {
    const x = p.hz / 1591.5;
    expect(Math.abs(decibels(p) + 10 * Math.log10(1 + x * x))).toBeLessThan(p.hz > 5500 ? 0.8 : 0.15);
    expect(Math.abs(Math.atan2(p.im, p.re) + Math.atan(x))).toBeLessThan(0.08);
  });
});

it("reads the impedance at both ends", () => {
  // Sees 100 k going in; 4.7 k in line coming out.
  const divider = wire(["IN", 7e3, [1, 0]], ["R", 100e3, [1, 0]], ["OUT", 1e6, [2, 0]], ["R", 4.7e3, [1, 2]]);
  const { input, output, distorts } = measureSpecs(divider);
  expect(input! / (1 / (1 / 100e3 + 1 / 1004.7e3))).toBeCloseTo(1, 1);
  expect(output! / (4.7e3 + 1 / (1 / 7e3 + 1 / 100e3))).toBeCloseTo(1, 1);
  expect(distorts).toBeNull();
});

it("finds what clipping adds, and that a quiet note escapes it", () => {
  const screamer = preset("Ibanez Tube Screamer TS-808");
  const [quiet] = at(screamer, QUIET, 720);
  const [loud] = at(screamer, 0.3, 720);
  expect(quiet.added!).toBeLessThan(0.01);
  expect(loud.added!).toBeGreaterThan(0.05);
  expect(decibels(quiet)).toBeGreaterThan(decibels(loud) + 6);
  // Its third harmonic is past hearing, so there's nothing fair to report.
  expect(at(screamer, 0.3, 7000)[0].added).toBeNull();
  const { input, distorts } = measureSpecs(screamer);
  expect(input!).toBeGreaterThan(300e3);
  expect(distorts!).toBeLessThan(0.05);
});

it("shows a Tube Screamer's middle hump and a Big Muff's scoop", () => {
  const hump = band(measureTones(preset("Ibanez Tube Screamer TS-808"), FREQUENCIES.map((hz) => ({ hz, volts: QUIET }))));
  expect(hump.peak.hz).toBeGreaterThan(400);
  expect(hump.peak.hz).toBeLessThan(2000);
  const [low, middle, high] = at(preset("Big Muff"), QUIET, 150, 900, 2500).map(decibels);
  expect(middle).toBeLessThan(Math.max(low, high));
});

it("hands the scope the guitar, the output and any connection, in step with each other", () => {
  const netlist = wire(["IN", 1, [1, 0]], ["R", 1e3, [1, 2]], ["R", 1e3, [2, 0]], ["OUT", 1e9, [2, 0]]);
  const rig = new Rig(planRig(netlist, () => undefined), 48000);
  rig.probe = 1;
  const input = Float32Array.from({ length: 480 }, (_, i) => Math.sin((2 * Math.PI * i) / 48));
  rig.process(input);
  const [guitar, output, probe] = rig.traces;
  expect(guitar.length).toBe(480);
  expect(Math.max(...Array.from(guitar))).toBeCloseTo(1, 1);
  guitar.forEach((v, i) => {
    expect(output[i]).toBeCloseTo(v / 2, 2);
    expect(probe[i]).toBeCloseTo(v, 2);
  });
});
