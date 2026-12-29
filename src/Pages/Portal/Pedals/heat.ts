// Heatmap: how much is happening where. White is nothing, blue is the most, red is the most below zero.

import type { Reading, Readings } from "./engine";
import type { Part } from "./parts";
import type { Measured } from "./Readout";

export const HEATS = ["Off", "Volts", "Signal", "Current"] as const;
export type HeatKind = typeof HEATS[number];

/** Evenly spaced from −1 to 1. */
const RAMP = [
  [224, 32, 32], // red
  [255, 210, 31], // yellow
  [255, 255, 255],
  [38, 180, 70], // green
  [31, 79, 255], // blue
];

export interface Heat {
  /** −1 to 1 by net number, for volts and signal. */
  nets?: number[];
  /** 0–1 by part id, for current. */
  parts?: Record<string, number>;
  /** Labels along the scale, evenly spaced. Three when it runs below zero. */
  scale: string[];
}

/** What's moving, for the heatmap to show. */
export interface Motion {
  /** Where each net's or current's wave is just now, −1 to 1, in slow motion. */
  nets: number[];
  currents: number[];
  /** Each net's average over the last second. */
  middle: number[];
  /** Volts it is above or below that, as an LFO moves it. */
  drift: number[];
}
/** Slow enough that a low E takes about three seconds, and a high note doesn't flash. */
export const SLOWED = 250;

/** `at`: how far through the film, 0–1. */
export function motionAt(film: NonNullable<Readings["film"]>, at: number, recent: Readings[]): Motion {
  // Fades at both ends, as the next film doesn't start where this one stops.
  const fade = Math.max(0, Math.min(1, at * 10, (1 - at) * 10));
  const wave = (seen: Float32Array) => {
    const mean = seen.reduce((sum, v) => sum + v, 0) / seen.length;
    const peak = seen.reduce((most, v) => Math.max(most, Math.abs(v - mean)), 0);
    const place = Math.max(0, Math.min(1, at)) * (seen.length - 1);
    const i = Math.min(seen.length - 2, Math.floor(place));
    return peak > 1e-12 ? ((seen[i] + (seen[i + 1] - seen[i]) * (place - i) - mean) / peak) * fade : 0;
  };
  const last = recent[recent.length - 1];
  /** A low note doesn't go into a report a whole number of times, so its average shivers a little. That isn't movement. */
  const steady = (by: number, rms: number) => Math.sign(by) * Math.max(0, Math.abs(by) - 0.3 * rms);
  const middle = last.nets.map((_, n) => recent.reduce((sum, m) => sum + m.nets[n].dc, 0) / recent.length);
  return {
    nets: film.nets.map(wave),
    currents: film.currents.map(wave),
    middle,
    drift: last.nets.map((r, n) => steady(r.dc - middle[n], r.rms)),
  };
}

/** Whether anything changed by more than a few millivolts, during these readings or since the ones before. */
export const stirs = (now: Readings, before?: Readings) =>
  now.nets.some((r, n) => r.hi - r.lo > 5e-3 || (before?.nets[n] !== undefined && Math.abs(r.dc - before.nets[n].dc) > 1e-3));

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
/** Signals and currents span thousands to one, so each step of colour is a multiplication. */
const decades = (x: number, from: number, to: number) => (x <= from ? 0 : clamp(Math.log(x / from) / Math.log(to / from)));

export function heatOf(kind: HeatKind, m: Measured, supply: number): Heat | null {
  const { motion } = m;
  /** From most of the way down to full, as the wave goes round. `share`: how much of it is moving. */
  const pulse = (level: number, wave = 0, share = 1) => level * (motion ? 1 - 0.35 * share * (1 - wave) : 1);
  // Half a volt of guitar on 9 V would hardly change the colour, so movement counts for more than it is. Both go evenly through zero, or they'd flash there.
  const swing = (peak: number) => Math.max(peak / supply, 0.3 * decades(peak, 3e-3, 1));
  const sweep = (by: number) => Math.sign(by) * Math.max(Math.abs(by) / supply, Math.min(0.3, Math.abs(by) * 0.6));
  const volts = ({ dc, rms }: Reading, n: number) => (motion ? motion.middle[n] / supply + sweep(motion.drift[n]) + swing(rms * Math.SQRT2) * motion.nets[n] : dc / supply);
  if (kind === "Volts") return { nets: m.nets.map((r, n) => clamp(volts(r, n))), scale: [`−${supply} V`, "0 V", `+${supply} V`] };
  if (kind === "Signal") return { nets: m.nets.map((r, n) => pulse(decades(r.rms, 1e-3, 3), motion?.nets[n])), scale: ["1 mV or less", "3 V"] };
  if (kind === "Current") {
    const parts: Record<string, number> = {};
    m.probes.forEach((p, i) => {
      const { dc, rms } = m.currents[i];
      parts[p.partId] = Math.max(parts[p.partId] ?? 0, pulse(decades(Math.hypot(dc, rms), 1e-6, 1e-2), motion?.currents[i], rms / (Math.hypot(dc, rms) || 1)));
    });
    return { parts, scale: ["1 µA or less", "10 mA"] };
  }
  return null;
}

export const isLed = (p: Part) => p.kind === "D" && !!p.model?.startsWith("LED");
/** How brightly each LED shines, 0–1, on its own or inside an optocoupler. Goes by one report's average, as pulses from an Arduino dim an LED without changing its peak. */
export function glowOf(parts: Part[], m: Pick<Measured, "probes" | "currents">): Record<string, number> {
  const glow: Record<string, number> = {};
  parts.filter((p) => isLed(p) || p.kind === "OPTO").forEach(({ id }) => {
    const amps = m.currents[m.probes.findIndex((p) => p.partId === id && (!p.label || p.label === "LED"))]?.dc ?? 0;
    // Eyes see roughly the cube root of the light. 5 mA is as bright as it gets here, and under 5 µA is dark.
    if (amps > 5e-6) glow[id] = Math.min(1, Math.cbrt(amps / 5e-3));
  });
  return glow;
}

export function shade(level: number): string {
  const at = (clamp(level) + 1) * 2;
  const i = Math.min(3, Math.floor(at));
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * (at - i))).join(", ")})`;
}

export const legend = (heat: Heat) => `linear-gradient(90deg, ${(heat.scale.length === 3 ? [-1, -0.5, 0, 0.5, 1] : [0, 0.5, 1]).map(shade).join(", ")})`;
