import React from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";
import { getColors } from "../../../Styles/colors";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { designTokens } from "../../../DesignSystem";
import Page from "../../../Components/Page";
import { useTheme } from "../../../Utils/Theme";
import { MultitrackSession, sessions, SessionType } from "../../../Api/portal";
import { isStaff, useSession } from "../../../Api/session";
import { FormStatus, TextInput } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import { ActionButton, CardFooter, Fold, IndexList, Meta, PageHeading, Sweep, accentFor, byName, newestFirst, updatedLabel, useListTools, useSweep } from "../IndexList";

/** song: A–Z. recorded: the song with the latest session first. updated: latest change first. */
export type SessionSort = "song" | "recorded" | "updated";
export const SESSION_SORTS: { key: SessionSort; label: string }[] = [
  { key: "song", label: "Song A–Z" },
  { key: "recorded", label: "Recently recorded" },
  { key: "updated", label: "Recently updated" },
];
const recorded = (s: MultitrackSession) => s.startDate ?? s.createdAt.slice(0, 10);

const NoteForm = styled.form`
  display: flex;
  gap: ${designTokens.spacing.md};

  input {
    flex: 1;
    min-width: 0;
  }
`;

/** Small outlined chip for picking which session's note to edit. */
const NoteChip = styled(ActionButton)`
  height: 1.5rem;
  padding: 0 ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.xs};
`;

const ChipRow = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: ${designTokens.spacing.sm};
`;

/** What this page holds and what it's for: a closed "What are …?" toggle under the heading. */
const Intro = styled.details<ThemedElementProps>`
  max-width: ${designTokens.size.proseMax};
  margin: -${designTokens.spacing.sm} 0 ${designTokens.spacing.lg};
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.md};
  line-height: ${designTokens.lineHeight.relaxed};

  summary {
    display: inline-flex;
    align-items: center;
    gap: ${designTokens.spacing.sm};
    list-style: none;
    color: ${({ theme }) => getColors(theme).text};
    font-size: ${designTokens.fontSize.sm};
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  /* A small round "?" badge, then a chevron that turns when open. */
  summary::before {
    content: "?";
    display: inline-grid;
    place-items: center;
    width: 1.25rem;
    height: 1.25rem;
    border-radius: 50%;
    border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
    color: ${({ theme }) => getColors(theme).primary};
    font-size: ${designTokens.fontSize.xs};
  }
  summary::after {
    content: "▾";
    font-size: ${designTokens.fontSize.xs};
    transform: rotate(-90deg);
    transition: transform ${designTokens.duration.fast} ${designTokens.easing.standard};
  }
  &[open] summary::after {
    transform: none;
  }
  summary:hover {
    color: ${({ theme }) => getColors(theme).primary};
  }
  summary:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 2px;
  }
  &[open] summary {
    margin-bottom: ${designTokens.spacing.sm};
  }

  p {
    margin: 0 0 ${designTokens.spacing.sm};
  }
  strong {
    color: ${({ theme }) => getColors(theme).text};
    font-weight: 600;
  }
  a {
    color: ${({ theme }) => getColors(theme).primary};
    text-underline-offset: 3px;
  }
`;

const MultitracksIntro: React.FC = () => {
  const { theme } = useTheme();
  return (
    <Intro theme={theme}>
      <summary>What are Multitracks?</summary>
      <p>
        <strong>Multitracks</strong> are every individual track from a recording: each microphone, DI and instrument on
        its own, all starting at the same moment so they line up exactly. Here you can solo, mute and blend them to hear
        how each part was captured, leave timed notes, and download the original WAV files.
      </p>
      <p>Multitracks are what a mix engineer works from, so they’re what to supply when a song is being mixed.</p>
    </Intro>
  );
};

const StemsIntro: React.FC = () => {
  const { theme } = useTheme();
  return (
    <Intro theme={theme}>
      <summary>What are Stems?</summary>
      <p>
        <strong>Stems</strong> are a handful of submixes of a finished song, such as drums, bass, guitars and vocals,
        each bounced as one file with its balance and effects already printed in. They’re useful for remixes, live
        backing tracks, sync and mastering.
      </p>
      <p>
        Because stems lock in those mix decisions, they aren’t a substitute for the individual tracks. For mixing,
        supply the <Link to="/portal/multitracks">multitracks</Link> instead.
      </p>
    </Intro>
  );
};

export const sessionDate = (s: MultitrackSession) =>
  new Date(`${s.startDate ?? s.createdAt.slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** Sessions grouped by song (A–Z), newest session first; staff can edit each session's note in place. */
export const SessionsBySong: React.FC<{
  list: MultitrackSession[] | null;
  empty: string;
  onOpen: (id: string) => void;
  onChange: (updated: MultitrackSession) => void;
  /** Songs start closed (the client page). */
  collapsible?: boolean;
  sort?: SessionSort;
  /** Search: keeps sessions whose song, note or date contains it (case-insensitive). */
  query?: string;
}> = ({ list: all, empty, onOpen, onChange, collapsible, sort = "song", query = "" }) => {
  const { theme } = useTheme();
  const { user } = useSession();
  const [editing, setEditing] = React.useState<{ id: string; note: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState<string | null>(null);
  // Straight to the signed link: session ZIPs are gigabytes, too big to fetch into memory first.
  const download = async (id: string) => {
    setDownloading(id);
    setError(null);
    try {
      window.location.assign(await sessions.archiveUrl(id));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDownloading(null);
    }
  };
  const q = query.toLowerCase();
  const list = all && (q ? all.filter((s) => [s.title, s.clientNotes ?? "", sessionDate(s)].some((t) => t.toLowerCase().includes(q))) : all);
  if (!list || list.length === 0)
    return <IndexList items={list} empty={q && all?.length ? `Nothing matches “${query}”.` : empty} onOpen={() => {}} />;

  // Sessions within a song stay newest first; songs follow `sort`.
  const latest = (song: string, pick: (s: MultitrackSession) => string) =>
    list.filter((s) => s.title === song).map(pick).sort().pop();
  const songs = Array.from(new Set(list.map((s) => s.title))).sort(
    (a, b) =>
      (sort === "recorded" ? newestFirst(latest(a, recorded), latest(b, recorded)) : 0) ||
      (sort === "updated" ? newestFirst(latest(a, (s) => s.updatedAt), latest(b, (s) => s.updatedAt)) : 0) ||
      byName(a, b)
  );
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      onChange(await sessions.setNote(editing.id, editing.note));
      setEditing(null);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <>
      {songs.map((song, songIndex) => {
        const songSessions = list.filter((s) => s.title === song);
        return (
          <Fold
            key={song}
            collapsible={collapsible}
            colour={accentFor(song)}
            index={songIndex}
            header={(chevron) => (
              <>
                <h3>
                  {chevron}
                  {song}
                </h3>
                <Meta theme={theme}>
                  {songSessions.length} {songSessions.length === 1 ? "recording" : "recordings"} ·{" "}
                  {updatedLabel(songSessions.map((s) => s.updatedAt).sort().pop())}
                </Meta>
              </>
            )}
          >
            <IndexList
              items={songSessions.map((s, i) => ({
                id: s.id,
                title: sessionDate(s),
                meta: s.clientNotes ?? (isStaff(user) ? "No note yet" : undefined),
                marker: String(songSessions.length - i).padStart(2, "0"),
                action: (
                  <ActionButton
                    theme={theme}
                    type="button"
                    icon="↓"
                    disabled={downloading !== null}
                    onClick={() => download(s.id)}
                    aria-label={`Download the WAVs from ${song}, ${sessionDate(s)}`}
                  >
                    {downloading === s.id ? "Preparing…" : "WAVs"}
                  </ActionButton>
                ),
              }))}
              empty=""
              onOpen={(item) => onOpen(item.id)}
            />
            {isStaff(user) ? (
              <CardFooter theme={theme}>
              {editing && songSessions.some((s) => s.id === editing.id) ? (
                <NoteForm onSubmit={save}>
                  <TextInput
                    theme={theme}
                    autoFocus
                    value={editing.note}
                    onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                    placeholder="What was recorded, e.g. Guitars"
                    aria-label="Recording note"
                  />
                  <ActionButton theme={theme} $solid type="submit">Save</ActionButton>
                  <ActionButton theme={theme} type="button" onClick={() => setEditing(null)}>Cancel</ActionButton>
                </NoteForm>
              ) : (
                <ChipRow>
                  <Meta theme={theme}>Edit note</Meta>
                  {songSessions.map((s) => (
                    <NoteChip key={s.id} theme={theme} type="button" onClick={() => setEditing({ id: s.id, note: s.clientNotes ?? "" })}>
                      {sessionDate(s)}
                    </NoteChip>
                  ))}
                </ChipRow>
              )}
              </CardFooter>
            ) : null}
          </Fold>
        );
      })}
      {error ? (
        <FormStatus theme={theme} $tone="error">
          {error}
        </FormStatus>
      ) : null}
    </>
  );
};

/** Keeps a session list in state, with in-place updates from note edits. */
export const useSessionList = (organisationId?: string, type?: SessionType) => {
  const [list, setList] = React.useState<MultitrackSession[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    sessions.list(organisationId, type).then(setList, (e: Error) => setError(e.message));
  }, [organisationId, type]);
  const update = (s: MultitrackSession) => setList((l) => l?.map((x) => (x.id === s.id ? { ...x, ...s } : x)) ?? l);
  return { list, error, update };
};

/** Also the Stems page: same list and player, other project type. */
const Sessions: React.FC<{ stems?: boolean }> = ({ stems }) => {
  const { theme } = useTheme();
  const { go, sweepProps } = useSweep();
  const { list, error, update } = useSessionList(undefined, stems ? "stems" : undefined);
  const { query, sort, tools } = useListTools<SessionSort>(
    stems ? "rdr-sort:stems" : "rdr-sort:multitracks",
    SESSION_SORTS,
    stems ? "Search stems by song or note" : "Search multitracks by song, note or date"
  );
  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip", maxWidth: "960px" }}>
        <Sweep {...sweepProps}>
          <PageHeading
            title={stems ? "Stems" : "Multitracks"}
            summary={
              list?.length
                ? `${list.length} ${stems ? (list.length === 1 ? "stem set" : "stem sets") : list.length === 1 ? "recording" : "recordings"} · ${new Set(list.map((s) => s.title)).size} ${new Set(list.map((s) => s.title)).size === 1 ? "song" : "songs"}`
                : undefined
            }
          />
          {stems ? <StemsIntro /> : <MultitracksIntro />}
          {error ? (
            <FormStatus theme={theme} $tone="error">
              {error}
            </FormStatus>
          ) : (
            <>
            {list?.length ? tools : null}
            <SessionsBySong
              list={list}
              sort={sort}
              query={query}
              empty={stems ? "No stems yet." : "No multitracks yet."}
              onOpen={(id) => go(`/portal/${stems ? "stems" : "multitracks"}/${id}`)}
              onChange={update}
            />
            </>
          )}
        </Sweep>
      </Shell>
    </Page>
  );
};

export default Sessions;
