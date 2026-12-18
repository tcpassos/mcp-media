import type { MediaImage } from "../core/config.js";
import type { Host } from "../host/host.js";

/** How long a read may take: a host may ignore `resources/read`, and a page must not wait for ever. */
export const READ_TIMEOUT_MS = 20_000;
/** When the host does not say it reads resources, a read is still tried, with less patience. */
export const UNSAID_TIMEOUT_MS = 5_000;
/** The largest picture read, in base64 characters: about 16 MB of file. */
export const MOST_BASE64 = 22_400_000;
/** After a read gets no answer, the next ones fail at once for this long: the chat is not reading them. */
const QUIET_MS = 60_000;
/** Pictures kept after they are read, so going back to one does not read it again. */
const KEPT = 6;
const KEPT_CHARACTERS = 64 * 1024 * 1024;

/**
 * The picture types a page builds a `data:` URL for. The type comes from this list,
 * never from what the server wrote: no SVG, nothing that runs.
 */
const RASTER: Record<string, string> = {
  "image/png": "image/png",
  "image/jpeg": "image/jpeg",
  "image/jpg": "image/jpeg",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
  "image/avif": "image/avif",
};
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

export class ReadError extends Error {}

/** A `data:` URL for the bytes of a `resources/read` answer, or a `ReadError` saying why not. */
export function dataUrl(contents: { readonly mimeType?: string; readonly blob?: string }): string {
  const type = RASTER[(contents.mimeType ?? "").toLowerCase().split(";")[0]!.trim()];
  if (!type) throw new ReadError(`not a picture the page shows: ${contents.mimeType ?? "no type"}`);
  const blob = contents.blob;
  if (typeof blob !== "string" || !blob) throw new ReadError("the resource has no bytes");
  if (blob.length > MOST_BASE64) throw new ReadError("the picture is too large to show here");
  if (blob.length % 4 !== 0 || !BASE64.test(blob)) throw new ReadError("the bytes are not base64");
  // The CSP of an MCP App allows `data:` pictures, not `blob:` ones.
  return `data:${type};base64,${blob}`;
}

/**
 * Brings pictures that come as bytes from the server: one read at a time, each with a
 * time limit, and the last few kept.
 */
export class ImageReader {
  private readonly kept = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Until when reads fail at once, after one got no answer. */
  private quietUntil = 0;

  constructor(
    private readonly host: Host,
    /** Whether the host said it reads resources: how long to wait for it. */
    private readonly said: () => boolean,
  ) {}

  /**
   * The picture of a `resource`, as a `data:` URL. `wanted` is asked when its turn
   * comes: a picture the user has moved on from is not read.
   */
  read(uri: string, wanted: () => boolean = () => true): Promise<string> {
    const kept = this.kept.get(uri);
    if (kept !== undefined) {
      this.kept.delete(uri);
      this.kept.set(uri, kept); // the most recent goes last
      return Promise.resolve(kept);
    }
    const run = async (): Promise<string> => {
      const again = this.kept.get(uri);
      if (again !== undefined) return again;
      if (!wanted()) throw new ReadError("no longer wanted");
      if (!this.host.readResource) throw new ReadError("this chat does not read resources for the page");
      if (Date.now() < this.quietUntil) throw new ReadError("the chat is not answering reads");
      let contents;
      try {
        contents = await this.host.readResource(uri, this.said() ? READ_TIMEOUT_MS : UNSAID_TIMEOUT_MS);
      } catch (error) {
        if (error instanceof Error && /^no answer/.test(error.message)) this.quietUntil = Date.now() + QUIET_MS;
        throw error;
      }
      const url = dataUrl(contents);
      this.keep(uri, url);
      return url;
    };
    const turn = this.queue.then(run, run);
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  private keep(uri: string, url: string): void {
    this.kept.set(uri, url);
    let total = 0;
    for (const value of this.kept.values()) total += value.length;
    for (const [key, value] of this.kept) {
      if (this.kept.size <= KEPT && total <= KEPT_CHARACTERS) break;
      if (key === uri) break; // the one just read stays
      this.kept.delete(key);
      total -= value.length;
    }
  }
}

/** What `showImage` got: the whole picture, only its thumbnail, or nothing; and why not. */
export interface Shown {
  readonly came: "full" | "reduced" | "none";
  readonly reason?: string;
}

/**
 * Puts a picture in an element: the whole picture sent along, else the thumbnail at
 * once, then the picture itself, by URL or read from the server. Answers whether the
 * whole picture came; a picture that only has its thumbnail is shown reduced, with
 * the reason.
 */
export async function showImage(img: HTMLImageElement, image: MediaImage, reader: ImageReader | undefined, isCurrent: () => boolean): Promise<Shown> {
  if (image.src) {
    img.src = image.src;
    return { came: "full" };
  }
  if (image.full) img.src = image.full;
  else if (image.thumb) img.src = image.thumb;
  const partial = image.full ? "full" : image.thumb ? "reduced" : "none";
  if (!image.resource || !reader) return { came: partial };
  try {
    // The file itself, where the chat reads it: it replaces a compressed copy sent along.
    const url = await reader.read(image.resource, isCurrent);
    if (isCurrent()) img.src = url;
    return { came: "full" };
  } catch (error) {
    return partial === "full" ? { came: "full" } : { came: partial, reason: (error instanceof Error ? error.message : String(error)).slice(0, 200) };
  }
}
