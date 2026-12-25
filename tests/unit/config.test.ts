import { describe, expect, it } from "vitest";
import { ConfigError, DETAIL_FIELDS_MAX, DETAIL_TEXT_MAX, wordsIn, fileName, findConfig, parseConfig as parseAny, type CompareConfig, type PlayerConfig } from "../../src/core/config.js";

const base = { version: 1, src: "https://pod.example/media/a%20b.mp4?sig=x" };
const parseConfig = (value: unknown) => parseAny(value) as PlayerConfig;
const parseMedia = parseAny;
const parseCompare = (value: unknown) => parseAny(value) as CompareConfig;
const picture = (n: number, extra = {}) => ({ src: `https://pod.example/i/${n}.png`, label: `Seed ${n}`, ...extra });
const compare = (count = 2, extra = {}) => ({ version: 1, kind: "compare", items: Array.from({ length: count }, (_, i) => picture(i + 1)), ...extra });

describe("parseConfig", () => {
  it("fills what has a default", () => {
    expect(parseConfig(base)).toEqual({ ...base, kind: "video", chips: [], audio: false, loop: true });
  });

  it("keeps what was given, trimmed and bounded", () => {
    const config = parseConfig({
      ...base, title: "  Wan 2.2  ", subtitle: "", chips: ["5 s", " ", "x".repeat(80), "a", "b", "c", "d", "e"],
      fps: 16, width: 832, height: 480, audio: true, loop: false, poster: "http://pod.example/p.jpg",
    });
    expect(config.title).toBe("Wan 2.2");
    expect(config.subtitle).toBeUndefined();
    expect(config.chips).toHaveLength(6);
    expect(config.chips[1]).toHaveLength(40);
    expect([config.fps, config.width, config.height, config.audio, config.loop]).toEqual([16, 832, 480, true, false]);
  });

  it.each(["javascript:alert(1)", "data:video/mp4;base64,AA", "/a.mp4", "file:///a.mp4", 3])("refuses src %s", (src) => {
    expect(() => parseConfig({ ...base, src })).toThrow(ConfigError);
    expect(() => parseConfig({ ...base, poster: src })).toThrow(ConfigError);
  });

  it("refuses another version or kind, and bad numbers", () => {
    expect(() => parseConfig({ ...base, version: 2 })).toThrow(/version 1/);
    expect(() => parseConfig({ ...base, kind: "model" })).toThrow(/older/);
    expect(() => parseConfig({ ...base, fps: 0 })).toThrow(ConfigError);
    expect(() => parseConfig({ ...base, chips: "a" })).toThrow(ConfigError);
  });

  it("leaves a shape out when only half of it is given", () => {
    expect(parseConfig({ ...base, width: 10 }).width).toBeUndefined();
  });

  it("ignores fields it does not know", () => {
    expect(() => parseConfig({ ...base, retry_after: 2 })).not.toThrow();
  });
});

describe("parseConfig, a comparison", () => {
  it("fills what has a default", () => {
    expect(parseCompare(compare())).toEqual({
      version: 1, kind: "compare", background: "checker",
      items: [{ kind: "image", ...picture(1) }, { kind: "image", ...picture(2) }],
    });
    expect(parseCompare(compare(3)).mode).toBe("grid");
  });

  it("keeps what was given, trimmed and bounded", () => {
    const config = parseCompare({
      ...compare(2, { title: " Upscale ", subtitle: "4x", mode: "blink", background: "light" }),
      items: [picture(1, { meta: " 320 × 320 ", width: 320, height: 320, filename: "a.png", label: "x".repeat(90) }), picture(2, { label: " " })],
    });
    expect([config.title, config.subtitle, config.mode, config.background]).toEqual(["Upscale", "4x", "blink", "light"]);
    const [first, second] = config.items;
    expect(first).toMatchObject({ meta: "320 × 320", width: 320, height: 320, filename: "a.png" });
    expect(first?.label).toHaveLength(60);
    expect(second?.label).toBeUndefined();
  });

  it("shows the first four, and falls back from a mode that cannot show them", () => {
    expect(parseCompare(compare(6)).items).toHaveLength(4);
    expect(parseCompare(compare(4, { mode: "slider" })).mode).toBe("grid");
    expect(parseCompare(compare(2, { mode: "grid" })).mode).toBeUndefined();
    const odd = parseCompare(compare(2, { mode: "zoom", background: "pink" }));
    expect([odd.mode, odd.background]).toEqual([undefined, "checker"]);
  });

  it("refuses too few pictures, other kinds and bad links", () => {
    expect(() => parseAny(compare(1))).toThrow(/at least 2/);
    expect(() => parseAny({ ...compare(), items: "a" })).toThrow(ConfigError);
    expect(() => parseAny({ ...compare(), items: [picture(1), { ...picture(2), kind: "video" }] })).toThrow(/compares pictures/);
    expect(() => parseAny({ ...compare(), items: [picture(1), picture(2, { src: "javascript:alert(1)" })] })).toThrow(/items\[1\]\.src/);
    expect(() => parseAny({ ...compare(), items: [picture(1), picture(2, { width: -1, height: 2 })] })).toThrow(ConfigError);
  });

  it("leaves a shape out when only half of it is given", () => {
    expect(parseCompare({ ...compare(), items: [picture(1, { width: 10 }), picture(2)] }).items[0]?.width).toBeUndefined();
  });
});

describe("findConfig", () => {
  it("reads _meta, then structuredContent, then a JSON text block", () => {
    expect(findConfig({ _meta: { "mcp-media": 1 }, structuredContent: { "mcp-media": 2 } })).toBe(1);
    expect(findConfig({ structuredContent: { "mcp-media": 2 } })).toBe(2);
    expect(findConfig({ content: [{ type: "text", text: "no" }, { type: "text", text: '{"mcp-media":3}' }] })).toBe(3);
    expect(findConfig({ content: [{ type: "text", text: "{}" }] })).toBeUndefined();
  });
});

describe("fileName", () => {
  it("is the config's, or the last part of the path", () => {
    expect(fileName(parseConfig(base))).toBe("a b.mp4");
    expect(fileName(parseConfig({ ...base, filename: "x.mp4" }))).toBe("x.mp4");
    // The name is the file's, whatever address it is saved from.
    const saved = parseConfig({ ...base, download: "https://pod.example/save?id=9" });
    expect(saved).toMatchObject({ download: "https://pod.example/save?id=9" });
    expect(fileName(saved)).toBe(fileName(parseConfig(base)));
    expect(() => parseConfig({ ...base, download: "javascript:alert(1)" })).toThrow("download");
    expect(fileName(parseConfig({ ...base, src: "https://pod.example/" }))).toBe("video");
    expect(fileName({ src: "https://pod.example/" }, "image")).toBe("image");
  });
});

describe("parseConfig, pictures as bytes and a gallery", () => {
  const thumb = "data:image/webp;base64,UklGRg==";
  const bytes = (n: number, extra = {}) => ({ resource: `arthouse://image/g${n}`, thumb, label: `Seed ${n}`, ...extra });
  const gallery = (items: unknown[], extra = {}) => parseAny({ version: 1, kind: "gallery", items, ...extra }) as import("../../src/core/config.js").GalleryConfig;

  it("takes a picture by resource, with its thumbnail", () => {
    const config = gallery([bytes(1)]);
    expect(config.items[0]).toEqual({ kind: "image", resource: "arthouse://image/g1", thumb, label: "Seed 1" });
    expect(config.background).toBe("checker");
  });

  it("needs src or resource, and a resource that is a URI", () => {
    expect(() => gallery([{ label: "x" }])).toThrow(/thumb is needed/);
    expect(() => gallery([{ resource: "no scheme" }])).toThrow(/URI/);
    expect(() => gallery([{ resource: 3 }])).toThrow(/URI/);
    expect(() => gallery([])).toThrow(/at least one/);
  });

  it("takes a whole picture sent along, alone or beside a resource, and drops a bad one", () => {
    const full = `data:image/webp;base64,${"A".repeat(200_000)}`;
    expect(gallery([bytes(1, { full })]).items[0]!.full).toBe(full);
    expect(gallery([{ full }]).items[0]).toEqual({ kind: "image", full });
    expect(gallery([bytes(1, { full: "https://x.test/a.png" })]).items[0]!.full).toBeUndefined();
    expect(() => gallery([{ full: "javascript:alert(1)" }])).toThrow(/thumb is needed/);
    expect(gallery([{ thumb }]).items[0]).toEqual({ kind: "image", thumb });
  });

  it.each([
    "data:image/svg+xml;base64,PHN2Zz4=", "https://pod.example/t.png", "data:image/png,raw", "javascript:alert(1)",
    `data:image/png;base64,${"A".repeat(100_000)}`,
  ])("drops a thumb it would not show: %s", (bad) => {
    expect(gallery([bytes(1, { thumb: bad })]).items[0]!.thumb).toBeUndefined();
  });

  it("keeps the first 24 pictures", () => {
    expect(gallery(Array.from({ length: 30 }, (_, i) => bytes(i))).items).toHaveLength(24);
  });

  it("compares pictures that come as bytes", () => {
    const config = parseCompare({ version: 1, kind: "compare", items: [bytes(1), picture(2)] });
    expect(config.items.map((item) => item.resource ?? item.src)).toEqual(["arthouse://image/g1", "https://pod.example/i/2.png"]);
  });

  it("names a resource's file by the last part of its path", () => {
    expect(fileName({ resource: "arthouse://image/g7" }, "image")).toBe("g7");
    expect(fileName({}, "image")).toBe("image");
  });
});

describe("details", () => {
  const image = (details: unknown) => ({ version: 1, kind: "gallery", items: [{ src: "https://x.test/a.png", details }] });

  it("keeps the texts of a picture and of a video, with their names and notes", () => {
    const config = parseMedia(image([{ title: "Prompt", text: "  a cat\r\non a mat ", note: "from 2", note_title: "Made from picture 2" }]));
    expect(config.kind === "gallery" && config.items[0]!.details).toEqual([
      { title: "Prompt", text: "a cat\non a mat", note: "from 2", noteTitle: "Made from picture 2" },
    ]);
    const video = parseMedia({ version: 1, src: "https://x.test/v.mp4", details: [{ text: "caption" }] });
    expect(video.kind === "video" && video.details).toEqual([{ text: "caption" }]);
  });

  it("leaves out what it would not show, and never refuses the picture", () => {
    const config = parseMedia(image([{ text: "" }, { text: 5 }, "x", null, { title: "A", text: "a" }, { text: "b" }, { text: "c" }, { text: "d" }]));
    expect(config.kind === "gallery" && config.items[0]!.details?.map((d) => d.text)).toEqual(["a", "b", "c"]);
    for (const bad of [undefined, null, "text", 3, {}, []]) {
      const parsed = parseMedia(image(bad));
      expect(parsed.kind === "gallery" && parsed.items[0]!.details).toBeUndefined();
    }
  });

  it("cuts a long text and says how long it was", () => {
    const long = "x".repeat(DETAIL_TEXT_MAX + 10);
    const config = parseMedia(image([{ text: long }, { text: "short", length: 900 }, { text: "short", length: 2 }]));
    const details = config.kind === "gallery" ? config.items[0]!.details! : [];
    expect(details[0]!.text.length).toBe(DETAIL_TEXT_MAX);
    expect(details[0]!.length).toBe(DETAIL_TEXT_MAX + 10);
    expect(details[1]!.length).toBe(900);
    expect(details[2]!.length).toBeUndefined();
  });

  it("takes names in several languages and shows the page's own", () => {
    const config = parseMedia(image([{ text: "a", title: { en: "Prompt", pt_br: "Texto", "??": "x", es: 4 }, note: { en: "from it" } }]));
    const detail = config.kind === "gallery" ? config.items[0]!.details![0]! : undefined;
    expect(detail?.title).toEqual({ en: "Prompt", "pt-BR": "Texto" });
    expect(detail?.note).toBe("from it");
    expect(wordsIn(detail!.title!, "pt-BR")).toBe("Texto");
    expect(wordsIn(detail!.title!, "pt")).toBe("Texto");
    expect(wordsIn(detail!.title!, "de")).toBe("Prompt");
    expect(wordsIn({ fr: "Invite" }, "de")).toBe("Invite");
    expect(wordsIn(undefined, "en")).toBeUndefined();
  });

  it("keeps a list of named values in place of a text, leaving out the ones it would not show", () => {
    const fields = [
      { label: { en: "Seed", "pt-BR": "Semente" }, value: " 42 " },
      { label: "LoRA", value: "style  v2", aside: " 0.8 " },
      { label: "", value: "x" }, { label: "Empty", value: "  " }, { label: "Number", value: 3 }, "x",
    ];
    const config = parseMedia(image([{ title: "Settings", fields }, { fields: [] }, { fields: "x" }]));
    expect(config.kind === "gallery" && config.items[0]!.details).toEqual([
      { title: "Settings", text: "", fields: [{ label: { en: "Seed", "pt-BR": "Semente" }, value: "42" }, { label: "LoRA", value: "style v2", aside: "0.8" }] },
    ]);
    const many = Array.from({ length: DETAIL_FIELDS_MAX + 5 }, (_, n) => ({ label: "n", value: String(n) }));
    const cut = parseMedia(image([{ fields: many }]));
    expect(cut.kind === "gallery" && cut.items[0]!.details![0]!.fields!.length).toBe(DETAIL_FIELDS_MAX);
  });
});

describe("an audio", () => {
  const FULL = "data:audio/flac;base64,ZkxhQw==";
  it("has sound, no loop, and neither frames nor a shape", () => {
    expect(parseConfig({ version: 1, kind: "audio", src: "https://a.example/v.flac", fps: 16, width: 2, height: 2, poster: "https://a.example/p.png" }))
      .toEqual({ version: 1, kind: "audio", src: "https://a.example/v.flac", chips: [], audio: true, loop: false });
  });
  it("comes whole in place of an address, and then has nothing to download", () => {
    const config = parseConfig({ version: 1, kind: "audio", full: FULL, download: "https://a.example/v.flac" });
    expect([config.full, config.src, config.download]).toEqual([FULL, undefined, undefined]);
  });
  it("takes no other data: URL", () => {
    for (const full of ["data:text/html;base64,ZkxhQw==", "data:audio/flac;codecs=x;base64,ZkxhQw==", "data:audio/flac,abc", `${FULL}"`, "javascript:1"]) {
      expect(() => parseConfig({ version: 1, kind: "audio", full })).toThrow("src or full");
    }
    expect(() => parseConfig({ version: 1, kind: "video", src: FULL })).toThrow("http or https");
  });
});
