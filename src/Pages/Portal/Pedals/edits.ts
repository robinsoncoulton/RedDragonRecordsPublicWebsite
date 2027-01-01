// Carries out the assistant's changes on the board. It says what joins what; this finds the holes, and adds wires
// where a part can't reach.

import type { PedalAnswer } from "../../../Api/portal";
import { arrange, drawnAt } from "./arrange";
import { Point, drawSchematic } from "./layout";
import { COLUMNS, MOST, ROW_Y, boardOf, buildNetlist, columnsOf, footprint, isFree, parseHole, placeOf, plusRails, stripOf, swapModel } from "./netlist";
import { Circuit, KINDS, Kind, MODELS, Part, formatValue, isJack, nextId, parseValue, pinOrder } from "./parts";
import { compile } from "./sketch";

export type Step = PedalAnswer["steps"][number];
export interface Plan {
  /** The board before the first step, then after each one. */
  boards: Part[][];
  /** Why the step after the last board can't be done, if it can't. */
  problem?: string;
}

/** Board columns to one unit of the schematic, roughly. */
const SCALE = 0.4;
const ADDABLE: Kind[] = ["R", "C", "L", "POT", "D", "Q", "J", "M", "U", "PT", "ARD", "OPTO", "SW", "SEND", "RET"];
const HOLES = Object.keys(ROW_Y).flatMap((row) => Array.from({ length: MOST }, (_, i) => `${row}${i + 1}`));
const apart = (a: string, b: string) => {
  const [[ax, ay], [bx, by]] = [placeOf(a), placeOf(b)];
  return Math.hypot(ax - bx, ay - by);
};
/** Parts need about four holes to lie flat; long and slanting ones are harder to follow. */
const reach = (a: string, b: string) => {
  const [[ax, ay], [bx, by]] = [placeOf(a), placeOf(b)];
  return Math.abs(Math.max(4, apart(a, b)) - 4) + Math.max(0, 3 - apart(a, b)) * 3 + Math.min(Math.abs(ax - bx), Math.abs(ay - by)) * 0.4;
};

/** The library's name for a model that may be written short: "B" or "linear" for a pot, "1N34A" for "1N34A (germanium)". */
export function modelNamed(kind: Kind, text: string): string | undefined {
  const models = MODELS[kind] ?? [];
  const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9.]/g, "");
  const wanted = plain(text);
  const exact = models.find((m) => plain(m) === wanted);
  if (exact || !wanted) return exact;
  if (kind === "POT") {
    const letter = /^(?:([abc])(?![a-z])|.*(reverse|anti)|.*(audio|log)|.*(lin))/.exec(wanted);
    return letter ? models.find((m) => m[0] === (letter[1]?.toUpperCase() ?? (letter[2] ? "C" : letter[3] ? "A" : "B"))) : undefined;
  }
  return models.find((m) => plain(m.replace(/ \(.*/, "")) === wanted);
}

/** `ms`: how long laying the board out may take, if that's one of the steps. */
export function planSteps(circuit: Circuit, steps: Step[], ms = 4000): Plan {
  let { parts } = circuit;
  const boards = [parts];
  /** The strips each connection has, by the name brief.ts gives it. They stay joined whatever else is taken out. */
  const nets: Record<string, string[]> = { gnd: [] };
  const { strips } = buildNetlist(circuit);
  Object.keys(strips).forEach((s) => (nets[strips[s] ? `n${strips[s]}` : "gnd"] ??= []).push(s));
  /** What the assistant calls the parts it adds, when that name was taken. */
  const names: Record<string, string> = {};

  const fail = (text: string): never => {
    throw new Error(text);
  };
  /** Where the schematic would have the part being placed, going by where its neighbours are on the board. */
  let aim: Point | undefined;
  const off = (...holes: string[]) => {
    if (!aim) return 0;
    const [x, y] = [0, 1].map((i) => holes.reduce((sum, h) => sum + placeOf(h)[i], 0) / holes.length);
    return Math.hypot(x - aim[0], y - aim[1]);
  };
  const aimFor = (part: Omit<Part, "at">, joins: string[]): Point | undefined => {
    const netlist = buildNetlist({ name: "", parts });
    // shortcut: past this many parts drawing the schematic for each one added takes seconds, so they go near what they join; speed up drawSchematic if pedals get this big.
    if (netlist.parts.length > 150) return undefined;
    let count = netlist.nets;
    const fresh: Record<string, number> = {};
    const netOf = (name: string) => {
      const known = nets[name]?.map((s) => netlist.strips[s]).find((n) => n !== undefined);
      return known ?? (name === "open" ? count++ : (fresh[name] ??= count++));
    };
    const added = { ...part, at: [], nets: joins.map(netOf) };
    const drawn = drawnAt(drawSchematic({ ...netlist, parts: [...netlist.parts, added], nets: count }));
    const here = drawn[part.id];
    if (!here) return undefined;
    const away = (id: string) => Math.hypot(drawn[id][0] - here[0], drawn[id][1] - here[1]);
    const near = netlist.parts.filter((p) => drawn[p.id] && p.kind !== "BAT" && !isJack(p.kind)).sort((a, b) => away(a.id) - away(b.id));
    const boardFor = (p: Part) => boardOf(parseHole(p.at[0])!.col);
    const spots = near.filter((p) => boardFor(p) === boardFor(near[0])).slice(0, 3).map((p) => {
      const holes = p.at.map(placeOf);
      return [0, 1].map((i) => holes.reduce((sum, h) => sum + h[i], 0) / holes.length + (here[i] - drawn[p.id][i]) * SCALE);
    });
    return spots.length ? [0, 1].map((i) => spots.reduce((sum, s) => sum + s[i], 0) / spots.length) as Point : undefined;
  };
  const free = (hole: string) => isFree({ name: "", parts }, [hole]);
  const wire = (a: string, b: string) => {
    parts = [...parts, { id: nextId(parts, "WIRE"), kind: "WIRE", at: [a, b] }];
  };
  const known = () => new Set(Object.values(nets).flat());
  const unused = (strip: string, taken = known()) => !taken.has(strip) && !parts.some((p) => p.at.some((h) => stripOf(h) === strip));
  /** Places on the boards there are, or on another one if they have none. */
  const widening = <T,>(find: (columns: number) => T[]): T[] => {
    let found: T[] = [];
    for (let columns = columnsOf(parts); !found.length && columns <= MOST; columns += COLUMNS) found = find(columns);
    return found;
  };
  /** An unused strip near these holes, for a connection that needs one. */
  const newStrip = (near: string[]) => {
    const taken = known();
    const spots = widening((columns) => Array.from({ length: columns * 2 }, (_, i) => `${i % 2 ? "h" : "c"}${Math.floor(i / 2) + 1}`).filter((h) => unused(stripOf(h), taken)));
    const far = (h: string) => near.reduce((sum, o) => sum + apart(h, o), 0) + (near.length || 1) * off(h);
    spots.sort((a, b) => far(a) - far(b));
    return spots.length ? stripOf(spots[0]) : fail("there's no room left on the board");
  };
  const holesOf = (net: string) => {
    const mine = new Set(nets[net]);
    const columns = columnsOf(parts);
    return HOLES.filter((h) => parseHole(h)!.col <= columns && mine.has(stripOf(h))).map((h) => ({ h, far: off(h) })).sort((a, b) => a.far - b.far).map(({ h }) => h);
  };
  /** The free holes of a connection, having made sure there's one to spare for a wire. */
  const room = (net: string, near: string[]): string[] => {
    if (!nets[net]) nets[net] = [newStrip(near)];
    const holes = holesOf(net);
    const open = holes.filter(free);
    if (open.length > 1) return open;
    const strip = newStrip(open.length ? open : holes);
    const row = strip[0] === "t" ? "c" : "h";
    const to = `${row}${strip.slice(1)}`;
    if (open.length) wire(open[0], to);
    else {
      // Every hole is taken, so one of the leads makes way for the wire.
      const lodger = parts.find((p) => KINDS[p.kind].shape === "leads" && !isJack(p.kind) && p.at.some((h) => holes.includes(h))) ?? fail("one of its connections has no free holes");
      const old = lodger.at.find((h) => holes.includes(h))!;
      const next = `${row === "c" ? "d" : "g"}${strip.slice(1)}`;
      parts = parts.map((p) => (p === lodger ? { ...p, at: p.at.map((h) => (h === old ? next : h)) } : p));
      wire(old, to);
    }
    nets[net] = [...nets[net], strip];
    return holesOf(net).filter(free);
  };
  /** The free holes, one on each connection, that a part or wire lies best between. */
  const between = (a: string, b: string): [string, string] => {
    // Twice, as making room for one can use up holes of the other.
    const near = [a, b].flatMap((net) => (nets[net] ? holesOf(net).slice(0, 1) : []));
    room(a, near);
    room(b, near.length ? near : holesOf(a));
    const [from, to] = [room(a, near), room(b, near)];
    let best: [string, string] = [from[0], to[0]];
    let least = Infinity;
    from.forEach((x) => to.forEach((y) => {
      const cost = reach(x, y) + off(x, y) * 0.3;
      if (cost < least) [best, least] = [[x, y], cost];
    }));
    return best;
  };
  /** Puts a part down with its pins on these connections. */
  const place = (part: Omit<Part, "at">, joins: string[]) => {
    const { shape, pins } = KINDS[part.kind];
    if (joins.length !== pins.length) fail(`${part.id} has ${pins.length} pins, not ${joins.length}`);
    if (new Set(joins).size === 1) fail(`${part.id} would have all its ends joined together`);
    aim = aimFor(part, joins);
    if (shape === "leads") {
      const at = between(joins[0], joins[1]);
      parts = [...parts, { ...part, at }];
      return;
    }
    const near = joins.flatMap((net) => (nets[net] ? holesOf(net).filter((h) => !/[+-]/.test(h)).slice(0, 1) : []));
    const taken = known();
    const spots = widening((columns) => Array.from({ length: columns }, (_, i) => i + 1)
      .flatMap((col) => (shape === "dip" ? ["f"] : part.kind === "POT" ? ["a", "j"] : ["c", "h"]).map((row) => footprint(part.kind, `${row}${col}`, columns)))
      .filter((at): at is string[] => !!at && at.every((h) => unused(stripOf(h), taken))))
      .map((at) => ({ at, far: near.reduce((sum, h) => sum + apart(at[1], h), 0) + (near.length || 1) * off(...at) }))
      .sort((a, b) => a.far - b.far);
    if (!spots.length) fail(`there's no room for ${part.id}. Tidy board may make some`);
    const { at } = spots[0];
    parts = [...parts, { ...part, at }];
    // Held for the pins that stay empty too, so nothing else is put there.
    pinOrder({ ...part, at }).forEach((pin, i) => {
      const [leg, net] = [`${part.id} pin ${pin}`, joins[pin]];
      const strip = stripOf(at[i]);
      if (net !== "open" && !nets[net]) return (nets[net] = [strip]);
      nets[leg] = [strip];
      if (net === "open") return;
      const [a, b] = between(leg, net);
      wire(a, b);
      nets[net] = [...nets[net], ...nets[leg]];
      delete nets[leg];
    });
  };

  const layOut = () => {
    const before = buildNetlist({ name: "", parts }).strips;
    parts = arrange(parts, ms);
    // Every connection is somewhere else now, but keeps its name.
    const after = buildNetlist({ name: "", parts }).strips;
    Object.keys(nets).forEach((name) => {
      const net = nets[name].map((s) => before[s]).find((n) => n !== undefined);
      nets[name] = Object.keys(after).filter((s) => after[s] === net);
      if (!nets[name].length && name !== "gnd") delete nets[name];
    });
  };

  const run = (step: Step) => {
    aim = undefined;
    if (step.do === "arrange") return layOut();
    const id = names[step.part] ?? step.part;
    const part = parts.find((p) => p.id === id);
    const joins = step.joins?.map((j) => j.trim().replace(/\(open\)$/, "")) ?? [];
    if (step.do === "wire") {
      if (joins.length !== 2 || joins[0] === joins[1] || joins.some((j) => !nets[j])) fail("a wire needs two different places that are already on the board");
      return wire(...between(joins[0], joins[1]));
    }
    if (step.do === "add") {
      const kind = ADDABLE.find((k) => k === step.kind) ?? fail(`it can't add a ${step.kind}`);
      const value = step.value === null || !KINDS[kind].unit ? KINDS[kind].value : parseValue(step.value) ?? fail(`“${step.value}” isn't a value`);
      const model = step.model === null || !MODELS[kind] ? KINDS[kind].model : modelNamed(kind, step.model) ?? fail(`the simulator's library has no ${KINDS[kind].label.toLowerCase()} called “${step.model}”`);
      const fresh = !part && /^[A-Z]{1,4}\d{1,3}$/.test(id) ? id : nextId(parts, kind);
      names[step.part] = fresh;
      if (kind === "ARD" && step.code) compile(step.code);
      return place({
        id: fresh,
        kind,
        ...(KINDS[kind].unit && value !== undefined && { value }),
        ...(model && { model }),
        ...((kind === "POT" || kind === "SW") && { pos: kind === "SW" ? 0 : (step.knob ?? 50) / 100 }),
        ...(step.name && { name: step.name.slice(0, 30) }),
        ...(kind === "ARD" && step.code && { code: step.code }),
      }, joins);
    }
    if (!part || part.kind === "WIRE") return fail(`there's no ${step.part}`);
    if (step.do === "change") {
      const before = parts;
      if (step.value !== null && ["R", "C", "L", "POT"].includes(part.kind)) {
        const value = parseValue(step.value) ?? fail(`“${step.value}” isn't a value`);
        parts = parts.map((p) => (p === part ? { ...p, value } : p));
      }
      if (step.model !== null && MODELS[part.kind]) {
        const model = modelNamed(part.kind, step.model) ?? fail(`the simulator's library has no ${KINDS[part.kind].label.toLowerCase()} called “${step.model}”`);
        parts = swapModel({ name: "", parts }, id, model);
      }
      if (step.knob !== null && ["POT", "SW"].includes(part.kind)) {
        const pos = part.kind === "SW" ? Number(step.knob >= 50) : Math.min(100, Math.max(0, step.knob)) / 100;
        parts = parts.map((p) => (p.id === id ? { ...p, pos } : p));
      }
      if (step.code && part.kind === "ARD") {
        const { code } = step;
        compile(code);
        parts = parts.map((p) => (p.id === id ? { ...p, code } : p));
      }
      return parts === before && fail(`it didn't say what to change about ${id}`);
    }
    // A jack can move, to put a stage before the output, say.
    if (part.kind === "BAT" || (["IN", "OUT"].includes(part.kind) && step.do === "remove")) return fail(`it can't ${step.do} ${id}`);
    parts = parts.filter((p) => p !== part);
    if (step.do === "remove") return;
    const { at, drawn, ...rest } = part;
    if (KINDS[part.kind].shape !== "leads") return place(rest, joins);
    // Ends that stay on the same connection stay where they are.
    if (joins.length !== 2 || joins[0] === joins[1]) fail(`${id} needs two different places to go`);
    const stays = at.map((h, i) => !!nets[joins[i]]?.includes(stripOf(h)));
    if (stays[0] === stays[1]) return place(rest, joins);
    const [kept, end] = stays[0] ? [0, 1] : [1, 0];
    parts = [...parts, { ...rest, at: [at[kept]] }];
    room(joins[end], [at[kept]]);
    const [to] = room(joins[end], [at[kept]]).sort((a, b) => reach(at[kept], a) - reach(at[kept], b));
    parts = parts.map((p) => (p.id === id ? { ...rest, at: kept ? [to, at[kept]] : [at[kept], to] } : p));
  };

  for (const step of steps) {
    try {
      run(step);
    } catch (e) {
      return { boards, problem: (e as Error).message };
    }
    boards.push(parts);
  }
  return { boards };
}

/** The parts in `known` that some words name. */
export function namedIn(text: string, known: string[]): string[] {
  const words = new Set(text.match(/\w+/g));
  return known.filter((id) => words.has(id));
}

/** The parts in `known` to look at for a step: its own, or what it joins if that isn't on the board. */
export function partsOf(step: Step, boards: Part[][], i: number, known: string[]): string[] {
  if (step.do === "arrange") return [];
  const before = boards[i] ?? boards[boards.length - 1];
  const after = boards[i + 1] ?? before;
  const fresh = after.filter((p) => !before.some((o) => o.id === p.id));
  const id = step.do === "add" ? fresh.find((p) => p.kind !== "WIRE")?.id : step.part;
  if (id && known.includes(id)) return [id];
  const netlist = buildNetlist({ name: "", parts: step.do === "add" ? after : before });
  const joins = step.do === "wire" ? fresh.flatMap((p) => p.at.map((h) => netlist.strips[stripOf(h)])) : netlist.parts.find((p) => p.id === id)?.nets ?? [];
  // Half the circuit joins ground and the supply, so they say nothing about where.
  const common = [0, ...plusRails(netlist)];
  return netlist.parts.filter((p) => p.id !== id && known.includes(p.id) && p.nets.some((n) => joins.includes(n) && !common.includes(n))).map((p) => p.id);
}

/** "Move C4", "Add R20, 47 kΩ". */
export function titleOf(step: Step, boards: Part[][], i: number): string {
  if (step.do === "wire") return "Add a wire";
  if (step.do === "arrange") return "Lay the board out like the schematic";
  const [before, after] = [boards[i], boards[i + 1]];
  if (step.do === "add") {
    const part = after?.find((p) => !before.some((o) => o.id === p.id) && p.kind !== "WIRE");
    const spec = part && [part.value !== undefined && formatValue(part.value, KINDS[part.kind].unit), part.model].filter(Boolean).join(", ");
    return `Add ${part?.id ?? step.part}${spec ? `, ${spec}` : ""}`;
  }
  if (step.do === "change") {
    const part = after?.find((p) => p.id === step.part);
    const to = [
      step.value !== null && (part?.value !== undefined ? formatValue(part.value, KINDS[part.kind].unit) : step.value),
      step.model,
      step.knob !== null && (part?.kind === "SW" ? "its other side" : `${step.knob}%`),
      step.code && "a new sketch",
    ].filter(Boolean);
    return `${step.part} to ${to.join(", ")}`;
  }
  return `${step.do === "remove" ? "Take out" : "Move"} ${step.part}`;
}
