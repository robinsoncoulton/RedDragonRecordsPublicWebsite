import React from "react";
import styled from "styled-components";
import Page from "../../../Components/Page";
import Selector from "../../../Components/Selector";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { MultitrackManifest, MultitrackSession, SavedPedal, pedals, sessions } from "../../../Api/portal";
import { FormStatus } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import { ActionButton, Meta } from "../IndexList";
import { BLOCKS, Block, addBlock } from "./blocks";
import { Board, Hover, SURFACES, Surface } from "./Board";
import { Guide } from "./Guide";
import { checkCircuit } from "./check";
import { Learn } from "./Learn";
import { kitOf } from "./lesson";
import { LESSONS } from "./lessons";
import { jobOf } from "./jobs";
import type { Layout } from "./layout";
import { Menu } from "./Menu";
import { EXAMPLES, Pedalboard } from "./Pedalboard";
import { planRig } from "./rig";
import { Checks, Inspector, Knobs, Sections } from "./Inspector";
import { sectionsOf } from "./sections";
import type { Tidied } from "./tidy.worker";
import { Monitor } from "./Monitor";
import { PartsList } from "./PartsList";
import { Readout, useReadings, useResting } from "./Readout";
import { Schematic } from "./Schematic";
import { diTracks, loadDi, loadFile } from "./guitar";
import { buildSteps } from "./steps";
import { HEATS, HeatKind, heatOf, legend } from "./heat";
import { buildNetlist, swapModel } from "./netlist";
import { Circuit, KINDS, Kind, Part, nextId, shoppingList } from "./parts";
import { PedalPlayer, SAMPLE_RATE } from "./player";
import { BLANK, PRESETS } from "./presets";
import type { FromWorker } from "./render.worker";
import { Quiet, control } from "./styles";

const PLACES: [string, string] = ["Workshop", "Learn"];
const VIEWS: [string, string] = ["Board", "Schematic"];
const BOTH = "Side by side";
/** Room for both views at a readable size; laptops switch between them. */
const WIDE = "(min-width: 1800px)";
/** Room for the parts list on the same row too. */
const ULTRAWIDE = "(min-width: 2500px)";
const PALETTE: Kind[] = ["WIRE", "R", "C", "POT", "D", "Q", "J", "M", "U", "OPTO", "L", "SW", "IN", "OUT", "SEND", "RET", "BAT"];
const HISTORY = 100;
/** Reports kept for the readings' bounds: about a second's worth. */
const REPORTS = 24;
const NONE: FromWorker[] = [];
// shortcut: remembered by this browser only; save it with the account once lessons are done on more than one computer.
const DONE = "pedal-lessons";
const loadDone = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(DONE) ?? "[]");
  } catch {
    return [];
  }
};

/** Shorter than the library's names, so the row of them stays short. */
const SHORT: Partial<Record<Kind, string>> = { POT: "Pot", Q: "Transistor", OPTO: "Opto", IN: "In", OUT: "Out" };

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
/** Pushes what follows to the far end of a row. */
const Spring = styled.i`
  flex: 1;
`;

const Bench = styled.div`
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
  @media ${ULTRAWIDE} {
    grid-template: "main side list" auto / minmax(0, 1fr) 19rem 28rem;
  }
  @media (max-width: 1000px) {
    grid-template: "main" auto "side" auto "list" auto / minmax(0, 1fr);
  }
`;

/** Stays in view beside the drawings, clear of the site's header. */
const Side = styled.aside<ThemedElementProps>`
  display: grid;
  gap: ${designTokens.spacing.lg};
  box-sizing: border-box;
  padding: ${designTokens.spacing.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};

  @media (min-width: 1001px) {
    position: sticky;
    top: 6.5rem;
    max-height: calc(100vh - 7.5rem);
    overflow: auto;
  }
`;

const Views = styled.div`
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: ${designTokens.spacing.lg};
  align-items: start;
  /* Clear of the fixed header and the fade at the bottom. */
  scroll-margin: 7rem 0;

  /* Schematics are longer than the board. */
  @media ${ULTRAWIDE} {
    grid-auto-columns: minmax(0, 1fr) minmax(0, 1.3fr);
  }
`;

const Palette = styled.div<ThemedElementProps>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.xs};
  margin-bottom: ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.sm};

  select {
    ${control}
  }
  button {
    padding: ${designTokens.spacing.xxs} ${designTokens.spacing.sm};
    font-size: ${designTokens.fontSize.xs};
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

const Sheet = styled.div<ThemedElementProps>`
  overflow: auto;
  max-height: 75vh;
  padding: ${designTokens.spacing.sm};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};
`;

const LayoutBar = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.sm};
  margin-top: ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.sm};
`;

const Pedals: React.FC = () => {
  const { theme } = useTheme();
  const [saved, setSaved] = React.useState<SavedPedal[]>([]);
  /** "preset:<name>", "saved:<id>", "learn:<lesson>" or "new". */
  const [source, setSource] = React.useState(`preset:${PRESETS[0].name}`);
  const [circuit, setCircuit] = React.useState<Circuit>(PRESETS[0]);
  const [opened, setOpened] = React.useState<Circuit>(PRESETS[0]);
  const [past, setPast] = React.useState<Circuit[]>([]);
  const [dirty, setDirty] = React.useState(false);
  /** Schematic placings since it was last saved, newest last. */
  const [layouts, setLayouts] = React.useState<Layout[]>([]);
  const [wide, setWide] = React.useState(() => window.matchMedia(WIDE).matches);
  const [chosen, setView] = React.useState<string>(BOTH);
  const view = chosen === BOTH && !wide ? VIEWS[0] : chosen;
  /** Step of the build guide, when it's open. */
  const [step, setStep] = React.useState<number | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [surface, setSurface] = React.useState<Surface>("Breadboard");
  const [heatKind, setHeatKind] = React.useState<HeatKind>("Off");
  /** Where in the signal a new block goes. */
  const [blockAt, setBlockAt] = React.useState<"start" | "end">("end");
  const [tool, setTool] = React.useState<Kind | null>(null);
  /** The piece of a lesson's kit being placed, if that's where the tool came from. */
  const [piece, setPiece] = React.useState<Part | null>(null);
  const take = (kind: Kind, from: Part | null = null) => {
    const same = tool === kind && piece?.id === from?.id;
    setTool(same ? null : kind);
    setPiece(same ? null : from);
  };
  const [selected, setSelected] = React.useState<string | null>(null);
  const [hover, setHover] = React.useState<Hover>(null);
  const [pointer, setPointer] = React.useState({ x: 0, y: 0 });
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const [player, setPlayer] = React.useState<PedalPlayer | null>(null);
  const [playing, setPlaying] = React.useState(false);
  const [reports, setReports] = React.useState<FromWorker[]>([]);
  const report = playing ? reports[reports.length - 1] : undefined;
  const [level, setLevel] = React.useState(0.3);
  const [volume, setVolume] = React.useState(2);
  const [bypass, setBypass] = React.useState(false);
  const [cab, setCab] = React.useState(true);

  const [songs, setSongs] = React.useState<MultitrackSession[]>([]);
  const [song, setSong] = React.useState("");
  const [manifest, setManifest] = React.useState<MultitrackManifest | null>(null);
  const [track, setTrack] = React.useState("");
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [guitarReady, setGuitarReady] = React.useState(false);

  const savedId = source.startsWith("saved:") ? source.slice(6) : null;
  const lesson = source.startsWith("learn:") ? LESSONS.find((l) => l.id === source.slice(6)) : undefined;
  // Exercises are there to be thrown away; a design of your own isn't.
  const unsaved = (dirty && (!lesson || lesson.open)) || layouts.length > 0;
  const kit = React.useMemo(() => (lesson ? kitOf(lesson) : []), [lesson]);
  const [done, setDone] = React.useState(loadDone);
  const finish = React.useCallback((id: string) => setDone((ids) => (ids.includes(id) ? ids : [...ids, id])), []);
  React.useEffect(() => {
    try {
      localStorage.setItem(DONE, JSON.stringify(done));
    } catch {}
  }, [done]);
  const fail = React.useCallback((e: Error) => setError(e.message), []);
  const netlist = React.useMemo(() => buildNetlist(circuit), [circuit]);
  const find = React.useCallback(
    (from: string): Circuit | undefined => [...PRESETS.map((p) => ({ ...p, key: `preset:${p.name}` })), ...saved.map((s) => ({ ...s, key: `saved:${s.id}` }))].find((p) => p.key === from),
    [saved]
  );
  const rest = useResting(netlist);
  const problems = React.useMemo(() => checkCircuit(netlist, rest), [netlist, rest]);
  const sections = React.useMemo(() => sectionsOf(netlist, rest), [netlist, rest]);
  const [pointed, setPointed] = React.useState<string | null>(null);
  const [pinned, setPinned] = React.useState<string | null>(null);
  const section = sections.find((s) => s.name === pointed) ?? sections.find((s) => s.name === pinned);
  const only = React.useMemo(() => (section ? new Set(section.parts) : null), [section]);
  const job = React.useMemo(() => (selected ? jobOf(selected, netlist, rest) : null), [selected, netlist, rest]);
  const battery = rest.probes.findIndex((p) => circuit.parts.some((b) => b.id === p.partId && b.kind === "BAT"));
  const draw = battery < 0 ? null : Math.abs(rest.currents[battery].dc);
  const readings = useReadings(rest, playing ? reports : NONE);
  const heat = heatOf(heatKind, readings, circuit.parts.find((p) => p.kind === "BAT")?.value ?? 9);

  const layout: Layout | undefined = layouts[layouts.length - 1];

  const guiding = step !== null;
  const steps = React.useMemo(() => (guiding ? buildSteps(circuit.parts, netlist) : []), [guiding, circuit.parts, netlist]);
  const at = step === null || !steps.length ? null : Math.min(step, steps.length - 1);
  const progress = React.useMemo(
    () => (at === null ? null : { placed: new Set(steps.slice(0, at + 1).map((s) => s.part.id)), current: steps[at].part }),
    [steps, at]
  );

  React.useEffect(() => {
    const query = window.matchMedia(WIDE);
    const update = () => setWide(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  React.useEffect(() => {
    const p = new PedalPlayer();
    p.onReport = (r) => setReports((list) => [...list.slice(1 - REPORTS), r]);
    setPlayer(p);
    return () => p.dispose();
  }, []);
  React.useEffect(() => {
    pedals.list().then(setSaved, fail);
    sessions.list().then((list) => {
      setSongs(list);
      setSong(list[0]?.id ?? "");
    }, fail);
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
    setManifest(null);
    setTrack("");
    sessions.load(song).then(({ manifest: m }) => {
      if (!current) return;
      setManifest(m);
      setTrack(diTracks(m)[0]?.id ?? "");
    }, (e) => current && fail(e));
    return () => {
      current = false;
    };
  }, [song, fail]);

  React.useEffect(() => {
    const di = manifest?.tracks.find((t) => t.id === track);
    if (!player || !manifest || !di) return;
    let current = true;
    setGuitarReady(false);
    loadDi(player.ctx, manifest, di).then((samples) => {
      if (!current) return;
      player.setGuitar(samples);
      setFileName(null);
      setGuitarReady(true);
    }, (e) => current && fail(e));
    return () => {
      current = false;
    };
  }, [player, manifest, track, fail]);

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
  /** `sameStep`: part of the previous edit (a knob being turned), so Undo skips it. */
  const edit = (parts: Part[], sameStep = false) => {
    // Through the ref, as tidying finishes some seconds after it was asked for.
    const { current } = now;
    if (!sameStep) setPast((p) => [...p.slice(1 - HISTORY), current]);
    setCircuit({ ...current, parts });
    setTidied(null);
    setDirty(true);
  };
  const lastKnob = React.useRef<string | null>(null);
  const change = (id: string, patch: Partial<Part>, sweeping = patch.pos !== undefined) => {
    const knob = sweeping ? `${id} ${Object.keys(patch)}` : null;
    edit(circuit.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)), knob !== null && lastKnob.current === knob);
    lastKnob.current = knob;
  };
  const swap = (id: string, model: string) => {
    lastKnob.current = null;
    edit(swapModel(circuit, id, model));
  };
  const remove = (id: string) => {
    lastKnob.current = null;
    edit(circuit.parts.filter((p) => p.id !== id));
    setSelected(null);
    setHover(null);
  };
  const place = (kind: Kind, at: string[]) => {
    lastKnob.current = null;
    const { value, model } = KINDS[kind];
    // shortcut: a block's parts may take the names of pieces still in the kit, which then count as used; name them apart if that gets in the way.
    const id = piece?.id ?? nextId([...circuit.parts, ...kit], kind);
    edit([...circuit.parts, piece ? { ...piece, at } : { id, kind, at, ...(value !== undefined && { value }), ...(model && { model }), ...(kind === "POT" && { pos: 0.5 }) }]);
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
        worker.postMessage({ circuit: before, ms, seed: i + 1 });
      }))
    );
    stopTidying();
    if (wiring(now.current) !== wiring(before)) return setTidied("The board changed while it was being tidied, so nothing was moved.");
    const [best] = goes.filter((go): go is NonNullable<Tidied> => !!go).sort((a, b) => a.tangle - b.tangle);
    if (!best) return setTidied("Couldn't find a tidier layout than this one.");
    lastKnob.current = null;
    // A knob may have been turned meanwhile, so take only the places.
    const laid = best.parts.map((p) => ({ ...(now.current.parts.find((o) => o.id === p.id && o.kind !== "WIRE") ?? p), at: p.at }));
    edit(laid);
    const count = (parts: Part[]) => parts.filter((p) => p.kind === "WIRE").length;
    setTidied(`Same circuit, new layout: ${count(before.parts)} wires before, ${count(laid)} now. Undo puts it back.`);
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
  const undo = () => {
    if (layouts.length) return setLayouts(layouts.slice(0, -1));
    if (!past.length) return;
    lastKnob.current = null;
    setCircuit(past[past.length - 1]);
    setTidied(null);
    setPast(past.slice(0, -1));
  };

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as Element).closest("input, select, textarea")) return;
      if (e.key === "Escape") {
        setTool(null);
        setSelected(null);
        setPinned(null);
      } else if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        e.preventDefault();
        remove(selected);
      } else if (e.key === "z" && (e.metaKey || e.ctrlKey) && !e.shiftKey) {
        e.preventDefault();
        undo();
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
    setPinned(null);
    stopTidying();
    setTidied(null);
    setCircuit(next);
    setOpened(next);
    setPast([]);
    setLayouts([]);
    setDirty(false);
    setSelected(null);
    setHover(null);
    setTool(null);
    setStep(null);
  };
  const open = (key: string) => {
    if (unsaved && !window.confirm("Leave this pedal without saving your changes?")) return;
    const [type, id] = key.split(":");
    const task = type === "learn" && LESSONS.find((l) => l.id === id);
    const next = task ? { name: task.title, parts: task.parts } : type === "preset" ? PRESETS.find((p) => p.name === id) : type === "saved" ? saved.find((s) => s.id === id) : BLANK;
    if (next) show(key, { name: next.name, parts: next.parts });
  };

  /** The pedal to come back to from the lessons. */
  const bench = React.useRef(source);
  const goTo = (place: string) => {
    if (place === PLACES[0]) return lesson && open(bench.current);
    if (lesson) return;
    bench.current = source;
    open(`learn:${(LESSONS.find((l) => !done.includes(l.id)) ?? LESSONS[0]).id}`);
  };

  const save = async (asNew: boolean, parts = circuit.parts) => {
    const body = { name: circuit.name.trim() || "Untitled pedal", parts };
    setBusy(true);
    setError(null);
    try {
      const result = savedId && !asNew ? await pedals.update(savedId, body) : await pedals.create(body);
      setSaved((list) => [...list.filter((s) => s.id !== result.id), result].sort((a, b) => a.name.localeCompare(b.name)));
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
      setSaved((list) => list.filter((s) => s.id !== savedId));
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
  const reveal = React.useCallback((id: string) => {
    setTool(null);
    setSelected(id);
    views.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  const tracks = manifest ? diTracks(manifest) : [];
  const warning =
    report && report.load > 0.9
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
  return (
    <Page wide>
      <Shell theme={theme} $wide style={{ maxWidth: view === BOTH ? "none" : "1700px", paddingTop: designTokens.spacing.xs }}>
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
          <Quiet theme={theme} type="button" disabled={!past.length && !layouts.length} onClick={undo}>Undo</Quiet>
          <Quiet
            theme={theme}
            type="button"
            aria-pressed={at !== null}
            disabled={!circuit.parts.length}
            onClick={() => {
              setTool(null);
              setSelected(null);
              setStep(at === null ? 0 : null);
            }}
          >
            Build guide
          </Quiet>
          <Spring />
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
                {(fileName || !tracks.length) && <option value="">{fileName ?? (song && !manifest ? "Loading…" : "None in this song")}</option>}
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
          />
        ) : (
          <Pedalboard parts={circuit.parts} saved={saved} find={find} onChange={change} />
        )}
        {at !== null && <Guide steps={steps} at={at} onStep={setStep} onClose={() => setStep(null)} />}

        <Bench>
          <div>
            <Row theme={theme}>
              <Selector theme={theme} options={wide ? [...VIEWS, BOTH] : VIEWS} selectedOption={view} onSelect={setView} />
              <Spring />
              {heat && (
                <span>
                  {heat.scale[0]}
                  <i aria-hidden="true" style={{ display: "inline-block", width: "8rem", height: "0.7rem", margin: "0 0.5rem", borderRadius: "0.35rem", verticalAlign: "middle", background: legend(heat) }} />
                  {heat.scale[heat.scale.length - 1]}
                  {heat.scale.length === 3 ? " (white is 0 V)" : ""}
                  {heatKind === "Signal" && !playing ? " · press Play to see the signal" : ""}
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
              <label>
                Zoom
                <input type="range" min={0.6} max={3} step={0.1} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
              </label>
            </Row>
            {view !== VIEWS[1] && !lesson?.options && (
              <Palette theme={theme} role="group" aria-label="Add a part">
                {kit.length > 0 && <span>Your parts</span>}
                {shoppingList({ name: "", parts: kit }).map((line) => {
                  const spare = line.parts.filter((p) => !circuit.parts.some((o) => o.id === p.id));
                  const [{ id, kind }] = line.parts;
                  const name = lesson?.find && id in lesson.find ? `${line.part}, value for you to find` : `${line.value} ${(SHORT[kind] ?? line.part).toLowerCase()}`;
                  return (
                    <Quiet key={id} theme={theme} type="button" disabled={!spare.length} aria-pressed={!!piece && spare.includes(piece)} title={KINDS[kind].about} onClick={() => take(kind, spare[0])}>
                      {`${name}${spare.length > 1 ? ` × ${spare.length}` : spare.length ? "" : " ✓"}`}
                    </Quiet>
                  );
                })}
                <span>{lesson?.open ? "Or anything else" : "Add"}</span>
                {(lesson && !lesson.open ? PALETTE.slice(0, 1) : PALETTE).map((kind) => (
                  <Quiet key={kind} theme={theme} type="button" aria-pressed={tool === kind && !piece} title={KINDS[kind].about} onClick={() => take(kind)}>
                    {SHORT[kind] ?? KINDS[kind].label}
                  </Quiet>
                ))}
                {(!lesson || lesson.open) && <Menu label="Block">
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
                <Quiet theme={theme} type="button" disabled={tidying || !circuit.parts.some((p) => KINDS[p.kind].shape !== "leads" || p.kind === "R" || p.kind === "C")} title="Moves the parts and rewires them with as few wires as it can. The circuit stays the same." onClick={tidyBoard}>
                  {tidying ? "Tidying…" : "Tidy board"}
                </Quiet>
                <span role="status">{tidied}</span>
              </Palette>
            )}
            <Meta theme={theme} style={{ marginBottom: designTokens.spacing.sm }}>
              {tool
                ? KINDS[tool].shape === "leads"
                  ? `${KINDS[tool].label}: click a hole for each end. Esc to stop.`
                  : `${KINDS[tool].label}: click the hole for its first leg. Esc to stop.`
                : view === VIEWS[1]
                ? "Drag parts and vertical lines to tidy up, or nudge the selected part with the arrow keys."
                : `Click a part to change it, drag its middle to move it or an end to move just that end, point at anything to measure it. Click again to reach a part underneath.${surface === "Perfboard" ? " Silver lines are bare wire soldered underneath." : surface === "Breadboard" ? "" : " This is the board turned over, so left and right swap. Solder the silver lines in bare wire."}`}
            </Meta>
            <Views ref={views}>
              {view !== VIEWS[1] && (
                <Sheet theme={theme}>
                  <Board
                    circuit={circuit}
                    netlist={netlist}
                    tool={tool}
                    selected={selected}
                    hover={hover}
                    heat={heat}
                    progress={progress}
                    only={only}
                    narrow={view === BOTH}
                    surface={surface}
                    zoom={zoom}
                    onPlace={place}
                    onMove={(id, holes) => change(id, { at: holes })}
                    onSelect={setSelected}
                    onHover={point}
                  />
                </Sheet>
              )}
              {view !== VIEWS[0] && (
                <div style={{ minWidth: 0 }}>
                <Sheet theme={theme}>
                  <Schematic layout={layout} onArrange={(next) => setLayouts((all) => [...all.slice(1 - HISTORY), next])} name={circuit.name} netlist={netlist} selected={selected} hover={hover} heat={heat} progress={progress} only={only} zoom={zoom} onSelect={setSelected} onHover={point} />
                </Sheet>
                <LayoutBar role="status">
                  {layout && (
                    <>
                      <span>Layout changed.</span>
                      <ActionButton theme={theme} type="button" $solid disabled={busy} onClick={saveLayout}>Save layout</ActionButton>
                      <Quiet theme={theme} type="button" onClick={() => setLayouts([])}>Cancel</Quiet>
                    </>
                  )}
                  {(layout ? Object.values(layout).some(Boolean) : circuit.parts.some((p) => p.drawn)) && (
                    <Quiet theme={theme} type="button" onClick={() => setLayouts((all) => [...all, Object.fromEntries(circuit.parts.map((p) => [p.id, null]))])}>Arrange automatically</Quiet>
                  )}
                </LayoutBar>
                </div>
              )}
            </Views>
            <Monitor player={player} playing={playing} name={circuit.name} netlist={netlist} selected={selected} level={level} moves={sections.some((s) => /^Oscillator/.test(s.name))} amps={draw} />
          </div>
          <Side theme={theme}>
            {problems.length > 0 && <Checks problems={problems} onSelect={reveal} />}
            <Knobs parts={circuit.parts} onChange={change} />
            {circuit.parts.length > 3 && <Sections sections={sections} shown={section} pinned={pinned} onPoint={setPointed} onPin={setPinned} />}
            <Inspector circuit={circuit} opened={opened} selected={selected} job={job} onSelect={setSelected} onChange={change} onModel={swap} onRemove={remove} />
            {!problems.length && <Checks problems={problems} onSelect={reveal} />}
          </Side>
          <PartsList circuit={circuit} selected={selected} onSelect={reveal} />
        </Bench>
        <Readout hover={hover} at={pointer} netlist={netlist} readings={readings} />
      </Shell>
    </Page>
  );
};

export default Pedals;
