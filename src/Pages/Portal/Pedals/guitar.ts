// Guitar recordings to feed the pedals: the DI tracks of published multitracks, or a file from disk.

import { fetchAudio } from "../../../Components/BeforeAfterPlayer/audioCache";
import { MultitrackManifest, MultitrackTrack, fileStreamUrl } from "../../../Api/portal";

/** Whole chunks of a DI to loop (6 s each). */
const CHUNKS = 4;

/** What's needed of a song to play its DIs ("DI" as a word of its own in the track's name or group), small enough to remember. */
export type Dis = Pick<MultitrackManifest, "proxy" | "tracks">;
export const disOf = ({ proxy, tracks }: MultitrackManifest): Dis => ({ proxy, tracks: tracks.filter((t) => /\bDI\b/i.test(`${t.group} ${t.name}`)) });

/** First of the `count` consecutive chunks where the track plays loudest, so the loop isn't silence. */
export function loudestStart(peaks: ArrayLike<number>, peaksPerChunk: number, chunks: number, count: number): number {
  let best = 0;
  let loudest = -1;
  for (let k = 0; k <= Math.max(0, chunks - count); k++) {
    let sum = 0;
    const end = Math.min(peaks.length, Math.round((k + count) * peaksPerChunk));
    for (let i = Math.round(k * peaksPerChunk); i < end; i++) sum += peaks[i];
    if (sum > loudest) [best, loudest] = [k, sum];
  }
  return best;
}

/** Scales to a peak of 1. */
function normalise(samples: Float32Array): Float32Array {
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  return peak > 0 ? samples.map((x) => x / peak) : samples;
}

export async function loadDi(ctx: AudioContext, { proxy }: Dis, track: MultitrackTrack): Promise<Float32Array> {
  const total = track.chunks.length - 1;
  const count = Math.min(CHUNKS, total);
  const peaks = atob(track.peaks).split("").map((c) => c.charCodeAt(0));
  const first = loudestStart(peaks, (proxy.chunkFrames / proxy.sampleRate) * proxy.peaksPerSecond, total, count);
  const pieces = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const k = first + i;
      const data = await fetchAudio(fileStreamUrl(track.assetId), "include", `bytes=${track.chunks[k]}-${track.chunks[k + 1] - 1}`);
      const audio = (await ctx.decodeAudioData(data)).getChannelData(0);
      // Each chunk starts with encoder warm-up; count back from the end, as browsers differ in how much they trim.
      const frames = Math.min(proxy.chunkFrames, proxy.frames - k * proxy.chunkFrames);
      return audio.subarray(Math.max(0, audio.length - frames));
    })
  );
  const out = new Float32Array(pieces.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pieces) {
    out.set(p, at);
    at += p.length;
  }
  return normalise(out);
}

/** Mixes a file's channels to mono. */
export async function loadFile(ctx: AudioContext, file: File): Promise<Float32Array> {
  const audio = await ctx.decodeAudioData(await file.arrayBuffer());
  const out = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) audio.getChannelData(c).forEach((x, i) => (out[i] += x));
  return normalise(out);
}
