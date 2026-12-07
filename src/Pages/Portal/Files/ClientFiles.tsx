import React from "react";
import { Link } from "react-router-dom";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import { getColors } from "../../../Styles/colors";
import { useTheme } from "../../../Utils/Theme";
import { ThemedElementProps } from "../../../Utils/Theme/types";
import { library, LibrarySong } from "../../../Api/portal";
import { BackState, SectionTitle, useListTools } from "../IndexList";
import { SongsByAlbum } from "../Songs";
import { SessionsBySong, useSessionList } from "../Sessions";

/** One order for every section; each list maps it to its own. */
type FilesSort = "az" | "updated";
const SORTS: { key: FilesSort; label: string }[] = [
  { key: "az", label: "A–Z (albums in track order)" },
  { key: "updated", label: "Recently updated" },
];

/** Songs, multitracks and stems for one client, or (without an id) everything the viewer can see. */
export const useClientFiles = (organisationId?: string) => {
  const [songs, setSongs] = React.useState<LibrarySong[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const multitracks = useSessionList(organisationId);
  const stems = useSessionList(organisationId, "stems");
  React.useEffect(() => {
    library.songs(organisationId).then(setSongs, (e: Error) => setError(e.message));
  }, [organisationId]);
  const counts = [
    songs ? `${songs.length} ${songs.length === 1 ? "song" : "songs"}` : null,
    multitracks.list ? `${multitracks.list.length} multitrack ${multitracks.list.length === 1 ? "recording" : "recordings"}` : null,
    stems.list?.length ? `${stems.list.length} ${stems.list.length === 1 ? "stem set" : "stem sets"}` : null,
  ].filter(Boolean) as string[];
  return { songs, multitracks, stems, counts, error: error ?? multitracks.error ?? stems.error };
};

/** A section heading that opens that section's full page. */
const HeadingLink = styled(Link)<ThemedElementProps>`
  display: inline-flex;
  align-items: baseline;
  gap: ${designTokens.spacing.sm};
  color: inherit;
  text-decoration: none;

  span {
    color: ${({ theme }) => getColors(theme).textMuted};
    font-size: ${designTokens.fontSize.sm};
    font-weight: 400;
    transition: color ${designTokens.duration.fast} ${designTokens.easing.standard},
      transform ${designTokens.duration.fast} ${designTokens.easing.standard};
  }
  &:hover span,
  &:focus-visible span {
    color: ${({ theme }) => getColors(theme).primary};
    transform: translateX(2px);
  }
  &:focus-visible {
    outline: ${designTokens.borderWidth.regular} solid ${({ theme }) => getColors(theme).primary};
    outline-offset: 3px;
  }
`;

const Section: React.FC<{ title: string; to: string }> = ({ title, to }) => {
  const { theme } = useTheme();
  return (
    <SectionTitle>
      <HeadingLink theme={theme} to={to}>
        {title} <span>View all ›</span>
      </HeadingLink>
    </SectionTitle>
  );
};

/**
 * Search, then Songs, Multitracks and Stems as collapsible cards. Headings open the full pages.
 * Used by a client's page (staff) and by My Files (clients).
 */
export const ClientFiles: React.FC<{
  files: ReturnType<typeof useClientFiles>;
  go: (path: string, state?: BackState) => void;
  backState: BackState;
  /** Remembers this view's sort separately. */
  sortKey: string;
  /** "for this client" or "" in the empty messages. */
  whose: string;
}> = ({ files, go, backState, sortKey, whose }) => {
  const { query, sort, tools } = useListTools<FilesSort>(sortKey, SORTS, "Search songs, multitracks and stems");
  const az = sort !== "updated";
  return (
    <>
      {tools}

      <Section title="Songs" to="/portal/songs" />
      <SongsByAlbum
        songs={files.songs}
        sort={az ? "track" : "updated"}
        query={query}
        empty={`No songs ${whose}yet.`}
        collapsible
        onPlayAlbum={(id, song) => go(`/portal/albums/${id}?${song ? `track=${song}` : "play"}`, backState)}
        onOpen={(item) => go(`/portal/songs/${item.id}`, backState)}
      />

      <Section title="Multitracks" to="/portal/multitracks" />
      <SessionsBySong
        sort={az ? "song" : "updated"}
        query={query}
        list={files.multitracks.list}
        empty={`No multitracks ${whose}yet.`}
        collapsible
        onOpen={(id) => go(`/portal/multitracks/${id}`, backState)}
        onChange={files.multitracks.update}
      />

      <Section title="Stems" to="/portal/stems" />
      <SessionsBySong
        sort={az ? "song" : "updated"}
        query={query}
        list={files.stems.list}
        empty={`No stems ${whose}yet.`}
        collapsible
        onOpen={(id) => go(`/portal/stems/${id}`, backState)}
        onChange={files.stems.update}
      />
    </>
  );
};
