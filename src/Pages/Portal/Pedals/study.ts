// What the assistant is told about the lesson that's open. Until its answer has been earned the assistant isn't sent it,
// so it can't quote it, and it judges a different design by whether that works.

import { describeParts } from "./brief";
import { Lesson, kitOf, withParts } from "./lesson";
import { Goal, met, reading } from "./mark";
import { buildNetlist } from "./netlist";
import { KINDS, formatValue, specOf } from "./parts";
import { SUMS, missing } from "./sums";

export interface Study {
  text: string;
  /** Whether the answer may be given: they've passed, or used every hint. */
  answered: boolean;
  /** Whether there are hints to use. Quick questions have none. */
  hinted: boolean;
}

/** How far through a lesson someone is: hints seen, option picked, and what the board measures against the goals. */
interface Progress {
  hints: number;
  picked: number | null;
  marks?: (number | null)[] | null;
  solved: boolean;
}

export function writeStudy(lesson: Lesson, { hints, picked, marks, solved }: Progress): Study {
  const { options, answer, find = {} } = lesson;
  const all = lesson.hints ?? [];
  const answered = solved || (!options && hints >= all.length);
  const goal = (g: Goal, i: number) => `- ${g.text}${marks ? `. Now ${reading(g, marks[i])}: ${met(g, marks[i]) ? "met" : "not met"}` : ""}`;
  const whole = (letter: string) => describeParts(buildNetlist({ name: "", parts: withParts(lesson, answer) }), letter).join("\n");
  const choice = picked === null ? null : options![picked];
  const right = options?.find((o) => o.right);
  const text = [
    `Lesson open: ${lesson.title}`,
    `Task: ${lesson.task}`,
    // The page keeps a question's goals back until something is picked, as they can give it away.
    ...(!options || choice ? ["What the board has to do:", ...lesson.goals.map(goal)] : []),
    ...(options ? ["Quick question, with no hints to use. The choices:", ...options.map((o) => `- ${o.text}`)] : []),
    choice && `They picked "${choice.text}", which is ${choice.right ? "right" : "wrong"}. The page said: ${choice.because}`,
    lesson.drawn && `The page shows them this circuit's schematic, and the lesson is reading it and building it on the breadboard. It is not a secret: explain its symbols, and what any line on it joins. Its nets are named apart from their board's (s1 here is not n1 there), so compare the two by the parts, and tell them which connections differ:\n${whole("s")}`,
    answer && `Parts dealt out to them, besides wires: ${kitOf(lesson).map((p) => `${p.id} ${KINDS[p.kind].label} ${specOf(p)}${p.id in find ? " (a wrong value on purpose: theirs to work out)" : ""}`).join(", ")}`,
    answer && `Hints seen, ${hints} of ${all.length}:${all.slice(0, hints).map((h) => `\n- ${h}`).join("") || " none"}`,
    "Calculators on the page:",
    ...lesson.sums.map((worked) => {
      const { title, vars, forms } = SUMS[worked.sum];
      const given = Object.entries(worked.with).map(([name, value]) => `${name} ${formatValue(value, vars[name].unit)}`).join(", ");
      return `- ${title}: ${missing(worked)} = ${forms[missing(worked)][0]}, with ${given}. ${worked.note}`;
    }),
    ...(answered
      ? [
          right && `The right choice: "${right.text}". ${right.because}`,
          answer && !lesson.drawn && `One answer that works, as a whole board. Its nets are named apart from their board's (a1 here is not n1 there), so match them by the parts:\n${whole("a")}`,
          `Why it works: ${lesson.why}`,
          `To try afterwards: ${lesson.hear}`,
        ]
      : []),
  ];
  return { answered, hinted: !options, text: text.filter(Boolean).join("\n") };
}
