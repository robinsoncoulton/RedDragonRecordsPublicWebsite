// Keeps parts that cross on the board from hiding each other, by moving their bodies along or beside their leads.

import { ROW_Y, parseHole } from "./netlist";
import { KINDS, Part } from "./parts";

/** How far a part's body sits from the middle of its leads: along them, and to one side. In hole spacings. */
export interface Nudge {
  along: number;
  aside: number;
}
type Point = [x: number, y: number];

/** Half a body's thickness, and how far from its middle its ends are. */
const RADIUS = 0.45;
const REACH = 0.65;
const ASIDE = [0, 0.5, -0.5, 1, -1, 1.5, -1.5];
const ALONG = [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 3, -3];

const at = (hole: string): Point => {
  const { row, col } = parseHole(hole)!;
  return [col, ROW_Y[row]];
};

/** The ends and middle of a body, which stand for all of it. */
export function body(part: Part, { along, aside }: Nudge): Point[] {
  const [[ax, ay], [bx, by]] = part.at.map(at);
  const length = Math.hypot(bx - ax, by - ay) || 1;
  const [ux, uy] = [(bx - ax) / length, (by - ay) / length];
  const [x, y] = [(ax + bx) / 2 + ux * along - uy * aside, (ay + by) / 2 + uy * along + ux * aside];
  const reach = Math.min(REACH, Math.max(0, length / 2 - RADIUS));
  return [-reach, 0, reach].map((r) => [x + ux * r, y + uy * r]);
}
/** How much of one body another covers: 0 is none, 1 is dead centre. */
export const covered = (a: Point[], b: Point[]) =>
  Math.max(0, ...a.flatMap(([x, y]) => b.map(([p, q]) => 1 - Math.hypot(x - p, y - q) / (2 * RADIUS))));

const hasBody = (p: Part) => ["R", "C", "L", "D"].includes(p.kind);

/** Where each two-lead part's body goes. Parts without a clash stay in the middle of their leads. */
export function nudges(parts: Part[]): Record<string, Nudge> {
  const found: Record<string, Nudge> = {};
  // Transistors, switches and pots can't move, so the rest keeps clear of their legs.
  const laid: Point[][] = parts.filter((p) => KINDS[p.kind].shape === "row").map((p) => p.at.map(at));
  parts.filter(hasBody).forEach((part) => {
    const [[ax, ay], [bx, by]] = part.at.map(at);
    const room = Math.max(0, Math.hypot(bx - ax, by - ay) / 2 - REACH - RADIUS);
    const near = laid.filter((other) => other.some(([x, y]) => Math.hypot(x - (ax + bx) / 2, y - (ay + by) / 2) < 6));
    let best: Nudge = { along: 0, aside: 0 };
    let least = Infinity;
    ASIDE.forEach((aside) => ALONG.filter((along) => Math.abs(along) <= room).forEach((along) => {
      const points = body(part, { along, aside });
      // Straight leads look tidier than bent ones, so sliding along costs less.
      const cost = near.reduce((sum, other) => sum + covered(points, other) ** 2, 0) * 100 + Math.abs(along) + Math.abs(aside) * 3;
      if (cost < least) [best, least] = [{ along, aside }, cost];
    }));
    found[part.id] = best;
    laid.push(body(part, best));
  });
  return found;
}
