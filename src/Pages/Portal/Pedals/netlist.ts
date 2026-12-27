import { CHIPS, isDual } from "./library";
import { Circuit, KINDS, Kind, Part, pinOrder } from "./parts";

export const COLUMNS = 63;
export const ROWS = "abcdefghij";
/** How far down the board each row is, in hole spacings. */
export const ROW_Y: Record<string, number> = { "t+": 1, "t-": 2, "b-": 19, "b+": 20 };
ROWS.split("").forEach((r, i) => (ROW_Y[r] = i < 5 ? i + 5 : i + 7));

/** Holes are "a12"…"j12" on the board and "t+12"/"t-12"/"b+12"/"b-12" on the power rails. */
export function parseHole(hole: string): { row: string; col: number } | null {
  const m = /^([a-j]|[tb][+-])(\d{1,2})$/.exec(hole);
  const col = m ? Number(m[2]) : 0;
  return m && col >= 1 && col <= COLUMNS ? { row: m[1], col } : null;
}

/** The metal strip under a hole: five holes per column on each side of the gap; rails run the whole length. */
export function stripOf(hole: string): string {
  const { row, col } = parseHole(hole)!;
  if (row.length === 2) return row;
  return `${row <= "e" ? "t" : "b"}${col}`;
}

export interface NetPart extends Part {
  /** Net of each electrical pin, in `KINDS[kind].pins` order. */
  nets: number[];
  /** A jack with a cable to another pedal in it (see rig.ts). */
  cable?: true;
}

export interface Netlist {
  /** Net 0 is ground: the battery's minus side, or the output's sleeve without a battery. */
  nets: number;
  parts: NetPart[];
  /** Strip → net, for every strip a part touches. */
  strips: Record<string, number>;
}

/** Works out what is connected to what from where the leads are plugged in. */
export function buildNetlist(circuit: Circuit): Netlist {
  const parent: Record<string, string> = {};
  const find = (s: string): string => (parent[s] === undefined || parent[s] === s ? s : (parent[s] = find(parent[s])));
  for (const p of circuit.parts) for (const h of p.at) parent[stripOf(h)] ??= stripOf(h);
  for (const p of circuit.parts) if (p.kind === "WIRE") parent[find(stripOf(p.at[0]))] = find(stripOf(p.at[1]));

  const numbers: Record<string, number> = {};
  let count = 0;
  const net = (hole: string) => (numbers[find(stripOf(hole))] ??= count++);
  const groundPart =
    circuit.parts.find((p) => p.kind === "BAT") ??
    circuit.parts.find((p) => p.kind === "OUT") ??
    circuit.parts.find((p) => p.kind === "IN");
  if (groundPart) net(groundPart.at[1]);
  else count = 1;

  const parts = circuit.parts
    .filter((p) => p.kind !== "WIRE")
    .map((p) => {
      const nets: number[] = [];
      pinOrder(p).forEach((pin, i) => (nets[pin] = net(p.at[i])));
      return { ...p, nets };
    });
  const strips: Record<string, number> = {};
  for (const s of Object.keys(parent)) if (numbers[find(s)] !== undefined) strips[s] = numbers[find(s)];
  return { nets: Math.max(1, count), parts, strips };
}

/** Holes a part covers when its first lead goes in `hole`; null if it doesn't fit there. */
export function footprint(kind: Kind, hole: string): string[] | null {
  const at = parseHole(hole);
  if (!at || at.row.length === 2) return null;
  const { shape, pins } = KINDS[kind];
  if (shape === "dip") {
    // Notch to the left: pins 1–4 run along row f, 5–8 come back along row e.
    if (at.col + 3 > COLUMNS) return null;
    return [0, 1, 2, 3].map((i) => `f${at.col + i}`).concat([3, 2, 1, 0].map((i) => `e${at.col + i}`));
  }
  if (at.col + pins.length - 1 > COLUMNS) return null;
  return pins.map((_, i) => `${at.row}${at.col + i}`);
}

/** The part's holes after dragging it from one hole to another; null if a lead would miss the board. */
export function shifted(holes: string[], from: string, to: string): string[] | null {
  const a = parseHole(from)!;
  const b = parseHole(to)!;
  // Rail leads slide along their rail; dragging to or from a rail only changes the column.
  const rows = a.row.length === 1 && b.row.length === 1 ? ROWS.indexOf(b.row) - ROWS.indexOf(a.row) : 0;
  const moved = holes.map((h) => {
    const { row, col } = parseHole(h)!;
    return `${row.length === 2 ? row : ROWS[ROWS.indexOf(row) + rows] ?? "?"}${col + b.col - a.col}`;
  });
  return moved.every(parseHole) ? moved : null;
}

/** The hole straight across the middle gap: a ↔ j, e ↔ f. */
const mirrored = (row: string) => ROWS[9 - ROWS.indexOf(row)];

/**
 * Changes a part's model and keeps every connection doing the same job, though the new one's legs may be in
 * another order. Between single and dual op-amps, whatever joined the output and + supply moves to the new pins.
 */
export function swapModel(circuit: Circuit, id: string, model: string): Part[] {
  const part = circuit.parts.find((p) => p.id === id)!;
  const next = { ...part, model };
  if (part.kind !== "U") {
    const holes: string[] = [];
    pinOrder(part).forEach((pin, i) => (holes[pin] = part.at[i]));
    next.at = pinOrder(next).map((pin) => holes[pin]);
  }
  const parts = circuit.parts.map((p) => (p === part ? next : p));
  const [was, now] = [part, next].map((p) => isDual(p.model));
  if (part.kind !== "U" || was === now || [part, next].some((p) => CHIPS[p.model ?? ""])) return parts;

  const strip = (pin: number) => stripOf(part.at[pin - 1]);
  const others = circuit.parts.filter((p) => p !== part);
  const joined = (pin: number) => others.filter((p) => p.at.some((h) => stripOf(h) === strip(pin)));
  const moves = now ? [[6, 1], [7, 8]] : [[1, 6], [8, 7]];
  // Leave the wiring alone when the new pins are taken (the other half is in use) or a stiff-legged part would have to move.
  const taken = (now ? [1, 5, 8] : [5, 6, 7]).some((pin) => joined(pin).length > 0);
  if (taken || moves.some(([from]) => joined(from).some((p) => KINDS[p.kind].shape !== "leads"))) return parts;
  const move = (hole: string) => {
    const pins = moves.find(([from]) => stripOf(hole) === strip(from));
    if (!pins) return hole;
    const { row } = parseHole(hole)!;
    const to = parseHole(part.at[pins[1] - 1])!;
    return `${(row <= "e") === (to.row <= "e") ? row : mirrored(row)}${to.col}`;
  };
  return parts.map((p) => (p === next ? p : { ...p, at: p.at.map(move) }));
}

/** One lead per hole. */
export const isFree = (circuit: Circuit, holes: string[], ignore?: string) =>
  new Set(holes).size === holes.length &&
  !circuit.parts.some((p) => p.id !== ignore && p.at.some((h) => holes.includes(h)));

/** The bare wire to solder under a perfboard, where nothing joins the holes for you: each strip's first and last used holes. */
export function joints(parts: Pick<Part, "at">[]): Record<string, [string, string]> {
  const place = (hole: string) => {
    const { row, col } = parseHole(hole)!;
    return row.length === 2 ? col : ROWS.indexOf(row);
  };
  const ends: Record<string, [string, string]> = {};
  parts.forEach((p) => p.at.forEach((hole) => {
    const [first, last] = ends[stripOf(hole)] ?? [hole, hole];
    ends[stripOf(hole)] = [place(hole) < place(first) ? hole : first, place(hole) > place(last) ? hole : last];
  }));
  return ends;
}

/**
 * The nets that carry the + supply: each battery's, then the one after its supply filter, if it has one (a small
 * resistor into a big capacitor, with nothing else but capacitors before it). The last is the one the pedal runs on.
 */
export function plusRails({ parts }: Pick<Netlist, "parts">): number[] {
  return parts.filter((p) => p.kind === "BAT").flatMap((battery) => {
    const [plus] = battery.nets;
    const others = parts.filter((p) => p !== battery && p.nets.includes(plus) && p.kind !== "C");
    const [r] = others;
    if (others.length !== 1 || r.kind !== "R" || r.value! > 1e3) return [plus];
    const after = r.nets[r.nets[0] === plus ? 1 : 0];
    const held = parts.some((p) => p.kind === "C" && p.value! >= 1e-6 && p.nets.includes(after) && p.nets.includes(0));
    return after !== 0 && held ? [plus, after] : [plus];
  });
}
