import { beatFor, coloursOf, edgesOf, joinAt, lettersOf, momentsOf, moveEdge, playingAt, renameSection, speakersOf, withEdits, withoutEdits } from "./sections";

const take = (startMs: number, letters: string) => ({
  startMs,
  endMs: startMs + 100 + letters.length * 1000,
  bpm: null,
  key: null,
  beats: [],
  wave: [],
  sections: letters.split("").map((letter, i) => ({ letter, startMs: startMs + 100 + i * 1000, endMs: startMs + 1100 + i * 1000, bars: 8 })),
});

test("only material heard again is coloured, and the same in every take", () => {
  const colours = coloursOf([take(0, "ABC"), take(9000, "DAC")]);
  expect(Array.from(colours.keys())).toEqual(["A", "C"]);
  expect(new Set(colours.values()).size).toBe(2);
});

test("finds the take and section playing, or that it's between them", () => {
  const takes = [take(0, "AB"), take(9000, "A")];
  expect(playingAt(takes, 50)).toEqual({ take: 0, section: -1 });
  expect(playingAt(takes, 1100)).toEqual({ take: 0, section: 1 });
  expect(playingAt(takes, 5000)).toEqual({ take: -1, section: -1 });
  expect(playingAt(takes, 9100)).toEqual({ take: 1, section: 0 });
});

test("puts what was said in order with what was played", () => {
  const line = (startMs: number, text: string, confidence = 0.9) => ({ startMs, endMs: startMs + 500, text, confidence, voice: 0 });
  const moments = momentsOf([line(0, "Ready?"), line(6000, "Try this", 0.4)], [take(1000, "AB"), take(9000, "A")], [{ startMs: 7000, endMs: 8500 }]);
  expect(moments.map((m) => (m.kind === "line" ? m.text : m.kind === "take" ? m.number : m.kind))).toEqual(["Ready?", 1, "Try this", "idea", 2]);
  expect(moments.map((m) => m.kind === "line" && m.unsure)).toEqual([false, false, true, false, false]);
});

test("two voices with one name are one person", () => {
  const [a, b, c] = speakersOf([{ name: "Sam" }, { name: null }, { name: "Sam" }]);
  expect(a).toEqual(c);
  expect(b.name).toBe("Voice 2");
  expect(b.colour).not.toBe(a.colour);
});

test("an edge moves to the nearest beat, and both sections with it", () => {
  /** Eight bars of 500 ms beats each. */
  const long = (startMs: number, letters: string) => ({
    ...take(startMs, letters),
    beats: Array.from({ length: letters.length * 32 + 1 }, (_, i) => startMs + i * 500),
    sections: letters.split("").map((letter, i) => ({ letter, startMs: startMs + i * 16_000, endMs: startMs + (i + 1) * 16_000, bars: 8 })),
  });
  const heard = [long(0, "ABC"), long(90_000, "A")];
  const toMs = beatFor(heard[0], 1, 24_140);
  expect(toMs).toBe(24_000);
  const [moved, other] = withEdits(heard, moveEdge(heard[0], [], 1, toMs));
  expect(edgesOf(moved)).toEqual([0, 24_000, 32_000, 48_000]);
  expect(moved.sections.map((s) => s.bars)).toEqual([12, 4, 8]);
  expect(other).toEqual(heard[1]);
  // Never past the next one, however far it's dragged.
  expect([beatFor(moved, 1, 99_999), beatFor(moved, 1, 0), beatFor(moved, 1, 24_000, 1)]).toEqual([31_500, 500, 24_500]);
});

test("a fill isn't coloured, and moving one end of it leaves the other", () => {
  const gap = (startMs: number) => {
    const edges = [0, 16_000, 17_200, 33_200].map((ms) => startMs + ms);
    return { ...take(startMs, "A"), beats: edges, sections: ["A", "Fill", "B"].map((letter, i) => ({ letter, startMs: edges[i], endMs: edges[i + 1], bars: 8 })) };
  };
  expect(Array.from(coloursOf([gap(0), gap(50_000)]).keys())).toEqual(["A", "B"]);
  const moves = moveEdge(gap(0), [], 2, 17_500);
  expect(edgesOf(withEdits([gap(0)], moves)[0])).toEqual([0, 16_000, 17_500, 33_200]);
  expect(moveEdge(gap(0), moves, 1, 15_700)).toHaveLength(2);
});

test("a moved edge can be put back, and is still moved after another analysis", () => {
  const at = (edges: number[]) => ({ ...take(0, "AB"), beats: [0, 5000, 10_000, 15_000, 20_000], sections: [0, 1].map((i) => ({ letter: "AB"[i], startMs: edges[i], endMs: edges[i + 1], bars: 8 })) });
  const first = at([0, 10_000, 20_000]);
  const moves = moveEdge(first, [], 1, 15_000);
  expect(edgesOf(withEdits([at([0, 10_400, 20_000])], moves)[0])).toEqual([0, 15_000, 20_000]);
  expect(edgesOf(withEdits([at([0, 10_400, 14_000])], moves)[0])).toEqual([0, 10_400, 14_000]);
  expect(moveEdge(first, moves, 1, 10_000)).toEqual([]);
  expect(withoutEdits(first, [...moves, { fromMs: 90_000, toMs: 91_000 }])).toEqual([{ fromMs: 90_000, toMs: 91_000 }]);
});

test("joining keeps the part heard more, and it can be renamed, moved and put back", () => {
  const long = (startMs: number, letters: string[]) => ({
    ...take(startMs, "A"),
    beats: Array.from({ length: letters.length * 32 + 1 }, (_, i) => startMs + i * 500),
    sections: letters.map((letter, i) => ({ letter, startMs: startMs + i * 16_000, endMs: startMs + (i + 1) * 16_000, bars: 8 })),
  });
  const heard = [long(0, ["A", "C", "Fill"]), long(90_000, ["A", "F", "C", "D"])];
  const shown = (edits: Parameters<typeof withEdits>[1], n = 1) => withEdits(heard, edits)[n].sections.map((s) => `${s.letter}${s.bars}`).join(" ");
  const joined = joinAt(heard, [], 1, 2);
  expect(shown(joined)).toBe("A8 C16 D8");
  // The edges after it are still the right ones.
  const moved = moveEdge(heard[1], joined, 2, 90_000 + 50_000);
  expect(shown(moved)).toBe("A8 C17 D7");
  expect(shown(joinAt(heard, moved, 1, 2))).toBe("A8 C24");
  expect(shown(joinAt(heard, [], 0, 2), 0)).toBe("A8 C16");
  expect(lettersOf(withEdits(heard, joined))).toEqual({ used: ["A", "C", "D"], next: "B" });
  const renamed = renameSection(heard[1], joined, 1, "B");
  expect(shown(renamed)).toBe("A8 B16 D8");
  expect(shown(renameSection(heard[1], renamed, 1, "F"))).toBe("A8 F16 D8");
  expect(withoutEdits(heard[1], moved)).toEqual([]);
});
