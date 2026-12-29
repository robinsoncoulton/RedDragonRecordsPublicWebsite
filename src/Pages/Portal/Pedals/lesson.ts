// What a lesson is, and the pieces they are written with. The lessons themselves are in lessons.ts and modulation.ts.

import type { Goal } from "./mark";
import { parseHole } from "./netlist";
import { KINDS, Kind, LABELS, Part, isJack, specOf } from "./parts";
import type { SumName, Worked } from "./sums";

export interface Option {
  text: string;
  /** Parts to add to the lesson's circuit, or to swap for the ones with the same names. None if the question is what this one does. */
  put?: Part[];
  right?: true;
  /** Shown once it's picked. */
  because: string;
}
export interface Lesson {
  id: string;
  title: string;
  task: string;
  parts: Part[];
  /** What the answer must measure. */
  goals: Goal[];
  /** A quick question… */
  options?: Option[];
  /** …or a build: hints from a nudge to nearly the answer, and one that works, whose parts are dealt out to start with. */
  hints?: string[];
  answer?: Part[];
  /** A part whose value isn't given, and the wrong one it starts with. */
  find?: Record<string, number>;
  /** Shows the answer's schematic from the start: the job is to build it. */
  drawn?: true;
  /** Every other part and block is on offer too. */
  open?: true;
  /** The formulas it needs, with its own numbers in. */
  sums: Worked[];
  why: string;
  /** What to try on the bench afterwards. */
  hear: string;
}
export interface Level {
  name: string;
  lessons: Lesson[];
}

export const part = (id: string, kind: Kind, spec: number | string | null, at: string, extra: Partial<Part> = {}): Part => ({
  id,
  kind,
  ...(typeof spec === "number" ? { value: spec } : spec ? { model: spec } : {}),
  at: at.split(" "),
  ...extra,
});
/** `parts`: which ones each value stands for, like "R4 R5". Leave out values that aren't any part's. */
export const sum = (name: SumName, given: Worked["with"], note: string, parts: Record<string, string>): Worked => ({ sum: name, with: given, note, parts });
export const wire = (id: string, at: string) => part(id, "WIRE", null, at);

/** The pieces a build starts with: everything in its answer but the wires. They keep their names, so a piece is used up while a part of that name is on the board. An Arduino whose sketch is to be written has the one it starts with. */
export const kitOf = ({ parts, answer = [], find = {} }: Lesson): Part[] =>
  answer.filter((p) => p.kind !== "WIRE").map((p) => (p.kind === "ARD" ? parts.find((o) => o.id === p.id) ?? p : p.id in find ? { ...p, value: find[p.id] } : p));

/** The lesson's own circuit with a change made, whatever has been done to the board since. */
export const withParts = ({ parts }: Lesson, put: Part[] = []): Part[] => [...parts.filter((p) => !put.some((q) => q.id === p.id)), ...put];

const where = (hole: string) => {
  const { row, col } = parseHole(hole)!;
  return row.length === 2 ? `the ${row[0] === "t" ? "top" : "bottom"} ${row[1] === "-" ? "−" : "+"} rail` : `column ${col} (${row <= "e" ? "top" : "bottom"})`;
};
/** "10 nF capacitor: column 9 (top) to the top − rail". */
const placing = (p: Part, secret: boolean) =>
  `${[secret ? "" : specOf(p), (LABELS[p.kind] ?? KINDS[p.kind].label).replace(/\b[A-Z][a-z]/g, (start) => start.toLowerCase())].filter(Boolean).join(" ")}: ${KINDS[p.kind].shape === "leads" ? p.at.map(where).join(" to ") : p.at.length <= 4 ? `legs in ${p.at.join(", ")}, first to last` : `leg 1 in ${p.at[0]}`}`;
const places = (answer: Part[], find: Lesson["find"] = {}) => `Where they go. ${answer.map((p) => placing(p, p.id in find)).join("; ")}.`;

/** What's on the board before a circuit is built from its schematic (the battery, the jacks and the wires between rails), and the parts to build it with. */
export const toBuild = (board: Part[]) => {
  const isThere = (p: Part) => p.kind === "BAT" || isJack(p.kind) || (p.kind === "WIRE" && p.at.every((h) => /[+-]/.test(h)));
  return { given: board.filter(isThere), kit: board.filter((p) => !isThere(p) && p.kind !== "WIRE") };
};

/** A whole circuit to build from its schematic. */
export const fromDrawing = (id: string, title: string, board: Part[], rest: Pick<Lesson, "task" | "goals" | "sums" | "why" | "hear"> & { hints: string[] }): Lesson => {
  const { given } = toBuild(board);
  const answer = board.filter((p) => !given.includes(p));
  return { ...rest, id, title, drawn: true, parts: given, answer, hints: [...rest.hints, places(answer)] };
};

export type Round = Pick<Lesson, "task" | "goals" | "sums" | "why" | "hear" | "find" | "open"> & {
  /** The parts taken off the board, to be put back. */
  gaps: string[];
  /** Values that differ from the board's this time. */
  change?: Record<string, number>;
  hints: string[];
};
/** One working circuit as several lessons, each with more of it missing. The last hint says where everything goes. */
export const rounds = (id: string, title: string, board: Part[], list: Round[]): Lesson[] =>
  list.map(({ gaps, change = {}, hints, ...rest }, i) => {
    const parts = board.map((p) => (p.id in change ? { ...p, value: change[p.id] } : p));
    const answer = parts.filter((p) => gaps.includes(p.id));
    return {
      ...rest,
      id: `${id}-${i + 1}`,
      title: `${title}, ${i + 1} of ${list.length}`,
      parts: parts.filter((p) => !gaps.includes(p.id)),
      answer,
      hints: [...hints, places(answer, rest.find)],
    };
  });
