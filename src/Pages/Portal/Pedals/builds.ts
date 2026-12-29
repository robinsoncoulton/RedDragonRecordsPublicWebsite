// Lessons that show a schematic, to be built on the breadboard: the last ones of each level up to 5, and all of level 6.
// The goals come from what the circuit in boards.ts or the pedal in presets.ts measures.

import { BOARDS } from "./boards";
import { Lesson, fromDrawing, part, sum, wire } from "./lesson";
import { PLAYED } from "./mark";
import type { Part } from "./parts";
import { PRESETS } from "./presets";

export const pedal = (name: string) => PRESETS.find((p) => p.name === name)!.parts;
const PASSIVE: Part[] = [
  part("IN1", "IN", 7e3, "a5 t-5"),
  part("OUT1", "OUT", 1e6, "a20 t-20"),
  part("R1", "R", 10e3, "c5 c9"),
  part("C1", "C", 10e-9, "a9 t-9"),
  part("VR1", "POT", 250e3, "a12 a13 a14", { name: "Volume", model: "A (audio)", pos: 0.8 }),
  wire("W1", "b12 t-12"),
  wire("W2", "e9 e14"),
  wire("W3", "d13 d20"),
];

/** Level 1. */
export const VOLUMES: Lesson[] = [
  fromDrawing("draw-bleed", "Read it, build it: a volume knob that stays bright", BOARDS.bleed, {
    task: "This hides inside many electric guitars. Turning a volume knob down also dulls the sound, and two small parts fix that. Build what the schematic shows: every line is one electrical point. A part turns light green once one leg is right and full green once they all are, and a line turns green once everything on it is there.",
    goals: [
      { text: "Knob up: nothing lost (100 Hz within 1 dB)", of: { gain: 100 }, knobs: 1, min: -1 },
      { text: "Halfway: 5 kHz at least 4 dB above 100 Hz", of: { versus: [5000, 100] }, knobs: 0.5, min: 4 },
      { text: "Knob down: silent (below −50 dB)", of: { gain: 100 }, knobs: 0, max: -50 },
    ],
    hints: [
      "Do the pot first: leg 1 to ground, leg 3 to the guitar, and the middle leg, the wiper, to the output. That's a volume knob already.",
      "C1 and R1 are one behind the other, from the guitar to the output. Where they meet, nothing else joins, so give that point a column of its own.",
    ],
    sums: [
      sum("reactance", { f: 5e3, C: 1e-9 }, "What a high note meets in C1: far less than the pot. Change f to 100 for a low note.", { C: "C1" }),
    ],
    why: "The capacitor is a way round the pot that only treble can take. R1 stops it from working too well, which would leave the sound thin.",
    hear: "Set the knob to about 3 and take C1 off. Put a Tube Screamer after it to hear why players care: they turn down to clean up, and want the bite kept.",
  }),
  fromDrawing("draw-stack", "Read it, build it: the Big Muff's tone knob", BOARDS.stack, {
    task: "One knob that fades between two filters: a treble cut on one side and a bass cut on the other. You've built both. Here they share a pot, and the wiper picks how much of each you hear.",
    goals: [
      { text: "Knob down: 5 kHz at least 15 dB below 100 Hz", of: { versus: [5000, 100] }, knobs: 0, max: -15 },
      { text: "Knob up: 5 kHz at least 10 dB above 100 Hz", of: { versus: [5000, 100] }, knobs: 1, min: 10 },
      { text: "Halfway: 1 kHz at least 4 dB below 5 kHz", of: { versus: [1000, 5000] }, knobs: 0.5, max: -4 },
    ],
    hints: [
      "The guitar goes to two parts: R1 and C2. Each leads to one end of the pot.",
      "R1 then C1 to ground is the treble cut. C2 then R2 to ground is the bass cut: the same two kinds of part, swapped over.",
      "The bass end of the pot, leg 1, is where R1 and C1 meet. The treble end, leg 3, is where C2 and R2 meet.",
    ],
    sums: [
      sum("cutoff", { R: 39e3, C: 10e-9 }, "The dark side: treble falls above this.", { R: "R1", C: "C1" }),
      sum("cutoff", { R: 22e3, C: 3.9e-9 }, "The bright side: bass falls below this. Between the two answers, neither side lets much through.", { R: "R2", C: "C2" }),
    ],
    why: "The two cutoffs don't meet, so halfway there's a dip in the middle. That's the scooped sound of a Big Muff, and why it can vanish behind a loud band.",
    hear: "Make C1 3.9 nF, so the two filters overlap: the scoop fills in. It's a common Big Muff mod.",
  }),
];

/** Level 2. */
export const CLIPPERS: Lesson[] = [
  fromDrawing("draw-ice", "Read it, build it: distortion without a battery", BOARDS.ice, {
    task: "No chip, no transistor and no power: a few parts that dirty the signal by themselves. Small boxes like this are sold to fit inside a guitar. The battery on the board isn't used. Watch which way each diode points.",
    goals: [
      { text: "Played hard: at least 8% harmonics", of: { added: 220 }, min: 0.08 },
      { text: "Played softly: clean (under 1%)", of: { added: 220, volts: 0.03 }, max: 0.01 },
      { text: "5 kHz 2 to 6 dB below 220 Hz", of: { versus: [5000, 220] }, min: -6, max: -2 },
    ],
    hints: [
      "The signal's path is C1, then R1, then the output. The other three parts all hang from the output to ground.",
      "One diode has its stripe at the output, the other at ground.",
    ],
    sums: [sum("cutoff", { R: 8e3, C: 4.7e-9 }, "R is the pickup's 7 kΩ plus R1. C2 rounds off the fizz above this.", { R: "IN1 R1", C: "C2" })],
    why: "Germanium diodes start to conduct at about 0.2 V, and a guitar played hard gives 0.3 V. That's just enough to clip with no boost. Silicon waits for 0.6 V, so here it would do nothing.",
    hear: "Swap both diodes for 1N4148s and the dirt is gone. Then put a booster before it and it comes back.",
  }),
  fromDrawing("draw-leds", "Read it, build it: boost, then LEDs", BOARDS.leds, {
    task: "An op-amp boost into two LEDs, as in the Turbo RAT. An LED is a diode that waits longer, so the signal gets taller before it's cut. The triangle's − input is leg 2 of U1, its + input leg 3 and its output leg 6. Leg 7 is +9 V and leg 4 is ground.",
    goals: [
      { text: "U1's output (leg 6) rests at 4 to 5 V", of: { dc: ["U1", 5] }, min: 4, max: 5 },
      { text: "Played softly: clean (under 1%)", of: { added: 220, volts: 0.03 }, knobs: 1, max: 0.01 },
      { text: "Played hard: at least 20% harmonics", of: { added: 220 }, knobs: 1, min: 0.2 },
      { text: "And still loud: boosted by 14 dB or more", of: { gain: 1000, volts: PLAYED }, knobs: 1, min: 14 },
    ],
    hints: [
      "Power first: leg 7 to +9 V, leg 4 to ground. R1, R2 and C1 meet at the half-supply point, and R3 takes that to leg 3.",
      "R4 goes from leg 6 back to leg 2. R5 and C3 go from leg 2 down to ground, one behind the other.",
      "After leg 6: C4, then R6, and then both LEDs and the top of the pot meet.",
    ],
    sums: [
      sum("opamp", { feedback: 100e3, ground: 4.7e3 }, "R4 and R5.", { feedback: "R4", ground: "R5" }),
      sum("peak", { guitar: PLAYED, gain: 22.3 }, "What U1 would like to put out. It runs out of battery at about 3 V either side, and the LEDs stop it at 1.7 V.", { guitar: "IN1", gain: "R4 R5", peak: "D1 D2" }),
    ],
    why: "The diode's voltage sets how loud a clipper is. The same boost into 1N4148s comes out about 9 dB quieter and more squashed; germanium is quieter still.",
    hear: "Swap in 1N4148s, then germanium, and match the volume by ear each time. Most of what people call open or compressed is this one voltage.",
  }),
];

/** Level 3. */
export const ONES: Lesson[] = [
  fromDrawing("draw-follower", "Read it, build it: a buffer", BOARDS.follower, {
    task: "The output is taken from the emitter this time, not the collector, and the collector goes straight to +9 V. It makes nothing louder. It's in the Tube Screamer twice and in nearly every Boss pedal: build it and see what it's for.",
    goals: [
      { text: "Q1's emitter rests at 3 to 4.5 V", of: { dc: ["Q1", 2] }, min: 3, max: 4.5 },
      { text: "Knob up: as loud as the guitar (within 1 dB)", of: { gain: 1000 }, knobs: 1, min: -1, max: 1 },
      { text: "Clean when played hard (under 1%)", of: { added: 220 }, knobs: 1, max: 0.01 },
    ],
    hints: [
      "R1 and R2 meet at the base and hold it near half the battery. C1 brings the guitar in there.",
      "The leg with the arrow is the emitter. Three parts meet at it: Q1, R3 and the + end of C2.",
    ],
    sums: [
      sum("bias", { supply: 9, top: 470e3, bottom: 470e3 }, "The base's voltage, or a little under, as the base takes some current. The emitter sits about 0.65 V lower.", { supply: "BAT1", top: "R1", bottom: "R2", join: "Q1" }),
      sum("divider", { top: 7e3, bottom: 10e3 }, "What would be left if the guitar had to drive the 10 kΩ pot by itself.", { top: "IN1", bottom: "VR1" }),
    ],
    why: "The emitter follows the base, so the signal is the same size but far stronger. The guitar only sees the big bias resistors, while the transistor does the work of driving the 10 kΩ pot.",
    hear: "Wire the guitar straight to the pot and hear the level drop by almost 5 dB. A long cable or a pedal with a low input does the same to you on stage.",
  }),
  fromDrawing("draw-lpb", "Read it, build it: a one-knob booster", BOARDS.lpb, {
    task: "The LPB-1 style booster: about the cheapest way to make a guitar louder, and close to the stage a Big Muff uses four times. The output is back on the collector. Four resistors set it up, two capacitors let the signal in and out.",
    goals: [
      { text: "Q1's collector rests at 4 to 7 V", of: { dc: ["Q1", 0] }, min: 4, max: 7 },
      { text: "Boost up: 1 kHz boosted by 20 dB or more", of: { gain: 1000 }, knobs: 1, min: 20 },
      { text: "Full bass: 60 Hz within 3 dB of 1 kHz", of: { versus: [60, 1000] }, knobs: 1, min: -3 },
      { text: "Boost down: silent (below −50 dB)", of: { gain: 1000 }, knobs: 0, max: -50 },
    ],
    hints: [
      "Four parts meet at the base: Q1, C1, R1 and R2. R1 is the big one and goes up to +9 V.",
      "R3 goes from the collector up to +9 V, and R4 from the emitter down to ground. C2 leaves from the collector.",
    ],
    sums: [
      sum("bias", { supply: 9, top: 430e3, bottom: 43e3 }, "The base's voltage. The emitter sits about 0.65 V lower, and that small voltage across R4 sets the current.", { supply: "BAT1", top: "R1", bottom: "R2", join: "Q1" }),
      sum("transistor", { collector: 10e3, emitter: 390 }, "A little less in practice, as the transistor adds some resistance of its own.", { collector: "R3", emitter: "R4" }),
    ],
    why: "Compare it with the buffer: the same transistor, but the signal leaves from the other side. A resistor above the collector turns changing current into a bigger changing voltage.",
    hear: "Put it before any of the clippers from the last level. A clean boost in front of dirt is more dirt, not more volume.",
  }),
  fromDrawing("draw-mosfet", "Read it, build it: MOSFET Booster", pedal("MOSFET Booster"), {
    task: "The same job with a different transistor. A MOSFET's three legs are gate, drain and source, and its gate takes no current at all. Compare the drawing with the last one: gate for base, drain for collector, source for emitter.",
    goals: [
      { text: "M1's drain rests at 4.5 to 7 V", of: { dc: ["M1", 0] }, min: 4.5, max: 7 },
      { text: "Gain up: 1 kHz boosted by 26 dB or more", of: { gain: 1000 }, knobs: 1, min: 26 },
      { text: "Gain down: 0 to 6 dB", of: { gain: 1000 }, knobs: 0, min: 0, max: 6 },
    ],
    hints: [
      "R1, R2 and C3 make a quiet voltage a little over half the battery. R3, the 10 MΩ one, takes it to the gate.",
      "D1 goes from the source to the gate, with its stripe at the gate. It does nothing to the sound: it protects the gate from static.",
      "R4 is above the drain and R5 below the source. C4 and the pot are a second way from the source to ground, which only the signal can take.",
    ],
    sums: [
      sum("bias", { supply: 9, top: 62e3, bottom: 100e3 }, "The gate's voltage. The source sits about 2 V lower.", { supply: "BAT1", top: "R2", bottom: "R1", join: "C3" }),
      sum("transistor", { collector: 2.7e3, emitter: 2.7e3 }, "R4 and R5 with Gain down: hardly any boost. Turning Gain up bypasses R5.", { collector: "R4", emitter: "R5" }),
    ],
    why: "As the gate takes no current, R3 can be huge, so the pedal hardly loads the guitar. The Gain knob works by hiding R5 from the signal, while the steady voltages stay put.",
    hear: "Turn both boosters right up and play hard. The MOSFET bends one side of the wave more than the other, so it adds more even harmonics, which is why people call it valve-like.",
  }),
];

/** Level 4. */
export const AMPS: Lesson[] = [
  fromDrawing("draw-knob", "Read it, build it: a clean boost with a gain knob", BOARDS.knob, {
    task: "The two-resistor boost with one resistor made variable. The pot has two legs joined, so it's just a resistor you can turn. U1's − input is leg 2, + input leg 3, output leg 6; leg 7 is +9 V and leg 4 is ground.",
    goals: [
      { text: "U1's output (leg 6) rests at 4 to 5 V", of: { dc: ["U1", 5] }, min: 4, max: 5 },
      { text: "Gain down: 4 to 8 dB", of: { gain: 1000 }, knobs: 0, min: 4, max: 8 },
      { text: "Gain up: 19 to 24 dB", of: { gain: 1000 }, knobs: 1, min: 19, max: 24 },
      { text: "Clean when Gain is down (under 1%)", of: { added: 220 }, knobs: 0, max: 0.01 },
    ],
    hints: [
      "Leg 3 is the guitar's side: C2 brings it in and R3 holds it at half the battery, which is where R1, R2 and C1 meet.",
      "From leg 6 back to leg 2: R4, then the pot. From leg 2 to ground: R5, then C3.",
      "The pot's middle leg and leg 3 both go to U1's leg 2.",
    ],
    sums: [
      sum("opamp", { feedback: 110e3, ground: 10e3 }, "Gain up: R4 and all of the pot, over R5.", { feedback: "R4 VR1", ground: "R5" }),
      sum("opamp", { feedback: 10e3, ground: 10e3 }, "Gain down: only R4 is left.", { feedback: "R4", ground: "R5" }),
    ],
    why: "R4 stays in the path so that the knob can't take the gain to nothing, and C3 leaves the steady voltage out of it: the op-amp's output rests at half the battery however far you turn.",
    hear: "Make C3 100 nF and turn up: the bass stays behind while the rest gets louder. That's the start of an overdrive.",
  }),
  fromDrawing("draw-flip", "Read it, build it: an op-amp upside down", BOARDS.flip, {
    task: "Both halves of a dual op-amp. The first only copies the guitar. The second has the signal going into its − input, through a resistor: an inverting amplifier. Mixers, tone controls and phasers are built from these. The first half is legs 1, 2 and 3 (output, −, +) and the second is 7, 6 and 5. Leg 8 is +9 V and leg 4 is ground.",
    goals: [
      { text: "1 kHz boosted by 12 to 15 dB", of: { gain: 1000 }, min: 12, max: 15 },
      { text: "Comes out upside down (170° or more)", of: { phase: 1000 }, min: 170 },
      { text: "Clean when played hard (under 1%)", of: { added: 220 }, max: 0.01 },
    ],
    hints: [
      "The first half: leg 1 is joined straight to leg 2, and the guitar comes in on leg 3 through C2.",
      "The second half: leg 5 goes to the half-battery point. R4 goes from leg 1 to leg 6, and R5 from leg 7 back to leg 6.",
      "The output is leg 7, through C3. R6 goes from the output to ground.",
    ],
    sums: [
      sum("inverting", { feedback: 47e3, input: 10e3 }, "R5 and R4. There's no 1 added, unlike the other way up.", { feedback: "R5", input: "R4" }),
    ],
    why: "The op-amp keeps leg 6 still at half the battery, whatever comes in. So any number of signals can meet there, each through its own resistor, without disturbing each other. That's a mixer.",
    hear: "It sounds the same upside down. It only matters when you mix it with a copy that isn't: they cancel. The Parallel Mixer's polarity switches are there for that.",
  }),
];

/** Level 5. */
export const DRIVES: Lesson[] = [
  fromDrawing("draw-soft", "Read it, build it: a two-knob overdrive", BOARDS.soft, {
    task: "The heart of a Tube Screamer in a dozen parts. Two diodes sit in the feedback loop, beside the Drive pot, and one capacitor keeps the bass out of the dirt. U1's legs: 2 is −, 3 is +, 6 is the output, 7 is +9 V, 4 is ground.",
    goals: [
      { text: "U1's output (leg 6) rests at 4 to 5 V", of: { dc: ["U1", 5] }, min: 4, max: 5 },
      { text: "Knobs up: 1 kHz boosted by 30 dB or more", of: { gain: 1000 }, knobs: 1, min: 30 },
      { text: "Knobs up, played hard: at least 15% harmonics", of: { added: 220 }, knobs: 1, min: 0.15 },
      { text: "Bass trimmed: 100 Hz at least 10 dB below 1 kHz", of: { versus: [100, 1000] }, knobs: 1, max: -10 },
      { text: "Volume down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0 }, max: -50 },
    ],
    hints: [
      "Three things go from leg 6 back to leg 2: D1, D2 pointing the other way, and R4 with the Drive pot.",
      "From leg 2 to ground: R5, then C3. Those two decide where the bass stops being boosted.",
      "After leg 6: C4, R6, then C5 to ground and the top of the Volume pot.",
    ],
    sums: [
      sum("opamp", { feedback: 510e3, ground: 4.7e3 }, "Drive up, for soft notes. Once the diodes conduct they take over from the pot.", { feedback: "R4 VR1", ground: "R5" }),
      sum("cutoff", { R: 4.7e3, C: 47e-9 }, "Below this there's less boost, so less dirt.", { R: "R5", C: "C3" }),
      sum("cutoff", { R: 1e3, C: 100e-9 }, "R6 and C5 calm the fizz above this.", { R: "R6", C: "C5" }),
    ],
    why: "Diodes in the loop don't cut the signal off, they turn the gain down as it grows. The clean note always gets through underneath, so the edges stay rounded.",
    hear: "Make C3 470 nF and play a low chord: it turns to mud. Those 47 nF are most of what makes a Tube Screamer cut through a band.",
  }),
  fromDrawing("draw-screamer", "Read it, build it: Ibanez Tube Screamer", pedal("Ibanez Tube Screamer TS-808"), {
    task: "The real thing, and you already know every piece: a buffer, the overdrive you've just built, a tone control and another buffer. Build it in that order. Get one part all green before you start the next.",
    goals: [
      { text: "Drive up: 1 kHz boosted by 32 dB or more", of: { gain: 1000 }, knobs: 1, min: 32 },
      { text: "Drive down: that falls below 18 dB", of: { gain: 1000 }, knobs: { VR1: 0, VR2: 0.5, VR3: 1 }, max: 18 },
      { text: "Knobs up, played hard: at least 18% harmonics", of: { added: 220 }, knobs: 1, min: 0.18 },
      { text: "Tone down: 5 kHz at least 9 dB below 1 kHz", of: { versus: [5000, 1000] }, knobs: { VR1: 1, VR2: 0, VR3: 1 }, max: -9 },
      { text: "Tone up: no more than 7 dB below", of: { versus: [5000, 1000] }, knobs: { VR1: 1, VR2: 1, VR3: 1 }, min: -7 },
    ],
    hints: [
      "The half-battery point is R1, R2 and C1. Six more parts lean on it: R4, R6, R7, R10, R14 and one end of the Level pot. Give it a rail of its own.",
      "First buffer: Q1 with C2, R3 and R4 at its base and R5 at its emitter. C3 takes the signal on to U1's leg 3.",
      "The drive stage is legs 1, 2 and 3. From leg 1 back to leg 2: D1, D2, C5, and R8 with the Drive pot. From leg 2: C4, then R7.",
      "The tone stage is legs 5, 6 and 7. R9 and C6 cut the treble on the way to leg 5. The Tone pot runs from leg 5 to leg 6, and its wiper goes to ground through C7 and R11.",
      "Last buffer: Q2 with C9 and R14 at its base and R15 at its emitter, then R16 and C10 to the output.",
    ],
    sums: [
      sum("cutoff", { R: 4.7e3, C: 47e-9 }, "R7 and C4: the famous bass trim.", { R: "R7", C: "C4" }),
      sum("cutoff", { R: 1e3, C: 220e-9 }, "R9 and C6: the treble cut the Tone knob works against.", { R: "R9", C: "C6" }),
    ],
    why: "A pedal is a row of small stages, each handing on to the next. The buffers at the ends are why the middle always behaves the same, whatever you plug in.",
    hear: "Turn Drive down and Level up, and put it before a Big Muff or the RAT. That's how most people use one: to tighten another pedal.",
  }),
  fromDrawing("draw-rat", "Read it, build it: ProCo RAT", pedal("ProCo RAT"), {
    task: "A different answer to the same brief: huge gain, a hard clip to ground, then one knob that only removes treble. The end is a new symbol, a JFET used as a buffer. U1 has the usual legs, plus a small capacitor between legs 1 and 8.",
    goals: [
      { text: "Distortion up: 1 kHz boosted by 45 dB or more", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0, VR3: 1 }, min: 45 },
      { text: "Distortion down: hardly any boost (below 3 dB)", of: { gain: 1000 }, knobs: { VR1: 0, VR2: 0, VR3: 1 }, max: 3 },
      { text: "Played hard: at least 25% harmonics", of: { added: 220 }, knobs: { VR1: 1, VR2: 0, VR3: 1 }, min: 0.25 },
      { text: "Filter up: 5 kHz at least 22 dB below 1 kHz", of: { versus: [5000, 1000] }, knobs: { VR1: 1, VR2: 1, VR3: 1 }, max: -22 },
      { text: "Volume down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0, VR3: 0 }, max: -50 },
    ],
    hints: [
      "Two chains go from leg 2 to ground: R6 with C6, and R7 with C7. The Distortion pot and C5 go from leg 2 to leg 6.",
      "After leg 6: R8, then C8, then D1, D2 and the Filter pot all meet.",
      "The Filter pot leads to R9, then C9 to ground. C10 carries on to J1's gate, where R10 goes to ground.",
      "J1's drain goes straight to +9 V. Its source has R11 to ground, and C11 takes the signal to the Volume pot.",
    ],
    sums: [
      sum("cutoff", { R: 47, C: 2.2e-6 }, "The first chain boosts above this…", { R: "R6", C: "C6" }),
      sum("cutoff", { R: 560, C: 4.7e-6 }, "…and the second above this. So the gain climbs in two steps, and treble gets the most.", { R: "R7", C: "C7" }),
      sum("cutoff", { R: 101.6e3, C: 3.3e-9 }, "Filter right up: nearly everything above this goes.", { R: "VR2 R9", C: "C9" }),
    ],
    why: "The LM308 can't keep up with that much gain, so it rounds off the wave by itself before the diodes flatten it. It's a slow chip in the right place.",
    hear: "Swap the LM308 for a TL072's single brother, the TL071: brighter and scratchier. Then swap the diodes for LEDs and you have a Turbo RAT.",
  }),
];

/** Level 6. */
export const BUILDS: Lesson[] = [
  fromDrawing("draw-passive", "Read it, build it: tone and volume", PASSIVE, {
    task: "Build what the schematic shows. Every line is one electrical point, however long it is or how often it bends: on the breadboard that's one column, or several joined by wires. A dot means the lines join. The three short bars are ground, the − rail. A part turns light green once one leg is right and full green once they all are, and a line turns green once everything on it is there.",
    goals: [
      { text: "Knob up: 100 Hz loses no more than 2 dB", of: { gain: 100 }, knobs: 1, min: -2 },
      { text: "5 kHz 10 to 18 dB below 100 Hz", of: { versus: [5000, 100] }, knobs: 1, min: -18, max: -10 },
      { text: "Knob down: silent (below −50 dB)", of: { gain: 100 }, knobs: 0, max: -50 },
    ],
    hints: [
      "Start at the guitar and follow the line. The first thing in the way is R1, so one end of R1 goes in the guitar's column, and its other end in an empty one.",
      "Three things meet after R1: R1 itself, C1 and one end of the pot. Put them in the same column, or join their columns with a wire.",
      "The pot's arrow is its middle leg, the wiper, and that's what goes to the output. The end drawn at ground is leg 1.",
    ],
    sums: [sum("cutoff", { R: 17e3, C: 10e-9 }, "R is R1 plus the pickup's 7 kΩ. The treble starts to fall here.", { R: "IN1 R1", C: "C1" })],
    why: "A schematic says what's joined to what, and nothing about where things sit. That's why your board can look nothing like the drawing, or like anyone else's, and still be the same circuit.",
    hear: "Open the Schematic tab. It draws whatever is on your own board, so you can compare the two drawings.",
  }),
  fromDrawing("draw-bazz", "Read it, build it: Bazz Fuss", pedal("Bazz Fuss"), {
    task: "A whole fuzz pedal in six parts, and a favourite first build. Two new symbols: the transistor, whose arrow is on the emitter, and the diode, whose bar is the end with the stripe.",
    goals: [
      { text: "Q1's collector rests at 0.8 to 1.3 V", of: { dc: ["Q1", 0] }, min: 0.8, max: 1.3 },
      { text: "Fuzz up: a soft note gains at least 40% harmonics", of: { added: 220, volts: 0.03 }, knobs: 1, min: 0.4 },
      { text: "Fuzz down: silent (below −50 dB)", of: { gain: 1000 }, knobs: 0, max: -50 },
    ],
    hints: [
      "Begin with the transistor, as most things join it. The leg with the arrow is the emitter, the one on its own side is the base, and the last is the collector.",
      "Four things meet at the collector: Q1, R1, D1 and C2. Only two meet at the base: C1 and D1's striped end.",
      "The big capacitors have a + end. On C1 it faces the transistor, and on C2 it faces the collector.",
    ],
    sums: [sum("ohm", { volts: 8, ohms: 10e3 }, "The collector rests about 1 V above ground, so R1 has 8 V across it.", { volts: "R1", ohms: "R1", current: "R1" })],
    why: "D1 does two jobs. It feeds the base just enough current to switch the transistor on, and it clips one side of the wave against the collector. That's why there's no pair of bias resistors.",
    hear: "Swap D1 for an LED or a germanium diode. It changes the resting voltage and the clipping together.",
  }),
  fromDrawing("draw-treble", "Read it, build it: Vox Treble Booster", pedal("Vox Treble Booster"), {
    task: "One transistor again, with two resistors to set its base this time. Look for the parts that go up to +9 V and the ones that go down to ground: they set the steady voltages. The parts that lie across carry the signal.",
    goals: [
      { text: "Q1's collector rests at 4 to 6 V", of: { dc: ["Q1", 0] }, min: 4, max: 6 },
      { text: "5 kHz boosted by 10 dB or more", of: { gain: 5000 }, min: 10 },
      { text: "100 Hz at least 18 dB below 1 kHz", of: { versus: [100, 1000] }, max: -18 },
    ],
    hints: [
      "Place Q1 with its three legs in three columns. Then take one leg at a time and add everything the drawing joins to it.",
      "The base has Q1, C1, R1 and R2. The emitter has Q1, R5 and C2, and both of those go to ground.",
      "R3 and R4 are one behind the other between +9 V and the collector. The output is taken from where those two meet, through C3.",
    ],
    sums: [
      sum("bias", { supply: 9, top: 100e3, bottom: 22e3 }, "R1 and R2 set the base. The emitter sits about 0.65 V lower.", { supply: "BAT1", top: "R1", bottom: "R2", join: "Q1" }),
      sum("reactance", { f: 100, C: 500e-12 }, "What a low note meets in C1. Change f to 5k to see why treble gets through.", { C: "C1" }),
    ],
    why: "Upright parts for steady voltages, level parts for signal: most schematics are drawn that way, so you can find the signal's path before you know what anything does.",
    hear: "Slide C1 up from 500 pF. At 100 nF it's a full booster rather than a treble booster.",
  }),
  fromDrawing("draw-electra", "Read it, build it: Electra Distortion", pedal("Electra Distortion"), {
    task: "A booster with two diodes on its output: the start of countless boutique pedals. R1 goes from the collector back to the base, so watch where that line lands. The diodes point opposite ways.",
    goals: [
      { text: "Q1's collector rests at 5 to 8 V", of: { dc: ["Q1", 0] }, min: 5, max: 8 },
      { text: "1 kHz boosted by 14 dB or more when soft", of: { gain: 1000 }, min: 14 },
      { text: "Played hard: at least 15% harmonics", of: { added: 220, volts: PLAYED }, min: 0.15 },
    ],
    hints: [
      "Four parts meet at the collector: Q1, R1, R2 and C2. Give them a column with room.",
      "R1's other end goes to the base, where C1 brings the guitar in. It isn't joined to ground or to the battery.",
      "Both diodes go from the output to ground. One has its stripe at the output, the other at ground.",
    ],
    sums: [
      sum("transistor", { collector: 4.7e3, emitter: 470 }, "R2 and R3.", { collector: "R2", emitter: "R3" }),
      sum("peak", { guitar: PLAYED, gain: 7.7 }, "With 17.7 dB of gain. Germanium diodes stop it at 0.1 to 0.3 V.", { guitar: "IN1", gain: "R2 R3", peak: "D1 D2" }),
    ],
    why: "R1 steadies the transistor. If the collector drops, less current flows back to the base, so it turns off a little and the collector rises again. One resistor does the job of two.",
    hear: "Turn one diode the wrong way round, then listen, and watch the Scope: only one side of the wave is clipped.",
  }),
  fromDrawing("draw-fuzzface", "Read it, build it: Fuzz Face", pedal("Fuzz Face"), {
    task: "Two transistors that lean on each other, and lines that loop back. Go one joint at a time: pick a line on the drawing, list everything it touches, and put those legs together.",
    goals: [
      { text: "Q2's collector rests at 2.5 to 5 V", of: { dc: ["Q2", 0] }, min: 2.5, max: 5 },
      { text: "Both knobs up: 1 kHz boosted by 35 dB or more", of: { gain: 1000 }, knobs: 1, min: 35 },
      { text: "Fuzz down: that falls below 20 dB", of: { gain: 1000 }, knobs: { VR1: 0, VR2: 1 }, max: 20 },
      { text: "Volume down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0 }, max: -50 },
    ],
    hints: [
      "Place Q1 and Q2 a few columns apart. Q1's collector goes straight to Q2's base, and R1 joins them there from +9 V.",
      "R4 is the loop: from Q2's emitter all the way back to Q1's base, where C1 comes in.",
      "The Fuzz pot goes from Q2's emitter to ground, and C2 hangs from its wiper. R3 and R2 are one behind the other from +9 V to Q2's collector, and C3 leaves from where they meet.",
    ],
    sums: [
      sum("ohm", { volts: 7.7, ohms: 33e3 }, "Q1's collector rests near 1.3 V, so R1 has 7.7 V across it.", { volts: "R1", ohms: "R1", current: "R1 Q1" }),
      sum("reactance", { f: 100, C: 22e-6 }, "What a low note meets in C2. Small beside the 1 kΩ pot, so turning Fuzz up gives the signal a short cut to ground and Q2 its full gain.", { C: "C2" }),
    ],
    why: "R4 feeds Q2's steady voltage back to Q1, so the pair settle at their own balance. The Fuzz knob hides the signal from that loop: the less that's fed back, the more it amplifies.",
    hear: "Compare it with the Fuzz Face in the Workshop. Then change both transistors' type: a real one's sound depends on which pair you were sold.",
  }),
  fromDrawing("draw-dplus", "Read it, build it: MXR Distortion+", pedal("MXR Distortion+"), {
    task: "The biggest one, with a chip. The triangle is the op-amp inside U1: its − input is leg 2, its + input leg 3 and its output leg 6. Power goes to leg 7 (+9 V) and leg 4 (ground), which are easy to forget. Leg 1 is beside the notch, and they count round anticlockwise.",
    goals: [
      { text: "U1's output (leg 6) rests at 4 to 5 V", of: { dc: ["U1", 5] }, min: 4, max: 5 },
      { text: "Both knobs up: 1 kHz boosted by 30 dB or more", of: { gain: 1000 }, knobs: 1, min: 30 },
      { text: "Distortion down: that falls below 5 dB", of: { gain: 1000 }, knobs: { VR1: 0, VR2: 1 }, max: 5 },
      { text: "Knobs up, played hard: at least 20% harmonics", of: { added: 220 }, knobs: 1, min: 0.2 },
      { text: "Output down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0 }, max: -50 },
    ],
    hints: [
      "Put U1 across the middle gap, then its power: leg 7 to +9 V and leg 4 to ground. Then build outwards from legs 2, 3 and 6.",
      "Leg 3 is where the guitar arrives, through C2 and R1. R4 also joins it to the bias voltage, which is where R2, R3 and C3 meet.",
      "R5 and C4 both go from leg 6 back to leg 2. From leg 2 to ground there's a chain: C5, R6, then the Distortion pot.",
      "After leg 6: C6, then R7, and then everything else meets: both diodes, C7 and the top of the Output pot.",
    ],
    sums: [
      sum("opamp", { feedback: 1e6, ground: 4.7e3 }, "R5 and R6, with Distortion right up. For treble only, because of the next one.", { feedback: "R5", ground: "R6" }),
      sum("cutoff", { R: 4.7e3, C: 47e-9 }, "R6 and C5. Below this the gain falls away, which keeps the lows tight.", { R: "R6", C: "C5" }),
    ],
    why: "It's your own drive from the last level with different numbers: boost, trim the lows, clip, trim the highs, volume. Once you can read one, you can read most of them.",
    hear: "Swap the germanium diodes for 1N4148s and you have most of a DOD 250.",
  }),
  fromDrawing("draw-fuzzrite", "Read it, build it: Mosrite Fuzz-Rite", pedal("Mosrite Fuzz-Rite"), {
    task: "Two identical stages, one after the other, and a knob that fades between them. Build the first, then do exactly the same again. It's the buzzing fuzz of 1960s garage records.",
    goals: [
      { text: "Q2's collector rests at 0.4 to 1.5 V", of: { dc: ["Q2", 0] }, min: 0.4, max: 1.5 },
      { text: "Both knobs up: 1 kHz boosted by 30 dB or more", of: { gain: 1000 }, knobs: 1, min: 30 },
      { text: "Depth up: bass cut, 100 Hz at least 10 dB below 1 kHz", of: { versus: [100, 1000] }, knobs: 1, max: -10 },
      { text: "Depth down: much less, no more than 5 dB", of: { versus: [100, 1000] }, knobs: { VR1: 0, VR2: 1 }, min: -5 },
      { text: "Volume down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0 }, max: -50 },
    ],
    hints: [
      "One stage is a transistor with its emitter at ground, a resistor from +9 V to its collector and another from its collector back to its base.",
      "Besides its two resistors, Q1's collector has C2, which goes on to Q2's base, and C3, which goes to one end of Depth.",
      "Depth's other end gets Q2's collector through C4. Its wiper goes to the top of Volume.",
    ],
    sums: [
      sum("ohm", { volts: 8.4, ohms: 470e3 }, "Each collector rests near 0.6 V, so its resistor has 8.4 V across it. That's a tiny current, and the battery lasts for months.", { volts: "R2 R4", ohms: "R2", current: "R2 Q1" }),
      sum("reactance", { f: 100, C: 2e-9 }, "What a low note meets in C3 or C4. That's a lot, so the fuzz is thin and buzzy.", { C: "C3" }),
    ],
    why: "With the collectors resting so low there's hardly any room for the wave to go down, so it clips on one side at once. A design that looks wrong on paper is the sound.",
    hear: "Make C3 and C4 47 nF. The buzz gets a body, and it stops being a Fuzz-Rite.",
  }),
  fromDrawing("draw-muff", "Read it, build it: Big Muff", pedal("Big Muff"), {
    task: "The biggest build here, and still only four copies of one booster, with things you've made in between: two pairs of clipping diodes and the tone knob from level 1. Work from left to right and finish each transistor before the next.",
    goals: [
      { text: "Sustain up: 1 kHz boosted by 50 dB or more", of: { gain: 1000 }, knobs: 1, min: 50 },
      { text: "Sustain down: that falls below 25 dB", of: { gain: 1000 }, knobs: { VR1: 0, VR2: 0.5, VR3: 1 }, max: 25 },
      { text: "Even a soft note is fuzz: at least 12% harmonics", of: { added: 220, volts: 0.03 }, knobs: { VR1: 1, VR2: 0.5, VR3: 1 }, min: 0.12 },
      { text: "Tone down: 5 kHz at least 30 dB below 100 Hz", of: { versus: [5000, 100] }, knobs: { VR1: 1, VR2: 0, VR3: 1 }, max: -30 },
      { text: "Volume down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR1: 1, VR2: 0.5, VR3: 0 }, max: -50 },
    ],
    hints: [
      "Q1, Q2 and Q3 are alike: 10 kΩ above the collector, 100 Ω below the emitter, and 470 kΩ with a 470 pF capacitor from the collector back to the base. Each base also has 100 kΩ to ground.",
      "Q2 and Q3 have one thing more: a 100 nF capacitor from the base to a pair of opposite diodes, which go on to the collector.",
      "Between Q1 and Q2 is the Sustain pot, with R6 under it. Between Q3 and Q4 is the tone stack: R17 and C10 to one end of the pot, C11 and R18 to the other.",
      "Q4 has no diodes and no feedback. R19 and R20 set its base, and it makes up the loudness that the tone stack loses.",
    ],
    sums: [
      sum("cutoff", { R: 39e3, C: 10e-9 }, "The tone knob's dark side…", { R: "R17", C: "C10" }),
      sum("cutoff", { R: 22e3, C: 3.9e-9 }, "…and its bright side. The scoop is between the two.", { R: "R18", C: "C11" }),
      sum("transistor", { collector: 10e3, emitter: 2.2e3 }, "Q4 makes up the loss.", { collector: "R21", emitter: "R22" }),
    ],
    why: "Clip, boost, clip again. The second pair of diodes gets a wave that's already square, so the level hardly falls as a note dies away. That's the endless sustain.",
    hear: "Take D3 and D4 off and it's a rougher, louder pedal. Players have been arguing about mods like that for fifty years, and now you can hear every one.",
  }),
];
