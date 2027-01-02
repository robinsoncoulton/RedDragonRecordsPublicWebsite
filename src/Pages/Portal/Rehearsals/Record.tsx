import React from "react";
import styled from "styled-components";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { designTokens } from "../../../DesignSystem";
import { useTheme } from "../../../Utils/Theme";
import { Client } from "../../../Api/portal";
import { Field, FieldLabel, FormStatus } from "../../Join/styles";
import { ActionButton, Meta } from "../IndexList";
import { CONSENT, Form, FullRow } from "./form";
import { canRecord, discard, finish, level, resumeSending, startRecording, stopRecording, useRecorder } from "./recorder";

const Clock = styled.strong`
  font-size: ${designTokens.fontSize["3xl"]};
  font-variant-numeric: tabular-nums;
`;

const pieces = (n: number) => `${n} ${n === 1 ? "piece" : "pieces"}`;

/** The time so far, and proof that it can hear. On its own so only this redraws ten times a second. */
const Hearing: React.FC<{ since: number; lostMs: number }> = ({ since, lostMs }) => {
  const [now, setNow] = React.useState({ ms: 0, level: 0 });
  React.useEffect(() => {
    const timer = setInterval(() => setNow({ ms: Date.now() - since - lostMs, level: level() }), 100);
    return () => clearInterval(timer);
  }, [since, lostMs]);
  return (
    <>
      <Clock>{formatTime(Math.max(0, now.ms) / 1000)}</Clock>
      <meter value={now.level} aria-label="Microphone level" style={{ flex: "1 1 10rem", minWidth: 0 }} />
    </>
  );
};

/** Records a rehearsal on this device and sends it as it goes. */
export const Record: React.FC<{ artists: Client[]; artistId?: string; onOpen: (id: string) => void }> = ({ artists, artistId, onOpen }) => {
  const { theme } = useTheme();
  const { kept, live, sent, connection, warning } = useRecorder();
  const [artist, setArtist] = React.useState(artistId ?? "");
  const [consent, setConsent] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(resumeSending, []);

  const attempt = (action: Promise<void>) => {
    setError(null);
    action.catch((e: Error) => setError(e.message));
  };
  const start = (e: React.FormEvent) => {
    e.preventDefault();
    attempt(startRecording({ organisationId: artist, artist: artists.find((a) => a.id === artist)?.displayName ?? "" }));
  };
  const current = kept.find((r) => r.id === live?.id);
  const earlier = kept.filter((r) => r.id !== live?.id);

  return (
    <div style={{ display: "grid", gap: designTokens.spacing.lg }}>
      {live ? (
        <>
          <FullRow>
            {live.hearing ? <Hearing since={live.since} lostMs={live.lostMs} /> : <strong role="alert">The microphone is in use by something else. Recording carries on when it's free.</strong>}
            <ActionButton theme={theme} $solid type="button" onClick={() => window.confirm("Stop recording this rehearsal?") && attempt(stopRecording())}>
              Stop
            </ActionButton>
          </FullRow>
          <Meta theme={theme}>
            Recording {current?.artist}. {current?.waiting ? `${pieces(current.waiting)} waiting to send.` : "Everything so far is on the server."} Keep this page open and the phone plugged in; the screen stays on by itself.
          </Meta>
          {live.lostMs > 1000 ? <Meta theme={theme}>About {formatTime(live.lostMs / 1000)} was missed while the microphone or this page was interrupted.</Meta> : null}
        </>
      ) : canRecord() ? (
        <Form theme={theme} onSubmit={start}>
          <Field>
            <FieldLabel theme={theme}>Artist</FieldLabel>
            <select value={artist} onChange={(e) => setArtist(e.target.value)} required>
              <option value="">Choose an artist</option>
              {artists.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.displayName}
                </option>
              ))}
            </select>
          </Field>
          <FullRow>
            <label>
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
              <span>{CONSENT}</span>
            </label>
          </FullRow>
          <FullRow>
            <ActionButton theme={theme} $solid type="submit">
              Start rehearsal
            </ActionButton>
            <Meta theme={theme}>Sent a little at a time as you play. If the connection drops, it catches up later.</Meta>
          </FullRow>
        </Form>
      ) : (
        <Meta theme={theme}>This browser can't record here. Use an up-to-date Safari or Chrome over https, or upload a recording below.</Meta>
      )}

      {earlier.map((r) => (
        <FullRow key={r.id}>
          <span style={{ flex: "1 1 14rem" }} role="status">
            {r.artist}: {r.title}.{" "}
            <Meta theme={theme}>
              {r.finished ? (r.waiting ? `${pieces(r.waiting)} still to send. Keep this page open.` : "Finishing…") : `This was cut off.${r.waiting ? ` ${pieces(r.waiting)} still to send.` : " What was recorded is on the server."}`}
            </Meta>
          </span>
          {r.finished ? null : (
            <>
              {live ? null : (
                <ActionButton theme={theme} $solid type="button" onClick={() => attempt(startRecording(r))}>
                  Carry on recording
                </ActionButton>
              )}
              <ActionButton theme={theme} type="button" onClick={() => attempt(finish(r.id))}>
                That's all of it
              </ActionButton>
            </>
          )}
          {connection.refused ? (
            <ActionButton theme={theme} type="button" onClick={() => window.confirm(`Delete what this device still has of “${r.title}” for good?`) && attempt(discard(r.id))}>
              Delete from this device
            </ActionButton>
          ) : null}
        </FullRow>
      ))}
      {sent && !live ? (
        <FullRow role="status">
          <span style={{ flex: "1 1 14rem" }}>All of “{sent.title}” is on the server. You can close this page.</span>
          <ActionButton theme={theme} type="button" onClick={() => onOpen(sent.id)}>
            Open it
          </ActionButton>
        </FullRow>
      ) : null}
      {connection.problem && kept.length ? (
        <FormStatus theme={theme} $tone="error" role="status">
          {connection.problem}
        </FormStatus>
      ) : null}
      {error ?? warning ? (
        <FormStatus theme={theme} $tone="error" role="alert">
          {error ?? warning}
        </FormStatus>
      ) : null}
    </div>
  );
};
