import React from "react";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { COLUMNS, Netlist, PITCH, ROW_Y, boardOf, columnsOf, footprint, isFree, joints, parseHole, placeOf, plusRails, stripOf } from "./netlist";
import { resistorBands } from "./colourCode";
import { fits, movedTogether, picksOf } from "./group";
import { Heat, shade } from "./heat";
import { Moving, moment, useMotion } from "./motion";
import { Circuit, KINDS, Kind, Part, formatValue, inStep, isJack, isChip, pinInfo } from "./parts";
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

/** The width that shows all of a drawing in its box, `ratio` times as wide as it's tall, unless that's too small to read. The box says how tall it is in `--tall`. */
export const fitted = (ratio: number, least: number, zoom: number) => `calc(max(min(100%, ${ratio} * var(--tall)), ${least}px) * ${zoom})`;

export type Hover = { part: string } | { net: number } | null;

/** Hole spacing in drawing units. */
const P = 14;
const BOARD_H = 21 * P;
const SIDE = 120;
/** Parts keep their holes on both. A perfboard's pads join nothing, so there the strips in use become wires underneath. */
export const SURFACES = ["Breadboard", "Perfboard", "Perfboard, solder side"] as const;
export type Surface = typeof SURFACES[number];
/** Every pad of the even grid, including the rows a breadboard leaves out, as circles in one path. */
const padsOf = (columns: number) => Array.from({ length: columns * 20 }, (_, i) => `M${((i % columns) + 1) * P - 4.2} ${(Math.floor(i / columns) + 1) * P}a4.2 4.2 0 1 0 8.4 0a4.2 4.2 0 1 0-8.4 0`).join("");
const drilledOf = (columns: number) => Array.from({ length: columns * 20 }, (_, i) => `M${((i % columns) + 1) * P - 2} ${(Math.floor(i / columns) + 1) * P}a2 2 0 1 0 4 0a2 2 0 1 0-4 0`).join("");
/** Bare board either side of the pads, where the mounting holes go. */
const MARGIN = 1.6 * P;
const EDGE = "#8b8674";

type Point = { x: number; y: number };
const holeAt = (hole: string): Point => {
  if (hole[0] === "~") {
    const [x, y] = hole.slice(1).split(",").map(Number);
    return { x, y };
  }
  const [x, y] = placeOf(hole);
  return { x: x * P, y: y * P };
};
const ALL_ROWS = Object.keys(ROW_Y);
const RAILS = ALL_ROWS.filter((r) => r.length === 2);
const holesOf = (columns: number) => ALL_ROWS.flatMap((row) => Array.from({ length: columns }, (_, i) => `${row}${i + 1}`));

const nearestHole = ({ x, y }: Point, columns: number): string | null => {
  const board = Math.min(boardOf(columns), Math.max(0, Math.floor(y / P / PITCH)));
  const [across, down] = [Math.round(x / P), y / P - board * PITCH];
  const row = ALL_ROWS.reduce((best, r) => (Math.abs(ROW_Y[r] - down) < Math.abs(ROW_Y[best] - down) ? r : best));
  return across >= 1 && across <= COLUMNS && Math.abs(ROW_Y[row] - down) < 0.8 ? `${row}${board * COLUMNS + across}` : null;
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
        <circle r={7} fill={led} stroke="#0006" />
        <circle r={7} fill="#000" opacity={0.35} />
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
  if (part.kind === "ARD") {
    const [left, right] = [c.x - P * 7.6, c.x + P * 7.6];
    const names = pinInfo(part).map(({ name }) => ({ ground: "GND", reset: "RST", "5 V": "5V", "3.3 V": "3V3" }[name] ?? name.replace(/ \(.*/, "")));
    return (
      <>
        <rect x={left} y={c.y - P * 1.25} width={right - left} height={P * 2.5} rx={2} fill="#0b6e8a" stroke="#053846" />
        <rect x={right - P * 1.1} y={c.y - P * 0.55} width={P * 1.5} height={P * 1.1} rx={1} fill="#c3c7cc" stroke="#777" />
        <rect x={c.x - P * 1.6} y={c.y - P * 0.5} width={P * 1.6} height={P} rx={1} fill="#1b1b1f" />
        <Label x={c.x + P * 2.6} y={c.y} size={6}>{shortModel}</Label>
        {legs.map((l, i) => (
          <React.Fragment key={i}>
            <circle cx={l.x} cy={l.y} r={2.2} fill="#d9b54a" />
            <Label x={l.x} y={l.y + (l.y > c.y ? -5.5 : 5.5)} size={4.6}>{names[i]}</Label>
          </React.Fragment>
        ))}
      </>
    );
  }
  if (isChip(part.kind)) {
    const half = part.at.length / 4;
    return (
      <>
        {legs.map((l, i) => (
          <rect key={i} x={l.x - 2} y={l.y - 3} width={4} height={6} fill="#b8bcc2" />
        ))}
        <rect x={c.x - half * P} y={c.y - P * 1.2} width={2 * half * P} height={P * 2.4} rx={2} fill="#1b1b1f" stroke="#000" />
        <path d={`M${c.x - half * P} ${c.y - 4} a4 4 0 0 1 0 8`} fill="#3b3b42" />
        <circle cx={c.x - (half - 0.5) * P} cy={c.y + P * 0.8} r={1.8} fill="#777" />
        <Label x={c.x} y={c.y}>{shortModel}</Label>
      </>
    );
  }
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
        {/* A real one is sealed. The window is there to see the light by. */}
        <rect x={c.x - P * 1.6} y={c.y - P * 0.42} width={P * 3.2} height={P * 0.84} rx={2} fill="#33333b" />
        <circle cx={(legs[0].x + legs[1].x) / 2} cy={c.y} r={P * 0.32} fill="#7a1f1f" stroke="#c66" strokeWidth={0.6} />
        <rect x={(legs[2].x + legs[3].x) / 2 - P * 0.42} y={c.y - P * 0.32} width={P * 0.84} height={P * 0.64} rx={P * 0.3} fill="#d9b98a" />
        <path d={`M${(legs[2].x + legs[3].x) / 2 - P * 0.28} ${c.y - 2} h${P * 0.56} v2 h${-P * 0.56} v2 h${P * 0.56}`} fill="none" stroke="#8a4b1c" strokeWidth={0.9} />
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

/** Room under a board for the jacks of send and return loops. The gap to the next board leaves as much. */
const LOOPS = 56;
/** Where the jacks and batteries are drawn: beside the board, but sends and returns below it, next to their own loop. */
function placesOf(parts: Part[], width: number): Record<string, Point> {
  const places: Record<string, Point> = {};
  const on = (p: Part) => boardOf(parseHole(p.at[0])!.col);
  parts.filter((p) => isOffBoard(p) && !isLoop(p)).forEach((p) => {
    const slot = parts.filter((o) => isOffBoard(o) && !isLoop(o) && on(o) === on(p) && onRight(o) === onRight(p) && (o.kind === "BAT") === (p.kind === "BAT")).indexOf(p);
    places[p.id] = { x: onRight(p) ? width + 72 : -72, y: on(p) * PITCH * P + (p.kind === "BAT" ? 55 + slot * 80 : 175 + slot * 45) };
  });
  const next: number[] = [];
  parts.filter(isLoop).sort((a, b) => holeAt(a.at[0]).x - holeAt(b.at[0]).x).forEach((p) => {
    places[p.id] = { x: Math.max(next[on(p)] ?? 0, holeAt(p.at[0]).x), y: on(p) * PITCH * P + BOARD_H + LOOPS - 24 };
    next[on(p)] = places[p.id].x + 62;
  });
  return places;
}

/** A jack or battery on its flying leads. */
const OffBoard: React.FC<{ part: Part; place: Point }> = ({ part, place: { x, y } }) => {
  const right = onRight(part);
  const loop = isLoop(part);
  return (
    <>
      {part.at.map((h, i) => {
        const p = holeAt(h);
        const from = loop ? { x: x + (i ? 9 : -9), y: y - 16 } : { x: x + (right ? -26 : 26), y: y + (i ? 9 : -9) };
        const bend = right ? -40 : 40;
        return (
          <path
            key={i}
            d={loop ? `M${from.x} ${from.y} C${from.x} ${from.y - 20} ${p.x} ${p.y + 20} ${p.x} ${p.y}` : `M${from.x} ${from.y} C${from.x + bend} ${from.y} ${p.x - bend} ${p.y} ${p.x} ${p.y}`}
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
const Halo: React.FC<{ part: Part; place: Point; colour: string; nudge?: Nudge }> = ({ part, place, colour, nudge }) => {
  if (isOffBoard(part)) return <rect x={place.x - 36} y={place.y - 22} width={72} height={44} rx={10} fill={colour} />;
  const legs = part.at.map(holeAt);
  if (KINDS[part.kind].shape === "leads") {
    const d = `M${[legs[0], middle(part, nudge), legs[1]].map((l) => `${l.x} ${l.y}`).join("L")}`;
    return <><path d={d} stroke={EDGE} strokeWidth={19.5} strokeLinecap="round" strokeLinejoin="round" fill="none" /><path d={d} stroke={colour} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" fill="none" /></>;
  }
  const c = centre(legs);
  if (part.kind === "POT") return <circle cx={c.x} cy={c.y + (parseHole(part.at[0])!.row <= "e" ? -1 : 1) * P * 1.3} r={P * 1.75} fill={colour} stroke={EDGE} strokeWidth={0.8} />;
  const [w, h] = isChip(part.kind) ? [part.at.length / 2 + 0.8, 3.4] : [part.at.length + 0.7, 2.2];
  return <rect x={c.x - (w * P) / 2} y={c.y - (h * P) / 2} width={w * P} height={h * P} rx={8} fill={colour} stroke={EDGE} strokeWidth={0.8} />;
};

const PartView: React.FC<{ part: Part; place: Point; wire: string; nudge?: Nudge }> = ({ part, place, wire, nudge }) =>
  isOffBoard(part) ? (
    <OffBoard part={part} place={place} />
  ) : KINDS[part.kind].shape === "leads" ? (
    <Leaded part={part} colour={wire} nudge={nudge} />
  ) : (
    <Rigid part={part} />
  );

const isOffBoard = (p: Part) => p.kind === "BAT" || isJack(p.kind);
const isLoop = (p: Part) => p.kind === "SEND" || p.kind === "RET";
/** Signals leave on the right and arrive on the left. */
const onRight = (p: Part) => p.kind === "OUT" || p.kind === "SEND";
/** Chips at the bottom, then the other parts that can't move aside, then wires, with the small parts on top. */
const layer = (p: Part) => (isOffBoard(p) ? 0 : KINDS[p.kind].shape === "dip" ? 1 : KINDS[p.kind].shape === "row" ? 2 : p.kind === "WIRE" ? 3 : 4);

/** A part as the board shows it, on its own, for a button. Outlined, as the black ones would be lost on a dark one. */
export const PartIcon: React.FC<{ part: Part }> = ({ part }) => {
  const right = onRight(part);
  const at = isLoop(part) ? ["~-9,-60", "~9,-60"] : isOffBoard(part) ? [`~${right ? -60 : 60},-9`, `~${right ? -60 : 60},9`] : KINDS[part.kind].shape === "leads" ? ["~-28,0", "~28,0"] : footprint(part.kind, "a2")!;
  const { x, y } = centre(isOffBoard(part) ? [{ x: 0, y: 0 }] : at.map(holeAt));
  const wide = part.kind === "ARD" ? 220 : 64;
  return (
    <svg viewBox={`${x - wide / 2} ${y - 26 - (part.kind === "POT" ? P * 0.9 : 0)} ${wide} 52`} aria-hidden style={{ filter: "drop-shadow(0 0 0.5px #bbb) drop-shadow(0 0 0.5px #bbb)" }}>
      <PartView part={{ ...part, at }} place={{ x: 0, y: 0 }} wire={WIRES[1]} />
    </svg>
  );
};

export const Board: React.FC<{
  circuit: Circuit;
  netlist: Netlist;
  /** The part being placed, if any. */
  tool: Kind | null;
  /** Which piece of a kit the tool is, as two may be of a kind. */
  piece?: string;
  selected: string | null;
  /** What's selected together, as group.ts has it, when it's more than one part or only one end of a wire. */
  picks: string[];
  hover: Hover;
  heat: Heat | null;
  progress: Progress | null;
  /** The parts of the section being pointed at; the rest step back. */
  only: Set<string> | null;
  /** How brightly the LEDs shine, 0–1. The ones left out are dark. */
  glow: Record<string, number>;
  surface: Surface;
  zoom: number;
  onPlace: (kind: Kind, holes: string[]) => void;
  onMove: (parts: Part[]) => void;
  onSelect: (id: string | null) => void;
  /** Drawing a box round some parts, or clicking with Shift, or with Cmd or Ctrl for all of a kind. `add`: along with those picked already. */
  onPick: (picks: string[], add: boolean) => void;
  onHover: (hover: Hover, at: { x: number; y: number }) => void;
  /** Whether to show how the board got from what it was to this. */
  moving: boolean;
  onMoved: () => void;
}> = ({ moving, onMoved, circuit, netlist, tool, piece, selected, picks, hover, heat, progress, only, glow, surface, zoom, onPlace, onMove, onSelect, onPick, onHover }) => {
  const { theme } = useTheme();
  const colors = getColors(theme);
  const svg = React.useRef<SVGSVGElement>(null);
  const columns = columnsOf(circuit.parts, tool === "ARD" ? KINDS.ARD.pins.length / 2 : undefined);
  const boardW = (COLUMNS + 1) * P;
  const boards = Array.from({ length: columns / COLUMNS }, (_, i) => i);
  const last = boards.length - 1;
  const height = last * PITCH * P + BOARD_H + 16 + (circuit.parts.some((p) => isLoop(p) && boardOf(parseHole(p.at[0])!.col) === last) ? LOOPS : 0);
  const drawn = React.useMemo(() => ({ holes: holesOf(columns), pads: padsOf(COLUMNS), drilled: drilledOf(COLUMNS) }), [columns]);
  const [pointer, setPointer] = React.useState<string | null>(null);
  const [firstLead, setFirstLead] = React.useState<string | null>(null);
  /** `next`: the parts as they'd be if it were let go here. */
  const [drag, setDrag] = React.useState<{ id: string; lead: number | null; picks: string[]; from: string; next: Part[] | null } | null>(null);
  /** A box being drawn round some parts, corner to corner. */
  const [lasso, setLasso] = React.useState<{ from: Point; to: Point } | null>(null);
  React.useEffect(() => setFirstLead(null), [tool, piece]);
  /** Turned over sideways, so left and right swap and the rows stay put. */
  const flipped = surface === "Perfboard, solder side";

  const step = progress?.current;
  // Read through a ref, so moving or editing the selected part doesn't scroll.
  const picked = React.useRef<Part>();
  picked.current = circuit.parts.find((p) => p.id === selected);
  React.useEffect(() => {
    const part = step ?? picked.current;
    // With the pointer on the drawing, that's where to look.
    if (!part || !svg.current || svg.current.parentElement!.matches(":hover")) return;
    const c = centre(part.at.map(holeAt));
    scrollTo(svg.current, ((flipped ? boardW - c.x : c.x) + SIDE) / (boardW + 2 * SIDE), (c.y + 8) / height, !step);
  }, [step, selected, zoom, flipped, boardW, height]);

  // Brings a section, or a group selected some other way than on here, into view.
  const together = picks.join(" ");
  React.useEffect(() => {
    const holes = circuit.parts.flatMap((p) => (only ? (only.has(p.id) ? p.at : []) : p.at.filter((_, i) => picks.includes(p.id) || picks.includes(`${p.id}:${i}`))));
    if (!holes.length || !svg.current) return;
    const c = centre(holes.map(holeAt));
    scrollTo(svg.current, ((flipped ? boardW - c.x : c.x) + SIDE) / (boardW + 2 * SIDE), (c.y + 8) / height, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- editing the circuit shouldn't scroll
  }, [only, together]);

  const spotAt = (e: React.PointerEvent): Point => {
    const m = svg.current!.getScreenCTM()!.inverse();
    const x = e.clientX * m.a + m.e;
    return { x: flipped ? boardW - x : x, y: e.clientY * m.d + m.f };
  };
  const toHole = (e: React.PointerEvent) => nearestHole(spotAt(e), columns);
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

  /** With no tool, a wire can still be pulled out of a rail. */
  const placing = tool ?? (firstLead ? "WIRE" : null);
  /** Where the part being placed would go with the pointer at `hole`. */
  const landing = (hole: string | null): string[] | null => {
    if (!placing || !hole) return null;
    if (KINDS[placing].shape === "leads") return firstLead ? [firstLead, hole] : [hole];
    return footprint(placing, hole, columns);
  };
  const moved = drag?.next?.filter((p) => !circuit.parts.includes(p)) ?? [];
  const ghost = drag ? moved.flatMap((p) => p.at.filter((h, i) => h !== circuit.parts.find((o) => o.id === p.id)!.at[i])) : landing(pointer);
  const ghostFits = drag ? !!drag.next && fits(circuit.parts, drag.next) : !!ghost && isFree(circuit, ghost);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button && !e.ctrlKey) return;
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
    const held = (id: string) => picks.includes(id) || picks.includes(`${id}:0`) || picks.includes(`${id}:1`);
    const [add, alike] = [e.shiftKey, e.metaKey || e.ctrlKey];
    const id = lead !== null || (again && !add && !alike) ? selected : (!add && !alike && stack.find(held)) || (stack[0] ?? null);
    if (!id && e.pointerType !== "touch") {
      svg.current!.setPointerCapture(e.pointerId);
      const spot = spotAt(e);
      // Right on the hole, so that boxes can still be drawn from beside it.
      if (hole && /[+-]/.test(hole) && !add && !alike && isFree(circuit, [hole]) && Math.hypot(spot.x - holeAt(hole).x, spot.y - holeAt(hole).y) < 5) return setFirstLead(hole);
      return setLasso({ from: spotAt(e), to: spotAt(e) });
    }
    const part = circuit.parts.find((p) => p.id === id);
    if (part && alike) return onPick(circuit.parts.filter((p) => p.kind === part.kind).map((p) => p.id), add);
    const near = lead !== null ? Number(lead) : part?.at.indexOf(hole ?? "") ?? -1;
    /** What was clicked, which for a wire may be just the end. */
    const pick = part?.kind === "WIRE" && near >= 0 ? `${part.id}:${near}` : id;
    if (part && add) return onPick([pick!], true);
    if (part && hole && held(pick!)) {
      svg.current!.setPointerCapture(e.pointerId);
      return setDrag({ id: part.id, lead: null, picks, from: hole, next: null });
    }
    below.current = again && stack.length > 1 ? { id: stack[(stack.indexOf(selected!) + 1) % stack.length], x: e.clientX, y: e.clientY } : null;
    onSelect(id);
    if (!part || (isOffBoard(part) && lead === null)) return;
    // An end moves on its own whether or not the part was selected, so that dragging it there and back changes nothing.
    const from = lead !== null ? part.at[near] : hole;
    if (!from) return;
    svg.current!.setPointerCapture(e.pointerId);
    const single = near >= 0 && KINDS[part.kind].shape === "leads";
    setDrag({ id: part.id, lead: single ? near : null, picks: picksOf([part.id], circuit.parts), from, next: null });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (lasso) return setLasso({ ...lasso, to: spotAt(e) });
    const hole = toHole(e);
    setPointer(hole);
    if (drag) {
      if (!hole) return;
      const next = drag.lead !== null ? circuit.parts.map((p) => (p.id === drag.id ? { ...p, at: p.at.map((h, i) => (i === drag.lead ? hole : h)) } : p)) : movedTogether(circuit.parts, drag.picks, drag.from, hole, columns);
      setDrag({ ...drag, next: hole === drag.from ? null : next });
      return onHover(null, { x: 0, y: 0 });
    }
    const id = tool ? null : partUnder(e);
    const net = hole ? netlist.strips[stripOf(hole)] : undefined;
    onHover(id ? { part: id } : net !== undefined ? { net } : null, { x: e.clientX, y: e.clientY });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (lasso) {
      const [[x1, x2], [y1, y2]] = [[lasso.from.x, lasso.to.x], [lasso.from.y, lasso.to.y]].map((ends) => ends.sort((a, b) => a - b));
      const within = ({ x, y }: Point) => x >= x1 && x <= x2 && y >= y1 && y <= y2;
      const found = circuit.parts.filter(here).flatMap((p) => {
        if (p.kind === "WIRE") return p.at.flatMap((h, i) => (within(holeAt(h)) ? [`${p.id}:${i}`] : []));
        return within(isOffBoard(p) ? places[p.id] : KINDS[p.kind].shape === "leads" ? middle(p, nudge[p.id]) : centre(p.at.map(holeAt))) ? [p.id] : [];
      });
      setLasso(null);
      if (found.length) onPick(found, e.shiftKey);
      else if (!e.shiftKey) onSelect(null);
      return;
    }
    if (firstLead) {
      const hole = toHole(e);
      const pulled = hole !== firstLead;
      // With a tool, letting go where it began leaves the other end for a second click.
      if (!tool || (pulled && hole)) setFirstLead(null);
      if (placing && hole && pulled && isFree(circuit, [firstLead, hole])) onPlace(placing, [firstLead, hole]);
      else if (!tool && !pulled) onSelect(null);
      return;
    }
    if (drag?.next && ghostFits) onMove(drag.next);
    // A click on one of a group, rather than a drag, is for that one.
    else if (drag && !drag.next && drag.picks === picks && toHole(e) === drag.from) onSelect(drag.id);
    else if (!drag?.next && below.current && Math.hypot(e.clientX - below.current.x, e.clientY - below.current.y) < 4) onSelect(below.current.id);
    below.current = null;
    setDrag(null);
  };

  const plus = plusRails(netlist);
  const hotPart = hover && "part" in hover ? hover.part : null;
  const hotNet = hover && "net" in hover ? hover.net : null;
  const selectedPart = circuit.parts.find((p) => p.id === selected);
  const motion = useMotion(circuit.parts, moving, onMoved);
  const going = motion?.filter(({ change }) => change.how === "out").map(({ change }) => change.from!) ?? [];
  const parts = [...inStep(circuit.parts), ...going].sort((a, b) => layer(a) - layer(b));
  const midway: Record<string, Moving> = {};
  motion?.forEach(({ change, t }) => (midway[(change.to ?? change.from!).id] = moment(change, t, holeAt)));
  const nudge = React.useMemo(() => nudges(circuit.parts), [circuit.parts]);
  const here = (p: Part) => !progress || progress.placed.has(p.id);
  /** Wires go with the section when they join its parts to something, other than by a rail. */
  const inside = new Set(only ? netlist.parts.filter((p) => only.has(p.id)).flatMap((p) => p.nets).filter((n) => n !== 0 && !plus.includes(n) && n !== netlist.strips["b+"]) : []);
  const legsIn = new Set(only ? circuit.parts.filter((p) => only.has(p.id)).flatMap((p) => p.at.map(stripOf)) : []);
  const shown = (p: Part) => !only || only.has(p.id) || (p.kind === "WIRE" && (inside.has(netlist.strips[stripOf(p.at[0])]) || p.at.some((h) => !/[+-]/.test(h) && legsIn.has(stripOf(h)))));
  const places = placesOf(parts, boardW);
  const landed = drag?.next ? placesOf(drag.next, boardW) : places;
  const perf = surface !== "Breadboard";
  const soldered = perf ? joints(parts.filter(here)) : [];
  const under = (ends: [string, string]) => {
    const [a, b] = ends.map(holeAt);
    return `M${a.x} ${a.y}L${b.x} ${b.y}`;
  };
  /** Lettering on the board. */
  const print = perf ? "#e6f2ea" : EDGE;

  const solder = (
    <g style={{ pointerEvents: "none" }}>
      {soldered.map(({ strip, ends }) => (
        <g key={ends.join()} strokeLinecap="round">
          <path d={under(ends)} stroke={heat?.nets ? EDGE : "#0e3d23"} strokeWidth={heat?.nets ? 12 : 4.6} />
          <path d={under(ends)} stroke={heat?.nets ? shade(heat.nets[netlist.strips[strip]] ?? 0) : "#c3c9ce"} strokeWidth={heat?.nets ? 11 : 3} />
        </g>
      ))}
      {parts.filter((p) => perf && here(p)).map((p) => p.at.map((h) => <circle key={h} cx={holeAt(h).x} cy={holeAt(h).y} r={4.6} fill="#d3d8dc" stroke="#7d858b" strokeWidth={0.7} />))}
    </g>
  );
  const holes = (
    <g style={{ pointerEvents: "none" }}>
      {drawn.holes.map((h) => {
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
      viewBox={`${-SIDE} -8 ${boardW + 2 * SIDE} ${height}`}
      role="img"
      aria-label={`${surface}: ${circuit.name}`}
      style={{ display: "block", width: fitted((boardW + 2 * SIDE) / height, 640, zoom), flexShrink: 0, margin: "auto", touchAction: tool || selected || picks.length ? "none" : "auto", cursor: tool ? "crosshair" : "default" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        setDrag(null);
        setLasso(null);
        setFirstLead(null);
      }}
      // Ctrl-click opens a menu on a Mac.
      onContextMenu={(e) => e.ctrlKey && e.preventDefault()}
      onPointerLeave={() => {
        setPointer(null);
        onHover(null, { x: 0, y: 0 });
      }}
    >
      <style>{".mirrored text { transform: scaleX(-1); transform-box: fill-box; transform-origin: center; }"}</style>
      <g className={flipped ? "mirrored" : undefined} transform={flipped ? `translate(${boardW} 0) scale(-1 1)` : undefined}>
      {/* The rails carry on from board to board. */}
      {last > 0 && RAILS.filter((r) => netlist.strips[r] !== undefined).map((r, i) => {
        const net = netlist.strips[r];
        const x = boardW + 5 + i * 5;
        return (
          <g key={r} fill="none" strokeWidth={2.4} strokeLinejoin="round" stroke={heat?.nets ? shade(heat.nets[net] ?? 0) : net === 0 ? colors.textMuted : plus.includes(net) ? "#d33" : "#e8a213"}>
            <path d={`M${x} ${ROW_Y[r] * P}V${(ROW_Y[r] + last * PITCH) * P}${boards.map((b) => `M${boardW - P / 2} ${(ROW_Y[r] + b * PITCH) * P}H${x}`).join("")}`} />
          </g>
        );
      })}
      {boards.map((b) => (
      <g key={b} transform={`translate(0 ${b * PITCH * P})`}>
      {perf ? (
        <>
          <rect x={-MARGIN} width={boardW + 2 * MARGIN} height={BOARD_H} rx={3} fill="#1f7a4a" stroke="#0e3d23" />
          {[-MARGIN / 2, boardW + MARGIN / 2].map((x) => [1, 20].map((y) => <circle key={`${x} ${y}`} cx={x} cy={y * P} r={6} fill={colors.surface} stroke="#0e3d23" />))}
          <path d={drawn.pads} fill="#c08a3e" />
          <path d={drawn.drilled} fill="#0b2415" />
        </>
      ) : (
        <>
          <rect width={boardW} height={BOARD_H} rx={6} fill="#efece2" stroke="#b9b4a3" />
          <rect y={ROW_Y.e * P + P} width={boardW} height={P} fill="#d9d5c6" />
          {[[0.4, "#d33"], [2.6, "#2456c9"], [18.4, "#2456c9"], [20.6, "#d33"]].map(([y, colour]) => (
            <line key={y} x1={P / 2} x2={boardW - P / 2} y1={Number(y) * P} y2={Number(y) * P} stroke={String(colour)} />
          ))}
        </>
      )}
      {Array.from({ length: COLUMNS }, (_, i) => i + 1)
        .filter((c) => c === 1 || c % 5 === 0)
        .map((c) => (
          <Label key={c} x={c * P} y={(perf ? 0.35 : 3.7) * P} fill={print}>{b * COLUMNS + c}</Label>
        ))}
      {ALL_ROWS.map((r) => (
        <Label key={r} x={P * (perf ? 0.2 : 0.35)} y={ROW_Y[r] * P} fill={print}>{r.length === 2 ? r[1].replace("-", "−") : r}</Label>
      ))}
      </g>
      ))}
      {!flipped && solder}
      {heat?.nets && !perf &&
        Object.keys(netlist.strips).map((strip) => {
          const fill = shade(heat.nets![netlist.strips[strip]] ?? 0);
          const rail = ROW_Y[strip];
          const top = holeAt(`${strip[0] === "t" ? "a" : "f"}${strip.slice(1)}`.replace(/[+-]$/, "1"));
          return rail !== undefined ? (
            <React.Fragment key={strip}>
              {boards.map((b) => <rect key={b} x={P / 2} y={(rail + b * PITCH) * P - 5.5} width={boardW - P} height={11} rx={4} fill={fill} stroke={EDGE} strokeWidth={0.7} />)}
            </React.Fragment>
          ) : (
            <rect key={strip} x={top.x - 5.5} y={top.y - 5.5} width={11} height={4 * P + 11} rx={4} fill={fill} stroke={EDGE} strokeWidth={0.7} />
          );
        })}
      {!flipped && holes}
      {heat?.parts && parts.filter((p) => heat.parts![p.id] !== undefined && here(p)).map((p) => <Halo key={p.id} part={p} place={places[p.id]} colour={shade(heat.parts![p.id])} nudge={nudge[p.id]} />)}
      {selectedPart && !drag && !motion && (
        <g opacity={0.65} style={{ pointerEvents: "none" }}>
          <Halo part={selectedPart} place={places[selectedPart.id]} colour={colors.primary} nudge={nudge[selectedPart.id]} />
        </g>
      )}
      {!motion && (
        <g opacity={0.65} style={{ pointerEvents: "none" }}>
          {parts.filter((p) => picks.includes(p.id)).map((p) => <Halo key={p.id} part={p} place={places[p.id]} colour={colors.primary} nudge={nudge[p.id]} />)}
        </g>
      )}
      {parts.map((p) => {
        const m = midway[p.id];
        const c = m && (m.scale !== 1 ? centre(p.at.map(holeAt)) : { x: 0, y: 0 });
        const lit = m?.active || p.id === selected || picks.includes(p.id) || p.id === hotPart || p.id === progress?.current.id;
        const net = netlist.strips[stripOf(p.at[0])] ?? -1;
        const wire = heat?.nets ? shade(heat.nets[net] ?? 0) : heat ? "#a8a498" : wireColour(p, net, plus);
        return (
          <g
            key={p.id}
            data-part={p.id}
            opacity={!shown(p) ? (flipped ? GHOST / 2 : GHOST) : !here(p) ? (flipped ? 0 : GHOST) : moved.some((o) => o.id === p.id) ? 0.35 : flipped && !isOffBoard(p) ? (lit ? 0.7 : 0.3) : 1}
            style={{ cursor: tool ? "crosshair" : "grab", filter: lit ? `drop-shadow(0 0 2.5px ${colors.primary}) drop-shadow(0 0 1px ${colors.primary})` : undefined, pointerEvents: tool ? "none" : undefined }}
          >
            <g opacity={heat && p.kind !== "WIRE" ? 0.6 : 1} style={{ filter: heat && p.kind !== "WIRE" ? "grayscale(1)" : undefined }}>
              {m ? (
                <g opacity={m.opacity} transform={`translate(${c.x} ${c.y - m.lift * P}) scale(${m.scale}) translate(${-c.x} ${-c.y})`}>
                  <PartView part={m.part} place={places[p.id]} wire={wire} nudge={nudge[p.id]} />
                </g>
              ) : (
                <PartView part={p} place={places[p.id]} wire={wire} nudge={nudge[p.id]} />
              )}
            </g>
          </g>
        );
      })}
      {/* The light is over everything near it. From underneath, the board hides it. */}
      {!flipped && !motion && parts.filter((p) => glow[p.id] && shown(p) && here(p)).map((p) => {
        const sealed = p.kind === "OPTO";
        const { x, y } = sealed ? centre(p.at.slice(0, 2).map(holeAt)) : middle(p, nudge[p.id]);
        const colour = sealed ? "red" : /^LED (\w+)/.exec(p.model!)![1];
        return (
          <g key={p.id} opacity={glow[p.id]} style={{ pointerEvents: "none", transition: "opacity 50ms linear" }}>
            <radialGradient id={`glow-${colour}`}>
              <stop offset="0.25" stopColor={colour} stopOpacity={0.85} />
              <stop offset="1" stopColor={colour} stopOpacity={0} />
            </radialGradient>
            <circle cx={x} cy={y} r={sealed ? 13 : 30} fill={`url(#glow-${colour})`} />
            <circle cx={x} cy={y} r={sealed ? 4.5 : 7} fill={colour} />
            <circle cx={x} cy={y} r={sealed ? 2.4 : 4} fill="#fff" opacity={0.85} />
          </g>
        );
      })}
      {flipped && solder}
      {flipped && holes}
      {!tool &&
        !drag &&
        !motion &&
        selectedPart?.at.map((h, i) => {
          const { x, y } = holeAt(h);
          return <circle key={h} data-lead={i} cx={x} cy={y} r={5} fill={colors.primary} stroke="#fff" strokeWidth={1.2} style={{ cursor: "move" }} />;
        })}
      {/* Only the ends of wires that are selected, as the other may be staying behind. */}
      {!motion && parts.flatMap((p) => p.at.filter((_, i) => picks.includes(`${p.id}:${i}`)).map((h) => {
        const { x, y } = holeAt(h);
        return <circle key={`${p.id} ${h}`} cx={x} cy={y} r={5} fill={colors.primary} stroke="#fff" strokeWidth={1.2} style={{ pointerEvents: "none" }} />;
      }))}
      <g opacity={0.7} style={{ pointerEvents: "none" }}>
        {moved.map((p) => <PartView key={p.id} part={p} place={landed[p.id]} wire={wireColour(p, netlist.strips[stripOf(circuit.parts.find((o) => o.id === p.id)!.at[0])] ?? -1, plus)} />)}
      </g>
      {progress?.current.at.map((h) => {
        const { x, y } = holeAt(h);
        return <circle key={h} cx={x} cy={y} r={6} fill="none" stroke={colors.primary} strokeWidth={2.2} style={{ pointerEvents: "none" }} />;
      })}
      {ghost?.map((h, i) => {
        const { x, y } = holeAt(h);
        return <circle key={i} cx={x} cy={y} r={5} fill="none" stroke={ghostFits ? colors.success : colors.danger} strokeWidth={2} style={{ pointerEvents: "none" }} />;
      })}
      {!drag && ghost?.length === 2 && (
        <line
          x1={holeAt(ghost[0]).x} y1={holeAt(ghost[0]).y} x2={holeAt(ghost[1]).x} y2={holeAt(ghost[1]).y}
          stroke={ghostFits ? colors.success : colors.danger} strokeDasharray="4 3" strokeWidth={2} style={{ pointerEvents: "none" }}
        />
      )}
      {lasso && (
        <rect
          x={Math.min(lasso.from.x, lasso.to.x)} y={Math.min(lasso.from.y, lasso.to.y)} width={Math.abs(lasso.to.x - lasso.from.x)} height={Math.abs(lasso.to.y - lasso.from.y)}
          fill={colors.primary} fillOpacity={0.15} stroke={colors.primary} strokeWidth={1.5} strokeDasharray="5 4" style={{ pointerEvents: "none" }}
        />
      )}
      </g>
    </svg>
  );
};
