/** By the file's ending, because browsers disagree on what to call an .m4a and some don't say. */
const TYPES: Record<string, string> = {
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  aif: "audio/aiff",
  aiff: "audio/aiff",
  flac: "audio/flac",
  aac: "audio/aac",
  ogg: "audio/ogg",
};

/** For a file picker. iPhones grey out .m4a files when only audio/* is asked for. */
export const ACCEPT = ["audio/*", ...Object.keys(TYPES).map((ending) => `.${ending}`)].join(",");

export const audioType = (filename: string): string | undefined => TYPES[filename.split(".").pop()!.toLowerCase()];

export const titleOf = (filename: string) => filename.replace(/\.[^.]+$/, "").trim();

/** YYYY-MM-DD where the user is; toISOString would give London's date. */
export const dayOf = (time: number) => {
  const d = new Date(time);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};

/** "2 Jan 2027" from YYYY-MM-DD. */
export const dayLabel = (day: string) => new Date(`${day}T00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

export const sizeLabel = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(0.1, bytes / 1e6).toFixed(1)} MB`);

/** Undefined when the browser can't read it; the length is only for show. */
export const durationOf = (file: File) =>
  new Promise<number | undefined>((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (ms?: number) => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(ms);
    };
    const timer = setTimeout(finish, 5000);
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) && audio.duration > 0 ? Math.round(audio.duration * 1000) : undefined);
    audio.onerror = () => finish();
    audio.src = url;
  });
