import React from "react";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { COLUMNS, Netlist, ROW_Y, footprint, isFree, joints, parseHole, plusRails, shifted, stripOf } from "./netlist";
import { resistorBands } from "./colourCode";
import { Heat, shade } from "./heat";
import { Circuit, KINDS, Kind, Part, formatValue, isJack } from "./parts";
import { Nudge, nudges } from "./stack";

/** What the pointer is over: a part, or everything connected together at one voltage. */
/** Building step by step: what is on the board so far, including the part being added now. */
export interface Progress {
  placed: Set<string>;
  current: Part;
}
/** How visible a part is before its turn. */
export const GHOST = 0.16;

/** Scrolls a zoomed-in drawing so a point (0–1 across and down) is in the middle. `ifHidden`: leave it be when it's in sight. */
export function scrollTo(svg: SVGSVGElement, x: number, y: number, ifHidden: boolean) {
  const box = svg.parentElement!;
  const [left, top] = [x * svg.clientWidth - box.scrollLeft, y * svg.clientHeight - box.scrollTop];
  if (ifHidden && left > 40 && left < box.clientWidth - 40 && top > 40 && top < box.clientHeight - 40) return;
  box.scrollTo({ left: x * svg.clientWidth - box.clientWidth / 2, top: y * svg.clientHeight - box.clientHeight / 2, behavior: "smooth" });
}

export type Hover = { part: string } | { net: number } | null;

/** Hole spacing in drawing units. */
const P = 14;
const BOARD_W = (COLUMNS + 1) * P;
const BOARD_H = 21 * P;
const SIDE = 120;
/** Parts keep their holes on both. A perfboard's pads join nothing, so there the strips in use become wires underneath. */
export const SURFACES = ["Breadboard", "Perfboard", "Perfboard, solder side"] as const;
export type Surface = typeof SURFACES[number];
/** Every pad of the even grid, including the rows a breadboard leaves out, as circles in one path. */
const PADS = Array.from({ length: COLUMNS * 20 }, (_, i) => `M${((i % COLUMNS) + 1) * P - 4.2} ${(Math.floor(i / COLUMNS) + 1) * P}a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0`).join("");
const DRILLED = Array.from({ length: COLUMNS * 20 }, (_, i) => `M${((i % COLUMNS) + 1) * P - 2} ${(Math.floor(i / COLUMNS) + 1) * P}a2 2 0 1 0 4 0a2 2 0 1 0-4 0`).join("");
/** Bare board either side of the pads, where the mounting holes go. */
const MARGIN = 1.6 * P;
const EDGE = "#8b8674";

type Point = { x: number; y: number };
const holeAt = (hole: string): Point => {
  const { row, col } = parseHole(hole)!;
  return { x: col * P, y: ROW_Y[row] * P };
};
const ALL_ROWS = Object.keys(ROW_Y);
const HOLES = ALL_ROWS.flatMap((row) => Array.from({ length: COLUMNS }, (_, i) => `${row}${i + 1}`));

const nearestHole = ({ x, y }: Point): string | null => {
  const col = Math.round(x / P);
  const row = ALL_ROWS.reduce((best, r) => (Math.abs(ROW_Y[r] * P - y) < Math.abs(ROW_Y[best] * P - y) ? r : best));
  return col >= 1 && col <= COLUMNS && Math.abs(ROW_Y[row] * P - y) < P * 0.8 ? `${row}${col}` : null;
};

const WIRES = ["#d33", "#2f6fde", "#2a9d3a", "#e8a213", "#8a3fb5", "#e06c1f"];
const wireColour = (p: Part, net: number, plus: number[]) =>
  net === 0 ? "#222" : plus.includes(net) ? "#d33" : WIRES[1 + ((parseInt(p.id.slice(1), 10) || 0) % (WIRES.length - 1))];

const Label: React.FC<{ x: number; y: number; children: React.ReactNode; fill?: string; size?: number }> = ({ x, y, children, fill = "#fff", size = 6.5 }) => (
  <text x={x} y={y} fill={fill} textAnchor="middle" dominantBaseline="central" style={{ fontSize: size, pointerEvents: "none", userSelect: "none" }}>
    {children}
  </text>
);

/** Where a two-lead part's body sits, and which way its leads run. */
const middle = (part: Part, { along, aside }: Nudge = { along: 0, aside: 0 }) => {
  const [a, b] = part.at.map(holeAt);
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const [ux, uy] = [(b.x - a.x) / length, (b.y - a.y) / length];
  return { x: (a.x + b.x) / 2 + (ux * along - uy * aside) * P, y: (a.y + b.y) / 2 + (uy * along + ux * aside) * P, ux, uy };
};

/** Two-lead parts, drawn lying between their holes. */
const Leaded: React.FC<{ part: Part; colour: string; nudge?: Nudge }> = ({ part, colour, nudge }) => {
  const [a, b] = part.at.map(holeAt);
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  if (part.kind === "WIRE") {
    // A slight bow, so wires lying along a row stay visible over it.
    const bow = Math.min(10, length * 0.12);
    const c = { x: (a.x + b.x) / 2 - ((b.y - a.y) / (length || 1)) * bow, y: (a.y + b.y) / 2 + ((b.x - a.x) / (length || 1)) * bow };
    const d = `M${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`;
    return (
      <>
        <path d={d} stroke="#0005" strokeWidth={5} fill="none" strokeLinecap="round" />
        <path d={d} stroke={colour} strokeWidth={3.4} fill="none" strokeLinecap="round" />
      </>
    );
  }
  const room = Math.max(8, length - 6);
  const value = part.value ?? 0;
  const text = part.kind === "D" ? "" : formatValue(value);
  let angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  const upsideDown = angle > 90 || angle <= -90;
  let body: React.ReactNode;
  if (part.kind === "R") {
    const w = Math.min(28, room);
    body = (
      <>
        <rect x={-w / 2} y={-4.5} width={w} height={9} rx={4} fill="#d9bd8b" stroke="#8a6d3b" strokeWidth={0.6} />
        {resistorBands(value).map(({ colour: c }, i) => (
          <rect key={i} x={-w / 2 + w * [0.16, 0.34, 0.52, 0.78][i]} y={-4.5} width={w * 0.09} height={9} fill={c} />
        ))}
      </>
    );
  } else if (part.kind === "C" && value >= 1e-6) {
    const w = Math.min(30, room);
    body = (
      <>
        <rect x={-w / 2} y={-6.5} width={w} height={13} rx={2} fill="#1d3b6e" stroke="#0c1c38" strokeWidth={0.6} />
        <rect x={w / 2 - w * 0.22} y={-6.5} width={w * 0.2} height={13} fill="#c8d2e4" />
        <Label x={w / 2 - w * 0.12} y={0} fill="#1d3b6e" size={8}>−</Label>
      </>
    );
  } else if (part.kind === "C") {
    const film = value >= 1e-9;
    const w = Math.min(film ? 24 : 16, room);
    body = film ? (
      <rect x={-w / 2} y={-6} width={w} height={12} rx={2} fill="#b3261e" stroke="#6d120d" strokeWidth={0.6} />
    ) : (
      <ellipse rx={w / 2} ry={6.5} fill="#d98a2b" stroke="#8a5413" strokeWidth={0.6} />
    );
  } else if (part.kind === "L") {
    const w = Math.min(30, room);
    body = (
      <>
        <rect x={-w / 2} y={-6} width={w} height={12} rx={5} fill="#3b7d4f" stroke="#1e4a2c" strokeWidth={0.6} />
        {[0.2, 0.35, 0.5, 0.65, 0.8].map((f) => (
          <line key={f} x1={-w / 2 + w * f} x2={-w / 2 + w * f} y1={-6} y2={6} stroke="#d58a4a" strokeWidth={1.6} />
        ))}
      </>
    );
  } else {
    const led = /^LED (\w+)/.exec(part.model ?? "")?.[1];
    const w = Math.min(20, room);
    const metal = /1N400|1N581|Zener/.test(part.model ?? "");
    body = led ? (
      <>
        <circle r={7} fill={led} fillOpacity={0.75} stroke="#0006" />
        <line x1={5} x2={5} y1={-5} y2={5} stroke="#fff" strokeWidth={1.4} />
      </>
    ) : (
      <>
        <rect x={-w / 2} y={-4} width={w} height={8} rx={2.5} fill={metal ? "#26262b" : "#d4722c"} stroke="#0006" strokeWidth={0.6} />
        <rect x={w / 2 - w * 0.28} y={-4} width={w * 0.14} height={8} fill={metal ? "#ddd" : "#111"} />
      </>
    );
  }
  const m = middle(part, nudge);
  const end = Math.min(9, length / 2);
  return (
    <>
      <path data-leads d={`M${a.x} ${a.y}L${m.x - m.ux * end} ${m.y - m.uy * end}L${m.x + m.ux * end} ${m.y + m.uy * end}L${b.x} ${b.y}`} stroke="#9aa0a6" strokeWidth={1.6} strokeLinejoin="round" fill="none" />
      <g transform={`translate(${m.x} ${m.y}) rotate(${angle})`}>
        {body}
        {text && part.kind !== "R" && (
          <g transform={upsideDown ? "rotate(180)" : undefined}>
            <Label x={part.kind === "C" && value >= 1e-6 ? (upsideDown ? 3 : -3) : 0} y={0}>{text}</Label>
          </g>
        )}
      </g>
    </>
  );
};

const centre = (points: Point[]): Point => ({
  x: (Math.min(...points.map((p) => p.x)) + Math.max(...points.map((p) => p.x))) / 2,
  y: (Math.min(...points.map((p) => p.y)) + Math.max(...points.map((p) => p.y))) / 2,
});

/** Parts with fixed legs. */
const Rigid: React.FC<{ part: Part }> = ({ part }) => {
  const legs = part.at.map(holeAt);
  const c = centre(legs);
  const top = parseHole(part.at[0])!.row <= "e";
  const shortModel = (part.model ?? "").replace(/ \(.*/, "");
  if (part.kind === "U")
    return (
      <>
        {legs.map((l, i) => (
          <rect key={i} x={l.x - 2} y={l.y - 3} width={4} height={6} fill="#b8bcc2" />
        ))}
        <rect x={c.x - 2 * P} y={c.y - P * 1.2} width={4 * P} height={P * 2.4} rx={2} fill="#1b1b1f" stroke="#000" />
        <path d={`M${c.x - 2 * P} ${c.y - 4} a4 4 0 0 1 0 8`} fill="#3b3b42" />
        <circle cx={c.x - 1.5 * P} cy={c.y + P * 0.8} r={1.8} fill="#777" />
        <Label x={c.x} y={c.y}>{shortModel}</Label>
      </>
    );
  if (part.kind === "POT") {
    const away = top ? -1 : 1;
    const y = c.y + away * P * 1.3;
    // 300° of travel, lug 1 end at the lower left.
    const turn = -150 + (part.pos ?? 0.5) * 300;
    return (
      <>
        {legs.map((l, i) => (
          <line key={i} x1={l.x} x2={l.x} y1={l.y} y2={y} stroke="#b8bcc2" strokeWidth={3} />
        ))}
        <circle cx={c.x} cy={y} r={P * 1.25} fill="#2d5fa8" stroke="#173761" />
        <circle cx={c.x} cy={y} r={P * 0.85} fill="#e8e4da" stroke="#0004" />
        <line x1={c.x} y1={y} x2={c.x} y2={y - P * 0.8} stroke="#111" strokeWidth={2} transform={`rotate(${turn} ${c.x} ${y})`} />
        <Label x={c.x} y={y + P * 0.45} fill="#111" size={5.5}>{part.name || formatValue(part.value ?? 0)}</Label>
      </>
    );
  }
  if (part.kind === "SW")
    return (
      <>
        <rect x={c.x - P * 1.5} y={c.y - P * 0.6} width={P * 3} height={P * 1.2} rx={2} fill="#59606b" stroke="#22262c" />
        <rect x={c.x + (part.pos ? 1 : -P - 1)} y={c.y - P * 0.35} width={P} height={P * 0.7} rx={2} fill="#eee" />
      </>
    );
  if (part.kind === "OPTO")
    return (
      <>
        <rect x={c.x - P * 1.9} y={c.y - P * 0.6} width={P * 3.8} height={P * 1.2} rx={3} fill="#1b1b1f" stroke="#000" />
        <Label x={c.x} y={c.y}>LED ▸ LDR</Label>
      </>
    );
  // TO-92: the legs read left to right with the flat side facing you, so it faces up when they run the other way.
  const turned = legs[0].x > legs[2].x;
  return (
    <>
      <path d={`M${c.x - P * 1.35} ${c.y + 5} h${P * 2.7} v-5 a${P * 1.35} ${P * 0.95} 0 0 0 ${-P * 2.7} 0 z`} transform={turned ? `rotate(180 ${c.x} ${c.y})` : undefined} fill="#1b1b1f" stroke="#000" strokeWidth={0.8} />
      <Label x={c.x} y={c.y + (turned ? 3 : -3)} size={6}>{shortModel}</Label>
    </>
  );
};

/** shortcut: three jacks a side fit in view; tighten or grow the view for more. */
const offBoardY = (part: Part, slot: number) => (part.kind === "BAT" ? 55 + slot * 80 : 175 + slot * 45);

/** Jacks and battery sit beside the board on flying leads. `slot` separates several of one kind. */
const OffBoard: React.FC<{ part: Part; slot: number }> = ({ part, slot }) => {
  const right = onRight(part);
  const x = right ? BOARD_W + 72 : -72;
  const y = offBoardY(part, slot);
  return (
    <>
      {part.at.map((h, i) => {
        const p = holeAt(h);
        const from = { x: x + (right ? -26 : 26), y: y + (i ? 9 : -9) };
        const bend = right ? -40 : 40;
        return (
          <path
            key={i}
            d={`M${from.x} ${from.y} C${from.x + bend} ${from.y} ${p.x - bend} ${p.y} ${p.x} ${p.y}`}
            stroke={i ? "#222" : part.kind === "BAT" ? "#d33" : "#e8a213"}
            strokeWidth={2.6}
            fill="none"
            strokeLinecap="round"
          />
        );
      })}
      {part.kind === "BAT" ? (
        <>
          <rect x={x - 28} y={y - 22} width={56} height={44} rx={4} fill="#26262b" stroke="#0008" />
          <rect x={x - 28} y={y - 22} width={16} height={44} rx={4} fill="#c8842a" />
          <Label x={x + 6} y={y} size={11}>{part.value} V</Label>
        </>
      ) : (
        <>
          <rect x={x - 28} y={y - 18} width={56} height={36} rx={4} fill="#8d939b" stroke="#3d4147" />
          <circle cx={x + (right ? 12 : -12)} cy={y} r={9} fill="#22252a" stroke="#d6d9dd" strokeWidth={2} />
          <Label x={x + (right ? -12 : 12)} y={y} fill="#111" size={7.5}>{part.kind === "IN" || part.kind === "OUT" ? part.kind : part.id}</Label>
        </>
      )}
    </>
  );
};

/** Glow behind a part, for the heatmap and the selected part, edged so neighbours stay apart. */
const Halo: React.FC<{ part: Part; slot: number; colour: string; nudge?: Nudge }> = ({ part, slot, colour, nudge }) => {
  if (isOffBoard(part)) return <rect x={(onRight(part) ? BOARD_W + 72 : -72) - 36} y={offBoardY(part, slot) - 22} width={72} height={44} rx={10} fill={colour} />;
  const legs = part.at.map(holeAt);
  if (KINDS[part.kind].shape === "leads") {
    const d = `M${[legs[0], middle(part, nudge), legs[1]].map((l) => `${l.x} ${l.y}`).join("L")}`;
    return <><path d={d} stroke={EDGE} strokeWidth={19.5} strokeLinecap="round" strokeLinejoin="round" fill="none" /><path d={d} stroke={colour} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" fill="none" /></>;
  }
  const c = centre(legs);
  if (part.kind === "POT") return <circle cx={c.x} cy={c.y + (parseHole(part.at[0])!.row <= "e" ? -1 : 1) * P * 1.3} r={P * 1.75} fill={colour} stroke={EDGE} strokeWidth={0.8} />;
  const [w, h] = part.kind === "U" ? [4.8, 3.4] : [part.at.length + 0.7, 2.2];
  return <rect x={c.x - (w * P) / 2} y={c.y - (h * P) / 2} width={w * P} height={h * P} rx={8} fill={colour} stroke={EDGE} strokeWidth={0.8} />;
};

const PartView: React.FC<{ part: Part; slot: number; wire: string; nudge?: Nudge }> = ({ part, slot, wire, nudge }) =>
  isOffBoard(part) ? (
    <OffBoard part={part} slot={slot} />
  ) : KINDS[part.kind].shape === "leads" ? (
    <Leaded part={part} colour={wire} nudge={nudge} />
  ) : (
    <Rigid part={part} />
  );

const isOffBoard = (p: Part) => p.kind === "BAT" || isJack(p.kind);
/** Signals leave on the right and arrive on the left. */
const onRight = (p: Part) => p.kind === "OUT" || p.kind === "SEND";
/** Chips at the bottom, then the other parts that can't move aside, then wires, with the small parts on top. */
const layer = (p: Part) => (isOffBoard(p) ? 0 : KINDS[p.kind].shape === "dip" ? 1 : KINDS[p.kind].shape === "row" ? 2 : p.kind === "WIRE" ? 3 : 4);

export const Board: React.FC<{
  circuit: Circuit;
  netlist: Netlist;
  /** The part being placed, if any. */
  tool: Kind | null;
  selected: string | null;
  hover: Hover;
  heat: Heat | null;
  progress: Progress | null;
  /** The parts of the section being pointed at; the rest step back. */
  only: Set<string> | null;
  /** Shrinks to fit beside the schematic. */
  narrow: boolean;
  surface: Surface;
  zoom: number;
  onPlace: (kind: Kind, holes: string[]) => void;
  onMove: (id: string, holes: string[]) => void;
  onSelect: (id: string | null) => void;
  onHover: (hover: Hover, at: { x: number; y: number }) => void;
}> = ({ circuit, netlist, tool, selected, hover, heat, progress, only, narrow, surface, zoom, onPlace, onMove, onSelect, onHover }) => {
  const { theme } = useTheme();
  const colors = getColors(theme);
  const svg = React.useRef<SVGSVGElement>(null);
  const [pointer, setPointer] = React.useState<string | null>(null);
  const [firstLead, setFirstLead] = React.useState<string | null>(null);
  const [drag, setDrag] = React.useState<{ id: string; lead: number | null; from: string; holes: string[] | null } | null>(null);
  React.useEffect(() => setFirstLead(null), [tool]);
  /** Turned over sideways, so left and right swap and the rows stay put. */
  const flipped = surface === "Perfboard, solder side";

  const step = progress?.current;
  // Read through a ref, so moving or editing the selected part doesn't scroll.
  const picked = React.useRef<Part>();
  picked.current = circuit.parts.find((p) => p.id === selected);
  React.useEffect(() => {
    const part = step ?? picked.current;
    if (!part || !svg.current) return;
    const c = centre(part.at.map(holeAt));
    scrollTo(svg.current, ((flipped ? BOARD_W - c.x : c.x) + SIDE) / (BOARD_W + 2 * SIDE), (c.y + 8) / (BOARD_H + 16), !step);
  }, [step, selected, zoom, flipped]);

  const toHole = (e: React.PointerEvent) => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const x = e.clientX * m.a + m.e;
    return nearestHole({ x: flipped ? BOARD_W - x : x, y: e.clientY * m.d + m.f });
  };
  const partUnder = (e: React.PointerEvent) => (e.target as Element).closest("[data-part]")?.getAttribute("data-part") ?? null;
  /** Every part at the pointer, topmost first, but a part's body before another's thin leads across it. */
  const stackUnder = (e: React.PointerEvent) =>
    document
      .elementsFromPoint(e.clientX, e.clientY)
      .sort((a, b) => Number(a.hasAttribute("data-leads")) - Number(b.hasAttribute("data-leads")))
      .map((el) => el.closest("[data-part]")?.getAttribute("data-part"))
      .filter((id, i, all): id is string => !!id && all.indexOf(id) === i);
  /** The part below the selected one, to select if this turns out to be a click and not a drag. */
  const below = React.useRef<{ id: string; x: number; y: number } | null>(null);

  /** Where the part being placed would go with the pointer at `hole`. */
  const landing = (hole: string | null): string[] | null => {
    if (!tool || !hole) return null;
    if (KINDS[tool].shape === "leads") return firstLead ? [firstLead, hole] : [hole];
    return footprint(tool, hole);
  };
  const ghost = drag ? drag.holes : landing(pointer);
  const ghostFits = !!ghost && isFree(circuit, ghost, drag?.id);

  const onPointerDown = (e: React.PointerEvent) => {
    const hole = toHole(e);
    if (tool) {
      const holes = landing(hole);
      if (!hole || !holes || !isFree(circuit, holes)) return;
      if (KINDS[tool].shape === "leads" && !firstLead) return setFirstLead(hole);
      setFirstLead(null);
      return onPlace(tool, holes);
    }
    const lead = (e.target as Element).getAttribute("data-lead");
    const stack = lead !== null ? [] : stackUnder(e);
    // The selected part keeps hold when something covers it, so it can be dragged from there.
    const again = !!selected && stack.includes(selected);
    const id = lead !== null || again ? selected : stack[0] ?? null;
    below.current = again && stack.length > 1 ? { id: stack[(stack.indexOf(selected!) + 1) % stack.length], x: e.clientX, y: e.clientY } : null;
    onSelect(id);
    const part = circuit.parts.find((p) => p.id === id);
    if (!part || (isOffBoard(part) && lead === null)) return;
    // An end moves on its own whether or not the part was selected, so that dragging it there and back changes nothing.
    const end = lead !== null ? Number(lead) : part.at.indexOf(hole ?? "");
    const from = lead !== null ? part.at[end] : hole;
    if (!from) return;
    svg.current!.setPointerCapture(e.pointerId);
    const single = end >= 0 && KINDS[part.kind].shape === "leads";
    setDrag({ id: part.id, lead: single ? end : null, from, holes: null });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const hole = toHole(e);
    setPointer(hole);
    if (drag) {
      const part = circuit.parts.find((p) => p.id === drag.id);
      if (!part || !hole) return;
      const holes = drag.lead !== null ? part.at.map((h, i) => (i === drag.lead ? hole : h)) : shifted(part.at, drag.from, hole);
      setDrag({ ...drag, holes: hole === drag.from ? null : holes });
      return onHover(null, { x: 0, y: 0 });
    }
    const id = tool ? null : partUnder(e);
    const net = hole ? netlist.strips[stripOf(hole)] : undefined;
    onHover(id ? { part: id } : net !== undefined ? { net } : null, { x: e.clientX, y: e.clientY });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (drag?.holes && ghostFits) onMove(drag.id, drag.holes);
    else if (!drag?.holes && below.current && Math.hypot(e.clientX - below.current.x, e.clientY - below.current.y) < 4) onSelect(below.current.id);
    below.current = null;
    setDrag(null);
  };

  const plus = plusRails(netlist);
  const hotPart = hover && "part" in hover ? hover.part : null;
  const hotNet = hover && "net" in hover ? hover.net : null;
  const selectedPart = circuit.parts.find((p) => p.id === selected);
  const parts = [...circuit.parts].sort((a, b) => layer(a) - layer(b));
  const nudge = React.useMemo(() => nudges(circuit.parts), [circuit.parts]);
  const here = (p: Part) => !progress || progress.placed.has(p.id);
  /** Wires go with the section when they join its parts to something, other than power. */
  const inside = new Set(only ? netlist.parts.filter((p) => only.has(p.id)).flatMap((p) => p.nets).filter((n) => n !== 0 && !plus.includes(n)) : []);
  const shown = (p: Part) => !only || only.has(p.id) || (p.kind === "WIRE" && inside.has(netlist.strips[stripOf(p.at[0])]));
  const slots: Record<string, number> = {};
  const perf = surface !== "Breadboard";
  const soldered = perf ? joints(parts.filter(here)) : {};
  const under = (strip: string) => {
    const [a, b] = soldered[strip].map(holeAt);
    return `M${a.x} ${a.y}L${b.x} ${b.y}`;
  };
  /** Lettering on the board. */
  const print = perf ? "#e6f2ea" : EDGE;
  parts.forEach((p) => (slots[p.id] = isOffBoard(p) ? parts.filter((o) => isOffBoard(o) && onRight(o) === onRight(p) && (o.kind === "BAT") === (p.kind === "BAT")).indexOf(p) : 0));

  const solder = (
    <g style={{ pointerEvents: "none" }}>
      {Object.keys(soldered).map((strip) => (
        <g key={strip} strokeLinecap="round">
          <path d={under(strip)} stroke={heat?.nets ? EDGE : "#0e3d23"} strokeWidth={heat?.nets ? 12 : 4.6} />
          <path d={under(strip)} stroke={heat?.nets ? shade(heat.nets[netlist.strips[strip]] ?? 0) : "#c3c9ce"} strokeWidth={heat?.nets ? 11 : 3} />
        </g>
      ))}
      {parts.filter((p) => perf && here(p)).map((p) => p.at.map((h) => <circle key={h} cx={holeAt(h).x} cy={holeAt(h).y} r={4.6} fill="#d3d8dc" stroke="#7d858b" strokeWidth={0.7} />))}
    </g>
  );
  const holes = (
    <g style={{ pointerEvents: "none" }}>
      {HOLES.map((h) => {
        const { x, y } = holeAt(h);
        const hot = hotNet !== null && netlist.strips[stripOf(h)] === hotNet;
        if (perf) return hot && <circle key={h} cx={x} cy={y} r={4.6} fill="none" stroke="#fff" strokeWidth={1.8} />;
        const s = hot ? 7 : 4.6;
        return <rect key={h} x={x - s / 2} y={y - s / 2} width={s} height={s} rx={1} fill={hot ? colors.primary : "#5b574b"} />;
      })}
    </g>
  );

  return (
    <svg
      ref={svg}
      viewBox={`${-SIDE} -8 ${BOARD_W + 2 * SIDE} ${BOARD_H + 16}`}
      role="img"
      aria-label={`${surface}: ${circuit.name}`}
      style={{ display: "block", width: `${zoom * 100}%`, minWidth: (narrow ? 640 : 900) * zoom, touchAction: tool || selected ? "none" : "auto", cursor: tool ? "crosshair" : "default" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerLeave={() => {
        setPointer(null);
        onHover(null, { x: 0, y: 0 });
      }}
    >
      <style>{".mirrored text { transform: scaleX(-1); transform-box: fill-box; transform-origin: center; }"}</style>
      <g className={flipped ? "mirrored" : undefined} transform={flipped ? `translate(${BOARD_W} 0) scale(-1 1)` : undefined}>
      {perf ? (
        <>
          <rect x={-MARGIN} width={BOARD_W + 2 * MARGIN} height={BOARD_H} rx={3} fill="#1f7a4a" stroke="#0e3d23" />
          {[-MARGIN / 2, BOARD_W + MARGIN / 2].map((x) => [1, 20].map((y) => <circle key={`${x} ${y}`} cx={x} cy={y * P} r={6} fill={colors.surface} stroke="#0e3d23" />))}
          <path d={PADS} fill="#c08a3e" />
          <path d={DRILLED} fill="#0b2415" />
        </>
      ) : (
        <>
          <rect width={BOARD_W} height={BOARD_H} rx={6} fill="#efece2" stroke="#b9b4a3" />
          <rect y={ROW_Y.e * P + P} width={BOARD_W} height={P} fill="#d9d5c6" />
          {[[0.4, "#d33"], [2.6, "#2456c9"], [18.4, "#2456c9"], [20.6, "#d33"]].map(([y, colour]) => (
            <line key={y} x1={P / 2} x2={BOARD_W - P / 2} y1={Number(y) * P} y2={Number(y) * P} stroke={String(colour)} />
          ))}
        </>
      )}
      {Array.from({ length: COLUMNS }, (_, i) => i + 1)
        .filter((c) => c === 1 || c % 5 === 0)
        .map((c) => (
          <Label key={c} x={c * P} y={(perf ? 0.35 : 3.7) * P} fill={print}>{c}</Label>
        ))}
      {ALL_ROWS.map((r) => (
        <Label key={r} x={P * (perf ? 0.2 : 0.35)} y={ROW_Y[r] * P} fill={print}>{r.length === 2 ? r[1].replace("-", "−") : r}</Label>
      ))}
      {!flipped && solder}
      {heat?.nets && !perf &&
        Object.keys(netlist.strips).map((strip) => {
          const fill = shade(heat.nets![netlist.strips[strip]] ?? 0);
          const rail = ROW_Y[strip];
          return rail !== undefined ? (
            <rect key={strip} x={P / 2} y={rail * P - 5.5} width={BOARD_W - P} height={11} rx={4} fill={fill} stroke={EDGE} strokeWidth={0.7} />
          ) : (
            <rect key={strip} x={Number(strip.slice(1)) * P - 5.5} y={ROW_Y[strip[0] === "t" ? "a" : "f"] * P - 5.5} width={11} height={4 * P + 11} rx={4} fill={fill} stroke={EDGE} strokeWidth={0.7} />
          );
        })}
      {!flipped && holes}
      {heat?.parts && parts.filter((p) => heat.parts![p.id] !== undefined && here(p)).map((p) => <Halo key={p.id} part={p} slot={slots[p.id]} colour={shade(heat.parts![p.id])} nudge={nudge[p.id]} />)}
      {selectedPart && !drag && (
        <g opacity={0.65} style={{ pointerEvents: "none" }}>
          <Halo part={selectedPart} slot={slots[selectedPart.id]} colour={colors.primary} nudge={nudge[selectedPart.id]} />
        </g>
      )}
      {parts.map((p) => {
        const slot = slots[p.id];
        const lit = p.id === selected || p.id === hotPart || p.id === progress?.current.id;
        const net = netlist.strips[stripOf(p.at[0])] ?? -1;
        const wire = heat?.nets ? shade(heat.nets[net] ?? 0) : heat ? "#a8a498" : wireColour(p, net, plus);
        return (
          <g
            key={p.id}
            data-part={p.id}
            opacity={!shown(p) ? (flipped ? GHOST / 2 : GHOST) : !here(p) ? (flipped ? 0 : GHOST) : drag?.id === p.id && drag.holes ? 0.35 : flipped && !isOffBoard(p) ? (lit ? 0.7 : 0.3) : 1}
            style={{ cursor: tool ? "crosshair" : "grab", filter: lit ? `drop-shadow(0 0 2.5px ${colors.primary}) drop-shadow(0 0 1px ${colors.primary})` : undefined, pointerEvents: tool ? "none" : undefined }}
          >
            <g opacity={heat && p.kind !== "WIRE" ? 0.6 : 1} style={{ filter: heat && p.kind !== "WIRE" ? "grayscale(1)" : undefined }}>
              <PartView part={p} slot={slot} wire={wire} nudge={nudge[p.id]} />
            </g>
          </g>
        );
      })}
      {flipped && solder}
      {flipped && holes}
      {!tool &&
        !drag &&
        selectedPart?.at.map((h, i) => {
          const { x, y } = holeAt(h);
          return <circle key={h} data-lead={i} cx={x} cy={y} r={5} fill={colors.primary} stroke="#fff" strokeWidth={1.2} style={{ cursor: "move" }} />;
        })}
      {progress?.current.at.map((h) => {
        const { x, y } = holeAt(h);
        return <circle key={h} cx={x} cy={y} r={6} fill="none" stroke={colors.primary} strokeWidth={2.2} style={{ pointerEvents: "none" }} />;
      })}
      {ghost?.map((h, i) => {
        const { x, y } = holeAt(h);
        return <circle key={i} cx={x} cy={y} r={5} fill="none" stroke={ghostFits ? colors.success : colors.danger} strokeWidth={2} style={{ pointerEvents: "none" }} />;
      })}
      {ghost?.length === 2 && (
        <line
          x1={holeAt(ghost[0]).x} y1={holeAt(ghost[0]).y} x2={holeAt(ghost[1]).x} y2={holeAt(ghost[1]).y}
          stroke={ghostFits ? colors.success : colors.danger} strokeDasharray="4 3" strokeWidth={2} style={{ pointerEvents: "none" }}
        />
      )}
      </g>
    </svg>
  );
};
