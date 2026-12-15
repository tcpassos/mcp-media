import { describe, expect, it } from "vitest";
import type { Host } from "../../src/host/host.js";
import { dataUrl, ImageReader, MOST_BASE64, ReadError } from "../../src/ui/images.js";

describe("dataUrl", () => {
  it("builds a data: URL of a raster picture", () => {
    expect(dataUrl({ mimeType: "image/PNG", blob: "iVBORw==" })).toBe("data:image/png;base64,iVBORw==");
    expect(dataUrl({ mimeType: "image/jpg", blob: "/9j/" })).toBe("data:image/jpeg;base64,/9j/");
  });

  it.each([
    [{ mimeType: "image/svg+xml", blob: "PHN2Zz4=" }, /not a picture/],
    [{ mimeType: "text/html", blob: "PGI+" }, /not a picture/],
    [{ mimeType: "image/png" }, /no bytes/],
    [{ mimeType: "image/png", blob: "a\"b=" }, /base64/],
    [{ mimeType: "image/png", blob: "abc" }, /base64/],
    [{ mimeType: "image/png", blob: "A".repeat(MOST_BASE64 + 4) }, /too large/],
  ])("refuses %#", (contents, why) => {
    expect(() => dataUrl(contents)).toThrow(ReadError);
    expect(() => dataUrl(contents)).toThrow(why);
  });
});

describe("ImageReader", () => {
  const host = (answer: (uri: string) => Promise<{ mimeType: string; blob: string }>) => {
    const reads: string[] = [];
    let running = 0;
    let most = 0;
    const fake = {
      readResource: async (uri: string) => {
        reads.push(uri);
        running++;
        most = Math.max(most, running);
        try {
          return await answer(uri);
        } finally {
          running--;
        }
      },
    } as unknown as Host;
    return { fake, reads, most: () => most };
  };
  const png = { mimeType: "image/png", blob: "iVBORw==" };

  it("reads one at a time and keeps what it read", async () => {
    const { fake, reads, most } = host(() => new Promise((resolve) => setTimeout(() => resolve(png), 5)));
    const reader = new ImageReader(fake, () => true);
    const all = await Promise.all(["a", "b", "a"].map((uri) => reader.read(uri)));
    expect(all.every((url) => url.startsWith("data:image/png"))).toBe(true);
    expect(reads).toEqual(["a", "b"]);
    expect(most()).toBe(1);
  });

  it("lets a failed read fail alone, and forgets the oldest past six", async () => {
    const { fake, reads } = host(async (uri) => {
      if (uri === "bad") throw new Error("no");
      return png;
    });
    const reader = new ImageReader(fake, () => true);
    await expect(reader.read("bad")).rejects.toThrow("no");
    for (const uri of ["1", "2", "3", "4", "5", "6", "7"]) await reader.read(uri);
    await reader.read("1");
    expect(reads.filter((uri) => uri === "1")).toHaveLength(2);
  });

  it("skips a picture no longer wanted, and fails at once for a while after a read gets no answer", async () => {
    const { fake, reads } = host(async (uri) => {
      if (uri === "slow") throw new Error("no answer to resources/read in 20 s");
      return png;
    });
    const reader = new ImageReader(fake, () => true);
    await expect(reader.read("old", () => false)).rejects.toThrow("no longer wanted");
    await expect(reader.read("slow")).rejects.toThrow("no answer");
    await expect(reader.read("next")).rejects.toThrow("not answering");
    expect(reads).toEqual(["slow"]);
  });
});
