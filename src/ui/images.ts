import type { MediaImage } from "../core/config.js";
import type { Host, ToolResult } from "../host/host.js";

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
export function dataUrl(contents: { readonly mimeType?: string | undefined; readonly blob?: string | undefined }): string {
  const type = RASTER[(contents.mimeType ?? "").toLowerCase().split(";")[0]!.trim()];
  if (!type) throw new ReadError(`not a picture the page shows: ${contents.mimeType ?? "no type"}`);
  const blob = contents.blob;
  if (typeof blob !== "string" || !blob) throw new ReadError("the resource has no bytes");
  if (blob.length > MOST_BASE64) throw new ReadError("the picture is too large to show here");
  if (blob.length % 4 !== 0 || !BASE64.test(blob)) throw new ReadError("the bytes are not base64");
  // The CSP of an MCP App allows `data:` pictures, not `blob:` ones.
  return `data:${type};base64,${blob}`;
}

/** How long a picture tool may take: the server may have to make a smaller copy first. */
export const TOOL_TIMEOUT_MS = 45_000;
/** The longest reason the page shows for a picture that did not come. */
const REASON_LENGTH = 200;

/** Where a picture's bytes come from: a resource, a tool, or a resource with a tool to fall back on. */
export type ImageSource = Pick<MediaImage, "resource" | "tool">;

/** What a picture is kept under: its resource, else its tool and arguments. */
function keyOf(source: ImageSource): string {
  if (source.resource) return source.resource;
  // A start no URI has, so a tool's picture never shares a resource's place.
  if (source.tool) return `\u0000tool:${source.tool.name}:${JSON.stringify(source.tool.arguments)}`;
  throw new ReadError("the picture has no resource and no tool");
}

/** The picture of a tool's answer, as a `data:` URL: its first `image` block. */
export function toolImage(result: ToolResult): string {
  const blocks = Array.isArray(result.content) ? result.content : [];
  if (result.isError === true) {
    const said = blocks.find((block) => block?.type === "text" && typeof block.text === "string")?.text;
    throw new ReadError(said ? said.slice(0, REASON_LENGTH) : "the tool failed");
  }
  const image = blocks.find((block) => block?.type === "image");
  if (!image) throw new ReadError("the tool answered with no picture");
  return dataUrl({ mimeType: image.mimeType, blob: image.data });
}

/** Why a picture did not come, short, for the page to show as text. */
export function reasonOf(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.slice(0, REASON_LENGTH);
}

/**
 * Brings pictures that come as bytes from the server: one read at a time, each with a
 * time limit, and the last few kept. A picture with a resource is read so; when the
 * chat program will not read it and the picture has a tool, the tool is called instead,
 * and the next pictures go straight to their tools.
 */
export class ImageReader {
  private readonly kept = new Map<string, string>();
  private queue: Promise<unknown> = Promise.resolve();
  /** Until when resource reads fail at once, after one got no answer. */
  private quietUntil = 0;
  /** Until when tool calls fail at once, after one got no answer: its answer may still be on the way. */
  private toolQuietUntil = 0;
  /** The chat program refused a resource read: pictures with a tool go to it directly. */
  private resourcesRefused = false;
  /** Why the chat refused a tool call, after it did: the page calls no more. */
  private toolsRefused = "";
  /** A resource read worked: a later failure is that picture's, not the chat's. */
  private resourcesWorked = false;

  constructor(
    private readonly host: Host,
    /** Whether the host said it reads resources: how long to wait for it. */
    private readonly said: () => boolean,
  ) {}

  /**
   * The picture of a `resource` and/or `tool` (or of a resource URI, given alone), as a
   * `data:` URL. `wanted` is asked when its turn comes: a picture the user has moved on
   * from is not read.
   */
  read(source: ImageSource | string, wanted: () => boolean = () => true): Promise<string> {
    const from: ImageSource = typeof source === "string" ? { resource: source } : source;
    const key = keyOf(from);
    const kept = this.kept.get(key);
    if (kept !== undefined) {
      this.kept.delete(key);
      this.kept.set(key, kept); // the most recent goes last
      return Promise.resolve(kept);
    }
    const run = async (): Promise<string> => {
      const again = this.kept.get(key);
      if (again !== undefined) return again;
      if (!wanted()) throw new ReadError("no longer wanted");
      const url = await this.fetch(from, wanted);
      this.keep(key, url);
      return url;
    };
    const turn = this.queue.then(run, run);
    this.queue = turn.catch(() => undefined);
    return turn;
  }

  private async fetch(from: ImageSource, wanted: () => boolean): Promise<string> {
    const tool = from.tool && this.host.callTool ? from.tool : undefined;
    let failure: unknown;
    if (from.resource && !(tool && this.resourcesRefused)) {
      try {
        const url = await this.readResource(from.resource);
        this.resourcesWorked = true;
        return url;
      } catch (error) {
        if (!tool) throw error;
        // A refusal (not a picture read but not shown, nor no answer), before any read
        // worked: the chat reads no resources for this page, so the next pictures skip
        // the read. After one worked, a refusal is about that picture only.
        if (!this.resourcesWorked && !(error instanceof ReadError) && !/^no answer/.test(reasonOf(error))) this.resourcesRefused = true;
        failure = error;
      }
    }
    if (!tool) {
      throw failure ?? new ReadError(from.tool ? "this chat does not call tools for the page" : "this chat does not read resources for the page");
    }
    if (!wanted()) throw new ReadError("no longer wanted");
    // After a read that got no answer, its answer may still come while the tool's does:
    // a chat that ignores reads is rare, and the tool is the only way left.
    if (Date.now() < this.toolQuietUntil) throw new ReadError("the chat is not answering the picture tool");
    if (this.toolsRefused) throw new ReadError(this.toolsRefused);
    let result: ToolResult;
    try {
      result = await this.host.callTool!(tool.name, tool.arguments, TOOL_TIMEOUT_MS);
    } catch (error) {
      // The chat refused the call itself (a tool's own failure comes as its result):
      // it will refuse the next ones too, and may show the user a warning each time.
      if (/^no answer/.test(reasonOf(error))) this.toolQuietUntil = Date.now() + QUIET_MS;
      else this.toolsRefused = reasonOf(error) || "the chat refused the picture tool";
      throw error;
    }
    return toolImage(result);
  }

  private async readResource(uri: string): Promise<string> {
    if (!this.host.readResource) throw new ReadError("this chat does not read resources for the page");
    if (Date.now() < this.quietUntil) throw new ReadError("the chat is not answering reads");
    let contents;
    try {
      contents = await this.host.readResource(uri, this.said() ? READ_TIMEOUT_MS : UNSAID_TIMEOUT_MS);
    } catch (error) {
      if (/^no answer/.test(reasonOf(error))) this.quietUntil = Date.now() + QUIET_MS;
      throw error;
    }
    return dataUrl(contents);
  }

  private keep(key: string, url: string): void {
    this.kept.set(key, url);
    let total = 0;
    for (const value of this.kept.values()) total += value.length;
    for (const [other, value] of this.kept) {
      if (this.kept.size <= KEPT && total <= KEPT_CHARACTERS) break;
      if (other === key) break; // the one just read stays
      this.kept.delete(other);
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
 * Puts a picture in an element: the thumbnail at once, then the picture itself, by URL
 * or read from the server. Answers whether the full picture came; a picture that only
 * has its thumbnail is shown reduced, with the reason.
 */
export async function showImage(img: HTMLImageElement, image: MediaImage, reader: ImageReader | undefined, isCurrent: () => boolean): Promise<Shown> {
  if (image.src) {
    img.src = image.src;
    return { came: "full" };
  }
  // A whole picture sent along shows at once. The file itself is still asked for where
  // it may come (the sent one may be a compressed copy), and replaces it if it does.
  if (image.full) img.src = image.full;
  else if (image.thumb) img.src = image.thumb;
  const partial = image.full ? "full" : image.thumb ? "reduced" : "none";
  if ((!image.resource && !(image.tool && !image.full)) || !reader) return { came: partial };
  try {
    // With a whole picture already on screen, only the resource may bring the file:
    // a tool the chat refuses would show the user a warning for nothing.
    const url = await reader.read(image.full ? image.resource! : image, isCurrent);
    if (isCurrent()) img.src = url;
    return { came: "full" };
  } catch (error) {
    return partial === "full" ? { came: "full" } : { came: partial, reason: reasonOf(error) };
  }
}
