import { SUMS, SumName, answer, asJavaScript, filled, missing, read, show } from "./sums";

const EXAMPLES: Record<SumName, Record<string, number>> = {
  divider: { top: 17e3, bottom: 15e3, left: 15 / 32 },
  bias: { supply: 9, top: 680e3, bottom: 100e3, join: 900 / 780 },
  cutoff: { R: 100e3, C: 3.3e-9, f: 482.3 },
  reactance: { f: 1000, C: 100e-9, R: 1591.5 },
  opamp: { feedback: 100e3, ground: 10e3, gain: 11 },
  transistor: { collector: 10e3, emitter: 1e3, gain: 10 },
  peak: { guitar: 0.3, gain: 5.7, peak: 1.71 },
  ohm: { volts: 4.5, ohms: 10e3, current: 0.45e-3 },
  decibels: { level: 20, times: 10 },
  pair: { one: 22e3, other: 47e3, together: 32156 },
  steep: { R: 10e3, first: 10e-9, second: 4.7e-9, f: 2321.5 },
  peaked: { C: 4.7e-9, feedback: 470e3, down: 1e3, f: 1562 },
  square: { R: 100e3, C: 1e-6, rate: 4.5455 },
  triangle: { R: 470e3, C: 220e-9, square: 100e3, ramp: 82e3, rate: 2.9485 },
  sine: { R: 100e3, C: 150e-9, rate: 4.329 },
  led: { volts: 9, R: 3.65e3, current: 2e-3 },
  ota: { current: 180e-6, load: 18e3, shrink: 48, gain: 1.2825 },
  clock: { R: 22e3, C: 100e-12, delay: 4.95e-3 },
  comb: { delay: 2.4e-3, f: 208.33 },
  steps: { volts: 2.5, number: 512 },
  memory: { bytes: 1500, rate: 6000, delay: 0.25 },
  fade: { R: 100e3, C: 4.7e-6, time: 0.47 },
  inverting: { feedback: 47e3, input: 10e3, gain: 4.7 },
};

it.each(Object.entries(EXAMPLES))("%s: works out each value from the others", (name, values) => {
  const sum = SUMS[name as SumName];
  expect(Object.keys(sum.forms).sort()).toEqual(Object.keys(sum.vars).sort());
  Object.keys(sum.vars).forEach((v) => {
    const { [v]: expected, ...others } = values;
    expect(sum.forms[v][1](others) / expected).toBeCloseTo(1, 3);
    // Every other value appears in the sum as a number.
    Object.keys(others).forEach((o) => expect(filled(sum, v, others)).toContain(show(others[o], sum.vars[o].unit)));
  });
});

it.each(Object.entries(EXAMPLES))("%s: the JavaScript gives the same answers", (name, values) => {
  const worked = { sum: name as SumName, with: {}, note: "" };
  Object.keys(values).forEach((v) => {
    const { [v]: expected, ...others } = values;
    // eslint-disable-next-line no-new-func
    expect(new Function(asJavaScript(worked, v, others).replace(/^(find\w+\(\{)$/m, "return $1"))() / expected).toBeCloseTo(1, 2);
  });
});

it("writes the JavaScript with the parts beside their numbers", () => {
  expect(asJavaScript({ sum: "cutoff", with: {}, note: "", parts: { R: "R4 R5", C: "C3" } }, "C", { R: 2200, f: 1500 })).toBe(`// Where a filter starts cutting
function findC({ R, f }) {
  return 1 / (2 * Math.PI * R * f);
}

findC({
  R: 2.2e3, // 2.2 kΩ: R4, R5
  f: 1.5e3, // 1.5 kHz
}); // 48.23e-9, which is 48.2 nF`);
});

it("reads and writes values the way the parts do", () => {
  expect([read("4k7", "Ω"), read("500 Hz", "Hz"), read("1k", "Hz"), read("-6 dB", "dB"), read("11 times", "×")]).toEqual([4700, 500, 1000, -6, 11]);
  expect([read("", "dB"), read("lots", "Ω"), read("0", "×")]).toEqual([null, null, null]);
  expect(filled(SUMS.cutoff, "f", { R: 100e3, C: 3.3e-9 })).toBe("1 ÷ (2π × 100 kΩ × 3.3 nF)");
  expect(answer(11, "×")).toBe("11 times (+20.8 dB)");
  expect(missing({ sum: "cutoff", with: { R: 1, f: 1 }, note: "" })).toBe("C");
});
