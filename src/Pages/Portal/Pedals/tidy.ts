// Finds the holes for one stage of a pedal (see arrange.ts). Every wire is thrown away and only the ones the new places
// need are put back. It shuffles parts about for a set time, keeping what makes the board easier to follow (simulated
// annealing), so two goes can come out differently.

import { COLUMNS, NetPart, Netlist, PITCH, boardOf, buildNetlist, parseHole, placeOf, plusRails } from "./netlist";
import { Circuit, KINDS, Part, isJack, pinOrder, isChip } from "./parts";

type Point = [number, number];
/** Something lying on the board: a line between two points, and the thick part in the middle. */
interface Body {
  a: Point;
  b: Point;
  /** Nothing on a wire is thick. */
  core?: { a: Point; b: Point; reach: number };
  type: "wire" | "leads" | "rigid";
}
/** Something that holds columns: a part with fixed legs, or a strip where leads meet. */
interface Item {
  part?: NetPart;
  /** The net at each leg, in the order of `part.at`. */
  nets: number[];
  /** A strip it can do without. It gives a part somewhere to go other than over a chip. */
  spare?: true;
}
/** Which half of the board, the leftmost column, and whether it's turned round. Chips span both halves. */
interface Spot {
  low: boolean;
  col: number;
  turned: boolean;
  /** A spare strip not in use. */
  parked?: boolean;
}

/** What each column costs that something is away from where the schematic has it. */
const PULL = 2;
/** What it costs for each part to be a column away from where the schematic has it, and for two to be the wrong way up. */
const LEAN = 2;
const UPRIGHT = 10;
/** Worse than any tangle: something has nowhere to go. */
const STUCK = 300;

export const offBoard = (p: Part) => p.kind === "BAT" || isJack(p.kind);
export const onRight = (p: Part) => p.kind === "OUT" || p.kind === "SEND";
/** A jack's signal lead, from its hole to roughly where the jack is drawn beside or under the board. */
export const cable = (p: Part, hole: string): Body => {
  const [x] = placeOf(hole);
  const down = boardOf(parseHole(hole)!.col) * PITCH;
  return { a: placeOf(hole), b: p.kind === "SEND" || p.kind === "RET" ? [x, down + 22] : [onRight(p) ? COLUMNS + 4 : -3, down + 12], type: "wire" };
};

export function bodyOf(kind: Part["kind"], at: string[]): Body {
  const a = placeOf(at[0]);
  const b = placeOf(at[at.length - 1]);
  if (kind === "WIRE") return { a, b, type: "wire" };
  if (KINDS[kind].shape === "leads") {
    const half = Math.min(0.5, 1 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1));
    const mid = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    return { a, b, core: { a: mid(0.5 - half), b: mid(0.5 + half), reach: 0.42 }, type: "leads" };
  }
  const rigid = (from: Point, to: Point, reach: number): Body => ({ a: from, b: to, core: { a: from, b: to, reach }, type: "rigid" });
  const [left, right] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  if (isChip(kind)) return rigid([left, 10.5], [left + KINDS[kind].pins.length / 2 - 1, 10.5], 1.7);
  if (kind === "POT") {
    const knob: Point = [left + 1, a[1] + (a[1] < 10 ? -1.3 : 1.3)];
    return rigid(knob, knob, 1.3);
  }
  return rigid([left - 0.3, a[1]], [right + 0.3, a[1]], 0.5);
}

interface Line {
  a: Point;
  b: Point;
}
const away = (p: Point, { a, b }: Line) => {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const long = x * x + y * y;
  const t = long ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / long)) : 0;
  return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y);
};
const side = (o: Point, p: Point, q: Point) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
/** Whether two lines cross or come closer than `near`. */
function meet(m: Line, n: Line, near: number): boolean {
  if (Math.min(m.a[0], m.b[0]) - Math.max(n.a[0], n.b[0]) > near || Math.min(n.a[0], n.b[0]) - Math.max(m.a[0], m.b[0]) > near) return false;
  if (Math.min(m.a[1], m.b[1]) - Math.max(n.a[1], n.b[1]) > near || Math.min(n.a[1], n.b[1]) - Math.max(m.a[1], m.b[1]) > near) return false;
  if (side(m.a, m.b, n.a) * side(m.a, m.b, n.b) < 0 && side(n.a, n.b, m.a) * side(n.a, n.b, m.b) < 0) return true;
  return Math.min(away(m.a, n), away(m.b, n), away(n.a, m), away(n.b, m)) < near;
}

/** How bad it is that two things lie over each other; 0 if they don't. */
export function clash(m: Body, n: Body): number {
  // One wire on top of another along a row hides it.
  if (m.type === "wire" && n.type === "wire" && [m.b, n.a, n.b].every((p) => p[1] === m.a[1])) return meet(m, n, 0.3) ? 40 : 0;
  if (!meet(m, n, (m.core?.reach ?? 0.2) + (n.core?.reach ?? 0.2))) return 0;
  if (m.core && n.core && meet(m.core, n.core, m.core.reach + n.core.reach)) return 60;
  if ((m.core && meet(m.core, n, m.core.reach + 0.15)) || (n.core && meet(n.core, m, n.core.reach + 0.15))) return m.type === "rigid" || n.type === "rigid" ? 20 : 12;
  return meet(m, n, 0.3) ? (m.type === "wire" && n.type === "wire" ? 6 : 3) : 0;
}

/** Long and slanting are harder to follow, and a part squeezed between close holes hides its markings. */
export function stretch({ a, b, type }: Body): number {
  const [x, y] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  const long = Math.hypot(x, y);
  return (type === "wire" ? 6 + long * 0.7 : long + Math.max(0, 2.9 - long) * 6) + Math.max(0, long - 9) * 2 + (Math.min(x, y) ? 2 + Math.min(x, y) * 4 : 0);
}

/** How hard a board is to read: lower is better. */
export function tangle(parts: Part[]): number {
  const jacks = parts.filter((p) => isJack(p.kind) && !/[+-]/.test(p.at[0]));
  const lying = parts.filter((p) => !offBoard(p));
  const bodies = [...lying.map((p) => bodyOf(p.kind, p.at)), ...jacks.map((p) => cable(p, p.at[0]))];
  return bodies.reduce((sum, m, i) => sum + (m.type === "rigid" || i >= lying.length ? 0 : stretch(m)) + bodies.slice(i + 1).reduce((s, n) => s + clash(m, n), 0), 0);
}

/** Which rail each connection has to itself: − for ground, + for the supply most parts use, v for the bias voltage. */
export function railsOf(netlist: Netlist, bias = -1) {
  const uses = (net: number) => netlist.parts.reduce((n, p) => n + p.nets.filter((o) => o === net).length, 0);
  const plus = plusRails(netlist).sort((a, b) => uses(b) - uses(a))[0];
  return (net: number) => (net === 0 ? "-" : net === plus ? "+" : net === bias && uses(net) > 4 ? "v" : null);
}

/** One stage of a circuit, without the jacks, and the holes to leave free on each of its connections. */
interface Stage {
  ids: Set<string>;
  spare: number[];
  /** Where each connection stands in the schematic, and which one is the bias voltage. */
  trunks: Record<number, number>;
  bias: number;
  /** Where each part stands in the schematic. */
  drawn: Record<string, Point>;
}

/** Roughly how many columns a part takes up. */
export const widthOf = (p: Part) => (isChip(p.kind) ? KINDS[p.kind].pins.length / 2 : KINDS[p.kind].shape === "leads" ? 0.5 : KINDS[p.kind].pins.length);

/** The holes for one stage of a circuit. */
export function layOut(circuit: Circuit, ms: number, seed: number, stage: Stage, wanted?: number): { cost: number; at: Record<string, string[]>; wires: string[][] } | null {
  const netlist = buildNetlist(circuit);
  const parts = netlist.parts.filter((p) => stage.ids.has(p.id));
  const columns = Math.min(COLUMNS, wanted ?? 10 + Math.ceil(parts.reduce((n, p) => n + widthOf(p), 0) * 1.6));
  const last = columns - 1;
  const railOf = railsOf(netlist, stage.bias);
  const legs = (p: NetPart) => pinOrder(p).map((pin) => p.nets[pin]);

  let state = (seed * 7919) >>> 0;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = (n: number) => Math.floor(random() * n);

  const items: Item[] = parts.filter((p) => KINDS[p.kind].shape !== "leads").map((part) => ({ part, nets: legs(part) }));
  // Chips first, as they can only go in the middle, then knobs, which need the outside.
  const rank = ({ part }: Item) => (isChip(part!.kind) ? 0 : part!.kind === "POT" ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b));
  const loose = parts.filter((p) => KINDS[p.kind].shape === "leads");

  // A strip has five holes: enough of them for every lead, and for the wires between a net's strips.
  for (let net = 1; net < netlist.nets; net++) {
    if (railOf(net)) continue;
    const leads = loose.reduce((n, p) => n + p.nets.filter((o) => o === net).length, 0);
    let strips = items.reduce((n, item) => n + item.nets.filter((o) => o === net).length, 0);
    let room = strips * 4;
    const taken = leads + (stage.spare[net] ?? 0);
    while (taken && (!strips || taken + 2 * (strips - 1) > room)) {
      items.push({ nets: [net] });
      strips++;
      room += 5;
    }
  }

  items.filter((item) => item.part && isChip(item.part.kind)).forEach((chip) => chip.nets.forEach((net) => {
    const crowded = loose.some((p) => p.nets.includes(net) && p.nets.every((n) => chip.nets.includes(n)));
    if (crowded && !railOf(net) && !items.some((o) => o.spare && o.nets[0] === net)) items.push({ nets: [net], spare: true });
  }));

  const onChip = (item: Item) => !!item.part && isChip(item.part.kind);
  const width = (item: Item) => (onChip(item) ? item.nets.length / 2 : item.nets.length);
  /** The strip under each leg: its column, plus 1000 on the lower half. */
  const under = (item: Item, { low, col, turned, parked }: Spot) =>
    parked ? [] : item.nets.map((_, i) => (onChip(item) ? (i < width(item) ? 1000 + col + i : col + item.nets.length - 1 - i) : (low ? 1000 : 0) + (turned ? col + item.nets.length - 1 - i : col + i)));
  // The signal should run from left to right, over enough of the board to leave some air.
  const wide = Math.min(last - 4, items.reduce((n, item) => n + (item.spare ? 0 : width(item)), 0) * 2.2);
  const way = Array.from({ length: netlist.nets }, (_, net) => (railOf(net) || !parts.some((p) => p.nets.includes(net)) ? undefined : stage.trunks[net]));
  const ways = way.filter((w): w is number => w !== undefined);
  const first = Math.min(...ways);
  const share = Math.max(...ways) - first || 1;
  const along = way.map((w) => (w === undefined ? undefined : (columns - wide) / 2 + (wide * (w - first)) / share));
  const toBoard = (x: number) => (columns - wide) / 2 + wide * Math.max(0, Math.min(1, (x - first) / share));
  /** Parts the schematic has one above the other. */
  const stacked = parts.flatMap((p, i) => parts.slice(i + 1).flatMap((q) => {
    const [a, b] = [stage.drawn[p.id], stage.drawn[q.id]];
    if (!a || !b || Math.abs(a[0] - b[0]) >= 12 || Math.abs(a[1] - b[1]) <= 4) return [];
    return [a[1] < b[1] ? [p.id, q.id] : [q.id, p.id]];
  }));
  /** How unlike the schematic a layout is. */
  const unlike = (at: Record<string, string[]>) => {
    const middle: Record<string, Point> = {};
    parts.forEach(({ id }) => {
      if (!at[id]) return;
      const [a, b] = [placeOf(at[id][0]), placeOf(at[id][at[id].length - 1])];
      middle[id] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    });
    const aside = parts.reduce((sum, { id }) => sum + (middle[id] && stage.drawn[id] && ways.length ? Math.abs(middle[id][0] - toBoard(stage.drawn[id][0])) : 0), 0);
    const over = stacked.reduce((sum, [up, down]) => sum + (middle[up] && middle[down] ? Math.min(6, Math.max(0, middle[up][1] - middle[down][1] + 1)) : 0), 0);
    return LEAN * aside + UPRIGHT * over;
  };
  const fits = (spots: Spot[]) => {
    const taken: Record<number, number> = {};
    const chips = new Set<number>();
    return items.every((item, i) => {
      if (spots[i].col < 2 || spots[i].col + width(item) - 1 > last - 1) return false;
      return under(item, spots[i]).every((strip, leg) => {
        // Two legs may share a strip if they're meant to be joined. That saves a wire.
        if ((taken[strip] !== undefined && taken[strip] !== item.nets[leg]) || (onChip(item) && chips.has(strip))) return false;
        taken[strip] = item.nets[leg];
        if (onChip(item)) chips.add(strip);
        return true;
      });
    });
  };

  const build = (spots: Spot[]) => {
    const at: Record<string, string[]> = {};
    const wires: string[][] = [];
    const used = new Set<string>();
    const bodies: Body[] = [];
    const strips: number[][] = [];
    const feeds: [string, number][] = [];
    let cost = 0;
    const holes = (strip: number) => (strip > 1000 ? "jihgf" : "abcde").split("").map((r) => `${r}${strip % 1000}`).filter((h) => !used.has(h));

    items.forEach((item, i) => {
      const legsAt = under(item, spots[i]);
      if (item.part) {
        const { kind, id } = item.part;
        const low = legsAt[0] > 1000;
        const rows = isChip(kind) ? "e" : kind === "POT" ? (low ? "ji" : "ab") : low ? "fghi" : "edcb";
        let best = Infinity;
        let chosen: Body | undefined;
        rows.split("").forEach((row, r) => {
          const tryAt = legsAt.map((strip) => `${isChip(kind) ? (strip > 1000 ? "f" : "e") : row}${strip % 1000}`);
          if (tryAt.some((h) => used.has(h))) return;
          const body = bodyOf(kind, tryAt);
          const q = bodies.reduce((s, b) => s + clash(body, b), r);
          if (q >= best) return;
          best = q;
          chosen = body;
          at[id] = tryAt;
        });
        if (!chosen) return void (cost += STUCK);
        cost += best;
        bodies.push(chosen);
        at[id].forEach((h) => used.add(h));
      }
      legsAt.forEach((strip, leg) => {
        const net = item.nets[leg];
        cost += PULL * Math.abs((strip % 1000) - (along[net] ?? strip % 1000));
        const rail = railOf(net);
        if (rail) {
          if (!feeds.some(([, s]) => s === strip)) feeds.push([rail, strip]);
        } else if (!(strips[net] ??= []).includes(strip)) strips[net].push(strip);
      });
    });

    /** Puts a lead part or wire in the best of some pairs of holes. */
    const lay = (kind: Part["kind"], pairs: [string[], string[]][]) => {
      let best = Infinity;
      let chosen: { body: Body; ends: string[] } | undefined;
      pairs.forEach(([from, to]) => from.forEach((a) => to.forEach((b) => {
        if (a === b) return;
        const body = bodyOf(kind, [a, b]);
        let q = stretch(body);
        for (let i = 0; i < bodies.length && q < best; i++) q += clash(body, bodies[i]);
        if (q >= best) return;
        best = q;
        chosen = { body, ends: [a, b] };
      })));
      if (!chosen) return void (cost += STUCK);
      cost += best;
      bodies.push(chosen.body);
      chosen.ends.forEach((h) => used.add(h));
      return chosen.ends;
    };
    const railNear = (rail: string, strip: number) =>
      [0, 1, -1, 2, -2, 3, -3].map((d) => `${rail === "v" ? "b+" : `${strip > 1000 && rail === "-" ? "b" : "t"}${rail}`}${(strip % 1000) + d}`).filter((h) => (parseHole(h)?.col ?? Infinity) <= COLUMNS && !used.has(h)).slice(0, 5);
    const wire = (pairs: [string[], string[]][]) => {
      const ends = lay("WIRE", pairs);
      if (ends) wires.push(ends);
    };

    feeds.forEach(([rail, strip]) => wire([[holes(strip), railNear(rail, strip)]]));
    strips.forEach((all) => {
      const joined = [all[0]];
      const rest = all.slice(1);
      while (rest.length) {
        let [from, to, least] = [0, 0, Infinity];
        joined.forEach((a, i) => rest.forEach((b, j) => {
          const far = Math.abs((a % 1000) - (b % 1000)) + ((a > 1000) === (b > 1000) ? 0 : 5);
          if (far < least) [from, to, least] = [i, j, far];
        }));
        wire([[holes(joined[from]), holes(rest[to])]]);
        joined.push(...rest.splice(to, 1));
      }
    });
    /** Which rail a part between two of them goes to. */
    const rowOf = (rail: string, other: string) => (rail === "v" ? "b+" : `${rail === "-" && other === "v" ? "b" : "t"}${rail}`);
    loose.forEach((p) => {
      const [a, b] = legs(p);
      const free = (net: number) => strips[net].map(holes);
      const [ra, rb] = [railOf(a), railOf(b)];
      const ends = lay(
        p.kind,
        ra && rb
          ? Array.from({ length: last - 3 }, (_, i) => [[`${rowOf(ra, rb)}${i + 2}`], [`${rowOf(rb, ra)}${i + (rowOf(ra, rb)[0] === rowOf(rb, ra)[0] ? 5 : 2)}`]].map((hs) => hs.filter((h) => !used.has(h))) as [string[], string[]])
          : ra
          ? strips[b].map((s) => [railNear(ra, s), holes(s)])
          : rb
          ? strips[a].map((s) => [holes(s), railNear(rb, s)])
          : free(a).flatMap((from) => free(b).map((to): [string[], string[]] => [from, to]))
      );
      if (ends) at[p.id] = ends;
    });

    stage.spare.forEach((need, net) => {
      const open = strips[net]?.reduce((n, s) => n + holes(s).length, 0) ?? need;
      if (open < need) cost += STUCK;
    });

    return { cost: cost + unlike(at), at, wires };
  };

  // Start with everything in a row, in the order the signal reaches it.
  const reach = (item: Item) => Math.min(...item.nets.map((n) => way[n] ?? Infinity));
  const next = [2, 2];
  let spots: Spot[] = [];
  items.map((_, i) => i).sort((a, b) => (reach(items[a]) > reach(items[b]) ? 1 : -1)).forEach((i) => {
    if (items[i].spare) return void (spots[i] = { low: false, col: 2, turned: false, parked: true });
    const low = next[1] < next[0];
    const col = onChip(items[i]) ? Math.max(...next) : next[low ? 1 : 0];
    spots[i] = { low, col, turned: false };
    if (onChip(items[i])) next.fill(col + width(items[i]));
    else next[low ? 1 : 0] = col + width(items[i]);
  });
  if (!items.length) return build([]);
  if (!fits(spots)) return columns < COLUMNS ? layOut(circuit, ms, seed, stage, columns + 10) : null;

  let cost = build(spots).cost;
  let best = { spots, cost };
  const start = Date.now();
  for (let done = 0; done < 1; done = (Date.now() - start) / ms) {
    // It accepts worse boards readily at first, then less and less.
    const heat = 25 * Math.pow(0.01, done);
    const tried = spots.map((s) => ({ ...s }));
    const i = pick(items.length);
    const s = tried[i];
    const what = random();
    if (items[i].spare && what < 0.5) {
      s.parked = !s.parked;
      s.col = Math.round(along[items[i].nets[0]] ?? last / 2) + pick(13) - 6;
    } else if (what < 0.4) s.col += pick(9) - 4;
    else if (what < 0.52) {
      s.low = !s.low;
      s.col += pick(5) - 2;
    } else if (what < 0.62) s.turned = !s.turned;
    else if (what < 0.82) {
      const o = tried[pick(items.length)];
      [s.col, o.col, s.low, o.low] = [o.col, s.col, o.low, s.low];
    } else if (what < 0.93) {
      const from = 2 + pick(last);
      const by = random() < 0.5 ? 1 : -1;
      tried.filter((t) => t.col >= from).forEach((t) => (t.col += by));
    } else {
      s.low = random() < 0.5;
      s.col = 2 + pick(last);
    }
    if (!fits(tried)) continue;
    const now = build(tried).cost;
    if (now >= cost && random() >= Math.exp((cost - now) / heat)) continue;
    spots = tried;
    cost = now;
    if (cost < best.cost) best = { spots, cost };
  }

  return build(best.spots);
}
