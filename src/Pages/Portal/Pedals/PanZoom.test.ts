import { isMouse, zoomAfter } from "./PanZoom";

const turn = (e: object) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, ...e });

it("zooms with a mouse's wheel, and leaves a trackpad to scroll", () => {
  const [notch, back] = [turn({ deltaY: -100, wheelDeltaY: 120 }), turn({ deltaY: 100, wheelDeltaY: -120 })];
  expect(zoomAfter(notch, 1)).toBeCloseTo(1.15);
  expect(zoomAfter(back, 2)).toBeLessThan(2);
  // Nothing left to zoom, so the page scrolls.
  expect(zoomAfter(back, 1)).toBeNull();
  expect(zoomAfter(notch, 6)).toBeNull();
  expect(isMouse(turn({ deltaY: 3, deltaMode: 1 }))).toBe(true);
  expect(isMouse(turn({ deltaY: 4.000244140625, wheelDeltaY: -12 }), true)).toBe(true);

  const fingers = turn({ deltaY: 40, wheelDeltaY: -120 });
  expect(zoomAfter(fingers, 2)).toBeNull();
  expect(isMouse(turn({ deltaY: 3.64, wheelDeltaY: -12 }), false)).toBe(false);
  // A pinch.
  expect(zoomAfter(turn({ deltaY: -10, wheelDeltaY: 30, ctrlKey: true }), 2)).toBeCloseTo(2.21);
});
