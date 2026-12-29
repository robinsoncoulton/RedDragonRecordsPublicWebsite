/* eslint-disable no-restricted-globals */
// Runs the circuit off the main thread, one chunk ahead of playback at a time.

import { OVERSAMPLE, Readings } from "./engine";
import { Rig, RigPlan } from "./rig";

export type ToWorker =
  | { type: "circuit"; plan: RigPlan; sampleRate: number; restart: boolean }
  | { type: "render"; id: number; input: Float32Array; probe: number; /** Nobody's listening, so it needn't be at full quality. */ idle: boolean };

export interface FromWorker {
  id: number;
  output: Float32Array;
  readings: Readings;
  /** Guitar, output and probe volts, for the oscilloscope. */
  traces: Float32Array[];
  /** Time spent ÷ time rendered: above 1 it can't keep up. */
  load: number;
  /** Running without oversampling, to keep up. */
  coarse: boolean;
  /** Share of steps the solver couldn't finish. */
  missed: number;
}

const scope = self as unknown as {
  onmessage: (e: MessageEvent<ToWorker>) => void;
  postMessage: (message: FromWorker, transfer: Transferable[]) => void;
};

let rig: Rig | undefined;
let plan: RigPlan;
let coarse = false;
/** Chunks in a row that took too long. */
let late = 0;
const sizeOf = (p: RigPlan) => [p.main, ...[...p.before, ...p.after, ...Object.values(p.loops).flat()].map((s) => s.netlist)].reduce((sum, n) => sum + n.parts.length, 0);
let rate = 48000;

scope.onmessage = ({ data }) => {
  if (data.type === "circuit") {
    rate = data.sampleRate;
    // Try again at full quality once there's less to do.
    if (data.restart || !plan || sizeOf(data.plan) < sizeOf(plan)) coarse = false;
    plan = data.plan;
    late = 0;
    rig = new Rig(plan, rate, data.restart ? undefined : rig, coarse ? 1 : rig?.factor ?? OVERSAMPLE);
    return;
  }
  if (!rig) return;
  const factor = coarse || data.idle ? 1 : OVERSAMPLE;
  if (factor !== rig.factor) rig = new Rig(plan, rate, rig, factor);
  const started = performance.now();
  const before = rig.misses;
  rig.probe = data.probe;
  const output = rig.process(data.input);
  const load = (performance.now() - started) / 1000 / (output.length / rate);
  scope.postMessage(
    {
      id: data.id,
      output,
      readings: rig.read(),
      traces: rig.traces,
      load,
      coarse,
      missed: (rig.misses - before) / output.length,
    },
    [output.buffer]
  );
  if (data.idle) return;
  late = load > 0.85 ? late + 1 : 0;
  if (late >= 3 && !coarse) {
    coarse = true;
    late = 0;
    rig = new Rig(plan, rate, rig, 1);
  }
};
