import { Readings, Sim } from "./engine";
import { drawSchematic, layoutOf, moved } from "./layout";
import { Netlist, buildNetlist, footprint, isFree, joints, parseHole, shifted } from "./netlist";
import { Circuit, KINDS, formatValue, parseValue, shoppingList, stockSteps, stockValue, toCsv } from "./parts";
import { EFFECTS, PRESETS } from "./presets";
import { Rig } from "./rig";
import { buildSteps } from "./steps";
import { Motion, heatOf, motionAt, shade, stirs } from "./heat";
import { measurePart, overLast } from "./Readout";

const RATE = 48000;
const preset = (name: string) => buildNetlist(PRESETS.find((p) => p.name === name)!);
const sine = (volts: number, seconds: number) =>
  Float32Array.from({ length: RATE * seconds }, (_, i) => volts * Math.sin((2 * Math.PI * 220 * i) / RATE));
const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
/** Parts on a part's pin, e.g. what joins Q1's base. */
const joined = (net: ReturnType<typeof preset>, id: string, pin: number) => {
  const n = net.parts.find((p) => p.id === id)!.nets[pin];
  return net.parts.filter((p) => p.nets.includes(n)).map((p) => p.id).sort();
};

describe.each(PRESETS)("$name", (circuit) => {
  const net = buildNetlist(circuit);

  it("fits the board with one lead per hole", () => {
    circuit.parts.forEach((p) => {
      expect(p.at).toHaveLength(KINDS[p.kind].pins.length);
      expect(p.at.every(parseHole)).toBe(true);
      expect(isFree(circuit, p.at, p.id)).toBe(true);
    });
  });

  it("draws every part once without symbols overlapping", () => {
    const { symbols, wires } = drawSchematic(net);
    expect(new Set(symbols.map((s) => s.part.id)).size).toBe(net.parts.length);
    symbols.forEach((a, i) => symbols.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) >= 4 || Math.abs(a.y - b.y) >= 3).toBe(true)));
    // Wires of different nets may cross but never run along the same line.
    const runs = wires.flatMap((w) => w.points.slice(1).map((p, i) => ({ net: w.net, a: w.points[i], b: p })));
    runs.forEach((r, i) =>
      runs.slice(i + 1).forEach((s) => {
        if (r.net === s.net) return;
        for (const axis of [0, 1] as const) {
          const other = 1 - axis;
          if (r.a[axis] !== r.b[axis] || s.a[axis] !== s.b[axis] || r.a[axis] !== s.a[axis]) continue;
          const [lo, hi] = [Math.max(Math.min(r.a[other], r.b[other]), Math.min(s.a[other], s.b[other])), Math.min(Math.max(r.a[other], r.b[other]), Math.max(s.a[other], s.b[other]))];
          expect(hi - lo).toBeLessThanOrEqual(0);
        }
      })
    );
  });

  it("puts the + lead of every electrolytic on the higher voltage", () => {
    const { nets } = new Sim(net, RATE).resting();
    net.parts.filter((p) => p.kind === "C" && p.value! >= 1e-6).forEach((p) => expect(nets[p.nets[0]].dc - nets[p.nets[1]].dc).toBeGreaterThan(-0.005));
  });

  it("can be built step by step: every part once, wires only between used strips, battery last", () => {
    const steps = buildSteps(circuit.parts, net);
    expect(steps.map((s) => s.part.id).sort()).toEqual(circuit.parts.map((p) => p.id).sort());
    expect(steps[steps.length - 1].part.kind).toBe("BAT");
    steps.forEach((s) => {
      expect(s.leads).toHaveLength(s.part.at.length);
      expect(`${s.title} ${s.note} ${s.leads.map((l) => l.name + l.hole).join()}`).not.toMatch(/undefined|NaN/);
    });
  });

  it("doesn't pop when it's switched on", () => {
    expect(Math.max(...Array.from(new Sim(net, RATE).process(new Float32Array(RATE / 5)), Math.abs))).toBeLessThan(0.1);
  });

  it("solves cleanly and passes the guitar", () => {
    const sim = new Sim(net, RATE);
    const out = sim.process(sine(0.2, 0.3));
    expect(rms(out)).toBeGreaterThan(0.01);
    expect(sim.misses / out.length).toBeLessThan(0.001);
  });
});

it("wires the Big Muff and Fuzz Face as published", () => {
  const muff = preset("Big Muff");
  expect(joined(muff, "Q2", 1)).toEqual(["C5", "C6", "Q2", "R7", "R8", "R9"]);
  expect(joined(muff, "Q2", 0)).toEqual(["C5", "C7", "D1", "D2", "Q2", "R10", "R9"]);
  expect(joined(muff, "VR2", 1)).toEqual(["C12", "VR2"]);
  const face = preset("Fuzz Face");
  expect(joined(face, "Q1", 0)).toEqual(["Q1", "Q2", "R1"]);
  expect(joined(face, "Q2", 2)).toEqual(["Q2", "R4", "VR1"]);
});

it("compresses in the fuzzes: ten times the input is nowhere near ten times the output", () => {
  for (const name of ["Big Muff", "Fuzz Face", "Mosrite Fuzz-Rite", "Univox Super-Fuzz", "MXR Distortion+", "ProCo RAT"]) {
    const loud = (volts: number) => rms(new Sim(preset(name), RATE).process(sine(volts, 0.3)).slice(RATE * 0.1));
    expect(loud(0.5) / loud(0.05)).toBeLessThan(2.5);
  }
});

it("wires the compressors as published", () => {
  const dyna = preset("MXR Dyna Comp");
  expect(joined(dyna, "U1", 4)).toEqual(["R17", "U1"]);
  expect(joined(dyna, "C9", 0)).toEqual(["C9", "Q3", "Q4", "Q5", "R16"]);
  const squeezer = preset("Orange Squeezer");
  expect(joined(squeezer, "Q1", 0)).toEqual(["C2", "C6", "Q1", "R2"]);
  expect(joined(squeezer, "C5", 0)).toEqual(["C5", "D1", "R8", "R9"]);
});

describe("the Echoflanger", () => {
  const set = (knobs: Record<string, number>) => {
    const net = preset("EHX Echoflanger");
    net.parts.forEach((p) => p.name && knobs[p.name] !== undefined && (p.pos = knobs[p.name]));
    return new Sim(net, RATE);
  };
  const still = { Blend: 0, Sweep: 0, Feedback: 0 };

  it("is wired as published", () => {
    const net = preset("EHX Echoflanger");
    expect(joined(net, "U2", 4)).toEqual(["C23", "R2", "U2"]);
    expect(joined(net, "U4", 1)).toEqual(["R14", "U4", "U6"]);
    expect(joined(net, "U10", 2)).toEqual(["C36", "C37", "D6", "Q1", "U10"]);
    expect(joined(net, "U7", 1)).toEqual(["C34", "R48", "U7", "U8"]);
  });

  it("gives back what the compressor half took: as loud for soft notes as hard ones", () => {
    const gain = (volts: number) => rms(set(still).process(sine(volts, 0.4)).slice(RATE * 0.2)) / volts;
    expect(gain(0.02) / gain(0.3)).toBeCloseTo(1, 1);
  });

  it("delays by a few thousandths of a second, or tens of them on Long delay", () => {
    /** When a click comes out, in ms. */
    const due = (knobs: Record<string, number>) => {
      const sim = set({ ...still, ...knobs });
      sim.process(new Float32Array(RATE / 10));
      const out = Array.from(sim.process(Float32Array.from({ length: RATE / 5 }, (_, i) => (i < 24 ? 0.3 : 0))), Math.abs);
      const most = Math.max(...out);
      return (out.findIndex((v) => v > most / 2) / RATE) * 1000;
    };
    const [short, middling, long] = [due({ Tune: 0 }), due({ Tune: 1 }), due({ Tune: 1, "Long delay": 1 })];
    expect(short).toBeLessThan(2.5);
    expect(middling).toBeGreaterThan(short + 2);
    expect(long).toBeGreaterThan(40);
    expect(long).toBeLessThan(75);
  });

  it("rings with Feedback up, and stays quiet with nothing playing", () => {
    const tail = (Feedback: number) => {
      const out = set({ ...still, Feedback, Tune: 1 }).process(Float32Array.from({ length: RATE / 10 }, (_, i) => (i < 96 ? 0.2 * Math.sin((i * Math.PI) / 24) : 0)));
      return Math.max(...Array.from(out.slice(RATE * 0.02), Math.abs));
    };
    expect(tail(1)).toBeGreaterThan(tail(0) * 20);
    expect(Math.max(...Array.from(set({ Feedback: 1 }).process(new Float32Array(RATE / 2)).slice(RATE / 4), Math.abs))).toBeLessThan(0.001);
  });
});

it("swells several times a second in the tremolo, and the Speed knob changes how often", () => {
  const swells = (pos: number) => {
    const net = preset("Tremolo");
    net.parts.find((p) => p.name === "Speed")!.pos = pos;
    const out = new Sim(net, RATE).process(sine(0.1, 2)).slice(RATE / 2);
    const window = RATE / 50;
    const envelope = Array.from({ length: Math.floor(out.length / window) }, (_, i) => rms(out.slice(i * window, (i + 1) * window)));
    const middle = (Math.max(...envelope) + Math.min(...envelope)) / 2;
    expect(Math.max(...envelope) / Math.min(...envelope)).toBeGreaterThan(2);
    return envelope.filter((v, i) => i > 0 && v >= middle && envelope[i - 1] < middle).length / 1.5;
  };
  const slow = swells(0.3);
  expect(slow).toBeGreaterThan(1);
  expect(swells(1)).toBeGreaterThan(slow * 1.8);
});

it("lists every example under one effect", () => {
  expect(EFFECTS.flatMap(([, names]) => names).sort()).toEqual(PRESETS.map((p) => p.name).sort());
});

it("keeps placed and dragged parts on the board", () => {
  expect(footprint("Q", "c62")).toBeNull();
  expect(footprint("Q", "c61")).toEqual(["c61", "c62", "c63"]);
  expect(footprint("U", "a10")).toEqual(["f10", "f11", "f12", "f13", "e13", "e12", "e11", "e10"]);
  expect(shifted(["a5", "t+5"], "a5", "b7")).toEqual(["b7", "t+7"]);
  expect(shifted(["i5", "j5"], "i5", "j5")).toBeNull();
});

it("wires a perfboard only between the holes in use", () => {
  expect(joints([{ at: ["c5", "t+9"] }, { at: ["a5", "t+2"] }, { at: ["f5", "e5"] }])).toEqual([{ strip: "t5", ends: ["a5", "e5"] }, { strip: "t+", ends: ["t+2", "t+9"] }, { strip: "b5", ends: ["f5", "f5"] }]);
  // Each board has its own length of rail.
  expect(joints([{ at: ["t+2", "t+70"] }, { at: ["t+9", "t+66"] }]).map((j) => j.ends)).toEqual([["t+2", "t+9"], ["t+66", "t+70"]]);
});

it("reads and writes component values", () => {
  expect(["4.7k", "4k7", "1M", "330"].map(parseValue)).toEqual([4700, 4700, 1e6, 330]);
  expect(parseValue("100n")! * 1e9).toBeCloseTo(100);
  expect(parseValue("2.2 uF")! * 1e6).toBeCloseTo(2.2);
  expect(["", "0", "-5", "abc", "4.7k7"].map(parseValue)).toEqual([null, null, null, null, null]);
  expect([4700, 1e-7, 1e6, 470e-12, 999.99].map((v) => formatValue(v))).toEqual(["4.7k", "100n", "1M", "470p", "1k"]);
  // Whatever we show can be typed back.
  expect(parseValue(formatValue(2.2e-6))! * 1e6).toBeCloseTo(2.2);
});

it("measures a transistor the way a multimeter would", () => {
  const net = preset("Big Muff");
  const sim = new Sim(net, RATE);
  const rows = Object.fromEntries(measurePart(net.parts.find((p) => p.id === "Q1")!, { ...sim.resting(), probes: sim.probes, drops: sim.drops, live: false }));
  expect(rows["Base–emitter"]).toMatch(/^6\d\d mV$/);
  expect(rows["Current, collector"]).toMatch(/^4\d\d µA$/);
});

it("shows lower and upper bounds while playing, held over several reports", () => {
  const net = preset("Fuzz Face");
  const sim = new Sim(net, RATE);
  const resting = sim.resting();
  const reports = [0.1, 0.02].map((volts) => {
    sim.process(sine(volts, 0.1));
    return sim.read();
  });
  const held = overLast(reports);
  expect(held.nets[0]).toMatchObject({ lo: 0, hi: 0 });
  held.nets.forEach((r, i) => {
    expect(r.lo).toBe(Math.min(reports[0].nets[i].lo, reports[1].nets[i].lo));
    expect(r.dc).toBe(reports[1].nets[i].dc);
  });
  const rows = (m: typeof held) => measurePart(net.parts.find((p) => p.id === "R2")!, { ...resting, ...m, probes: sim.probes, drops: sim.drops, live: true });
  expect(rows(held).filter(([label]) => label === "Low to high")).toHaveLength(2);
  expect(rows(resting).filter(([label]) => label === "Low to high")).toHaveLength(0);
});

it("moves the heatmap with the wave, stage by stage, and only where something moves", () => {
  const net = preset("Fuzz Face");
  const sim = new Sim(net, RATE);
  const rest = sim.resting();
  sim.process(sine(0.05, 0.2));
  sim.read();
  sim.process(sine(0.05, 0.05));
  const report = sim.read();
  const film = report.film!;
  expect(film.seconds).toBeCloseTo(0.05, 2);
  const moments = Array.from({ length: 81 }, (_, i) => motionAt(film, 0.1 + i / 100, [report]));
  const at = (part: string, pin: number) => net.parts.find((p) => p.id === part)!.nets[pin];
  const level = (motion: Motion, n: number) => heatOf("Volts", { ...rest, ...report, probes: sim.probes, drops: sim.drops, live: true, motion }, 9)!.nets![n];
  const seen = (n: number) => moments.map((m) => level(m, n));
  const travel = (n: number) => Math.max(...seen(n)) - Math.min(...seen(n));
  expect(travel(0)).toBe(0);
  expect(travel(net.parts.find((p) => p.kind === "BAT")!.nets[0])).toBeLessThan(0.05);
  expect(travel(at("Q1", 0))).toBeGreaterThan(0.1);
  // No flashes: each of these is a tenth of a second.
  const steps = seen(at("IN1", 0)).slice(1).map((v, i) => Math.abs(v - seen(at("IN1", 0))[i]));
  expect(Math.max(...steps)).toBeLessThan(0.25);
  // 220 Hz for 40 ms.
  const guitar = at("IN1", 0);
  const wave = moments.map((m) => m.nets[guitar]);
  expect(wave.filter((v, i) => i && v > 0 && wave[i - 1] <= 0).length).toBe(8);
  // Nothing jumps from one film to the next.
  expect(motionAt(film, 0, [report]).nets.concat(motionAt(film, 1, [report]).nets).every((v) => Math.abs(v) === 0)).toBe(true);
  // A slow sweep shows as it happens.
  const slow = { ...report, nets: report.nets.map((r) => ({ ...r, rms: 0 })) };
  const higher = { ...slow, nets: slow.nets.map((r, n) => (n ? { ...r, dc: r.dc + 1 } : r)) };
  expect(motionAt(film, 0, [slow, higher]).drift.slice(1).every((v) => Math.abs(v - 0.5) < 1e-9)).toBe(true);
});

it("lights up the heatmap between ground and the supply", () => {
  const net = preset("Fuzz Face");
  const sim = new Sim(net, RATE);
  const measured = { ...sim.resting(), probes: sim.probes, drops: sim.drops, live: false };
  const supply = net.parts.find((p) => p.kind === "BAT")!.nets[0];
  const volts = heatOf("Volts", measured, 9)!;
  expect(volts.nets![0]).toBe(0);
  expect(volts.nets![supply]).toBeCloseTo(1, 2);
  expect(heatOf("Signal", measured, 9)!.nets!.every((x) => x === 0)).toBe(true);
  const { parts } = heatOf("Current", measured, 9)!;
  expect(parts!.C1).toBe(0);
  expect(parts!.BAT1).toBeGreaterThan(0.5);
  expect(heatOf("Off", measured, 9)).toBeNull();
});

it("lists every part once, with equal ones together, as a spreadsheet", () => {
  const circuit = PRESETS.find((p) => p.name === "Big Muff")!;
  const lines = shoppingList(circuit);
  expect(lines.reduce((sum, l) => sum + l.quantity, 0)).toBe(circuit.parts.length);
  expect(lines.find((l) => l.part === "Resistor" && l.value === "470 kΩ")).toMatchObject({ quantity: 4, part: "Resistor", value: "470 kΩ", used: "R3, R9, R14, R19" });
  expect(lines.find((l) => l.used.includes("Sustain"))).toMatchObject({ quantity: 2, value: "100 kΩ, B (linear)", used: "VR1 (Sustain), VR2 (Tone)" });
  expect(toCsv([{ quantity: 1, part: "Potentiometer", value: "1 kΩ", used: 'VR1 (The "big", one)', parts: [] }]).split("\r\n")[1]).toBe('"1","Potentiometer","1 kΩ","VR1 (The ""big"", one)"');
});

it("explains how each part goes in", () => {
  const circuit = PRESETS.find((p) => p.name === "Big Muff")!;
  const step = (id: string) => buildSteps(circuit.parts, buildNetlist(circuit)).find((s) => s.part.id === id)!;
  expect(step("R3")).toMatchObject({ title: "Add resistor R3, 470 kΩ", note: "Colour bands: yellow, violet, yellow, gold. It works either way round." });
  expect(step("C1").title).toBe("Add capacitor C1, 100 nF");
  expect(step("VR1")).toMatchObject({ title: "Add potentiometer VR1 (Sustain), 100 kΩ, B (linear)" });
  // The leg names follow the holes even when a transistor sits the other way round.
  const q = circuit.parts.find((p) => p.id === "Q1")!;
  const turned: Circuit = { ...circuit, parts: circuit.parts.map((p) => (p === q ? { ...p, at: [...p.at].reverse() } : p)) };
  const legs = (c: Circuit) => buildSteps(c.parts, buildNetlist(c)).find((s) => s.part.id === "Q1")!;
  expect(legs(circuit).leads.map((l) => l.name)).toEqual(["Emitter", "Base", "Collector"]);
  expect(legs(circuit).note.includes("away")).not.toBe(legs(turned).note.includes("away"));
});

it("colours volts red below ground, white at it and blue at the supply", () => {
  const minus: Circuit = {
    name: "",
    parts: [
      { id: "BAT1", kind: "BAT", value: 9, at: ["t+1", "t-1"] },
      { id: "BAT2", kind: "BAT", value: 9, at: ["t-2", "b-2"] },
      { id: "R1", kind: "R", value: 1e4, at: ["t+5", "a5"] },
      { id: "R2", kind: "R", value: 1e4, at: ["b5", "t-5"] },
    ],
  };
  const net = buildNetlist(minus);
  const sim = new Sim(net, RATE);
  const { nets } = heatOf("Volts", { ...sim.resting(), probes: sim.probes, drops: sim.drops, live: false }, 9)!;
  const at = (strip: string) => nets![net.strips[strip]];
  expect([at("t+"), at("t-"), at("b-"), at("t5")].map((x) => Math.round(x * 100) / 100)).toEqual([1, 0, -1, 0.5]);
  expect([-1, -0.5, 0, 0.5, 1].map(shade)).toEqual(["rgb(224, 32, 32)", "rgb(255, 210, 31)", "rgb(255, 255, 255)", "rgb(38, 180, 70)", "rgb(31, 79, 255)"]);
});

it("steps through the values shops stock", () => {
  expect([0, 1, 2, 12, -1, -24].map((n) => stockValue(10e-9, n))).toEqual([10e-9, 12e-9, 15e-9, 100e-9, 8.2e-9, 100e-12]);
  // An odd vintage value stays itself in the middle, with stock values either side.
  expect([-1, 0, 1].map((n) => stockValue(350e3, n))).toEqual([330e3, 350e3, 390e3]);
  for (let n = -24; n <= 24; n++) [4700, 350e3, 2.3e6, 47e-6, 10e-12].forEach((v) => expect(stockSteps(v, stockValue(v, n))).toBe(n));
});

it("gives the RAT its huge gain, its Filter range and its slow chip", () => {
  /** Gain at `hz` from the guitar to a part's pin, for a signal too small to clip. */
  const gain = (hz: number, knobs: Record<string, number>, comp = 30e-12) => {
    const net = preset("ProCo RAT");
    net.parts.forEach((p) => {
      if (p.name && knobs[p.name] !== undefined) p.pos = knobs[p.name];
      if (p.id === "C4") p.value = comp;
    });
    const sim = new Sim(net, RATE);
    const tone = (from: number, seconds: number) => Float32Array.from({ length: RATE * seconds }, (_, i) => 1e-5 * Math.sin((2 * Math.PI * hz * (i / RATE + from))));
    sim.process(tone(0, 0.5));
    return rms(sim.process(tone(0.5, 0.2))) / (1e-5 / Math.SQRT2);
  };
  const open = { Volume: 1, Filter: 0, Distortion: 0 };
  // Clean at one end, and hundreds of times louder at the other, where the LM308 runs out of speed.
  expect(gain(1000, open)).toBeGreaterThan(0.5);
  expect(gain(1000, open)).toBeLessThan(2);
  const full = { ...open, Distortion: 1 };
  expect(gain(1000, full)).toBeGreaterThan(200);
  expect(gain(1000, full, 300e-12)).toBeLessThan(gain(1000, full) / 4);
  // The Filter's corner falls to about 475 Hz, which takes 4 kHz down by about 18 dB.
  const dark = gain(4000, { ...open, Filter: 1 }) / gain(4000, open);
  expect(20 * Math.log10(dark)).toBeLessThan(-15);
  expect(20 * Math.log10(dark)).toBeGreaterThan(-21);
});

it("draws each send and return loop as its own row, below the dry signal", () => {
  const net = preset("Parallel Mixer");
  const { symbols, wires } = drawSchematic(net);
  const at = (id: string, unit = "") => symbols.find((s) => s.part.id === id && s.unit === unit)!;
  [["SEND1", "RET1", "U2A"], ["SEND2", "RET2", "U2B"]].forEach((row) => {
    const [send, back, amp] = row.map((id) => at(id.replace(/^(U2).$/, "$1"), id.startsWith("U") ? id[2] : ""));
    expect([back.y, amp.y]).toEqual([send.y, send.y]);
    expect(send.x < back.x && back.x < amp.x && amp.x < at("U1", "B").x).toBe(true);
  });
  expect(at("IN1").y).toBeLessThan(at("SEND1").y);
  expect(at("SEND1").y).toBeLessThan(at("SEND2").y);
  // The bias voltage is a symbol, not a wire to everything that uses it.
  const bias = net.parts.find((p) => p.id === "C2")!.nets[0];
  const long = wires.filter((w) => w.net === bias && w.part && !["R3", "R4", "C2"].includes(w.part)).map((w) => Math.abs(w.points[0][0] - w.points[1][0]));
  expect(Math.max(...long)).toBeLessThan(1);
});

describe("arranging the schematic by hand", () => {
  const net = preset("Ibanez Tube Screamer TS-808");
  const drawing = drawSchematic(net);
  const layout = layoutOf(net, drawing);
  const spot = (d: typeof drawing, id: string, unit = "") => d.symbols.filter((s) => s.part.id === id && s.unit === unit).map((s) => [s.x, s.y])[0];

  const spotOf = (d: typeof drawing, { lead, pin }: { lead: string; pin: number }) => {
    const [x, y] = d.wires.find((w) => w.lead?.lead === lead && w.lead.pin === pin)!.points[0];
    const s = d.symbols.filter((o) => o.part.id === lead).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    return [s.x, s.y];
  };

  it.each(PRESETS.map((p) => p.name))("redraws %s the same until something moves", (name) => {
    const n = preset(name);
    const auto = drawSchematic(n);
    const again = drawSchematic(n, layoutOf(n, auto));
    const sorted = (d: typeof auto) => d.wires.map((w) => JSON.stringify(w)).sort();
    expect(sorted(again)).toEqual(sorted(auto));
    expect(again.clashes).toEqual([]);
  });

  it.each(PRESETS.map((p) => p.name))("keeps the wires of %s on the grid", (name) => {
    const { symbols, wires, power } = drawSchematic(preset(name));
    const ends = power.map((p) => p.at.join());
    // Chips have more wires than squares beside them.
    const crowded = symbols.filter((s) => s.shape === "chip").map((s) => s.part.id);
    const corners = wires.filter((w) => !ends.includes(w.points[w.points.length - 1].join())).flatMap((w) => w.points.map(([x, y]) => [crowded.includes(w.part!) ? 0 : x, y]));
    expect(corners.filter((at) => !at.every(Number.isInteger))).toEqual([]);
  });

  it("moves only what's dragged, on the grid, and keeps its wires joined", () => {
    const next = drawSchematic(net, moved(layout, net, { part: "U1", unit: "B" }, 2.4, -3));
    const [x, y] = spot(drawing, "U1", "B");
    expect(spot(next, "U1", "B")).toEqual([x + 2, y - 3]);
    expect(spot(next, "U1", "A")).toEqual(spot(drawing, "U1", "A"));
    const line = net.parts.find((p) => p.id === "R9")!.nets[0];
    const slid = drawSchematic(net, moved(layout, net, { net: line }, 3, 9));
    expect(slid.trunks[line]).toBe(drawing.trunks[line] + 3);
    slid.wires.filter((w) => w.net === line && w.part).forEach((w) => expect(w.points[w.points.length - 1][0]).toBe(slid.trunks[line]));
  });

  it("moves the stretch of a wire that runs across, which then goes with its part", () => {
    const lead = (d: typeof drawing, id: string, pin: number) => d.wires.find((w) => w.lead?.lead === id && w.lead.pin === pin)!;
    const pins = drawing.wires.flatMap((w) => w.lead ?? []);
    pins.forEach((from) => [-3, 3].forEach((dy) => {
      const next = drawSchematic(net, moved(layout, net, from, 5, dy));
      const [was, is] = [lead(drawing, from.lead, from.pin), lead(next, from.lead, from.pin)];
      expect(is.points[0]).toEqual(was.points[0]);
      const end = is.points[is.points.length - 1];
      expect(end[0]).toBe(drawing.trunks[is.net]);
      // None can go back through its own part: one that would is put where it goes by itself.
      expect([from.row + dy, from.row, is.points[0][1] - spotOf(next, from)[1]]).toContain(is.lead!.row);
      expect(next.symbols).toEqual(drawing.symbols);
      expect(drawSchematic(net, layoutOf(net, next))).toEqual(next);
    }));
    const from = lead(drawing, "R9", 0);
    const up = moved(layout, net, from.lead!, 0, -3);
    const along = drawSchematic(net, moved(up, net, { part: "R9" }, 0, 2));
    expect(lead(along, "R9", 0).points.slice(-1)[0][1]).toBe(from.points.slice(-1)[0][1] - 1);
    // Put back level with its pin, it's as it was.
    expect(drawSchematic(net, moved(up, net, lead(drawSchematic(net, up), "R9", 0).lead!, 0, 3)).wires).toEqual(drawing.wires);
  });

  it("points out wires that lie on top of each other", () => {
    const [a, b] = net.parts.find((p) => p.id === "D1")!.nets;
    expect(drawSchematic(net, moved(layout, net, { net: a }, drawing.trunks[b] - drawing.trunks[a], 0)).clashes.length).toBeGreaterThan(0);
  });

  it("finds room for a part added later, and drops the placing with the part", () => {
    const parts = net.parts.map((p) => ({ ...p, drawn: layout[p.id]! }));
    const more = { ...net, nets: net.nets + 1, parts: [...parts, { id: "R99", kind: "R" as const, value: 1e3, at: [], nets: [parts[2].nets[0], net.nets] }] };
    const next = drawSchematic(more);
    const [x, y] = spot(next, "R99");
    next.symbols.filter((s) => s.part.id !== "R99").forEach((s) => expect(Math.abs(s.x - x) >= 4 || Math.abs(s.y - y) >= 3).toBe(true));
    expect(spot(next, "R9")).toEqual(spot(drawing, "R9"));
    expect(drawSchematic({ ...net, parts: parts.filter((p) => p.id !== "R9") }).symbols).toHaveLength(drawing.symbols.length - 1);
  });
});

it("keeps running without a guitar only when something moves by itself", () => {
  const restless = (net: Netlist) => {
    const rig = new Rig({ before: [], main: net, loops: {}, after: [] }, RATE, undefined, 1);
    let [before, last] = [undefined as Readings | undefined, false];
    // Three seconds for an oscillator to start, then whether it's still going.
    for (let i = 0; i < 70; i++) {
      rig.process(new Float32Array(2048));
      const now = rig.read();
      last = stirs(now, before) || (i > 60 && last);
      before = now;
    }
    return last;
  };
  expect(restless(preset("Tremolo"))).toBe(true);
  expect(restless(preset("Fuzz Face"))).toBe(false);
  expect(restless(preset("ProCo RAT"))).toBe(false);
});
