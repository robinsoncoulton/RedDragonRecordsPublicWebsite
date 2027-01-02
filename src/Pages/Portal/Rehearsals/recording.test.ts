import { audioType, dayOf, titleOf } from "./recording";

test("a Voice Memo is recognised whatever the browser calls it, and other files aren't", () => {
  expect(audioType("New Recording 7.M4A")).toBe("audio/mp4");
  expect(audioType("take.1.wav")).toBe("audio/wav");
  expect(audioType("holiday.mov")).toBeUndefined();
  expect(audioType("noending")).toBeUndefined();
});

test("the title is the file's name, and the date is the user's own day", () => {
  expect(titleOf("Verse idea v1.2.m4a")).toBe("Verse idea v1.2");
  expect(dayOf(new Date(2027, 0, 2, 0, 30).getTime())).toBe("2027-01-02");
  expect(dayOf(new Date(2027, 0, 2, 23, 30).getTime())).toBe("2027-01-02");
});
