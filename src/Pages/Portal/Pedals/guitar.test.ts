import { loudestStart } from "./guitar";

it("loops the loudest stretch of a DI", () => {
  expect(loudestStart([0, 0, 1, 1, 9, 9, 8, 8, 0, 0], 2, 5, 2)).toBe(2);
  expect(loudestStart([5, 5], 2, 1, 1)).toBe(0);
});
