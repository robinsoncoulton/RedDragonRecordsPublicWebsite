// Level 16: an Arduino in a pedal, first working other parts and then with the guitar itself going through it.

import { BOARDS } from "./boards";
import { Lesson, fromDrawing, rounds, sum } from "./lesson";
import type { Part } from "./parts";
import { ECHO, LFO, STEPS, THROUGH } from "./sketches";

const running = (board: Part[], code: string) => board.map((p) => (p.kind === "ARD" ? { ...p, code } : p));
/** The board's Arduino alone, with this on it. */
const sketched = (board: Part[], code: string) => running(board, code).filter((p) => p.kind === "ARD");
const changed = (board: Part[], id: string, value: number): Part[] => board.filter((p) => p.id === id).map((p) => ({ ...p, value }));

/** Pins of the Nano, from 0. */
const [D9, A0] = [11, 18];

const BLINK = (ms: number | string) => `// Blinks the light on pin D9.
const int LED = 9;

// Runs once, when it's switched on.
void setup() {
  pinMode(LED, OUTPUT);
}

// Runs over and over after that.
void loop() {
  digitalWrite(LED, HIGH);  // 5 V
  delay(${ms});              // wait, in thousandths of a second
  digitalWrite(LED, LOW);   // 0 V
  delay(${ms});
}
`;
const KNOB = (read: string) => `// The knob on A0 sets how bright the light is.
const int LED = 9;
const int KNOB = A0;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  int knob = analogRead(KNOB);   // 0 to 1023
  analogWrite(LED, ${read});   // 0 to 255
}
`;
const HALF = `void setup() {
  pinMode(9, OUTPUT);
  analogWrite(9, 128);   // high for half of the time
}

void loop() {
}
`;
const LEVEL = (level: number) => `${STEPS.slice(0, STEPS.indexOf("void loop")).replace(/byte pattern[^]*?int beat = 0;\n\n/, "")}void loop() {
  turnTo(${level});
  delay(100);
}
`;
const PATTERN = STEPS.replace("{ 255, 60, 160, 60, 255, 60, 160, 0 }", "{ 255, 0 }").replace("% 8", "% 2");
const WHINES = THROUGH.replace(/ {2}\/\/ PWM at.*\n.*\n/, "");
const CRUSHED = (line: string) => THROUGH.replace("  analogWrite(9, sound / 4);    // 0 to 255", `  int level = sound / 4;        // 0 to 255, which is 8 bits\n${line}  analogWrite(9, level);`);
const LONG = (bytes: number) => ECHO.replace("LENGTH = 1500", `LENGTH = ${bytes}`);

export const ARDUINO: Lesson[] = [
  {
    id: "ard-blink",
    title: "Make something happen",
    task: "This Arduino runs the sketch below the board, which blinks the LED once a second. Change it to blink 4 times a second, then press Upload.",
    parts: running(BOARDS.ardBlink, BLINK(500)),
    goals: [{ text: "The LED blinks 4 times a second", of: { rate: ["ARD1", D9] }, min: 3.8, max: 4.2 }],
    hints: [
      "A sketch has two parts. setup() runs once, and loop() runs over and over. One trip round loop() is one blink.",
      "Each trip waits twice: once with the light on and once with it off. The two waits together make one blink.",
      "4 blinks a second is 250 thousandths of a second each, so each wait is half of that: delay(125).",
    ],
    answer: sketched(BOARDS.ardBlink, BLINK(125)),
    sums: [sum("led", { volts: 5, R: 330 }, "The pin gives 5 V, and R2 keeps the current under the 20 mA a pin should give.", { R: "R2" })],
    why: "digitalWrite turns a pin into a switch between 5 V and ground. The guitar isn't involved yet, but anything a pedal can do with a square LFO starts here.",
    hear: "Set the first wait to 20 and the second to 230: the same speed, but a short flash. That's a duty cycle, as on a synth's pulse wave. You can paste this sketch into the Arduino editor as it is and it will run on a real Nano.",
  },
  {
    id: "ard-smooth",
    title: "Half a voltage",
    task: "An Arduino's pin can only be at 0 or 5 V. analogWrite fakes the rest by flicking between them 490 times a second, which is called PWM. At 128 it's high half the time. Which capacitor for C1 turns that into a steady 2.5 V?",
    parts: running(BOARDS.ardSmooth, HALF).map((p) => (p.id === "C1" ? { ...p, value: 1e-9 } : p)),
    goals: [
      { text: "C1 averages 2.5 V", of: { dc: ["C1", 0] }, min: 2.3, max: 2.7 },
      { text: "Ripple of 0.1 V or less", of: { swing: ["C1", 0] }, max: 0.1 },
    ],
    options: [
      { text: "10 nF", put: changed(BOARDS.ardSmooth, "C1", 10e-9), because: "With 10 kΩ that cuts above 1.6 kHz, so a 490 Hz flicker goes straight past it." },
      { text: "100 nF", put: changed(BOARDS.ardSmooth, "C1", 100e-9), because: "That cuts above 160 Hz. The flicker gets smaller and rounder, but there are still volts of it." },
      { text: "10 µF", put: changed(BOARDS.ardSmooth, "C1", 10e-6), right: true, because: "That cuts above 1.6 Hz, about 300 times lower than the flicker, so only the average is left." },
    ],
    sums: [sum("cutoff", { R: 10e3, C: 10e-6 }, "R2 with 10 µF. It has to be far below 490 Hz.", { R: "R2", C: "C1" })],
    why: "It's the low-pass filter from the filter lessons, doing a different job: it keeps the average and drops the flicker. That gives you a control voltage set by a number.",
    hear: "The price is speed. With 10 µF the voltage takes about a tenth of a second to follow a change, so it's fine for a slow sweep and useless for audio. A light cell is slow enough to do this smoothing by itself.",
  },
  {
    id: "ard-knob",
    title: "Read a knob",
    task: "The knob sends A0 anything from 0 to 5 V, and analogRead turns that into 0 to 1023. analogWrite only takes 0 to 255. The sketch ignores the knob for now: make it set the brightness, from off to full.",
    parts: running(BOARDS.ardKnob, KNOB("100")),
    goals: [
      { text: "At a quarter turn, D9 averages about 1.2 V", of: { dc: ["ARD1", D9] }, knobs: 0.25, min: 1.05, max: 1.35 },
      { text: "At three quarters, about 3.5 V", of: { dc: ["ARD1", D9] }, knobs: 0.75, min: 3.3, max: 3.8 },
    ],
    hints: [
      "The number from the knob is already in knob. It only has to get to analogWrite, at the right size.",
      "The biggest it can be is 1023, and the biggest analogWrite takes is 255. How many times smaller is that?",
      "Write knob / 4 where the 100 is.",
    ],
    answer: sketched(BOARDS.ardKnob, KNOB("knob / 4")),
    sums: [sum("steps", { volts: 2.5 }, "What analogRead says with the knob halfway.", {})],
    why: "The knob isn't in the light's circuit at all. It sends a number, and the sketch decides what to do with it. The same knob can be a speed, a depth or a choice of eight patterns, without moving a wire. (Three quarters of 5 V is 3.75 V, but the LED's current drags the pin down a little.)",
    hear: "Try 255 - knob / 4 to turn the knob round, or (long)knob * knob / 4104 for a curve more like an audio pot's. Without (long) the sum passes 32767, the most an int can hold, and comes out wrong.",
  },
  {
    id: "ard-lfo",
    title: "An LFO in five lines",
    task: "D9 lights the LED inside VT1, and its light cell pulls the guitar down: an optical tremolo. The sketch holds the light still. Make it swell and fade in a wave, with the knob on A0 setting the speed.",
    parts: running(BOARDS.ardTrem, LFO.replace(/ {2}\/\/ One step[^]*?-= TWO_PI;\n\n/, "").replace("128 + 127 * sin(angle)", "128")),
    goals: [
      { text: "A 500 Hz note goes up and down by 4 dB or more", of: { moves: 500 }, min: 4 },
      { text: "Knob halfway: 3 to 6 times a second", of: { pulses: 500 }, min: 3, max: 6 },
      { text: "Knob right down: 2 times a second or less", of: { pulses: 500 }, knobs: { VR1: 0 }, min: 0.3, max: 2 },
    ],
    hints: [
      "sin(angle) goes from −1 to 1 and back as angle grows. The angle is there, but nothing makes it grow.",
      "Each trip round takes about 2 ms, and a whole wave is TWO_PI. So add TWO_PI * speed * 0.002 to angle every time, and take TWO_PI off once it's past it.",
      "Then make the light follow: analogWrite wants 0 to 255, so 128 + 127 * sin(angle).",
      "Before analogWrite: angle += TWO_PI * speed * 0.002; if (angle > TWO_PI) angle -= TWO_PI; and then analogWrite(LED, 128 + 127 * sin(angle));",
    ],
    answer: sketched(BOARDS.ardTrem, LFO),
    sums: [
      sum("steps", { volts: 2.5 }, "The knob halfway. Divided by 128 that's 4, and the sketch adds 1.", {}),
      sum("led", { volts: 5, R: 1e3 }, "The LED at its brightest.", { R: "R2" }),
    ],
    why: "Compare it with the phase-shift oscillator: two op-amps' worth of parts there, five lines here, and changing the shape means typing. The guitar never touches the Arduino, so it stays as clean as the op-amp it goes through.",
    hear: "Try sin(angle) > 0 ? 255 : 0 for a chop, or angle * 40 for a ramp. It runs a little slower than the sum says, because sin itself takes the chip about a tenth of a millisecond.",
  },
  fromDrawing("draw-ard-trem", "Read it, build it: Arduino tremolo", running(BOARDS.ardTrem, LFO), {
    task: "Build that tremolo from its schematic. The sketch comes loaded.",
    goals: [
      { text: "A 500 Hz note goes up and down by 4 dB or more", of: { moves: 500 }, min: 4 },
      { text: "Knob halfway: 3 to 6 times a second", of: { pulses: 500 }, min: 3, max: 6 },
    ],
    hints: [
      "Start with the Nano: 9 V goes to VIN, pin 30, and ground to pin 29, right beside it. Its 5 V pin feeds the top of the knob.",
      "There are two circuits that only meet in light. D9, R2 and the LED side of VT1 are one. The guitar, U1 and the cell side are the other.",
      "R3 and R4 make 4.5 V for U1 from the battery, not from the Arduino.",
    ],
    sums: [
      sum("opamp", { feedback: 33e3, ground: 10e3 }, "R8 and R9, which make up for what R6 and the cell lose.", { feedback: "R8", ground: "R9" }),
      sum("led", { volts: 5, R: 1e3 }, "R2 and the LED.", { R: "R2" }),
    ],
    why: "Nearly every optical pedal can take this: wherever a vactrol's LED was driven by an oscillator, an Arduino pin and a resistor will do.",
    hear: "Load another example into the sketch and see what else the same wiring can do.",
  }),
  ...rounds("ard-pot", "A resistor you set with a number", running(BOARDS.ardPot, STEPS), [
    {
      gaps: ["U2", "W4", "W9", "W10", "W11", "W18"],
      task: "The MCP41010 is a 10 kΩ pot with no knob: an Arduino sends it a number, and its wiper moves. Wire it in, so the sketch's pattern becomes a stepped tremolo.",
      goals: [
        { text: "A 500 Hz note goes up and down by 12 dB or more", of: { moves: 500 }, min: 12 },
        { text: "And still gets through at full level or near it", of: { gain: 500, volts: 0.1 }, min: -20 },
      ],
      hints: [
        "Three wires carry the number: select from D10, clock from D13 and data from D11. They're the chip's pins 1, 2 and 3.",
        "The other side is an ordinary pot. A, pin 5, is the top and takes U1's output. B, pin 7, sits at 2.5 V, where the signal rests. The wiper, pin 6, goes to C3.",
        "It runs from the Arduino's 5 V on pin 8, with ground on pin 4.",
      ],
      sums: [sum("bias", { supply: 5, top: 10e3, bottom: 10e3 }, "R3 and R4: where the signal rests, in the middle of what the pot can take.", { top: "R3", bottom: "R4" })],
      why: "This is how digitally controlled pedals keep their sound analogue. The guitar runs through a real resistor track, and only the wiper's place is digital. Add a memory for the numbers and an analogue circuit can have presets.",
      hear: "One of these can replace any pot whose signal stays between 0 and 5 V. It needs U1 on 5 V too, which is why that's an MCP6002: a TL072 can't work from so little.",
    },
  ]).map((l) => ({ ...l, id: "ard-pot", title: "A resistor you set with a number" })),
  {
    id: "ard-pot-level",
    title: "Which number?",
    task: "The digital pot is the volume here, sent 255 for full. Which number makes the guitar half as big, which is 6 dB quieter?",
    parts: running(BOARDS.ardPot, LEVEL(255)),
    goals: [{ text: "500 Hz comes out 5 to 7.5 dB quieter", of: { gain: 500, volts: 0.1 }, min: -7.5, max: -5 }],
    options: [
      { text: "50", put: sketched(BOARDS.ardPot, LEVEL(50)), because: "It isn't a percentage. 50 of 256 steps is a fifth of the way up, which is about 14 dB down." },
      { text: "128", put: sketched(BOARDS.ardPot, LEVEL(128)), right: true, because: "Half of 256 steps puts the wiper halfway along the track, so half the signal is left." },
      { text: "249, 6 less than 255", put: sketched(BOARDS.ardPot, LEVEL(249)), because: "The steps are even slices of the track, not decibels. 6 steps from the top is a change you can't hear." },
    ],
    sums: [sum("divider", { top: 5e3, bottom: 5e3 }, "The 10 kΩ track, split in half by the wiper.", {})],
    why: "It's a linear pot, so its steps sound bunched up: huge near the bottom and nothing near the top. In a sketch you can fix that with a list of levels that go up evenly in decibels, which no real pot does perfectly.",
    hear: "In the sketch, try 128, 64, 32 and 16. Each is the same 6 dB quieter than the last.",
  },
  {
    id: "ard-pattern",
    title: "A tremolo with a rhythm",
    task: "This sketch steps the volume between full and off, two steps of 125 ms each: a plain chop. Make it chop at the same speed but only ever go halfway down, by changing the numbers in the list.",
    parts: running(BOARDS.ardPot, PATTERN),
    goals: [
      { text: "A 500 Hz note goes up and down by 5 to 8 dB", of: { moves: 500 }, min: 5, max: 8 },
      { text: "3 to 5 times a second", of: { pulses: 500 }, min: 3, max: 5 },
    ],
    hints: [
      "pattern holds the volumes, played one after another. 255 is full and 0 is off.",
      "Halfway down is 6 dB quieter, and you've met the number for that.",
      "byte pattern[] = { 255, 128 };",
    ],
    answer: sketched(BOARDS.ardPot, PATTERN.replace("{ 255, 0 }", "{ 255, 128 }")),
    sums: [sum("divider", { top: 5e3, bottom: 5e3 }, "The quiet step, with the wiper halfway.", {})],
    why: "The list is a sequencer. An analogue tremolo repeats one wave for ever, but a sketch can play any pattern, and a second knob could choose between several.",
    hear: "Try { 255, 60, 160, 60, 255, 60, 160, 0 } and change both 2s below it, in beat and its remainder, to match: beat = (beat + 1) % 8. If you hear a tick at each step, that's zipper noise, the price of jumping instead of gliding.",
  },
  {
    id: "ard-bias",
    title: "Where the guitar has to sit",
    task: "Now the guitar goes through the Arduino: in on A0, out on D9. A guitar swings above and below zero, but A0 only reads 0 to 5 V. R3 is 10 kΩ from the 5 V. Which R4, to ground, lets loud notes through whole?",
    parts: [...running(BOARDS.ardAudio, THROUGH).filter((p) => p.id !== "R4"), ...changed(BOARDS.ardAudio, "R4", 2.2e3)],
    goals: [
      { text: "A0 rests at about 2.5 V", of: { dc: ["ARD1", A0] }, min: 2.2, max: 2.8 },
      { text: "Loud notes gain 3% harmonics or less", of: { added: 220 }, max: 0.03 },
    ],
    options: [
      { text: "1 kΩ, to keep it near ground", put: changed(BOARDS.ardAudio, "R4", 1e3), because: "That rests at 0.45 V, so the bottom of every loud note is below anything A0 can read, and it's cut off flat." },
      { text: "10 kΩ, the same as R3", put: changed(BOARDS.ardAudio, "R4", 10e3), right: true, because: "Halfway, with 2.5 V of room each way. It's the bias from the op-amp lessons, with 5 V in place of 9 V." },
      { text: "100 kΩ, to use all of the 5 V", put: changed(BOARDS.ardAudio, "R4", 100e3), because: "That rests at 4.5 V, so the top of every loud note is cut off instead." },
    ],
    sums: [
      sum("bias", { supply: 5, top: 10e3, bottom: 10e3 }, "R3 and R4.", { top: "R3", bottom: "R4" }),
      sum("opamp", { feedback: 47e3, ground: 10e3 }, "R5 and R6 make the guitar big enough to use most of the 1024 steps.", { feedback: "R5", ground: "R6" }),
    ],
    why: "When an analogue stage clips it can sound good. When analogRead runs out of numbers it stops dead at 0 or 1023. A real pin can also be destroyed below 0 V or above 5 V, so U1 runs from the Arduino's own 5 V: it can't send more than that.",
    hear: "Listen on the bench: even with nothing else done to it, the guitar is a bit rough. That's 256 levels, about 19,000 times a second, and nobody's idea of hi-fi.",
  },
  {
    id: "ard-whine",
    title: "Lose the whine",
    task: "Play this one first. The guitar is buried under a loud whine, because D9 flicks 490 times a second, right in the middle of the guitar's notes. Make it flick faster than anyone can hear.",
    parts: running(BOARDS.ardAudio, WHINES),
    goals: [
      { text: "90% or more of what comes out is the note", of: { left: 220 }, min: 0.9 },
      { text: "Within 3 dB of the level it went in at", of: { gain: 220, volts: 0.1 }, min: -3, max: 3 },
    ],
    hints: [
      "Bigger filter capacitors would take the whine out, and the guitar with it. The flicker has to move instead.",
      "D9's speed comes from a timer inside the chip, which counts the 16 MHz clock divided by 64. The setting is called TCCR1B, and its lowest three bits choose the divider. 001 means don't divide.",
      "In setup(): TCCR1B = TCCR1B & 0b11111000 | 0x01; keeps the other bits and sets those three. D9 then runs at 31 kHz.",
    ],
    answer: sketched(BOARDS.ardAudio, THROUGH),
    sums: [sum("steep", { R: 10e3, first: 10e-9, second: 4.7e-9 }, "R7, R8, C4 and C5 smooth D9 back into a wave. Anything flicking far above this is gone.", { R: "R7 R8", first: "C4", second: "C5" })],
    why: "It's the same trade as the BBD's clock whine: keep the switching far above the sound, then filter it off. Leave timer 0, which works D5 and D6, alone: delay() and millis() count by it.",
    hear: "Now listen for what's left: a slight grit on quiet notes, and less treble. Delete the ADCSRA line and it gets rougher, as analogRead drops from about 26 to 104 millionths of a second.",
  },
  {
    id: "ard-crush",
    title: "A bitcrusher",
    task: "Lo-fi on purpose. Each sample is a number from 0 to 255, which is 8 bits. Add a line that throws the lowest 5 bits away, so only 8 different levels are left.",
    parts: running(BOARDS.ardAudio, CRUSHED("")),
    goals: [
      { text: "A medium note gains 20% harmonics or more", of: { added: 220, volts: 0.1 }, min: 0.2 },
      { text: "And still comes out within 6 dB", of: { gain: 220, volts: 0.1 }, min: -6, max: 6 },
    ],
    hints: [
      "level >> 5 slides the bits 5 places down, and the lowest 5 fall off the end. It also makes the number 32 times smaller.",
      "Slide them back up with << 5. The lost bits come back as zeros.",
      "Before analogWrite: level = (level >> 5) << 5;",
    ],
    answer: sketched(BOARDS.ardAudio, CRUSHED("  level = (level >> 5) << 5;\n")),
    sums: [sum("steps", { volts: 0.57 }, "A medium note's peak, after U1. Divide by 4, then by 32, and it's only one or two levels.", {})],
    why: "Diodes flatten the tops of a wave and leave the middle alone. This turns the whole wave into a staircase, and it's worst for quiet notes, which is the opposite of a fuzz: it gets dirtier as the note dies, then cuts out.",
    hear: "Load the Bitcrusher example: it holds each sample for longer too, and puts the amount on the knob. Holding samples adds notes that weren't played, which slide the wrong way when you bend a string.",
  },
  {
    id: "ard-memory",
    title: "How much echo fits?",
    task: "An echo is a list of samples, played back a while after they were put in. This sketch gets round its loop about 6,850 times a second, and keeps one byte each time. Which list gives an echo of at least 200 ms?",
    parts: running(BOARDS.ardAudio, LONG(200)),
    goals: [{ text: "The echo comes 200 ms or more behind", of: { arrives: 440 }, min: 0.2 }],
    options: [
      { text: "500 bytes", put: sketched(BOARDS.ardAudio, LONG(500)), because: "That's 73 ms: a slapback, and a tight one." },
      { text: "1500 bytes", put: sketched(BOARDS.ardAudio, LONG(1500)), right: true, because: "That's 219 ms, and it leaves about 500 bytes for everything else." },
      { text: "4000 bytes", put: sketched(BOARDS.ardAudio, LONG(4000)), because: "It would be over half a second, but the Nano has 2,048 bytes in all. The sketch can't run." },
    ],
    sums: [
      sum("memory", { delay: 0.2, rate: 6850 }, "The bytes it takes.", {}),
      sum("memory", { bytes: 2048, rate: 6850 }, "The most there could be, if nothing else used any.", {}),
    ],
    why: "Memory is what an Arduino lacks for audio. The PT2399 has 44,000 bits of it for the same reason. Boards such as the Teensy, the Daisy Seed or an ESP32 have hundreds of times more, and run the same sort of sketch.",
    hear: "Sampling slower stretches the echo and dulls it, just as slowing a BBD's clock does. Put delayMicroseconds(100) in loop() to hear it.",
  },
  {
    id: "ard-echo",
    title: "Write the echo",
    task: "The list is here and going round, and each sample is stored in it, but D9 plays the sound as it comes in. Make it play what was stored one trip round the list ago.",
    parts: running(BOARDS.ardAudio, LONG(1000).replace("analogWrite(9, old);", "analogWrite(9, sound);").replace("  // What was put here one trip round the list ago.\n  int old = memory[place];\n", "").replace("  // Half the echo goes back in, so it repeats.\n  int mixed = sound + (old - 128) / 2;\n  memory[place] = constrain(mixed, 0, 255);", "  memory[place] = sound;")),
    goals: [{ text: "The sound comes out 130 to 170 ms late", of: { arrives: 440 }, min: 0.13, max: 0.17 }],
    hints: [
      "place goes round the list. Just before a new sample is stored at memory[place], what's there? It was put there exactly one trip ago.",
      "So read it before it's written over: int old = memory[place];",
      "Then play that instead: analogWrite(9, old). Both lines go before memory[place] = sound;",
    ],
    answer: sketched(BOARDS.ardAudio, LONG(1000)),
    sums: [sum("memory", { bytes: 1000, rate: 6850 }, "How late 1000 bytes makes it.", {})],
    why: "That's called a ring buffer, and it's how every digital delay, reverb, chorus and looper works. A chorus is this with the reading place sliding to and fro.",
    hear: "For repeats, store some of the echo again: memory[place] = constrain(sound + (old - 128) / 2, 0, 255). The 128 is the resting level, so only the wave gets halved. This gives the echo alone: mix it with the dry guitar in an op-amp, so the dry side never goes through the Arduino.",
  },
];
