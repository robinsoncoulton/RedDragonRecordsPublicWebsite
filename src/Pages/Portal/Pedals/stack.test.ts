import type { Part } from "./parts";
import { PRESETS } from "./presets";
import { body, covered, nudges } from "./stack";

const resistor = (id: string, at: string): Part => ({ id, kind: "R", value: 1e3, at: at.split(" ") });
const hidden = (parts: Part[], moved = nudges(parts)) => {
  const bodies = parts.filter((p) => p.id in moved).map((p) => body(p, moved[p.id]));
  return Math.max(0, ...bodies.flatMap((a, i) => bodies.slice(i + 1).map((b) => covered(a, b))));
};

it("moves only the part on top when two cross, and leaves neighbours alone", () => {
  const crossed = nudges([resistor("R1", "b5 b11"), resistor("R2", "a8 c8")]);
  expect(crossed.R1).toEqual({ along: 0, aside: 0 });
  expect(crossed.R2).not.toEqual({ along: 0, aside: 0 });
  expect(nudges([resistor("R1", "b5 b11"), resistor("R2", "d5 d11")]).R2).toEqual({ along: 0, aside: 0 });
});

it.each(PRESETS.map((p) => [p.name, p.parts] as const))("%s: no part's body hides another", (_, parts) => {
  expect(hidden(parts)).toBeLessThan(0.5);
});
