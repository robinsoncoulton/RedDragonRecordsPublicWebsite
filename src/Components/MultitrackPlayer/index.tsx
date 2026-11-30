import React from "react";
import styled from "styled-components";
import { designTokens } from "../../DesignSystem";
import { getColors } from "../../Styles/colors";
import { useTheme } from "../../Utils/Theme";
import { Theme } from "../../Utils/Theme/types";
import { MultitrackManifest, MultitrackTrack, SavedMix } from "../../Api/portal";
import { formatTime } from "../BeforeAfterPlayer/utils";
import { EngineState, LoopRange, MultitrackEngine } from "./engine";
import { GroupMix, Mix, TrackMix, busPeaks, defaultMix, dbToGain, mergeMix, trackGains } from "./mixer";

// Muted, distinguishable group colours that sit on the dark studio background.
const GROUP_COLOURS = ["#c8463c", "#d9893b", "#c9b458", "#6f9b5a", "#3f8f8b", "#4f78a8", "#7d62a8", "#a85a86"];
const STRIP = "15rem";

const Player = styled.div<{ theme: Theme }>`
  color: ${({ theme }) => getColors(theme).text};
  font-size: ${designTokens.fontSize.sm};
  user-select: none;
`;

const Transport = styled.div<{ theme: Theme }>`
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} 0;
  background: ${({ theme }) => getColors(theme).background};
  border-bottom: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
`;

const PlayButton = styled.button<{ theme: Theme }>`
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 50%;
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).text};
  background: none;
  color: inherit;
  font-size: ${designTokens.fontSize.lg};
  cursor: pointer;
`;

const Time = styled.span`
  font-variant-numeric: tabular-nums;
  min-width: 9ch;
`;

const Label = styled.label`
  display: inline-flex;
  align-items: center;
  gap: ${designTokens.spacing.sm};
`;

const Toggle = styled.button<{ theme: Theme; $on?: boolean; $tone?: string }>`
  min-width: 1.9rem;
  padding: 2px ${designTokens.spacing.xs};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.sm};
  background: ${({ $on, $tone, theme }) => ($on ? $tone ?? getColors(theme).text : "transparent")};
  color: ${({ $on, theme }) => ($on ? getColors(theme).background : "inherit")};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  cursor: pointer;

  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).accent};
  }
`;

const Meter = styled.span<{ theme: Theme }>`
  display: inline-grid;
  gap: 2px;
  width: 6rem;
  span {
    height: 4px;
    background: ${({ theme }) => getColors(theme).surfaceMuted};
    position: relative;
    overflow: hidden;
  }
  span > i {
    position: absolute;
    inset: 0;
    transform-origin: left;
    transform: scaleX(0);
    background: ${({ theme }) => getColors(theme).success};
  }
  span[data-clip="true"] > i {
    background: ${({ theme }) => getColors(theme).danger};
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
  height: 1.75rem;
  cursor: text;
  border-bottom: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.xs};
  touch-action: none;

  @media (max-width: 640px) {
    grid-column: 1;
  }
`;

const Tick = styled.span`
  position: absolute;
  z-index: 1;
  bottom: 2px;
  padding-left: 3px;
  border-left: 1px solid currentColor;
  line-height: 1;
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

const Row = styled.div<{ theme: Theme; $bus?: boolean }>`
  display: contents;
  > * {
    border-bottom: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    ${({ $bus, theme }) =>
      $bus
        ? `margin-top: ${designTokens.spacing.lg}; background: ${getColors(theme).surfaceMuted};`
        : ""}
  }
`;

const Strip = styled.div<{ $colour: string; $group?: boolean }>`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.sm} ${designTokens.spacing.sm}
    ${({ $group }) => ($group ? designTokens.spacing.sm : designTokens.spacing.lg)};
  border-left: 4px solid ${({ $colour }) => $colour};
  min-width: 0;

  input[type="range"] {
    width: 5.5rem;
    accent-color: ${({ $colour }) => $colour};
  }
`;

const Name = styled.span<{ $group?: boolean }>`
  flex: 1 0 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-weight: ${({ $group }) => ($group ? 600 : 400)};
`;

const Collapse = styled.button`
  background: none;
  border: 0;
  padding: 0;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  text-align: left;
`;

const WaveCell = styled.div`
  position: relative;
  min-height: 3.5rem;
  cursor: pointer;
`;

const Canvas = styled.canvas`
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
`;

const Status = styled.span<{ theme: Theme }>`
  color: ${({ theme }) => getColors(theme).textMuted};
`;

const decodePeaks = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/** Mirrored peak waveform; redraws only when its size or data changes. */
const Waveform: React.FC<{ peaks: Uint8Array; colour: string; dim: boolean }> = React.memo(({ peaks, colour, dim }) => {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const { width, height } = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      const g = canvas.getContext("2d");
      if (!g) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.fillStyle = colour;
      g.globalAlpha = dim ? 0.3 : 0.85;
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
          (bar.firstElementChild as HTMLElement).style.transform = `scaleX(${Math.min(1, hold[i])})`;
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
  const tickStep = [5, 10, 15, 30, 60, 120, 300, 600].find((s) => duration / s <= 12) ?? 1200;
  const gains = React.useMemo(() => trackGains(tracks, mix), [tracks, mix]);
  const busWaves = React.useMemo(
    () => Object.fromEntries(groups.filter((g) => g.tracks.length > 1).map((g) => [g.name, busPeaks(g.tracks, peaks, gains)])),
    [groups, peaks, gains]
  );
  const status = { paused: "", buffering: "Loading…", playing: "", error: engineRef.current?.error ?? "Playback failed" }[engineState];

  return (
    <Player theme={theme}>
      <Transport theme={theme}>
        <PlayButton theme={theme} type="button" onClick={toggle} aria-label={engineState === "paused" || engineState === "error" ? "Play" : "Pause"}>
          {engineState === "paused" || engineState === "error" ? "▶" : "❚❚"}
        </PlayButton>
        <Time ref={timeRef}>0:00 / {formatTime(duration)}</Time>
        <Label>
          Master
          <Fader label="Master volume" value={mix.masterDb} onChange={(masterDb) => setMix((m) => ({ ...m, masterDb }))} />
        </Label>
        <Meter theme={theme} ref={meterRef} aria-hidden="true" title="Output (red = clipped; click to reset)" onClick={() => meterRef.current?.querySelectorAll("span").forEach((s) => delete (s as HTMLElement).dataset.clip)}>
          <span><i /></span>
          <span><i /></span>
        </Meter>
        {loop ? (
          <Toggle theme={theme} type="button" $on onClick={() => setLoop(null)} aria-label="Clear loop">
            Loop {formatTime(loop.start)}–{formatTime(loop.end)} ✕
          </Toggle>
        ) : (
          <Status theme={theme}>Drag the timeline to loop</Status>
        )}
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
            <Toggle theme={theme} type="button" disabled={saving} onClick={saveAs} title="Clients hear the first saved mix by default">
              Save mix…
            </Toggle>
            {mixes.findIndex((m) => m.name === selected) > 0 ? (
              <Toggle theme={theme} type="button" disabled={saving} onClick={() => saveMixes([mixes.find((m) => m.name === selected)!, ...mixes.filter((m) => m.name !== selected)], selected)}>
                Make default
              </Toggle>
            ) : null}
            {mixes.some((m) => m.name === selected) ? (
              <Toggle
                theme={theme}
                type="button"
                disabled={saving}
                onClick={() => window.confirm(`Delete the mix “${selected}”?`) && saveMixes(mixes.filter((m) => m.name !== selected), "")}
              >
                Delete mix
              </Toggle>
            ) : null}
          </>
        ) : null}
        {status ? <Status theme={theme} role="status">{status}</Status> : null}
      </Transport>

      <Grid>
        <Ruler theme={theme} {...rulerHandlers} role="slider" aria-label="Timeline" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={0} tabIndex={-1}>
          {Array.from({ length: Math.floor(duration / tickStep) + 1 }, (_, i) => (
            <Tick key={i} style={{ left: `${((i * tickStep) / duration) * 100}%` }}>
              {formatTime(i * tickStep)}
            </Tick>
          ))}
          {shownLoop ? <LoopShade theme={theme} style={{ left: `${(shownLoop.start / duration) * 100}%`, width: `${((shownLoop.end - shownLoop.start) / duration) * 100}%` }} /> : null}
        </Ruler>
        {laneRef ? <MarkerLane ref={laneRef} /> : null}

        {groups.map((group) => {
          const gm = mix.groups[group.name];
          const single = group.tracks.length === 1 ? group.tracks[0] : null;
          return (
            <React.Fragment key={group.name}>
              {single ? null : (
                <Row theme={theme} $bus>
                  <Strip $colour={group.colour} $group>
                    <Name $group>
                      <Collapse type="button" aria-expanded={!gm.collapsed} onClick={() => setGroup(group.name, { collapsed: !gm.collapsed })}>
                        {gm.collapsed ? "▸" : "▾"} {group.name} ({group.tracks.length})
                      </Collapse>
                    </Name>
                    <Toggle theme={theme} type="button" $on={gm.mute} $tone="#d9893b" aria-pressed={gm.mute} aria-label={`Mute ${group.name}`} onClick={() => setGroup(group.name, { mute: !gm.mute })}>M</Toggle>
                    <Toggle theme={theme} type="button" $on={gm.solo} $tone="#c9b458" aria-pressed={gm.solo} aria-label={`Solo ${group.name}`} onClick={() => setGroup(group.name, { solo: !gm.solo })}>S</Toggle>
                    <Fader label={`${group.name} bus volume`} value={gm.volumeDb} onChange={(volumeDb) => setGroup(group.name, { volumeDb })} />
                    <PanKnob theme={theme} colour={group.colour} label={`${group.name} bus pan`} value={gm.pan} onChange={(pan) => setGroup(group.name, { pan })} />
                  </Strip>
                  <WaveCell onPointerDown={(e) => engineRef.current?.seek(timeAt(e))}>
                    <Waveform peaks={busWaves[group.name]} colour={group.colour} dim={group.tracks.every((t) => gains[t.id] === 0)} />
                  </WaveCell>
                </Row>
              )}
              {gm.collapsed && !single
                ? null
                : group.tracks.map((t) => (
                    <TrackRow
                      key={t.id}
                      theme={theme}
                      track={t}
                      label={t.name}
                      mix={mix.tracks[t.id]}
                      colour={group.colour}
                      peaks={peaks[t.id]}
                      silent={gains[t.id] === 0}
                      onChange={(patch) => setTrack(t.id, patch)}
                      onSeek={(e) => engineRef.current?.seek(timeAt(e))}
                    />
                  ))}
            </React.Fragment>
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
  right: 0;
  pointer-events: none;

  @media (max-width: 640px) {
    left: 0;
  }
`;

const TrackRow: React.FC<{
  theme: Theme;
  track: MultitrackTrack;
  label: string;
  mix: TrackMix;
  colour: string;
  peaks: Uint8Array;
  silent: boolean;
  onChange: (patch: Partial<TrackMix>) => void;
  onSeek: (e: React.PointerEvent<HTMLElement>) => void;
}> = ({ theme, track, label, mix, colour, peaks, silent, onChange, onSeek }) => (
  <Row theme={theme}>
    <Strip $colour={colour} title={`${track.file}${track.channels === 2 ? " (stereo)" : ""}`}>
      <Name>{label}</Name>
      <Toggle theme={theme} type="button" $on={mix.mute} $tone="#d9893b" aria-pressed={mix.mute} aria-label={`Mute ${track.name}`} onClick={() => onChange({ mute: !mix.mute })}>M</Toggle>
      <Toggle theme={theme} type="button" $on={mix.solo} $tone="#c9b458" aria-pressed={mix.solo} aria-label={`Solo ${track.name}`} onClick={() => onChange({ solo: !mix.solo })}>S</Toggle>
      <Toggle theme={theme} type="button" $on={mix.invert} aria-pressed={mix.invert} aria-label={`Invert polarity of ${track.name}`} title="Invert polarity" onClick={() => onChange({ invert: !mix.invert })}>Ø</Toggle>
      <Fader label={`${track.name} volume`} value={mix.volumeDb} onChange={(volumeDb) => onChange({ volumeDb })} />
      <PanKnob theme={theme} colour={colour} label={`${track.name} pan`} value={mix.pan} onChange={(pan) => onChange({ pan })} />
    </Strip>
    <WaveCell onPointerDown={onSeek}>
      <Waveform peaks={peaks} colour={colour} dim={silent} />
    </WaveCell>
  </Row>
);

export default MultitrackPlayer;
