// The parts bin: every kind of component you can put on the breadboard. library.ts has the individual models.

import { BJTS, CHIPS, Chip, DIODES, JFETS, MOSFETS, NANO, OPAMPS, isDual, isP } from "./library";

export type Kind = "R" | "C" | "L" | "POT" | "D" | "Q" | "J" | "M" | "U" | "PT" | "ARD" | "OPTO" | "SW" | "WIRE" | "IN" | "OUT" | "SEND" | "RET" | "BAT";

/** Another pedal in the chain: one of the examples or your saved ones. */
export interface Plugged {
  /** "preset:<name>" or "saved:<id>". */
  from: string;
  /** Its knobs and switches where they differ from how it was saved, by part. */
  knobs?: Record<string, number>;
}

/** Where a part was put on the schematic by hand, in grid units. */
export interface Drawn {
  /** Its symbol's centre; a dual op-amp has one for each half. */
  at: [number, number][];
  /** For each pin, where its connection's vertical line stands; null for power and ground. */
  lines: (number | null)[];
  /** For each pin, how far below its symbol's centre its wire runs across, if that was moved by hand. */
  rows?: (number | null)[];
}

export interface Part {
  id: string;
  kind: Kind;
  /** Ohms, farads, henries or volts, depending on the kind. */
  value?: number;
  model?: string;
  /** Knob rotation 0–1, or switch position 0 (common to 1) / 1 (common to 3). */
  pos?: number;
  /** What a knob or switch does, e.g. "Sustain". */
  name?: string;
  /** Arduinos only: the sketch it runs. */
  code?: string;
  /** Jacks only. IN: pedals before this one. OUT: pedals after it. SEND: pedals between it and its return. */
  pedals?: Plugged[];
  /** Only if the schematic was arranged by hand. */
  drawn?: Drawn;
  /** Knobs, switches and LEDs only: where its middle is on the outside of the pedal, as a share of the width and pixels down. */
  face?: [number, number];
  /** Breadboard hole of each lead, in physical order (see `pinOrder`). */
  at: string[];
}

export interface Circuit {
  name: string;
  parts: Part[];
}

interface KindInfo {
  label: string;
  about: string;
  /** Pin names in electrical order (the order the simulator uses). */
  pins: string[];
  unit?: string;
  value?: number;
  model?: string;
  /** Flexible leads go in any two holes; "row" parts take neighbouring holes; "dip" straddles the gap. */
  shape: "leads" | "row" | "dip";
}

export const KINDS: Record<Kind, KindInfo> = {
  WIRE: { label: "Wire", about: "Joins two places as if they were one.", pins: ["a", "b"], shape: "leads" },
  R: { label: "Resistor", about: "Limits current. Bigger values let less through. Resistors set gain, bias and how much one stage passes to the next.", pins: ["a", "b"], unit: "Ω", value: 10e3, shape: "leads" },
  C: { label: "Capacitor", about: "Passes signal but blocks steady voltage. Bigger values let more bass through; from signal to ground, it removes treble instead.", pins: ["+", "−"], unit: "F", value: 100e-9, shape: "leads" },
  L: { label: "Inductor", about: "A coil. Passes bass more easily than treble. With a capacitor it picks out one frequency, as in a wah.", pins: ["a", "b"], unit: "H", value: 0.5, shape: "leads" },
  POT: { label: "Potentiometer", about: "A resistor with a sliding tap: your knobs. Linear turns evenly; audio suits volume, because it follows your hearing.", pins: ["1", "wiper", "3"], unit: "Ω", value: 100e3, model: "B (linear)", shape: "row" },
  D: { label: "Diode", about: "Lets current through one way only, once it reaches its turn-on voltage. Pairs of them clip the tops off the signal.", pins: ["anode", "cathode"], model: "1N4148", shape: "leads" },
  Q: { label: "Transistor (BJT)", about: "A small current into the base controls a big one through the collector. It boosts the signal, and distorts when pushed.", pins: ["collector", "base", "emitter"], model: "2N5088", shape: "row" },
  J: { label: "JFET", about: "The voltage on its gate controls the current through it. Barely loads the guitar, and distorts softly.", pins: ["drain", "gate", "source"], model: "2N5457", shape: "row" },
  M: { label: "MOSFET", about: "Off until its gate is a few volts above its source. Barely loads the guitar; used in boosters and for switching.", pins: ["drain", "gate", "source"], model: "BS170", shape: "row" },
  U: { label: "Chip", about: "Most are op-amps, which amplify the difference between their two inputs; the resistors around them set the gain. There are also delay chips, their clocks, and amplifiers whose strength you can vary (OTAs).", pins: ["1", "2", "3", "4", "5", "6", "7", "8"], model: "TL072", shape: "dip" },
  PT: { label: "16-pin chip", about: "The bigger chips: the PT2399 echo most small delay pedals are built around, a delay from the 1970s, a compressor and expander, switches worked by voltages, and clock logic.", pins: Array.from({ length: 16 }, (_, i) => `${i + 1}`), model: "PT2399", shape: "dip" },
  ARD: { label: "Arduino", about: "Runs a sketch: a program you write under the board. Give it 9 V on VIN and ground on GND.", pins: Array.from({ length: 30 }, (_, i) => `${i + 1}`), model: NANO, shape: "dip" },
  OPTO: { label: "Optocoupler (LED + LDR)", about: "An LED facing a light-sensitive resistor. Brighter light means less resistance, which makes a smooth tremolo.", pins: ["anode", "cathode", "LDR a", "LDR b"], shape: "row" },
  SW: { label: "Switch", about: "Joins the middle pin to one side or the other.", pins: ["1", "common", "3"], shape: "row" },
  IN: { label: "Guitar in", about: "Your guitar. Its value is the pickup's own resistance.", pins: ["tip", "sleeve"], unit: "Ω", value: 7e3, shape: "leads" },
  OUT: { label: "Output", about: "To the amp. Its value is how much the amp loads the pedal.", pins: ["tip", "sleeve"], unit: "Ω", value: 1e6, shape: "leads" },
  SEND: { label: "Send", about: "Sends the signal out to other pedals, which you pick under Pedalboard. SEND1 goes with RET1. Its value is how much they load it when nothing is plugged in.", pins: ["tip", "sleeve"], unit: "Ω", value: 1e6, shape: "leads" },
  RET: { label: "Return", about: "Brings the signal back from the send with the same number. With no pedals between them, they're joined by a plain cable.", pins: ["tip", "sleeve"], unit: "Ω", value: 1e3, shape: "leads" },
  BAT: { label: "Battery", about: "Powers the pedal. The − side is the circuit's ground.", pins: ["+", "−"], unit: "V", value: 9, shape: "leads" },
};

/** In a case with two rows of numbered pins. */
export const isChip = (kind: Kind) => KINDS[kind].shape === "dip";

export const TAPERS = ["B (linear)", "A (audio)", "C (reverse audio)"];

export const MODELS: Partial<Record<Kind, string[]>> = {
  D: Object.keys(DIODES),
  Q: Object.keys(BJTS),
  J: Object.keys(JFETS),
  M: Object.keys(MOSFETS),
  U: [...Object.keys(OPAMPS), ...Object.keys(CHIPS).filter((m) => CHIPS[m].pins.length === 8)],
  PT: Object.keys(CHIPS).filter((m) => CHIPS[m].pins.length === 16),
  ARD: [NANO],
  POT: TAPERS,
};

const LISTS: Partial<Record<Kind, Record<string, { about: string }>>> = { D: DIODES, Q: BJTS, J: JFETS, M: MOSFETS, U: { ...OPAMPS, ...CHIPS }, PT: CHIPS, ARD: CHIPS };
/** What this exact model is like, if it has one. */
export const aboutModel = ({ kind, model }: Pick<Part, "kind" | "model">): string | undefined => LISTS[kind]?.[model ?? ""]?.about;

const GROUPS: Record<Chip["type"], string> = { ota: "Variable amplifier (OTA)", bbd: "Delay chip and clock", clock: "Delay chip and clock", comparator: "Delay chip and clock", divider: "Delay chip and clock", inverter: "Delay chip and clock", echo: "Digital echo", compander: "Compressor and expander", switch: "Switches", digipot: "Turned by an Arduino", nano: "Arduino" };
/** Heading for a model in the list you choose from. */
export function groupOf(kind: Kind, model: string): string {
  if (kind === "D") return /germanium|Schottky|LED|Zener/i.exec(model)?.[0].replace("germanium", "Germanium") ?? "Silicon";
  if (kind === "Q") return `${BJTS[model].pnp ? "PNP" : "NPN"}, ${/germanium/.test(model) ? "germanium" : BJTS[model].darlington ? "Darlington" : "silicon"}`;
  if (kind === "J" || kind === "M") return isP(model) ? "P-channel" : "N-channel";
  if (CHIPS[model]) return GROUPS[CHIPS[model].type];
  if (kind === "U") return OPAMPS[model].dual ? "Two op-amps (dual)" : "One op-amp (single)";
  return "";
}

/** What each electrical pin is called and does, in `KINDS[kind].pins` order. */
export function pinInfo(part: Pick<Part, "kind" | "model">): { name: string; about: string }[] {
  const { kind, model = "" } = part;
  const pins = KINDS[kind].pins;
  const named = (...abouts: string[]) => pins.map((name, i) => ({ name, about: abouts[i] }));
  switch (kind) {
    case "D":
      return named("Current goes in here.", "Current comes out here. Marked with a band; on an LED, the shorter lead.");
    case "Q":
      return BJTS[model]?.pnp
        ? named("The output. Current comes out here, towards ground.", "The input. Turns on when it's about 0.6 V below the emitter (0.2 V for germanium).", "Towards the + supply. A resistor here lowers the gain and steadies it.")
        : named(`The output, usually fed from + through a resistor.`, `The input. Turns on when it's about ${BJTS[model]?.darlington ? "1.2 V" : /germanium/.test(model) ? "0.2 V" : "0.6 V"} above the emitter.`, "Towards ground. A resistor here lowers the gain and steadies it.");
    case "J":
      return named("The output. Works either way round with the source in most JFETs.", "The input. Takes almost no current; more reverse voltage here turns it down.", JFETS[model]?.p ? "Towards the + supply. Its resistor sets the bias." : "Towards ground. Its resistor sets the bias.");
    case "M":
      if (isP(model)) return named("The output. Current comes out here, towards ground.", "The input. Takes no steady current, but static can destroy it.", "Towards the + supply. A resistor here lowers the gain.");
      return named("The output, usually fed from + through a resistor.", "The input. Takes no steady current, but static can destroy it.", "Towards ground. A resistor here lowers the gain.");
    case "POT":
      return named("One end of the track. The wiper is here when fully anticlockwise.", "The sliding tap that the knob moves.", "The other end. The wiper is here when fully clockwise.");
    case "SW":
      return named("Joined to common in the first position.", "The pin that moves between the two.", "Joined to common in the second position.");
    case "OPTO":
      return named("The LED's + side.", "The LED's − side.", "One end of the light-sensitive resistor.", "Its other end. Either way round.");
    case "C":
      return named("On electrolytics (1 µF and up), the side with the higher voltage. The longer lead.", "On electrolytics, the side with the stripe.");
    case "IN":
    case "OUT":
    case "SEND":
    case "RET":
      return named("The signal.", "Ground, the cable's outer braid.");
    case "BAT":
      return named("The supply rail.", "Ground.");
    case "PT":
    case "ARD":
    case "U": {
      if (CHIPS[model]) return CHIPS[model].pins.map(([name, about]) => ({ name, about }));
      const minus = "Where feedback from the output comes back to set the gain.";
      const plus = "Follows the signal the right way up. It also needs a steady bias, usually half the supply.";
      const supply = { name: "− supply", about: "Ground in a 9 V pedal." };
      const power = { name: "+ supply", about: "To +9 V. Without it nothing comes out." };
      if (isDual(model))
        return [
          { name: "output A", about: "The first op-amp's output." },
          { name: "− input A", about: minus },
          { name: "+ input A", about: plus },
          supply,
          { name: "+ input B", about: "The second op-amp's + input. If you don't use the second one, join this to the bias voltage." },
          { name: "− input B", about: "The second op-amp's − input. If you don't use it, join this to pin 7." },
          { name: "output B", about: "The second op-amp's output." },
          power,
        ];
      const spare = (pin: number, usual: string) => ({ name: "spare", about: OPAMPS[model]?.spare?.[pin] ?? usual });
      const trim = "Offset trim. Leave it empty in a pedal.";
      return [spare(1, trim), { name: "− input", about: minus }, { name: "+ input", about: plus }, supply, spare(5, trim), { name: "output", about: "The amplified signal." }, power, spare(8, "Not connected inside.")];
    }
    default:
      return named("Either way round.", "Either way round.");
  }
}

/** Physical lead i of the part is electrical pin `pinOrder(part)[i]`. */
export function pinOrder(part: Pick<Part, "kind" | "model" | "at">): number[] {
  const byLetter = (order: string, letters: string) => order.split("").map((l) => letters.indexOf(l));
  if (part.kind === "Q") return byLetter(BJTS[part.model ?? ""]?.order ?? "EBC", "CBE");
  if (part.kind === "J") return byLetter(JFETS[part.model ?? ""]?.order ?? "DSG", "DGS");
  if (part.kind === "M") return byLetter(MOSFETS[part.model ?? ""]?.order ?? "DGS", "DGS");
  return KINDS[part.kind].pins.map((_, i) => i);
}

/** Share of the pot's track between lug 1 and the wiper. */
export function taper(model: string | undefined, pos: number): number {
  const audio = (p: number) => (p < 0.5 ? p * 0.3 : 0.15 + (p - 0.5) * 1.7);
  if (model?.startsWith("A")) return audio(pos);
  if (model?.startsWith("C")) return 1 - audio(1 - pos);
  return pos;
}

const PREFIXES: [number, string][] = [
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
];

/** 4700 → "4.7k"; with a unit, "4.7 kΩ". */
export function formatValue(v: number, unit = ""): string {
  if (!Number.isFinite(v)) return "∞";
  const abs = Math.abs(v);
  // Half a thousand-step of slack so 999.99 prints as 1k, not 1000.
  const [scale, prefix] = PREFIXES.find(([s]) => abs >= s * 0.9995) ?? (abs < 1e-15 ? [1, ""] : PREFIXES[PREFIXES.length - 1]);
  return `${Number((v / scale).toPrecision(3))}${unit ? " " : ""}${prefix}${unit}`;
}

/** "4k7", "4.7k", "100n", "2.2 uF", "1M" → a number; null when it isn't a positive value. */
export function parseValue(text: string): number | null {
  const m = /^\s*(\d*\.?\d+)\s*([MkKmuµnpRr]?)(\d*)\s*(Ω|ohms?|F|H|V)?\s*$/.exec(text.replace(",", "."));
  if (!m || (m[3] && (!m[2] || m[1].includes(".")))) return null;
  const letter = m[2] === "u" ? "µ" : m[2] === "K" ? "k" : /r/i.test(m[2]) ? "" : m[2];
  const v = Number(m[3] ? `${m[1]}.${m[3]}` : m[1]) * PREFIXES.find(([, p]) => p === letter)![0];
  return v > 0 ? v : null;
}

/** The values shops stock (E12), about 21% apart. */
const E12 = [1, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2];
const nearest = (value: number) => Math.round(12 * Math.log10(value));

const stock = (i: number) => Number(`${E12[((i % 12) + 12) % 12]}e${Math.floor(i / 12)}`);
/** 0 for a stock value; otherwise whether the nearest one is above (1) or below (−1). */
const offStock = (value: number) => (Math.abs(stock(nearest(value)) / value - 1) < 1e-3 ? 0 : Math.sign(stock(nearest(value)) - value));

/** The one to buy when a sum gives you something in between. */
export const nearestStock = (value: number) => stock(nearest(value));

/** `steps` stock values up or down from `value`, which need not be one itself. */
export function stockValue(value: number, steps: number): number {
  if (steps === 0) return value;
  const off = offStock(value);
  // The nearest stock value already is the first step on its own side.
  return stock(nearest(value) + steps - (off === Math.sign(steps) ? off : 0));
}
/** How many stock values lie between two: the reverse of `stockValue`. */
export function stockSteps(from: number, to: number): number {
  if (from === to) return 0;
  const off = offStock(from);
  const steps = nearest(to) - nearest(from);
  return steps === 0 || Math.sign(steps) === off ? steps + off : steps;
}

/** A dual pot or two-pole switch is two parts, "VR1" and "VR1b": the first half of `part`, which turns it, if it's a second one. */
export const firstHalf = (part: Pick<Part, "id" | "kind">, parts: Part[]) => ((part.kind === "POT" || part.kind === "SW") && /\db$/.test(part.id) ? parts.find((p) => p.kind === part.kind && `${p.id}b` === part.id) : undefined);
/** The parts with each second half where its first one is. */
export const inStep = (parts: Part[]): Part[] =>
  parts.map((p) => {
    const first = firstHalf(p, parts);
    return first ? { ...p, pos: first.pos } : p;
  });

/** Next free "R7"-style name. */
export function nextId(parts: Part[], kind: Kind): string {
  const used = new Set(parts.map((p) => p.id));
  const prefix = kind === "WIRE" ? "W" : kind === "POT" ? "VR" : kind;
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export interface Line {
  quantity: number;
  part: string;
  value: string;
  used: string;
  parts: Part[];
}

const ORDER = Object.keys(KINDS) as Kind[];
/** Names for the thing in your hand, where the menu's name describes its job. */
export const LABELS: Partial<Record<Kind, string>> = { WIRE: "Jumper wire", IN: "Input jack", OUT: "Output jack", SEND: "Send jack", RET: "Return jack" };
/** Where a cable plugs in. */
export const isJack = (kind: Kind) => ["IN", "OUT", "SEND", "RET"].includes(kind);

/** "100 kΩ, B (linear)": what to ask for in a shop. The guitar's and amp's resistance are nothing you'd buy. */
export function specOf({ kind, value, model }: Part): string {
  const worth = value === undefined || isJack(kind) ? "" : formatValue(value, KINDS[kind].unit);
  return [worth, model].filter(Boolean).join(", ");
}

/** What to buy: identical parts on one line, smallest value first. */
export function shoppingList(circuit: Circuit): Line[] {
  const groups: Record<string, Part[]> = {};
  // A dual pot or two-pole switch is one thing to buy.
  const halves = new Map(circuit.parts.map((p) => [firstHalf(p, circuit.parts), p]));
  circuit.parts.filter((p) => !firstHalf(p, circuit.parts)).forEach((p) => (groups[[p.kind, p.value, p.model, halves.has(p)].join("|")] ??= []).push(p));
  // Wires last.
  const rank = (kind: Kind) => (kind === "WIRE" ? ORDER.length : ORDER.indexOf(kind));
  return Object.values(groups)
    .sort(([a], [b]) => rank(a.kind) - rank(b.kind) || (a.value ?? 0) - (b.value ?? 0) || (a.model ?? "").localeCompare(b.model ?? ""))
    .map((parts) => {
      const [{ kind }] = parts;
      return {
        quantity: parts.length,
        part: LABELS[kind] ?? KINDS[kind].label,
        value: [specOf(parts[0]), halves.has(parts[0]) && (kind === "POT" ? "dual" : "two poles")].filter(Boolean).join(", "),
        used: kind === "WIRE" ? "" : parts.map((p) => (p.name ? `${p.id} (${p.name})` : p.id)).join(", "),
        parts,
      };
    });
}

export function toCsv(lines: Line[]): string {
  const cell = (text: string | number) => `"${String(text).replace(/"/g, '""')}"`;
  return [["Quantity", "Part", "Value", "Used for"], ...lines.map((l) => [l.quantity, l.part, l.value, l.used])].map((row) => row.map(cell).join(",")).join("\r\n");
}
