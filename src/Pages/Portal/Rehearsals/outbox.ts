import { ApiError } from "../../../Api/portal";

/** A rehearsal recorded on this device that the server doesn't have all of yet. */
export interface Recording {
  id: string;
  organisationId: string;
  artist: string;
  title: string;
  recordedOn: string;
  /** The server knows about it. */
  started: boolean;
  /** Nothing more will be recorded. */
  finished: boolean;
}

/** About ten seconds of sound. `run` is when the recorder was started, in milliseconds; `number` counts from 0 in each run. */
export interface Piece {
  id: string;
  run: number;
  number: number;
  bytes: ArrayBuffer;
}

export interface Outbox {
  recordings(): Promise<Recording[]>;
  save(recording: Recording): Promise<void>;
  /** Changes one without undoing what someone else changed meanwhile. */
  change(id: string, changes: Partial<Recording>): Promise<void>;
  /** Along with any pieces. */
  forget(id: string): Promise<void>;
  add(piece: Piece): Promise<void>;
  next(id: string): Promise<Piece | undefined>;
  sent(piece: Piece): Promise<void>;
  waiting(id: string): Promise<number>;
}

export interface Destination {
  start(recording: Recording): Promise<unknown>;
  send(piece: Piece): Promise<unknown>;
  join(id: string): Promise<unknown>;
}

/** Worth trying again by itself. */
export const isPassing = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 408 || e.status === 429 || e.status >= 500);

/**
 * Sends everything waiting, oldest first, and forgets each piece only once the server has it. Stops at the first sign of a bad connection; a recording the
 * server refuses is left where it is and the rest carry on. Throws the first problem once it's done what it can.
 */
export async function sendAll(outbox: Outbox, to: Destination, onSent: (finished?: Recording) => void): Promise<void> {
  let problem: unknown;
  for (const { id } of await outbox.recordings()) {
    try {
      const recording = (await outbox.recordings()).find((r) => r.id === id);
      if (!recording) continue;
      if (!recording.started) {
        await to.start(recording);
        await outbox.change(id, { started: true });
      }
      for (let piece = await outbox.next(id); piece; piece = await outbox.next(id)) {
        await to.send(piece);
        await outbox.sent(piece);
        onSent();
      }
      // Looked at again, because it may have been stopped while that was going. The last piece is always kept before it's marked finished.
      const now = (await outbox.recordings()).find((r) => r.id === id);
      if (now?.finished && !(await outbox.waiting(id))) {
        await to.join(id).catch((e) => {
          // Stopped before anything was recorded.
          if (!(e instanceof ApiError && e.status === 409)) throw e;
        });
        await outbox.forget(id);
        onSent(now);
      }
    } catch (e) {
      problem = problem ?? e;
      if (isPassing(e)) break;
    }
  }
  if (problem) throw problem;
}

const asPromise = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** Kept in the browser's own database, so it's still there after a crash or a flat battery. */
export function deviceOutbox(): Outbox {
  let opened: Promise<IDBDatabase> | undefined;
  const open = () => {
    opened =
      opened ??
      new Promise((resolve, reject) => {
        const request = indexedDB.open("rdr-rehearsals", 1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore("recordings", { keyPath: "id" });
          request.result.createObjectStore("pieces", { keyPath: ["id", "run", "number"] });
        };
        request.onsuccess = () => {
          // iPhones close it when the page has been in the background a while.
          request.result.onclose = () => (opened = undefined);
          resolve(request.result);
        };
        request.onerror = () => {
          opened = undefined;
          reject(request.error);
        };
      });
    return opened;
  };
  /** Done once it's safely written, not just asked for. */
  const write = async (action: (recordings: IDBObjectStore, pieces: IDBObjectStore) => void) => {
    const t = (await open()).transaction(["recordings", "pieces"], "readwrite");
    await new Promise<void>((resolve, reject) => {
      t.oncomplete = () => resolve();
      t.onabort = t.onerror = () => reject(t.error);
      action(t.objectStore("recordings"), t.objectStore("pieces"));
    });
  };
  const store = async (name: string) => (await open()).transaction(name).objectStore(name);
  const allOf = (id: string) => IDBKeyRange.bound([id], [id, []]);
  /** Pieces there was no room for. They're sent from here instead, and only lost if the page closes first. */
  let unkept: Piece[] = [];

  return {
    recordings: async () => asPromise<Recording[]>((await store("recordings")).getAll()),
    save: (recording) => write((recordings) => recordings.put(recording)),
    change: (id, changes) =>
      write((recordings) => {
        const request = recordings.get(id);
        request.onsuccess = () => request.result && recordings.put({ ...request.result, ...changes });
      }),
    forget: async (id) => {
      unkept = unkept.filter((p) => p.id !== id);
      await write((recordings, pieces) => {
        recordings.delete(id);
        pieces.delete(allOf(id));
      });
    },
    add: async (piece) => {
      try {
        await write((_, pieces) => pieces.put(piece));
      } catch (e) {
        unkept.push(piece);
        throw e;
      }
    },
    next: async (id) => (await asPromise<Piece[]>((await store("pieces")).getAll(allOf(id), 1)))[0] ?? unkept.find((p) => p.id === id),
    sent: async (piece) => {
      unkept = unkept.filter((p) => p !== piece);
      await write((_, pieces) => pieces.delete([piece.id, piece.run, piece.number]));
    },
    waiting: async (id) => (await asPromise((await store("pieces")).count(allOf(id)))) + unkept.filter((p) => p.id === id).length,
  };
}
