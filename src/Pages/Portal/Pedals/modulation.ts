// Lessons on everything that moves: filters, oscillators, parts a voltage can turn, and the effects made from them.
// Each circuit comes round several times with more of it missing: one part, then a stage, then one with a value to find.

import { BOARDS } from "./boards";
import { pedal } from "./builds";
import { ARDUINO } from "./arduino";
import { COMPRESSORS } from "./compressors";
import { Lesson, Level, fromDrawing, rounds, sum } from "./lesson";
import type { Goal } from "./mark";
import type { Part } from "./parts";

const without = (parts: Part[], ...ids: string[]) => parts.filter((p) => !ids.includes(p.id));
/** The same part in the same holes with another value, or on the board after all. */
const swap = (board: Part[], id: string, value?: number): Part => {
  const p = board.find((o) => o.id === id)!;
  return value === undefined ? p : { ...p, value };
};
const withValue = (board: Part[], id: string, value: number) => board.map((p) => (p.id === id ? { ...p, value } : p));

const LOW: Goal[] = [
  { text: "1 kHz passes: within 1.5 dB", of: { gain: 1000 }, min: -1.5, max: 1.5 },
  { text: "9 kHz at least 20 dB below 1 kHz", of: { versus: [9000, 1000] }, max: -20 },
];
const HIGH: Goal[] = [
  { text: "1 kHz passes: within 1.5 dB", of: { gain: 1000 }, min: -1.5, max: 1.5 },
  { text: "80 Hz at least 15 dB below 1 kHz", of: { versus: [80, 1000] }, max: -15 },
];
const PEAK: Goal[] = [
  { text: "1.1 kHz comes out louder than it went in", of: { gain: 1100 }, min: 1 },
  { text: "300 Hz at least 12 dB below 1.1 kHz", of: { versus: [300, 1100] }, max: -12 },
  { text: "4 kHz at least 12 dB below 1.1 kHz", of: { versus: [4000, 1100] }, max: -12 },
];
const WAH: Goal[] = [
  { text: "Pedal back: picks out 500 Hz", of: { gain: 500 }, knobs: 0, min: 0 },
  { text: "Pedal forward: picks out 2.3 kHz", of: { gain: 2280 }, knobs: 1, min: 0 },
  { text: "Pedal forward: 500 Hz at least 12 dB down on that", of: { versus: [500, 2280] }, knobs: 1, max: -12 },
];

const filters: Lesson[] = [
  ...rounds("lowpass", "Low-pass filter", BOARDS.lowpass, [
    {
      task: "One resistor and one capacitor cut treble gently, 6 dB an octave. This uses two of each round an op-amp to cut twice as steeply. It's a Sallen-Key filter, and most choruses and flangers have several. One capacitor is missing: put it back.",
      goals: LOW,
      gaps: ["C4"],
      hints: ["A treble cut always needs a capacitor from the signal to ground. The signal arrives at U1's pin 5 (its + input B)."],
      sums: [sum("steep", { R: 10e3, first: 10e-9, second: 4.7e-9 }, "R is R4 and R5, first is C3 and second is C4.", { R: "R4 R5", first: "C3", second: "C4" })],
      why: "Treble escapes to ground through C4, and each resistor and capacitor pair takes off 6 dB an octave. C3 feeds the output back to the middle, which holds the level up until the cutoff, then lets go. Without it the corner would sag.",
      hear: "Slide C4 while playing: it's the darkness of a chorus pedal's delayed sound.",
    },
    {
      task: "The same filter with its whole working part missing: both resistors and both capacitors. The op-amps and their power are ready.",
      goals: LOW,
      gaps: ["R4", "R5", "C3", "C4"],
      hints: ["The signal leaves U1's pin 1, goes through one resistor to a middle point, then through the other to pin 5.", "One capacitor goes from pin 5 to ground. The other goes from pin 7, the output, back to the middle point."],
      sums: [sum("steep", { R: 10e3, first: 10e-9, second: 4.7e-9 }, "Your four parts. The bigger capacitor is the one to the output.", { R: "R4 R5", first: "C3", second: "C4" })],
      why: "Resistors in the way, capacitors to ground: treble cut. The op-amp copies its input, so nothing that comes afterwards can load the filter and move it.",
      hear: "Swap the two capacitors' values. The corner gets rounder and duller, though the cutoff formula gives the same answer.",
    },
    {
      task: "Now make it darker, for a murky vibrato: the cut should start at about 850 Hz. C3 is already bigger. Work out C4.",
      goals: [
        { text: "400 Hz passes: no more than 1.5 dB lost", of: { gain: 400 }, min: -1.5 },
        { text: "850 Hz starting to fall: 1.5 to 5 dB down", of: { gain: 850 }, min: -5, max: -1.5 },
        { text: "3.4 kHz at least 20 dB below 400 Hz", of: { versus: [3400, 400] }, max: -20 },
      ],
      change: { C3: 27e-9, C4: 12e-9 },
      gaps: ["R4", "R5", "C4"],
      find: { C4: 1e-9 },
      hints: ["Both resistors are 10 kΩ again, in the same places. Only C4's value is new, and the calculator has the other numbers."],
      sums: [sum("steep", { R: 10e3, first: 27e-9, f: 850 }, "First is C3. This works out C4.", { R: "R4 R5", first: "C3", second: "C4" })],
      why: "The cutoff depends on the two capacitors multiplied together. Keeping the first about twice the second keeps the corner neat.",
      hear: "Put it after a delay in your head: this is why old delays and choruses sound warm. It also hides the delay chip's clock noise.",
    },
  ]),
  {
    id: "resonance",
    title: "Make it whistle",
    task: "This low-pass filter has a neat, flat corner. You want a resonant one, with a bump just before the cut, like a synth or an envelope filter. What do you change?",
    parts: BOARDS.lowpass,
    goals: [{ text: "740 Hz boosted by 4 dB or more", of: { gain: 740 }, min: 4 }],
    options: [
      { text: "Make C4, to ground, bigger: 47 nF", put: [swap(BOARDS.lowpass, "C4", 47e-9)], because: "That lowers the cut but makes the corner rounder, so there's less of a bump than before." },
      { text: "Make both resistors 33 kΩ", put: [swap(BOARDS.lowpass, "R4", 33e3), swap(BOARDS.lowpass, "R5", 33e3)], because: "That moves the cut down without changing its shape." },
      { text: "Make C3, to the output, bigger: 100 nF", put: [swap(BOARDS.lowpass, "C3", 100e-9)], right: true, because: "More of the output is fed back near the cutoff, in step with the signal, so that part of the sound builds up." },
    ],
    sums: [sum("steep", { R: 10e3, first: 100e-9, second: 4.7e-9 }, "Where the bump lands. Its height comes from first ÷ second: about 2 is flat, and 20 is a strong peak.", { R: "R4 R5", first: "C3", second: "C4" })],
    why: "Resonance is feedback at one frequency. The same idea returns in the wah, the envelope filter and the flanger. Enough of it and a filter howls by itself, which makes it an oscillator.",
    hear: "Slide C3 up and down on a held chord.",
  },
  ...rounds("highpass", "High-pass filter", BOARDS.highpass, [
    {
      task: "Swap the resistors and capacitors of a low-pass filter and it cuts bass instead. This keeps mud out of choruses and phasers. One resistor is missing.",
      goals: HIGH,
      gaps: ["R5"],
      hints: ["U1's pin 5 has no steady voltage: the capacitors block it. Every op-amp input needs a path to the bias voltage, where R1 and R2 meet."],
      sums: [sum("pair", { one: 47e3, other: 100e3 }, "R4 and R5, as one resistor.", { one: "R4", other: "R5", together: "R4 R5" }),
        sum("cutoff", { R: 68.6e3, C: 10e-9 }, "R is that answer, and C is each capacitor.", { R: "R4 R5", C: "C3 C4" })],
      why: "R5 does two jobs. It's half of the filter, and it gives the op-amp's input its resting voltage. Capacitors in the way, resistors to a steady voltage: bass cut.",
      hear: "Compare with Bypass on the low strings.",
    },
    {
      task: "Again with the whole filter missing: two capacitors and two resistors.",
      goals: HIGH,
      gaps: ["C3", "C4", "R4", "R5"],
      hints: ["The same shape as the low-pass filter: two parts in a row from pin 1 to pin 5, one from the middle back to the output, and one from pin 5 to a steady voltage.", "This time the capacitors are the two in a row."],
      sums: [sum("cutoff", { R: 68.6e3, C: 10e-9 }, "The starting point of the cut, with both resistors counted.", { R: "R4 R5", C: "C3 C4" })],
      why: "One circuit, two filters. If you remember “capacitors block bass”, you can always work out which is which by looking at what's in the signal's way.",
      hear: "Slide both capacitors down to 3.3 nF for a thin, telephone-like sound.",
    },
    {
      task: "Make a tighter one for heavy riffs, cutting below about 500 Hz. The capacitors are chosen; work out R5.",
      goals: [
        { text: "2 kHz passes: within 1.5 dB", of: { gain: 2000 }, min: -1.5, max: 1.5 },
        { text: "500 Hz starting to fall: 0.5 to 5 dB down", of: { gain: 500 }, min: -5, max: -0.5 },
        { text: "120 Hz at least 18 dB below 2 kHz", of: { versus: [120, 2000] }, max: -18 },
      ],
      change: { R4: 22e3, R5: 47e3 },
      gaps: ["C3", "C4", "R5"],
      find: { R5: 1e6 },
      hints: ["The first calculator says what the two resistors must act like together: about 32 kΩ. The second turns that into R5."],
      sums: [
        sum("cutoff", { f: 500, C: 10e-9 }, "What the two resistors should act like together.", { R: "R4 R5", C: "C3 C4" }),
        sum("pair", { together: 32e3, one: 22e3 }, "One is R4 and other is R5.", { one: "R4", other: "R5", together: "R4 R5" }),
      ],
      why: "Two resistors act like the square root of their product: 22 kΩ and 47 kΩ behave like 32 kΩ.",
      hear: "Imagine this before a distortion: the palm mutes stay tight.",
    },
  ]),
  ...rounds("bandpass", "Band-pass filter", BOARDS.bandpass, [
    {
      task: "Cut the bass and the treble and what's left is a peak: one band of notes jumps out. It's the heart of a wah. The feedback resistor is missing.",
      goals: PEAK,
      gaps: ["R5"],
      hints: ["Feedback always goes from an op-amp's output to its − input."],
      sums: [sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 2.15e3 }, "C is C2 and C3, feedback is R5, and down is R4 with R3 beside it.", { C: "C2 C3", feedback: "R5", down: "R4 R3" })],
      why: "Bass can't get through the small capacitors. Treble slips round through C2 and cancels itself. In between, the feedback lets one band build up. A bigger R5 makes the peak narrower and louder.",
      hear: "Slide R5. Low values give a gentle hump, high ones a nasal honk that also sits a little lower.",
    },
    {
      task: "Now with both capacitors and the resistor to ground missing.",
      goals: PEAK,
      gaps: ["C2", "C3", "R4"],
      hints: ["All three meet where R3 brings the signal in.", "From there: one capacitor to the output, one to the − input, and the resistor to ground."],
      sums: [sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 2.15e3 }, "The peak lands at 1.1 kHz with your parts.", { C: "C2 C3", feedback: "R5", down: "R4 R3" })],
      why: "Three paths leave the middle point. The one to ground decides how much signal is left for the other two, and that's what sets the note it picks out.",
      hear: "Swap R4 for 1 kΩ, then 4.7 kΩ. The whole peak moves, like a cocked wah.",
    },
    {
      task: "Move the peak up to about 1.6 kHz, a wah parked halfway. Work out R4, the resistor to ground.",
      goals: [
        { text: "1.57 kHz comes out no quieter than it went in", of: { gain: 1570 }, min: 0 },
        { text: "700 Hz at least 12 dB below it", of: { versus: [700, 1570] }, max: -12 },
      ],
      change: { R4: 1e3 },
      gaps: ["R4", "C2", "C3"],
      find: { R4: 10e3 },
      hints: ["Only R4 changes. Higher notes need a smaller resistor."],
      sums: [sum("peaked", { C: 4.7e-9, feedback: 470e3, f: 1570 }, "Down is R4.", { C: "C2 C3", feedback: "R5", down: "R4" })],
      why: "One resistor moves the peak, and its height stays the same. That makes it the ideal thing to turn into a knob, or to let something else turn for you.",
      hear: "Sweep R4 with its slider: you're playing a wah.",
    },
  ]),
  ...rounds("wah", "Wah", BOARDS.wah, [
    {
      task: "To make a fixed value variable, swap the resistor for a pot wired with two of its legs. Here R4 only sets the top limit. Add the pedal's pot so the peak can move.",
      goals: WAH,
      gaps: ["VR1"],
      hints: ["The pot goes between R4's free end and ground, so that together they replace the old resistor."],
      sums: [
        sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 470 }, "Pedal forward: the pot is 0 Ω, so only R4 is left.", { C: "C2 C3", feedback: "R5", down: "R4" }),
        sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 9.5e3 }, "Pedal back: 10 kΩ and R4, with R3 beside them.", { C: "C2 C3", feedback: "R5", down: "VR1 R4 R3" }),
      ],
      why: "A small fixed resistor in series with a pot sets the end of its travel. You'll see this pair in nearly every Speed, Depth and Drive knob: it stops the value from reaching zero.",
      hear: "Rock the Pedal knob while a chord rings.",
    },
    {
      task: "Now the pot, its limiting resistor and both capacitors are gone.",
      goals: WAH,
      gaps: ["VR1", "R4", "C2", "C3"],
      hints: ["It's the band-pass filter again. Only the path to ground is new: a resistor, then the pot."],
      sums: [sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 470 }, "Try 470 Ω, then 9.5k for the other end.", { C: "C2 C3", feedback: "R5", down: "R4" })],
      why: "Any filter becomes an effect as soon as something can move it. Your foot does it here. Next: circuits that move it by themselves.",
      hear: "Change the pot's taper between C and B. With B all the action is crowded at one end.",
    },
    {
      task: "This wah is too shrill with the pedal forward. Make it stop at about 1.6 kHz by working out R4.",
      goals: [
        { text: "Pedal back: picks out 490 Hz", of: { gain: 490 }, knobs: 0, min: -1 },
        { text: "Pedal forward: picks out 1.57 kHz", of: { gain: 1570 }, knobs: 1, min: 0 },
      ],
      change: { R4: 1e3 },
      gaps: ["VR1", "R4"],
      find: { R4: 100 },
      hints: ["With the pedal forward the pot is 0 Ω, so R4 alone sets the note."],
      sums: [sum("peaked", { C: 4.7e-9, feedback: 470e3, f: 1570 }, "Down is R4, with the pot at 0 Ω.", { C: "C2 C3", feedback: "R5", down: "R4" })],
      why: "Choose the fixed resistor for one end of the range and the pot for the other. That's how every range on a pedal is set.",
      hear: "Try 220 Ω for a wider sweep.",
    },
  ]),
  fromDrawing("draw-lowpass", "Read it, build it: the filter in every chorus", BOARDS.lowpass, {
    task: "The two-capacitor low-pass filter again, from nothing but its drawing. Two of the parts look alike and do opposite things: one capacitor goes to ground, the other back to the output. U1's first half is legs 1, 2 and 3 (output, −, +), the second is 7, 6 and 5. Leg 8 is +9 V and leg 4 is ground.",
    goals: LOW,
    hints: [
      "Both halves of U1 are copiers: leg 1 is joined to leg 2, and leg 7 to leg 6.",
      "From leg 1: R4, then R5, to leg 5. C4 goes from leg 5 to ground.",
      "C3 is the odd one. It goes from the middle, between R4 and R5, to the output on leg 7.",
    ],
    sums: [sum("steep", { R: 10e3, first: 10e-9, second: 4.7e-9 }, "R is R4 and R5, first is C3 and second is C4.", { R: "R4 R5", first: "C3", second: "C4" })],
    why: "You'll meet this shape everywhere: before a delay chip to keep out what it can't handle, and after it to hide its clock. Learn to spot a capacitor that goes back to an op-amp's output.",
    hear: "Open the Boss CE-2 in the Workshop and look for it. There it's done with a transistor in place of the op-amp.",
  }),
  fromDrawing("draw-vox", "Read it, build it: Vox wah", pedal("Vox V847 Wah"), {
    task: "The original wah, from before op-amps were cheap: two transistors and a coil. The coil, L1, and one capacitor pick out a note, and the pedal changes how big that capacitor seems. The coil is drawn as a row of loops.",
    goals: [
      { text: "One end of the pedal: 2.2 kHz at least 12 dB above 450 Hz", of: { versus: [2200, 450] }, knobs: 0, min: 12 },
      { text: "The other end: 450 Hz at least 15 dB above 2.2 kHz", of: { versus: [450, 2200] }, knobs: 1, min: 15 },
      { text: "Q2's emitter rests at 2.5 to 4.5 V", of: { dc: ["Q2", 2] }, min: 2.5, max: 4.5 },
    ],
    hints: [
      "Q1 is a booster: R3 above its collector, R4 below its emitter, and the guitar at its base through R1 and C1.",
      "L1 and R7 sit side by side. One end meets R5, R6 and C2; the other meets R2 and C5.",
      "Q1's collector feeds the output through C3. The pot goes from the output to ground.",
      "The pot's wiper goes through C4 to Q2's base. Q2 is a buffer, and C5 takes its emitter back to the coil: that's the loop.",
    ],
    sums: [sum("reactance", { f: 450, C: 10e-9 }, "What a 450 Hz note meets in C5. The coil and C5 fight over which notes get through.", { C: "C5" })],
    why: "When Q2 pushes the far end of C5 along with the signal, the capacitor has to work harder, so it acts like a bigger one and the peak moves down. The pedal sets how hard it pushes.",
    hear: "Rock the pedal in time with the playing. Then change C5: smaller moves the whole sweep up, for bass players the other way.",
  }),
];

const TRIANGLE: Goal[] = [
  { text: "Goes up and down 2.5 to 3.5 times a second", of: { rate: ["U1", 6] }, min: 2.5, max: 3.5 },
  { text: "Swings 4 to 6 V", of: { swing: ["U1", 6] }, min: 4, max: 6 },
];
const SPEED: Goal[] = [
  { text: "Speed up: at least 8 times a second", of: { rate: ["U1", 6] }, knobs: 1, min: 8 },
  { text: "Speed down: under 2 a second, but still moving", of: { rate: ["U1", 6] }, knobs: 0, min: 0.3, max: 2 },
];
const SMOOTH: Goal[] = [{ text: "Goes up and down 2.5 to 5 times a second", of: { rate: ["U1", 5] }, min: 2.5, max: 5 }];
const slowBlinker = withValue(BOARDS.blinker, "C2", 1e-6);

const oscillators: Lesson[] = [
  ...rounds("square", "Square-wave oscillator", BOARDS.blinker, [
    {
      task: "An oscillator makes a voltage that moves by itself. This one flips between high and low. It's running at an audible speed so you can hear it, but one resistor is missing and it's stuck.",
      goals: [{ text: "Buzzes at 380 to 560 Hz", of: { rate: ["U1", 5] }, min: 380, max: 560 }],
      gaps: ["R5"],
      hints: ["The capacitor C2 needs something to fill it from the op-amp's output."],
      sums: [sum("square", { R: 100e3, C: 10e-9 }, "R is R5 and C is C2.", { R: "R5", C: "C2" })],
      why: "R3 and R4 feed the output back to the + input, so the op-amp snaps fully high or fully low. C2 fills through R5 until it passes the + input, then the output flips and C2 empties again, for ever.",
      hear: "Press Play: the buzz is the oscillator, mixed in quietly beside your guitar. Slide R5 to tune it.",
    },
    {
      task: "All three resistors are missing now. Two make it snap, and one sets the speed.",
      goals: [{ text: "Buzzes at 380 to 560 Hz", of: { rate: ["U1", 5] }, min: 380, max: 560 }],
      gaps: ["R3", "R4", "R5"],
      hints: ["Feedback to the + input makes it snap: one resistor from the output to pin 3, and one from pin 3 to the bias voltage where R1 and R2 meet.", "The third goes from the output to pin 2, where the capacitor is."],
      sums: [sum("square", { R: 100e3, C: 10e-9 }, "R is the resistor that fills the capacitor.", { R: "R5", C: "C2" })],
      why: "Feedback to the − input calms an op-amp down. Feedback to the + input makes it run away to one side. An oscillator is that, plus a delay that keeps changing its mind.",
      hear: "Watch U1 pin 6 and pin 2 with the Scope's probe: a square, and the capacitor chasing it.",
    },
    {
      task: "Slow it right down to about 4.5 flips a second. That's an LFO, a low-frequency oscillator: too slow to hear, but right for moving a sound. Work out the capacitor.",
      goals: [{ text: "Flips 3.5 to 6 times a second", of: { rate: ["U1", 5] }, min: 3.5, max: 6 }],
      change: { C2: 1e-6 },
      gaps: ["C2", "R5"],
      find: { C2: 100e-9 },
      hints: ["A hundred times slower needs a hundred times the capacitor."],
      sums: [sum("square", { R: 100e3, rate: 4.5 }, "R is R5.", { R: "R5", C: "C2" })],
      why: "Nothing changed but the speed. The same circuit is a synth voice at 450 Hz and a tremolo's engine at 4.5 Hz.",
      hear: "You'll only hear faint ticks now. Watch pin 6 with the Scope's probe instead.",
    },
  ]),
  {
    id: "lfo-speed",
    title: "Twice as fast",
    task: "This LFO flips about 4.5 times a second. Which change makes it twice as fast?",
    parts: slowBlinker,
    goals: [{ text: "Flips 7.5 to 11 times a second", of: { rate: ["U1", 5] }, min: 7.5, max: 11 }],
    options: [
      { text: "C2 from 1 µF to 2.2 µF", put: [swap(slowBlinker, "C2", 2.2e-6)], because: "A bigger capacitor takes longer to fill, so it's slower." },
      { text: "R5 from 100 kΩ to 47 kΩ", put: [swap(slowBlinker, "R5", 47e3)], right: true, because: "Half the resistance fills the capacitor in half the time." },
      { text: "R3 from 100 kΩ to 47 kΩ", put: [swap(slowBlinker, "R3", 47e3)], because: "R3 sets how far C2 must go before the flip. A smaller R3 makes it go further, so this is slower." },
    ],
    sums: [sum("square", { R: 100e3, C: 1e-6 }, "R is R5 and C is C2. R3 isn't in this formula: it only holds while R3 and R4 are equal.", { R: "R5", C: "C2" })],
    why: "Speed is always resistance × capacitance. The Speed knob on a pedal is a pot standing in for this resistor.",
    hear: "Slide R5 and watch the Scope.",
  },
  ...rounds("triangle", "Triangle LFO", BOARDS.triangle, [
    {
      task: "A square wave jumps. For a smooth sweep you want a triangle: one op-amp flips, and the other turns that into a steady ramp. The ramp's capacitor is missing.",
      goals: TRIANGLE,
      gaps: ["C20"],
      hints: ["A ramp maker (an integrator) has a capacitor where an amplifier has its feedback resistor: from output to − input."],
      sums: [sum("triangle", { R: 470e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "R is R22, C is C20, square is R21 and ramp is R20.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "R22 feeds a steady current into C20, so the output climbs in a straight line. When it has gone far enough the first op-amp flips, the current reverses, and it comes back down.",
      hear: "Probe U1 pin 7 on the Scope, then pin 1. One op-amp makes the triangle and the other the square.",
    },
    {
      task: "The ramp's capacitor and the two resistors that decide when to flip are missing.",
      goals: TRIANGLE,
      gaps: ["C20", "R20", "R21"],
      hints: ["Pin 3 is where the decision is made. It hears from both outputs, through one resistor each.", "The bigger resistor comes from the square (pin 1), the smaller from the triangle (pin 7)."],
      sums: [sum("triangle", { R: 470e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "Try swapping square and ramp to see how the speed changes.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "The two resistors set how far the triangle must climb to win the argument at pin 3. Their ratio is the size of the swing.",
      hear: "Slide R20: a smaller one gives a smaller, faster triangle.",
    },
    {
      task: "Set this LFO for a tremolo, about 6.4 times a second. Work out R22.",
      goals: [{ text: "Goes up and down 5.5 to 7.5 times a second", of: { rate: ["U1", 6] }, min: 5.5, max: 7.5 }],
      change: { R22: 220e3 },
      gaps: ["R20", "R21", "R22", "C20"],
      find: { R22: 1e6 },
      hints: ["R22 goes from the square (pin 1) to the second op-amp's − input (pin 6)."],
      sums: [sum("triangle", { rate: 6.4, C: 220e-9, square: 100e3, ramp: 82e3 }, "R is R22.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "R22 sets the current and C20 stores it, so either changes the speed without touching the size of the swing. That's what makes this the most used LFO in pedals.",
      hear: "Useful speeds: chorus 0.5 to 1 a second, phaser 0.2 to 3, tremolo 3 to 8.",
    },
  ]),
  ...rounds("speed", "Speed knob", BOARDS.speed, [
    {
      task: "Turn the LFO's speed into a knob. The pot goes in series with R22, which sets the fastest speed.",
      goals: SPEED,
      gaps: ["VR1"],
      hints: ["The gap is between R22 and U1's pin 6."],
      sums: [
        sum("triangle", { R: 100e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "Knob up: only R22 is left.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
        sum("triangle", { R: 1.1e6, C: 220e-9, square: 100e3, ramp: 82e3 }, "Knob down: the whole pot and R22.", { R: "VR1 R22", C: "C20", square: "R21", ramp: "R20" }),
      ],
      why: "It's the wah's trick again: fixed resistor for one end of the range, pot for the other. A reverse audio taper spreads the speeds evenly, as you hear them.",
      hear: "Sweep the Speed knob while probing pin 7 on the Scope.",
    },
    {
      task: "The pot, its limiting resistor and the capacitor are missing.",
      goals: SPEED,
      gaps: ["VR1", "R22", "C20"],
      hints: ["From the square (pin 1), through both resistances one after the other, to pin 6. The capacitor goes from pin 7 back to pin 6."],
      sums: [sum("triangle", { R: 100e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "Try 1.1M for the slow end.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "You can now build a variable LFO, which is half of every modulation pedal.",
      hear: "Change the pot to B (linear): it stays slow for most of the travel, then races at the very end.",
    },
    {
      task: "Now limit it for a chorus: no faster than about 6.4 a second with the knob up. Work out R22.",
      goals: [
        { text: "Speed up: 5.5 to 7.5 a second", of: { rate: ["U1", 6] }, knobs: 1, min: 5.5, max: 7.5 },
        { text: "Speed down: under 1.6 a second", of: { rate: ["U1", 6] }, knobs: 0, min: 0.3, max: 1.6 },
      ],
      change: { R22: 220e3 },
      gaps: ["VR1", "R22", "R20", "R21"],
      find: { R22: 22e3 },
      hints: ["With the knob up the pot is 0 Ω, so R is R22 alone."],
      sums: [sum("triangle", { rate: 6.4, C: 220e-9, square: 100e3, ramp: 82e3 }, "R is R22 with the knob fully up.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "Set the fast end with the resistor first, then pick a pot big enough for the slow end.",
      hear: "Try a 470 kΩ pot and see what you lose.",
    },
  ]),
  ...rounds("sine", "Phase-shift oscillator", BOARDS.sine, [
    {
      task: "One op-amp, three capacitors and no flipping: a smoother wave, as in the Diode Tremolo and older valve amps. The feedback resistor, which gives it its gain, is missing.",
      goals: SMOOTH,
      gaps: ["R6"],
      hints: ["From the output to the − input, as in any amplifier."],
      sums: [
        sum("sine", { R: 100e3, C: 150e-9 }, "Every R and C in the chain is the same.", { R: "R3 R4 R5", C: "C2 C3 C4" }),
        sum("divider", { top: 4.7e6, bottom: 100e3 }, "The three steps lose nearly all of the signal, so the op-amp must make it at least 29 times bigger again. 4.7 MΩ over 100 kΩ is 47 times.", { top: "R6", bottom: "R5" }),
      ],
      why: "Each capacitor and resistor shifts the wave by a third of a half-turn. After three it's upside down, the op-amp turns it over again, and it arrives back in step with itself.",
      hear: "Probe U1 pin 6: rounded where the triangle was pointed.",
    },
    {
      task: "The three capacitors and the feedback resistor are missing.",
      goals: SMOOTH,
      gaps: ["C2", "C3", "C4", "R6"],
      hints: ["The capacitors make a chain from the output (pin 6). Each one ends where a 100 kΩ resistor begins.", "The last 100 kΩ (R5) leads into pin 2."],
      sums: [sum("sine", { R: 100e3, C: 150e-9 }, "Your three capacitors with the three 100 kΩ resistors.", { R: "R3 R4 R5", C: "C2 C3 C4" })],
      why: "Any amplifier whose output comes back to its input in step, and strongly enough, will oscillate. It's the same reason a guitar feeds back in front of an amp.",
      hear: "Slide one capacitor: the speed changes even though the other two stay put.",
    },
  ]),
  {
    id: "still",
    title: "Why won't it start?",
    task: "This phase-shift oscillator is wired correctly and has power, but it just sits there. What wakes it up?",
    parts: withValue(BOARDS.sine, "R6", 1e6),
    goals: [{ text: "Goes up and down at least twice a second", of: { rate: ["U1", 5] }, min: 2 }],
    options: [
      { text: "Bigger capacitors: 1 µF each", put: ["C2", "C3", "C4"].map((id) => swap(BOARDS.sine, id, 1e-6)), because: "That would make it slower, if it were running. The size of the feedback is the problem." },
      { text: "More feedback gain: R6 from 1 MΩ to 4.7 MΩ", put: [swap(BOARDS.sine, "R6")], right: true, because: "The chain passes on only 1/29 of the wave. With a gain of 10 it dies away; with 47 it grows until it fills the supply." },
      { text: "Less: R6 to 100 kΩ", put: [swap(BOARDS.sine, "R6", 100e3)], because: "It needed a gain of 29 and now has 1, so any wobble dies at once." },
    ],
    sums: [sum("opamp", { feedback: 1e6, ground: 100e3 }, "Roughly: R6 and R5. It needs to be over 29.", { feedback: "R6", ground: "R5" })],
    why: "Two rules for every oscillator: the feedback must come back in step, and it must come back at least as big as it left. Real tremolos that stop working at slow speeds have usually lost a little gain.",
    hear: "Slide R6 slowly up from 1 MΩ with the Scope on pin 6 and find the point where it starts.",
  },
  fromDrawing("draw-blinker", "Read it, build it: the simplest oscillator", BOARDS.blinker, {
    task: "One op-amp, three resistors and a capacitor, and it never sits still. It has two loops: one goes to the + input and one to the − input. Your guitar isn't used here, except as a place to plug in: listen to the tone it makes. U1's legs are 2 (−), 3 (+), 6 (output), 7 (+9 V) and 4 (ground).",
    goals: [
      { text: "Flips 350 to 550 times a second", of: { rate: ["U1", 5] }, min: 350, max: 550 },
      { text: "Swings 5 V or more", of: { swing: ["U1", 5] }, min: 5 },
    ],
    hints: [
      "R3 goes from leg 6 to leg 3, where R4 also meets it from the half-battery point.",
      "R5 goes from leg 6 to leg 2, and C2 goes from leg 2 to ground.",
      "C9 and R9 only bring the tone out, quietly.",
    ],
    sums: [sum("square", { R: 100e3, C: 10e-9 }, "R5 and C2.", { R: "R5", C: "C2" })],
    why: "R3 makes the output stick at one end. C2 fills slowly through R5 until it passes the + input, and then everything flips over and it empties again.",
    hear: "Swap C2 for 1 µF and it's slow enough to see in the Scope: the same circuit is a tone or an LFO.",
  }),
  fromDrawing("draw-triangle", "Read it, build it: a triangle LFO", BOARDS.triangle, {
    task: "The heart of nearly every modulation pedal. Two op-amps in a ring: one makes a ramp, the other decides when to turn round. Look for the capacitor in a feedback loop, which is always a ramp. Legs 1, 2, 3 are one half of U1 (output, −, +), legs 7, 6, 5 the other.",
    goals: TRIANGLE,
    hints: [
      "The half with a capacitor from its output back to its − input makes the ramp. Its + input goes to the half-battery point.",
      "The other half has no capacitor. Two resistors meet at its + input: one from its own output, one from the ramp's output.",
      "R22 closes the ring: from the square output to the ramp's − input.",
    ],
    sums: [sum("triangle", { R: 470e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "R22 and C20 set the speed. R21 and R20 set how far it goes.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
    why: "A steady current into a capacitor makes a straight line. The second op-amp watches it and reverses the current at each end.",
    hear: "Open the Boss CE-2, the DOD FX75 or the MN3207 Chorus and find this ring in the drawing. Once you see it, you can ignore that corner of the page.",
  }),
];

const LAMP: Goal[] = [
  { text: "Brightness down: no more than 2 dB lost", of: { gain: 1000 }, knobs: 0, min: -2 },
  { text: "Brightness up: at least 30 dB quieter", of: { gain: 1000 }, knobs: 1, max: -30 },
];
const FET: Goal[] = [
  { text: "0 V on the gate: no more than 2 dB lost", of: { gain: 1000 }, knobs: 0, min: -2 },
  { text: "4.5 V on the gate: at least 30 dB quieter", of: { gain: 1000 }, knobs: 1, max: -30 },
];
const OTA: Goal[] = [
  { text: "Knob down: silent (below −50 dB)", of: { gain: 1000 }, knobs: 0, max: -50 },
  { text: "Knob up: about as loud as the guitar (−1 to +4 dB)", of: { gain: 1000 }, knobs: 1, min: -1, max: 4 },
];

const variable: Lesson[] = [
  ...rounds("vactrol", "Light and a light cell", BOARDS.lamp, [
    {
      task: "An LFO makes a voltage, but it can't turn a knob. This part can: an LED shining on a resistor that falls with light. The pot stands in for the LFO. Add the LED's resistor.",
      goals: LAMP,
      gaps: ["R1"],
      hints: ["An LED straight across a supply burns out. Its resistor goes between the pot's wiper and the LED's anode."],
      sums: [
        sum("led", { volts: 9, R: 2.2e3 }, "With the pot fully up. R is R1.", { volts: "BAT1", R: "R1", current: "VT1" }),
        sum("divider", { top: 107e3, bottom: 1e3 }, "The signal: R2 and the pickup are the top, and the light cell is the bottom. Try 1M for darkness.", { top: "IN1 R2", bottom: "VT1" }),
      ],
      why: "It's the voltage divider from the very first lesson, with a bottom resistor that light can change. The signal and the control never touch, so nothing leaks between them.",
      hear: "Turn the Brightness knob while playing. Now imagine an LFO doing it.",
    },
    {
      task: "The LED's resistor, the signal's resistor and the optocoupler are missing.",
      goals: LAMP,
      gaps: ["R1", "R2", "VT1"],
      hints: ["The LED half: wiper, resistor, anode, and cathode to ground.", "The light cell half: guitar, big resistor, output, and the cell from there to ground."],
      sums: [sum("divider", { top: 107e3, bottom: 1e3 }, "The bigger the top resistor, the deeper the cut.", { top: "IN1 R2", bottom: "VT1" })],
      why: "This is the Uni-Vibe's and the Harmonic Tremolo's way of turning things. The cell reacts slowly, especially as it goes dark, which rounds off the movement and gives those pedals their throb.",
      hear: "Put the cell in the signal's way instead, and the resistor to ground, and light makes it louder.",
    },
    {
      task: "This LED is far too dim. Work out a resistor that gives it 2 mA with 9 V behind it.",
      goals: LAMP,
      change: { R1: 3.9e3 },
      gaps: ["R1", "VT1"],
      find: { R1: 1e6 },
      hints: ["The LED keeps about 1.7 V for itself. The resistor gets the rest."],
      sums: [sum("led", { volts: 9, current: 2e-3 }, "R is R1.", { volts: "BAT1", R: "R1", current: "VT1" })],
      why: "Brightness follows current, and current is (supply − LED) ÷ R. It's Ohm's law with 1.7 V taken off first.",
      hear: "Slide R1 up with the knob full: the dimmer the LED, the less it can turn down.",
    },
  ]),
  ...rounds("jfet", "A transistor as a resistor", BOARDS.fet, [
    {
      task: "A JFET can be a resistor whose value is set by the voltage on its gate. That's how a Phase 90 sweeps. Put the JFET in.",
      goals: FET,
      gaps: ["J1"],
      hints: ["Drain to the signal, source to the bias voltage, and gate to R5. Check the leg order when you click it."],
      sums: [sum("divider", { top: 54e3, bottom: 300 }, "R4 and the pickup are the top. Turned hard on, the JFET is a few hundred ohms.", { top: "IN1 R4", bottom: "J1" })],
      why: "With the gate at the same voltage as the source it conducts well. Pull the gate a volt or two below and it pinches off until it's as good as absent.",
      hear: "Sweep the Volts knob: all the change happens in a small part of the travel. That's why phasers have a trimmer inside.",
    },
    {
      task: "The JFET, the resistor it works against and the one that feeds its gate are missing.",
      goals: FET,
      gaps: ["J1", "R4", "R5"],
      hints: ["The middle-sized resistor goes in the signal's way. The 1 MΩ goes from the pot's wiper to the gate.", "The JFET joins the signal after that resistor to the bias voltage."],
      sums: [sum("divider", { top: 54e3, bottom: 300 }, "The same divider as the light cell's.", { top: "IN1 R4", bottom: "J1" })],
      why: "The gate takes no current, so 1 MΩ costs nothing and keeps the signal from leaking into the control. A JFET is fast and cheap, but distorts with loud signals, so keep them small.",
      hear: "Turn the guitar level up to 1000 mV with the knob in the middle and listen to it break up.",
    },
  ]),
  ...rounds("ota", "An amplifier with a volume pin", BOARDS.ota, [
    {
      task: "An OTA is an amplifier whose strength is set by a current into one pin. It's used in the Small Stone and in ring modulators. The resistor that sets the current is missing.",
      goals: OTA,
      gaps: ["R5"],
      hints: ["From the pot's wiper to U1's pin 5. Never without a resistor: too much current kills the chip."],
      sums: [
        sum("ohm", { volts: 8.3, ohms: 47e3 }, "Pin 5 sits about 0.7 V above ground, so 8.3 V is left across R5.", { volts: "R5", ohms: "R5", current: "R5" }),
        sum("ota", { current: 177e-6, load: 18e3, shrink: 48 }, "Load is R6 with R7 beside it. R3 and R4 shrink the signal 48 times, as the chip only handles about 20 mV.", { current: "R5", load: "R6 R7", shrink: "R3 R4" }),
      ],
      why: "Gain follows current in a straight line, down to silence. A voltage and one resistor become a volume control with a range the other two can't match.",
      hear: "Sweep the Level knob: smooth all the way, unlike the JFET.",
    },
    {
      task: "All the resistors that set the gain are missing: the shrinking pair, the load and the current.",
      goals: OTA,
      gaps: ["R3", "R4", "R5", "R6"],
      hints: ["R3 and R4 are a divider into pin 2: the big one from the signal, the 1 kΩ to the bias voltage.", "The 22 kΩ load goes from pin 6 to the bias voltage. The other 47 kΩ goes from the pot to pin 5."],
      sums: [sum("ota", { current: 177e-6, load: 18e3, shrink: 48 }, "Your parts, with the knob up.", { current: "R5", load: "R6 R7", shrink: "R3 R4" })],
      why: "The output is a current, so it means nothing until a resistor turns it into a voltage. Shrink, control, then grow again: that's the recipe for every OTA.",
      hear: "Slide R4 up. It gets louder, then dirty.",
    },
    {
      task: "Set the current for a gain of about 1.3 with the knob up. The calculator says 177 µA. Work out R5.",
      goals: OTA,
      gaps: ["R5", "R6"],
      find: { R5: 1e6 },
      hints: ["Ohm's law, with the 8.3 V that's left after pin 5 takes its 0.7 V."],
      sums: [sum("ota", { gain: 1.3, load: 18e3, shrink: 48 }, "The current this gain needs.", { current: "R5", load: "R6 R7", shrink: "R3 R4" }), sum("ohm", { volts: 8.3, current: 177e-6 }, "Ohms is R5.", { volts: "R5", ohms: "R5", current: "R5" })],
      why: "Work backwards from the sound you want: gain, then current, then resistor. Most design goes in this direction.",
      hear: "Halve R5 and it's 6 dB louder.",
    },
  ]),
  {
    id: "ota-louder",
    title: "Twice the strength",
    task: "The OTA's knob is full up and you want it about twice as loud (6 dB more). What do you change?",
    parts: BOARDS.ota,
    goals: [{ text: "Knob up: at least 5 dB louder than the guitar", of: { gain: 1000 }, knobs: 1, min: 5 }],
    options: [
      { text: "The load, R6, to 10 kΩ", put: [swap(BOARDS.ota, "R6", 10e3)], because: "The output is a current. A smaller load turns it into less voltage, so it's quieter." },
      { text: "The current resistor, R5, to 22 kΩ", put: [swap(BOARDS.ota, "R5", 22e3)], right: true, because: "Twice the current, twice the strength." },
      { text: "The shrinking resistor, R4, to 470 Ω", put: [swap(BOARDS.ota, "R4", 470)], because: "That shrinks the signal more before it gets to the chip." },
    ],
    sums: [sum("ota", { current: 177e-6, load: 18e3, shrink: 48 }, "Try doubling the current, or halving the load.", { current: "R5", load: "R6 R7", shrink: "R3 R4" })],
    why: "Current is the control, so anything that can push a current can play this amplifier: a knob, an LFO, or your picking.",
    hear: "Three ways to let a voltage turn something: light cell (smooth and slow), JFET (cheap and fast, touchy), OTA (wide and precise, needs care).",
  },
  fromDrawing("draw-lamp", "Read it, build it: a volume knob made of light", BOARDS.lamp, {
    task: "Two circuits that never touch. On one side a knob dims an LED; on the other the guitar passes a light cell. The part that joins them, VT1, is both in one case: legs 1 and 2 are the LED, legs 3 and 4 the cell.",
    goals: LAMP,
    hints: [
      "The LED's side: the pot goes across the battery, and its wiper goes through R1 to the LED. The LED's other end goes to ground.",
      "The guitar's side: R2 goes to the output, and the cell goes from the output to ground.",
    ],
    sums: [
      sum("led", { volts: 9, R: 2.2e3 }, "Brightness right up.", { volts: "BAT1", R: "R1", current: "VT1" }),
      sum("divider", { top: 100e3, bottom: 1e3 }, "R2 over the cell when it's well lit.", { top: "R2", bottom: "VT1" }),
    ],
    why: "It's the first lesson's volume control, with light in place of a hand on the lower resistor. As the two sides aren't joined, nothing from the LFO can leak into the sound.",
    hear: "Uni-Vibes and many amp tremolos work this way. The cell is slow to go dark, and that lazy fall is part of their sound.",
  }),
  fromDrawing("draw-ota", "Read it, build it: an amplifier with a volume pin", BOARDS.ota, {
    task: "The CA3080 looks like an op-amp but has an extra input, leg 5: the more current goes in, the more it amplifies. Its other legs are 2 (−), 3 (+), 6 (output), 7 (+9 V) and 4 (ground). There's no loop back from output to input.",
    goals: OTA,
    hints: [
      "R3 and R4 shrink the guitar before it reaches leg 2. Leg 3 goes to the half-battery point.",
      "The pot goes across the battery, and its wiper feeds leg 5 through R5.",
      "R6 goes from leg 6 to the half-battery point. It turns the chip's current into a voltage.",
    ],
    sums: [
      sum("divider", { top: 47e3, bottom: 1e3 }, "R3 and R4: this chip only stays clean with a few hundredths of a volt.", { top: "R3", bottom: "R4" }),
      sum("ota", { current: 178e-6, load: 22e3, shrink: 55 }, "With Level up. The shrink is R3, R4 and the pickup together.", { load: "R6", shrink: "IN1 R3 R4" }),
    ],
    why: "Any circuit that can make a current can now turn the volume: an LFO makes it a tremolo, and the guitar's own loudness makes it a compressor. The Dyna Comp is exactly that.",
    hear: "Put a second one side by side in your mind, each fed by an opposite LFO, and you have a panner.",
  }),
];

const TREM: Goal[] = [
  { text: "Depth up: at least 8 dB up and down", of: { moves: 500 }, knobs: { VR1: 1 }, min: 8 },
  { text: "Comes and goes 3.5 to 7 times a second", of: { pulses: 500 }, knobs: { VR1: 1 }, min: 3.5, max: 7 },
  { text: "Depth down: no more than 4 dB", of: { moves: 500 }, knobs: { VR1: 0 }, max: 4 },
];

const tremolo: Lesson[] = [
  ...rounds("tremolo", "Tremolo", BOARDS.tremolo, [
    {
      task: "Everything you need is here: a triangle LFO, and a light cell that turns the signal down. They just aren't joined. Connect the LFO to the LED.",
      goals: TREM,
      gaps: ["R3"],
      hints: ["The LFO's triangle comes out of U1's pin 7. The LED always needs a resistor."],
      sums: [
        sum("triangle", { R: 270e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "The LFO on the board.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
        sum("divider", { top: 4.7e3, bottom: 2.2e3 }, "R3 and R5 pass on a third of the LFO's voltage. The LED needs 1.7 V, so it only lights near the top of each swing.", { top: "R3", bottom: "R5" }),
      ],
      why: "LFO, then something it can turn, then the signal. Every pedal from here on has those three blocks; only the middle one and what it's connected to will change.",
      hear: "Turn Depth up and down. Then change R22 for the speed.",
    },
    {
      task: "Now the whole part that does the turning is missing: the LED's two resistors, the optocoupler, and the signal's resistor.",
      goals: TREM,
      gaps: ["R3", "R5", "VT1", "R4"],
      hints: ["The LED half: pin 7, resistor, anode. The smaller resistor goes from the anode to ground.", "The cell half: guitar, 100 kΩ, output, then the cell from the output to the Depth pot."],
      sums: [sum("divider", { top: 107e3, bottom: 8.2e3 }, "The signal with the cell lit. Add the Depth pot's 100 kΩ to the bottom to see why it gets shallower.", { top: "IN1 R4", bottom: "VT1" })],
      why: "The Depth pot sits in the cell's path to ground. The more of it there is, the less the cell can pull the signal down. To make an effect adjustable, put a pot in the path that does the work.",
      hear: "Slide R4: smaller makes a gentler tremolo.",
    },
    {
      task: "The LFO is missing, along with the optocoupler. And this time make it a slow one: about 2.8 a second. Work out R22.",
      goals: [
        { text: "Depth up: at least 8 dB up and down", of: { moves: 500 }, knobs: { VR1: 1 }, min: 8 },
        { text: "Comes and goes 2 to 3.4 times a second", of: { pulses: 500 }, knobs: { VR1: 1 }, min: 2, max: 3.4 },
      ],
      change: { R22: 470e3 },
      gaps: ["R20", "R21", "R22", "C20", "VT1"],
      find: { R22: 22e3 },
      hints: ["Two resistors meet at pin 3: 100 kΩ from the square (pin 1), 82 kΩ from the triangle (pin 7).", "R22 goes from pin 1 to pin 6, and the capacitor from pin 6 to pin 7."],
      sums: [sum("triangle", { rate: 2.8, C: 220e-9, square: 100e3, ramp: 82e3 }, "R is R22.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "You've put back an LFO from memory and tuned it. That block is the same in the next three pedals.",
      hear: "Slow and deep suits ballads. Fast and shallow is surf.",
    },
    {
      task: "Everything but the power, the bias and the jacks. The wires are still there to guide you.",
      goals: TREM,
      gaps: ["U1", "R20", "R21", "R22", "C20", "R3", "R5", "VT1", "VR1", "R4"],
      hints: ["Start with the chip, then the LFO, then the LED, then the signal's path.", "Check each block before going on: hover pin 7 to see the LFO moving, then watch the light cell's resistance."],
      sums: [
        sum("triangle", { R: 270e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "The LFO.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
        sum("led", { volts: 2.2, R: 1.5e3 }, "The LED at the top of a swing: R3 and R5 act like 2.2 V behind 1.5 kΩ.", { volts: "R3 R5", R: "R3 R5", current: "VT1" }),
      ],
      why: "That's a complete tremolo, from three blocks you understand.",
      hear: "Save it to your pedals and compare it with the Diode Tremolo in the Workshop.",
    },
  ]),
  {
    id: "deeper",
    title: "Why so shallow?",
    task: "The LED here is joined to the LFO through R3 alone, and the tremolo is weak. The light cell is slow to go dark. What gives it a real throb?",
    parts: without(BOARDS.tremolo, "R5"),
    goals: [{ text: "At least 12 dB up and down", of: { moves: 500 }, knobs: 1, min: 12 }],
    options: [
      { text: "A brighter LED: R3 to 1 kΩ", put: [swap(BOARDS.tremolo, "R3", 1e3)], because: "Brighter makes the quiet part quieter, but the LED still never goes out for long, so the loud part gets quieter too." },
      { text: "2.2 kΩ from the LED to ground", put: [swap(BOARDS.tremolo, "R5")], right: true, because: "Now the LED only lights near the top of each swing. The cell has most of the cycle to go dark, so the sound can come all the way back." },
      { text: "A dimmer LED: R3 to 22 kΩ", put: [swap(BOARDS.tremolo, "R3", 22e3)], because: "Louder overall, but the LED is lit for just as much of the cycle, so the movement is no deeper." },
    ],
    sums: [
      sum("divider", { top: 4.7e3, bottom: 2.2e3 }, "The share of the LFO's voltage that gets to the LED with 2.2 kΩ to ground.", { top: "R3", bottom: "R5" }),
      sum("divider", { top: 4.7e3, left: 0.32 }, "Work backwards: the LED should light once the LFO passes about 5.3 V, and 1.7 ÷ 5.3 is 0.32.", { top: "R3", bottom: "R5" }),
    ],
    why: "Depth depends on the difference between the two extremes, not on how hard you push one of them. When an effect feels weak, look at both ends of the swing.",
    hear: "Try 1.5 kΩ and 3.3 kΩ too: how long it stays quiet changes the feel.",
  },
  fromDrawing("draw-tremolo", "Read it, build it: tremolo", BOARDS.tremolo, {
    task: "Two things you've built, joined up: the triangle LFO and the volume knob made of light. Find where one stops and the other starts before you place anything.",
    goals: TREM,
    hints: [
      "The LFO is U1, R20, R21, R22 and C20, just as before. R1, R2 and C1 give it the half-battery point.",
      "R3 takes the triangle from the LFO to the LED inside VT1.",
      "The guitar goes through R4 to the output, and VT1's cell goes from there towards ground, through the Depth pot.",
    ],
    sums: [
      sum("triangle", { R: 270e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "The speed, from R22 and C20.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
    ],
    why: "Every modulation pedal is a slow oscillator, something it can turn, and the thing that's turned. Here they're an LFO, a light cell and a volume control.",
    hear: "Make R22 1 MΩ and it slows to one or two a second. Put a pot there and you have a Speed knob.",
  }),
  fromDrawing("draw-kay", "Read it, build it: Kay Tremolo T-1", pedal("Kay Tremolo T-1"), {
    task: "A 1960s tremolo with four transistors and no chips. The oscillator is one transistor that hears itself late. The volume control is two transistors used as switches that never quite close. It's the same three boxes in older clothes.",
    goals: [
      { text: "At least 15 dB up and down", of: { moves: 500 }, knobs: 0, min: 15 },
      { text: "Speed at one end: 4 to 8 times a second", of: { pulses: 500 }, knobs: 0, min: 4, max: 8 },
      { text: "At the other end: 14 or more", of: { pulses: 500 }, knobs: 1, min: 14 },
    ],
    hints: [
      "The oscillator is Q1. C2 goes from its base and C3 from its collector, and they meet at R3, which leads to the Speed pot. R1, R2 and C1 are the other way round from collector to base.",
      "R5 takes the slow wave from Q1's collector, then R6 and R7 share it between the bases of Q2 and Q3.",
      "Q2 and Q3 stand in a row with their collectors joined and nothing else there: Q3's emitter is at ground, Q2's is on the signal.",
      "The guitar's path is R8, C4, Q4, C5, R12, then C6 to the output.",
    ],
    sums: [
      sum("bias", { supply: 9, top: 470e3, bottom: 43e3 }, "R9 and R10 for Q4. Its base really rests a little lower, as it takes some of that current.", { supply: "BAT1", top: "R9", bottom: "R10", join: "Q4" }),
      sum("reactance", { f: 6, C: 4.7e-6 }, "What the slow wave meets in C2 or C3.", { C: "C2 C3" }),
    ],
    why: "A transistor with no steady voltage across it acts as a resistor that its base can change. It's crude, but it costs almost nothing, and two back to back treat both halves of the wave alike.",
    hear: "It chops far harder than the last one. Look at its loudness in the Scope beside the smooth one: that shape is the whole difference in feel.",
  }),
];

const SHIFT: Goal[] = [
  { text: "Every note stays as loud: 5 kHz within 1 dB of 100 Hz", of: { versus: [5000, 100] }, min: -1, max: 1 },
  { text: "720 Hz comes out a quarter turn (75 to 105°) out of step", of: { phase: 720 }, min: 75, max: 105 },
];
const NOTCH: Goal[] = [
  { text: "720 Hz at least 15 dB below 3 kHz", of: { versus: [720, 3000] }, max: -15 },
  { text: "100 Hz within 3 dB of 3 kHz", of: { versus: [100, 3000] }, min: -3, max: 3 },
];
const PHASER: Goal[] = [
  { text: "An 800 Hz note goes up and down by 10 dB or more", of: { moves: 800 }, min: 10 },
  { text: "So does a 2 kHz note", of: { moves: 2000 }, min: 10 },
];

const phaser: Lesson[] = [
  ...rounds("allpass", "All-pass stage", BOARDS.allpass, [
    {
      task: "This filter cuts nothing. It lets every note through equally loud but shifts its timing, more for some notes than others. By itself you can hardly hear it, yet a phaser is made of these. Its capacitor is missing.",
      goals: SHIFT,
      gaps: ["C3"],
      hints: ["The buffered signal (pin 1) reaches the second op-amp twice: through R4 to pin 6, and through a capacitor to pin 5."],
      sums: [sum("cutoff", { R: 22e3, C: 10e-9 }, "R is R6 and C is C3. At this note the shift is exactly a quarter turn.", { R: "R6", C: "C3" })],
      why: "Treble goes through the capacitor and comes out as it was. Bass is blocked there, so only the upside-down path is left. In between, notes come out part of the way round.",
      hear: "Barely a difference, and that's the point. Compare guitar and output on the Scope with the 440 Hz test tone.",
    },
    {
      task: "All the parts round the second op-amp are missing.",
      goals: SHIFT,
      gaps: ["R4", "R5", "C3", "R6"],
      hints: ["Two equal resistors make an upside-down copy: one from pin 1 to pin 6, one from pin 6 to pin 7.", "The capacitor goes from pin 1 to pin 5, and the last resistor from pin 5 to the bias voltage."],
      sums: [sum("cutoff", { R: 22e3, C: 10e-9 }, "Where the quarter turn lands.", { R: "R6", C: "C3" })],
      why: "R4 and R5 must match, or some notes come out louder. R6 and C3 choose the note.",
      hear: "Change R5 to 10 kΩ and check the first target: it's now an ordinary, lopsided filter.",
    },
    {
      task: "Move the quarter turn down to 330 Hz. Work out C3.",
      goals: [
        { text: "Every note stays as loud: 5 kHz within 1 dB of 100 Hz", of: { versus: [5000, 100] }, min: -1, max: 1 },
        { text: "330 Hz comes out a quarter turn (75 to 105°) out of step", of: { phase: 330 }, min: 75, max: 105 },
      ],
      change: { C3: 22e-9 },
      gaps: ["C3", "R6"],
      find: { C3: 1e-9 },
      hints: ["It's the plain R and C formula from level 1."],
      sums: [sum("cutoff", { R: 22e3, f: 330 }, "R is R6.", { R: "R6", C: "C3" })],
      why: "Change R6 instead and the same thing happens. So if something could turn R6 for us…",
      hear: "Slide R6 and watch the phase of the output on the Scope with a test tone.",
    },
  ]),
  {
    id: "dry",
    title: "Where the notch comes from",
    task: "Two all-pass stages turn one note, 720 Hz, fully upside down, and this board sends only that shifted sound out. How do you make that note vanish?",
    parts: without(BOARDS.notch, "R10"),
    goals: NOTCH.slice(0, 1),
    options: [
      { text: "Make both capacitors bigger: 22 nF", put: [swap(BOARDS.notch, "C3", 22e-9), swap(BOARDS.notch, "C4", 22e-9)], because: "That picks another note to turn over, but every note is still equally loud." },
      { text: "Mix in the unshifted signal, equally loud", put: [swap(BOARDS.notch, "R10")], right: true, because: "At 720 Hz one copy goes up as the other goes down, so they cancel. Other notes add up." },
      { text: "Turn down the shifted signal: R11 to 100 kΩ", put: [swap(BOARDS.notch, "R11", 100e3)], because: "Everything gets a little quieter, together. There's nothing to cancel against." },
    ],
    sums: [sum("cutoff", { R: 22e3, C: 10e-9 }, "Each stage turns this note a quarter turn. Two make a half turn: upside down.", { R: "R6 R9", C: "C3 C4" })],
    why: "Phasers, choruses and flangers all work this way: a changed copy mixed with the original. Where the two disagree, there's a hole in the sound.",
    hear: "Open Monitor, Frequency response, and look for the hole.",
  },
  ...rounds("notch", "Two stages and a mix", BOARDS.notch, [
    {
      task: "The second stage has lost its capacitor, so the hole is in the wrong place. Put it back.",
      goals: NOTCH,
      gaps: ["C4"],
      hints: ["The two stages are the same. Look at where C3 goes in the first one."],
      sums: [sum("cutoff", { R: 22e3, C: 10e-9 }, "Both stages use these values, and the hole lands on this note.", { R: "R6 R9", C: "C3 C4" })],
      why: "Two stages make one hole. Four, as in a Phase 90, make two; more stages, more holes, and a richer swirl.",
      hear: "Slide C4 alone. The hole moves only half as far as it would if both changed.",
    },
    {
      task: "The whole second stage and the mix are missing.",
      goals: NOTCH,
      gaps: ["R7", "R8", "C4", "R9", "R10", "R11"],
      hints: ["Copy the first stage: two resistors at U2's pin 2, and a capacitor and resistor at its pin 3.", "The mix is two equal resistors that meet at C5: one from the buffer (U1 pin 1), one from the last stage (U2 pin 6)."],
      sums: [sum("cutoff", { R: 22e3, C: 10e-9 }, "Every resistor in this one is 22 kΩ, so they can go in any order.", { R: "R6 R9", C: "C3 C4" })],
      why: "Equal resistors in the mix give the deepest hole, because only equal amounts cancel completely.",
      hear: "Raise R10 to 100 kΩ. The hole fills in and the effect gets subtler.",
    },
    {
      task: "Move the hole down to 330 Hz. The first stage is already changed. Work out C4 to match.",
      goals: [{ text: "330 Hz at least 15 dB below 3 kHz", of: { versus: [330, 3000] }, max: -15 }],
      change: { C3: 22e-9, C4: 22e-9 },
      gaps: ["C4", "R9", "R10"],
      find: { C4: 1e-9 },
      hints: ["The two stages should be alike, so work it out as if there were only one."],
      sums: [sum("cutoff", { R: 22e3, f: 330 }, "R is R9.", { R: "R9", C: "C4" })],
      why: "One hole standing still is a notch filter. Move it and your ear follows, and that's a phaser.",
      hear: "Set the zoom on Frequency response and slide C3 and C4 in turn.",
    },
  ]),
  ...rounds("phaser", "Phaser", BOARDS.phaser, [
    {
      task: "The two resistors that set the hole have become light cells, both lit by one LFO. Everything is ready but the connection.",
      goals: PHASER,
      gaps: ["R13"],
      hints: ["The triangle comes out of U3's pin 7. The two LEDs are in a row, so one resistor feeds both."],
      sums: [
        sum("cutoff", { R: 1e3, C: 22e-9 }, "With the cells bright, about 1 kΩ, the hole is high.", { R: "VT1 VT2", C: "C3 C4" }),
        sum("cutoff", { R: 100e3, C: 22e-9 }, "With them dark, about 100 kΩ, it's low.", { R: "VT1 VT2", C: "C3 C4" }),
      ],
      why: "LFO, light, resistance, hole. The knob you slid by hand in the last lesson now turns itself.",
      hear: "Play a ringing chord, or something with distortion: more harmonics give the hole more to cut.",
    },
    {
      task: "Both light cells, their capacitors and the LED's resistor are missing.",
      goals: PHASER,
      gaps: ["VT1", "VT2", "C3", "C4", "R13"],
      hints: ["Each cell joins an op-amp's + input to the bias voltage, where the 22 kΩ was before.", "Each capacitor goes from the stage before to that same + input."],
      sums: [sum("cutoff", { R: 10e3, C: 22e-9 }, "The middle of the sweep.", { R: "VT1 VT2", C: "C3 C4" })],
      why: "Both holes' resistors have to move together, so they share a current. The Phase 90 does it with four JFETs on one control voltage; the Uni-Vibe with four cells round one bulb.",
      hear: "Make one capacitor ten times bigger. Uneven stages are part of the Uni-Vibe's sound.",
    },
    {
      task: "The LFO and the mix are gone. Rebuild them, and set a slow, lazy sweep of about 0.7 a second by working out R22.",
      goals: [
        { text: "An 800 Hz note goes up and down by 10 dB or more", of: { moves: 800 }, min: 10 },
        { text: "The LFO goes 0.5 to 0.9 times a second", of: { rate: ["U3", 6] }, min: 0.5, max: 0.9 },
      ],
      change: { R22: 1e6 },
      gaps: ["R20", "R21", "R22", "C20", "R10", "R11"],
      find: { R22: 47e3 },
      hints: ["It's the same LFO as in the tremolo, with a bigger capacitor.", "The mix is two 22 kΩ resistors meeting at C5, one from U1 pin 1 and one from U2 pin 6."],
      sums: [sum("triangle", { rate: 0.7, C: 470e-9, square: 100e3, ramp: 82e3 }, "R is R22.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "Filter, copy, mix, LFO: four blocks you've already built one by one.",
      hear: "Compare it with the MXR Phase 45 in the Workshop, which also has two stages.",
    },
  ]),
  {
    id: "vibrato",
    title: "From phaser to vibrato",
    task: "You want the pitch to bend, with no swirl and no change in loudness. What do you do to this phaser?",
    parts: BOARDS.phaser,
    goals: [
      { text: "Loudness steady: under 3 dB of movement", of: { moves: 800 }, max: 3 },
      { text: "Timing slides to and fro by at least 40°", of: { bends: 800 }, min: 40 },
    ],
    options: [
      { text: "Take away the shifted signal (R11 to 10 MΩ)", put: [swap(BOARDS.phaser, "R11", 10e6)], because: "Then only the plain guitar is left. Nothing moves at all." },
      { text: "Take away the plain signal (R10 to 10 MΩ)", put: [swap(BOARDS.phaser, "R10", 10e6)], right: true, because: "Nothing is left to cancel against, so no notes vanish. The shifted copy keeps arriving a bit earlier or later, which the ear hears as pitch." },
      { text: "Slow the LFO down (R22 to 1 MΩ)", put: [swap(BOARDS.phaser, "R22", 1e6)], because: "A slower swirl is still a swirl." },
    ],
    sums: [sum("divider", { top: 10e6, bottom: 22e3 }, "10 MΩ in the mix leaves almost nothing of that side, as if it were unplugged.", { top: "R11", bottom: "R10" })],
    why: "Mixed with the original, a moving copy makes holes. On its own, it makes vibrato. That one resistor is the Chorus / Vibrato switch on a Uni-Vibe.",
    hear: "Try R22 at 220 kΩ, about three a second. Much faster than that and the light cells can't keep up, so the bend shrinks.",
  },
  fromDrawing("draw-notch", "Read it, build it: a phaser standing still", BOARDS.notch, {
    task: "Two all-pass stages, then a mix of the result with the dry guitar. A phaser is this with the two resistors to the half-battery point made to move. The stages are drawn alike, so when one is right, copy it.",
    goals: NOTCH,
    hints: [
      "The first op-amp, legs 1, 2 and 3 of U1, only copies the guitar.",
      "In each all-pass stage the signal splits in two: a resistor to the − input, and a capacitor to the + input. The + input also has a resistor to the half-battery point, and the − input one from its own output.",
      "R10 brings the dry signal and R11 the shifted one. They meet at C5, and that's the mix.",
    ],
    sums: [sum("cutoff", { R: 22e3, C: 10e-9 }, "Where each stage is a quarter turn late. Two of them make a half turn, so this note cancels.", { R: "R6 R9", C: "C3 C4" })],
    why: "Every note comes through both stages as loud as it went in, only late. The hole appears only when it meets the dry sound, which is why a phaser's Mix matters so much.",
    hear: "Take R10 out: the notch vanishes and it sounds like nothing at all has been done.",
  }),
  fromDrawing("draw-phase45", "Read it, build it: MXR Phase 45", pedal("MXR Phase 45"), {
    task: "The last circuit, with JFETs as the moving resistors and an LFO to move them. One knob you can touch and one, Trim, that's set once. Find the four parts first: a buffer, two all-pass stages, a mix and an oscillator.",
    goals: [
      { text: "A 500 Hz note goes up and down by 12 dB or more", of: { moves: 500 }, knobs: { VR1: 1 }, min: 12 },
      { text: "Speed up: 3.5 to 7 times a second", of: { pulses: 500 }, knobs: { VR1: 1 }, min: 3.5, max: 7 },
      { text: "Speed halfway: under 2 a second", of: { pulses: 500 }, knobs: { VR1: 0.5 }, min: 0.5, max: 2 },
    ],
    hints: [
      "D1 is a Zener diode. With R1 and C1 it makes a steady voltage of about 4.6 V, and nearly everything leans on that.",
      "The buffer is legs 1, 2 and 3 of U1. The first stage is U1's other half with C3 and Q1; the second is U2's legs 5, 6 and 7 with C5 and Q2.",
      "Each JFET goes from its stage's + input to the steady voltage. Two resistors and a small capacitor beside it feed half the signal back to its gate, which keeps it clean.",
      "The LFO is U2's legs 1, 2 and 3. C8 is its slow capacitor, and R17 takes the wave to both gates.",
      "Trim sets where the gates rest. Leave it where it is.",
    ],
    sums: [sum("cutoff", { R: 10e3, C: 47e-9 }, "The lowest the notch can go, when the JFETs let go and only R8 and R9 are left: they add up to 20 kΩ, so halve this.", { R: "R8 R9", C: "C3" })],
    why: "Two stages make one notch, four make two. A Phase 90 is this circuit with two more stages, and a Small Stone does it with OTAs in place of the JFETs.",
    hear: "Compare it with the Phase 90 in the Workshop. The 45 is gentler, and many players leave it on all the time.",
  }),
];

const LATE: Goal[] = [
  { text: "Comes out 4 to 6 ms late", of: { delay: 500 }, min: 4e-3, max: 6e-3 },
  { text: "Hardly any quieter: no more than 3 dB lost", of: { gain: 500 }, min: -3 },
];
const CHORUS: Goal[] = [
  { text: "A 900 Hz note goes up and down by 10 dB or more", of: { moves: 900 }, min: 10 },
  { text: "The LFO goes 0.4 to 0.9 times a second", of: { rate: ["U4", 6] }, min: 0.4, max: 0.9 },
];
const combDry = without(BOARDS.comb, "R16");

const chorus: Lesson[] = [
  ...rounds("delay", "A short delay", BOARDS.delay, [
    {
      task: "The MN3207 passes the signal along 1024 little buckets, one step at each tick of the MN3102's clock. The slower the clock, the later it comes out. The clock's capacitor is missing.",
      goals: LATE,
      gaps: ["C3"],
      hints: ["It goes between two of U2's pins: 7 (OX1) and 5 (OX3)."],
      sums: [sum("clock", { R: 22e3, C: 100e-12 }, "R is R5 and C is C3.", { R: "R5", C: "C3" })],
      why: "R5 fills C3, and each time it's full the clock ticks: the same idea as your square-wave oscillator, thousands of times faster.",
      hear: "On its own a 5 ms delay sounds like nothing much. It needs the original beside it.",
    },
    {
      task: "The clock's resistor and capacitor are missing, and so are the parts that set the voltage the signal rides on and join the two outputs to ground.",
      goals: LATE,
      gaps: ["C3", "R5", "R3", "R4", "R6"],
      hints: ["R5 goes between U2's pins 6 and 7, and C3 between pins 7 and 5.", "U1's pin 3 rests at about 5 V, held by 82 kΩ to + and 100 kΩ to ground. Its joined outputs need 56 kΩ to ground."],
      sums: [
        sum("clock", { R: 22e3, C: 100e-12 }, "The clock.", { R: "R5", C: "C3" }),
        sum("bias", { supply: 9, top: 82e3, bottom: 100e3 }, "The voltage U1's input rests at. It wants a little over half the supply.", { supply: "BAT1", top: "R3", bottom: "R4", join: "U1" }),
      ],
      why: "A bucket can only hold so much, so the signal has to sit in the middle of its range. Move the bias and one half of the wave spills over first.",
      hear: "Turn the guitar level right up: the buckets distort. That's why some choruses sound a little grubby.",
    },
    {
      task: "Make it a longer delay, about 10 ms, where doubling starts. Work out C3.",
      goals: [{ text: "Comes out 9 to 12 ms late", of: { delay: 500 }, min: 9e-3, max: 12e-3 }],
      change: { C3: 220e-12 },
      gaps: ["C3", "R5"],
      find: { C3: 47e-12 },
      hints: ["Twice as late needs about twice the capacitor."],
      sums: [sum("clock", { R: 22e3, delay: 10e-3 }, "R is R5.", { R: "R5", C: "C3" })],
      why: "Rough guide: flanger 0.5 to 5 ms, chorus 5 to 20 ms, slapback 80 ms and up. The chip only keeps 1024 samples, so longer delays lose treble.",
      hear: "Set it to 5 ms and 20 ms in turn. Nothing changes in the tone, only in when it arrives.",
    },
  ]),
  {
    id: "comb",
    title: "Which notes disappear?",
    task: "This board mixes the guitar with a copy that's about 2.4 ms late. A low 210 Hz note and a 430 Hz one go in equally loud. What comes out?",
    parts: combDry,
    goals: [{ text: "210 Hz at least 10 dB below 430 Hz", of: { versus: [210, 430] }, max: -10 }],
    options: [
      { text: "The 210 Hz note nearly vanishes", right: true, because: "2.4 ms is half of its cycle, so the copy goes down just as the original goes up. For 430 Hz it's a whole cycle, so they add." },
      { text: "The 430 Hz note nearly vanishes", because: "Work out how many cycles of 430 Hz fit in 2.4 ms. The answer is one, so the copy lands back in step." },
      { text: "Both stay, with a faint echo", because: "2.4 ms is far too short to hear as an echo. You need about 50 ms for that." },
    ],
    sums: [sum("comb", { delay: 2.4e-3 }, "The first hole. The others are at 3, 5 and 7 times this note.", { delay: "U1" })],
    why: "A phaser makes one or two holes. A delay makes a whole row of them, evenly spaced like the teeth of a comb, all the way up. That's why flangers and choruses sound richer.",
    hear: "Open Monitor, Frequency response, to see the comb.",
  },
  ...rounds("chorus", "Chorus", BOARDS.chorus, [
    {
      task: "One light cell from the tremolo now sits in the clock, so the LFO makes the delay longer and shorter. All that's missing is the plain guitar beside it.",
      goals: CHORUS,
      gaps: ["R10"],
      hints: ["The plain signal comes from U3's pin 6 and meets the delayed one (R11) at C5."],
      sums: [
        sum("clock", { R: 34.4e3, C: 100e-12 }, "The shortest delay: R5 (33 kΩ) with the cell brightly lit, about 1.4 kΩ.", { R: "R5 VT1", C: "C3" }),
        sum("clock", { R: 42e3, C: 100e-12 }, "The longest: the cell has faded to about 9 kΩ. It only has to move a little.", { R: "R5 VT1", C: "C3" }),
      ],
      why: "While the delay is changing, the copy is slightly out of tune, as when two people play the same part. Mixed with the original, that's chorus.",
      hear: "Hold a clean chord. Then remove R10 again to hear the wobble by itself.",
    },
    {
      task: "The link between the LFO and the clock is gone: the LED's resistor, the optocoupler and the clock's fixed resistor.",
      goals: CHORUS,
      gaps: ["R13", "VT1", "R5"],
      hints: ["The LED half: U4's pin 7, resistor, anode.", "The cell half: U2's pin 6, the 33 kΩ, then the cell to pin 7."],
      sums: [sum("clock", { R: 33e3, C: 100e-12 }, "What the fixed resistor alone would give: the shortest the delay can ever be.", { R: "R5", C: "C3" })],
      why: "Same trick as the wah pedal and the Speed knob: a fixed resistor sets one end, and the changing one does the rest.",
      hear: "Slide C3 up: the delay and the wobble grow together, until it's seasick.",
    },
    {
      task: "Now the LFO and both mix resistors are missing. Set the LFO to a slow 0.65 a second by working out R22.",
      goals: CHORUS,
      gaps: ["R20", "R21", "R22", "C20", "R10", "R11"],
      find: { R22: 10e3 },
      hints: ["The LFO is the one you know, round U4, with 1 µF.", "The mix is 47 kΩ from U3 pin 6 and 47 kΩ from U1's outputs, meeting at C5."],
      sums: [sum("triangle", { rate: 0.65, C: 1e-6, square: 100e3, ramp: 82e3 }, "R is R22.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "A phaser's four blocks again, with a delay in place of the all-pass stages.",
      hear: "Compare it with the Boss CE-2 in the Workshop. It adds filters like those in level 7 to keep the clock out of the sound.",
    },
  ]),
  {
    id: "flanger",
    title: "From chorus to flanger",
    task: "A flanger is a chorus with a much shorter delay, so its holes are far apart and you hear each one sweep. This delay is about 5 ms. What gets it under 1.6 ms?",
    parts: BOARDS.delay,
    goals: [{ text: "Comes out less than 1.6 ms late", of: { delay: 500 }, min: 0, max: 1.6e-3 }],
    options: [
      { text: "C3 from 100 pF to 470 pF", put: [swap(BOARDS.delay, "C3", 470e-12)], because: "A bigger capacitor slows the clock, so the delay gets longer." },
      { text: "R5 from 22 kΩ to 47 kΩ", put: [swap(BOARDS.delay, "R5", 47e3)], because: "More resistance also slows the clock: about 11 ms." },
      { text: "C3 from 100 pF to 22 pF", put: [swap(BOARDS.delay, "C3", 22e-12)], right: true, because: "The clock ticks nearly five times faster, so the signal is through in about 1.1 ms." },
    ],
    sums: [sum("clock", { R: 22e3, C: 100e-12 }, "As it stands. Try each change.", { R: "R5", C: "C3" }), sum("comb", { delay: 5e-3 }, "Where the first hole is. Try 1.1m.", { delay: "U1" })],
    why: "At 5 ms the first hole is at 100 Hz and there are dozens above it, blurring together. At 1 ms they start at 500 Hz with wide gaps: the jet-plane sound.",
    hear: "Put 22 pF in the chorus from the last lesson and listen.",
  },
  {
    id: "feedback",
    title: "Sharper teeth",
    task: "A flanger's Regeneration knob makes the sound metallic by narrowing the peaks between the holes. R16 would send some of the delayed signal back to the start. What do you put there?",
    parts: combDry,
    goals: [{ text: "Peak narrower: 500 Hz at least 3.5 dB below 430 Hz", of: { versus: [500, 430] }, max: -3.5 }],
    options: [
      { text: "1 MΩ", put: [swap(BOARDS.comb, "R16", 1e6)], because: "The right idea, but it lets through too little to notice." },
      { text: "10 kΩ", put: [swap(BOARDS.comb, "R16")], right: true, because: "Notes that fit the delay go round again and again and build up. The rest don't, so the peaks get narrower." },
      { text: "Nothing, but turn up the delayed signal (R11 to 22 kΩ)", put: [swap(BOARDS.comb, "R11", 22e3)], because: "That changes the balance and makes the holes shallower, but not the shape of the peaks." },
    ],
    sums: [sum("comb", { delay: 2.4e-3 }, "The holes. The peaks are halfway between them.", { delay: "U1" })],
    why: "Feedback at certain notes is resonance, just as in the filter that whistled in level 7. Too much and the delay rings by itself.",
    hear: "Slide R16 while playing. Then compare the Boss BF-2's Resonance knob.",
  },
  fromDrawing("draw-delay", "Read it, build it: a delay chip and its clock", BOARDS.delay, {
    task: "Two chips that work as a pair. U1 passes the sound along a thousand tiny buckets, and U2 is the clock that says when to pour. Most of the lines between them are the clock. Leg 1 is beside each chip's notch, and they count round anticlockwise.",
    goals: LATE,
    hints: [
      "Hover over each chip on the drawing or the board to see what its legs are for.",
      "Three lines go from U2 to U1: two clocks, and one steady voltage. Do those first.",
      "R3 and R4 hold U1's input at the voltage it likes. R5 and C3 set the clock's speed.",
      "U1's two outputs are joined, with R6. Check which rail R6 goes to.",
    ],
    sums: [sum("clock", { R: 22e3, C: 100e-12 }, "R5 and C3.", { R: "R5", C: "C3" })],
    why: "The sound moves one bucket on at each tick, so a slower clock means a longer delay. That's the only thing a chorus or flanger ever changes.",
    hear: "On its own a 5 ms delay just sounds like the guitar. Mix in the dry sound and it comes alive.",
  }),
  fromDrawing("draw-chorus", "Read it, build it: chorus", BOARDS.chorus, {
    task: "Everything so far on one board: a buffer, the delay chip and its clock, the triangle LFO, and a light cell that lets the LFO bend the clock. Four separate jobs. Build and check them one at a time.",
    goals: CHORUS,
    hints: [
      "Start with the delay pair, U1 and U2, as in the last lesson.",
      "The buffer is U3. It feeds two places: the delay through R14, and the mix through R10.",
      "The LFO is U4 with R20, R21, R22 and C20. R13 takes its triangle to the LED in VT1.",
      "VT1's cell is in the clock's timing, along with R5. The mix is where R10 and R11 meet, before C5.",
    ],
    sums: [
      sum("triangle", { R: 470e3, C: 1e-6, square: 100e3, ramp: 82e3 }, "The slow sweep, from R22 and C20.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
      sum("comb", { delay: 8e-3 }, "The first note that cancels when the copy is 8 ms late.", {}),
    ],
    why: "The delay keeps changing, so the copy is always sliding slightly out of tune with the dry sound. Two players never agree exactly either, and that's what the ear hears.",
    hear: "Take R10 out and only the wobbling copy is left: that's vibrato.",
  }),
];

const RING: Goal[] = [{ text: "Less than 40% of what comes out is the note you played", of: { left: 440 }, max: 0.4 }];
const FOLLOW: Goal[] = [
  { text: "Rests below 0.5 V when nothing plays", of: { dc: ["U1", 6] }, max: 0.5 },
  { text: "Rises by at least 3 V when you play", of: { lifts: ["U1", 6] }, min: 3 },
];
const TOUCH: Goal[] = [{ text: "1.5 kHz opens up by 6 dB or more when you dig in", of: { opens: 1500 }, min: 6 }];

const ring: Lesson[] = [
  ...rounds("ring", "Ring modulator", BOARDS.ring, [
    {
      task: "Speed a tremolo up to hundreds of times a second and you stop hearing it come and go. You hear new notes instead: yours plus the oscillator's, and yours minus it. The original is still there too. Add the resistor that cancels it.",
      goals: RING,
      gaps: ["R10"],
      hints: ["The OTA turns the signal upside down. The right amount of the plain signal, mixed in at its output, cancels what's left of the original."],
      sums: [
        sum("triangle", { R: 47e3, C: 10e-9, square: 100e3, ramp: 82e3 }, "The oscillator's note.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
        sum("ota", { current: 80e-6, load: 33e3, shrink: 48 }, "At its average current the OTA is as strong as a 33 kΩ resistor, which is when the gain here is 1.", { current: "R6", load: "R10", shrink: "R4 R5" }),
      ],
      why: "Multiplying two notes gives their sum and difference. They rarely fit the key, which is why it sounds like bells and robots.",
      hear: "Play single notes up the neck: some of the new notes go down as you go up.",
    },
    {
      task: "The OTA's resistors are missing: the shrinking pair, the current and the load.",
      goals: RING,
      gaps: ["R4", "R5", "R6", "R7"],
      hints: ["The same four jobs as in “An amplifier with a volume pin”.", "Only the current is different: it comes from the oscillator's pin 7 instead of a knob."],
      sums: [sum("ota", { current: 80e-6, load: 22e3, shrink: 48 }, "The average strength.", { current: "R6", load: "R7", shrink: "R4 R5" })],
      why: "You've swapped a knob for an oscillator. Anything that can be turned by a voltage can be modulated by another circuit.",
      hear: "Slide R10 to bring the original note back in. A blend is easier to use in a song.",
    },
    {
      task: "The oscillator and the cancelling resistor are missing. Tune the oscillator to about 650 Hz by working out R22.",
      goals: [...RING, { text: "The oscillator runs at 500 to 800 Hz", of: { rate: ["U2", 6] }, min: 500, max: 800 }],
      gaps: ["R20", "R21", "R22", "C20", "R10"],
      find: { R22: 1e6 },
      hints: ["It's your LFO again. Only the capacitor is smaller, so it runs at an audible speed."],
      sums: [sum("triangle", { rate: 650, C: 10e-9, square: 100e3, ramp: 82e3 }, "R is R22.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
      why: "At 3 Hz this circuit is a tremolo, at 650 Hz a ring modulator. The only difference is a capacitor.",
      hear: "Change C20 to 2.2 µF and hear it turn back into a tremolo.",
    },
  ]),
  ...rounds("envelope", "Envelope follower", BOARDS.envelope, [
    {
      task: "An LFO moves at its own pace. This makes a voltage that follows your picking instead: louder playing, higher voltage. It amplifies the guitar, lets only the top halves through, and stores them. One diode is missing.",
      goals: FOLLOW,
      gaps: ["D2"],
      hints: ["The diode lets charge into the capacitor C5 and not back out. Which way must it point?"],
      sums: [
        sum("opamp", { feedback: 220e3, ground: 10e3 }, "R4 and R5: how much bigger the guitar gets first.", { feedback: "R4", ground: "R5" }),
        sum("peak", { guitar: 0.3, gain: 23 }, "What that would come to. The 9 V supply stops it sooner.", { guitar: "IN1", gain: "R4 R5", peak: "D1" }),
      ],
      why: "D2 fills C5 on each peak and R6 slowly empties it. D1 lifts the wave so that the whole of it counts, not only the top half.",
      hear: "Probe U1 pin 7 on the Scope and pick softly, then hard.",
    },
    {
      task: "Both diodes, both capacitors and the resistor that lets the voltage fall are missing.",
      goals: FOLLOW,
      gaps: ["C4", "D1", "D2", "C5", "R6"],
      hints: ["C4 brings the wave from pin 1. D1 points up to it from ground, and D2 points on from it.", "After D2: the capacitor and the resistor, side by side, to ground."],
      sums: [sum("cutoff", { R: 100e3, C: 1e-6 }, "R6 and C5. A slow filter like this follows your picking and ignores the notes.", { R: "R6", C: "C5" })],
      why: "R6 × C5 is how long it takes to fall back: here 0.1 s. That's the Decay control on an envelope filter, or the Release on a compressor.",
      hear: "Slide R6 up to 1 MΩ and watch it glide down.",
    },
    {
      task: "It hardly notices your playing. Give the first stage a gain of about 23 by working out R5.",
      goals: FOLLOW,
      gaps: ["R5", "D1", "D2"],
      find: { R5: 1e6 },
      hints: ["The first op-amp's gain is 1 + R4 ÷ R5, and R4 is 220 kΩ."],
      sums: [sum("opamp", { feedback: 220e3, gain: 23 }, "Ground is R5.", { feedback: "R4", ground: "R5" })],
      why: "Each diode keeps about 0.6 V for itself, so a guitar's 0.3 V would never get through. That's why the amplifier comes first. Its gain is the Sensitivity knob.",
      hear: "Slide R5 while playing softly.",
    },
  ]),
  ...rounds("autowah", "Envelope filter", BOARDS.autowah, [
    {
      task: "Two blocks you've built: the envelope follower on one side, the band-pass filter from the wah on the other. A light cell takes the pot's place. Join them.",
      goals: TOUCH,
      gaps: ["R7"],
      hints: ["The follower comes out of U1's pin 7, and what it has to light is an LED."],
      sums: [
        sum("led", { volts: 5, R: 1e3 }, "A hard note gives the LED about this much.", { R: "R7", current: "VT1" }),
        sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 1.2e3 }, "Where the filter peaks once the cell is lit. Try 18k for when it's dark.", { C: "C6 C7", feedback: "R11", down: "R9 VT1" }),
      ],
      why: "Your picking makes a voltage, the voltage makes light, the light lowers a resistor and the peak goes up. It's a wah worked by your right hand.",
      hear: "Play funk: short, hard notes and then soft ones.",
    },
    {
      task: "The link is missing altogether: the LED's resistor, the optocoupler, and the two resistors that set the ends of the sweep.",
      goals: TOUCH,
      gaps: ["R7", "VT1", "R9", "R10"],
      hints: ["The filter's middle point, where R8 comes in, has two ways to ground: 22 kΩ, and 470 Ω followed by the cell.", "The 1 kΩ goes from U1's pin 7 to the LED."],
      sums: [
        sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 470 }, "470 Ω sets the highest note it could ever reach.", { C: "C6 C7", feedback: "R11", down: "R9" }),
        sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 18e3 }, "22 kΩ, with R8 beside it, sets the lowest.", { C: "C6 C7", feedback: "R11", down: "R10 R8" }),
      ],
      why: "One resistor in series with the moving part limits the top, one beside it limits the bottom. With those two you can fit any variable resistor to any range.",
      hear: "Slide R10 to choose where it rests between notes.",
    },
    {
      task: "Now the filter's own parts and the follower's diodes are missing, and the LED is far too dim. Give it 3 mA from 5 V by working out R7.",
      goals: TOUCH,
      gaps: ["R8", "R11", "C6", "C7", "D1", "D2", "R7"],
      find: { R7: 1e6 },
      hints: ["The filter is the band-pass one: three paths from the middle point, and the feedback resistor from U2's pin 6 to pin 2.", "The follower: D1 from ground up to C4, then D2 on to C5."],
      sums: [sum("led", { volts: 5, current: 3e-3 }, "R is R7.", { R: "R7", current: "VT1" })],
      why: "You've now built every kind of control there is in a modulation pedal: your foot, an LFO, and your playing.",
      hear: "Compare it with the DOD 440 in the Workshop, which works the same way.",
    },
  ]),
  fromDrawing("draw-ring", "Read it, build it: ring modulator", BOARDS.ring, {
    task: "The amplifier with a volume pin once more, but the thing turning its volume is a fast oscillator, hundreds of times a second. That's too quick to hear as tremolo, so new notes appear instead.",
    goals: RING,
    hints: [
      "The oscillator is U2 with R20, R21, R22 and C20: the triangle LFO with a much smaller capacitor.",
      "R6 carries it from U2's leg 7 to leg 5 of U1. R7 goes from U1's output, leg 6, to the half-battery point.",
      "R10 brings the plain guitar to U1's output, just enough to cancel what would leak through.",
    ],
    sums: [sum("triangle", { R: 47e3, C: 10e-9, square: 100e3, ramp: 82e3 }, "The oscillator's note, from R22 and C20.", { R: "R22", C: "C20", square: "R21", ramp: "R20" })],
    why: "Multiply two notes and you get their sum and their difference, and neither of the originals. Those two rarely fit any scale, so it sounds like a bell or a robot.",
    hear: "Make C20 a hundred times bigger and it slows down into a tremolo. It's the same circuit.",
  }),
  fromDrawing("draw-autowah", "Read it, build it: envelope filter", BOARDS.autowah, {
    task: "No LFO this time: the guitar works the filter itself. One path measures how hard you play and lights an LED. The other is the band-pass filter from level 7, with a light cell where the pedal was.",
    goals: TOUCH,
    hints: [
      "The measuring path: U1 boosts, C4 and the two diodes turn the wave into a steady voltage, and C5 holds it. U1's second half passes it on to the LED through R7.",
      "D1's stripe faces the join with C4. D2's stripe faces C5.",
      "The filter is U2 with C6, C7 and R11. R8 brings the guitar in, and VT1's cell goes towards ground through R9.",
    ],
    sums: [
      sum("opamp", { feedback: 220e3, ground: 10e3 }, "R4 and R5: a guitar is too quiet to light an LED.", { feedback: "R4", ground: "R5" }),
      sum("peaked", { C: 4.7e-9, feedback: 470e3, down: 1.5e3 }, "Where the filter sits with the cell well lit, at about 1 kΩ, plus R9.", { C: "C6 C7", feedback: "R11", down: "R9 VT1" }),
    ],
    why: "Turning loudness into a steady voltage is called following the envelope. Point that voltage at a filter for a funk pedal, or at the volume for the subject of the next level: a compressor.",
    hear: "Play softly, then dig in. Slide C5 up for a slower, vowel-like close.",
  }),
];

const own: Lesson = {
  id: "moving",
  title: "Design something that moves",
  task: "An open brief: a pedal that changes your sound by itself, at a speed you'd use in a song. These parts make a tremolo that passes, but every part and block is there. Try a filter, a phaser or something of your own.",
  parts: BOARDS.tremolo.filter((p) => ["BAT", "IN", "OUT"].includes(p.kind)),
  goals: [
    { text: "Knobs up: an 800 Hz note goes up and down by 6 dB or more", of: { moves: 800 }, knobs: 1, min: 6 },
    { text: "It comes and goes 1 to 9 times a second", of: { pulses: 800 }, knobs: 1, min: 1, max: 9 },
  ],
  open: true,
  answer: BOARDS.tremolo.filter((p) => !["BAT", "IN", "OUT"].includes(p.kind)),
  hints: [
    "Draw three boxes: what moves (an LFO), what it can turn (a light cell, a JFET, an OTA), and what that changes (loudness, a filter, a delay).",
    "Build the LFO first and check it with the Scope's probe. Then the part it turns, by hand, with a pot in the LFO's place. Join them last.",
    "For the tremolo, open “Tremolo, 4 of 4” to see the parts in place, or press Show me one that works.",
  ],
  sums: [
    sum("triangle", { R: 270e3, C: 220e-9, square: 100e3, ramp: 82e3 }, "The LFO.", { R: "R22", C: "C20", square: "R21", ramp: "R20" }),
    sum("led", { volts: 5, R: 2.2e3 }, "An LED.", { R: "R5", current: "VT1" }),
    sum("cutoff", { R: 22e3, C: 10e-9 }, "A filter or an all-pass stage.", {}),
  ],
  why: "Every modulation pedal is those three boxes. You can now read their schematics, change them, and mix parts of one with another.",
  hear: "Save it with Save to my pedals, then put a drive before it in the Workshop. Order matters: a phaser after a distortion sounds nothing like one before it.",
};

const another: Lesson = fromDrawing("draw-diode", "Read it, build it: someone else's answer", pedal("Diode Tremolo"), {
  task: "A last drawing, and nobody has told you how it works. It's a tremolo with no light cell, no JFET and no OTA. Two ordinary diodes do the turning. Build it, then see if you can say why it works before you read on.",
  goals: [
    { text: "A 500 Hz note goes up and down by 5 dB or more", of: { moves: 500 }, knobs: 1, min: 5 },
    { text: "Speed at one end: 3.5 to 7 times a second", of: { pulses: 500 }, knobs: 1, min: 3.5, max: 7 },
    { text: "At the other end: 8 or more", of: { pulses: 500 }, knobs: { VR1: 0, VR2: 1 }, min: 8 },
  ],
  hints: [
    "U1's first half, legs 1, 2 and 3, is the oscillator. Three capacitors in a row, C3, C4 and C5, go from its output back to its − input.",
    "U1's second half copies the guitar, and C6 passes it to R11.",
    "D1 and D2 have their anodes joined at R10. One leads to R11, the other to R12, and the signal has to cross both.",
    "U2 makes up the loudness lost on the way: R14 and R15 set its gain.",
  ],
  sums: [
    sum("opamp", { feedback: 68e3, ground: 10e3 }, "R15 and R14, which make up the loss.", { feedback: "R15", ground: "R14" }),
    sum("cutoff", { R: 51e3, C: 330e-9 }, "R5 and C5, one of the three delays that set the oscillator's speed.", { R: "R5", C: "C5" }),
  ],
  why: "A diode with a small steady current through it acts as a resistor to a tiny signal, and more current makes it smaller. The LFO changes that current, so the diodes open and close. It's a fourth way to let a voltage turn a knob.",
  hear: "Play it hard and it gets dirty, as the signal starts to move the diodes too. That's the weakness of this way, and why pedals moved on to OTAs.",
});

export const MODULATION: Level[] = [
  { name: "7. Filters", lessons: filters },
  { name: "8. Oscillators and LFOs", lessons: oscillators },
  { name: "9. Letting a voltage turn a knob", lessons: variable },
  { name: "10. Tremolo", lessons: tremolo },
  { name: "11. Phaser and vibrato", lessons: phaser },
  { name: "12. Chorus and flanger", lessons: chorus },
  { name: "13. Ring modulator and envelope filter", lessons: ring },
  { name: "14. Compressors", lessons: COMPRESSORS },
  { name: "15. Your own modulation pedal", lessons: [own, another] },
  { name: "16. Arduino in a pedal", lessons: ARDUINO },
];
