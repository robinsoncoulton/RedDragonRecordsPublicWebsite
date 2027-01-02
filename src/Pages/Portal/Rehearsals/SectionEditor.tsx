import React from "react";
import styled from "styled-components";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { RehearsalTake } from "../../../Api/portal";
import { Meta } from "../IndexList";
import { barsOf, beatFor, edgesOf, lettersOf, withEdgesAt } from "./sections";

/** Wide enough to aim at one beat. Longer takes scroll. */
const PX_PER_BEAT = 6;

const Scroller = styled.div`
  overflow-x: auto;
  margin-top: ${designTokens.spacing.xs};
`;

const Track = styled.div<ThemedElementProps>`
  position: relative;
  height: 8rem;
  background: ${({ theme }) => getColors(theme).surface};
  overflow: hidden;
  cursor: pointer;

  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
  }
`;

const Part = styled.div<ThemedElementProps & { $colour?: string }>`
  position: absolute;
  top: 0;
  bottom: 0;
  padding-top: ${designTokens.spacing.xs};
  background: ${({ theme, $colour }) => ($colour ? `color-mix(in srgb, ${$colour} 55%, ${getColors(theme).surface})` : getColors(theme).surfaceMuted)};
  text-align: center;
  overflow: hidden;
  white-space: nowrap;
  pointer-events: none;

  small {
    display: block;
    font-size: ${designTokens.fontSize.xs};
  }
`;

const Edge = styled.div<ThemedElementProps & { $held: boolean }>`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 24px;
  margin-left: -12px;
  cursor: ew-resize;
  touch-action: none;

  &::before {
    content: "";
    position: absolute;
    inset: 0 ${({ $held }) => ($held ? 10 : 11)}px;
    background: ${({ theme, $held }) => ($held ? getColors(theme).primary : getColors(theme).text)};
  }
  &::after {
    content: "";
    position: absolute;
    left: 7px;
    bottom: 0;
    width: 10px;
    height: 24px;
    border-radius: ${designTokens.radius.sm};
    background: ${({ theme, $held }) => ($held ? getColors(theme).primary : getColors(theme).text)};
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: -2px;
  }
`;

const Playhead = styled.span<ThemedElementProps>`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: ${({ theme }) => getColors(theme).primary};
  pointer-events: none;
`;

const Names = styled.ol<ThemedElementProps>`
  list-style: none;
  margin: ${designTokens.spacing.sm} 0 0;
  padding: 0;
  display: flex;
  flex-wrap: wrap;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  font-size: ${designTokens.fontSize.sm};

  select {
    margin-right: ${designTokens.spacing.xs};
    padding: ${designTokens.spacing.xs};
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
    border-radius: ${designTokens.radius.sm};
    background: ${({ theme }) => getColors(theme).surface};
    color: ${({ theme }) => getColors(theme).text};
    font: inherit;
  }
`;

/** Further than a hand moves in a double-click. */
const DRAG_PX = 4;

/** The waveform with a line for each beat. Memoised: it's thousands of points, and everything over it moves. */
const Ghost = React.memo<{ wave: number[]; beats: number[]; startMs: number; lengthMs: number; colour: string }>(({ wave, beats, startMs, lengthMs, colour }) => (
  <>
    <svg viewBox={`0 0 ${lengthMs} 1`} preserveAspectRatio="none" aria-hidden="true">
      <path d={beats.map((b) => `M${b - startMs} 0V1`).join("")} stroke={colour} strokeOpacity={0.16} strokeWidth={1} vectorEffect="non-scaling-stroke" />
    </svg>
    <svg viewBox={`0 -100 ${wave.length} 200`} preserveAspectRatio="none" aria-hidden="true">
      <path d={`M0 0${wave.map((v, i) => `L${i + 0.5} ${-v}`).join("")}L${wave.length} 0${wave.map((v, i) => `L${i + 0.5} ${v}`).reverse().join("")}Z`} fill={colour} fillOpacity={0.4} />
    </svg>
  </>
));

/** A take's sections over its waveform, with edges to drag from beat to beat or join across. */
export const SectionEditor: React.FC<{
  take: RehearsalTake;
  /** All of them, for the parts to choose from. */
  takes: RehearsalTake[];
  colours: Map<string, string>;
  now: number;
  play: (ms: number) => void;
  onMove: (edge: number, ms: number) => void;
  onJoin: (edge: number) => void;
  onRename: (section: number, letter: string) => void;
}> = ({ take, takes, colours, now, play, onMove, onJoin, onRename }) => {
  const { theme } = useTheme();
  const track = React.useRef<HTMLDivElement | null>(null);
  /** The edge being moved, and where it's got to. */
  const [held, setHeld] = React.useState<{ edge: number; ms: number } | null>(null);
  const pressedAt = React.useRef(0);
  const edges = edgesOf(take);
  const { used, next } = lettersOf(takes);
  const join = (edge: number) => {
    setHeld(null);
    // The first and last have nothing on the other side.
    if (edge > 0 && edge < take.sections.length) onJoin(edge);
  };
  const shown = held ? withEdgesAt(take, edges.map((ms, i) => (i === held.edge ? held.ms : ms))) : take;
  const lengthMs = take.endMs - take.startMs;
  const left = (ms: number) => `${((ms - take.startMs) / lengthMs) * 100}%`;
  const msAt = (clientX: number) => {
    const box = track.current!.getBoundingClientRect();
    return take.startMs + ((clientX - box.left) / box.width) * lengthMs;
  };
  const letGo = () => {
    if (held && held.ms !== edges[held.edge]) onMove(held.edge, held.ms);
    setHeld(null);
  };
  return (
    <>
      <Meta theme={theme}>Drag an edge to where the section really changes. It jumps from beat to beat. Double-click an edge to join the two sections. Click anywhere else to hear it from there.</Meta>
      <Scroller>
        <Track theme={theme} ref={track} style={{ minWidth: take.beats.length * PX_PER_BEAT }} onClick={(e) => play(msAt(e.clientX))}>
          {shown.sections.map((s, i) => (
            <Part key={i} theme={theme} $colour={colours.get(s.letter)} style={{ left: left(s.startMs), width: `${((s.endMs - s.startMs) / lengthMs) * 100}%` }}>
              <strong>{s.letter}</strong>
              <small>{barsOf(s.bars)}</small>
            </Part>
          ))}
          <Ghost wave={take.wave} beats={take.beats} startMs={take.startMs} lengthMs={lengthMs} colour={getColors(theme).text} />
          {now >= take.startMs && now < take.endMs ? <Playhead theme={theme} style={{ left: left(now) }} /> : null}
          {edgesOf(shown).map((ms, i) => (
            <Edge
              key={i}
              theme={theme}
              $held={held?.edge === i}
              style={{ left: left(ms) }}
              role="slider"
              tabIndex={0}
              aria-label={i === 0 ? `Start of ${take.sections[0].letter}` : i === take.sections.length ? `End of ${take.sections[i - 1].letter}` : `Between ${take.sections[i - 1].letter} and ${take.sections[i].letter}`}
              aria-valuemin={take.startMs}
              aria-valuemax={take.endMs}
              aria-valuenow={ms}
              aria-valuetext={formatTime(ms / 1000)}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={() => join(i)}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                pressedAt.current = e.clientX;
                setHeld({ edge: i, ms });
              }}
              onPointerMove={(e) => {
                if (held?.edge !== i || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
                if (held.ms !== edges[i] || Math.abs(e.clientX - pressedAt.current) >= DRAG_PX) setHeld({ edge: i, ms: beatFor(take, i, msAt(e.clientX)) });
              }}
              onPointerUp={letGo}
              onPointerCancel={() => setHeld(null)}
              onKeyDown={(e) => {
                if (e.key === "Delete" || e.key === "Backspace") return join(i);
                const by = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
                if (!by) return;
                e.preventDefault();
                setHeld({ edge: i, ms: beatFor(take, i, ms, by) });
              }}
              // Once the key comes up, so holding it down is one change.
              onKeyUp={letGo}
              onBlur={letGo}
            />
          ))}
        </Track>
      </Scroller>
      <Names theme={theme}>
        {shown.sections.map((s, i) => (
          <li key={i}>
            <select value={s.letter} aria-label={`What the section at ${formatTime(s.startMs / 1000)} is`} onChange={(e) => onRename(i, e.target.value)}>
              {used.map((l) => (
                <option key={l}>{l}</option>
              ))}
              {used.includes(next) ? null : <option value={next}>New section ({next})</option>}
              <option>Fill</option>
              <option>Rest</option>
            </select>
            {barsOf(s.bars)}
          </li>
        ))}
      </Names>
    </>
  );
};
