import { withParts } from "./lesson";
import { LESSONS } from "./lessons";
import { mark } from "./mark";
import { buildNetlist } from "./netlist";
import { writeStudy } from "./study";

const START = { hints: 0, picked: null, marks: null, solved: false };

it.each(LESSONS.map((l) => [l.id, l] as const))("%s: the assistant isn't sent the answer until it's earned", (_, lesson) => {
  const secrets = [lesson.why, lesson.hear, ...(lesson.options ?? []).map((o) => o.because)];
  const { text, answered } = writeStudy(lesson, START);
  expect(answered).toBe(false);
  secrets.concat(lesson.hints ?? []).forEach((s) => expect(text).not.toContain(s));
  expect(text).not.toMatch(/answer that works|right choice|undefined|NaN/);

  const passed = writeStudy(lesson, { ...START, solved: true });
  expect(passed.answered).toBe(true);
  expect(passed.text).toContain(lesson.why);
  expect(passed.text.length).toBeLessThan(10000);
});

it.each(LESSONS.filter((l) => l.options).map((l) => [l.id, l] as const))("%s: a wrong pick doesn't earn the answer, or say which is right", (_, lesson) => {
  const options = lesson.options!;
  const picked = options.findIndex((o) => !o.right);
  const { text, answered } = writeStudy(lesson, { ...START, picked });
  expect(answered).toBe(false);
  expect(text).toContain(options[picked].because);
  expect(text).not.toContain(options.find((o) => o.right)!.because);
});

it.each(LESSONS.filter((l) => l.hints).map((l) => [l.id, l] as const))("%s: only the last hint opens up the answer", (_, lesson) => {
  const hints = lesson.hints!.length;
  const almost = writeStudy(lesson, { ...START, hints: hints - 1 });
  expect(almost.answered).toBe(false);
  expect(almost.text).not.toContain(lesson.hints![hints - 1]);
  expect(writeStudy(lesson, { ...START, hints }).answered).toBe(true);
});

it("says how the board is doing, and which part's value is theirs to find", () => {
  const lesson = LESSONS.find((l) => l.id === "fizz")!;
  const marks = mark(buildNetlist({ name: "", parts: withParts(lesson) }), lesson.goals);
  const { text } = writeStudy(lesson, { ...START, hints: 1, marks });
  expect(text).toMatch(/5 kHz at least 9 dB below 400 Hz\. Now .* dB: not met/);
  expect(text).toMatch(/C5 .*theirs to work out/);
  expect(text).not.toContain("47 nF");
});
