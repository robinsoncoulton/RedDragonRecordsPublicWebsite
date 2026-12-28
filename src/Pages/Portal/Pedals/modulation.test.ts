import { Sim } from "./engine";
import { buildNetlist } from "./netlist";
import { PRESETS } from "./presets";

const RATE = 48000;
const preset = (name: string) => buildNetlist(PRESETS.find((p) => p.name === name)!);
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** How loud a tone comes out over time, and how far its timing shifts, as [loudest ÷ quietest, degrees]. */
const sweep = (name: string, hz: number, seconds: number, from: number) => {
  const out = new Sim(preset(name), RATE).process(Float32Array.from({ length: RATE * seconds }, (_, i) => 0.05 * Math.sin((2 * Math.PI * hz * i) / RATE)));
  const block = RATE / 50;
  const levels: number[] = [];
  const turns: number[] = [];
  for (let at = from * RATE; at < out.length; at += block) {
    let [a, b] = [0, 0];
    for (let i = at; i < at + block; i++) {
      a += out[i] * Math.sin((2 * Math.PI * hz * i) / RATE);
      b += out[i] * Math.cos((2 * Math.PI * hz * i) / RATE);
    }
    levels.push(Math.hypot(a, b));
    const turn = (Math.atan2(b, a) * 180) / Math.PI;
    const last = turns[turns.length - 1] ?? turn;
    turns.push(turn - 360 * Math.round((turn - last) / 360));
  }
  return [Math.max(...levels) / Math.min(...levels), Math.max(...turns) - Math.min(...turns)];
};

it.each([
  ["Diode Tremolo", 900, 3, 2],
  ["Harmonic Tremolo", 300, 2, 0.2],
  ["MXR Phase 45", 900, 2, 0.2],
  ["MXR Phase 90", 300, 3, 0.2],
  ["EH Small Stone", 300, 4, 0.2],
  ["Uni-Vibe", 300, 3, 0.5],
  ["Boss CE-2", 900, 1.5, 0.2],
  ["MN3207 Chorus", 900, 1, 0.2],
  ["Boss BF-2", 900, 3, 0.2],
  ["DOD FX75 Flanger", 900, 2, 0.2],
  ["Dragonfish Modulated Delay", 900, 3, 1],
])("keeps the %s moving by itself", (name, hz, seconds, from) => {
  expect(sweep(name, hz, seconds, from)[0]).toBeGreaterThan(name === "Harmonic Tremolo" ? 1.1 : 1.4);
});

it("bends the pitch in the JFET Vibrato without changing how loud it is", () => {
  const [loudness, degrees] = sweep("JFET Vibrato", 900, 1.5, 0.3);
  expect(loudness).toBeLessThan(1.15);
  expect(degrees).toBeGreaterThan(40);
});

it.each(["OTA Ring Modulator", "JFET Ring Modulator"])("replaces the note with sums and differences in the %s", (name) => {
  const out = new Sim(preset(name), RATE).process(Float32Array.from({ length: RATE }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 220 * i) / RATE))).slice(RATE / 2);
  let [a, b] = [0, 0];
  out.forEach((v, i) => {
    a += v * Math.sin((2 * Math.PI * 220 * i) / RATE);
    b += v * Math.cos((2 * Math.PI * 220 * i) / RATE);
  });
  const note = (Math.hypot(a, b) * 2) / out.length / Math.SQRT2;
  expect(note / rms(out)).toBeLessThan(0.5);
});

it.each(["EH Doctor Q", "DOD 440 Envelope Filter"])("opens the %s's filter when you play harder", (name) => {
  /** How well a faint 330 Hz tone gets through under a 110 Hz note. */
  const through = (volts: number) => {
    const out = new Sim(preset(name), RATE).process(Float32Array.from({ length: RATE }, (_, i) => volts * Math.sin((2 * Math.PI * 110 * i) / RATE) + 0.003 * Math.sin((2 * Math.PI * 350 * i) / RATE)));
    let [a, b] = [0, 0];
    for (let i = RATE / 2; i < RATE; i++) {
      a += out[i] * Math.sin((2 * Math.PI * 350 * i) / RATE);
      b += out[i] * Math.cos((2 * Math.PI * 350 * i) / RATE);
    }
    return Math.hypot(a, b);
  };
  expect(Math.abs(Math.log2(through(0.5) / through(0.01)))).toBeGreaterThan(1);
});
