import { RehearsalEdge, RehearsalLine, RehearsalTake } from "../../../Api/portal";
import { ACCENT_COLOURS } from "../../../Components/BeforeAfterPlayer/styles";

/** A colour for each letter heard more than once, in order of first appearance. One-offs get none, so what repeats stands out, and nor do fills and rests. */
export const coloursOf = (takes: RehearsalTake[]): Map<string, string> => {
  const letters = takes.flatMap((t) => t.sections.map((s) => s.letter)).filter(isPart);
  const repeated = Array.from(new Set(letters)).filter((l) => letters.indexOf(l) !== letters.lastIndexOf(l));
  return new Map(repeated.map((l, i) => [l, ACCENT_COLOURS[i % ACCENT_COLOURS.length]]));
};

/** What's playing at a moment: the take, and the section of it. -1 for neither. */
export const playingAt = (takes: RehearsalTake[], ms: number) => {
  const within = (x: { startMs: number; endMs: number }) => x.startMs <= ms && ms < x.endMs;
  const take = takes.findIndex(within);
  return { take, section: take < 0 ? -1 : takes[take].sections.findIndex(within) };
};

type Span = { startMs: number; endMs: number };
export type Moment = Span & ({ kind: "take"; number: number } | { kind: "idea" } | { kind: "line"; text: string; unsure: boolean; voice: number | null });

/** The rehearsal in order: what was said, with the takes and ideas where they were played. */
export const momentsOf = (lines: RehearsalLine[], takes: Span[], ideas: Span[]): Moment[] =>
  [
    ...takes.map(({ startMs, endMs }, i) => ({ kind: "take" as const, number: i + 1, startMs, endMs })),
    ...ideas.map(({ startMs, endMs }) => ({ kind: "idea" as const, startMs, endMs })),
    ...lines.map(({ startMs, endMs, text, confidence, voice }) => ({ kind: "line" as const, startMs, endMs, text, unsure: confidence < 0.6, voice })),
  ].sort((a, b) => a.startMs - b.startMs);

export interface Speaker {
  name: string;
  colour: string;
}

/** What to call each voice. Two voices with one name are one person, so they look the same. */
export const speakersOf = (voices: { name: string | null }[]): Speaker[] => {
  const names = voices.map((v, i) => v.name ?? `Voice ${i + 1}`);
  return names.map((name) => ({ name, colour: ACCENT_COLOURS[names.indexOf(name) % ACCENT_COLOURS.length] }));
};

/** Where a take's sections meet, with the start of the first and the end of the last. */
export const edgesOf = (take: RehearsalTake): number[] => (take.sections.length ? [take.sections[0].startMs, ...take.sections.map((s) => s.endMs)] : []);

const nearest = (beats: number[], ms: number) => beats.reduce((best, b, i) => (Math.abs(b - ms) < Math.abs(beats[best] - ms) ? i : best), 0);

export const withEdgesAt = (take: RehearsalTake, edges: number[]): RehearsalTake => ({
  ...take,
  sections: take.sections.map((s, i) => {
    const [startMs, endMs] = [edges[i], edges[i + 1]];
    if (startMs === s.startMs && endMs === s.endMs) return s;
    return { ...s, startMs, endMs, bars: Math.max(1, Math.round((nearest(take.beats, endMs) - nearest(take.beats, startMs)) / 4)) };
  }),
});

/** Going again can put an edge a beat or two from where it was, and it's still the one that was moved. */
const SAME_EDGE_MS = 1500;
/** Which of a take's edges was moved; -1 for none. The nearest, since the ends of a fill can be closer together than that. */
const edgeOf = (edges: number[], m: RehearsalEdge) => {
  const off = edges.map((ms) => Math.abs(m.fromMs - ms));
  const least = Math.min(...off);
  return least <= SAME_EDGE_MS ? off.indexOf(least) : -1;
};

/** A take's edges once they've been edited, with each one's place in the take as the analysis left it. */
const keptOf = (take: RehearsalTake, edits: RehearsalEdge[]) => {
  const heard = edgesOf(take);
  return heard.flatMap((fromMs, index) => {
    const edit = edits.find((e) => edgeOf(heard, e) === index);
    const ms = edit ? edit.toMs : fromMs;
    return ms === null ? [] : [{ index, ms, letter: edit?.letter ?? take.sections[index]?.letter }];
  });
};

/** The takes as people have edited them. */
export const withEdits = (takes: RehearsalTake[], edits: RehearsalEdge[]): RehearsalTake[] =>
  takes.map((take) => {
    const kept = keptOf(take, edits);
    // A new analysis can leave old edits crossing each other.
    if (kept.some((e, i) => i > 0 && e.ms <= kept[i - 1].ms)) return take;
    const sections = kept.slice(0, -1).map(({ index, letter }) => ({ ...take.sections[index], letter }));
    return withEdgesAt({ ...take, sections }, kept.map((e) => e.ms));
  });

// shortcut: a letter is kept as it is, so if a better analysis letters a take differently it can name the wrong part. Keep a time it's the same as if that happens.
const edited = (take: RehearsalTake, edits: RehearsalEdge[], index: number, change: Partial<RehearsalEdge>): RehearsalEdge[] => {
  const heard = edgesOf(take);
  const mine = (e: RehearsalEdge) => edgeOf(heard, e) === index;
  const edit = { fromMs: heard[index], toMs: heard[index], ...edits.find(mine), ...change };
  if (edit.letter === take.sections[index]?.letter) delete edit.letter;
  return [...edits.filter((e) => !mine(e)), ...(edit.toMs === edit.fromMs && !edit.letter ? [] : [edit])];
};

/** For these, `take` is as the analysis left it, and `edge` and `section` count the ones on show. */
export const moveEdge = (take: RehearsalTake, edits: RehearsalEdge[], edge: number, toMs: number) => edited(take, edits, keptOf(take, edits)[edge].index, { toMs });
export const renameSection = (take: RehearsalTake, edits: RehearsalEdge[], section: number, letter: string) => edited(take, edits, keptOf(take, edits)[section].index, { letter });

const isPart = (letter: string) => letter.length === 1;

/** Joins the sections either side of an edge, and calls them whichever is heard more in the whole rehearsal, or is longer. Never a fill, if the other isn't. */
export const joinAt = (takes: RehearsalTake[], edits: RehearsalEdge[], number: number, edge: number): RehearsalEdge[] => {
  const shown = withEdits(takes, edits);
  const all = shown.flatMap((t) => t.sections);
  const [a, b] = shown[number].sections.slice(edge - 1, edge + 1);
  const count = (letter: string) => all.filter((s) => s.letter === letter).length;
  const more = Number(isPart(b.letter)) - Number(isPart(a.letter)) || count(b.letter) - count(a.letter) || b.endMs - b.startMs - (a.endMs - a.startMs);
  const take = takes[number];
  return edited(take, renameSection(take, edits, edge - 1, more > 0 ? b.letter : a.letter), keptOf(take, edits)[edge].index, { toMs: null, letter: undefined });
};

/** Every part there is, and a letter that isn't taken. */
export const lettersOf = (takes: RehearsalTake[]) => {
  const used = Array.from(new Set(takes.flatMap((t) => t.sections.map((s) => s.letter)))).filter(isPart).sort();
  return { used, next: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").find((l) => !used.includes(l)) ?? "?" };
};

/** Puts a take back to how the analysis left it. */
export const withoutEdits = (take: RehearsalTake, edits: RehearsalEdge[]) => edits.filter((e) => edgeOf(edgesOf(take), e) < 0);

/** "1 bar", "8 bars". */
export const barsOf = (n: number) => `${n} bar${n === 1 ? "" : "s"}`;

/** The beat nearest to where an edge was dragged, without passing the ones either side; `by` is how many beats further. */
export const beatFor = (take: RehearsalTake, edge: number, ms: number, by = 0): number => {
  const edges = edgesOf(take);
  const free = take.beats.filter((b) => b > (edges[edge - 1] ?? -1) && b < (edges[edge + 1] ?? Infinity));
  return free.length ? free[Math.min(free.length - 1, Math.max(0, nearest(free, ms) + by))] : edges[edge];
};
