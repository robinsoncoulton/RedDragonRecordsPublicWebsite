import { checkLessons } from "./lessonChecks";
import { LESSONS } from "./lessons";
import { mark } from "./mark";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";

checkLessons(0, 7);

it("gives every lesson its own name", () => {
  expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
});

it("can't mark a board without jacks, or a part that's gone", () => {
  const bias = LESSONS.find((l) => l.id === "bias")!;
  const marked = (parts: Part[]) => mark(buildNetlist({ name: "", parts }), bias.goals);
  expect(marked(bias.parts.filter((p) => p.kind !== "OUT"))).toEqual([null, null]);
  expect(marked(bias.parts.filter((p) => p.id !== "Q1"))[0]).toBeNull();
});
