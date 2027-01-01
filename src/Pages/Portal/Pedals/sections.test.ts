import { BLOCKS, addBlock } from "./blocks";
import { Sim } from "./engine";
import { buildNetlist } from "./netlist";
import { Circuit } from "./parts";
import { BLANK, PRESETS } from "./presets";
import { hueOf, sectionsOf } from "./sections";

const split = (circuit: Circuit) => {
  const net = buildNetlist(circuit);
  return sectionsOf(net, new Sim(net, 48000).resting());
};
const preset = (name: string) => split(PRESETS.find((p) => p.name === name)!);
const names = (name: string) => preset(name).map((s) => s.name);

it.each(PRESETS.map((p) => [p.name, p] as const))("puts every part of the %s in a section, each with its own name", (_, circuit) => {
  const sections = split(circuit);
  const jacks = ["IN", "OUT", "SEND", "RET", "WIRE"];
  expect(circuit.parts.filter((p) => !jacks.includes(p.kind) && !sections.some((s) => s.parts.includes(p.id))).map((p) => p.id)).toEqual([]);
  expect(new Set(sections.map((s) => s.name)).size).toBe(sections.length);
  sections.forEach((s) => expect(s.about && s.parts.length).toBeTruthy());
});

it("gives neighbouring sections hues that are easy to tell apart, and never red or green", () => {
  const hues = Array.from({ length: 40 }, (_, i) => hueOf(i));
  expect(hues.filter((h) => h < 20 || (h > 95 && h < 175) || h > 335)).toEqual([]);
  expect(hues.slice(1).filter((h, i) => Math.abs(h - hues[i]) <= 40)).toEqual([]);
});

it("finds the stages of well-known pedals, in order", () => {
  expect(names("Big Muff")).toEqual(["Gain stage 1", "Sustain", "Clipping stage 1", "Clipping stage 2", "Tone", "Gain stage 2", "Volume", "Power"]);
  expect(names("Ibanez Tube Screamer TS-808")).toEqual(["Buffer 1", "Clipping stage (Drive)", "Gain stage (Tone)", "Level", "Buffer 2", "Bias voltage", "Power"]);
  expect(names("Boss CE-2")).toEqual(expect.arrayContaining(["Low-pass filter 1", "Low-pass filter 2", "Delay line", "Clock", "Oscillator (Rate)"]));
  ["MXR Phase 45", "MXR Phase 90", "EH Small Stone", "Uni-Vibe"].forEach((name) => expect(names(name)).toContain("Phase shifter"));
  expect(names("DOD 440 Envelope Filter")).toEqual(expect.arrayContaining(["Level detector", "Swept filter"]));
  expect(names("Parallel Mixer").join()).toMatch(/Mixer/);
  expect(names("Parallel Mixer").join()).not.toMatch(/Control/);
});

it("recognises the building blocks", () => {
  const added = (name: string) => {
    const result = addBlock(BLANK, BLOCKS.find((b) => b.name === name)!, "end");
    return "parts" in result ? split({ ...BLANK, parts: result.parts }).map((s) => s.name) : [];
  };
  expect(added("Buffer, transistor")).toContain("Buffer");
  expect(added("Buffer, op-amp")).toEqual(["Buffer", "Bias voltage", "Power"]);
  expect(added("Clean boost")).toContain("Gain stage");
  expect(added("Overdrive")).toContain("Clipping stage (Gain)");
  expect(added("Low-pass, Sallen-Key")).toContain("Low-pass filter");
  expect(added("High-pass, Sallen-Key")).toContain("High-pass filter");
});
