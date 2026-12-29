// Marks a lesson by what the circuit does, not how it's built, so any design that works passes.

import { Sim } from "./engine";
import { QUIET, Tone, decibels, measureTones } from "./measure";
import type { Netlist } from "./netlist";
import { formatValue } from "./parts";

/** How hard a guitar is played, in volts (peak), as on the bench. */
export const PLAYED = 0.3;

type Reading =
  /** Decibels at one frequency; quiet enough not to clip unless `volts` is given. */
  | { gain: number; volts?: number }
  /** Decibels at the first frequency, compared with the second. */
  | { versus: [number, number] }
  /** Harmonics added to a note played at `PLAYED`, or at `volts`, 0–1: all of them, or only the even ones. */
  | { added: number; volts?: number }
  | { even: number; volts?: number }
  /** Volts on a part's pin with nothing playing. */
  | { dc: Pin }
  /** The same pin over time: how many times a second it goes up and down, and how far. */
  | { rate: Pin }
  | { swing: Pin }
  /** How much higher the pin rests, on average, while a note is played. */
  | { lifts: Pin }
  /** A steady note's loudness over time: decibels from quietest to loudest, and how often it comes and goes. */
  | { moves: number }
  | { pulses: number }
  /** Degrees its timing slides to and fro, which is heard as pitch bending. */
  | { bends: number }
  /** Degrees it comes out ahead or behind, up to 180, and seconds late. */
  | { phase: number }
  | { delay: number }
  /** Seconds until a short burst of this frequency comes back out, however it was kept. */
  | { arrives: number }
  /** Decibels this frequency gains or loses when a low note goes from soft to hard. */
  | { opens: number }
  /** Decibels less that a hard note of this frequency is boosted than a soft one, once it's been held a while. */
  | { squeezed: number }
  /** Seconds after a hard note stops until a soft one is within 6 dB of its full loudness. */
  | { recovers: number }
  /** How much of the note itself is left among what comes out, 0–1. */
  | { left: number };
type Pin = [part: string, pin: number];

export interface Goal {
  text: string;
  of: Reading;
  /** Turns every knob here first, 0–1, or only the ones named. */
  knobs?: number | Record<string, number>;
  min?: number;
  max?: number;
}

const RATE = 24000;
/** Long enough for an oscillator to get going and a bias to settle, and then to see a slow one go round. */
const [SETTLE, WATCH] = [1.5, 3];
/** Loud enough to measure, and too quiet to distort. */
const SOFT = 0.02;

/** Runs the circuit, which moves by itself, and gives `look`'s value at every moment after it has settled. */
function watch(netlist: Netlist, play: (seconds: number) => number, look: (sim: Sim) => number, seconds = WATCH): Float32Array {
  const sim = new Sim(netlist, RATE, undefined, 1);
  const seen = new Float32Array(RATE * seconds);
  for (let i = -RATE * SETTLE; i < seen.length; i++) {
    sim.step(play(i / RATE));
    if (i >= 0) seen[i] = look(sim);
  }
  return seen;
}
const mean = (seen: ArrayLike<number>) => Array.from(seen).reduce((sum, v) => sum + v, 0) / seen.length;
const range = (seen: ArrayLike<number>): [number, number] => Array.from(seen).reduce(([lo, hi], v) => [Math.min(lo, v), Math.max(hi, v)], [Infinity, -Infinity]);
const note = (hz: number, volts: number) => (t: number) => volts * Math.sin(2 * Math.PI * hz * t);
/** Size and angle of one frequency in part of a recording. */
function pick(seen: Float32Array, hz: number, from = 0, to = seen.length): [number, number] {
  let [a, b] = [0, 0];
  for (let i = from; i < to; i++) {
    a += seen[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
    b += seen[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
  }
  return [(2 * Math.hypot(a, b)) / (to - from), (Math.atan2(b, a) * 180) / Math.PI];
}
/** Times a second something goes up and down; 0 if it stays within `still`. */
function wobbles(seen: ArrayLike<number>, perSecond: number, still: number): number {
  const [lo, hi] = range(seen);
  if (hi - lo < still) return 0;
  let low = false;
  const starts: number[] = [];
  Array.from(seen).forEach((v, i) => {
    if (v < lo + (hi - lo) * 0.4) low = true;
    else if (low && v > lo + (hi - lo) * 0.6) {
      low = false;
      starts.push(i);
    }
  });
  return starts.length < 2 ? 0 : ((starts.length - 1) * perSecond) / (starts[starts.length - 1] - starts[0]);
}
/** A steady note's loudness, in decibels, and angle, a few dozen times a second. */
function follow(netlist: Netlist, hz: number): { perSecond: number; levels: number[]; angles: number[] } {
  const seen = watch(netlist, note(hz, SOFT), (sim) => sim.out);
  // Whole cycles, so the note itself doesn't look like movement.
  const block = Math.round((Math.ceil(hz / 60) * RATE) / hz);
  const levels: number[] = [];
  const angles: number[] = [];
  for (let at = 0; at + block <= seen.length; at += block) {
    const [size, angle] = pick(seen, hz, at, at + block);
    const last = angles[angles.length - 1] ?? angle;
    levels.push(20 * Math.log10(Math.max(1e-6, size / SOFT)));
    angles.push(angle - 360 * Math.round((angle - last) / 360));
  }
  return { perSecond: RATE / block, levels, angles };
}
const spread = (seen: ArrayLike<number>) => {
  const [lo, hi] = range(seen);
  return hi - lo;
};

export function mark(netlist: Netlist, goals: Goal[]): (number | null)[] {
  const jacks = ["IN", "OUT"].every((kind) => netlist.parts.some((p) => p.kind === kind));
  const known: Record<string, unknown> = {};
  /** Several goals often need the same slow run. */
  const once = <T>(key: unknown[], work: () => T): T => (known[JSON.stringify(key)] ??= work()) as T;
  return goals.map(({ of, knobs }) => {
    if (!jacks) return null;
    const pinned = ([part, pin]: Pin) => netlist.parts.find((p) => p.id === part)?.nets[pin];
    const turned = {
      ...netlist,
      parts: netlist.parts.map((p) => {
        const pos = typeof knobs === "object" ? knobs[p.id] : knobs;
        return p.kind === "POT" && pos !== undefined ? { ...p, pos } : p;
      }),
    };
    if ("dc" in of) {
      const net = pinned(of.dc);
      return net === undefined ? null : new Sim(turned, 48000).resting().nets[net].dc;
    }
    if ("rate" in of || "swing" in of) {
      const net = pinned("rate" in of ? of.rate : of.swing);
      if (net === undefined) return null;
      const seen = once(["pin", net, knobs], () => watch(turned, () => 0, (sim) => sim.volts(net)));
      return "rate" in of ? wobbles(seen, RATE, 0.1) : spread(seen);
    }
    if ("lifts" in of) {
      const net = pinned(of.lifts);
      const rest = (volts: number) => mean(watch(turned, note(220, volts), (sim) => sim.volts(net!), 0.5));
      return net === undefined ? null : rest(PLAYED) - rest(0);
    }
    if ("moves" in of || "pulses" in of || "bends" in of) {
      const hz = "moves" in of ? of.moves : "pulses" in of ? of.pulses : of.bends;
      const { perSecond, levels, angles } = once(["note", hz, knobs], () => follow(turned, hz));
      return "moves" in of ? spread(levels) : "pulses" in of ? wobbles(levels, perSecond, 1) : spread(angles);
    }
    if ("opens" in of) {
      const through = (volts: number) => pick(watch(turned, (t) => note(110, volts)(t) + note(of.opens, 3e-3)(t), (sim) => sim.out, 1), of.opens)[0];
      return 20 * Math.log10(Math.max(1e-9, through(PLAYED)) / Math.max(1e-9, through(0.01)));
    }
    if ("squeezed" in of) {
      const boost = (volts: number) => pick(watch(turned, note(of.squeezed, volts), (sim) => sim.out, 0.5), of.squeezed)[0] / volts;
      return 20 * Math.log10(Math.max(1e-9, boost(5e-3)) / Math.max(1e-9, boost(PLAYED)));
    }
    if ("recovers" in of) {
      // Hard until the watching starts, then soft.
      const seen = watch(turned, (t) => note(of.recovers, t < 0 ? PLAYED : 5e-3)(t), (sim) => sim.out);
      const block = Math.round((Math.ceil(of.recovers / 60) * RATE) / of.recovers);
      const sizes = Array.from({ length: Math.floor(seen.length / block) }, (_, i) => pick(seen, of.recovers, i * block, (i + 1) * block)[0]);
      // The end of the hard note can look loud at first, so count from the last quiet moment.
      const quiet = sizes.map((size) => size < sizes[sizes.length - 1] / 2).lastIndexOf(true);
      return ((quiet + 1) * block) / RATE;
    }
    if ("arrives" in of) {
      const seen = watch(turned, (t) => (t >= 0 && t < 0.03 ? note(of.arrives, PLAYED)(t) : 0), (sim) => sim.out, 1);
      const block = Math.round((Math.ceil(of.arrives / 200) * RATE) / of.arrives);
      const sizes = Array.from({ length: Math.floor(seen.length / block) }, (_, i) => pick(seen, of.arrives, i * block, (i + 1) * block)[0]);
      const loudest = Math.max(...sizes);
      return loudest < 1e-3 ? null : (sizes.findIndex((size) => size > loudest / 2) * block) / RATE;
    }
    if ("left" in of) {
      const seen = watch(turned, note(of.left, SOFT), (sim) => sim.out, 1);
      const middle = mean(seen);
      const whole = Math.sqrt(mean(seen.map((v) => (v - middle) ** 2)));
      return whole < 1e-5 ? null : pick(seen, of.left)[0] / Math.SQRT2 / whole;
    }
    const play = (...tones: Tone[]) => measureTones(turned, tones);
    if ("phase" in of || "delay" in of) {
      const hz = "phase" in of ? of.phase : of.delay;
      // Two close notes: how much further round the higher one gets is how long it was held up.
      const [a, b] = play({ hz, volts: QUIET }, { hz: hz + 20, volts: QUIET });
      const angle = (p: typeof a) => Math.atan2(p.im, p.re) / (2 * Math.PI);
      if (decibels(a) < -50) return null;
      if ("phase" in of) return Math.abs(angle(a)) * 360;
      const turn = angle(a) - angle(b);
      return (turn - Math.floor(turn)) / (b.hz - a.hz);
    }
    if ("added" in of) return play({ hz: of.added, volts: of.volts ?? PLAYED })[0].added;
    if ("even" in of) return play({ hz: of.even, volts: of.volts ?? PLAYED })[0].even;
    if ("gain" in of) return decibels(play({ hz: of.gain, volts: of.volts ?? QUIET })[0]);
    const [a, b] = play(...of.versus.map((hz) => ({ hz, volts: QUIET }))).map(decibels);
    return a - b;
  });
}

export const met = ({ min = -Infinity, max = Infinity }: Goal, value: number | null) => value !== null && value >= min && value <= max;

export function reading({ of }: Goal, value: number | null): string {
  if (value === null) return "can't measure";
  if ("dc" in of || "swing" in of || "lifts" in of) return formatValue(value, "V");
  if ("rate" in of || "pulses" in of) return value === 0 ? "still" : `${Number(value.toPrecision(value < 10 ? 2 : 3))} a second`;
  if ("moves" in of) return `${value.toFixed(1)} dB up and down`;
  if ("bends" in of || "phase" in of) return `${Math.round(value)}°`;
  if ("delay" in of || "arrives" in of || "recovers" in of) return formatValue(value, "s");
  if ("added" in of || "even" in of || "left" in of) return `${(value * 100).toFixed(value < 0.1 ? 1 : 0)}%`;
  return value < -80 ? "silent" : `${value > 0 ? "+" : value < 0 ? "−" : ""}${Math.abs(value).toFixed(1)} dB`;
}
