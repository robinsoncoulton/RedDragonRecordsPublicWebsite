/* eslint-disable no-restricted-globals */
// One go at laying a board out, off the main thread so the page and the sound carry on.

import { arrange, astray } from "./arrange";
import type { Part } from "./parts";
import { tangle } from "./tidy";

/** `score`: how hard the board is to read, and how unlike the schematic. Lower is better. */
export type Tidied = { parts: Part[]; score: number } | null;

const scope = self as unknown as {
  onmessage: (e: MessageEvent<{ parts: Part[]; ms: number; seed: number }>) => void;
  postMessage: (message: Tidied) => void;
};
scope.onmessage = ({ data }) => {
  const parts = arrange(data.parts, data.ms, data.seed);
  const { across, down } = astray(parts);
  scope.postMessage({ parts, score: tangle(parts) * (1 + 2 * across + down) });
};
