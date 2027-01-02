import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";
import Page from "../../../Components/Page";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { designTokens } from "../../../DesignSystem";
import { useTheme } from "../../../Utils/Theme";
import { Rehearsal, rehearsals, WholeRehearsal } from "../../../Api/portal";
import { Field, FieldLabel, FormStatus, TextArea, TextInput } from "../../Join/styles";
import { LinkButton, Shell } from "../../Login/styles";
import { ActionButton, BackState, Meta, PageHeading, Panel, SectionTitle, SlideIn } from "../IndexList";
import { Music } from "./Music";
import { dayLabel, sizeLabel } from "./recording";

const Details = styled.form`
  display: grid;
  gap: ${designTokens.spacing.lg};
`;

const Buttons = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: ${designTokens.spacing.md};
`;

const POLL_MS = 4000;

/** Before there's one recording to play: its pieces are still arriving, or the studio Mac is putting them together. */
const Arriving: React.FC<{ rehearsal: WholeRehearsal; busy: boolean; onJoin: () => void }> = ({ rehearsal: { status, join }, busy, onJoin }) => {
  const { theme } = useTheme();
  const text =
    status === "recording"
      ? "Still recording, or sending what it recorded. If that device isn't coming back, you can go ahead with what has arrived."
      : join?.status === "failed"
      ? `Putting this together didn't work: ${join.error}`
      : join?.status === "running"
      ? "The studio Mac is putting this together. It'll be ready to play soon, and then it's analysed."
      : "Waiting for the studio Mac to put this together…";
  return (
    <Panel theme={theme}>
      <Buttons role="status">
        <Meta theme={theme} style={{ flex: "1 1 14rem" }}>
          {text}
        </Meta>
        {status === "recording" || join?.status === "failed" ? (
          <ActionButton theme={theme} type="button" disabled={busy} onClick={onJoin}>
            {status === "recording" ? "Use what has arrived" : "Try again"}
          </ActionButton>
        ) : null}
      </Buttons>
    </Panel>
  );
};

/** The artist's other recordings from that day, to make one of. */
const SameDay: React.FC<{ rehearsal: Rehearsal; busy: boolean; onConnect: (firstId: string, secondId: string) => void }> = ({ rehearsal, busy, onConnect }) => {
  const { theme } = useTheme();
  const { id, organisationId, recordedOn } = rehearsal;
  const [others, setOthers] = React.useState<Rehearsal[]>([]);
  React.useEffect(() => {
    setOthers([]);
    // Only an extra: the page is fine without it.
    rehearsals.list(organisationId).then((all) => setOthers(all.filter((r) => r.id !== id && r.recordedOn === recordedOn && r.status === "ready")), () => {});
  }, [id, organisationId, recordedOn]);
  if (!others.length) return null;
  return (
    <>
      <SectionTitle>Also recorded that day</SectionTitle>
      <Panel theme={theme}>
        {others.map((r) => (
          <Buttons key={r.id}>
            <span style={{ flex: "1 1 14rem" }}>
              {r.title} {r.durationMs ? <Meta theme={theme}>{formatTime(r.durationMs / 1000)}</Meta> : null}
            </span>
            <ActionButton theme={theme} type="button" disabled={busy} aria-label={`Put ${r.title} before this`} onClick={() => onConnect(r.id, id)}>
              Put before this
            </ActionButton>
            <ActionButton theme={theme} type="button" disabled={busy} aria-label={`Put ${r.title} after this`} onClick={() => onConnect(id, r.id)}>
              Put after this
            </ActionButton>
          </Buttons>
        ))}
        <Meta theme={theme} style={{ display: "block", marginTop: designTokens.spacing.md }}>Makes one rehearsal of the two and analyses it afresh, so sections you've edited start again. You can separate them later.</Meta>
      </Panel>
    </>
  );
};

const RehearsalDetail: React.FC = () => {
  const { theme } = useTheme();
  const { rehearsalId = "" } = useParams();
  const navigate = useNavigate();
  const back = (useLocation().state ?? {}) as BackState;
  const [rehearsal, setRehearsal] = React.useState<WholeRehearsal | null>(null);
  const [draft, setDraft] = React.useState({ title: "", recordedOn: "", description: "" });
  const audio = React.useRef<HTMLAudioElement>(null);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{ tone: "success" | "error"; text: string } | null>(null);

  const show = (r: WholeRehearsal) => {
    setRehearsal(r);
    setDraft({ title: r.title, recordedOn: r.recordedOn, description: r.description ?? "" });
  };
  React.useEffect(() => {
    rehearsals.get(rehearsalId).then(show, (e: Error) => setStatus({ tone: "error", text: e.message }));
  }, [rehearsalId]);
  const arriving = rehearsal?.status === "recording" || rehearsal?.status === "joining";
  React.useEffect(() => {
    if (!arriving) return;
    // Leaves the details being typed alone. A dropped connection shouldn't stop it looking.
    const timer = setInterval(() => rehearsals.get(rehearsalId).then(setRehearsal, () => {}), POLL_MS);
    return () => clearInterval(timer);
  }, [arriving, rehearsalId]);

  const leave = () => navigate(back.backTo ?? "/portal/rehearsals");
  const act = async (action: () => Promise<void>) => {
    setBusy(true);
    setStatus(null);
    try {
      await action();
    } catch (e) {
      setStatus({ tone: "error", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    act(async () => {
      await rehearsals.update(rehearsalId, { ...draft, description: draft.description.trim() || null });
      show(await rehearsals.get(rehearsalId));
      setStatus({ tone: "success", text: "Saved." });
    });
  };
  const join = () =>
    act(async () => {
      await rehearsals.join(rehearsalId);
      setRehearsal(await rehearsals.get(rehearsalId));
    });
  const connect = (firstId: string, secondId: string) =>
    act(async () => {
      const { id } = await rehearsals.connect(firstId, secondId);
      navigate(`/portal/rehearsals/${id}`, { state: back, replace: true });
    });
  const separate = () => {
    if (!window.confirm("Separate these again? Both come back as they were, and anything changed since they were connected is lost.")) return;
    act(async () => {
      await rehearsals.separate(rehearsalId);
      leave();
    });
  };
  const remove = () => {
    if (!window.confirm(`Delete “${rehearsal?.title}” and its recording for good?${rehearsal?.joinedFrom.length ? " That includes the two it was made from." : ""}`)) return;
    act(async () => {
      await rehearsals.delete(rehearsalId);
      leave();
    });
  };

  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip", maxWidth: "960px", colorScheme: theme }}>
        <SlideIn>
          <LinkButton theme={theme} type="button" style={{ alignSelf: "flex-start" }} onClick={leave}>
            ← {back.backLabel ?? "Rehearsals"}
          </LinkButton>
          {rehearsal ? (
            <div>
              <PageHeading
                title={rehearsal.title}
                summary={[rehearsal.artist, dayLabel(rehearsal.recordedOn), rehearsal.durationMs && formatTime(rehearsal.durationMs / 1000), rehearsal.sizeBytes && sizeLabel(rehearsal.sizeBytes)].filter(Boolean).join(" · ")}
              />
              {rehearsal.status === "ready" ? (
                <>
                {/* Streamed, not decoded like the song players: three hours wouldn't fit in memory. */}
                <audio
                  ref={audio}
                  controls
                  preload="metadata"
                  src={rehearsals.streamUrl(rehearsal.id)}
                  style={{ width: "100%" }}
                  aria-label={rehearsal.title}
                  onError={() => setStatus({ tone: "error", text: "This browser couldn't play the recording." })}
                />
                <Music rehearsalId={rehearsal.id} audio={audio} />
                </>
              ) : arriving ? (
                <Arriving rehearsal={rehearsal} busy={busy} onJoin={join} />
              ) : (
                <Meta theme={theme}>This recording never finished uploading. Delete it and upload it again.</Meta>
              )}
              {rehearsal.joinedFrom.length ? (
                <Buttons>
                  <Meta theme={theme}>Made from {rehearsal.joinedFrom.map((r) => `“${r.title}”`).join(" and ")}.</Meta>
                  <ActionButton theme={theme} type="button" disabled={busy} onClick={separate}>
                    Separate them again
                  </ActionButton>
                </Buttons>
              ) : null}
              {rehearsal.status === "ready" ? <SameDay rehearsal={rehearsal} busy={busy} onConnect={connect} /> : null}
              <SectionTitle>Details</SectionTitle>
              <Panel theme={theme}>
                <Details onSubmit={save}>
                  <Field>
                    <FieldLabel theme={theme}>Title</FieldLabel>
                    <TextInput theme={theme} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={200} required />
                  </Field>
                  <Field>
                    <FieldLabel theme={theme}>Recorded on</FieldLabel>
                    <TextInput theme={theme} type="date" value={draft.recordedOn} onChange={(e) => setDraft({ ...draft, recordedOn: e.target.value })} required />
                  </Field>
                  <Field>
                    <FieldLabel theme={theme}>Description</FieldLabel>
                    <TextArea theme={theme} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} maxLength={5000} style={{ minHeight: "6rem" }} />
                  </Field>
                  <Buttons>
                    <ActionButton theme={theme} $solid type="submit" disabled={busy}>
                      Save
                    </ActionButton>
                    <ActionButton theme={theme} type="button" disabled={busy} onClick={remove}>
                      Delete rehearsal
                    </ActionButton>
                  </Buttons>
                </Details>
              </Panel>
            </div>
          ) : status ? null : (
            <Meta theme={theme}>Loading…</Meta>
          )}
          {status ? (
            <FormStatus theme={theme} $tone={status.tone} role="status">
              {status.text}
            </FormStatus>
          ) : null}
        </SlideIn>
      </Shell>
    </Page>
  );
};

export default RehearsalDetail;
