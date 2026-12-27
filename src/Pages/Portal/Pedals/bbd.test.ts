import { Buckets, PULSES, clockRate } from "./bbd";

it("delays by 512 clock pulses, whatever the clock's speed", () => {
  for (const pulses of [0.4, 1, 3.7]) {
    const line = new Buckets();
    line.fill(0);
    const steps = Math.round(PULSES / pulses);
    const out = Array.from({ length: steps * 2 }, (_, i) => line.step(i, pulses));
    expect(out[steps * 2 - 1]).toBeCloseTo(steps * 2 - 1 - PULSES / pulses, 1);
    expect(out[steps - 5]).toBe(0);
  }
});

it("raises the pitch while the clock speeds up", () => {
  const line = new Buckets();
  line.fill(0);
  let last = 0;
  // A ramp going in comes out steeper by the clock's speed now ÷ its speed when that bucket was filled.
  const rises = Array.from({ length: 4000 }, (_, i) => {
    const out = line.step(i, 1 + i / 4000);
    const rise = out - last;
    last = out;
    return rise;
  });
  expect(rises[3500]).toBeCloseTo(1.875 / 1.805, 2);
});

it("ticks at the speed its resistor and capacitor set", () => {
  const timing = { supply: 9, farads: 100e-12, amps: 4.5 / 100e3, bothWays: true, jump: 9, start: 0 };
  // The usual 1 ÷ 2.2RC for the oscillator, halved.
  expect(clockRate(timing) / (1 / (2.2 * 100e3 * 100e-12) / 2)).toBeCloseTo(1, 1);
  expect(clockRate({ ...timing, amps: 0 })).toBe(0);
  expect(clockRate({ ...timing, bothWays: false, start: 2 })).toBeGreaterThan(clockRate({ ...timing, bothWays: false }));
});
