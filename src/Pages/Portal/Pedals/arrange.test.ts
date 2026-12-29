import { arrange, astray, twins } from "./arrange";
import { BLOCKS, addBlock } from "./blocks";
import { Step, planSteps } from "./edits";
import { drawSchematic } from "./layout";
import { COLUMNS, buildNetlist, parseHole } from "./netlist";
import type { Part } from "./parts";
import { BLANK, PRESETS } from "./presets";

const step = (s: Partial<Step>): Step => ({ do: "change", part: "", kind: null, value: null, model: null, knob: null, name: null, joins: null, code: null, why: "", ...s });
const preset = (name: string) => PRESETS.find((p) => p.name === name)!;
const nets = (parts: Part[]) => buildNetlist({ name: "", parts }).parts.map((p) => [p.id, p.nets]);
const cols = (parts: Part[], ids: string[]) => parts.filter((p) => ids.includes(p.id)).flatMap((p) => p.at.map((h) => parseHole(h)!.col));

const LOOPS = [
  ["R9", "C5", "R10", "R13", "R14", "SW1", "VR2", "R18"],
  ["R11", "C6", "R12", "R15", "R16", "SW2", "VR3", "R19"],
];

it("gives a mixer's loops the same layout, one under the other", () => {
  const { parts } = preset("Parallel Mixer");
  const laid = arrange(parts, 1500);
  const [one, two] = LOOPS.map((ids) => buildNetlist({ name: "", parts }).parts.filter((p) => ids.includes(p.id)));
  const same = twins(one, two, (n) => n === 0)!;
  const by = COLUMNS;
  const at = (id: string) => laid.find((p) => p.id === id)!.at;
  LOOPS[0].forEach((id) => {
    const { id: twin, flipped } = same.get(id)!;
    const moved = at(id).map((h) => h.replace(/\d+$/, (n) => `${Number(n) + by}`));
    expect(at(twin)).toEqual(flipped ? moved.reverse() : moved);
  });
  expect(Math.max(...cols(laid, LOOPS[0]))).toBeLessThan(Math.min(...cols(laid, LOOPS[1])));
  // Everything that uses the bias voltage gets it from the bottom + rail.
  const { strips, parts: joined } = buildNetlist({ name: "", parts: laid });
  expect(strips["b+"]).toBe(joined.find((p) => p.id === "R3")!.nets.find((n) => joined.find((p) => p.id === "R4")!.nets.includes(n)));
});

it("runs the signal from left to right, like the schematic", () => {
  const laid = arrange(preset("Big Muff").parts, 1500);
  const middle = (id: string) => cols(laid, [id]).reduce((a, b) => a + b, 0) / 3;
  const { symbols } = drawSchematic(buildNetlist(preset("Big Muff")));
  const inOrder = symbols.filter((s) => s.shape === "transistor").sort((a, b) => a.x - b.x).map((s) => middle(s.part.id));
  expect(inOrder).toHaveLength(4);
  expect([...inOrder].sort((a, b) => a - b)).toEqual(inOrder);
});

it.each(["Big Muff", "ProCo RAT", "Parallel Mixer"])("keeps %s's parts the way round the schematic has them", (name) => {
  const { across, down } = astray(arrange(preset(name).parts, 1000));
  expect(across).toBeLessThan(0.1);
  // By chance it would be a half.
  expect(down).toBeLessThan(0.25);
});

it.each(PRESETS.filter((p) => p.parts.some((o) => o.kind === "BAT")).map((p) => p.name))("lays out %s without changing it", (name) => {
  const circuit = preset(name);
  const laid = arrange(circuit.parts, 60);
  expect(nets(laid)).toEqual(nets(circuit.parts));
  const holes = laid.flatMap((p) => p.at);
  expect(new Set(holes).size).toBe(holes.length);
  // Everything but where it sits is as it was.
  const bare = (parts: Part[]) => parts.filter((p) => p.kind !== "WIRE").map(({ at, ...rest }) => rest);
  expect(bare(laid)).toEqual(bare(circuit.parts));
});

it("drops wires that do nothing, and keeps loose ends loose", () => {
  const circuit = preset("Fuzz Face");
  const parts: Part[] = [...circuit.parts, { id: "W800", kind: "WIRE", at: ["a60", "a61"] }, { id: "W801", kind: "WIRE", at: ["c60", "c61"] }, { id: "R90", kind: "R", value: 1e3, at: ["b62", "b63"] }];
  expect(nets(arrange(parts, 300))).toEqual(nets(parts));
  expect(() => arrange(BLANK.parts, 50)).toThrow("nothing on the board");
});

it("leaves room for more blocks, even with the bias voltage on a rail", () => {
  const laid = { name: "", parts: arrange(preset("Parallel Mixer").parts, 300) };
  BLOCKS.filter((b) => b.ends.length === 2).forEach((block) => {
    const result = addBlock(laid, block, "end");
    const { parts } = buildNetlist({ name: "", parts: "parts" in result ? result.parts : [] });
    const plus = parts.find((p) => p.kind === "BAT")!.nets[0];
    // Pin 7 is a TL071's + supply.
    expect(parts.filter((p) => p.model === "TL071").every((p) => p.nets[6] === plus)).toBe(true);
    expect(parts.length).toBeGreaterThan(laid.parts.filter((p) => p.kind !== "WIRE").length);
  });
});

it("tells different circuits apart", () => {
  const { parts } = buildNetlist(preset("Parallel Mixer"));
  const of = (ids: string[]) => parts.filter((p) => ids.includes(p.id));
  expect(twins(of(LOOPS[0]), of(["R1", "C1", "R2"]), (n) => n === 0)).toBeNull();
  expect(twins(of(["C3", "R5", "R6"]), of(["C4", "R7", "R8"]), (n) => n === 0)?.get("R5")).toEqual({ id: "R7", flipped: false });
  expect(twins(of(["C3", "R5", "R6"]), of(["C4", "R7", "R20"]), (n) => n === 0)).toBeNull();
});

it("adds a loop's jacks, lays the board out, and carries on", () => {
  const mixer = preset("Parallel Mixer");
  const net = (id: string, pin = 0) => `n${buildNetlist(mixer).parts.find((p) => p.id === id)!.nets[pin]}`;
  const { boards, problem } = planSteps(mixer, [
    step({ do: "add", part: "SEND3", kind: "SEND", joins: [net("SEND1"), "gnd"] }),
    step({ do: "add", part: "RET3", kind: "RET", joins: ["x1", "gnd"] }),
    step({ do: "arrange", part: "board" }),
    step({ do: "add", part: "R30", kind: "R", value: "1M", joins: ["x1", "gnd"] }),
    step({ do: "remove", part: "SEND2" }),
  ], 500);
  expect(problem).toBeUndefined();
  const { parts } = buildNetlist({ name: "", parts: boards[5] });
  const netsOf = (id: string) => parts.find((p) => p.id === id)?.nets;
  expect(netsOf("SEND3")).toEqual(netsOf("SEND1"));
  expect(netsOf("R30")).toEqual(netsOf("RET3"));
  expect(netsOf("SEND2")).toBeUndefined();
  expect(planSteps(mixer, [step({ do: "remove", part: "OUT1" })]).problem).toContain("can't remove");
});
