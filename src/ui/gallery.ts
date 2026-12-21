import type { GalleryConfig, MediaImage } from "../core/config.js";
import type { DisplayMode } from "../host/host.js";
import { Compare } from "./compare.js";
import type { Context, View } from "./page.js";
import { INLINE_MAX_HEIGHT } from "./player.js";

/** The height a row of the grid aims at; rows stretch or shrink a little to fill the width. */
const ROW_HEIGHT = 150;
const NARROW_ROW_HEIGHT = 104;
const GAP = 4;

function h(tag: string, attributes: Record<string, string | undefined> = {}, ...children: (Node | string | null)[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value !== undefined) element.setAttribute(name, value);
  for (const child of children) if (child !== null) element.append(child);
  return element;
}

interface Tile {
  readonly image: MediaImage;
  readonly element: HTMLButtonElement;
  readonly img: HTMLImageElement;
  /** Width over height: the config's, else the thumbnail's once loaded, else square. */
  shape: number;
}

/**
 * One picture shown large, or several as a grid: a click opens one large, with the
 * comparison's zoom and the arrows to the next. The numbers are the ones the user answers
 * with in the chat. The gallery offers no comparison of its own: a server that wants
 * pictures side by side sends a comparison.
 */
export class Gallery implements View<GalleryConfig> {
  private config: GalleryConfig | undefined;
  private tiles: Tile[] = [];
  /** Whether a picture is shown large; false on the grid. */
  private open = false;
  private current = 0;

  private readonly sheet = h("div", { class: "cmp gal-sheet" });
  private readonly grid = h("div", { class: "gal-grid" });
  private readonly info = h("div", { class: "cmp-info" });
  private readonly viewer: Compare;

  constructor(
    private readonly context: Context,
    readonly root: HTMLElement,
  ) {
    root.classList.add("gal");
    this.sheet.append(this.grid, this.info);
    const viewerRoot = h("div", { class: "gal-viewer" });
    viewerRoot.hidden = true;
    root.append(this.sheet, viewerRoot);
    this.viewer = new Compare(context, viewerRoot);
    new ResizeObserver(() => this.layout()).observe(this.grid);
  }

  private get t() {
    return this.context.text.t;
  }

  render(config: GalleryConfig): void {
    this.config = config;
    this.open = false;
    this.current = 0;
    this.tiles = config.items.map((image, index) => this.tile(image, index));
    this.grid.replaceChildren(...this.tiles.map((tile) => tile.element));
    this.root.hidden = false;
    if (config.items.length === 1) this.showOne(0, false);
    else this.toGrid();
  }

  hide(): void {
    this.root.hidden = true;
    this.viewer.hide();
  }

  relabel(): void {
    if (!this.config) return;
    this.drawInfo();
    this.tiles.forEach((tile, index) => tile.element.setAttribute("aria-label", this.name(tile.image, index)));
    // The open picture carries texts the gallery gave it: give them again.
    if (this.open) this.showOne(this.current, false);
    else this.viewer.relabel();
  }

  setMode(mode: DisplayMode): void {
    document.body.classList.toggle("full", mode === "fullscreen");
    if (this.open) this.viewer.setMode(mode);
    this.layout();
  }

  private name(image: MediaImage, index: number): string {
    return image.label ? this.t("gallery.labeled", { n: index + 1, label: image.label }) : this.t("common.picture", { n: index + 1 });
  }

  // ----- The grid --------------------------------------------------------------

  private tile(image: MediaImage, index: number): Tile {
    const img = h("img", { alt: "", draggable: "false", decoding: "async" }) as HTMLImageElement;
    const element = h("button", { type: "button", class: "gal-tile", "aria-label": this.name(image, index) },
      img, h("span", { class: "cmp-n gal-n" }, String(index + 1))) as HTMLButtonElement;
    if (image.label) element.title = image.label;
    const tile: Tile = { image, element, img, shape: image.width && image.height ? image.width / image.height : 0 };
    img.addEventListener("load", () => {
      if (!tile.shape && img.naturalHeight) {
        tile.shape = img.naturalWidth / img.naturalHeight;
        this.layout();
      }
    });
    img.addEventListener("error", () => element.classList.add("failed"));
    // The grid shows the small copy when there is one. A picture that only comes as bytes is
    // not read for the grid (24 whole files, kept by their tiles): its tile shows the number
    // until it is opened.
    if (image.thumb) img.src = image.thumb;
    else if (image.src) img.src = image.src;
    else if (image.full) img.src = image.full;
    else element.classList.add("empty");
    element.addEventListener("click", () => this.showOne(index));
    return tile;
  }

  private drawInfo(): void {
    const { t, config } = this;
    if (!config) return;
    this.info.replaceChildren(h("div", { class: "cmp-names" },
      h("strong", { class: "cmp-title" }, config.title ?? t("gallery.title")),
      h("span", { class: "cmp-subtitle" }, config.subtitle ?? this.context.text.tn("gallery.count", config.items.length))));
  }

  private toGrid(): void {
    const back = this.open;
    const leave = this.context.mode === "fullscreen" && back;
    this.open = false;
    this.viewer.hide();
    this.sheet.hidden = false;
    this.drawInfo();
    if (leave) this.request("inline");
    this.layout();
    // Coming back from a picture, focus returns to its tile; a new grid takes no focus.
    if (back) this.tiles[this.current]?.element.focus({ preventScroll: true });
  }

  // ----- One picture, in the comparison's view ------------------------------------

  private offersFull(): boolean {
    return this.context.info?.availableDisplayModes.includes("fullscreen") ?? false;
  }

  private request(mode: DisplayMode): void {
    this.context.host.requestDisplayMode(mode).then((given) => {
      this.context.mode = given;
      this.setMode(given);
    }).catch(() => undefined);
  }

  /** `focus`: opened by the user, so focus follows and the picture is announced. */
  private showOne(index: number, focus = true): void {
    const config = this.config;
    if (!config) return;
    const count = config.items.length;
    this.current = (index + count) % count;
    this.open = true;
    this.sheet.hidden = true;
    const many = count > 1;
    this.viewer.show({
      version: 1, kind: "compare", mode: "side", background: config.background,
      items: [{ ...config.items[this.current]!, number: this.current + 1 }],
      ...(config.title ? { title: config.title } : {}),
      ...(config.subtitle && !many ? { subtitle: config.subtitle } : {}),
      ...(many ? { subtitle: this.t("gallery.position", { n: this.current + 1, total: count }) } : {}),
    }, {
      ...(many ? { back: { label: this.t("gallery.back_to_gallery"), go: () => this.toGrid() }, step: (delta) => this.showOne(this.current + delta) } : {}),
      ...(this.offersFull() ? { full: () => this.request(this.context.mode === "fullscreen" ? "inline" : "fullscreen") } : {}),
    });
    this.viewer.setMode(this.context.mode);
    if (focus) {
      const name = this.name(config.items[this.current]!, this.current);
      this.viewer.focus(many ? `${name}, ${this.t("gallery.position", { n: this.current + 1, total: count })}` : name);
    }
  }

  // ----- Layout: rows of even height that fill the width, as photo sites do -------

  layout(): void {
    if (this.root.hidden || !this.config) return;
    if (this.open) {
      this.viewer.layout();
      return;
    }
    const style = getComputedStyle(this.grid);
    // The room inside the padding, less a pixel: rounding must never push a tile to the next line.
    const width = this.grid.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 1;
    if (width <= 0) return;
    const full = this.context.mode === "fullscreen";
    const infoHeight = this.info.offsetHeight || 62;
    const room = full ? window.innerHeight - infoHeight
      : Math.max(160, Math.min(INLINE_MAX_HEIGHT, this.context.maxHeight ? this.context.maxHeight - infoHeight - 2 : Infinity));
    this.grid.style.maxHeight = `${Math.floor(room)}px`;
    const target = width < 480 ? NARROW_ROW_HEIGHT : ROW_HEIGHT;
    let row: Tile[] = [];
    let sum = 0;
    // A full row gives the pixels lost to rounding to its last picture, so its edge meets the grid's.
    const place = (tiles: Tile[], height: number, fill: boolean) => {
      const widths = tiles.map((tile) => Math.max(24, Math.floor((tile.shape || 1) * height)));
      if (fill) {
        const spare = width - GAP * (tiles.length - 1) - widths.reduce((a, b) => a + b, 0);
        if (spare > 0) widths[widths.length - 1] = (widths[widths.length - 1] ?? 0) + spare;
      }
      tiles.forEach((tile, index) => {
        tile.element.style.width = `${widths[index]}px`;
        tile.element.style.height = `${Math.floor(height)}px`;
      });
    };
    for (const tile of this.tiles) {
      row.push(tile);
      sum += tile.shape || 1;
      const inner = width - GAP * (row.length - 1);
      if (sum * target >= inner) {
        // A row that would be shorter than half the aim (a panorama) takes it as it is.
        const height = Math.max(target / 2, inner / sum);
        place(row, height, height === inner / sum);
        row = [];
        sum = 0;
      }
    }
    if (row.length) place(row, Math.min(target, (width - GAP * (row.length - 1)) / sum), false);
  }

  key(event: KeyboardEvent): void {
    if (this.open) this.viewer.key(event);
  }
}
