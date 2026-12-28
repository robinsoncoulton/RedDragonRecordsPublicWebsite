import { Sim } from "./engine";
import { Netlist, buildNetlist } from "./netlist";
import { Kind, Part, Plugged } from "./parts";
import { PRESETS } from "./presets";
import { Rig, knobsFrom, onlyTurned, planRig } from "./rig";

const RATE = 48000;
const find = (from: string) => PRESETS.find((p) => `preset:${p.name}` === from);
const plug = (...names: string[]): Plugged[] => names.map((n) => ({ from: `preset:${n}` }));
const chained = (name: string, pedals: Partial<Record<Kind, Plugged[]>>) => {
  const main = find(`preset:${name}`)!;
  return planRig(buildNetlist({ ...main, parts: main.parts.map((p) => ({ ...p, pedals: pedals[p.kind] })) }), find);
};
const note = (seconds: number, volts = 0.1) => Float32Array.from({ length: RATE * seconds }, (_, i) => volts * Math.sin((2 * Math.PI * 220 * i) / RATE) * Math.exp(-i / RATE));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
/** How far two sounds differ, as a share of the first. */
const difference = (a: Float32Array, b: Float32Array) => rms(a.map((v, i) => v - b[i])) / rms(a);

/** The same pedals wired into one big circuit: slow, but nothing is approximated. */
const merged = (...names: string[]): Netlist => {
  let nets = 1;
  let joint = -1;
  const parts = names.flatMap((name, s) => {
    const n = buildNetlist(find(`preset:${name}`)!);
    const [input, output] = ["IN", "OUT"].map((k) => n.parts.find((p) => p.kind === k)!.nets[0]);
    const map = Array.from({ length: n.nets }, (_, i) => (i === 0 ? 0 : i === input && joint > 0 ? joint : nets++));
    joint = map[output];
    return n.parts
      .filter((p) => !(p.kind === "IN" && s > 0) && !(p.kind === "OUT" && s < names.length - 1))
      .map((p) => ({ ...p, id: `${p.id}_${s}`, nets: p.nets.map((i) => map[i]) }));
  });
  return { nets, parts, strips: {} };
};

it("plays one pedal alone exactly as before", () => {
  const net = buildNetlist(find("preset:Fuzz Face")!);
  expect(Array.from(new Rig(planRig(net, find), RATE).process(note(0.05)))).toEqual(Array.from(new Sim(net, RATE).process(note(0.05))));
});

it.each([
  ["MOSFET Booster", "Fuzz Face"],
  ["Ibanez Tube Screamer TS-808", "Fuzz Face"],
  ["Vox V847 Wah", "Electra Distortion"],
  ["Fuzz Face", "Vox Treble Booster"],
])("sounds the same as one big circuit: %s into %s", (first, second) => {
  const truth = new Sim(merged(first, second), RATE).process(note(0.3));
  const before = new Rig(chained(second, { IN: plug(first) }), RATE).process(note(0.3));
  const after = new Rig(chained(first, { OUT: plug(second) }), RATE).process(note(0.3));
  expect(difference(truth, before)).toBeLessThan(0.005);
  expect(difference(truth, after)).toBeLessThan(0.005);
});

/** A mixer with nothing but resistors: the guitar goes straight through one side and out to a loop on the other. */
const mixer = (pedals: Plugged[], returns = true): Netlist => {
  const part = (id: string, kind: Kind, value: number, nets: number[], rest: Partial<Part> = {}) => ({ id, kind, value, nets, at: [], ...rest });
  return {
    nets: 4,
    strips: {},
    parts: [
      part("IN1", "IN", 1e3, [1, 0]),
      part("OUT1", "OUT", 1e6, [2, 0]),
      part("SEND1", "SEND", 1e6, [1, 0], { pedals }),
      ...(returns ? [part("RET1", "RET", 1e3, [3, 0])] : []),
      part("R1", "R", 1e5, [1, 2]),
      part("R2", "R", 1e5, [3, 2]),
    ],
  };
};
const play = (net: Netlist) => new Rig(planRig(net, find), RATE).process(note(0.2));

it("joins an empty loop with a plain cable, in time with the dry side", () => {
  const looped = play(mixer([]));
  const wired = mixer([]);
  const direct = new Sim({ ...wired, parts: wired.parts.filter((p) => p.kind !== "SEND" && p.kind !== "RET").map((p) => (p.id === "R2" ? { ...p, nets: [1, 2] } : p)) }, RATE).process(note(0.2));
  expect(difference(direct, looped)).toBeLessThan(0.01);
});

it.each(["MOSFET Booster", "ProCo RAT"])("sounds the same as one big circuit with %s in a loop", (name) => {
  const pedal = buildNetlist(find(`preset:${name}`)!);
  const [input, output] = ["IN", "OUT"].map((k) => pedal.parts.find((p) => p.kind === k)!.nets[0]);
  const at = (n: number) => (n === 0 ? 0 : n === input ? 1 : n === output ? 3 : n + 4);
  const truth: Netlist = {
    nets: pedal.nets + 4,
    strips: {},
    parts: [
      ...mixer([]).parts.filter((p) => p.kind !== "SEND" && p.kind !== "RET"),
      ...pedal.parts.filter((p) => p.kind !== "IN" && p.kind !== "OUT").map((p) => ({ ...p, id: `${p.id}_1`, nets: p.nets.map(at) })),
    ],
  };
  // The unused net numbers need holding somewhere.
  [input + 4, output + 4].forEach((n) => truth.parts.push({ id: `R${n}00`, kind: "R", value: 1e6, nets: [n, 0], at: [] }));
  expect(difference(new Sim(truth, RATE).process(note(0.2)), play(mixer(plug(name))))).toBeLessThan(0.005);
});

it("works with a send that has no return", () => {
  expect(rms(play(mixer(plug("ProCo RAT"), false)))).toBeGreaterThan(0.005);
});

it("carries on playing through an edit, and at half the steps", () => {
  const plan = chained("Fuzz Face", { IN: plug("ProCo RAT") });
  const first = new Rig(plan, RATE);
  const sound = note(0.4);
  const whole = first.process(sound);
  const rig = new Rig(plan, RATE);
  rig.process(sound.slice(0, RATE * 0.2));
  const edited = new Rig(plan, RATE, rig).process(sound.slice(RATE * 0.2));
  const coarse = new Rig(plan, RATE, rig, 1).process(sound.slice(RATE * 0.2));
  const rest = whole.slice(RATE * 0.2);
  expect(difference(rest, edited)).toBeLessThan(0.01);
  // The filters it skips delay the sound a little, so compare loudness.
  expect(rms(coarse) / rms(rest)).toBeCloseTo(1, 1);
});

it("skips a pedal that's been deleted, and uses the knobs set in the chain", () => {
  const plan = (pedals: Plugged[]) => chained("MOSFET Booster", { OUT: pedals });
  expect(plan([{ from: "saved:gone" }]).after).toHaveLength(0);
  const [stage] = plan([{ from: "preset:ProCo RAT", knobs: { VR1: 0.123 } }]).after;
  expect(stage.netlist.parts.find((p) => p.id === "VR1")!.pos).toBe(0.123);
});

describe("the parallel mixer", () => {
  const mix = (levels: number[], loops: Plugged[][] = [[], []], volts = 0.1, polarity = 0) => {
    const main = find("preset:Parallel Mixer")!;
    const parts = main.parts.map((p) => {
      const knob = ["VR1", "VR2", "VR3"].indexOf(p.id);
      const loop = ["SEND1", "SEND2"].indexOf(p.id);
      return p.id === "SW1" ? { ...p, pos: polarity } : knob >= 0 ? { ...p, pos: levels[knob] } : loop >= 0 ? { ...p, pedals: loops[loop] } : p;
    });
    return new Rig(planRig(buildNetlist({ ...main, parts }), find), RATE).process(note(0.3, volts)).slice(RATE * 0.1);
  };
  const guitar = note(0.3).slice(RATE * 0.1);

  it("passes each path at about the guitar's own level, and adds them in step", () => {
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]].forEach((levels) => expect(rms(mix(levels)) / rms(guitar)).toBeCloseTo(1, 1));
    expect(rms(mix([1, 1, 1])) / rms(guitar)).toBeCloseTo(3, 0);
    expect(rms(mix([0, 0, 0])) / rms(guitar)).toBeLessThan(0.02);
  });

  it("keeps a loop that's turned down out of the sound", () => {
    expect(difference(mix([1, 0, 0]), mix([1, 0, 0], [plug("ProCo RAT"), []]))).toBeLessThan(0.02);
  });

  it("flips a loop without changing its level", () => {
    const [upright, flipped] = [0, 1].map((polarity) => mix([0, 1, 0], [[], []], 0.1, polarity));
    // Flipping loads C5 a little more, which shifts its phase by under a degree here.
    expect(difference(upright, flipped.map((v) => -v))).toBeLessThan(0.02);
    // An empty loop, flipped, takes the dry away.
    expect(rms(mix([1, 1, 0], [[], []], 0.1, 1)) / rms(upright)).toBeLessThan(0.05);
  });

  it("makes a pedal that flips the signal add to the dry again", () => {
    const [upright, flipped] = [0, 1].map((polarity) => rms(mix([1, 1, 0], [plug("MOSFET Booster"), []], 0.1, polarity)));
    expect(flipped / upright).toBeGreaterThan(1.8);
  });

  it("doesn't howl with a RAT in a loop", () => {
    expect(rms(mix([1, 1, 0], [plug("ProCo RAT"), []], 0))).toBeLessThan(1e-3);
  });
});

it("leaves knobs alone when a board is put back", () => {
  const chain = (...knobs: number[]): Plugged[] => knobs.map((k) => ({ from: "preset:ProCo RAT", knobs: { VR1: k } }));
  const board = (value: number, pos: number, pedals: Plugged[]): Part[] => [
    { id: "R1", kind: "R", value, at: ["a1", "a5"] },
    { id: "VR1", kind: "POT", value: 1e5, pos, at: ["a7", "a8", "a9"] },
    { id: "IN1", kind: "IN", pedals, at: ["a1", "t-1"] },
  ];
  const [before, now] = [board(100, 0.2, chain(0.1, 0.2)), board(470, 0.9, chain(0.7, 0.8))];
  expect(knobsFrom(now, before)).toEqual(board(100, 0.9, chain(0.7, 0.8)));
  // A pedal or pot that isn't there now comes back as it was.
  expect(knobsFrom([], before)).toEqual(before);
  expect(knobsFrom(board(470, 0.9, []), before)).toEqual(board(100, 0.9, chain(0.1, 0.2)));
  expect(onlyTurned(before, board(100, 0.9, chain(0.7, 0.8)))).toBe(true);
  expect(onlyTurned(before, now)).toBe(false);
  expect(onlyTurned(before, board(100, 0.2, chain(0.1)))).toBe(false);
});
