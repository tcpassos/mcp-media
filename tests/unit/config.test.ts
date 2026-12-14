import { describe, expect, it } from "vitest";
import { ConfigError, fileName, findConfig, parseConfig } from "../../src/core/config.js";

const base = { version: 1, src: "https://pod.example/media/a%20b.mp4?sig=x" };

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
    expect(() => parseConfig({ ...base, kind: "image" })).toThrow(/older/);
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
    expect(fileName(parseConfig({ ...base, src: "https://pod.example/" }))).toBe("video");
  });
});
