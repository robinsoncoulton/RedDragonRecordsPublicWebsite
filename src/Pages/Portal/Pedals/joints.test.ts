import { BUILDS } from "./builds";
import { PRESETS } from "./presets";
import { isGiven, jointsMade, partsMade } from "./joints";
import { toBuild, withParts } from "./lesson";
import { LESSONS } from "./lessons";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";

const net = (parts: Part[]) => buildNetlist({ name: "", parts });

it.each(LESSONS.filter((l) => l.drawn).map((l) => [l.id, l] as const))("%s: counts every connection once it's built, and none too early", (_, lesson) => {
  const whole = withParts(lesson, lesson.answer);
  const done = jointsMade(net(whole), net(whole));
  expect(done.made.size).toBe(done.all);
  expect(jointsMade(net(whole), net(lesson.parts)).made.size).toBe(0);
  // Some builds have a battery on the board that nothing uses.
  const plus = net(whole).parts.find((p) => p.kind === "BAT")?.nets[0];
  const powered = net(whole).parts.some((p) => p.kind !== "BAT" && p.nets.includes(plus!));
  expect(Array.from(partsMade(net(whole), net(whole))).filter(([, all]) => all).map(([id]) => id).sort()).toEqual(whole.filter((p) => p.kind !== "WIRE" && (p.kind !== "BAT" || powered)).map((p) => p.id).sort());
  expect(partsMade(net(whole), net(lesson.parts)).size).toBe(0);
});

it("doesn't mind which way round a resistor goes, or which of two alike, but does for a diode", () => {
  const whole = withParts(BUILDS[5], BUILDS[5].answer);
  const target = net(whole);
  const { all } = jointsMade(target, target);
  const turned = (id: string) => net(whole.map((p) => (p.id === id ? { ...p, at: [...p.at].reverse() } : p)));
  const [r2, r3] = ["R2", "R3"].map((id) => whole.find((p) => p.id === id)!);
  const swapped = net(whole.map((p) => (p === r2 ? { ...r2, at: r3.at } : p === r3 ? { ...r3, at: r2.at } : p)));
  expect(jointsMade(target, turned("R7")).made.size).toBe(all);
  expect(jointsMade(target, swapped).made.size).toBe(all);
  expect(partsMade(target, turned("D1")).has("D1")).toBe(false);
  // Both its ends are wrong then: ground and the output.
  expect(jointsMade(target, turned("D1")).made.size).toBe(all - 2);
});

it("lights each part once one leg is right, and not while any is wrong", () => {
  const part = (id: string, kind: Part["kind"], value: number, at: string): Part => ({ id, kind, value, at: at.split(" ") });
  const given = [part("BAT1", "BAT", 9, "t+1 t-1"), part("IN1", "IN", 7e3, "a5 t-3"), part("OUT1", "OUT", 1e6, "a20 t-22")];
  // Guitar, 100 nF, 10 kΩ to the output, 47 kΩ from there to ground.
  const drawing = net([...given, part("C1", "C", 1e-7, "b5 b10"), part("R1", "R", 1e4, "c10 c20"), part("R2", "R", 4.7e4, "d20 t-20")]);
  const lit = (...parts: Part[]) => Array.from(partsMade(drawing, net([...given, ...parts])), ([id, all]) => (all ? id : `${id}…`)).sort();
  const c1 = part("C1", "C", 1e-7, "b5 b10");
  expect(lit(c1)).toEqual(["C1…", "IN1"]);
  // Not joined to anything, the wrong value, or in the wrong place.
  expect(lit(part("C1", "C", 1e-7, "b30 b35"))).toEqual([]);
  expect(lit(part("C1", "C", 2.2e-8, "b5 b10"))).toEqual([]);
  expect(lit(part("R1", "R", 1e4, "c5 c30"))).toEqual([]);
  // An ellipsis for those with a leg still to join.
  // Joined to the one before it, though nothing follows yet. Then its other leg goes wrong.
  expect(lit(c1, part("R1", "R", 1e4, "c10 c30"))).toEqual(["C1", "IN1", "R1…"]);
  expect(lit(c1, part("R1", "R", 1e4, "c10 t-12"))).toEqual(["C1", "IN1"]);
  // Shorted out: the guitar has the right thing on it, but the capacitor isn't doing anything.
  expect(lit(part("C1", "C", 1e-7, "b5 c5"))).toEqual(["IN1"]);
  // The right part under another name still counts as the drawn one.
  expect(lit(c1, part("R9", "R", 1e4, "c10 c20"))).toEqual(["C1", "IN1", "OUT1", "R1"]);
  expect(drawing.parts.filter(isGiven)).toHaveLength(3);
});

it("can be built from nothing, whatever the pedal", () => {
  PRESETS.forEach(({ name, parts }) => {
    const { given, kit } = toBuild(parts);
    const drawing = net(parts);
    const wires = parts.filter((p) => p.kind === "WIRE" && !given.includes(p));
    expect([name, given.length + kit.length + wires.length]).toEqual([name, parts.length]);
    const start = jointsMade(drawing, net(given));
    expect([name, start.made.size]).toEqual([name, 0]);
    const end = jointsMade(drawing, net([...given, ...kit, ...wires]));
    expect([name, end.made.size]).toEqual([name, end.all]);
    const made = partsMade(drawing, net([...given, ...kit, ...wires]));
    expect([name, kit.filter((p) => !made.get(p.id)).map((p) => p.id)]).toEqual([name, []]);
  });
});
