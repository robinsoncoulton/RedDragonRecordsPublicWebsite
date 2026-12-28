// The parts library: every diode, transistor and op-amp you can choose, with how it behaves and what it's for.
// Typical datasheet or SPICE values: good for relative tone, not for matching one particular part.
// A saved pedal stores these names, so don't rename one.

/** Thermal voltage at room temperature. */
export const VT = 0.02585;

interface Described {
  about: string;
}

/** Diode numbers from the forward voltage at 1 mA, which datasheets and multimeters give. */
const drop = (volts: number, n: number) => ({ is: 1e-3 / (Math.exp(volts / (n * VT)) - 1), n });

export const DIODES: Record<string, Described & { is: number; n: number; vz?: number }> = {
  "1N4148": { is: 2.52e-9, n: 1.752, about: "The standard small silicon diode. Clips at about 0.6 V: tight and fairly hard." },
  "1N914": { is: 2.52e-9, n: 1.752, about: "The older name for what is in practice a 1N4148. Found in the Big Muff." },
  "1N4001": { is: 14.1e-9, n: 1.984, about: "A 1 A power diode, common for protecting against a backwards battery. Clips a little softer than a 1N4148." },
  "1N4007": { is: 7.03e-9, n: 1.808, about: "The 1000 V version of the 1N4001, and the one shops always have." },
  "1N34A (germanium)": { is: 2e-7, n: 1.3, about: "The classic germanium diode. Clips early, at about 0.3 V, so it's quieter, softer and more compressed. Real ones vary a lot." },
  "1N60 (germanium)": { ...drop(0.3, 1.35), about: "A germanium diode much like the 1N34A. Many sold today are really Schottky diodes." },
  "1N270 (germanium)": { ...drop(0.27, 1.3), about: "A germanium diode close to the 1N34A, clipping slightly earlier." },
  "OA90 (germanium)": { ...drop(0.26, 1.35), about: "A European germanium diode, used like a 1N34A." },
  "BAT41 (Schottky)": { ...drop(0.4, 1.1), about: "A small Schottky diode, 0.4 V at 1 mA. Sits between germanium and silicon, and doesn't vary like germanium." },
  "BAT46 (Schottky)": { ...drop(0.32, 1.1), about: "A small Schottky diode, and a steady modern stand-in for germanium." },
  "BAT85 (Schottky)": { ...drop(0.29, 1.1), about: "A small Schottky diode with a drop close to germanium's." },
  "1N5711 (Schottky)": { ...drop(0.38, 1.05), about: "A small Schottky diode made for radio work. Similar to a BAT41." },
  "1N5817 (Schottky)": { is: 3.2e-5, n: 1.4, about: "A 1 A Schottky power diode with a very low drop. Best for protecting against a backwards battery; as a clipper it's very quiet." },
  "1N5819 (Schottky)": { ...drop(0.17, 1.05), about: "The 40 V version of the 1N5817, with a slightly higher drop." },
  "LED red": { is: 9.3e-20, n: 1.8, about: "Lights up as it clips, at about 1.7 V. Loud and open, with less compression than silicon." },
  "LED yellow": { ...drop(1.8, 1.8), about: "Clips slightly later than a red LED." },
  "LED green": { is: 3e-21, n: 1.9, about: "Clips at about 2 V. This is the traditional green kind; bright modern ones are nearer 2.5 V." },
  "LED blue": { is: 1e-27, n: 2, about: "Clips at nearly 3 V, so on a 9 V pedal the op-amp often clips first." },
  "LED white": { ...drop(2.7, 2), about: "A blue LED with a coating, and it clips like one." },
  "Zener 3.3 V": { is: 1e-9, n: 1.7, vz: 3.3, about: "Conducts backwards at 3.3 V, e.g. 1N4728A. Holds a voltage steady, or clips at two different levels." },
  "Zener 4.7 V": { is: 1e-9, n: 1.7, vz: 4.7, about: "Conducts backwards at 4.7 V, e.g. 1N4732A." },
  "Zener 5.1 V": { is: 1e-9, n: 1.7, vz: 5.1, about: "Conducts backwards at 5.1 V, e.g. 1N4733A. Often makes a 5 V supply for a digital chip." },
  "Zener 6.2 V": { is: 1e-9, n: 1.7, vz: 6.2, about: "Conducts backwards at 6.2 V, e.g. 1N4735A." },
  "Zener 9.1 V": { is: 1e-9, n: 1.7, vz: 9.1, about: "Conducts backwards at 9.1 V, e.g. 1N4739A. Protects a MOSFET's gate or limits a supply." },
  "Zener 12 V": { is: 1e-9, n: 1.7, vz: 12, about: "Conducts backwards at 12 V, e.g. 1N4742A. Protects 18 V pedals and MOSFET gates." },
};

/**
 * `order`: pins left to right with the flat (or tab) side facing you.
 * Germanium leaks (low `br`, about 1 µA); circuits like the FZ-1A have no other bias, so don't tidy it away.
 */
export interface Bjt extends Described {
  pnp?: true;
  /** Metal can, no flat side. */
  can?: true;
  /** Two transistors in one case; `bf` is each one's gain. */
  darlington?: true;
  is: number;
  bf: number;
  br: number;
  cjc: number;
  order: string;
}
export const BJTS: Record<string, Bjt> = {
  "2N5088": { is: 5.9e-15, bf: 500, br: 1.3, cjc: 4e-12, order: "EBC", about: "Low noise and high gain (about 500). The usual modern choice for a Big Muff." },
  "2N5089": { is: 5.9e-15, bf: 800, br: 1.3, cjc: 4e-12, order: "EBC", about: "A 2N5088 with even more gain." },
  "2N3904": { is: 6.7e-15, bf: 200, br: 0.74, cjc: 3.6e-12, order: "EBC", about: "The everyday American transistor, with medium gain (about 200). Good in boosts, buffers and fuzzes." },
  "2N2222": { is: 1.4e-14, bf: 200, br: 6, cjc: 7.3e-12, order: "EBC", about: "A sturdy general-purpose transistor. This is the PN2222A leg order; the P2N2222A is the other way round." },
  "2N4401": { is: 2.6e-14, bf: 180, br: 3.7, cjc: 6.5e-12, order: "EBC", about: "Much like a 2N3904, but handles more current." },
  "2N5551": { is: 2.5e-15, bf: 130, br: 3.2, cjc: 5e-12, order: "EBC", about: "A high-voltage type with modest gain, so it makes a gentler fuzz." },
  MPSA18: { is: 3e-14, bf: 1000, br: 5, cjc: 2.5e-12, order: "EBC", about: "Very high gain (about 1000) and very low noise. Used in later Big Muffs." },
  "MPSA13 (Darlington)": { darlington: true, is: 1e-14, bf: 110, br: 2, cjc: 5e-12, order: "EBC", about: "Two transistors in one case, for a gain of over 10,000. It needs about 1.2 V to turn on. The heart of the Bazz Fuss." },
  "BC517 (Darlington)": { darlington: true, is: 2e-14, bf: 180, br: 2, cjc: 5e-12, order: "CBE", about: "The European Darlington, with a gain of about 30,000. Older Philips ones have the legs the other way round." },
  BC107B: { can: true, is: 1.8e-14, bf: 300, br: 5, cjc: 4.5e-12, order: "EBC", about: "A metal-can silicon transistor from the 1960s, close to a BC108." },
  BC108B: { can: true, is: 1.8e-14, bf: 300, br: 5, cjc: 4.5e-12, order: "EBC", about: "The metal-can silicon transistor of late-1960s Fuzz Faces. Bright and aggressive." },
  BC109C: { can: true, is: 1.8e-14, bf: 500, br: 5, cjc: 4.5e-12, order: "EBC", about: "The low-noise, high-gain member of the BC108 family." },
  BC337: { is: 4e-14, bf: 350, br: 8, cjc: 12e-12, order: "CBE", about: "Handles up to 0.8 A, with good gain. Slightly darker than small types because its internal capacitance is higher." },
  BC547B: { is: 1.8e-14, bf: 300, br: 5, cjc: 4e-12, order: "CBE", about: "The everyday European transistor. Same electronics as a BC108 in plastic, with the legs the other way round from American types." },
  BC549C: { is: 1.8e-14, bf: 520, br: 5, cjc: 4e-12, order: "CBE", about: "A low-noise, high-gain BC547, and a good substitute for the 2N5088 if you turn it round." },
  BC550C: { is: 1.8e-14, bf: 520, br: 5, cjc: 4e-12, order: "CBE", about: "A BC549C that stands a higher voltage." },
  "2SC1815": { is: 1e-14, bf: 300, br: 4, cjc: 2e-12, order: "ECB", about: "The Japanese everyday transistor, used as the buffers in the original Tube Screamer. Note its leg order: the base is at one end." },
  "2SC945": { is: 1e-14, bf: 250, br: 4, cjc: 3e-12, order: "ECB", about: "An older Japanese general-purpose transistor, common in 1970s and 80s pedals. onsemi's KSC945 only has this leg order with a C at the end of its name; otherwise it's emitter, base, collector." },
  S8050: { is: 3e-14, bf: 200, br: 5, cjc: 9e-12, order: "EBC", about: "A cheap medium-power transistor found in most starter kits." },
  S9014: { is: 1.5e-14, bf: 400, br: 5, cjc: 3e-12, order: "EBC", about: "A cheap low-noise, high-gain transistor found in most starter kits." },
  "AC127 (NPN germanium)": { can: true, is: 2e-6, bf: 100, br: 2, cjc: 80e-12, order: "EBC", about: "A germanium NPN. Warm and dark, but it leaks, and its sound changes with temperature." },
  "2N1308 (NPN germanium)": { can: true, is: 1e-6, bf: 100, br: 2, cjc: 20e-12, order: "EBC", about: "An American germanium NPN made for early computers. Brighter than an AC127." },
  "2N3906 (PNP)": { pnp: true, is: 1.4e-15, bf: 180, br: 5, cjc: 4.5e-12, order: "EBC", about: "The PNP twin of the 2N3904." },
  "2N4403 (PNP)": { pnp: true, is: 6.5e-16, bf: 180, br: 3.6, cjc: 8.5e-12, order: "EBC", about: "The PNP twin of the 2N4401." },
  "2N2907 (PNP)": { pnp: true, is: 6.5e-16, bf: 200, br: 3.6, cjc: 8e-12, order: "EBC", about: "The PNP twin of the 2N2222. This is the PN2907A leg order." },
  "2N5087 (PNP)": { pnp: true, is: 6.7e-15, bf: 400, br: 3, cjc: 4e-12, order: "EBC", about: "Low noise and high gain: the PNP partner of the 2N5088." },
  "BC327 (PNP)": { pnp: true, is: 4e-14, bf: 300, br: 8, cjc: 12e-12, order: "CBE", about: "The PNP twin of the BC337." },
  "BC557B (PNP)": { pnp: true, is: 2e-14, bf: 290, br: 5, cjc: 5e-12, order: "CBE", about: "The PNP twin of the BC547B." },
  "BC559C (PNP)": { pnp: true, is: 2e-14, bf: 500, br: 5, cjc: 5e-12, order: "CBE", about: "The low-noise, high-gain PNP partner of the BC549C." },
  "2SA1015 (PNP)": { pnp: true, is: 1e-14, bf: 250, br: 4, cjc: 4e-12, order: "ECB", about: "The PNP twin of the 2SC1815." },
  "AC128 (PNP germanium)": { can: true, pnp: true, is: 2e-6, bf: 90, br: 2, cjc: 100e-12, order: "EBC", about: "The classic germanium Fuzz Face transistor. Warm, and cleans up well from the guitar's volume knob. Leaks and drifts with heat." },
  "OC44 (PNP germanium)": { can: true, pnp: true, is: 1e-6, bf: 100, br: 2, cjc: 10e-12, order: "EBC", about: "The germanium transistor of the Dallas Rangemaster treble booster. Brighter than an AC128." },
  "OC71 (PNP germanium)": { can: true, pnp: true, is: 1e-6, bf: 50, br: 2, cjc: 40e-12, order: "EBC", about: "An early, low-gain germanium type in a painted glass case, used in early British fuzzes." },
  "NKT275 (PNP germanium)": { can: true, pnp: true, is: 2e-6, bf: 80, br: 2, cjc: 60e-12, order: "EBC", about: "The germanium transistor in the first Fuzz Faces. Genuine ones are rare and often faked." },
};

export const JFETS: Record<string, Described & { p?: true; vto: number; beta: number; lambda: number; order: string }> = {
  "2N5457": { vto: -1.5, beta: 1.3e-3, lambda: 0.01, order: "DSG", about: "A general-purpose audio JFET, good for clean boosts and for sounding like a valve stage." },
  "2N5458": { vto: -2.5, beta: 0.96e-3, lambda: 0.01, order: "DSG", about: "A 2N5457 that passes more current (about 6 mA fully on)." },
  "2N5485": { vto: -2, beta: 1.75e-3, lambda: 0.01, order: "DSG", about: "A radio JFET that works well in phasers and boosts." },
  "2N5486": { vto: -4, beta: 0.87e-3, lambda: 0.01, order: "DSG", about: "A 2N5485 with a wider range: about 14 mA fully on, and about −4 V to turn off." },
  "2N3819": { vto: -3, beta: 1.2e-3, lambda: 0.01, order: "DGS", about: "An old general-purpose JFET. Some makers swap drain and source, which makes no difference in most circuits." },
  J201: { vto: -0.8, beta: 1e-3, lambda: 0.01, order: "DSG", about: "Turns off at under 1 V, so it distorts easily on 9 V. A favourite for amp-in-a-box pedals; now mostly surface-mount." },
  J113: { vto: -1.7, beta: 2.9e-3, lambda: 0.01, order: "DSG", about: "A switching JFET with about 100 Ω when on. Used for silent switching, and a cheap booster." },
  J112: { vto: -3, beta: 3.3e-3, lambda: 0.01, order: "DSG", about: "A J113 with a lower resistance when on, about 50 Ω." },
  MPF102: { vto: -3, beta: 1e-3, lambda: 0.01, order: "DSG", about: "A hobby classic for boosts and buffers. Individual ones vary widely." },
  BF245A: { vto: -1.6, beta: 1.6e-3, lambda: 0.01, order: "GSD", about: "A European JFET, similar to a 2N5457. Note its leg order: the gate is at one end." },
  "2SK30A": { vto: -1.2, beta: 1.4e-3, lambda: 0.01, order: "SGD", about: "The Japanese audio JFET, used for switching and buffers in many Boss pedals." },
  "2SK170": { vto: -0.45, beta: 0.04, lambda: 0.01, order: "DGS", about: "Extremely low noise and a lot of gain. Often faked; the LSK170 is the modern version." },
  "2N5460 (P-channel)": { p: true, vto: -2.5, beta: 0.6e-3, lambda: 0.01, order: "SDG", about: "A P-channel JFET: works upside down, with its source towards the + supply." },
  "J175 (P-channel)": { p: true, vto: -4, beta: 1e-3, lambda: 0.01, order: "DGS", about: "A P-channel switching JFET, about 125 Ω when on." },
};

export const MOSFETS: Record<string, Described & { vto: number; beta: number; cgs: number; cgd: number; order: string; p?: true; lambda?: number }> = {
  BS170: { vto: 1.8, beta: 0.06, cgs: 24e-12, cgd: 7e-12, order: "DGS", about: "The small MOSFET of most boosters. Static can kill its gate, so touch something earthed before you handle it." },
  "2N7000": { vto: 2, beta: 0.05, cgs: 20e-12, cgd: 5e-12, order: "SGD", about: "Nearly the same as a BS170 with the legs the other way round." },
  IRF510: { vto: 3.5, beta: 1.5, cgs: 160e-12, cgd: 20e-12, order: "GDS", about: "A power MOSFET (TO-220 case with a metal tab). Its large gate capacitance dulls the treble after a high-resistance source." },
  IRF520: { vto: 3.5, beta: 3, cgs: 300e-12, cgd: 40e-12, order: "GDS", about: "A larger IRF510: more current, and more treble lost at the gate." },
  // Fitted to the typical curves in TI's data sheet. The legs are those of a stand-in on its own: the chip has no such package.
  "CD4007 (N-channel)": { vto: 1.4, beta: 0.27e-3, lambda: 0.01, cgs: 3e-12, cgd: 2e-12, order: "DGS", about: "One of the three N-channel transistors in a CD4007 logic chip, drawn on its own. On the chip, drain, gate and source are pins 8, 6, 7; 5, 3, 4; or 12, 10, 9. Pin 7 must go to ground." },
  "CD4007 (P-channel)": { p: true, vto: 1.4, beta: 0.27e-3, lambda: 0.01, cgs: 3e-12, cgd: 2e-12, order: "DGS", about: "One of the three P-channel transistors in a CD4007 logic chip, drawn on its own. On the chip, drain, gate and source are pins 13, 6, 14; 1, 3, 2; or 12, 10, 11. Pin 14 must go to the + supply." },
};

/** Works upside down, with its emitter or source towards the + supply. */
export const isP = (model = "") => !!(BJTS[model]?.pnp || JFETS[model]?.p || MOSFETS[model]?.p);

export interface Opamp extends Described {
  dual: boolean;
  /** How close the output gets to the − and + supply pins, volts. */
  low: number;
  high: number;
  /** Gain × bandwidth, MHz: at a gain of 100, treble starts to fall at a hundredth of this. */
  gbw: number;
  /** The fastest the output can move, V/µs. */
  slew: number;
  /** The capacitor between pins 1 and 8 that `gbw` and `slew` are for, farads. A bigger one there slows the chip in proportion. */
  comp?: number;
  /** What the spare pins (1, 5, 8) do on a single, where it isn't the usual. */
  spare?: Record<number, string>;
}
const COMP = "Compensation: a small capacitor here sets the chip's speed.";
export const OPAMPS: Record<string, Opamp> = {
  TL072: { dual: true, low: 1.5, high: 1.5, gbw: 3, slew: 13, about: "The default pedal op-amp: two in one chip, quick and quiet, with JFET inputs that barely load the guitar." },
  JRC4558: { dual: true, low: 1, high: 1, gbw: 3, slew: 1, about: "The Tube Screamer chip. Slower than a TL072, which slightly softens hard-driven treble." },
  JRC4559: { dual: true, low: 1, high: 1, gbw: 6, slew: 2, about: "A 4558 at twice the speed." },
  NJM4580: { dual: true, low: 1, high: 1, gbw: 15, slew: 5, about: "A low-noise, much faster relative of the 4558." },
  NE5532: { dual: true, low: 1.2, high: 1.2, gbw: 12, slew: 5, about: "The studio standard: very quiet with low-resistance sources. It draws more current, so batteries go sooner." },
  OPA2134: { dual: true, low: 1.2, high: 1.2, gbw: 8, slew: 20, about: "A hi-fi op-amp with JFET inputs. Very clean, and dearer than a TL072." },
  LM833: { dual: true, low: 1.2, high: 1.2, gbw: 15, slew: 7, about: "A cheap low-noise audio op-amp, close to an NE5532." },
  LF353: { dual: true, low: 1.5, high: 1.5, gbw: 4, slew: 13, about: "An older relative of the TL072, with a little more noise." },
  TL082: { dual: true, low: 1.5, high: 1.5, gbw: 3, slew: 13, about: "A TL072 without the low-noise promise." },
  TL062: { dual: true, low: 1.5, high: 1.5, gbw: 1, slew: 3.5, about: "The low-power TL072. Kind to batteries, but slower and noisier." },
  TL022: { dual: true, low: 1, high: 1, gbw: 0.5, slew: 0.5, about: "A very low-power dual op-amp from the 1970s. Slow, so high treble sags when it's asked for gain. A TL062 is the usual stand-in." },
  LM1458: { dual: true, low: 1.5, high: 1.5, gbw: 1, slew: 0.5, about: "Two 741s in one chip." },
  LM358: { dual: true, low: 0.02, high: 1.5, gbw: 0.7, slew: 0.3, about: "Works down to ground on a single supply, so it suits LFOs. Slow, and its crossover distortion (not simulated) makes it a poor choice for clean audio." },
  TLC2272: { dual: true, low: 0.05, high: 0.05, gbw: 2.2, slew: 3.6, about: "Swings right to both supplies, giving the most headroom from 9 V. Never give it more than 16 V." },
  TL071: { dual: false, low: 1.5, high: 1.5, gbw: 3, slew: 13, about: "One TL072 op-amp on its own. It has the same pins as a 741, so it drops straight in." },
  LM741: { dual: false, low: 1.5, high: 1.5, gbw: 1, slew: 0.5, about: "The original everyday op-amp. Slow, so treble falls away at high gain; that's part of the Distortion+ sound." },
  TL061: { dual: false, low: 1.5, high: 1.5, gbw: 1, slew: 3.5, about: "The low-power TL071." },
  TL081: { dual: false, low: 1.5, high: 1.5, gbw: 3, slew: 13, about: "A TL071 without the low-noise promise." },
  LF351: { dual: false, low: 1.5, high: 1.5, gbw: 4, slew: 13, about: "An older relative of the TL071." },
  LF356: { dual: false, low: 1.5, high: 1.5, gbw: 5, slew: 12, about: "A fast JFET-input op-amp from the 1970s. It draws more current than a TL071." },
  NE5534: { dual: false, low: 1.2, high: 1.2, gbw: 10, slew: 6, spare: { 1: "Offset trim or compensation. Usually left empty.", 5: COMP, 8: COMP }, about: "One very quiet op-amp. At gains below 3 it needs a 22 pF capacitor between pins 5 and 8, which is assumed here." },
  LM308: { comp: 30e-12, dual: false, low: 1.5, high: 1.5, gbw: 0.6, slew: 0.15, spare: { 1: COMP, 5: "Not connected inside.", 8: COMP }, about: "The RAT chip: very slow, which rounds off its distortion. A 30 pF capacitor between pins 1 and 8 sets its speed: try a bigger one for a softer sound. Without one, 30 pF is assumed." },
  OP07: { dual: false, low: 1.5, high: 1.5, gbw: 0.6, slew: 0.3, spare: { 5: "Not connected inside.", 8: "Offset trim. Usually left empty." }, about: "A precision op-amp. Nearly as slow as an LM308, and used in later RATs." },
  CA3140: { dual: false, low: 0.1, high: 2.5, gbw: 4.5, slew: 9, spare: { 8: "Strobe: turns the output off. Leave it empty." }, about: "MOSFET inputs that barely load anything, and it works down to ground. Clips unevenly on 9 V." },
};

/** Chips that aren't op-amps. `pins`: name and job of each, in order. */
export interface Chip extends Described {
  type: "ota" | "bbd" | "clock" | "echo";
  /** Bucket brigades only: how many there are, and which pins (from 0) the signal goes in and comes out of. */
  line?: { stages: number; input: number; outs: number[] };
  /** OTA only: has a Darlington follower on its output. */
  follower?: true;
  /** Which pins (from 0) take + and ground. */
  plus: number;
  minus: number;
  /** Pins that may be left empty. */
  spare: number[];
  pins: [string, string][];
}
const OTA_INPUTS: [string, string][] = [
  ["− input", "Pushes the output down. It only handles about 20 mV before distorting, so a resistor to the bias voltage shrinks the signal first."],
  ["+ input", "Pushes the output up. Usually sits at the bias voltage."],
  ["− supply", "Ground in a 9 V pedal."],
  ["bias current", "The volume control: the current fed in here sets how strongly the chip amplifies. Always feed it through a resistor, because more than 2 mA destroys the chip."],
];
const OUT_1 = "The delayed signal. It takes turns with the other output, so join them to fill in each other's gaps.";
export const CHIPS: Record<string, Chip> = {
  CA3080: {
    type: "ota", plus: 6, minus: 3, spare: [0, 7],
    about: "An OTA: an amplifier whose strength is set by a current, so another circuit can turn it up and down. The heart of the Dyna Comp, and of tremolos and ring modulators. Its output is a current, not a voltage. Long out of production, so many sold today are fakes.",
    pins: [["spare", "Not connected inside."], ...OTA_INPUTS, ["output", "A current, so it needs a resistor or capacitor to turn it into a voltage."], ["+ supply", "To +9 V."], ["spare", "Not connected inside."]],
  },
  CA3094: {
    type: "ota", follower: true, plus: 6, minus: 3, spare: [0, 7],
    about: "A CA3080 with a strong Darlington transistor on its output. The Small Stone uses five, marked EH1048. Out of production.",
    pins: [["OTA output", "The amplifier's own output, a current. A capacitor here makes a filter or a slow ramp."], ...OTA_INPUTS, ["follower output", "Follows pin 1, about 1.2 V lower, and can drive other stages."], ["+ supply", "To +9 V."], ["follower supply", "Feeds the follower. Usually joined to +9 V."]],
  },
  MN3207: {
    type: "bbd", plus: 4, minus: 0, spare: [6, 7], line: { stages: 1024, input: 2, outs: [6, 7] },
    about: "A bucket-brigade delay: 1024 tiny capacitors that pass the signal along like a line of people with buckets. Each clock tick moves it on, so a faster clock means a shorter delay. It needs an MN3102 to drive it. Modern copies are sold as V3207 or BL3207.",
    pins: [["ground", "Ground."], ["clock 1", "From the MN3102's clock 1."], ["input", "The signal, sitting a little above half the supply. Too loud and it distorts."], ["gate bias", "From the MN3102's pin 8: just under the supply."], ["+ supply", "4 to 10 V."], ["clock 2", "From the MN3102's clock 2, which ticks opposite to clock 1."], ["output 1", OUT_1], ["output 2", OUT_1]],
  },
  MN3205: {
    type: "bbd", plus: 4, minus: 0, spare: [2, 3], line: { stages: 4096, input: 6, outs: [2, 3] },
    about: "A bucket-brigade delay four times as long as the MN3207, for echoes of up to about 300 ms. The slow clock that needs also dulls the treble, which is the sound of analog delay. Modern copies are sold as V3205; keep those under 8 V. Its pins are in a different order from the MN3207's.",
    pins: [["ground", "Ground."], ["clock 2", "From the MN3102's clock 2."], ["output 1", OUT_1], ["output 2", OUT_1], ["+ supply", "4 to 9 V."], ["clock 1", "From the MN3102's clock 1, which ticks opposite to clock 2."], ["input", "The signal, sitting a little above half the supply. Too loud and it distorts."], ["gate bias", "From the MN3102's pin 8: just under the supply."]],
  },
  PT2399: {
    type: "echo", plus: 0, minus: 2, spare: [4],
    about: "A digital echo chip from karaoke machines, and the heart of most small delay pedals. One resistor sets the delay, from about 30 ms to 600 ms. It also has two op-amps for filtering what goes in and comes out. Never give it more than 6 V.",
    pins: [
      ["+ supply", "5 V, from a regulator. More than 6 V destroys it."],
      ["reference", "Half the supply, made inside. Needs a big capacitor to ground."],
      ["ground", "Ground for the sound."],
      ["digital ground", "Ground for the memory. Join it to pin 3."],
      ["clock out", "The memory's clock, for measuring. Usually left empty."],
      ["delay time", "The resistor from here to ground sets the delay: about 11 ms for each kΩ, on top of 28 ms. Keep at least 1 kΩ, or the chip can lock up when it's switched on."],
      ["control 1", "Needs 100 nF to ground."],
      ["control 0", "Needs 100 nF to ground."],
      ["integrator 1 out", "Joins pin 10 through 100 nF."],
      ["integrator 1 in", "Joins pin 9 through 100 nF."],
      ["integrator 2 in", "Joins pin 12 through 100 nF."],
      ["delayed signal", "The echo, straight from the memory and still rough, so it needs a filter."],
      ["filter 2 in", "The − input of the second op-amp, usually a filter for the echo."],
      ["filter 2 out", "The second op-amp's output."],
      ["filter 1 out", "The first op-amp's output. Whatever is here goes into the memory."],
      ["filter 1 in", "The − input of the first op-amp, where the guitar and the repeats are mixed."],
    ],
  },
  MN3102: {
    type: "clock", plus: 0, minus: 2, spare: [5],
    about: "The clock for an MN3207 or MN3205. A small capacitor and what charges it set its speed, and so the delay. A slow oscillator changing that current is what makes chorus and flanging. Modern copies are sold as V3102 or BL3102.",
    pins: [["+ supply", "4 to 10 V."], ["clock 1", "To the delay chip's clock 1."], ["ground", "Ground."], ["clock 2", "To the delay chip's clock 2."], ["OX3", "Oscillator output, to the timing capacitor."], ["OX2", "Oscillator output, to the timing resistor. Left empty when a transistor sets the speed instead."], ["OX1", "Oscillator input. The capacitor here and the current through it set the clock's speed."], ["gate bias", "To the delay chip's gate bias pin."]],
  },
};
/** Two op-amps in one case; an unknown model is taken for one. */
export const isDual = (model = "") => OPAMPS[model]?.dual ?? !CHIPS[model];

/**
 * Where each part's pin order was checked. Some are another maker's version (KSC1815 for 2SC1815). Only add one
 * after reading its pin drawing: anything not listed is shown as unchecked.
 */
export const SHEETS: Record<string, string> = {
  "2N3904": "https://www.onsemi.com/pdf/datasheet/2n3903-d.pdf",
  "2N4401": "https://www.onsemi.com/pdf/datasheet/2n4401-d.pdf",
  "MPSA18": "https://www.onsemi.com/pdf/datasheet/mpsa18-d.pdf",
  "BC517 (Darlington)": "https://www.onsemi.com/pdf/datasheet/bc517-d74z-d.pdf",
  "BC547B": "https://www.onsemi.com/pdf/datasheet/bc550-d.pdf",
  "BC549C": "https://www.onsemi.com/pdf/datasheet/bc550-d.pdf",
  "BC550C": "https://www.onsemi.com/pdf/datasheet/bc550-d.pdf",
  "2N2222": "https://www.onsemi.com/pdf/datasheet/pn2222a-d.pdf",
  "2SC1815": "https://www.onsemi.com/pdf/datasheet/ksc1815-d.pdf",
  "2SC945": "https://www.onsemi.com/pdf/datasheet/ksc945-d.pdf",
  "S8050": "https://www.onsemi.com/pdf/datasheet/ss8050-d.pdf",
  "S9014": "https://www.onsemi.com/pdf/datasheet/ss9014-d.pdf",
  "2N3906 (PNP)": "https://www.onsemi.com/pdf/datasheet/2n3906-d.pdf",
  "2N4403 (PNP)": "https://www.onsemi.com/pdf/datasheet/2n4403-d.pdf",
  "2N2907 (PNP)": "https://www.onsemi.com/pdf/datasheet/pn2907-d.pdf",
  "2N5087 (PNP)": "https://www.onsemi.com/pdf/datasheet/2n5087-d.pdf",
  "BC327 (PNP)": "https://www.onsemi.com/pdf/datasheet/bc327-d.pdf",
  "BC557B (PNP)": "https://www.onsemi.com/pdf/datasheet/bc556b-d.pdf",
  "2SA1015 (PNP)": "https://www.onsemi.com/pdf/datasheet/ksa1015-d.pdf",
  "2N5457": "https://www.onsemi.com/pdf/datasheet/2n5457-d.pdf",
  "2N5458": "https://www.onsemi.com/pdf/datasheet/2n5457-d.pdf",
  "2N5486": "https://www.onsemi.com/pdf/datasheet/2n5486-d.pdf",
  "J112": "https://www.onsemi.com/pdf/datasheet/j113-d.pdf",
  "J113": "https://www.onsemi.com/pdf/datasheet/j113-d.pdf",
  "MPF102": "https://www.onsemi.com/pdf/datasheet/mpf102-d.pdf",
  "BF245A": "https://www.onsemi.com/pdf/datasheet/bf245a-d.pdf",
  "2N5460 (P-channel)": "https://www.onsemi.com/pdf/datasheet/2n5460-d.pdf",
  "BS170": "https://www.onsemi.com/pdf/datasheet/mmbf170-d.pdf",
  "2N7000": "https://www.onsemi.com/pdf/datasheet/nds7002a-d.pdf",
  "TL072": "https://www.ti.com/lit/ds/symlink/tl072.pdf",
  "TL071": "https://www.ti.com/lit/ds/symlink/tl071.pdf",
  "TL022": "https://www.ti.com/lit/ds/symlink/tl022.pdf",
  "TL062": "https://www.ti.com/lit/ds/symlink/tl062.pdf",
  "TL061": "https://www.ti.com/lit/ds/symlink/tl061.pdf",
  "TL081": "https://www.ti.com/lit/ds/symlink/tl081.pdf",
  "JRC4558": "https://www.ti.com/lit/ds/symlink/rc4558.pdf",
  "JRC4559": "https://www.ti.com/lit/ds/symlink/rc4559.pdf",
  "NJM4580": "https://www.ti.com/lit/ds/symlink/rc4580.pdf",
  "NE5532": "https://www.ti.com/lit/ds/symlink/ne5532.pdf",
  "OPA2134": "https://www.ti.com/lit/ds/symlink/opa2134.pdf",
  "LM833": "https://www.ti.com/lit/ds/symlink/lm833.pdf",
  "LF353": "https://www.ti.com/lit/ds/symlink/lf353-n.pdf",
  "LM1458": "https://www.ti.com/lit/ds/symlink/lm1458.pdf",
  "LM358": "https://www.ti.com/lit/ds/symlink/lm358.pdf",
  "TLC2272": "https://www.ti.com/lit/ds/symlink/tlc2272.pdf",
  "LM741": "https://www.ti.com/lit/ds/symlink/lm741.pdf",
  "LF356": "https://www.ti.com/lit/ds/symlink/lf356.pdf",
  "NE5534": "https://www.ti.com/lit/ds/symlink/ne5534.pdf",
  "OP07": "https://www.ti.com/lit/ds/symlink/op07.pdf",
  "BC107B": "https://my.centralsemi.com/datasheets/BC107.PDF",
  "BC108B": "https://my.centralsemi.com/datasheets/BC107.PDF",
  "BC109C": "https://my.centralsemi.com/datasheets/BC107.PDF",
  "2N3819": "https://my.centralsemi.com/datasheets/2N3819.PDF",
  "2SK30A": "https://www.rigpix.com/components/2sk30atm.pdf",
  "IRF510": "https://www.vishay.com/docs/91015/irf510.pdf",
  "IRF520": "https://www.vishay.com/docs/91017/irf520.pdf",
  "CA3080": "https://www.komponenten.es.aau.dk/fileadmin/komponenten/Data_Sheet/Linear/CA3080.pdf",
  "CA3094": "https://shop.griederbauteile.ch/en/info/c/CA3094AE.pdf",
  "MN3207": "https://electricdruid.net/wp-content/uploads/2015/07/MN3207-1024-Stage-Delay-Line.pdf",
  "MN3205": "https://cricklewoodelectronics.com/Datasheets/v3205d.pdf",
  "PT2399": "https://www.rigpix.com/components/pt2399.pdf",
  "MN3102": "https://electricdruid.net/wp-content/uploads/2015/07/MN3207-1024-Stage-Delay-Line.pdf",
  "CA3140": "https://www.renesas.com/en/document/dst/ca3140-ca3140a-datasheet",
};
