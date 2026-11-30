// Mixer state → per-track linear gains. Pure, so it's tested without Web Audio.

export type TrackMix = { volumeDb: number; pan: number; mute: boolean; solo: boolean; invert: boolean };
/** A group is a bus: its volume, mute and solo apply to every track on it; pan is a real bus panner in the engine. */
export type GroupMix = { volumeDb: number; pan: number; mute: boolean; solo: boolean; collapsed: boolean; compare: string | null };
export type Mix = {
  tracks: Record<string, TrackMix>;
  groups: Record<string, GroupMix>;
  masterDb: number;
  /** In A/B compare, bring each mic to the group's average level (playback only). */
  matchLevels: boolean;
};

export type MixTrack = { id: string; group: string; rmsDb: number | null; file?: string };

/** DI tracks start muted: "DI" as a whole word in the filename ("Bass DI.wav", "DI - Bass.wav"), not inside one ("Recording"). */
export const isDI = (file = "") => /(^|\s)DI(\s|$)/i.test(file.replace(/\.[^.]+$/, ""));

/** Summing many mics at unity clips easily; start the master lower. */
export const DEFAULT_MASTER_DB = -6;
const MATCH_LIMIT_DB = 12;

export const dbToGain = (db: number) => (db <= -60 ? 0 : 10 ** (db / 20));

export function defaultMix(tracks: MixTrack[]): Mix {
  const mix: Mix = { tracks: {}, groups: {}, masterDb: DEFAULT_MASTER_DB, matchLevels: true };
  for (const t of tracks) {
    mix.tracks[t.id] = { volumeDb: 0, pan: 0, mute: isDI(t.file), solo: false, invert: false };
    mix.groups[t.group] ??= { volumeDb: 0, pan: 0, mute: false, solo: false, collapsed: false, compare: null };
  }
  return mix;
}

/** A saved mix may predate tracks or groups added later; fill the gaps with defaults. */
export function mergeMix(tracks: MixTrack[], saved: Partial<Mix> | null): Mix {
  const base = defaultMix(tracks);
  if (!saved) return base;
  for (const id of Object.keys(base.tracks)) base.tracks[id] = { ...base.tracks[id], ...saved.tracks?.[id] };
  for (const g of Object.keys(base.groups)) base.groups[g] = { ...base.groups[g], ...saved.groups?.[g] };
  if (typeof saved.masterDb === "number") base.masterDb = saved.masterDb;
  if (typeof saved.matchLevels === "boolean") base.matchLevels = saved.matchLevels;
  return base;
}

export function trackGains(tracks: MixTrack[], mix: Mix): Record<string, number> {
  const anySolo = tracks.some((t) => mix.tracks[t.id].solo || mix.groups[t.group].solo);
  const groupLevel: Record<string, number> = {};
  for (const g of Object.keys(mix.groups)) {
    const levels = tracks.filter((t) => t.group === g && t.rmsDb !== null).map((t) => t.rmsDb as number);
    groupLevel[g] = levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : 0;
  }
  const out: Record<string, number> = {};
  for (const t of tracks) {
    const tm = mix.tracks[t.id];
    const gm = mix.groups[t.group];
    const soloed = !anySolo || tm.solo || gm.solo;
    const compared = gm.compare === null || gm.compare === t.id;
    if (tm.mute || gm.mute || !soloed || !compared) {
      out[t.id] = 0;
      continue;
    }
    let db = tm.volumeDb + gm.volumeDb;
    if (gm.compare !== null && mix.matchLevels && t.rmsDb !== null) {
      db += Math.max(-MATCH_LIMIT_DB, Math.min(MATCH_LIMIT_DB, groupLevel[t.group] - t.rmsDb));
    }
    out[t.id] = dbToGain(db) * (tm.invert ? -1 : 1);
  }
  return out;
}

/** A bus's waveform: per bin, the loudest of its tracks at their current gain (mute, solo, A/B, faders). */
export const busPeaks = (tracks: { id: string }[], peaks: Record<string, Uint8Array>, gains: Record<string, number>) => {
  const out = new Uint8Array(peaks[tracks[0].id].length);
  const live = tracks.filter((t) => gains[t.id] !== 0);
  // All muted: show the unscaled outline, dimmed by the caller.
  for (const t of live.length ? live : tracks) {
    const g = live.length ? Math.abs(gains[t.id]) : 1;
    const p = peaks[t.id];
    for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i], Math.min(255, p[i] * g));
  }
  return out;
};
