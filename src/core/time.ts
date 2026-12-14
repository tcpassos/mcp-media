/** Time and frames, with no DOM. */

/** `m:ss`, or `h:mm:ss` from an hour on. */
export function clock(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const s = whole % 60;
  const m = Math.floor(whole / 60) % 60;
  const h = Math.floor(whole / 3600);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** How many frames a video of this length has at this rate. */
export function frameCount(duration: number, fps: number): number {
  if (!Number.isFinite(duration) || duration <= 0 || fps <= 0) return 0;
  return Math.max(1, Math.round(duration * fps));
}

/** The frame shown at a time, from 0. A hair is added so a time set by `frameTime` reads back as its frame. */
export function frameAt(time: number, fps: number, count: number): number {
  if (count <= 0) return 0;
  const index = Math.floor(Math.max(0, time) * fps + 1e-3);
  return Math.min(count - 1, index);
}

/** The time to seek to to show a frame: its middle, which every browser lands in. */
export function frameTime(index: number, fps: number, count: number): number {
  const clamped = Math.min(Math.max(0, index), Math.max(0, count - 1));
  return (clamped + 0.5) / fps;
}

/** The speeds offered, slowest first. */
export const SPEEDS = [0.25, 0.5, 1] as const;

/**
 * The height the video takes on the page: its shape at the page's width, but never
 * taller than `most`, so a video in portrait does not run off the chat.
 */
export function videoHeight(width: number, aspect: number, most: number): number {
  const natural = aspect > 0 ? width / aspect : width * (9 / 16);
  return Math.round(Math.min(Math.max(120, Math.min(natural, most)), Math.max(most, 60)));
}
