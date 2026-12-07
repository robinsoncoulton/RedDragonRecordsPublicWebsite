import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import Page from "../../../Components/Page";
import { useTheme } from "../../../Utils/Theme";
import { getColors } from "../../../Styles/colors";
import { Theme } from "../../../Utils/Theme/types";
import { createPortal } from "react-dom";
import { CommentThread, fileStreamUrl, sessions, SavedMix } from "../../../Api/portal";
import { MultitrackPlayerHandle } from "../../../Components/MultitrackPlayer";
import NoteFeed from "../Songs/NoteFeed";
import NoteMarkers from "../Songs/NoteMarkers";
import { isStaff, useSession } from "../../../Api/session";
import { MultitrackPlayer } from "../../../Components/MultitrackPlayer";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { FormStatus, SubmitButton, SubmitButtonArrow, SubmitButtonFill, SubmitButtonText } from "../../Join/styles";
import { LinkButton } from "../../Login/styles";
import { BackState, Meta, PortalTitle, SlideIn } from "../IndexList";
import { sessionDate } from ".";

/** The mixer needs more width than the portal's reading column. */
const Wide = styled.div<{ theme: Theme }>`
  width: 100%;
  max-width: 1200px;
  margin: 0 auto;
  box-sizing: border-box;
  padding: ${designTokens.spacing["3xl"]} ${designTokens.spacing.lg};
  color: ${({ theme }) => getColors(theme).text};
  font-family: var(--font-body);
`;

const Header = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: ${designTokens.spacing.lg} ${designTokens.spacing.xxl};
  margin: ${designTokens.spacing.lg} 0 ${designTokens.spacing.xl};
`;

/** The download action and its caveat, right-aligned on wide screens. */
const DownloadBox = styled.div`
  display: grid;
  justify-items: end;
  gap: ${designTokens.spacing.sm};
  text-align: right;

  @media (max-width: 640px) {
    justify-items: start;
    text-align: left;
  }
`;

/** Same button as elsewhere, at a size that sits beside the title rather than over it. */
const DownloadButton = styled(SubmitButton)`
  align-self: auto;
  margin: 0;
  min-width: 0;
  padding: ${designTokens.spacing.sm} 3.75rem ${designTokens.spacing.sm} ${designTokens.spacing.lg};
  font-size: ${designTokens.fontSize.sm};
  white-space: nowrap;

  @media (max-width: 640px) {
    letter-spacing: 0.04em;
  }
`;

/** Song title and facts, with the brand-red accent rule (as on song pages). */
const TitleBlock = styled.div<{ theme: Theme }>`
  min-width: 0;
  padding-left: ${designTokens.spacing.lg};
  border-left: ${designTokens.borderWidth.strong} solid ${({ theme }) => getColors(theme).primary};
`;

const REASONS: Record<string, string> = {
  not_released: "Download not available yet.",
  administrative_hold: "Downloads are on hold.",
  invoice_outstanding: "Download available once the invoice is paid.",
  permission_denied: "Your access is listen-only.",
  project_archived: "This session is archived.",
};

const gb = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

type Loaded = Awaited<ReturnType<typeof sessions.load>>;

/** Timed notes for the session: the list below the player and avatars in the player's marker lane. */
const SessionNotes: React.FC<{
  sessionId: string;
  durationMs: number;
  player: React.RefObject<MultitrackPlayerHandle>;
  lane: HTMLDivElement | null;
  initialNote: string | null;
  onError: (message: string) => void;
}> = ({ sessionId, durationMs, player, lane, initialNote, onError }) => {
  const { theme } = useTheme();
  const [threads, setThreads] = React.useState<CommentThread[]>([]);
  const [currentMs, setCurrentMs] = React.useState(0);
  const [activeId, setActiveId] = React.useState<string | null>(initialNote);

  const refresh = React.useCallback(async () => setThreads(await sessions.comments(sessionId)), [sessionId]);
  React.useEffect(() => {
    refresh().catch((e: Error) => onError(e.message));
  }, [refresh, onError]);

  // The player has no change events; poll its clock (50 ms steps keep re-renders here cheap).
  React.useEffect(() => {
    let frame = 0;
    const tick = () => {
      setCurrentMs(Math.round((player.current?.position() ?? 0) * 20) * 50);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [player]);

  const focus = (id: string, ms: number) => {
    player.current?.seek(ms / 1000);
    setActiveId(id);
  };
  const markers = threads
    .filter((t) => t.timestampMs !== null && t.content !== null)
    .map((t) => ({ id: t.id, row: 0, timestampMs: t.timestampMs!, author: t.author?.name ?? "Someone", image: t.author?.image ?? null, content: t.content! }));

  return (
    <>
      {lane
        ? createPortal(
            <NoteMarkers theme={theme} durationMs={durationMs} currentMs={currentMs} activeRow={0} rowHeight={26} markers={markers} activeId={activeId} onOpen={(m) => focus(m.id, m.timestampMs)} />,
            lane
          )
        : null}
      <NoteFeed
        threads={threads}
        currentMs={currentMs}
        ready={durationMs > 0}
        hint="Notes go to everyone on this session. Click a time to jump there."
        composerLabel={(at) => `Note at ${formatTime(at / 1000)}`}
        activeId={activeId}
        onActivate={setActiveId}
        onFocus={(t) => focus(t.id, t.timestampMs!)}
        onStartNote={() => player.current?.pause()}
        add={(content, ms) => sessions.addComment(sessionId, content, ms)}
        reply={(parentId, content) => sessions.reply(sessionId, parentId, content)}
        refresh={refresh}
        onError={onError}
      />
    </>
  );
};

const SessionDetail: React.FC = () => {
  const { theme } = useTheme();
  const { sessionId = "" } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const stems = location.pathname.startsWith("/portal/stems");
  const back = (location.state as BackState | null) ?? {};
  const [data, setData] = React.useState<Loaded | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState(false);
  const { user } = useSession();
  const playerRef = React.useRef<MultitrackPlayerHandle>(null);
  const [lane, setLane] = React.useState<HTMLDivElement | null>(null);
  const initialNote = new URLSearchParams(location.search).get("comment");
  const saveMixes = async (mixes: SavedMix[]) => {
    try {
      const saved = await sessions.setMixes(sessionId, mixes);
      setData((d) => (d ? { ...d, session: { ...d.session, mixes: saved } } : d));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  React.useEffect(() => {
    sessions.load(sessionId).then(setData, (e: Error) => setError(e.message));
  }, [sessionId]);

  const download = async () => {
    if (!data?.archive) return;
    setDownloading(true);
    try {
      window.location.assign(await sessions.downloadUrl(data.archive.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDownloading(false);
    }
  };

  const m = data?.manifest;
  return (
    <Page>
      <Wide theme={theme}>
        <SlideIn>
          <LinkButton theme={theme} type="button" style={{ alignSelf: "flex-start" }} onClick={() => navigate(back.backTo ?? (stems ? "/portal/stems" : "/portal/sessions"))}>
            ← {back.backLabel ?? (stems ? "Stems" : "Sessions")}
          </LinkButton>
          {error ? (
            <FormStatus theme={theme} $tone="error">
              {error}
            </FormStatus>
          ) : null}
          {!data || !m ? (
            error ? null : <Meta theme={theme}>Loading…</Meta>
          ) : (
            <>
              <Header>
                <TitleBlock theme={theme}>
                  <PortalTitle style={{ marginBottom: designTokens.spacing.sm }}>{m.song}</PortalTitle>
                  <Meta theme={theme}>
                    {m.artist} · {sessionDate(data.session)} · {m.tracks.length} tracks · {formatTime(m.proxy.frames / m.proxy.sampleRate)} ·{" "}
                    {m.source.sampleRate / 1000} kHz{m.source.bitDepth ? ` / ${m.source.bitDepth}-bit` : ""}
                  </Meta>
                  {data.session.clientNotes ? <Meta theme={theme}>{data.session.clientNotes}</Meta> : null}
                </TitleBlock>
                <DownloadBox>
                  {data.archive?.download.allowed ? (
                    <DownloadButton theme={theme} type="button" disabled={downloading} onClick={download}>
                      <SubmitButtonText>{downloading ? "Preparing…" : `Download WAVs · ${gb(m.archive.sizeBytes)}`}</SubmitButtonText>
                      <SubmitButtonFill theme={theme} />
                      <SubmitButtonArrow theme={theme}>↓</SubmitButtonArrow>
                    </DownloadButton>
                  ) : (
                    <Meta theme={theme}>{REASONS[data.archive?.download.reason ?? ""] ?? "Download not available."}</Meta>
                  )}
                  <Meta theme={theme} style={{ fontSize: designTokens.fontSize.xs }}>
                    Preview is compressed; the download is the original files.
                  </Meta>
                </DownloadBox>
              </Header>
              <MultitrackPlayer
                ref={playerRef}
                laneRef={setLane}
                manifest={m} trackUrl={fileStreamUrl} storageKey={`rdr-mix:${sessionId}`}
                mixes={data.session.mixes ?? []}
                onSaveMixes={isStaff(user) ? saveMixes : undefined}
              />
              <SessionNotes
                sessionId={sessionId}
                durationMs={Math.round((m.proxy.frames / m.proxy.sampleRate) * 1000)}
                player={playerRef}
                lane={lane}
                initialNote={initialNote}
                onError={setError}
              />
            </>
          )}
        </SlideIn>
      </Wide>
    </Page>
  );
};

export default SessionDetail;
