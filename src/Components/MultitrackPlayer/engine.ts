// Synchronised multitrack playback on one AudioContext clock.
// Previews are Opus chunks (see Server/scripts/publish-multitracks.mjs). Every track's chunk k is
// scheduled with identical start/offset/duration, so mics stay sample-aligned. If any track's
// chunk isn't decoded in time, *all* tracks stop and restart together (no independent drift).

export interface EngineSource {
  /** Timeline length in frames at sampleRate. */
  frames: number;
  sampleRate: number;
  chunkFrames: number;
  /** Encoder warm-up audio at the start of every chunk, discarded on playback. */
  prerollFrames: number;
  /** chunks = byte offsets of each chunk in the track's file, plus the end. Tracks sum into their group's bus. */
  tracks: { id: string; group: string; url: string; chunks: number[] }[];
}

export type EngineState = "paused" | "buffering" | "playing" | "error";
export type LoopRange = { start: number; end: number } | null;

const LOOKAHEAD_S = 1.5;
const TICK_MS = 200;
const START_DELAY_S = 0.08;
/**
 * Chunks kept decoded while playing: the current one and the next (about 12 s of every track).
 * Decoded audio is float32, so a 54-track session holds ~63 MB per chunk; iOS Safari kills tabs
 * that hold much more, so stay at one ahead.
 */
const CHUNKS_AHEAD = 1;
/** Decodes in flight at once; each holds its compressed and decoded copies until it finishes. */
const MAX_DECODES = 6;

export class MultitrackEngine {
  readonly ctx: AudioContext;
  private readonly master: GainNode;
  private readonly analysers: AnalyserNode[];
  private readonly inputs = new Map<string, GainNode>();
  private readonly panners = new Map<string, StereoPannerNode>();
  private readonly busPanners = new Map<string, StereoPannerNode>();
  private readonly pending = new Map<number, Promise<Map<string, AudioBuffer>>>();
  private readonly ready = new Map<number, Map<string, AudioBuffer>>();
  private readonly abort = new AbortController();
  private sources = new Set<AudioBufferSourceNode>();
  /** Where each scheduled piece starts, to map the clock back to the timeline. */
  private segments: { time: number; frame: number }[] = [];
  private baseTime = 0;
  private scheduledFrames = 0;
  private nextFrame = 0;
  private pausedAt = 0;
  private loop: LoopRange = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Bumped on every stop so stale async continuations bail out. */
  private run = 0;
  private warned = false;
  private decoding = 0;
  private readonly decodeQueue: (() => void)[] = [];
  state: EngineState = "paused";
  error: string | null = null;
  onState: (state: EngineState) => void = () => {};
  /** Tracks loaded so far for the chunk under the playhead, while it loads ("Getting ready · 12 of 54"). */
  onProgress: (done: number, total: number) => void = () => {};
  /** The chunk playback is waiting on; only its loading is reported. */
  private waitingFor = -1;

  constructor(private readonly src: EngineSource, ctx?: AudioContext) {
    this.ctx = ctx ?? new AudioContext({ latencyHint: "playback", sampleRate: src.sampleRate });
    this.master = this.ctx.createGain();
    const splitter = this.ctx.createChannelSplitter(2);
    this.analysers = [this.ctx.createAnalyser(), this.ctx.createAnalyser()];
    this.master.connect(this.ctx.destination);
    this.master.connect(splitter);
    this.analysers.forEach((a, i) => {
      a.fftSize = 1024;
      splitter.connect(a, i);
    });
    // track gain → track pan → bus pan → master (bus volume, mute and solo are folded into track gains).
    for (const t of src.tracks) {
      let bus = this.busPanners.get(t.group);
      if (!bus) {
        bus = this.ctx.createStereoPanner();
        bus.connect(this.master);
        this.busPanners.set(t.group, bus);
      }
      const gain = this.ctx.createGain();
      const pan = this.ctx.createStereoPanner();
      gain.connect(pan).connect(bus);
      this.inputs.set(t.id, gain);
      this.panners.set(t.id, pan);
    }
  }

  get duration() {
    return this.src.frames / this.src.sampleRate;
  }

  /** Current timeline position in seconds. */
  position(): number {
    if (this.state !== "playing") return this.pausedAt / this.src.sampleRate;
    const now = this.ctx.currentTime;
    let seg = this.segments[0];
    for (const s of this.segments) if (s.time <= now) seg = s;
    if (!seg) return this.pausedAt / this.src.sampleRate;
    return Math.min(this.duration, seg.frame / this.src.sampleRate + Math.max(0, now - seg.time));
  }

  play() {
    if (this.state === "playing" || this.state === "buffering") return;
    // resume() must be called inside the user gesture (iOS).
    void this.ctx.resume();
    void this.startFrom(this.pausedAt);
  }

  pause() {
    this.pausedAt = Math.round(this.position() * this.src.sampleRate);
    this.halt();
    this.setState("paused");
  }

  seek(seconds: number) {
    const frame = Math.max(0, Math.min(this.src.frames, Math.round(seconds * this.src.sampleRate)));
    if (this.state === "playing" || this.state === "buffering") void this.startFrom(frame);
    else {
      this.pausedAt = frame;
      this.waitingFor = this.chunkOf(frame);
      this.prefetch(frame);
    }
  }

  /** Seconds; null clears. Playback outside the range jumps to its start. */
  setLoop(range: LoopRange) {
    const sr = this.src.sampleRate;
    this.loop = range && range.end - range.start > 0.05 ? { start: Math.round(range.start * sr), end: Math.round(range.end * sr) } : null;
    const at = Math.round(this.position() * sr);
    const target = this.loop && (at < this.loop.start || at >= this.loop.end) ? this.loop.start : at;
    if (this.state === "playing" || this.state === "buffering") void this.startFrom(target);
    else this.pausedAt = target;
  }

  /** Linear gain; negative inverts polarity. */
  setTrackGain(id: string, gain: number) {
    this.inputs.get(id)?.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.01);
  }

  setTrackPan(id: string, pan: number) {
    this.panners.get(id)?.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.01);
  }

  setBusPan(group: string, pan: number) {
    this.busPanners.get(group)?.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.01);
  }

  setMasterGain(gain: number) {
    this.master.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.01);
  }

  /** Output peak per channel (0–1+) since the last call's window. */
  peaks(): [number, number] {
    const data = new Float32Array(this.analysers[0].fftSize);
    return this.analysers.map((a) => {
      a.getFloatTimeDomainData(data);
      let peak = 0;
      for (let i = 0; i < data.length; i++) peak = Math.max(peak, Math.abs(data[i]));
      return peak;
    }) as [number, number];
  }

  dispose() {
    this.halt();
    this.abort.abort();
    void this.ctx.close();
  }

  // --- internals ---------------------------------------------------------

  private setState(state: EngineState) {
    this.state = state;
    this.onState(state);
  }

  private halt() {
    this.run++;
    clearInterval(this.timer);
    this.timer = undefined;
    for (const s of Array.from(this.sources)) {
      s.onended = null;
      try {
        s.stop();
      } catch {}
      s.disconnect();
    }
    this.sources.clear();
    this.segments = [];
  }

  private chunkOf(frame: number) {
    return Math.floor(Math.min(frame, this.src.frames - 1) / this.src.chunkFrames);
  }

  private async startFrom(frame: number) {
    this.halt();
    const run = this.run;
    if (frame >= this.src.frames) frame = this.loop?.start ?? 0;
    this.pausedAt = frame;
    this.waitingFor = this.chunkOf(frame);
    this.setState("buffering");
    try {
      await this.load(this.chunkOf(frame));
    } catch (e) {
      if (run !== this.run) return;
      this.error = (e as Error).message;
      return this.setState("error");
    }
    if (run !== this.run) return;
    this.error = null;
    this.nextFrame = frame;
    this.baseTime = this.ctx.currentTime + START_DELAY_S;
    this.scheduledFrames = 0;
    this.setState("playing");
    this.tick();
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  private tick() {
    const { frames, chunkFrames, prerollFrames, sampleRate: sr } = this.src;
    const now = this.ctx.currentTime;
    this.prefetch(Math.round(this.position() * sr));
    for (;;) {
      // Integer frame count, so seams don't accumulate float error.
      const when = this.baseTime + this.scheduledFrames / sr;
      if (when >= now + LOOKAHEAD_S) return;
      if (this.nextFrame >= frames) {
        if (now >= when) {
          this.pausedAt = 0;
          this.halt();
          this.setState("paused");
        }
        return;
      }
      const k = this.chunkOf(this.nextFrame);
      const buffers = this.ready.get(k);
      if (!buffers) {
        // Underrun: restart everything together from where we are.
        if (when - now < 0.05) void this.startFrom(Math.round(this.position() * sr));
        return;
      }
      const loopEnd = this.loop && this.nextFrame < this.loop.end ? this.loop.end : Infinity;
      const end = Math.min((k + 1) * chunkFrames, frames, loopEnd);
      const expected = prerollFrames + Math.min(chunkFrames, frames - k * chunkFrames);
      const offset = prerollFrames + this.nextFrame - k * chunkFrames;
      const duration = (end - this.nextFrame) / sr;
      for (const t of this.src.tracks) {
        const buffer = buffers.get(t.id)!;
        // Browsers should trim Opus pre-skip; if one doesn't, the extra samples are at the start.
        const extra = Math.max(0, buffer.length - expected);
        if (buffer.length !== expected && !this.warned) {
          this.warned = true;
          console.warn(`Multitrack chunk decoded to ${buffer.length} frames, expected ${expected}`);
        }
        const s = this.ctx.createBufferSource();
        s.buffer = buffer;
        s.connect(this.inputs.get(t.id)!);
        s.start(Math.max(when, now), (offset + extra) / sr + Math.max(0, now - when), duration);
        s.onended = () => {
          this.sources.delete(s);
          s.disconnect();
        };
        this.sources.add(s);
      }
      // Keep the piece playing now and everything after it.
      const current = this.segments.filter((seg) => seg.time <= now).pop();
      this.segments = [...(current ? [current] : []), ...this.segments.filter((seg) => seg.time > now), { time: when, frame: this.nextFrame }];
      this.scheduledFrames += end - this.nextFrame;
      this.nextFrame = this.loop && end >= this.loop.end ? this.loop.start : end;
    }
  }

  /** Chunks needed next from `frame`, following the loop. */
  private upcoming(frame: number): number[] {
    const { chunkFrames, frames } = this.src;
    const wanted = [this.chunkOf(frame)];
    let f = frame;
    while (wanted.length <= CHUNKS_AHEAD) {
      f = (this.chunkOf(f) + 1) * chunkFrames;
      if (this.loop && f >= this.loop.end) f = this.loop.start;
      if (f >= frames) break;
      if (!wanted.includes(this.chunkOf(f))) wanted.push(this.chunkOf(f));
      else break;
    }
    return wanted;
  }

  private prefetch(frame: number) {
    // Paused (e.g. just opened): only the chunk under the playhead, so opening a big session stays light.
    const wanted = this.state === "paused" ? [this.chunkOf(frame)] : this.upcoming(frame);
    if (this.state === "playing") wanted.push(this.chunkOf(this.nextFrame));
    for (const k of wanted) this.load(k).catch(() => {});
    // Bounded memory: drop decoded chunks we no longer need (playing sources keep their own reference).
    for (const k of Array.from(this.pending.keys())) {
      if (!wanted.includes(k)) {
        this.pending.delete(k);
        this.ready.delete(k);
      }
    }
  }

  private load(k: number): Promise<Map<string, AudioBuffer>> {
    let p = this.pending.get(k);
    if (!p) {
      const total = this.src.tracks.length;
      let done = 0;
      if (k === this.waitingFor) this.onProgress(0, total);
      p = Promise.all(
        this.src.tracks.map(async (t) => {
          const buffer = await this.fetchChunk(t, k);
          done++;
          if (k === this.waitingFor) this.onProgress(done, total);
          return [t.id, buffer] as const;
        })
      ).then((entries) => {
        const map = new Map(entries);
        if (this.pending.get(k) === p) this.ready.set(k, map);
        return map;
      });
      p.catch(() => this.pending.get(k) === p && this.pending.delete(k));
      this.pending.set(k, p);
    }
    return p;
  }

  private async fetchChunk(t: EngineSource["tracks"][number], k: number): Promise<AudioBuffer> {
    // Wait for a decode slot, so a big session doesn't hold dozens of half-decoded chunks at once.
    if (this.decoding >= MAX_DECODES) await new Promise<void>((go) => this.decodeQueue.push(go));
    this.decoding++;
    try {
      const res = await fetch(t.url, {
        credentials: "include",
        headers: { Range: `bytes=${t.chunks[k]}-${t.chunks[k + 1] - 1}` },
        signal: this.abort.signal,
      });
      if (!res.ok) throw new Error(`Couldn't load audio (${res.status})`);
      return await this.ctx.decodeAudioData(await res.arrayBuffer());
    } finally {
      this.decoding--;
      this.decodeQueue.shift()?.();
    }
  }
}
