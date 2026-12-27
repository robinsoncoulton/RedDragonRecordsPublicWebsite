/* eslint-disable no-restricted-globals */
// One bench test at a time, off the main thread.

import { Point, Specs, Tone, measureSpecs, measureTones } from "./measure";
import type { Netlist } from "./netlist";

export interface Job {
  netlist: Netlist;
  /** Left out: work out the spec sheet instead. */
  tones?: Tone[];
}
export type Result = { points?: Point[]; specs?: Specs };

const scope = self as unknown as { onmessage: (e: MessageEvent<Job>) => void; postMessage: (message: Result) => void };
scope.onmessage = ({ data: { netlist, tones } }) => scope.postMessage(tones ? { points: measureTones(netlist, tones) } : { specs: measureSpecs(netlist) });
