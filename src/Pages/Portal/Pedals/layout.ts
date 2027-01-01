// Draws a schematic from the netlist, so it always matches the breadboard.
// Every net gets its own vertical line (a "trunk"); parts sit in the gaps between trunks and reach theirs with
// horizontal wires. Power, ground and the bias voltage are drawn as symbols at each pin instead of as wires.
// Each send and return loop gets a row of its own below the main one, sharing the same columns.

import { NetPart, Netlist, plusRails } from "./netlist";
import { CHIPS, isDual, isP, pathsOf } from "./library";
import type { Drawn } from "./parts";
import { isChip } from "./parts";
import { returnOf } from "./rig";

type Side = "L" | "R" | "U" | "D";
export type Point = [number, number];

interface Pin {
  /** Which of the part's own pins, from 0. */
  pin: number;
  net: number;
  x: number;
  y: number;
  side: Side;
}

/** One drawn symbol; a dual op-amp makes two. */
export interface Symbol {
  part: NetPart;
  /** Op-amp half: "A", "B" or "" for singles. */
  unit: string;
  shape: "across" | "upright" | "transistor" | "pot" | "opamp" | "chip" | "jack" | "opto" | "switch";
  x: number;
  y: number;
  flipX: boolean;
  flipY: boolean;
  /** Op-amps: pins 1 and 8 are drawn too. */
  trimmed?: boolean;
}

/** A wire from a pin to its net's vertical line. */
export interface Lead {
  lead: string;
  pin: number;
  /** How far below the symbol's centre it runs across. */
  row: number;
  /** Whether it was put there by hand. */
  put: boolean;
}

export interface Drawing {
  symbols: Symbol[];
  /** `part`: whose lead it is; none for the line several parts share. `lead`: what to drag to move the stretch that runs across, if it can be. */
  wires: { net: number; points: Point[]; part?: string; lead?: Lead }[];
  /** Where each net's vertical line stands. */
  trunks: Record<number, number>;
  /** The row of each net that belongs to a send and return loop, from 1. */
  lanes: Record<number, number>;
  /** The net drawn as "Bias", or −1. */
  bias: number;
  /** Stretches where wires that aren't joined lie on top of each other, which only happens when arranged by hand. */
  clashes: [Point, Point][];
  dots: { net: number; at: Point }[];
  power: { net: number; at: Point; up: boolean; part: string }[];
  /** Left, top, width, height in grid units. */
  box: [number, number, number, number];
}

const GAP = 10;

interface Draft extends Omit<Symbol, "x" | "y"> {
  pins: Pin[];
  /** Room taken around the centre: left, top, right, bottom. */
  room: [number, number, number, number];
  /** Which row it's on: 0 for the main one. */
  lane: number;
  /** Preferred height: 0 is the signal line, negative is up. */
  prefer: number;
}

const flip = (pins: Pin[], x: boolean, y: boolean): Pin[] =>
  pins.map((p) => ({
    pin: p.pin,
    net: p.net,
    x: x ? -p.x : p.x,
    y: y ? -p.y : p.y,
    side: (x && p.side === "L" ? "R" : x && p.side === "R" ? "L" : y && p.side === "U" ? "D" : y && p.side === "D" ? "U" : p.side) as Side,
  }));

/** Hand-made placings by part; null puts a part back where it would go by itself. */
export type Layout = Record<string, Drawn | null>;

/** Which of a part's symbols this is. */
const half = (unit: string) => (unit === "B" ? 1 : 0);

const withRow = (d: Drawn, { pin }: Lead, row: number): Drawn => ({ ...d, rows: d.lines.map((_, i) => (i === pin ? row : d.rows?.[i] ?? null)) });

/** The drawing as it stands, as a layout to change by hand. */
export function layoutOf(netlist: Netlist, { symbols, trunks, wires }: Drawing): Layout {
  const layout: Layout = {};
  netlist.parts.forEach((p) => (layout[p.id] = { at: [], lines: p.nets.map((n) => trunks[n] ?? null) }));
  symbols.forEach((s) => (layout[s.part.id]!.at[half(s.unit)] = [s.x, s.y]));
  wires.forEach(({ lead }) => lead?.put && (layout[lead.lead] = withRow(layout[lead.lead]!, lead, lead.row)));
  return layout;
}

/** What's being dragged: a symbol (or both halves of an op-amp, with no `unit`), perhaps `with` all the parts of a block, a net's vertical line, or the stretch of a lead that runs across to it. */
export type Grip = { part: string; unit?: string; with?: string[] } | { net: number } | Lead;

/** The layout with something moved, snapped to the grid. */
export function moved(layout: Layout, netlist: Netlist, grip: Grip, dx: number, dy: number): Layout {
  if ("net" in grip) {
    const shift = (d: Drawn | null, nets: number[]) => d && { ...d, lines: d.lines.map((x, i) => (nets[i] === grip.net && x !== null ? Math.round(x + dx) : x)) };
    return Object.fromEntries(netlist.parts.map((p) => [p.id, shift(layout[p.id], p.nets)]));
  }
  if ("lead" in grip) return { ...layout, [grip.lead]: withRow(layout[grip.lead]!, grip, Math.round(grip.row + dy)) };
  if (grip.with) {
    const block = new Set(grip.with);
    // Lines that join the block to the rest stay, and stretch to it.
    const shared = new Set(netlist.parts.filter((p) => !block.has(p.id)).flatMap((p) => p.nets));
    const shift = (d: Drawn | null, nets: number[]) => d && { ...d, at: d.at.map(([x, y]): Point => [Math.round(x + dx), Math.round(y + dy)]), lines: d.lines.map((x, i) => (x === null || shared.has(nets[i]) ? x : Math.round(x + dx))) };
    return Object.fromEntries(netlist.parts.map((p) => [p.id, block.has(p.id) ? shift(layout[p.id], p.nets) : layout[p.id]]));
  }
  const d = layout[grip.part]!;
  const at = d.at.map(([x, y], i): Point => (grip.unit === undefined || half(grip.unit) === i ? [Math.round(x + dx), Math.round(y + dy)] : [x, y]));
  return { ...layout, [grip.part]: { ...d, at } };
}

/** `layout` stands in for the placings saved with the parts. */
export function drawSchematic(netlist: Netlist, layout?: Layout): Drawing {
  const drawnBy = (part: NetPart) => (layout ? layout[part.id] : part.drawn);
  const battery = netlist.parts.find((p) => p.kind === "BAT");
  const supply = battery && battery.nets[0] !== 0 ? plusRails({ parts: netlist.parts.filter((p) => p === battery || p.kind !== "BAT") }).pop()! : -1;
  const bias = biasNet(netlist, supply);
  /** Off the bias divider itself, the bias net is a symbol; those pins get this number instead. */
  const symbol = netlist.nets;
  const isPower = (net: number) => net === 0 || net === supply || net === symbol;
  const parts = netlist.parts.map((part) => ({ part, nets: part.nets.map((n) => (n === bias && !isDivider(part, bias, supply) ? symbol : n)) }));
  /** Lower ones are drawn at the bottom. */
  const level = (net: number) => (net === 0 ? 0 : net === symbol ? 1 : net === supply ? 3 : 2);
  // An Arduino's unused pins get no wire, and there are too many of them to give each a column.
  const joins: number[] = [];
  netlist.parts.forEach((p) => p.nets.forEach((n) => (joins[n] = (joins[n] ?? 0) + 1)));
  const idle = new Set(netlist.parts.filter((p) => p.kind === "ARD").flatMap((p) => p.nets.filter((n) => joins[n] === 1)));
  const { order, lanes, columns } = arrange(parts, (n) => isPower(n) || idle.has(n), bias);
  const trunkX: Record<number, number> = {};
  parts.forEach(({ part, nets }) => nets.forEach((n, i) => {
    const x = drawnBy(part)?.lines[i];
    if (!isPower(n) && typeof x === "number") trunkX[n] ??= x;
  }));
  const byHand = Object.keys(trunkX).length > 0;
  // Connections made since the drawing was arranged go past its right-hand edge.
  const edge = Math.max(0, ...Object.values(trunkX)) + GAP;
  order.filter(([net]) => trunkX[net] === undefined).forEach(([net, column], i) => (trunkX[net] = byHand ? edge + i * GAP : column * GAP));
  const gaps = Math.max(1, byHand ? Math.ceil(Math.max(...Object.values(trunkX)) / GAP) + 1 : columns + (bias > 0 ? 2 : 0));
  const middle = (nets: number[]) => {
    const xs = nets.filter((n) => !isPower(n) && !idle.has(n)).map((n) => trunkX[n]);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;
  };

  const drafts: Draft[] = [];
  for (const { part, nets: n } of parts) {
    const base = { part, unit: "", flipX: false, flipY: false, lane: 0 };
    switch (part.kind) {
      case "Q":
      case "J":
      case "M": {
        const flipX = middle([n[1]]) > middle([n[0], n[2]]) && !isPower(n[1]);
        // P-type parts hang from the supply, so draw them with the emitter/source on top.
        const flipY = isP(part.model);
        const pins: Pin[] = [
          { pin: 0, net: n[0], x: 1, y: -2, side: "U" },
          { pin: 1, net: n[1], x: -2, y: 0, side: "L" },
          { pin: 2, net: n[2], x: 1, y: 2, side: "D" },
        ];
        drafts.push({ ...base, shape: "transistor", flipX, flipY, pins: flip(pins, flipX, flipY), room: [-3, -4, 4.5, 4], prefer: 0 });
        break;
      }
      case "POT":
      case "SW": {
        const flipX = !isPower(n[1]) && middle([n[1]]) < middle([n[0], n[2]]);
        const flipY = level(n[2]) < level(n[0]) && isPower(level(n[2]) < 2 ? n[2] : n[0]);
        const pins: Pin[] = [
          { pin: 0, net: n[0], x: 0, y: 2, side: "D" },
          { pin: 1, net: n[1], x: 2, y: 0, side: "R" },
          { pin: 2, net: n[2], x: 0, y: -2, side: "U" },
        ];
        drafts.push({ ...base, shape: part.kind === "POT" ? "pot" : "switch", flipX, flipY, pins: flip(pins, flipX, flipY), room: [-4.5, -4, 4.5, 4], prefer: 4 });
        break;
      }
      case "PT":
      case "ARD":
      case "U": {
        const chip = CHIPS[part.model ?? ""];
        if (chip) {
          const half = n.length / 2;
          const flipX = middle(n.slice(half)) < middle(n.slice(1, half - 1));
          // The first half of the pins down the left and the rest up the right, as on the chip itself. Unused ones get no wire.
          const pins = n.map((net, i): Pin => ({ pin: i, net, x: i < half ? -3 : 3, y: i < half ? i * 2 + 1 - half : half * 3 - 1 - i * 2, side: i < half ? "L" : "R" })).filter((p) => isPower(p.net) || netlist.parts.some((q) => q !== part && q.nets.includes(p.net)));
          drafts.push({ ...base, shape: "chip", flipX, pins: flip(pins, flipX, false), room: [-4.5, -half - 2, 4.5, half + 1], prefer: 0 });
          break;
        }
        const dual = isDual(part.model);
        const halves = dual
          ? [
              { unit: "A", plus: 2, minus: 1, out: 0, vp: 7 },
              { unit: "B", plus: 4, minus: 5, out: 6, vp: 7 },
            ]
          : [{ unit: "", plus: 2, minus: 1, out: 5, vp: 6 }];
        // Pins 1 and 8, for a chip with a capacitor there (the RAT's LM308).
        const trimmed = [n[0], n[7]].every((net) => netlist.parts.some((p) => p !== part && p.nets.includes(net)));
        for (const h of halves) {
          const flipX = middle([n[h.out]]) < middle([n[h.plus], n[h.minus]]);
          const pins: Pin[] = [
            { pin: h.minus, net: n[h.minus], x: -3, y: -1, side: "L" },
            { pin: h.plus, net: n[h.plus], x: -3, y: 1, side: "L" },
            { pin: h.out, net: n[h.out], x: 3, y: 0, side: "R" },
            // The two halves share supply pins; show them once.
            ...(h.unit === "B"
              ? []
              : [
                  { pin: h.vp, net: n[h.vp], x: 0, y: -2, side: "U" as Side },
                  { pin: 3, net: n[3], x: 0, y: 2, side: "D" as Side },
                ]),
            ...(trimmed && !dual
              ? [
                  { pin: 0, net: n[0], x: 3, y: -1, side: "R" as Side },
                  { pin: 7, net: n[7], x: 3, y: 1, side: "R" as Side },
                ]
              : []),
          ];
          drafts.push({ ...base, unit: h.unit, trimmed: trimmed && !dual, shape: "opamp", flipX, pins: flip(pins, flipX, false), room: [-4, -4, 4, 4], prefer: 0 });
        }
        break;
      }
      case "OPTO": {
        const pins: Pin[] = [
          { pin: 0, net: n[0], x: -3, y: -2, side: "L" },
          { pin: 1, net: n[1], x: -3, y: 2, side: "L" },
          { pin: 2, net: n[2], x: 3, y: -2, side: "R" },
          { pin: 3, net: n[3], x: 3, y: 2, side: "R" },
        ];
        const flipX = middle([n[0], n[1]]) > middle([n[2], n[3]]);
        drafts.push({ ...base, shape: "opto", flipX, pins: flip(pins, flipX, false), room: [-4.5, -4.5, 4.5, 4], prefer: 0 });
        break;
      }
      case "IN":
      case "OUT":
      case "SEND":
      case "RET": {
        const flipX = part.kind === "OUT" || part.kind === "SEND";
        const pins: Pin[] = [
          { pin: 0, net: n[0], x: 2, y: 0, side: "R" },
          { pin: 1, net: n[1], x: 0, y: 2, side: "D" },
        ];
        drafts.push({ ...base, shape: "jack", flipX, pins: flip(pins, flipX, false), room: [-3, -3, 3, 4], prefer: 0 });
        break;
      }
      default: {
        const [a, b] = n;
        if (isPower(a) || isPower(b)) {
          // Standing up: supply at the top, ground at the bottom.
          const flipY = level(a) < level(b);
          const pins: Pin[] = [
            { pin: 0, net: a, x: 0, y: -2, side: "U" },
            { pin: 1, net: b, x: 0, y: 2, side: "D" },
          ];
          const hangs = Math.min(level(a), level(b)) < 2;
          drafts.push({ ...base, shape: "upright", flipY, pins: flip(pins, false, flipY), room: [-1.5, hangs ? -2.5 : -4, 4.5, hangs ? 4 : 2.5], prefer: hangs ? 8 : -8 });
        } else {
          const flipX = trunkX[a] > trunkX[b];
          const pins: Pin[] = [
            { pin: 0, net: a, x: -2, y: 0, side: "L" },
            { pin: 1, net: b, x: 2, y: 0, side: "R" },
          ];
          drafts.push({ ...base, shape: "across", flipX, pins: flip(pins, flipX, false), room: [-3, -2.5, 3, 1.5], prefer: 0 });
        }
      }
    }
  }

  const spot = (d: Draft) => drawnBy(d.part)?.at[half(d.unit)];
  if (!byHand) drafts.forEach((d) => (d.lane = Math.max(0, ...d.pins.map((p) => lanes[p.net] ?? 0))));

  // Transistors and op-amps claim the signal line first, then jacks, then everything between and around them.
  const rank = (d: Draft) => ["transistor", "opamp", "opto", "jack", "across", "pot", "switch", "upright"].indexOf(d.shape);
  const span = (d: Draft) => {
    const xs = d.pins.filter((p) => !isPower(p.net)).map((p) => trunkX[p.net]);
    return Math.max(...xs, 0) - Math.min(...xs, 0);
  };
  drafts.sort((a, b) => Number(!spot(a)) - Number(!spot(b)) || a.lane - b.lane || rank(a) - rank(b) || span(a) - span(b));

  const taken: [number, number, number, number][] = [];
  const drawing: Drawing = { symbols: [], wires: [], dots: [], power: [], trunks: trunkX, lanes, bias, clashes: [], box: [0, 0, 0, 0] };
  const joints: Record<number, number[]> = {};
  let lane = 0;
  /** Where the current row starts, and its signal line. */
  let ceiling = -Infinity;
  let line = 0;
  for (const d of drafts) {
    if (d.lane !== lane) {
      lane = d.lane;
      ceiling = Math.max(...taken.map((t) => t[3]));
      line = Math.ceil(ceiling + 9);
    }
    const prefer = line + d.prefer;
    let best: { cost: number; x: number; y: number; routes: Route[] } | null = null;
    const put = spot(d);
    if (put) best = { cost: 0, x: put[0], y: put[1], routes: route(d, put[0], put[1], trunkX, isPower, symbol, drawnBy(d.part)?.rows) };
    const home = byHand ? null : d.part.kind === "IN" || d.part.kind === "OUT" ? (d.flipX ? columns - 1 : -1) : null;
    // A send ends its half of the row and a return starts the other.
    const beside = d.lane && (d.part.kind === "SEND" || d.part.kind === "RET") ? trunkX[d.pins[0].net] / GAP - (d.flipX ? 0 : 1) : home;
    for (let gap = -1; !put && gap < gaps; gap++) {
      if (beside !== null && gap !== beside) continue;
      const x = gap * GAP + GAP / 2;
      const reach = d.pins.reduce((sum, p) => sum + (isPower(p.net) ? 0 : Math.abs(trunkX[p.net] - x)), 0);
      for (let step = 0; step < 240; step++) {
        // Search away from the signal line for grounded and supply parts, both ways otherwise.
        const y = prefer + (d.prefer === 8 ? step : d.prefer === -8 ? -step : step % 2 ? -(step + 1) / 2 : step / 2);
        const cost = Math.abs(y - prefer) * 1.2 + reach + (d.shape === "across" && y > line ? 3 : 0);
        if (best && cost >= best.cost) continue;
        const routes = route(d, x, y, trunkX, isPower, symbol, undefined);
        const boxes = [
          [x + d.room[0], y + d.room[1], x + d.room[2], y + d.room[3]] as [number, number, number, number],
          ...routes.flatMap((r) => r.rows),
        ];
        const floor = ceiling;
        const free = boxes.every(([l, t, r, b]) => t >= floor && taken.every(([l2, t2, r2, b2]) => r <= l2 || r2 <= l || b <= t2 || b2 <= t));
        if (free) best = { cost, x, y, routes };
      }
    }
    // The search covers 240 rows, more than the biggest pedal here needs.
    if (!best) continue;
    const { x, y, routes } = best;
    taken.push([x + d.room[0], y + d.room[1], x + d.room[2], y + d.room[3]], ...routes.flatMap((r) => r.rows));
    drawing.symbols.push({ part: d.part, unit: d.unit, shape: d.shape, x, y, flipX: d.flipX, flipY: d.flipY, trimmed: d.trimmed });
    for (const r of routes) {
      const net = r.net === symbol ? bias : r.net;
      drawing.wires.push({ net, points: r.points, part: d.part.id, lead: r.lead });
      if (r.power) drawing.power.push({ net, at: r.points[r.points.length - 1], up: r.up, part: d.part.id });
      else (joints[r.net] ??= []).push(r.points[r.points.length - 1][1]);
    }
  }

  for (const [net] of order) {
    const ys = joints[net] ?? [];
    if (!ys.length) continue;
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    if (net === bias) {
      drawing.wires.push({ net, points: [[trunkX[net], top], [trunkX[net] + 1.5, top]] });
      drawing.power.push({ net, at: [trunkX[net] + 1.5, top], up: true, part: netlist.parts.find((p) => isDivider(p, bias, supply))!.id });
    }
    if (top !== bottom) drawing.wires.push({ net, points: [[trunkX[net], top], [trunkX[net], bottom]] });
    // A dot wherever three or more wire ends meet: anywhere mid-trunk, or two parts at one end.
    Array.from(new Set(ys)).forEach((y) => {
      const ends = ys.filter((o) => o === y).length + (y > top ? 1 : 0) + (y < bottom ? 1 : 0);
      if (ends >= 3) drawing.dots.push({ net, at: [trunkX[net], y] });
    });
  }

  if (byHand) drawing.clashes = clashes(drawing.wires);
  const l = Math.min(0, ...taken.map((t) => t[0])) - 1;
  const t = Math.min(0, ...taken.map((b) => b[1])) - 1;
  drawing.box = [l, t, Math.max(10, ...taken.map((b) => b[2])) + 1 - l, Math.max(10, ...taken.map((b) => b[3])) + 1 - t];
  return drawing;
}

/** Where wires of different nets run along the same line. */
function clashes(wires: Drawing["wires"]): [Point, Point][] {
  const runs = wires.flatMap((w) => w.points.slice(1).map((b, i) => ({ net: w.net, a: w.points[i], b })));
  return runs.flatMap((r, i) =>
    runs.slice(i + 1).flatMap((s) =>
      ([0, 1] as const).flatMap((axis): [Point, Point][] => {
        if (r.net === s.net || [r.b, s.a, s.b].some((p) => p[axis] !== r.a[axis])) return [];
        const along = 1 - axis;
        const from = Math.max(Math.min(r.a[along], r.b[along]), Math.min(s.a[along], s.b[along]));
        const to = Math.min(Math.max(r.a[along], r.b[along]), Math.max(s.a[along], s.b[along]));
        const at = (v: number): Point => (axis ? [v, r.a[1]] : [r.a[0], v]);
        return to > from ? [[at(from), at(to)]] : [];
      })
    )
  );
}

interface Route {
  net: number;
  points: Point[];
  power: boolean;
  up: boolean;
  lead?: Lead;
  /** Thin boxes along the horizontal runs, so two nets never share a line. */
  rows: [number, number, number, number][];
}

/** How far out the wires doubling back from one side of a part go. A chip's trunks are only two squares off, so more than one have to share them. */
const OUT = [1, 0.5, 1.5, 0.75, 1.25, 0.25, 1.75];

/** Wires from each pin to its trunk (or a power symbol). `by`: the rows put by hand. */
function route(d: Draft, x: number, y: number, trunkX: Record<number, number>, isPower: (net: number) => boolean, bias: number, by: Drawn["rows"]): Route[] {
  let detours = 0;
  /** The upright stretches beside the part so far: where across, and from and to what height. */
  const risers: [number, number, number][] = [];
  return d.pins.map((p) => {
    const px = x + p.x;
    const py = y + p.y;
    if (isPower(p.net)) {
      const sideways = p.side === "L" ? -1 : p.side === "R" ? 1 : 0;
      const up = sideways ? p.net !== 0 && p.net !== bias : p.side === "U";
      // Close in, so its label clears the trunk beside it.
      const end: Point = sideways ? [px + sideways * (p.net === bias ? 0.2 : 1), py] : [px, py + (up ? -0.5 : 0.5)];
      return { net: p.net, points: [[px, py], end], power: true, up, rows: [] };
    }
    const tx = trunkX[p.net];
    const wrongWay = (p.side === "L" && tx > px) || (p.side === "R" && tx < px);
    const standing = p.side === "U" || p.side === "D";
    const put = by?.[p.pin] ?? null;
    // Never back through the part, and level with the pin is where it would be anyway.
    const wanted = put === null ? py : p.side === "U" ? Math.min(y + put, py) : p.side === "D" ? Math.max(y + put, py) : y + put;
    const byHand = wanted !== py;
    // Over the part on whole squares, and over a chip's name too.
    const row = byHand ? wanted : wrongWay ? Math.ceil(y + d.room[1] - (d.shape === "chip" ? 1 : 0.5)) - detours++ : py;
    let turn = px;
    if (!standing && row !== py) {
      const [top, bottom] = [Math.min(py, row), Math.max(py, row)];
      const clear = OUT.map((o) => px + (p.side === "L" ? -o : o)).filter((at) => risers.every(([x2, t, b]) => at !== x2 || bottom < t || b < top));
      // Short of its line, if that's close by.
      turn = clear.find((at) => wrongWay || Math.abs(at - px) < Math.abs(tx - px)) ?? clear[0] ?? px;
      risers.push([turn, top, bottom]);
    }
    const points: Point[] = row === py ? [[px, py], [tx, py]] : standing ? [[px, py], [px, row], [tx, row]] : [[px, py], [turn, py], [turn, row], [tx, row]];
    // Touching the part's own box is fine: boxes of one part are never compared with each other.
    return { net: p.net, points, power: false, up: false, lead: { lead: d.part.id, pin: p.pin, row: row - y, put: byHand }, rows: [[Math.min(turn, tx), row - 0.45, Math.max(turn, tx), row + 0.45]] };
  });
}

interface Wired {
  part: NetPart;
  nets: number[];
}

/** The resistors and capacitors that make a bias voltage, rather than use it. */
const isDivider = (p: NetPart, bias: number, supply: number) =>
  (p.kind === "R" || p.kind === "C") && p.nets.includes(bias) && (p.nets.includes(0) || p.nets.includes(supply));

/** The voltage the signal swings around, if a divider and a big capacitor make one that several parts use; -1 if not. */
function biasNet({ parts, nets }: Netlist, supply: number): number {
  for (let net = 1; supply > 0 && net < nets; net++) {
    const joins = (kind: string, to: number) => parts.some((p) => p.kind === kind && p.nets.includes(net) && p.nets.includes(to) && (kind === "R" || p.value! >= 1e-6));
    const users = parts.filter((p) => p.nets.includes(net) && !isDivider(p, net, supply));
    if (net !== supply && joins("R", supply) && joins("R", 0) && joins("C", 0) && users.length > 1 && users.every((p) => !["Q", "J", "M"].includes(p.kind))) return net;
  }
  return -1;
}

/** Op-amps (− input first) and transistors: signals go in at one end and come out at the other. */
const oneWay = ({ part, nets: n }: Wired): { from: number[]; to: number[] }[] => {
  const chip = CHIPS[part.model ?? ""];
  if (chip) return chip.type === "ota" ? [{ from: [n[1], n[2]], to: [n[5]] }] : pathsOf(chip).map(([from, to]) => ({ from: from.map((i) => n[i]), to: (chip.lines ? to.slice(0, 1) : to).map((i) => n[i]) }));
  if (part.kind === "U") return isDual(part.model) ? [{ from: [n[1], n[2]], to: [n[0]] }, { from: [n[5], n[4]], to: [n[6]] }] : [{ from: [n[1], n[2]], to: [n[5]] }];
  return ["Q", "J", "M"].includes(part.kind) ? [{ from: [n[1]], to: [n[0], n[2]] }] : [];
};

/** Which column each net's trunk stands in, and which nets belong to a loop's own row. */
function arrange(parts: Wired[], isPower: (net: number) => boolean, bias: number) {
  const netOf = (kind: string) => parts.find((p) => p.part.kind === kind)?.nets[0];
  const [start, end] = [netOf("IN"), netOf("OUT")];
  const ways = parts.flatMap(oneWay);
  const plain = parts.filter((p) => !oneWay(p).length).map((p) => p.nets.filter((n) => !isPower(n)));
  const inputs = ways.filter((w) => w.from.length > 1).map((w) => w.from[0]);
  const outputs = ways.filter((w) => w.from.length > 1).map((w) => w.to[0]);

  /** Every net a signal gets to from here, or the ones it could have come from. */
  const reach = (from: number, forward: boolean) => {
    const found = [from];
    for (let i = 0; i < found.length; i++) {
      const net = found[i];
      const next = ways.flatMap(({ from: a, to: b }) => (forward ? (a.includes(net) ? b : []) : b.includes(net) ? a : []));
      // An op-amp holds its output, and its feedback holds its input, so nothing gets past them the wrong way.
      if (!(forward ? inputs : outputs).includes(net)) next.push(...plain.filter((nets) => nets.includes(net)).flat());
      next.forEach((n) => !isPower(n) && !found.includes(n) && found.push(n));
    }
    return found;
  };

  /** Nets only this jack's signal uses, so they can have a row to themselves. */
  const own = (jack: number, forward: boolean) => {
    const others = parts.filter((p) => (forward ? ["IN", "RET"] : ["OUT", "SEND"]).includes(p.part.kind) && p.nets[0] !== jack).flatMap((p) => reach(p.nets[0], forward));
    const mine = reach(jack, forward).filter((n) => !others.includes(n));
    return mine.some((n) => n === start || n === end) ? [] : mine;
  };
  const loops = parts
    .filter((p) => p.part.kind === "SEND")
    .map((send) => ({ send, back: parts.find((p) => p.part.id === returnOf(send.part)) }))
    .map(({ send, back }) => ({ out: own(send.nets[0], false), home: back ? own(back.nets[0], true) : [], send: send.nets[0], back: back?.nets[0] }))
    .filter((l) => l.out.length || l.home.length);

  const lanes: Record<number, number> = {};
  loops.forEach((l, i) => [...l.out, ...l.home].forEach((n) => (lanes[n] = i + 1)));
  const isMain = (n: number) => !isPower(n) && !lanes[n] && n !== bias;
  /** Main nets that share a part with these. */
  const hubs = (nets: number[]) => parts.filter((p) => p.nets.some((n) => nets.includes(n))).flatMap((p) => p.nets.filter(isMain));

  const main = orderNets(parts, isMain, start, end);
  const outs = loops.map((l) => orderNets(parts, (n) => l.out.includes(n), undefined, l.send));
  const homes = loops.map((l) => {
    const last = l.home.find((n) => n !== l.back && parts.some((p) => !oneWay(p).length && p.nets.includes(n) && p.nets.some(isMain)));
    return orderNets(parts, (n) => l.home.includes(n), l.back, last);
  });
  const outWidth = Math.max(0, ...outs.map((o) => o.length));
  const homeAt = outWidth && outWidth + 1; // a gap between, so a send and its return fit side by side
  const width = loops.length ? homeAt + Math.max(0, ...homes.map((h) => h.length)) : 0;
  const from = hubs(loops.flatMap((l) => l.out)).map((n) => main.indexOf(n) + 1);
  const to = hubs(loops.flatMap((l) => l.home)).map((n) => main.indexOf(n));
  const at = from.length ? Math.max(...from) : to.length ? Math.min(...to) : main.length;

  const order: [number, number][] = main.map((net, i) => [net, i < at ? i : i + width]);
  loops.forEach((_, i) => {
    outs[i].forEach((net, k) => order.push([net, at + outWidth - outs[i].length + k]));
    homes[i].forEach((net, k) => order.push([net, at + homeAt + k]));
  });
  const columns = main.length + width;
  // The bias divider stands by itself, past the output.
  if (bias > 0) order.push([bias, columns + 1]);
  return { order, lanes, columns };
}

/** Left-to-right order of some of the trunks: the signal's start first, its end last, connected nets close together. */
function orderNets(parts: Wired[], includes: (net: number) => boolean, start?: number, end?: number): number[] {
  const groups = parts.map((p) => ({ p, nets: Array.from(new Set(p.nets.filter(includes))) }));
  const ways = parts.filter((p) => isChip(p.part.kind)).flatMap(oneWay);
  const order: number[] = [];
  const visit = (net: number) => {
    if (!includes(net) || order.includes(net)) return;
    order.push(net);
  };
  if (start !== undefined) visit(start);
  for (let i = 0; i < order.length; i++) groups.forEach((g) => g.nets.includes(order[i]) && g.nets.forEach(visit));
  groups.forEach((g) => g.nets.forEach(visit));

  const cost = (o: number[]) => {
    const at: number[] = [];
    o.forEach((net, i) => (at[net] = i));
    let sum = 0;
    for (const { p, nets } of groups) {
      if (nets.length > 1) {
        const xs = nets.map((n) => at[n]);
        sum += Math.max(...xs) - Math.min(...xs);
      }
      // Signals should run left to right through a transistor.
      if (["Q", "J", "M"].includes(p.part.kind) && at[p.nets[1]] > (at[p.nets[0]] ?? Infinity)) sum += 3;
    }
    for (const { from, to } of ways) sum += 3 * from.filter((n) => at[n] > (at[to[0]] ?? Infinity)).length;
    if (start !== undefined && at[start] !== undefined) sum += at[start] * 2;
    if (end !== undefined && at[end] !== undefined) sum += (o.length - 1 - at[end]) * 2;
    return sum;
  };
  let best = cost(order);
  for (let improved = true, rounds = 0; improved && rounds < 12; rounds++) {
    improved = false;
    for (let i = 0; i < order.length; i++) {
      for (let j = 0; j < order.length; j++) {
        const [net] = order.splice(i, 1);
        order.splice(j, 0, net);
        const now = cost(order);
        if (now < best - 1e-9) {
          best = now;
          improved = true;
        } else {
          order.splice(j, 1);
          order.splice(i, 0, net);
        }
      }
    }
  }
  return order;
}
