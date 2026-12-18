import type { DisplayMode, Host, HostInfo, ResourceContents, Size, ToolResult } from "./host.js";
import { readLook, type Look } from "./look.js";
import { RpcChannel } from "./rpc.js";

/** The MCP Apps protocol version this page speaks. */
export const PROTOCOL_VERSION = "2026-01-26";

const MODES: readonly DisplayMode[] = ["inline", "fullscreen", "pip"];

function asMode(value: unknown): DisplayMode | undefined {
  return MODES.find((mode) => mode === value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** The `maxHeight` of a host context's `containerDimensions`, when it gives one. */
export function readMaxHeight(context: unknown): number | undefined {
  const box = isObject(context) ? context["containerDimensions"] : undefined;
  if (!isObject(box)) return undefined;
  const most = box["maxHeight"] ?? box["height"];
  return typeof most === "number" && Number.isFinite(most) && most > 0 ? most : undefined;
}

/**
 * A chat program that shows the page as an MCP App. The messages are the ones of the
 * MCP Apps specification, written out here in a few lines rather than taken from the
 * SDK, whose bundle is many times the size of this page.
 */
export class McpAppHost implements Host {
  private readonly rpc: RpcChannel;

  constructor(
    private readonly app: { name: string; version: string },
    peer: Window = window.parent,
    listenOn: Window = window,
  ) {
    this.rpc = new RpcChannel(peer, listenOn);
  }

  async connect(): Promise<HostInfo> {
    const result = (await this.rpc.request("ui/initialize", {
      protocolVersion: PROTOCOL_VERSION,
      appInfo: this.app,
      appCapabilities: { availableDisplayModes: ["inline", "fullscreen"] },
    })) as { hostContext?: Record<string, unknown>; hostCapabilities?: Record<string, unknown> } | undefined;
    const context = result?.hostContext ?? {};
    const capabilities = result?.hostCapabilities ?? {};
    const available = Array.isArray(context["availableDisplayModes"])
      ? context["availableDisplayModes"].flatMap((mode) => asMode(mode) ?? [])
      : [];
    this.rpc.notify("ui/notifications/initialized");
    const locale = context["locale"];
    const maxHeight = readMaxHeight(context);
    return {
      displayMode: asMode(context["displayMode"]) ?? "inline",
      availableDisplayModes: available,
      look: readLook(context),
      ...(typeof locale === "string" ? { locale } : {}),
      ...(maxHeight ? { maxHeight } : {}),
      openLinks: capabilities["openLinks"] !== undefined,
      downloadFile: capabilities["downloadFile"] !== undefined,
      serverResources: capabilities["serverResources"] !== undefined,
    };
  }

  onToolResult(listener: (result: ToolResult) => void): void {
    this.rpc.on("ui/notifications/tool-result", (params) => listener(params as ToolResult));
  }

  onToolCancelled(listener: () => void): void {
    this.rpc.on("ui/notifications/tool-cancelled", () => listener());
  }

  onDisplayMode(listener: (mode: DisplayMode) => void): void {
    this.rpc.on("ui/notifications/host-context-changed", (params) => {
      const mode = asMode(params["displayMode"]);
      if (mode) listener(mode);
    });
  }

  onLook(listener: (change: Look) => void): void {
    this.rpc.on("ui/notifications/host-context-changed", (params) => {
      const change = readLook(params);
      if (change.theme || change.variables) listener(change);
    });
  }

  onMaxHeight(listener: (height: number | undefined) => void): void {
    this.rpc.on("ui/notifications/host-context-changed", (params) => {
      if ("containerDimensions" in params) listener(readMaxHeight(params));
    });
  }

  async openLink(url: string): Promise<void> {
    await this.rpc.request("ui/open-link", { url });
  }

  async downloadFile(url: string, name: string, mimeType: string): Promise<void> {
    const answer = (await this.rpc.request("ui/download-file", {
      contents: [{ type: "resource_link", uri: url, name, mimeType }],
    })) as { isError?: unknown } | undefined;
    if (answer?.isError === true) throw new Error("the download was not made");
  }

  async readResource(uri: string, timeoutMs: number): Promise<ResourceContents> {
    const answer = (await this.rpc.request("resources/read", { uri }, timeoutMs)) as { contents?: unknown } | undefined;
    const first = Array.isArray(answer?.contents) ? (answer.contents[0] as unknown) : undefined;
    if (!isObject(first)) throw new Error("the resource came back empty");
    const pick = (key: string) => (typeof first[key] === "string" ? (first[key] as string) : undefined);
    const contents: { -readonly [K in keyof ResourceContents]: ResourceContents[K] } = {};
    for (const key of ["uri", "mimeType", "text", "blob"] as const) {
      const value = pick(key);
      if (value !== undefined) contents[key] = value;
    }
    return contents;
  }

  async callTool(name: string, args: Readonly<Record<string, unknown>>, timeoutMs: number): Promise<ToolResult> {
    const answer = await this.rpc.request("tools/call", { name, arguments: args }, timeoutMs);
    if (!isObject(answer)) throw new Error("the tool answered nothing");
    return answer as ToolResult;
  }

  async requestDisplayMode(mode: DisplayMode): Promise<DisplayMode> {
    const answer = (await this.rpc.request("ui/request-display-mode", { mode })) as { mode?: unknown };
    return asMode(answer?.mode) ?? "inline";
  }

  notifySize(size: Size): void {
    this.rpc.notify("ui/notifications/size-changed", { width: size.width, height: size.height });
  }
}
