// Lays the board out like the schematic: the signal runs from left to right, with the supply along the top, ground and
// the bias voltage along the bottom, and each loop on a board of its own underneath. Stages are placed one at a time (see tidy.ts),
// with those that are the same circuit laid out the same way; then the jacks and the wires between stages go in.

import { Sim } from "./engine";
import { Drawing, drawSchematic } from "./layout";
import { COLUMNS, MOST, NetPart, Netlist, boardOf, buildNetlist, parseHole, placeOf, stripOf } from "./netlist";
import { Part, isJack, pinOrder } from "./parts";
import { sectionsOf } from "./sections";
import { bodyOf, cable, clash, layOut, offBoard, onRight, railsOf, stretch, widthOf } from "./tidy";

/** Empty columns between stages. */
const GAP = 3;
/** The columns stages go in, leaving the edges for power. */
const [START, END] = [3, COLUMNS - 3];
/** The most columns of parts to put on one board together, which leaves about as many for the wires. */
const FULL = 32;

const legs = (p: NetPart) => pinOrder(p).map((pin) => p.nets[pin]);
const eitherWay = (p: Part) => p.kind === "R" || p.kind === "L" || (p.kind === "C" && p.value! < 1e-6);

/** Which part of `b` does the job of each part of `a`, and whether it's the other way round; null if `b` doesn't have all of `a` in it. */
export function twins(a: NetPart[], b: NetPart[], isRail: (net: number) => boolean): Map<string, { id: string; flipped: boolean }> | null {
  if (a.length > b.length) return null;
  // Each part next to one before it, so that a wrong turn shows up soon.
  const order: NetPart[] = [];
  const rest = [...a];
  while (rest.length) {
    const next = rest.findIndex((p) => order.some((o) => o.nets.some((n) => !isRail(n) && p.nets.includes(n))));
    order.push(...rest.splice(Math.max(0, next), 1));
  }
  const found = new Map<string, { id: string; flipped: boolean }>();
  const [there, back] = [new Map<number, number>(), new Map<number, number>()];
  let tries = 20_000;
  const match = (i: number): boolean => {
    if (i === order.length) return true;
    const p = order[i];
    const alike = (o: NetPart) => Number(o.value === p.value) + Number(o.model === p.model);
    const options = b.filter((o) => o.kind === p.kind && !Array.from(found.values()).some((f) => f.id === o.id)).sort((x, y) => alike(y) - alike(x));
    for (const o of options) {
      for (const flipped of eitherWay(p) && eitherWay(o) ? [false, true] : [false]) {
        if (!tries--) return false;
        const [from, to] = [legs(p), flipped ? legs(o).reverse() : legs(o)];
        const fresh: number[] = [];
        const fits = from.every((n, leg) => {
          const m = to[leg];
          if (isRail(n) || isRail(m)) return n === m;
          if (there.has(n) || back.has(m)) return there.get(n) === m && back.get(m) === n;
          there.set(n, m);
          back.set(m, n);
          fresh.push(n);
          return true;
        });
        if (fits) {
          found.set(p.id, { id: o.id, flipped });
          if (match(i + 1)) return true;
          found.delete(p.id);
        }
        fresh.forEach((n) => {
          back.delete(there.get(n)!);
          there.delete(n);
        });
      }
    }
    return false;
  };
  return match(0) ? found : null;
}

interface Laid {
  at: Record<string, string[]>;
  wires: string[][];
}
const along = (hole: string, by: number) => {
  const { row, col } = parseHole(hole)!;
  return `${row}${col + by}`;
};

interface Group {
  ids: string[];
  /** The loop it's part of, from 1; 0 for the main signal path. */
  lane: number;
}
/** The pedal's stages in the order the schematic has them: the main path, then each loop, followed by any chip it shares with the next. */
function stagesOf(netlist: Netlist, { trunks, lanes }: Drawing): Group[] {
  const groups = new Map<string, Group & { xs: number[] }>();
  const sections = sectionsOf(netlist, new Sim(netlist, 48000).resting());
  netlist.parts.filter((p) => !offBoard(p)).forEach((p) => {
    const mine = Array.from(new Set(p.nets.map((n) => lanes[n]).filter(Boolean))).sort((a, b) => a - b);
    const key = mine.length > 1 ? `shared ${p.id}` : mine.length ? `loop ${mine[0]}` : sections.find((s) => s.parts.includes(p.id))?.name ?? "rest";
    const group = groups.get(key) ?? { ids: [], lane: mine[0] ?? 0, xs: [] };
    group.ids.push(p.id);
    group.xs.push(...(mine.length ? [mine.length] : p.nets.map((n) => trunks[n]).filter((x) => x !== undefined)));
    groups.set(key, group);
  });
  const at = ({ xs }: { xs: number[] }) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : Number.MAX_VALUE);
  return Array.from(groups.values()).sort((a, b) => a.lane - b.lane || at(a) - at(b));
}

/** The same circuit, laid out like its schematic. Two goes can differ, by `seed`. Takes about `ms` milliseconds. Throws, in plain words, if it can't. */
export function arrange(parts: Part[], ms: number, seed = 1): Part[] {
  const circuit = { name: "", parts };
  const netlist = buildNetlist(circuit);
  const drawing = drawSchematic(netlist);
  const { trunks, bias } = drawing;
  const drawn = drawnAt(drawing);
  const groups = stagesOf(netlist, drawing);
  const lying = netlist.parts.filter((p) => !offBoard(p));
  const stages = groups.map(({ ids }) => lying.filter((p) => ids.includes(p.id)));
  if (!lying.length) throw new Error("there's nothing on the board to lay out");

  const railOf = railsOf(netlist, bias);
  const isRail = (net: number) => !!railOf(net);
  const across = (p: NetPart) => {
    const xs = p.nets.map((n) => trunks[n]).filter((x) => x !== undefined);
    return xs.reduce((a, x) => a + x, 0) / (xs.length || 1);
  };
  /** A stage too big for one board, in pieces that fit, still in the schematic's order. */
  const fitting = (stage: NetPart[]): NetPart[][] => {
    if (stage.reduce((n, p) => n + widthOf(p), 0) <= FULL) return [stage];
    const sorted = [...stage].sort((p, q) => across(p) - across(q));
    const pieces: NetPart[][] = [[]];
    let width = 0;
    sorted.forEach((p) => {
      if (width + widthOf(p) > FULL) [width] = [0, pieces.push([])];
      width += widthOf(p);
      pieces[pieces.length - 1].push(p);
    });
    return pieces;
  };
  // Two loops may differ by a part or two. What they have in common is lined up, and the extra parts go just after it.
  const cores = stages.filter((s) => s.length >= 5).sort((a, b) => a.length - b.length);
  const split = new Map<NetPart[], NetPart[]>();
  cores.forEach((core, i) => {
    if (split.has(core)) return;
    cores.slice(i + 1).forEach((stage) => {
      const same = !split.has(stage) && core.length < stage.length && core.length >= stage.length * 0.6 && twins(core, stage, isRail);
      if (same) split.set(stage, stage.filter((p) => Array.from(same.values()).some((t) => t.id === p.id)));
    });
  });
  const filled = stages.flatMap((s) => {
    const core = split.get(s);
    return core ? [core, s.filter((p) => !core.includes(p))] : [s];
  }).filter((s) => s.length).flatMap(fitting);
  const outside = netlist.parts.filter(offBoard);
  /** Holes a stage has to keep free on each connection, for what it joins elsewhere. */
  const spare = (stage: NetPart[]) => {
    const need: number[] = [];
    stage.forEach((p) => p.nets.forEach((net) => {
      const jacks = outside.filter((o) => o.nets.includes(net)).length;
      need[net] = jacks + (lying.some((o) => !stage.includes(o) && o.nets.includes(net)) ? 2 : 0);
    }));
    return need;
  };

  // Stages that are the same circuit share one layout.
  const kinds: { stage: NetPart[]; spare: number[]; copies: { index: number; same?: ReturnType<typeof twins> }[] }[] = [];
  filled.forEach((stage, index) => {
    for (const kind of kinds) {
      const same = kind.stage.length === stage.length && twins(kind.stage, stage, isRail);
      if (!same) continue;
      const mine = spare(stage);
      kind.stage.forEach((p) => {
        const { id, flipped } = same.get(p.id)!;
        const twin = stage.find((o) => o.id === id)!;
        const nets = flipped ? legs(twin).reverse() : legs(twin);
        legs(p).forEach((net, leg) => (kind.spare[net] = Math.max(kind.spare[net], mine[nets[leg]])));
      });
      kind.copies.push({ index, same });
      return;
    }
    kinds.push({ stage, spare: spare(stage), copies: [{ index }] });
  });

  const work = kinds.reduce((n, k) => n + k.stage.length ** 2, 0);
  const laid: Laid[] = [];
  kinds.forEach(({ stage, spare: need, copies }) => {
    const goes = [seed, seed + 100].map((s) => layOut(circuit, (ms * stage.length ** 2) / work / 2, s, { ids: new Set(stage.map((p) => p.id)), spare: need, trunks, bias, drawn }));
    const [best] = goes.filter((go): go is NonNullable<typeof go> => !!go && stage.every((p) => go.at[p.id]?.length === p.at.length && go.at[p.id].every(parseHole))).sort((a, b) => a.cost - b.cost);
    if (!best) throw new Error(`there's no good way to lay out ${stage.slice(0, 3).map((p) => p.id).join(", ")} together`);
    copies.forEach(({ index, same }) => {
      laid[index] = {
        at: Object.fromEntries(stage.map((p) => {
          const twin = same?.get(p.id);
          return [twin?.id ?? p.id, twin?.flipped ? [...best.at[p.id]].reverse() : best.at[p.id]];
        })),
        wires: best.wires,
      };
    });
  });

  // The main path starts at the top left and goes on to another board when one is full. Each loop has a board of its own.
  const at: Record<string, string[]> = {};
  const wires: string[][] = [];
  const laneOf = (stage: NetPart[]) => groups.find((g) => g.ids.includes(stage[0].id))!.lane;
  let [board, next, lane] = [0, START, 0];
  laid.forEach((stage, i) => {
    const cols = [...Object.values(stage.at), ...stage.wires].flat().map((h) => parseHole(h)!.col);
    const width = Math.max(...cols) - Math.min(...cols);
    const fresh = laneOf(filled[i]) !== lane;
    if (next > START && (fresh || next + width > END)) [board, next] = [board + 1, START];
    lane = laneOf(filled[i]);
    const by = board * COLUMNS + next - Math.min(...cols);
    next += width + GAP;
    if ((board + 1) * COLUMNS > MOST) throw new Error("it would take more boards than there's room for");
    Object.entries(stage.at).forEach(([id, holes]) => (at[id] = holes.map((h) => along(h, by))));
    stage.wires.forEach((w) => wires.push(w.map((h) => along(h, by))));
  });

  const used = new Set([...Object.values(at), ...wires].flat());
  const bodies = [...lying.map((p) => bodyOf(p.kind, at[p.id])), ...wires.map((w) => bodyOf("WIRE", w))];
  const free = (strip: string) => (strip[0] === "t" ? "abcde" : "jihgf").split("").map((r) => `${r}${strip.slice(1)}`).filter((h) => !used.has(h));
  const take = (hole: string) => {
    used.add(hole);
    return hole;
  };
  const col = (strip: string) => Number(strip.slice(1));

  /** Each connection's strips, in clusters that are joined already. */
  const clusters: string[][][] = [];
  laid.forEach((_, i) => {
    const mine: string[][] = [];
    filled[i].forEach((p) => legs(p).forEach((net, leg) => {
      const strip = stripOf(at[p.id][leg]);
      if (!isRail(net) && strip.length > 1 && !/[+-]/.test(strip) && !(mine[net] ??= []).includes(strip)) mine[net].push(strip);
    }));
    mine.forEach((strips, net) => (clusters[net] ??= []).push(strips));
  });
  // A stage's own wires can lead to strips no part is on.
  const wiredTo = (strips: string[]) => {
    const all = [...strips];
    for (let i = 0; i < all.length; i++) wires.forEach((w) => {
      const ends = w.map(stripOf);
      if (ends.includes(all[i])) ends.filter((s) => !/[+-]/.test(s) && !all.includes(s)).forEach((s) => all.push(s));
    });
    return all;
  };
  clusters.forEach((all, net) => (clusters[net] = all.map(wiredTo)));

  outside.forEach((p) => {
    at[p.id] = legs(p).map((net) => {
      if (isRail(net)) return "";
      // Jacks that only join each other get a strip to meet on.
      if (!clusters[net]) {
        const c = Array.from({ length: MOST }, (_, i) => i + 1).find((i) => i % COLUMNS >= START && i % COLUMNS <= END && free(`t${i}`).length === 5)!;
        clusters[net] = [[`t${c}`]];
      }
      const options = clusters[net].flat().flatMap(free).map((hole) => {
        const lead = cable(p, hole);
        return { hole, cost: Math.hypot(lead.a[0] - lead.b[0], lead.a[1] - lead.b[1]) + bodies.reduce((sum, b) => sum + clash(lead, b), 0) };
      });
      if (!options.length) throw new Error(`there's no free hole for ${p.id}`);
      const hole = take(options.sort((a, b) => a.cost - b.cost)[0].hole);
      if (isJack(p.kind)) bodies.push(cable(p, hole));
      return hole;
    });
  });

  /** The best wire between two strips, or along a strip's row to another. */
  const wire = (from: string[], to: string[]) => {
    let best = { cost: Infinity, ends: [] as string[] };
    from.forEach((a) => to.forEach((b) => {
      const body = bodyOf("WIRE", [a, b]);
      let cost = stretch(body);
      for (let i = 0; i < bodies.length && cost < best.cost; i++) cost += clash(body, bodies[i]);
      if (cost < best.cost) best = { cost, ends: [a, b] };
    }));
    return best;
  };
  /** Between two strips: straight, or along a row, up or down and along again, by way of columns with nothing in them. */
  const path = (s: string, t: string) => {
    const straight = wire(free(s), free(t));
    let best = { cost: straight.cost, wires: [straight.ends] };
    const [sb, tb] = [boardOf(col(s)), boardOf(col(t))];
    if (s[0] === t[0] && sb === tb) return best;
    const [sx, tx] = [col(s) - sb * COLUMNS, col(t) - tb * COLUMNS];
    for (let x = Math.max(1, Math.min(sx, tx) - 3); x <= Math.min(COLUMNS, Math.max(sx, tx) + 3); x++) {
      const [near, far] = [`${s[0]}${sb * COLUMNS + x}`, `${t[0]}${tb * COLUMNS + x}`];
      if ((near !== s && free(near).length < 5) || (far !== t && free(far).length < 5)) continue;
      // The hop up or down takes the holes that face each other, and leaves them to it.
      const facing = (strip: string, other: string) => [...free(strip)].sort((a, b) => Math.abs(placeOf(a)[1] - placeOf(`${other[0] === "t" ? "c" : "h"}${col(other)}`)[1]) - Math.abs(placeOf(b)[1] - placeOf(`${other[0] === "t" ? "c" : "h"}${col(other)}`)[1]));
      const [up, down] = [facing(near, far), facing(far, near)];
      const legs = [
        ...(s === near ? [] : [wire(free(s).filter((h) => up.slice(1).some((o) => o[0] === h[0])), up.slice(1))]),
        wire(up.slice(0, 1), down.slice(0, 1)),
        ...(t === far ? [] : [wire(down.slice(1), free(t).filter((h) => down.slice(1).some((o) => o[0] === h[0])))]),
      ];
      const cost = legs.reduce((sum, l) => sum + l.cost, 0);
      if (cost < best.cost) best = { cost, wires: legs.map((l) => l.ends) };
    }
    return best;
  };
  clusters.forEach((all) => {
    const joined = [...(all[0] ?? [])];
    // The next stage along that has it, from wherever it's nearest.
    all.slice(1).forEach((strips) => {
      const [best] = joined.flatMap((s) => strips.map((t) => path(s, t))).sort((a, b) => a.cost - b.cost);
      if (!best || best.cost === Infinity) throw new Error("two of the stages have no free holes left to join them by");
      best.wires.forEach((ends) => {
        wires.push(ends.map(take));
        bodies.push(bodyOf("WIRE", ends));
        ends.map(stripOf).forEach((s) => !joined.includes(s) && joined.push(s));
      });
      joined.push(...strips.filter((s) => !joined.includes(s)));
    });
  });

  // The bottom − rail is joined to the top one, at the end of the first board.
  const lower = (rail: string) => Array.from(used).some((h) => h.startsWith(`b${rail}`));
  if (lower("-")) wires.push([`t-${COLUMNS - 1}`, `b-${COLUMNS - 1}`].map(take));
  outside.forEach((p) => legs(p).forEach((net, i) => {
    const rail = railOf(net);
    if (!rail) return;
    const row = rail === "v" ? "b+" : `${rail === "-" && p.kind !== "BAT" && lower(rail) ? "b" : "t"}${rail}`;
    // Sends and returns sit under their own loop.
    const beside = p.kind === "SEND" || p.kind === "RET" ? at[p.id].filter(Boolean).map((h) => parseHole(h)!.col + 1)[0] : undefined;
    const step = !beside && onRight(p) ? -1 : 1;
    const tip = at[p.id].find(Boolean);
    let c = beside ?? (tip ? boardOf(parseHole(tip)!.col) : 0) * COLUMNS + (onRight(p) ? COLUMNS : 1);
    while (used.has(`${row}${c}`)) c += step;
    at[p.id][i] = take(`${row}${c}`);
  }));

  const result: Part[] = [
    ...parts.filter((p) => p.kind !== "WIRE").map((p) => ({ ...p, at: at[p.id] })),
    ...wires.map((ends, i): Part => ({ id: `W${i + 1}`, kind: "WIRE", at: ends })),
  ];
  // Never hand back a different circuit, however it came about.
  const holes = result.flatMap((p) => p.at);
  const same = holes.every(parseHole) && buildNetlist({ name: "", parts: result }).parts.every((p, i) => p.nets.every((n, pin) => n === netlist.parts[i].nets[pin]));
  if (!same || new Set(holes).size !== holes.length) throw new Error("the parts wouldn't fit without changing the circuit");
  return result;
}

/** Where the schematic draws each part. A chip drawn as several units is in the middle of them. */
export function drawnAt({ symbols }: Drawing): Record<string, [x: number, y: number]> {
  const found: Record<string, [number, number]> = {};
  symbols.forEach(({ part: { id } }) => {
    const units = symbols.filter((s) => s.part.id === id);
    found[id] = [units.reduce((sum, s) => sum + s.x, 0) / units.length, units.reduce((sum, s) => sum + s.y, 0) / units.length];
  });
  return found;
}

/** How far a board is from its schematic: the share of parts, taken two at a time, that are the other way round, left to right and top to bottom. */
export function astray(parts: Part[]): { across: number; down: number } {
  const netlist = buildNetlist({ name: "", parts });
  const drawing = drawSchematic(netlist);
  const drawn = drawnAt(drawing);
  const lying = netlist.parts.filter((p) => !offBoard(p) && drawn[p.id] && drawing.symbols.filter((s) => s.part.id === p.id).length === 1).map((p) => {
    const holes = p.at.map(placeOf);
    const middle = [0, 1].map((i) => holes.reduce((sum, h) => sum + h[i], 0) / holes.length);
    return { lane: Math.max(0, ...p.nets.map((n) => drawing.lanes[n] ?? 0)), board: boardOf(parseHole(p.at[0])!.col), x: middle[0], y: middle[1], drawn: drawn[p.id] };
  });
  const count = { across: [0, 0], down: [0, 0] };
  lying.forEach((p, i) => lying.slice(i + 1).forEach((q) => {
    if (p.lane !== q.lane) return;
    const [dx, dy] = [q.drawn[0] - p.drawn[0], q.drawn[1] - p.drawn[1]];
    const along = (q.board - p.board) * COLUMNS + q.x - p.x;
    if (Math.abs(dx) > 4) {
      count.across[1]++;
      if (along * dx < 0) count.across[0]++;
    }
    if (Math.abs(dy) > 4 && Math.abs(dx) < 12 && p.board === q.board) {
      count.down[1]++;
      if ((q.y - p.y) * dy < 0) count.down[0]++;
    }
  }));
  const share = ([wrong, all]: number[]) => (all ? wrong / all : 0);
  return { across: share(count.across), down: share(count.down) };
}
