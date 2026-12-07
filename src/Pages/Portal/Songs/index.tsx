import React from "react";
import styled from "styled-components";
import { designTokens } from "../../../DesignSystem";
import Page from "../../../Components/Page";
import { useTheme } from "../../../Utils/Theme";
import { library, LibrarySong } from "../../../Api/portal";
import { FormStatus } from "../../Join/styles";
import { Shell } from "../../Login/styles";
import {
  ActionButton,
  Fold,
  IndexItem,
  IndexList,
  Meta,
  PageHeading,
  Sweep,
  accentFor,
  updatedLabel,
  useListTools,
  useSweep,
} from "../IndexList";
import {
  NO_ALBUM,
  SongSort,
  formatLength,
  groupByAlbum,
  totalDurationMs,
} from "./groupByAlbum";
import { useAlbumDownload } from "../Albums/useAlbumDownload";
import { formatTime } from "../../../Components/BeforeAfterPlayer/utils";

export const SONG_SORTS: { key: SongSort; label: string }[] = [
  { key: "track", label: "Album A–Z, track order" },
  { key: "title", label: "Title A–Z" },
  { key: "updated", label: "Recently updated" },
];

const AlbumActions = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${designTokens.spacing.sm};
`;

const songItems = (songs: LibrarySong[]): IndexItem[] =>
  songs.map((song) => ({
    id: song.id,
    title: song.title,
    marker:
      song.trackNumber !== null
        ? String(song.trackNumber).padStart(2, "0")
        : "",
    aside:
      song.durationMs !== null ? formatTime(song.durationMs / 1000) : undefined,
  }));

const AlbumRow: React.FC<{
  id: string;
  title: string;
  songs: LibrarySong[];
  onOpen: (item: IndexItem) => void;
  onPlayAlbum: (albumId: string, songId?: string) => void;
  collapsible?: boolean;
  index: number;
}> = ({ id, title, songs, onOpen, onPlayAlbum, collapsible, index }) => {
  const { theme } = useTheme();
  const download = useAlbumDownload(id);
  const length = totalDurationMs(songs);
  const updated = songs
    .map((s) => s.updatedAt)
    .sort()
    .pop();
  // Inside a <summary>, a button click would also toggle the group.
  const own = (fn: () => void) => (e: React.MouseEvent) => {
    e.preventDefault();
    fn();
  };
  return (
    <Fold
      collapsible={collapsible}
      colour={accentFor(id)}
      index={index}
      header={(chevron) => (
        <>
          <div>
            <h3>
              {chevron}
              {title}
            </h3>
            <Meta theme={theme}>
              {songs.length} {songs.length === 1 ? "song" : "songs"}
              {length ? ` · ${formatLength(length)}` : ""}
              {updated ? ` · ${updatedLabel(updated)}` : ""}
            </Meta>
          </div>
          <AlbumActions>
            <ActionButton theme={theme} type="button" icon="▶" onClick={own(() => onPlayAlbum(id))}>
              Play album
            </ActionButton>
            <ActionButton
              theme={theme}
              type="button"
              disabled={download.busy}
              icon="↓"
              onClick={own(download.start)}
            >
              {download.label}
            </ActionButton>
          </AlbumActions>
        </>
      )}
    >
      {download.message ? (
        <Meta theme={theme} style={{ padding: `0 ${designTokens.spacing.lg} ${designTokens.spacing.sm}` }}>
          {download.message}
        </Meta>
      ) : null}
      <IndexList
        items={songItems(songs)}
        empty=""
        // Album songs open in the album player at that song; loose songs keep their own page.
        onOpen={
          title === NO_ALBUM ? onOpen : (item) => onPlayAlbum(id, item.id)
        }
      />
    </Fold>
  );
};

export const SongsByAlbum: React.FC<{
  songs: LibrarySong[] | null;
  empty: string;
  onOpen: (item: IndexItem) => void;
  /** Without songId: play from the start. With it: open the album at that song. */
  onPlayAlbum: (albumId: string, songId?: string) => void;
  /** Albums start closed (the client page). */
  collapsible?: boolean;
  sort?: SongSort;
  /** Search: keeps songs whose title or album contains it (case-insensitive). */
  query?: string;
}> = ({ songs, empty, onOpen, onPlayAlbum, collapsible, sort = "track", query = "" }) => {
  const q = query.toLowerCase();
  const shown = songs && (q ? songs.filter((s) => s.title.toLowerCase().includes(q) || s.projectTitle.toLowerCase().includes(q)) : songs);
  return !shown || shown.length === 0 ? (
    <IndexList items={shown} empty={q && songs?.length ? `No songs match “${query}”.` : empty} onOpen={onOpen} />
  ) : (
    <>
      {groupByAlbum(shown, sort).map((album, i) => (
        <AlbumRow
          key={album.id}
          index={i}
          {...album}
          onOpen={onOpen}
          onPlayAlbum={onPlayAlbum}
          collapsible={collapsible}
        />
      ))}
    </>
  );
};

const Songs: React.FC = () => {
  const { theme } = useTheme();
  const { go, sweepProps } = useSweep();
  const [songs, setSongs] = React.useState<LibrarySong[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const { query, sort, tools } = useListTools<SongSort>("rdr-sort:songs", SONG_SORTS, "Search songs or albums");

  React.useEffect(() => {
    library.songs().then(setSongs, (e: Error) => setError(e.message));
  }, []);

  return (
    <Page>
      <Shell theme={theme} $wide style={{ overflowX: "clip", maxWidth: "960px" }}>
        <Sweep {...sweepProps}>
          <PageHeading
            title="Songs"
            summary={
              songs?.length
                ? `${songs.length} ${songs.length === 1 ? "song" : "songs"} · ${groupByAlbum(songs).length} ${groupByAlbum(songs).length === 1 ? "album" : "albums"}`
                : undefined
            }
          />
          {error ? (
            <FormStatus theme={theme} $tone="error">
              {error}
            </FormStatus>
          ) : (
            <>
            {songs?.length ? tools : null}
            <SongsByAlbum
              songs={songs}
              sort={sort}
              query={query}
              empty="No songs yet."
              onPlayAlbum={(id, song) =>
                go(`/portal/albums/${id}?${song ? `track=${song}` : "play"}`)
              }
              onOpen={(item) => go(`/portal/songs/${item.id}`)}
            />
            </>
          )}
        </Sweep>
      </Shell>
    </Page>
  );
};

export default Songs;
