/**
 * What a server tells the player: the video and the words around it. It arrives with
 * the result of the tool that opened the page (see `findConfig`).
 * `schema/config.schema.json` describes the same thing for other languages.
 *
 * A chat program may keep a tool result and show it again, long after, to a newer
 * page: so the page reads every version it ever accepted, and fields it does not know
 * are left alone, not refused.
 */
export interface PlayerConfig {
  readonly version: 1;
  /** What the page shows. Only `video` so far; a config without it is a video. */
  readonly kind: "video";
  /** The video: an http or https URL. */
  readonly src: string;
  /** A picture shown before the video plays: an http or https URL. */
  readonly poster?: string;
  readonly title?: string;
  readonly subtitle?: string;
  /** Short labels over the top of the video, such as its length or size. */
  readonly chips: readonly string[];
  /** Frames a second. With it the page shows the frame and steps one frame at a time. */
  readonly fps?: number;
  /** The video's size in pixels, so the page can take its shape before it loads. */
  readonly width?: number;
  readonly height?: number;
  /** Whether the video has sound. Only then does the page offer a sound button. */
  readonly audio: boolean;
  /** Whether the video starts again at its end. */
  readonly loop: boolean;
  /** The file name to offer when the user downloads the video. */
  readonly filename?: string;
}

/** The config as a server writes it: what `parseConfig` accepts. */
export interface PlayerConfigMessage {
  version: 1;
  kind?: "video";
  src: string;
  poster?: string;
  title?: string;
  subtitle?: string;
  chips?: string[];
  fps?: number;
  width?: number;
  height?: number;
  audio?: boolean;
  loop?: boolean;
  filename?: string;
}

/** The key the config travels under, in `_meta` or in the tool's structured result. */
export const CONFIG_KEY = "mcp-media";

/** Most chips shown, and longest text of each piece. */
export const CHIPS_MAX = 6;
const CHIP_LENGTH = 40;
const TEXT_LENGTH = 200;

export class ConfigError extends Error {}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** An http or https URL, or an error naming the field. Nothing else reaches the page's elements. */
export function webUrl(value: unknown, field: string): string {
  if (typeof value !== "string") throw new ConfigError(`${field} must be a URL`);
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ConfigError(`${field} must be a URL`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ConfigError(`${field} must be an http or https URL`);
  }
  return url.href;
}

function text(value: unknown, field: string, most = TEXT_LENGTH): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ConfigError(`${field} must be text`);
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, most) : undefined;
}

function positive(value: unknown, field: string, most: number): number | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value > most) {
    throw new ConfigError(`${field} must be a number above 0 and at most ${most}`);
  }
  return value;
}

/** Reads a config, or throws a `ConfigError` that says what is wrong with it. */
export function parseConfig(value: unknown): PlayerConfig {
  if (!isObject(value)) throw new ConfigError("the config must be an object");
  if (value["version"] !== 1) throw new ConfigError(`this page reads config version 1, not ${String(value["version"])}`);
  const kind = value["kind"] ?? "video";
  if (kind !== "video") throw new ConfigError(`this page shows a video, not ${String(kind)}: it may be older than the server`);
  const chips = value["chips"] ?? [];
  if (!Array.isArray(chips)) throw new ConfigError("chips must be a list of text");
  const config: {
    -readonly [K in keyof PlayerConfig]: PlayerConfig[K];
  } = {
    version: 1,
    kind: "video",
    src: webUrl(value["src"], "src"),
    chips: chips
      .map((chip, index) => text(chip, `chips[${index}]`, CHIP_LENGTH))
      .filter((chip): chip is string => chip !== undefined)
      .slice(0, CHIPS_MAX),
    audio: value["audio"] === true,
    loop: value["loop"] !== false,
  };
  if (value["poster"] !== undefined && value["poster"] !== null) config.poster = webUrl(value["poster"], "poster");
  const title = text(value["title"], "title");
  if (title) config.title = title;
  const subtitle = text(value["subtitle"], "subtitle");
  if (subtitle) config.subtitle = subtitle;
  const filename = text(value["filename"], "filename");
  if (filename) config.filename = filename;
  const fps = positive(value["fps"], "fps", 1000);
  if (fps) config.fps = fps;
  const width = positive(value["width"], "width", 100_000);
  const height = positive(value["height"], "height", 100_000);
  if (width && height) {
    config.width = width;
    config.height = height;
  }
  return config;
}

/**
 * Where a tool result carries the config. A chat program may not pass `_meta` to the
 * page, so three places are read, in order: `_meta["mcp-media"]`,
 * `structuredContent["mcp-media"]`, and a JSON text block with that key.
 */
export function findConfig(result: Readonly<Record<string, unknown>>): unknown {
  const meta = result["_meta"];
  if (isObject(meta) && meta[CONFIG_KEY] !== undefined) return meta[CONFIG_KEY];
  const structured = result["structuredContent"];
  if (isObject(structured) && structured[CONFIG_KEY] !== undefined) return structured[CONFIG_KEY];
  const content = result["content"];
  if (Array.isArray(content)) {
    for (const block of content) {
      if (!isObject(block) || block["type"] !== "text" || typeof block["text"] !== "string") continue;
      try {
        const parsed: unknown = JSON.parse(block["text"]);
        if (isObject(parsed) && parsed[CONFIG_KEY] !== undefined) return parsed[CONFIG_KEY];
      } catch {
        /* not JSON */
      }
    }
  }
  return undefined;
}

/** A file name for the video: the config's, or the last part of its URL's path. */
export function fileName(config: PlayerConfig): string {
  if (config.filename) return config.filename;
  const last = new URL(config.src).pathname.split("/").filter(Boolean).pop();
  try {
    return last ? decodeURIComponent(last) : "video";
  } catch {
    return last ?? "video";
  }
}
