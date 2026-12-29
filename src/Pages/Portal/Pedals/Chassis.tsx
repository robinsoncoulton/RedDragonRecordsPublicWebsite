import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { isLed } from "./heat";
import { Part, firstHalf } from "./parts";

const CREAM = "#f4ead2";
const INK = "#1b1512";

/** An enamelled metal box, the same in light and dark mode. */
const Box = styled.section`
  position: relative;
  padding: ${designTokens.spacing.lg} ${designTokens.spacing.md};
  color: ${CREAM};
  text-align: center;
  border: 1px solid #3d0a0a;
  border-radius: 14px;
  background: linear-gradient(160deg, #a32a26, #7c1717 55%, #5d0f10);
  box-shadow: inset 0 2px 2px rgba(255, 255, 255, 0.3), inset 0 -5px 8px rgba(0, 0, 0, 0.4), 0 5px 12px rgba(0, 0, 0, 0.45);

  h2 {
    /* Clear of the padlock. */
    margin: 0 40px ${designTokens.spacing.md};
    font-size: ${designTokens.fontSize.md};
    color: inherit;
  }
  > div {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: ${designTokens.spacing.md} ${designTokens.spacing.sm};
  }
`;
/** One thing on the outside of the pedal. Unlocked, it's something to drag instead of to use. */
const Fixed = styled.div`
  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  &[tabindex] {
    cursor: grab;
    touch-action: none;
    border-radius: ${designTokens.radius.sm};
    outline: 1px dashed ${CREAM};
    outline-offset: 2px;
  }
  &[tabindex] > * {
    pointer-events: none;
  }
  &[tabindex]:focus-visible {
    outline: 2px solid ${CREAM};
  }
`;
const Light = styled.span`
  display: grid;
  justify-items: center;
  gap: ${designTokens.spacing.xs};
  min-width: 30px;
  padding: ${designTokens.spacing.xs};
  font-size: ${designTokens.fontSize.xs};
  font-weight: bold;

  i {
    position: relative;
    width: 13px;
    height: 13px;
    border: 2px solid #999;
    border-radius: 50%;
    background: #2a1512;
  }
  b {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    transition: opacity 50ms linear;
  }
`;
const Small = styled.button`
  display: block;
  margin: ${designTokens.spacing.md} auto 0;
  padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  color: inherit;
  background: rgba(0, 0, 0, 0.25);
  border: 1px solid rgba(244, 234, 210, 0.45);
  border-radius: ${designTokens.radius.sm};
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid ${CREAM};
  }
`;
/** Beside the screw in the top right corner. */
const Padlock = styled(Small)`
  position: absolute;
  top: 5px;
  right: 22px;
  margin: 0;
  padding: 5px;
  opacity: 0.4;
  transition: opacity 150ms;

  svg {
    display: block;
  }
  &:hover,
  &:focus-visible {
    opacity: 1;
  }
`;
const Screw = styled.i`
  position: absolute;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: linear-gradient(45deg, transparent 43%, #333 43% 57%, transparent 57%), radial-gradient(circle at 35% 30%, #eee, #777);
`;
const CORNERS = [{ top: 7, left: 7 }, { top: 7, right: 7 }, { bottom: 7, left: 7 }, { bottom: 7, right: 7 }];

const Control = styled.label`
  position: relative;
  width: 74px;
  font-size: ${designTokens.fontSize.xs};
  font-weight: bold;
  line-height: 1.2;
  overflow-wrap: anywhere;

  svg {
    display: block;
    width: 74px;
    height: 74px;
    border-radius: 50%;
    cursor: ns-resize;
    touch-action: none;
  }
  /* There for the keyboard and screen readers; the drawing takes the pointer. */
  input {
    position: absolute;
    inset: 0 0 auto;
    width: 74px;
    height: 74px;
    margin: 0;
    opacity: 0;
    pointer-events: none;
  }
  input:focus-visible + svg {
    outline: 2px solid ${CREAM};
  }
  input[type="checkbox"] + svg {
    cursor: pointer;
    border-radius: ${designTokens.radius.sm};
  }
`;
const Stomp = styled.button`
  display: grid;
  justify-items: center;
  gap: ${designTokens.spacing.sm};
  margin: 0 auto;
  padding: ${designTokens.spacing.sm};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  color: inherit;
  background: none;
  border: 0;
  cursor: pointer;

  b {
    width: 40px;
    height: 40px;
    border: 5px solid #8d8d8d;
    border-radius: 50%;
    background: radial-gradient(circle at 38% 30%, #fff, #b5b5b5 45%, #6d6d6d);
    box-shadow: 0 3px 5px rgba(0, 0, 0, 0.5);
  }
  &:active b {
    transform: translateY(1px);
    box-shadow: none;
  }
  &:focus-visible {
    outline: 2px solid ${CREAM};
    outline-offset: 4px;
  }
`;

/** From 0 to 10, as pots turn, with the gap at the bottom. */
const angle = (pos: number) => -150 + pos * 300;
/** Pixels of dragging from one end to the other. */
const TRAVEL = 160;

const Knob: React.FC<{ label: string; pos: number; onTurn: (pos: number) => void }> = ({ label, pos, onTurn }) => {
  const grip = React.useRef<{ x: number; y: number; pos: number } | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const letGo = () => (grip.current = null);
  return (
    <Control title="Drag up or down to turn" onClick={(e) => e.preventDefault()}>
      <input ref={input} type="range" min={0} max={1} step={0.01} value={pos} aria-valuetext={(pos * 10).toFixed(1)} onChange={(e) => onTurn(Number(e.target.value))} />
      <svg
        viewBox="-42 -42 84 84"
        aria-hidden
        // Or the browser takes the focus off the slider again.
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          input.current?.focus({ preventScroll: true });
          grip.current = { x: e.clientX, y: e.clientY, pos };
        }}
        onPointerMove={(e) => {
          if (!grip.current) return;
          const to = grip.current.pos + (e.clientX - grip.current.x - (e.clientY - grip.current.y)) / TRAVEL;
          onTurn(Math.round(Math.min(1, Math.max(0, to)) * 100) / 100);
        }}
        onPointerUp={letGo}
        onPointerCancel={letGo}
      >
        {Array.from({ length: 11 }, (_, i) => (
          <line key={i} y1={-37} y2={i % 5 ? -34 : -31} stroke={CREAM} strokeWidth={i % 5 ? 1.2 : 2} transform={`rotate(${angle(i / 10)})`} />
        ))}
        <circle cy={2.5} r={20} fill="#000" opacity={0.35} />
        <circle r={19} fill="#26201c" stroke="#000" />
        {/* A chicken's head from above: the beak points at the number. */}
        <g transform={`rotate(${angle(pos)})`}>
          <path d="M0 -29C3 -24 5 -16 9 -10C14 -3 13 6 9 12C7 17 6 21 0 21C-6 21 -7 17 -9 12C-13 6 -14 -3 -9 -10C-5 -16 -3 -24 0 -29Z" fill={CREAM} stroke="#8f8063" />
          <path d="M0 -29C3 -24 5 -16 9 -10C14 -3 13 6 9 12C7 17 6 21 0 21Z" fill="#000" opacity={0.13} />
          <path d="M0 -26V-6" stroke={INK} strokeWidth={2} strokeLinecap="round" />
        </g>
      </svg>
      {label}
    </Control>
  );
};

const Toggle: React.FC<{ label: string; on: boolean; onFlip: (on: boolean) => void }> = ({ label, on, onFlip }) => (
  <Control title={on ? "Joins common and 3" : "Joins 1 and common"}>
    <input type="checkbox" role="switch" checked={on} onChange={(e) => onFlip(e.target.checked)} />
    <svg viewBox="-42 -42 84 84" aria-hidden>
      <text x={24} y={-14} fill={CREAM} fontSize={11}>1</text>
      <text x={24} y={22} fill={CREAM} fontSize={11}>3</text>
      <circle r={15} fill="#999" stroke="#555" strokeWidth={2} />
      <circle r={8} fill="#333" />
      <path d={`M0 0V${on ? 24 : -24}`} stroke="#777" strokeWidth={10} strokeLinecap="round" />
      <path d={`M-1 0V${on ? 24 : -24}`} stroke="#eee" strokeWidth={5} strokeLinecap="round" />
    </svg>
    {label}
  </Control>
);

/** A switch with one of these names is the one you'd stamp on. */
const isStomp = (p: Part) => p.kind === "SW" && /bypass|stomp|foot ?switch/i.test(p.name ?? "");

type Faces = Record<string, [number, number]>;
/** Pixels between the lowest thing's middle and the bottom, and what the arrow keys move by. */
const [BELOW, NUDGE] = [60, 4];

/** The pedal from the outside: every knob, switch and LED in the circuit. */
export const Chassis: React.FC<{
  title: string;
  parts: Part[];
  onChange: (id: string, patch: Partial<Part>) => void;
  /** How brightly each LED shines. Without it they're left out. */
  glow?: Record<string, number>;
  /** Lets things be dragged about once unlocked. Null puts everything back in rows. */
  onArrange?: (faces: Faces | null) => void;
}> = ({ title, parts, onChange, glow, onArrange }) => {
  const [unlocked, setUnlocked] = React.useState(false);
  const plate = React.useRef<HTMLDivElement>(null);
  const [drag, setDrag] = React.useState<{ id: string; x: number; y: number; faces: Faces } | null>(null);
  const start = React.useRef<Faces>({});
  const controls = [
    ...parts.filter((p) => (p.kind === "POT" || p.kind === "SW") && !isStomp(p) && !firstHalf(p, parts)),
    ...(glow ? parts.filter(isLed) : []),
    ...parts.filter((p) => isStomp(p) && !firstHalf(p, parts)),
  ];
  if (!controls.length) return null;

  const moved = controls.some((p) => p.face);
  const lowest = Math.max(0, ...controls.map((p) => p.face?.[1] ?? 0));
  // Anything added since they were arranged goes underneath, three to a row.
  const late = controls.filter((p) => !p.face).map((p) => p.id);
  const faces: Faces | null =
    drag?.faces ?? (moved ? Object.fromEntries(controls.map((p) => [p.id, p.face ?? [((late.indexOf(p.id) % 3) + 0.5) / 3, lowest + 100 * (1 + Math.floor(late.indexOf(p.id) / 3))]])) : null);

  /** Where everything is now, whether it was put there or just fell there. */
  const measured = (): Faces => {
    const box = plate.current!.getBoundingClientRect();
    return Object.fromEntries(
      Array.from(plate.current!.children, (el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return [el.getAttribute("data-face")!, [(left + width / 2 - box.left) / box.width, top + height / 2 - box.top]];
      })
    );
  };
  /** One thing moved by this many pixels, kept on the pedal. */
  const shifted = (from: Faces, el: HTMLElement, id: string, dx: number, dy: number): Faces => {
    const { clientWidth } = plate.current!;
    const [w, h] = [el.offsetWidth / 2, el.offsetHeight / 2];
    const near = (v: number) => Math.round(v / NUDGE) * NUDGE;
    const x = Math.min(clientWidth - w, Math.max(w, near(from[id][0] * clientWidth + dx)));
    return { ...from, [id]: [Number((x / clientWidth).toFixed(4)), Math.min(1500, Math.max(h, near(from[id][1] + dy)))] };
  };
  /** Where a drag has got to, unless it's only a click. */
  const dragged = (e: React.PointerEvent<HTMLElement>) => {
    if (!drag) return null;
    const [dx, dy] = [e.clientX - drag.x, e.clientY - drag.y];
    return Math.hypot(dx, dy) > 2 ? shifted(start.current, e.currentTarget, drag.id, dx, dy) : null;
  };

  return (
    <Box aria-label={`${title} controls`}>
      {CORNERS.map((style, i) => <Screw key={i} style={style} />)}
      {onArrange && (
        <Padlock type="button" aria-label={unlocked ? "Lock the controls" : "Unlock the controls to move them"} title={unlocked ? "Fix everything in place and go back to turning knobs" : "Move the knobs, switches and lights about"} onClick={() => setUnlocked(!unlocked)}>
          {/* Shows how it is now. The label says what a click does. */}
          <svg viewBox="0 0 24 24" width={20} height={20} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
            <path d={unlocked ? "M8 11V7a4 4 0 0 1 7.7-1.5" : "M8 11V7a4 4 0 0 1 8 0v4"} />
            <rect x={5} y={11} width={14} height={10} rx={2} fill="currentColor" />
          </svg>
        </Padlock>
      )}
      <h2>{title}</h2>
      <div ref={plate} style={faces ? { height: Math.max(...controls.map((p) => faces[p.id][1])) + BELOW } : undefined}>
        {controls.map((p) => {
          const label = p.name || p.id;
          return (
            <Fixed
              key={p.id}
              data-face={p.id}
              style={faces ? { position: "absolute", left: `${faces[p.id][0] * 100}%`, top: faces[p.id][1], transform: "translate(-50%, -50%)", zIndex: drag?.id === p.id ? 1 : undefined } : undefined}
              {...(unlocked && {
                tabIndex: 0,
                role: "group",
                "aria-label": `Move ${label}`,
                title: `Drag ${label}, or use the arrow keys`,
                onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
                  if (e.button) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  start.current = measured();
                  setDrag({ id: p.id, x: e.clientX, y: e.clientY, faces: start.current });
                },
                onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
                  const faces = dragged(e);
                  if (drag && faces) setDrag({ ...drag, faces });
                },
                onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
                  const faces = dragged(e);
                  if (faces) onArrange!(faces);
                  setDrag(null);
                },
                onPointerCancel: () => setDrag(null),
                onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
                  const by = { ArrowLeft: [-NUDGE, 0], ArrowRight: [NUDGE, 0], ArrowUp: [0, -NUDGE], ArrowDown: [0, NUDGE] }[e.key];
                  if (!by) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onArrange!(shifted(measured(), e.currentTarget, p.id, by[0], by[1]));
                },
              })}
            >
              {/* Off while it's being moved. Not the outside itself, as Firefox won't put the focus on that then. */}
              <fieldset disabled={unlocked}>
                {isLed(p) ? (
                  <Light role="img" aria-label={`${label}, ${p.model}`}>
                    <i>
                      <b style={{ opacity: glow![p.id] ?? 0, background: p.model!.split(" ")[1], boxShadow: `0 0 10px 3px ${p.model!.split(" ")[1]}` }} />
                    </i>
                    {p.name}
                  </Light>
                ) : isStomp(p) ? (
                  <Stomp type="button" aria-pressed={!!p.pos} title={p.pos ? "Joins common and 3" : "Joins 1 and common"} onClick={() => onChange(p.id, { pos: p.pos ? 0 : 1 })}>
                    <b />
                    {label}
                  </Stomp>
                ) : p.kind === "POT" ? (
                  <Knob label={label} pos={p.pos ?? 0.5} onTurn={(pos) => onChange(p.id, { pos })} />
                ) : (
                  <Toggle label={label} on={!!p.pos} onFlip={(on) => onChange(p.id, { pos: Number(on) })} />
                )}
              </fieldset>
            </Fixed>
          );
        })}
      </div>
      {unlocked && moved && <Small type="button" onClick={() => onArrange!(null)}>Back to rows</Small>}
    </Box>
  );
};
