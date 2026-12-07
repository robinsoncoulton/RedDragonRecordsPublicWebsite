import React from "react";
import styled from "styled-components";
import Avatar from "../../../Components/Avatar";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { Comment, CommentThread, songPage } from "../../../Api/portal";
import { isStaff, useSession } from "../../../Api/session";
import { TextArea } from "../../Join/styles";

export const Muted = styled.p<ThemedElementProps>`
  margin: 0;
  color: ${({ theme }) => getColors(theme).textMuted};
  font-size: ${designTokens.fontSize.sm};
`;

const NoteBar = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${designTokens.spacing.lg};
  flex-wrap: wrap;
  margin-top: ${designTokens.spacing.lg};
`;

const Composer = styled.form`
  display: flex;
  flex-direction: column;
  gap: ${designTokens.spacing.sm};

  label {
    font-size: ${designTokens.fontSize.sm};
    font-weight: 600;
  }
`;

const ComposerActions = styled.div`
  display: flex;
  gap: ${designTokens.spacing.sm};
  justify-content: flex-end;
`;

/** Outlined action in the brand red; $solid for the confirming action. */
const PrimaryButton = styled.button<ThemedElementProps & { $solid?: boolean }>`
  display: inline-flex;
  align-items: center;
  gap: ${designTokens.spacing.xs};
  height: ${designTokens.size.controlSm};
  padding: 0 ${designTokens.spacing.md};
  border-radius: ${designTokens.radius.sm};
  border: ${designTokens.borderWidth.thin} solid ${({ theme }) => getColors(theme).primary};
  background: ${({ theme, $solid }) => ($solid ? getColors(theme).primary : "transparent")};
  color: ${({ theme, $solid }) => ($solid ? getColors(theme).white : getColors(theme).primary)};
  font: inherit;
  font-size: ${designTokens.fontSize.sm};
  white-space: nowrap;
  cursor: pointer;
  transition: background ${designTokens.duration.fast} ${designTokens.easing.standard},
    color ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover:not(:disabled) {
    background: ${({ theme }) => getColors(theme).primary};
    color: ${({ theme }) => getColors(theme).white};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 2px;
  }
`;

/** Quiet text action (Edit, Delete, Reply, Cancel). */
const GhostButton = styled.button<ThemedElementProps>`
  padding: ${designTokens.spacing.xxs} 0;
  border: 0;
  background: none;
  color: ${({ theme }) => getColors(theme).textMuted};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  letter-spacing: 0.04em;
  text-transform: uppercase;
  cursor: pointer;
  transition: color ${designTokens.duration.fast} ${designTokens.easing.standard};

  &:hover:not(:disabled) {
    color: ${({ theme }) => getColors(theme).text};
  }
  &:disabled {
    opacity: 0.5;
    cursor: default;
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 2px;
  }
`;

/** The note's time; jumps the player there. */
const TimeChip = styled.button<ThemedElementProps>`
  padding: 1px ${designTokens.spacing.sm};
  border-radius: ${designTokens.radius.pill};
  border: ${designTokens.borderWidth.thin} solid color-mix(in srgb, ${({ theme }) => getColors(theme).primary} 45%, transparent);
  background: color-mix(in srgb, ${({ theme }) => getColors(theme).primary} 14%, transparent);
  color: ${({ theme }) => getColors(theme).text};
  font: inherit;
  font-size: ${designTokens.fontSize.xs};
  font-variant-numeric: tabular-nums;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, ${({ theme }) => getColors(theme).primary} 30%, transparent);
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 2px;
  }
`;

const NoteHead = styled.div`
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: ${designTokens.spacing.sm};
`;

const Notes = styled.ol`
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: ${designTokens.spacing.sm};
`;

const Note = styled.li<ThemedElementProps & { $active: boolean }>`
  display: grid;
  grid-template-columns: auto 1fr;
  gap: ${designTokens.spacing.md};
  padding: ${designTokens.spacing.md} ${designTokens.spacing.lg};
  border-radius: ${designTokens.radius.md};
  border: ${designTokens.borderWidth.thin} solid
    ${({ theme, $active }) => ($active ? `color-mix(in srgb, ${getColors(theme).primary} 55%, transparent)` : getColors(theme).border)};
  background: ${({ theme, $active }) =>
    $active ? `color-mix(in srgb, ${getColors(theme).primary} 6%, ${getColors(theme).surface})` : getColors(theme).surface};
  transition: background ${designTokens.duration.fast} ${designTokens.easing.standard},
    border-color ${designTokens.duration.fast} ${designTokens.easing.standard};
`;

const NoteBody = styled.div`
  min-width: 0;
  overflow-wrap: anywhere;

  p {
    margin: ${designTokens.spacing.xs} 0 0;
    line-height: ${designTokens.lineHeight.normal};
  }
`;

const NoteActions = styled.div`
  display: flex;
  gap: ${designTokens.spacing.lg};
  margin-top: ${designTokens.spacing.xs};
`;

const Reply = styled.div<ThemedElementProps>`
  margin-top: ${designTokens.spacing.sm};
  padding: ${designTokens.spacing.sm} ${designTokens.spacing.md};
  border-radius: ${designTokens.radius.sm};
  border-left: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).border};
  background: ${({ theme }) => getColors(theme).backgroundAccent};
`;

/** Timed notes with replies, edits and deletes. Used by mix review (per version) and multitrack sessions. */
const NoteFeed: React.FC<{
  /** All threads for what's being noted; only timed ones are listed. */
  threads: CommentThread[];
  /** Where a new note would land, in ms. */
  currentMs: number;
  /** False until there's audio to note against. */
  ready: boolean;
  /** Shown beside "+ Note", e.g. which version notes go on. */
  hint?: React.ReactNode;
  /** "Note on v3 at 1:02". */
  composerLabel: (atMs: number) => string;
  activeId: string | null;
  onActivate: (id: string | null) => void;
  /** Jump the player to a note. */
  onFocus: (thread: CommentThread) => void;
  /** Called when "+ Note" opens the composer, e.g. to pause. */
  onStartNote?: () => void;
  add: (content: string, timestampMs: number) => Promise<Comment>;
  reply: (parentId: string, content: string) => Promise<unknown>;
  /** Reload `threads` after a change. */
  refresh: () => Promise<void>;
  onError: (message: string) => void;
  /** Re-scroll to the active note when this changes (e.g. the version shown). */
  scrollKey?: unknown;
}> = ({ threads, currentMs, ready, hint, composerLabel, activeId, onActivate, onFocus, onStartNote, add, reply, refresh, onError, scrollKey }) => {
  const { theme } = useTheme();
  const me = useSession().user;
  const staff = isStaff(me);
  const noteRefs = React.useRef(new Map<string, HTMLLIElement>());
  const [noteAt, setNoteAt] = React.useState<number | null>(null);
  const [draft, setDraft] = React.useState("");
  const [posting, setPosting] = React.useState(false);
  // One open editor at a time: editing a comment, or replying to a thread.
  const [editing, setEditing] = React.useState<{ id: string; draft: string } | null>(null);
  const [replyTo, setReplyTo] = React.useState<{ id: string; draft: string } | null>(null);

  // After the list re-renders (possibly for another version), bring the note into view.
  React.useEffect(() => {
    if (activeId) noteRefs.current.get(activeId)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [activeId, scrollKey]);

  const startNote = () => {
    onStartNote?.();
    setNoteAt(currentMs);
    onActivate(null);
  };

  const postNote = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (noteAt === null || !draft.trim()) return;
    setPosting(true);
    try {
      const created = await add(draft.trim(), noteAt);
      await refresh();
      setDraft("");
      setNoteAt(null);
      onActivate(created.id);
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const act = async (action: () => Promise<unknown>) => {
    setPosting(true);
    try {
      await action();
      await refresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setPosting(false);
    }
  };

  const saveEdit = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!editing?.draft.trim()) return;
    act(async () => {
      await songPage.editComment(editing.id, editing.draft.trim());
      setEditing(null);
    });
  };

  const sendReply = (e: React.SyntheticEvent) => {
    e.preventDefault();
    if (!replyTo?.draft.trim()) return;
    act(async () => {
      await reply(replyTo.id, replyTo.draft.trim());
      setReplyTo(null);
    });
  };

  const remove = (c: Comment, isThread: boolean) => {
    if (!window.confirm(isThread ? "Delete this note and all its replies?" : "Delete this reply?")) return;
    act(() => songPage.deleteComment(c.id));
  };

  // Same rules as the API: authors edit their own; authors and staff delete.
  const mine = (c: Comment) => c.content !== null && c.author?.id === me?.id;

  const editor = (value: string, onChange: (v: string) => void, onSubmit: (e: React.SyntheticEvent) => void, onCancel: () => void, label: string) => (
    <Composer onSubmit={onSubmit}>
      <TextArea
        theme={theme}
        autoFocus
        rows={2}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmit(e);
          if (e.key === "Escape") onCancel();
        }}
      />
      <ComposerActions>
        <GhostButton theme={theme} type="button" onClick={onCancel}>
          Cancel
        </GhostButton>
        <PrimaryButton theme={theme} $solid type="submit" disabled={posting || !value.trim()}>
          {posting ? "Saving…" : label}
        </PrimaryButton>
      </ComposerActions>
    </Composer>
  );

  const commentBody = (c: Comment, isThread: boolean) =>
    editing?.id === c.id ? (
      editor(editing.draft, (d) => setEditing({ id: c.id, draft: d }), saveEdit, () => setEditing(null), "Save")
    ) : (
      <>
        <p>
          {c.content ?? <em>Deleted</em>}
          {c.edited && c.content !== null ? (
            <Muted theme={theme} as="span">
              {" "}
              (edited)
            </Muted>
          ) : null}
        </p>
        {c.content !== null && (mine(c) || staff) ? (
          <NoteActions>
            {mine(c) ? (
              <GhostButton
                theme={theme}
                type="button"
                onClick={() => {
                  setReplyTo(null);
                  setEditing({ id: c.id, draft: c.content ?? "" });
                }}
              >
                Edit
              </GhostButton>
            ) : null}
            <GhostButton theme={theme} type="button" disabled={posting} onClick={() => remove(c, isThread)}>
              Delete
            </GhostButton>
          </NoteActions>
        ) : null}
      </>
    );

  const timed = threads.filter((t) => t.timestampMs !== null).sort((a, b) => a.timestampMs! - b.timestampMs!);

  return (
    <>
      {ready ? (
        noteAt === null ? (
          <NoteBar>
            {hint ? <Muted theme={theme}>{hint}</Muted> : <span />}
            <PrimaryButton theme={theme} type="button" onClick={startNote}>
              + Note at {formatTime(currentMs / 1000)}
            </PrimaryButton>
          </NoteBar>
        ) : (
          <Composer onSubmit={postNote}>
            <label htmlFor="note">{composerLabel(noteAt)}</label>
            <TextArea
              id="note"
              theme={theme}
              autoFocus
              rows={3}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) postNote(e);
                if (e.key === "Escape") setNoteAt(null);
              }}
              placeholder="What should change here?"
            />
            <ComposerActions>
              <GhostButton theme={theme} type="button" onClick={() => setNoteAt(null)}>
                Cancel
              </GhostButton>
              <PrimaryButton theme={theme} $solid type="submit" disabled={posting || !draft.trim()}>
                {posting ? "Posting…" : "Post note"}
              </PrimaryButton>
            </ComposerActions>
          </Composer>
        )
      ) : null}

      {timed.length ? (
        <Notes>
          {timed.map((t) => (
            <Note
              key={t.id}
              theme={theme}
              $active={t.id === activeId}
              ref={(el) => {
                if (el) noteRefs.current.set(t.id, el);
                else noteRefs.current.delete(t.id);
              }}
            >
              <Avatar theme={theme} name={t.author?.name ?? "?"} image={t.author?.image ?? null} />
              <NoteBody>
                <NoteHead>
                  <strong>{t.author?.name ?? "Someone"}</strong>
                  <TimeChip theme={theme} type="button" onClick={() => onFocus(t)} aria-label={`Jump to ${formatTime(t.timestampMs! / 1000)}`}>
                    {formatTime(t.timestampMs! / 1000)}
                  </TimeChip>
                </NoteHead>
                {commentBody(t, true)}
                {t.replies.map((r) => (
                  <Reply key={r.id} theme={theme}>
                    <strong>{r.author?.name ?? "Someone"}</strong>
                    {commentBody(r, false)}
                  </Reply>
                ))}
                {t.content === null ? null : replyTo?.id === t.id ? (
                  <Reply theme={theme}>
                    {editor(replyTo.draft, (d) => setReplyTo({ id: t.id, draft: d }), sendReply, () => setReplyTo(null), "Reply")}
                  </Reply>
                ) : (
                  <NoteActions>
                    <GhostButton
                      theme={theme}
                      type="button"
                      onClick={() => {
                        setEditing(null);
                        setReplyTo({ id: t.id, draft: "" });
                      }}
                    >
                      {t.replies.length ? `Reply · ${t.replies.length} ${t.replies.length === 1 ? "reply" : "replies"}` : "Reply"}
                    </GhostButton>
                  </NoteActions>
                )}
              </NoteBody>
            </Note>
          ))}
        </Notes>
      ) : null}
    </>
  );
};

export default NoteFeed;
