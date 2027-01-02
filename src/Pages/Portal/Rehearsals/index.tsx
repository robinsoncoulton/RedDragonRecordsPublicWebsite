import React from "react";
import { useSearchParams } from "react-router-dom";
import Page from "../../../Components/Page";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { designTokens } from "../../../DesignSystem";
import { useTheme } from "../../../Utils/Theme";
import { Client, clients, Rehearsal, rehearsals } from "../../../Api/portal";
import { Field, FieldLabel, FormStatus, TextInput } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import { ActionButton, IndexList, Meta, PageHeading, Panel, SectionTitle, Sweep, byName, newestFirst, useListTools, useSweep } from "../IndexList";
import { Record } from "./Record";
import { CONSENT, Form, FullRow } from "./form";
import { ACCEPT, audioType, dayLabel, dayOf, durationOf, sizeLabel, titleOf } from "./recording";

type RehearsalSort = "newest" | "oldest" | "artist";
const SORTS: { key: RehearsalSort; label: string }[] = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "artist", label: "Artist A–Z" },
];
const COMPARE: Record<RehearsalSort, (a: Rehearsal, b: Rehearsal) => number> = {
  newest: (a, b) => newestFirst(a.recordedOn, b.recordedOn),
  oldest: (a, b) => newestFirst(b.recordedOn, a.recordedOn),
  artist: (a, b) => byName(a.artist, b.artist) || newestFirst(a.recordedOn, b.recordedOn),
};

const Upload: React.FC<{ artists: Client[]; artistId?: string; onDone: (id: string) => void }> = ({ artists, artistId, onDone }) => {
  const { theme } = useTheme();
  const [artist, setArtist] = React.useState(artistId ?? "");
  const [file, setFile] = React.useState<File | null>(null);
  const [title, setTitle] = React.useState("");
  const [day, setDay] = React.useState(() => dayOf(Date.now()));
  const [consent, setConsent] = React.useState(false);
  const [progress, setProgress] = React.useState<number | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const upload = React.useRef<AbortController | null>(null);

  React.useEffect(() => () => upload.current?.abort(), []);

  const uploading = progress !== null;
  React.useEffect(() => {
    if (!uploading) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [uploading]);

  const choose = (chosen: File | undefined) => {
    setError(null);
    if (!chosen) return setFile(null);
    if (!audioType(chosen.name)) {
      setFile(null);
      return setError("That isn't an audio file this can read. Voice Memos (.m4a), MP3, WAV, AIFF and FLAC all work.");
    }
    setFile(chosen);
    setTitle(titleOf(chosen.name));
    setDay(dayOf(chosen.lastModified));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const contentType = file && audioType(file.name);
    if (!file || !contentType) return;
    const controller = (upload.current = new AbortController());
    setError(null);
    setProgress(0);
    try {
      const details = { organisationId: artist, title: title.trim(), recordedOn: day, consent: true as const, filename: file.name, contentType, durationMs: await durationOf(file) };
      onDone((await rehearsals.upload(file, details, setProgress, controller.signal)).id);
    } catch (err) {
      if (controller.signal.aborted) setError(null);
      else setError((err as Error).message);
      setProgress(null);
    }
  };

  return (
    <>
      <Form theme={theme} onSubmit={submit}>
        <Field>
          <FieldLabel theme={theme}>Recording</FieldLabel>
          <input type="file" accept={ACCEPT} required disabled={uploading} onChange={(e) => choose(e.target.files?.[0])} />
          <Meta theme={theme}>{file ? sizeLabel(file.size) : "From Voice Memos: Share, then Save to Files."}</Meta>
        </Field>
        <Field>
          <FieldLabel theme={theme}>Artist</FieldLabel>
          <select value={artist} onChange={(e) => setArtist(e.target.value)} required disabled={uploading}>
            <option value="">Choose an artist</option>
            {artists.map((a) => (
              <option key={a.id} value={a.id}>
                {a.displayName}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel theme={theme}>Title</FieldLabel>
          <TextInput theme={theme} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required disabled={uploading} />
        </Field>
        <Field>
          <FieldLabel theme={theme}>Recorded on</FieldLabel>
          <TextInput theme={theme} type="date" value={day} onChange={(e) => setDay(e.target.value)} required disabled={uploading} />
        </Field>
        <FullRow>
          <label>
            <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} required disabled={uploading} />
            <span>{CONSENT}</span>
          </label>
        </FullRow>
        <FullRow>
          {uploading ? (
            <>
              <progress value={progress} aria-label="Upload progress" />
              <Meta theme={theme}>{progress < 1 ? `${Math.floor(progress * 100)}%. Keep this page open.` : "Finishing…"}</Meta>
              <ActionButton theme={theme} type="button" onClick={() => upload.current?.abort()}>
                Cancel
              </ActionButton>
            </>
          ) : (
            <ActionButton theme={theme} $solid type="submit">
              Upload rehearsal
            </ActionButton>
          )}
        </FullRow>
      </Form>
      {error ? (
        <FormStatus theme={theme} $tone="error" role="alert">
          {error}
        </FormStatus>
      ) : null}
    </>
  );
};

const STILL_TO_COME: { [status in Rehearsal["status"]]?: string } = {
  uploading: "Not finished uploading",
  recording: "Still arriving",
  joining: "Being put together",
};

/** Every rehearsal, or one artist's with ?artist=. */
const Rehearsals: React.FC = () => {
  const { theme } = useTheme();
  const { go, sweepProps } = useSweep();
  const artistId = useSearchParams()[0].get("artist") ?? undefined;
  const [list, setList] = React.useState<Rehearsal[] | null>(null);
  const [artists, setArtists] = React.useState<Client[]>([]);
  const artist = artists.find((a) => a.id === artistId)?.displayName;
  const [error, setError] = React.useState<string | null>(null);
  const { query, sort, matches, tools } = useListTools<RehearsalSort>("rdr-sort:rehearsals", SORTS, "Search rehearsals by title or artist");

  React.useEffect(() => {
    setList(null);
    setError(null);
    rehearsals.list(artistId).then(setList, (e: Error) => setError(e.message));
  }, [artistId]);
  React.useEffect(() => {
    clients.list().then(setArtists, (e: Error) => setError(e.message));
  }, []);

  const here = { backTo: `/portal/rehearsals${artistId ? `?artist=${artistId}` : ""}`, backLabel: artist ? `${artist}'s rehearsals` : "Rehearsals" };
  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip", maxWidth: "960px", colorScheme: theme }}>
        <Sweep {...sweepProps}>
          <PageHeading
            title={artist ? `${artist}: rehearsals` : "Rehearsals"}
            summary={list?.length ? `${list.length} ${list.length === 1 ? "rehearsal" : "rehearsals"} · only admins can see these` : "Only admins can see these"}
          >
            {artistId ? (
              <ActionButton theme={theme} type="button" onClick={() => go("/portal/rehearsals")}>
                All artists
              </ActionButton>
            ) : null}
          </PageHeading>
          <Panel theme={theme}>
            <Record key={artistId} artists={artists} artistId={artistId} onOpen={(id) => go(`/portal/rehearsals/${id}`, here)} />
          </Panel>
          <Panel theme={theme} as="details" style={{ marginTop: designTokens.spacing.md }}>
            <summary style={{ cursor: "pointer" }}>Upload a recording you already have</summary>
            <Upload key={artistId} artists={artists} artistId={artistId} onDone={(id) => go(`/portal/rehearsals/${id}`, here)} />
          </Panel>
          <SectionTitle>Recordings</SectionTitle>
          {error ? (
            <FormStatus theme={theme} $tone="error">
              {error}
            </FormStatus>
          ) : (
            <>
              {list?.length ? tools : null}
              <IndexList
                items={
                  list &&
                  list
                    .filter((r) => matches(r.title, r.artist, r.description))
                    .sort(COMPARE[sort])
                    .map((r) => ({
                      id: r.id,
                      title: r.title,
                      meta: `${r.artist} · ${dayLabel(r.recordedOn)}`,
                      aside: STILL_TO_COME[r.status] ?? (r.durationMs ? formatTime(r.durationMs / 1000) : undefined),
                    }))
                }
                tiles
                empty={query ? `No rehearsals match “${query}”.` : "No rehearsals yet. Start one above."}
                onOpen={(item) => go(`/portal/rehearsals/${item.id}`, here)}
              />
            </>
          )}
        </Sweep>
      </Shell>
    </Page>
  );
};

export default Rehearsals;
