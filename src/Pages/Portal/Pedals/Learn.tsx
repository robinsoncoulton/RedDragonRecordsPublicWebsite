import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { ActionButton, Meta } from "../IndexList";
import { Calculator } from "./Calculator";
import type { Problem } from "./check";
import { Lesson, withParts } from "./lesson";
import { LESSONS, LEVELS } from "./lessons";
import { Goal, met, reading } from "./mark";
import type { Job, Result } from "./measure.worker";
import type { Netlist } from "./netlist";
import type { Part } from "./parts";
import { Study, writeStudy } from "./study";
import { Quiet, control } from "./styles";
import type { Worked } from "./sums";

const Panel = styled.section<ThemedElementProps>`
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.xl};
  align-items: start;
  margin-bottom: ${designTokens.spacing.lg};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).surface};

  header {
    grid-column: 1 / -1;
  }
  header,
  nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${designTokens.spacing.sm};
  }
  h2,
  h3,
  p,
  ul,
  ol {
    margin: 0 0 ${designTokens.spacing.sm};
  }
  h2 {
    font-size: ${designTokens.fontSize.lg};
  }
  h3 {
    font-size: ${designTokens.fontSize.sm};
  }
  p,
  li {
    max-width: 75ch;
    font-size: ${designTokens.fontSize.sm};
    line-height: ${designTokens.lineHeight.normal};
  }
  ul {
    display: grid;
    gap: ${designTokens.spacing.xs};
    padding: 0;
    list-style: none;
  }
  ol {
    padding-left: 1.2em;
  }
  li button {
    width: 100%;
    text-align: left;
    white-space: normal;
  }
  select {
    ${control}
  }
  summary {
    cursor: pointer;
    font-size: ${designTokens.fontSize.sm};
  }
  @media (max-width: 1000px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;
/** Side by side where there's room, to keep the board in view. */
const Sums = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
  gap: 0 ${designTokens.spacing.md};
`;
/** Stays in view while you scroll through the sums. */
const Beside = styled.div`
  @media (min-width: 1001px) {
    position: sticky;
    top: 6.5rem;
  }
`;
const Choice = styled(Quiet)<{ $right?: boolean }>`
  &&[aria-pressed="true"] {
    color: ${({ theme, $right }) => getColors(theme)[$right ? "success" : "danger"]};
  }
`;
const Mark = styled.b<ThemedElementProps & { $ok: boolean }>`
  font-size: inherit;
  color: ${({ theme, $ok }) => getColors(theme)[$ok ? "success" : "textMuted"]};
`;

const DECIBELS: Worked = { sum: "decibels", with: { level: -6 }, note: "The targets are in decibels because your ear hears ratios: 6 dB is twice the voltage, 20 dB is ten times." };

/** What the circuit on the board measures now; null while that's being worked out. */
function useMarks(netlist: Netlist, goals: Goal[]): Result["marks"] | null {
  const [result, setResult] = React.useState<{ netlist: Netlist; goals: Goal[]; marks: Result["marks"] } | null>(null);
  React.useEffect(() => {
    const worker = new Worker(new URL("./measure.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<Result>) => setResult({ netlist, goals, marks: e.data.marks });
    // A slider being dragged changes the circuit many times a second.
    const wait = setTimeout(() => worker.postMessage({ netlist, goals } as Job), 150);
    return () => {
      clearTimeout(wait);
      worker.terminate();
    };
  }, [netlist, goals]);
  return result && result.netlist === netlist && result.goals === goals ? result.marks : null;
}

interface Props {
  lesson: Lesson;
  netlist: Netlist;
  problems: Problem[];
  done: string[];
  onDone: (id: string) => void;
  onOpen: (id: string) => void;
  /** Puts these parts on the board in place of what's there. */
  onPut: (parts: Part[]) => void;
  /** Points out parts on the board and in the kit; none to stop. */
  onPoint: (parts: string[]) => void;
  /** The schematic, kept beside the sums, as the board is further down the page. */
  drawing: React.ReactNode;
  /** The assistant, given how far this lesson has got. */
  ask: (study: Study) => React.ReactNode;
}

/** One lesson. Give it the lesson's id as its key, so that each starts afresh. */
export const Learn: React.FC<Props> = ({ lesson, netlist, problems, done, onDone, onOpen, onPut, onPoint, drawing, ask }) => {
  const { theme } = useTheme();
  const [picked, setPicked] = React.useState<number | null>(null);
  const [hints, setHints] = React.useState(0);
  const marks = useMarks(netlist, lesson.goals);
  const option = picked === null ? null : lesson.options![picked];
  const works = !!marks && lesson.goals.every((g, i) => met(g, marks[i]));
  // Stays up once earned, so there's time to read it while trying other values.
  const [solved, setSolved] = React.useState(false);
  const { id } = lesson;
  React.useEffect(() => {
    if (lesson.options ? !option?.right : !works || problems.length > 0) return;
    setSolved(true);
    onDone(id);
  }, [lesson, option, works, problems, id, onDone]);

  const at = LESSONS.indexOf(lesson);
  const next = LESSONS[at + 1];
  const study = React.useMemo(() => writeStudy(lesson, { hints, picked, marks, solved }), [lesson, hints, picked, marks, solved]);
  return (
    <Panel theme={theme} aria-label="Lesson">
      <header>
        <select aria-label="Lesson" value={id} onChange={(e) => onOpen(e.target.value)}>
          {LEVELS.map((level) => (
            <optgroup key={level.name} label={level.name}>
              {level.lessons.map((l) => (
                <option key={l.id} value={l.id}>{`${done.includes(l.id) ? "✓ " : ""}${l.title}${l.options ? " (quick question)" : ""}`}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <Meta theme={theme}>{`${LESSONS.filter((l) => done.includes(l.id)).length} of ${LESSONS.length} done`}</Meta>
      </header>

      <div>
        <h2>{lesson.title}</h2>
        <p>{lesson.task}</p>
        {lesson.options && (
          <ul>
            {lesson.options.map((o, i) => (
              <li key={o.text}>
                <Choice
                  theme={theme}
                  type="button"
                  $right={o.right}
                  aria-pressed={picked === i}
                  onClick={() => {
                    setPicked(i);
                    if (o.put) onPut(withParts(lesson, o.put));
                  }}
                >
                  {o.text}
                </Choice>
              </li>
            ))}
          </ul>
        )}
        {lesson.hints && (
          <>
            {hints > 0 && <ol aria-live="polite" aria-label="Hints">{lesson.hints.slice(0, hints).map((h) => <li key={h}>{h}</li>)}</ol>}
            <nav aria-label="Help">
              {hints < lesson.hints.length ? (
                <Quiet theme={theme} type="button" onClick={() => setHints(hints + 1)}>{hints ? "Another hint" : "Give me a hint"}</Quiet>
              ) : (
                <Quiet theme={theme} type="button" onClick={() => onPut(withParts(lesson, lesson.answer))}>Show me one that works</Quiet>
              )}
              <Quiet theme={theme} type="button" onClick={() => onPut(lesson.parts)}>Start again</Quiet>
            </nav>
          </>
        )}
        <h3 style={{ marginTop: designTokens.spacing.md }}>The sums</h3>
        <Sums>{lesson.sums.map((worked) => <Calculator key={worked.note} worked={worked} onPoint={onPoint} />)}</Sums>
        <details>
          <summary>What do the decibels mean?</summary>
          <Calculator worked={DECIBELS} />
        </details>
      </div>

      <Beside>
        <div aria-live="polite">
          {option && (
            <p>
              <Mark theme={theme} $ok={!!option.right}>{option.right ? "✓ Right. " : "✗ Not that one. "}</Mark>
              {option.because}
            </p>
          )}
          {(!lesson.options || option) && (
            <>
              <h3>{lesson.options ? "Measured on the board" : "What it has to do"}</h3>
              <ul>
                {lesson.goals.map((g, i) => (
                  <li key={g.text}>
                    <Mark theme={theme} $ok={!!marks && met(g, marks[i])}>{marks ? (met(g, marks[i]) ? "✓" : "✗") : "…"}</Mark> {g.text}
                    {marks && <Mark theme={theme} $ok={met(g, marks[i])}>{` · now ${reading(g, marks[i])}`}</Mark>}
                  </li>
                ))}
              </ul>
              {!lesson.options && works && problems.length > 0 && <p>It does the job, but there's a wiring mistake to fix first: {problems[0].text}</p>}
            </>
          )}
          {solved && (
            <>
              <h3>Why it works</h3>
              <p>{lesson.why}</p>
              <h3>Now try this</h3>
              <p>{lesson.hear}</p>
              {next && <ActionButton theme={theme} type="button" $solid onClick={() => onOpen(next.id)}>{`Next: ${next.title}`}</ActionButton>}
            </>
          )}
        </div>
        {drawing}
      </Beside>
      {ask(study)}
    </Panel>
  );
};
