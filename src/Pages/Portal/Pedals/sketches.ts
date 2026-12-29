// Sketches to start from: what a new Arduino runs, and the examples in the editor. The lessons use some of them too.

/** What a new one runs, and the first example everybody learns from. */
export const STARTER = `// Blinks a light on pin D9.
const int LED = 9;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(500);
  digitalWrite(LED, LOW);
  delay(500);
}
`;

/** Turns an LED up and down in a smooth wave, from a light cell's point of view. */
export const LFO = `// Fades a light up and down: an LFO, for a tremolo.
const int LED = 9;
const int SPEED_KNOB = A0;

float angle = 0;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  // 1 to 9 waves a second.
  float speed = 1.0 + analogRead(SPEED_KNOB) / 128.0;

  // One step every 2 ms, and 2 x pi to a wave.
  angle += TWO_PI * speed * 0.002;
  if (angle > TWO_PI) angle -= TWO_PI;

  analogWrite(LED, 128 + 127 * sin(angle));
  delay(2);
}
`;

/** In one pin and out of another, as fast as it goes. */
export const THROUGH = `// Passes the guitar through: in on A0, out on D9.
void setup() {
  pinMode(9, OUTPUT);
  // PWM at 31 kHz on D9, too high to hear. It starts at 490 Hz.
  TCCR1B = TCCR1B & 0b11111000 | 0x01;
  // analogRead four times faster.
  ADCSRA = ADCSRA & 0b11111000 | 0x05;
}

void loop() {
  int sound = analogRead(A0);   // 0 to 1023
  analogWrite(9, sound / 4);    // 0 to 255
}
`;

export const CRUSH = `// A bitcrusher: fewer levels, and fewer samples.
// Knob on A1 for how much.
void setup() {
  pinMode(9, OUTPUT);
  TCCR1B = TCCR1B & 0b11111000 | 0x01;
  ADCSRA = ADCSRA & 0b11111000 | 0x05;
}

void loop() {
  static byte turn = 0;
  static byte bits = 4;

  int sound = analogRead(A0) / 4;
  // Throws the smallest bits away.
  sound = (sound >> bits) << bits;
  analogWrite(9, sound);

  // Holds each sample for longer.
  delayMicroseconds(150);

  // Looks at the knob now and then, not every time.
  if (++turn == 0) bits = map(analogRead(A1), 0, 1023, 0, 6);
}
`;

export const ECHO = `// An echo: remembers the sound and plays it back later.
const int LENGTH = 1500;
byte memory[LENGTH];
int place = 0;

void setup() {
  pinMode(9, OUTPUT);
  TCCR1B = TCCR1B & 0b11111000 | 0x01;
  for (int i = 0; i < LENGTH; i++) memory[i] = 128;
}

void loop() {
  int sound = analogRead(A0) / 4;
  // What was put here one trip round the list ago.
  int old = memory[place];
  analogWrite(9, old);

  // Half the echo goes back in, so it repeats.
  int mixed = sound + (old - 128) / 2;
  memory[place] = constrain(mixed, 0, 255);

  place = place + 1;
  if (place == LENGTH) place = 0;
}
`;

export const STEPS = `// Turns an MCP41010 digital pot to each level in a pattern.
#include <SPI.h>
const int SELECT = 10;

byte pattern[] = { 255, 60, 160, 60, 255, 60, 160, 0 };
int beat = 0;

void turnTo(byte level) {
  digitalWrite(SELECT, LOW);
  SPI.transfer(0x11);   // "set the pot"
  SPI.transfer(level);  // 0 to 255
  digitalWrite(SELECT, HIGH);
}

void setup() {
  pinMode(SELECT, OUTPUT);
  digitalWrite(SELECT, HIGH);
  SPI.begin();
}

void loop() {
  turnTo(pattern[beat]);
  beat = (beat + 1) % 8;
  delay(125);
}
`;

export const EXAMPLES: [string, string][] = [
  ["Blink a light", STARTER],
  ["LFO for a tremolo", LFO],
  ["Pattern on a digital pot", STEPS],
  ["Guitar straight through", THROUGH],
  ["Bitcrusher", CRUSH],
  ["Echo", ECHO],
];
