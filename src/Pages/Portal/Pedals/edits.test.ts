import { arrange } from "./arrange";
import { checkCircuit } from "./check";
import { Step, modelNamed, namedIn, partsOf, planSteps, titleOf } from "./edits";
import { Sim } from "./engine";
import { MOST, buildNetlist, columnsOf, isFree } from "./netlist";
import type { Part } from "./parts";
import { PRESETS } from "./presets";

const step = (s: Partial<Step>): Step => ({ do: "change", part: "", kind: null, value: null, model: null, knob: null, name: null, joins: null, code: null, why: "", ...s });
const netOf = (parts: Part[], id: string) => buildNetlist({ name: "", parts }).parts.find((p) => p.id === id)!.nets;
/** Which pins share a connection, whatever the connections are numbered. */
const joined = (parts: Part[], without: string[] = []) => {
  const groups: Record<number, string[]> = {};
  buildNetlist({ name: "", parts }).parts.filter((p) => !without.includes(p.id)).forEach((p) => p.nets.forEach((n, i) => (groups[n] ??= []).push(`${p.id}.${i}`)));
  return Object.values(groups).map((g) => g.sort().join(" ")).sort();
};
const oneLeadPerHole = (parts: Part[]) => parts.every((p) => isFree({ name: "", parts }, p.at, p.id));

describe.each(PRESETS.filter((p) => p.parts.some((o) => o.kind === "BAT")).map((p) => p.name))("%s", (name) => {
  const circuit = PRESETS.find((p) => p.name === name)!;
  const { parts, nets } = buildNetlist(circuit);
  const names = Array.from({ length: nets }, (_, i) => (i ? `n${i}` : "gnd"));

  it("takes a resistor between any two places without disturbing the rest", () => {
    const [from, to] = [names[1], names[names.length - 1]];
    const all = names.slice(1, 9).map((n, i) => step({ do: "add", part: `R${900 + i}`, kind: "R", value: "1M", joins: [n, i % 2 ? "gnd" : n === to ? from : to] }));
    const { boards, problem } = planSteps(circuit, all);
    expect(problem).toBeUndefined();
    const last = boards[boards.length - 1];
    expect(oneLeadPerHole(last)).toBe(true);
    expect(joined(last, all.map((s) => s.part))).toEqual(joined(circuit.parts));
    all.forEach((s) => expect(netOf(last, s.part)).toEqual(s.joins!.map((j) => netOf(last, parts.find((p) => p.nets.includes(names.indexOf(j)))!.id)[parts.find((p) => p.nets.includes(names.indexOf(j)))!.nets.indexOf(names.indexOf(j))])));
  });

  it("puts a part back where it came from", () => {
    parts.filter((p) => ["R", "C", "Q", "D"].includes(p.kind)).slice(0, 6).forEach((p) => {
      const { boards, problem } = planSteps(circuit, [step({ do: "remove", part: p.id }), step({ do: "add", part: p.id, kind: p.kind, value: p.value ? "1k" : null, model: p.model ?? null, joins: p.nets.map((n) => names[n]) })]);
      expect(problem).toBeUndefined();
      expect(joined(boards[2])).toEqual(joined(circuit.parts));
    });
  });
});

it("builds a working stage from nothing but names", () => {
  const circuit = { name: "", parts: [{ id: "BAT1", kind: "BAT", value: 9, at: ["t+1", "t-1"] }, { id: "IN1", kind: "IN", value: 7e3, at: ["a3", "t-3"] }, { id: "OUT1", kind: "OUT", value: 1e6, at: ["a40", "t-40"] }] as Part[] };
  const { boards, problem } = planSteps(circuit, [
    step({ do: "add", part: "C1", kind: "C", value: "100n", joins: ["n2", "x1"] }),
    step({ do: "add", part: "R1", kind: "R", value: "1M", joins: ["n1", "x1"] }),
    step({ do: "add", part: "R2", kind: "R", value: "1M", joins: ["x1", "gnd"] }),
    step({ do: "add", part: "U1", kind: "U", model: "TL071", joins: ["open", "x2", "x1", "gnd", "open", "x2", "n1", "open"] }),
    step({ do: "add", part: "C2", kind: "C", value: "1u", joins: ["x2", "n3"] }),
  ]);
  expect(problem).toBeUndefined();
  const netlist = buildNetlist({ name: "", parts: boards[5] });
  const sim = new Sim(netlist, 48000);
  const rest = { ...sim.resting(), drops: sim.drops };
  expect(checkCircuit(netlist, rest)).toEqual([]);
  expect(rest.nets[netOf(boards[5], "U1")[5]].dc).toBeCloseTo(4.5, 1);
});

it("moves only the end that changes", () => {
  const rat = PRESETS.find((p) => p.name === "ProCo RAT")!;
  const { parts } = buildNetlist(rat);
  const r6 = parts.find((p) => p.id === "R6")!;
  const { boards } = planSteps(rat, [step({ do: "move", part: "R6", joins: [`n${r6.nets[0]}`, "gnd"] })]);
  const moved = boards[1].find((p) => p.id === "R6")!;
  expect(moved.at[0]).toBe(r6.at[0]);
  expect(netOf(boards[1], "R6")[1]).toBe(0);

  const out = parts.find((p) => p.kind === "OUT")!;
  const stage = planSteps(rat, [step({ do: "move", part: out.id, joins: ["x1", "gnd"] }), step({ do: "add", part: "C90", kind: "C", value: "1u", joins: [`n${out.nets[0]}`, "x1"] })]);
  expect(stage.problem).toBeUndefined();
  expect(netOf(stage.boards[2], "C90")[1]).toBe(netOf(stage.boards[2], out.id)[0]);
});

it("stops at a step that makes no sense, and says why", () => {
  const rat = PRESETS.find((p) => p.name === "ProCo RAT")!;
  const good = step({ part: "R7", value: "270" });
  for (const [bad, says] of [
    [{ part: "R99", value: "1k" }, "no R99"],
    [{ part: "R7", value: "lots" }, "isn't a value"],
    [{ part: "D1", model: "TL072" }, "no diode called “TL072”"],
    [{ part: "R7" }, "didn't say"],
    [{ do: "remove", part: "OUT1" }, "can't remove"],
    [{ do: "move", part: "BAT1", joins: ["gnd", "n1"] }, "can't move"],
    [{ do: "add", part: "X1", kind: "TUBE", joins: ["n1", "gnd"] }, "can't add"],
    [{ do: "add", part: "R90", kind: "R", value: "1k", joins: ["n1"] }, "2 pins"],
    [{ do: "wire", part: "wire", joins: ["n1", "n999"] }, "two different places"],
  ] as [Partial<Step>, string][]) {
    const { boards, problem } = planSteps(rat, [good, step(bad)]);
    expect(boards).toHaveLength(2);
    expect(problem).toContain(says);
  }
  expect(titleOf(good, planSteps(rat, [good]).boards, 0)).toBe("R7 to 270 Ω");
});

it("puts another board underneath when one is full, and takes it away when there's room", () => {
  const fuzz = PRESETS.find((p) => p.name === "Fuzz Face")!;
  const chips = Array.from({ length: 16 }, (_, i) => step({ do: "add", part: `U${i + 1}`, kind: "U", model: "TL071", joins: ["open", `x${i}`, "n2", "gnd", "open", `x${i}`, "n1", "open"] }));
  const { boards, problem } = planSteps(fuzz, chips);
  expect(problem).toBeUndefined();
  const [first, last] = [boards[0], boards[16]];
  expect([columnsOf(first), columnsOf(last)]).toEqual([63, 126]);
  expect(oneLeadPerHole(last)).toBe(true);
  expect(joined(last, chips.map((s) => s.part))).toEqual(joined(first));
  expect(new Set(chips.map((s) => netOf(last, s.part)[2])).size).toBe(1);
  expect(columnsOf(planSteps({ name: "", parts: last }, chips.map((s) => step({ do: "remove", part: s.part }))).boards[16].filter((p) => p.kind !== "WIRE" || first.some((o) => o.id === p.id)))).toBe(63);

  const laid = arrange(last, 1500);
  expect(joined(laid)).toEqual(joined(last));
  // Chips in every column of every board leave nowhere for another.
  const packed = Array.from({ length: Math.floor(MOST / 4) }, (_, i) => ({ id: `U${100 + i}`, kind: "U" as const, model: "TL071", at: [1, 2, 3, 4].map((c) => `f${i * 4 + c}`).concat([4, 3, 2, 1].map((c) => `e${i * 4 + c}`)) }));
  expect(planSteps({ ...fuzz, parts: [...fuzz.parts, ...packed] }, [chips[0]]).problem).toContain("no room");
  expect(columnsOf([{ at: [`a${MOST}`] }])).toBe(MOST);
});

it("knows parts by their short names", () => {
  const pots = { B: "B (linear)", b100k: "B (linear)", Linear: "B (linear)", A: "A (audio)", log: "A (audio)", "reverse log": "C (reverse audio)", C: "C (reverse audio)" };
  Object.entries(pots).forEach(([short, full]) => expect(modelNamed("POT", short)).toBe(full));
  expect(modelNamed("D", "1n34a")).toBe("1N34A (germanium)");
  expect(modelNamed("D", "red LED")).toBeUndefined();
  expect(modelNamed("POT", "")).toBeUndefined();

  // The tone control that got stuck: "B" for its knob, then the volume knob moved to follow it.
  const fuzz = PRESETS.find((p) => p.name === "Fuzz Face")!;
  const vr2 = buildNetlist(fuzz).parts.find((p) => p.id === "VR2")!;
  const { boards, problem } = planSteps(fuzz, [
    step({ do: "add", part: "R5", kind: "R", value: "22k", model: "metal film", joins: [`n${vr2.nets[2]}`, "x1"] }),
    step({ do: "add", part: "C5", kind: "C", value: "4.7n", joins: [`n${vr2.nets[2]}`, "x2"] }),
    step({ do: "add", part: "VR3", kind: "POT", value: "100k", model: "B", name: "Tone", joins: ["x1", "x3", "x2"] }),
    step({ do: "move", part: "VR2", joins: ["gnd", `n${vr2.nets[1]}`, "x3"] }),
  ]);
  expect(problem).toBeUndefined();
  expect(boards[4].find((p) => p.id === "VR3")).toMatchObject({ model: "B (linear)", value: 100e3, name: "Tone" });
  expect(netOf(boards[4], "VR2")[2]).toBe(netOf(boards[4], "VR3")[1]);
});

it("finds the parts a step or a line is about", () => {
  expect(namedIn("**Check R1:** it feeds U1 pin 2, not R10.", ["R1", "R10", "R2", "U1"])).toEqual(["R1", "R10", "U1"]);
  expect(namedIn("Look at R10", ["R1"])).toEqual([]);

  const rat = PRESETS.find((p) => p.name === "ProCo RAT")!;
  const { parts } = buildNetlist(rat);
  const ids = parts.map((p) => p.id);
  const r6 = parts.find((p) => p.id === "R6")!;
  const net = Math.max(...r6.nets);
  const there = parts.filter((p) => p.nets.includes(net)).map((p) => p.id);
  const all = [step({ part: "R7", value: "270" }), step({ do: "add", part: "C90", kind: "C", value: "1n", joins: [`n${net}`, "gnd"] }), step({ do: "wire", part: "wire", joins: [`n${net}`, "gnd"] }), step({ do: "remove", part: "R6" })];
  const { boards, problem } = planSteps(rat, all);
  expect(problem).toBeUndefined();
  expect(partsOf(all[0], boards, 0, ids)).toEqual(["R7"]);
  // Not on the board yet, so what it will join; then itself.
  expect(partsOf(all[1], boards, 1, ids)).toEqual(there);
  expect(partsOf(all[1], boards, 1, [...ids, "C90"])).toEqual(["C90"]);
  expect(partsOf(all[2], boards, 2, ids)).toEqual(there);
  expect(partsOf(all[3], boards, 3, ids)).toEqual(["R6"]);
  // One that can't be done has no board after it.
  expect(partsOf(step({ part: "R7" }), [rat.parts], 0, ids)).toEqual(["R7"]);
  expect(partsOf(step({ do: "arrange", part: "board" }), boards, 0, ids)).toEqual([]);
});
