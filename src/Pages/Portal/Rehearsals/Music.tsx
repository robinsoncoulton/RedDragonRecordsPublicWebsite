import React from "react";
import styled from "styled-components";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { RehearsalAnalysis, RehearsalEdge, RehearsalJob, RehearsalLine, RehearsalPoint, rehearsals } from "../../../Api/portal";
import { FormStatus, TextInput } from "../../Join/styles";
import { ActionButton, Meta, Panel, SectionTitle } from "../IndexList";
import { SectionEditor } from "./SectionEditor";
import { Moment, Speaker, barsOf, coloursOf, joinAt, momentsOf, moveEdge, playingAt, renameSection, speakersOf, withEdits, withoutEdits } from "./sections";

const POLL_MS = 3000;

const Timeline = styled.div<ThemedElementProps>`
  position: relative;
  height: 5rem;
  margin-top: ${designTokens.spacing.lg};
  border-radius: ${designTokens.radius.md};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  background: ${({ theme }) => getColors(theme).surface};
  overflow: hidden;
  cursor: pointer;

  svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    fill: ${({ theme }) => getColors(theme).textMuted};
    pointer-events: none;
  }
`;

const TakeSpan = styled.button<ThemedElementProps & { $on: boolean }>`
  position: absolute;
  top: 0;
  bottom: 0;
  padding: 2px 4px;
  border: 0;
  border-left: 2px solid ${({ theme }) => getColors(theme).primary};
  background: color-mix(in srgb, ${({ theme }) => getColors(theme).primary} ${({ $on }) => ($on ? 38 : 20)}%, transparent);
  color: ${({ theme }) => getColors(theme).text};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  text-align: left;
  display: flex;
  align-items: flex-start;
  overflow: hidden;
  cursor: pointer;

  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).text};
    outline-offset: -2px;
  }
`;

const Playhead = styled.span<ThemedElementProps>`
  position: absolute;
  top: 0;
  bottom: 0;
  width: 2px;
  background: ${({ theme }) => getColors(theme).text};
  pointer-events: none;
`;

const Takes = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${designTokens.spacing.lg};
`;

const TakeHead = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  margin-bottom: ${designTokens.spacing.sm};
`;

const Strip = styled.div`
  overflow-x: auto;

  > div {
    display: flex;
    gap: 2px;
  }
`;

const Section = styled.button<ThemedElementProps & { $colour?: string; $on: boolean }>`
  flex: 1 1 0;
  min-width: 3.4rem;
  display: grid;
  gap: 2px;
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.xs};
  border: 2px solid ${({ theme, $on }) => ($on ? getColors(theme).text : "transparent")};
  border-radius: ${designTokens.radius.sm};
  background: ${({ theme, $colour }) => ($colour ? `color-mix(in srgb, ${$colour} 55%, ${getColors(theme).surface})` : getColors(theme).surfaceMuted)};
  color: ${({ theme }) => getColors(theme).text};
  font: inherit;
  text-align: center;
  cursor: pointer;

  strong {
    font-size: ${designTokens.fontSize.md};
  }
  small {
    font-size: ${designTokens.fontSize.xs};
    white-space: nowrap;
  }
  &:hover {
    filter: brightness(1.15);
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 1px;
  }
`;

// A box of its own, so three hours of talk doesn't push everything else off the page.
const Talk = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  max-height: 32rem;
  overflow-y: auto;
`;

const MomentButton = styled.button<ThemedElementProps & { $kind: Moment["kind"]; $on: boolean }>`
  width: 100%;
  display: grid;
  grid-template-columns: 3.5rem 1fr;
  gap: ${designTokens.spacing.sm};
  padding: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
  border: 0;
  border-left: 3px solid ${({ theme, $on }) => ($on ? getColors(theme).primary : "transparent")};
  background: ${({ theme, $kind, $on }) =>
    $kind === "take" ? `color-mix(in srgb, ${getColors(theme).primary} 20%, transparent)` : $on ? getColors(theme).surfaceMuted : "transparent"};
  color: ${({ theme, $kind }) => ($kind === "idea" ? getColors(theme).textMuted : getColors(theme).text)};
  font: inherit;
  font-weight: ${({ $kind }) => ($kind === "take" ? "bold" : "inherit")};
  text-align: left;
  cursor: pointer;

  time,
  small {
    color: ${({ theme }) => getColors(theme).textMuted};
    font-weight: normal;
  }
  &:hover {
    background: ${({ theme }) => getColors(theme).surfaceMuted};
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: -2px;
  }
`;

const Dot = styled.span<{ $colour: string }>`
  display: inline-block;
  width: 0.7em;
  height: 0.7em;
  margin-right: 0.35em;
  border-radius: 50%;
  background: ${({ $colour }) => $colour};
`;

const People = styled.ul`
  list-style: none;
  margin: 0 0 ${designTokens.spacing.lg};
  padding: 0;
  display: grid;
  gap: ${designTokens.spacing.sm};

  form {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${designTokens.spacing.sm};
  }
  input {
    flex: 1 1 9rem;
    width: auto;
    max-width: 16rem;
  }
`;

const Points = styled.ul`
  margin: 0 0 ${designTokens.spacing.md};
  padding-left: 1.2rem;
  display: grid;
  gap: ${designTokens.spacing.xs};
`;

const TimeButton = styled.button<ThemedElementProps>`
  padding: 0 ${designTokens.spacing.xs};
  border: 0;
  background: none;
  color: ${({ theme }) => getColors(theme).primary};
  font: inherit;
  font-size: ${designTokens.fontSize.sm};
  text-decoration: underline;
  cursor: pointer;
`;

const clock = (ms: number) => formatTime(ms / 1000);

/** Memoised: a long rehearsal has thousands of lines, and the playhead moves four times a second. */
const Conversation = React.memo<{ moments: Moment[]; speakers: Speaker[]; on: number; play: (ms: number) => void }>(({ moments, speakers, on, play }) => {
  const { theme } = useTheme();
  return (
    <Talk>
      {moments.map((m, i) => (
        <li key={`${m.kind}${i}`}>
          <MomentButton theme={theme} type="button" $kind={m.kind} $on={i === on} aria-current={i === on || undefined} onClick={() => play(m.startMs)}>
            <time>{clock(m.startMs)}</time>
            <span>
              {m.kind === "line" && m.voice !== null && speakers[m.voice] ? (
                <strong>
                  <Dot $colour={speakers[m.voice].colour} />
                  {speakers[m.voice].name}:{" "}
                </strong>
              ) : null}
              {m.kind === "take" ? `▶ Take ${m.number}` : m.kind === "idea" ? "♪ Trying something out" : m.text}{" "}
              {m.kind !== "line" ? <small>until {clock(m.endMs)}</small> : m.unsure ? <small>(hard to hear)</small> : null}
            </span>
          </MomentButton>
        </li>
      ))}
    </Talk>
  );
});

/** One voice: hear it, and say whose it is. */
const VoiceRow: React.FC<{ speaker: Speaker; named: boolean; lines: RehearsalLine[]; play: (ms: number) => void; onName: (name: string | null) => Promise<void> }> = ({
  speaker,
  named,
  lines,
  play,
  onName,
}) => {
  const { theme } = useTheme();
  const [draft, setDraft] = React.useState(named ? speaker.name : "");
  const [busy, setBusy] = React.useState(false);
  // Each press plays another of their lines, longest first.
  const heard = React.useRef(0);
  const samples = [...lines].sort((a, b) => b.endMs - b.startMs - (a.endMs - a.startMs)).slice(0, 5);
  const name = draft.trim();
  return (
    <li>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          onName(name || null).finally(() => setBusy(false));
        }}
      >
        <ActionButton theme={theme} type="button" disabled={!samples.length} onClick={() => play(samples[heard.current++ % samples.length].startMs)} aria-label={`Hear ${speaker.name}`}>
          ▶ <Dot $colour={speaker.colour} />
          {speaker.name}
        </ActionButton>
        <TextInput theme={theme} value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Who is this?" aria-label={`Name for ${speaker.name}`} maxLength={60} list="rehearsal-people" autoComplete="off" />
        {name !== (named ? speaker.name : "") ? (
          <ActionButton theme={theme} type="submit" $solid disabled={busy}>
            {name ? "Save" : "Not them"}
          </ActionButton>
        ) : null}
        <Meta theme={theme}>
          {lines.length} line{lines.length === 1 ? "" : "s"}
        </Meta>
      </form>
    </li>
  );
};

const KINDS: [RehearsalPoint["kind"], string][] = [
  ["decision", "Decided"],
  ["idea", "Ideas"],
  ["problem", "Not working yet"],
  ["next", "To do next"],
];

const isPending = (job: RehearsalJob<unknown> | null | undefined) => job?.status === "waiting" || job?.status === "running";

/** How one kind of analysis is getting on, and the button to start it, retry it or do it again. */
const JobStatus: React.FC<{ job: RehearsalJob<unknown> | null; running: string; intro: string; done: string; start: string; onStart: () => void }> = ({
  job,
  running,
  intro,
  done,
  start,
  onStart,
}) => {
  const { theme } = useTheme();
  return (
    <TakeHead role="status">
      <Meta theme={theme} style={{ flex: "1 1 14rem" }}>
        {job?.status === "waiting"
          ? "Waiting for the studio Mac to pick this up…"
          : job?.status === "running"
          ? running
          : job?.status === "failed"
          ? `That didn't work: ${job.error}`
          : job
          ? done
          : intro}
      </Meta>
      {isPending(job) ? null : (
        <ActionButton theme={theme} type="button" $solid={!job?.result} onClick={onStart}>
          {job?.result ? `${start} again` : job ? "Try again" : start}
        </ActionButton>
      )}
    </TakeHead>
  );
};

/** What was played and said: the takes on a timeline, the sections of each, and the talk in between. Everything clicked plays in `audio`. */
export const Music: React.FC<{ rehearsalId: string; audio: React.RefObject<HTMLAudioElement | null> }> = ({ rehearsalId, audio }) => {
  const { theme } = useTheme();
  const [analysis, setAnalysis] = React.useState<RehearsalAnalysis | undefined>(undefined);
  const [error, setError] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(0);
  const [summarising, setSummarising] = React.useState(false);
  const [editing, setEditing] = React.useState<number | null>(null);
  /** The edits before each change since this take was opened. */
  const [undo, setUndo] = React.useState<RehearsalEdge[][]>([]);

  const fail = (e: Error) => setError(e.message);
  React.useEffect(() => {
    rehearsals.analysis(rehearsalId).then(setAnalysis, fail);
  }, [rehearsalId]);

  const pending = isPending(analysis?.music) || isPending(analysis?.speech);
  React.useEffect(() => {
    if (!pending) return;
    // A dropped connection shouldn't stop it looking, so failures here are let go.
    const timer = setInterval(() => rehearsals.analysis(rehearsalId).then(setAnalysis, () => {}), POLL_MS);
    return () => clearInterval(timer);
  }, [pending, rehearsalId]);

  React.useEffect(() => {
    const player = audio.current;
    if (!player) return;
    const tick = () => setNow(player.currentTime * 1000);
    player.addEventListener("timeupdate", tick);
    player.addEventListener("seeking", tick);
    return () => {
      player.removeEventListener("timeupdate", tick);
      player.removeEventListener("seeking", tick);
    };
  }, [audio]);

  const play = React.useCallback(
    (ms: number) => {
      if (!audio.current) return;
      audio.current.currentTime = ms / 1000;
      // Refused or interrupted: the player's own button is there.
      audio.current.play().catch(() => {});
    },
    [audio],
  );
  const analyse = (stage: "music" | "speech") => {
    setError(null);
    rehearsals.analyse(rehearsalId, stage).then(setAnalysis, fail);
  };

  const summarise = () => {
    setError(null);
    setSummarising(true);
    rehearsals
      .summarise(rehearsalId)
      .then(setAnalysis, fail)
      .finally(() => setSummarising(false));
  };
  const saveEdges = (edges: RehearsalEdge[]) => {
    setError(null);
    // Shown straight away, so it doesn't jump back while it saves.
    setAnalysis((a) => a && { ...a, edges });
    rehearsals.saveEdges(rehearsalId, edges).catch((e: Error) => setError(`Your change to the sections wasn't saved: ${e.message}`));
  };
  const edit = (next: RehearsalEdge[]) => {
    setUndo([...undo, edges]);
    saveEdges(next);
  };
  const nameVoice = (number: number, name: string | null) => {
    setError(null);
    return rehearsals.nameVoice(rehearsalId, number, name).then(setAnalysis, fail);
  };

  const result = analysis?.music?.result;
  const summary = analysis?.summary?.result;
  const speech = analysis?.speech?.result;
  const heard = result?.takes ?? [];
  const edges = analysis?.edges ?? [];
  const takes = withEdits(heard, edges);
  const colours = coloursOf(takes);
  const on = playingAt(takes, now);
  const longest = Math.max(...takes.map((t) => t.endMs - t.startMs));
  const loudest = Math.max(0.001, ...(result?.levels ?? []));
  const moments = React.useMemo(() => (speech ? momentsOf(speech.lines, result?.takes ?? [], result?.ideas ?? []) : []), [speech, result]);
  const speakers = React.useMemo(() => speakersOf(speech?.voices ?? []), [speech]);
  // The last to start, since people talk over ideas.
  const onMoment = moments.reduce((found, m, i) => (m.startMs <= now && now < m.endMs ? i : found), -1);

  return (
    <>
      {result ? (
        <Timeline
          theme={theme}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            play(((e.clientX - box.left) / box.width) * result.durationMs);
          }}
        >
          <svg viewBox={`0 0 ${result.levels.length} 2`} preserveAspectRatio="none" aria-hidden="true">
            {result.levels.map((l, i) => (
              <rect key={i} x={i} y={1 - l / loudest} width={0.7} height={(2 * l) / loudest} />
            ))}
            {/* Along the bottom: where someone's talking. */}
            {speech?.lines.map((l) => (
              <rect
                key={l.startMs}
                x={(l.startMs / result.durationMs) * result.levels.length}
                y={1.88}
                width={((l.endMs - l.startMs) / result.durationMs) * result.levels.length}
                height={0.12}
                style={{ fill: getColors(theme).text }}
              />
            ))}
          </svg>
          {takes.map((t, i) => (
            <TakeSpan
              key={t.startMs}
              theme={theme}
              type="button"
              $on={on.take === i}
              style={{ left: `${(t.startMs / result.durationMs) * 100}%`, width: `${((t.endMs - t.startMs) / result.durationMs) * 100}%` }}
              aria-label={`Play take ${i + 1}, from ${clock(t.startMs)}`}
              // A mouse plays from where it points; the keyboard from the take's start.
              onClick={(e) => {
                if (e.detail) return;
                e.stopPropagation();
                play(t.startMs);
              }}
            >
              {i + 1}
            </TakeSpan>
          ))}
          <Playhead theme={theme} style={{ left: `${(now / result.durationMs) * 100}%` }} />
        </Timeline>
      ) : null}

      {error ? (
        <FormStatus theme={theme} $tone="error">
          {error}
        </FormStatus>
      ) : null}

      {analysis && speech?.lines.length ? (
        <>
          <SectionTitle>Summary</SectionTitle>
          <Panel theme={theme}>
            <JobStatus
              job={summarising ? { status: "running", error: null, result: null } : analysis.summary}
              running="Writing the summary. This can take a minute…"
              intro="Pull out what was decided, the ideas, and what's left to do. This sends what was said to OpenAI as text, never the recording."
              done="Written by AI from the conversation, so check anything that matters: each time plays the moment it came from."
              start="Summarise"
              onStart={summarise}
            />
            {summary ? (
              <>
                <p>{summary.overview}</p>
                {KINDS.map(([kind, title]) => {
                  const points = summary.points.filter((p) => p.kind === kind);
                  return points.length ? (
                    <React.Fragment key={kind}>
                      <h3 style={{ margin: `${designTokens.spacing.md} 0 ${designTokens.spacing.xs}` }}>{title}</h3>
                      <Points>
                        {points.map((p, i) => (
                          <li key={i}>
                            {p.text}
                            {p.atMs.map((ms) => (
                              <TimeButton key={ms} theme={theme} type="button" onClick={() => play(ms)} aria-label={`Play from ${clock(ms)}`}>
                                {clock(ms)}
                              </TimeButton>
                            ))}
                          </li>
                        ))}
                      </Points>
                    </React.Fragment>
                  ) : null;
                })}
              </>
            ) : null}
          </Panel>
        </>
      ) : null}

      <SectionTitle>Takes</SectionTitle>
      <Panel theme={theme}>
        {analysis ? (
          <JobStatus
            job={analysis.music}
            running="Listening to what was played…"
            intro="Find the takes in this recording, and the sections in each one."
            done={
              takes.length
                ? "The same letter and colour means the same part, in any take. Grey parts were only heard once, or are a fill or a rest between sections. Click anything to play it."
                : "No full takes were found in this recording."
            }
            start="Analyse"
            onStart={() => analyse("music")}
          />
        ) : error ? null : (
          <Meta theme={theme}>Loading…</Meta>
        )}
        {takes.length ? (
          <Takes>
            {takes.map((t, i) => (
              <li key={t.startMs}>
                <TakeHead>
                  <ActionButton theme={theme} type="button" onClick={() => play(t.startMs)} aria-label={`Play take ${i + 1}`}>
                    ▶ Take {i + 1}
                  </ActionButton>
                  <Meta theme={theme}>
                    {[`${clock(t.startMs)}–${clock(t.endMs)}`, t.bpm && `${Math.round(t.bpm)} BPM`, t.key].filter(Boolean).join(" · ")}
                  </Meta>
                  {t.sections.length && t.beats?.length ? (
                    <ActionButton theme={theme} type="button" $solid={editing === i} onClick={() => {
                        setEditing(editing === i ? null : i);
                        setUndo([]);
                      }} aria-label={editing === i ? undefined : `Edit the sections of take ${i + 1}`}>
                      {editing === i ? "Done" : "Edit sections"}
                    </ActionButton>
                  ) : null}
                  {editing === i && undo.length ? (
                    <ActionButton
                      theme={theme}
                      type="button"
                      onClick={() => {
                        saveEdges(undo[undo.length - 1]);
                        setUndo(undo.slice(0, -1));
                      }}
                    >
                      Undo
                    </ActionButton>
                  ) : null}
                  {editing === i && withoutEdits(heard[i], edges).length < edges.length ? (
                    <ActionButton theme={theme} type="button" onClick={() => edit(withoutEdits(heard[i], edges))}>
                      Put them all back
                    </ActionButton>
                  ) : null}
                </TakeHead>
                {editing === i ? (
                  <SectionEditor
                    take={t}
                    takes={takes}
                    colours={colours}
                    now={now}
                    play={play}
                    onMove={(edge, ms) => edit(moveEdge(heard[i], edges, edge, ms))}
                    onJoin={(edge) => edit(joinAt(heard, edges, i, edge))}
                    onRename={(section, letter) => edit(renameSection(heard[i], edges, section, letter))}
                  />
                ) : (
                  <Strip>
                    {/* To one scale, so a longer take looks longer. */}
                    <div style={{ width: `${((t.endMs - t.startMs) / longest) * 100}%`, minWidth: `min(100%, ${t.sections.length * 4}rem)` }}>
                      {t.sections.map((s, j) => (
                        <Section
                          key={s.startMs}
                          theme={theme}
                          type="button"
                          $colour={colours.get(s.letter)}
                          $on={on.take === i && on.section === j}
                          style={{ flexGrow: s.endMs - s.startMs }}
                          aria-label={`Play part ${s.letter} of take ${i + 1}, from ${clock(s.startMs)}, about ${barsOf(s.bars)}`}
                          onClick={() => play(s.startMs)}
                        >
                          <strong>{s.letter}</strong>
                          <small>{barsOf(s.bars)}</small>
                        </Section>
                      ))}
                    </div>
                  </Strip>
                )}
              </li>
            ))}
          </Takes>
        ) : null}
      </Panel>

      {analysis ? (
        <>
          <SectionTitle>Conversation</SectionTitle>
          <Panel theme={theme}>
            <JobStatus
              job={analysis.speech}
              running="Writing down what was said…"
              intro="Write down what was said between the takes."
              done={speech?.lines.length ? "What was said between takes. Click a line to hear it." : "Nobody was heard talking between takes."}
              start="Transcribe"
              onStart={() => analyse("speech")}
            />
            {speech?.voices.length ? (
              <>
                <Meta theme={theme}>
                  Who's who? Press ▶ to hear a voice, and again for another line. Anyone you name is recognised in this artist's other rehearsals. If one person was split in
                  two, give both the same name.
                </Meta>
                <People>
                  {speech.voices.map((v, i) => (
                    <VoiceRow
                      key={`${i}${v.name}`}
                      speaker={speakers[i]}
                      named={v.name !== null}
                      lines={speech.lines.filter((l) => l.voice === i)}
                      play={play}
                      onName={(name) => nameVoice(i, name)}
                    />
                  ))}
                </People>
                <datalist id="rehearsal-people">
                  {analysis.people.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </>
            ) : null}
            {moments.length ? <Conversation moments={moments} speakers={speakers} on={onMoment} play={play} /> : null}
          </Panel>
        </>
      ) : null}
    </>
  );
};
