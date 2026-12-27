export interface Band {
  name: string;
  colour: string;
}
const DIGITS: Band[] = [
  ["black", "#111"],
  ["brown", "#7b4a21"],
  ["red", "#d22"],
  ["orange", "#f08020"],
  ["yellow", "#f2d21b"],
  ["green", "#2a9d3a"],
  ["blue", "#2456c9"],
  ["violet", "#8a3fb5"],
  ["grey", "#8d8d8d"],
  ["white", "#fff"],
].map(([name, colour]) => ({ name, colour }));
const GOLD = { name: "gold", colour: "#c9a227" };
const SILVER = { name: "silver", colour: "#bbb" };

/** Resistor colour code: two digits, multiplier, 5% gold. */
export function resistorBands(ohms: number): Band[] {
  const [digits, exponent] = ohms.toExponential(1).split("e");
  const multiplier = Number(exponent) - 1;
  const [a, b] = digits.replace(".", "").split("").map(Number);
  return [DIGITS[a], DIGITS[b], multiplier >= 0 ? DIGITS[multiplier] : multiplier === -1 ? GOLD : SILVER, GOLD];
}
