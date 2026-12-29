// An Arduino Nano: runs a sketch in step with the circuit. Its pins are read and driven at the moment the sketch gets to
// them, so how fast it samples, and what PWM sounds like, come out as they would for real.

import { compile } from "./sketch";

/** Clock cycles a second. */
const CLOCK = 16e6;
/** Below this the chip stops. */
const LEAST = 4;
/** Faster than anyone can hear, so only its average matters. */
const UNHEARD = 20e3;
/** Which timer drives each PWM pin, and what its lowest three bits divide the clock by. */
const TIMERS: Record<number, "TCCR0B" | "TCCR1B" | "TCCR2B"> = { 3: "TCCR2B", 5: "TCCR0B", 6: "TCCR0B", 9: "TCCR1B", 10: "TCCR1B", 11: "TCCR2B" };
const USUAL = [0, 1, 8, 64, 256, 1024, 0, 0];
const DIVIDES = { TCCR0B: USUAL, TCCR1B: USUAL, TCCR2B: [0, 1, 8, 32, 64, 128, 256, 1024] };
export const PWM_PINS = Object.keys(TIMERS).map(Number);

/** What the sketch has a pin doing: high for `duty` of the time, at `hz` if that's neither none nor all. */
interface Drive {
  duty: number;
  hz: number;
  /** A PWM timer's pin, whose speed the sketch can change. */
  timer?: "TCCR0B" | "TCCR1B" | "TCCR2B";
}

const PINS = 22;
export class Nano {
  /** The sketch's own clock, and how far the circuit has got, both in cycles. */
  t = 0;
  now = 0;
  private from = 0;
  // The chip's settings, as Arduino leaves them.
  TCCR0B = 3;
  TCCR1B = 3;
  TCCR2B = 4;
  ADCSRA = 0x87;
  /** What's wrong with the sketch, or went wrong while it ran. */
  fault?: string;
  /** Memory the sketch fills, bytes. */
  readonly bytes: number = 0;
  /** 0 in, 1 out, 2 in with a pull-up. */
  readonly modes = new Uint8Array(PINS);
  /** Goes up whenever a pin's mode changes. */
  changes = 0;
  /** How high each output has been over the last step, as a share of the supply. */
  readonly levels = new Float64Array(PINS);
  /** Each pin's voltage now and a step ago, as a share of the supply. Filled in by the simulator. */
  readonly volts = new Float64Array(PINS);
  readonly before = new Float64Array(PINS);
  /** Told of each change of a digital output, as chips listening to it need every one. */
  onWrite: (pin: number, high: boolean) => void = () => {};
  private readonly drives: Drive[] = Array.from({ length: PINS }, () => ({ duty: 0, hz: 0 }));
  private readonly sums = new Float64Array(PINS);
  private readonly since = new Float64Array(PINS);
  private readonly start?: (nano: Nano) => Iterator<void>;
  private running?: Iterator<void>;
  private born = 0;
  private dice = 1;

  constructor(readonly code: string) {
    try {
      const { start, bytes } = compile(code);
      this.start = start;
      this.bytes = bytes;
    } catch (e) {
      this.fault = (e as Error).message;
    }
  }

  /** Lets the sketch run for this long, on this supply. */
  step(seconds: number, supply: number) {
    this.from = this.now;
    this.now += seconds * CLOCK;
    if (supply < LEAST) return this.running && this.reset();
    if (!this.running && this.start && !this.fault) {
      this.born = this.t = this.from;
      this.running = this.start(this);
    }
    try {
      while (this.t <= this.now && !this.fault) this.running!.next();
    } catch (e) {
      this.fault = e instanceof RangeError ? "A function called itself too many times, and the memory ran out." : (e as Error).message;
    }
    for (let pin = 0; pin < PINS; pin++) {
      this.account(pin, this.now);
      this.levels[pin] = this.sums[pin] / (this.now - this.from);
      this.sums[pin] = 0;
    }
    this.before.set(this.volts);
  }

  /** Off: every pin lets go. */
  private reset() {
    this.running = undefined;
    [this.TCCR0B, this.TCCR1B, this.TCCR2B, this.ADCSRA] = [3, 3, 4, 0x87];
    this.modes.fill(0);
    this.levels.fill(0);
    this.sums.fill(0);
    this.drives.forEach((_, pin) => (this.drives[pin] = { duty: 0, hz: 0 }));
    this.changes++;
  }

  /** Adds up how long a pin has been high, from when it was last looked at. */
  private account(pin: number, until: number) {
    const { duty, hz, timer } = this.drives[pin];
    const start = Math.max(this.since[pin], this.from);
    this.since[pin] = until;
    const rate = timer ? this.speed(timer) : hz;
    if (duty === 0 || duty === 1 || rate >= UNHEARD) this.sums[pin] += duty * (until - start);
    else if (rate > 0) {
      const round = CLOCK / rate;
      const high = (t: number) => (Math.floor(t / round) + Math.min(1, ((t / round) % 1) / duty)) * duty * round;
      this.sums[pin] += high(until) - high(start);
    }
  }

  /** Times a second a timer's pins go up and down. Pins 5 and 6 count up only; the others up and down again. */
  private speed(timer: "TCCR0B" | "TCCR1B" | "TCCR2B") {
    const by = DIVIDES[timer][this[timer] & 7];
    return by && CLOCK / by / (timer === "TCCR0B" ? 256 : 510);
  }

  private drive(pin: number, next: Drive) {
    if (!(pin < PINS)) return;
    this.account(pin, this.t);
    this.drives[pin] = next;
  }

  // What a sketch can call, from here on.

  pinMode(pin: number, mode: number) {
    // A6 and A7 can only be read.
    if (pin >= 20 || this.modes[pin] === mode) return;
    this.drive(pin, this.drives[pin]);
    this.modes[pin] = mode;
    this.changes++;
  }
  write(pin: number, value: number) {
    if (pin >= 20) return;
    if (this.modes[pin] !== 1) return this.pinMode(pin, value ? 2 : 0);
    this.drive(pin, { duty: value ? 1 : 0, hz: 0 });
    this.onWrite(pin, !!value);
  }
  high(pin: number) {
    if (pin >= PINS) return 0;
    return Number(this.modes[pin] === 1 ? this.drives[pin].duty > 0.5 : this.volts[pin] > 0.5);
  }
  analogRead(pin: number) {
    const from = pin < 8 ? pin + 14 : pin;
    // Where the voltage was just as it looked, between the circuit's steps.
    const share = this.now > this.from ? Math.min(1, Math.max(0, (this.t - this.from) / (this.now - this.from))) : 1;
    const seen = from >= 14 && from < PINS ? this.before[from] + (this.volts[from] - this.before[from]) * share : 0;
    // It takes 13 ticks of its own clock, which is this many times slower.
    this.t += 13 * Math.max(2, 1 << (this.ADCSRA & 7));
    return Math.min(1023, Math.max(0, Math.floor(seen * 1024)));
  }
  analogWrite(pin: number, value: number) {
    this.pinMode(pin, 1);
    const timer = TIMERS[pin];
    if (!timer || value <= 0 || value >= 255) return this.write(pin, Number(timer ? value > 0 : value > 127));
    this.drive(pin, { duty: value / 255, hz: 0, timer });
  }
  tone(pin: number, hz: number) {
    this.pinMode(pin, 1);
    this.drive(pin, { duty: 0.5, hz });
  }
  shiftOut(data: number, clock: number, highFirst: number, value: number) {
    for (let bit = 0; bit < 8; bit++) {
      this.write(data, (value >> (highFirst ? 7 - bit : bit)) & 1);
      this.write(clock, 1);
      this.write(clock, 0);
    }
  }
  spi() {
    [10, 11, 13].forEach((pin) => this.pinMode(pin, 1));
  }
  transfer(value: number) {
    this.shiftOut(11, 13, 1, value);
    return 0;
  }
  wait(cycles: number) {
    this.t += cycles;
    return 0;
  }
  millis() {
    return Math.floor((this.t - this.born) / 16e3) >>> 0;
  }
  micros() {
    return (Math.floor((this.t - this.born) / 64) * 4) >>> 0;
  }
  /** The same numbers every time, as on the real one. */
  random(from: number, to: number) {
    this.dice = (Math.imul(this.dice, 1103515245) + 12345) & 0x7fffffff;
    return to > from ? from + Math.floor((this.dice / 0x80000000) * (to - from)) : from;
  }
  seed(n: number) {
    this.dice = n || 1;
    return 0;
  }
  map(x: number, a: number, b: number, c: number, d: number) {
    return (b === a ? -1 : Math.trunc(((x - a) * (d - c)) / (b - a)) + c) | 0;
  }
  sq(x: number, type: string) {
    return type === "float" ? Math.fround(x * x) : type === "int" ? ((x * x) << 16) >> 16 : type === "uint" ? (x * x) & 65535 : type === "long" ? Math.imul(x, x) : Math.imul(x, x) >>> 0;
  }
  list<T extends { [i: number]: number }>(list: T, values: number[]): T {
    values.forEach((v, i) => (list[i] = v));
    return list;
  }
  /** On the real one this quietly reads or spoils something else, which is far harder to find. */
  at(index: number, list: { length: number }, line: number) {
    if (index < 0 || index >= list.length) throw new Error(`Line ${line}: there's no [${index}]. That list goes from [0] to [${list.length - 1}].`);
    return index;
  }
}
