/* eslint-disable no-restricted-globals */
// One go at tidying a board, off the main thread so the page and the sound carry on.

import { Circuit, Part } from "./parts";
import { tangle, tidy } from "./tidy";

export type Tidied = { parts: Part[]; tangle: number } | null;

const scope = self as unknown as {
  onmessage: (e: MessageEvent<{ circuit: Circuit; ms: number; seed: number }>) => void;
  postMessage: (message: Tidied) => void;
};
scope.onmessage = ({ data: { circuit, ms, seed } }) => {
  const parts = tidy(circuit, ms, seed);
  scope.postMessage(parts && { parts, tangle: tangle(parts) });
};
