// Selecting several things at once and moving them together, with the controls of StarCraft II. A selection is a list of
// part ids, except that each end of a wire counts on its own, as "W3:0" and "W3:1", so a block can take just one along.

import { shifted, parseHole, stripOf } from "./netlist";
import type { Part } from "./parts";

export const partOf = (pick: string) => pick.split(":")[0];
export const partsIn = (picks: string[]) => Array.from(new Set(picks.map(partOf)));

/** Ids as a selection has them: a whole wire as both its ends. Leaves out what isn't on the board. */
export const picksOf = (ids: string[], parts: Part[]): string[] =>
  ids.flatMap((id) => {
    const part = parts.find((p) => p.id === partOf(id));
    return !part ? [] : part.kind === "WIRE" && !id.includes(":") ? [`${id}:0`, `${id}:1`] : [id];
  });

/** The ends of wires plugged in beside these parts, which have to come along for the parts to stay connected. Rails reach everywhere, so those ends can stay. */
export function endsAt(ids: string[], parts: Part[]): string[] {
  const strips = new Set(parts.filter((p) => ids.includes(p.id) && p.kind !== "WIRE").flatMap((p) => p.at.map(stripOf)));
  return parts.filter((p) => p.kind === "WIRE").flatMap((p) => p.at.flatMap((h, i) => (parseHole(h)!.row.length === 1 && strips.has(stripOf(h)) ? [`${p.id}:${i}`] : [])));
}

const union = (a: string[], b: string[]) => Array.from(new Set([...a, ...b]));
const without = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));

/** Shift: adds to a selection, or takes away if all of it is there already. `along`: what comes and goes with them. */
export const toggled = (before: string[], picks: string[], along: string[] = []): string[] =>
  picks.every((p) => before.includes(p)) ? without(before, [...picks, ...along]) : union(before, [...picks, ...along]);

/** Control groups, by the number key. */
export type Groups = Record<string, string[]>;
/** Puts a selection in a group: in place of what it had, along with it, or along with it and out of every other group. */
export function assigned(groups: Groups, key: string, picks: string[], how: "set" | "add" | "steal"): Groups {
  const rest = how === "steal" ? Object.fromEntries(Object.entries(groups).map(([k, g]) => [k, k === key ? g : without(g, picks)])) : groups;
  return { ...rest, [key]: how === "set" ? picks : union(groups[key] ?? [], picks) };
}

/** Laying the board out again names the wires afresh, so this lets go of any that aren't where they were. */
export const sameWires = (picks: string[], before: Part[], after: Part[]): string[] => {
  const at = (parts: Part[], id: string) => parts.find((p) => p.id === id)?.at.join();
  return picks.filter((p) => !p.includes(":") || at(before, partOf(p)) === at(after, partOf(p)));
};

/**
 * The parts after dragging a selection from one hole to another; null if it can't go there. Ends of wires left out stay put.
 * What shared a strip still does, and nothing else joins it: where going up or down would break that, it only goes along.
 */
export function movedTogether(parts: Part[], picks: string[], from: string, to: string, columns: number): Part[] | null {
  const chosen = new Set(picks);
  const goes = (p: Part, i: number) => chosen.has(p.kind === "WIRE" ? `${p.id}:${i}` : p.id);
  const holes = parts.flatMap((p) => p.at.filter((_, i) => goes(p, i)));
  const level = `${parseHole(from)!.row}${parseHole(to)!.col}`;
  for (const target of [to, level]) {
    // One lead on its own can go anywhere, on or off a rail.
    const next = holes.length === 1 ? [to] : shifted(holes, from, target, columns);
    const pairs = new Set(next?.map((h, i) => `${stripOf(holes[i])} ${stripOf(h)}`));
    const counts = [holes, next ?? []].map((all) => new Set(all.map(stripOf)).size);
    if (!next || counts[0] !== pairs.size || counts[1] !== pairs.size) continue;
    let n = 0;
    return parts.map((p) => (p.at.some((_, i) => goes(p, i)) ? { ...p, at: p.at.map((h, i) => (goes(p, i) ? next[n++] : h)) } : p));
  }
  return null;
}

/** Whether everything that moved has its holes to itself. */
export function fits(before: Part[], after: Part[]): boolean {
  const all = after.flatMap((p) => p.at);
  return after.every((p) => before.includes(p) || p.at.every((h) => all.indexOf(h) === all.lastIndexOf(h)));
}
