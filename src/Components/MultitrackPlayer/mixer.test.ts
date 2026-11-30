import { busPeaks, defaultMix, isDI, mergeMix, trackGains } from "./mixer";

const tracks = [
  { id: "sm57", group: "Gtr", rmsDb: -12 },
  { id: "md421", group: "Gtr", rmsDb: -20 },
  { id: "kick", group: "Kick", rmsDb: -10 },
];

test("unity by default, preserving recorded levels", () => {
  expect(trackGains(tracks, defaultMix(tracks))).toEqual({ sm57: 1, md421: 1, kick: 1 });
});

test("mute, multiple solos, group solo and polarity", () => {
  const mix = defaultMix(tracks);
  mix.tracks.sm57.solo = true;
  expect(trackGains(tracks, mix)).toEqual({ sm57: 1, md421: 0, kick: 0 });
  mix.tracks.kick.solo = true;
  mix.tracks.kick.invert = true;
  expect(trackGains(tracks, mix)).toEqual({ sm57: 1, md421: 0, kick: -1 });
  mix.tracks.sm57.solo = false;
  mix.tracks.kick.solo = false;
  mix.groups.Gtr.solo = true;
  mix.tracks.md421.mute = true;
  expect(trackGains(tracks, mix)).toEqual({ sm57: 1, md421: 0, kick: 0 });
});

test("group and track volumes add in dB", () => {
  const mix = defaultMix(tracks);
  mix.tracks.sm57.volumeDb = -6;
  mix.groups.Gtr.volumeDb = -6;
  expect(trackGains(tracks, mix).sm57).toBeCloseTo(10 ** (-12 / 20));
});

test("A/B compare plays one mic of the group, level-matched to the group average", () => {
  const mix = defaultMix(tracks);
  mix.groups.Gtr.compare = "md421";
  const g = trackGains(tracks, mix);
  expect(g.sm57).toBe(0);
  expect(g.md421).toBeCloseTo(10 ** (4 / 20)); // average -16, mic -20 → +4 dB
  expect(g.kick).toBe(1);
  mix.matchLevels = false;
  expect(trackGains(tracks, mix).md421).toBe(1);
});

test("saved mixes survive new tracks", () => {
  const mix = mergeMix([...tracks, { id: "vox", group: "Vox", rmsDb: null }], { tracks: { sm57: { volumeDb: -3 } } as never, masterDb: -10 });
  expect(mix.tracks.sm57.volumeDb).toBe(-3);
  expect(mix.tracks.vox.volumeDb).toBe(0);
  expect(mix.masterDb).toBe(-10);
});

test("DI tracks start muted; DI only counts as a whole word", () => {
  expect(["Bass DI.wav", "DI - Bass.wav", "Bass - DI.wav", "Gtr DI 2.wav", "bass di.wav"].map(isDI)).toEqual([true, true, true, true, true]);
  expect(["Recording.wav", "Guitar - Dirt.wav", "Bass_DI.wav", "Studio.wav"].map(isDI)).toEqual([false, false, false, false]);
  const mix = defaultMix([{ id: "di", group: "Bass", rmsDb: null, file: "Bass - DI.wav" }, { id: "amp", group: "Bass", rmsDb: null, file: "Bass - Amp.wav" }]);
  expect([mix.tracks.di.mute, mix.tracks.amp.mute]).toEqual([true, false]);
});

test("bus waveform: loudest live track per bin at its gain; all muted shows the outline", () => {
  const peaks = { a: Uint8Array.from([100, 200]), b: Uint8Array.from([150, 50]) };
  const ab = [{ id: "a" }, { id: "b" }];
  expect(Array.from(busPeaks(ab, peaks, { a: 1, b: 0.5 }))).toEqual([100, 200]);
  expect(Array.from(busPeaks(ab, peaks, { a: 0, b: -1 }))).toEqual([150, 50]);
  expect(Array.from(busPeaks(ab, peaks, { a: 0, b: 0 }))).toEqual([150, 200]);
});
