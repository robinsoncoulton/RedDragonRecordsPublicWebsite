// The formulas the lessons need, each worked out for any one of its values from the others.

import { formatValue, parseValue } from "./parts";

type Values = Record<string, number>;
export interface Sum {
  title: string;
  /** Each value's unit ("×" for how many times bigger, "#" for a plain count) and what it is. */
  vars: Record<string, { unit: "Ω" | "F" | "Hz" | "V" | "A" | "×" | "#" | "dB" | "s"; about: string }>;
  /** For each value: how it follows from the others, in words and as a sum. */
  forms: Record<string, [string, (v: Values) => number]>;
}

const RC: Sum["forms"] = {
  f: ["1 ÷ (2π × R × C)", ({ R, C }) => 1 / (2 * Math.PI * R * C)],
  C: ["1 ÷ (2π × R × f)", ({ R, f }) => 1 / (2 * Math.PI * R * f)],
  R: ["1 ÷ (2π × f × C)", ({ f, C }) => 1 / (2 * Math.PI * f * C)],
};

export type SumName = "divider" | "bias" | "cutoff" | "reactance" | "opamp" | "transistor" | "peak" | "ohm" | "decibels" | "pair" | "steep" | "peaked" | "square" | "triangle" | "sine" | "led" | "ota" | "clock" | "comb" | "fade" | "steps" | "memory" | "inverting";
export const SUMS: Record<SumName, Sum> = {
  divider: {
    title: "Voltage divider: how much signal is left",
    vars: {
      top: { unit: "Ω", about: "in the signal's way" },
      bottom: { unit: "Ω", about: "from the join to ground" },
      left: { unit: "×", about: "1 is all of it, 0.5 is half" },
    },
    forms: {
      left: ["bottom ÷ (top + bottom)", ({ top, bottom }) => bottom / (top + bottom)],
      bottom: ["top × left ÷ (1 − left)", ({ top, left }) => (top * left) / (1 - left)],
      top: ["bottom × (1 − left) ÷ left", ({ bottom, left }) => (bottom * (1 - left)) / left],
    },
  },
  bias: {
    title: "Steady voltage between two resistors",
    vars: {
      supply: { unit: "V", about: "the battery" },
      top: { unit: "Ω", about: "from + to the join" },
      bottom: { unit: "Ω", about: "from the join to ground" },
      join: { unit: "V", about: "where they meet" },
    },
    forms: {
      join: ["supply × bottom ÷ (top + bottom)", ({ supply, top, bottom }) => (supply * bottom) / (top + bottom)],
      top: ["bottom × (supply − join) ÷ join", ({ supply, bottom, join }) => (bottom * (supply - join)) / join],
      bottom: ["top × join ÷ (supply − join)", ({ supply, top, join }) => (top * join) / (supply - join)],
      supply: ["join × (top + bottom) ÷ bottom", ({ top, bottom, join }) => (join * (top + bottom)) / bottom],
    },
  },
  cutoff: {
    title: "Where a filter starts cutting",
    vars: {
      R: { unit: "Ω", about: "the resistor" },
      C: { unit: "F", about: "the capacitor" },
      f: { unit: "Hz", about: "3 dB down here" },
    },
    forms: RC,
  },
  reactance: {
    title: "A capacitor, as if it were a resistor",
    vars: {
      f: { unit: "Hz", about: "the note" },
      C: { unit: "F", about: "the capacitor" },
      R: { unit: "Ω", about: "what the note meets" },
    },
    forms: RC,
  },
  opamp: {
    title: "Op-amp gain",
    vars: {
      feedback: { unit: "Ω", about: "from output to − input" },
      ground: { unit: "Ω", about: "from − input to ground" },
      gain: { unit: "×", about: "times bigger" },
    },
    forms: {
      gain: ["1 + feedback ÷ ground", ({ feedback, ground }) => 1 + feedback / ground],
      feedback: ["(gain − 1) × ground", ({ gain, ground }) => (gain - 1) * ground],
      ground: ["feedback ÷ (gain − 1)", ({ gain, feedback }) => feedback / (gain - 1)],
    },
  },
  inverting: {
    title: "Op-amp gain, signal into the − input",
    vars: {
      feedback: { unit: "Ω", about: "from output to − input" },
      input: { unit: "Ω", about: "from the signal to − input" },
      gain: { unit: "×", about: "times bigger, upside down" },
    },
    forms: {
      gain: ["feedback ÷ input", ({ feedback, input }) => feedback / input],
      feedback: ["gain × input", ({ gain, input }) => gain * input],
      input: ["feedback ÷ gain", ({ gain, feedback }) => feedback / gain],
    },
  },
  transistor: {
    title: "One-transistor gain, roughly",
    vars: {
      collector: { unit: "Ω", about: "collector to +" },
      emitter: { unit: "Ω", about: "emitter to ground" },
      gain: { unit: "×", about: "times bigger" },
    },
    forms: {
      gain: ["collector ÷ emitter", ({ collector, emitter }) => collector / emitter],
      collector: ["gain × emitter", ({ gain, emitter }) => gain * emitter],
      emitter: ["collector ÷ gain", ({ collector, gain }) => collector / gain],
    },
  },
  peak: {
    title: "How tall the wave gets",
    vars: {
      guitar: { unit: "V", about: "its peaks" },
      gain: { unit: "×", about: "times bigger" },
      peak: { unit: "V", about: "what the diodes get" },
    },
    forms: {
      peak: ["guitar × gain", ({ guitar, gain }) => guitar * gain],
      gain: ["peak ÷ guitar", ({ guitar, peak }) => peak / guitar],
      guitar: ["peak ÷ gain", ({ gain, peak }) => peak / gain],
    },
  },
  ohm: {
    title: "Ohm's law",
    vars: {
      volts: { unit: "V", about: "across the resistor" },
      ohms: { unit: "Ω", about: "the resistor" },
      current: { unit: "A", about: "through it" },
    },
    forms: {
      current: ["volts ÷ ohms", ({ volts, ohms }) => volts / ohms],
      volts: ["current × ohms", ({ current, ohms }) => current * ohms],
      ohms: ["volts ÷ current", ({ volts, current }) => volts / current],
    },
  },
  decibels: {
    title: "Decibels",
    vars: {
      level: { unit: "dB", about: "minus is quieter" },
      times: { unit: "×", about: "times the voltage" },
    },
    forms: {
      times: ["10 ^ (level ÷ 20)", ({ level }) => 10 ** (level / 20)],
      level: ["20 × log10(times)", ({ times }) => 20 * Math.log10(times)],
    },
  },
  pair: {
    title: "Two resistors that work as one in a filter",
    vars: {
      one: { unit: "Ω", about: "the first" },
      other: { unit: "Ω", about: "the second" },
      together: { unit: "Ω", about: "what they act like" },
    },
    forms: {
      together: ["√(one × other)", ({ one, other }) => Math.sqrt(one * other)],
      other: ["together² ÷ one", ({ one, together }) => together ** 2 / one],
      one: ["together² ÷ other", ({ other, together }) => together ** 2 / other],
    },
  },
  steep: {
    title: "Where a two-capacitor filter starts cutting",
    vars: {
      R: { unit: "Ω", about: "each resistor" },
      first: { unit: "F", about: "the capacitor to the output" },
      second: { unit: "F", about: "the capacitor to ground" },
      f: { unit: "Hz", about: "about 3 dB down here" },
    },
    forms: {
      f: ["1 ÷ (2π × R × √(first × second))", ({ R, first, second }) => 1 / (2 * Math.PI * R * Math.sqrt(first * second))],
      R: ["1 ÷ (2π × f × √(first × second))", ({ f, first, second }) => 1 / (2 * Math.PI * f * Math.sqrt(first * second))],
      first: ["1 ÷ ((2π × R × f)² × second)", ({ R, f, second }) => 1 / ((2 * Math.PI * R * f) ** 2 * second)],
      second: ["1 ÷ ((2π × R × f)² × first)", ({ R, f, first }) => 1 / ((2 * Math.PI * R * f) ** 2 * first)],
    },
  },
  peaked: {
    title: "Where a band-pass filter peaks",
    vars: {
      C: { unit: "F", about: "each capacitor" },
      feedback: { unit: "Ω", about: "from output to − input" },
      down: { unit: "Ω", about: "from the middle to ground" },
      f: { unit: "Hz", about: "the note it picks out" },
    },
    forms: {
      f: ["1 ÷ (2π × C × √(feedback × down))", ({ C, feedback, down }) => 1 / (2 * Math.PI * C * Math.sqrt(feedback * down))],
      down: ["1 ÷ ((2π × C × f)² × feedback)", ({ C, f, feedback }) => 1 / ((2 * Math.PI * C * f) ** 2 * feedback)],
      feedback: ["1 ÷ ((2π × C × f)² × down)", ({ C, f, down }) => 1 / ((2 * Math.PI * C * f) ** 2 * down)],
      C: ["1 ÷ (2π × f × √(feedback × down))", ({ f, feedback, down }) => 1 / (2 * Math.PI * f * Math.sqrt(feedback * down))],
    },
  },
  square: {
    title: "How fast the square wave flips",
    vars: {
      R: { unit: "Ω", about: "fills the capacitor" },
      C: { unit: "F", about: "from − input to ground" },
      rate: { unit: "Hz", about: "times a second" },
    },
    forms: {
      rate: ["1 ÷ (2.2 × R × C)", ({ R, C }) => 1 / (2.2 * R * C)],
      R: ["1 ÷ (2.2 × rate × C)", ({ rate, C }) => 1 / (2.2 * rate * C)],
      C: ["1 ÷ (2.2 × rate × R)", ({ rate, R }) => 1 / (2.2 * rate * R)],
    },
  },
  triangle: {
    title: "How fast the triangle goes",
    vars: {
      R: { unit: "Ω", about: "square to the ramp" },
      C: { unit: "F", about: "in the ramp" },
      square: { unit: "Ω", about: "square to + input" },
      ramp: { unit: "Ω", about: "triangle to + input" },
      rate: { unit: "Hz", about: "times a second" },
    },
    forms: {
      rate: ["square ÷ (4 × R × C × ramp)", ({ R, C, square, ramp }) => square / (4 * R * C * ramp)],
      R: ["square ÷ (4 × rate × C × ramp)", ({ rate, C, square, ramp }) => square / (4 * rate * C * ramp)],
      C: ["square ÷ (4 × rate × R × ramp)", ({ rate, R, square, ramp }) => square / (4 * rate * R * ramp)],
      square: ["rate × 4 × R × C × ramp", ({ rate, R, C, ramp }) => rate * 4 * R * C * ramp],
      ramp: ["square ÷ (4 × R × C × rate)", ({ rate, R, C, square }) => square / (4 * R * C * rate)],
    },
  },
  sine: {
    title: "How fast the smooth oscillator goes, roughly",
    vars: {
      R: { unit: "Ω", about: "each of the three" },
      C: { unit: "F", about: "each of the three" },
      rate: { unit: "Hz", about: "times a second" },
    },
    forms: {
      rate: ["1 ÷ (15.4 × R × C)", ({ R, C }) => 1 / (15.4 * R * C)],
      R: ["1 ÷ (15.4 × rate × C)", ({ rate, C }) => 1 / (15.4 * rate * C)],
      C: ["1 ÷ (15.4 × rate × R)", ({ rate, R }) => 1 / (15.4 * rate * R)],
    },
  },
  led: {
    title: "An LED's resistor",
    vars: {
      volts: { unit: "V", about: "driving it; the LED keeps 1.7 V" },
      R: { unit: "Ω", about: "in series with it" },
      current: { unit: "A", about: "more is brighter" },
    },
    forms: {
      current: ["(volts − 1.7) ÷ R", ({ volts, R }) => (volts - 1.7) / R],
      R: ["(volts − 1.7) ÷ current", ({ volts, current }) => (volts - 1.7) / current],
      volts: ["current × R + 1.7", ({ current, R }) => current * R + 1.7],
    },
  },
  ota: {
    title: "How strongly an OTA amplifies",
    vars: {
      current: { unit: "A", about: "into pin 5" },
      load: { unit: "Ω", about: "on its output" },
      shrink: { unit: "×", about: "how much the signal is cut first" },
      gain: { unit: "×", about: "times bigger" },
    },
    forms: {
      gain: ["19 × current × load ÷ shrink", ({ current, load, shrink }) => (19 * current * load) / shrink],
      current: ["gain × shrink ÷ (19 × load)", ({ gain, load, shrink }) => (gain * shrink) / (19 * load)],
      load: ["gain × shrink ÷ (19 × current)", ({ gain, current, shrink }) => (gain * shrink) / (19 * current)],
      shrink: ["19 × current × load ÷ gain", ({ current, load, gain }) => (19 * current * load) / gain],
    },
  },
  clock: {
    title: "How late the delay chip is",
    vars: {
      R: { unit: "Ω", about: "the clock's resistor" },
      C: { unit: "F", about: "the clock's capacitor" },
      delay: { unit: "s", about: "how late it comes out" },
    },
    forms: {
      delay: ["2250 × R × C", ({ R, C }) => 2250 * R * C],
      R: ["delay ÷ (2250 × C)", ({ delay, C }) => delay / (2250 * C)],
      C: ["delay ÷ (2250 × R)", ({ delay, R }) => delay / (2250 * R)],
    },
  },
  steps: {
    title: "What analogRead makes of a voltage",
    vars: {
      volts: { unit: "V", about: "on the pin" },
      number: { unit: "#", about: "0 to 1023" },
    },
    forms: {
      number: ["volts ÷ 5 × 1024", ({ volts }) => (volts / 5) * 1024],
      volts: ["number ÷ 1024 × 5", ({ number }) => (number / 1024) * 5],
    },
  },
  memory: {
    title: "How long an echo fits in memory",
    vars: {
      bytes: { unit: "#", about: "one for each sample kept" },
      rate: { unit: "Hz", about: "samples a second" },
      delay: { unit: "s", about: "how late it comes out" },
    },
    forms: {
      delay: ["bytes ÷ rate", ({ bytes, rate }) => bytes / rate],
      bytes: ["delay × rate", ({ delay, rate }) => delay * rate],
      rate: ["bytes ÷ delay", ({ bytes, delay }) => bytes / delay],
    },
  },
  comb: {
    title: "The first note a delay cancels",
    vars: {
      delay: { unit: "s", about: "how late the copy is" },
      f: { unit: "Hz", about: "then 3, 5, 7 times this" },
    },
    forms: {
      f: ["1 ÷ (2 × delay)", ({ delay }) => 1 / (2 * delay)],
      delay: ["1 ÷ (2 × f)", ({ f }) => 1 / (2 * f)],
    },
  },
  fade: {
    title: "How long a capacitor takes to empty",
    vars: {
      R: { unit: "Ω", about: "what it empties through" },
      C: { unit: "F", about: "the capacitor" },
      time: { unit: "s", about: "until about a third is left" },
    },
    forms: {
      time: ["R × C", ({ R, C }) => R * C],
      R: ["time ÷ C", ({ time, C }) => time / C],
      C: ["time ÷ R", ({ time, R }) => time / R],
    },
  },
};

/** A formula with this lesson's numbers in it. It works out whichever value is left out. */
export interface Worked {
  sum: SumName;
  with: Values;
  /** Which parts the numbers are, in words… */
  note: string;
  /** …and by name, to point them out on the board: "R4 R5". */
  parts?: Record<string, string>;
}
export const missing = ({ sum, with: given }: Worked) => Object.keys(SUMS[sum].vars).find((name) => !(name in given))!;

const signed = (db: number) => `${db > 0 ? "+" : db < 0 ? "−" : ""}${Number(Math.abs(db).toFixed(1))} dB`;
type Unit = Sum["vars"][string]["unit"];
/** For the middle of a sum: "4.7 kΩ", "5.7". */
export const show = (value: number, unit: Unit) => (unit === "×" ? String(Number(value.toPrecision(3))) : unit === "#" ? String(Math.round(value)) : unit === "dB" ? signed(value) : formatValue(value, unit));
/** The answer on its own; a gain in decibels too, as that's how the lessons measure it. */
export const answer = (value: number, unit: Unit) => (unit === "×" ? `${show(value, unit)} times (${signed(20 * Math.log10(value))})` : show(value, unit));

/** What was typed, with or without its unit; null when it isn't a usable number. */
export function read(text: string, unit: Unit): number | null {
  if (unit !== "dB") return parseValue(text.trim().replace(/\s*(Hz|A|s|×|x|times)$/i, ""));
  const db = Number(text.replace("−", "-").replace(/dB/i, ""));
  return text.trim() && Number.isFinite(db) ? db : null;
}

/** The sum with its names swapped for numbers: "1 ÷ (2π × 100 kΩ × 3.3 nF)". */
export const filled = (sum: Sum, name: string, values: Values) =>
  sum.forms[name][0].replace(/[A-Za-z]+\b/g, (word) => (word in sum.vars ? show(values[word], sum.vars[word].unit) : word));

const JS: [RegExp, string][] = [
  [/2π/g, "2 * Math.PI"],
  [/√/g, "Math.sqrt"],
  [/log10/g, "Math.log10"],
  [/²/g, " ** 2"],
  [/\^/g, "**"],
  [/×/g, "*"],
  [/÷/g, "/"],
  [/−/g, "-"],
];
/** A number as you'd type it in code, in the steps of a thousand that parts are sold in: 2.2e3, 47e-9. */
const literal = (value: number) => {
  const step = value ? Math.floor(Math.log10(Math.abs(value)) / 3 + 1e-9) * 3 : 0;
  return `${Number((value / 10 ** step).toPrecision(4))}${step ? `e${step}` : ""}`;
};
/** The same sum as a JavaScript function, called with the numbers in `values`. */
export function asJavaScript({ sum: name, parts = {} }: Worked, wanted: string, values: Values): string {
  const { title, vars, forms } = SUMS[name];
  const given = Object.keys(vars).filter((v) => v !== wanted);
  const find = `find${wanted[0].toUpperCase()}${wanted.slice(1)}`;
  const formula = JS.reduce((text, [from, to]) => text.replace(from, to), forms[wanted][0]);
  const lines = given.map((v) => [`  ${v}: ${literal(values[v])},`, `// ${show(values[v], vars[v].unit)}${parts[v] ? `: ${parts[v].replace(/ /g, ", ")}` : ""}`]);
  const wide = Math.max(...lines.map(([code]) => code.length));
  const result = forms[wanted][1](values);
  return [
    `// ${title}`,
    `function ${find}({ ${given.join(", ")} }) {`,
    `  return ${formula};`,
    "}",
    "",
    `${find}({`,
    ...lines.map(([code, note]) => `${code.padEnd(wide)} ${note}`),
    `}); // ${literal(result)}, which is ${show(result, vars[wanted].unit)}`,
  ].join("\n");
}
