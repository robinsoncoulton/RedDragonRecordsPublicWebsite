// Level 14: compressors, from what one does to two famous ones.

import { pedal } from "./builds";
import { Lesson, fromDrawing, rounds, sum } from "./lesson";
import { Goal } from "./mark";

const SQUEEZER = pedal("Orange Squeezer");
const SLOW = 22e-6;

const SQUEEZE: Goal[] = [
  { text: "Soft notes boosted by 18 dB or more", of: { gain: 1000 }, knobs: { VR1: 1 }, min: 18 },
  { text: "Hard ones boosted by at least 12 dB less than soft", of: { squeezed: 220 }, knobs: { VR1: 1 }, min: 12 },
];

export const COMPRESSORS: Lesson[] = [
  {
    id: "comp-what",
    title: "What a compressor does",
    task: "This is an Orange Squeezer. A soft note comes out about 23 dB louder than it went in, and a hard one only about 3 dB. What will you hear when a chord rings out and dies away?",
    parts: SQUEEZER,
    goals: SQUEEZE,
    options: [
      { text: "It stays loud for longer, then fades late", right: true, because: "As the chord gets quieter it's boosted more, so what comes out hardly changes. Players call that sustain." },
      { text: "It fades sooner, because loud notes are cut", because: "Loud notes are boosted less, not cut short. The quiet tail gets the most boost." },
      { text: "It gets fuzzier as it fades", because: "That's a clipper's job. A compressor turns the volume of the whole wave, slowly, so its shape stays much the same." },
      { text: "Nothing changes but the volume", because: "That's a booster: the same boost for every note. This one gives each note a different boost." },
    ],
    sums: [
      sum("decibels", { level: 23 }, "The boost a soft note gets.", {}),
      sum("decibels", { level: 3 }, "The boost a hard one gets.", {}),
    ],
    why: "A compressor is a volume knob that turns itself: down when you play hard, and back up as the note dies. A clipper flattens each wave, while a compressor flattens the whole performance.",
    hear: "Play it on the bench and watch the input and output on the Scope. The bumps on the way in are far more even on the way out.",
  },
  ...rounds("squeeze", "Orange Squeezer", SQUEEZER, [
    {
      task: "The Orange Squeezer listens to its own output and turns itself down. The listening part is missing, so every note gets the full boost. Put back the ears: four parts that turn a loud output into a steady voltage.",
      goals: SQUEEZE,
      gaps: ["R7", "D1", "C5", "R8"],
      hints: [
        "It's the envelope follower from the last level, with one diode. The signal arrives from C4.",
        "R7 then D1, with the stripe away from the signal, fill C5. R8 sits beside C5, to ground, and empties it slowly.",
      ],
      sums: [sum("fade", { R: 100e3, C: 4.7e-6 }, "R8 and C5: how quickly it forgets a loud note.", { R: "R8", C: "C5" })],
      why: "The diode only lets the tops of the wave into C5, so its voltage follows how loud you are. Q1 is waiting for that voltage. A loop that listens to its own output corrects itself, so none of the values has to be exact.",
      hear: "Watch Q1's gate on the Scope. It climbs when you dig in and sinks as the note fades.",
    },
    {
      task: "Now the hands are missing: the part that turns the volume down. It's a resistor in the signal's way and a JFET to ground, with C7 to steady it.",
      goals: SQUEEZE,
      gaps: ["R2", "Q1", "R9", "C7"],
      hints: [
        "It's a volume knob. R2 is the top resistor, from C1. Q1 is the bottom one, between the signal and its steady source voltage.",
        "R9 brings the voltage from C5 to Q1's gate. C7 goes from Q1's source to ground.",
      ],
      sums: [
        sum("divider", { top: 82e3, bottom: 5e3 }, "What's left when Q1 is partly on. Off, it's millions of ohms and nothing is lost.", { top: "R2", bottom: "Q1" }),
      ],
      why: "Q1's source is held about 1.7 V up, which keeps it off while its gate is near 0 V. As the gate rises, Q1 starts to conduct and leads some of the signal away. The Bias trim sets how loud you must be before that starts.",
      hear: "Turn Bias up and it only grabs the hardest notes. Turn it down and it's squashed all the time.",
    },
    {
      task: "It's a little hot for a clean amp. Make the op-amp boost 11 times instead of 23. R6 is in the bag with its own value; work out R5.",
      goals: [
        { text: "Soft notes boosted by 14 to 18 dB", of: { gain: 1000 }, knobs: { VR1: 1 }, min: 14, max: 18 },
        { text: "Hard ones boosted by at least 8 dB less than soft", of: { squeezed: 220 }, knobs: { VR1: 1 }, min: 8 },
      ],
      change: { R5: 100e3 },
      gaps: ["R5", "R6"],
      find: { R5: 22e3 },
      hints: ["R5 goes from the op-amp's output, leg 1, to its − input, leg 2. R6 goes from leg 2 down to C3."],
      sums: [sum("opamp", { ground: 10e3, gain: 11 }, "This works out R5.", { ground: "R6", feedback: "R5" })],
      why: "The ears listen after the boost, so less boost also means less squeeze: a hard note doesn't push C5 as high. In this kind of compressor, gain and squeeze are one control.",
      hear: "It's a more natural sound now, close to a tidy guitarist. Put the 220 kΩ back for the squashed one.",
    },
  ]),
  {
    id: "comp-release",
    title: "Let go sooner",
    task: "After one hard chord this compressor stays turned down, and the soft notes that follow go missing. Which change makes it let go sooner?",
    parts: SQUEEZER.map((p) => (p.id === "C5" ? { ...p, value: SLOW } : p)),
    goals: [
      { text: "A soft note is back within 0.2 seconds", of: { recovers: 220 }, knobs: { VR1: 1 }, max: 0.2 },
      { text: "Still squeezes hard notes by 12 dB or more", of: { squeezed: 220 }, knobs: { VR1: 1 }, min: 12 },
    ],
    options: [
      { text: "C5 from 22 µF to 4.7 µF", put: [{ ...SQUEEZER.find((p) => p.id === "C5")! }], right: true, because: "C5 is the memory of how loud you were. A smaller one empties through R8 sooner." },
      { text: "C4 from 4.7 µF to 1 µF", put: [{ ...SQUEEZER.find((p) => p.id === "C4")!, value: 1e-6 }], because: "C4 only passes the signal to the output and the diode. It holds no memory of loudness." },
      { text: "R8 from 100 kΩ to 470 kΩ", put: [{ ...SQUEEZER.find((p) => p.id === "R8")!, value: 470e3 }], because: "That's the right part, turned the wrong way: C5 empties through R8, so a bigger one makes it slower still." },
    ],
    sums: [
      sum("fade", { R: 100e3, C: SLOW }, "R8 and C5 as they are.", { R: "R8", C: "C5" }),
      sum("fade", { R: 100e3, C: 4.7e-6 }, "With the smaller C5.", { R: "R8", C: "C5" }),
    ],
    why: "The time it takes to turn down is called attack, and the time to come back is release. Too fast a release and it follows each wave, which sounds dirty; too slow and it swallows the next notes. When you can hear it breathing, players say it's pumping.",
    hear: "Try C5 at 100 nF and play a low note: it starts to distort, because the volume now moves within each wave.",
  },
  fromDrawing("draw-squeezer", "Read it, build it: Orange Squeezer", SQUEEZER, {
    task: "Now the whole of Dan Armstrong's Orange Squeezer, from the drawing. It's a volume knob made from a JFET, an op-amp boost, and ears that listen to the output. Q2 isn't in the signal's path at all: it only makes a steady voltage. U1's legs 1, 2 and 3 do the work (output, −, +); 8 is +9 V and 4 is ground.",
    goals: SQUEEZE,
    hints: [
      "Along the top: C1, R2, C2, then U1's leg 3. R3 and R4 hold leg 3 near half the battery.",
      "Q1's drain joins the signal between R2 and C2. Its source goes to C7, the Bias trim, Q2's gate and R11.",
      "The boost: R5 from leg 1 to leg 2, then R6 and C3 from leg 2 to ground. C4 leads from leg 1 to the Volume pot.",
      "The ears: R7, D1, then C5 and R8 to ground, and R9 back to Q1's gate. R10 and C6 go from the gate to Q1's drain, to keep it clean.",
      "U1's spare half is tied off: leg 5 to ground, and leg 6 to leg 7.",
    ],
    sums: [
      sum("opamp", { feedback: 220e3, ground: 10e3 }, "The boost a soft note gets, less what R2 loses.", { feedback: "R5", ground: "R6" }),
      sum("fade", { R: 100e3, C: 4.7e-6 }, "How quickly it lets go.", { R: "R8", C: "C5" }),
    ],
    why: "Its only knob is Volume. Everything else is set inside, so it always grabs in the same place, and the way your guitar's own volume knob pushes into it becomes the control.",
    hear: "Put it first, before a clean amp or a mild drive. It's a squashy sound that has been on a lot of records since the 1970s.",
  }),
  fromDrawing("draw-dynacomp", "Read it, build it: MXR Dyna Comp", pedal("MXR Dyna Comp"), {
    task: "The other classic, which turns its volume with an OTA instead of a JFET. Current into U1's leg 5 sets how much it amplifies. At rest it gets plenty, and loud notes take it away. Its other legs: 2 (−), 3 (+), 6 (output), 7 (+9 V) and 4 (ground).",
    goals: [
      { text: "Sensitivity up: soft notes boosted by 28 dB or more", of: { gain: 1000 }, knobs: { VR2: 1, VR3: 1 }, min: 28 },
      { text: "And hard ones by at least 24 dB less", of: { squeezed: 220 }, knobs: { VR2: 1, VR3: 1 }, min: 24 },
      { text: "Sensitivity down: a gentler squeeze, 15 dB or less", of: { squeezed: 220 }, knobs: { VR2: 1, VR3: 0 }, max: 15 },
      { text: "Output down: silent (below −50 dB)", of: { gain: 1000 }, knobs: { VR2: 0, VR3: 1 }, max: -50 },
    ],
    hints: [
      "Q1 is a buffer, and C2 takes it to leg 2. Leg 3 has R9 with C3 beside it, then C4 to ground. The Trim pot, fed by R7, gives both inputs the same steady voltage.",
      "Leg 6 has R10 and C5 to the bias point made by R3 and R4, and goes straight to Q2's base.",
      "Q2 gives two copies of the signal, one upside down: from its collector through C7 to Q3, and from its emitter through C8 to Q4. The output leaves from the emitter too, through C6 and R13.",
      "Q3 and Q4 have their collectors joined to C9 and R16. Each base has a 1 MΩ resistor and a diode, whose stripe is at the base.",
      "Q5's base is on C9. Its emitter goes to the wiper of Sensitivity, then R17 to U1's leg 5.",
    ],
    sums: [
      sum("fade", { R: 150e3, C: 10e-6 }, "How slowly R16 fills C9 again after a loud note. That's the release.", { R: "R16", C: "C9" }),
      sum("cutoff", { R: 150e3, C: 1e-9 }, "R10 and C5: treble falls above this, which is why it sounds a little dark.", { R: "R10", C: "C5" }),
    ],
    why: "Q3 and Q4 are switches. Each time the wave is tall enough, one of them pulls some charge out of C9, and U1's current falls with it. There are two so that both halves of the wave count. The Ross Compressor and many later pedals are close copies.",
    hear: "Turn Sensitivity up and strum: a click at the front, then an even ring. Compare the Orange Squeezer, which is softer and warmer. Make C9 1 µF to hear the release get much quicker.",
  }),
];
