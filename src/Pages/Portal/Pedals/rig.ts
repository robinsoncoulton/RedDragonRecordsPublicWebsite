// The pedal on the board with other pedals plugged in before it, after it, and between its sends and returns.

import { OVERSAMPLE, Oversampler, Port, Readings, Sim } from "./engine";
import { Netlist, NetPart, buildNetlist } from "./netlist";
import type { Circuit, Kind, Part, Plugged } from "./parts";

export interface Stage {
  /** Says which pedal this is after an edit, so it carries on playing. */
  key: string;
  netlist: Netlist;
}

/** Everything the player needs, in the order the signal meets it. */
export interface RigPlan {
  before: Stage[];
  main: Netlist;
  /** By the send's number. */
  loops: Record<string, Stage[]>;
  after: Stage[];
}

export type FindPedal = (from: string) => Circuit | undefined;

const number = (id: string) => id.replace(/\D+/, "");
export const returnOf = (send: { id: string }) => `RET${number(send.id)}`;
const jack = (netlist: Netlist, kind: Kind) => netlist.parts.find((p) => p.kind === kind);

/** Why a pedal can't go in the chain, if it can't. */
export function cannotPlug(pedal: Circuit | undefined): string | null {
  if (!pedal) return "This pedal has been deleted.";
  if (!pedal.parts.some((p) => p.kind === "IN") || !pedal.parts.some((p) => p.kind === "OUT")) return "This pedal needs an input and an output jack.";
  return null;
}

/** The pedal with its knobs where the chain has them. */
export const turned = (pedal: Circuit, { knobs = {} }: Plugged): Circuit => ({
  ...pedal,
  parts: pedal.parts.map((p) => (knobs[p.id] === undefined ? p : { ...p, pos: knobs[p.id] })),
});

/** Some parts with their knobs and switches, and those of the pedals plugged in, where they are now. */
export const knobsFrom = (now: Part[], parts: Part[]): Part[] =>
  parts.map((p) => {
    const same = now.find((o) => o.id === p.id && o.kind === p.kind);
    if (!same) return p;
    if (p.pedals) {
      const left = [...(same.pedals ?? [])];
      // The same pedal may be in the chain twice.
      return { ...p, pedals: p.pedals.map((plugged) => left.splice(left.findIndex((o) => o.from === plugged.from) >>> 0, 1)[0] ?? plugged) };
    }
    return same.pos === undefined || same.pos === p.pos ? p : { ...p, pos: same.pos };
  });
/** Whether two boards differ in nothing but where the knobs and switches are. */
export const onlyTurned = (a: Part[], b: Part[]) => {
  const still = (parts: Part[]) => JSON.stringify(parts.map(({ pos, pedals = [], ...p }) => [p, pedals.map((o) => o.from)]));
  return still(a) === still(b);
};

/** Puts cables in some of a pedal's jacks, by kind or id. A send and return with nothing between them are simply wired together. */
function wired(netlist: Netlist, jacks: string[], values: Partial<Record<Kind, number>> = {}): Netlist {
  const parts = netlist.parts.map((p): NetPart => {
    if (jacks.includes(p.kind) || jacks.includes(p.id)) return { ...p, cable: true };
    const send = p.kind === "RET" && netlist.parts.find((s) => s.kind === "SEND" && returnOf(s) === p.id);
    if (send) return { ...p, kind: "R", value: 0.1, nets: [send.nets[0], p.nets[0]] };
    return values[p.kind] ? { ...p, value: values[p.kind] } : p;
  });
  return { ...netlist, parts };
}

export function planRig(netlist: Netlist, find: FindPedal): RigPlan {
  const seen: Record<string, number> = {};
  const chain = (where: string, list: Plugged[] = []) =>
    list.flatMap((plugged) => {
      const pedal = find(plugged.from);
      if (cannotPlug(pedal)) return [];
      const name = `${where} ${plugged.from}`;
      seen[name] = (seen[name] ?? 0) + 1;
      return [{ key: `${name} ${seen[name]}`, netlist: buildNetlist(turned(pedal!, plugged)) }];
    });
  const [guitar, output] = [jack(netlist, "IN"), jack(netlist, "OUT")];
  const before = guitar ? chain("before", guitar.pedals) : [];
  const after = output ? chain("after", output.pedals) : [];
  const loops: RigPlan["loops"] = {};
  netlist.parts.forEach((p) => {
    if (p.kind !== "SEND" || !netlist.parts.some((r) => r.id === returnOf(p))) return;
    const pedals = chain(p.id, p.pedals);
    if (pedals.length) loops[number(p.id)] = pedals.map((s) => ({ ...s, netlist: wired(s.netlist, ["IN", "OUT"]) }));
  });
  return {
    // The guitar and the amp meet the ends of the chain, wherever they are.
    before: before.map((s, i) => ({ ...s, netlist: wired(s.netlist, i ? ["IN", "OUT"] : ["OUT"], { IN: guitar!.value }) })),
    main: wired(netlist, [...(before.length ? ["IN"] : []), ...(after.length ? ["OUT"] : []), ...Object.keys(loops).flatMap((n) => [`SEND${n}`, `RET${n}`])]),
    loops,
    after: after.map((s, i) => ({ ...s, netlist: wired(s.netlist, i < after.length - 1 ? ["IN", "OUT"] : ["IN"], { OUT: output!.value }) })),
  };
}

export class Rig {
  readonly main: Sim;
  /** Steps a pedal couldn't solve; its last guess was used. */
  misses = 0;
  /** The connection on the main pedal to watch, by net number. */
  probe = -1;
  /** The last `process` as an oscilloscope sees it: guitar, output and probe volts, all at the same moments. */
  traces: Float32Array[] = [];
  /** In signal order. */
  private readonly sims: Sim[] = [];
  /** The pedals to try in turn before settling a step, as places in `sims`. */
  private readonly rough: number[];
  private readonly keyed: Record<string, Sim> = {};
  /** For each pedal's cables, the port at the other end. */
  private readonly mates: (Port | undefined)[][];
  private readonly last: Sim;
  private readonly oversampler: Oversampler;

  /** `previous`: the rig this edit replaces, whose pedals carry on where they were. */
  constructor(plan: RigPlan, sampleRate: number, previous?: Rig, oversample = OVERSAMPLE) {
    const add = ({ key, netlist }: Stage) => {
      const sim = new Sim(netlist, sampleRate, previous?.keyed[key], oversample);
      this.keyed[key] = sim;
      this.sims.push(sim);
      return sim;
    };
    const ends = new Map<Port, Port>();
    const port = (sim: Sim, prefix: string) => sim.ports.find((p) => p.id.startsWith(prefix));
    const owner = (p: Port) => this.sims.find((s) => s.ports.includes(p))!;
    /** `a` is the end the signal comes from. */
    const join = (a: Port | undefined, b: Port | undefined) => {
      if (!a || !b) return;
      ends.set(a, b).set(b, a);
      a.ohms = b.ohms = owner(a).impedance(a);
    };
    /** Plugs pedals in a row, from one jack to another. */
    const run = (from: Port | undefined, stages: Sim[], to: Port | undefined) => {
      let out = from;
      stages.forEach((sim) => {
        join(out, port(sim, "IN"));
        out = port(sim, "OUT");
      });
      join(out, to);
    };
    const before = plan.before.map(add);
    this.main = add({ key: "main", netlist: plan.main });
    const loops = Object.keys(plan.loops).map((n) => ({ n, stages: plan.loops[n].map(add) }));
    const after = plan.after.map(add);
    run(undefined, before, port(this.main, "IN"));
    run(port(this.main, "OUT"), after, undefined);
    loops.forEach(({ n, stages }) => run(this.main.ports.find((p) => p.id === `SEND${n}`), stages, this.main.ports.find((p) => p.id === `RET${n}`)));
    this.sims.forEach((sim) => sim.ports.length && sim.recable());
    const order = this.sims.map((_, s) => s);
    // The main pedal goes again after its loops, so they hear its answer to what they sent back.
    if (loops.length) order.splice(this.sims.length - after.length, 0, before.length);
    else order.pop();
    this.rough = order;
    this.mates = this.sims.map((sim) => sim.ports.map((p) => ends.get(p)));
    this.last = after[after.length - 1] ?? this.main;
    this.oversampler = previous?.oversampler.factor === oversample ? previous.oversampler : new Oversampler(oversample);
  }

  /** Steps to each sample. */
  get factor() {
    return this.oversampler.factor;
  }

  /** Sends what leaves a pedal's cables to the other ends. */
  private send(s: number) {
    const sim = this.sims[s];
    const mates = this.mates[s];
    for (let p = 0; p < mates.length; p++) {
      const mate = mates[p];
      if (mate) mate.wave = sim.sent(sim.ports[p]);
    }
  }

  /** The signal goes down the chain, then each pedal does the step again knowing how the ones after it responded. */
  private step(vin: number): number {
    const { sims } = this;
    for (let r = 0; r < this.rough.length; r++) {
      sims[this.rough[r]].attempt(vin, 10);
      this.send(this.rough[r]);
    }
    for (let s = sims.length - 1; s >= 0; s--) {
      if (!sims[s].attempt(vin)) this.misses++;
      sims[s].commit();
      this.send(s);
    }
    return this.last.out;
  }

  /** Runs guitar volts through every pedal; returns the last one's output volts. */
  process(input: ArrayLike<number>): Float32Array {
    const { factor } = this.oversampler;
    const [guitar, output, probe] = (this.traces = [0, 1, 2].map(() => new Float32Array(input.length)));
    let step = 0;
    return this.oversampler.process(input, (x) => {
      const y = this.step(x);
      if (step % factor === 0) {
        const at = step / factor;
        guitar[at] = x;
        output[at] = y;
        probe[at] = this.main.volts(this.probe);
      }
      step++;
      return y;
    });
  }

  /** Readings for the pedal on the board. */
  read(): Readings {
    return this.main.read();
  }
}
