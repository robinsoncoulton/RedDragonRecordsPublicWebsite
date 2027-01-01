// What each stage of a pedal does to the signal, measured by playing notes through the whole pedal and comparing where
// they come into the stage with where they leave it.

import { OVERSAMPLE, Sim } from "./engine";
import { PLAYED } from "./mark";
import { QUIET } from "./measure";
import type { Netlist } from "./netlist";
import { formatValue } from "./parts";
import { planRig } from "./rig";
import type { Section } from "./sections";

/** How many times bigger a note comes out than it went in; null if it never got there. */
export interface Through {
  bass: number | null;
  middle: number | null;
  treble: number | null;
  /** The middle one again, played as hard as a guitar goes. */
  hard: number | null;
}

const RATE = 48000 * OVERSAMPLE;
/** Hertz, volts, and seconds to settle first. Big capacitors take a while to get used to a loud note. */
const NOTES: Record<keyof Through, [number, number, number]> = { middle: [440, QUIET, 0.4], bass: [110, QUIET, 0.05], treble: [4000, QUIET, 0.02], hard: [440, PLAYED, 0.25] };

export function measureThrough(netlist: Netlist, stages: [number, number][]): Through[] {
  const sim = new Sim(planRig(netlist, () => undefined).main, 48000);
  const nets = Array.from(new Set(stages.flat()));
  const found: Through[] = stages.map(() => ({ bass: null, middle: null, treble: null, hard: null }));
  (Object.keys(NOTES) as (keyof Through)[]).forEach((note) => {
    const [hz, volts, settle] = NOTES[note];
    const before = Math.round(settle * RATE);
    const n = Math.round((Math.max(5, Math.ceil(hz * 0.02)) * RATE) / hz);
    const sums = nets.map(() => [0, 0]);
    for (let i = -before; i < n; i++) {
      const angle = (2 * Math.PI * hz * i) / RATE;
      sim.attempt(volts * Math.sin(angle));
      sim.commit();
      if (i < 0) continue;
      // A Hann window ignores slow drift, such as a capacitor still charging.
      const w = 1 - Math.cos((2 * Math.PI * i) / n);
      nets.forEach((net, k) => {
        const v = sim.volts(net) * w;
        sums[k][0] += v * Math.cos(angle);
        sums[k][1] += v * Math.sin(angle);
      });
    }
    const size = (net: number) => (2 * Math.hypot(...sums[nets.indexOf(net)])) / n;
    // Under a thousandth of what the guitar put in, it isn't getting here.
    stages.forEach(([from, to], i) => size(from) > volts / 1000 && (found[i][note] = size(to) / size(from)));
  });
  return found;
}

const decibels = (gain: number) => {
  const db = Math.round(20 * Math.log10(gain));
  return `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db)} dB`;
};
const times = (gain: number) => `×${Number(gain.toPrecision(2)).toLocaleString("en", { maximumSignificantDigits: 2 })}`;
const PASSIVE = ["Clipping diodes", "Tone network", "Controls", "Coupling"];

/** A stage in words: what it does as it's set now, and the figures behind that. Null if they can't be relied on. */
export function readingOf({ kind, about }: Pick<Section, "kind" | "about">, { bass, middle, treble, hard }: Through): { plain: string; figures: string } | null {
  if (bass === null || middle === null || treble === null || hard === null) return null;
  const [least, most] = [Math.min(bass, middle, treble), Math.max(bass, middle, treble)];
  // Next to nothing, or more than a stage like this can give: something else reaches one of its ends as well.
  if (least < 0.005 || (PASSIVE.includes(kind) && most > 1.1) || (kind === "Buffer" && (least < 0.5 || most > 1.5))) return null;
  const flattens = hard < middle * 0.8;
  const bigger = most >= 1.15;
  const plain =
    kind === "Gain stage"
      ? bigger
        ? `${about}${flattens ? " Play hard and it flattens the peaks, which distorts." : ""}`
        : "An amplifier, but as it's set now the signal comes out no bigger than it went in."
      : kind === "Clipping stage" && !bigger
      ? "Flattens the peaks of anything too big."
      : about;
  const tilt = [["110 Hz", bass], ["4 kHz", treble]].filter(([, g]) => Math.abs(20 * Math.log10(Number(g) / middle)) >= 2.5).map(([hz, g]) => `${hz} ${decibels(Number(g) / middle)}`);
  const figures = [
    Math.abs(20 * Math.log10(middle)) < 0.5 ? "Same size at 440 Hz." : `${times(middle)} at 440 Hz (${decibels(middle)}).`,
    ...(tilt.length ? [`Next to that, ${tilt.join(" and ")}.`] : []),
    ...(flattens ? [`${times(hard)} with ${formatValue(PLAYED, "V")} from the guitar.`] : []),
  ].join(" ");
  return { plain, figures };
}
