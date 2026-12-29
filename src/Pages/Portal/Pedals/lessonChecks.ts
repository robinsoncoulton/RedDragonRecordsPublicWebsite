// The checks every lesson must pass. Split by level into several test files, because Jest runs files side by side.

import { checkCircuit } from "./check";
import { Sim } from "./engine";
import { Lesson, kitOf, withParts } from "./lesson";
import { LEVELS } from "./lessons";
import { mark, met, reading } from "./mark";
import { buildNetlist, isFree, parseHole } from "./netlist";
import { KINDS, Part, nearestStock } from "./parts";
import { SUMS, missing } from "./sums";

const passes = ({ goals }: Lesson, parts: Part[]) => {
  const marks = mark(buildNetlist({ name: "", parts }), goals);
  return goals.every((g, i) => met(g, marks[i]));
};
/** What it measured beside what was asked, so a failure explains itself. */
const report = ({ goals }: Lesson, parts: Part[]) => {
  const marks = mark(buildNetlist({ name: "", parts }), goals);
  return goals.filter((g, i) => !met(g, marks[i])).map((g) => `${g.text}: ${reading(g, marks[goals.indexOf(g)])}`);
};
const table = (list: Lesson[]) => list.map((l) => [l.id, l] as const);

export function checkLessons(from: number, to?: number) {
  const LESSONS = LEVELS.slice(from, to).flatMap((l) => l.lessons);
  const builds = LESSONS.filter((l) => !l.options);
  const questions = LESSONS.filter((l) => l.options);

  it.each(table(LESSONS))("%s: everything fits on the board", (_, lesson) => {
    [undefined, lesson.answer, ...(lesson.options ?? []).map((o) => o.put)].forEach((put) => {
      const circuit = { name: "", parts: withParts(lesson, put) };
      expect(new Set(circuit.parts.map((p) => p.id)).size).toBe(circuit.parts.length);
      circuit.parts.forEach((p) => {
        expect([p.id, p.at.length]).toEqual([p.id, KINDS[p.kind].pins.length]);
        expect([p.id, p.at.every(parseHole) && isFree(circuit, p.at, p.id)]).toEqual([p.id, true]);
      });
    });
  });

  it.each(table(builds))("%s: the answer passes, and the board you start with doesn't", (_, lesson) => {
    const parts = withParts(lesson, lesson.answer);
    expect(report(lesson, parts)).toEqual([]);
    expect(passes(lesson, lesson.parts)).toBe(false);
    const netlist = buildNetlist({ name: "", parts });
    const sim = new Sim(netlist, 48000);
    expect(checkCircuit(netlist, { ...sim.resting(), drops: sim.drops })).toEqual([]);
  });

  it.each(table(LESSONS))("%s: shows its formulas, and every one has an answer", (_, { sums }) => {
    expect(sums.length).toBeGreaterThan(0);
    sums.forEach((worked) => {
      const { vars, forms } = SUMS[worked.sum];
      expect(Object.keys(worked.with).filter((name) => !(name in vars))).toEqual([]);
      expect(Object.keys(vars)).toHaveLength(Object.keys(worked.with).length + 1);
      const value = forms[missing(worked)][1](worked.with);
      expect(value > 0 && Number.isFinite(value)).toBe(true);
    });
  });

  it.each(table(LESSONS))("%s: its formulas point at parts it has, with the values they say", (_, lesson) => {
    const circuits = [undefined, lesson.answer, ...(lesson.options ?? []).map((o) => o.put)].map((put) => withParts(lesson, put));
    lesson.sums.forEach((worked) => {
      Object.entries(worked.parts!).forEach(([name, ids]) => {
        const { unit } = SUMS[worked.sum].vars[name];
        const found = ids.split(" ").map((id) => circuits.flat().filter((p) => p.id === id));
        expect([name, ids, found.every((same) => same.length > 0)]).toEqual([name, ids, true]);
        const kinds = found.map(([p]) => p.kind);
        if (unit === "F") expect([name, kinds.every((k) => k === "C")]).toEqual([name, true]);
        if (unit === "Ω") expect([name, kinds.includes("C") || kinds.includes("D")]).toEqual([name, false]);
        // A question has several values to try, and a value made of several resistors isn't any one's.
        const plain = !lesson.options && (unit === "F" || (unit === "Ω" && ids.split(" ").length === 1)) && name in worked.with;
        const wrong = plain ? found.filter((same) => same[0].value !== undefined && !same.some((p) => p.value === worked.with[name])) : [];
        expect([name, wrong.map((same) => same[0].id)]).toEqual([name, []]);
      });
    });
    // What's left to find is what the last formula works out.
    const last = lesson.sums[lesson.sums.length - 1];
    if (lesson.find) expect(last.parts![missing(last)].split(" ")).toEqual(expect.arrayContaining(Object.keys(lesson.find)));
  });

  const finds = builds.filter((l) => l.find);
  if (finds.length) it.each(table(finds))("%s: the value to find starts wrong, and the calculator's answer passes", (_, lesson) => {
    const [id, ...others] = Object.keys(lesson.find!);
    expect(others).toEqual([]);
    const { kind } = lesson.answer!.find((p) => p.id === id)!;
    const wires = lesson.answer!.filter((p) => p.kind === "WIRE");
    expect(passes(lesson, withParts(lesson, [...kitOf(lesson), ...wires]))).toBe(false);
    // No other part in the kit looks the same, so you can tell which one to change.
    expect(kitOf(lesson).filter((p) => p.kind === kind && p.value === lesson.find![id])).toHaveLength(1);
    // The last formula is the one for the missing part.
    const worked = lesson.sums[lesson.sums.length - 1];
    const name = missing(worked);
    expect(SUMS[worked.sum].vars[name].unit).toBe(KINDS[kind].unit);
    const value = nearestStock(SUMS[worked.sum].forms[name][1](worked.with));
    expect(report(lesson, withParts(lesson, lesson.answer!.map((p) => (p.id === id ? { ...p, value } : p))))).toEqual([]);
  });

  it.each(table(questions))("%s: only the right option does what's asked", (_, lesson) => {
    const options = lesson.options!;
    expect(options.filter((o) => o.right)).toHaveLength(1);
    const right = options.find((o) => o.right)!;
    expect(report(lesson, withParts(lesson, right.put))).toEqual([]);
    // A question about what this circuit does has nothing to swap in, so it's already doing it.
    expect(passes(lesson, lesson.parts)).toBe(!right.put);
    expect(options.filter((o) => !o.right && o.put && passes(lesson, withParts(lesson, o.put))).map((o) => o.text)).toEqual([]);
  });
}
