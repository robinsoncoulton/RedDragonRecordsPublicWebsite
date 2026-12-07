import { MultitrackEngine, EngineSource } from "./engine";

// Tiny numbers keep the arithmetic readable: 10 frames/s, 2 s chunks with 0.5 s pre-roll, 5 s long.
const SRC: EngineSource = {
  frames: 50,
  sampleRate: 10,
  chunkFrames: 20,
  prerollFrames: 5,
  tracks: ["a", "b"].map((id) => ({ id, group: "bus", url: `/${id}`, chunks: [0, 100, 200, 300] })),
};

type Start = { when: number; offset: number; duration: number };

function fakeContext() {
  const starts: Start[] = [];
  const node = () => ({ connect: (n: unknown) => n, disconnect() {}, gain: { setTargetAtTime() {} }, pan: { setTargetAtTime() {} } });
  const ctx = {
    currentTime: 0,
    destination: {},
    createGain: node,
    createStereoPanner: node,
    createChannelSplitter: node,
    createAnalyser: () => ({ ...node(), fftSize: 0, getFloatTimeDomainData() {} }),
    createBufferSource: () => ({
      ...node(),
      buffer: null,
      onended: null,
      start: (when: number, offset: number, duration: number) => starts.push({ when, offset, duration }),
      stop() {},
    }),
    resume: async () => {},
    close: async () => {},
    // The fake "decoded" length is the byte count we served (see fetch below).
    decodeAudioData: async (b: ArrayBuffer) => ({ length: b.byteLength }),
  };
  return { ctx: ctx as unknown as AudioContext & { currentTime: number }, starts };
}

let delayChunk: number | null = null;
let waiting: (() => void)[] = [];
const release = () => waiting.splice(0).forEach((r) => r());

beforeEach(() => {
  delayChunk = null;
  jest.useFakeTimers();
  global.fetch = jest.fn(async (_url: string, init: { headers: { Range: string } }) => {
    const k = Number(/bytes=(\d+)-/.exec(init.headers.Range)![1]) / 100;
    if (k === delayChunk) await new Promise<void>((r) => waiting.push(r));
    // Chunk k decodes to pre-roll + its frames: chunks 0 and 1 are 20 frames, chunk 2 is 10.
    const length = SRC.prerollFrames + Math.min(SRC.chunkFrames, SRC.frames - k * SRC.chunkFrames);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(length) };
  }) as unknown as typeof fetch;
});

afterEach(() => jest.useRealTimers());

const flush = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};

/** Every track must get exactly the same schedule; returns one entry per piece. */
const pieces = (starts: Start[]) => {
  const out: Start[] = [];
  for (let i = 0; i < starts.length; i += 2) {
    expect(starts[i + 1]).toEqual(starts[i]);
    out.push(starts[i]);
  }
  return out;
};

const round = (s: Start[]) => s.map((p) => ({ when: +p.when.toFixed(3), offset: +p.offset.toFixed(3), duration: +p.duration.toFixed(3) }));

test("schedules contiguous chunks, skipping the pre-roll, identically on every track", async () => {
  const { ctx, starts } = fakeContext();
  const engine = new MultitrackEngine(SRC, ctx);
  engine.play();
  await flush();
  expect(engine.state).toBe("playing");
  expect(round(pieces(starts))).toEqual([{ when: 0.08, offset: 0.5, duration: 2 }]);

  ctx.currentTime = 1;
  jest.advanceTimersByTime(200);
  await flush();
  jest.advanceTimersByTime(200);
  expect(round(pieces(starts))).toEqual([
    { when: 0.08, offset: 0.5, duration: 2 },
    { when: 2.08, offset: 0.5, duration: 2 },
  ]);
  expect(engine.position()).toBeCloseTo(0.92);
  engine.dispose();
});

test("seeking mid-chunk offsets into the buffer; loops wrap seamlessly", async () => {
  const { ctx, starts } = fakeContext();
  const engine = new MultitrackEngine(SRC, ctx);
  engine.setLoop({ start: 1, end: 3 }); // paused at 0, outside the loop → jumps to 1 s
  engine.play();
  await flush();
  jest.advanceTimersByTime(200);
  await flush();
  jest.advanceTimersByTime(200);
  expect(round(pieces(starts))).toEqual([
    { when: 0.08, offset: 1.5, duration: 1 }, // 1–2 s from chunk 0
    { when: 1.08, offset: 0.5, duration: 1 }, // 2–3 s from chunk 1, then back to 1 s
  ]);
  ctx.currentTime = 1;
  jest.advanceTimersByTime(200);
  expect(round(pieces(starts))[2]).toEqual({ when: 2.08, offset: 1.5, duration: 1 });
  engine.dispose();
});

test("a late chunk on any track restarts all tracks together", async () => {
  const { ctx, starts } = fakeContext();
  delayChunk = 1;
  const engine = new MultitrackEngine(SRC, ctx);
  engine.play();
  await flush();
  expect(pieces(starts)).toHaveLength(1);

  ctx.currentTime = 2.06; // chunk 1 is due at 2.08 but hasn't arrived
  jest.advanceTimersByTime(200);
  await flush();
  expect(engine.state).toBe("buffering");
  starts.length = 0;
  release();
  await flush();
  expect(engine.state).toBe("playing");
  // Restarts from where it was (1.98 s → frame 20, the start of chunk 1) on both tracks at once.
  expect(round(pieces(starts))[0]).toEqual({ when: 0.08 + 2.06, offset: 0.5, duration: 2 });
  engine.dispose();
});

test("stops at the end and rewinds", async () => {
  const { ctx } = fakeContext();
  const engine = new MultitrackEngine(SRC, ctx);
  engine.seek(4.5);
  engine.play();
  await flush();
  ctx.currentTime = 1;
  jest.advanceTimersByTime(200);
  expect(engine.state).toBe("paused");
  expect(engine.position()).toBe(0);
  engine.dispose();
});

it("opening loads only the chunk under the playhead, one track at a time reported", async () => {
  const { ctx } = fakeContext();
  const engine = new MultitrackEngine(SRC, ctx);
  const seen: string[] = [];
  engine.onProgress = (done, total) => seen.push(`${done}/${total}`);
  engine.seek(0);
  await flush();
  expect(seen).toEqual(["0/2", "1/2", "2/2"]);
  // Paused: chunk 1 isn't fetched until playback needs it.
  const ranges = (global.fetch as jest.Mock).mock.calls.map((c) => c[1].headers.Range);
  expect(ranges).toEqual(["bytes=0-99", "bytes=0-99"]);
});
