import { addBlock, BLOCKS } from "./blocks";
import { buildNetlist, plusRails, stripOf } from "./netlist";
import { Circuit, KINDS, Part, isJack } from "./parts";
import { BLANK, PRESETS } from "./presets";
import { tangle, tidy } from "./tidy";

const preset = (name: string) => PRESETS.find((p) => p.name === name)!;
const wires = (parts: Part[]) => parts.filter((p) => p.kind === "WIRE").length;
const nets = (circuit: Circuit) => buildNetlist(circuit).parts.map((p) => [p.id, p.nets]);

/** A pedal with every resistor's lead moved off to a strip of its own and wired back. */
const messy = (circuit: Circuit): Circuit => {
  const parts = [...circuit.parts];
  const empty = Array.from({ length: 63 }, (_, i) => 63 - i).filter((col) => !circuit.parts.some((p) => p.at.some((h) => stripOf(h) === `t${col}`)));
  circuit.parts.filter((p) => p.kind === "R").slice(0, 6).forEach((p, i) => {
    const col = empty[i];
    parts[parts.findIndex((o) => o.id === p.id)] = { ...p, at: [`a${col}`, p.at[1]] };
    parts.push({ id: `W${900 + i}`, kind: "WIRE", at: [`c${col}`, p.at[0]] });
  });
  return { ...circuit, parts };
};

it.each(["Fuzz Face", "Ibanez Tube Screamer TS-808", "ProCo RAT", "Parallel Mixer"])("untangles a messy %s without changing the circuit", (name) => {
  const circuit = messy(preset(name));
  const laid = [1, 2, 3].map((seed) => tidy(circuit, 500, seed)).find(Boolean)!;
  expect(wires(laid)).toBeLessThan(wires(circuit.parts));
  expect(tangle(laid)).toBeLessThan(tangle(circuit.parts));
  expect(nets({ ...circuit, parts: laid })).toEqual(nets(circuit));
  // Everything but where it sits is as it was.
  const bare = (parts: Part[]) => parts.filter((p) => p.kind !== "WIRE").map(({ at, ...rest }) => rest);
  expect(bare(laid)).toEqual(bare(circuit.parts));
  // Fixed legs stay in neighbouring holes of one row.
  laid.filter((p) => KINDS[p.kind].shape === "row").forEach((p) => {
    const cols = p.at.map((h) => Number(h.slice(1)));
    expect(new Set(p.at.map((h) => h[0])).size).toBe(1);
    expect(cols.map((c) => Math.abs(c - cols[0]))).toEqual(cols.map((_, i) => i));
  });
});

it("drops wires that do nothing and keeps loose ends loose", () => {
  const circuit = preset("Fuzz Face");
  const parts: Part[] = [...circuit.parts, { id: "W800", kind: "WIRE", at: ["a60", "a61"] }, { id: "W801", kind: "WIRE", at: ["c60", "c61"] }, { id: "R90", kind: "R", value: 1e3, at: ["b62", "b63"] }];
  const laid = tidy({ ...circuit, parts }, 500)!;
  expect(wires(laid)).toBeLessThanOrEqual(wires(circuit.parts));
  expect(nets({ ...circuit, parts: laid })).toEqual(nets({ ...circuit, parts }));
});

it("copes with a filtered supply, and leaves the rails ready for more blocks", () => {
  const filtered = addBlock(preset("MXR Distortion+"), BLOCKS.find((b) => b.name === "Power filter")!, "end");
  const circuit = messy({ ...BLANK, parts: "parts" in filtered ? filtered.parts : [] });
  const laid = { ...circuit, parts: tidy(circuit, 700)! };
  expect(nets(laid)).toEqual(nets(circuit));
  const netlist = buildNetlist(laid);
  expect(netlist.strips["t+"]).toBe(plusRails(netlist)[1]);
  expect("parts" in addBlock(laid, BLOCKS.find((b) => b.name === "Volume knob")!, "end")).toBe(true);
});

it("has nothing to do on an empty board", () => {
  expect(tidy(BLANK, 50)).toBeNull();
  expect(BLANK.parts.every((p) => isJack(p.kind) || p.kind === "BAT")).toBe(true);
});
