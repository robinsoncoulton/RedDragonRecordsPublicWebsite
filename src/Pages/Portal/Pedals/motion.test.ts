import { changesBetween, gapFor, moment, progressOf } from "./motion";
import type { Part } from "./parts";

const r = (id: string, at: string[], extra: Partial<Part> = {}): Part => ({ id, kind: "R", value: 1000, at, ...extra });
const where = (hole: string) => ({ x: Number(hole.slice(1)), y: 0 });

it("shows what goes, then what moves or changes, then what's new with its wires last", () => {
  const before = [r("R1", ["a1", "a5"]), r("R2", ["b1", "b5"]), r("R3", ["c1", "c5"]), r("R4", ["d1", "d5"])];
  const after = [r("W1", ["e1", "e5"], { kind: "WIRE" }), { ...before[0] }, r("R2", ["b1", "b9"]), r("R3", ["c1", "c5"], { value: 2000 }), r("R5", ["a7", "a9"])];
  expect(changesBetween(before, after).map((c) => `${c.how} ${(c.to ?? c.from)!.id}`)).toEqual(["out R4", "move R2", "swap R3", "in R5", "in W1"]);
});

it("starts as it was and ends as it is", () => {
  const [from, to] = [r("R1", ["a1", "a5"]), r("R1", ["a1", "a9"])];
  expect(moment({ how: "move", from, to }, 0, where).part.at.map((h) => (h[0] === "~" ? Number(h.slice(1).split(",")[0]) : h))).toEqual(["a1", 5]);
  expect(moment({ how: "move", from, to }, 0.5, where).part.at[1]).toBe("~7,-14");
  expect(moment({ how: "move", from, to }, 1, where).part).toBe(to);
  expect([0, 1].map((t) => moment({ how: "in", to }, t, where).opacity)).toEqual([0, 1]);
  expect([progressOf(1, 0), progressOf(0, 1e4)]).toEqual([0, 1]);
});

it("hurries a whole board along, but not a few changes", () => {
  expect(gapFor(3)).toBe(450);
  expect(gapFor(80)).toBe(100);
});
