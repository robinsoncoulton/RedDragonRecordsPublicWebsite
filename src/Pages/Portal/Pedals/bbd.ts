// Bucket-brigade delay: a row of tiny capacitors that hands the signal along at each clock tick, so the clock's
// speed sets the delay. Nothing here runs at the clock's own speed, which is far above what the simulator steps at.

/** The parts that set a clock chip's speed, measured with its oscillator held still at its switching point. */
export interface Timing {
  /** Supply, volts. */
  supply: number;
  /** The capacitor on OX1, farads. */
  farads: number;
  /** What flows through OX1 to charge it, amps. */
  amps: number;
  /** OX2 is in use: a resistor from there charges the capacitor both ways. Otherwise something else drains it and it snaps back. */
  bothWays: boolean;
  /** How far the capacitor's far end jumps, volts. Only matters when it charges both ways. */
  jump: number;
  /** The voltage a diode refills it to at once, volts, before the slow charging starts. */
  start: number;
}

/** Clock pulses a second. The chip halves its oscillator's speed to get two even phases. */
// shortcut: ignores the chip's own few pF and its slowing near 1 MHz, so very short delays come out a little too short.
export function clockRate({ supply, farads, amps, bothWays, jump, start }: Timing): number {
  if (supply < 3 || farads <= 0 || amps < 1e-9) return 0;
  // The oscillator switches at half the supply.
  const volts = bothWays ? supply * Math.log(1 + (2 * Math.max(0.1, jump)) / supply) : Math.max(0.1, supply / 2 - start);
  const period = (farads * volts) / amps;
  return Math.min(1e6, 0.5 / period);
}

/** The PT2399's delay for a resistor on its pin 6, seconds: fits its data sheet's table to 5%. */
export const echoTime = (ohms: number) => 0.028 + 11.4e-6 * ohms;

export class Buckets {
  private readonly volts: Float32Array;
  /** The clock pulse each was stored at. */
  private readonly when: Float64Array;
  private pulse = 0;
  private head = 0;
  private tail = 0;

  /** `pulses`: how many it takes to get through. `size`: the most steps it remembers, a power of two. */
  constructor(readonly pulses: number, private readonly size: number) {
    this.volts = new Float32Array(size);
    this.when = new Float64Array(size);
  }

  /** Every bucket holding the same voltage. */
  fill(volts: number) {
    this.volts.fill(volts);
    this.when.fill(0);
    this.head = this.tail = 0;
    this.when[0] = this.pulse;
  }

  /** Stores `volts` and returns what went in `this.pulses` ago. `passed`: how many pulses have passed since the last call. */
  step(volts: number, passed: number): number {
    const { when, size } = this;
    this.pulse += passed;
    this.head = (this.head + 1) % size;
    this.volts[this.head] = volts;
    when[this.head] = this.pulse;
    // A clock too slow for the memory loses its oldest buckets.
    if (this.tail === this.head) this.tail = (this.tail + 1) % size;
    const due = this.pulse - this.pulses;
    let next = (this.tail + 1) % size;
    while (next !== this.head && when[next] <= due) {
      this.tail = next;
      next = (next + 1) % size;
    }
    const gap = when[next] - when[this.tail];
    const share = gap > 0 ? Math.min(1, Math.max(0, (due - when[this.tail]) / gap)) : 0;
    return this.volts[this.tail] + share * (this.volts[next] - this.volts[this.tail]);
  }
}

/** Clock pulses a second from a comparator that empties `farads` each time `amps` have filled it to `top` volts. */
// shortcut: 0.3 µs a turn for the comparator and the emptying, and no stray capacitance, so the very shortest delays are approximate.
export const rampRate = (farads: number, amps: number, top: number) => (farads > 0 && amps > 1e-9 ? 1 / ((farads * Math.max(0.1, top - EMPTY)) / amps + 0.3e-6) : 0);
/** What the diode and the comparator's output leave on the capacitor, volts. */
export const EMPTY = 0.7;

/** How a bucket squashes loud signals. `middle` and `room`: see `Line` in library.ts. */
export const squash = (volts: number, supply: number, line: { middle: number; room: number }) => {
  const middle = line.middle * supply;
  const room = Math.max(0.01, line.room * supply);
  return middle + room * Math.tanh((volts - middle) / room);
};
