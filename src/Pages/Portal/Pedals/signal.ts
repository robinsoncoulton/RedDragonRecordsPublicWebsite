// Puts what's playing into words and numbers for the assistant: what the scope and the spectrum show, but cheaper to
// send than a picture and easier for it to read.

import type { Netlist } from "./netlist";
import type { Measured } from "./Readout";
import { formatValue } from "./parts";

/** The last few seconds as they were heard, in volts. */
export interface Heard {
  guitar: Float32Array;
  output: Float32Array;
  /** What the scope's probe is on, by net number, if it's on anything. */
  probe?: { net: number; trace: Float32Array };
}

const short = (v: number, digits = 2) => String(Number(v.toPrecision(digits)));
const dbv = (rms: number) => (20 * Math.log10(Math.max(1e-5, rms))).toFixed(0);
const mean = (x: Float32Array) => x.reduce((s, v) => s + v, 0) / x.length;
const rms = (x: Float32Array, around = mean(x)) => Math.sqrt(x.reduce((s, v) => s + (v - around) ** 2, 0) / x.length);

/** Power at each multiple of rate ÷ n, for n a power of two, scaled so that they add up to the mean square. */
function powers(samples: Float32Array): number[] {
  const n = samples.length;
  const dc = mean(samples);
  const re = Float64Array.from(samples, (v, i) => (v - dc) * (1 - Math.cos((2 * Math.PI * i) / n)));
  const im = new Float64Array(n);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let size = 2; size <= n; size *= 2) {
    for (let k = 0; k < size / 2; k++) {
      const [c, s] = [Math.cos((2 * Math.PI * k) / size), -Math.sin((2 * Math.PI * k) / size)];
      for (let a = k; a < n; a += size) {
        const b = a + size / 2;
        const [x, y] = [re[b] * c - im[b] * s, re[b] * s + im[b] * c];
        [re[b], im[b], re[a], im[a]] = [re[a] - x, im[a] - y, re[a] + x, im[a] + y];
      }
    }
  }
  // The window's own mean square is 1.5.
  return Array.from({ length: n / 2 }, (_, k) => (2 * (re[k] ** 2 + im[k] ** 2)) / (n * n * 1.5));
}

const OCTAVES = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
/** Seconds between the levels listed, and between the points of a wave. */
const [STEP, POINT] = [0.1, 0.00025];

/** `heard` is undefined, or too short, when nothing has played since the circuit last changed. */
export function describeSignal(heard: Heard | undefined, rate: number, { nets, parts }: Netlist, now: Measured): string[] {
  if (!heard || heard.output.length < rate / 2) return [];
  const { guitar, output, probe } = heard;
  const all: [string, Float32Array][] = [["Guitar", guitar], ["Output", output], ...(probe ? [[`Scope probe on n${probe.net}`, probe.trace] as [string, Float32Array]] : [])];
  const size = 2 ** Math.min(15, Math.floor(Math.log2(output.length)));
  const hz = rate / size;
  const step = Math.round(rate * STEP);
  const levels = (x: Float32Array) => Array.from({ length: Math.min(20, Math.floor(x.length / step)) }, (_, i) => x.subarray(x.length - (i + 1) * step, x.length - i * step)).reverse();
  // The wave where the output is loudest, starting as the guitar crosses its middle on the way up.
  const loudest = levels(output).reduce((best, part) => (rms(part) > rms(best) ? part : best));
  let from = (loudest.byteOffset - output.byteOffset) / 4;
  const middle = mean(guitar);
  for (let i = from + 1; i < from + step / 2; i++) if (guitar[i] >= middle && guitar[i - 1] < middle) { from = i; break; }
  const every = Math.round(rate * POINT);
  return [
    `Playing now (${(output.length / rate).toFixed(1)} s, as heard before the volume control and speaker):`,
    ...all.flatMap(([name, x]) => {
      const dc = mean(x);
      const [lo, hi] = x.reduce(([a, b], v) => [Math.min(a, v), Math.max(b, v)], [Infinity, -Infinity]);
      const spectrum = powers(x.slice(x.length - size));
      const strongest = spectrum.reduce((best, p, k) => (k * hz > 25 && p > spectrum[best] ? k : best), Math.ceil(25 / hz));
      const loud = x.subarray((loudest.byteOffset - output.byteOffset) / 4, (loudest.byteOffset - output.byteOffset) / 4 + step);
      const at = mean(loud);
      const peak = loud.reduce((most, v) => Math.max(most, Math.abs(v - at)), 0);
      return [
        `${name}: ${short(rms(x, dc), 3)}V rms, ${short(lo, 3)} to ${short(hi, 3)}V, sitting at ${short(Math.abs(dc) < 1e-3 ? 0 : dc, 3)}V, peak over rms at its loudest ${(20 * Math.log10(peak / Math.max(1e-9, rms(loud, at)))).toFixed(1)}dB, strongest at ${(strongest * hz).toFixed(0)}Hz`,
        `${name} level every 0.1s, dBV: ${levels(x).map((part) => dbv(rms(part))).join(" ")}`,
        `${name} by octave, dBV: ${OCTAVES.map((o) => `${o}Hz ${dbv(Math.sqrt(spectrum.reduce((s, p, k) => (k * hz >= o / Math.SQRT2 && k * hz < o * Math.SQRT2 ? s + p : s), 0)))}`).join(", ")}`,
        `${name} wave at the output's loudest, volts every 0.25ms: ${Array.from({ length: 40 }, (_, i) => x[from + i * every]).filter((v) => v !== undefined).map((v) => short(v)).join(" ")}`,
      ];
    }),
    ...(now.live
      ? [
          `Signal at each net over the last second, volts rms (low to high): ${now.nets.slice(0, nets).map((r, n) => (n && r.hi - r.lo > 1e-4 ? `n${n} ${short(r.rms)} (${short(r.lo)} to ${short(r.hi)})` : "")).filter(Boolean).join(", ")}`,
          `Average current through diodes: ${parts.filter((p) => p.kind === "D").map((p) => `${p.id} ${formatValue(now.currents[now.probes.findIndex((o) => o.partId === p.id)]?.dc ?? 0, "A")}`).join(", ") || "none"}`,
        ]
      : []),
  ];
}
