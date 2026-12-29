// Works out what each part is doing from what it's joined to, so it can explain a circuit nobody has described.
// It looks for the standard building blocks of pedals and says nothing when it doesn't recognise one.

import type { Readings } from "./engine";
import { CHIPS, OPAMPS, isDual, isP } from "./library";
import { Netlist, NetPart, plusRails } from "./netlist";
import { formatValue, taper } from "./parts";

const AUDIO_TOP = 20e3;
const PIN: Record<string, string[]> = { Q: ["collector", "base", "emitter"], J: ["drain", "gate", "source"], M: ["drain", "gate", "source"] };
const list = (words: string[]) => (words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}` : words[0]);
const hertz = (f: number) => formatValue(Number(f.toPrecision(2)), "Hz");
const times = (gain: number) => (gain < 10 ? gain.toFixed(1) : String(Number(gain.toPrecision(2))));

/** A chain of resistors and capacitors away from a net, up to the first place something else joins. */
interface Leg {
  end: number;
  ohms: number;
  /** Capacitors in series, as one. 0: none. */
  farads: number;
  ids: string[];
}

/** One op-amp of a chip, by its nets. */
interface Amp {
  part: NetPart;
  out: number;
  minus: number;
  plus: number;
}

export function jobOf(id: string, netlist: Netlist, rest: Pick<Readings, "nets">): string | null {
  const { parts } = netlist;
  const part = parts.find((p) => p.id === id);
  if (!part) return null;
  const volts = (net: number) => rest.nets[net].dc;
  const V = (net: number) => formatValue(Number(volts(net).toFixed(1)), "V");
  const at = (net: number, but?: NetPart) => parts.filter((p) => p !== but && p.nets.includes(net));
  const plus = plusRails(netlist);
  const isPower = (net: number) => net === 0 || plus.includes(net);
  const between = (a: number, b: number, kinds: string[]) => parts.filter((p) => p !== part && kinds.includes(p.kind) && p.nets.includes(a) && p.nets.includes(b));

  /** A supply or bias voltage: fed by a resistor from + and held still by a big capacitor. */
  const isQuiet = (net: number) =>
    isPower(net) ||
    (parts.some((p) => p.kind === "C" && p.value! >= 1e-6 && p.nets.includes(net) && p.nets.some(isPower)) &&
      parts.some((p) => p.kind === "R" && p.nets.includes(net) && p.nets.some((n) => plus.includes(n))) &&
      !parts.some((p) => (PIN[p.kind] && (p.nets[0] === net || p.nets[2] === net)) || amps.some((a) => a.out === net)));

  const amps: Amp[] = [];
  parts.forEach((p) => {
    if (p.kind !== "U" || CHIPS[p.model ?? ""]) return;
    const n = p.nets;
    const half = (out: number, minus: number, pos: number) => at(n[out], p).length && amps.push({ part: p, out: n[out], minus: n[minus], plus: n[pos] });
    if (isDual(p.model)) {
      half(0, 1, 2);
      half(6, 5, 4);
    } else half(5, 1, 2);
  });

  /** The two nets a part joins as a plain resistor or capacitor; null for a knob used as a divider. */
  const ends = (p: NetPart): [number, number] | null => {
    if (p.kind === "R" || p.kind === "C") return [p.nets[0], p.nets[1]];
    if (p.kind !== "POT") return null;
    const [a, w, b] = p.nets;
    if (a === w || !at(a, p).length) return [w, b];
    if (b === w || !at(b, p).length) return [a, w];
    return null;
  };
  const ohms = (p: NetPart) => {
    if (p.kind !== "POT") return p.kind === "R" ? p.value! : 0;
    const turned = taper(p.model, p.pos ?? 0.5);
    return p.value! * (ends(p)![1] === p.nets[1] && p.nets[0] !== p.nets[1] ? turned : 1 - turned);
  };
  const legs = (net: number): Leg[] =>
    parts
      .filter((p) => ends(p)?.includes(net))
      .map((first) => {
        const leg: Leg = { end: net, ohms: 0, farads: 0, ids: [] };
        for (let p: NetPart | undefined = first; p && !leg.ids.includes(p.id); ) {
          const [a, b]: [number, number] = ends(p)!;
          leg.end = a === leg.end ? b : a;
          leg.ohms += ohms(p);
          if (p.kind === "C") leg.farads = leg.farads ? 1 / (1 / leg.farads + 1 / p.value!) : p.value!;
          leg.ids.push(p.id);
          const next: NetPart[] = at(leg.end, p);
          p = !isPower(leg.end) && next.length === 1 && ends(next[0]) ? next[0] : undefined;
        }
        return leg;
      });
  /** The legs that meet behind a capacitor, as in a mixer whose inputs share one. */
  const branches = (net: number): Leg[] =>
    legs(net)
      .filter((l) => l.farads && !l.ohms && !isPower(l.end) && !amps.some((a) => a.out === l.end))
      .flatMap((l) => legs(l.end).filter((b) => b.ohms && !b.ids.some((i) => l.ids.includes(i))));
  const together = (ls: Leg[]) => 1 / ls.reduce((sum, l) => sum + 1 / Math.max(l.ohms, 1), 0);
  const corner = (r: number, c: number) => 1 / (2 * Math.PI * Math.max(r, 1) * c);

  /** What an op-amp's surroundings make of it. */
  const setup = (a: Amp) => {
    const all = legs(a.minus);
    const back = all.filter((l) => l.end === a.out);
    const resistors = back.filter((l) => !l.farads);
    const inputs = branches(a.minus);
    const down = inputs.length ? inputs : all.filter((l) => l.end !== a.out);
    const follower = a.minus === a.out || (resistors.length > 0 && !down.length);
    const inverting = isQuiet(a.plus) && down.some((l) => !isQuiet(l.end));
    const gain = follower ? 1 : resistors.length && down.length ? together(resistors) / together(down) + (inverting ? 0 : 1) : null;
    const mixes = inverting && !!resistors.length && new Set(down.map((l) => l.end)).size > 1 && down.every((l) => l.ohms && !isQuiet(l.end));
    return { back, resistors, down, follower, inverting, gain, mixes };
  };

  /** A switch that joins an op-amp's + input to the signal or to a steady voltage, so equal resistors make it pass the signal upright or flipped. */
  const polarity = (a: Amp) => {
    const s = setup(a);
    const flip = parts.find((p) => p.kind === "SW" && p.nets[1] === a.plus && [0, 2].some((t) => isQuiet(p.nets[t]) && s.down.some((l) => l.end === p.nets[2 - t])));
    return flip && s.resistors.length ? { ids: [...s.down, ...s.resistors].flatMap((l) => l.ids), flip, flipped: isQuiet(flip.nets[flip.pos ? 2 : 0]) } : null;
  };

  /** What's at a net, in words. */
  const place = (net: number): string => {
    if (net === 0) return "ground";
    if (plus.includes(net)) return "the + supply";
    if (isQuiet(net)) return `the ${V(net)} bias voltage`;
    const here = at(net, part);
    const names = [
      ...here.filter((p) => p.kind === "IN").map(() => "the guitar"),
      ...here.filter((p) => p.kind === "OUT").map(() => "the output"),
      ...here.filter((p) => p.kind === "SEND" || p.kind === "RET").map((p) => p.id),
      ...here.filter((p) => PIN[p.kind]).map((p) => `${p.id}'s ${PIN[p.kind][p.nets.indexOf(net)]}`),
      ...amps.filter((a) => a.part !== part).flatMap((a) => [
        ...(a.out === net ? [`${a.part.id}'s output`] : []),
        ...(a.plus === net ? [`${a.part.id}'s + input`] : []),
        ...(a.minus === net ? [`${a.part.id}'s − input`] : []),
      ]),
      ...here.filter((p) => p.kind === "POT" || p.kind === "SW").map((p) => (p.name ? `the ${p.name} ${p.kind === "POT" ? "knob" : "switch"}` : p.id)),
    ];
    return list((names.length ? names : here.map((p) => p.id)).slice(0, 2)) ?? "nothing";
  };

  /** Transistors with the given pin (0 collector/drain, 1 base/gate, 2 emitter/source) at a net. */
  const pinAt = (net: number, pin: number) => at(net, part).filter((p) => PIN[p.kind] && p.nets[pin] === net);
  const upsideDown = (p: NetPart) => isP(p.model);
  /** Its signal comes out of the emitter or source, because the other end is held still. */
  const isFollower = (p: NetPart) => isQuiet(p.nets[0]) && !isQuiet(p.nets[2]);
  const clippers = (net: number) => parts.filter((p) => p.kind === "D" && p !== part && p.nets.includes(net) && p.nets.some(isQuiet));

  const ampJob = (a: Amp, chip: string) => {
    const s = setup(a);
    const p = polarity(a);
    if (p) return `${chip} passes the signal on upright or upside down, as ${place(a.plus).replace(/^nothing$/, p.flip.id)} says. It's ${p.flipped ? "upside down" : "upright"} now, at the same level either way as long as ${list(p.ids)} match.`;
    const flips = legs(a.plus).some((l) => l.end === a.out);
    if (flips) return `${chip} feeds its output back to its + input, so it flips between fully high and fully low. That's the heart of an oscillator (LFO) or a trigger.`;
    if (s.follower) return `${chip} is a buffer: the same signal out as in, but strong enough to drive what follows without losing treble.`;
    if (s.gain === null && s.back.length) return `${chip} ramps steadily up or down as it charges ${list(s.back.flatMap((l) => l.ids))}, which makes the smooth sweep of an oscillator (LFO).`;
    if (s.gain === null) return `${chip} has nothing from its output back to its − input, so it slams fully high or low at the slightest difference between its inputs.`;
    if (s.mixes) return `${chip} mixes what comes through ${list(s.down.flatMap((l) => l.ids))} into one signal, upside down. It holds the point where they meet still, so they can't leak into each other. Each one's gain is ${list(s.resistors.flatMap((l) => l.ids))} divided by its own resistor: ${list(s.down.map((l) => times(together(s.resistors) / l.ohms)))}.`;
    const top = ((OPAMPS[part.model ?? ""] ?? OPAMPS.TL072).gbw * 1e6) / Math.max(s.gain, 1);
    return [
      `${chip} makes the signal ${times(s.gain)} times bigger${s.inverting ? " (and upside down)" : ""}, set by ${list(s.resistors.flatMap((l) => l.ids))} against ${list(s.down.flatMap((l) => l.ids))}.`,
      top < AUDIO_TOP ? `That's more than it can manage at every pitch: above about ${hertz(top)} the gain falls away.` : "",
      between(a.minus, a.out, ["D"]).length ? "The diodes across it hold loud notes back, which is the distortion." : "",
      `Its output rests at ${V(a.out)}.`,
    ].filter(Boolean).join(" ");
  };

  const transistorJob = () => {
    const [c, , e] = part.nets;
    const [top, , bottom] = PIN[part.kind];
    if (isFollower(part)) return `A buffer. The signal comes out of the ${bottom} at about the same size, but strong enough to drive what follows. The ${bottom} rests at ${V(e)}.`;
    if (isQuiet(c)) return null;
    if (Math.abs(volts(c) - volts(e)) < 0.05 && (part.kind === "J" || Math.abs(volts(c)) < 0.05)) return `Works as a resistor that the ${PIN[part.kind][1]} controls: there's no steady voltage across it, so it only affects the signal.`;
    const partner = pinAt(e, 2)[0];
    const supply = Math.max(...plus.map(volts), 0);
    const drop = Math.abs(volts(c) - volts(e));
    const spare = Math.min(drop, upsideDown(part) ? volts(c) : supply - volts(c));
    const state =
      spare > supply * 0.2
        ? "That leaves room to swing both ways."
        : drop < supply * 0.2
          ? "That's nearly fully on, so one side of the wave clips early."
          : "That's nearly off, so one side of the wave clips early.";
    return [
      partner && !isPower(e) ? `Works as a pair with ${partner.id}: they share whatever current flows through their ${bottom}s.` : `An amplifier: small changes at the ${PIN[part.kind][1]} become big ones at the ${top}.`,
      `The ${top} rests at ${V(c)}${supply ? ` of ${formatValue(supply, "V")}` : ""}. ${supply ? state : ""}`,
    ].join(" ").trim();
  };

  const [a, b] = ends(part) ?? part.nets;
  const pair = (test: (x: number, y: number) => string | null | undefined | false) => test(a, b) || test(b, a) || null;
  const feedback = amps.find((x) => (x.minus === a && x.out === b) || (x.minus === b && x.out === a));
  /** The op-amp whose − input this part leads to or from, and the chain it's in. */
  const chain = amps.map((amp) => ({ amp, leg: [...legs(amp.minus), ...branches(amp.minus)].find((l) => l.ids.includes(part.id)) })).find((x) => x.leg);
  /** Set by a part with a value: which way the sound goes when it's bigger. */
  const looped = parts.find((p) => PIN[p.kind] && [p.nets[0], p.nets[1]].includes(a) && [p.nets[0], p.nets[1]].includes(b) && a !== b);

  /** The other half of a collector resistor split in two at `y`, and its transistor. */
  const splitLoad = (y: number, from: number): [NetPart, NetPart] | null => {
    for (const r of at(y, part).filter((p) => p.kind === "R" && !p.nets.includes(from))) {
      const load = pinAt(r.nets[0] === y ? r.nets[1] : r.nets[0], 0)[0];
      if (load && !isFollower(load)) return [r, load];
    }
    return null;
  };
  /** The capacitor and resistor from a transistor's emitter to ground that this part is one of. */
  const skips = () => {
    for (const q of parts.filter((p) => PIN[p.kind] && !isPower(p.nets[2]) && !isFollower(p))) {
      const leg = legs(q.nets[2]).find((l) => l.ids.includes(part.id) && l.ids.length > 1 && l.farads && isPower(l.end));
      if (leg) return { q, leg };
    }
    return null;
  };
  /** A resistor and capacitor that let only steady voltage past. */
  const steady = (r: NetPart, c: NetPart) => corner(ohms(r), c.value!) < 80;

  const resistorJob = (): string | null => {
    const knob = part.kind === "POT" ? "Turning it" : "A bigger one";
    if (a !== b && plus.includes(a) && plus.includes(b)) return "Between the battery and everything else. With the big capacitors either side of it, it keeps a power adapter's hum out of the pedal.";
    if (isPower(a) && isPower(b)) return "Sits straight across the supply, so all it does is use battery.";
    if (chain) {
      const { amp, leg } = chain;
      const s = setup(amp);
      if (s.inverting && !s.resistors.length && s.back.length) return `Sets how fast ${amp.part.id} charges ${list(s.back.flatMap((l) => l.ids))}. Less resistance is faster.`;
      const p = polarity(amp);
      if (p) return `Keeps ${amp.part.id}'s level the same whichever way ${p.flip.name ?? p.flip.id} is switched, as long as it matches ${list(p.ids.filter((i) => i !== part.id))}.`;
      if (s.mixes && leg!.end === amp.out) return `Sets how loud the whole mix from ${amp.part.id} is. A bigger one is louder.`;
      if (s.mixes && leg!.ohms) return `One of the inputs ${amp.part.id} mixes, at ${times(together(s.resistors) / leg!.ohms)} times its level. A smaller one makes it louder, without changing the others.`;
      const now = s.gain && s.resistors.length ? ` Right now ${amp.part.id} makes the signal ${times(s.gain)} times bigger.` : "";
      if (leg!.end === amp.out) return s.follower ? `Joins ${amp.part.id}'s output back to its − input, making it a buffer.` : `Sets how much ${amp.part.id} amplifies, by feeding its output back. More resistance here means more gain.${now}`;
      if (s.inverting && !isQuiet(leg!.end)) return `Brings the signal into ${amp.part.id}. Less resistance here means more gain.${now}`;
      if (s.resistors.length) return `Sets how much ${amp.part.id} amplifies. Less resistance here means more gain.${now}`;
    }
    const coil = between(a, b, ["L"])[0];
    if (coil) return `Calms ${coil.id}, so the peak it makes is wider and less sharp. A bigger one leaves it sharper.`;
    const skipping = skips();
    if (skipping) return `With ${list(skipping.leg.ids.filter((i) => i !== part.id))}, lets the signal skip ${skipping.q.id}'s ${PIN[skipping.q.kind][2]} resistor. Less resistance here means more gain.`;
    const trigger = amps.find((x) => [a, b].includes(x.plus) && legs(x.plus).some((l) => l.end === x.out));
    if (trigger) return `Helps set the two voltages where ${trigger.part.id} flips over, and so how far the oscillator swings.`;
    if (looped) return `Runs from ${looped.id}'s ${PIN[looped.kind][0]} back to its ${PIN[looped.kind][1]}. It switches ${looped.id} on and steadies it, and the signal fed back lowers the gain. A bigger one gives more gain.`;
    return (
      pair((x, y) => {
        if (!plus.includes(x)) return null;
        const other = between(y, 0, ["R"])[0];
        const load = pinAt(y, 0)[0];
        if (load && !upsideDown(load)) return isFollower(load) ? null : `Feeds ${load.id}'s ${PIN[load.kind][0]}, and turns its changing current into the signal. A bigger one gives more gain but pulls the resting voltage down: it's ${V(y)} now, and about half the supply gives the most room.`;
        if (other) return `With ${other.id}, divides the supply to make ${V(y)}${isQuiet(y) ? ", the resting voltage the signal swings around" : ` at ${place(y)}, which sets how it rests`}.`;
        const lifted = pinAt(y, 2)[0];
        if (lifted) return `Feeds ${lifted.id}'s ${PIN[lifted.kind][2]} and sets its current. ${isFollower(lifted) ? "The signal is taken from here." : "A bigger one lowers the gain and steadies it."}`;
        const base = pinAt(y, 1)[0];
        if (base) return `Switches ${base.id} on by feeding its ${PIN[base.kind][1]} a small current. A smaller one turns it on harder.`;
        const split = splitLoad(y, x);
        if (split) return `With ${split[0].id}, feeds ${split[1].id}'s ${PIN[split[1].kind][0]}. Splitting the resistor in two sends only this one's share of the signal on, so a bigger one is louder.`;
        const filter = between(y, 0, ["C"]).find((c) => c.value! >= 1e-6);
        return filter ? `With ${filter.id}, smooths hum and noise out of the supply.` : `Links the + supply to ${place(y)}.`;
      }) ??
      pair((x, y) => {
        if (x !== 0) return null;
        const upper = parts.find((p) => p !== part && p.kind === "R" && p.nets.includes(y) && p.nets.some((n) => plus.includes(n)));
        const low = pinAt(y, 2)[0];
        if (low) {
          if (isFollower(low)) return `Sets ${low.id}'s current. The buffered signal is taken from the top of it.`;
          const bypass = legs(y).find((l) => l.farads && isPower(l.end));
          return `Sets ${low.id}'s current and steadies it. A bigger one lowers the gain${bypass ? `, though ${list(bypass.ids)} let${bypass.ids.length > 1 ? "" : "s"} the signal skip round it` : ""}.`;
        }
        const load = pinAt(y, 0)[0];
        if (load && upsideDown(load) && !upper) return `Turns ${load.id}'s changing current into the signal. A bigger one gives more gain; the ${PIN[load.kind][0]} rests at ${V(y)} now.`;
        if (upper) return `With ${upper.id}, divides the supply to make ${V(y)}${isQuiet(y) ? ", the resting voltage the signal swings around" : ` at ${place(y)}, which sets how it rests`}.`;
        const gate = pinAt(y, 1)[0];
        if (gate) return `Holds ${gate.id}'s ${PIN[gate.kind][1]} at a steady resting voltage. A bigger one loads the signal less.`;
        const jack = at(y, part).find((p) => p.kind === "IN" || p.kind === "OUT");
        if (jack) return `Drains any charge left at the ${jack.kind === "IN" ? "input" : "output"}, so the pedal doesn't pop when switched. ${jack.kind === "IN" ? "A small one would load the guitar and dull it." : "A small one would turn the output down."}`;
        return `Leads some of the signal at ${place(y)} to ground. ${knob === "Turning it" ? "Less resistance leads more away." : "A smaller one leads more away."}`;
      }) ??
      pair((x, y) => {
        const load = pinAt(y, 0)[0];
        const top = load && !isFollower(load) && at(x, part).find((p) => p.kind === "R" && p.nets.some((n) => plus.includes(n)));
        return top && `With ${top.id}, feeds ${load.id}'s ${PIN[load.kind][0]}. The signal is taken from between the two, so a bigger one here is quieter.`;
      }) ??
      pair((x, y) => {
        const [low, base] = [pinAt(x, 2)[0], pinAt(y, 1)[0]];
        return low && base && low !== base && `Feeds ${base.id}'s ${PIN[base.kind][1]} from ${low.id}'s ${PIN[low.kind][2]}. The two transistors hold each other steady this way, and it sets where both rest.`;
      }) ??
      pair((x, y) => isQuiet(x) && !isPower(x) && `Holds ${place(y)} at the ${V(x)} bias voltage, so the signal has room to swing. A bigger one loads the signal less.`) ??
      pair((x, y) => {
        // On through any more resistors to a capacitor to ground.
        const more = at(y, part);
        const next = more.length === 1 && more[0].kind === "R" ? more[0] : null;
        const shunt = next && between(next.nets[0] === y ? next.nets[1] : next.nets[0], 0, ["C"])[0];
        return shunt && !isPower(x) && corner(ohms(part) + next!.value!, shunt.value!) < AUDIO_TOP && `With ${next!.id} and ${shunt.id}, cuts treble: from about ${hertz(corner(ohms(part) + next!.value!, shunt.value!))} up as it is now. More resistance is darker.`;
      }) ??
      pair((x, y) => {
        // Often with a capacitor between it and the diodes.
        const next = at(y, part);
        const beyond = next.length === 1 && next[0].kind === "C" ? next[0].nets.find((n) => n !== y)! : y;
        return clippers(beyond).length > 1 && `Limits the current into ${list(clippers(beyond).map((d) => d.id))}. A bigger one clips more gently and quietly.`;
      }) ??
      pair((x, y) => {
        const shunt = between(y, 0, ["C"])[0];
        if (shunt && steady(part, shunt) && at(x, part).every((p) => p.kind === "C")) return null;
        if (shunt && !isQuiet(y) && steady(part, shunt)) return `Passes on only the steady voltage from ${place(x)}, to help set how things rest. ${shunt.id} leads the signal away.`;
        return shunt && !isQuiet(y) && `With ${shunt.id}, cuts treble on the way from ${place(x)}: from about ${hertz(corner(ohms(part), shunt.value!))} up, or lower if what feeds it adds resistance.${part.kind === "POT" ? " More resistance is darker." : " A bigger one is darker."}`;
      }) ??
      pair((x, y) => {
        const base = pinAt(y, 1)[0];
        return base && `Between ${place(x)} and ${base.id}'s ${PIN[base.kind][1]}. A bigger one drives ${base.id} less hard, for a softer sound.`;
      }) ??
      `Between ${place(a)} and ${place(b)}. ${part.kind === "POT" ? "More resistance lets less signal through." : "A bigger one lets less signal through."}`
    );
  };

  /** Diodes from a transistor's collector back to its base through a capacitor, as in the Big Muff. */
  const clipLoop = (x: number, y: number): { q: NetPart; via: NetPart } | null => {
    for (const [c, d] of [[x, y], [y, x]])
      for (const q of parts.filter((p) => PIN[p.kind] && p.nets[0] === c)) {
        const via = parts.find((p) => p.kind === "C" && p.nets.includes(d) && p.nets.includes(q.nets[1]));
        if (via) return { q, via };
      }
    return null;
  };

  const capacitorJob = (): string | null => {
    const chip = parts.find((p) => p.kind === "U" && OPAMPS[p.model ?? ""]?.comp && [p.nets[0], p.nets[7]].includes(a) && [p.nets[0], p.nets[7]].includes(b));
    if (chip) return `Sets how fast ${chip.id} can move. A bigger one slows it, for a softer, darker distortion.`;
    if (isPower(a) && isPower(b)) return "Steadies the supply, smoothing out hum and noise.";
    if (feedback) {
      const { resistors } = setup(feedback);
      if (!resistors.length) return `${feedback.part.id} ramps up and down by charging this. A bigger one is slower.`;
      return `Softens the treble by feeding it back round ${feedback.part.id}${resistors.length ? `: its gain falls above about ${hertz(corner(together(resistors), part.value!))}` : ""}. A bigger one is darker.`;
    }
    if (looped) return `Feeds treble from ${looped.id}'s ${PIN[looped.kind][0]} back to its ${PIN[looped.kind][1]}, which smooths harsh highs. A bigger one is darker.`;
    const skipping = skips();
    if (skipping) return `With ${list(skipping.leg.ids.filter((i) => i !== part.id))}, lets the signal skip ${skipping.q.id}'s ${PIN[skipping.q.kind][2]} resistor, which raises the gain. A smaller one raises it only for treble.`;
    if (chain && chain.leg!.ids.length > 1 && chain.leg!.end !== chain.amp.out && isQuiet(chain.leg!.end)) {
      return `Makes ${chain.amp.part.id} amplify low notes less: its gain falls below about ${hertz(corner(chain.leg!.ohms, chain.leg!.farads))}. A bigger one lets more bass be amplified.`;
    }
    return (
      pair((x, y) => {
        if (!isPower(x)) return null;
        if (isQuiet(y)) return `Holds the ${V(y)} bias voltage steady, so the signal and hum can't get into it.`;
        const low = pinAt(y, 2).find((p) => !isFollower(p));
        if (low) return `Lets the signal skip ${low.id}'s ${PIN[low.kind][2]} resistor, which raises the gain. A smaller one raises it only for treble.`;
        const sweep = at(y, part).find((p) => p.kind === "POT" && p.nets[1] === y);
        const swept = sweep && parts.find((p) => PIN[p.kind] && p.nets[2] === sweep.nets[2]);
        if (swept) return `With ${sweep!.name ?? sweep!.id}, lets the signal skip some of ${swept.id}'s ${PIN[swept.kind][2]} resistance, which raises the gain. A smaller one raises it only for treble.`;
        const feeds = at(y, part);
        if (feeds.length > 1 && feeds.every((r) => r.kind === "R" && steady(r, part))) return `Leads the signal away at ${place(y)}, so only the steady voltage gets past.`;
        if (part.value! >= 1e-6) return `Holds the voltage at ${place(y)} steady by leading all the signal there to ${place(x)}.`;
        const load = between(y, x, ["R"])[0];
        const sum = load && pinAt(y, 0).length ? ` from about ${hertz(corner(load.value!, part.value!))} up` : "";
        return `Leads treble at ${place(y)} away to ${place(x)}${sum}. A bigger one is darker.`;
      }) ??
      pair((x, y) => {
        const loop = at(y, part).filter((p) => p.kind === "D").map((d) => clipLoop(d.nets[0], d.nets[1])).find((l) => l && l.via.nets.includes(x) && l.via === part);
        return loop && `Joins ${list(at(y, part).filter((p) => p.kind === "D").map((d) => d.id))} to ${loop.q.id}'s ${PIN[loop.q.kind][1]} for the signal only, so they can clip without changing how ${loop.q.id} rests. A smaller one leaves bass less clipped.`;
      }) ??
      (between(a, b, ["R"]).length ? `Lets treble skip ${between(a, b, ["R"])[0].id} on the way from ${place(a)} to ${place(b)}. A bigger one lets lower notes skip it too.` : null) ??
      `Passes the signal between ${list([place(a), place(b)].sort((x, y) => Number(y === "the guitar") - Number(x === "the guitar") || Number(x === "the output") - Number(y === "the output")))}, but blocks steady voltage, so each side can rest where it needs to. A smaller one lets less bass through.`
    );
  };

  const diodeJob = (): string | null => {
    const [anode, cathode] = part.nets;
    const twin = between(anode, cathode, ["D"])[0];
    if (anode === 0 && plus.includes(cathode)) return "Protects the circuit if the battery goes in backwards.";
    if (feedback) return `Clips softly${twin ? ` with ${twin.id}` : ""}: when a note is loud enough to open it, it cuts ${feedback.part.id}'s gain, rounding the wave off.`;
    if (looped) return `Joins ${looped.id}'s ${PIN[looped.kind][0]} to its ${PIN[looped.kind][1]}, so it both switches ${looped.id} on and clips the signal. Changing its type changes the distortion a lot.`;
    const loop = clipLoop(anode, cathode);
    if (loop) return `Clips softly${twin ? ` with ${twin.id}` : ""}: loud peaks get fed from ${loop.q.id}'s ${PIN[loop.q.kind][0]} back to its ${PIN[loop.q.kind][1]} through ${loop.via.id}, which cuts its gain and rounds the wave off.`;
    if (isQuiet(anode) !== isQuiet(cathode)) {
      const net = isQuiet(anode) ? cathode : anode;
      if (/Zener/.test(part.model ?? "")) return `Stops ${place(net)} going higher than it should, which protects it.`;
      return `Clips hard${twin ? ` with ${twin.id}` : ""}: it leads anything over its turn-on voltage to ${place(isQuiet(anode) ? anode : cathode)}, flattening ${twin ? "the tops and bottoms of the wave" : "one side of the wave"}.`;
    }
    if (twin && twin.nets[0] === cathode) return `With ${twin.id}, lets only signal above the turn-on voltage across, from ${place(anode)} to ${place(cathode)}.`;
    if (/Zener/.test(part.model ?? "")) return `Limits the voltage between ${place(anode)} and ${place(cathode)}, which protects them.`;
    return `Passes the signal one way only, from ${place(anode)} to ${place(cathode)}, so just half the wave gets through.`;
  };

  switch (part.kind) {
    case "R":
      return resistorJob();
    case "POT": {
      if (ends(part)) return resistorJob();
      const [low, wiper, high] = part.nets;
      const swept = parts.find((p) => PIN[p.kind] && p.nets[2] === high && !isPower(high));
      const skip = parts.find((p) => p.kind === "C" && p.nets.includes(wiper) && p.nets.includes(0));
      if (swept && skip) return `Sets ${swept.id}'s gain. Turning it up lets the signal skip more of its ${PIN[swept.kind][2]} resistance, through ${skip.id}.`;
      if (isQuiet(low) && low !== 0) return `Passes on a share of the signal from ${place(high)} to ${place(wiper)}, from none to all of it.`;
      if (low === 0 || high === 0) return `Passes on a share of the signal from ${place(low === 0 ? high : low)} to ${place(wiper)}, from none to all of it.`;
      if (isPower(wiper)) return `Shares ${place(wiper)} between ${place(low)} and ${place(high)}, to balance one against the other.`;
      return `Blends from ${place(low)} to ${place(high)}, and sends the mix to ${place(wiper)}.`;
    }
    case "C":
      return capacitorJob();
    case "SW": {
      const amp = amps.find((x) => polarity(x)?.flip === part);
      return amp ? `Turns the signal through ${amp.part.id} upside down. Use it when a pedal flips the signal and so partly cancels what it's mixed with: keep whichever way sounds fuller.` : null;
    }
    case "L":
      return "Works with the capacitors around it to pick out one band of the sound, as in a wah. A bigger one picks out a lower band.";
    case "D":
      return diodeJob();
    case "Q":
    case "J":
    case "M":
      return transistorJob();
    case "PT":
    case "ARD":
    case "U": {
      const chip = CHIPS[part.model ?? ""];
      if (chip?.type === "nano") return "Does what its sketch says. Look for analogRead and digitalRead to see what it listens to, and analogWrite and digitalWrite to see what it works.";
      if (chip?.type === "digipot") return "A knob that an Arduino turns. The number it was last sent sets how far its wiper is along the track.";
      if (chip?.type === "echo") return "Plays the sound back a moment later. Some of what comes out goes back in, so each echo makes another, quieter one. The resistance from pin 6 to ground sets how long it waits.";
      if (chip?.lines && chip.lines[0].stages > 1024) return "Holds the signal back for up to about a third of a second. Some of what comes out goes back in, so each echo makes another, quieter one.";
      if (chip?.type === "bbd") return "Holds the signal back by a few thousandths of a second. Mixed with the undelayed sound, a delay that keeps changing makes chorus, or flanging when it's shorter.";
      if (chip?.type === "clock") return "Drives the delay chip. The faster it ticks, the shorter the delay, so whatever feeds its pin 7 is what makes the sound move.";
      if (chip?.type === "comparator") return "Makes the clock. A steady current fills a small capacitor, and each time it reaches the voltage on pin 2 this empties it and starts again. Raise that voltage and it ticks more slowly, so the delay gets longer.";
      if (chip?.type === "divider") return "Halves the clock's speed, and turns it into the two even, opposite ticks the delay chips need.";
      if (chip?.type === "inverter") return "Gives the clock enough strength to drive the delay chips.";
      if (chip?.type === "switch") return "Three switches worked by the voltages on pins 9, 10 and 11, so one switch on the panel can change several connections at once.";
      if (chip?.type === "compander") return "Squeezes loud and soft closer together before the delay, and pulls them apart again after it. The delay's hiss gets pushed down on the way.";
      if (chip) return "Amplifies by an amount set by the current into its pin 5, so follow that pin back to see what controls it.";
      const mine = amps.filter((x) => x.part === part);
      return mine.map((x) => ampJob(x, mine.length > 1 ? `The half on pin ${part.nets.indexOf(x.out) + 1}` : "It")).filter(Boolean).join(" ") || null;
    }
    default:
      return null;
  }
}
