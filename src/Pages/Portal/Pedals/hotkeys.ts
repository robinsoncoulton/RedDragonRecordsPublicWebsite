// Picking up parts from the keyboard, and setting what they'll be before they're put down.

import { KINDS, Kind, MODELS, Part, TAPERS, groupOf, parseValue } from "./parts";

export const KEYS: Record<string, Kind> = { w: "WIRE", r: "R", c: "C", t: "Q", p: "POT", d: "D", j: "J", m: "M", u: "U", e: "PT", n: "ARD", v: "OPTO", l: "L", s: "SW", i: "IN", o: "OUT", f: "SEND", g: "RET", b: "BAT" };
export const keyOf = (kind: Kind) => Object.keys(KEYS).find((key) => KEYS[key] === kind)!.toUpperCase();

/** What the part in hand will be, where that's not the usual. `typed`: its value so far, as typed. */
export interface Spec extends Pick<Part, "value" | "model"> {
  typed?: string;
}

/** The letters that can end a value, and the one it's given in when there isn't one. */
const SUFFIXES: Record<string, [letters: string, usual: string]> = { Ω: ["kmr", ""], F: ["pnu", "n"], H: ["mu", "m"], V: ["", ""] };

/** The value after another key; null if the key isn't part of one. "M" on a resistor is always mega, as nobody means milli. */
export function typeValue(kind: Kind, { typed = "", ...spec }: Spec, key: string): Spec | null {
  const { unit } = KINDS[kind];
  if (!unit) return null;
  const [letters, usual] = SUFFIXES[unit];
  const lower = key.toLowerCase();
  const parse = (text: string) => parseValue(/[a-z]/i.test(text) ? text : text + usual);
  let next: string;
  if (key === "Backspace" && typed) next = typed.slice(0, -1);
  else if (/^[\d.]$/.test(key)) {
    next = typed + key;
    // One too many starts another value.
    if (parse(next) === null && !/^\d*\.?\d*$/.test(next)) next = key;
  } else if (/\d/.test(typed) && !/[a-z]/i.test(typed) && letters.includes(lower)) next = typed + (unit === "Ω" && lower === "m" ? "M" : lower);
  else return null;
  return { ...spec, typed: next, value: parse(next) ?? (next ? spec.value : undefined) };
}

/** Ceramic, film and electrolytic, as the value decides which. */
const CAPS = [100e-12, 100e-9, 10e-6];
const capOf = (value: number) => (value >= 1e-6 ? 2 : value >= 1e-9 ? 1 : 0);

/** The next type of this part, or the one before: by family, not every model there is. */
export function nextType(kind: Kind, spec: Spec, by: 1 | -1): Spec {
  const after = <T,>(list: T[], i: number) => list[(i + by + list.length) % list.length];
  if (kind === "C") return { value: after(CAPS, capOf(spec.value ?? KINDS.C.value!)) };
  const models = MODELS[kind];
  if (!models) return spec;
  const family = (model: string) => (kind === "POT" ? model : groupOf(kind, model));
  const now = spec.model ?? KINDS[kind].model!;
  const firsts = models.filter((m, i) => models.findIndex((o) => family(o) === family(m)) === i).map((m) => (family(m) === family(KINDS[kind].model!) ? KINDS[kind].model! : m));
  return { ...spec, model: after(firsts, firsts.findIndex((m) => family(m) === family(now))) };
}

/** "A", "B" or "C" with a pot in hand. */
export const taperFor = (key: string) => TAPERS.find((t) => t[0] === key.toUpperCase());
