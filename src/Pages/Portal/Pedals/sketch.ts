// Turns an Arduino sketch into JavaScript the simulator can run. It knows the part of C++ that beginners' sketches use,
// counts sums the way the chip does (an int goes from −32768 to 32767, then wraps), and keeps the chip's time, so a
// sketch that's too slow for audio is too slow here as well. Anything else is refused by name and line.
// shortcut: no interrupts, libraries (bar a little SPI), classes, pointers or text; add them when a sketch really needs one.

import type { Nano } from "./nano";

/** The Uno's and Nano's memory, bytes. */
export const MEMORY = 2048;
/** What Arduino's own code keeps for itself, as an empty sketch's build report says. */
const OWN = 9;

export class SketchError extends Error {
  constructor(readonly line: number, text: string) {
    super(`Line ${line}: ${text}`);
  }
}

type Type = "bool" | "byte" | "int8" | "int" | "uint" | "long" | "ulong" | "float" | "void" | "text";
const BYTES: Record<Type, number> = { bool: 1, byte: 1, int8: 1, int: 2, uint: 2, long: 4, ulong: 4, float: 4, void: 0, text: 0 };
const ARRAYS: Partial<Record<Type, string>> = { bool: "Uint8Array", byte: "Uint8Array", int8: "Int8Array", int: "Int16Array", uint: "Uint16Array", long: "Int32Array", ulong: "Uint32Array", float: "Float32Array" };
const TYPES: Record<string, Type> = {
  void: "void", bool: "bool", boolean: "bool", byte: "byte", uint8_t: "byte", char: "int8", int8_t: "int8", int: "int", short: "int", int16_t: "int",
  word: "uint", uint16_t: "uint", long: "long", int32_t: "long", uint32_t: "ulong", float: "float", double: "float",
};
const UNSIGNED: Partial<Record<Type, Type>> = { int8: "byte", int: "uint", long: "ulong" };
const RANK: Type[] = ["int", "uint", "long", "ulong", "float"];
/** A sum of these two is worked out as this. */
const joint = (a: Type, b: Type) => RANK[Math.max(RANK.indexOf(a), RANK.indexOf(b), 0)];

/** The value as this type would hold it. */
const fit = (type: Type, js: string) =>
  ({ bool: `(${js}?1:0)`, byte: `(${js}&255)`, int8: `(${js}<<24>>24)`, int: `(${js}<<16>>16)`, uint: `(${js}&65535)`, long: `(${js}|0)`, ulong: `(${js}>>>0)`, float: `Math.fround(${js})`, void: js, text: js }[type]);

/** Rough clock cycles, 16 to a microsecond. Decimals are done in software, which is why they're slow. */
// shortcut: typical figures, not counted from compiled code, so a sketch near its limit may run a little faster or slower for real.
const COST = (type: Type, op: string) => {
  const place = type === "float" ? 2 : type === "long" || type === "ulong" ? 1 : 0;
  if (op === "*") return [5, 40, 130][place];
  if (op === "/" || op === "%") return [200, 600, 480][place];
  return [2, 4, 110][place];
};

interface Token {
  kind: "name" | "number" | "op" | "text" | "end";
  text: string;
  line: number;
}
const TOKEN = /\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/|(#[^\n]*)|("(?:[^"\\\n]|\\.)*")|('(?:[^'\\\n]|\\.)')|(0[xX][0-9a-fA-F]+[uUlL]*|0[bB][01]+[uUlL]*|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[uUlLfF]*)|([A-Za-z_]\w*)|(<<=|>>=|\+\+|--|&&|\|\||<<|>>|[-+*/%&|^=!<>]=|[-+*/%&|^~!<>=?:;,.(){}[\]])/y;

/** Words, with every `#define` already put in place of its name. */
function tokensOf(code: string): Token[] {
  const out: Token[] = [];
  const defines: Record<string, Token[]> = {};
  const read = (source: string, first: number, spread: boolean): Token[] => {
    const found: Token[] = [];
    let line = first;
    TOKEN.lastIndex = 0;
    for (let at = 0; at < source.length; at = TOKEN.lastIndex) {
      const here = line;
      TOKEN.lastIndex = at;
      const m = TOKEN.exec(source);
      if (!m) throw new SketchError(line, `“${source[at]}” doesn't belong here.`);
      const [all, command, text, letter, number, name, op] = m;
      if (command) {
        const at2 = TOKEN.lastIndex;
        directive(command.replace(/\/\/.*|\/\*.*?\*\//g, ""), line);
        TOKEN.lastIndex = at2;
      } else if (text) found.push({ kind: "text", text, line });
      else if (letter) found.push({ kind: "number", text: String(letter.length > 3 ? { n: 10, t: 9, r: 13, "0": 0 }[letter[2]] ?? letter.charCodeAt(2) : letter.charCodeAt(1)), line });
      else if (number) found.push({ kind: "number", text: number, line });
      else if (name) {
        if (spread && Object.prototype.hasOwnProperty.call(defines, name)) found.push(...defines[name].map((t) => ({ ...t, line: here })));
        else found.push({ kind: "name", text: name, line });
      } else if (op) found.push({ kind: "op", text: op, line });
      line += all.split("\n").length - 1;
    }
    return found;
  };
  const directive = (text: string, line: number) => {
    const define = /^#\s*define\s+(\w+)(\(?)\s*(.*)$/.exec(text);
    if (define) {
      if (define[2] && text.includes(`${define[1]}(`)) throw new SketchError(line, "the simulator can't use a #define that takes values. Write a function instead.");
      defines[define[1]] = read(`${define[2]}${define[3]}`, line, true);
      return;
    }
    const library = /^#\s*include\s*[<"]([^>"]*)/.exec(text)?.[1];
    if (library && !["SPI.h", "Arduino.h"].includes(library)) throw new SketchError(line, `the simulator doesn't have the ${library} library, only SPI.h.`);
    if (!library) throw new SketchError(line, `the simulator doesn't know “${text.split(/\s/)[0]}”.`);
  };
  out.push(...read(code, 1, true));
  out.push({ kind: "end", text: "the end", line: code.split("\n").length });
  return out;
}

/** An expression as JavaScript. `cycles`: how long it takes. */
interface Value {
  js: string;
  type: Type;
  cycles: number;
  /** Something that can be assigned to: how to write it, having worked out where it is once. */
  place?: { first: string; js: string };
  list?: true;
  /** Known when it's written, for the size of a list. */
  known?: number;
}
interface Named {
  js: string;
  type: Type;
  constant?: boolean;
  /** How many a list holds; 0 for one passed to a function. */
  list?: number;
  known?: number;
}
interface Task {
  type: Type;
  takes: { type: Type; list: boolean; name: string }[];
  /** Written out, and not only announced. */
  made: boolean;
}

/** What a sketch can call: what it takes, what it gives back, cycles, and its JavaScript. `io` waits for the circuit to catch up first. */
const CALLS: Record<string, { takes: Type[]; gives: Type; cycles: number; js: (...a: string[]) => string; io?: true }> = {
  pinMode: { takes: ["byte", "byte"], gives: "void", cycles: 60, js: (p, m) => `B.pinMode(${p},${m})`, io: true },
  digitalWrite: { takes: ["byte", "byte"], gives: "void", cycles: 60, js: (p, v) => `B.write(${p},${v})`, io: true },
  digitalRead: { takes: ["byte"], gives: "int", cycles: 60, js: (p) => `B.high(${p})`, io: true },
  analogRead: { takes: ["byte"], gives: "int", cycles: 120, js: (p) => `B.analogRead(${p})`, io: true },
  analogWrite: { takes: ["byte", "int"], gives: "void", cycles: 100, js: (p, v) => `B.analogWrite(${p},${v})`, io: true },
  tone: { takes: ["byte", "uint"], gives: "void", cycles: 300, js: (p, f) => `B.tone(${p},${f})`, io: true },
  noTone: { takes: ["byte"], gives: "void", cycles: 60, js: (p) => `B.write(${p},0)`, io: true },
  shiftOut: { takes: ["byte", "byte", "byte", "byte"], gives: "void", cycles: 1700, js: (d, c, o, v) => `B.shiftOut(${d},${c},${o},${v})`, io: true },
  delay: { takes: ["ulong"], gives: "void", cycles: 0, js: (ms) => `B.wait(${ms}*16000)` },
  delayMicroseconds: { takes: ["uint"], gives: "void", cycles: 0, js: (us) => `B.wait(${us}*16)` },
  millis: { takes: [], gives: "ulong", cycles: 30, js: () => "B.millis()" },
  micros: { takes: [], gives: "ulong", cycles: 60, js: () => "B.micros()" },
  random: { takes: ["long", "long"], gives: "long", cycles: 1500, js: (a, b) => `B.random(${a},${b})` },
  randomSeed: { takes: ["ulong"], gives: "void", cycles: 40, js: (n) => `B.seed(${n})` },
  map: { takes: ["long", "long", "long", "long", "long"], gives: "long", cycles: 700, js: (x, a, b, c, d) => `B.map(${x},${a},${b},${c},${d})` },
  sin: { takes: ["float"], gives: "float", cycles: 1700, js: (x) => `Math.fround(Math.sin(${x}))` },
  cos: { takes: ["float"], gives: "float", cycles: 1700, js: (x) => `Math.fround(Math.cos(${x}))` },
  tan: { takes: ["float"], gives: "float", cycles: 2200, js: (x) => `Math.fround(Math.tan(${x}))` },
  exp: { takes: ["float"], gives: "float", cycles: 2800, js: (x) => `Math.fround(Math.exp(${x}))` },
  log: { takes: ["float"], gives: "float", cycles: 2800, js: (x) => `Math.fround(Math.log(${x}))` },
  sqrt: { takes: ["float"], gives: "float", cycles: 500, js: (x) => `Math.fround(Math.sqrt(${x}))` },
  pow: { takes: ["float", "float"], gives: "float", cycles: 5000, js: (x, y) => `Math.fround(Math.pow(${x},${y}))` },
  interrupts: { takes: [], gives: "void", cycles: 1, js: () => "0" },
  noInterrupts: { takes: [], gives: "void", cycles: 1, js: () => "0" },
};
/** The same, on something with a dot. */
const METHODS: typeof CALLS = {
  "Serial.begin": { takes: ["long"], gives: "void", cycles: 100, js: () => "0" },
  "SPI.begin": { takes: [], gives: "void", cycles: 100, js: () => "B.spi()", io: true },
  "SPI.transfer": { takes: ["byte"], gives: "byte", cycles: 80, js: (v) => `B.transfer(${v})`, io: true },
};
const CONSTANTS: Record<string, [Type, number]> = {
  HIGH: ["int", 1], LOW: ["int", 0], INPUT: ["int", 0], OUTPUT: ["int", 1], INPUT_PULLUP: ["int", 2], LSBFIRST: ["int", 0], MSBFIRST: ["int", 1],
  LED_BUILTIN: ["int", 13], true: ["bool", 1], false: ["bool", 0], PI: ["float", Math.fround(Math.PI)], TWO_PI: ["float", Math.fround(2 * Math.PI)], HALF_PI: ["float", Math.fround(Math.PI / 2)],
  ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`A${i}`, ["int", 14 + i]])),
};
/** The chip's own settings that sketches change for audio: how fast PWM and analogRead go. */
export const REGISTERS = ["TCCR0B", "TCCR1B", "TCCR2B", "ADCSRA"];
/** Things people will try, with why not. */
const REFUSED: Record<string, string> = {
  attachInterrupt: "Interrupts aren't simulated. Do the work in loop() instead.", ISR: "Interrupts aren't simulated. Do the work in loop() instead.",
  String: "Text isn't simulated.", struct: "The simulator doesn't know struct.", class: "The simulator doesn't know classes.", analogReference: "Changing the reference isn't simulated: analogRead always measures against 5 V.",
  pulseIn: "pulseIn isn't simulated.", PROGMEM: "PROGMEM isn't simulated. Lists live in the 2 KB of memory here.", goto: "The simulator doesn't know goto.",
};
const WORDS = ["if", "else", "for", "while", "do", "return", "break", "continue", "switch", "case", "default", "const", "static", "volatile", "unsigned", "signed", "sizeof", ...Object.keys(TYPES)];

const LEVELS = [["||"], ["&&"], ["|"], ["^"], ["&"], ["==", "!="], ["<", ">", "<=", ">="], ["<<", ">>"], ["+", "-"], ["*", "/", "%"]];
const ASSIGNS = ["=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="];

export interface Program {
  /** Makes one run of it, from switching on. It hands back whenever it gets ahead of the circuit. */
  start: (nano: Nano) => Iterator<void>;
  /** Memory it fills, bytes. */
  bytes: number;
}

/** Throws a `SketchError` if there's something wrong with it, or something the simulator can't do. */
export function compile(code: string): Program {
  const tokens = tokensOf(code);
  let at = 0;
  let bytes = OWN;
  let count = 0;
  let depth = 0;
  /** What `static` variables and lists start as: made once, not at every call. */
  const kept: string[] = [];
  let spare: string[] = [];
  let returns: Type = "void";
  const scopes: Record<string, Named>[] = [{}];
  const tasks: Record<string, Task> = {};

  const now = () => tokens[at];
  const is = (text: string, ahead = 0) => tokens[at + ahead]?.text === text && tokens[at + ahead].kind !== "text";
  const fail = (text: string, line = now().line): never => {
    throw new SketchError(line, text);
  };
  const take = (text: string) => is(text) && !!++at;
  const need = (text: string) => {
    if (take(text)) return;
    // A missing semicolon belongs to the line it was left off.
    const line = text === ";" && at ? tokens[at - 1].line : now().line;
    fail(`expected “${text}” ${text === ";" ? "at the end" : `before “${now().text}”`}.`, line);
  };
  const own = (table: object, name: string) => Object.prototype.hasOwnProperty.call(table, name);
  const find = (name: string) => [...scopes].reverse().find((s) => own(s, name))?.[name];
  const temporary = () => {
    const name = `_${count++}`;
    spare.push(name);
    return name;
  };
  const as = (type: Type, v: Value): string => {
    if (v.list) fail("a whole list can't be used as a number. Pick one with [ ].");
    if (v.type === "void") fail("that doesn't give a value back.");
    if (v.type === "text") fail("text can't be used as a number.");
    return v.type === type ? v.js : fit(type, v.js);
  };
  /** Hands back to the circuit once the sketch is ahead of it. */
  const CATCH_UP = "B.t>B.now&&(yield)";

  const startsType = () => now().kind === "name" && (["const", "static", "volatile", "unsigned", "signed"].includes(now().text) || (own(TYPES, now().text) && !is("(", 1)));
  const readType = () => {
    let [constant, held, unsigned, signed] = [false, false, false, false];
    let type: Type | undefined;
    for (; now().kind === "name"; at++) {
      const { text } = now();
      if (text === "const") constant = true;
      else if (text === "static") held = true;
      else if (text === "unsigned") unsigned = true;
      else if (text === "signed") signed = true;
      else if (text === "volatile") continue;
      else if (own(TYPES, text) && (type === undefined || type === "long" || (type === "int" && TYPES[text] === "int"))) type = type === "long" ? "long" : TYPES[text];
      else break;
    }
    if (is("*") || is("&")) fail("the simulator doesn't know pointers. Use a list and an index.");
    if (!type && !unsigned && !signed) fail(REFUSED[now().text] ?? `“${now().text}” isn't a type the simulator knows.`);
    const plain = type ?? "int";
    return { type: unsigned ? UNSIGNED[plain] ?? plain : plain, constant, held };
  };
  const newName = () => {
    const { kind, text } = now();
    if (kind !== "name" || WORDS.includes(text)) fail(`expected a name before “${text}”.`);
    if (own(scopes[scopes.length - 1], text)) fail(`there's already something called ${text}.`);
    at++;
    return text;
  };

  const binary = (op: string, a: Value, b: Value): Value => {
    const cycles = a.cycles + b.cycles;
    if (op === "&&" || op === "||") return { js: `(${as("bool", a)}${op}${as("bool", b)}?1:0)`, type: "bool", cycles: cycles + 4 };
    if (op === "<<" || op === ">>") {
      const type = joint(a.type, "int");
      if (type === "float" || b.type === "float") fail(`${op} only works on whole numbers.`);
      const js = `(${as(type, a)}${op === ">>" && type === "ulong" ? ">>>" : op}${as("int", b)})`;
      return { js: fit(type, js), type, cycles: cycles + 12, ...(a.known !== undefined && b.known !== undefined && { known: op === "<<" ? a.known << b.known : a.known >> b.known }) };
    }
    const type = joint(a.type, b.type);
    const [x, y] = [as(type, a), as(type, b)];
    const both = a.known !== undefined && b.known !== undefined;
    if (["==", "!=", "<", ">", "<=", ">="].includes(op)) return { js: `(${x}${op}${y}?1:0)`, type: "bool", cycles: cycles + COST(type, op) };
    if (["&", "|", "^", "%"].includes(op) && type === "float") fail(`${op} only works on whole numbers.`);
    const cost = cycles + COST(type, op);
    // JavaScript would lose the end of a product this long.
    if (op === "*" && (type === "long" || type === "ulong")) return { js: fit(type, `Math.imul(${x},${y})`), type, cycles: cost, ...(both && { known: a.known! * b.known! }) };
    const known = both && ["+", "-", "*", "/"].includes(op) ? { "+": a.known! + b.known!, "-": a.known! - b.known!, "*": a.known! * b.known!, "/": type === "float" ? a.known! / b.known! : Math.trunc(a.known! / b.known!) }[op] : undefined;
    return { js: fit(type, op === "/" && type !== "float" ? `Math.trunc(${x}/${y})` : `(${x}${op}${y})`), type, cycles: cost, known };
  };

  const store = (target: Value, op: string, value: Value): Value => {
    const { first, js } = target.place!;
    const next = op === "=" ? value : binary(op.slice(0, -1), { js, type: target.type, cycles: target.cycles }, value);
    return { js: `(${first}${js}=${as(target.type, next)})`, type: target.type, cycles: next.cycles + target.cycles + 2 * BYTES[target.type] };
  };
  const assignable = (v: Value, op: string) => {
    if (!v.place) fail(`${op} needs a variable that can change on its left.`);
    return v;
  };

  const call = (name: string, line: number): Value => {
    need("(");
    const given: Value[] = [];
    while (!is(")")) {
      given.push(assignment());
      if (!take(",")) break;
    }
    need(")");
    const cycles = given.reduce((sum, v) => sum + v.cycles, 0);
    const expects = (takes: number) => given.length !== takes && fail(`${name}() takes ${takes || "no"} value${takes === 1 ? "" : "s"}, not ${given.length}.`, line);
    if (own(tasks, name)) {
      const { takes, type, made } = tasks[name];
      if (!made) fail(`${name}() is announced but never written.`, line);
      expects(takes.length);
      if (!depth) fail("a variable can't start with a call to one of your own functions. Set it in setup().", line);
      const js = given.map((v, i) => (takes[i].list ? (v.list && v.type === takes[i].type ? v.js : fail(`${name}() needs a list of the same type there.`, line)) : as(takes[i].type, v)));
      return { js: `(yield* $${name}(${js.join(",")}))`, type, cycles: cycles + 20 };
    }
    if (["min", "max", "constrain", "abs", "sq", "round"].includes(name)) {
      expects(name === "constrain" ? 3 : name === "min" || name === "max" ? 2 : 1);
      const type = given.map((v) => v.type).reduce(joint, "int");
      const js = given.map((v) => as(type, v));
      if (name === "sq") return { js: `B.sq(${js[0]},"${type}")`, type, cycles: cycles + COST(type, "*") };
      if (name === "round") return { js: fit("long", `Math.round(${js[0]})`), type: "long", cycles: cycles + 250 };
      return { js: name === "constrain" ? `Math.min(Math.max(${js[0]},${js[1]}),${js[2]})` : fit(type, `Math.${name}(${js.join(",")})`), type, cycles: cycles + COST(type, "<") * (name === "constrain" ? 2 : 1) };
    }
    const known = own(CALLS, name) ? CALLS[name] : own(METHODS, name) ? METHODS[name] : undefined;
    if (/^Serial\.(print|println)$/.test(name)) return { js: `(${given.filter((v) => v.type !== "text").map((v) => v.js).join(",") || 0})`, type: "void", cycles: cycles + 1000 };
    if (!known) return fail(REFUSED[name] ?? `there's no function called ${name}, or the simulator doesn't have it.`, line);
    // random(most) starts from nothing.
    if (name === "random" && given.length === 1) given.unshift({ js: "0", type: "long", cycles: 0 });
    expects(known.takes.length);
    const values = given.map((v, i) => as(known.takes[i], v));
    if (!known.io) return { js: known.js(...values), type: known.gives, cycles: cycles + known.cycles };
    if (!depth) fail(`${name}() can't be used before setup().`, line);
    // What it's given is worked out first, as that can take time of its own: analogWrite(9, analogRead(A0)).
    const ready = values.map((v) => (/^[\w$]+$/.test(v) ? { first: "", js: v } : ((spot) => ({ first: `${spot}=${v},`, js: spot }))(temporary())));
    return { js: `(${ready.map((v) => v.first).join("")}${CATCH_UP},${known.js(...ready.map((v) => v.js))})`, type: known.gives, cycles: cycles + known.cycles };
  };

  const primary = (): Value => {
    const token = now();
    at++;
    if (token.kind === "number") {
      const [, digits, suffix] = /^(0[xX][0-9a-fA-F]+|0[bB][01]+|[\d.]+(?:[eE][+-]?\d+)?)([uUlLfF]*)$/.exec(token.text) ?? fail(`“${token.text}” isn't a number.`);
      const value = Number(digits);
      const whole = /^0[xXbB]/.test(digits) || !/[.eEfF]/.test(token.text);
      const long = /l/i.test(suffix);
      const unsigned = /u/i.test(suffix);
      const type: Type = !whole ? "float" : unsigned ? (long || value > 65535 ? "ulong" : "uint") : long || value > 32767 ? (value > 2147483647 ? "ulong" : "long") : "int";
      return { js: type === "float" ? String(Math.fround(value)) : String(value), type, cycles: 1, known: value };
    }
    if (token.kind === "text") return { js: "0", type: "text", cycles: 0 };
    if (token.text === "(") {
      if (startsType() || own(TYPES, now().text)) {
        const { type } = readType();
        need(")");
        const v = unary();
        return { js: as(type, v), type, cycles: v.cycles + (v.type === type ? 0 : type === "float" || v.type === "float" ? 80 : 2) };
      }
      const v = expression();
      need(")");
      return { ...v, js: `(${v.js})` };
    }
    if (token.kind !== "name") return fail(`“${token.text}” doesn't belong here.`, token.line);
    const { text } = token;
    if (text === "sizeof") {
      need("(");
      let size: number;
      if (startsType() || own(TYPES, now().text)) size = BYTES[readType().type];
      else {
        const named = find(now().text) ?? fail(`there's nothing called ${now().text}.`);
        at++;
        size = BYTES[named.type] * (named.list !== undefined && !take("[") ? named.list : 1);
        if (tokens[at - 1].text === "[") {
          expression();
          need("]");
        }
      }
      need(")");
      return { js: String(size), type: "uint", cycles: 1, known: size };
    }
    if (own(TYPES, text) && is("(")) {
      need("(");
      const v = expression();
      need(")");
      return { js: as(TYPES[text], v), type: TYPES[text], cycles: v.cycles + 2 };
    }
    if ((text === "Serial" || text === "SPI") && take(".")) {
      const { text: method, line } = now();
      at++;
      return call(`${text}.${method}`, line);
    }
    const named = find(text);
    if (named) {
      if (named.list === undefined) return { js: named.js, type: named.type, cycles: BYTES[named.type], known: named.known, ...(!named.constant && { place: { first: "", js: named.js } }) };
      if (!take("[")) return { js: named.js, type: named.type, cycles: 2, list: true };
      const index = expression();
      need("]");
      const spot = temporary();
      const first = `${spot}=B.at(${as("long", index)},${named.js},${token.line}),`;
      const js = `${named.js}[${spot}]`;
      return { js: `(${first}${js})`, type: named.type, cycles: index.cycles + 4 + 2 * BYTES[named.type], ...(!named.constant && { place: { first, js } }) };
    }
    if (is("(")) return call(text, token.line);
    if (own(CONSTANTS, text)) return { js: String(CONSTANTS[text][1]), type: CONSTANTS[text][0], cycles: 1, known: CONSTANTS[text][1] };
    if (REGISTERS.includes(text)) return { js: `B.${text}`, type: "byte", cycles: 2, place: { first: "", js: `B.${text}` } };
    return fail(REFUSED[text] ?? (/^(TCCR|OCR|ICR|TIMSK|TIFR|TCNT|ADMUX|ADC|PORT|DDR|PIN)/.test(text) ? `the simulator doesn't have the chip's ${text} setting, only ${REGISTERS.join(", ")}.` : `there's nothing called ${text}. Is it spelt the same as where it was made, capitals and all?`), token.line);
  };

  const step = (v: Value, by: string): Value => store(assignable(v, by), by === "++" ? "+=" : "-=", { js: "1", type: "int", cycles: 0 });
  const unary = (): Value => {
    for (const op of ["-", "+", "!", "~", "++", "--"]) {
      if (!take(op)) continue;
      const v = unary();
      if (op === "++" || op === "--") return step(v, op);
      if (op === "!") return { js: `(${as("bool", v)}?0:1)`, type: "bool", cycles: v.cycles + 2 };
      const type = joint(v.type, "int");
      if (op === "~" && type === "float") fail("~ only works on whole numbers.");
      return { js: op === "+" ? as(type, v) : fit(type, `(${op}${as(type, v)})`.replace("--", "- -")), type, cycles: v.cycles + 2, ...(op === "-" && v.known !== undefined && { known: -v.known }) };
    }
    if (is("*") || is("&")) fail("the simulator doesn't know pointers. Use a list and an index.");
    let v = primary();
    while (is("++") || is("--")) {
      const op = now().text;
      at++;
      const after = step(v, op);
      // Put back, to give what it was before.
      v = { js: fit(v.type, `(${after.js}${op === "++" ? "-" : "- -"}1)`), type: v.type, cycles: after.cycles };
    }
    return v;
  };
  const levelled = (level: number): Value => {
    if (level === LEVELS.length) return unary();
    let v = levelled(level + 1);
    while (now().kind === "op" && LEVELS[level].includes(now().text)) {
      const op = now().text;
      at++;
      v = binary(op, v, levelled(level + 1));
    }
    return v;
  };
  const assignment = (): Value => {
    const v = levelled(0);
    if (take("?")) {
      const yes = assignment();
      need(":");
      const no = assignment();
      const type = yes.type === no.type ? yes.type : joint(yes.type, no.type);
      return { js: `(${as("bool", v)}?${as(type, yes)}:${as(type, no)})`, type, cycles: v.cycles + Math.max(yes.cycles, no.cycles) + 4 };
    }
    if (now().kind !== "op" || !ASSIGNS.includes(now().text)) return v;
    const op = now().text;
    at++;
    return store(assignable(v, op), op, assignment());
  };
  const expression = (): Value => {
    let v = assignment();
    while (take(",")) {
      const next = assignment();
      v = { ...next, js: `(${v.js},${next.js})`, cycles: v.cycles + next.cycles, place: undefined, known: undefined };
    }
    return v;
  };

  /** `int a = 1, b[10];`, having read none of it. */
  const declaration = (): string => {
    const { type, constant, held } = readType();
    if (type === "void") fail("a variable can't be void.");
    let js = "";
    do {
      const { line } = now();
      const name = newName();
      const variable: Named = { js: `$${name}${held && depth ? `_${count++}` : ""}`, type, constant };
      const lasts = held && depth > 0;
      let start: string;
      let cycles = 0;
      if (take("[")) {
        const size = is("]") ? undefined : expression();
        need("]");
        if (is("[")) fail("the simulator only knows lists with one index.");
        const items: Value[] = [];
        if (take("=")) {
          need("{");
          while (!is("}")) {
            items.push(assignment());
            if (!take(",")) break;
          }
          need("}");
        }
        if (size && size.known === undefined) fail("a list's size has to be a plain number, or a const or #define that is one.", line);
        const length = size?.known ?? items.length;
        if (!(length > 0) || items.length > length) fail(`that isn't a size this list can be.`, line);
        variable.list = length;
        bytes += length * BYTES[type];
        // Worth stopping for before the browser tries to make room for it.
        if (bytes > MEMORY) tooBig(line);
        start = `new ${ARRAYS[type]}(${length})`;
        if (items.length) start = `B.list(${start},[${items.map((v) => as(type, v)).join(",")}])`;
      } else {
        const value = take("=") ? assignment() : undefined;
        cycles = value?.cycles ?? 0;
        if (constant && !value) fail(`${name} is const, so it needs a value.`, line);
        if (constant) variable.known = value!.known;
        start = value ? as(type, value) : "0";
        if (!depth || lasts) bytes += constant ? 0 : BYTES[type];
      }
      scopes[scopes.length - 1][name] = variable;
      if (lasts) kept.push(`let ${variable.js}=${start};`);
      else js += `let ${variable.js}=${start};${cycles ? `B.t+=${cycles};` : ""}`;
    } while (take(","));
    need(";");
    return js;
  };
  const tooBig = (line: number): never => fail(`this needs ${bytes} bytes of memory, and the Nano only has ${MEMORY}. Make a list shorter, or use byte instead of int.`, line);

  const within = (work: () => string) => {
    scopes.push({});
    const js = work();
    scopes.pop();
    return js;
  };
  const block = (): string => {
    const { line } = now();
    need("{");
    return within(() => {
      let js = "";
      while (!is("}")) {
        if (now().kind === "end") fail("this { is never closed by a }.", line);
        js += statement();
      }
      at++;
      return `{${js}}`;
    });
  };
  /** Every time round costs something, so a loop can't hold the circuit up for ever. */
  const round = (cycles: number) => `B.t+=${cycles + 4};${CATCH_UP};`;
  const statement = (): string => {
    if (is("{")) return block();
    if (take(";")) return ";";
    if (startsType()) return declaration();
    const { line } = now();
    if (take("if")) {
      need("(");
      const test = expression();
      need(")");
      const yes = within(statement);
      const no = take("else") ? `else{${within(statement)}}` : "";
      return `B.t+=${test.cycles + 2};if(${as("bool", test)}){${yes}}${no}`;
    }
    if (take("while")) {
      need("(");
      const test = expression();
      need(")");
      return `while(${as("bool", test)}){${round(test.cycles)}${within(statement)}}`;
    }
    if (take("do")) {
      const body = within(statement);
      need("while");
      need("(");
      const test = expression();
      need(")");
      need(";");
      return `do{${round(test.cycles)}${body}}while(${as("bool", test)});`;
    }
    if (take("for")) {
      need("(");
      return within(() => {
        const first = is(";") ? (at++, "") : startsType() ? declaration() : `${expression().js};`;
        if (first && tokens[at - 1].text !== ";") need(";");
        const test = is(";") ? undefined : expression();
        need(";");
        const next = is(")") ? undefined : expression();
        need(")");
        return `{${first}for(;${test ? as("bool", test) : ""};${next?.js ?? ""}){${round((test?.cycles ?? 0) + (next?.cycles ?? 0))}${within(statement)}}}`;
      });
    }
    if (take("switch")) {
      need("(");
      const value = expression();
      need(")");
      need("{");
      return within(() => {
        let js = "";
        while (!take("}")) {
          if (now().kind === "end") fail("this switch is never closed by a }.", line);
          if (take("case")) {
            js += `case ${as("long", levelled(0))}:`;
            need(":");
          } else if (take("default")) {
            js += "default:";
            need(":");
          } else js += statement();
        }
        return `B.t+=${value.cycles + 4};switch(${as("long", value)}){${js}}`;
      });
    }
    if (take("break") || take("continue")) {
      const { text } = tokens[at - 1];
      need(";");
      return `${text};`;
    }
    if (take("return")) {
      const value = is(";") ? undefined : expression();
      need(";");
      if (value && returns === "void") fail("this function is void, so it can't return a value.", line);
      if (!value && returns !== "void") fail("this function has to return a value.", line);
      return `B.t+=${value?.cycles ?? 0};return ${value ? as(returns, value) : ""};`;
    }
    const v = expression();
    need(";");
    return `B.t+=${v.cycles};${v.js};`;
  };

  /** Whether a function starts here, and not a variable. */
  const startsTask = () => {
    let i = at;
    while (tokens[i].kind === "name") i++;
    return i - at > 1 && tokens[i].text === "(";
  };
  const heading = (): { name: string; line: number } & Omit<Task, "made"> => {
    const { type } = readType();
    const { text: name, line } = now();
    at++;
    need("(");
    const takes: Task["takes"] = [];
    if (!(is("void") && is(")", 1) && ++at))
      while (!is(")")) {
        const kind = readType().type;
        const called = now().text;
        if (now().kind !== "name") fail(`expected a name before “${called}”.`);
        at++;
        const list = take("[");
        if (list) {
          if (!is("]")) at++;
          need("]");
        }
        takes.push({ type: kind, list, name: called });
        if (!take(",")) break;
      }
    need(")");
    return { name, line, type, takes };
  };

  // Every function's heading first, as one can call another further down.
  const open: number[] = [];
  while (now().kind !== "end") {
    if (!open.length && startsType() && startsTask()) {
      const { name, line, type, takes } = heading();
      if (is("{") && own(tasks, name) && tasks[name].made) fail(`there are two functions called ${name}.`, line);
      tasks[name] = { type, takes, made: is("{") || (own(tasks, name) && tasks[name].made) };
      continue;
    }
    if (is("{")) open.push(now().line);
    if (is("}")) open.pop();
    at++;
  }
  if (open.length) fail("this { is never closed by a }.", open[0]);
  at = 0;
  ["setup", "loop"].forEach((name) => !(own(tasks, name) && tasks[name].made) && fail(`a sketch needs a ${name}() function: void ${name}() { }`, 1));

  let js = "";
  while (now().kind !== "end") {
    if (take(";")) continue;
    if (!startsType()) fail(REFUSED[now().text] ?? (now().kind === "name" && is("(", 1) ? `${now().text}() has to be inside setup(), loop() or another function.` : `“${now().text}” doesn't belong outside a function.`));
    if (!startsTask()) {
      js += declaration();
      continue;
    }
    const { name, type, takes } = heading();
    if (take(";")) continue;
    const outer = spare;
    scopes.push(Object.fromEntries(takes.map((t) => [t.name, { js: `$${t.name}`, type: t.type, ...(t.list && { list: 0 }) }])));
    [depth, returns, spare] = [1, type, []];
    const body = block();
    scopes.pop();
    depth = 0;
    js += `function* $${name}(${takes.map((t) => `$${t.name}`).join(",")}){${spare.length ? `let ${spare.join(",")};` : ""}${body}}`;
    spare = outer;
  }
  if (bytes > MEMORY) tooBig(1);
  // Only what's written above gets in here: every name of the sketch's own starts with a $.
  // eslint-disable-next-line no-new-func
  const start = new Function("B", `"use strict";return (function*(){${spare.length ? `let ${spare.join(",")};` : ""}${js}${kept.join("")}yield* $setup();for(;;){yield* $loop();B.t+=8;${CATCH_UP};}})()`) as Program["start"];
  return { start, bytes };
}
