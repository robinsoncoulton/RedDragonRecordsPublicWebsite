import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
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
    margin: 0 ${designTokens.spacing.md} ${designTokens.spacing.md};
    font-size: ${designTokens.fontSize.md};
    color: inherit;
  }
  > div {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: ${designTokens.spacing.md} ${designTokens.spacing.sm};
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
  margin: ${designTokens.spacing.lg} auto 0;
  padding: 0;
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  color: inherit;
  background: none;
  border: 0;
  cursor: pointer;

  i {
    width: 11px;
    height: 11px;
    border: 2px solid #999;
    border-radius: 50%;
    background: #3a0d0d;
  }
  &[aria-pressed="true"] i {
    background: #ff4b3a;
    box-shadow: 0 0 10px 3px rgba(255, 75, 58, 0.8);
  }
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

/** The pedal from the outside: every knob and switch in the circuit. `stomp` adds a footswitch and its light. */
export const Chassis: React.FC<{
  title: string;
  parts: Part[];
  onChange: (id: string, patch: Partial<Part>) => void;
  stomp?: { on: boolean; onStomp: () => void };
}> = ({ title, parts, onChange, stomp }) => {
  const controls = parts.filter((p) => (p.kind === "POT" || p.kind === "SW") && !firstHalf(p, parts));
  if (!controls.length) return null;
  return (
    <Box aria-label={`${title} controls`}>
      {CORNERS.map((style, i) => <Screw key={i} style={style} />)}
      <h2>{title}</h2>
      <div>
        {controls.map((p) =>
          p.kind === "POT" ? (
            <Knob key={p.id} label={p.name || p.id} pos={p.pos ?? 0.5} onTurn={(pos) => onChange(p.id, { pos })} />
          ) : (
            <Toggle key={p.id} label={p.name || p.id} on={!!p.pos} onFlip={(on) => onChange(p.id, { pos: Number(on) })} />
          )
        )}
      </div>
      {stomp && (
        <Stomp type="button" aria-pressed={stomp.on} aria-label="Pedal on" title={stomp.on ? "Bypass the pedal" : "Switch the pedal on"} onClick={stomp.onStomp}>
          <i />
          <b />
        </Stomp>
      )}
    </Box>
  );
};
