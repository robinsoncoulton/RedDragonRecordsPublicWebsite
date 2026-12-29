// Circuit simulator. Each sample solves Kirchhoff's current law for the whole circuit:
// nodal analysis, capacitors and inductors as BDF2 companion models, and Newton's method for the
// curved parts (diodes, transistors, op-amps). The linear part is inverted once per edit, so Newton
// only works on the few voltages that control a curved part ("ports"), which keeps it real-time.

import { NetPart, Netlist, plusRails } from "./netlist";
import { Buckets, EMPTY, Timing, clockRate, echoTime, rampRate, squash } from "./bbd";
import { Nano } from "./nano";
import { STARTER } from "./sketches";
import { Ticks, clocksOf, rampOf } from "./clocks";
import { BJTS, CHIPS, DIODES, JFETS, MOSFETS, OPAMPS, Opamp, VT, isDual, pathsOf } from "./library";
import { taper, isChip } from "./parts";

/** Leak from every net to ground, so a net with nothing holding it still has a voltage. */
const GMIN = 1e-9;
const BATTERY_OHMS = 1;
const CONTACT_OHMS = 0.01;
/** Gain at DC. Real ones manage more, but the resistors around them set the gain either way. */
const OPAMP_GAIN = 1e4;
const OPAMP_OHMS = 100;
const MAX_ITERATIONS = 60;
export const OVERSAMPLE = 2;
/** Measure on every 4th step (24 kHz), often enough to catch the peaks. */
const METER_EVERY = 4;
/** Seconds a frame of `Readings.film` lasts. */
const FRAME = 1 / 1500;

type Pair = [number, number];

/** Something that can be read on a part: `partId` + which current ("collector") or voltage ("Base–emitter"). */
export interface Probe {
  partId: string;
  label: string;
}
export interface Reading {
  /** Steady part and the wobble (signal) around it. */
  dc: number;
  rms: number;
  /** Lowest and highest seen. */
  lo: number;
  hi: number;
}
export interface Readings {
  /** By net number, volts to ground. */
  nets: Reading[];
  /** Same order as `Sim.probes`, amps. */
  currents: Reading[];
  /** Same order as `Sim.drops`: volts across parts. Not the difference of two `nets`, whose peaks come at different times. */
  across: Reading[];
  /** The nets and currents over that time, a moment at a time, and how long it was. */
  film?: { nets: Float32Array[]; currents: Float32Array[]; seconds: number };
  /** What's wrong with an Arduino's sketch, by its id, if anything is. */
  faults?: Record<string, string>;
}

/** A curved part: `ins` are the voltages that control it, `outs` the currents it draws (first net → second). */
interface Device {
  key: string;
  labels: string[];
  ins: Pair[];
  outs: Pair[];
  /** Writes currents to i[io…] and slopes dI/dV to d (outs × ins). */
  eval(v: Float64Array, vo: number, i: Float64Array, io: number, d: Float64Array): void;
  /** Newton step damping: the voltage to try instead of `next`. */
  limit(next: number, last: number, port: number): number;
  /** A Newton step this small (volts) counts as solved. The last step is linearised, so its error is far smaller. */
  /** Ports below this voltage carry under a nanoamp more than their leakage. */
  off?: number;
  tolerance: number;
  /** Runs after each solved sample (parts with memory). */
  after?(i: number, dt: number, v: Float64Array, vo: number): void;
  state?: number;
  /** Op-amps only. */
  amp?: Amp;
}

interface Amp {
  gain: number;
  /** Used as a switch: its output pushes its own input further the same way. */
  latching: boolean;
  /** Finding the resting point, where speed doesn't matter. */
  still: boolean;
  /** Its last two internal voltages, before the supplies limit them. */
  h1: number;
  h2: number;
}

interface Storage {
  key: string;
  a: number;
  b: number;
  value: number;
  inductor: boolean;
  /** Last two voltages (capacitor) or currents (inductor). */
  h1: number;
  h2: number;
  i: number;
}

/** exp() that continues as a straight line once the numbers get silly. */
const E_MAX = 70;
const EXP_MAX = Math.exp(E_MAX);
const lexp = (x: number) => (x > E_MAX ? EXP_MAX * (1 + x - E_MAX) : Math.exp(x));
/** Its slope, given its value. */
const slopeOf = (e: number) => (e > EXP_MAX ? EXP_MAX : e);

/** SPICE's junction limiter: stops Newton overshooting up the exponential. */
function limitJunction(next: number, last: number, nvt: number, crit: number): number {
  if (next <= crit || Math.abs(next - last) <= 2 * nvt) return next;
  if (last <= 0) return nvt * Math.log(next / nvt);
  const arg = 1 + (next - last) / nvt;
  return arg > 0 ? last + nvt * Math.log(arg) : crit;
}
const critical = (is: number, nvt: number) => nvt * Math.log(nvt / (Math.SQRT2 * is));
const clampStep = (next: number, last: number, max: number) => Math.min(last + max, Math.max(last - max, next));

function diode(key: string, a: number, k: number, model: { is: number; n: number; vz?: number }): Device {
  const nvt = model.n * VT;
  const crit = critical(model.is, nvt);
  const { is, vz } = model;
  const izt = 5e-3;
  return {
    key,
    labels: [""],
    ins: [[a, k]],
    outs: [[a, k]],
    eval(v, vo, i, io, d) {
      const x = v[vo] / nvt;
      const e = lexp(x);
      i[io] = is * (e - 1);
      d[0] = (is / nvt) * slopeOf(e);
      if (vz) {
        const z = lexp(-(v[vo] + vz) / nvt);
        i[io] -= izt * z;
        d[0] += (izt / nvt) * slopeOf(z);
      }
    },
    tolerance: 1e-4,
    off: vz ? undefined : offBelow(is, nvt),
    limit(next, last) {
      if (vz && next < -vz + 10 * nvt) return -limitJunction(-(next + vz), -(last + vz), nvt, critical(izt, nvt)) - vz;
      return limitJunction(next, last, nvt, crit);
    },
  };
}

const offBelow = (is: number, nvt: number) => nvt * Math.log(1e-9 / is);

/** Ebers–Moll transistor. Swapping every pair of nets turns NPN into PNP. */
function bjt(key: string, [c, b, e]: number[], m: { pnp?: true; is: number; bf: number; br: number }): Device {
  const pair = (x: number, y: number): Pair => (m.pnp ? [y, x] : [x, y]);
  const { is, bf, br } = m;
  const crit = critical(is, VT);
  return {
    key,
    labels: ["collector", "base"],
    ins: [pair(b, e), pair(b, c)],
    outs: [pair(c, e), pair(b, e)],
    eval(v, vo, i, io, d) {
      const ee = lexp(v[vo] / VT);
      const ec = lexp(v[vo + 1] / VT);
      const fwd = is * (ee - 1);
      const rev = is * (ec - 1);
      const gf = (is / VT) * slopeOf(ee);
      const gr = (is / VT) * slopeOf(ec);
      i[io] = fwd - rev - rev / br;
      i[io + 1] = fwd / bf + rev / br;
      d[0] = gf;
      d[1] = -gr - gr / br;
      d[2] = gf / bf;
      d[3] = gr / br;
    },
    tolerance: 1e-4,
    off: offBelow(is, VT),
    limit: (next, last) => limitJunction(next, last, VT, crit),
  };
}

/** Square-law FET. A JFET has gate diodes; a MOSFET has a body diode from source to drain. */
function fet(
  key: string,
  [dr, g, s]: number[],
  m: { p?: true; vto: number; beta: number; lambda?: number },
  mos: boolean
): Device {
  const pair = (x: number, y: number): Pair => (m.p ? [y, x] : [x, y]);
  const { vto, beta, lambda = 0 } = m;
  const is = 1e-14;
  const crit = critical(is, VT);
  /** Drain current and its slopes for vds ≥ 0. */
  const channel = (vgs: number, vds: number): [number, number, number] => {
    const vov = vgs - vto;
    if (vov <= 0) return [0, 0, 0];
    const k = 1 + lambda * vds;
    if (vds < vov) {
      const f = vds * (2 * vov - vds);
      return [beta * f * k, 2 * beta * vds * k, beta * ((2 * vov - 2 * vds) * k + f * lambda)];
    }
    return [beta * vov * vov * k, 2 * beta * vov * k, beta * vov * vov * lambda];
  };
  return {
    key,
    labels: mos ? ["drain", "body diode"] : ["drain", "gate–source", "gate–drain"],
    ins: [pair(g, s), pair(g, dr)],
    outs: mos ? [pair(dr, s), pair(s, dr)] : [pair(dr, s), pair(g, s), pair(g, dr)],
    eval(v, vo, i, io, d) {
      const vgs = v[vo];
      const vgd = v[vo + 1];
      const vds = vgs - vgd;
      if (vds >= 0) {
        const [id, gm, gds] = channel(vgs, vds);
        i[io] = id;
        d[0] = gm + gds;
        d[1] = -gds;
      } else {
        // Drain and source trade places.
        const [id, gm, gds] = channel(vgd, -vds);
        i[io] = -id;
        d[0] = gds;
        d[1] = -(gm + gds);
      }
      if (mos) {
        const e = lexp(-vds / VT);
        const gd = (is / VT) * slopeOf(e);
        i[io + 1] = is * (e - 1);
        d[2] = -gd;
        d[3] = gd;
        return;
      }
      const es = lexp(vgs / VT);
      const ed = lexp(vgd / VT);
      i[io + 1] = is * (es - 1);
      i[io + 2] = is * (ed - 1);
      d[2] = (is / VT) * slopeOf(es);
      d[3] = 0;
      d[4] = 0;
      d[5] = (is / VT) * slopeOf(ed);
    },
    tolerance: 1e-4,
    limit: (next, last) => clampStep(mos ? next : limitJunction(next, last, VT, crit), last, 1),
  };
}

/**
 * One op-amp: a current-limited input stage charging a capacitor, which gives both its bandwidth and its slew
 * rate, then an output that stops short of the supply pins and drives through OPAMP_OHMS.
 */
// shortcut: output current returns through ground, not the supply pins, so battery current leaves it out.
// That also means it can't disturb its own supplies, so `volts` can read them as they were a step ago.
function opamp(key: string, label: string, [inP, inN, out, vP, vN]: number[], m: Opamp, dt: number, volts: (net: number) => number): Device {
  /** Tries at this step so far. */
  let tries = 0;
  const amp: Amp = { gain: OPAMP_GAIN, latching: false, still: false, h1: 0, h2: 0 };
  const w = 2 * Math.PI * m.gbw * 1e6;
  const slew = m.slew * 1e6;
  const load = 1.5 / dt + w / OPAMP_GAIN;
  const past = () => (2 * amp.h1 - 0.5 * amp.h2) / dt;
  const inner = (vd: number) => (amp.still ? amp.gain * vd : (slew * Math.tanh((w * vd) / slew) + past()) / load);
  return {
    key,
    amp,
    labels: [label],
    ins: [[inP, inN]],
    outs: [[0, out]],
    eval(v, vo, i, io, d) {
      const hi = volts(vP) - m.high;
      const lo = volts(vN) + m.low;
      const half = (hi - lo) / 2;
      const mid = (hi + lo) / 2;
      if (half < 0.01) {
        i[io] = mid / OPAMP_OHMS;
        d[0] = 0;
        return;
      }
      const u = inner(v[vo]) / half;
      const t = Math.tanh(u);
      const slope = 1 - t * t;
      const fast = amp.still ? 0 : Math.tanh((w * v[vo]) / slew);
      i[io] = (mid + half * t) / OPAMP_OHMS;
      d[0] = ((amp.still ? amp.gain : (w * (1 - fast * fast)) / load) * slope) / OPAMP_OHMS;
    },
    // At rest its gain is enormous, so a tiny step matters; while playing, its own speed limits that.
    get tolerance() {
      return amp.still ? 1e-6 : 3e-5;
    },
    // Stop at the middle of its range when crossing it: with negative feedback Newton would otherwise jump
    // between the two saturated sides for ever. An op-amp used as a switch really does jump.
    limit(next, last) {
      // Just as it lets go there's no answer nearby, and Newton hunts to and fro; send it to the other side.
      if (amp.latching) return ++tries === 12 ? -Math.sign(amp.h1) : next;
      const need = amp.still ? 0 : -past() / slew;
      const middle = Math.abs(need) < 0.99 ? (slew / w) * Math.atanh(need) : 0;
      return Math.abs(last - middle) > 1e-3 && (next - middle) * (last - middle) < 0 ? middle : next;
    },
    after(_, __, v, vo) {
      tries = 0;
      // Held just past the supplies, so it recovers from clipping as quickly as a real one.
      const most = 2.5 * Math.max(0, (volts(vP) - m.high - volts(vN) - m.low) / 2);
      const u = inner(v[vo]);
      const held = Math.min(most, Math.max(-most, u));
      amp.h2 = amp.still || held !== u ? held : amp.h1;
      amp.h1 = held;
    },
  };
}

/**
 * An OTA: the difference between its inputs steers its bias current into or out of the output, which stops near
 * the supplies. `volts` reads a net as it was a step ago, which is close enough for the supplies.
 */
function ota(key: string, [inP, inN, out, bias, vP, vN]: number[], volts: (net: number) => number): Device {
  const is = 1e-15;
  const crit = critical(is, VT);
  const EDGE = 0.1;
  return {
    key,
    labels: ["output", "bias"],
    ins: [
      [inP, inN],
      [bias, vN],
      [out, 0],
    ],
    outs: [
      [0, out],
      [bias, vN],
    ],
    eval(v, vo, i, io, d) {
      const e = lexp(v[vo + 1] / VT);
      const amps = is * (e - 1);
      const slope = (is / VT) * slopeOf(e);
      const t = Math.tanh(v[vo] / (2 * VT));
      const room = t > 0 ? volts(vP) - 0.6 - v[vo + 2] : v[vo + 2] - volts(vN) - 0.6;
      const r = Math.tanh(room / EDGE);
      i[io] = amps * t * r;
      i[io + 1] = amps;
      d[0] = (amps * (1 - t * t) * r) / (2 * VT);
      d[1] = slope * t * r;
      d[2] = (-Math.abs(amps * t) * (1 - r * r)) / EDGE;
      d[3] = d[5] = 0;
      d[4] = slope;
    },
    tolerance: 1e-4,
    limit(next, last, port) {
      if (port === 1) return limitJunction(next, last, VT, crit);
      if (port === 2) return clampStep(next, last, 1);
      // Stop in the middle on the way past, as in `opamp`.
      return Math.abs(last) > 4 * VT && next * last < 0 ? 0 : next;
    },
  };
}

/** Two transistors as one follower. */
// shortcut: never saturates, so it's only right with its collector well above its emitter, as in the CA3094.
function follower(key: string, [c, b, e]: number[], gain: number): Device {
  const is = 1e-13;
  const nvt = 2 * VT;
  const crit = critical(is, nvt);
  return {
    key,
    labels: ["follower", "follower base"],
    ins: [[b, e]],
    outs: [
      [c, e],
      [b, e],
    ],
    eval(v, vo, i, io, d) {
      const x = lexp(v[vo] / nvt);
      i[io] = is * (x - 1);
      i[io + 1] = i[io] / gain;
      d[0] = (is / nvt) * slopeOf(x);
      d[1] = d[0] / gain;
    },
    tolerance: 1e-4,
    limit: (next, last) => limitJunction(next, last, nvt, crit),
  };
}

/** An NE570's gain cell: passes its input on as a current, more of it the higher `level` is, volts on the detector's capacitor. */
function gainCell(key: string, input: Pair, out: number, level: () => number): Device {
  return {
    key,
    labels: ["gain cell"],
    ins: [input],
    outs: [[0, out]],
    eval(v, vo, i, io, d) {
      // Its 20 kΩ, 10 kΩ and 140 µA are from the data sheet.
      d[0] = (2 * Math.max(0, level())) / 10e3 / 140e-6 / 20e3;
      i[io] = d[0] * v[vo];
    },
    tolerance: 1e-4,
    limit: (next) => next,
  };
}

/** A CMOS switch joining `common` to `x` (0), `y` (1) or neither. */
function analogSwitch(key: string, label: string, [x, y, common]: number[], side: () => number): Device {
  // At 15 V; a few times more on a 9 V battery, which is still little beside what it switches.
  const ON = 1 / 100;
  return {
    key,
    labels: [`X to common ${label}`, `Y to common ${label}`],
    ins: [[x, common], [y, common]],
    outs: [[x, common], [y, common]],
    eval(v, vo, i, io, d) {
      const to = side();
      d[0] = to === 0 ? ON : 0;
      d[3] = to === 1 ? ON : 0;
      d[1] = d[2] = 0;
      i[io] = d[0] * v[vo];
      i[io + 1] = d[3] * v[vo + 1];
    },
    tolerance: 1e-4,
    limit: (next) => next,
  };
}

/** A pot turned by numbers: 0 to 255 sent as a command and a value, 16 bits in all, while its select pin is low. */
function digipot(key: string, [a, w, b]: number[], ohms: number): { device: Device; hear: (pin: "select" | "clock" | "data", high: boolean) => void } {
  /** In its wiper. */
  const CONTACT = ohms > 2e4 ? 125 : 52;
  let [selected, bit, bits, count] = [false, 0, 0, 0];
  const device: Device = {
    key,
    labels: ["A – wiper", "wiper – B"],
    ins: [[a, w], [w, b]],
    outs: [[a, w], [w, b]],
    state: 128,
    eval(v, vo, i, io, d) {
      d[0] = 1 / (CONTACT + (ohms * (256 - device.state!)) / 256);
      d[3] = 1 / (CONTACT + (ohms * device.state!) / 256);
      d[1] = d[2] = 0;
      i[io] = d[0] * v[vo];
      i[io + 1] = d[3] * v[vo + 1];
    },
    tolerance: 1e-4,
    limit: (next) => next,
  };
  return {
    device,
    hear(pin, high) {
      if (pin === "data") bit = Number(high);
      else if (pin === "clock") {
        if (selected && high) [bits, count] = [((bits << 1) | bit) & 0xffff, count + 1];
      } else {
        // Command 01 writes, to pot 0. Anything but whole commands is ignored.
        if (high && selected && count && count % 16 === 0 && (bits & 0x3100) === 0x1100) device.state = bits & 0xff;
        if (selected === high) [bits, count] = [0, 0];
        selected = !high;
      }
    },
  };
}

/** A pin that a chip holds at a voltage, worked out from the step before, through `1 / g` ohms. */
interface Held {
  net: number;
  g: number;
  volts: () => number;
}

interface Delay {
  id: string;
  buckets: Buckets;
  /** What's going in, squashed by the buckets. */
  input: () => number;
  /** Clock pulses a second. */
  rate: () => number;
  out: number;
}

/** Vactrol: a light-dependent resistor that follows the LED's current with a lag. */
function opto(key: string, [a, k, r1, r2]: number[]): Device {
  const led = diode("", a, k, DIODES["LED red"]);
  const DARK = 1e-7;
  const dev: Device = {
    key,
    labels: ["LED", "LDR"],
    ins: [
      [a, k],
      [r1, r2],
    ],
    outs: [
      [a, k],
      [r1, r2],
    ],
    state: DARK,
    eval(v, vo, i, io, d) {
      led.eval(v, vo, i, io, d);
      d[1] = d[2] = 0;
      d[3] = dev.state!;
      i[io + 1] = dev.state! * v[vo + 1];
    },
    tolerance: 1e-4,
    limit: (next, last, port) => (port === 0 ? led.limit(next, last, 0) : next),
    after(i, dt) {
      // About 3 kΩ at 1 mA; brightens in ~5 ms, fades in ~50 ms.
      const target = DARK + Math.pow(Math.max(0, i) / 1e-3, 0.9) / 3e3;
      dev.state! += (target - dev.state!) * Math.min(1, dt / (target > dev.state! ? 0.005 : 0.05));
    },
  };
  return dev;
}

/** Every net the guitar's signal gets to, and every one in a loop through an amplifying part, which is where an oscillator would be. Signals go both ways through plain parts, but only from input to output of the rest. */
function signalNets({ parts }: Netlist): { heard: Set<number>; loops: Set<number> } {
  const power = [0, ...plusRails({ parts })];
  const ways = (p: NetPart): [number[], number[]][] => {
    const n = p.nets;
    const chip = CHIPS[p.model ?? ""];
    if (chip) return chip.type === "ota" ? [[[n[1], n[2], n[4]], [n[0], n[5]]], ...(chip.follower ? [[[n[0]], [n[5], n[7]]] as [number[], number[]]] : [])] : ["comparator", "divider", "inverter"].includes(chip.type) ? [] : pathsOf(chip).map(([from, to]) => [from, to].map((pins) => (chip.type === "switch" ? [...from, ...to] : pins).map((i) => n[i])) as [number[], number[]]);
    if (p.kind === "U") return isDual(p.model) ? [[[n[1], n[2]], [n[0]]], [[n[4], n[5]], [n[6]]]] : [[[n[1], n[2]], [n[5]]]];
    if (p.kind === "Q") return [[[n[1], n[2]], [n[0], n[2]]]];
    if (p.kind === "J" || p.kind === "M") return [[n, [n[0], n[2]]]];
    if (p.kind === "OPTO") return [[n.slice(2), n.slice(2)]];
    return [[n, n]];
  };
  const all = parts.reduce<[number[], number[]][]>((list, p) => list.concat(ways(p)), []);
  const reach = (start: number[]) => {
    const nets = new Set(start.filter((n) => !power.includes(n)));
    for (let size = -1; size !== nets.size; ) {
      size = nets.size;
      all.forEach(([from, to]) => from.some((n) => nets.has(n)) && to.forEach((n) => power.includes(n) || nets.add(n)));
    }
    return nets;
  };
  const loops = new Set<number>();
  parts.filter((p) => ["Q", "J", "M"].includes(p.kind) || isChip(p.kind)).flatMap(ways).forEach(([from, to]) => to.forEach((out) => {
    const nets = reach([out]);
    if (from.some((n) => n !== out && nets.has(n))) nets.forEach((n) => from.some((i) => i !== out && reach([n]).has(i)) && loops.add(n));
  }));
  return { heard: reach(parts.filter((p) => p.kind === "IN" || p.kind === "RET").map((p) => p.nets[0])), loops };
}

/** What sets a clock chip's speed: the smallest capacitor on OX1, whether OX2 is in use, whether a PNP on OX3 refills it as it drains, and a diode that gives it a head start. */
function timing(p: NetPart, netlist: Netlist) {
  const others = netlist.parts.filter((o) => o.id !== p.id);
  const [cap] = others.filter((o) => o.kind === "C" && o.nets.includes(p.nets[6])).sort((a, b) => a.value! - b.value!);
  const reset = others.find((o) => o.kind === "Q" && others.some((r) => r.kind === "R" && r.nets.includes(p.nets[4]) && r.nets.includes(o.nets[1])));
  const falling = !!BJTS[reset?.model ?? ""]?.pnp;
  const lift = falling ? undefined : others.find((o) => o.kind === "D" && o.nets[1] === p.nets[6]);
  return { cap: cap as NetPart | undefined, bothWays: others.some((o) => o.nets.includes(p.nets[5])), falling, lift };
}

/** Inverts a dense matrix (row-major) with partial pivoting. */
function invert(source: Float64Array, n: number): Float64Array {
  const a = source.slice();
  const inv = new Float64Array(n * n);
  for (let i = 0; i < n; i++) inv[i * n + i] = 1;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r * n + c]) > Math.abs(a[p * n + c])) p = r;
    if (p !== c) {
      for (let k = 0; k < n; k++) {
        [a[p * n + k], a[c * n + k]] = [a[c * n + k], a[p * n + k]];
        [inv[p * n + k], inv[c * n + k]] = [inv[c * n + k], inv[p * n + k]];
      }
    }
    const scale = 1 / a[c * n + c];
    for (let k = 0; k < n; k++) {
      a[c * n + k] *= scale;
      inv[c * n + k] *= scale;
    }
    for (let r = 0; r < n; r++) {
      const f = r === c ? 0 : a[r * n + c];
      if (f === 0) continue;
      for (let k = 0; k < n; k++) {
        a[r * n + k] -= f * a[c * n + k];
        inv[r * n + k] -= f * inv[c * n + k];
      }
    }
  }
  return inv;
}

/** Solves a·x = b in place (b becomes x). */
function solveInPlace(a: Float64Array, b: Float64Array, n: number, swaps?: Uint16Array) {
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(a[r * n + c]) > Math.abs(a[p * n + c])) p = r;
    if (swaps) swaps[c] = p;
    if (p !== c) {
      for (let k = 0; k < n; k++) {
        const t = a[p * n + k];
        a[p * n + k] = a[c * n + k];
        a[c * n + k] = t;
      }
      const t = b[p];
      b[p] = b[c];
      b[c] = t;
    }
    for (let r = c + 1; r < n; r++) {
      const f = a[r * n + c] / a[c * n + c];
      // Kept where the zero would go, for `solveAgain`.
      a[r * n + c] = f;
      if (f === 0) continue;
      for (let k = c + 1; k < n; k++) a[r * n + k] -= f * a[c * n + k];
      b[r] -= f * b[c];
    }
  }
  backwards(a, b, n);
}

function backwards(a: Float64Array, b: Float64Array, n: number) {
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= a[r * n + k] * b[k];
    b[r] = s / a[r * n + r];
  }
}

/** Another right-hand side for the matrix `solveInPlace` last worked through. */
function solveAgain(a: Float64Array, b: Float64Array, n: number, swaps: Uint16Array) {
  for (let c = 0; c < n; c++) {
    const t = b[swaps[c]];
    b[swaps[c]] = b[c];
    b[c] = t;
  }
  for (let r = 1; r < n; r++) {
    let s = b[r];
    for (let k = 0; k < r; k++) s -= a[r * n + k] * b[k];
    b[r] = s;
  }
  backwards(a, b, n);
}

/** Adds to `to` the rows of `table` in `list`, each times its own `amounts`. Four at a time, which is most of the simulator's speed. */
function addRows(to: Float64Array, table: Float64Array, list: Uint16Array, count: number, amounts: Float64Array) {
  const width = to.length;
  let l = 0;
  for (; l + 3 < count; l += 4) {
    const a = amounts[list[l]];
    const b = amounts[list[l + 1]];
    const c = amounts[list[l + 2]];
    const d = amounts[list[l + 3]];
    let p = list[l] * width;
    let q = list[l + 1] * width;
    let r = list[l + 2] * width;
    let s = list[l + 3] * width;
    for (let i = 0; i < width; i++) to[i] += a * table[p++] + b * table[q++] + c * table[r++] + d * table[s++];
  }
  for (; l < count; l++) {
    const amount = amounts[list[l]];
    for (let i = 0, at = list[l] * width; i < width; i++) to[i] += amount * table[at + i];
  }
}

/** Low-pass for 2× oversampling: 63-tap windowed sinc, flat to about 18 kHz at 48 kHz. */
const FIR = (() => {
  const taps = 63;
  const h = Array.from({ length: taps }, (_, i) => {
    const t = i - (taps - 1) / 2;
    const w = 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1));
    const fc = 0.23;
    return w * (t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t));
  });
  const sum = h.reduce((a, b) => a + b, 0);
  return Float64Array.from(h, (x) => x / sum);
})();

/** Runs `step` at twice the sample rate, which keeps distortion's new high notes from folding back down. A `factor` of 1 doesn't. */
export class Oversampler {
  constructor(readonly factor: number) {}
  private readonly up = new Fir();
  private readonly down = new Fir();
  process(input: ArrayLike<number>, step: (x: number) => number): Float32Array {
    const { factor } = this;
    if (factor === 1) return Float32Array.from(input, step);
    const out = new Float32Array(input.length);
    for (let s = 0; s < input.length; s++) {
      for (let o = 0; o < factor; o++) {
        this.up.push(o === 0 ? input[s] * factor : 0);
        this.down.push(step(this.up.read()));
      }
      out[s] = this.down.read();
    }
    return out;
  }
}

/**
 * A jack with a cable in it. The cable behaves like a very short real one: what arrives is a wave the other end
 * sent, and what doesn't fit is reflected. So each pedal loads the other as it would in life, though each is solved alone.
 */
export interface Port {
  id: string;
  a: number;
  b: number;
  /** The wave arriving, volts. */
  wave: number;
  /** The wave the last attempt used. */
  used: number;
  /** The cable's impedance. When it matches the pedal feeding it, what comes back doesn't change what that pedal sends. */
  ohms: number;
}

class Fir {
  private readonly buf = new Float64Array(FIR.length);
  private at = 0;
  push(x: number) {
    this.at = (this.at + 1) % FIR.length;
    this.buf[this.at] = x;
  }
  read() {
    let s = 0;
    for (let i = 0, j = this.at; i < FIR.length; i++, j = j === 0 ? FIR.length - 1 : j - 1) s += FIR[i] * this.buf[j];
    return s;
  }
}

/** The circuit reduced to what Newton needs: the net impedances and how device currents move the ports. */
interface System {
  inverse: Float64Array;
  /** Port voltage per current pushed into a net (nets × ins). */
  pick: Float64Array;
  /** Net voltage per device current (outs × nets). */
  w: Float64Array;
  /** Port voltage per device current (outs × ins, so the inner loop reads straight along it). */
  k: Float64Array;
}

export class Sim {
  readonly probes: Probe[] = [];
  readonly drops: Probe[] = [];
  /** Samples where Newton gave up; the last guess was used. */
  misses = 0;
  /** Nets including the ones inside Darlingtons and companders, which come last and aren't reported. */
  private readonly n: number;
  private readonly shown: number;
  private readonly dt: number;
  private readonly conductances: { a: number; b: number; g: number }[] = [];
  private readonly sources: { a: number; b: number; volts: number; g: number }[] = [];
  private readonly guitars: { a: number; b: number; g: number }[] = [];
  readonly ports: Port[] = [];
  private readonly storage: Storage[] = [];
  private readonly held: Held[] = [];
  private readonly delays: Delay[] = [];
  private readonly nanos: { id: string; nano: Nano; pins: { pin: number; net: number; held: Held }[]; supply: () => number; ground: number; changes: number }[] = [];
  /** What each net's digital changes are passed on to. */
  private readonly wired: Record<number, ((high: boolean) => void)[]> = {};
  private readonly parts: NetPart[];
  private readonly devices: Device[] = [];
  /** Each clock chip's speed, by its id, and which one drives each net. */
  private readonly speeds: Record<string, () => number> = {};
  private readonly clocks: Record<number, Ticks>;
  /** How many of the nets inside parts are taken. */
  private inside = 0;
  /** Currents first, then the voltage drops. */
  private readonly readers: (() => number)[] = [];
  private readonly currents: number;
  private readonly output: Pair | null;
  private system: System;
  private readonly ins: Pair[] = [];
  /** Port voltages with no device current flowing. */
  private readonly open: Float64Array;
  /** Whether `rhs` and `open` already hold this step's currents, for a second attempt. */
  private driven = false;
  private readonly outs: Pair[] = [];
  /** Net voltages; x[0] is ground and stays 0. */
  private readonly x: Float64Array;
  private readonly rhs: Float64Array;
  /** The nets something pushes current into, which is only some of them. */
  private readonly fed: Uint16Array;
  /** Room for `spread` to list the device currents that aren't zero. */
  private readonly flowing: Uint16Array;
  private readonly v: Float64Array;
  /** `v` a step ago. */
  private readonly was: Float64Array;
  private readonly next: Float64Array;
  private readonly i: Float64Array;
  private readonly jac: Float64Array;
  /** Room for `solve` to work on the ports that are on. */
  private readonly small: Float64Array;
  private readonly right: Float64Array;
  private readonly busy: Uint8Array;
  private readonly live: Uint16Array;
  private readonly swaps: Uint16Array;
  private readonly slopes: Float64Array[];
  /** The system `small`, `jac` and `slopes` were last worked out for, while they're still close enough to use again. */
  private solved: System | null = null;
  private liveCount = 0;
  private readonly unused = new Float64Array(64);
  private readonly oversampler: Oversampler;
  private vin = 0;
  private meterTick = 0;
  private meterCount = 0;
  /** Running totals, so that a frame is the average since the one before. */
  private frames: Float64Array[] = [];
  /** Readings to a frame, which lasts about 0.7 ms. */
  private perFrame = 1;
  private sums: Float64Array;
  private squares: Float64Array;
  private lows: Float64Array;
  private highs: Float64Array;

  /** `previous`: the simulation this edit replaces. Charges carry over, so turning a knob doesn't restart the sound. */
  constructor(netlist: Netlist, sampleRate: number, previous?: Sim, oversample = OVERSAMPLE) {
    this.shown = netlist.nets;
    this.parts = netlist.parts;
    this.n = netlist.nets + netlist.parts.filter((p) => (p.kind === "Q" && BJTS[p.model!]?.darlington) || CHIPS[p.model ?? ""]?.type === "compander").length;
    this.clocks = clocksOf(netlist);
    this.dt = 1 / (sampleRate * oversample);
    netlist.parts.forEach((p) => this.add(p, netlist, previous));
    this.currents = this.readers.length;
    const drop = (p: NetPart, label: string, a: number, b: number) => {
      this.drops.push({ partId: p.id, label });
      this.readers.push(() => this.x[a] - this.x[b]);
    };
    netlist.parts.forEach((p) => {
      const [a, b, c] = p.nets;
      if (p.nets.length === 2) drop(p, "Voltage across", a, b);
      if (p.kind === "Q") {
        drop(p, "Base–emitter", b, c);
        drop(p, "Collector–emitter", a, c);
      } else if (p.kind === "J" || p.kind === "M") {
        drop(p, "Gate–source", b, c);
        drop(p, "Drain–source", a, c);
      }
    });
    const out = netlist.parts.find((p) => p.kind === "OUT");
    this.output = out ? [out.nets[0], out.nets[1]] : null;
    for (const d of this.devices) {
      this.ins.push(...d.ins);
      this.outs.push(...d.outs);
    }
    this.open = new Float64Array(this.ins.length);
    this.x = new Float64Array(this.n);
    this.rhs = new Float64Array(this.n);
    this.fed = Uint16Array.from(new Set([...[...this.sources, ...this.guitars, ...this.storage, ...this.ports].flatMap(({ a, b }) => [a, b]), ...this.held.map((h) => h.net)].filter((net) => net !== 0)));
    this.flowing = new Uint16Array(this.outs.length);
    this.v = new Float64Array(this.ins.length);
    this.was = new Float64Array(this.ins.length);
    this.next = new Float64Array(this.ins.length);
    this.i = new Float64Array(this.outs.length);
    this.jac = new Float64Array(this.ins.length ** 2);
    this.small = new Float64Array(this.ins.length ** 2);
    this.right = new Float64Array(this.ins.length);
    this.busy = new Uint8Array(this.ins.length);
    this.live = new Uint16Array(this.ins.length);
    this.swaps = new Uint16Array(this.ins.length);
    this.slopes = this.devices.map((d) => new Float64Array(d.ins.length * d.outs.length));
    this.sums = new Float64Array(this.n + this.readers.length);
    this.perFrame = Math.max(1, Math.round(FRAME / METER_EVERY / this.dt));
    this.squares = new Float64Array(this.sums.length);
    this.lows = new Float64Array(this.sums.length).fill(Infinity);
    this.highs = new Float64Array(this.sums.length).fill(-Infinity);
    this.oversampler = previous?.oversampler ?? new Oversampler(oversample);
    this.system = this.reduce(false);

    if (previous) {
      this.latches(this.system).forEach((yes, e) => this.devices[e].amp && (this.devices[e].amp!.latching = yes));
      this.delays.forEach((d, i) => {
        const old = previous.delays.find((o) => o.id === d.id);
        if (old?.buckets.pulses === d.buckets.pulses) this.delays[i] = Object.assign(d, { buckets: old!.buckets, out: old!.out });
      });
      for (const p of netlist.parts) previous.parts.find((o) => o.id === p.id)?.nets.forEach((net, pin) => (this.x[p.nets[pin]] = previous.x[net]));
      for (const p of this.ports) p.wave = previous.ports.find((o) => o.id === p.id)?.wave ?? 0;
      for (const s of this.storage) {
        const old = previous.storage.find((o) => o.key === s.key && o.inductor === s.inductor);
        if (old) [s.h1, s.h2, s.i] = [old.h1, old.h2, old.i];
      }
      const guesses: Record<string, { device: Device; v: Float64Array }> = {};
      let from = 0;
      for (const o of previous.devices) {
        guesses[o.key] = { device: o, v: previous.v.subarray(from, (from += o.ins.length)) };
      }
      let at = 0;
      for (const d of this.devices) {
        const old = guesses[d.key];
        if (old?.v.length === d.ins.length) {
          this.v.set(old.v, at);
          if (d.state !== undefined) d.state = old.device.state;
          if (d.amp && old.device.amp) [d.amp.h1, d.amp.h2] = [old.device.amp.h1, old.device.amp.h2];
        }
        at += d.ins.length;
      }
    } else {
      this.settle();
      // An oscillator can balance perfectly at rest, like a pencil on its tip. The surge as the power comes on tips a
      // real one, so do the same in loops the guitar doesn't go to, and barely touch the rest or it would pop.
      const { heard, loops } = signalNets(netlist);
      for (const s of this.storage) if (!s.inductor && heard.size) s.h1 = s.h2 += heard.has(s.a) || heard.has(s.b) || !(loops.has(s.a) || loops.has(s.b)) ? 1e-4 : 0.3;
      let at = 0;
      for (const d of this.devices) {
        if (d.amp?.latching) {
          this.v[at] = 0.1;
          d.amp.h1 = d.amp.h2 = 1;
        }
        at += d.ins.length;
      }
    }
    this.was.set(this.v);
  }

  /** What's wrong with an Arduino's sketch, by its id. */
  private get faults(): Record<string, string> {
    return Object.fromEntries(this.nanos.flatMap(({ id, nano }) => (nano.fault ? [[id, nano.fault]] : [])));
  }

  private add(p: NetPart, netlist: Netlist, previous?: Sim) {
    const value = p.value ?? 0;
    const [a, b, c] = p.nets;
    const probe = (label: string, read: () => number) => {
      this.probes.push({ partId: p.id, label });
      this.readers.push(read);
    };
    const resistor = (x: number, y: number, ohms: number, label = "") => {
      const g = 1 / Math.max(CONTACT_OHMS, ohms);
      this.conductances.push({ a: x, b: y, g });
      probe(label, () => (this.x[x] - this.x[y]) * g);
    };
    // `hidden`: a transistor's internal capacitance, not shown to the user.
    const store = (x: number, y: number, amount: number, inductor = false, hidden = false) => {
      const key = `${p.id}:${this.storage.filter((o) => o.key.startsWith(`${p.id}:`)).length}`;
      const s: Storage = { key, a: x, b: y, value: amount, inductor, h1: 0, h2: 0, i: 0 };
      this.storage.push(s);
      if (!hidden) probe("", () => s.i);
    };
    const device = (d: Device) => {
      const at = this.devices.reduce((sum, o) => sum + o.outs.length, 0);
      this.devices.push(d);
      // The solver's op-amp current includes what its own output resistance takes back.
      const own = d.amp ? 1 / OPAMP_OHMS : 0;
      d.labels.forEach((label, j) => probe(label, () => this.i[at + j] - own * this.x[d.outs[j][1]]));
    };
    if (p.cable) {
      const port: Port = { id: p.id, a, b, wave: 0, used: 0, ohms: 10e3 };
      this.ports.push(port);
      const way = p.kind === "OUT" || p.kind === "SEND" ? -1 : 1;
      return probe("", () => (way * (port.used - (this.x[a] - this.x[b]))) / port.ohms);
    }
    switch (p.kind) {
      case "R":
      case "SEND":
      case "OUT":
        return resistor(a, b, value);
      case "C":
        return store(a, b, value);
      case "L":
        return store(a, b, value, true);
      case "POT": {
        const share = taper(p.model, p.pos ?? 0.5);
        resistor(a, b, value * share, "lug 1 – wiper");
        return resistor(b, c, value * (1 - share), "wiper – lug 3");
      }
      case "SW":
        return p.pos ? resistor(b, c, 0, "common – 3") : resistor(a, b, 0, "1 – common");
      case "IN": {
        const g = 1 / Math.max(CONTACT_OHMS, value);
        this.guitars.push({ a, b, g });
        return probe("", () => (this.vin - (this.x[a] - this.x[b])) * g);
      }
      case "RET":
        return resistor(a, b, value);
      case "BAT": {
        const g = 1 / BATTERY_OHMS;
        this.sources.push({ a, b, volts: value, g });
        return probe("supplied", () => (value - (this.x[a] - this.x[b])) * g);
      }
      case "D":
        return device(diode(p.id, a, b, DIODES[p.model!] ?? DIODES["1N4148"]));
      case "Q": {
        const m = BJTS[p.model!] ?? BJTS["2N5088"];
        store(b, a, m.cjc, false, true);
        if (!m.darlington) return device(bjt(p.id, p.nets, m));
        const inside = this.shown + this.inside++;
        const at = this.devices.reduce((sum, o) => sum + o.outs.length, 0);
        this.devices.push(bjt(p.id, [a, b, inside], m), bjt(`${p.id}:2`, [a, inside, c], m));
        probe("collector", () => this.i[at] + this.i[at + 2]);
        return probe("base", () => this.i[at + 1]);
      }
      case "J":
        return device(fet(p.id, p.nets, JFETS[p.model!] ?? JFETS["2N5457"], false));
      case "M": {
        const m = MOSFETS[p.model!] ?? MOSFETS.BS170;
        store(b, c, m.cgs, false, true);
        store(b, a, m.cgd, false, true);
        return device(fet(p.id, p.nets, m, true));
      }
      case "U": {
        const n = p.nets;
        const volts = (net: number) => this.x[net];
        if (CHIPS[p.model!]) return this.chip(p, netlist, device);
        let m = OPAMPS[p.model!] ?? OPAMPS.TL072;
        if (m.comp) {
          const farads = netlist.parts
            .filter((c) => c.kind === "C" && c.nets.includes(n[0]) && c.nets.includes(n[7]))
            .reduce((sum, c) => sum + (c.value ?? 0), 0);
          if (farads) m = { ...m, gbw: (m.gbw * m.comp) / farads, slew: (m.slew * m.comp) / farads };
        }
        if (!m.dual) return device(opamp(`${p.id}a`, "output", [n[2], n[1], n[5], n[6], n[3]], m, this.dt, volts));
        device(opamp(`${p.id}a`, "output A", [n[2], n[1], n[0], n[7], n[3]], m, this.dt, volts));
        return device(opamp(`${p.id}b`, "output B", [n[4], n[5], n[6], n[7], n[3]], m, this.dt, volts));
      }
      case "PT":
      case "ARD":
        return this.chip(p, netlist, device, previous);
      case "OPTO":
        return device(opto(p.id, p.nets));
    }
  }

  private chip(p: NetPart, netlist: Netlist, device: (d: Device) => void, previous?: Sim) {
    const n = p.nets;
    const { type, lines, paths, follower: follows, plus, minus } = CHIPS[p.model!];
    const volts = (net: number) => this.x[net];
    if (type === "ota") {
      device(ota(p.id, [n[2], n[1], follows ? n[0] : n[5], n[4], n[6], n[3]], volts));
      if (follows) device(follower(`${p.id}f`, [n[7], n[0], n[5]], 3e4));
      return;
    }
    const supply = () => volts(n[plus]) - volts(n[minus]);
    if (type === "digipot") {
      const { device: pot, hear } = digipot(p.id, [n[4], n[5], n[6]], CHIPS[p.model!].ohms!);
      (["select", "clock", "data"] as const).forEach((pin, i) => (this.wired[n[i]] ??= []).push((high) => supply() > 2.5 && hear(pin, high)));
      return device(pot);
    }
    if (type === "nano") return this.nano(p, netlist, previous);
    const hold = (pin: number, ohms: number, level: () => number) => this.held.push({ net: n[pin], g: 1 / ohms, volts: () => volts(n[minus]) + level() });
    if (type === "clock") {
      const { cap, bothWays, falling, lift } = timing(p, netlist);
      hold(1, 200, () => supply() / 2);
      hold(3, 200, () => supply() / 2);
      hold(4, 200, () => (falling ? supply() : 0));
      hold(5, 200, supply);
      hold(6, 100, () => supply() / 2);
      hold(7, 200, () => (supply() * 14) / 15);
      this.speeds[p.id] = () => {
        const far = cap ? cap.nets[cap.nets[0] === n[6] ? 1 : 0] : 0;
        const now: Timing = {
          supply: supply(),
          farads: cap?.value ?? 0,
          amps: Math.abs(volts(n[minus]) + supply() / 2 - volts(n[6])) / 100,
          bothWays,
          jump: volts(n[plus]) - volts(far),
          start: lift ? Math.max(0, volts(lift.nets[0]) - volts(n[minus]) - 0.6) : 0,
        };
        return clockRate(now);
      };
      return;
    }
    if (type === "echo") {
      // What each pin sits at, as measured by madbean in the Dragonfish.
      hold(1, 1e3, () => supply() / 2);
      hold(4, 200, () => supply() / 2);
      hold(5, 100, () => supply() / 2);
      hold(6, 1e3, () => supply() * 0.11);
      hold(7, 1e3, () => supply() * 0.17);
      for (const pin of [8, 9, 10]) hold(pin, 5.6e3, () => supply() / 2);
      const filter: Opamp = { about: "", dual: true, low: 0.75, high: 0.75, gbw: 1, slew: 1 };
      device(opamp(`${p.id}a`, "filter 1", [n[1], n[15], n[14], n[0], n[2]], filter, this.dt, volts));
      device(opamp(`${p.id}b`, "filter 2", [n[1], n[12], n[13], n[0], n[2]], filter, this.dt, volts));
      // shortcut: a clean echo, without the real chip's hiss and grit on long delays; add them if delays sound too polite.
      const echo: Delay = {
        id: p.id,
        buckets: new Buckets(1, 1 << 17),
        input: () => (supply() < 3 ? volts(n[minus]) + supply() / 2 : volts(n[14])),
        rate: () => 1 / echoTime(supply() / 2 / Math.max(1e-6, (volts(n[minus]) + supply() / 2 - volts(n[5])) / 100)),
        out: 0,
      };
      this.delays.push(echo);
      this.held.push({ net: n[11], g: 1 / 100, volts: () => echo.out });
      return;
    }
    if (type === "comparator") {
      const farads = rampOf(p, netlist).reduce((sum, c) => sum + (c.value ?? 0), 0);
      if (!farads) return;
      // Held halfway up its ramp, to measure what's filling it; its output is off nearly all the time.
      const top = () => volts(n[1]) - volts(n[minus]);
      const half = () => Math.max(EMPTY, (top() + EMPTY) / 2);
      hold(2, 100, half);
      hold(6, 200, supply);
      this.speeds[p.id] = () => (supply() < 3 ? 0 : rampRate(farads, (volts(n[2]) - volts(n[minus]) - half()) / 100, top()));
      return;
    }
    if (type === "divider" || type === "inverter") {
      // A clock averages half the supply. Otherwise a flip-flop stays put, and an inverter does its job.
      for (const [[from], outs] of paths!)
        outs.forEach((pin, i) => hold(pin, 200, () => (this.clocks[n[pin]] ? supply() / 2 : (type === "divider" ? i === 1 : volts(n[from]) - volts(n[minus]) < supply() / 2) ? supply() : 0)));
      return;
    }
    if (type === "switch") {
      const high = (pin: number) => volts(n[pin]) - volts(n[minus]) > supply() / 2;
      const used = (pin: number) => netlist.parts.some((o) => o !== p && o.nets.includes(n[pin]));
      paths!.forEach(([[x, y], [common]], i) => used(common) && (used(x) || used(y)) && device(analogSwitch(`${p.id}${"abc"[i]}`, "ABC"[i], [n[x], n[y], n[common]], () => (supply() < 2 || high(5) ? -1 : Number(high(10 - i))))));
      return;
    }
    if (type === "compander") {
      const reference = this.shown + this.inside++;
      const amp: Opamp = { about: "", dual: true, low: 1, high: 1, gbw: 1, slew: 0.5 };
      const joined = (a: number, b: number, ohms: number) => this.conductances.push({ a, b, g: 1 / ohms });
      this.held.push({ net: reference, g: 1, volts: () => (supply() < 3 ? 0 : volts(n[minus]) + 1.8) });
      for (const pin of [7, 8]) hold(pin, 10e3, () => 1.8);
      [[0, 1, 2, 4, 5, 6], [15, 14, 13, 11, 10, 9]].forEach((pins, i) => {
        const [cap, detector, cell, inverting, twenty, out] = pins.map((pin) => n[pin]);
        joined(detector, reference, 10e3);
        joined(cell, reference, 20e3);
        joined(twenty, inverting, 20e3);
        joined(inverting, n[minus], 30e3);
        // What flows into the detector, turned one way and averaged by the capacitor across a 10 kΩ inside. Never quite nothing.
        this.held.push({ net: cap, g: 1 / 10e3, volts: () => volts(n[minus]) + Math.hypot(volts(detector) - volts(reference), 3e-4) });
        device(gainCell(`${p.id}${"ab"[i]}g`, [cell, reference], inverting, () => volts(cap) - volts(n[minus])));
        device(opamp(`${p.id}${"ab"[i]}`, `output ${i + 1}`, [reference, inverting, out, n[plus], n[minus]], amp, this.dt, volts));
      });
      return;
    }
    lines!.forEach((line, i) => {
      const [a, b] = line.clocks.map((pin) => n[pin]);
      const ticks = a !== b && this.clocks[a]?.from === this.clocks[b]?.from ? this.clocks[a] : undefined;
      const delay: Delay = {
        id: i ? `${p.id}:${i + 1}` : p.id,
        buckets: new Buckets(line.stages / 2, line.stages > 1024 ? 1 << 17 : 1 << 14),
        input: () => volts(n[minus]) + (supply() < 3 ? 0 : squash(volts(n[line.input]) - volts(n[minus]), supply(), line)),
        rate: () => (ticks ? this.speeds[ticks.from.id]() / ticks.slower : 0),
        out: 0,
      };
      this.delays.push(delay);
      // Its output transistors can only pull up, but the resistor to ground they always have does the rest. An unused one goes to the supply.
      for (const pin of line.outs) if (n[pin] !== n[plus]) this.held.push({ net: n[pin], g: 1 / 1e3, volts: () => delay.out });
    });
  }

  /** An Arduino. The one before carries on where it was, unless its sketch has changed. */
  // shortcut: what its pins give comes from nowhere, not from VIN, so battery current leaves it out. A real one takes about 20 mA more.
  private nano(p: NetPart, netlist: Netlist, previous?: Sim) {
    const n = p.nets;
    const code = p.code ?? STARTER;
    const old = previous?.nanos.find((o) => o.id === p.id && o.nano.code === code);
    const nano = old?.nano ?? new Nano(code);
    const used = (pin: number) => netlist.parts.some((o) => o !== p && o.nets.includes(n[pin]));
    const volts = (net: number) => this.x[net];
    const [five, ground, vin] = [n[26], n[28], n[29]];
    this.conductances.push({ a: n[3], b: ground, g: 1 / 0.1 });
    // Its regulator needs about a volt to work with.
    if (used(29)) this.held.push({ net: five, g: 1 / 0.5, volts: () => volts(ground) + Math.min(5, Math.max(0, volts(vin) - volts(ground) - 1)) });
    const supply = () => volts(five) - volts(ground);
    if (used(16)) this.held.push({ net: n[16], g: 1, volts: () => volts(ground) + Math.min(3.3, supply()) });
    // Pins 1 and 2 are D1 and D0, 5 to 16 are D2 to D13, and 19 to 26 are A0 to A7.
    const places = [[1, 0], [0, 1], ...Array.from({ length: 12 }, (_, i) => [i + 4, i + 2]), ...Array.from({ length: 8 }, (_, i) => [i + 18, i + 14])];
    const pins = places.filter(([leg]) => used(leg)).map(([leg, pin]) => {
      const held: Held = { net: n[leg], g: 0, volts: () => volts(ground) + supply() * (nano.modes[pin] === 1 ? nano.levels[pin] : 1) };
      this.held.push(held);
      const label = CHIPS[p.model!].pins[leg][0];
      this.probes.push({ partId: p.id, label });
      this.readers.push(() => held.g * (held.volts() - volts(held.net)));
      return { pin, net: n[leg], held };
    });
    nano.onWrite = (pin, high) => pins.forEach((o) => o.pin === pin && this.wired[o.net]?.forEach((tell) => tell(high)));
    this.nanos.push({ id: p.id, nano, pins, supply, ground, changes: -1 });
    this.modes();
  }

  /** Sets how firmly each Arduino pin holds on, going by its mode. Whether any changed. */
  private modes(): boolean {
    const changed = this.nanos.filter((o) => o.changes !== o.nano.changes);
    changed.forEach((o) => {
      o.changes = o.nano.changes;
      // About 40 Ω when driving, and 35 kΩ pulled up.
      o.pins.forEach(({ pin, held }) => (held.g = [0, 1 / 40, 1 / 35e3][o.nano.modes[pin]]));
    });
    return changed.length > 0;
  }

  /** Lets the Arduinos' sketches catch up with the circuit. */
  private think(seconds: number) {
    for (const { nano, pins, supply, ground } of this.nanos) {
      const whole = supply();
      for (const { pin, net } of pins) nano.volts[pin] = whole > 0 ? (this.x[net] - this.x[ground]) / whole : 0;
      nano.step(seconds, whole);
    }
  }

  /** `dc`: capacitors open, inductors shorted (the resting state). */
  private reduce(dc: boolean): System {
    const m = this.n - 1; // ground is not an unknown
    const g = new Float64Array(m * m);
    const stamp = (a: number, b: number, value: number) => {
      if (a) g[(a - 1) * m + a - 1] += value;
      if (b) g[(b - 1) * m + b - 1] += value;
      if (a && b) {
        g[(a - 1) * m + b - 1] -= value;
        g[(b - 1) * m + a - 1] -= value;
      }
    };
    for (let net = 1; net < this.n; net++) stamp(net, 0, GMIN);
    for (const r of this.conductances) stamp(r.a, r.b, r.g);
    for (const s of this.sources) stamp(s.a, s.b, s.g);
    for (const s of this.guitars) stamp(s.a, s.b, s.g);
    for (const p of this.ports) stamp(p.a, p.b, 1 / p.ohms);
    for (const h of this.held) stamp(h.net, 0, h.g);
    for (const o of this.devices) if (o.amp) stamp(o.outs[0][1], 0, 1 / OPAMP_OHMS);
    for (const s of this.storage) {
      if (dc) stamp(s.a, s.b, s.inductor ? 1 / CONTACT_OHMS : 0);
      else stamp(s.a, s.b, this.companion(s));
    }
    const small = invert(g, m);
    // Put the ground row and column (zeros) back so net numbers index directly.
    const { n } = this;
    const inverse = new Float64Array(n * n);
    for (let r = 1; r < n; r++) for (let c = 1; c < n; c++) inverse[r * n + c] = small[(r - 1) * m + c - 1];
    const q = this.outs.length;
    const w = new Float64Array(n * q);
    for (let r = 0; r < n; r++) this.outs.forEach(([a, b], j) => (w[j * n + r] = inverse[r * n + b] - inverse[r * n + a]));
    const k = new Float64Array(this.ins.length * q);
    this.ins.forEach(([a, b], r) => {
      for (let j = 0; j < q; j++) k[j * this.ins.length + r] = w[j * n + a] - w[j * n + b];
    });
    const pick = new Float64Array(this.ins.length * n);
    this.ins.forEach(([a, b], r) => {
      for (let c = 0; c < n; c++) pick[c * this.ins.length + r] = inverse[a * n + c] - inverse[b * n + c];
    });
    return { inverse, pick, w, k };
  }

  /** The conductance a capacitor or inductor looks like for one time step. */
  private companion(s: Storage) {
    return s.inductor ? this.dt / (1.5 * s.value) : (1.5 * s.value) / this.dt;
  }

  /** Port voltages from the currents pushed in (this.rhs), before the devices have their say. */
  private drive(sys: System) {
    this.open.fill(0);
    addRows(this.open, sys.pick, this.fed, this.fed.length, this.rhs);
  }

  /** Every net's voltage, from the currents pushed in and the device currents found by `solve`. */
  private spread(sys: System) {
    const { x, rhs, i, flowing } = this;
    x.fill(0);
    // The matrix is symmetric, so its rows serve as columns.
    addRows(x, sys.inverse, this.fed, this.fed.length, rhs);
    let count = 0;
    for (let j = 0; j < i.length; j++) if (i[j] !== 0) flowing[count++] = j;
    addRows(x, sys.w, flowing, count, i);
  }

  /** Newton's method: finds the device currents, starting from the last ones. `slack` loosens how exactly. */
  private solve(sys: System, maxIterations: number, slack = 1): boolean {
    const { open, v, next, i, jac, small, right, busy, live, swaps, devices, slopes } = this;
    const { k } = sys;
    const m = open.length;
    if (m === 0) return true;
    let settled = false;
    let b = this.liveCount;
    /** The furthest any port moved on the last pass. */
    let moved = Infinity;
    for (let pass = 0; pass < maxIterations && !settled; pass++) {
      // Working out the matrix is most of the effort, and one from a moment ago finds the same answer.
      const again = this.solved === sys;
      // It closes in more slowly, though, so a step this small has to be smaller still to be the last.
      const near = again ? slack * 0.1 : slack;
      for (let r = 0; r < m; r++) next[r] = open[r];
      if (!again) busy.fill(0);
      for (let e = 0, vo = 0, io = 0; e < devices.length; e++) {
        const d = devices[e];
        const slope = slopes[e];
        const mi = d.ins.length;
        const qo = d.outs.length;
        d.eval(v, vo, i, io, again ? this.unused : slope);
        for (let o = 0; o < qo; o++) {
          let straight = i[io + o];
          for (let c = 0; c < mi; c++) straight -= slope[o * mi + c] * v[vo + c];
          const row = (io + o) * m;
          for (let r = 0; r < m; r++) next[r] += k[row + r] * straight;
          if (again) continue;
          for (let c = 0; c < mi; c++) {
            const s = slope[o * mi + c];
            // Too little to change anything: a part that's off.
            if (s < 1e-13 && s > -1e-13) continue;
            if (!busy[vo + c]) {
              busy[vo + c] = 1;
              for (let r = 0, at = vo + c; r < m; r++, at += m) jac[at] = 0;
            }
            for (let r = 0, at = vo + c; r < m; r++, at += m) jac[at] -= k[row + r] * s;
          }
        }
        vo += mi;
        io += qo;
      }
      // Ports that are off affect no others, so solve for the rest and read these off afterwards.
      if (!again) {
        b = 0;
        for (let r = 0; r < m; r++) if (busy[r]) live[b++] = r;
        for (let r = 0; r < b; r++) {
          for (let c = 0; c < b; c++) small[r * b + c] = jac[live[r] * m + live[c]];
          small[r * b + r] += 1;
        }
      }
      for (let r = 0; r < b; r++) right[r] = next[live[r]];
      if (again) solveAgain(small, right, b, swaps);
      else solveInPlace(small, right, b, swaps);
      for (let r = 0; r < m; r++) if (!busy[r]) for (let c = 0; c < b; c++) next[r] -= jac[r * m + live[c]] * right[c];
      for (let r = 0; r < b; r++) next[live[r]] = right[r];
      settled = true;
      let limits = false;
      let most = 0;
      for (let e = 0, vo = 0, io = 0; e < devices.length; e++) {
        const d = devices[e];
        const mi = d.ins.length;
        for (let c = 0; c < mi; c++) {
          const limited = d.limit(next[vo + c], v[vo + c], c);
          const step = limited - v[vo + c];
          // A junction that's off passes nothing worth settling.
          const off = d.off !== undefined && limited < d.off && v[vo + c] < d.off;
          if (limited !== next[vo + c]) limits = true;
          if (!off) most = Math.max(most, Math.abs(step));
          if (limited !== next[vo + c] || !(off || Math.abs(step) < d.tolerance * near)) settled = false;
          for (let o = 0; o < d.outs.length; o++) i[io + o] += slopes[e][o * mi + c] * step;
          v[vo + c] = Number.isFinite(limited) ? limited : 0;
        }
        vo += mi;
        io += d.outs.length;
      }
      // Only while each pass gets much closer than the one before; the resting point always starts afresh.
      this.solved = sys === this.system && !limits && (settled || most < 1e-3 || (!again && most < 0.02)) && (settled || !again || most < moved * 0.2) ? sys : null;
      this.liveCount = b;
      moved = most;
    }
    return settled;
  }

  private hold() {
    for (const h of this.held) this.push(h.net, 0, h.volts() * h.g);
  }

  private push(a: number, b: number, current: number) {
    this.rhs[a] += current;
    this.rhs[b] -= current;
  }

  /** Which op-amps have their output feeding their + input more than their − one. */
  private latches(sys: System): boolean[] {
    let port = 0;
    let out = 0;
    return this.devices.map((d) => {
      const yes = !!d.amp && sys.k[out * this.ins.length + port] > 0;
      port += d.ins.length;
      out += d.outs.length;
      return yes;
    });
  }

  /** Finds the resting point: the battery is turned up in steps so Newton always starts close. */
  private settle() {
    let sys = this.reduce(true);
    // One that feeds itself has no resting point at full gain, as it swings to one side; keep it halfway instead.
    const latched = this.latches(sys);
    this.devices.forEach((d, e) => d.amp && ((d.amp.still = true), (d.amp.latching = latched[e])));
    // Chips read their supplies from the step before, so go on until those have caught up.
    for (let n = 1; n <= 40; n++) {
      const step = Math.min(n, 20);
      this.rhs.fill(0);
      this.hold();
      for (const s of this.sources) this.push(s.a, s.b, (s.volts * s.g * step) / 20);
      this.devices.forEach((d, e) => d.amp && (d.amp.gain = latched[e] ? 1 : Math.pow(OPAMP_GAIN, step / 20)));
      this.drive(sys);
      if (!this.solve(sys, 400)) this.misses++;
      this.remember(1);
      this.spread(sys);
      for (const d of this.delays) d.out = d.input();
      // One round of PWM at a time, so its average is what shows.
      if (n > 20) this.think(1 / 490.2);
      if (this.modes()) sys = this.reduce(true);
    }
    if (this.nanos.length) this.system = this.reduce(false);
    for (const d of this.delays) d.buckets.fill(d.out);
    const playing = this.latches(this.system);
    this.devices.forEach((d, e) => d.amp && ((d.amp.still = false), (d.amp.latching = playing[e])));
    for (const s of this.storage) {
      const v = this.x[s.a] - this.x[s.b];
      s.i = s.inductor ? v / CONTACT_OHMS : 0;
      s.h1 = s.h2 = s.inductor ? s.i : v;
    }
    return sys;
  }

  /** Lets the parts with memory note where they ended up. */
  private remember(dt: number) {
    for (let e = 0, vo = 0, io = 0; e < this.devices.length; e++) {
      const d = this.devices[e];
      d.after?.(this.i[io], dt, this.v, vo);
      vo += d.ins.length;
      io += d.outs.length;
    }
  }

  /** What a cable sees looking into this jack over one step, with every curve replaced by its slope. */
  impedance(p: Port): number {
    this.solved = null;
    for (let e = 0, vo = 0, io = 0; e < this.devices.length; e++) {
      const d = this.devices[e];
      d.eval(this.v, vo, this.i, io, this.slopes[e]);
      vo += d.ins.length;
      io += d.outs.length;
    }
    const whole = this.nudged(this.system, p.a);
    return 1 / Math.max(1e-7, 1 / whole - 1 / p.ohms);
  }

  /** Call after changing a cable's impedance. */
  recable() {
    this.system = this.reduce(false);
  }

  /** The wave leaving down a cable. */
  sent(p: Port): number {
    const { n, rhs, i } = this;
    const { inverse, w } = this.system;
    const q = i.length;
    let volts = 0;
    for (let c = 1; c < n; c++) volts += (inverse[p.a * n + c] - inverse[p.b * n + c]) * rhs[c];
    for (let j = 0; j < q; j++) volts += (w[j * n + p.a] - w[j * n + p.b]) * i[j];
    return 2 * volts - p.used;
  }

  /** One oversampled step: guitar volts in, output volts out. */
  step(vin: number): number {
    if (!this.attempt(vin)) this.misses++;
    this.commit();
    return this.out;
  }

  /**
   * Works out the next step without moving on to it, so it can be done again once the pedals on its cables have
   * answered. `slack` above 1: a rough one that will be.
   */
  attempt(vin: number, slack = 1): boolean {
    const { open, system } = this;
    if (!this.driven) {
      this.driven = true;
      this.vin = vin;
      this.rhs.fill(0);
      for (const s of this.sources) this.push(s.a, s.b, s.volts * s.g);
      for (const s of this.guitars) this.push(s.a, s.b, vin * s.g);
      this.hold();
      for (const s of this.storage) this.push(s.a, s.b, this.history(s));
      for (const p of this.ports) this.push(p.a, p.b, (p.used = p.wave) / p.ohms);
      this.drive(system);
      // Start from where each port is heading, which is usually close enough to finish in one pass.
      const { v, was } = this;
      for (let r = 0; r < v.length; r++) {
        const now = v[r];
        // Not across a sharp edge, where the guess would be worse than none.
        if (Math.abs(now - was[r]) < 0.02) v[r] += now - was[r];
        was[r] = now;
      }
    } else {
      for (const p of this.ports) {
        const change = (p.wave - p.used) / p.ohms;
        p.used = p.wave;
        this.push(p.a, p.b, change);
        for (let r = 0; r < open.length; r++) open[r] += (system.pick[p.a * open.length + r] - system.pick[p.b * open.length + r]) * change;
      }
    }
    return this.solve(system, MAX_ITERATIONS, slack);
  }

  private history(s: Storage) {
    return s.inductor ? -(2 * s.h1 - 0.5 * s.h2) / 1.5 : ((2 * s.h1 - 0.5 * s.h2) * s.value) / this.dt;
  }

  /** Moves on to the step just worked out. */
  commit() {
    this.driven = false;
    this.spread(this.system);
    for (const s of this.storage) {
      const v = this.x[s.a] - this.x[s.b];
      s.i = this.companion(s) * v - this.history(s);
      s.h2 = s.h1;
      s.h1 = s.inductor ? s.i : v;
    }
    this.remember(this.dt);
    if (this.nanos.length) {
      this.think(this.dt);
      // shortcut: works the whole circuit out again, so a sketch that keeps changing pinMode is slow; give those pins devices of their own if one needs to.
      if (this.modes()) this.recable();
    }
    for (const d of this.delays) d.out = d.buckets.step(d.input(), d.rate() * this.dt);
    if (++this.meterTick === METER_EVERY) {
      this.meterTick = 0;
      this.meterCount++;
      for (let j = 0; j < this.sums.length; j++) {
        const y = j < this.n ? this.x[j] : this.readers[j - this.n]();
        this.sums[j] += y;
        this.squares[j] += y * y;
        if (y < this.lows[j]) this.lows[j] = y;
        if (y > this.highs[j]) this.highs[j] = y;
      }
      if (this.meterCount % this.perFrame === 0) this.frames.push(this.sums.slice());
    }
  }

  /** A net's voltage to ground now, or 0 if there's no such net. */
  volts(net: number): number {
    return net >= 0 && net < this.shown ? this.x[net] : 0;
  }

  get out(): number {
    return this.output ? this.x[this.output[0]] - this.x[this.output[1]] : 0;
  }

  /** Runs guitar volts through the circuit; returns output volts. */
  process(input: ArrayLike<number>): Float32Array {
    return this.oversampler.process(input, (x) => this.step(x));
  }

  /** Averages and extremes since the last call. */
  read(): Readings {
    const count = Math.max(1, this.meterCount);
    const all = Array.from(this.sums, (sum, j) => {
      const dc = sum / count;
      return { dc, rms: Math.sqrt(Math.max(0, this.squares[j] / count - dc * dc)), lo: this.lows[j], hi: this.highs[j] };
    });
    const { frames, perFrame } = this;
    this.frames = [];
    const seen = (j: number) => Float32Array.from(frames, (total, f) => (total[j] - (f ? frames[f - 1][j] : 0)) / perFrame);
    const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => seen(from + i));
    const film = frames.length > 1 && { nets: range(0, this.shown), currents: range(this.n, this.currents), seconds: frames.length * perFrame * METER_EVERY * this.dt };
    this.sums.fill(0);
    this.squares.fill(0);
    this.lows.fill(Infinity);
    this.highs.fill(-Infinity);
    this.meterCount = 0;
    return { ...this.sorted(all), ...(film && { film }) };
  }

  private sorted(all: Reading[]): Readings {
    const drops = this.n + this.currents;
    return { nets: all.slice(0, this.shown), currents: all.slice(this.n, drops), across: all.slice(drops), ...(this.nanos.some(({ nano }) => nano.fault) && { faults: this.faults }) };
  }

  /** The circuit at rest, and the resistance each net shows to ground (what you'd get by nudging it). */
  resting(): Readings & { ohms: number[] } {
    const sys = this.settle();
    const still = (dc: number) => ({ dc, rms: 0, lo: dc, hi: dc });
    const readings = this.sorted([...Array.from(this.x), ...this.readers.map((read) => read())].map(still));
    return { ...readings, ohms: readings.nets.map((_, net) => this.nudged(sys, net)) };
  }

  /** How far a net moves when 1 A is pushed into it, with every curve replaced by its slope: its resistance to ground. */
  private nudged(sys: System, net: number): number {
    if (net === 0) return 0;
    const m = this.ins.length;
    const { n } = this;
    const dv = Float64Array.from(this.ins, ([a, b]) => sys.inverse[a * n + net] - sys.inverse[b * n + net]);
    const jac = new Float64Array(m * m);
    for (let r = 0; r < m; r++) jac[r * m + r] = 1;
    this.eachSlope((o, c, slope) => {
      for (let r = 0; r < m; r++) jac[r * m + c] -= sys.k[o * m + r] * slope;
    });
    solveInPlace(jac, dv, m);
    let v = sys.inverse[net * n + net];
    this.eachSlope((o, c, slope) => (v += sys.w[o * n + net] * slope * dv[c]));
    return v;
  }

  private eachSlope(visit: (out: number, port: number, slope: number) => void) {
    for (let e = 0, vo = 0, io = 0; e < this.devices.length; e++) {
      const d = this.devices[e];
      for (let o = 0; o < d.outs.length; o++)
        for (let c = 0; c < d.ins.length; c++) visit(io + o, vo + c, this.slopes[e][o * d.ins.length + c]);
      vo += d.ins.length;
      io += d.outs.length;
    }
  }
}
