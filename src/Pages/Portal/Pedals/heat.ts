// Heatmap: how much is happening where. White is nothing, blue is the most, red is the most below zero.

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

const clamp = (x: number) => Math.max(-1, Math.min(1, x));
/** Signals and currents span thousands to one, so each step of colour is a multiplication. */
const decades = (x: number, from: number, to: number) => (x <= from ? 0 : clamp(Math.log(x / from) / Math.log(to / from)));

export function heatOf(kind: HeatKind, m: Measured, supply: number): Heat | null {
  if (kind === "Volts") return { nets: m.nets.map((r) => clamp(r.dc / supply)), scale: [`−${supply} V`, "0 V", `+${supply} V`] };
  if (kind === "Signal") return { nets: m.nets.map((r) => decades(r.rms, 1e-3, 3)), scale: ["1 mV or less", "3 V"] };
  if (kind === "Current") {
    const parts: Record<string, number> = {};
    m.probes.forEach((p, i) => {
      const { dc, rms } = m.currents[i];
      parts[p.partId] = Math.max(parts[p.partId] ?? 0, decades(Math.hypot(dc, rms), 1e-6, 1e-2));
    });
    return { parts, scale: ["1 µA or less", "10 mA"] };
  }
  return null;
}

/** How brightly each LED shines, 0–1. Goes by the most current since the last report, as the averages take too long to follow a note. */
export function glowOf(parts: Part[], m: Pick<Measured, "probes" | "currents">): Record<string, number> {
  const glow: Record<string, number> = {};
  parts.filter((p) => p.kind === "D" && p.model?.startsWith("LED")).forEach(({ id }) => {
    const level = decades(m.currents[m.probes.findIndex((p) => p.partId === id)]?.hi ?? 0, 5e-6, 5e-3);
    if (level > 0) glow[id] = level;
  });
  return glow;
}

export function shade(level: number): string {
  const at = (clamp(level) + 1) * 2;
  const i = Math.min(3, Math.floor(at));
  return `rgb(${RAMP[i].map((c, k) => Math.round(c + (RAMP[i + 1][k] - c) * (at - i))).join(", ")})`;
}

export const legend = (heat: Heat) => `linear-gradient(90deg, ${(heat.scale.length === 3 ? [-1, -0.5, 0, 0.5, 1] : [0, 0.5, 1]).map(shade).join(", ")})`;
