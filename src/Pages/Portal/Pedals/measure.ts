// Bench tests on the finished pedal: plays it steady tones and measures what comes out, as an audio analyser does.

import { OVERSAMPLE, Oversampler } from "./engine";
import type { Netlist } from "./netlist";
import type { Kind } from "./parts";
import { Rig, planRig } from "./rig";

// shortcut: filters read up to 0.7 dB low above 10 kHz, from the size of the time step; raise this for closer.
/** Twice the rate it plays at, for the top octave's sake. */
const RATE = 96000;
/** Small enough that nothing clips, even in a big fuzz. */
export const QUIET = 1e-4;
const TOP = 20000;

export interface Tone {
  hz: number;
  volts: number;
}
export interface Point extends Tone {
  /** Output ÷ guitar volts, as a complex number. */
  re: number;
  im: number;
  /** How big the harmonics it adds are next to the note, 0–1. Null where the third, clipping's biggest, is too high to hear. */
  added: number | null;
  /** The same for the 2nd and 4th alone, which come from clipping the two halves of the wave differently. */
  even: number | null;
}

export const decibels = ({ re, im }: Pick<Point, "re" | "im">) => 20 * Math.log10(Math.max(1e-9, Math.hypot(re, im)));

/** 20 Hz to 20 kHz: closer together higher up, where they're quick to measure and flangers have their notches. */
export const FREQUENCIES = (() => {
  const all: number[] = [];
  for (let hz = 20; hz <= TOP * 1.001; hz *= Math.pow(2, hz < 99 ? 1 / 3 : hz < 500 ? 1 / 6 : 1 / 12)) all.push(hz);
  return all;
})();

/** Size and phase of one frequency in the last `n` samples, which hold `cycles` of it. */
function pick(samples: Float32Array, n: number, cycles: number): [number, number] {
  let [re, im] = [0, 0];
  const from = samples.length - n;
  for (let i = 0; i < n; i++) {
    // A Hann window ignores slow drift, such as a capacitor still charging.
    const w = 1 - Math.cos((2 * Math.PI * i) / n);
    const angle = (2 * Math.PI * cycles * i) / n;
    re += samples[from + i] * w * Math.cos(angle);
    im -= samples[from + i] * w * Math.sin(angle);
  }
  return [(2 * re) / n, (2 * im) / n];
}

export function measureTones(netlist: Netlist, tones: Tone[]): Point[] {
  const rig = new Rig(planRig(netlist, () => undefined), RATE);
  // The same filters with no pedal in between, to take out their own delay and losses.
  const straight = new Oversampler(OVERSAMPLE);
  rig.process(new Float32Array(RATE * 0.3));
  let phase = 0;
  return tones.map(({ hz: wanted, volts }) => {
    const cycles = Math.max(3, Math.ceil(wanted * 0.015));
    const n = Math.round((cycles * RATE) / wanted);
    const hz = (cycles * RATE) / n;
    const input = new Float32Array(n + Math.ceil(RATE * Math.max(2 / hz, 0.01)));
    for (let i = 0; i < input.length; i++) input[i] = volts * Math.sin((phase += (2 * Math.PI * hz) / RATE));
    const out = rig.process(input);
    const [a, b] = pick(out, n, cycles);
    const [c, d] = pick(straight.process(input, (x) => x), n, cycles);
    const size = c * c + d * d;
    const harmonics = [2, 3, 4, 5].filter((k) => k * hz <= TOP).map((k) => Math.hypot(...pick(out, n, cycles * k)));
    const note = Math.max(1e-12, Math.hypot(a, b));
    const heard = harmonics.length > 1;
    return { hz, volts, re: (a * c + b * d) / size, im: (b * c - a * d) / size, added: heard ? Math.hypot(...harmonics) / note : null, even: heard ? Math.hypot(harmonics[0], harmonics[2] ?? 0) / note : null };
  });
}

export interface Specs {
  /** Ohms at 1 kHz; null if it can't be told. */
  input: number | null;
  output: number | null;
  /** Guitar volts (peak) at which a 1 kHz note comes out with 1% of harmonics; null if it never does up to 3 V. */
  distorts: number | null;
}

/** What goes on a spec sheet, found by swapping what's plugged in at each end and seeing how the level changes. */
export function measureSpecs(netlist: Netlist): Specs {
  const jack = (kind: Kind) => netlist.parts.find((p) => p.kind === kind)!;
  const level = (kind?: Kind, ohms?: number) => {
    const parts = netlist.parts.map((p) => (kind && p === jack(kind) ? { ...p, value: ohms } : p));
    return measureTones({ ...netlist, parts }, [{ hz: 1000, volts: QUIET }, { hz: 1000, volts: QUIET }])[1];
  };
  /** (p + q·r) ÷ (r − s) for complex r = x ÷ y, as a size. */
  const solve = (x: Point, y: Point, p: number, q: number, k: number, s: number) => {
    const size = y.re * y.re + y.im * y.im;
    const [re, im] = [(x.re * y.re + x.im * y.im) / size, (x.im * y.re - x.re * y.im) / size];
    const ohms = Math.hypot(p + q * re, q * im) / Math.hypot(k * re - s, k * im);
    return Number.isFinite(ohms) ? ohms : null;
  };
  const plain = level();
  const [r1, r2] = [jack("IN").value!, jack("IN").value! + 1e5];
  const [l1, l2] = [jack("OUT").value!, 1e4];
  const silent = Math.hypot(plain.re, plain.im) < 1e-6;
  const levels = Array.from({ length: 22 }, (_, i) => ({ hz: 1000, volts: 2e-3 * Math.pow(2, i / 2) }));
  return {
    input: silent ? null : solve(plain, level("IN", r2), r2, -r1, 1, 1),
    output: silent ? null : solve(plain, level("OUT", l2), l1 * l2, -l1 * l2, l2, l1),
    distorts: silent ? null : measureTones(netlist, levels).find((p) => p.volts <= 3 && p.added! > 0.01)?.volts ?? null,
  };
}

/** The lowest and highest frequencies within 3 dB of the loudest, and that one. */
export function band(points: Point[]): { peak: Point; low: number; high: number } {
  const peak = points.reduce((best, p) => (decibels(p) > decibels(best) ? p : best));
  const near = points.filter((p) => decibels(p) >= decibels(peak) - 3);
  return { peak, low: near[0].hz, high: near[near.length - 1].hz };
}
