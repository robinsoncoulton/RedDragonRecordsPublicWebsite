import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";
import Page from "../../../Components/Page";
import BeforeAfterPlayer, {
  BeforeAfterPlayerHandle,
  BeforeAfterTrack,
} from "../../../Components/BeforeAfterPlayer";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { WAVEFORM_ROW_HEIGHT } from "../../../Components/BeforeAfterPlayer/waveform";
import { designTokens } from "../../../DesignSystem";
import { ActionButton } from "../IndexList";
import { getColors } from "../../../Styles/colors";
import { Theme } from "../../../Utils/Theme/types";
import { useTheme } from "../../../Utils/Theme";
import {
  AudioVersion,
  CommentThread,
  library,
  Song,
  songPage,
  streamUrl,
} from "../../../Api/portal";
import { isStaff, useSession } from "../../../Api/session";
import { FormStatus } from "../../Join/styles";
import { LinkButton, Shell } from "../../Login/styles";
import { BackState, SlideIn } from "../IndexList";
import NoteMarkers, { NoteMarker } from "./NoteMarkers";
import NoteFeed, { Muted } from "./NoteFeed";
import { rememberedThenFresh } from "../../../Api/remembered";
import { useAudioEngine } from "../useAudioEngine";

/** Hazel labels already start "v1 · WAV 48k", so don't prefix the number twice. */
const versionName = (v: AudioVersion) =>
  /^v\d+\b/i.test(v.label) ? v.label : `v${v.versionNumber} · ${v.label}`;

const TitleBlock = styled.div<{ theme: Theme }>`
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: ${designTokens.spacing.xs} ${designTokens.spacing.sm};
  min-width: 0;
  padding-left: ${designTokens.spacing.lg};
  border-left: ${designTokens.borderWidth.strong} solid ${({ theme }) => getColors(theme).primary};

  > :not(button) {
    flex-basis: 100%;
  }
  > button {
    margin-top: ${designTokens.spacing.sm};
  }
  margin-bottom: ${designTokens.spacing.md};

  h1 {
    margin: 0;
    font-size: ${designTokens.fontSize["3xl"]};
    overflow-wrap: anywhere;
  }
`;

type SongReviewProps = {
  songId: string;
  /** Pass to drive the player from outside (the album page). */
  playerRef?: React.RefObject<BeforeAfterPlayerHandle>;
  audioContext?: AudioContext;
  onEnded?: () => void;
};

/** A song's versions, waveform, notes and replies. Used by the song page and the album page. */
export const SongReview: React.FC<SongReviewProps> = ({
  songId,
  playerRef: outerRef,
  audioContext,
  onEnded,
}) => {
  const { theme } = useTheme();
  const ownRef = React.useRef<BeforeAfterPlayerHandle>(null);
  const playerRef = outerRef ?? ownRef;

  const [song, setSong] = React.useState<Song | null>(null);
  const [projectTitle, setProjectTitle] = React.useState("");
  const [versions, setVersions] = React.useState<AudioVersion[] | null>(null);
  // Mirrors of the player's state, polled each frame (it has no change events).
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [currentMs, setCurrentMs] = React.useState(0);
  const [durationMs, setDurationMs] = React.useState(0);
  const [threads, setThreads] = React.useState<Record<string, CommentThread[]>>(
    {},
  );
  const [activeNote, setActiveNote] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const me = useSession().user;
  const staff = isStaff(me);

  React.useEffect(() => {
    let cancelled = false;
    rememberedThenFresh(
      `song:${songId}`,
      async () => {
        const s = await songPage.song(songId);
        const [p, list] = await Promise.all([
          songPage.project(s.projectId).catch(() => null),
          library.versions(songId),
        ]);
        return { song: s, projectTitle: p?.title ?? null, versions: list };
      },
      (r) => {
        if (cancelled) return;
        setSong(r.song);
        if (r.projectTitle) setProjectTitle(r.projectTitle);
        setVersions([...r.versions].sort((a, b) => a.versionNumber - b.versionNumber));
      },
    ).catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [songId]);

  const rename = async () => {
    const title = window.prompt("New song name (its files are renamed too)", song?.title)?.trim();
    if (!title || title === song?.title) return;
    try {
      setSong(await songPage.renameSong(songId, title));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // One switch per song: every version carries the same setting.
  const downloadsOn = versions?.[versions.length - 1]?.downloadEnabled ?? true;
  const toggleDownloads = async () => {
    try {
      await songPage.setDownloads(songId, !downloadsOn);
      setVersions((list) => list && list.map((v) => ({ ...v, downloadEnabled: !downloadsOn })));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  // Oldest first, so the player reads top to bottom as the song's history.
  const tracks = React.useMemo<BeforeAfterTrack[]>(
    () =>
      (versions ?? []).map((v) => ({
        src: streamUrl(v.id),
        label: versionName(v),
        credentials: "include",
      })),
    [versions],
  );

  React.useEffect(() => {
    if (!versions?.length) return;
    let frame = 0;
    let showedNewest = false;
    const tick = () => {
      const player = playerRef.current;
      if (player?.isReady()) {
        if (!showedNewest) {
          player.select(versions.length - 1);
          showedNewest = true;
        }
        setActiveIndex(player.getActiveIndex());
        setDurationMs(Math.round(player.getDuration() * 1000));
        // 50 ms steps keep re-renders cheap while playing.
        setCurrentMs(Math.round(player.getCurrentTime() * 20) * 50);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [versions, playerRef]);

  const version = versions?.[activeIndex];

  // Every version's notes, so each waveform row can show its own avatars.
  React.useEffect(() => {
    if (!versions) return;
    let cancelled = false;
    Promise.all(
      versions.map(async (v) => [v.id, await songPage.comments(v.id)] as const),
    ).then(
      (entries) => !cancelled && setThreads(Object.fromEntries(entries)),
      (e: Error) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [versions]);

  const toggleHidden = async () => {
    if (!version) return;
    try {
      const updated = await library.setVisibility(
        version.id,
        version.visibility === "internal" ? "client" : "internal",
      );
      setVersions(
        (all) =>
          all?.map((v) =>
            v.id === updated.id ? { ...v, visibility: updated.visibility } : v,
          ) ?? null,
      );
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const seek = (ms: number) => playerRef.current?.seek(ms / 1000);

  // A note on another version switches the player (and the feed below) to that version.
  const focusNote = (id: string, ms: number, row = activeIndex) => {
    if (row !== activeIndex) {
      playerRef.current?.select(row);
      setActiveIndex(row);
    }
    seek(ms);
    setActiveNote(id);
  };

  const refreshThreads = async (versionId: string) => {
    const fresh = await songPage.comments(versionId);
    setThreads((all) => ({ ...all, [versionId]: fresh }));
  };

  const markers: NoteMarker[] = (versions ?? []).flatMap((v, row) =>
    (threads[v.id] ?? [])
      .filter((t) => t.timestampMs !== null && t.content !== null)
      .map((t) => ({
        id: t.id,
        row,
        timestampMs: t.timestampMs!,
        author: t.author?.name ?? "Someone",
        image: t.author?.image ?? null,
        content: t.content!,
      })),
  );

  const notes = version ? (
    <NoteFeed
      threads={threads[version.id] ?? []}
      currentMs={currentMs}
      ready={durationMs > 0}
      hint={`Notes are left on ${version.label}. Switch versions above to see theirs.`}
      composerLabel={(at) => `Note on ${version.label} at ${formatTime(at / 1000)}`}
      activeId={activeNote}
      onActivate={setActiveNote}
      onFocus={(t) => focusNote(t.id, t.timestampMs!)}
      onStartNote={() => playerRef.current?.pause()}
      add={(content, ms) => songPage.addComment(version.id, content, ms)}
      reply={(parentId, content) => songPage.reply(version.id, parentId, content)}
      refresh={() => refreshThreads(version.id)}
      onError={setError}
      scrollKey={activeIndex}
    />
  ) : null;

  return (
    <>
      {song ? (
        <TitleBlock theme={theme}>
          <h1>{song.title}</h1>
          <Muted theme={theme}>
            {[
              projectTitle,
              version && versionName(version),
            ]
              .filter(Boolean)
              .join(" · ")}
          </Muted>
          {song.canRename ? (
            <ActionButton theme={theme} type="button" onClick={rename}>
              Rename song
            </ActionButton>
          ) : null}
          {me?.role === "admin" && versions?.length ? (
            <ActionButton theme={theme} type="button" onClick={toggleDownloads}>
              {downloadsOn ? "Downloads on · Turn off" : "Stream only · Allow downloads"}
            </ActionButton>
          ) : null}
          {staff && version ? (
            <ActionButton theme={theme} type="button" onClick={toggleHidden}>
              {version.visibility === "internal"
                ? "Hidden from client · Show"
                : "Hide from client"}
            </ActionButton>
          ) : null}
        </TitleBlock>
      ) : null}

      {error ? (
        <FormStatus theme={theme} $tone="error">
          {error}
        </FormStatus>
      ) : null}
      {versions?.length === 0 ? (
        <Muted theme={theme}>No audio uploaded for this song yet.</Muted>
      ) : null}

      {tracks.length ? (
        <BeforeAfterPlayer
          ref={playerRef}
          theme={theme}
          tracks={tracks}
          audioContext={audioContext}
          onEnded={onEnded}
          showWaveform
          showProgress
          waveformOverlay={
            <NoteMarkers
              theme={theme}
              durationMs={durationMs}
              currentMs={currentMs}
              activeRow={activeIndex}
              rowHeight={WAVEFORM_ROW_HEIGHT}
              markers={markers}
              activeId={activeNote}
              onOpen={(m) => focusNote(m.id, m.timestampMs, m.row)}
            />
          }
        />
      ) : null}

      {notes}
    </>
  );
};

const SongDetail: React.FC = () => {
  const { theme } = useTheme();
  const { songId = "" } = useParams();
  const navigate = useNavigate();
  const back = (useLocation().state as BackState | null) ?? {};
  const [ctx, relaunch] = useAudioEngine();
  return (
    <Page>
      <Shell theme={theme} $wide style={{ maxWidth: "960px" }}>
        <SlideIn>
          <LinkButton
            theme={theme}
            type="button"
            style={{ alignSelf: "flex-start" }}
            onClick={() => navigate(back.backTo ?? "/portal/songs")}
          >
            ← {back.backLabel ?? "All songs"}
          </LinkButton>
          <SongReview songId={songId} audioContext={ctx} />
          {relaunch}
        </SlideIn>
      </Shell>
    </Page>
  );
};

export default SongDetail;
