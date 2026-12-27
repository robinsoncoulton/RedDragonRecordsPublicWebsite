import { checkCircuit } from "./check";
import { Sim } from "./engine";
import { BJTS, DIODES, JFETS, MOSFETS, OPAMPS, VT } from "./library";
import { buildNetlist, isFree, swapModel } from "./netlist";
import { Circuit, KINDS, Kind, MODELS, Part, groupOf, pinInfo, pinOrder } from "./parts";
import { BLANK, PRESETS } from "./presets";

const RATE = 48000;
const problems = (circuit: Circuit) => {
  const net = buildNetlist(circuit);
  const sim = new Sim(net, RATE);
  return checkCircuit(net, { ...sim.resting(), drops: sim.drops }).map((p) => p.text);
};
const preset = (name: string) => PRESETS.find((p) => p.name === name)!;
const play = (circuit: Circuit, volts = 0.1) => {
  const sim = new Sim(buildNetlist(circuit), RATE);
  const out = sim.process(Float32Array.from({ length: RATE * 0.15 }, (_, i) => volts * Math.sin((2 * Math.PI * 220 * i) / RATE))).slice(RATE * 0.05);
  const mean = out.reduce((a, b) => a + b, 0) / out.length;
  return { missed: sim.misses / RATE, rms: Math.sqrt(out.reduce((s, v) => s + (v - mean) ** 2, 0) / out.length) };
};

it("describes every model and every pin, and lists each leg once", () => {
  [DIODES, BJTS, JFETS, MOSFETS, OPAMPS].forEach((list) => Object.values(list).forEach((m) => expect(m.about.length).toBeGreaterThan(15)));
  expect(["2N5088", "AC128 (PNP germanium)", "MPSA13 (Darlington)"].map((m) => groupOf("Q", m))).toEqual(["NPN, silicon", "PNP, germanium", "NPN, Darlington"]);
  expect(["1N4148", "1N34A (germanium)", "LED red", "Zener 5.1 V"].map((m) => groupOf("D", m))).toEqual(["Silicon", "Germanium", "LED", "Zener"]);
  Object.values(BJTS).forEach((m) => expect(m.order.split("").sort().join("")).toBe("BCE"));
  [...Object.values(JFETS), ...Object.values(MOSFETS)].forEach((m) => expect(m.order.split("").sort().join("")).toBe("DGS"));
  (Object.keys(KINDS) as Kind[]).forEach((kind) =>
    (MODELS[kind] ?? [undefined]).forEach((model) => {
      const pins = pinInfo({ kind, model });
      expect(pins).toHaveLength(KINDS[kind].pins.length);
      pins.forEach((p) => expect(p.name && p.about).toBeTruthy());
      // The server's limit on a saved model name.
      expect((model ?? "").length).toBeLessThanOrEqual(40);
    })
  );
});

it("turns every diode and transistor on where its type should", () => {
  const volts = (is: number, n: number) => n * VT * Math.log(1e-3 / is);
  const range = (model: string) =>
    /germanium|Schottky/.test(model) ? [0.1, 0.45] : /LED/.test(model) ? [1.6, 3] : [0.5, 0.75];
  Object.entries(DIODES).forEach(([name, m]) => {
    const [lo, hi] = range(name);
    expect(volts(m.is, m.n)).toBeGreaterThan(lo);
    expect(volts(m.is, m.n)).toBeLessThan(hi);
  });
  Object.entries(BJTS).forEach(([name, m]) => {
    const [lo, hi] = range(name);
    expect(volts(m.is, 1)).toBeGreaterThan(lo);
    expect(volts(m.is, 1)).toBeLessThan(hi);
  });
});

describe.each(PRESETS)("$name", (circuit) => {
  it("has no wiring mistakes", () => expect(problems(circuit)).toEqual([]));
});

it("plays with every op-amp in the Distortion+, wired correctly each time", () => {
  const mxr = preset("MXR Distortion+");
  Object.keys(OPAMPS).forEach((model) => {
    const parts = swapModel(mxr, "U1", model);
    const swapped = { ...mxr, parts };
    parts.forEach((p) => expect(isFree(swapped, p.at, p.id)).toBe(true));
    expect(problems(swapped)).toEqual([]);
    const { rms, missed } = play(swapped);
    expect(rms).toBeGreaterThan(0.05);
    expect(missed).toBeLessThan(0.001);
    // And back again to exactly where it was.
    expect(swapModel(swapped, "U1", "LM741").map((p) => p.at)).toEqual(mxr.parts.map((p) => p.at));
  });
});

it("gives half a TL072 the same sound as a TL071", () => {
  const mxr = preset("MXR Distortion+");
  const rms = (model: string) => play({ ...mxr, parts: swapModel(mxr, "U1", model) }).rms;
  expect(rms("TL072") / rms("TL071")).toBeCloseTo(1, 2);
});

it("says so when a dual op-amp is dropped into a single's holes", () => {
  const mxr = preset("MXR Distortion+");
  const found = problems({ ...mxr, parts: mxr.parts.map((p) => (p.id === "U1" ? { ...p, model: "TL072" } : p)) });
  expect(found).toContain("U1 has no power. The TL072 needs + on pin 8 and ground on pin 4.");
});

it("keeps the wiring when both halves of a dual are in use", () => {
  const screamer = preset("Ibanez Tube Screamer TS-808");
  const chip = screamer.parts.find((p) => p.kind === "U")!;
  const parts = swapModel(screamer, chip.id, "LM741");
  expect(parts.map((p) => p.at)).toEqual(screamer.parts.map((p) => p.at));
  expect(problems({ ...screamer, parts }).length).toBeGreaterThan(0);
});

it("keeps every transistor pin on its own connection whatever the leg order", () => {
  const muff = preset("Big Muff");
  const holes = (p: Part) => pinOrder(p).reduce<string[]>((all, pin, i) => { all[pin] = p.at[i]; return all; }, []);
  const before = muff.parts.find((p) => p.id === "Q1")!;
  ["BC549C", "2SC1815", "MPSA18"].forEach((model) => {
    const parts = swapModel(muff, "Q1", model);
    expect(holes(parts.find((p) => p.id === "Q1")!)).toEqual(holes(before));
    expect(play({ ...muff, parts }).rms).toBeGreaterThan(0.01);
  });
});

it("runs every diode, transistor and FET without the solver failing", () => {
  const net = (part: Part, up: boolean) => {
    const on = up ? 1 : 0;
    // One common-emitter stage, upside down for PNP and P-channel parts.
    const parts = [
      { id: "BAT1", kind: "BAT", value: 9, nets: up ? [1, 0] : [0, 1] },
      { id: "IN1", kind: "IN", value: 7e3, nets: [2, 0] },
      { id: "C1", kind: "C", value: 1e-7, nets: [2, 3] },
      { id: "R1", kind: "R", value: 470e3, nets: [part.kind === "J" ? 0 : 4, 3] },
      { id: "R2", kind: "R", value: part.kind === "J" ? 1e3 : 4.7e3, nets: [1, 4] },
      { id: "R3", kind: "R", value: 470, nets: [5, 0] },
      { id: "C2", kind: "C", value: 1e-7, nets: [4, 6] },
      { id: "OUT1", kind: "OUT", value: 1e6, nets: [6, 0] },
      { ...part, nets: part.kind === "D" ? (on ? [6, 0] : [0, 6]) : [4, 3, 5] },
      ...(part.kind === "D" ? [{ id: "Q1", kind: "Q", model: "2N3904", nets: [4, 3, 5] }] : []),
    ];
    return { nets: 7, strips: {}, parts: parts.map((p) => ({ at: [], ...p })) } as unknown as ReturnType<typeof buildNetlist>;
  };
  (["D", "Q", "J", "M"] as Kind[]).forEach((kind) =>
    MODELS[kind]!.forEach((model) => {
      const down = kind !== "D" && !!((BJTS[model] as { pnp?: true })?.pnp ?? JFETS[model]?.p);
      const sim = new Sim(net({ id: "X1", kind, model, at: [] }, !down), RATE);
      const out = sim.process(Float32Array.from({ length: 4800 }, (_, i) => 0.2 * Math.sin((2 * Math.PI * 220 * i) / RATE))).slice(2400);
      expect([model, sim.misses]).toEqual([model, 0]);
      expect([model, Math.max(...Array.from(out)) - Math.min(...Array.from(out)) > 0.05]).toEqual([model, true]);
    })
  );
});

it("spots the usual mistakes", () => {
  const face = preset("Fuzz Face");
  const altered = (id: string, patch: Partial<Part>) => problems({ ...face, parts: face.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const c1 = face.parts.find((p) => p.id === "C1")!;
  expect(altered("C1", { at: [...c1.at].reverse() }).join()).toMatch(/C1 is backwards/);
  expect(altered("R1", { at: ["t+4", "a60"] }).join()).toMatch(/One end of R1 isn't joined/);
  expect(altered("R1", { at: ["t+4", "t-4"], value: 100 }).join()).toMatch(/R1 is burning/);
  expect(altered("R1", { at: ["t+4", "t+9"] }).join()).toMatch(/both ends joined/);
  expect(altered("R1", { at: ["t+4", "t-4"], value: 1 }).join()).toMatch(/almost shorted/);
  expect(problems({ ...face, parts: face.parts.filter((p) => p.id !== "OUT1") })).toContain("There's no output jack.");
});

it("says why an empty board is silent, and plays the guitar dry through a wire", () => {
  expect(problems(BLANK)).toContain("Nothing connects the guitar to the output.");
  expect(play(BLANK).rms).toBeLessThan(1e-6);
  const wired: Circuit = { ...BLANK, parts: [...BLANK.parts, { id: "W1", kind: "WIRE", at: ["b5", "b55"] }] };
  expect(problems(wired)).toEqual([]);
  expect(play(wired).rms).toBeCloseTo(0.1 / Math.SQRT2, 2);
});
