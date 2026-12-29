// Step-by-step assembly: what to plug in, in which order, and where each lead goes.

import { resistorBands } from "./colourCode";
import { drawSchematic } from "./layout";
import { Netlist, parseHole, stripOf } from "./netlist";
import { BJTS } from "./library";
import { KINDS, LABELS, Part, pinInfo, pinOrder, specOf, isChip } from "./parts";

export interface Step {
  part: Part;
  title: string;
  note: string;
  leads: { name: string; hole: string }[];
}

/**
 * From the guitar to the output, as the schematic reads. Each jumper wire comes as soon as both its ends have
 * something to join. The battery is last, so nothing is live while you build.
 */
export function buildOrder(parts: Part[], netlist: Netlist): Part[] {
  const x: Record<string, number> = {};
  drawSchematic(netlist).symbols.forEach((s) => (x[s.part.id] = Math.min(x[s.part.id] ?? Infinity, s.x * 1000 + s.y)));
  const used = new Set(["t+", "t-", "b+", "b-"]);
  const order: Part[] = [];
  let wires = parts.filter((p) => p.kind === "WIRE");
  const addWires = () => {
    const ready = wires.filter((w) => w.at.every((h) => used.has(stripOf(h))));
    wires = wires.filter((w) => !ready.includes(w));
    order.push(...ready);
  };
  addWires();
  parts
    .filter((p) => p.kind !== "WIRE" && p.kind !== "BAT")
    .sort((a, b) => (x[a.id] ?? 0) - (x[b.id] ?? 0))
    .forEach((p) => {
      order.push(p);
      p.at.forEach((h) => used.add(stripOf(h)));
      addWires();
    });
  return [...order, ...wires, ...parts.filter((p) => p.kind === "BAT")];
}

const RAILS: Record<string, string> = { "t+": "top + rail", "t-": "top − rail", "b+": "bottom + rail", "b-": "bottom − rail" };
export const holeName = (hole: string) => {
  const { row, col } = parseHole(hole)!;
  return RAILS[row] ? `${RAILS[row]}, column ${col}` : hole;
};

function noteFor(part: Part): string {
  const { kind, value = 0, model = "" } = part;
  const reversed = parseHole(part.at[0])!.col > parseHole(part.at[part.at.length - 1])!.col;
  switch (kind) {
    case "WIRE":
      return "Any length that reaches. It works either way round.";
    case "R":
      return `Colour bands: ${resistorBands(value).map((b) => b.name).join(", ")}. It works either way round.`;
    case "C":
      return value >= 1e-6 ? "This one has a direction. The stripe on the can marks the − lead, which is also the shorter one." : "It works either way round.";
    case "D":
      return `This has a direction. ${model.startsWith("LED") ? "The shorter lead is the cathode." : "The band marks the cathode."}`;
    case "Q":
    case "J":
    case "M":
      if (kind === "Q" && BJTS[model]?.can) return "This comes in a round metal can, so go by the leg names and check them against its datasheet.";
      return `Flat side facing ${reversed ? "away from you, towards the top of the board" : "you, towards the bottom of the board"}. Makers differ, so check the legs against its datasheet.`;
    case "U":
    case "PT":
    case "ARD":
      if (kind === "ARD") return "It straddles the gap, with its USB socket to the right. Load the sketch over USB before you build round it.";
      return "It straddles the gap down the middle, with the notch to the left.";
    case "BAT":
      return "Last of all. If there is more than one breadboard, join each one's rails to the next one's first. Check the board against the picture first, because this makes it live.";
    default:
      return "";
  }
}

const inSentence = (label: string) => (/^[A-Z][a-z]/.test(label) ? label[0].toLowerCase() + label.slice(1) : label);

export function buildSteps(parts: Part[], netlist: Netlist): Step[] {
  return buildOrder(parts, netlist).map((part) => {
    const { pins } = KINDS[part.kind];
    const label = LABELS[part.kind] ?? KINDS[part.kind].label;
    const spec = specOf(part);
    const name = part.kind === "WIRE" ? "" : ` ${part.id}${part.name ? ` (${part.name})` : ""}`;
    return {
      part,
      title: `Add ${inSentence(label)}${name}${spec ? `, ${spec}` : ""}`,
      note: noteFor(part),
      leads: pinOrder(part).map((pin, i) => {
        const plain = ["a", "b"].includes(pins[pin]) || (part.kind === "C" && (part.value ?? 0) < 1e-6);
        const name = plain ? `End ${i + 1}` : isChip(part.kind) ? `Pin ${pins[pin]} (${pinInfo(part)[pin].name})` : part.kind === "POT" && pins[pin] !== "wiper" ? `Lug ${pins[pin]}` : pins[pin][0].toUpperCase() + pins[pin].slice(1);
        return { name, hole: holeName(part.at[i]) };
      }),
    };
  });
}

/** The part just put on the board, for the guide to go to. Not a wire that came with it, or from laying the board out again. */
export function addedPart(before: Part[], after: Part[]): Part | undefined {
  const added = after.filter((p) => !before.some((o) => o.id === p.id));
  return added.filter((p) => p.kind !== "WIRE").pop() ?? (added.length === 1 && after.length === before.length + 1 ? added[0] : undefined);
}
