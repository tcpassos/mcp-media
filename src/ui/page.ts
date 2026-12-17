import { ConfigError, findConfig, parseConfig, type MediaConfig } from "../core/config.js";
import type { DisplayMode, Host, HostInfo, ToolResult } from "../host/host.js";
import { mergeLook, type Look } from "../host/look.js";
import type { ImageReader } from "./images.js";
import { applyLook } from "./theme.js";
import type { Text } from "../core/i18n.js";
import { textFor } from "./locales.js";

/**
 * What the page knows of the chat program, shared with every view. The page fills it
 * in; a view reads it when it draws.
 */
export interface Context {
  readonly host: Host;
  info: HostInfo | undefined;
  /** The page's texts, in the user's language. */
  text: Text;
  /** The tallest the host lets the page be, when it says. */
  maxHeight: number | undefined;
  mode: DisplayMode;
  /** Reads pictures that come as bytes from the server. */
  images?: ImageReader;
}

/** One way of showing media: the player, the comparison. The page shows one at a time. */
export interface View<C extends MediaConfig = MediaConfig> {
  /** The element that holds the view: hidden while another view, or a status line, is shown. */
  readonly root: HTMLElement;
  /** Shows a config: the root is made visible. */
  render(config: C): void;
  /** Hides the view, and stops what plays in it. */
  hide(): void;
  /** Sizes the view to the room it has. */
  layout(): void;
  /** Puts the words on the buttons again, in the user's language. */
  relabel(): void;
  setMode(mode: DisplayMode): void;
  /** A key pressed while the page has the focus and this view is shown. */
  key(event: KeyboardEvent): void;
}

export interface Views {
  readonly video: View<Extract<MediaConfig, { kind: "video" }>>;
  readonly compare: View<Extract<MediaConfig, { kind: "compare" }>>;
  readonly gallery: View<Extract<MediaConfig, { kind: "gallery" }>>;
}

/**
 * The page: it speaks to the chat program, reads the config of the tool that opened
 * it, and shows it with the view of its kind, or a line that says what went wrong.
 */
export class Page {
  private look: Look = {};
  private shown: View | undefined;
  /** What the status line says is an error, which a later words-only result leaves in place. */
  private erred = false;

  constructor(
    private readonly context: Context,
    private readonly views: Views,
    private readonly statusLine: HTMLElement,
  ) {}

  async start(): Promise<void> {
    const { host } = this.context;
    // Listen before the handshake: the tool result may follow it at once.
    host.onToolResult((result) => this.show(result));
    host.onToolCancelled?.(() => {
      if (!this.shown) this.status(this.context.text.t("page.cancelled"));
    });
    host.onDisplayMode((mode) => {
      this.context.mode = mode;
      this.shown?.setMode(mode);
    });
    host.onLook?.((change) => {
      this.look = mergeLook(this.look, change);
      applyLook(document.documentElement, this.look);
    });
    host.onMaxHeight?.((height) => {
      this.context.maxHeight = height;
      this.shown?.layout();
    });
    window.addEventListener("keydown", (event) => this.shown?.key(event), true);
    new ResizeObserver(() => this.shown?.layout()).observe(document.body);
    const resized = new ResizeObserver(() => this.reportSize());
    for (const view of [this.views.video, this.views.compare, this.views.gallery]) resized.observe(view.root);
    resized.observe(this.statusLine);

    let info: HostInfo;
    try {
      info = await host.connect();
    } catch (error) {
      this.status(this.context.text.t("page.connect_failed", { detail: error instanceof Error ? error.message : String(error) }));
      return;
    }
    const context = this.context;
    context.info = info;
    this.look = info.look ?? {};
    applyLook(document.documentElement, this.look);
    context.text = textFor(info.locale ?? navigator.language);
    document.documentElement.lang = context.text.tag;
    context.maxHeight = info.maxHeight;
    context.mode = info.displayMode;
    this.views.video.relabel();
    this.views.compare.relabel();
    this.views.gallery.relabel();
    if (!this.shown) this.status(this.context.text.t("page.waiting"));
    else {
      this.shown.setMode(context.mode);
      this.shown.layout();
    }
    this.reportSize();
  }

  /** The config of a tool result on the page, or what is wrong with it. */
  private show(result: ToolResult): void {
    const { t } = this.context.text;
    if (result.isError) {
      const block = result.content?.find((c) => c.type === "text");
      this.status(block?.text ?? t("page.no_media"), true);
      return;
    }
    const found = findConfig(result as Record<string, unknown>);
    if (found === undefined) {
      // A tool that answered in words only (not ready yet, no address): the assistant says why.
      // What is already on the page stays.
      if (!this.shown && !this.erred) this.status(t("page.nothing"));
      return;
    }
    let config: MediaConfig;
    try {
      config = parseConfig(found);
    } catch (error) {
      if (!(error instanceof ConfigError)) throw error;
      this.status(t("page.no_media_because", { detail: error.message }), true);
      return;
    }
    const view: View = config.kind === "compare" ? (this.views.compare as View)
      : config.kind === "gallery" ? (this.views.gallery as View) : (this.views.video as View);
    if (this.shown && this.shown !== view) this.shown.hide();
    this.shown = view;
    this.erred = false;
    this.statusLine.hidden = true;
    // A new result starts inline: the player and a gallery's picture have their own way back from fullscreen.
    if (view !== this.views.video && this.context.mode === "fullscreen") {
      this.context.host.requestDisplayMode("inline").then((mode) => {
        this.context.mode = mode;
        this.shown?.setMode(mode);
      }).catch(() => undefined);
    }
    view.render(config);
    view.setMode(this.context.mode);
    view.layout();
    this.reportSize();
  }

  private status(text: string, error = false): void {
    this.erred = error;
    this.statusLine.textContent = text;
    this.statusLine.hidden = false;
    this.shown?.hide();
    this.shown = undefined;
    this.reportSize();
  }

  /**
   * The page's size, for the host to size the frame. The width is the frame's own: a
   * view narrower than the frame (a comparison of tall pictures) must not shrink it,
   * or a wider view later would have no room.
   */
  private reportSize(): void {
    const { info, host, mode } = this.context;
    if (!info || mode === "fullscreen") return; // before the handshake the host is not listening
    const shown = this.shown && !this.shown.root.hidden ? this.shown.root : this.statusLine;
    const box = shown.getBoundingClientRect();
    host.notifySize({ width: Math.ceil(document.documentElement.clientWidth), height: Math.ceil(box.height) });
  }
}
