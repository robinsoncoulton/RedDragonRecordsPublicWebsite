import React from "react";
import styled from "styled-components";
import Page from "../../../Components/Page";
import Selector from "../../../Components/Selector";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { remember, rememberedThenFresh } from "../../../Api/remembered";
import { MultitrackSession, SavedPedal, pedals, sessions } from "../../../Api/portal";
import { FormStatus } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import { ActionButton, Meta } from "../IndexList";
import { Ask, SIDEBAR } from "./Ask";
import { BLOCKS, Block, addBlock } from "./blocks";
import { Board, PartIcon, Hover, SURFACES, Surface } from "./Board";
import { Guide } from "./Guide";
import { checkCircuit } from "./check";
import { Learn } from "./Learn";
import type { Study } from "./study";
import { isGiven, jointsMade, partsMade } from "./joints";
import { kitOf, toBuild, withParts } from "./lesson";
import Editor from "./Editor";
import { LESSONS } from "./lessons";
import { jobOf } from "./jobs";
import type { Layout } from "./layout";
import { Menu } from "./Menu";
import { PanZoom } from "./PanZoom";
import { EXAMPLES, Pedalboard } from "./Pedalboard";
import { planRig, knobsFrom, onlyTurned } from "./rig";
import { Chassis } from "./Chassis";
import { Checks, Inspector, Sections } from "./Inspector";
import { Sim } from "./engine";
import { Section, hueOf, sectionsOf } from "./sections";
import type { Tidied } from "./tidy.worker";
import { Monitor } from "./Monitor";
import { PartsList } from "./PartsList";
import { Readout, useReadings, useResting } from "./Readout";
import { Schematic, SymbolIcon } from "./Schematic";
import { describeSignal } from "./signal";
import { Dis, disOf, loadDi, loadFile } from "./guitar";
import { addedPart, buildSteps } from "./steps";
import { Groups, assigned, endsAt, partsIn, picksOf, sameWires, toggled } from "./group";
import { KEYS, Spec, keyOf, nextType, taperFor, typeValue } from "./hotkeys";
import { HEATS, HeatKind, glowOf, heatOf, legend } from "./heat";
import { buildNetlist, swapModel } from "./netlist";
import { Circuit, KINDS, Kind, MODELS, Part, nextId, shoppingList, specOf } from "./parts";
import { PedalPlayer, SAMPLE_RATE } from "./player";
import { BLANK, PRESETS } from "./presets";
import type { FromWorker } from "./render.worker";
import { Quiet, control } from "./styles";

const PLACES: [string, string] = ["Workshop", "Learn"];
const VIEWS: [string, string] = ["Board", "Schematic"];
const BOTH = "Side by side";
/** Everything the mouse and keyboard do to the drawings. */
const CONTROLS: [title: string, rows: [keys: string, does: string][]][] = [
  ["Look around", [["Wheel or pinch", "Zoom"], ["Right-drag or two fingers", "Move around"], ["Point", "Measure"]]],
  ["Select", [["Click", "One part. On the board, again for the one underneath"], ["Drag a box", "Several, and either end of a wire"], ["Shift", "Add or take away"], ["⌘ or Ctrl-click", "All of a kind"], ["Click a section", "All its parts; with Shift, several sections"], ["Esc", "Nothing"]]],
  ["Change", [["Drag", "Move what's selected, or one end of a part on the board"], ["Drag from a power rail", "Pull out a wire"], ["Arrows", "Nudge on the schematic, once you've clicked it"], ["Delete", "Remove from the board"], ["⌘Z or Ctrl+Z", "Undo; with Shift, redo"]]],
  ["Add", [["The letter on a part", "Pick it up; again for another type"], ["Numbers", "Its value, such as 4k7 or 22n"], ["A, B or C", "A pot's taper"]]],
  ["Control groups", [["⌘ or Ctrl + number", "Make one"], ["Number", "Select it"], ["Shift + number", "Add to it"], ["Ctrl + Shift + number", "Add to it, and take from the others"]]],
];
const BUILDING: typeof CONTROLS[number] = ["On the schematic you're building", [["Click a part", "Pick it up to place"], ["Drag a part or wire", "Lay the drawing out your way"], ["Shift and drag a box", "Select several to move"], ["Drag off the parts", "Move around"]]];
/** Room for both views at a readable size; laptops switch between them. */
const WIDE = 1800;
/** Room for the parts list on the same row too. */
const ULTRAWIDE = 2500;
/** `$taken`: how much of the window the sidebar has. */
const atLeast = (px: number) => ({ $taken }: { $taken: number }) => `(min-width: ${px + $taken}px)`;
const PALETTE: Kind[] = ["WIRE", "R", "C", "POT", "D", "Q", "J", "M", "U", "PT", "ARD", "OPTO", "L", "SW", "IN", "OUT", "SEND", "RET", "BAT"];
const HISTORY = 100;
/** Reports kept for the readings' bounds: about a second's worth. */
const REPORTS = 24;
const NONE: FromWorker[] = [];
const FIRST = `preset:${PRESETS[0].name}`;
const OPEN_LESSON = "pedal-lesson-open";
/** The lesson this tab had open, so a reload comes back to it. */
const lastLesson = () => {
  try {
    const id = sessionStorage.getItem(OPEN_LESSON);
    return LESSONS.find((l) => l.id === id);
  } catch {
    return undefined;
  }
};
// shortcut: remembered by this browser only; save it with the account once lessons are done on more than one computer.
const DONE = "pedal-lessons";
const loadDone = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(DONE) ?? "[]");
  } catch {
    return [];
  }
};

/** A circuit being built from its schematic, and what to go back to afterwards. */
interface Plan {
  source: string;
  circuit: Circuit;
  opened: Circuit;
  dirty: boolean;
}
/** The board at some point, and how the schematic it's being built from was laid out then. */
interface Moment extends Circuit {
  copy?: Layout;
}
const BUILD = "pedal-build";
/** One under way, so a reload doesn't lose it. In this tab only, like the open lesson. */
const lastBuild = (): { plan: Plan; source: string; circuit: Circuit; dirty: boolean; copy?: Layout } | null => {
  try {
    return JSON.parse(sessionStorage.getItem(BUILD) ?? "null");
  } catch {
    return null;
  }
};

/** A part as it comes, before anything is changed. */
const fresh = (kind: Kind, id: string, at: string[]): Part => {
  const { value, model } = KINDS[kind];
  return { id, kind, at, ...(value !== undefined && { value }), ...(model && { model }), ...(kind === "POT" && { pos: 0.5 }) };
};

/** Shorter than the library's names, so the row of them stays short. */
const SHORT: Partial<Record<Kind, string>> = { POT: "Pot", Q: "Transistor", PT: "16-pin chip", OPTO: "Opto", IN: "In", OUT: "Out" };

const Row = styled.div<ThemedElementProps>`
  position: relative;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  margin-bottom: ${designTokens.spacing.md};
  font-size: ${designTokens.fontSize.sm};

  h1 {
    margin: 0 ${designTokens.spacing.sm} 0 0;
    padding-left: ${designTokens.spacing.md};
    font-size: ${designTokens.fontSize["2xl"]};
    border-left: ${designTokens.borderWidth.strong} solid ${({ theme }) => getColors(theme).primary};
  }
  label {
    display: inline-flex;
    align-items: center;
    gap: ${designTokens.spacing.sm};
  }
  select,
  input[type="text"] {
    ${control}
    max-width: 16rem;
  }
  input[type="range"],
  input[type="checkbox"] {
    accent-color: ${({ theme }) => getColors(theme).primary};
  }
  input[type="range"] {
    width: 6rem;
  }
`;
/** Controls that wrap to the next line as one. */
const Together = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: inherit;
`;
/** Pushes what follows to the far end of a row. */
const Spring = styled.i`
  flex: 1;
`;

const Bench = styled.div<{ $taken: number }>`
  display: grid;
  grid-template: "main side" auto "list side" 1fr / minmax(0, 1fr) 17rem;
  gap: ${designTokens.spacing.lg};
  align-items: start;

  > :nth-child(1) {
    grid-area: main;
    min-width: 0;
  }
  > :nth-child(2) {
    grid-area: side;
  }
  > :nth-child(3) {
    grid-area: list;
  }
  @media ${atLeast(ULTRAWIDE)} {
    grid-template: "main side list" auto / minmax(0, 1fr) 19rem 28rem;
  }
  @media (max-width: ${({ $taken }) => 1000 + $taken}px) {
    grid-template: "main" auto "side" auto "list" auto / minmax(0, 1fr);
  }
`;

/** Stays in view beside the drawings, clear of the site's header. */
const Side = styled.aside<ThemedElementProps & { $taken: number }>`
  display: grid;
  /* Or one long name would push everything past the edge. */
  grid-template-columns: minmax(0, 1fr);
  gap: ${designTokens.spacing.lg};
  box-sizing: border-box;
  padding: ${designTokens.spacing.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};

  @media ${atLeast(1001)} {
    position: sticky;
    top: 6.5rem;
    max-height: calc(100vh - 7.5rem);
    overflow: auto;
  }
`;

/** Both drawings in boxes of the same size. */
const Views = styled.div`
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: ${designTokens.spacing.lg};
  /* Clear of the fixed header and the fade at the bottom. */
  scroll-margin: 7rem 0;
`;

/** A bar of same-sized buttons, each a picture over a name. */
const Palette = styled.div<ThemedElementProps>`
  position: relative;
  display: grid;
  /* The most that fits every button in one row on a 1512px laptop. */
  grid-template-columns: repeat(auto-fill, minmax(3.75rem, 1fr));
  margin-bottom: ${designTokens.spacing.sm};
  padding: 1px;
  background: ${({ theme }) => getColors(theme).surface};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};

  select {
    ${control}
  }
  kbd {
    position: absolute;
    top: 0.2rem;
    right: 0.3rem;
    font: 600 0.625rem/1 system-ui, sans-serif;
    opacity: 0.55;
  }
  > button,
  > details > summary {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: space-between;
    box-sizing: border-box;
    width: 100%;
    height: 100%;
    min-height: 5.5rem;
    padding: ${designTokens.spacing.xs} 0;
    font-size: 0.6875rem;
    line-height: 1.3;
    text-align: center;
    border-color: transparent;
  }
  > button > span,
  > details > summary > span {
    display: flex;
    flex: 1;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: ${designTokens.spacing.xxs};
  }
  > button svg,
  > details > summary svg {
    width: 2.25rem;
    height: 1.875rem;
  }
  > details > summary::after {
    content: none;
  }
`;
/** The parts a lesson hands out: wider, as their names have values in them. */
const Kit = styled(Palette)`
  grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));

  > button {
    padding: ${designTokens.spacing.xs};
    white-space: normal;
  }
  > button[data-meant] {
    opacity: 1;
    outline: 2px solid ${({ theme }) => getColors(theme).primary};
  }
`;
const Tool: React.FC<{ d: string }> = ({ d }) => (
  <svg viewBox="0 0 24 20" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.1} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
);

const Controls = styled.div<ThemedElementProps>`
  display: grid;
  gap: ${designTokens.spacing.md};
  max-height: 60vh;
  overflow-y: auto;

  h3 {
    margin: 0 0 ${designTokens.spacing.xs};
    font-size: ${designTokens.fontSize.sm};
    font-weight: 700;
  }
  dl {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr);
    gap: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
    margin: 0;
  }
  /* The site sets a size on every element, so it isn't inherited. */
  dt,
  dd {
    font-size: ${designTokens.fontSize.xs};
    line-height: 1.35;
  }
  dt {
    font-weight: 600;
  }
  dd {
    margin: 0;
    color: ${({ theme }) => getColors(theme).textMuted};
  }
`;

const Blocks = styled.ul<ThemedElementProps>`
  display: grid;
  gap: ${designTokens.spacing.sm};
  max-height: 50vh;
  margin: 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;

  p {
    margin: ${designTokens.spacing.xxs} 0 0;
    color: ${({ theme }) => getColors(theme).textMuted};
    font-size: ${designTokens.fontSize.xs};
  }
`;

const Sheet = styled(PanZoom)<ThemedElementProps>`
  /* As tall as fits under the controls, so the whole drawing is in view. */
  --tall: max(24rem, calc(100vh - 32rem));
  display: flex;
  box-sizing: content-box;
  max-height: var(--tall);
  overflow: auto;
  padding: ${designTokens.spacing.sm};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};
`;

/** Only to look at: the full one below is for changing things. */
const Drawing = styled(Sheet)`
  --tall: 15rem;
  /* So that zooming in on a part doesn't move what's below. */
  min-height: 13rem;
  margin-top: ${designTokens.spacing.md};

  svg {
    pointer-events: none;
  }
`;

/** Low enough to see the board underneath it at the same time. */
const Target = styled(Sheet)`
  --tall: max(13rem, calc(100vh - 42rem));
`;
const ignore = () => {};

const LayoutBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: ${designTokens.spacing.sm};
  margin-top: ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.sm};
`;

const Pedals: React.FC = () => {
  const { theme } = useTheme();
  const [saved, setSaved] = React.useState<SavedPedal[]>([]);
  /** "preset:<name>", "saved:<id>", "learn:<lesson>", "new" or "build". */
  const [first] = React.useState(lastLesson);
  const [begun] = React.useState(lastBuild);
  const [plan, setPlan] = React.useState<Plan | null>(begun?.plan ?? null);
  const [source, setSource] = React.useState(begun?.source ?? (first ? `learn:${first.id}` : FIRST));
  const [circuit, setCircuit] = React.useState<Circuit>(begun?.circuit ?? (first ? { name: first.title, parts: first.parts } : PRESETS[0]));
  const [opened, setOpened] = React.useState<Circuit>(circuit);
  const [past, setPast] = React.useState<Moment[]>([]);
  /** What was undone, newest last, for Redo: whole circuits, or places on the schematic. */
  const [undone, setUndone] = React.useState<({ circuit: Moment } | { layout: Layout })[]>([]);
  const [dirty, setDirty] = React.useState(begun?.dirty ?? false);
  /** Schematic placings since it was last saved, newest last. */
  const [layouts, setLayouts] = React.useState<Layout[]>([]);
  /** Where things have been moved to on a schematic to build from, which is otherwise only to look at, and what's selected on it. */
  const [copy, setCopy] = React.useState<Layout | undefined>(begun?.copy);
  const [copyPicks, setCopyPicks] = React.useState<string[]>([]);
  const [asking, setAsking] = React.useState(false);
  const [wide, setWide] = React.useState(() => window.matchMedia(`(min-width: ${WIDE}px)`).matches);
  const [chosen, setView] = React.useState<string>(BOTH);
  const view = chosen === BOTH && !wide ? VIEWS[0] : chosen;
  /** Where the build guide is, when it's open. It goes by the part, so it keeps its place when the circuit changes. */
  const [step, setStep] = React.useState<{ id?: string; at: number } | null>(null);
  /** The board the assistant has just made, while the change to it is being shown. */
  const [motion, setMotion] = React.useState<Part[] | null>(null);
  const moving = motion === circuit.parts && view !== VIEWS[1];
  const [zoom, setZoom] = React.useState(1);
  /** The same for a schematic to build from, which the slider leaves alone. */
  const [copyZoom, setCopyZoom] = React.useState(1);
  const [surface, setSurface] = React.useState<Surface>("Breadboard");
  const [heatKind, setHeatKind] = React.useState<HeatKind>("Off");
  /** Where in the signal a new block goes. */
  const [blockAt, setBlockAt] = React.useState<"start" | "end">("end");
  const [tool, setTool] = React.useState<Kind | null>(null);
  /** The piece of a lesson's kit being placed, if that's where the tool came from. */
  const [piece, setPiece] = React.useState<Part | null>(null);
  /** What was typed or chosen for it before putting it down. */
  const [spec, setSpec] = React.useState<Spec>({});
  const inHand = ({ typed, ...set }: Spec) => set;
  const take = (kind: Kind, from: Part | null = null) => {
    const same = tool === kind && piece?.id === from?.id;
    setTool(same ? null : kind);
    setPiece(same ? null : from);
    setSpec({});
  };
  /** The one part selected, or several things together, never both. */
  const [selected, setOne] = React.useState<string | null>(null);
  const [picked, setPicks] = React.useState<string[]>([]);
  const setSelected = React.useCallback((id: string | null) => {
    setOne(id);
    setPicks([]);
    setCopyPicks([]);
  }, []);
  /** As in StarCraft II, by the number key. Only until another pedal is opened. */
  const [groups, setGroups] = React.useState<Groups>({});
  const [hover, setHover] = React.useState<Hover>(null);
  const [pointer, setPointer] = React.useState({ x: 0, y: 0 });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [player, setPlayer] = React.useState<PedalPlayer | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [reports, setReports] = React.useState<FromWorker[]>([]);
  /** Stopped, but something in the circuit moves by itself. */
  const [idling, setIdling] = React.useState(false);
  const running = playing || idling;
  const report = running ? reports[reports.length - 1] : undefined;
  const [level, setLevel] = React.useState(0.3);
  const [volume, setVolume] = React.useState(2);
  const [bypass, setBypass] = React.useState(false);
  const [cab, setCab] = React.useState(true);

  const [songs, setSongs] = React.useState<MultitrackSession[]>([]);
  const [song, setSong] = React.useState("");
  const [dis, setDis] = React.useState<Dis | null>(null);
  const [track, setTrack] = React.useState("");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [guitarReady, setGuitarReady] = React.useState(false);

  const savedId = source.startsWith("saved:") ? source.slice(6) : null;
  const lesson = source.startsWith("learn:") ? LESSONS.find((l) => l.id === source.slice(6)) : undefined;
  // Exercises are there to be thrown away; a design of your own isn't.
  const unsaved = (dirty && (!lesson || lesson.open)) || layouts.length > 0;
  const taken = asking ? SIDEBAR : 0;
  const kit = React.useMemo(() => (plan ? toBuild(plan.circuit.parts).kit : lesson ? kitOf(lesson) : []), [plan, lesson]);
  React.useEffect(() => {
    try {
      if (plan) sessionStorage.setItem(BUILD, JSON.stringify({ plan, source, circuit, dirty, copy }));
      else sessionStorage.removeItem(BUILD);
    } catch {}
  }, [plan, source, circuit, dirty, copy]);
  const [done, setDone] = React.useState(loadDone);
  const finish = React.useCallback((id: string) => setDone((ids) => (ids.includes(id) ? ids : [...ids, id])), []);
  React.useEffect(() => {
    try {
      localStorage.setItem(DONE, JSON.stringify(done));
    } catch {}
  }, [done]);
  const lessonId = lesson?.id ?? "";
  React.useEffect(() => {
    try {
      sessionStorage.setItem(OPEN_LESSON, lessonId);
    } catch {}
  }, [lessonId]);
  const fail = React.useCallback((e: Error) => setError(e.message), []);
  const netlist = React.useMemo(() => buildNetlist(circuit), [circuit]);
  const find = React.useCallback(
    (from: string): Circuit | undefined => [...PRESETS.map((p) => ({ ...p, key: `preset:${p.name}` })), ...saved.map((s) => ({ ...s, key: `saved:${s.id}` }))].find((p) => p.key === from),
    [saved]
  );
  const rest = useResting(netlist);
  const problems = React.useMemo(() => checkCircuit(netlist, rest), [netlist, rest]);
  const sections = React.useMemo(() => sectionsOf(netlist, rest), [netlist, rest]);
  /** What's selected together and still there. */
  const picks = React.useMemo(() => picksOf(picked, circuit.parts), [picked, circuit.parts]);
  const pickedParts = React.useMemo(() => partsIn(picks), [picks]);
  /** The schematic to be built, by a lesson or by choice, and how much of it is on the board. */
  const wanted = React.useMemo(() => plan?.circuit ?? (lesson?.drawn ? { name: lesson.title, parts: withParts(lesson, lesson.answer) } : null), [plan, lesson]);
  const target = React.useMemo(() => wanted && buildNetlist(wanted), [wanted]);
  const joints = React.useMemo(() => target && jointsMade(target, netlist), [target, netlist]);
  /** The sections to show: those of the schematic being built, before any of it is on the board. */
  const stages = React.useMemo(() => (target ? sectionsOf(target, new Sim(target, 48000).resting()) : sections), [target, sections]);
  const [pointed, setPointed] = React.useState<string | null>(null);
  const section = stages.find((s) => s.name === pointed);
  const [hued, setHued] = React.useState(false);
  /** The heatmap colours the schematic too, though never one being built from. */
  const canHue = heatKind === HEATS[0] || !!target;
  const tints = React.useMemo(
    () => (hued && canHue ? new Map(stages.flatMap((s, i) => s.parts.map((id): [string, string] => [id, `hsl(${hueOf(i)}, ${theme === "dark" ? "75%, 76%" : "65%, 36%"})`])).reverse()) : undefined),
    [hued, canHue, stages, theme]
  );
  const inPlace = React.useMemo(() => (target ? partsMade(target, netlist) : undefined), [target, netlist]);
  const wantedParts = target?.parts.filter((p) => !isGiven(p)) ?? [];
  const [whole, partly] = [true, false].map((all) => wantedParts.filter((p) => inPlace?.get(p.id) === all).length);
  const built = !!joints && whole === wantedParts.length && joints.made.size === joints.all;
  /** What the number being edited in a lesson's calculator stands for, or the assistant's step is about. */
  const [meant, setMeant] = React.useState<string[]>([]);
  const copyOnly = React.useMemo(() => {
    const parts = meant.length ? meant : section?.parts;
    return parts ? new Set(parts) : null;
  }, [meant, section]);
  /** The one to look at, if it's in the drawing. */
  const present = meant.find((id) => (target ?? netlist).parts.some((p) => p.id === id));
  const absent = meant.filter((id) => !circuit.parts.some((p) => p.id === id));
  const only = React.useMemo(() => {
    const there = [meant, section?.parts ?? []].map((ids) => ids.filter((id) => netlist.parts.some((p) => p.id === id))).find((ids) => ids.length);
    return there ? new Set(there) : null;
  }, [meant, netlist, section]);
  const held = picks.length ? picks : selected ? picksOf([selected], circuit.parts) : [];
  const choose = (next: string[]) => {
    const [id, ...more] = partsIn(next);
    const one = !!id && !more.length && next.length === picksOf([id], circuit.parts).length;
    setOne(one ? id : null);
    setPicks(one ? [] : next);
    setCopyPicks([]);
  };
  /** `along`: ends of wires that come and go with them. */
  const pick = (ids: string[], add: boolean, along: string[] = []) => {
    const next = picksOf(ids, circuit.parts);
    choose(add ? toggled(held, next, along) : toggled([], next, along));
  };
  /** Clicking a section that's all there is to the selection lets go of it. */
  const pickSection = ({ parts }: Section, add: boolean) => {
    const along = endsAt(parts, circuit.parts);
    const all = [...picksOf(parts, circuit.parts), ...along];
    setTool(null);
    // So that what's selected shows among the rest.
    setPointed(null);
    if (target) {
      const alone = copyPicks.length === parts.length && parts.every((id) => copyPicks.includes(id));
      const next = toggled(add || alone ? copyPicks : [], parts);
      // The same on the board, as far as it's there.
      choose([...picksOf(next, circuit.parts), ...endsAt(next, circuit.parts)]);
      return setCopyPicks(next);
    }
    pick(parts, add || (all.length === held.length && all.every((p) => held.includes(p))), along);
  };
  const recall = (key: string) => {
    const group = picksOf(groups[key] ?? [], circuit.parts);
    if (!group.length) return;
    setTool(null);
    choose(group);
  };
  const job = React.useMemo(() => (selected ? jobOf(selected, netlist, rest) : null), [selected, netlist, rest]);
  const battery = rest.probes.findIndex((p) => circuit.parts.some((b) => b.id === p.partId && b.kind === "BAT"));
  const draw = battery < 0 ? null : Math.abs(rest.currents[battery].dc);
  const readings = useReadings(rest, running ? reports : NONE);
  const heat = heatOf(heatKind, readings, circuit.parts.find((p) => p.kind === "BAT")?.value ?? 9);

  // The latest report alone, so they flash with the sound.
  const currents = report?.readings.currents.length === rest.currents.length ? report.readings.currents : rest.currents;
  const glow = glowOf(circuit.parts, { probes: rest.probes, currents });

  const layout: Layout | undefined = layouts[layouts.length - 1];

  const guiding = step !== null;
  const steps = React.useMemo(() => (guiding ? buildSteps(circuit.parts, netlist) : []), [guiding, circuit.parts, netlist]);
  const same = step ? steps.findIndex((s) => s.part.id === step.id) : -1;
  const at = step === null || !steps.length ? null : same >= 0 ? same : Math.min(step.at, steps.length - 1);
  const partsBefore = React.useRef(circuit.parts);
  React.useEffect(() => {
    const added = addedPart(partsBefore.current, circuit.parts);
    partsBefore.current = circuit.parts;
    // `at` is where to go back to if it's undone.
    if (at !== null && added) setStep({ id: added.id, at });
  }, [at, circuit.parts]);
  const progress = React.useMemo(
    () => (at === null ? null : { placed: new Set(steps.slice(0, at + 1).map((s) => s.part.id)), current: steps[at].part }),
    [steps, at]
  );

  React.useEffect(() => {
    const query = window.matchMedia(`(min-width: ${WIDE + taken}px)`);
    const update = () => setWide(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, [taken]);

  React.useEffect(() => {
    const p = new PedalPlayer();
    p.onIdle = setIdling;
    p.onReport = (r) => setReports((list) => [...list.slice(1 - REPORTS), r]);
    setPlayer(p);
    return () => p.dispose();
  }, []);
  React.useEffect(() => {
    rememberedThenFresh("pedals", pedals.list, setSaved).catch(fail);
    rememberedThenFresh("pedal-songs", () => sessions.list(), (list) => {
      setSongs(list);
      setSong((now) => (list.some((s) => s.id === now) ? now : list[0]?.id ?? ""));
    }).catch(fail);
  }, [fail]);

  // Edits carry on from the charges already in the circuit; a different pedal starts fresh.
  const loaded = React.useRef<string | null>(null);
  React.useEffect(() => {
    player?.setCircuit(planRig(netlist, find), loaded.current !== source);
    loaded.current = source;
  }, [player, netlist, find, source]);
  React.useEffect(() => player?.setLevel(level), [player, level]);
  React.useEffect(() => player?.setVolume(volume), [player, volume]);
  React.useEffect(() => player?.setBypass(bypass), [player, bypass]);
  React.useEffect(() => player?.setCab(cab), [player, cab]);

  React.useEffect(() => {
    if (!song) return;
    let current = true;
    setDis(null);
    setTrack("");
    rememberedThenFresh(`dis:${song}`, async () => disOf((await sessions.load(song)).manifest), (d) => {
      if (!current) return;
      setDis(d);
      setTrack((now) => (d.tracks.some((t) => t.id === now) ? now : d.tracks[0]?.id ?? ""));
    }).catch((e) => current && fail(e));
    return () => {
      current = false;
    };
  }, [song, fail]);

  React.useEffect(() => {
    const di = dis?.tracks.find((t) => t.id === track);
    if (!player || !dis || !di) return;
    let current = true;
    setGuitarReady(false);
    loadDi(player.ctx, dis, di).then((samples) => {
      if (!current) return;
      player.setGuitar(samples);
      setFileName(null);
      setGuitarReady(true);
    }, (e) => current && fail(e));
    return () => {
      current = false;
    };
  }, [player, dis, track, fail]);

  const openFile = async (file: File | undefined) => {
    if (!file || !player) return;
    try {
      player.setGuitar(await loadFile(player.ctx, file));
      setTrack("");
      setFileName(file.name);
      setGuitarReady(true);
    } catch {
      setError(`Couldn't read ${file.name}. Try a WAV, MP3 or M4A file.`);
    }
  };

  /** A steady note to test with, in place of the guitar. */
  const playTone = (hz: number) => {
    player?.setGuitar(Float32Array.from({ length: SAMPLE_RATE }, (_, i) => Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE)));
    setTrack("");
    setFileName(`${hz} Hz test tone`);
    setGuitarReady(true);
  };

  const togglePlay = () => {
    if (playing) player?.stop();
    else {
      setReports([]);
      player?.play().catch(fail);
    }
    setPlaying(!playing);
  };

  const now = React.useRef(circuit);
  now.current = circuit;
  const copyNow = React.useRef(copy);
  copyNow.current = copy;
  /** `sameStep`: part of the previous edit (a value being swept), so Undo skips it. It always skips knobs and switches. */
  const edit = (parts: Part[], sameStep = false) => {
    // Through the ref, as tidying finishes some seconds after it was asked for.
    const { current } = now;
    if (!onlyTurned(current.parts, parts)) {
      if (!sameStep) setPast((p) => [...p.slice(1 - HISTORY), { ...current, copy: copyNow.current }]);
      setUndone([]);
    }
    setCircuit({ ...current, parts });
    setTidied(null);
    setDirty(true);
  };
  const lastKnob = React.useRef<string | null>(null);
  const change = (id: string, patch: Partial<Part>, sweeping = false) => {
    const knob = sweeping ? `${id} ${Object.keys(patch)}` : null;
    edit(circuit.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)), knob !== null && lastKnob.current === knob);
    lastKnob.current = knob;
  };
  const swap = (id: string, model: string) => {
    lastKnob.current = null;
    edit(swapModel(circuit, id, model));
  };
  const remove = (...ids: string[]) => {
    lastKnob.current = null;
    edit(circuit.parts.filter((p) => !ids.includes(p.id)));
    setSelected(null);
    setHover(null);
  };
  const place = (kind: Kind, at: string[]) => {
    lastKnob.current = null;
    // shortcut: a block's parts may take the names of pieces still in the kit, which then count as used; name them apart if that gets in the way.
    // A wire pulled from a rail comes with no tool, and the last piece taken may not have been put back.
    const from = tool ? piece : null;
    const id = from?.id ?? nextId([...circuit.parts, ...kit], kind);
    edit([...circuit.parts, from ? { ...from, at } : { ...fresh(kind, id, at), ...(tool && inHand(spec)) }]);
    setSelected(id);
    // Wires usually come in runs; other parts one at a time.
    if (kind !== "WIRE") take(kind, piece);
  };
  const insert = (block: Block) => {
    const result = addBlock(circuit, block, blockAt);
    if ("problem" in result) return setError(result.problem);
    setError(null);
    lastKnob.current = null;
    edit(result.parts);
    setTool(null);
    setSelected(result.added[0]);
  };
  /** Before the board is laid out again. */
  const keepWires = (next: Part[]) => {
    const before = now.current.parts;
    setPicks((all) => sameWires(all, before, next));
    setGroups((all) => Object.fromEntries(Object.entries(all).map(([key, group]) => [key, sameWires(group, before, next)])));
  };
  const [tidying, setTidying] = React.useState(false);
  const [tidied, setTidied] = React.useState<string | null>(null);
  const tidiers = React.useRef<Worker[]>([]);
  const stopTidying = () => {
    tidiers.current.forEach((w) => w.terminate());
    tidiers.current = [];
    setTidying(false);
  };
  React.useEffect(() => () => tidiers.current.forEach((w) => w.terminate()), []);
  /** Lays the board out afresh. Several goes at once, as each comes out differently, and the best is used. */
  const tidyBoard = async () => {
    const wiring = (c: Circuit) => JSON.stringify(c.parts.map((p) => [p.id, p.model, p.at]));
    const before = circuit;
    // Longer for bigger pedals, which take more working out.
    const ms = Math.min(9000, Math.max(2500, before.parts.length * 90));
    setTidying(true);
    setTidied(null);
    setTool(null);
    tidiers.current = Array.from({ length: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 2)) }, () => new Worker(new URL("./tidy.worker.ts", import.meta.url)));
    const goes = await Promise.all(
      tidiers.current.map((worker, i) => new Promise<Tidied>((resolve) => {
        worker.onmessage = (e: MessageEvent<Tidied>) => resolve(e.data);
        worker.onerror = () => resolve(null);
        worker.postMessage({ parts: before.parts, ms, seed: i + 1 });
      }))
    );
    stopTidying();
    if (wiring(now.current) !== wiring(before)) return setTidied("The board changed while it was being tidied, so nothing was moved.");
    const [best] = goes.filter((go): go is NonNullable<Tidied> => !!go).sort((a, b) => a.score - b.score);
    if (!best) return setTidied("Couldn't find room to lay this out.");
    lastKnob.current = null;
    // A knob may have been turned meanwhile, so take only the places.
    const laid = best.parts.map((p) => ({ ...(now.current.parts.find((o) => o.id === p.id && o.kind !== "WIRE") ?? p), at: p.at }));
    keepWires(laid);
    edit(laid);
    setTidied("Same circuit, laid out like the schematic. Undo puts it back.");
  };
  /** Puts the schematic's new placings in the pedal, and saves the pedal too if that's all that changed. */
  const saveLayout = () => {
    const layout = layouts[layouts.length - 1];
    const parts = circuit.parts.map(({ drawn, ...p }) => {
      const now = p.id in layout ? layout[p.id] : drawn;
      return now ? { ...p, drawn: now } : p;
    });
    lastKnob.current = null;
    edit(parts);
    setLayouts([]);
    if (savedId && !dirty) save(false, parts);
  };
  /** A board from before or after, with the knobs left where they are now. */
  const goBackTo = ({ name, parts, copy }: Moment) => {
    setCopy(copy);
    lastKnob.current = null;
    setCircuit({ name, parts: knobsFrom(circuit.parts, parts) });
    setTidied(null);
    setDirty(true);
  };
  /** Moves something on the schematic, or lets go of what was moved. */
  const drawAs = (next: Layout | null) => {
    setLayouts((all) => (next ? [...all.slice(1 - HISTORY), next] : []));
    setUndone([]);
  };
  /** The same for one being built from, or back to how it came. Undone in turn with what's done to the board. */
  const drawCopyAs = (next: Layout | undefined) => {
    setPast([...past.slice(1 - HISTORY), { ...circuit, copy }]);
    setUndone([]);
    setCopy(next);
  };
  const undo = () => {
    if (layouts.length) {
      setUndone([...undone, { layout: layouts[layouts.length - 1] }]);
      return setLayouts(layouts.slice(0, -1));
    }
    if (!past.length) return;
    setUndone([...undone, { circuit: { ...circuit, copy } }]);
    goBackTo(past[past.length - 1]);
    setPast(past.slice(0, -1));
  };
  const redo = () => {
    const next = undone[undone.length - 1];
    if (!next) return;
    setUndone(undone.slice(0, -1));
    if ("layout" in next) return setLayouts([...layouts, next.layout]);
    setPast([...past, { ...circuit, copy }]);
    goBackTo(next.circuit);
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const { target } = e;
      const command = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();
      // Text boxes undo their own typing. Sliders, knobs and the like have nothing to undo.
      if (command && !e.altKey && (key === "z" || (key === "y" && !e.shiftKey)) && !(target as Element).closest("input:not([type=range], [type=checkbox]), textarea")) {
        e.preventDefault();
        return key === "y" || e.shiftKey ? redo() : undo();
      }
      const typing = (target as Element).closest("input:not([type=range], [type=checkbox]), select, textarea");
      if (!command && !e.altKey && !typing) {
        const set = tool && !piece && (typeValue(tool, spec, e.key) ?? (tool === "POT" && taperFor(e.key) ? { ...spec, model: taperFor(e.key) } : null));
        if (set) {
          e.preventDefault();
          return setSpec(set);
        }
        const kind = KEYS[key];
        if (kind && !e.repeat) {
          const again = tool === kind;
          // A lesson or a build has its own pieces, and only some lessons let you use others.
          const spare = kit.filter((p) => p.kind === kind && !circuit.parts.some((o) => o.id === p.id));
          const any = kind === "WIRE" || !(plan || (lesson && !lesson.open));
          if (!spare.length && !any) return;
          e.preventDefault();
          if (view === VIEWS[1]) setView(VIEWS[0]);
          if (!spare.length && again && !piece) return setSpec(nextType(kind, spec, e.shiftKey ? -1 : 1));
          setTool(kind);
          setPiece(spare.length ? spare[(spare.findIndex((p) => again && p.id === piece?.id) + 1) % spare.length] : null);
          return setSpec({});
        }
      }
      const digit = /^Digit(\d)$/.exec(e.code)?.[1];
      if (digit && !e.altKey && !typing) {
        e.preventDefault();
        if (!command && !e.shiftKey) recall(digit);
        else if (held.length) setGroups(assigned(groups, digit, held, !command ? "add" : e.shiftKey ? "steal" : "set"));
        return;
      }
      if ((target as Element).closest("input, select, textarea")) return;
      if (e.key === "Escape") {
        setTool(null);
        setSelected(null);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        // A wire with one end selected belongs to what's staying too.
        const whole = pickedParts.filter((id) => picksOf([id], circuit.parts).every((p) => picks.includes(p)));
        const ids = selected ? [selected] : whole;
        if (!ids.length) return;
        e.preventDefault();
        remove(...ids);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  React.useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const show = (key: string, next: Circuit) => {
    lastKnob.current = null;
    setSource(key);
    setGroups({});
    stopTidying();
    setTidied(null);
    setCircuit(next);
    setOpened(next);
    setPast([]);
    setUndone([]);
    setLayouts([]);
    setDirty(false);
    setSelected(null);
    setHover(null);
    setTool(null);
    setStep(null);
    setPlan(null);
    setCopy(undefined);
    setCopyPicks([]);
  };
  /** The pedal takes on the drawing as it was tidied while building, to save or not. */
  const keepDrawing = () => {
    setLayouts(copy ? [copy] : []);
    setCopy(undefined);
    setCopyPicks([]);
  };
  const buildIt = () => {
    show("build", { name: circuit.name, parts: toBuild(circuit.parts).given });
    setPlan({ source, circuit, opened, dirty });
    if (view === VIEWS[1]) setView(BOTH);
  };
  /** Carries on with what was built, as a pedal like any other. */
  const keepBuild = () => {
    if (!savedId) {
      loaded.current = "new";
      setSource("new");
    }
    setPlan(null);
    keepDrawing();
  };
  const stopBuilding = () => {
    if (!plan || (dirty && !window.confirm(`Go back to the original ${plan.circuit.name}? What you've built isn't saved.`))) return;
    show(plan.source, plan.circuit);
    setOpened(plan.opened);
    setDirty(plan.dirty);
    keepDrawing();
  };
  const open = (key: string) => {
    if (unsaved && !window.confirm("Leave this pedal without saving your changes?")) return;
    const [type, id] = key.split(":");
    const task = type === "learn" && LESSONS.find((l) => l.id === id);
    const next = task ? { name: task.title, parts: task.parts } : type === "preset" ? PRESETS.find((p) => p.name === id) : type === "saved" ? saved.find((s) => s.id === id) : BLANK;
    if (next) show(key, { name: next.name, parts: next.parts });
  };

  /** The pedal to come back to from the lessons. */
  const bench = React.useRef(FIRST);
  const goTo = (place: string) => {
    if (place === PLACES[0]) return lesson && open(bench.current);
    if (lesson) return;
    bench.current = plan?.source ?? source;
    open(`learn:${(LESSONS.find((l) => !done.includes(l.id)) ?? LESSONS[0]).id}`);
  };

  /** Remembered too, or the next visit would start from the version before this one. */
  const keep = (list: SavedPedal[]) => {
    setSaved(list);
    remember("pedals", list);
  };
  const save = async (asNew: boolean, parts = circuit.parts) => {
    const body = { name: circuit.name.trim() || "Untitled pedal", parts };
    setBusy(true);
    setError(null);
    try {
      const result = savedId && !asNew ? await pedals.update(savedId, body) : await pedals.create(body);
      keep([...saved.filter((s) => s.id !== result.id), result].sort((a, b) => a.name.localeCompare(b.name)));
      // It's the same circuit under a new key, so keep it playing without a restart.
      loaded.current = `saved:${result.id}`;
      setSource(`saved:${result.id}`);
      setDirty(false);
    } catch (e) {
      fail(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const destroy = async () => {
    if (!savedId || !window.confirm(`Delete "${circuit.name}" for good?`)) return;
    setBusy(true);
    try {
      await pedals.delete(savedId);
      keep(saved.filter((s) => s.id !== savedId));
      show(`preset:${PRESETS[0].name}`, PRESETS[0]);
    } catch (e) {
      fail(e as Error);
    } finally {
      setBusy(false);
    }
  };

  const point = React.useCallback((next: Hover, at: { x: number; y: number }) => {
    setHover(next);
    if (next) setPointer(at);
  }, []);
  const views = React.useRef<HTMLDivElement>(null);
  /** Picks a part from the list, which sits below the drawings on all but the widest screens. */
  const reveal = React.useCallback((id: string | null) => {
    setTool(null);
    setSelected(id);
    views.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [setSelected]);
  const tracks = dis?.tracks ?? [];
  const warning =
    !playing
      ? null
      : report && report.load > 0.9
      ? "This is too heavy to run live here, so the sound will break up. Try fewer pedals."
      : report && report.coarse
      ? "This is a lot to run live, so it's playing at lower quality: the treble is less accurate."
      : report && report.missed > 0.01
      ? "The simulator is struggling with this circuit, so the sound may be wrong. Look for a short or a missing resistor."
      : null;

  const guitar = fileName ?? tracks.find((t) => t.id === track)?.group;
  const nameField = (
    <label>
      Name
      <input
        type="text"
        maxLength={100}
        value={circuit.name}
        onChange={(e) => {
          setCircuit({ ...circuit, name: e.target.value });
          setDirty(true);
        }}
      />
    </label>
  );
  /** In a lesson it's shown by the lesson, which knows how much it may say. */
  const ask = (study?: Study) => (
    <Ask
      hidden={!asking}
      playing={playing}
      listen={() => describeSignal(player?.recent(), SAMPLE_RATE, netlist, playing ? readings : rest)}
      circuit={circuit}
      opened={opened}
      netlist={netlist}
      rest={rest}
      problems={problems}
      sections={sections}
      selected={selected}
      moving={moving}
      onBoard={(parts, id) => {
        lastKnob.current = null;
        keepWires(parts);
        edit(parts);
        setMotion(parts);
        if (view === VIEWS[1]) setView(VIEWS[0]);
        reveal(id);
      }}
      known={[...netlist.parts, ...(target?.parts ?? [])].map((p) => p.id)}
      onPoint={setMeant}
      onClose={() => setAsking(false)}
      study={study}
    />
  );
  /** The schematic to build from. Clicking a part on it picks that part up. */
  const toCopy = (size: number) => target && (
    <Schematic
      layout={copy}
      onArrange={drawCopyAs}
      name={`${wanted!.name}, to build`}
      netlist={target}
      selected={copyPicks.length ? null : piece?.id ?? selected}
      picks={copyPicks}
      hover={null}
      heat={null}
      progress={null}
      only={copyOnly}
      tints={tints}
      made={joints?.made}
      placed={inPlace}
      zoom={size}
      onSelect={(id) => {
        setCopyPicks([]);
        const spare = kit.find((p) => p.id === id);
        if (!spare || circuit.parts.some((p) => p.id === id)) return setSelected(id);
        take(spare.kind, spare);
      }}
      onPick={(ids, add) => setCopyPicks(toggled(add ? copyPicks : [], ids))}
      onHover={ignore}
    />
  );
  /** The part in hand, and what the keyboard can do to it. */
  const holding = tool && [KINDS[tool].label, lesson?.find && piece && piece.id in lesson.find ? "" : specOf(piece ?? { ...fresh(tool, tool, []), ...inHand(spec) })].filter(Boolean).join(", ");
  const hints = !tool || piece ? "" : `${KINDS[tool].unit ? `Type a value${tool === "C" ? ", such as 22n" : tool === "R" || tool === "POT" ? ", such as 4k7" : ""}. ` : ""}${tool === "POT" ? "A, B or C sets its taper. " : tool === "C" || (MODELS[tool]?.length ?? 0) > 1 ? `${keyOf(tool)} again for another type. ` : ""}`;
  const progressNote = joints && `${whole} of ${wantedParts.length} parts finished${partly ? `, ${partly} more partly joined` : ""}, and ${joints.made.size} of ${joints.all} connections. Click a part on the drawing to pick it up, then click the board.`;
  return (
    <Page wide>
      <Shell theme={theme} $wide style={{ maxWidth: view === BOTH ? "none" : "1700px", paddingTop: designTokens.spacing.xs }}>
        <Bench $taken={taken}>
          <div>
            <Row theme={theme}>
              <h1>Pedals</h1>
              <Selector theme={theme} options={PLACES} selectedOption={PLACES[lesson ? 1 : 0]} onSelect={goTo} />
              {!lesson && <select aria-label="Pedal" value={source} onChange={(e) => open(e.target.value)}>
                {EXAMPLES}
                {saved.length > 0 && (
                  <optgroup label="Saved">
                    {saved.map((s) => (
                      <option key={s.id} value={`saved:${s.id}`}>{s.name}</option>
                    ))}
                  </optgroup>
                )}
                <option value="new">Empty board</option>
                {source === "build" && <option value="build">{`Building: ${plan?.circuit.name}`}</option>}
              </select>}
              {savedId ? (
                <>
                  <Quiet theme={theme} type="button" disabled={busy || !dirty} onClick={() => save(false)}>{dirty ? "Save" : "Saved"}</Quiet>
                  <Menu label="More">
                    {nameField}
                    <Quiet theme={theme} type="button" disabled={busy} onClick={() => save(true)}>Save a copy</Quiet>
                    <Quiet theme={theme} type="button" disabled={busy} onClick={destroy}>Delete this pedal</Quiet>
                  </Menu>
                </>
              ) : (
                <Menu label="Save to my pedals">
                  {nameField}
                  <ActionButton theme={theme} type="button" $solid disabled={busy} onClick={() => save(false)}>Save</ActionButton>
                </Menu>
              )}
              <Quiet theme={theme} type="button" disabled={!past.length && !layouts.length} title="⌘Z or Ctrl+Z. Knobs and switches stay where they are." onClick={undo}>Undo</Quiet>
              <Quiet theme={theme} type="button" disabled={!undone.length} title="⇧⌘Z or Ctrl+Y" onClick={redo}>Redo</Quiet>
              <Quiet
                theme={theme}
                type="button"
                aria-pressed={at !== null}
                disabled={!circuit.parts.length || !!plan}
                onClick={() => {
                  setTool(null);
                  setSelected(null);
                  setStep(at === null ? { at: 0 } : null);
                }}
              >
                Build guide
              </Quiet>
              <Quiet theme={theme} type="button" aria-pressed={asking} disabled={!lesson && !circuit.parts.length} onClick={() => setAsking(!asking)}>Ask</Quiet>
              <Together>
                <ActionButton theme={theme} type="button" $solid disabled={!guitarReady && !playing} onClick={togglePlay}>
                  {playing ? "Stop" : "Play"}
                </ActionButton>
                <Menu label={guitar ?? "Choose a guitar"}>
                  <label>
                    Song
                    <select value={song} onChange={(e) => setSong(e.target.value)}>
                      {!songs.length && <option value="">No multitracks</option>}
                      {songs.map((s) => (
                        <option key={s.id} value={s.id}>{s.title}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    DI
                    <select value={track} onChange={(e) => setTrack(e.target.value)}>
                      {(fileName || !tracks.length) && <option value="">{fileName ?? (song && !dis ? "Loading…" : "None in this song")}</option>}
                      {tracks.map((t) => (
                        <option key={t.id} value={t.id}>{t.group === t.name ? t.name : `${t.group} (${t.name})`}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Or your own recording
                    <input type="file" accept="audio/*" style={{ maxWidth: "100%" }} onChange={(e) => openFile(e.target.files?.[0])} />
                  </label>
                  <div role="group" aria-label="Or a test tone">
                    Or a test tone{" "}
                    {[110, 440, 1000, 4000].map((hz) => (
                      <Quiet key={hz} theme={theme} type="button" onClick={() => playTone(hz)}>{hz} Hz</Quiet>
                    ))}
                  </div>
                  <label>
                    Guitar level: {Math.round(level * 1000)} mV
                    <input type="range" min={0.05} max={1} step={0.05} value={level} style={{ width: "100%" }} onChange={(e) => setLevel(Number(e.target.value))} />
                  </label>
                  <label style={{ display: "flex" }}>
                    <input type="checkbox" checked={cab} onChange={(e) => setCab(e.target.checked)} />
                    Through an amp speaker
                  </label>
                </Menu>
                <label>
                  Volume
                  <input type="range" min={0} max={6} step={0.1} value={volume} onChange={(e) => setVolume(Number(e.target.value))} />
                </label>
                <label>
                  <input type="checkbox" checked={bypass} onChange={(e) => setBypass(e.target.checked)} />
                  Bypass
                </label>
              </Together>
            </Row>
            {error ? <FormStatus theme={theme} $tone="error" role="alert">{error}</FormStatus> : null}
            {warning ? <FormStatus theme={theme} $tone="error" role="status">{warning}</FormStatus> : null}

            {lesson ? (
              <Learn
                key={lesson.id}
                lesson={lesson}
                netlist={netlist}
                problems={problems}
                done={done}
                onDone={finish}
                onOpen={(id) => open(`learn:${id}`)}
                onPut={(parts) => {
                  lastKnob.current = null;
                  setSelected(null);
                  edit(parts);
                }}
                onPoint={setMeant}
                drawing={
                  <>
                    <Drawing theme={theme} zoom={copyZoom} onZoom={setCopyZoom} grab>
                      <Schematic layout={target ? copy : layout} onArrange={ignore} name={target ? lesson.title : circuit.name} netlist={target ?? netlist} selected={present ?? (target ? null : selected)} hover={target ? null : hover} heat={null} progress={null} only={target ? copyOnly : only} tints={tints} made={joints?.made} placed={inPlace} zoom={copyZoom * (present && (target ?? netlist).parts.length > 10 ? 2.2 : 1)} onSelect={ignore} onPick={ignore} onHover={ignore} />
                    </Drawing>
                    <Meta theme={theme} role="status">{absent.length ? `${absent.join(" and ")} ${absent.length > 1 ? "aren't" : "isn't"} on the board yet.` : ""}</Meta>
                  </>
                }
                ask={ask}
              />
            ) : (
              <Pedalboard parts={circuit.parts} saved={saved} find={find} onChange={change} />
            )}
            {at !== null && <Guide steps={steps} at={at} onStep={(i) => setStep({ id: steps[i].part.id, at: i })} onClose={() => setStep(null)} onBuild={lesson || layouts.length || !toBuild(circuit.parts).kit.length ? undefined : buildIt} />}
            {plan && (
              <Row theme={theme}>
                <strong role="status">{built ? `${plan.circuit.name} is finished: every part and connection matches the schematic. Press Play to hear it.` : `Building ${plan.circuit.name} from its schematic`}</strong>
                {built && <Quiet theme={theme} type="button" onClick={keepBuild}>Keep my board</Quiet>}
                <Quiet theme={theme} type="button" onClick={stopBuilding}>{built ? "Back to the original" : "Stop building"}</Quiet>
              </Row>
            )}
            <Row theme={theme}>
              <Selector theme={theme} options={wide ? [...VIEWS, BOTH] : VIEWS} selectedOption={view} onSelect={setView} />
              <Spring />
              {heat && (
                <span>
                  {heat.scale[0]}
                  <i aria-hidden="true" style={{ display: "inline-block", width: "8rem", height: "0.7rem", margin: "0 0.5rem", borderRadius: "0.35rem", verticalAlign: "middle", background: legend(heat) }} />
                  {heat.scale[heat.scale.length - 1]}
                  {heat.scale.length === 3 ? " (white is 0 V)" : ""}
                  {readings.motion ? " · waves in slow motion" : ""}
                  {!playing ? ` · press Play to see the guitar` : ""}
                </span>
              )}
              <label>
                Heatmap
                <select value={heatKind} onChange={(e) => setHeatKind(e.target.value as HeatKind)}>
                  {HEATS.map((h) => (
                    <option key={h}>{h}</option>
                  ))}
                </select>
              </label>
              {view !== VIEWS[1] && (
                <select aria-label="Board style" value={surface} onChange={(e) => setSurface(e.target.value as Surface)}>
                  {SURFACES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              )}
              {(view !== VIEWS[0] || target) && <Quiet theme={theme} type="button" aria-pressed={hued} disabled={!canHue} title="Give each section's parts a colour of their own on the schematic" onClick={() => setHued(!hued)}>Section colours</Quiet>}
              <label>
                Zoom
                <input type="range" min={1} max={6} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
              </label>
              <Menu label="Controls">
                <Controls theme={theme}>
                  {[...(target ? [BUILDING] : []), ...CONTROLS].map(([title, rows]) => (
                    <section key={title}>
                      <h3>{title}</h3>
                      <dl>
                        {rows.map(([keys, does]) => (
                          <React.Fragment key={keys}>
                            <dt>{keys}</dt>
                            <dd>{does}</dd>
                          </React.Fragment>
                        ))}
                      </dl>
                    </section>
                  ))}
                </Controls>
              </Menu>
            </Row>
            {view !== VIEWS[1] && !lesson?.options && (
              <>
                {kit.length > 0 && (
                  <>
                    <Meta theme={theme}>Your parts</Meta>
                    <Kit theme={theme} role="group" aria-label="Your parts">
                      {shoppingList({ name: "", parts: kit }).map((line) => {
                        const spare = line.parts.filter((p) => !circuit.parts.some((o) => o.id === p.id));
                        const [{ id, kind }] = line.parts;
                        const name = lesson?.find && id in lesson.find ? `${line.part}, value for you to find` : `${line.value} ${(SHORT[kind] ?? line.part).toLowerCase()}`;
                        return (
                          <Quiet key={id} theme={theme} type="button" disabled={!spare.length} aria-pressed={!!piece && spare.includes(piece)} data-meant={line.parts.some((p) => meant.includes(p.id)) || undefined} title={KINDS[kind].about} onClick={() => take(kind, spare[0])}>
                            <span><SymbolIcon part={line.parts[0]} /><PartIcon part={line.parts[0]} /></span>
                            {`${name}${spare.length > 1 ? ` × ${spare.length}` : spare.length ? "" : " ✓"}`}
                          </Quiet>
                        );
                      })}
                    </Kit>
                    {lesson?.open && <Meta theme={theme}>Or anything else</Meta>}
                  </>
                )}
                <Palette theme={theme} role="group" aria-label="Add a part">
                  {(plan || (lesson && !lesson.open) ? PALETTE.slice(0, 1) : PALETTE).map((kind) => {
                    const name = SHORT[kind] ?? KINDS[kind].label;
                    const chosen = tool === kind && !piece;
                    const part = { ...fresh(kind, kind, []), ...(chosen && inHand(spec)) };
                    return (
                      <Quiet key={kind} theme={theme} type="button" aria-pressed={chosen} aria-keyshortcuts={keyOf(kind)} title={`${KINDS[kind].label} (${keyOf(kind)}). ${KINDS[kind].about}`} onClick={() => take(kind)}>
                        <kbd aria-hidden>{keyOf(kind)}</kbd>
                        <span><SymbolIcon part={part} /><PartIcon part={part} /></span>
                        {name}
                      </Quiet>
                    );
                  })}
                  {!plan && (!lesson || lesson.open) && <Menu label={<><span><Tool d="M1 10H5M19 10H23M5 3H19V17H5ZM9 6.5V13.5L15.5 10Z" /></span>Block ▾</>}>
                    <label>
                      Goes in
                      <select value={blockAt} onChange={(e) => setBlockAt(e.target.value as "start" | "end")}>
                        <option value="end">Last, before the output</option>
                        <option value="start">First, after the guitar</option>
                      </select>
                    </label>
                    <Blocks theme={theme}>
                      {BLOCKS.map((b) => (
                        <li key={b.name}>
                          <Quiet theme={theme} type="button" onClick={() => insert(b)}>{b.name}</Quiet>
                          <p>{b.about}</p>
                        </li>
                      ))}
                    </Blocks>
                  </Menu>}
                  <Quiet theme={theme} type="button" disabled={tidying || !circuit.parts.some((p) => KINDS[p.kind].shape !== "leads" || p.kind === "R" || p.kind === "C")} aria-label="Tidy board" title="Lays the parts out in the order the schematic has them. The circuit stays the same." onClick={tidyBoard}>
                    <span><Tool d="M2 3H9V8H2ZM12 3H22V8H12ZM2 12H12V17H2ZM15 12H22V17H15Z" /></span>
                    {tidying ? "Tidying…" : "Tidy"}
                  </Quiet>
                </Palette>
                <Meta theme={theme} role="status">{tidied}</Meta>
              </>
            )}
            <Meta theme={theme} style={{ marginBottom: designTokens.spacing.sm }}>
              {tool
                ? `${holding}: click ${KINDS[tool].shape === "leads" ? "a hole for each end, or drag from one to the other" : "the hole for its first leg"}. ${hints}Esc to stop.`
                : view === VIEWS[1]
                ? "Drag parts and wires to tidy up."
                : `Click a part to change it, or drag it to move it.${surface === "Perfboard" ? " Silver lines are bare wire soldered underneath." : surface === "Breadboard" ? "" : " This is the board turned over, so left and right swap. Solder the silver lines in bare wire."}`}
            </Meta>
            {target && (
              <>
                {(!plan || view === VIEWS[0]) && <Target theme={theme} zoom={copyZoom} onZoom={setCopyZoom} grab>{toCopy(copyZoom)}</Target>}
                <Meta theme={theme} role="status">{progressNote}</Meta>
                {copy && <LayoutBar><Quiet theme={theme} type="button" onClick={() => drawCopyAs(undefined)}>Put the drawing back how it was</Quiet></LayoutBar>}
              </>
            )}
            <Views ref={views}>
              {view !== VIEWS[1] && (
                <Sheet theme={theme} zoom={zoom} onZoom={setZoom}>
                  <Board
                    circuit={circuit}
                    netlist={netlist}
                    tool={tool}
                    piece={piece?.id}
                    selected={selected}
                    picks={picks}
                    hover={hover}
                    heat={heat}
                    progress={progress}
                    only={only}
                    glow={glow}
                    surface={surface}
                    zoom={zoom}
                    onPlace={place}
                    onMove={(parts) => {
                      lastKnob.current = null;
                      edit(parts);
                    }}
                    onSelect={setSelected}
                    onPick={pick}
                    onHover={point}
                    moving={moving}
                    onMoved={() => setMotion(null)}
                  />
                </Sheet>
              )}
              {view !== VIEWS[0] && (
                <Sheet theme={theme} zoom={zoom} onZoom={setZoom} grab={!!plan}>
                  {plan ? toCopy(zoom) : (
                    <Schematic layout={layout} onArrange={drawAs} name={circuit.name} netlist={netlist} selected={selected} picks={pickedParts} hover={hover} heat={heat} progress={progress} only={only} tints={tints} zoom={zoom} onSelect={setSelected} onPick={(ids, add) => pick(ids, add, endsAt(ids, circuit.parts))} onHover={point} />
                  )}
                </Sheet>
              )}
            </Views>
            {view !== VIEWS[0] && !plan && (
              <LayoutBar role="status">
                {layout && (
                  <>
                    <span>Layout changed.</span>
                    <ActionButton theme={theme} type="button" $solid disabled={busy} onClick={saveLayout}>Save layout</ActionButton>
                    <Quiet theme={theme} type="button" onClick={() => drawAs(null)}>Cancel</Quiet>
                  </>
                )}
                {(layout ? Object.values(layout).some(Boolean) : circuit.parts.some((p) => p.drawn)) && (
                  <Quiet theme={theme} type="button" onClick={() => drawAs(Object.fromEntries(circuit.parts.map((p) => [p.id, null])))}>Arrange automatically</Quiet>
                )}
              </LayoutBar>
            )}
            {/* Below the drawings, so they stay put between clicks. */}
            {(picks.length > 0 || Object.values(groups).some((g) => g.length)) && (
              <Row theme={theme}>
                {Object.keys(groups).map((key) => {
                  const size = partsIn(picksOf(groups[key], circuit.parts)).length;
                  return size > 0 && <Quiet key={key} theme={theme} type="button" aria-label={`Control group ${key}, ${size} selected by it`} onClick={() => recall(key)}><b>{key}</b> · {size}</Quiet>;
                })}
                <span role="status">{picks.length > 0 && `${pickedParts.length} selected: ${pickedParts.slice(0, 12).join(", ")}${pickedParts.length > 12 ? "…" : ""}`}</span>
                {picks.length > 0 && <Quiet theme={theme} type="button" onClick={() => setSelected(null)}>Clear</Quiet>}
              </Row>
            )}
            {circuit.parts.filter((p) => p.kind === "ARD").map((p) => (
              <Editor key={p.id} part={p} fault={(report?.readings.faults ?? rest.faults)?.[p.id]} onUpload={(code) => change(p.id, { code })} />
            ))}
            <Monitor player={player} playing={playing} idling={idling} name={circuit.name} netlist={netlist} selected={selected} level={level} moves={sections.some((s) => /^Oscillator/.test(s.name))} amps={draw} />
          </div>
          <Side theme={theme} $taken={taken}>
            {problems.length > 0 && <Checks problems={problems} onSelect={reveal} />}
            <Chassis title={circuit.name || "Knobs"} parts={circuit.parts} onChange={change} glow={glow} onArrange={(faces) => {
              lastKnob.current = null;
              edit(circuit.parts.map(({ face, ...p }) => (faces?.[p.id] ? { ...p, face: faces[p.id] } : p)));
            }} />
            {(target ?? circuit).parts.length > 3 && <Sections netlist={target ?? netlist} sections={stages} pointed={section} selected={target ? copyPicks : partsIn(held)} built={target ? (s) => s.parts.every((id) => inPlace?.get(id)) : undefined} tints={tints} onPoint={setPointed} onPick={pickSection} />}
            <Inspector circuit={circuit} opened={opened} selected={selected} job={job} onSelect={setSelected} onChange={change} onModel={swap} onRemove={remove} />
            {!problems.length && <Checks problems={problems} onSelect={reveal} />}
          </Side>
          <PartsList circuit={circuit} selected={selected} onSelect={reveal} />
        </Bench>
        {!lesson && ask()}
        <Readout hover={hover} at={pointer} netlist={netlist} readings={readings} />
      </Shell>
    </Page>
  );
};

export default Pedals;
