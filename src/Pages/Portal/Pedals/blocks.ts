// Ready-made stages to build a pedal from. Each brings its own bias voltage and coupling capacitors, so its input and
// output carry only signal and one can follow another. Columns count from the block's own left-hand edge.

import { COLUMNS, MOST, boardOf, buildNetlist, columnsOf, isFree, parseHole, plusRails, stripOf } from "./netlist";
import { Circuit, KINDS, Kind, Part, nextId } from "./parts";

export interface Block {
  name: string;
  about: string;
  /** Columns it takes up. */
  width: number;
  /** The strips its signal goes in and out by. One strip: it takes the battery's + there, and leaves the signal alone. */
  ends: [string, string] | [string];
  parts: Omit<Part, "id">[];
}

const part = (kind: Kind, spec: number | string | null, at: string, extra: Partial<Part> = {}): Omit<Part, "id"> => ({
  kind,
  ...(typeof spec === "number" ? { value: spec } : spec ? { model: spec } : {}),
  at: at.split(" "),
  ...extra,
});
const knob = (name: string, ohms: number, at: string, pos: number, model = "B (linear)") => part("POT", ohms, at, { name, model, pos });

/** A TL071 in columns 3 to 6, its supply, and half the supply on b1 for its bias. − is b4, + is b5 and the output is t5. */
const opamp = [
  part("U", "TL071", "f3 f4 f5 f6 e6 e5 e4 e3"),
  part("WIRE", null, "a4 t+4"),
  part("WIRE", null, "j6 b-6"),
  part("R", 10e3, "b+1 j1"),
  part("R", 10e3, "i1 b-2"),
  part("C", 10e-6, "h1 b-3"),
  part("C", 1e-6, "b5 b2"),
];
const follower = part("WIRE", null, "d5 g4");
/** Signal in on b2, and a gain knob between the output and the − input, whose far end is b8. */
const amplifier = (most: number, ohms: number, farads: number) => [
  ...opamp,
  part("C", 100e-9, "i2 i5"),
  part("R", 1e6, "g1 g5"),
  part("WIRE", null, "c5 c7"),
  knob("Gain", most, "a7 a8 a9", 0.5, "A (audio)"),
  part("WIRE", null, "e8 f8"),
  part("WIRE", null, "h4 h8"),
  part("R", ohms, "i4 i7"),
  part("C", farads, "j7 b-7"),
];

export const BLOCKS: Block[] = [
  {
    name: "Buffer, transistor",
    about: "Same volume, but strong enough to drive whatever follows. One transistor and the fewest parts.",
    width: 7,
    ends: ["t7", "t1"],
    parts: [
      part("Q", "2N5088", "e3 e4 e5"),
      part("WIRE", null, "a5 t+5"),
      part("R", 470e3, "a4 t+4"),
      part("R", 470e3, "b4 t-4"),
      part("R", 10e3, "a3 t-3"),
      part("C", 100e-9, "c7 c4"),
      part("C", 1e-6, "c3 c1"),
    ],
  },
  {
    name: "Buffer, op-amp",
    about: "The same job, closer to perfect. Put one before a filter, tone or volume block, or anything that sounds dull when joined up.",
    width: 6,
    ends: ["b2", "t2"],
    parts: [...opamp, follower, part("C", 100e-9, "i2 i5"), part("R", 1e6, "g1 g5")],
  },
  {
    name: "Clean boost",
    about: "Up to about 22 times louder. The Gain knob sets how much.",
    width: 9,
    ends: ["b2", "t2"],
    parts: amplifier(100e3, 4.7e3, 4.7e-6),
  },
  {
    name: "Overdrive",
    about: "A booster with two diodes round it that round off the peaks, as in a Tube Screamer. Swap the diodes to change its character.",
    width: 9,
    ends: ["b2", "t2"],
    parts: [...amplifier(500e3, 4.7e3, 47e-9), part("D", "1N4148", "b7 b8"), part("D", "1N4148", "d8 d7")],
  },
  {
    name: "Low-pass, Sallen-Key",
    about: "Takes off the fizz above about 2.3 kHz, 12 dB an octave. Smaller capacitors in the filter raise that. Put a buffer or op-amp block before it, or the guitar shifts it lower.",
    width: 9,
    ends: ["t9", "t2"],
    parts: [
      ...opamp,
      follower,
      part("C", 100e-9, "e9 f9"),
      part("R", 1e6, "g1 g9"),
      part("R", 10e3, "i9 i7"),
      part("R", 10e3, "h7 h5"),
      part("WIRE", null, "c5 c7"),
      part("C", 10e-9, "e7 f7"),
      part("C", 4.7e-9, "j5 b-5"),
    ],
  },
  {
    name: "High-pass, Sallen-Key",
    about: "Takes out the bass below about 230 Hz, 12 dB an octave. Before a distortion it keeps the low end tight. Bigger capacitors in the filter lower that. Best after a buffer or op-amp block.",
    width: 9,
    ends: ["b9", "t2"],
    parts: [
      ...opamp,
      follower,
      part("C", 10e-9, "i9 i7"),
      part("C", 10e-9, "h7 h5"),
      part("WIRE", null, "c5 c7"),
      part("R", 47e3, "e7 f7"),
      part("R", 100e3, "g1 g5"),
    ],
  },
  {
    name: "Tone knob",
    about: "Rolls off treble like the one on a guitar. Nothing in it amplifies, so it works best straight after a buffer or op-amp block.",
    width: 6,
    ends: ["t1", "t3"],
    parts: [part("R", 10e3, "b1 b3"), knob("Tone", 100e3, "a3 a4 a5", 0.5, "A (audio)"), part("C", 22e-9, "d4 d6"), part("WIRE", null, "a6 t-6")],
  },
  {
    name: "Volume knob",
    about: "Usually the last thing in a pedal.",
    width: 4,
    ends: ["t4", "t3"],
    parts: [knob("Volume", 100e3, "a2 a3 a4", 0.7, "A (audio)"), part("WIRE", null, "b2 t-1")],
  },
  {
    name: "Power filter",
    about: "Goes between the battery and everything else, wherever you choose above. Takes most of the hum out of a cheap power adapter, so it's for the pedal you build: the battery here is always clean.",
    width: 2,
    ends: ["t1"],
    parts: [part("R", 100, "a1 t+2"), part("C", 100e-6, "c1 t-2"), part("C", 100e-6, "t+4 t-6")],
  },
];

const along = (hole: string, by: number) => hole.replace(/\d+$/, (n) => `${Number(n) + by}`);

/**
 * Adds a block and wires it into the signal, just after the guitar or just before the output. Gives back the parts, new
 * ones last, or why it can't be done.
 */
export function addBlock(circuit: Circuit, block: Block, where: "start" | "end"): { parts: Part[]; added: string[] } | { problem: string } {
  const netlist = buildNetlist(circuit);
  const { strips, parts: joined } = netlist;
  const battery = circuit.parts.find((p) => p.kind === "BAT");
  const plus = plusRails(netlist);
  if (!battery || !plus.includes(strips["t+"]) || strips["t-"] !== 0) return { problem: "Blocks take their power from the top rails, so join the battery's + to the top + rail and its − to the top − rail first." };
  // The bottom + rail may carry the bias voltage (see arrange.ts). The top one will do instead.
  const own = strips["b+"] !== undefined && strips["b+"] !== strips["t+"];
  const pieces = own ? block.parts.map((p) => ({ ...p, at: p.at.map((h) => h.replace("b+", "t+")) })) : block.parts;
  const rails = Array.from(new Set(pieces.flatMap((p) => p.at.map(stripOf)))).filter((s) => s === "b+" || s === "b-");
  if (rails.some((r) => strips[r] !== undefined && strips[r] !== strips[`t${r[1]}`])) return { problem: "The bottom − rail needs to be ground, like the top one, for this block." };

  const power = block.ends.length === 1;
  if (power && (plus.length > 1 || stripOf(battery.at[0]) !== "t+")) return { problem: plus.length > 1 ? "The supply is already filtered, or there's more than one battery." : "Plug the battery's + straight into the top + rail first, so the filter can go between them." };

  const jack = (kind: Kind) => joined.find((p) => p.kind === kind);
  const [guitar, out] = [jack("IN"), jack("OUT")];
  /** Whether anything but the jack is on its connection yet. */
  const used = (p?: Part & { nets: number[] }) => !!p && joined.some((o) => o !== p && o.nets.includes(p.nets[0]));
  const from = Object.keys(strips);
  const near = power ? undefined : where === "start" && used(guitar) ? guitar : used(out) ? out : guitar;
  const middle = near ? parseHole(near.at[0])!.col : 0;
  const taken = Array.from(new Set([...pieces.flatMap((p) => p.at), ...block.ends.map((s) => (s[0] === "t" ? "a" : "f") + s.slice(1))])).filter((h) => !/[+-]/.test(h)).map(stripOf);
  // On the side the schematic will have it: before the first stage, or after the last.
  const far = (by: number) => Math.abs(by - middle) + (near && (near === guitar ? by > middle : by < middle) ? block.width * 2 : 0);
  const roomIn = (columns: number) =>
    Array.from({ length: columns - block.width + 1 }, (_, i) => i)
      .filter((by) => boardOf(by + 1) === boardOf(by + block.width) && taken.every((s) => !from.includes(along(s, by))))
      .sort((a, b) => far(a) - far(b));
  // Another board goes underneath when it has to.
  let spots: number[] = [];
  for (let columns = columnsOf(circuit.parts); !spots.length && columns <= MOST; columns += COLUMNS) spots = roomIn(columns);
  if (!spots.length) return { problem: `There's no room: this needs ${block.width} empty columns side by side. You could build it as a pedal of its own and chain the two in the row at the top.` };
  const by = spots[0];

  let parts = circuit.parts;
  const added: string[] = [];
  const free = (holes: string[]) => holes.find((h) => parseHole(h) && isFree({ ...circuit, parts }, [h]));
  const onRail = (hole: string) => {
    const { row, col } = parseHole(hole)!;
    const near = Array.from({ length: 2 * MOST }, (_, i) => col + (i % 2 ? -(i + 1) / 2 : i / 2));
    return free([...near.filter((c) => boardOf(c) === boardOf(col)), ...near].map((c) => `${row}${c}`))!;
  };
  const inStrip = (strip: string) => free((strip[0] === "t" ? "abcde" : "fghij").split("").map((row) => `${row}${strip.slice(1)}`));
  const add = (p: Omit<Part, "id">) => {
    const id = nextId(parts, p.kind);
    parts = [...parts, { ...p, id }];
    added.push(id);
  };
  const wire = (a?: string, b?: string) => a && b && add({ kind: "WIRE", at: [a, b] });
  const plug = (id: string, hole?: string) => {
    if (hole) parts = parts.map((p) => (p.id === id ? { ...p, at: [hole, ...p.at.slice(1)] } : p));
  };

  pieces.forEach((p) => add({ ...p, at: p.at.map((h) => (KINDS[p.kind].shape === "leads" && /[+-]/.test(h) ? onRail(along(h, by)) : along(h, by))) }));
  rails.filter((r) => strips[r] === undefined).forEach((r) => wire(onRail(`t${r[1]}${COLUMNS}`), onRail(`${r}${COLUMNS}`)));

  // The jack moves to the block, and a wire takes the hole it leaves.
  const [input, output] = block.ends.map((s) => along(s, by));
  if (power) plug(battery.id, inStrip(input));
  else if (near && near === guitar && used(guitar)) {
    if (where === "start") {
      const hole = guitar.at[0];
      plug(guitar.id, inStrip(input));
      wire(inStrip(output), hole);
    }
  } else if (near && near === out) {
    const hole = out.at[0];
    plug(out.id, inStrip(output));
    wire(hole, inStrip(input));
  } else {
    if (guitar) plug(guitar.id, inStrip(input));
    if (out) plug(out.id, inStrip(output));
  }
  return { parts, added };
}
