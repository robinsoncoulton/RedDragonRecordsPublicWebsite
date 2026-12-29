import type { Readings } from "./engine";
import { stirs } from "./heat";
import type { RigPlan } from "./rig";
import type { FromWorker, ToWorker } from "./render.worker";
import type { Heard } from "./signal";

export const SAMPLE_RATE = 48000;
const CHUNK = 2048;
/** Audio kept queued: a knob turn is heard after about this long. */
const LOOKAHEAD_S = 0.2;
/** Chunks to look back over: about four seconds. */
const KEPT = 94;
/** Seconds without any movement before a stopped circuit is left to rest. Long enough for an oscillator to get going. */
const REST_S = 5;


/** Loops a guitar recording through the circuit and plays the result. */
export class PedalPlayer {
  readonly ctx = new AudioContext({ latencyHint: "playback", sampleRate: SAMPLE_RATE });
  /** Both are called as a chunk starts to be heard, which is a little after it's worked out. */
  onReport: (report: FromWorker) => void = () => {};
  onTraces: (traces: Float32Array[]) => void = () => {};
  /** Whether the circuit is running with no guitar, because something in it moves by itself. */
  onIdle: (idling: boolean) => void = () => {};
  /** The connection to send traces of, by net number. */
  probe = -1;
  /** The guitar and the output, before volume and speaker, for a spectrum. */
  readonly spectra = [this.ctx.createAnalyser(), this.ctx.createAnalyser()];
  private readonly worker = new Worker(new URL("./render.worker.ts", import.meta.url));
  private readonly wet = this.ctx.createGain();
  private readonly dry = this.ctx.createGain();
  private readonly volume = this.ctx.createGain();
  private readonly plain = this.ctx.createGain();
  private readonly cab = this.ctx.createGain();
  private readonly sources = new Set<AudioBufferSourceNode>();
  private guitar = new Float32Array(0);
  private level = 0.3;
  private at = 0;
  /** Bumped on every start and stop, so late chunks are dropped. */
  private run = 0;
  private playing = false;
  private queuedUntil = 0;
  private idling = false;
  /** When the next chunk is due and when anything last moved, in seconds, while idling. */
  private due = 0;
  private stirred = 0;
  private before?: Readings;
  /** An Arduino may sit still for a while between one thing and the next. */
  private restless = false;
  /** What has been heard of the circuit as it is now, newest last. */
  private heard: { traces: Float32Array[]; probe: number }[] = [];
  /** Counts changes to the circuit. */
  private version = 0;
  /** The guitar for the chunk being rendered, for bypass. */
  private pending = { input: new Float32Array(0), version: 0, probe: -1 };

  constructor() {
    this.spectra.forEach((s) => (s.fftSize = 8192));
    const filter = (type: BiquadFilterType, frequency: number, gain = 0) => {
      const f = this.ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      f.gain.value = gain;
      return f;
    };
    // A circuit without an output capacitor would push DC at the speakers.
    const block = filter("highpass", 20);
    this.wet.connect(block);
    this.dry.connect(block);
    // shortcut: a rough guitar-speaker curve, not a real cabinet impulse response; swap in a ConvolverNode for one.
    const speaker = [filter("highpass", 80), filter("peaking", 2500, 4), filter("lowpass", 5000), filter("lowpass", 4500)];
    speaker.reduce<AudioNode>((from, to) => from.connect(to), block).connect(this.cab).connect(this.volume);
    block.connect(this.plain).connect(this.volume);
    // Some circuits put out several volts: hold them just under full scale to protect ears and speakers.
    const limiter = this.ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    this.volume.connect(limiter).connect(this.ctx.destination);
    this.worker.onmessage = ({ data }: MessageEvent<FromWorker>) => this.receive(data);
    this.setBypass(false);
    this.setCab(true);
  }

  private send(message: ToWorker) {
    this.worker.postMessage(message);
  }

  /** `restart`: a different pedal, rather than an edit to the one playing. */
  setCircuit(plan: RigPlan, restart: boolean) {
    this.version++;
    this.heard = [];
    this.send({ type: "circuit", plan, sampleRate: SAMPLE_RATE, restart });
    this.restless = plan.main.parts.some((p) => p.kind === "ARD");
    this.idle();
  }

  /** Runs the circuit with no guitar and no sound, as one with a battery would, until nothing in it moves. */
  private idle() {
    if (this.playing) return;
    this.stirred = performance.now() / 1000;
    this.before = undefined;
    if (this.idling) return;
    this.idling = true;
    this.due = this.stirred;
    this.run++;
    this.onIdle(true);
    this.request();
  }

  private idled(report: FromWorker) {
    const now = performance.now() / 1000;
    if (this.restless || stirs(report.readings, this.before)) this.stirred = now;
    this.before = report.readings;
    this.onTraces(report.traces);
    this.onReport(report);
    if (now - this.stirred > REST_S) {
      this.idling = false;
      return this.onIdle(false);
    }
    // One that can't keep up runs slow, rather than rushing to catch up.
    this.due = Math.max(now, this.due + CHUNK / SAMPLE_RATE);
    const { run } = this;
    setTimeout(() => run === this.run && this.request(), (this.due - now) * 1000);
  }

  /** `samples` peak at 1; `setLevel` decides how many volts that is. */
  setGuitar(samples: Float32Array) {
    this.guitar = samples;
    this.at = 0;
  }

  setLevel(volts: number) {
    this.level = volts;
  }

  setVolume(gain: number) {
    this.volume.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.01);
  }

  setBypass(on: boolean) {
    this.wet.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.005);
    this.dry.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.005);
  }

  setCab(on: boolean) {
    this.cab.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.005);
    this.plain.gain.setTargetAtTime(on ? 0 : 1, this.ctx.currentTime, 0.005);
  }

  async play() {
    if (this.playing || !this.guitar.length) return;
    this.playing = true;
    this.idling = false;
    this.onIdle(false);
    const run = ++this.run;
    await this.ctx.resume();
    if (run !== this.run) return;
    this.queuedUntil = 0;
    this.request();
  }

  stop() {
    this.silence();
    this.idle();
  }

  private silence() {
    this.playing = false;
    this.run++;
    this.sources.forEach((s) => s.stop());
    this.sources.clear();
  }

  dispose() {
    this.silence();
    this.worker.terminate();
    void this.ctx.close();
  }

  /** The last few seconds heard of the circuit as it is now, if any. */
  recent(): Heard | undefined {
    if (!this.heard.length) return undefined;
    const joined = (i: number, chunks = this.heard) => {
      const all = new Float32Array(chunks.length * CHUNK);
      chunks.forEach(({ traces }, k) => all.set(traces[i], k * CHUNK));
      return all;
    };
    const { probe } = this.heard[this.heard.length - 1];
    return { guitar: joined(0), output: joined(1), ...(probe >= 0 && this.heard.every((h) => h.probe === probe) && { probe: { net: probe, trace: joined(2) } }) };
  }

  private request() {
    const input = new Float32Array(CHUNK);
    if (this.idling) return this.send({ type: "render", id: this.run, input, probe: this.probe, idle: true });
    for (let i = 0; i < CHUNK; i++) {
      input[i] = this.guitar[this.at] * this.level;
      this.at = (this.at + 1) % this.guitar.length;
    }
    this.pending = { input, version: this.version, probe: this.probe };
    this.send({ type: "render", id: this.run, input, probe: this.probe, idle: false });
  }

  private receive(report: FromWorker) {
    if (report.id !== this.run) return;
    if (this.idling) return this.idled(report);
    const now = this.ctx.currentTime;
    // First chunk, or the circuit fell behind: start again a little ahead of now.
    if (this.queuedUntil < now) this.queuedUntil = now + 0.1;
    this.schedule(report.output, this.wet, this.spectra[1]);
    this.schedule(this.pending.input, this.dry, this.spectra[0]);
    const { version, probe } = this.pending;
    const run = this.run;
    setTimeout(() => {
      if (run !== this.run) return;
      if (version === this.version) this.heard = [...this.heard.slice(1 - KEPT), { traces: report.traces, probe }];
      this.onTraces(report.traces);
      this.onReport(report);
    }, (this.queuedUntil - now) * 1000);
    this.queuedUntil += CHUNK / SAMPLE_RATE;
    const wait = Math.max(0, this.queuedUntil - now - LOOKAHEAD_S);
    if (wait === 0) this.request();
    else setTimeout(() => run === this.run && this.request(), wait * 1000);
  }

  private schedule(samples: Float32Array, to: AudioNode, spectrum: AnalyserNode) {
    const buffer = this.ctx.createBuffer(1, samples.length, SAMPLE_RATE);
    buffer.getChannelData(0).set(samples);
    const s = this.ctx.createBufferSource();
    s.buffer = buffer;
    s.connect(to);
    s.connect(spectrum);
    s.start(this.queuedUntil);
    s.onended = () => {
      this.sources.delete(s);
      s.disconnect();
    };
    this.sources.add(s);
  }
}
