import React from "react";

const [LEAST, MOST] = [1, 6];
const within = (zoom: number) => Math.min(MOST, Math.max(LEAST, zoom));

type Wheel = Pick<WheelEvent, "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey"> & { wheelDeltaY?: number };
/**
 * A mouse's wheel rather than two fingers on a trackpad, which browsers don't say. A trackpad's old-style number is
 * exactly three times its new one, except when the page itself is zoomed, and then only whole notches count.
 */
export const isMouse = (e: Wheel, wholePixels = Number.isInteger(window.devicePixelRatio)) =>
  e.deltaMode !== 0 || (e.deltaX === 0 && !!e.wheelDeltaY && e.wheelDeltaY !== -3 * e.deltaY && (wholePixels || e.wheelDeltaY % 120 === 0));

/** The zoom after a turn of the wheel or a pinch, which browsers send as a turn with Ctrl held; null if it should scroll instead. */
export function zoomAfter(e: Wheel, zoom: number, mouse = isMouse(e)): number | null {
  if (mouse) {
    const next = within(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    return next === zoom && !e.ctrlKey && !e.metaKey ? null : next;
  }
  return e.ctrlKey || e.metaKey ? within(zoom * Math.exp(-e.deltaY / 100)) : null;
}

/**
 * A box round a drawing that's bigger than it when zoomed. The wheel or a pinch zooms in on the pointer, and dragging with
 * the right or middle button moves around, as does two fingers on a trackpad. `grab`: so does the left button, off the parts, unless Shift is held to draw a box.
 */
export const PanZoom: React.FC<{ zoom: number; onZoom: (zoom: number) => void; grab?: boolean; className?: string; children: React.ReactNode }> = ({ zoom, onZoom, grab, className, children }) => {
  const box = React.useRef<HTMLDivElement>(null);
  /** The place in the drawing to keep under the pointer, 0–1 across and down. */
  // Kept between turns, as a drawing with no room to scroll yet can't stay put, and catches up once it has.
  const aim = React.useRef<{ x: number; y: number; across: number; down: number } | null>(null);
  const latest = React.useRef({ zoom, onZoom });
  latest.current = { zoom, onZoom };
  React.useEffect(() => {
    const el = box.current!;
    const onWheel = (e: WheelEvent): void => {
      const next = zoomAfter(e, latest.current.zoom);
      if (next === null) {
        aim.current = null;
        return;
      }
      e.preventDefault();
      if (next === latest.current.zoom) return;
      const r = el.querySelector("svg")!.getBoundingClientRect();
      const { x, y } = aim.current ?? {};
      if (x !== e.clientX || y !== e.clientY) aim.current = { x: e.clientX, y: e.clientY, across: (e.clientX - r.left) / r.width, down: (e.clientY - r.top) / r.height };
      latest.current.onZoom(next);
    };
    // React's own listener can't stop the page scrolling.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);
  React.useLayoutEffect(() => {
    if (!aim.current) return;
    const { x, y, across, down } = aim.current;
    const r = box.current!.querySelector("svg")!.getBoundingClientRect();
    box.current!.scrollLeft += r.left + across * r.width - x;
    box.current!.scrollTop += r.top + down * r.height - y;
  }, [zoom]);

  const pan = React.useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const stop = () => {
    pan.current = null;
    box.current!.style.cursor = grab ? "grab" : "";
  };
  return (
    <div
      ref={box}
      className={className}
      style={grab ? { cursor: "grab" } : undefined}
      onPointerDownCapture={(e) => {
        const { target, currentTarget: el } = e;
        const bare = target === el || (target as Element).tagName === "svg";
        // A finger scrolls already, and Ctrl-click on a Mac can come as the right button.
        if (e.pointerType === "touch" || !(e.button === 1 || (e.button === 2 && !e.ctrlKey) || (grab && !e.button && !e.shiftKey && bare))) return;
        // The scrollbars are for dragging themselves.
        if (target === el && (e.nativeEvent.offsetX > el.clientWidth || e.nativeEvent.offsetY > el.clientHeight)) return;
        e.stopPropagation();
        el.setPointerCapture(e.pointerId);
        el.style.cursor = "grabbing";
        aim.current = null;
        pan.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
      }}
      onPointerMove={({ clientX, clientY, currentTarget: el }) => {
        if (!pan.current) return;
        el.scrollLeft = pan.current.left + pan.current.x - clientX;
        el.scrollTop = pan.current.top + pan.current.y - clientY;
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      // The middle button would start the browser's own scrolling.
      onMouseDown={(e) => e.button === 1 && e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </div>
  );
};
