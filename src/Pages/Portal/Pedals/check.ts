// Looks a circuit over for the mistakes that stop a pedal working or damage a part.

import type { Probe, Readings } from "./engine";
import { CHIPS, isDual } from "./library";
import { Netlist, NetPart, plusRails } from "./netlist";
import { formatValue, pinInfo, isChip } from "./parts";
import { returnOf } from "./rig";

export interface Problem {
  text: string;
  /** The part to look at. */
  part?: string;
}

/** Ordinary small resistors burn above this. */
const RESISTOR_WATTS = 0.25;
/** More than any pedal here draws, so something is shorted. */
const BATTERY_AMPS = 0.1;

export const pinName = (p: NetPart, i: number) => {
  const { name } = pinInfo(p)[i];
  return isChip(p.kind) ? `pin ${i + 1} (${name})` : p.kind === "POT" && i !== 1 ? `lug ${name}` : name;
};

/** `rest`: the circuit measured with nothing playing. */
export function checkCircuit(netlist: Netlist, rest: Readings & { drops: Probe[] }): Problem[] {
  const { parts } = netlist;
  const problems: Problem[] = [];
  const add = (text: string, part?: NetPart) => problems.push({ text, part: part?.id });
  const joins: number[] = [];
  parts.forEach((p) => p.nets.forEach((n) => (joins[n] = (joins[n] ?? 0) + 1)));
  const alone = (net: number) => joins[net] === 1;
  const volts = (net: number) => rest.nets[net].dc;

  const batteries = parts.filter((p) => p.kind === "BAT");
  const power = new Set([0]);
  batteries.forEach((b) => b.nets.forEach((n) => power.add(n)));
  plusRails(netlist).forEach((n) => power.add(n));
  const guitar = parts.find((p) => p.kind === "IN");
  const output = parts.find((p) => p.kind === "OUT");
  if (!guitar) add("There's no input jack.");
  if (!output) add("There's no output jack.");

  parts.forEach((p) => {
    if (p.kind === "RET" && !parts.some((s) => s.kind === "SEND" && returnOf(s) === p.id)) add(`${p.id} has no send with the same number, so nothing comes back through it.`, p);
    if (p.nets.length === 2 && p.nets[0] === p.nets[1]) return add(`${p.id} has both ends joined together, so it does nothing.`, p);
    // Pins that may be left empty: a battery nothing needs yet, a knob or switch used on one side, and an op-amp's spare pins or unused half.
    let optional: number[] = p.kind === "POT" || p.kind === "SW" ? [0, 2] : p.kind === "BAT" ? [0] : [];
    if (isChip(p.kind)) {
      const chip = CHIPS[p.model ?? ""];
      const dual = isDual(p.model);
      const supply = chip?.plus ?? (dual ? 7 : 6);
      const minus = chip?.minus ?? 3;
      optional = chip?.spare ?? (dual ? (p.nets.slice(4, 7).every(alone) ? [4, 5, 6] : []) : [0, 4, 7]);
      if (volts(p.nets[supply]) - volts(p.nets[minus]) < 1) {
        optional = [...optional, minus, supply];
        add(`${p.id} has no power. The ${p.model} needs + on pin ${supply + 1} and ground on pin ${minus + 1}.`, p);
      }
      if (chip?.type === "bbd" && !parts.some((o) => CHIPS[o.model ?? ""]?.type === "clock" && [o.nets[1], o.nets[3]].every((net) => net === p.nets[1] || net === p.nets[5])))
        add(`${p.id} has no clock, so nothing comes out. Join its clock 1 and clock 2 to an MN3102's pins 2 and 4.`, p);
      const outputs = chip && chip.type !== "ota" ? [] : dual ? [0, 6] : [5];
      outputs.filter((i) => power.has(p.nets[i])).forEach((i) => add(`${p.id} ${pinName(p, i)} is joined straight to the supply or ground.`, p));
    }
    const loose = p.nets.map((_, i) => i).filter((i) => alone(p.nets[i]) && !optional.includes(i));
    if (loose.length === p.nets.length) add(`${p.id} isn't joined to anything.`, p);
    else loose.forEach((i) => add(["R", "L"].includes(p.kind) || (p.kind === "C" && p.value! < 1e-6) ? `One end of ${p.id} isn't joined to anything.` : `${p.id} ${pinName(p, i)} isn't joined to anything.`, p));

    const across = rest.across[rest.drops.findIndex((d) => d.partId === p.id)]?.dc ?? 0;
    if (p.kind === "C" && p.value! >= 1e-6 && across < -0.1) add(`${p.id} is backwards: its − side is ${formatValue(-across, "V")} higher. Electrolytics can fail or burst that way.`, p);
    const watts = across ** 2 / (p.value ?? 1);
    if (p.kind === "R" && watts > RESISTOR_WATTS) add(`${p.id} is burning ${formatValue(watts, "W")}, too much for an ordinary ¼ W resistor.`, p);
    if (p.kind === "BAT" && p.value! - across > BATTERY_AMPS) add(`${p.id} is almost shorted: about ${formatValue(p.value! - across, "A")} is flowing.`, p);
  });

  if (guitar && output) {
    const reached = new Set([guitar.nets[0]]);
    for (let size = 0; size !== reached.size; ) {
      size = reached.size;
      parts.forEach((p) => {
        const nets = p.nets.filter((n) => !power.has(n));
        if (nets.some((n) => reached.has(n))) nets.forEach((n) => reached.add(n));
        const back = p.kind === "SEND" && reached.has(p.nets[0]) && parts.find((r) => r.id === returnOf(p));
        if (back) reached.add(back.nets[0]);
      });
    }
    if (power.has(guitar.nets[0])) add("The guitar's signal is joined straight to the supply or ground.", guitar);
    else if (power.has(output.nets[0])) add("The output is joined straight to the supply or ground.", output);
    else if (!reached.has(output.nets[0])) add("Nothing connects the guitar to the output.", output);
  }
  return problems;
}
