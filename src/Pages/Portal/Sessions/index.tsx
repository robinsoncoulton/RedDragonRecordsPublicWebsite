import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import Page from "../../../Components/Page";
import { useTheme } from "../../../Utils/Theme";
import { MultitrackSession, sessions, SessionType } from "../../../Api/portal";
import { isStaff, useSession } from "../../../Api/session";
import { FormStatus, TextInput } from "../../Join/styles";
import { LinkButton, Shell } from "../../Login/styles";
import { Fold, IndexList, Meta, PortalTitle, Sweep, updatedLabel, useSweep } from "../IndexList";

const SongTitle = styled.h3`
  margin: ${designTokens.spacing.xl} 0 ${designTokens.spacing.sm};
  font-size: ${designTokens.fontSize.lg};
`;

const NoteForm = styled.form`
  display: flex;
  gap: ${designTokens.spacing.md};
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.md};

  input {
    flex: 1;
    min-width: 0;
  }
`;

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
}> = ({ list, empty, onOpen, onChange, collapsible }) => {
  const { theme } = useTheme();
  const { user } = useSession();
  const [editing, setEditing] = React.useState<{ id: string; note: string } | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  if (!list || list.length === 0) return <IndexList items={list} empty={empty} onOpen={() => {}} />;

  const songs = Array.from(new Set(list.map((s) => s.title))).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })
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
      {songs.map((song) => {
        const songSessions = list.filter((s) => s.title === song);
        return (
          <Fold
            key={song}
            collapsible={collapsible}
            header={(chevron) => (
              <>
                <SongTitle>
                  {chevron}
                  {song}
                </SongTitle>
                <Meta theme={theme}>
                  {songSessions.length} {songSessions.length === 1 ? "session" : "sessions"} ·{" "}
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
              }))}
              empty=""
              onOpen={(item) => onOpen(item.id)}
            />
            {isStaff(user) ? (
              editing && songSessions.some((s) => s.id === editing.id) ? (
                <NoteForm onSubmit={save}>
                  <TextInput
                    theme={theme}
                    autoFocus
                    value={editing.note}
                    onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                    placeholder="What was recorded, e.g. Guitars"
                    aria-label="Session note"
                  />
                  <LinkButton theme={theme} type="submit">Save</LinkButton>
                  <LinkButton theme={theme} type="button" onClick={() => setEditing(null)}>Cancel</LinkButton>
                </NoteForm>
              ) : (
                <Meta theme={theme} style={{ padding: `${designTokens.spacing.sm} ${designTokens.spacing.md}` }}>
                  Edit note:{" "}
                  {songSessions.map((s, i) => (
                    <React.Fragment key={s.id}>
                      {i ? " · " : ""}
                      <LinkButton theme={theme} type="button" onClick={() => setEditing({ id: s.id, note: s.clientNotes ?? "" })}>
                        {sessionDate(s)}
                      </LinkButton>
                    </React.Fragment>
                  ))}
                </Meta>
              )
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
  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip" }}>
        <Sweep {...sweepProps}>
          <PortalTitle>{stems ? "Stems" : "Sessions"}</PortalTitle>
          {error ? (
            <FormStatus theme={theme} $tone="error">
              {error}
            </FormStatus>
          ) : (
            <SessionsBySong
              list={list}
              empty={stems ? "No stems yet." : "No recording sessions yet."}
              onOpen={(id) => go(`/portal/${stems ? "stems" : "sessions"}/${id}`)}
              onChange={update}
            />
          )}
        </Sweep>
      </Shell>
    </Page>
  );
};

export default Sessions;
