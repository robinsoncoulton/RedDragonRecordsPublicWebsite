import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { ActionButton, Meta } from "../IndexList";
import type { Step } from "./steps";

const Panel = styled.section<ThemedElementProps>`
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.xl};
  align-items: start;
  margin-bottom: ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  box-sizing: border-box;
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};

  h2 {
    margin: 0 0 ${designTokens.spacing.xs};
    font-size: ${designTokens.fontSize.lg};
  }
  ul {
    display: flex;
    flex-wrap: wrap;
    gap: ${designTokens.spacing.xxs} ${designTokens.spacing.lg};
    margin: 0 0 ${designTokens.spacing.xs};
    padding: 0;
    list-style: none;
  }
  li {
    font-size: ${designTokens.fontSize.sm};
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: ${designTokens.spacing.sm};
  }
  /* Sideways swipes step through; up and down still scrolls the page. */
  touch-action: pan-y;
  @media (max-width: 768px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

/** Every step in the same place with one showing, so it's always as tall as the tallest and the board below stays put. */
const Stack = styled.div`
  display: grid;

  > * {
    grid-area: 1 / 1;
    min-width: 0;
  }
  > [aria-hidden] {
    visibility: hidden;
  }
`;

const Words: React.FC<{ step: Step; count: string }> = ({ step, count }) => {
  const { theme } = useTheme();
  return (
    <>
      <Meta theme={theme}>{count}</Meta>
      <h2>{step.title}</h2>
      <ul>
        {step.leads.map((l, i) => (
          <li key={i}>{l.name} → <strong>{l.hole}</strong></li>
        ))}
      </ul>
      {step.note && <Meta theme={theme}>{step.note}</Meta>}
    </>
  );
};

const Slider = styled.div<ThemedElementProps>`
  position: relative;
  grid-column: 1 / -1;

  input {
    display: block;
    width: 100%;
    margin: 0;
    accent-color: ${({ theme }) => getColors(theme).primary};
  }
  output {
    position: absolute;
    bottom: calc(100% + ${designTokens.spacing.xs});
    padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
    font-size: ${designTokens.fontSize.sm};
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    color: #fff;
    border-radius: ${designTokens.radius.sm};
    background: ${({ theme }) => getColors(theme).primary};
    visibility: hidden;
  }
  input:hover + output,
  input:active + output,
  output[data-moving="true"] {
    visibility: visible;
  }
`;

/** How far to swipe for each step, in px. */
const SWIPE = 40;

export const Guide: React.FC<{ steps: Step[]; at: number; onStep: (at: number) => void; onClose: () => void; /** Starts again from an empty board, with only the schematic to go by. */ onBuild?: () => void }> = ({ steps, at, onStep, onClose, onBuild }) => {
  const { theme } = useTheme();
  const step = steps[at];
  const last = at === steps.length - 1;
  const along = steps.length > 1 ? (at / (steps.length - 1)) * 100 : 0;

  // Only worked out again when the circuit changes, as the page redraws all the time while it plays.
  const room = React.useMemo(() => steps.map((s) => <div key={s.part.id} aria-hidden="true"><Words step={s} count="Step" /></div>), [steps]);

  /** The tooltip stays a moment after the last jump. */
  const [moving, setMoving] = React.useState(false);
  const jump = (to: number) => {
    setMoving(true);
    onStep(to);
  };
  React.useEffect(() => {
    if (!moving) return;
    const timer = setTimeout(() => setMoving(false), 1200);
    return () => clearTimeout(timer);
  }, [moving, at]);

  const panel = React.useRef<HTMLElement>(null);
  const swiped = React.useRef(0);
  const touch = React.useRef<number | null>(null);
  const swipe = (px: number) => {
    swiped.current += px;
    const by = Math.trunc(swiped.current / SWIPE);
    if (!by) return;
    swiped.current -= by * SWIPE;
    const to = Math.min(steps.length - 1, Math.max(0, at + by));
    if (to !== at) jump(to);
  };
  const latest = React.useRef(swipe);
  latest.current = swipe;
  React.useEffect(() => {
    const el = panel.current!;
    // React's own listener can't stop the browser going back a page on a trackpad swipe.
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      latest.current(e.deltaX);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  return (
    <Panel
      ref={panel}
      theme={theme}
      aria-label="Build guide"
      onPointerDown={(e) => {
        swiped.current = 0;
        touch.current = e.pointerType === "touch" && !(e.target instanceof HTMLInputElement) ? e.clientX : null;
      }}
      onPointerMove={(e) => {
        if (touch.current === null) return;
        swipe(touch.current - e.clientX);
        touch.current = e.clientX;
      }}
      onPointerUp={() => (touch.current = null)}
      onPointerCancel={() => (touch.current = null)}
    >
      <Stack>
        {room}
        <div aria-live="polite"><Words step={step} count={`Step ${at + 1} of ${steps.length}`} /></div>
      </Stack>
      <nav aria-label="Steps">
        <ActionButton theme={theme} type="button" disabled={at === 0} onClick={() => onStep(at - 1)}>Back</ActionButton>
        <ActionButton theme={theme} type="button" $solid onClick={() => (last ? onClose() : onStep(at + 1))}>{last ? "Done" : "Next"}</ActionButton>
        {/* Keeps its place on the last step, or the words beside it would wrap differently. */}
        <ActionButton theme={theme} type="button" style={{ visibility: last ? "hidden" : undefined }} onClick={onClose}>Close guide</ActionButton>
        {onBuild && <ActionButton theme={theme} type="button" title="Start with an empty board and the parts, and wire it up from the schematic" onClick={onBuild}>Build it yourself</ActionButton>}
      </nav>
      <Slider theme={theme}>
        <input type="range" aria-label="Jump to step" aria-valuetext={`Step ${at + 1}: ${step.title}`} min={0} max={steps.length - 1} value={at} onChange={(e) => jump(Number(e.target.value))} />
        {/* Over the thumb, but never past either end. */}
        <output aria-hidden="true" data-moving={moving} style={{ left: `${along}%`, transform: `translateX(-${along}%)` }}>{`Step ${at + 1} of ${steps.length} · ${step.title.replace(/^Add /, "")}`}</output>
      </Slider>
    </Panel>
  );
};
