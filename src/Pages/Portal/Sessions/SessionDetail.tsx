import React from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import Page from "../../../Components/Page";
import { useTheme } from "../../../Utils/Theme";
import { getColors } from "../../../Styles/colors";
import { Theme } from "../../../Utils/Theme/types";
import { fileStreamUrl, sessions, SavedMix } from "../../../Api/portal";
import { isStaff, useSession } from "../../../Api/session";
import { MultitrackPlayer } from "../../../Components/MultitrackPlayer";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";
import { FormStatus } from "../../Join/styles";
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
  gap: ${designTokens.spacing.lg};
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

const SessionDetail: React.FC = () => {
  const { theme } = useTheme();
  const { sessionId = "" } = useParams();
  const navigate = useNavigate();
  const back = (useLocation().state as BackState | null) ?? {};
  const [data, setData] = React.useState<Loaded | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [downloading, setDownloading] = React.useState(false);
  const { user } = useSession();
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
          <LinkButton theme={theme} type="button" style={{ alignSelf: "flex-start" }} onClick={() => navigate(back.backTo ?? "/portal/sessions")}>
            ← {back.backLabel ?? "Sessions"}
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
                <div>
                  <PortalTitle style={{ marginBottom: designTokens.spacing.sm }}>{m.song}</PortalTitle>
                  <Meta theme={theme}>
                    {m.artist} · {sessionDate(data.session)} · {m.tracks.length} tracks · {formatTime(m.proxy.frames / m.proxy.sampleRate)} ·{" "}
                    {m.source.sampleRate / 1000} kHz{m.source.bitDepth ? ` / ${m.source.bitDepth}-bit` : ""}
                  </Meta>
                  {data.session.clientNotes ? <Meta theme={theme}>{data.session.clientNotes}</Meta> : null}
                </div>
                <div style={{ textAlign: "right" }}>
                  {data.archive?.download.allowed ? (
                    <LinkButton theme={theme} type="button" disabled={downloading} onClick={download}>
                      {downloading ? "Preparing…" : `Download all WAVs (${gb(m.archive.sizeBytes)})`}
                    </LinkButton>
                  ) : (
                    <Meta theme={theme}>{REASONS[data.archive?.download.reason ?? ""] ?? "Download not available."}</Meta>
                  )}
                  <Meta theme={theme}>Preview is compressed; the download is the original files.</Meta>
                </div>
              </Header>
              <MultitrackPlayer manifest={m} trackUrl={fileStreamUrl} storageKey={`rdr-mix:${sessionId}`}
                mixes={data.session.mixes ?? []}
                onSaveMixes={isStaff(user) ? saveMixes : undefined}
              />
            </>
          )}
        </SlideIn>
      </Wide>
    </Page>
  );
};

export default SessionDetail;
