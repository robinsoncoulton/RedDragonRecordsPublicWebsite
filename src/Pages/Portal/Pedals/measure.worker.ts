/* eslint-disable no-restricted-globals */
// One bench test at a time, off the main thread.

import { Goal, mark } from "./mark";
import { Point, Specs, Tone, measureSpecs, measureTones } from "./measure";
import type { Netlist } from "./netlist";

export interface Job {
  netlist: Netlist;
  /** Left out: work out the spec sheet instead. */
  tones?: Tone[];
  /** Measure what a lesson asks for instead. */
  goals?: Goal[];
}
export type Result = { points?: Point[]; specs?: Specs; marks?: (number | null)[] };

const scope = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage: (message: Result) => void };
scope.onmessage = ({ data: { netlist, tones, goals } }) => scope.postMessage(goals ? { marks: mark(netlist, goals) } : tones ? { points: measureTones(netlist, tones) } : { specs: measureSpecs(netlist) });
