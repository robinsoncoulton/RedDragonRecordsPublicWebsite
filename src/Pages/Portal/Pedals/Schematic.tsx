import React from "react";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { GHOST, Hover, Progress, fitted, scrollTo } from "./Board";
import { Heat, shade } from "./heat";
import { Netlist, plusRails, stripOf } from "./netlist";
import { BJTS, JFETS, OPAMPS, isP } from "./library";
import { KINDS, Kind, Part, formatValue, isJack, isChip, pinInfo } from "./parts";
import { Drawing, Grip, Layout, Symbol, drawSchematic, layoutOf, moved } from "./layout";

/** For a part with some legs still to join. */
const PARTLY = { dark: "#86efac", light: "#3fae6a" };

/** On each tspan: the site sets a font size on every element, so it isn't inherited. */
const TEXT = { fontSize: 1.05 };

/** Line art in grid units; pins are where layout.ts puts them. */
const Shape: React.FC<{ s: Symbol; ink: string }> = ({ s, ink }) => {
  const { kind, model } = s.part;
  if (s.shape === "across" || s.shape === "upright") {
    // Drawn lying down, first lead on the left.
    const lead = (from: number) => <path d={`M-2 0H${-from}M${from} 0H2`} />;
    if (kind === "R") return <>{lead(1.4)}<path d="M-1.4 0l.23-.6l.47 1.2l.47-1.2l.47 1.2l.47-1.2l.47 1.2l.22-.6" /></>;
    if (kind === "L") return <>{lead(1.4)}<path d="M-1.4 0a.47.6 0 0 1 .93 0a.47.6 0 0 1 .94 0a.47.6 0 0 1 .93 0" /></>;
    if (kind === "C") {
      const polar = (s.part.value ?? 0) >= 1e-6;
      return <>{lead(0.25)}<path d={`M-.25-.9V.9${polar ? "M.55-.9Q-.05 0 .55.9" : "M.25-.9V.9"}`} />{polar && <path d="M-1.2-.8h.6M-.9-1.1v.6" />}</>;
    }
    if (kind === "BAT") return <>{lead(0.6)}<path d="M-.6-1V1M-.2-.5V.5M.2-1V1M.6-.5V.5" /></>;
    return (
      <>
        {lead(0.6)}
        <path d="M-.6-.7V.7L.6 0Z" fill={ink} />
        <path d={model?.startsWith("Zener") ? "M.9-.9L.6-.7V.7L.3.9" : "M.6-.7V.7"} />
        {model?.startsWith("LED") && <path d="M0-1l.6-.7m-.35.02l.35-.02l-.02.35M.6-.85l.6-.7m-.35.02l.35-.02l-.02.35" />}
      </>
    );
  }
  switch (s.shape) {
    case "transistor": {
      if (kind === "Q") {
        const pnp = BJTS[model ?? ""]?.pnp;
        return (
          <>
            <circle r={1.5} cx={0.3} />
            <path d="M-2 0H-.4M-.4-.9V.9M-.4-.4L1-1.3V-2M-.4.4L1 1.3V2" />
            <path d={pnp ? "M-.1.6l.75.05l-.35.5Z" : "M.95 1.27l-.8-.1l.4-.6Z"} fill={ink} />
          </>
        );
      }
      const p = JFETS[model ?? ""]?.p;
      return kind === "J" ? (
        <>
          <circle r={1.5} cx={0.3} />
          <path d="M-2 0H0M0-.95V.95M0-.7H1V-2M0 .7H1V2" />
          <path d={p ? "M-1 0l.7-.35v.7Z" : "M-.05 0l-.7-.35v.7Z"} fill={ink} />
        </>
      ) : (
        <>
          <circle r={1.5} cx={0.3} />
          <path d="M-2 0H-.5M-.5-.8V.8M-.2-1V-.5M-.2-.25V.25M-.2.5V1M-.2-.75H1V-2M-.2.75H1V2M-.2 0H1V.75" />
          <path d={isP(model) ? "M.45 0l-.6-.3v.6Z" : "M-.15 0l.6-.3v.6Z"} fill={ink} />
        </>
      );
    }
    case "pot":
      return <><path d="M0-2V-1.4l-.6.23l1.2.47l-1.2.47l1.2.47l-1.2.47l1.2.47l-.6.22V2M2 0H.8" /><path d="M.65 0l.7-.35v.7Z" fill={ink} /></>;
    case "switch":
      return <><path d={`M0-2V-1.1M0 2V1.1M2 0H1.2M1.2 0L.1 ${s.part.pos ? -0.95 : 0.95}`} /><circle r={0.15} cy={-1} /><circle r={0.15} cy={1} /><circle r={0.15} cx={1.2} /></>;
    case "opamp":
      return <><path d="M-2-2V2L2 0ZM-3-1H-2M-3 1H-2M2 0H3M-1.6-1h.6M-1.6 1h.6M-1.3.7v.6" />{s.unit !== "B" && <path d="M0-2V-1M0 2V1" />}{s.trimmed && <path d="M1-.5V-1H3M1 .5V1H3" />}</>;
    case "chip": {
      const half = KINDS[s.part.kind].pins.length / 2;
      return (
        <>
          <rect x={-3} y={-half} width={6} height={half * 2} />
          <g transform={s.flipX ? "scale(-1 1)" : undefined} fill={ink} stroke="none">
            {Array.from({ length: half * 2 }, (_, i) => i + 1).map((pin) => {
              const left = (pin <= half) !== s.flipX;
              return <text key={pin} x={left ? -2.7 : 2.7} y={(pin <= half ? pin * 2 - 1 - half : half * 3 + 1 - pin * 2) + 0.35} textAnchor={left ? "start" : "end"} style={{ fontSize: 0.95 }}>{s.part.kind === "ARD" ? pinInfo(s.part)[pin - 1].name.replace(/ \(.*/, "") : pin}</text>;
            })}
          </g>
        </>
      );
    }
    case "opto":
      return <><rect x={-3} y={-2.6} width={6} height={5.2} strokeDasharray=".3 .25" /><path d="M-3-2H-2V2H-3M3-2H2V-1.1M3 2H2V1.1M1.6-1.1h.8v2.2h-.8ZM-.8-.4l1.4-.3m-.4-.15l.4.15l-.25.3M-.8.4l1.4-.3m-.4-.15l.4.15l-.25.3" /><path d="M-2.6-.5h1.2L-2 .5Z" fill={ink} /><path d="M-2.6.5h1.2" /></>;
    default:
      return <><circle r={0.8} cx={-0.8} /><circle r={0.25} cx={-0.8} /><path d="M-.55 0H2M0 .5V2M-.45.7Q-.2.5 0 .5" /></>;
  }
};

const SHAPES: Partial<Record<Kind, Symbol["shape"]>> = { Q: "transistor", J: "transistor", M: "transistor", POT: "pot", SW: "switch", OPTO: "opto", IN: "jack", OUT: "jack", SEND: "jack", RET: "jack" };
/** A part's symbol on its own, for a button. */
export const SymbolIcon: React.FC<{ part: Part }> = ({ part }) => {
  const { kind, model } = part;
  const shape = isChip(kind) ? (OPAMPS[model ?? ""] ? "opamp" : "chip") : SHAPES[kind] ?? "across";
  const flipX = kind === "OUT" || kind === "SEND";
  return (
    <svg viewBox={shape === "chip" ? `-5 ${-KINDS[kind].pins.length / 2 - 0.2} 10 ${KINDS[kind].pins.length + 0.4}` : "-3.2 -2.7 6.4 5.4"} aria-hidden fill="none" stroke="currentColor" strokeWidth={0.2} strokeLinecap="round" strokeLinejoin="round">
      {kind === "WIRE" ? (
        <><path d="M-2 0H2" /><circle cx={-2} r={0.35} fill="currentColor" /><circle cx={2} r={0.35} fill="currentColor" /></>
      ) : (
        <g transform={flipX ? "scale(-1 1)" : undefined}>
          <Shape s={{ part: { ...part, nets: [] }, unit: "", shape, x: 0, y: 0, flipX: false, flipY: false }} ink="currentColor" />
        </g>
      )}
    </svg>
  );
};

/** Where the name and value go: above lying parts, beside standing ones. */
function labelSpot(s: Symbol): { x: number; y: number; anchor: "middle" | "start" | "end" } {
  if (s.shape === "across") return { x: 0, y: -2, anchor: "middle" };
  if (s.shape === "jack") return { x: s.flipX ? 1 : -1, y: -2, anchor: "middle" };
  if (s.shape === "opamp") return { x: s.flipX ? -1.1 : 1.1, y: -2.7, anchor: s.flipX ? "end" : "start" };
  if (s.shape === "chip") return { x: 0, y: -KINDS[s.part.kind].pins.length / 2 - 1.4, anchor: "middle" };
  if (s.shape === "opto") return { x: 0, y: -3.1, anchor: "middle" };
  if (s.shape === "pot" || s.shape === "switch") return s.flipX ? { x: 1, y: -0.5, anchor: "start" } : { x: -1, y: -0.5, anchor: "end" };
  if (s.shape === "transistor" && s.flipX) return { x: -2, y: -0.8, anchor: "end" };
  return { x: s.shape === "transistor" ? 2 : 1.1, y: -0.5, anchor: "start" };
}

interface Drag {
  grip: Grip;
  /** Where the pointer went down, in pixels. */
  x: number;
  y: number;
  from: Layout;
  box: Drawing["box"];
  /** Set once it has moved. */
  now?: Layout;
}
/** A box being drawn round some parts, corner to corner in the drawing's own units. */
interface Lasso {
  from: [number, number];
  to: [number, number];
}

const NONE: string[] = [];

export const Schematic: React.FC<{
  name: string;
  netlist: Netlist;
  selected: string | null;
  /** Ids of the parts selected together, when it's more than one. */
  picks?: string[];
  hover: Hover;
  heat: Heat | null;
  progress: Progress | null;
  /** The parts of the section being pointed at; the rest step back. */
  only: Set<string> | null;
  /** Connections to show as done. */
  made?: Set<number>;
  /** Parts to show as joined up, and whether every leg is. */
  placed?: Map<string, boolean>;
  /** Colours for the parts of each section. */
  tints?: Map<string, string>;
  zoom: number;
  /** Changes to where things are drawn that aren't saved yet. */
  layout: Layout | undefined;
  onArrange: (layout: Layout) => void;
  onSelect: (id: string | null) => void;
  /** Drawing a box round some parts, or clicking with Shift, or with Cmd or Ctrl for all of a kind. `add`: along with those picked already. */
  onPick: (ids: string[], add: boolean) => void;
  onHover: (hover: Hover, at: { x: number; y: number }) => void;
}> = ({ name, netlist, selected, picks = NONE, hover, heat, progress, only, made, placed, tints, zoom, layout, onArrange, onSelect, onPick, onHover }) => {
  const { theme } = useTheme();
  const colors = getColors(theme);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [lasso, setLasso] = React.useState<Lasso | null>(null);
  const drawing = React.useMemo(() => drawSchematic(netlist, drag?.now ?? layout), [netlist, layout, drag?.now]);
  // The view stays put during a drag, or the drawing would slide under the pointer.
  const [l, t, w, h] = drag?.box ?? drawing.box;
  /** Whatever the heatmap isn't about steps back. */
  const casing = theme !== "dark"; // white on a light page needs an outline
  const quiet = heat ? colors.textMuted : colors.text;
  const battery = netlist.parts.find((p) => p.kind === "BAT");
  const plus = plusRails(netlist);
  const colour = (net: number) => (net === wiring || (hover && "net" in hover && hover.net === net) ? colors.primary : heat?.nets ? shade(heat.nets[net] ?? 0) : made?.has(net) ? colors.success : quiet);
  const seen = (id: string) => ((!progress || progress.placed.has(id)) && (!only || only.has(id)) ? 1 : GHOST);
  /** A shared line appears once it joins two parts that are on the board. */
  const joined = (net: number) => (netlist.parts.filter((p) => seen(p.id) === 1 && p.nets.includes(net)).length > (progress || only ? 1 : 0) ? 1 : GHOST);
  const svg = React.useRef<SVGSVGElement>(null);
  const current = progress?.current;
  React.useEffect(() => {
    const s = drawing.symbols.find((x) => x.part.id === (current?.id ?? selected));
    // With the pointer on the drawing, that's where to look.
    if (s && svg.current && !drag && !svg.current.parentElement!.matches(":hover")) scrollTo(svg.current, (s.x - drawing.box[0]) / drawing.box[2], (s.y - drawing.box[1]) / drawing.box[3], !current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- dropping a part shouldn't scroll
  }, [current, selected, netlist, zoom]);
  const together = picks.join(" ");
  React.useEffect(() => {
    const block = drawing.symbols.filter((s) => picks.includes(s.part.id));
    if (!block.length || !svg.current) return;
    const [x, y] = [block.reduce((sum, s) => sum + s.x, 0) / block.length, block.reduce((sum, s) => sum + s.y, 0) / block.length];
    scrollTo(svg.current, (x - drawing.box[0]) / drawing.box[2], (y - drawing.box[1]) / drawing.box[3], true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- moving them shouldn't scroll
  }, [together]);
  /** Which connection a jumper wire makes. */
  const wiring = current?.kind === "WIRE" ? netlist.strips[stripOf(current.at[0])] : -1;
  const over = (target: Hover) => ({
    onPointerMove: (e: React.PointerEvent) => !drag && onHover(target, { x: e.clientX, y: e.clientY }),
    onPointerLeave: () => onHover(null, { x: 0, y: 0 }),
  });
  const grab = (grip: Grip) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button && !e.ctrlKey) return;
      let held = grip;
      if ("part" in grip) {
        const { part } = grip;
        const kind = netlist.parts.find((p) => p.id === part)?.kind;
        if (e.metaKey || e.ctrlKey) return onPick(netlist.parts.filter((p) => p.kind === kind).map((p) => p.id), e.shiftKey);
        if (e.shiftKey) return onPick([part], true);
        if (picks.includes(part)) held = { part, with: picks };
      }
      svg.current!.setPointerCapture(e.pointerId);
      setDrag({ grip: held, x: e.clientX, y: e.clientY, from: layoutOf(netlist, drawing), box: drawing.box });
    },
  });
  const spotAt = (e: React.PointerEvent): [number, number] => {
    const m = svg.current!.getScreenCTM()!;
    return [(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d];
  };
  const onDrag = (e: React.PointerEvent) => {
    if (lasso) return setLasso({ ...lasso, to: spotAt(e) });
    if (!drag) return;
    const m = svg.current!.getScreenCTM()!;
    const [dx, dy] = [Math.round((e.clientX - drag.x) / m.a), Math.round((e.clientY - drag.y) / m.d)];
    if (!drag.now && !dx && !dy) return;
    onHover(null, { x: 0, y: 0 });
    setDrag({ ...drag, now: moved(drag.from, netlist, drag.grip, dx, dy) });
  };
  const onDrop = (e: React.PointerEvent) => {
    if (lasso) {
      const [[x1, x2], [y1, y2]] = [0, 1].map((i) => [lasso.from[i], lasso.to[i]].sort((a, b) => a - b));
      setLasso(null);
      const inside = drawing.symbols.filter((s) => s.x >= x1 && s.x <= x2 && s.y >= y1 && s.y <= y2).map((s) => s.part.id);
      if (inside.length) onPick(inside, e.shiftKey);
      else if (!e.shiftKey) onSelect(null);
      return;
    }
    if (drag?.now) onArrange(drag.now);
    // Captured pointers click the drawing rather than the part, so select it here.
    // On one being built from, selecting a part picks it up to place, so only a click does.
    if (drag && "part" in drag.grip && !(drag.now && (drag.grip.with || placed))) onSelect(drag.grip.part);
    setDrag(null);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    const part = selected ?? picks[0];
    if (!step || !part || !drawing.symbols.some((s) => s.part.id === part || picks.includes(s.part.id))) return;
    e.preventDefault();
    onArrange(moved(layoutOf(netlist, drawing), netlist, picks.length ? { part, with: picks } : { part }, step[0], step[1]));
  };
  const path = (points: [number, number][]) => `M${points.map((p) => p.join(" ")).join("L")}`;
  return (
    <svg
      ref={svg}
      viewBox={`${l} ${t} ${w} ${h}`}
      role="img"
      aria-label={`Schematic: ${name}`}
      style={{ display: "block", width: fitted(w / h, 0, zoom), flexShrink: 0, margin: "auto", userSelect: "none", WebkitUserSelect: "none" }}
      fill="none"
      strokeWidth={0.16}
      strokeLinecap="round"
      strokeLinejoin="round"
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerDown={(e) => {
        if (e.target !== svg.current || e.button) return;
        // A finger scrolls instead.
        if (e.pointerType === "touch") return onSelect(null);
        svg.current.setPointerCapture(e.pointerId);
        setLasso({ from: spotAt(e), to: spotAt(e) });
      }}
      // Ctrl-click opens a menu on a Mac.
      onContextMenu={(e) => e.ctrlKey && e.preventDefault()}
      onPointerMove={onDrag}
      onPointerUp={onDrop}
      onPointerCancel={() => {
        setDrag(null);
        setLasso(null);
      }}
    >
      {(drag || layout) && (
        <>
          <pattern id="schematic-grid" x={-0.5} y={-0.5} width={1} height={1} patternUnits="userSpaceOnUse">
            <circle cx={0.5} cy={0.5} r={0.06} fill={colors.textMuted} />
          </pattern>
          <rect x={Math.floor(l)} y={Math.floor(t)} width={w + 1} height={h + 1} fill="url(#schematic-grid)" opacity={0.5} pointerEvents="none" />
        </>
      )}
      {drawing.wires.map((wire, i) => (
        <g key={i} opacity={wire.net === wiring ? 1 : wire.part ? seen(wire.part) : joined(wire.net)} {...over({ net: wire.net })} {...((wire.lead || !wire.part) && { ...grab(wire.lead ?? { net: wire.net }), style: { cursor: wire.lead ? "ns-resize" : "ew-resize", touchAction: "none" } })}>
          {casing && heat?.nets && <path d={path(wire.points)} stroke={colors.textMuted} strokeWidth={0.62} />}
          <path d={path(wire.points)} stroke={colour(wire.net)} strokeWidth={hover && "net" in hover && hover.net === wire.net ? 0.3 : heat?.nets ? 0.45 : undefined} />
          <path d={path(wire.points)} stroke="transparent" strokeWidth={0.9} />
        </g>
      ))}
      {drawing.clashes.map((c, i) => (
        <path key={i} d={path(c)} stroke={colors.danger} strokeWidth={0.5} pointerEvents="none" />
      ))}
      {drawing.dots.map((d, i) => (
        <circle key={i} opacity={joined(d.net)} cx={d.at[0]} cy={d.at[1]} r={heat?.nets ? 0.5 : 0.28} fill={colour(d.net)} />
      ))}
      {drawing.power.map((p, i) => (
        <g key={i} opacity={seen(p.part)} transform={`translate(${p.at.join(" ")})`} stroke={casing && p.net === 0 && colour(0) !== colors.primary ? quiet : colour(p.net)} {...over({ net: p.net })}>
          {p.net === 0 ? (
            <path d={p.up ? "M0 0V-.4M-.9-.4H.9M-.55-.75H.55M-.2-1.1H.2" : "M0 0V.4M-.9.4H.9M-.55.75H.55M-.2 1.1H.2"} />
          ) : (
            <>
              <path d={p.up ? "M0 0V-.3M-.6-.3H.6" : "M0 0V.3M-.6.3H.6"} />
              <text y={p.up ? -0.6 : 1.4} textAnchor="middle" fill={colour(p.net)} stroke="none" style={{ fontSize: 1 }}>{battery && plus.includes(p.net) ? `+${battery.value} V` : "Bias"}</text>
            </>
          )}
        </g>
      ))}
      {drawing.symbols.map((s) => {
        const chosen = s.part.id === selected || picks.includes(s.part.id);
        const lit = chosen || s.part.id === current?.id || (hover && "part" in hover && hover.part === s.part.id);
        const level = heat?.parts?.[s.part.id];
        // Before being selected, which has its own box: a part just put down is both.
        const good = placed?.get(s.part.id);
        const tint = lit && good === undefined ? undefined : tints?.get(s.part.id);
        const ink = tint ? tint : good ? colors.success : good === false ? PARTLY[theme] : lit ? colors.primary : level !== undefined ? shade(level) : quiet;
        const spot = labelSpot(s);
        const { part } = s;
        const detail = part.name || (part.model && KINDS[part.kind].unit === undefined ? part.model.replace(/ \(.*/, "") : isJack(part.kind) || !part.value ? "" : formatValue(part.value, KINDS[part.kind].unit));
        const lying = s.shape === "across" || s.shape === "opto" || s.shape === "jack";
        const turn = s.shape === "upright" ? (s.flipY ? "rotate(-90)" : "rotate(90)") : `scale(${s.flipX ? -1 : 1} ${s.flipY ? -1 : 1})`;
        return (
          <g
            key={part.id + s.unit}
            opacity={seen(part.id)}
            transform={`translate(${s.x} ${s.y})`}
            stroke={ink}
            strokeWidth={level !== undefined ? 0.35 : undefined}
            style={{ cursor: drag ? "grabbing" : "grab", touchAction: "none" }}
            {...grab({ part: part.id, unit: s.unit })}
            {...over({ part: part.id })}
          >
            <rect x={-2.4} y={-2.4} width={4.8} height={4.8} rx={0.8} fill={chosen ? colors.primary : "transparent"} fillOpacity={0.25} stroke={chosen ? colors.primary : "none"} strokeWidth={0.16} />
            {casing && level !== undefined && (
              <g transform={turn} stroke={colors.textMuted} strokeWidth={0.55}>
                <Shape s={s} ink={colors.textMuted} />
              </g>
            )}
            <g transform={turn}>
              <Shape s={s} ink={ink} />
            </g>
            <text textAnchor={spot.anchor} fill={tint ? tint : good ? colors.success : good === undefined && lit && !chosen ? colors.primary : colors.text} stroke="none">
              <tspan x={spot.x} y={spot.y} style={TEXT}>{part.kind === "IN" ? "Guitar" : part.kind === "OUT" ? "Out" : part.id + s.unit}{lying && detail ? ` ${detail}` : ""}</tspan>
              {!lying && detail ? <tspan x={spot.x} dy={1.3} style={TEXT}>{detail}</tspan> : null}
            </text>
          </g>
        );
      })}
      {lasso && (
        <rect
          x={Math.min(lasso.from[0], lasso.to[0])} y={Math.min(lasso.from[1], lasso.to[1])} width={Math.abs(lasso.to[0] - lasso.from[0])} height={Math.abs(lasso.to[1] - lasso.from[1])}
          fill={colors.primary} fillOpacity={0.12} stroke={colors.primary} strokeDasharray="0.6 0.5" pointerEvents="none"
        />
      )}
    </svg>
  );
};
