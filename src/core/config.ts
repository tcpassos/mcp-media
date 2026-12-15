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

/** One picture of a comparison. */
export interface CompareImage {
  readonly kind: "image";
  /** The picture: an http or https URL. */
  readonly src: string;
  /** What tells it from the others: "Original", "Seed 42". The page numbers each picture too. */
  readonly label?: string;
  /** A short, quieter text beside the label, such as the size. */
  readonly meta?: string;
  /** The picture's size in pixels, so the page can take its shape before it loads. */
  readonly width?: number;
  readonly height?: number;
  /** The file name to offer when the user downloads it. */
  readonly filename?: string;
}

/** How a comparison is shown first: the user can change it. */
export const COMPARE_MODES = ["slider", "side", "blink", "grid"] as const;
export type CompareMode = (typeof COMPARE_MODES)[number];
/** What is behind a picture, seen through its transparent parts. */
export const BACKGROUNDS = ["checker", "dark", "light"] as const;
export type Background = (typeof BACKGROUNDS)[number];

/** Two to four pictures to compare, with one zoom for all of them. */
export interface CompareConfig {
  readonly version: 1;
  readonly kind: "compare";
  readonly title?: string;
  readonly subtitle?: string;
  readonly items: readonly CompareImage[];
  /** Two pictures open in `mode` (`slider` by default); three or four open in a grid. */
  readonly mode: CompareMode;
  readonly background: Background;
}

/** Whatever the page shows: what `parseConfig` gives. */
export type MediaConfig = PlayerConfig | CompareConfig;

/** The config as a server writes it: what `parseConfig` accepts for a video. */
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

/** The config as a server writes it: what `parseConfig` accepts for a comparison. */
export interface CompareConfigMessage {
  version: 1;
  kind: "compare";
  title?: string;
  subtitle?: string;
  items: {
    kind?: "image";
    src: string;
    label?: string;
    meta?: string;
    width?: number;
    height?: number;
    filename?: string;
  }[];
  mode?: CompareMode;
  background?: Background;
}

/** The key the config travels under, in `_meta` or in the tool's structured result. */
export const CONFIG_KEY = "mcp-media";

/** Most chips shown, and longest text of each piece. */
export const CHIPS_MAX = 6;
const CHIP_LENGTH = 40;
const TEXT_LENGTH = 200;
const LABEL_LENGTH = 60;
/** Fewest and most pictures compared. A server that sends more sees the first four. */
export const COMPARE_MIN = 2;
export const COMPARE_MAX = 4;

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
export function parseConfig(value: unknown): MediaConfig {
  if (!isObject(value)) throw new ConfigError("the config must be an object");
  if (value["version"] !== 1) throw new ConfigError(`this page reads config version 1, not ${String(value["version"])}`);
  const kind = value["kind"] ?? "video";
  if (kind === "video") return parseVideo(value);
  if (kind === "compare") return parseCompare(value);
  throw new ConfigError(`this page shows a video or a comparison, not ${String(kind)}: it may be older than the server`);
}

/** The width and height, when both are given and fit; neither otherwise. */
function shape(value: Record<string, unknown>, field: string): { width?: number; height?: number } {
  const width = positive(value["width"], `${field}width`, 100_000);
  const height = positive(value["height"], `${field}height`, 100_000);
  return width && height ? { width, height } : {};
}

function parseVideo(value: Record<string, unknown>): PlayerConfig {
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
  Object.assign(config, shape(value, ""));
  return config;
}

function parseCompare(value: Record<string, unknown>): CompareConfig {
  const given = value["items"];
  if (!Array.isArray(given)) throw new ConfigError("items must be a list of pictures");
  if (given.length < COMPARE_MIN) throw new ConfigError(`a comparison needs at least ${COMPARE_MIN} pictures`);
  const items = given.slice(0, COMPARE_MAX).map((item, index): CompareImage => {
    const field = `items[${index}].`;
    if (!isObject(item)) throw new ConfigError(`items[${index}] must be an object`);
    const kind = item["kind"] ?? "image";
    if (kind !== "image") throw new ConfigError(`this page compares pictures, not ${String(kind)}: it may be older than the server`);
    const image: { -readonly [K in keyof CompareImage]: CompareImage[K] } = { kind: "image", src: webUrl(item["src"], `${field}src`) };
    const label = text(item["label"], `${field}label`, LABEL_LENGTH);
    if (label) image.label = label;
    const meta = text(item["meta"], `${field}meta`, CHIP_LENGTH);
    if (meta) image.meta = meta;
    const filename = text(item["filename"], `${field}filename`);
    if (filename) image.filename = filename;
    Object.assign(image, shape(item, field));
    return image;
  });
  const asked = value["mode"];
  const fits = (mode: unknown): mode is CompareMode =>
    COMPARE_MODES.includes(mode as CompareMode) && (items.length === 2 ? mode !== "grid" : mode === "grid");
  const background = value["background"];
  const config: { -readonly [K in keyof CompareConfig]: CompareConfig[K] } = {
    version: 1,
    kind: "compare",
    items,
    // A mode that cannot show this many pictures falls back, rather than refusing them.
    mode: fits(asked) ? asked : items.length === 2 ? "slider" : "grid",
    background: BACKGROUNDS.includes(background as Background) ? (background as Background) : "checker",
  };
  const title = text(value["title"], "title");
  if (title) config.title = title;
  const subtitle = text(value["subtitle"], "subtitle");
  if (subtitle) config.subtitle = subtitle;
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

/** A file name for a video or a picture: its own, or the last part of its URL's path. */
export function fileName(media: { readonly src: string; readonly filename?: string }, fallback = "video"): string {
  if (media.filename) return media.filename;
  const last = new URL(media.src).pathname.split("/").filter(Boolean).pop();
  try {
    return last ? decodeURIComponent(last) : fallback;
  } catch {
    return last ?? fallback;
  }
}
