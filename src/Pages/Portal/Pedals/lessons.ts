// The Learn section: quick questions and small builds, from a volume knob to a whole drive pedal. modulation.ts carries on from there.
// lessons.test.ts puts every answer through the simulator, right and wrong, so a claim here that isn't true fails there.

import { Lesson, Level, part, sum, wire } from "./lesson";
import { PLAYED } from "./mark";
import { AMPS, BUILDS, CLIPPERS, DRIVES, ONES, VOLUMES } from "./builds";
import { MODULATION } from "./modulation";
import type { Part } from "./parts";

const GUITAR = part("IN1", "IN", 7e3, "a5 t-5");
const AMP = part("OUT1", "OUT", 1e6, "a20 t-20");
const JACKS = [GUITAR, AMP];
const BATTERY = part("BAT1", "BAT", 9, "t+1 t-1");
const SILICON = "1N4148";
const GERMANIUM = "1N34A (germanium)";

/** An op-amp amplifier: in on column 7 (bottom half), out on column 14. R4 and R5 set the gain. */
const STAGE = [
  BATTERY,
  wire("W1", "t+2 b+2"),
  wire("W2", "t-2 b-2"),
  part("IN1", "IN", 7e3, "j7 b-5"),
  part("U1", "U", "TL071", "f8 f9 f10 f11 e11 e10 e9 e8"),
  wire("W3", "a9 t+9"),
  wire("W4", "j11 b-11"),
  part("R1", "R", 10e3, "b+6 j6"),
  part("R2", "R", 10e3, "i6 b-7"),
  part("C1", "C", 10e-6, "h6 b-8"),
  part("C2", "C", 100e-9, "i7 i10"),
  part("R3", "R", 1e6, "g6 g10"),
  part("R4", "R", 47e3, "c10 g9"),
  part("R5", "R", 10e3, "i9 i13"),
  part("C3", "C", 1e-6, "j13 b-13"),
  part("C4", "C", 1e-6, "b10 b14"),
];
const without = (parts: Part[], ...ids: string[]) => parts.filter((p) => !ids.includes(p.id));
const END = part("OUT1", "OUT", 1e6, "a25 t-25");
const LINK = wire("W5", "e19 e25");
const [CLIP_R, CLIP_UP, CLIP_DOWN] = [part("R6", "R", 2.2e3, "c14 c19"), part("D1", "D", SILICON, "b19 t-18"), part("D2", "D", SILICON, "t-21 d19")];
const CLIPPER = [...STAGE, CLIP_R, CLIP_UP, CLIP_DOWN, LINK, END];

/** The clipping diodes in the feedback loop, as in a Tube Screamer. */
const SOFT = [
  ...STAGE.map((p) => (p.id === "R4" ? { ...p, value: 220e3 } : p)),
  part("D1", "D", SILICON, "d10 h9"),
  part("D2", "D", SILICON, "j9 a10"),
  wire("W5", "e14 e25"),
  END,
];

/** One transistor, amplifying about ten times. */
const BOOSTER = [
  BATTERY,
  GUITAR,
  part("C1", "C", 100e-9, "c5 c9"),
  part("Q1", "Q", "2N5088", "e8 e9 e10"),
  part("R1", "R", 680e3, "b9 t+9"),
  part("R2", "R", 100e3, "a9 t-9"),
  part("R3", "R", 10e3, "a10 t+10"),
  part("R4", "R", 1e3, "a8 t-8"),
  part("C2", "C", 1e-6, "c10 c16"),
  part("OUT1", "OUT", 1e6, "a16 t-16"),
];

export const LEVELS: Level[] = [
  {
    name: "1. Volume and tone",
    lessons: [
      {
        id: "pad",
        title: "Turn it down",
        task: "This signal is too hot for the next pedal. What goes in the empty spot, from column 12 to ground (the − rail), to roughly halve its voltage at every frequency?",
        parts: [...JACKS, part("R1", "R", 10e3, "c5 c12"), wire("W1", "e12 e20")],
        goals: [
          { text: "About half the voltage at 1 kHz: −5 to −8 dB", of: { gain: 1000 }, min: -8, max: -5 },
          { text: "Treble (5 kHz) and bass (100 Hz) cut equally", of: { versus: [5000, 100] }, min: -1, max: 1 },
        ],
        options: [
          { text: "A 1 MΩ resistor", put: [part("R2", "R", 1e6, "a12 t-12")], because: "Next to 17 kΩ on the way in, 1 MΩ to ground takes almost nothing away. You lose a tenth of a dB." },
          { text: "A 10 nF capacitor", put: [part("C1", "C", 10e-9, "a12 t-12")], because: "That does turn it down, but only the treble. Bass can't get through a small capacitor, so it stays at full volume." },
          { text: "A 15 kΩ resistor", put: [part("R2", "R", 15e3, "a12 t-12")], right: true, because: "The signal sees 17 kΩ on the way in (R1 plus the pickup's own 7 kΩ) and 15 kΩ to ground, so a bit under half of the voltage is left at the join." },
          { text: "A wire", put: [wire("W2", "a12 t-12")], because: "That joins the signal straight to ground. Silence: it's what a tuner pedal does when it mutes." },
        ],
        sums: [
          sum("divider", { top: 17e3, bottom: 100e3 }, "Top is R1 (10 kΩ) plus the pickup's own 7 kΩ. Try each resistor as the bottom.", { top: "IN1 R1", bottom: "R2" }),
          sum("reactance", { f: 100, C: 10e-9 }, "For the capacitor: what bass meets. Change f to 5k to see what treble meets.", { C: "C1" }),
        ],
        why: "Two resistors make a voltage divider: out = in × R2 ÷ (R1 + R2). Halving the voltage is −6 dB. Always count what's hidden at the ends: the pickup's own resistance is part of R1, and the next pedal's input sits beside R2.",
        hear: "Click R2 and slide its value. Volume follows the ratio of the two resistors, not their size.",
      },
      {
        id: "volume",
        title: "Build a volume knob",
        task: "Build a volume control between the guitar and the output. Turned right up it should lose almost nothing; turned right down it should be silent.",
        parts: JACKS,
        goals: [
          { text: "Knob up: no more than 2 dB lost", of: { gain: 1000 }, knobs: 1, min: -2 },
          { text: "Knob down: silent (below −50 dB)", of: { gain: 1000 }, knobs: 0, max: -50 },
        ],
        hints: [
          "A pot is the voltage divider from the last lesson with a sliding join. The wiper (middle leg) is the join.",
          "The whole track goes between the signal and ground. The output comes from the wiper.",
          "Fully clockwise puts the wiper on lug 3, so lug 3 goes to the guitar and lug 1 to ground.",
        ],
        answer: [part("VR1", "POT", 250e3, "a10 a11 a12", { name: "Volume", model: "A (audio)", pos: 0.8 }), wire("W1", "e5 e12"), wire("W2", "e11 e20"), wire("W3", "b10 t-10")],
        sums: [
          sum("divider", { top: 7e3, bottom: 250e3 }, "Knob right up: the pickup's 7 kΩ is the top and the whole pot is the bottom. Try a 10 kΩ pot. Right down, the bottom is a plain joint to ground, so nothing is left.", { top: "IN1", bottom: "VR1" }),
        ],
        why: "Swap lugs 1 and 3 and it works backwards. Too small a pot (say 10 kΩ) loads the pickup's 7 kΩ and is quieter even when full up. An audio taper feels even because your ear hears ratios, not volts.",
        hear: "Change the pot between A (audio) and B (linear) and sweep it. Linear does almost everything in the first quarter turn.",
      },
      {
        id: "mud",
        title: "Clear the mud",
        task: "A dark neck pickup sounds muddy. There's a gap in the signal path between columns 5 and 12. What should bridge it to thin out the low end but leave the bite?",
        parts: [...JACKS, part("R1", "R", 100e3, "a12 t-12"), wire("W1", "e12 e20")],
        goals: [
          { text: "80 Hz at least 8 dB below 2 kHz", of: { versus: [80, 2000] }, max: -8 },
          { text: "2 kHz no more than 3 dB down", of: { gain: 2000 }, min: -3 },
        ],
        options: [
          { text: "A 100 kΩ resistor", put: [part("R2", "R", 100e3, "c5 c12")], because: "That makes a divider with R1: everything is quieter, and just as muddy." },
          { text: "A 4.7 nF capacitor", put: [part("C1", "C", 4.7e-9, "c5 c12")], right: true, because: "A small capacitor resists low notes and lets high ones through. With 100 kΩ after it, it starts cutting below about 350 Hz." },
          { text: "A 1 µF capacitor", put: [part("C1", "C", 1e-6, "c5 c12")], because: "Right part, wrong size. 1 µF only starts cutting below 2 Hz, far under the lowest string (82 Hz)." },
          { text: "A wire", put: [wire("W2", "c5 c12")], because: "That passes everything, mud included." },
        ],
        sums: [
          sum("cutoff", { R: 100e3, C: 100e-9 }, "R is R1. Try each capacitor: the low E string is 82 Hz.", { R: "R1", C: "C1" }),
        ],
        why: "A capacitor's opposition to signal is 1 ÷ (2π × f × C): halve the frequency and it doubles. In series it's a bass cut (a high-pass filter); to ground it's a treble cut.",
        hear: "Play low strings, then slide C1 from 1 nF to 100 nF. Watch the bass end of the graph under Monitor, Frequency response.",
      },
      {
        id: "tight",
        title: "Tighten the lows",
        task: "Drive pedals trim bass before they distort, or low notes turn to mush. Build a bass cut from the guitar to the output with these two parts. Which one goes in the signal's way?",
        parts: JACKS,
        goals: [
          { text: "100 Hz at least 12 dB below 2 kHz", of: { versus: [100, 2000] }, max: -12 },
          { text: "1 kHz no more than 4 dB down", of: { gain: 1000 }, min: -4 },
        ],
        hints: [
          "You want treble to get through and bass to be held back. Which of the two lets treble through more easily?",
          "The capacitor goes in the signal path, and the resistor from the output side to ground.",
          "Capacitor from column 5 to column 12, resistor from column 12 to the − rail, and a wire from column 12 to column 20.",
        ],
        answer: [part("C1", "C", 3.3e-9, "c5 c12"), part("R1", "R", 100e3, "a12 t-12"), wire("W1", "e12 e20")],
        sums: [
          sum("cutoff", { R: 100e3, C: 3.3e-9 }, "These are your two parts. Below this frequency the lows fall away, 6 dB for every octave.", { R: "R1", C: "C1" }),
        ],
        why: "Only R × C matters for the frequency: 10 kΩ with 33 nF cuts at the same place, but 10 kΩ would load the pickup and lose volume. That's why pedals use big resistors and small capacitors near the input.",
        hear: "Try a palm mute with it and with Bypass on.",
      },
      {
        id: "octave",
        title: "Move the cut",
        task: "This treble cut starts at about 940 Hz. You want it darker, starting about an octave lower (470 Hz). What do you change?",
        parts: [...JACKS, part("R1", "R", 10e3, "c5 c12"), part("C1", "C", 10e-9, "a12 t-12"), wire("W1", "e12 e20")],
        goals: [{ text: "About 3 dB down at 470 Hz", of: { gain: 470 }, min: -4.3, max: -2.3 }],
        options: [
          { text: "C1 to 4.7 nF", put: [part("C1", "C", 4.7e-9, "a12 t-12")], because: "Smaller moves it up an octave instead, so it's brighter." },
          { text: "R1 to 4.7 kΩ", put: [part("R1", "R", 4.7e3, "c5 c12")], because: "A smaller resistor raises the frequency too. f = 1 ÷ (2πRC): either part getting smaller makes it brighter." },
          { text: "C1 to 220 nF", put: [part("C1", "C", 220e-9, "a12 t-12")], because: "Right direction, but ten times too far. It now cuts from 43 Hz, so the whole guitar is under a blanket." },
          { text: "C1 to 22 nF", put: [part("C1", "C", 22e-9, "a12 t-12")], right: true, because: "Twice the capacitance, half the frequency." },
        ],
        sums: [
          sum("cutoff", { R: 17e3, C: 10e-9 }, "R is R1 plus the pickup's 7 kΩ. This is the circuit as it stands; try each change.", { R: "IN1 R1", C: "C1" }),
        ],
        why: "An octave is a factor of two, so doubling or halving R or C moves a filter by exactly one octave. That's a quick way to tweak a pedal by ear without doing the sum.",
        hear: "Slide C1 one stock value at a time: each step is about a quarter of an octave.",
      },
      {
        id: "tone",
        title: "Build a tone knob",
        task: "Build the tone control found inside most guitars: bright when turned up, dark when turned down, with the low notes left alone.",
        parts: JACKS,
        goals: [
          { text: "Knob up: 5 kHz no more than 4 dB down", of: { gain: 5000 }, knobs: 1, min: -4 },
          { text: "Knob down: 5 kHz at least 12 dB below 200 Hz", of: { versus: [5000, 200] }, knobs: 0, max: -12 },
          { text: "Knob down: 200 Hz no more than 4 dB down", of: { gain: 200 }, knobs: 0, min: -4 },
        ],
        hints: [
          "A capacitor from the signal to ground cuts treble. How could a knob decide how much of it the signal feels?",
          "Put the pot in series with the capacitor, using two of its legs as a variable resistor.",
          "Signal to the wiper, lug 1 to the capacitor, and the capacitor to ground. The other leg can stay empty. A wire takes the signal straight on to the output.",
        ],
        answer: [part("VR1", "POT", 250e3, "a10 a11 a12", { name: "Tone", model: "A (audio)", pos: 0.5 }), wire("W1", "e5 e20"), wire("W2", "d5 e11"), part("C1", "C", 22e-9, "c10 t-10")],
        sums: [
          sum("cutoff", { R: 7e3, C: 22e-9 }, "Knob down: the pickup's 7 kΩ against the capacitor. Everything above this gets darker.", { R: "IN1", C: "C1" }),
        ],
        why: "Turned up, 250 kΩ stands between the signal and the capacitor, so it hardly matters. Turned down, the capacitor works against the pickup's 7 kΩ. There's no separate resistor because the guitar already is one.",
        hear: "Turn it to zero and roll in a fuzz from the Workshop: that's the woman tone.",
      },
      {
        id: "loading",
        title: "The next pedal matters",
        task: "This passive tone circuit leaves the signal behind 100 kΩ (R1). Plugged into a pedal with a 10 kΩ input, it almost vanishes. What gets the volume back?",
        parts: [GUITAR, part("R1", "R", 100e3, "c5 c12"), wire("W1", "e12 e20"), { ...AMP, value: 10e3 }],
        goals: [{ text: "No more than 3 dB lost at 1 kHz", of: { gain: 1000 }, min: -3 }],
        options: [
          { text: "Plug it into a 1 kΩ input instead", put: [{ ...AMP, value: 1e3 }], because: "A lower input resistance drags the signal down further. It's the bottom half of a divider." },
          { text: "Make R1 470 kΩ", put: [part("R1", "R", 470e3, "c5 c12")], because: "More resistance in the way makes it worse." },
          { text: "Add 10 kΩ from column 12 to ground", put: [part("R2", "R", 10e3, "a12 t-12")], because: "That's a second path to ground beside the first, so it's quieter still." },
          { text: "Plug it into a 1 MΩ input instead", put: [AMP], right: true, because: "Now the divider is 107 kΩ against 1 MΩ, so nearly all the voltage arrives." },
        ],
        sums: [
          sum("divider", { top: 107e3, bottom: 10e3 }, "Top is R1 plus the pickup's 7 kΩ. Bottom is the input of the next pedal.", { top: "IN1 R1", bottom: "OUT1" }),
        ],
        why: "Every connection is a divider: the output impedance of one thing against the input impedance of the next. You want low into high, roughly 1 to 10 or better. When you can't choose the next pedal, you add a buffer: same volume, but a low output impedance.",
        hear: "Under Monitor, Frequency response, the figures below the graph show the input and output impedance of anything you build.",
      },
      ...VOLUMES,
    ],
  },
  {
    name: "2. Clipping",
    lessons: [
      {
        id: "too-quiet",
        title: "Diodes on their own",
        task: "Two silicon diodes to ground are the heart of a distortion. Here they are wired straight to a guitar, whose peaks are about 0.3 V. What will you hear?",
        parts: [...JACKS, part("R1", "R", 4.7e3, "c5 c12"), part("D1", "D", SILICON, "b12 t-11"), part("D2", "D", SILICON, "t-14 d12"), wire("W1", "e12 e20")],
        goals: [
          { text: "Almost no harmonics added", of: { added: 1000 }, max: 0.05 },
          { text: "Hardly any quieter", of: { gain: 1000, volts: PLAYED }, min: -3 },
        ],
        options: [
          { text: "Pretty much the clean guitar", right: true, because: "Silicon diodes only conduct properly at about 0.6 V, and the guitar only reaches 0.3 V, so they sit there doing nothing." },
          { text: "Heavy distortion", because: "Not yet. Look at the numbers: what voltage does a silicon diode need before it conducts?" },
          { text: "Silence", because: "The diodes only join the signal to ground once they conduct, and at 0.3 V they barely do." },
        ],
        sums: [
          sum("peak", { guitar: 0.3, gain: 1 }, "Nothing here amplifies, so the gain is 1. Silicon needs about 0.6 V.", { guitar: "IN1", peak: "D1 D2" }),
        ],
        why: "A diode clipper needs a signal bigger than its turn-on voltage. That's why nearly every drive pedal is an amplifier first and a clipper second, and why the Gain knob changes the distortion rather than the volume.",
        hear: "In the guitar menu, push the guitar level to 1000 mV. Now they clip.",
      },
      {
        id: "germanium",
        title: "Clip without a boost",
        task: "Still no amplifier, and the guitar still peaks at 0.3 V. Which diodes in place of D1 and D2 would give a little grit?",
        parts: [...JACKS, part("R1", "R", 4.7e3, "c5 c12"), part("D1", "D", SILICON, "b12 t-11"), part("D2", "D", SILICON, "t-14 d12"), wire("W1", "e12 e20")],
        goals: [{ text: "At least 5% harmonics on a played note", of: { added: 1000 }, min: 0.05 }],
        options: [
          { text: "Red LEDs", put: [part("D1", "D", "LED red", "b12 t-11"), part("D2", "D", "LED red", "t-14 d12")], because: "LEDs need even more: about 1.7 V. They're for pedals with plenty of gain." },
          { text: "1N4001 power diodes", put: [part("D1", "D", "1N4001", "b12 t-11"), part("D2", "D", "1N4001", "t-14 d12")], because: "Bigger, but still silicon, so the voltage is much the same." },
          { text: "Germanium (1N34A)", put: [part("D1", "D", GERMANIUM, "b12 t-11"), part("D2", "D", GERMANIUM, "t-14 d12")], right: true, because: "Germanium starts conducting gradually from about 0.1–0.3 V, so guitar peaks get rounded off." },
        ],
        sums: [
          sum("peak", { guitar: 0.3, gain: 1 }, "Rough turn-on voltages: germanium 0.1–0.3 V, silicon 0.6 V, red LED 1.7 V.", { guitar: "IN1", peak: "D1 D2" }),
        ],
        why: "The turn-on voltage decides two things: how much signal you need before it distorts, and how loud the result is, since the wave can't get much bigger than the diode allows. Germanium clips early but comes out quiet; LEDs clip late and loud.",
        hear: "Open Monitor, Clipping curve. The straight line bends over at the ends.",
      },
      {
        id: "hard-clip",
        title: "Build a hard clipper",
        task: "The op-amp stage on the board makes the guitar about 6 times bigger. Take its output from column 14 and clip both halves of the wave, then send it to the output.",
        parts: [...STAGE, END],
        goals: [
          { text: "Played note: at least 12% harmonics", of: { added: 440 }, min: 0.12 },
          { text: "Both halves clipped alike: under 3% even harmonics", of: { even: 440 }, max: 0.03 },
          { text: "Quiet notes still boosted by 10 dB or more", of: { gain: 440 }, min: 10 },
        ],
        hints: [
          "You need something for the diodes to pull against, or they fight the op-amp directly.",
          "Column 14, then a resistor of a few kΩ to a new column. From there: the output, and two diodes to ground.",
          "Point the diodes opposite ways: one takes the top half of the wave, the other the bottom half.",
        ],
        answer: [CLIP_R, CLIP_UP, CLIP_DOWN, LINK],
        sums: [
          sum("opamp", { feedback: 47e3, ground: 10e3 }, "The stage already on the board: R4 and R5.", { feedback: "R4", ground: "R5" }),
          sum("peak", { guitar: 0.3, gain: 5.7 }, "What reaches column 14. Silicon diodes stop it at about 0.6 V.", { guitar: "IN1", gain: "R4 R5", peak: "D1 D2" }),
        ],
        why: "This is the back half of a RAT or a Distortion+. The resistor and the diodes make a divider whose lower half collapses above 0.6 V, so the peaks come out flat. Flat tops mean strong odd harmonics: hard, buzzy, cutting.",
        hear: "Watch the Scope while you play: the output's tops go square and stay the same height however hard you pick.",
      },
      {
        id: "less-clipping",
        title: "Calm it down",
        task: "Same clipper, but it's too distorted and you want it more open. What would you swap D1 and D2 for?",
        parts: CLIPPER,
        goals: [{ text: "Under 5% harmonics on a played note", of: { added: 440 }, max: 0.05 }],
        options: [
          { text: "Germanium diodes", put: [part("D1", "D", GERMANIUM, "b19 t-18"), part("D2", "D", GERMANIUM, "t-21 d19")], because: "They turn on sooner, so more of the wave is squashed: quieter and more distorted." },
          { text: "Red LEDs", put: [part("D1", "D", "LED red", "b19 t-18"), part("D2", "D", "LED red", "t-21 d19")], right: true, because: "They wait until about 1.7 V, so most of the wave gets through untouched. It's much louder too." },
          { text: "1N4001 power diodes", put: [part("D1", "D", "1N4001", "b19 t-18"), part("D2", "D", "1N4001", "t-21 d19")], because: "Also silicon, so they clip at nearly the same voltage. Few people could hear the difference." },
        ],
        sums: [
          sum("peak", { guitar: 0.3, gain: 5.7 }, "How far over each diode does it go? Germanium 0.1–0.3 V, silicon 0.6 V, red LED 1.7 V.", { guitar: "IN1", gain: "R4 R5", peak: "D1 D2" }),
        ],
        why: "You can lower clipping from either side: raise the ceiling (LEDs, or two diodes in series), or push into it less (lower gain). Both give a more open sound, but the first is louder and the second quieter.",
        hear: "Try each option while playing and match the volume by ear. Louder always sounds better at first, so be suspicious.",
      },
      {
        id: "fizz",
        title: "Tame the fizz",
        task: "Clipping made harsh highs. Add a treble cut after the diodes, without losing the distortion. You have the part; this time the value is yours to work out.",
        parts: CLIPPER,
        goals: [
          { text: "5 kHz at least 9 dB below 400 Hz", of: { versus: [5000, 400] }, max: -9 },
          { text: "400 Hz still boosted by 12 dB or more", of: { gain: 400 }, min: 12 },
          { text: "Still at least 8% harmonics", of: { added: 440 }, min: 0.08 },
        ],
        hints: [
          "You built this in level 1. A treble cut is a resistor in the path and a capacitor to ground. Is there already a resistor you can use?",
          "R6 is in the path, and column 19 is after it. The calculator has the numbers for a cut at about 1.5 kHz.",
          "47 nF from column 19 to ground.",
        ],
        answer: [part("C5", "C", 47e-9, "a19 t-19")],
        find: { C5: 1e-9 },
        sums: [
          sum("cutoff", { R: 2.2e3, f: 1500 }, "R is R6, already in the signal's way. Aim for about 1.5 kHz.", { R: "R6", C: "C5" }),
        ],
        why: "Filtering after the clipping removes harmonics it created. Filtering before it changes which notes distort. Most pedals do both: bass cut before, treble cut after.",
        hear: "Slide the capacitor from 10 nF to 100 nF. That's the RAT's Filter knob, one setting at a time.",
      },
      ...CLIPPERS,
    ],
  },
  {
    name: "3. One transistor",
    lessons: [
      {
        id: "blocked",
        title: "Why the capacitor?",
        task: "Someone replaced the input capacitor of this booster with a wire (W1), as a capacitor “only loses signal”. What happens?",
        parts: [...without(BOOSTER, "C1"), wire("W1", "c5 c9")],
        goals: [{ text: "Quieter than the guitar by 10 dB or more", of: { gain: 1000 }, max: -10 }],
        options: [
          { text: "It almost goes silent", right: true, because: "The transistor needs about 1 V sitting on its base. The guitar's 7 kΩ to ground drags that down to almost nothing, so it switches off." },
          { text: "Nothing, apart from a little more bass", because: "It would, if the capacitor's only job were to pass signal. What else does it do?" },
          { text: "It gets louder", because: "Less in the way sounds like more signal, but the transistor has lost the steady voltage it needs to work." },
        ],
        sums: [
          sum("bias", { supply: 9, top: 680e3, bottom: 100e3 }, "R1 is the top and R2 the bottom: the voltage the base should have. With a wire for C1, what else now joins the base to ground?", { supply: "BAT1", top: "R1", bottom: "R2", join: "Q1" }),
        ],
        why: "A coupling capacitor passes the wobble (your signal) and blocks the steady part (the bias). Each stage can then sit at the voltage it needs, whatever is connected to it. Hover over Q1's legs to see the voltages.",
        hear: "Click W1, delete it, and put a 100 nF capacitor in the same holes.",
      },
      {
        id: "bias",
        title: "Set the bias",
        task: "This transistor is asleep: nothing lifts its base (column 9) above ground. Wake it up so its collector rests near half the battery, leaving the wave room to swing both ways. One resistor does it, and its value is yours to work out.",
        parts: without(BOOSTER, "R1"),
        goals: [
          { text: "Q1's collector rests between 3.5 and 5.5 V", of: { dc: ["Q1", 0] }, min: 3.5, max: 5.5 },
          { text: "At least 15 dB louder", of: { gain: 1000 }, min: 15 },
        ],
        hints: [
          "R2 already goes from the base to ground. What would make a divider that holds the base above ground?",
          "Work backwards. 4.5 V across R3 (10 kΩ) is 0.45 mA, which puts 0.45 V on the emitter through R4. The base sits 0.6 V above that: about 1.05 V.",
          "The divider needs about 8 V across the new resistor and 1 V across R2 (100 kΩ), so roughly 700 kΩ from the + rail to column 9. Allow a little for the base's own current.",
        ],
        answer: [part("R1", "R", 680e3, "b9 t+9")],
        find: { R1: 10e3 },
        sums: [
          sum("ohm", { volts: 4.5, ohms: 10e3 }, "To rest halfway, R3 needs 4.5 V across it. The same current through R4 (1 kΩ) lifts the emitter 0.45 V.", { volts: "R3", ohms: "R3", current: "R3 R4" }),
          sum("bias", { supply: 9, bottom: 100e3, join: 1.1 }, "The base sits about 0.65 V above the emitter, so 1.1 V. Bottom is R2.", { supply: "BAT1", top: "R1", bottom: "R2", join: "Q1" }),
        ],
        why: "Bias is where the wave rests. Too low and the collector sits at 9 V with no room to go up; too high and it's stuck near ground. Off-centre bias clips one side first, which is a fault in a clean boost and the whole character of a fuzz.",
        hear: "Slide R1 up and down while playing. The spluttery, gated sound at the extremes is a starved fuzz.",
      },
      {
        id: "bypass",
        title: "Free gain",
        task: "This booster amplifies about 10 times, set by R3 ÷ R4. What goes across R4, from column 8 to ground, to make it much louder at all guitar frequencies without upsetting the bias?",
        parts: BOOSTER,
        goals: [
          { text: "At least 30 dB louder at 200 Hz", of: { gain: 200 }, min: 30 },
          { text: "The collector stays between 3.5 and 5.5 V", of: { dc: ["Q1", 0] }, min: 3.5, max: 5.5 },
        ],
        options: [
          { text: "A 100 Ω resistor", put: [part("R5", "R", 100, "b8 t-7")], because: "More gain, but it also changes the steady current, so the bias collapses and it sputters." },
          { text: "A 100 nF capacitor", put: [part("C3", "C", 100e-9, "b8 t-7")], because: "Right idea, but too small. It only bypasses R4 for treble, so just the highs get louder." },
          { text: "A 22 µF capacitor", put: [part("C3", "C", 22e-6, "b8 t-7")], right: true, because: "Steady current still goes through R4, so the bias holds. The signal takes the easy way through the capacitor, as if R4 weren't there." },
        ],
        sums: [
          sum("transistor", { collector: 10e3, emitter: 1e3 }, "R3 and R4. For signal, whatever sits across R4 takes its place if it's much smaller.", { collector: "R3", emitter: "R4" }),
          sum("reactance", { f: 200, C: 1e-6 }, "Try each capacitor. It has to look small beside R4's 1 kΩ, even for low notes.", { C: "C3" }),
        ],
        why: "The gain is roughly the collector resistor ÷ whatever the signal meets at the emitter. Remove R4 for signal and only the transistor's own 50–60 Ω is left. The price is more distortion and a gain that varies with the transistor. A pot in series with the capacitor makes a Gain knob: the Fuzz Face does just that.",
        hear: "Try the 100 nF one again: that's a presence boost, not a mistake, if you want it.",
      },
      {
        id: "treble-booster",
        title: "Treble booster",
        task: "Turn this full-range booster into a treble booster, the kind that pushes a dark amp into singing. Which single change does it?",
        parts: BOOSTER,
        goals: [
          { text: "100 Hz at least 12 dB below 3 kHz", of: { versus: [100, 3000] }, max: -12 },
          { text: "3 kHz still boosted by 14 dB or more", of: { gain: 3000 }, min: 14 },
        ],
        options: [
          { text: "C2 from 1 µF to 10 µF", put: [part("C2", "C", 10e-6, "c10 c16")], because: "Bigger lets even more bass through, and C2 was passing all of it already." },
          { text: "C1 from 100 nF to 2.2 nF", put: [part("C1", "C", 2.2e-9, "c5 c9")], right: true, because: "The capacitor and the transistor's input resistance (about 70 kΩ here) make a bass cut starting around 1 kHz." },
          { text: "R4 from 1 kΩ to 4.7 kΩ", put: [part("R4", "R", 4.7e3, "a8 t-8")], because: "That lowers the gain at every frequency, and shifts the bias." },
        ],
        sums: [
          sum("cutoff", { R: 77e3, C: 100e-9 }, "R is the transistor's input (about 70 kΩ here) plus the pickup's 7 kΩ. C is C1.", { R: "IN1 Q1", C: "C1" }),
        ],
        why: "The Dallas Rangemaster is one transistor with a 5 nF input capacitor. The same bass-cut filter you built in level 1 is hiding here: C1 is the capacitor and the transistor itself is the resistor.",
        hear: "Open the Vox Treble Booster in the Workshop afterwards. You should recognise every part.",
      },
      {
        id: "booster",
        title: "Build a booster",
        task: "From an empty board: a one-transistor clean boost. The parts are all here with their values set, and everything you need to know is in the last four lessons.",
        parts: [BATTERY, GUITAR, part("OUT1", "OUT", 1e6, "a16 t-16")],
        goals: [
          { text: "At least 15 dB louder at 1 kHz", of: { gain: 1000 }, knobs: 1, min: 15 },
          { text: "100 Hz within 3 dB of 1 kHz", of: { versus: [100, 1000] }, knobs: 1, min: -3, max: 3 },
          { text: "Mostly clean when played: under 10% harmonics", of: { added: 440 }, knobs: 1, max: 0.1 },
        ],
        hints: [
          "Seven parts besides the transistor's battery and jacks: a capacitor in, a capacitor out, two resistors for the base, one each for the collector and emitter. Start with the bias, then add the capacitors.",
          "Collector 10 kΩ to +, emitter 1 kΩ to ground. The gain is about their ratio.",
          "Base: 680 kΩ to + and 100 kΩ to ground. 100 nF in, 1 µF out with its + side on the collector.",
        ],
        answer: without(BOOSTER, "BAT1", "IN1", "OUT1"),
        sums: [
          sum("transistor", { collector: 10e3, emitter: 1e3 }, "15 dB is about 5.6 times, so this is plenty.", { collector: "R3", emitter: "R4" }),
          sum("bias", { supply: 9, top: 680e3, bottom: 100e3 }, "The base's two resistors. It needs about 1.1 V.", { supply: "BAT1", top: "R1", bottom: "R2", join: "Q1" }),
        ],
        why: "This is the common-emitter stage, and it's everywhere: four of them in a row make a Big Muff. It also turns the wave upside down, which you can see on the scope and can't hear.",
        hear: "Save it with Save to my pedals, then add it before a RAT in the Workshop's pedalboard.",
      },
      ...ONES,
    ],
  },
  {
    name: "4. Op-amps",
    lessons: [
      {
        id: "opamp-gain",
        title: "Two resistors, any gain",
        task: "An op-amp's gain here is 1 + R4 ÷ R5, but R4 is missing: from the output (column 10, top) back to the − input (column 9, bottom). R5 is 10 kΩ. What makes it about 11 times louder?",
        parts: [...without(STAGE, "R4"), wire("W5", "e14 e25"), END],
        goals: [{ text: "About 11 times (+20 to +22 dB)", of: { gain: 1000 }, min: 20, max: 22 }],
        options: [
          { text: "10 kΩ", put: [part("R4", "R", 10e3, "c10 g9")], because: "1 + 10 ÷ 10 = 2 times, or +6 dB." },
          { text: "100 kΩ", put: [part("R4", "R", 100e3, "c10 g9")], right: true, because: "1 + 100 ÷ 10 = 11 times, which is +20.8 dB." },
          { text: "1 MΩ", put: [part("R4", "R", 1e6, "c10 g9")], because: "1 + 1000 ÷ 10 = 101 times. A quiet note survives that, but a played one slams into the 9 V supply." },
          { text: "A wire", put: [wire("W6", "c10 g9")], because: "Gain of 1. That's a buffer: no louder, but able to drive anything." },
        ],
        sums: [
          sum("opamp", { feedback: 47e3, ground: 10e3 }, "Feedback is R4 and ground is R5. Try each option for R4.", { feedback: "R4", ground: "R5" }),
        ],
        why: "The op-amp moves its output until its two inputs match. If only 1/11 of the output is fed back, the output has to be 11 times the input. The gain depends on two resistors, not on the chip, which is why it's so predictable.",
        hear: "Slide R4 upwards while playing. Past a point it stops getting louder and starts distorting: it has run out of battery voltage.",
      },
      {
        id: "half-supply",
        title: "Find its feet",
        task: "This op-amp stage sounds broken and splattery. Its + input is tied to ground through R3. What fixes it?",
        parts: [...STAGE.map((p) => (p.id === "R3" ? { ...p, at: ["g10", "b-15"] } : p)), wire("W5", "e14 e25"), END],
        goals: [
          { text: "Output rests between 3.5 and 5.5 V", of: { dc: ["U1", 5] }, min: 3.5, max: 5.5 },
          { text: "Clean when played: under 2% harmonics", of: { added: 440 }, max: 0.02 },
        ],
        options: [
          { text: "Make the input capacitor C2 bigger", put: [part("C2", "C", 1e-6, "i7 i10")], because: "It passes more bass, but the op-amp still has no room below ground." },
          { text: "Lower the gain (R4 to 10 kΩ)", put: [part("R4", "R", 10e3, "c10 g9")], because: "A smaller wave still has a bottom half, and the op-amp can't go below 0 V to make it." },
          { text: "Take R3 to column 6 instead, where R1 and R2 meet", put: [part("R3", "R", 1e6, "g6 g10")], right: true, because: "R1 and R2 split the 9 V in half. Resting at 4.5 V, the wave can swing up and down." },
        ],
        sums: [
          sum("bias", { supply: 9, top: 10e3, bottom: 10e3 }, "R1 and R2, which meet at column 6. Two equal resistors halve the supply.", { supply: "BAT1", top: "R1", bottom: "R2" }),
        ],
        why: "A guitar signal swings above and below zero, but a 9 V battery only offers 0 to 9 V. So pedals invent a middle: two resistors, and a big capacitor to hold it still. The 1 MΩ passes that voltage on without loading the guitar.",
        hear: "Watch the output on the Scope before and after. The missing half of the wave comes back.",
      },
      {
        id: "tight-boost",
        title: "A boost with tight lows",
        task: "Finish this boost: add the feedback resistor, and a path from the − input to ground that lets the bass through with less gain. The resistors are given; the capacitor's value is yours to work out.",
        parts: [...without(STAGE, "R4", "R5", "C3"), wire("W5", "e14 e25"), END],
        goals: [
          { text: "1 kHz boosted by 24 to 28 dB (about 20 times)", of: { gain: 1000 }, min: 24, max: 28 },
          { text: "80 Hz at least 8 dB below 1 kHz", of: { versus: [80, 1000] }, max: -8 },
        ],
        hints: [
          "Gain is 1 + R4 ÷ (whatever is between the − input and ground). If that includes a capacitor, what does bass see?",
          "Feedback resistor from column 10 (top half) to column 9 (bottom half). The smaller resistor and the capacitor go one after the other, from column 9 (bottom) to ground.",
          "100 kΩ for feedback; 4.7 kΩ in series with 100 nF from column 9 (bottom) to ground. f = 1 ÷ (2π × 4.7k × 100n) ≈ 340 Hz.",
        ],
        answer: [part("R4", "R", 100e3, "c10 g9"), part("R5", "R", 4.7e3, "i9 i13"), part("C3", "C", 100e-9, "j13 b-13")],
        find: { C3: 10e-6 },
        sums: [
          sum("opamp", { feedback: 100e3, ground: 4.7e3 }, "Your two resistors, for treble.", { feedback: "R4", ground: "R5" }),
          sum("cutoff", { R: 4.7e3, f: 340 }, "R is the 4.7 kΩ. Below about 340 Hz the gain starts to fall.", { R: "R5", C: "C3" }),
        ],
        why: "To bass, the capacitor is a big resistance, so the gain falls towards 1. This is exactly how a Tube Screamer stays tight: 4.7 kΩ and 47 nF, cutting below 720 Hz. It's the reason for its famous middle hump.",
        hear: "Slide C3 from 47 nF to 1 µF and play the low E.",
      },
      {
        id: "soft-clip",
        title: "Diodes in the loop",
        task: "Now D1 and D2 sit in the feedback loop, beside R4, instead of going to ground. When a loud note makes them conduct, what happens?",
        parts: SOFT,
        goals: [
          { text: "Quiet notes boosted by 20 dB or more", of: { gain: 440 }, min: 20 },
          { text: "Loud ones (1 V) by no more than 6 dB", of: { gain: 440, volts: 1 }, min: 0, max: 6 },
        ],
        options: [
          { text: "The output is held at 0.6 V, as before", because: "That's what diodes to ground do. Here they join the output to the − input, so only the difference between those two is held." },
          { text: "The op-amp shuts off until the note fades", because: "The feedback gets stronger, not weaker, so the op-amp is fully in control." },
          { text: "The gain falls towards 1, but the clean note still gets through", right: true, because: "Conducting diodes act like a tiny R4, so 1 + R4 ÷ R5 heads for 1. The output is your guitar plus 0.6 V, so the peaks are rounded, not chopped flat." },
        ],
        sums: [
          sum("opamp", { feedback: 220e3, ground: 10e3 }, "R4 and R5, for quiet notes. When the diodes conduct, it's as if feedback were a few hundred ohms. Try 500.", { feedback: "R4", ground: "R5" }),
        ],
        why: "That's soft clipping, the Tube Screamer's sound: your pick attack stays on top of the distortion. Hard clipping (diodes to ground) flattens it, as in a RAT. Same diodes, different place.",
        hear: "Compare the Scope here with the hard clipper in level 2: rounded shoulders against flat tops.",
      },
      {
        id: "lopsided",
        title: "Lopsided on purpose",
        task: "This soft clipper treats both halves of the wave alike, which gives only odd harmonics. You want some even ones too, an octave above the note, when you pick gently. What do you change?",
        parts: SOFT,
        goals: [{ text: "Gentle note (100 mV): at least 5% even harmonics", of: { even: 440, volts: 0.1 }, min: 0.05 }],
        options: [
          { text: "Swap both diodes for germanium", put: [part("D1", "D", GERMANIUM, "d10 h9"), part("D2", "D", GERMANIUM, "j9 a10")], because: "It clips earlier, but both halves still match, so there are still only odd harmonics." },
          { text: "Add a second diode in series with D2", put: [part("D2", "D", SILICON, "j9 j16"), part("D3", "D", SILICON, "i16 a10")], right: true, because: "One half now clips at 0.6 V and the other at 1.2 V. A lopsided wave contains even harmonics." },
          { text: "Turn both diodes round", put: [part("D1", "D", SILICON, "h9 d10"), part("D2", "D", SILICON, "a10 j9")], because: "They swap jobs: one still clips the top, the other the bottom, at the same voltage." },
        ],
        sums: [
          sum("peak", { guitar: 0.1, gain: 22 }, "What the diodes would see across R4 on a gentle note. One diode stops it at 0.6 V, two in series at 1.2 V.", { guitar: "IN1", gain: "R4 R5", peak: "D1 D2" }),
        ],
        why: "This is the trick in the Boss SD-1. When both halves match you get the 3rd and 5th harmonics; break the match and the 2nd and 4th appear, which are octaves of the note. It fades when you dig in: a capacitor can't pass a steady voltage, so it slides the squashed wave back to the middle and evens it up. That's why it does very little in the hard clipper from level 2.",
        hear: "Set the guitar level to 100 mV, use the 440 Hz test tone and open Monitor, Spectrum. Look for the spike at 880 Hz, then turn the level up and watch it shrink.",
      },
      ...AMPS,
    ],
  },
  {
    name: "5. Your own drive",
    lessons: [
      {
        id: "drive",
        title: "Design a drive pedal",
        task: "No instructions this time, just a brief. These parts make one that works, and every other part and block is there if you'd rather go your own way. Design a drive pedal that's tight in the lows, not fizzy, and has a working volume control. Measured with every knob up, unless it says otherwise.",
        parts: [BATTERY, part("IN1", "IN", 7e3, "j7 b-5"), part("OUT1", "OUT", 1e6, "b31 t-33")],
        goals: [
          { text: "Quiet notes boosted by 20 dB or more", of: { gain: 800 }, knobs: 1, min: 20 },
          { text: "Played note: at least 12% harmonics", of: { added: 800 }, knobs: 1, min: 0.12 },
          { text: "Played note at least as loud as the guitar", of: { gain: 800, volts: PLAYED }, knobs: 1, min: 0 },
          { text: "Tight: 80 Hz at least 6 dB below 800 Hz", of: { versus: [80, 800] }, knobs: 1, max: -6 },
          { text: "Not fizzy: 6 kHz at least 8 dB below 800 Hz", of: { versus: [6000, 800] }, knobs: 1, max: -8 },
          { text: "Every knob down: silent (below −50 dB)", of: { gain: 800 }, knobs: 0, max: -50 },
        ],
        hints: [
          "Draw it as boxes first: boost → clip → treble cut → volume. You've built every one of them.",
          "Trim the bass inside the boost (level 4), clip after it (level 2), and let the clipper's resistor double as the treble cut's.",
          "Boost: 100 kΩ, 4.7 kΩ and 100 nF. Clip: 2.2 kΩ and two 1N4148s, with 47 nF beside them. Then a 100 kΩ pot, lug 1 to ground.",
        ],
        answer: [
          ...without(STAGE, "BAT1", "IN1").map((p) => ({ ...p, value: { R4: 100e3, R5: 4.7e3, C3: 100e-9 }[p.id] ?? p.value })),
          CLIP_R,
          CLIP_UP,
          CLIP_DOWN,
          part("C5", "C", 47e-9, "a19 t-19"),
          wire("W5", "e19 e32"),
          part("VR1", "POT", 100e3, "a30 a31 a32", { name: "Volume", model: "A (audio)", pos: 0.7 }),
          wire("W6", "b30 t-30"),
        ],
        open: true,
        sums: [
          sum("opamp", { feedback: 100e3, ground: 4.7e3 }, "The boost.", { feedback: "R4", ground: "R5" }),
          sum("cutoff", { R: 4.7e3, C: 100e-9 }, "Tight lows: the resistor and capacitor from the − input to ground.", { R: "R5", C: "C3" }),
          sum("cutoff", { R: 2.2e3, C: 47e-9 }, "Not fizzy: the clipper's resistor and the capacitor beside the diodes.", { R: "R6", C: "C5" }),
        ],
        why: "That's a whole pedal, and it's yours. From here the choices are taste: which diodes, where the filters sit, how much gain, whether to make any of them a knob.",
        hear: "Save it with Save to my pedals. In the Workshop you can tidy the board, get the parts list, export its frequency response and follow the build guide with a soldering iron.",
      },
      ...DRIVES,
    ],
  },
  { name: "6. Read a schematic, build a pedal", lessons: BUILDS },
  ...MODULATION,
];

export const LESSONS: Lesson[] = LEVELS.flatMap((level) => level.lessons);
