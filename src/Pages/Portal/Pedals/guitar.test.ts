import { MultitrackManifest } from "../../../Api/portal";
import { disOf, loudestStart } from "./guitar";

it("loops the loudest stretch of a DI", () => {
  expect(loudestStart([0, 0, 1, 1, 9, 9, 8, 8, 0, 0], 2, 5, 2)).toBe(2);
  expect(loudestStart([5, 5], 2, 1, 1)).toBe(0);
});

it("offers every track with DI as a word of its own", () => {
  const tracks = [["Lead Guitar", "DI"], ["Fuzz", "Di"], ["DI", "Bass"], ["Clean", "DI Quantised"], ["Addict", "SM57"], ["Studio", "Dirt"], ["Distortion", "1176"]].map(([group, name]) => ({ group, name }));
  expect(disOf({ tracks } as MultitrackManifest).tracks).toEqual(tracks.slice(0, 4));
});
