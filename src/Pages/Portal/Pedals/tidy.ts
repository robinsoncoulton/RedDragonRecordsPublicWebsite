// Lays a pedal out afresh on the board. The connections are the only thing kept: every wire is thrown away and only the
// ones the new places need are put back. It shuffles parts about for a set time, keeping what makes the board less
// tangled (simulated annealing), so two goes can come out differently.

import { COLUMNS, NetPart, ROW_Y, buildNetlist, parseHole, plusRails } from "./netlist";
import { Circuit, KINDS, Part, isJack, pinOrder } from "./parts";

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

const LAST = COLUMNS - 1;
/** What each column costs that something is away from its place in the order the signal runs. */
const PULL = 0.5;
/** Worse than any tangle: something has nowhere to go. */
const STUCK = 300;

const point = (hole: string): Point => {
  const { row, col } = parseHole(hole)!;
  return [col, ROW_Y[row]];
};
const offBoard = (p: Part) => p.kind === "BAT" || isJack(p.kind);
const onRight = (p: Part) => p.kind === "OUT" || p.kind === "SEND";
/** A jack's signal lead, from its hole to roughly where the jack is drawn beside the board. */
const cable = (p: Part, hole: string): Body => ({ a: point(hole), b: [onRight(p) ? 67 : -3, 12], type: "wire" });

function bodyOf(kind: Part["kind"], at: string[]): Body {
  const a = point(at[0]);
  const b = point(at[at.length - 1]);
  if (kind === "WIRE") return { a, b, type: "wire" };
  if (KINDS[kind].shape === "leads") {
    const half = Math.min(0.5, 1 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1));
    const mid = (t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    return { a, b, core: { a: mid(0.5 - half), b: mid(0.5 + half), reach: 0.42 }, type: "leads" };
  }
  const rigid = (from: Point, to: Point, reach: number): Body => ({ a: from, b: to, core: { a: from, b: to, reach }, type: "rigid" });
  const [left, right] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
  if (kind === "U") return rigid([left, 10.5], [left + 3, 10.5], 1.7);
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
function clash(m: Body, n: Body): number {
  if (!meet(m, n, (m.core?.reach ?? 0.2) + (n.core?.reach ?? 0.2))) return 0;
  if (m.core && n.core && meet(m.core, n.core, m.core.reach + n.core.reach)) return 60;
  if ((m.core && meet(m.core, n, m.core.reach + 0.15)) || (n.core && meet(n.core, m, n.core.reach + 0.15))) return m.type === "rigid" || n.type === "rigid" ? 20 : 12;
  return meet(m, n, 0.3) ? (m.type === "wire" && n.type === "wire" ? 6 : 3) : 0;
}

/** Long and slanting are harder to follow, and a part squeezed between close holes hides its markings. */
function stretch({ a, b, type }: Body): number {
  const [x, y] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  const long = Math.hypot(x, y);
  return (type === "wire" ? 6 + long * 0.7 : long + Math.max(0, 2.9 - long) * 6) + Math.max(0, long - 9) * 2 + (Math.min(x, y) ? 2 + Math.min(x, y) * 1.2 : 0);
}

/** How hard a board is to read: lower is better. */
export function tangle(parts: Part[]): number {
  const jacks = parts.filter((p) => isJack(p.kind) && !/[+-]/.test(p.at[0]));
  const lying = parts.filter((p) => !offBoard(p));
  const bodies = [...lying.map((p) => bodyOf(p.kind, p.at)), ...jacks.map((p) => cable(p, p.at[0]))];
  return bodies.reduce((sum, m, i) => sum + (m.type === "rigid" || i >= lying.length ? 0 : stretch(m)) + bodies.slice(i + 1).reduce((s, n) => s + clash(m, n), 0), 0);
}

/** The same circuit on a tidier board, or null if it found none better. Takes `ms` milliseconds. */
export function tidy(circuit: Circuit, ms: number, seed = 1): Part[] | null {
  const netlist = buildNetlist(circuit);
  const { parts } = netlist;
  const uses = (net: number) => parts.reduce((n, p) => n + p.nets.filter((o) => o === net).length, 0);
  const plus = plusRails(netlist).sort((a, b) => uses(b) - uses(a))[0];
  const railOf = (net: number) => (net === 0 ? "-" : net === plus ? "+" : null);
  const legs = (p: NetPart) => pinOrder(p).map((pin) => p.nets[pin]);

  let state = (seed * 7919) >>> 0;
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const pick = (n: number) => Math.floor(random() * n);

  const items: Item[] = parts.filter((p) => KINDS[p.kind].shape !== "leads").map((part) => ({ part, nets: legs(part) }));
  // Chips first, as they can only go in the middle, then knobs, which need the outside.
  const rank = ({ part }: Item) => (part!.kind === "U" ? 0 : part!.kind === "POT" ? 1 : 2);
  items.sort((a, b) => rank(a) - rank(b));
  const loose = parts.filter((p) => KINDS[p.kind].shape === "leads" && !offBoard(p));
  const outside = parts.filter(offBoard);

  // A strip has five holes: enough of them for every lead, and for the wires between a net's strips.
  for (let net = 1; net < netlist.nets; net++) {
    if (railOf(net)) continue;
    const leads = [...loose, ...outside].reduce((n, p) => n + p.nets.filter((o) => o === net).length, 0);
    let strips = items.reduce((n, item) => n + item.nets.filter((o) => o === net).length, 0);
    let room = strips * 4;
    while (leads && (!strips || leads + 2 * (strips - 1) > room)) {
      items.push({ nets: [net] });
      strips++;
      room += 5;
    }
  }

  /** How many parts each net is from the jacks of a kind, not counting through the rails. */
  const stepsFrom = (kinds: string[]) => {
    const far: number[] = [];
    const queue = parts.filter((p) => kinds.includes(p.kind)).map((p) => p.nets[0]);
    queue.forEach((net) => (far[net] = 0));
    while (queue.length) {
      const net = queue.shift()!;
      parts.filter((p) => !offBoard(p) && p.nets.includes(net)).forEach((p) => p.nets.forEach((n) => {
        if (railOf(n) || far[n] !== undefined) return;
        far[n] = far[net] + 1;
        queue.push(n);
      }));
    }
    return far;
  };
  items.filter((item) => item.part?.kind === "U").forEach((chip) => chip.nets.forEach((net) => {
    const crowded = loose.some((p) => p.nets.includes(net) && p.nets.every((n) => chip.nets.includes(n)));
    if (crowded && !railOf(net) && !items.some((o) => o.spare && o.nets[0] === net)) items.push({ nets: [net], spare: true });
  }));

  const isChip = (item: Item) => item.part?.kind === "U";
  const width = (item: Item) => (isChip(item) ? 4 : item.nets.length);
  /** The strip under each leg: its column, plus 100 on the lower half. */
  const under = (item: Item, { low, col, turned, parked }: Spot) =>
    parked ? [] : item.nets.map((_, i) => (isChip(item) ? (i < 4 ? 100 + col + i : col + 7 - i) : (low ? 100 : 0) + (turned ? col + item.nets.length - 1 - i : col + i)));
  // The signal should run from left to right, over enough of the board to leave some air.
  const [before, after] = [stepsFrom(["IN"]), stepsFrom(["OUT"])];
  const wide = Math.min(LAST - 4, items.reduce((n, item) => n + (item.spare ? 0 : width(item)), 0) * 2.2);
  const along = before.map((n, net) => (after[net] === undefined ? undefined : (COLUMNS - wide) / 2 + (wide * n) / (n + after[net] || 1)));
  const fits = (spots: Spot[]) => {
    const taken: Record<number, number> = {};
    const chips = new Set<number>();
    return items.every((item, i) => {
      if (spots[i].col < 2 || spots[i].col + width(item) - 1 > LAST - 1) return false;
      return under(item, spots[i]).every((strip, leg) => {
        // Two legs may share a strip if they're meant to be joined. That saves a wire.
        if ((taken[strip] !== undefined && taken[strip] !== item.nets[leg]) || (isChip(item) && chips.has(strip))) return false;
        taken[strip] = item.nets[leg];
        if (isChip(item)) chips.add(strip);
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
    const holes = (strip: number) => (strip > 100 ? "jihgf" : "abcde").split("").map((r) => `${r}${strip % 100}`).filter((h) => !used.has(h));

    items.forEach((item, i) => {
      const legsAt = under(item, spots[i]);
      if (item.part) {
        const { kind, id } = item.part;
        const low = legsAt[0] > 100;
        const rows = kind === "U" ? "e" : kind === "POT" ? (low ? "ji" : "ab") : low ? "fghi" : "edcb";
        let best = Infinity;
        let chosen: Body | undefined;
        rows.split("").forEach((row, r) => {
          const tryAt = legsAt.map((strip) => `${kind === "U" ? (strip > 100 ? "f" : "e") : row}${strip % 100}`);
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
        cost += PULL * Math.abs((strip % 100) - (along[net] ?? strip % 100));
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
      [0, 1, -1, 2, -2, 3, -3].map((d) => `${strip > 100 ? "b" : "t"}${rail}${(strip % 100) + d}`).filter((h) => parseHole(h) && !used.has(h)).slice(0, 5);
    const wire = (pairs: [string[], string[]][]) => {
      const ends = lay("WIRE", pairs);
      if (ends) wires.push(ends);
    };

    // The jacks take the strips nearest their own side.
    outside.forEach((p) => {
      const right = onRight(p);
      at[p.id] = legs(p).map((net) => {
        if (railOf(net)) return "";
        const [hole] = strips[net].filter((s) => holes(s).length).sort((a, b) => (right ? (b % 100) - (a % 100) : (a % 100) - (b % 100))).map((s) => holes(s)[0]);
        if (!hole) {
          cost += STUCK;
          return "";
        }
        used.add(hole);
        if (isJack(p.kind)) {
          const lead = cable(p, hole);
          cost += bodies.reduce((s, b) => s + clash(lead, b), 0);
          bodies.push(lead);
        }
        return hole;
      });
    });
    feeds.forEach(([rail, strip]) => wire([[holes(strip), railNear(rail, strip)]]));
    strips.forEach((all) => {
      const joined = [all[0]];
      const rest = all.slice(1);
      while (rest.length) {
        let [from, to, least] = [0, 0, Infinity];
        joined.forEach((a, i) => rest.forEach((b, j) => {
          const far = Math.abs((a % 100) - (b % 100)) + ((a > 100) === (b > 100) ? 0 : 5);
          if (far < least) [from, to, least] = [i, j, far];
        }));
        wire([[holes(joined[from]), holes(rest[to])]]);
        joined.push(...rest.splice(to, 1));
      }
    });
    loose.forEach((p) => {
      const [a, b] = legs(p);
      const free = (net: number) => strips[net].map(holes);
      const [ra, rb] = [railOf(a), railOf(b)];
      const ends = lay(
        p.kind,
        ra && rb
          ? Array.from({ length: LAST - 3 }, (_, i) => [[`t${ra}${i + 2}`], [`t${rb}${i + 5}`]].map((hs) => hs.filter((h) => !used.has(h))) as [string[], string[]])
          : ra
          ? strips[b].map((s) => [railNear(ra, s), holes(s)])
          : rb
          ? strips[a].map((s) => [holes(s), railNear(rb, s)])
          : free(a).flatMap((from) => free(b).map((to): [string[], string[]] => [from, to]))
      );
      if (ends) at[p.id] = ends;
    });

    // The bottom rails, if anything uses them, and whatever off the board goes to a rail.
    const railHole = (rail: string, from: number, step: number) => {
      let col = from;
      while (used.has(`${rail}${col}`)) col += step;
      const hole = `${rail}${col}`;
      used.add(hole);
      return parseHole(hole) ? hole : "";
    };
    const lower = (rail: string) => Array.from(used).some((h) => h.startsWith(`b${rail}`));
    const end = Math.min(LAST, Math.max(...bodies.map((b) => Math.max(b.a[0], b.b[0])).filter((x) => x <= COLUMNS), 0) + 2);
    ["-", "+"].filter(lower).forEach((rail, i) => {
      let col = Math.min(COLUMNS, Math.ceil(end) + i);
      while (used.has(`t${rail}${col}`) || used.has(`b${rail}${col}`)) col--;
      wires.push([`t${rail}${col}`, `b${rail}${col}`]);
      wires[wires.length - 1].forEach((h) => used.add(h));
      cost += 15;
    });
    outside.forEach((p) => legs(p).forEach((net, i) => {
      const rail = railOf(net);
      if (!rail) return;
      const right = onRight(p);
      at[p.id][i] = railHole(`${p.kind !== "BAT" && lower(rail) ? "b" : "t"}${rail}`, right ? COLUMNS : 1, right ? -1 : 1);
    }));
    return { cost, at, wires };
  };

  // Start with everything in a row, in the order the signal reaches it.
  const reach = (item: Item) => Math.min(...item.nets.map((n) => before[n] ?? 99));
  const next = [2, 2];
  let spots: Spot[] = [];
  items.map((_, i) => i).sort((a, b) => reach(items[a]) - reach(items[b])).forEach((i) => {
    if (items[i].spare) return void (spots[i] = { low: false, col: 2, turned: false, parked: true });
    const low = next[1] < next[0];
    const col = isChip(items[i]) ? Math.max(...next) : next[low ? 1 : 0];
    spots[i] = { low, col, turned: false };
    if (isChip(items[i])) next.fill(col + 4);
    else next[low ? 1 : 0] = col + width(items[i]);
  });
  if (!items.length || !fits(spots)) return null;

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
      s.col = Math.round(along[items[i].nets[0]] ?? LAST / 2) + pick(13) - 6;
    } else if (what < 0.4) s.col += pick(9) - 4;
    else if (what < 0.52) {
      s.low = !s.low;
      s.col += pick(5) - 2;
    } else if (what < 0.62) s.turned = !s.turned;
    else if (what < 0.82) {
      const o = tried[pick(items.length)];
      [s.col, o.col, s.low, o.low] = [o.col, s.col, o.low, s.low];
    } else if (what < 0.93) {
      const from = 2 + pick(LAST);
      const by = random() < 0.5 ? 1 : -1;
      tried.filter((t) => t.col >= from).forEach((t) => (t.col += by));
    } else {
      s.low = random() < 0.5;
      s.col = 2 + pick(LAST);
    }
    if (!fits(tried)) continue;
    const now = build(tried).cost;
    if (now >= cost && random() >= Math.exp((cost - now) / heat)) continue;
    spots = tried;
    cost = now;
    if (cost < best.cost) best = { spots, cost };
  }

  const { at, wires } = build(best.spots);
  const others = circuit.parts.filter((p) => p.kind !== "WIRE");
  if (others.some((p) => at[p.id]?.length !== p.at.length || !at[p.id].every(parseHole))) return null;
  const laid: Part[] = [...others.map((p) => ({ ...p, at: at[p.id] })), ...wires.map((ends, i): Part => ({ id: `W${i + 1}`, kind: "WIRE", at: ends }))];
  // Never hand back a different circuit, however it came about.
  const same = buildNetlist({ ...circuit, parts: laid }).parts.every((p, i) => p.nets.every((n, pin) => n === parts[i].nets[pin]));
  const holes = laid.flatMap((p) => p.at);
  return same && new Set(holes).size === holes.length && tangle(laid) < tangle(circuit.parts) ? laid : null;
}
