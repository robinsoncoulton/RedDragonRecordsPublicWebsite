import { assigned, endsAt, fits, movedTogether, partsIn, picksOf, sameWires, toggled } from "./group";
import { layoutOf, drawSchematic, moved } from "./layout";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";
import { PRESETS } from "./presets";

const PARTS = [
  { id: "R1", kind: "R", value: 1e3, at: ["a5", "a9"] },
  { id: "C1", kind: "C", value: 1e-7, at: ["b9", "b12"] },
  { id: "W1", kind: "WIRE", at: ["c5", "t+5"] },
  { id: "W2", kind: "WIRE", at: ["c12", "c30"] },
  { id: "R2", kind: "R", value: 1e3, at: ["a30", "a34"] },
  { id: "U1", kind: "U", model: "TL072", at: ["f40", "f41", "f42", "f43", "e43", "e42", "e41", "e40"] },
] as Part[];
const at = (parts: Part[] | null, id: string) => parts?.find((p) => p.id === id)!.at.join(" ");

it("selects wires by their ends", () => {
  expect(picksOf(["R1", "W1", "W2:0", "R99"], PARTS)).toEqual(["R1", "W1:0", "W1:1", "W2:0"]);
  expect(partsIn(["R1", "W1:0", "W1:1"])).toEqual(["R1", "W1"]);
  expect(endsAt(["R1", "C1"], PARTS)).toEqual(["W1:0", "W2:0"]);
});

it("adds with shift, and takes away what's there already", () => {
  expect(toggled(["R1"], ["R1", "C1"])).toEqual(["R1", "C1"]);
  expect(toggled(["R1", "C1", "W1:0"], ["C1"])).toEqual(["R1", "W1:0"]);
  expect(toggled(["R1", "W1:0"], ["R1"], ["W1:0"])).toEqual([]);
});

it("keeps control groups", () => {
  const groups = { 1: ["R1", "C1"], 2: ["R2"] };
  expect(assigned(groups, "1", ["R2"], "set")).toEqual({ 1: ["R2"], 2: ["R2"] });
  expect(assigned(groups, "2", ["R1"], "add")).toEqual({ 1: ["R1", "C1"], 2: ["R2", "R1"] });
  expect(assigned(groups, "2", ["R1"], "steal")).toEqual({ 1: ["C1"], 2: ["R2", "R1"] });
  expect(assigned({}, "3", ["R1"], "steal")).toEqual({ 3: ["R1"] });
  expect(sameWires(["R1", "W1:0", "W2:0"], PARTS, PARTS.map((p) => (p.id === "W2" ? { ...p, at: ["d1", "d2"] } : { ...p, at: [...p.at] })))).toEqual(["R1", "W1:0"]);
});

it("moves a block, stretching wires with one end in it", () => {
  const next = movedTogether(PARTS, ["R1", "C1", "W1:0", "W1:1", "W2:0"], "a5", "b7", 63);
  expect([at(next, "R1"), at(next, "C1"), at(next, "W1"), at(next, "W2"), at(next, "R2")]).toEqual(["b7 b11", "c11 c14", "d7 t+7", "d14 c30", "a30 a34"]);
  expect(next![4]).toBe(PARTS[4]);
  expect(fits(PARTS, next!)).toBe(true);
  // On top of R2.
  expect(fits(PARTS, movedTogether(PARTS, ["R1"], "a5", "a30", 63)!)).toBe(false);
  expect(movedTogether(PARTS, ["R1", "C1"], "a5", "a1", 63)).not.toBeNull();
  expect(movedTogether(PARTS, ["R1", "C1"], "a9", "a1", 63)).toBeNull();
});

it("takes one end of a wire on or off a rail", () => {
  expect(at(movedTogether(PARTS, ["W1:1"], "t+5", "d20", 63), "W1")).toBe("c5 d20");
  expect(at(movedTogether(PARTS, ["W1:0"], "c5", "b-9", 63), "W1")).toBe("b-9 t+5");
});

it("only goes along the board where going across would change the circuit", () => {
  // A chip has to straddle the gap.
  expect(at(movedTogether(PARTS, ["U1"], "f40", "g45", 63), "U1")).toBe("f45 f46 f47 f48 e48 e47 e46 e45");
  // One row down would leave R1 in the top half and put C1 in the bottom.
  const low = PARTS.map((p) => (p.id === "R1" ? { ...p, at: ["d5", "d9"] } : p.id === "C1" ? { ...p, at: ["e9", "e12"] } : p));
  expect(at(movedTogether(low, ["R1", "C1"], "d5", "e6", 63), "C1")).toBe("e10 e13");
  // All of it can cross.
  expect(at(movedTogether(PARTS, ["R1", "C1"], "a5", "f5", 63), "C1")).toBe("g9 g12");
});

it("moves a block of the schematic with the lines inside it, and leaves the ones it shares", () => {
  const netlist = buildNetlist(PRESETS.find((p) => p.name === "Fuzz Face")!);
  const layout = layoutOf(netlist, drawSchematic(netlist));
  const ids = netlist.parts.filter((p) => p.kind !== "BAT").map((p) => p.id).slice(0, 5);
  const next = moved(layout, netlist, { part: ids[0], with: ids }, 3, -2);
  netlist.parts.forEach((p) => {
    const mine = ids.includes(p.id);
    expect(next[p.id]!.at).toEqual(mine ? layout[p.id]!.at.map(([x, y]) => [Math.round(x + 3), Math.round(y - 2)]) : layout[p.id]!.at);
    p.nets.forEach((n, i) => {
      const x = layout[p.id]!.lines[i];
      const inside = netlist.parts.every((o) => !o.nets.includes(n) || ids.includes(o.id));
      expect(next[p.id]!.lines[i]).toBe(x !== null && inside ? Math.round(x + 3) : x);
    });
  });
});
