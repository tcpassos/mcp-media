import type { Look } from "./look.js";

export type DisplayMode = "inline" | "fullscreen" | "pip";

export interface Size {
  readonly width: number;
  readonly height: number;
}

/** A tool result, as far as the player reads it. */
export interface ToolResult {
  readonly content?: readonly { readonly type: string; readonly text?: string; readonly data?: string; readonly mimeType?: string }[];
  readonly structuredContent?: Readonly<Record<string, unknown>>;
  readonly isError?: boolean;
  readonly _meta?: Readonly<Record<string, unknown>>;
}

export interface HostInfo {
  readonly displayMode: DisplayMode;
  readonly availableDisplayModes: readonly DisplayMode[];
  /** How the host looks, when it says: its theme and its colours. */
  readonly look?: Look;
  /** The user's language, as BCP 47 (`pt-BR`), when the host says. */
  readonly locale?: string;
  /** The tallest the host lets the page be, when it says. */
  readonly maxHeight?: number;
  /** Whether the host opens a link for the page (`ui/open-link`). */
  readonly openLinks: boolean;
  /** Whether the host downloads a file for the page (`ui/download-file`). */
  readonly downloadFile: boolean;
  /** Whether the host says it reads the server's resources for the page (`resources/read`). */
  readonly serverResources: boolean;
}

/** One entry of a `resources/read` answer: text, or bytes in base64. */
export interface ResourceContents {
  readonly uri?: string;
  readonly mimeType?: string;
  readonly text?: string;
  readonly blob?: string;
}

/**
 * The program that shows the player, seen from the player. `McpAppHost` speaks MCP
 * Apps to a chat program; a page of your own can implement it to use the player
 * without one.
 */
export interface Host {
  connect(): Promise<HostInfo>;
  /** The result of the tool that opened the page. */
  onToolResult(listener: (result: ToolResult) => void): void;
  /** The tool call that opened the page was cancelled: no result will come. */
  onToolCancelled?(listener: () => void): void;
  onDisplayMode(listener: (mode: DisplayMode) => void): void;
  /** A change to how the host looks: only what changed. */
  onLook?(listener: (change: Look) => void): void;
  /** A change to the tallest the page may be. */
  onMaxHeight?(listener: (height: number | undefined) => void): void;
  /** Asks the host to open a URL, in a new tab or the browser. */
  openLink(url: string): Promise<void>;
  /** Asks the host to download the file at a URL. */
  downloadFile(url: string, name: string, mimeType: string): Promise<void>;
  /**
   * Reads a resource of the server that opened the page, through the host
   * (`resources/read`): how pictures with no URL reach the page. Fails after `timeoutMs`.
   */
  readResource?(uri: string, timeoutMs: number): Promise<ResourceContents>;
  /**
   * Calls a tool of the server that opened the page, through the host (`tools/call`):
   * the other way pictures with no URL reach the page, where the host reads no
   * resources but those of the page itself. Fails after `timeoutMs`.
   */
  callTool?(name: string, args: Readonly<Record<string, unknown>>, timeoutMs: number): Promise<ToolResult>;
  /** Asks for another display mode. Answers with the mode the host set. */
  requestDisplayMode(mode: DisplayMode): Promise<DisplayMode>;
  /** Tells the host how large the page's content is, so it can size the frame. */
  notifySize(size: Size): void;
}
