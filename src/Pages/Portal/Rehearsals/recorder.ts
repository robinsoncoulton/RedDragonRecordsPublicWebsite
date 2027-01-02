import React from "react";
import { ApiError, rehearsals } from "../../../Api/portal";
import { Piece, Recording, deviceOutbox, isPassing, sendAll } from "./outbox";
import { dayOf } from "./recording";

// Outside React, so it keeps recording and sending while you look at other pages of the site.

const PIECE_MS = 10_000;
/** 43 MB an hour. */
const BITS_PER_SECOND = 96_000;
const CHECK_MS = 5_000;
const LONGEST_WAIT_MS = 30_000;

interface RecorderState {
  /** What this device still has, including anything being recorded. `waiting` is how many pieces haven't been sent. */
  kept: (Recording & { waiting: number })[];
  /** The one being recorded now. `hearing` is false while something else has the microphone. */
  live: { id: string; since: number; hearing: boolean; lostMs: number } | null;
  /** All on the server now. */
  sent: { id: string; title: string } | null;
  connection: { problem: string | null; refused: boolean };
  /** Something wrong on this device. */
  warning: string | null;
}

let state: RecorderState = { kept: [], live: null, sent: null, connection: { problem: null, refused: false }, warning: null };
const listeners = new Set<() => void>();
const set = (changes: Partial<RecorderState>) => {
  state = { ...state, ...changes };
  listeners.forEach((l) => l());
};
export const useRecorder = () =>
  React.useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => state,
  );

const outbox = deviceOutbox();
const refresh = async () => {
  const all = await outbox.recordings();
  const waiting = await Promise.all(all.map((r) => outbox.waiting(r.id)));
  set({ kept: all.map((r, i) => ({ ...r, waiting: waiting[i] })) });
};

// --- Sending ---------------------------------------------------------------

let sending = false;
let more = false;
let failures = 0;
let retry: ReturnType<typeof setTimeout> | undefined;

/** Sends whatever's waiting, and keeps trying until it's all gone. */
export async function sync(): Promise<void> {
  more = true;
  if (sending) return;
  sending = true;
  clearTimeout(retry);
  try {
    while (more) {
      more = false;
      await sendAll(
        outbox,
        {
          start: ({ id, organisationId, title, recordedOn }) => rehearsals.startLive({ id, organisationId, title, recordedOn, consent: true }),
          send: ({ id, run, number, bytes }) => rehearsals.sendPiece(id, run, number, bytes),
          join: rehearsals.join,
        },
        // eslint-disable-next-line no-loop-func
        (finished) => {
          failures = 0;
          if (finished) set({ sent: finished });
          set({ connection: { problem: null, refused: false } });
          refresh().catch(() => {});
        },
      );
    }
    failures = 0;
    set({ connection: { problem: null, refused: false } });
  } catch (e) {
    const signedOut = e instanceof ApiError && e.status === 401;
    // Anything else is this device's own trouble, such as its database being closed, and passes too.
    const passing = !(e instanceof ApiError) || isPassing(e);
    set({
      connection: {
        refused: !passing && !signedOut,
        problem: passing
          ? "No connection just now. It's all being kept on this device, and sending carries on by itself when you're back."
          : signedOut
          ? "You've been signed out. It's all being kept on this device: sign in again in another tab and sending carries on."
          : `The server won't take this recording: ${(e as Error).message}`,
      },
    });
    retry = setTimeout(sync, Math.min(LONGEST_WAIT_MS, 1000 * 2 ** ++failures));
  } finally {
    sending = false;
  }
  await refresh().catch(() => {});
}

/** Looks for anything left from before, and sends it. */
export const resumeSending = () => {
  refresh().then(
    () => {
      if (state.kept.length) sync();
    },
    () => {},
  );
};
window.addEventListener("online", resumeSending);

// --- Recording -------------------------------------------------------------

let stream: MediaStream | undefined;
let recorder: MediaRecorder | undefined;
let analyser: AnalyserNode | undefined;
let sound: AudioContext | undefined;
let awake: { release: () => Promise<void> } | undefined;
let check: ReturnType<typeof setInterval> | undefined;
let writes: Promise<void> = Promise.resolve();
let lastRun = 0;
/** When it stopped hearing. */
let deafSince: number | null = null;
let opening = false;

const listening = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });

const keep = (piece: Omit<Piece, "bytes">, data: Blob) => {
  // One after another, so stopping can wait for them all.
  writes = writes
    .then(async () => outbox.add({ ...piece, bytes: await data.arrayBuffer() }))
    .catch(() => set({ warning: "This device has run out of room, so what's recorded is only safe once it's sent. Free some space, and don't close this page." }))
    .then(() => void sync());
};

/** Each go of the recorder is a run: an audio file of its own, sent in pieces. */
function record(from: MediaStream) {
  if (!state.live) return;
  const { id } = state.live;
  const run = (lastRun = Math.max(Date.now(), lastRun + 1));
  const mine = new MediaRecorder(from, { audioBitsPerSecond: BITS_PER_SECOND });
  let number = 0;
  let empty = 0;
  let last = run;
  mine.ondataavailable = ({ data }) => {
    const now = Date.now();
    // The page was frozen, so the recorder probably was too.
    if (state.live && now - last > PIECE_MS * 2.5) set({ live: { ...state.live, lostMs: state.live.lostMs + now - last - PIECE_MS } });
    last = now;
    if (data.size) {
      empty = 0;
      keep({ id, run, number: number++ }, data);
    } else if (++empty === 3 && recorder === mine) {
      // Safari 26 can hand over nothing until it's stopped.
      mine.stop();
      record(from);
    }
  };
  mine.onerror = () => recorder === mine && deaf();
  mine.start(PIECE_MS);
  recorder = mine;
  const lost = deafSince === null ? 0 : run - deafSince;
  deafSince = null;
  set({ live: { ...state.live, hearing: true, lostMs: state.live.lostMs + lost } });
}

/** A phone call or another app has taken the microphone. What's been heard so far is kept. */
function deaf() {
  if (!state.live || deafSince !== null) return;
  deafSince = Date.now();
  if (recorder?.state !== "inactive") recorder?.stop();
  recorder = undefined;
  set({ live: { ...state.live, hearing: false } });
}

function use(next: MediaStream) {
  stream?.getTracks().forEach((t) => t.stop());
  stream = next;
  const [track] = next.getAudioTracks();
  track.onended = track.onmute = () => stream === next && deaf();
  track.onunmute = () => stream === next && !recorder && record(next);
  sound = sound ?? new AudioContext();
  // A phone call pauses it.
  sound.resume().catch(() => {});
  analyser = sound.createAnalyser();
  sound.createMediaStreamSource(next).connect(analyser);
  record(next);
}

/** iPhones don't always say when the microphone is free again, so this asks. */
async function listenAgain() {
  if (!state.live || opening) return;
  const track = stream?.getAudioTracks()[0];
  if (track?.readyState === "ended") deaf();
  if (recorder || document.hidden) return;
  opening = true;
  try {
    const next = await listening();
    if (state.live) use(next);
    else next.getTracks().forEach((t) => t.stop());
  } catch {
    // Still taken. It's asked again shortly.
  } finally {
    opening = false;
  }
}

const stayAwake = () => {
  if (state.live && !document.hidden)
    (navigator as any).wakeLock?.request("screen").then(
      (lock: typeof awake) => (state.live ? (awake = lock) : lock?.release()),
      () => {},
    );
};
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  // Let go of whenever the page is hidden.
  stayAwake();
  listenAgain();
  resumeSending();
});
window.addEventListener("beforeunload", (e) => {
  if (!state.live) return;
  e.preventDefault();
  e.returnValue = "";
});

export const canRecord = () => !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined" && typeof indexedDB !== "undefined";

/** Starts a new one, or carries on with one that was cut off. */
export async function startRecording(what: { organisationId: string; artist: string } | Recording): Promise<void> {
  if (state.live || opening) return;
  opening = true;
  try {
    const heard = await listening().catch((e: Error) => {
      throw new Error(e.name === "NotAllowedError" ? "The microphone is blocked for this site. Allow it in the browser's settings, then try again." : `The microphone couldn't be used: ${e.message}`);
    });
    let recording: Recording;
    try {
      const now = new Date();
      recording =
        "id" in what
          ? what
          : { ...what, id: crypto.randomUUID(), title: `Rehearsal, ${now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`, recordedOn: dayOf(now.getTime()), started: false, finished: false };
      if (!("id" in what)) await outbox.save(recording);
    } catch (e) {
      heard.getTracks().forEach((t) => t.stop());
      throw new Error("This browser won't keep recordings safe on this device. If it's a private window, use a normal one.");
    }
    // Asks the browser not to clear it when space runs low.
    navigator.storage?.persist?.().catch(() => {});
    deafSince = null;
    set({ live: { id: recording.id, since: Date.now(), hearing: true, lostMs: 0 }, sent: null, warning: null });
    use(heard);
    stayAwake();
    check = setInterval(listenAgain, CHECK_MS);
  } finally {
    opening = false;
  }
  refresh().catch(() => {});
  sync();
}

export async function stopRecording(): Promise<void> {
  if (!state.live) return;
  const { id } = state.live;
  clearInterval(check);
  const last = recorder;
  recorder = undefined;
  if (last && last.state !== "inactive")
    await new Promise<void>((resolve) => {
      // After the last piece.
      last.onstop = () => resolve();
      last.stop();
    });
  set({ live: null });
  stream?.getTracks().forEach((t) => t.stop());
  stream = analyser = undefined;
  sound?.close();
  sound = undefined;
  awake?.release().catch(() => {});
  awake = undefined;
  await writes;
  await finish(id);
}

/** Nothing more to record: once it's all sent, it's put together and analysed. */
export const finish = async (id: string) => {
  await outbox.change(id, { finished: true });
  await refresh();
  sync();
};

/** Deletes what this device still has of it. */
export const discard = async (id: string) => {
  await outbox.forget(id);
  set({ connection: { problem: null, refused: false } });
  await refresh();
};

/** How loud it is right now, 0–1. */
export function level(): number {
  if (!analyser) return 0;
  const wave = new Uint8Array(analyser.fftSize);
  analyser.getByteTimeDomainData(wave);
  const peak = wave.reduce((most, v) => Math.max(most, Math.abs(v - 128)), 0) / 128;
  // In decibels, from -50 up, because that's closer to how loud it sounds.
  return peak ? Math.max(0, 1 + (20 * Math.log10(peak)) / 50) : 0;
}
