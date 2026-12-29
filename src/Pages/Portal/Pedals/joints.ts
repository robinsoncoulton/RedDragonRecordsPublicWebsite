// Which of a schematic's connections have been made on a board, for lessons that ask you to build one.

import type { NetPart, Netlist } from "./netlist";
import { isJack } from "./parts";

/** One leg, by what the part is and not its name, since two 10 kΩ resistors can trade places. */
const leg = (p: NetPart, pin: number) => {
  const either = p.kind === "R" || p.kind === "L" || (p.kind === "C" && p.value! < 1e-6);
  return `${p.kind} ${p.model ?? p.value ?? ""}${either ? "" : `.${pin}`}`;
};
/** What meets at each net, leaving out legs joined to nothing. */
const meetings = ({ parts, nets }: Netlist): string[] => {
  const legs: string[][] = Array.from({ length: nets }, () => []);
  parts.forEach((p) => p.nets.forEach((net, pin) => legs[net].push(leg(p, pin))));
  return legs.map((l) => (l.length > 1 ? l.sort().join(", ") : ""));
};

/** The drawing's nets, split into those the board has exactly as drawn and those still to do. */
export function jointsMade(drawing: Netlist, board: Netlist): { made: Set<number>; all: number } {
  const there = meetings(board);
  const wanted = meetings(drawing);
  const made = new Set<number>();
  wanted.forEach((meeting, net) => {
    const at = meeting ? there.indexOf(meeting) : -1;
    if (at < 0) return;
    // Each of the board's counts once.
    there[at] = "";
    made.add(net);
  });
  return { made, all: wanted.filter(Boolean).length };
}

/** The legs at each of a part's nets, apart from its own there. */
const neighbours = ({ parts, nets }: Netlist) => {
  const at: { id: string; leg: string; given: boolean }[][] = Array.from({ length: nets }, () => []);
  parts.forEach((p) => p.nets.forEach((net, pin) => at[net].push({ id: p.id, leg: leg(p, pin), given: isGiven(p) })));
  return (p: NetPart) => p.nets.map((net) => at[net].filter((o) => o.id !== p.id));
};
/** On the board before you start, and joined to each other by ground. */
export const isGiven = (p: NetPart) => p.kind === "BAT" || isJack(p.kind);

/**
 * The drawing's parts that are on the board with a leg joined to something it should be, and none anywhere it shouldn't be.
 * True once every leg is joined, false while some still aren't.
 */
export function partsMade(drawing: Netlist, board: Netlist): Map<string, boolean> {
  const [wantedBy, thereBy] = [neighbours(drawing), neighbours(board)];
  /** 0: no. 1: as far as it goes. 2: every leg. */
  const fits = (want: NetPart, have: NetPart): number => {
    if (want.kind !== have.kind || want.nets.length !== have.nets.length || leg(want, 0) !== leg(have, 0)) return 0;
    const [wanted, there] = [wantedBy(want), thereBy(have)];
    const way = (pins: number[]) => {
      const joined: boolean[] = [];
      for (let pin = 0; pin < pins.length; pin++) {
        // Two legs joined that shouldn't be: a short across the part.
        if (pins.some((to, other) => other < pin && have.nets[other] === have.nets[pin] && want.nets[to] !== want.nets[pins[pin]])) return 0;
        const left = wanted[pins[pin]].map((o) => o.leg);
        const right = there[pin].filter(({ leg: l }) => {
          const i = left.indexOf(l);
          if (i >= 0) left.splice(i, 1);
          return i >= 0;
        });
        // One stray part on a connection shouldn't unlight all the good ones there.
        if (right.length * 2 < there[pin].length) return 0;
        if (isGiven(want)) {
          if (pin === 0) joined.push(right.some((o) => !o.given));
        } else if (wanted[pins[pin]].length) joined.push(right.length > 0);
      }
      return joined.length && joined.every(Boolean) ? 2 : Number(joined.some(Boolean));
    };
    const pins = want.nets.map((_, i) => i);
    return Math.max(way(pins), leg(want, 0) === leg(want, 1) ? way([1, 0]) : 0);
  };
  const fit = new Map(board.parts.map((have) => [have, new Map(drawing.parts.map((want) => [want.id, fits(want, have)]))]));

  // Each of the board's parts stands for one on the drawing. Its namesake if that fits, or whichever leaves room for the most.
  const taken = new Map<string, NetPart>();
  const find = (have: NetPart, least: number, tried: Set<string>): boolean =>
    [...drawing.parts].sort((a, b) => Number(b.id === have.id) - Number(a.id === have.id)).some(({ id }) => {
      if (tried.has(id) || fit.get(have)!.get(id)! < least) return false;
      tried.add(id);
      const other = taken.get(id);
      if (other && !find(other, least, tried)) return false;
      taken.set(id, have);
      return true;
    });
  const unplaced = board.parts.filter((p) => !find(p, 2, new Set()));
  unplaced.forEach((p) => find(p, 1, new Set()));
  return new Map(Array.from(taken, ([id, have]) => [id, fit.get(have)!.get(id) === 2]));
}
