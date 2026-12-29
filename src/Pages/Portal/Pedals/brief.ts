// Writes the circuit out for the assistant in as few words as will do, since it's paid for by the word. The simulator's
// own measurements go with it, so that a cheap model needn't work them out.

import type { Problem } from "./check";
import type { Readings } from "./engine";
import { Point, QUIET, Tone, decibels } from "./measure";
import type { Netlist } from "./netlist";
import { KINDS, Kind, MODELS, formatValue, pinInfo, isChip } from "./parts";
import type { Section } from "./sections";
import { STARTER } from "./sketches";

/** What to measure for `writeBrief`: quiet notes across the guitar's range, then one played hard. */
export const TONES: Tone[] = [...[82, 160, 330, 1000, 2500, 5000, 10000].map((hz) => ({ hz, volts: QUIET })), { hz: 1000, volts: 0.3 }];

const joinsOf = ({ parts, nets }: Pick<Netlist, "parts" | "nets">) => {
  const joins: number[] = Array(nets).fill(0);
  parts.forEach((p) => p.nets.forEach((n) => joins[n]++));
  return joins;
};
/** A line for each part: its value, and the net each pin joins, named with `letter`. */
export function describeParts(netlist: Netlist, letter = "n"): string[] {
  const joins = joinsOf(netlist);
  const net = (n: number) => (n === 0 ? "gnd" : `${letter}${n}${joins[n] === 1 ? "(open)" : ""}`);
  return netlist.parts.map((p) => {
    const spec = [
      p.value !== undefined && formatValue(p.value, KINDS[p.kind].unit).replace(" ", ""),
      p.model,
      p.name && `"${p.name}"`,
      p.kind === "POT" && `at ${Math.round((p.pos ?? 0.5) * 100)}%`,
      p.kind === "SW" && `common joined to ${p.pos ? 3 : 1}`,
    ].filter(Boolean);
    const plain = p.kind === "R" || p.kind === "L" || (p.kind === "C" && p.value! < 1e-6);
    const pins = plain ? p.nets.map(net) : pinInfo(p).map((pin, i) => (p.kind === "ARD" && joins[p.nets[i]] === 1 ? "" : `${isChip(p.kind) ? `${i + 1} ` : ""}${pin.name}=${net(p.nets[i])}`)).filter(Boolean);
    const sketch = p.kind === "ARD" ? `; its other pins are open\nSketch on ${p.id}:\n${p.code ?? STARTER}` : "";
    const cable = p.pedals?.length ? `; other pedals plugged in: ${p.pedals.map((o) => o.from.replace(/^preset:/, "").replace(/^saved:.*/, "one of my own")).join(", ")}` : "";
    return `${[p.id, ...spec].join(" ")}: ${pins.join(isChip(p.kind) ? ", " : " ")}${cable}${sketch}`;
  });
}

/** `points`: measurements of `TONES`, if they could be made. `signal`: what's playing, from signal.ts. */
export function writeBrief(name: string, netlist: Netlist, rest: Pick<Readings, "nets">, problems: Problem[], sections: Section[], points?: Point[], signal: string[] = []): string {
  const joins = joinsOf(netlist);
  const [loud] = points?.slice(-1) ?? [];
  return [
    // First, as it never changes, and what starts the same as last time is cheaper to send.
    ...(Object.keys(MODELS) as Kind[]).map((kind) => `Models of ${kind}: ${MODELS[kind]!.join(", ")}`),
    `Circuit as it is now: ${name}`,
    ...describeParts(netlist),
    `Steady volts: ${rest.nets.map((r, n) => (n && joins[n] > 1 ? `n${n} ${Number(r.dc.toPrecision(3))}` : "")).filter(Boolean).join(", ")}`,
    loud && `Gain, quiet: ${points!.slice(0, -1).map((p, i) => `${TONES[i].hz}Hz ${decibels(p).toFixed(1)}dB`).join(", ")}`,
    loud && `Played hard (0.3V peak, 1kHz): ${decibels(loud).toFixed(1)}dB${loud.added === null ? "" : `, ${Math.round(loud.added * 100)}% added harmonics`}`,
    `Stages: ${sections.map((s) => `${s.name} (${s.parts.join(" ")})`).join("; ")}`,
    `Mistakes found by the simulator: ${problems.map((p) => p.text).join(" ") || "none"}`,
    ...signal,
  ].filter(Boolean).join("\n");
}

const NAMES = ["Low E (82 Hz)", "Low mids (160 Hz)", "High E (330 Hz)", "Upper mids (1 kHz)", "Bite (2.5 kHz)", "Treble (5 kHz)", "Air (10 kHz)", "Played hard"];
/** What a change to the circuit did to `TONES`, leaving out what nobody would hear. */
export function compare(before: Point[], after: Point[]): [name: string, change: string][] {
  const heard = NAMES.map((name, i) => ({ name, by: decibels(after[i]) - decibels(before[i]) })).filter(({ by }) => Math.abs(by) >= 0.5);
  const [was, is] = [before, after].map((points) => Math.round((points[points.length - 1].added ?? 0) * 100));
  return [
    ...heard.map(({ name, by }): [string, string] => [name, `${by > 0 ? "+" : "−"}${Math.abs(by).toFixed(1)} dB`]),
    ...(Math.abs(is - was) >= 3 ? [["Added harmonics", `${was}% → ${is}%`] as [string, string]] : []),
  ];
}
