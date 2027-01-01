import React from "react";
import { createPortal } from "react-dom";
import styled, { createGlobalStyle, css } from "styled-components";
import { designTokens, layoutBreakpoint } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { PedalAnswer, pedals } from "../../../Api/portal";
import { FormStatus } from "../../Join/styles";
import { ActionButton, Meta } from "../IndexList";
import { TONES, compare, writeBrief } from "./brief";
import { Problem, checkCircuit } from "./check";
import { Plan, Step, namedIn, partsOf, titleOf } from "./edits";
import { Readings, Sim } from "./engine";
import type { Point } from "./measure";
import type { Job, Result } from "./measure.worker";
import { Netlist, buildNetlist } from "./netlist";
import type { Circuit, Part } from "./parts";
import type { Section } from "./sections";
import { Prose } from "./Prose";
import type { Study } from "./study";
import { Quiet, control } from "./styles";

const STARTERS = ["What could be wrong with it?", "How does it work, stage by stage?", "Suggest some mods, and what each would sound like."];
const LESSON_STARTERS = ["Explain the idea behind this lesson.", "What should I be thinking about here?", "Where is this used in real pedals?"];
const ANSWERED_STARTERS = ["Walk me through why the answer works.", "What happens if I change the values?", "Where is this used in real pedals?"];
/** Earlier messages sent along with a question. Every one is paid for again. */
const REMEMBERED = 6;
/** Between steps when they follow on by themselves, to take in what changed. */
const PAUSE = 900;
/** How often more of the reply is typed out, in ms. */
const TICK = 25;

/** Its width. Pages with room for both move over for it; it covers part of smaller ones. */
export const SIDEBAR = 432;
const BESIDE = 1000;

const MakeRoom = createGlobalStyle<{ $open: boolean }>`
  @media (min-width: ${BESIDE}px) {
    body {
      padding-right: ${({ $open }) => ($open ? SIDEBAR : 0)}px;
      transition: padding-right 0.25s ease;
    }
  }
  /* The site's header is fixed, so it has to be told. It only fits beside the sidebar on wider screens. */
  @media (min-width: calc(${layoutBreakpoint.headerDesktop} + ${SIDEBAR}px)) {
    :root {
      --sidebar: ${({ $open }) => ($open ? SIDEBAR : 0)}px;
    }
  }
`;

const Panel = styled.section<ThemedElementProps & { $open: boolean }>`
  position: fixed;
  /* Over the site's header. */
  z-index: 2010;
  top: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  gap: ${designTokens.spacing.sm};
  box-sizing: border-box;
  width: min(${SIDEBAR}px, 100vw);
  padding: calc(env(safe-area-inset-top, 0px) + ${designTokens.spacing.md}) ${designTokens.spacing.md} calc(env(safe-area-inset-bottom, 0px) + ${designTokens.spacing.md});
  /* Plainer than the site's, for reading a lot of small text with values in it. */
  --font-body: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  font: 400 0.9375rem/1.55 var(--font-body);
  color: ${({ theme }) => getColors(theme).text};
  border-left: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  background: ${({ theme }) => getColors(theme).surface};
  transform: translateX(${({ $open }) => ($open ? "0" : "100%")});
  visibility: ${({ $open }) => ($open ? "visible" : "hidden")};
  transition: transform 0.25s ease, visibility 0.25s;

  @media (prefers-reduced-motion: reduce) {
    transition: none;
  }
  header,
  form {
    display: flex;
    align-items: end;
    justify-content: space-between;
    gap: ${designTokens.spacing.sm};
  }
  h2 {
    margin: 0;
    font-size: ${designTokens.fontSize.md};
  }
  button {
    font-family: inherit;
  }
  textarea {
    ${control}
    flex: 1;
    font-size: 0.9375rem;
    line-height: 1.45;
    resize: vertical;
  }
`;

const Talk = styled.div<ThemedElementProps>`
  flex: 1;
  display: grid;
  gap: ${designTokens.spacing.lg};
  align-content: start;
  /* Room for the scrollbar beside the text. */
  margin-right: -${designTokens.spacing.sm};
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.sm} ${designTokens.spacing.sm} 0;
  overflow-y: auto;
  overflow-wrap: anywhere;

  p,
  ul,
  ol,
  dl {
    margin: 0;
  }
  strong {
    font-weight: 650;
  }
`;
const Asked = styled.p<ThemedElementProps>`
  justify-self: end;
  max-width: 85%;
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  white-space: pre-wrap;
  border-radius: 1rem 1rem 0.25rem 1rem;
  background: ${({ theme }) => getColors(theme).primary}33;
`;
/** Something said about parts, which shows them on the drawings. */
const pointer = css<ThemedElementProps>`
  li[tabindex] {
    cursor: pointer;
    border-radius: ${designTokens.radius.sm};
  }
  li[tabindex]:hover,
  li[tabindex]:focus {
    outline: none;
    background: ${({ theme }) => getColors(theme).primary}26;
    box-shadow: 0 0 0 0.25rem ${({ theme }) => getColors(theme).primary}26;
  }
  li[tabindex]:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 0.25rem;
  }
`;
const Reply = styled.div<ThemedElementProps>`
  ${pointer}
  display: grid;
  gap: 0.75rem;

  > ul {
    display: grid;
    gap: 0.5rem;
    padding-left: 1.1rem;
  }
  > ul li::marker {
    color: ${({ theme }) => getColors(theme).primary};
  }
`;
/** The changes it offers, set apart from what it says about them. */
const Offer = styled.section<ThemedElementProps>`
  display: grid;
  gap: 0.75rem;
  padding: ${designTokens.spacing.md};
  font-size: 0.875rem;
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).border};
  border-radius: ${designTokens.radius.md};
  background: ${({ theme }) => getColors(theme).textMuted}14;

  h3 {
    margin: 0;
    font: 650 0.8125rem/1.3 var(--font-body);
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  ol {
    display: grid;
    gap: 0.6rem;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 1.5rem minmax(0, 1fr);
    gap: 0 0.6rem;
    line-height: 1.4;
  }
  li > i {
    display: grid;
    place-items: center;
    width: 1.5rem;
    height: 1.5rem;
    font: 650 0.75rem/1 var(--font-body);
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).textMuted};
    border-radius: 50%;
  }
  li[aria-current] > i {
    color: #fff;
    border-color: ${({ theme }) => getColors(theme).primary};
    background: ${({ theme }) => getColors(theme).primary};
  }
  li[data-done="true"] > i {
    color: ${({ theme }) => getColors(theme).success};
    border-color: currentColor;
  }
  li strong,
  li span {
    display: block;
  }
  li span,
  dt {
    color: ${({ theme }) => getColors(theme).textMuted};
  }
  dl {
    display: grid;
    grid-template-columns: 1fr auto;
    gap: 0.25rem ${designTokens.spacing.md};
  }
  dd {
    margin: 0;
    font-weight: 600;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }
  nav {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${designTokens.spacing.sm};
  }
`;

interface Answer extends PedalAnswer {
  role: "assistant";
  plan: Plan;
  /** Steps carried out so far. */
  made: number;
  /** What the finished board measures against the one asked about; null if that couldn't be measured. */
  effect: [name: string, change: string][] | null;
  /** Mistakes the finished board has that the first one didn't. */
  mistakes: string[];
}
type Message = { role: "user"; text: string } | Answer;

const brief = (s: Step) => [s.do, s.part, s.kind, s.value, s.model, s.knob !== null && `${s.knob}%`, s.joins?.join(" ")].filter(Boolean).join(" ");
/** What the assistant is reminded it said, and how that turned out. */
const said = (m: Message) =>
  m.role === "user"
    ? m.text
    : [
        m.reply,
        m.steps.length > 0 && `Steps, by the net names of the time, ${m.made} of ${m.steps.length} carried out: ${m.steps.map(brief).join("; ")}`,
        m.plan.problem && `Step ${m.plan.boards.length} couldn't be done: ${m.plan.problem}`,
        m.effect && m.steps.length > 0 && `The simulator measured: ${m.effect.map((e) => e.join(" ")).join(", ") || "no difference"}. ${m.mistakes.join(" ")}`,
      ].filter(Boolean).join("\n").slice(0, 6000) || "(No answer.)";
/** Boards count as the same whichever way the knobs are turned, so you can listen between steps. */
const wiring = (parts: Part[]) => JSON.stringify(parts.map((p) => [p.id, p.kind, p.value, p.model, p.at]));
/** The step the board is at, or −1 if it has been changed some other way. */
const reached = ({ plan, made }: Answer, parts: Part[]) => {
  const now = wiring(parts);
  return wiring(plan.boards[made]) === now ? made : plan.boards.findIndex((b) => wiring(b) === now);
};
const dollars = (n: number) => (n < 0.0001 ? "less than $0.0001" : `$${n.toFixed(4)}`);

const planned = (circuit: Circuit, steps: Step[]) =>
  new Promise<Plan>((resolve, reject) => {
    const worker = new Worker(new URL("./plan.worker.ts", import.meta.url));
    worker.onmessage = (e: MessageEvent<Plan>) => {
      worker.terminate();
      resolve(e.data);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("Couldn't work out the changes. Try asking again."));
    };
    worker.postMessage({ circuit, steps });
  });

const measure = (netlist: Netlist) =>
  new Promise<Point[] | undefined>((resolve) => {
    if (!["IN", "OUT"].every((kind) => netlist.parts.some((p) => p.kind === kind))) return resolve(undefined);
    const worker = new Worker(new URL("./measure.worker.ts", import.meta.url));
    const finish = (points?: Point[]) => {
      worker.terminate();
      resolve(points);
    };
    worker.onmessage = (e: MessageEvent<Result>) => finish(e.data.points);
    worker.onerror = () => finish();
    worker.postMessage({ netlist, tones: TONES } as Job);
  });

/** A conversation about the circuit on the board. Nothing is sent until a question is. */
export const Ask: React.FC<{
  hidden: boolean;
  playing: boolean;
  /** What has been playing, in words and numbers; empty if nothing has since the circuit last changed. */
  listen: () => string[];
  circuit: Circuit;
  /** The circuit as it was opened: another one starts another conversation. */
  opened: Circuit;
  netlist: Netlist;
  rest: Pick<Readings, "nets">;
  problems: Problem[];
  sections: Section[];
  selected: string | null;
  /** Whether the last step is still being shown. */
  moving: boolean;
  /** Changes the board, showing how. `id` is the part to look at. */
  onBoard: (parts: Part[], id: string | null) => void;
  /** Parts that can be pointed out, on the board or still to be built. */
  known: string[];
  /** Points out parts on the drawings; none to stop. */
  onPoint: (parts: string[]) => void;
  onClose: () => void;
  /** The lesson it's about, if there is one. */
  study?: Study;
}> = ({ hidden, playing, listen, circuit, opened, netlist, rest, problems, sections, selected, moving, onBoard, known, onPoint, onClose, study }) => {
  const { theme } = useTheme();
  const [messages, setMessages] = React.useState<Message[]>([]);
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  /** The answer whose steps are being done one after another by themselves. */
  const [running, setRunning] = React.useState<number | null>(null);
  /** The answer being written: what has come so far, how much of it is showing, and the rest once it's all here. */
  const [live, setLive] = React.useState<{ text: string; shown: number; answer?: Answer } | null>(null);
  /** The parts being pointed out, by id with spaces between, and the ones to go back to when the mouse leaves. */
  const [pointed, setPointed] = React.useState("");
  const held = React.useRef("");
  React.useEffect(() => {
    if (!pointed) return;
    onPoint(pointed.split(" "));
    return () => onPoint([]);
  }, [pointed, onPoint]);
  /** Shows a list item's parts while the mouse is on it, or until you click elsewhere once it's clicked. */
  const pointing = (find: () => string[]): React.LiHTMLAttributes<HTMLLIElement> => ({
    tabIndex: 0,
    title: "Show on the board and schematic",
    onMouseEnter: () => setPointed(find().join(" ")),
    onMouseLeave: () => setPointed(held.current),
    onFocus: () => setPointed((held.current = find().join(" "))),
    onBlur: () => setPointed((held.current = "")),
  });
  const stop = React.useRef<AbortController>();
  const about = React.useRef<Circuit | null>(opened);
  React.useEffect(() => {
    about.current = opened;
    setMessages([]);
    setBusy(false);
    setError(null);
    setRunning(null);
    setLive(null);
    setPointed((held.current = ""));
    return () => {
      about.current = null;
      stop.current?.abort();
    };
  }, [opened]);
  const talk = React.useRef<HTMLDivElement>(null);
  /** Keeps the newest words in view, unless you've scrolled up to read something. */
  const follow = React.useRef(true);
  React.useLayoutEffect(() => {
    if (!follow.current || !talk.current) return;
    const last = messages[messages.length - 1];
    // Its changes land all at once, so stop where they start, not past what you're reading.
    if (last?.role === "assistant" && last.steps.length) Array.from(talk.current.querySelectorAll("section")).pop()?.querySelector("li")?.scrollIntoView({ block: "nearest" });
    else talk.current.scrollTop = talk.current.scrollHeight;
    // Only when something is said, not as steps are carried out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages.length, busy, live]);
  // It arrives in bursts, so it's typed out evenly, faster the further behind it is.
  const typing = !!live;
  React.useEffect(() => {
    if (!typing) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = setInterval(() => setLive((l) => l && (l.shown < l.text.length ? { ...l, shown: still ? l.text.length : Math.min(l.text.length, l.shown + 2 + Math.floor((l.text.length - l.shown) / 25)) } : l)), TICK);
    return () => clearInterval(timer);
  }, [typing]);
  React.useEffect(() => {
    if (!live?.answer || live.shown < live.text.length) return;
    const { answer } = live;
    setLive(null);
    setBusy(false);
    setMessages((all) => [...all, answer]);
  }, [live]);

  const send = async (question: string) => {
    if (busy || !question.trim()) return;
    const asked: Message = { role: "user", text: question.trim() };
    setMessages([...messages, asked]);
    setRunning(null);
    setText("");
    setBusy(true);
    setError(null);
    follow.current = true;
    const { signal } = (stop.current = new AbortController());
    const current = () => about.current === opened;
    try {
      const points = await measure(netlist);
      if (!current()) return;
      const picked = selected && netlist.parts.some((p) => p.id === selected) ? ` (I have ${selected} selected.)` : "";
      const history = messages.slice(-REMEMBERED).map((m) => ({ role: m.role, text: said(m) }));
      const answer = await pedals.ask([writeBrief(circuit.name, netlist, rest, problems, sections, points, listen()), study?.text].filter(Boolean).join("\n"), [...history, { role: "user", text: asked.text + picked }], (more) => current() && setLive((l) => ({ text: (l?.text ?? "") + more, shown: l?.shown ?? 0 })), signal, study && (study.answered ? "answered" : "working"));
      if (!current()) return;
      const plan = await planned(circuit, answer.steps);
      if (!current()) return;
      const finished = buildNetlist({ ...circuit, parts: plan.boards[plan.boards.length - 1] });
      const after = answer.steps.length ? await measure(finished) : undefined;
      if (!current()) return;
      const sim = new Sim(finished, 48000);
      const mistakes = checkCircuit(finished, { ...sim.resting(), drops: sim.drops }).map((p) => p.text).filter((t) => !problems.some((p) => p.text === t));
      const whole: Answer = { role: "assistant", ...answer, plan, made: 0, effect: points && after ? compare(points, after) : null, mistakes };
      setLive((l) => ({ text: answer.reply, shown: l?.shown ?? 0, answer: whole }));
    } catch (e) {
      if (!current()) return;
      setMessages((all) => all.slice(0, -1));
      setText(asked.text);
      setError((e as Error).message);
      setLive(null);
      setBusy(false);
    }
  };

  const forward = (i: number) => {
    const m = messages[i] as Answer;
    const at = reached(m, circuit.parts);
    const [from, to] = [m.plan.boards[at], m.plan.boards[at + 1]];
    if (!from || !to) return setRunning(null);
    // Knobs turned since stay as they are, unless this step turns them.
    const parts = to.map((p) => {
      const mine = circuit.parts.find((o) => o.id === p.id);
      const turned = from.find((o) => o.id === p.id)?.pos !== p.pos;
      return mine && !turned && p.pos !== undefined ? { ...p, pos: mine.pos } : p;
    });
    const added = to.filter((p) => !from.some((o) => o.id === p.id));
    const looking = added.find((p) => p.kind !== "WIRE") ?? to.find((p) => p.id === m.steps[at].part) ?? added[0];
    setMessages((all) => all.map((o, j) => (j === i ? { ...m, made: at + 1 } : o)));
    onBoard(parts, looking?.id ?? null);
    if (at + 2 === m.plan.boards.length) setRunning(null);
  };
  /** Undo, or any other change, stops the steps from carrying on. */
  const carryOn = (i: number) => {
    const m = messages[i] as Answer;
    if (reached(m, circuit.parts) === m.made) forward(i);
    else setRunning(null);
  };
  const next = React.useRef(carryOn);
  next.current = carryOn;
  React.useEffect(() => {
    if (running === null || moving) return;
    const wait = setTimeout(() => next.current(running), PAUSE);
    return () => clearTimeout(wait);
  }, [running, moving, circuit.parts]);

  const steps = (m: Answer, i: number) => {
    const at = reached(m, circuit.parts);
    const last = m.plan.boards.length - 1;
    return (
      <Offer theme={theme} aria-label="Changes to the board">
        <h3>{m.steps.length > 1 ? `${m.steps.length} changes to the board` : "Change to the board"}</h3>
        <ol>
          {m.steps.map((step, j) => (
            <li key={j} data-done={j < at} aria-current={j === at && at < last ? "step" : undefined} {...(step.do !== "arrange" && pointing(() => partsOf(step, m.plan.boards, j, known)))}>
              <i aria-label={j < at ? "Done" : `Step ${j + 1}`}>{j < at ? "✓" : j + 1}</i>
              <div>
                <strong>{titleOf(step, m.plan.boards, j)}</strong>
                <span>{step.why}</span>
              </div>
            </li>
          ))}
        </ol>
        {m.plan.problem && <p>{`Step ${last + 1} can't be done: ${m.plan.problem}.${last ? " The ones before it can." : ""}`}</p>}
        {last > 0 && (
          <>
            <h3>{last < m.steps.length ? "Measured with the ones that work" : m.steps.length > 1 ? "Measured with all of them" : "Measured with it"}</h3>
            {m.effect?.length ? (
              <dl>
                {m.effect.map(([name, change]) => (
                  <React.Fragment key={name}>
                    <dt>{name}</dt>
                    <dd>{change}</dd>
                  </React.Fragment>
                ))}
              </dl>
            ) : (
              <p>{m.effect ? "No difference you'd hear, with the knobs and switches as they are." : "Nothing, as it needs both jacks."}</p>
            )}
            {m.mistakes.length > 0 && <p>{`It would add a mistake: ${m.mistakes.join(" ")}`}</p>}
          </>
        )}
        {last > 0 && (
          <nav aria-label="Do the changes">
            {at < 0 ? (
              <Meta theme={theme}>The board has changed since, so these steps don't fit it now. Undo, or ask again.</Meta>
            ) : at === last ? (
              <Meta theme={theme}>✓ Done. Undo goes back a step at a time{m.steps.some((s) => s.knob !== null) ? ", but leaves knobs and switches where they are" : ""}.</Meta>
            ) : running === i ? (
              <Quiet theme={theme} type="button" onClick={() => setRunning(null)}>Pause</Quiet>
            ) : (
              <>
                <Quiet theme={theme} type="button" disabled={moving} onClick={() => forward(i)}>{at ? "Next step" : last > 1 ? "Do the first step" : "Do it"}</Quiet>
                {last - at > 1 && (
                  <Quiet
                    theme={theme}
                    type="button"
                    disabled={moving}
                    onClick={() => {
                      setRunning(i);
                      forward(i);
                    }}
                  >
                    {at ? "Do the rest" : "Do them all, one by one"}
                  </Quiet>
                )}
              </>
            )}
          </nav>
        )}
      </Offer>
    );
  };

  const title = study ? "Ask about this lesson" : "Ask about this circuit";
  const starters = !study ? STARTERS : study.answered ? ANSWERED_STARTERS : LESSON_STARTERS;
  const spent = messages.reduce((sum, m) => sum + (m.role === "assistant" ? m.cost : 0), 0);
  // On the body, as the page itself sits underneath the site's header.
  return createPortal(
    <Panel theme={theme} aria-label={title} $open={!hidden}>
      <MakeRoom $open={!hidden} />
      <header>
        <h2>{title}</h2>
        <Quiet theme={theme} type="button" onClick={onClose}>Close</Quiet>
      </header>
      <Talk
        ref={talk}
        theme={theme}
        aria-live="polite"
        aria-busy={busy}
        onScroll={({ currentTarget: t }) => {
          follow.current = t.scrollHeight - t.scrollTop - t.clientHeight < 60;
        }}
      >
        {!messages.length && starters.map((q) => <Quiet key={q} theme={theme} type="button" style={{ whiteSpace: "normal", textAlign: "left" }} onClick={() => send(q)}>{q}</Quiet>)}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <Asked key={i} theme={theme}>{m.text}</Asked>
          ) : (
            <Reply key={i} theme={theme}>
              <Prose
                text={m.reply}
                item={(line) => {
                  const ids = namedIn(line, known);
                  return ids.length ? pointing(() => ids) : {};
                }}
              />
              {m.steps.length > 0 && steps(m, i)}
            </Reply>
          )
        )}
        {live && (
          <Reply theme={theme}>
            <Prose text={live.text.slice(0, live.shown)} />
          </Reply>
        )}
        {busy && (!live || live.shown === live.text.length) && <Meta theme={theme}>{live ? "Working out the changes…" : "Measuring and thinking…"}</Meta>}
      </Talk>
      {error && <FormStatus theme={theme} $tone="error" role="alert" style={{ margin: 0, fontSize: "inherit" }}>{error}</FormStatus>}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <textarea
          aria-label="Your question"
          placeholder={study ? "Why does a capacitor block bass?" : "Why does it lose bass?"}
          rows={2}
          maxLength={1500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            send(text);
          }}
        />
        <ActionButton theme={theme} type="submit" $solid disabled={busy || !text.trim()}>Ask</ActionButton>
      </form>
      {study && !study.answered && <Meta theme={theme}>It'll reason it out with you, but won't hand over the whole answer until you've passed{study.hinted ? " or used every hint" : ""}.</Meta>}
      <Meta theme={theme}>{spent > 0 ? `This conversation has cost about ${dollars(spent)}. ` : ""}{playing ? "It gets the scope and spectrum of the last few seconds." : "Press Play first and it can check the sound too."} It can be wrong, so listen and measure.</Meta>
    </Panel>,
    document.body
  );
};
