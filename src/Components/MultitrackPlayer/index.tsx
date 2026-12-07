import React from "react";
import styled, { keyframes } from "styled-components";
import { designTokens } from "../../DesignSystem";
import { getColors } from "../../Styles/colors";
import { useTheme } from "../../Utils/Theme";
import { Theme } from "../../Utils/Theme/types";
import { MultitrackManifest, MultitrackTrack, SavedMix } from "../../Api/portal";
import { formatTime } from "../BeforeAfterPlayer/utils";
import { ACCENT_COLOURS as GROUP_COLOURS, Divider, RoundPlay, rangeStyles } from "../BeforeAfterPlayer/styles";
import { EngineState, LoopRange, MultitrackEngine } from "./engine";
import { GroupMix, Mix, TrackMix, busPeaks, defaultMix, dbToGain, mergeMix, trackGains } from "./mixer";

const STRIP = "17.5rem";
// Waveforms stop short of the card's right edge (its border + the cell margin); the ruler, note lane and playhead match.
const WAVE_INSET = `calc(${designTokens.spacing.md} + 1px)`;

const Player = styled.div<{ theme: Theme }>`
  color: ${({ theme }) => getColors(theme).text};
  font-size: ${designTokens.fontSize.sm};
  user-select: none;
`;

const Transport = styled.div<{ theme: Theme }>`
  position: sticky;
  top: ${designTokens.spacing.sm};
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  margin-bottom: ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  border-radius: ${designTokens.radius.lg};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  background: color-mix(in srgb, ${({ theme }) => getColors(theme).surface} 92%, transparent);
  backdrop-filter: blur(8px);
  box-shadow: ${designTokens.shadow.md};

  /* Wrapped onto several lines it would cover half a phone screen. */
  @media (max-width: 640px) {
    position: static;
  }

  select {
    padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
    border-radius: ${designTokens.radius.sm};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    background: ${({ theme }) => getColors(theme).backgroundAccent};
    color: inherit;
    font: inherit;
  }
`;

const Time = styled.span`
  font-variant-numeric: tabular-nums;
  min-width: 9ch;
`;

const Label = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${designTokens.spacing.sm};
  font-weight: 600;
`;

const Toggle = styled.button<{ theme: Theme; $on?: boolean; $tone?: string; $text?: boolean }>`
  min-width: 1.75rem;
  height: ${({ $text }) => ($text ? designTokens.size.controlSm : "1.75rem")};
  padding: 0 ${({ $text }) => ($text ? designTokens.spacing.md : "0")};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.sm};
  background: ${({ $on, $tone, theme }) => ($on ? $tone ?? getColors(theme).text : getColors(theme).backgroundAccent)};
  color: ${({ $on, theme }) => ($on ? getColors(theme).background : "inherit")};
  font: inherit;
  font-size: ${({ $text }) => ($text ? designTokens.fontSize.sm : designTokens.fontSize.xs)};
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover:not(:disabled) {
    border-color: ${({ theme }) => getColors(theme).textMuted};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).accent};
  }
`;

// Master meter: two rows of console-style LEDs, 7 green, 3 amber, 2 red, over METER_FLOOR_DB…0 dBFS.
const LEDS = 12;
const LED_PX = 9;
const METER_FLOOR_DB = -48;
const ledDots = `radial-gradient(circle, #000 3px, transparent 3.6px) 0 0 / ${LED_PX}px ${LED_PX}px repeat-x`;

const Meter = styled.span<{ theme: Theme }>`
  display: inline-grid;
  gap: 3px;
  padding: 5px 7px;
  border-radius: ${designTokens.radius.sm};
  background: #08080a;
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  box-shadow: inset 0 1px 4px rgba(0, 0, 0, 0.8);
  cursor: pointer;

  span {
    position: relative;
    display: block;
    width: ${LEDS * LED_PX}px;
    height: ${LED_PX}px;
  }
  /* ::before is the unlit row; <i> is the lit row, revealed LED by LED. */
  span::before,
  span > i {
    content: "";
    position: absolute;
    inset: 0;
    background: linear-gradient(
      90deg,
      ${({ theme }) => getColors(theme).success} 0 ${(7 / LEDS) * 100}%,
      ${({ theme }) => getColors(theme).warning} 0 ${(10 / LEDS) * 100}%,
      ${({ theme }) => getColors(theme).danger} 0
    );
    -webkit-mask: ${ledDots};
    mask: ${ledDots};
  }
  span::before {
    opacity: 0.16;
  }
  span > i {
    clip-path: inset(0 100% 0 0);
  }
  /* Clip indicator: the last LED stays lit until the meter is clicked. */
  span[data-clip="true"]::after {
    content: "";
    position: absolute;
    top: 0;
    right: 0;
    width: ${LED_PX}px;
    height: ${LED_PX}px;
    background: radial-gradient(circle, ${({ theme }) => getColors(theme).danger} 3px, transparent 3.6px);
  }
`;

const Grid = styled.div`
  position: relative;
  display: grid;
  grid-template-columns: ${STRIP} 1fr;

  @media (max-width: 640px) {
    grid-template-columns: 1fr;
  }
`;

const Ruler = styled.div<{ theme: Theme }>`
  grid-column: 2;
  position: relative;
  height: 2rem;
  margin-right: ${WAVE_INSET};
  cursor: text;
  border-bottom: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).accentLight};
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.xs};
  font-variant-numeric: tabular-nums;
  touch-action: none;

  @media (max-width: 640px) {
    grid-column: 1;
  }
`;

/** A labelled tick: a tall line with its time centred above (kept inside the ruler at the ends). */
const Tick = styled.span`
  position: absolute;
  z-index: 1;
  bottom: 0;
  width: 1px;
  height: 9px;
  margin-left: -0.5px;
  background: currentColor;
`;

const TickLabel = styled.span<{ $align: "start" | "middle" | "end" }>`
  position: absolute;
  bottom: 12px;
  left: 0;
  transform: translateX(${({ $align }) => ($align === "start" ? "0" : $align === "end" ? "-100%" : "-50%")});
  line-height: 1;
  white-space: nowrap;
`;

/** Minor ticks between the labelled ones; the repeat width is set inline. */
const MinorTicks = styled.div<{ theme: Theme }>`
  position: absolute;
  inset: auto 0 0 0;
  height: 4px;
  color: ${({ theme }) => getColors(theme).accentLight};
  pointer-events: none;
`;

const LoopShade = styled.div<{ theme: Theme }>`
  position: absolute;
  top: 0;
  bottom: 0;
  background: #e8c547;
  opacity: 0.5;
  pointer-events: none;
`;

const Playhead = styled.div<{ theme: Theme }>`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: ${({ theme }) => getColors(theme).text};
  will-change: transform;
`;

/** One bus (or a lone track): a card spanning both columns, its rows on the parent grid's columns. */
const Card = styled.div<{ theme: Theme; $colour: string }>`
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: subgrid;
  margin-top: ${designTokens.spacing.sm};
  border-radius: ${designTokens.radius.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-left: ${designTokens.borderWidth.heavy} solid ${({ $colour }) => $colour};
  background: ${({ theme }) => getColors(theme).surface};
  overflow: hidden;
`;

const Row = styled.div<{ theme: Theme; $child?: boolean }>`
  display: contents;
  > * {
    ${({ $child, theme }) => ($child ? `border-top: ${designTokens.borderWidth.thin} solid ${getColors(theme).border};` : "")}
  }
`;

// Tree geometry (rem): the bus chevron's centre, and where its tracks (and the bus controls) start.
const TREE_X = 1.125;
const TREE_INDENT = 2;
const treeLine = "1px solid color-mix(in srgb, currentColor 45%, transparent)";

/**
 * $tree: a bus header whose tracks are showing (a line drops from its chevron).
 * $child: a track in a bus, hung off that line; $last ends the line at its elbow.
 */
const Strip = styled.div<{ $colour: string; $child?: boolean; $last?: boolean; $tree?: boolean }>`
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-content: center;
  gap: ${designTokens.spacing.xs};
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  min-width: 0;
  background: linear-gradient(
    to right,
    color-mix(in srgb, ${({ $colour }) => $colour} ${({ $child }) => ($child ? 10 : 26)}%, transparent),
    transparent
  );

  ${({ $tree }) =>
    $tree
      ? `
    > :last-child { padding-left: ${TREE_INDENT - 0.75}rem; }
    &::after {
      content: "";
      position: absolute;
      left: ${TREE_X}rem;
      top: 2.1rem;
      bottom: -1px;
      border-left: ${treeLine};
    }`
      : ""}

  ${({ $child, $last, $colour }) =>
    $child
      ? `
    margin-left: ${TREE_INDENT}rem;
    border-left: 2px solid color-mix(in srgb, ${$colour} 80%, transparent);
    &::before {
      content: "";
      position: absolute;
      left: calc(${TREE_X - TREE_INDENT}rem - 2px); /* offsets are from inside the 2px bar */
      top: -1px;
      bottom: ${$last ? "50%" : "0"};
      width: ${TREE_INDENT - TREE_X}rem;
      border-left: ${treeLine};
      ${$last ? `border-bottom: ${treeLine}; border-bottom-left-radius: 4px;` : ""}
    }
    ${
      $last
        ? ""
        : `&::after {
      content: "";
      position: absolute;
      left: calc(${TREE_X - TREE_INDENT}rem - 2px); /* offsets are from inside the 2px bar */
      top: 50%;
      width: ${TREE_INDENT - TREE_X}rem;
      border-top: ${treeLine};
    }`
    }`
      : ""}

  input[type="range"] {
    flex: 1;
    min-width: 4rem;
    ${({ $colour }) => rangeStyles($colour, "rgba(255, 255, 255, 0.12)")}
  }

  /* Stacked layout puts each waveform between rows, which would break the tree into pieces. */
  @media (max-width: 640px) {
    &::before,
    &::after {
      display: none;
    }
  }
`;

const Controls = styled.div`
  display: flex;
  align-items: center;
  gap: ${designTokens.spacing.xs};
`;

const Name = styled.span<{ $group?: boolean }>`
  display: flex;
  align-items: center;
  gap: ${designTokens.spacing.sm};
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  font-size: ${({ $group }) => ($group ? designTokens.fontSize.md : designTokens.fontSize.sm)};
  font-weight: ${({ $group }) => ($group ? 600 : 400)};

  > span:first-of-type {
    overflow: hidden;
    text-overflow: ellipsis;
  }
`;

const Badge = styled.span<{ theme: Theme }>`
  flex-shrink: 0;
  padding: 1px ${designTokens.spacing.sm};
  border-radius: ${designTokens.radius.sm};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  background: ${({ theme }) => getColors(theme).backgroundAccent};
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.xs};
  font-weight: 400;
`;

const Collapse = styled.button`
  display: inline-grid;
  place-items: center;
  width: 1.25rem;
  height: 1.25rem;
  margin-left: -${designTokens.spacing.xs};
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  font-size: ${designTokens.fontSize.xs};
  cursor: pointer;
  transition: transform ${designTokens.duration.fast} ${designTokens.easing.standard};

  &[aria-expanded="false"] {
    transform: rotate(-90deg);
  }
`;

const WaveCell = styled.div`
  position: relative;
  min-height: 4rem;
  margin-right: ${designTokens.spacing.md};
  cursor: pointer;
`;


const Canvas = styled.canvas`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
`;

const MasterLabel = styled(Label)<{ theme: Theme }>`
  input[type="range"] {
    width: 7rem;
    ${({ theme }) => rangeStyles(getColors(theme).info, getColors(theme).accent)}
  }
`;

const spin = keyframes`
  to { transform: rotate(360deg); }
`;

/** Ring spinner in the brand red, for "Getting ready". */
const Spinner = styled.span<{ theme: Theme }>`
  display: inline-block;
  width: 1rem;
  height: 1rem;
  margin-right: ${designTokens.spacing.sm};
  vertical-align: -0.2em;
  border-radius: 50%;
  border: 2px solid ${({ theme }) => getColors(theme).border};
  border-top-color: ${({ theme }) => getColors(theme).primary};
  animation: ${spin} 0.8s linear infinite;

  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
`;

const Status = styled.span<{ theme: Theme }>`
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.xs};
`;

const decodePeaks = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Mirrored peak waveform; redraws only when its size or data changes. */
const Waveform: React.FC<{ peaks: Uint8Array; colour: string; dim: boolean }> = React.memo(({ peaks, colour, dim }) => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      // Capped at 2×: a 3× phone screen would need 2.25× the canvas memory for no visible gain.
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      const g = canvas.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = colour;
      g.globalAlpha = dim ? 0.25 : 0.95;
      const mid = canvas.height / 2;
      for (let x = 0; x < canvas.width; x++) {
        const from = Math.floor((x / canvas.width) * peaks.length);
        const to = Math.max(from + 1, Math.floor(((x + 1) / canvas.width) * peaks.length));
        let p = 0;
        for (let i = from; i < to; i++) p = Math.max(p, peaks[i]);
        const h = Math.max(dpr / 2, (p / 255) * mid * 0.95);
        g.fillRect(x, mid - h, 1, h * 2);
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [peaks, colour, dim]);
  return <Canvas ref={ref} aria-hidden="true" />;
});

const dbLabel = (db: number) => (db <= -60 ? "−∞ dB" : `${db > 0 ? "+" : ""}${db.toFixed(1)} dB`);

const Fader: React.FC<{ label: string; value: number; onChange: (db: number) => void }> = ({ label, value, onChange }) => (
  <input
    type="range"
    min={-60}
    max={12}
    step={0.5}
    value={value}
    aria-label={label}
    aria-valuetext={dbLabel(value)}
    title={dbLabel(value)}
    style={{ "--fill": `${((value + 60) / 72) * 100}%` } as React.CSSProperties}
    onChange={(e) => onChange(Number(e.target.value))}
    onDoubleClick={() => onChange(0)}
  />
);

const Knob = styled.div<{ theme: Theme }>`
  display: inline-flex;
  border-radius: 50%;
  cursor: ns-resize;
  touch-action: none;

  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).accent};
  }
`;

const KNOB_STEP: Record<string, number> = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 };

/** Logic-style pan knob: drag up/down, arrow keys, double-click to centre. The arc runs from 12 o'clock to the pan, ±135°. */
const PanKnob: React.FC<{ theme: Theme; label: string; value: number; colour: string; onChange: (pan: number) => void }> = ({ theme, label, value, colour, onChange }) => {
  const text = value === 0 ? "Centre" : `${Math.round(Math.abs(value) * 100)}% ${value < 0 ? "L" : "R"}`;
  const drag = React.useRef<{ y: number; v: number } | null>(null);
  const set = (v: number) => onChange(Math.round(Math.max(-1, Math.min(1, v)) * 20) / 20);
  const at = (r: number, deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return `${12 + r * Math.cos(rad)} ${12 + r * Math.sin(rad)}`;
  };
  const deg = value * 135;
  return (
    <Knob
      theme={theme}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={value}
      aria-valuetext={text}
      title={text}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, v: value };
      }}
      onPointerMove={(e) => drag.current && set(drag.current.v + (drag.current.y - e.clientY) / 100)}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
      onDoubleClick={() => onChange(0)}
      onKeyDown={(e) => {
        if (e.key in KNOB_STEP) set(value + KNOB_STEP[e.key]);
        else if (e.key === "Home") onChange(0);
        else return;
        e.preventDefault();
      }}
    >
      <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
        {value === 0 ? null : (
          <path d={`M ${at(9, 0)} A 9 9 0 0 ${value > 0 ? 1 : 0} ${at(9, deg)}`} fill="none" stroke={colour} strokeWidth="2.5" />
        )}
        <path d={`M ${at(2, deg)} L ${at(7, deg)}`} stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </Knob>
  );
};

const FLAT = "\u0000flat";

const loadMix = (key: string): Partial<Mix> | null => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

/** For pages that drive the player (session notes). Times in seconds. */
export type MultitrackPlayerHandle = { position: () => number; seek: (s: number) => void; pause: () => void };

/** Note markers sit in this lane, under the ruler (rendered into it by the page). */
const MarkerLane = styled.div`
  grid-column: 2;
  position: relative;
  height: 26px;
  margin-right: ${WAVE_INSET};
  z-index: 1;

  /* A note bubble pops up over the ruler and the sticky transport. */
  &:has([role="status"]) {
    z-index: 3;
  }

  @media (max-width: 640px) {
    grid-column: 1;
  }
`;

export const MultitrackPlayer = React.forwardRef<MultitrackPlayerHandle, {
  manifest: MultitrackManifest;
  trackUrl: (assetId: string) => string;
  /** Where this viewer's own tweaks are remembered (per browser). */
  storageKey: string;
  /** Studio mixes; the first is the default for anyone who hasn't changed anything. */
  mixes: SavedMix[];
  /** Staff only: persist the studio mixes. */
  onSaveMixes?: (mixes: SavedMix[]) => Promise<void>;
  /** Receives the marker lane element, for the page to render note markers into. */
  laneRef?: (el: HTMLDivElement | null) => void;
}>(({ manifest, trackUrl, storageKey, mixes, onSaveMixes, laneRef }, ref) => {
  const { theme } = useTheme();
  const { tracks, proxy } = manifest;
  const duration = proxy.frames / proxy.sampleRate;
  const [mix, setMixState] = React.useState<Mix>(() => mergeMix(tracks, loadMix(storageKey) ?? (mixes[0]?.mix as Partial<Mix>)));
  // Which studio mix is loaded; "" once the viewer has their own tweaks (kept in localStorage).
  const [selected, setSelected] = React.useState(() => (loadMix(storageKey) ? "" : mixes[0]?.name ?? FLAT));
  const setMix: typeof setMixState = (next) => {
    setSelected("");
    setMixState(next);
  };
  const [saving, setSaving] = React.useState(false);
  const choose = (name: string) => {
    const saved = mixes.find((m) => m.name === name);
    setMixState(saved ? mergeMix(tracks, saved.mix as Partial<Mix>) : defaultMix(tracks));
    setSelected(name);
  };
  const saveMixes = async (next: SavedMix[], select: string) => {
    if (!onSaveMixes) return;
    setSaving(true);
    try {
      await onSaveMixes(next);
      setSelected(select);
    } finally {
      setSaving(false);
    }
  };
  const saveAs = () => {
    const name = window.prompt("Save this mix as", selected && selected !== FLAT ? selected : "Studio mix")?.trim();
    if (!name) return;
    const i = mixes.findIndex((m) => m.name === name);
    const entry = { name, mix: mix as unknown as SavedMix["mix"] };
    saveMixes(i >= 0 ? mixes.map((m, j) => (j === i ? entry : m)) : [...mixes, entry], name);
  };
  const [engineState, setEngineState] = React.useState<EngineState>("paused");
  const [progress, setProgress] = React.useState<{ done: number; total: number } | null>(null);
  const [loop, setLoop] = React.useState<LoopRange>(null);
  const [dragLoop, setDragLoop] = React.useState<LoopRange>(null);
  const engineRef = React.useRef<MultitrackEngine | null>(null);
  const playheadRef = React.useRef<HTMLDivElement>(null);
  const timeRef = React.useRef<HTMLSpanElement>(null);
  const meterRef = React.useRef<HTMLSpanElement>(null);

  const groups = React.useMemo(() => {
    const order: string[] = [];
    for (const t of tracks) if (!order.includes(t.group)) order.push(t.group);
    return order.map((name, i) => ({ name, colour: GROUP_COLOURS[i % GROUP_COLOURS.length], tracks: tracks.filter((t) => t.group === name) }));
  }, [tracks]);
  const peaks = React.useMemo(() => Object.fromEntries(tracks.map((t) => [t.id, decodePeaks(t.peaks)])), [tracks]);

  React.useEffect(() => {
    const engine = new MultitrackEngine({ ...proxy, tracks: tracks.map((t) => ({ id: t.id, group: t.group, url: trackUrl(t.assetId), chunks: t.chunks })) });
    engine.onState = setEngineState;
    engine.onProgress = (done, total) => setProgress({ done, total });
    engineRef.current = engine;
    engine.seek(0); // start fetching the first chunk
    let frame = 0;
    const hold = [0, 0];
    const animate = () => {
      const pos = engine.position();
      if (playheadRef.current) playheadRef.current.style.left = `${(pos / engine.duration) * 100}%`;
      if (timeRef.current) timeRef.current.textContent = `${formatTime(pos)} / ${formatTime(engine.duration)}`;
      const bars = meterRef.current?.querySelectorAll("span");
      if (bars && engine.state === "playing") {
        engine.peaks().forEach((p, i) => {
          hold[i] = Math.max(p, hold[i] * 0.92);
          const bar = bars[i] as HTMLElement;
          const db = hold[i] > 0 ? 20 * Math.log10(hold[i]) : -Infinity;
          const lit = Math.round(Math.max(0, Math.min(1, (db - METER_FLOOR_DB) / -METER_FLOOR_DB)) * LEDS);
          (bar.firstElementChild as HTMLElement).style.clipPath = `inset(0 ${100 - (lit / LEDS) * 100}% 0 0)`;
          if (p >= 1) bar.dataset.clip = "true";
        });
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      engine.dispose();
      engineRef.current = null;
    };
  }, [proxy, tracks, trackUrl]);

  React.useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const gains = trackGains(tracks, mix);
    for (const t of tracks) {
      engine.setTrackGain(t.id, gains[t.id]);
      engine.setTrackPan(t.id, mix.tracks[t.id].pan);
    }
    for (const [group, gm] of Object.entries(mix.groups)) engine.setBusPan(group, gm.pan);
    engine.setMasterGain(dbToGain(mix.masterDb));
  }, [mix, tracks]);

  // Only the viewer's own tweaks are remembered, so a studio mix updated later still reaches them.
  React.useEffect(() => {
    try {
      if (selected) localStorage.removeItem(storageKey);
      else localStorage.setItem(storageKey, JSON.stringify(mix));
    } catch {}
  }, [mix, selected, storageKey]);

  React.useEffect(() => engineRef.current?.setLoop(loop), [loop]);

  React.useImperativeHandle(ref, () => ({
    position: () => engineRef.current?.position() ?? 0,
    seek: (t) => engineRef.current?.seek(t),
    pause: () => engineRef.current?.pause(),
  }));

  const toggle = React.useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.state === "playing" || engine.state === "buffering") engine.pause();
    else engine.play();
  }, []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.code !== "Space" || el.closest("input, textarea, select, button, [contenteditable]")) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  const setTrack = (id: string, patch: Partial<TrackMix>) =>
    setMix((m) => ({ ...m, tracks: { ...m.tracks, [id]: { ...m.tracks[id], ...patch } } }));
  const setGroup = (name: string, patch: Partial<GroupMix>) =>
    setMix((m) => ({ ...m, groups: { ...m.groups, [name]: { ...m.groups[name], ...patch } } }));

  // Ruler: click to seek, drag to set a loop, click the loop to clear it.
  const timeAt = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration));
  };
  const dragFrom = React.useRef<number | null>(null);
  const rulerHandlers = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragFrom.current = timeAt(e);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragFrom.current === null) return;
      const t = timeAt(e);
      if (Math.abs(t - dragFrom.current) > duration / 200) setDragLoop({ start: Math.min(t, dragFrom.current), end: Math.max(t, dragFrom.current) });
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => {
      if (dragFrom.current === null) return;
      const t = timeAt(e);
      if (dragLoop) setLoop(dragLoop);
      // Like Logic's cycle bar: a click on the yellow region turns the loop off.
      else if (loop && t >= loop.start && t <= loop.end) setLoop(null);
      else engineRef.current?.seek(t);
      dragFrom.current = null;
      setDragLoop(null);
    },
  };

  const shownLoop = dragLoop ?? loop;
  // About one labelled tick per 70px of ruler, so labels never collide on narrow screens.
  const [rulerWidth, setRulerWidth] = React.useState(840);
  const rulerObserver = React.useRef<ResizeObserver | null>(null);
  const rulerRef = React.useCallback((el: HTMLDivElement | null) => {
    rulerObserver.current?.disconnect();
    if (!el) return;
    rulerObserver.current = new ResizeObserver(([entry]) => setRulerWidth(entry.contentRect.width));
    rulerObserver.current.observe(el);
  }, []);
  const maxTicks = Math.max(3, Math.floor(rulerWidth / 70));
  const tickStep = [5, 10, 15, 30, 60, 120, 300, 600].find((s) => duration / s <= maxTicks) ?? 1200;
  const gains = React.useMemo(() => trackGains(tracks, mix), [tracks, mix]);
  const busWaves = React.useMemo(
    () => Object.fromEntries(groups.filter((g) => g.tracks.length > 1).map((g) => [g.name, busPeaks(g.tracks, peaks, gains)])),
    [groups, peaks, gains]
  );
  const loading = progress !== null && progress.done < progress.total;
  const status =
    engineState === "error"
      ? engineRef.current?.error ?? "Playback failed"
      : loading
      ? `Getting ready · ${progress.done} of ${progress.total} tracks`
      : engineState === "buffering"
      ? "Getting ready…"
      : "";

  return (
    <Player theme={theme}>
      <Transport theme={theme}>
        <RoundPlay theme={theme} type="button" onClick={toggle} aria-label={engineState === "paused" || engineState === "error" ? "Play" : "Pause"}>
          {engineState === "paused" || engineState === "error" ? "▶" : "❚❚"}
        </RoundPlay>
        <Time ref={timeRef}>0:00 / {formatTime(duration)}</Time>
        <Divider theme={theme} />
        <MasterLabel theme={theme}>
          Master
          <Fader label="Master volume" value={mix.masterDb} onChange={(masterDb) => setMix((m) => ({ ...m, masterDb }))} />
        </MasterLabel>
        <Meter theme={theme} ref={meterRef} aria-hidden="true" title="Output (red = clipped; click to reset)" onClick={() => meterRef.current?.querySelectorAll("span").forEach((s) => delete (s as HTMLElement).dataset.clip)}>
          <span><i /></span>
          <span><i /></span>
        </Meter>
        <Divider theme={theme} />
        {loop ? (
          <Toggle theme={theme} type="button" $on $text $tone="#e8c547" onClick={() => setLoop(null)} aria-label="Clear loop">
            Loop {formatTime(loop.start)}–{formatTime(loop.end)} ✕
          </Toggle>
        ) : (
          <Status theme={theme}>Drag the timeline to loop</Status>
        )}
        <Divider theme={theme} />
        <Label>
          Mix
          <select value={selected} onChange={(e) => choose(e.target.value)} aria-label="Load a mix">
            {selected === "" ? <option value="">Your changes</option> : null}
            {mixes.map((m, i) => (
              <option key={m.name} value={m.name}>
                {m.name}
                {i === 0 && mixes.length > 1 ? " (default)" : ""}
              </option>
            ))}
            <option value={FLAT}>Flat (all faders at 0 dB)</option>
          </select>
        </Label>
        {onSaveMixes ? (
          <>
            <Toggle theme={theme} type="button" $text disabled={saving} onClick={saveAs} title="Clients hear the first saved mix by default">
              Save mix…
            </Toggle>
            {mixes.findIndex((m) => m.name === selected) > 0 ? (
              <Toggle theme={theme} type="button" $text disabled={saving} onClick={() => saveMixes([mixes.find((m) => m.name === selected)!, ...mixes.filter((m) => m.name !== selected)], selected)}>
                Make default
              </Toggle>
            ) : null}
            {mixes.some((m) => m.name === selected) ? (
              <Toggle
                theme={theme}
                type="button"
                $text
                disabled={saving}
                onClick={() => window.confirm(`Delete the mix “${selected}”?`) && saveMixes(mixes.filter((m) => m.name !== selected), "")}
              >
                Delete mix
              </Toggle>
            ) : null}
          </>
        ) : null}
        {status ? (
          <Status theme={theme} role="status">
            {engineState !== "error" ? <Spinner theme={theme} aria-hidden="true" /> : null}
            {status}
          </Status>
        ) : null}
      </Transport>

      <Grid>
        <Ruler ref={rulerRef} theme={theme} {...rulerHandlers} role="slider" aria-label="Timeline" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={0} tabIndex={-1}>
          {Array.from({ length: Math.floor(duration / tickStep) + 1 }, (_, i) => {
            const t = i * tickStep;
            return (
              <Tick key={i} style={{ left: `${(t / duration) * 100}%` }}>
                <TickLabel $align={i === 0 ? "start" : duration - t < tickStep * 0.4 ? "end" : "middle"}>{formatTime(t)}</TickLabel>
              </Tick>
            );
          })}
          <MinorTicks
            theme={theme}
            style={{ background: `repeating-linear-gradient(to right, currentColor 0 1px, transparent 1px ${((tickStep / 5) / duration) * 100}%)` }}
          />
          {shownLoop ? <LoopShade theme={theme} style={{ left: `${(shownLoop.start / duration) * 100}%`, width: `${((shownLoop.end - shownLoop.start) / duration) * 100}%` }} /> : null}
        </Ruler>
        {laneRef ? <MarkerLane ref={laneRef} /> : null}

        {groups.map((group) => {
          const gm = mix.groups[group.name];
          const single = group.tracks.length === 1 ? group.tracks[0] : null;
          return (
            <Card key={group.name} theme={theme} $colour={group.colour}>
              {single ? null : (
                <Row theme={theme}>
                  <Strip $colour={group.colour} $tree={!gm.collapsed}>
                    <Name $group>
                      <Collapse type="button" aria-expanded={!gm.collapsed} aria-label={`${gm.collapsed ? "Show" : "Hide"} ${group.name} tracks`} onClick={() => setGroup(group.name, { collapsed: !gm.collapsed })}>
                        ▼
                      </Collapse>
                      <span>{group.name} ({group.tracks.length})</span>
                      <Badge theme={theme}>Bus</Badge>
                    </Name>
                    <Controls>
                      <Toggle theme={theme} type="button" $on={gm.mute} $tone="#d9893b" aria-pressed={gm.mute} aria-label={`Mute ${group.name}`} onClick={() => setGroup(group.name, { mute: !gm.mute })}>M</Toggle>
                      <Toggle theme={theme} type="button" $on={gm.solo} $tone="#c9b458" aria-pressed={gm.solo} aria-label={`Solo ${group.name}`} onClick={() => setGroup(group.name, { solo: !gm.solo })}>S</Toggle>
                      <Fader label={`${group.name} bus volume`} value={gm.volumeDb} onChange={(volumeDb) => setGroup(group.name, { volumeDb })} />
                      <PanKnob theme={theme} colour={group.colour} label={`${group.name} bus pan`} value={gm.pan} onChange={(pan) => setGroup(group.name, { pan })} />
                    </Controls>
                  </Strip>
                  <WaveCell onPointerDown={(e) => engineRef.current?.seek(timeAt(e))}>
                    <Waveform peaks={busWaves[group.name]} colour={group.colour} dim={group.tracks.every((t) => gains[t.id] === 0)} />
                  </WaveCell>
                </Row>
              )}
              {gm.collapsed && !single
                ? null
                : group.tracks.map((t, i) => (
                    <TrackRow
                      key={t.id}
                      theme={theme}
                      track={t}
                      label={t.name}
                      child={!single}
                      last={i === group.tracks.length - 1}
                      mix={mix.tracks[t.id]}
                      colour={group.colour}
                      peaks={peaks[t.id]}
                      silent={gains[t.id] === 0}
                      onChange={(patch) => setTrack(t.id, patch)}
                      onSeek={(e) => engineRef.current?.seek(timeAt(e))}
                    />
                  ))}
            </Card>
          );
        })}

        <PlayheadLane aria-hidden="true">
          <Playhead theme={theme} ref={playheadRef} />
        </PlayheadLane>
      </Grid>
    </Player>
  );
});
MultitrackPlayer.displayName = "MultitrackPlayer";

/** Positions the playhead over the waveform column only. */
const PlayheadLane = styled.div`
  position: absolute;
  top: 0;
  bottom: 0;
  left: ${STRIP};
  right: ${WAVE_INSET};
  pointer-events: none;

  @media (max-width: 640px) {
    left: 0;
  }
`;

const TrackRow: React.FC<{
  theme: Theme;
  track: MultitrackTrack;
  label: string;
  /** Sits under a bus header. */
  child: boolean;
  /** The bus's last track: its tree line ends here. */
  last: boolean;
  mix: TrackMix;
  colour: string;
  peaks: Uint8Array;
  silent: boolean;
  onChange: (patch: Partial<TrackMix>) => void;
  onSeek: (e: React.PointerEvent<HTMLElement>) => void;
}> = ({ theme, track, label, child, last, mix, colour, peaks, silent, onChange, onSeek }) => (
  <Row theme={theme} $child={child}>
    <Strip $colour={colour} $child={child} $last={last} title={`${track.file}${track.channels === 2 ? " (stereo)" : ""}`}>
      <Name $group={!child}>
        <span>{label}</span>
      </Name>
      <Controls>
      <Toggle theme={theme} type="button" $on={mix.mute} $tone="#d9893b" aria-pressed={mix.mute} aria-label={`Mute ${track.name}`} onClick={() => onChange({ mute: !mix.mute })}>M</Toggle>
      <Toggle theme={theme} type="button" $on={mix.solo} $tone="#c9b458" aria-pressed={mix.solo} aria-label={`Solo ${track.name}`} onClick={() => onChange({ solo: !mix.solo })}>S</Toggle>
      <Toggle theme={theme} type="button" $on={mix.invert} aria-pressed={mix.invert} aria-label={`Invert polarity of ${track.name}`} title="Invert polarity" onClick={() => onChange({ invert: !mix.invert })}>Ø</Toggle>
      <Fader label={`${track.name} volume`} value={mix.volumeDb} onChange={(volumeDb) => onChange({ volumeDb })} />
      <PanKnob theme={theme} colour={colour} label={`${track.name} pan`} value={mix.pan} onChange={(pan) => onChange({ pan })} />
      </Controls>
    </Strip>
    <WaveCell onPointerDown={onSeek}>
      <Waveform peaks={peaks} colour={colour} dim={silent} />
    </WaveCell>
  </Row>
);

export default MultitrackPlayer;
