import type { Part } from "./parts";
import { addedPart } from "./steps";

const part = (id: string): Part => ({ id, kind: id[0] === "W" ? "WIRE" : "R", at: ["a1", "a5"] });

it("follows what's added, but not the wires that come with it or a new layout", () => {
  const before = ["R1", "W1"].map(part);
  const after = (...ids: string[]) => addedPart(before, ids.map(part))?.id;
  expect(after("R1", "W1", "R2", "W2")).toBe("R2");
  expect(after("R1", "W1", "W2")).toBe("W2");
  expect(after("R1", "W5")).toBeUndefined();
  expect(after("R1", "W5", "W6")).toBeUndefined();
  expect(after("R1")).toBeUndefined();
});
