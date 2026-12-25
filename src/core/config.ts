import { cleanTag, FALLBACK, pickTag } from "./i18n.js";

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
  /** A video, or an audio, which has the same controls and no picture. A config without it is a video. */
  readonly kind: "video" | "audio";
  /** The file: an http or https URL. An audio may have only `full`. */
  readonly src?: string;
  /** The whole audio, as a `data:` URL sent with the result, and played in place of `src`. */
  readonly full?: string;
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
  /**
   * Where the same file is served to be saved (`Content-Disposition: attachment`), at an
   * http or https URL. What the chat program is given to download; without it, `src`.
   */
  readonly download?: string;
  /** The file name to offer when the user downloads the video. */
  readonly filename?: string;
  /** Texts shown on request over the video. */
  readonly details?: readonly Detail[];
}

/**
 * A text that goes with a picture or a video, shown only when the user asks for it:
 * a long caption, the words a picture was made from, notes. The page knows nothing of
 * what it is: the server names it with `title`.
 */
export interface Detail {
  /** The name of the text, on its button and tab: "Caption", "Prompt". */
  readonly title?: Words;
  /** The text, shown as it is. Empty when the section is a list of `fields`. */
  readonly text: string;
  /** In place of `text`: short named values ("Seed: 42"), shown as a list. */
  readonly fields?: readonly DetailField[];
  /** How long the text was before it was cut, when it was cut (by the server or the page). */
  readonly length?: number;
  /** A short mark beside the title, such as where the text comes from, and what it means, on hover. */
  readonly note?: Words;
  readonly noteTitle?: Words;
}

/** One named value of a detail: its name in the user's language, the value, and a quieter second value. */
export interface DetailField {
  readonly label: Words;
  readonly value: string;
  readonly aside?: string;
}

/**
 * A short text a server names something with: one text, or the same text in several
 * languages by tag (`{"en": "Prompt", "pt-BR": "Prompt"}`), of which the page shows the
 * one of its own language (see `wordsIn`).
 */
export type Words = string | Readonly<Record<string, string>>;

/**
 * One picture, in a comparison or a gallery. It comes by URL (`src`), or as bytes the
 * page asks the server for (`resource`): a server with no public address, such as one
 * on the user's computer, sends pictures so. `thumb` is a small copy shown at once.
 */
export interface MediaImage {
  readonly kind: "image";
  /** The picture: an http or https URL. */
  readonly src?: string;
  /** The picture as a resource of the server, read through the chat program (`resources/read`). */
  readonly resource?: string;
  /** A small copy, shown while the picture loads and when it cannot: a `data:` URL of a PNG, JPEG or WebP. */
  readonly thumb?: string;
  /**
   * The whole picture, sent in the tool result: a `data:` URL of a PNG, JPEG or WebP.
   * Shown at once, in any chat program; a `resource` given too may still replace it
   * with the file.
   */
  readonly full?: string;
  /** What tells it from the others: "Original", "Seed 42". The page numbers each picture too. */
  readonly label?: string;
  /** A short, quieter text beside the label, such as the size. */
  readonly meta?: string;
  /** The picture's size in pixels, so the page can take its shape before it loads. */
  readonly width?: number;
  readonly height?: number;
  /**
   * Where the same file is served to be saved (`Content-Disposition: attachment`), at an
   * http or https URL. What the chat program is given to download; without it, `src`.
   */
  readonly download?: string;
  /** The file name to offer when the user downloads it, or to show when it cannot be downloaded. */
  readonly filename?: string;
  /** Texts shown on request over the picture. */
  readonly details?: readonly Detail[];
  /** The number on its label, when not its place in the list: set by the page, never read from a server. */
  readonly number?: number;
}

/** One picture of a comparison. */
export type CompareImage = MediaImage;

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
  /** How it opens. Three or four pictures open in a grid; for two, without a mode, the page chooses. */
  readonly mode?: CompareMode;
  readonly background: Background;
}

/** One picture shown large, or up to 24 as a grid to open one by one and compare. */
export interface GalleryConfig {
  readonly version: 1;
  readonly kind: "gallery";
  readonly title?: string;
  readonly subtitle?: string;
  readonly items: readonly MediaImage[];
  readonly background: Background;
}

/** Whatever the page shows: what `parseConfig` gives. */
export type MediaConfig = PlayerConfig | CompareConfig | GalleryConfig;

/** The config as a server writes it: what `parseConfig` accepts for an audio. */
export interface AudioConfigMessage {
  version: 1;
  kind: "audio";
  /** `src`, `full` or both. */
  src?: string;
  full?: string;
  title?: string;
  subtitle?: string;
  chips?: string[];
  loop?: boolean;
  /** Goes with `src`. */
  download?: string;
  filename?: string;
  details?: DetailMessage[];
}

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
  download?: string;
  filename?: string;
  details?: DetailMessage[];
}

/** A text of a picture or a video as a server writes it. */
export interface DetailMessage {
  title?: WordsMessage;
  /** The text; or, in its place, `fields`. */
  text?: string;
  fields?: DetailFieldMessage[];
  length?: number;
  note?: WordsMessage;
  note_title?: WordsMessage;
}

/** One named value of a detail as a server writes it. */
export interface DetailFieldMessage {
  label: WordsMessage;
  value: string;
  aside?: string;
}

/** A text, or the same text by language tag. */
export type WordsMessage = string | Record<string, string>;

/** One picture as a server writes it: `src`, `resource`, or both (`src` is used first). */
export interface MediaImageMessage {
  kind?: "image";
  src?: string;
  resource?: string;
  thumb?: string;
  label?: string;
  meta?: string;
  width?: number;
  height?: number;
  download?: string;
  filename?: string;
  details?: DetailMessage[];
}

/** The config as a server writes it: what `parseConfig` accepts for a comparison. */
export interface CompareConfigMessage {
  version: 1;
  kind: "compare";
  title?: string;
  subtitle?: string;
  items: MediaImageMessage[];
  mode?: CompareMode;
  background?: Background;
}

/** The config as a server writes it: what `parseConfig` accepts for a gallery. */
export interface GalleryConfigMessage {
  version: 1;
  kind: "gallery";
  title?: string;
  subtitle?: string;
  items: MediaImageMessage[];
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
/** Most pictures in a gallery. A server that sends more sees the first 24. */
export const GALLERY_MAX = 24;
/** The longest `thumb`, in characters: about 64 KB of picture. */
export const THUMB_MAX = 90_000;
/** The longest `full`, in characters: about 6 MB of picture or audio. */
export const FULL_MAX = 8_400_000;
const RESOURCE_LENGTH = 2048;
/** Most texts of one picture or video, and the longest of each part. */
export const DETAILS_MAX = 3;
export const DETAIL_TEXT_MAX = 16_000;
const DETAIL_TITLE_LENGTH = 40;
const DETAIL_NOTE_TITLE_LENGTH = 200;
export const DETAIL_FIELDS_MAX = 40;
const DETAIL_FIELD_VALUE_LENGTH = 300;
const DETAIL_FIELD_ASIDE_LENGTH = 40;
const AUDIO = /^data:audio\/(flac|mpeg|ogg|wav);base64,[A-Za-z0-9+/]+={0,2}$/;
const THUMB = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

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
  if (kind === "video" || kind === "audio") return parsePlayer(value, kind);
  if (kind === "compare") return parseCompare(value);
  if (kind === "gallery") return parseGallery(value);
  throw new ConfigError(`this page shows a video, an audio, a comparison or a gallery, not ${String(kind)}: it may be older than the server`);
}

/** The width and height, when both are given and fit; neither otherwise. */
function shape(value: Record<string, unknown>, field: string): { width?: number; height?: number } {
  const width = positive(value["width"], `${field}width`, 100_000);
  const height = positive(value["height"], `${field}height`, 100_000);
  return width && height ? { width, height } : {};
}

/** A short text, or nothing when it is not one: for a `details` entry, which is left out rather than refused. */
function soft(value: unknown, most: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, most) : undefined;
}

/** At most this many languages in one `Words`. */
const WORDS_LANGUAGES = 16;

/** A `Words`, or nothing when it is not one: one text, or a map of language tags to texts. */
function softWords(value: unknown, most: number): Words | undefined {
  if (!isObject(value)) return soft(value, most);
  const out: Record<string, string> = {};
  for (const [tag, words] of Object.entries(value).slice(0, WORDS_LANGUAGES)) {
    const clean = cleanTag(tag);
    const text = soft(words, most);
    if (clean && text) out[clean] = text;
  }
  const tags = Object.keys(out);
  if (!tags.length) return undefined;
  return tags.length === 1 ? out[tags[0]!] : out;
}

/**
 * The text of a `Words` for a language: the same tag, then the same language, then
 * English, then the first one given.
 */
export function wordsIn(words: Words, tag: string): string;
export function wordsIn(words: Words | undefined, tag: string): string | undefined;
export function wordsIn(words: Words | undefined, tag: string): string | undefined {
  if (words === undefined || typeof words === "string") return words;
  const tags = Object.keys(words);
  return words[pickTag(tags, tag)] ?? words[FALLBACK] ?? words[tags[0]!];
}

/**
 * The texts of a picture or a video. Like `thumb`, what the page would not show is left
 * out, never refused: the picture still comes. A text over the limit is cut, and the page
 * says so with its full length.
 */
export function parseDetails(value: unknown): Detail[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const details: Detail[] = [];
  for (const entry of value) {
    if (details.length >= DETAILS_MAX) break;
    if (!isObject(entry)) continue;
    let detail: { -readonly [K in keyof Detail]: Detail[K] };
    if (typeof entry["text"] === "string") {
      const full = entry["text"].replace(/\r\n?/g, "\n").trim();
      if (!full) continue;
      detail = { text: full.slice(0, DETAIL_TEXT_MAX) };
      const given = entry["length"];
      const length = Math.max(full.length, typeof given === "number" && Number.isFinite(given) ? Math.floor(given) : 0);
      if (length > detail.text.length) detail.length = length;
    } else {
      const fields = parseFields(entry["fields"]);
      if (!fields) continue;
      detail = { text: "", fields };
    }
    const title = softWords(entry["title"], DETAIL_TITLE_LENGTH);
    if (title) detail.title = title;
    const note = softWords(entry["note"], DETAIL_TITLE_LENGTH);
    if (note) detail.note = note;
    const noteTitle = softWords(entry["note_title"], DETAIL_NOTE_TITLE_LENGTH);
    if (noteTitle) detail.noteTitle = noteTitle;
    details.push(detail);
  }
  return details.length ? details : undefined;
}

/** The named values of a detail: those with a name and a value, the rest left out. */
function parseFields(value: unknown): DetailField[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const fields: DetailField[] = [];
  for (const entry of value) {
    if (fields.length >= DETAIL_FIELDS_MAX) break;
    if (!isObject(entry) || typeof entry["value"] !== "string") continue;
    const label = softWords(entry["label"], DETAIL_TITLE_LENGTH);
    const shown = entry["value"].replace(/\s+/g, " ").trim().slice(0, DETAIL_FIELD_VALUE_LENGTH);
    if (!label || !shown) continue;
    const aside = typeof entry["aside"] === "string" ? entry["aside"].replace(/\s+/g, " ").trim().slice(0, DETAIL_FIELD_ASIDE_LENGTH) : "";
    fields.push(aside ? { label, value: shown, aside } : { label, value: shown });
  }
  return fields.length ? fields : undefined;
}

function parsePlayer(value: Record<string, unknown>, kind: PlayerConfig["kind"]): PlayerConfig {
  const video = kind === "video";
  const chips = value["chips"] ?? [];
  if (!Array.isArray(chips)) throw new ConfigError("chips must be a list of text");
  const config: {
    -readonly [K in keyof PlayerConfig]: PlayerConfig[K];
  } = {
    version: 1,
    kind,
    chips: chips
      .map((chip, index) => text(chip, `chips[${index}]`, CHIP_LENGTH))
      .filter((chip): chip is string => chip !== undefined)
      .slice(0, CHIPS_MAX),
    audio: !video || value["audio"] === true,
    loop: video ? value["loop"] !== false : value["loop"] === true,
  };
  if (video || (value["src"] !== undefined && value["src"] !== null)) config.src = webUrl(value["src"], "src");
  if (!video) {
    // As a picture's: one the page would not play is left out.
    const full = value["full"];
    if (typeof full === "string" && full.length <= FULL_MAX && AUDIO.test(full)) config.full = full;
    if (!config.src && !config.full) throw new ConfigError("src or full is needed");
  }
  if (video && value["poster"] !== undefined && value["poster"] !== null) config.poster = webUrl(value["poster"], "poster");
  const title = text(value["title"], "title");
  if (title) config.title = title;
  const subtitle = text(value["subtitle"], "subtitle");
  if (subtitle) config.subtitle = subtitle;
  if (config.src && value["download"] !== undefined && value["download"] !== null) config.download = webUrl(value["download"], "download");
  const filename = text(value["filename"], "filename");
  if (filename) config.filename = filename;
  if (video) {
    const fps = positive(value["fps"], "fps", 1000);
    if (fps) config.fps = fps;
    Object.assign(config, shape(value, ""));
  }
  const details = parseDetails(value["details"]);
  if (details) config.details = details;
  return config;
}

function parseCompare(value: Record<string, unknown>): CompareConfig {
  const given = value["items"];
  if (!Array.isArray(given)) throw new ConfigError("items must be a list of pictures");
  if (given.length < COMPARE_MIN) throw new ConfigError(`a comparison needs at least ${COMPARE_MIN} pictures`);
  const items = given.slice(0, COMPARE_MAX).map((item, index) => parseImage(item, index, "compares pictures"));
  const asked = value["mode"];
  const fits = (mode: unknown): mode is CompareMode =>
    COMPARE_MODES.includes(mode as CompareMode) && (items.length === 2 ? mode !== "grid" : mode === "grid");
  const background = value["background"];
  const config: { -readonly [K in keyof CompareConfig]: CompareConfig[K] } = {
    version: 1,
    kind: "compare",
    items,
    background: BACKGROUNDS.includes(background as Background) ? (background as Background) : "checker",
  };
  // A mode that cannot show this many pictures falls back, rather than refusing them.
  if (fits(asked)) config.mode = asked;
  else if (items.length > 2) config.mode = "grid";
  const title = text(value["title"], "title");
  if (title) config.title = title;
  const subtitle = text(value["subtitle"], "subtitle");
  if (subtitle) config.subtitle = subtitle;
  return config;
}

/**
 * A picture of a comparison or a gallery. A `thumb` the page would not show is left
 * out rather than refused: the picture itself still comes.
 */
function parseImage(item: unknown, index: number, what: string): MediaImage {
  const field = `items[${index}].`;
  if (!isObject(item)) throw new ConfigError(`items[${index}] must be an object`);
  const kind = item["kind"] ?? "image";
  if (kind !== "image") throw new ConfigError(`this page ${what}, not ${String(kind)}: it may be older than the server`);
  const image: { -readonly [K in keyof MediaImage]: MediaImage[K] } = { kind: "image" };
  if (item["src"] !== undefined && item["src"] !== null) image.src = webUrl(item["src"], `${field}src`);
  const resource = item["resource"];
  if (resource !== undefined && resource !== null) {
    // Only handed to the chat program, never put in an element: any URI the server serves.
    if (typeof resource !== "string" || !/^[a-z][a-z0-9+.-]*:/i.test(resource) || resource.length > RESOURCE_LENGTH) {
      throw new ConfigError(`${field}resource must be a URI`);
    }
    image.resource = resource;
  }
  // A whole picture or a thumb the page would not show is left out.
  const full = item["full"];
  if (typeof full === "string" && full.length <= FULL_MAX && THUMB.test(full)) image.full = full;
  const thumb = item["thumb"];
  if (typeof thumb === "string" && thumb.length <= THUMB_MAX && THUMB.test(thumb)) image.thumb = thumb;
  // A thumb alone is a picture shown reduced: one the server could not send whole.
  if (!image.src && !image.resource && !image.full && !image.thumb) {
    throw new ConfigError(`${field}src, ${field}resource, ${field}full or ${field}thumb is needed`);
  }
  const label = text(item["label"], `${field}label`, LABEL_LENGTH);
  if (label) image.label = label;
  const meta = text(item["meta"], `${field}meta`, CHIP_LENGTH);
  if (meta) image.meta = meta;
  if (item["download"] !== undefined && item["download"] !== null) image.download = webUrl(item["download"], `${field}download`);
  const filename = text(item["filename"], `${field}filename`);
  if (filename) image.filename = filename;
  Object.assign(image, shape(item, field));
  const details = parseDetails(item["details"]);
  if (details) image.details = details;
  return image;
}

function parseGallery(value: Record<string, unknown>): GalleryConfig {
  const given = value["items"];
  if (!Array.isArray(given) || given.length === 0) throw new ConfigError("items must be a list of at least one picture");
  const background = value["background"];
  const config: { -readonly [K in keyof GalleryConfig]: GalleryConfig[K] } = {
    version: 1,
    kind: "gallery",
    items: given.slice(0, GALLERY_MAX).map((item, index) => parseImage(item, index, "shows pictures")),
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

/** A file name for a video or a picture: its own, or the last part of its URL's (or resource's) path. */
export function fileName(media: { readonly src?: string; readonly resource?: string; readonly filename?: string }, fallback = "video"): string {
  if (media.filename) return media.filename;
  const address = media.src ?? media.resource;
  if (!address) return fallback;
  let path: string;
  try {
    path = new URL(address).pathname;
  } catch {
    path = address;
  }
  const last = path.split("/").filter(Boolean).pop();
  try {
    return last ? decodeURIComponent(last) : fallback;
  } catch {
    return last ?? fallback;
  }
}
