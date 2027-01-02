// Auth slice of Server/examples/frontend/portal-api.ts. The session lives in an
// HttpOnly cookie set by the API, so every request uses `credentials: "include"`.

import { clearAudioCache } from "../Components/BeforeAfterPlayer/audioCache";
import type { Part } from "../Pages/Portal/Pedals/parts";
import { forgetRemembered } from "./remembered";

export const API_URL =
  process.env.REACT_APP_API_URL ||
  (process.env.NODE_ENV === "development"
    ? "http://localhost:8787"
    : "https://api.reddragonrecords.tw");

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

async function request(path: string, json?: unknown, method = json === undefined ? "GET" : "POST", signal?: AbortSignal): Promise<Response> {
  const res = await fetch(`${API_URL}${path}`, {
    credentials: "include",
    method,
    headers: json === undefined ? undefined : { "Content-Type": "application/json" },
    body: json === undefined ? undefined : JSON.stringify(json),
    signal,
  });
  if (!res.ok) {
    const e = (await res.json().catch(() => null))?.error ?? {};
    throw new ApiError(res.status, e.code ?? "UNKNOWN", e.message ?? res.statusText);
  }
  return res;
}

const api = async <T>(path: string, json?: unknown, method?: string): Promise<T> =>
  (await request(path, json, method)).json().catch(() => null);

/** Follows ?page= until every row is loaded (the API caps pageSize at 100). */
async function allPages<T>(path: string): Promise<T[]> {
  const rows: T[] = [];
  const sep = path.includes("?") ? "&" : "?";
  for (let page = 1; ; page++) {
    const r = await api<{ data: T[]; meta: { total: number } }>(`${path}${sep}page=${page}&pageSize=100`);
    rows.push(...r.data);
    if (r.data.length === 0 || rows.length >= r.meta.total) return rows;
  }
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: "admin" | "staff" | "client" | "guest";
}

export const auth = {
  register: (name: string, email: string, password: string) =>
    api<{ data: { message: string } }>("/auth/register", { name, email, password }),
  login: async (email: string, password: string) => {
    forgetRemembered();
    return (await api<{ data: { user: AuthUser } }>("/auth/login", { email, password })).data.user;
  },
  // Cached audio is per browser, not per account, so it goes with the session.
  logout: () =>
    api("/auth/logout", {}).finally(() => {
      forgetRemembered();
      return clearAudioCache();
    }),
  /** Null when not signed in. */
  me: async () => {
    try {
      return (await api<{ data: { user: AuthUser } }>("/auth/me")).data.user;
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return null;
      throw e;
    }
  },
  verifyEmail: (token: string) => api("/auth/verify-email", { token }),
};

export interface Profile extends AuthUser {
  createdAt: string;
}

export interface Session {
  id: string;
  current: boolean;
  createdAt: string;
  expiresAt: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export const account = {
  profile: async () => (await api<{ data: Profile }>("/users/me")).data,
  update: async (patch: { name?: string; image?: string | null }) =>
    (await api<{ data: Profile }>("/users/me", patch, "PATCH")).data,
  changePassword: (currentPassword: string, newPassword: string) =>
    api("/auth/change-password", { currentPassword, newPassword }),
  sessions: async () => (await api<{ data: Session[] }>("/auth/sessions")).data,
  revokeSession: (id: string) => api(`/auth/sessions/${id}`, undefined, "DELETE"),
  revokeOtherSessions: () => api("/auth/sessions/revoke-others", {}),
};

export interface Song {
  id: string;
  projectId: string;
  title: string;
  trackNumber: number | null;
  durationMs: number | null;
  status: string;
  /** Admins and client owners. */
  canRename: boolean;
  updatedAt: string;
}

export interface AudioVersion {
  id: string;
  versionNumber: number;
  label: string;
  approvalStatus: "pending" | "changes_requested" | "approved" | "superseded";
  durationMs: number | null;
  visibility: "client" | "internal";
  downloadEnabled: boolean;
}

export type LibrarySong = Song & { projectTitle: string };

export const library = {
  /** Every song the user can see across their projects, A–Z by title. */
  songs: async (organisationId?: string): Promise<LibrarySong[]> => {
    // shortcut: one request per project (no all-songs endpoint); add GET /songs to the API if users get many projects.
    const projects = await allPages<{ id: string; title: string }>(
      organisationId ? `/projects?organisationId=${organisationId}` : "/projects"
    );
    const perProject = await Promise.all(
      projects.map(async (p) =>
        (await api<{ data: Song[] }>(`/projects/${p.id}/songs`)).data.map((s) => ({
          ...s,
          projectTitle: p.title,
        }))
      )
    );
    return perProject
      .flat()
      .sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base", numeric: true }));
  },
  versions: async (songId: string) =>
    (await api<{ data: AudioVersion[] }>(`/songs/${songId}/versions`)).data,
  /** A signed link (valid 5 minutes) per song: each one's newest downloadable version. */
  albumDownload: async (projectId: string) =>
    (
      await api<{
        data: { files: { url: string; filename: string }[]; skipped: { title: string; reason: string }[] };
      }>(`/projects/${projectId}/download`, {})
    ).data,
  /** Staff only. "internal" hides the version (and its file) from the client. */
  setVisibility: async (versionId: string, visibility: AudioVersion["visibility"]) =>
    (await api<{ data: AudioVersion }>(`/versions/${versionId}`, { visibility }, "PATCH")).data,
};

/** <audio> src. The session cookie is sent because the API is same-site. */
export const streamUrl = (versionId: string) => `${API_URL}/versions/${versionId}/stream`;

export interface Comment {
  id: string;
  author: { id: string; name: string; image: string | null } | null;
  timestampMs: number | null;
  /** Null when the comment was deleted. */
  content: string | null;
  edited: boolean;
  createdAt: string;
}

export type CommentThread = Comment & { replies: Comment[] };

export type Album = { id: string; title: string; canRename: boolean };

export const songPage = {
  song: async (id: string) => (await api<{ data: Song }>(`/songs/${id}`)).data,
  project: async (id: string) =>
    (await api<{ data: Album }>(`/projects/${id}`)).data,
  /** Also renames every version's file to match. */
  renameSong: async (id: string, title: string) =>
    (await api<{ data: Song }>(`/songs/${id}`, { title }, "PATCH")).data,
  /** Admins only. Switches downloads for every version of the song; new versions follow. */
  setDownloads: async (id: string, downloadEnabled: boolean) =>
    (await api<{ data: Song }>(`/songs/${id}`, { downloadEnabled }, "PATCH")).data,
  renameAlbum: async (id: string, title: string) =>
    (await api<{ data: Album }>(`/projects/${id}`, { title }, "PATCH")).data,
  /** In track order. */
  albumSongs: async (projectId: string) => (await api<{ data: Song[] }>(`/projects/${projectId}/songs`)).data,
  comments: async (versionId: string) =>
    (await api<{ data: CommentThread[] }>(`/versions/${versionId}/comments`)).data,
  addComment: async (versionId: string, content: string, timestampMs: number) =>
    (await api<{ data: Comment }>(`/versions/${versionId}/comments`, { content, timestampMs })).data,
  reply: async (versionId: string, parentId: string, content: string) =>
    (await api<{ data: Comment }>(`/versions/${versionId}/comments`, { content, parentId })).data,
  /** Author only. */
  editComment: async (id: string, content: string) =>
    (await api<{ data: Comment }>(`/comments/${id}`, { content }, "PATCH")).data,
  /** Author or staff. Deleting a thread's first comment deletes the whole thread. */
  deleteComment: (id: string) => api<null>(`/comments/${id}`, undefined, "DELETE"),
};

export type MemberRole = "owner" | "manager" | "member" | "viewer";

export interface Client {
  id: string;
  name: string;
  displayName: string;
  contactEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ClientMember {
  userId: string;
  name: string;
  email: string;
  image: string | null;
  role: MemberRole;
  joinedAt: string;
}

export interface Invitation {
  id: string;
  email: string;
  role: MemberRole | null;
  status: "pending" | "accepted" | "revoked" | "expired";
  expiresAt: string;
  createdAt: string;
}

export const clients = {
  list: () => allPages<Client>("/clients?sort=name&order=asc"),
  get: async (id: string) => (await api<{ data: Client }>(`/clients/${id}`)).data,
  create: async (name: string) => (await api<{ data: Client }>("/clients", { name })).data,
  members: async (id: string) =>
    (await api<{ data: ClientMember[] }>(`/clients/${id}/members`)).data,
  /** Only invitations not yet accepted; accepted ones show up as members. */
  invitations: async (id: string) =>
    (await api<{ data: Invitation[] }>(`/clients/${id}/invitations`)).data,
  invite: (id: string, email: string, role: MemberRole) =>
    api(`/clients/${id}/invitations`, { email, role }),
  revokeInvitation: (id: string, invitationId: string) =>
    api(`/clients/${id}/invitations/${invitationId}`, undefined, "DELETE"),
};

export const invitations = {
  lookup: async (token: string) =>
    (
      await api<{
        data: { organisationName: string; email: string; status: Invitation["status"] };
      }>(`/invitations/${encodeURIComponent(token)}`)
    ).data,
  accept: (token: string) => api(`/invitations/${encodeURIComponent(token)}/accept`, {}),
};

// --- Multitrack sessions -------------------------------------------------
// A session is a "recording_session" project published by Server/scripts/publish-multitracks.mjs:
// Opus previews + manifest.json + one ZIP of the original WAVs. Drafts are still uploading.
// Stems from the same bounce folder are a "stems" project with the same shape.

export interface MultitrackSession {
  id: string;
  organisationId: string;
  /** The song. */
  title: string;
  /** Recording date, YYYY-MM-DD. */
  startDate: string | null;
  /** What was done in the session, e.g. "Guitars". */
  clientNotes: string | null;
  /** Studio-saved mixes; the first is what clients hear by default. */
  mixes: SavedMix[];
  createdAt: string;
  updatedAt: string;
}

/** `mix` is the player's Mix state (see Components/MultitrackPlayer/mixer.ts). */
export interface SavedMix {
  name: string;
  mix: Record<string, unknown>;
}

export interface MultitrackTrack {
  id: string;
  name: string;
  group: string;
  file: string;
  channels: number;
  rmsDb: number | null;
  peakDb: number | null;
  assetId: string;
  chunks: number[];
  /** Base64, one byte (0–255) per 1/peaksPerSecond s. */
  peaks: string;
}

export interface MultitrackManifest {
  schemaVersion: 1;
  artist: string;
  song: string;
  recordedOn: string;
  source: { sampleRate: number; bitDepth: number | null; frames: number };
  proxy: { codec: "opus"; sampleRate: number; frames: number; chunkFrames: number; prerollFrames: number; peaksPerSecond: number };
  tracks: MultitrackTrack[];
  archive: { assetId: string; filename: string; sizeBytes: number };
}

interface PortalFile {
  id: string;
  category: string;
  filename: string;
  sizeBytes: number;
  download: { allowed: boolean; reason?: string };
}

export type SessionType = "recording_session" | "stems";

/** Why a session download isn't allowed, in words (keys are the API's reasons). */
export const DOWNLOAD_REASONS: Record<string, string> = {
  not_released: "Download not available yet.",
  administrative_hold: "Downloads are on hold.",
  invoice_outstanding: "Download available once the invoice is paid.",
  permission_denied: "Your access is listen-only.",
  project_archived: "This recording is archived.",
};

export const fileStreamUrl = (fileId: string) => `${API_URL}/files/${fileId}/stream`;


export const sessions = {
  /** Newest first. */
  list: async (organisationId?: string, type: SessionType = "recording_session") =>
    (
      await allPages<MultitrackSession & { type: string; status: string }>(
        organisationId ? `/projects?organisationId=${organisationId}` : "/projects"
      )
    )
      .filter((p) => p.type === type && p.status !== "draft")
      .sort((a, b) => (b.startDate ?? b.createdAt).localeCompare(a.startDate ?? a.createdAt)),
  load: async (id: string) => {
    const [session, files] = await Promise.all([
      api<{ data: MultitrackSession }>(`/projects/${id}`).then((r) => r.data),
      api<{ data: PortalFile[] }>(`/projects/${id}/files`).then((r) => r.data),
    ]);
    const manifestFile = files.find((f) => f.category === "document" && f.filename === "manifest.json");
    if (!manifestFile) throw new ApiError(404, "NOT_FOUND", "This recording is still being uploaded.");
    const res = await fetch(fileStreamUrl(manifestFile.id), { credentials: "include" });
    if (!res.ok) throw new ApiError(res.status, "UNKNOWN", "Couldn't load the recording.");
    const manifest = (await res.json()) as MultitrackManifest;
    const archive = files.find((f) => f.id === manifest.archive.assetId) ?? null;
    return { session, manifest, archive };
  },
  /** Staff only. */
  setNote: async (id: string, note: string) =>
    (await api<{ data: MultitrackSession }>(`/projects/${id}`, { clientNotes: note.trim() || null }, "PATCH")).data,
  /** Notes on the whole session (edit/delete go through songPage.editComment/deleteComment). */
  comments: async (id: string) => (await api<{ data: CommentThread[] }>(`/projects/${id}/comments`)).data,
  addComment: async (id: string, content: string, timestampMs: number) =>
    (await api<{ data: Comment }>(`/projects/${id}/comments`, { content, timestampMs })).data,
  reply: async (id: string, parentId: string, content: string) =>
    (await api<{ data: Comment }>(`/projects/${id}/comments`, { content, parentId })).data,
  /** Staff only. */
  setMixes: async (id: string, mixes: SavedMix[]) =>
    (await api<{ data: MultitrackSession }>(`/projects/${id}`, { mixes }, "PATCH")).data.mixes,
  /** A signed link valid for 5 minutes. */
  downloadUrl: async (fileId: string) =>
    (await api<{ data: { url: string } }>(`/files/${fileId}/download`, {})).data.url,
  /** A signed link to a session's ZIP of original WAVs, or an error saying why it can't be downloaded. */
  archiveUrl: async (id: string) => {
    const files = (await api<{ data: PortalFile[] }>(`/projects/${id}/files`)).data;
    const archive = files.find((f) => f.category === "archive");
    if (!archive) throw new ApiError(404, "NOT_FOUND", "No download for this recording yet.");
    if (!archive.download.allowed)
      throw new ApiError(403, "FORBIDDEN", DOWNLOAD_REASONS[archive.download.reason ?? ""] ?? "Download not available.");
    return (await api<{ data: { url: string } }>(`/files/${archive.id}/download`, {})).data.url;
  },
};

// --- Pedal circuits (admins only) ----------------------------------------

export interface SavedPedal {
  id: string;
  name: string;
  /** See Pages/Portal/Pedals/parts.ts. */
  parts: Part[];
}

export interface PedalAnswer {
  reply: string;
  /** Changes to the board, in order. */
  steps: {
    do: "change" | "add" | "remove" | "move" | "wire" | "arrange";
    part: string;
    kind: string | null;
    value: string | null;
    model: string | null;
    /** 0–100. */
    knob: number | null;
    /** What a knob or switch added does. */
    name: string | null;
    /** What each pin joins, by the names in the circuit it was sent. */
    joins: string[] | null;
    /** The whole sketch for an Arduino. */
    code: string | null;
    why: string;
  }[];
  /** Dollars. */
  cost: number;
}

export const pedals = {
  /** A–Z. */
  list: async () => (await api<{ data: SavedPedal[] }>("/pedals")).data,
  create: async (pedal: { name: string; parts: Part[] }) => (await api<{ data: SavedPedal }>("/pedals", pedal)).data,
  update: async (id: string, pedal: { name: string; parts: Part[] }) =>
    (await api<{ data: SavedPedal }>(`/pedals/${id}`, pedal, "PUT")).data,
  delete: (id: string) => api<null>(`/pedals/${id}`, undefined, "DELETE"),
  /** `circuit` as brief.ts writes it; `messages` oldest first, ending with the question. `onText` gets the reply bit by bit. `lesson`: whether the one it's about has been answered. */
  ask: async (circuit: string, messages: { role: "user" | "assistant"; text: string }[], onText: (text: string) => void, signal: AbortSignal, lesson?: "working" | "answered"): Promise<PedalAnswer> => {
    const reader = (await request("/pedals/ask", { circuit, messages, lesson }, "POST", signal)).body!.getReader();
    const decoder = new TextDecoder();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new ApiError(502, "ASSISTANT_FAILED", "The answer was cut off. Try again in a moment.");
      const events = (rest + decoder.decode(value, { stream: true })).split("\n\n");
      rest = events.pop()!;
      for (const event of events) {
        const data: { text?: string; answer?: PedalAnswer; error?: string } = JSON.parse(event.slice("data: ".length));
        if (data.error) throw new ApiError(502, "ASSISTANT_FAILED", data.error);
        if (data.answer) return data.answer;
        if (data.text) onText(data.text);
      }
    }
  },
};

// --- Rehearsals (admins only) ---------------------------------------------

export interface Rehearsal {
  id: string;
  organisationId: string;
  /** The client's display name. */
  artist: string;
  title: string;
  description: string | null;
  /** YYYY-MM-DD. */
  recordedOn: string;
  /** `recording`: pieces are still arriving from the device. `joining`: the studio Mac is making one file of them. */
  status: "uploading" | "recording" | "joining" | "ready";
  filename: string;
  sizeBytes: number;
  durationMs: number | null;
  createdAt: string;
}

/** What somebody has changed about a section edge. */
/** One on its own, with what it was connected from and how making one file of its pieces is going. */
export interface WholeRehearsal extends Rehearsal {
  joinedFrom: { id: string; title: string }[];
  join: { status: "waiting" | "running" | "done" | "failed"; error: string | null } | null;
}

export interface RehearsalEdge {
  /** Where the analysis put it. */
  fromMs: number;
  /** Where it goes instead. Null if the sections either side were joined. */
  toMs: number | null;
  /** What to call the section that starts here, if not what the analysis did. */
  letter?: string;
}

/** Times are milliseconds from the start of the recording. */
export interface RehearsalTake {
  startMs: number;
  endMs: number;
  /** Null when it's too unsteady to say. */
  bpm: number | null;
  /** e.g. "C minor"; null when it isn't clear. */
  key: string | null;
  /** The same letter is the same material, in any take. Bars assume 4/4. */
  sections: { letter: string; startMs: number; endMs: number; bars: number }[];
  /** When each beat falls, and how loud it is along its length, 0–99. Both empty if it was too long to look for sections in. */
  beats: number[];
  wave: number[];
}

/** Something said between takes. `confidence` is 0–1. */
export interface RehearsalLine {
  startMs: number;
  endMs: number;
  text: string;
  confidence: number;
  /** Its place in `voices`; null if it's hard to say. */
  voice: number | null;
}

/** `atMs` is when it was said. */
export interface RehearsalPoint {
  kind: "decision" | "idea" | "problem" | "next";
  text: string;
  atMs: number[];
}

export interface RehearsalJob<T> {
  status: "waiting" | "running" | "done" | "failed";
  error: string | null;
  /** The newest finished one, even while another runs. */
  result: T | null;
}

/** Each is null if it was never asked for. */
export interface RehearsalAnalysis {
  /** `ideas` is playing that wasn't a take: trying something out. */
  music: RehearsalJob<{ durationMs: number; levels: number[]; takes: RehearsalTake[]; ideas: { startMs: number; endMs: number }[] }> | null;
  speech: RehearsalJob<{ voices: { name: string | null }[]; lines: RehearsalLine[] }> | null;
  summary: RehearsalJob<{ overview: string; points: RehearsalPoint[] }> | null;
  edges: RehearsalEdge[];
  /** Everyone named so far for this artist. */
  people: string[];
}

export interface NewRehearsal {
  organisationId: string;
  title: string;
  recordedOn: string;
  consent: true;
  filename: string;
  contentType: string;
  durationMs?: number;
}

/** PUTs a piece of a file. XMLHttpRequest because fetch can't say how much has been sent. */
const putPart = (path: string, body: Blob, onSent: (bytes: number) => void, signal: AbortSignal) =>
  new Promise<{ partNumber: number; etag: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const stop = () => xhr.abort();
    xhr.open("PUT", `${API_URL}${path}`);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.upload.onprogress = (e) => onSent(e.loaded);
    xhr.onload = () =>
      xhr.status === 200 ? resolve(xhr.response.data) : reject(new ApiError(xhr.status, xhr.response?.error?.code ?? "UNKNOWN", xhr.response?.error?.message ?? "The upload failed."));
    xhr.onerror = () => reject(new ApiError(0, "OFFLINE", "The connection dropped. Check it and try again."));
    xhr.onabort = () => reject(new ApiError(0, "CANCELLED", "Upload cancelled."));
    xhr.onloadend = () => signal.removeEventListener("abort", stop);
    signal.addEventListener("abort", stop);
    if (signal.aborted) stop();
    else xhr.send(body);
  });

const PART_TRIES = 5;
/** Long, because 10 seconds of sound can take minutes on a bad connection, but a stalled one has to give up some time. */
const PIECE_TIMEOUT_MS = 3 * 60_000;

export const rehearsals = {
  /** Newest first. */
  list: async (organisationId?: string) =>
    (await api<{ data: Rehearsal[] }>(`/rehearsals${organisationId ? `?organisationId=${organisationId}` : ""}`)).data,
  get: async (id: string) => (await api<{ data: WholeRehearsal }>(`/rehearsals/${id}`)).data,
  /** For one recorded here. Safe to ask again with the same id. */
  startLive: (details: Pick<NewRehearsal, "organisationId" | "title" | "recordedOn" | "consent"> & { id: string }) => api<{ data: Rehearsal }>("/rehearsals/live", details),
  /** Safe to send again. */
  sendPiece: async (id: string, run: number, number: number, bytes: ArrayBuffer): Promise<void> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), PIECE_TIMEOUT_MS);
    try {
      const res = await fetch(`${API_URL}/rehearsals/${id}/pieces/${run}/${number}`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/octet-stream" },
        body: bytes,
        signal: controller.signal,
      }).catch(() => {
        throw new ApiError(0, "OFFLINE", "The connection dropped.");
      });
      if (res.ok) return;
      const body = await res.json().catch(() => null);
      throw new ApiError(res.status, body?.error?.code ?? "UNKNOWN", body?.error?.message ?? "The upload failed.");
    } finally {
      clearTimeout(timer);
    }
  },
  /** Makes one recording of the pieces that have arrived, then analyses it. */
  join: async (id: string) => (await api<{ data: Rehearsal }>(`/rehearsals/${id}/join`, undefined, "POST")).data,
  /** Makes one rehearsal of two. They come back if it's separated. */
  connect: async (firstId: string, secondId: string) => (await api<{ data: Rehearsal }>("/rehearsals/connect", { firstId, secondId })).data,
  separate: (id: string) => api<null>(`/rehearsals/${id}/separate`, undefined, "POST"),
  update: async (id: string, details: Partial<Pick<Rehearsal, "title" | "description" | "recordedOn">>) =>
    (await api<{ data: Rehearsal }>(`/rehearsals/${id}`, details, "PATCH")).data,
  delete: (id: string) => api<null>(`/rehearsals/${id}`, undefined, "DELETE"),
  streamUrl: (id: string) => `${API_URL}/rehearsals/${id}/stream`,
  analysis: async (id: string) => (await api<{ data: RehearsalAnalysis }>(`/rehearsals/${id}/analysis`)).data,
  analyse: async (id: string, stage: "music" | "speech") =>
    (await api<{ data: RehearsalAnalysis }>(`/rehearsals/${id}/analysis/${stage}`, undefined, "POST")).data,
  saveEdges: (id: string, edges: RehearsalEdge[]) => api<{ data: RehearsalEdge[] }>(`/rehearsals/${id}/edges`, edges, "PUT"),
  /** Sends the transcript's text to OpenAI. */
  summarise: async (id: string) => (await api<{ data: RehearsalAnalysis }>(`/rehearsals/${id}/summary`, undefined, "POST")).data,
  /** Whoever it is will be recognised in the artist's other rehearsals. Null if it isn't who it was taken for. */
  nameVoice: async (id: string, number: number, name: string | null) =>
    (await api<{ data: RehearsalAnalysis }>(`/rehearsals/${id}/voices/${number}`, { name }, "PUT")).data,
  /** `onProgress` gets 0–1. A part that fails is tried again; if the upload fails for good, nothing is left behind. */
  upload: async (file: File, details: NewRehearsal, onProgress: (done: number) => void, signal: AbortSignal): Promise<Rehearsal> => {
    const { id, partSize, partCount } = (await api<{ data: { id: string; partSize: number; partCount: number } }>("/rehearsals", { ...details, sizeBytes: file.size })).data;
    try {
      const parts: { partNumber: number; etag: string }[] = [];
      for (let n = 1; n <= partCount; n++) {
        const from = (n - 1) * partSize;
        for (let attempt = 1; ; attempt++) {
          try {
            parts.push(await putPart(`/rehearsals/${id}/parts/${n}`, file.slice(from, from + partSize), (sent) => onProgress((from + sent) / file.size), signal));
            break;
          } catch (e) {
            const passing = e instanceof ApiError && e.code !== "CANCELLED" && (e.status === 0 || e.status === 429 || e.status >= 500);
            if (!passing || attempt === PART_TRIES) throw e;
            await new Promise((r) => setTimeout(r, 1000 * 2 ** attempt));
          }
        }
      }
      return (await api<{ data: Rehearsal }>(`/rehearsals/${id}/complete`, { parts })).data;
    } catch (e) {
      // The server clears it within a day if this doesn't get through.
      await api(`/rehearsals/${id}`, undefined, "DELETE").catch(() => {});
      throw e;
    }
  },
};
