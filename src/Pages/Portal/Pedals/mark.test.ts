import { BOARDS } from "./boards";
import { mark } from "./mark";
import { buildNetlist } from "./netlist";
import type { Part } from "./parts";
import { PRESETS } from "./presets";

const marks = (parts: Part[], ...of: Parameters<typeof mark>[1][number]["of"][]) => mark(buildNetlist({ name: "", parts }), of.map((o) => ({ text: "", of: o })));

it("sees nothing moving on a board where nothing does", () => {
  const [moves, pulses, bends, opens, left, rate] = marks(BOARDS.lowpass, { moves: 500 }, { pulses: 500 }, { bends: 500 }, { opens: 500 }, { left: 500 }, { rate: ["U1", 6] });
  expect(moves).toBeLessThan(0.1);
  expect(pulses).toBe(0);
  expect(bends).toBeLessThan(1);
  expect(Math.abs(opens!)).toBeLessThan(0.5);
  expect(left).toBeGreaterThan(0.99);
  expect(rate).toBe(0);
});

it("agrees with the formulas on speed, timing and angle", () => {
  expect(marks(BOARDS.triangle, { rate: ["U1", 6] })[0]).toBeCloseTo(2.95, 0);
  expect(marks(BOARDS.delay, { delay: 500 })[0]).toBeCloseTo(2250 * 22e3 * 100e-12, 3);
  expect(Math.abs(marks(BOARDS.allpass, { phase: 723 })[0]! - 90)).toBeLessThan(3);
});

it("can't follow a pin that isn't there", () => {
  expect(marks(BOARDS.lowpass, { rate: ["U9", 6] }, { lifts: ["U9", 6] })).toEqual([null, null]);
});

it("tells a compressor from a booster, and a quick one from a slow one", () => {
  const squeezer = PRESETS.find((p) => p.name === "Orange Squeezer")!.parts;
  const [none, instant] = marks(BOARDS.follower, { squeezed: 220 }, { recovers: 220 });
  expect(Math.abs(none!)).toBeLessThan(0.5);
  expect(instant).toBeLessThan(0.03);
  const [squeezed, quick] = marks(squeezer, { squeezed: 220 }, { recovers: 220 });
  expect(squeezed).toBeGreaterThan(12);
  const [slow] = marks(squeezer.map((p) => (p.id === "C5" ? { ...p, value: 22e-6 } : p)), { recovers: 220 });
  expect(slow! / quick!).toBeGreaterThan(3);
});
