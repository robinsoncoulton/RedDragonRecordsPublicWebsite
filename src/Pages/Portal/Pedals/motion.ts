// Shows what an edit did to the board: parts taken out lift off, moved ones travel, and new ones drop in, one after another.

import React from "react";
import { KINDS, Part, isJack } from "./parts";

export interface Change {
  how: "out" | "move" | "swap" | "in";
  from?: Part;
  to?: Part;
}
/** How long each change takes, and how long after the last one it starts. */
const LASTS = 850;
const NEXT = 450;
/** The most a whole board takes to rearrange; its changes overlap to fit. */
const MOST = 8000;
export const gapFor = (changes: number) => Math.min(NEXT, MOST / changes);
const ORDER = ["out", "move", "swap", "in"];

/** In the order they're shown, with wires after the parts they lead to. */
export function changesBetween(before: Part[], after: Part[]): Change[] {
  const same = (a: Part, b: Part) => a.value === b.value && a.model === b.model && a.pos === b.pos;
  const found: Change[] = [
    ...before.filter((p) => !after.some((o) => o.id === p.id)).map((from): Change => ({ how: "out", from })),
    ...after.flatMap((to): Change[] => {
      const from = before.find((p) => p.id === to.id);
      if (!from) return [{ how: "in", to }];
      if (from.model === to.model && from.at.join() !== to.at.join()) return [{ how: "move", from, to }];
      // Legs in another order come with a new model, which goes in the same holes.
      return same(from, to) && from.at.join() === to.at.join() ? [] : [{ how: "swap", from, to }];
    }),
  ];
  const rank = ({ how, to }: Change) => ORDER.indexOf(how) * 2 + Number(to?.kind === "WIRE");
  return found.map((change, i) => ({ change, i })).sort((a, b) => rank(a.change) - rank(b.change) || a.i - b.i).map(({ change }) => change);
}

/** How far along change `i` is, 0 to 1, easing in and out. */
export const progressOf = (i: number, ms: number, gap = NEXT) => {
  const t = Math.min(1, Math.max(0, (ms - i * gap) / LASTS));
  return t * t * (3 - 2 * t);
};

export interface Moving {
  /** The part as it is at this moment. */
  part: Part;
  /** Holes above its place, and how solid and how big it is. */
  lift: number;
  opacity: number;
  scale: number;
  /** Whether it's the one to watch. */
  active: boolean;
}

/** `where` gives a hole's place in the drawing, which a lead in mid-air has written out as "~x,y" (see Board's holeAt). */
export function moment({ how, from, to }: Change, t: number, where: (hole: string) => { x: number; y: number }): Moving {
  const still = { lift: 0, opacity: 1, scale: 1, active: t > 0 && t < 1 };
  if (how === "in") return { ...still, part: to!, lift: 4 * (1 - t), opacity: t };
  if (how === "out") return { ...still, part: from!, lift: 4 * t, opacity: 1 - t };
  const part = t < 0.5 ? from! : to!;
  if (how === "move" && t < 1) {
    // Legs that can't bend jump as one; leads swing over.
    if (KINDS[part.kind].shape !== "leads") return { ...still, part, lift: 4 * Math.sin(Math.PI * t), opacity: Math.abs(1 - 2 * t) };
    const hop = Math.sin(Math.PI * t) * 14;
    const at = from!.at.map((hole, i) => {
      if (hole === to!.at[i]) return hole;
      const [a, b] = [where(hole), where(to!.at[i])];
      return `~${a.x + (b.x - a.x) * t},${a.y + (b.y - a.y) * t - hop}`;
    });
    return { ...still, part: { ...to!, at } };
  }
  if (from!.pos !== to!.pos) return { ...still, part: { ...to!, pos: (from!.pos ?? 0) + ((to!.pos ?? 0) - (from!.pos ?? 0)) * t } };
  return { ...still, part, scale: isJack(part.kind) || part.kind === "BAT" ? 1 : 1 + 0.5 * Math.sin(Math.PI * t) };
}

/** The changes to `parts` while they're being shown, and how far each has got; null the rest of the time. */
export function useMotion(parts: Part[], moving: boolean, onDone: () => void): { change: Change; t: number }[] | null {
  const before = React.useRef(parts);
  // Worked out as the new board is first drawn, so it never flashes up finished.
  const run = React.useMemo(() => (moving ? changesBetween(before.current, parts) : null), [moving, parts]);
  const [clock, setClock] = React.useState<{ run: Change[] | null; ms: number }>({ run: null, ms: 0 });
  const done = React.useRef(onDone);
  done.current = onDone;
  React.useEffect(() => {
    before.current = parts;
  }, [parts]);
  React.useEffect(() => {
    if (!run) return;
    const length = run.length ? (run.length - 1) * gapFor(run.length) + LASTS : 0;
    if (!length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return done.current();
    const start = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const ms = now - start;
      if (ms >= length) return done.current();
      setClock({ run, ms });
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [run]);
  const ms = clock.run === run ? clock.ms : 0;
  return run && run.map((change, i) => ({ change, t: progressOf(i, ms, gapFor(run.length)) }));
}
