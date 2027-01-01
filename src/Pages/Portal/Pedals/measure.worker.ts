/* eslint-disable no-restricted-globals */
// One bench test at a time, off the main thread.

import { Goal, mark } from "./mark";
import { Point, Specs, Tone, measureSpecs, measureTones } from "./measure";
import type { Netlist } from "./netlist";
import { Through, measureThrough } from "./stages";

export interface Job {
  netlist: Netlist;
  /** Left out: work out the spec sheet instead. */
  tones?: Tone[];
  /** Measure what a lesson asks for instead. */
  goals?: Goal[];
  /** Measure what happens between these pairs of nets instead. */
  stages?: [number, number][];
}
export type Result = { points?: Point[]; specs?: Specs; marks?: (number | null)[]; through?: Through[] };

const scope = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage: (message: Result) => void };
scope.onmessage = ({ data: { netlist, tones, goals, stages } }) => scope.postMessage(stages ? { through: measureThrough(netlist, stages) } : goals ? { marks: mark(netlist, goals) } : tones ? { points: measureTones(netlist, tones) } : { specs: measureSpecs(netlist) });
