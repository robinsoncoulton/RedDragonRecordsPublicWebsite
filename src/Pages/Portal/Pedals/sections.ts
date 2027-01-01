// Splits a pedal into the stages it's built from, going by what joins what. Transistors, op-amps and chips each anchor
// a stage; resistors, capacitors and knobs go with the one they serve, or make a stage of their own between two.
// It's a reading of the wiring, not a published list, so an unusual circuit can come out with a plain name.

import type { Readings } from "./engine";
import { CHIPS, isDual, pathsOf } from "./library";
import { isChip } from "./parts";
import { NetPart, Netlist, plusRails } from "./netlist";

export interface Section {
  name: string;
  about: string;
  parts: string[];
  kind: string;
  /** The nets the guitar's signal comes in by and leaves by, for stages where comparing the two says something. */
  through?: [number, number];
}

/** A hue for each section in turn, far from the last one's. Clear of red and green, which mean selected and joined. */
export const hueOf = (i: number) => {
  const along = ((i * 0.618) % 1) * 235;
  return Math.round(along < 75 ? 20 + along : 100 + along);
};

/** One thing that amplifies: a transistor, a chip, or half of a dual op-amp. */
interface Unit {
  part: NetPart;
  type: "transistor" | "opamp" | "ota" | "bbd" | "clock" | "compander" | "switch" | "nano" | "digipot";
  ins: number[];
  outs: number[];
  /** An op-amp's inputs. */
  plus: number;
  minus: number;
}

/** Parts joined to each other at places nothing else touches. */
interface Clump {
  parts: NetPart[];
  nets: Set<number>;
}

/** Stages that do something to the size of the signal there and then, rather than move it about or move by themselves. */
const STEADY = ["Buffer", "Gain stage", "Clipping stage", "Clipping diodes", "Low-pass filter", "High-pass filter", "Tone network", "Controls", "Coupling"];
/** From the first of these on, the signal changes by itself, so one measurement says little. */
const MOVING = ["Delay line", "Phase shifter", "Swept filter", "Variable gain", "Compander", "Switching", "Arduino"];

type Kind = keyof typeof ABOUT;
const ABOUT = {
  "Power": "Feeds everything else, and keeps noise out of it.",
  "Bias voltage": "Makes the steady middle voltage the signal swings around.",
  "Buffer": "Passes the signal on at the same size, but strong enough to drive what follows.",
  "Gain stage": "Makes the signal bigger.",
  "Clipping stage": "Makes the signal bigger, then flattens its peaks. This is where the distortion comes from.",
  "Clipping diodes": "Flatten the peaks of the wave.",
  "Low-pass filter": "Takes off treble.",
  "High-pass filter": "Takes out bass.",
  "Wah filter": "Picks out one narrow band of the sound. Moving it is the wah.",
  "Swept filter": "Picks out one band of the sound, which moves as something else controls it.",
  "Band filter": "Picks out one band of the sound.",
  "Control stage": "Steers the effect. The guitar's signal doesn't pass through it.",
  "Regulator": "Makes a lower, steady supply for a chip that can't take the full battery.",
  "Phase shifter": "Shifts the timing of some notes more than others. Mixed with the original, that leaves notches that move.",
  "Mixer": "Adds signals together.",
  "Oscillator": "Swings up and down by itself, which is what makes the effect move.",
  "Trigger": "Flips between fully high and fully low.",
  "Variable gain": "Its gain is turned up and down by another part of the pedal.",
  "Delay line": "Holds the signal back, by anything from a few thousandths of a second to half a second.",
  "Clock": "Ticks for the delay line. Faster ticks make a shorter delay.",
  "Compander": "Squeezes loud and soft closer together before a noisy stage, or pulls them apart again after it.",
  "Arduino": "Runs the sketch, which reads some pins and works others.",
  "Digital pot": "A knob the Arduino turns.",
  "Switching": "Changes how the rest is joined, worked by voltages.",
  "Level detector": "Follows how hard you play.",
  "Sweep control": "Carries the movement to the parts that make the effect.",
  "Tone network": "Shapes treble and bass.",
  "Controls": "Knobs between two stages.",
  "Coupling": "Carries the signal between stages.",
};

export function sectionsOf(netlist: Netlist, rest: Pick<Readings, "nets">): Section[] {
  const { parts } = netlist;
  const volts = (net: number) => rest.nets[net]?.dc ?? 0;
  const plus = plusRails(netlist);
  const isPower = (net: number) => net === 0 || plus.includes(net) || batteries.some((b) => b.nets.includes(net));
  const batteries = parts.filter((p) => p.kind === "BAT");
  const at = (net: number) => parts.filter((p) => p.nets.includes(net));
  const passive = (p: NetPart) => ["R", "C", "L", "POT", "D", "SW", "OPTO"].includes(p.kind);

  const units: Unit[] = [];
  /** Transistors with no steady voltage across them, worked as resistors by their gates or bases. */
  const variable = new Set<NetPart>();
  parts.forEach((part) => {
    const n = part.nets;
    const add = (type: Unit["type"], ins: number[], outs: number[], plusIn = -1, minusIn = -1) => units.push({ part, type, ins, outs, plus: plusIn, minus: minusIn });
    if (["Q", "J", "M"].includes(part.kind)) {
      if (Math.abs(volts(n[0]) - volts(n[2])) < 0.05 && (part.kind === "J" || Math.abs(volts(n[0])) < 0.05)) variable.add(part);
      else add("transistor", [n[1]], [n[0], n[2]].filter((x) => !isPower(x)));
    } else if (isChip(part.kind)) {
      const chip = CHIPS[part.model ?? ""];
      if (chip?.lines) chip.lines.filter((l) => at(n[l.input]).length > 1).forEach((l) => add("bbd", [n[l.input]], l.outs.map((o) => n[o]).filter((o) => !isPower(o))));
      else if (chip?.type === "echo") {
        add("bbd", [n[14]], [n[11]]);
        [[14, 15], [13, 12]].filter(([out]) => at(n[out]).some((p) => p !== part)).forEach(([out, minus]) => add("opamp", n[minus] === n[out] ? [] : [n[minus]], [n[out]], n[1], n[minus]));
      }
      else if (chip?.type === "digipot") add("digipot", [n[4], n[6]].filter((i) => !isPower(i)), [n[5]]);
      else if (chip?.type === "clock") add("clock", [n[6]], [n[1], n[3]]);
      else if (chip && chip.type !== "ota") {
        const type = chip.type === "switch" || chip.type === "compander" || chip.type === "nano" ? chip.type : "clock";
        // shortcut: a switch counts as going from X and Y to its common, so one used the other way round may be put in an odd place.
        pathsOf(chip).filter(([, outs]) => outs.some((o) => at(n[o]).length > 1)).forEach(([ins, outs]) => add(type, ins.map((i) => n[i]).filter((i) => !isPower(i)), outs.map((o) => n[o])));
      }
      else if (chip) add("ota", [n[1], n[2], n[4]], chip.follower ? [n[0], n[5]] : [n[5]], n[2], n[1]);
      else (isDual(part.model) ? [[0, 1, 2], [6, 5, 4]] : [[5, 1, 2]]).filter(([out]) => at(n[out]).length > 1).forEach(([out, minus, pos]) => add("opamp", n[minus] === n[out] ? [n[pos]] : [n[minus], n[pos]], [n[out]], n[pos], n[minus]));
    }
  });

  // The bias voltage: fed from + by a resistor, held by a big capacitor or a Zener, and carrying no signal.
  const outputs = units.flatMap((u) => (u.type === "transistor" ? [u.part.nets[0]] : u.outs));
  const transistorAt = (net: number) => at(net).some((p) => ["Q", "J", "M"].includes(p.kind) && !variable.has(p));
  const quiet = new Set<number>();
  const biasParts = new Set<NetPart>();
  const holds = (p: NetPart, net: number) => p.nets.includes(net) && ((p.kind === "C" && p.value! >= 1e-6) || (p.kind === "D" && /Zener/.test(p.model ?? ""))) && p.nets.some(isPower);
  for (let net = 1; net < netlist.nets; net++) {
    if (isPower(net)) continue;
    const here = at(net);
    const buffered = units.find((u) => u.type === "opamp" && u.outs[0] === net && u.minus === net && quiet.has(u.plus));
    const feeds = here.filter((p) => ["R", "POT"].includes(p.kind) && p.nets.some((n) => plus.includes(n)));
    if (outputs.includes(net) && !buffered) continue;
    if (!buffered && !(feeds.length && here.some((p) => holds(p, net)) && here.filter((p) => !p.nets.some(isPower)).length > 0)) continue;
    // One transistor's own bias belongs to its stage.
    const users = here.filter((p) => !(p.nets.some(isPower) && passive(p)));
    if (users.length < 3 && transistorAt(net)) continue;
    quiet.add(net);
    here.filter((p) => passive(p) && p.nets.every((n) => n === net || isPower(n))).forEach((p) => biasParts.add(p));
  }
  const still = (net: number) => isPower(net) || quiet.has(net);

  const powerParts = parts.filter((p) => p.kind === "BAT" || (passive(p) && p.nets.every((n) => isPower(n))));
  const gates = new Set(Array.from(variable).map((p) => p.nets[1]));
  const pins = new Set<number>([...units.flatMap((u) => [...u.ins, ...u.outs]), ...Array.from(gates)].filter((n) => !still(n)));

  // Passive parts that meet where no pin does belong together.
  /** A part's nets that carry signal; an optocoupler goes by its resistor and a variable transistor by its channel. */
  const ends = (p: NetPart) => (p.kind === "OPTO" ? p.nets.slice(2) : variable.has(p) ? [p.nets[0], p.nets[2]] : p.nets).filter((n) => !still(n));
  const loose = parts.filter((p) => (passive(p) || variable.has(p)) && !biasParts.has(p) && !powerParts.includes(p));
  const clumps: Clump[] = [];
  const seen = new Set<NetPart>();
  loose.forEach((first) => {
    if (seen.has(first)) return;
    const clump: Clump = { parts: [first], nets: new Set(ends(first)) };
    seen.add(first);
    for (let i = 0; i < clump.parts.length; i++)
      ends(clump.parts[i]).filter((n) => !pins.has(n)).forEach((n) =>
        loose.filter((p) => !seen.has(p) && ends(p).includes(n)).forEach((p) => {
          seen.add(p);
          clump.parts.push(p);
          ends(p).forEach((e) => clump.nets.add(e));
        })
      );
    clumps.push(clump);
  });

  const feedsIn = (c: Clump, u: Unit) => u.ins.some((n) => c.nets.has(n));
  const feedsOut = (c: Clump, u: Unit) => u.outs.some((n) => c.nets.has(n));
  /** Which units belong to one stage. */
  const group = new Map<Unit, Unit>();
  const lead = (u: Unit): Unit => (group.get(u) && group.get(u) !== u ? lead(group.get(u)!) : u);
  const merge = (a: Unit, b: Unit) => lead(a) !== lead(b) && group.set(lead(b), lead(a));
  // Whether the guitar's signal gets to a net, and in how many steps.
  const far: number[] = [];
  const queue = ["IN", "RET"].flatMap((kind) => parts.filter((p) => p.kind === kind).map((p) => p.nets[0]));
  queue.forEach((n) => (far[n] = 0));
  while (queue.length) {
    const net = queue.shift()!;
    const next = [
      ...units.filter((u) => u.ins.includes(net) && !(u.type === "ota" && u.part.nets[4] === net)).flatMap((u) => u.outs),
      // An op-amp holds its output, so nothing gets into it from there.
      ...loose.filter((p) => ends(p).includes(net)).flatMap(ends).filter((n) => !units.some((u) => u.type === "opamp" && u.outs.includes(n))),
    ];
    next.filter((n) => !still(n) && far[n] === undefined).forEach((n) => {
      far[n] = far[net] + 1;
      queue.push(n);
    });
  }
  const drives = (a: Unit, b: Unit) => a.outs.some((n) => b.ins.includes(n)) || clumps.some((c) => feedsOut(c, a) && feedsIn(c, b) && c.parts.length < 4);
  const flips = (u: Unit) => u.type === "opamp" && parts.some((p) => (p.kind === "R" || p.kind === "POT") && ends(p).includes(u.plus) && ends(p).includes(u.outs[0]));
  const ramps = (u: Unit) => u.type === "opamp" && u.minus !== u.outs[0] && clumps.some((c) => c.nets.has(u.minus) && c.nets.has(u.outs[0])) && !clumps.some((c) => c.nets.has(u.minus) && c.nets.has(u.outs[0]) && c.parts.some((p) => p.kind === "R" || p.kind === "POT"));
  units.forEach((a, i) => units.slice(i + 1).forEach((b) => {
    const same = a.type === b.type;
    if (same && ((a.type === "clock" && (a.part === b.part || drives(a, b) || drives(b, a))) || (["bbd", "switch"].includes(a.type) && a.part === b.part))) merge(a, b);
    else if (a.type === "transistor" && b.type === "transistor") {
      const direct = a.outs.some((n) => b.ins.includes(n)) || b.outs.some((n) => a.ins.includes(n));
      const shared = a.outs.some((n) => b.outs.includes(n));
      if (direct || shared || (drives(a, b) && drives(b, a))) merge(a, b);
    } else if ((flips(a) || flips(b)) && drives(a, b) && drives(b, a)) merge(a, b);
  }));

  interface Draft { kind: Kind; name?: string; parts: Set<NetPart>; units: Unit[] }
  const drafts: Draft[] = [];
  const stage = new Map<Unit, Draft>();
  units.forEach((u) => {
    if (lead(u) !== u) return;
    const members = units.filter((o) => lead(o) === u);
    const draft: Draft = { kind: "Gain stage", parts: new Set(members.map((m) => m.part)), units: members };
    members.forEach((m) => stage.set(m, draft));
    drafts.push(draft);
  });

  const has = (c: Clump, kind: string) => c.parts.some((p) => p.kind === kind);
  const clips = (c: Clump) => c.parts.some((p) => p.kind === "D" && !/Zener/.test(p.model ?? ""));
  /** A diode charging a capacitor to ground, so its voltage follows the peaks. A second one facing the other way drains it again. */
  const paired = (d: NetPart) => parts.some((o) => o.kind === "D" && o.nets[0] === d.nets[1] && o.nets[1] === d.nets[0]);
  const detects = (c: Clump) => c.parts.some((d) => d.kind === "D" && !paired(d) && c.parts.some((p) => p.kind === "C" && p.value! > 4e-7 && p.nets.some(still) && ends(p).some((n) => d.nets.includes(n))));
  const varies = (c: Clump) => c.parts.some((p) => p.kind === "OPTO" || variable.has(p));
  clumps.forEach((c) => {
    const around = drafts.filter((d) => d.units.some((u) => feedsIn(c, u) || feedsOut(c, u)));
    // A path from a stage's output back to its input is part of it.
    const loops = around.filter((d) => d.units.some((u) => feedsIn(c, u)) && d.units.some((u) => feedsOut(c, u)));
    const into = around.filter((d) => d.units.some((u) => feedsIn(c, u)));
    const sweeps = Array.from(gates).some((g) => c.nets.has(g)) || parts.some((p) => p.kind === "OPTO" && p.nets.slice(0, 2).some((n) => c.nets.has(n)));
    const own = (kind: Kind, name?: string) => drafts.push({ kind, name, parts: new Set(c.parts), units: [] });
    const give = (d: Draft) => c.parts.forEach((p) => d.parts.add(p));
    const knobs = c.parts.filter((p) => p.kind === "POT" && p.name).map((p) => p.name!);
    const between = around.length > 1 || c.parts.some((p) => ends(p).some((n) => at(n).some((o) => o.kind === "OUT")));
    if (loops.length) return give(loops[0]);
    if (detects(c) && (sweeps || !into.length)) return own("Level detector");
    if (sweeps && !varies(c)) return own("Sweep control");
    const steered = around.some((d) => d.units.every((u) => u.type === "opamp" && u.ins.every((n) => still(n) || far[n] === undefined)));
    if (steered && has(c, "D") && c.parts.some((p) => ends(p).some((n) => far[n] !== undefined))) return own("Variable gain");
    if (c.parts.filter((p) => p.kind === "D").length > 1 && between) return own("Clipping diodes");
    if (between && c.parts.length > 1 && has(c, "POT")) return own(c.parts.filter((p) => p.kind === "C").length > 1 && c.parts.length > 3 ? "Tone network" : "Controls", knobs.join(" and "));
    if (into.length) return give(into[0]);
    if (around.length) return give(around[0]);
    if (c.parts.length > 1) own("Coupling");
  });

  drafts.forEach((d) => {
    if (!d.units.length) return;
    const mine = clumps.filter((c) => c.parts.every((p) => d.parts.has(p)));
    const [u] = d.units;
    const loop = (net: number, o: Unit) => mine.filter((c) => c.nets.has(net) && o.outs.some((n) => c.nets.has(n)));
    const amp = d.units.filter((o) => o.type === "opamp");
    d.kind = (() => {
      if (d.units.some((o) => o.type === "bbd")) return "Delay line";
      if (d.units.some((o) => o.type === "clock")) return "Clock";
      if (u.type === "compander") return "Compander";
      if (u.type === "switch") return "Switching";
      if (u.type === "nano") return "Arduino";
      if (u.type === "digipot") return "Digital pot";
      if (mine.some((c) => has(c, "L"))) return "Wah filter";
      if (d.units.some(flips)) return amp.some(ramps) || amp.some((o) => mine.some((c) => c.nets.has(o.minus) && has(c, "C"))) ? "Oscillator" : "Trigger";
      if (u.type === "ota") return mine.some((c) => has(c, "C") && !c.parts.some((p) => p.nets.some(still) && p.kind === "C") && u.outs.some((n) => c.nets.has(n))) && loop(u.minus, u).length ? "Phase shifter" : "Variable gain";
      if (amp.length) {
        const back = u.minus === u.outs[0] ? [] : loop(u.minus, u);
        const caps = back.flatMap((c) => c.parts).filter((p) => p.kind === "C").length;
        if (mine.some(detects)) return "Level detector";
        if (back.some(clips)) return "Clipping stage";
        const heard = [u.plus, u.minus].some((n) => !still(n) && far[n] !== undefined);
        if (caps > 2 && !heard) return "Oscillator";
        const nearPlus = mine.filter((c) => c.nets.has(u.plus));
        if (nearPlus.some(varies) || (!still(u.plus) && at(u.plus).some((p) => variable.has(p) || p.kind === "OPTO"))) return back.length && !caps ? "Phase shifter" : "Swept filter";
        const round = loop(u.plus, u);
        // With nothing to drive but its own feedback, it's standing in for a coil: one band of a graphic EQ.
        const [only, ...others] = at(u.outs[0]).filter((p) => p !== u.part);
        if (u.minus === u.outs[0] && round.some((c) => has(c, "C")) && only?.kind === "R" && !others.length) return "Band filter";
        if (round.length && round.some((c) => has(c, "C"))) return round.flatMap((c) => c.parts).some((p) => p.kind === "C" && ends(p).includes(u.outs[0])) ? "Low-pass filter" : "High-pass filter";
        if (ramps(u)) return "Oscillator";
        if (!heard) return "Control stage";
        if (u.minus === u.outs[0]) return "Buffer";
        const tee = (c: Clump) => c.parts.some((x) => x.kind === "C" && ends(x).includes(u.minus) && c.parts.some((y) => y !== x && y.kind === "C" && ends(y).includes(u.outs[0]) && ends(y).some((n) => n !== u.minus && n !== u.outs[0] && ends(x).includes(n))));
        if (back.some(tee)) return back.some(varies) ? "Swept filter" : "Band filter";
        if ((!still(u.minus) && at(u.minus).some((p) => variable.has(p))) || mine.some((c) => c.nets.has(u.minus) && varies(c))) return "Variable gain";
        if (still(u.plus) && clumps.filter((c) => c.nets.has(u.minus) && !back.includes(c) && has(c, "R")).length > 1) return "Mixer";
        return "Gain stage";
      }
      const q = d.units.map((o) => o.part);
      const follows = q.every((p) => still(p.nets[0]) && !still(p.nets[2]));
      const around = d.units.flatMap((o) => o.ins.flatMap((n) => loop(n, o)));
      const heard = d.units.some((o) => o.ins.some((n) => far[n] !== undefined));
      const caps = Math.max(0, ...around.map((c) => c.parts.filter((p) => p.kind === "C").length));
      if (heard && around.some(clips)) return "Clipping stage";
      if (caps > 1 && follows && heard) return "Low-pass filter";
      if (!heard && mine.flatMap((c) => c.parts).filter((p) => p.kind === "C").length > 2) return "Oscillator";
      if (d.units.length === 2 && d.units.every((o, i) => o.outs.some((n) => d.units[1 - i].ins.includes(n)))) return "Trigger";
      if (!heard && at(d.units[0].ins[0]).some((p) => /Zener/.test(p.model ?? ""))) return "Regulator";
      if (!heard) return "Control stage";
      if (mine.some(varies)) return "Variable gain";
      return follows ? "Buffer" : "Gain stage";
    })();
  });

  // Several transistor stages in a row that each vary are a phaser's; one alone changes the volume.
  const swept = drafts.filter((d) => d.kind === "Variable gain" && d.units[0]?.type === "transistor");
  if (swept.length > 2) swept.forEach((d) => (d.kind = "Phase shifter"));
  const phase = drafts.filter((d) => d.kind === "Phase shifter");
  if (phase.length === 1) phase[0].kind = "Swept filter";
  // The last OTA in a row of them has no capacitor of its own to go by.
  drafts.filter((d) => d.kind === "Variable gain" && d.units[0]?.type === "ota" && phase.some((o) => o.units[0]?.type === "ota")).forEach((d) => (d.kind = d.units[0].ins.slice(0, 2).some((n) => far[n] !== undefined) ? "Phase shifter" : "Oscillator"));

  // In the order the signal meets them.
  const depth = (d: Draft) => Math.min(...(d.units.length ? d.units.flatMap((u) => u.ins) : Array.from(d.parts).flatMap(ends)).map((n) => far[n] ?? 1e3));
  drafts.sort((x, y) => depth(x) - depth(y));

  // Phase shifters come as rows of matching stages, and only make sense together.
  const joined = drafts.filter((d, i) => {
    const first = drafts.findIndex((o) => o.kind === d.kind);
    if (!["Phase shifter", "Sweep control"].includes(d.kind) || first === i) return true;
    d.parts.forEach((p) => drafts[first].parts.add(p));
    return false;
  });
  // Whatever only a chip's spare pins hold goes with the chip.
  parts.filter((p) => !["IN", "OUT", "SEND", "RET"].includes(p.kind) && !biasParts.has(p) && !powerParts.includes(p) && !joined.some((d) => d.parts.has(p))).forEach((p) =>
    joined.find((d) => d.units.some((u) => u.part.nets.some((n) => !isPower(n) && p.nets.includes(n))))?.parts.add(p)
  );
  if (biasParts.size) joined.push({ kind: "Bias voltage", parts: biasParts, units: [] });
  if (powerParts.length) joined.push({ kind: "Power", parts: new Set(powerParts), units: [] });

  /** An op-amp's feedback keeps its − input still, whatever the signal does. */
  const held = new Set(units.filter((u) => u.type === "opamp" && !u.outs.includes(u.minus)).map((u) => u.minus));
  const moves = joined.findIndex((d) => MOVING.includes(d.kind));
  const through = (d: Draft, i: number): [number, number] | undefined => {
    if (!STEADY.includes(d.kind) || (moves >= 0 && i > moves)) return;
    const amps = d.units.map((u) => u.part);
    // By their stage's own pins, since a dual op-amp can be in two.
    const mine = [...d.units.flatMap((u) => [...u.ins, ...u.outs]), ...Array.from(d.parts).filter((p) => !amps.includes(p)).flatMap(ends)];
    const edges = Array.from(new Set(mine)).filter((n) => !still(n) && !held.has(n) && far[n] !== undefined && (at(n).some((p) => !d.parts.has(p)) || units.some((u) => !d.units.includes(u) && [...u.ins, ...u.outs].includes(n))));
    edges.sort((a, b) => far[a] - far[b]);
    const outs = edges.slice(1).filter((n) => d.units.some((u) => u.outs.includes(n)));
    const [to] = (outs.length ? outs : edges.slice(1)).slice(-1);
    return to === undefined ? undefined : [edges[0], to];
  };
  const title = (d: Draft) => {
    const knobs = Array.from(d.parts).filter((p) => p.kind === "POT" && p.name && !d.kind.startsWith(p.name)).map((p) => p.name);
    return d.name || (knobs.length && d.units.length ? `${d.kind} (${knobs.join(", ")})` : d.kind);
  };
  return joined.map((d, i) => {
    const same = joined.filter((o) => title(o) === title(d)).length;
    const nth = joined.slice(0, i + 1).filter((o) => title(o) === title(d)).length;
    return { name: same > 1 ? `${title(d)} ${nth}` : title(d), about: ABOUT[d.kind], parts: Array.from(d.parts).map((p) => p.id), kind: d.kind, through: through(d, i) };
  });
}
