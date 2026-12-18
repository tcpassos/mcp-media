import { describe, expect, it } from "vitest";
import type { Host } from "../../src/host/host.js";
import { dataUrl, ImageReader, MOST_BASE64, ReadError, toolImage } from "../../src/ui/images.js";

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

describe("ImageReader with a picture tool", () => {
  const png = { mimeType: "image/png", blob: "iVBORw==" };
  const toolAnswer = { content: [{ type: "image", data: "iVBORw==", mimeType: "image/png" }] };
  const make = (read: (uri: string) => Promise<typeof png>, call: (name: string, args: Record<string, unknown>) => Promise<unknown>) => {
    const log: string[] = [];
    const fake = {
      readResource: async (uri: string) => {
        log.push(`read ${uri}`);
        return read(uri);
      },
      callTool: async (name: string, args: Record<string, unknown>) => {
        log.push(`call ${name} ${JSON.stringify(args)}`);
        return call(name, args);
      },
    } as unknown as Host;
    return { reader: new ImageReader(fake, () => true), log };
  };
  const refused = () => Promise.reject(new Error("Resource unavailable: read_failed"));
  const tool = (id: string) => ({ name: "media_image", arguments: { id } });

  it("calls the tool when the chat refuses the read, and skips reads after that", async () => {
    const { reader, log } = make(refused, async () => toolAnswer);
    expect(await reader.read({ resource: "s://image/1", tool: tool("1") })).toBe("data:image/png;base64,iVBORw==");
    await reader.read({ resource: "s://image/2", tool: tool("2") });
    expect(log).toEqual(["read s://image/1", 'call media_image {"id":"1"}', 'call media_image {"id":"2"}']);
  });

  it("keeps reading resources after a picture the page could not show, and falls back for that one", async () => {
    const { reader, log } = make(async (uri) => (uri.endsWith("1") ? { mimeType: "image/svg+xml", blob: "PHN2Zz4=" } : png), async () => toolAnswer);
    await reader.read({ resource: "s://image/1", tool: tool("1") });
    await reader.read({ resource: "s://image/2", tool: tool("2") });
    expect(log).toEqual(["read s://image/1", 'call media_image {"id":"1"}', "read s://image/2"]);
  });

  it("goes to the tool when a read gets no answer, without giving up on reads", async () => {
    const { reader, log } = make(() => Promise.reject(new Error("no answer to resources/read in 20 s")), async () => toolAnswer);
    await reader.read({ resource: "s://image/1", tool: tool("1") });
    await reader.read({ resource: "s://image/2", tool: tool("2") });
    // The second read is not tried while the chat is quiet: straight to the tool.
    expect(log).toEqual(["read s://image/1", 'call media_image {"id":"1"}', 'call media_image {"id":"2"}']);
  });

  it("uses a tool alone, keeps its picture, and says why a tool failed", async () => {
    const { reader, log } = make(refused, async (_name, args) =>
      args["id"] === "bad" ? { isError: true, content: [{ type: "text", text: "no generation 'bad'" }] } : toolAnswer);
    await reader.read({ tool: tool("1") });
    await reader.read({ tool: tool("1") });
    await expect(reader.read({ tool: tool("bad") })).rejects.toThrow("no generation 'bad'");
    expect(log).toEqual(['call media_image {"id":"1"}', 'call media_image {"id":"bad"}']);
  });

  it("refuses a tool answer that is not a raster picture", () => {
    expect(() => toolImage({ content: [{ type: "text", text: "hi" }] })).toThrow("no picture");
    expect(() => toolImage({ content: [{ type: "image", data: "PHN2Zz4=", mimeType: "image/svg+xml" }] })).toThrow("not a picture");
  });

  it("stops calling the tool for a while after it gets no answer", async () => {
    const { reader, log } = make(refused, () => Promise.reject(new Error("no answer to tools/call in 30 s")));
    await expect(reader.read({ tool: tool("1") })).rejects.toThrow("no answer");
    await expect(reader.read({ tool: tool("2") })).rejects.toThrow("not answering");
    expect(log).toEqual(['call media_image {"id":"1"}']);
  });
});

describe("ImageReader once resources have worked", () => {
  it("does not give up on resources for one picture the server refuses", async () => {
    const log: string[] = [];
    const fake = {
      readResource: async (uri: string) => {
        log.push(`read ${uri}`);
        if (uri.endsWith("bad")) throw new Error("the image is too large to show in the chat");
        return { mimeType: "image/png", blob: "iVBORw==" };
      },
      callTool: async () => {
        log.push("call");
        return { content: [{ type: "image", data: "iVBORw==", mimeType: "image/png" }] };
      },
    } as unknown as Host;
    const reader = new ImageReader(fake, () => true);
    const tool = { name: "t", arguments: {} };
    await reader.read({ resource: "s://image/1", tool });
    await reader.read({ resource: "s://image/bad", tool: { name: "t", arguments: { id: "bad" } } });
    await reader.read({ resource: "s://image/2", tool });
    expect(log).toEqual(["read s://image/1", "read s://image/bad", "call", "read s://image/2"]);
  });
});

describe("ImageReader after the chat refuses a tool call", () => {
  it("calls no more tools, so the chat warns once at most", async () => {
    let calls = 0;
    const fake = {
      callTool: async () => {
        calls++;
        throw new Error("Couldn't run that from the widget here.");
      },
    } as unknown as Host;
    const reader = new ImageReader(fake, () => true);
    await expect(reader.read({ tool: { name: "t", arguments: { id: 1 } } })).rejects.toThrow("Couldn't run");
    await expect(reader.read({ tool: { name: "t", arguments: { id: 2 } } })).rejects.toThrow("Couldn't run");
    expect(calls).toBe(1);
  });
});
