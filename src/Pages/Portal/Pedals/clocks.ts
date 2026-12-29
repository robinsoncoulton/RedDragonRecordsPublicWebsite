// Follows a clock from the chip that makes it, through dividers and inverters, to the delay chips it drives.

import { CHIPS } from "./library";
import type { NetPart, Netlist } from "./netlist";

export interface Ticks {
  from: NetPart;
  /** How many times slower than `from` it is by here. */
  slower: number;
}

/** The nets as good as ground for a clock: ground itself, and what a switch joins to it. */
const grounded = (parts: NetPart[]) => new Set([0, ...parts.filter((p) => p.kind === "SW").map((p) => [p.nets[1], p.nets[p.pos ? 2 : 0]]).filter((pair) => pair.includes(0)).flat()]);

/** The capacitors a comparator charges and empties through a diode to make a clock; none if it isn't wired that way. */
export function rampOf(p: NetPart, { parts }: Pick<Netlist, "parts">): NetPart[] {
  const [, , ramp, , , , out] = p.nets;
  const ground = grounded(parts);
  return parts.some((d) => d.kind === "D" && d.nets[0] === ramp && d.nets[1] === out) ? parts.filter((c) => c.kind === "C" && c.nets.includes(ramp) && c.nets.some((n) => ground.has(n))) : [];
}

/** The clock on each net that has one. */
export function clocksOf(netlist: Pick<Netlist, "parts">): Record<number, Ticks> {
  const found: Record<number, Ticks> = {};
  const chips = netlist.parts.filter((p) => CHIPS[p.model ?? ""]);
  const type = (p: NetPart) => CHIPS[p.model!].type;
  chips.forEach((p) => {
    if (type(p) === "clock") found[p.nets[1]] = found[p.nets[3]] = { from: p, slower: 1 };
    if (type(p) === "comparator" && rampOf(p, netlist).length) found[p.nets[6]] = { from: p, slower: 1 };
  });
  for (let size = -1; size !== Object.keys(found).length; ) {
    size = Object.keys(found).length;
    chips.forEach((p) => {
      const n = p.nets;
      if (type(p) === "inverter" || type(p) === "divider")
        CHIPS[p.model!].paths!.forEach(([[from, ...held], outs]) => {
          const ticks = found[n[from]];
          // A flip-flop only turns over at every tick with its J and K held high.
          if (ticks && held.every((pin) => n[pin] === n[CHIPS[p.model!].plus])) outs.forEach((o) => (found[n[o]] ??= { ...ticks, slower: ticks.slower * (type(p) === "divider" ? 2 : 1) }));
        });
    });
  }
  return found;
}
