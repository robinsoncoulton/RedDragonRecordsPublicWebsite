import { ApiError } from "../../../Api/portal";
import { Destination, Outbox, Piece, Recording, sendAll } from "./outbox";

const recording = (id: string, changes: Partial<Recording> = {}): Recording => ({ id, organisationId: "o", artist: "The Band", title: "Tonight", recordedOn: "2027-01-02", started: false, finished: false, ...changes });
const piece = (id: string, number: number): Piece => ({ id, run: 1, number, bytes: new ArrayBuffer(1) });

const setUp = (recordings: Recording[], pieces: Piece[]) => {
  const outbox: Outbox = {
    recordings: async () => [...recordings],
    save: async (r) => void recordings.push(r),
    change: async (id, changes) => void (recordings = recordings.map((r) => (r.id === id ? { ...r, ...changes } : r))),
    forget: async (id) => void (recordings = recordings.filter((r) => r.id !== id)),
    add: async (p) => void pieces.push(p),
    next: async (id) => pieces.find((p) => p.id === id),
    sent: async (p) => void (pieces = pieces.filter((q) => q !== p)),
    waiting: async (id) => pieces.filter((p) => p.id === id).length,
  };
  const log: string[] = [];
  let fail: { [entry: string]: ApiError } = {};
  const tell = async (entry: string) => {
    if (fail[entry]) throw fail[entry];
    log.push(entry);
  };
  const to: Destination = { start: (r) => tell(`start ${r.id}`), send: (p) => tell(`${p.id}${p.number}`), join: (id) => tell(`join ${id}`) };
  return { outbox, log, go: () => sendAll(outbox, to, () => {}), fail: (next: typeof fail) => (fail = next), left: () => [recordings.map((r) => r.id), pieces.map((p) => `${p.id}${p.number}`)] };
};
const dropped = new ApiError(0, "OFFLINE", "Dropped");

test("a dropped connection carries on from the piece it had got to", async () => {
  const t = setUp([recording("a", { finished: true })], [piece("a", 0), piece("a", 1), piece("a", 2)]);
  t.fail({ a1: dropped });
  await expect(t.go()).rejects.toBe(dropped);
  expect(t.left()).toEqual([["a"], ["a1", "a2"]]);
  t.fail({});
  await t.go();
  expect(t.log).toEqual(["start a", "a0", "a1", "a2", "join a"]);
  expect(t.left()).toEqual([[], []]);
});

test("one still recording is sent but not joined, and one stopped while sending is", async () => {
  const t = setUp([recording("a")], [piece("a", 0)]);
  await t.go();
  expect(t.log).toEqual(["start a", "a0"]);
  await t.outbox.add(piece("a", 1));
  const sent = t.outbox.sent;
  t.outbox.sent = async (p) => {
    await sent(p);
    await t.outbox.change("a", { finished: true });
  };
  await t.go();
  expect(t.log).toEqual(["start a", "a0", "a1", "join a"]);
});

test("one the server refuses is kept, and doesn't hold up the next", async () => {
  const gone = new ApiError(404, "NOT_FOUND", "Rehearsal not found");
  const t = setUp([recording("a", { started: true, finished: true }), recording("b", { finished: true })], [piece("a", 0), piece("b", 0)]);
  t.fail({ a0: gone });
  await expect(t.go()).rejects.toBe(gone);
  expect(t.log).toEqual(["start b", "b0", "join b"]);
  expect(t.left()).toEqual([["a"], ["a0"]]);
});
