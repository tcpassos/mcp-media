import { fileName, type CompareConfig, type CompareImage, type CompareMode } from "../core/config.js";
import type { DisplayMode } from "../host/host.js";
import { DetailsPanel, type DetailGroup } from "./details.js";
import { icon, type IconName } from "./icons.js";
import { showImage } from "./images.js";
import type { Context, View } from "./page.js";
import { INLINE_MAX_HEIGHT } from "./player.js";

/** How long the pointer may rest before the controls step aside. */
const IDLE_MS = 2500;
/** Past this many screen pixels for one pixel of the picture, pixels are shown hard. */
const HARD_PIXELS = 3;
const MOST_ZOOM = 16;
/** Two pictures open side by side when each keeps this much of the width the slider would give it. */
const SIDE_KEEPS = 0.85;
/** The gap between pictures side by side or in a grid. */
const GAP = 2;

const IMAGE_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif",
};

/** The MIME type to name a download with, from the file's extension. A signed URL may have none. */
export function imageMimeOf(name: string): string {
  const extension = name.split(".").pop()?.toLowerCase() ?? "";
  return IMAGE_TYPES[extension] ?? "image/png";
}

/** Where the picture sits in its cell, at the shared zoom and centre. */
interface Placed {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly top: number;
}

interface Item extends CompareImage {
  readonly index: number;
  /** Only the thumbnail came: the picture itself could not be read. */
  reduced: boolean;
  /** Why the picture itself did not come, when it did not. */
  reason?: string;
  /** null until the browser says; false when the picture did not load. */
  loaded: boolean | null;
  natural: number;
  /** Width over height: the config's, else the picture's once loaded; 0 while unknown. */
  shape: number;
  /** The one element of the picture, kept across redraws so nothing is fetched again. */
  img: HTMLImageElement;
}

interface Cell {
  readonly element: HTMLElement;
  readonly tags: readonly [HTMLElement, "left" | "right"][];
}

/** `h("div", { class: "x" }, child)`: an element, its attributes and its children, as text or nodes. */
function h(tag: string, attributes: Record<string, string | false | undefined> = {}, ...children: (Node | string | null)[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) if (value !== false && value !== undefined) element.setAttribute(name, value);
  for (const child of children) if (child !== null) element.append(child);
  return element;
}

/** What a page that holds the comparison adds to it: the gallery opens one or more of its pictures here. */
export interface CompareExtras {
  /** A way back, as the first control and on Escape. */
  readonly back?: { readonly label: string; readonly go: () => void };
  /** For one picture: the one before or after it, on the arrows. */
  readonly step?: (delta: -1 | 1) => void;
}

/**
 * One picture shown large, or two to four compared: a slider over two, side by side, swapping one for the
 * other, or a grid of three or four. One zoom and one centre for every picture, so the
 * same spot is seen in each. The page only shows: which picture the user keeps is said
 * in the chat, by the number on its label.
 *
 * Unlike the player, whose elements are in index.html, this view builds its own: the
 * cells change with the mode and the number of pictures.
 */
export class Compare implements View<CompareConfig> {
  private config: CompareConfig | undefined;
  private extras: CompareExtras = {};
  private items: Item[] = [];
  private aspect = 1;
  private mixed = false;
  private mode: CompareMode = "slider";
  /** The config gave no mode: the page still has to choose, once it knows the pictures' shape. */
  private choosing = false;
  /** The two pictures on the slider; none in the grid. */
  private pair: [number, number] | null = null;
  private fromGrid = false;
  /** The first picture chosen in the grid, waiting for the second. */
  private picked: number | null = null;
  /** One picture alone, from the keyboard. */
  private solo: number | null = null;
  private swapped = 0;
  private split = 0.5;
  private zoom = 1;
  private u = 0.5;
  private v = 0.5;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private toastTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly screen = h("div", { class: "cmp-screen" });
  private readonly cellsBox = h("div", { class: "cmp-cells" });
  private readonly controls = h("div", { class: "cmp-controls" });
  private readonly toast = h("div", { class: "cmp-toast cmp-glass", "aria-hidden": "true" });
  private readonly live = h("div", { class: "cmp-live", "aria-live": "polite" });
  private readonly info = h("div", { class: "cmp-info" });
  private cells: Cell[] = [];
  private hint: HTMLElement | null = null;
  private handle: HTMLElement | null = null;
  private layers: [HTMLElement, HTMLElement] | null = null;
  private scale: HTMLElement | null = null;
  private real: HTMLButtonElement | null = null;
  /** The texts of the pictures on screen, behind one button. */
  private readonly details: DetailsPanel;

  constructor(
    private readonly context: Context,
    readonly root: HTMLElement,
  ) {
    root.classList.add("cmp");
    this.screen.append(this.cellsBox, this.controls, this.toast);
    root.append(this.screen, this.live, this.info);
    this.details = new DetailsPanel(() => this.context.text, this.screen);
    this.wire();
  }

  private get t() {
    return this.context.text.t;
  }

  private get text() {
    return this.context.text;
  }

  render(config: CompareConfig): void {
    this.show(config, {});
  }

  /** Shows pictures with what a holding page adds. One picture is shown alone, with only the zoom. */
  show(config: CompareConfig, extras: CompareExtras): void {
    this.config = config;
    this.extras = extras;
    this.items = config.items.map((item, index) => this.item(item, index));
    this.measure();
    // The slider lays one picture over the other: pictures of different shapes go side by side.
    this.mode = this.mixed && config.mode === "slider" ? "side" : (config.mode ?? "slider");
    this.choosing = config.mode === undefined;
    this.choose();
    this.pair = this.items.length === 2 ? [0, 1] : null;
    this.fromGrid = false;
    this.picked = this.solo = null;
    if (this.single) this.solo = 0;
    this.swapped = 0;
    this.split = 0.5;
    this.zoom = 1;
    this.u = this.v = 0.5;
    this.screen.className = `cmp-screen bg-${config.background}`;
    this.root.hidden = false;
    this.draw();
  }

  hide(): void {
    this.details.dismiss();
    this.root.hidden = true;
  }

  private item(image: CompareImage, index: number): Item {
    const img = h("img", { alt: "", draggable: "false", decoding: "async" }) as HTMLImageElement;
    const item: Item = { ...image, index, reduced: false, loaded: null, natural: 0, shape: image.width && image.height ? image.width / image.height : 0, img };
    img.addEventListener("load", () => {
      if (this.items[index] !== item) return; // a later comparison took the page
      item.loaded = true;
      item.natural = img.naturalWidth;
      if (!item.shape && img.naturalHeight) {
        item.shape = img.naturalWidth / img.naturalHeight;
        const wasMixed = this.mixed;
        this.measure();
        if (this.mixed && !wasMixed && this.mode === "slider") this.mode = "side";
        const chose = this.choose();
        if (chose || this.mixed !== wasMixed) {
          this.draw();
          return;
        }
      }
      this.layout();
    });
    img.addEventListener("error", () => {
      if (this.items[index] !== item || item.loaded === false) return;
      item.loaded = false;
      this.draw();
    });
    void showImage(img, image, this.context.images, () => this.items[index] === item).then(({ came, reason }) => {
      if (this.items[index] !== item) return;
      if (reason !== undefined) item.reason = reason;
      if (came === "none" && item.loaded !== false) {
        item.loaded = false;
        this.draw();
      } else if (came === "reduced") {
        item.reduced = true;
        this.drawInfo();
      }
    });
    return item;
  }

  /** The shared box takes the widest shape known; pictures of other shapes fit inside it. */
  private measure(): void {
    const shapes = this.items.flatMap((item) => (item.shape ? [item.shape] : []));
    this.aspect = shapes.length ? Math.max(...shapes) : 1;
    this.mixed = shapes.length > 1 && Math.max(...shapes) / Math.min(...shapes) > 1.02;
  }

  /**
   * The mode two pictures open in when the config leaves it to the page: side by side
   * where both show whole at about the slider's size, as tall ones do in a wide chat.
   * Chosen once, so a chat that changes width does not switch it, and only when the room
   * is known: not before the handshake, in fullscreen or in a frame not shown yet. True
   * when it chose.
   */
  private choose(): boolean {
    if (!this.choosing || this.items.some((item) => !item.shape)) return false;
    const room = document.documentElement.clientWidth;
    if (!room || !this.context.info || this.context.mode === "fullscreen") return false;
    this.choosing = false;
    const most = this.tallest * this.aspect;
    const alone = Math.min(room, most);
    const beside = Math.min((room - GAP) / 2, most);
    this.mode = this.mixed || beside >= alone * SIDE_KEEPS ? "side" : "slider";
    return true;
  }

  /** The most the pictures' area may measure from top to bottom, inline. */
  private get tallest(): number {
    const most = this.context.maxHeight;
    return Math.max(160, Math.min(INLINE_MAX_HEIGHT, most ? most - this.infoHeight - 2 : Infinity));
  }

  private get infoHeight(): number {
    return this.info.offsetHeight || 62;
  }

  /** Moves focus onto the pictures and says what is shown, for whoever opened them from elsewhere. */
  focus(said: string): void {
    this.screen.tabIndex = -1;
    this.screen.setAttribute("role", "group");
    this.screen.setAttribute("aria-label", said);
    // Stepping with Previous or Next keeps focus on that button; otherwise it comes to the pictures.
    if (!this.controls.contains(document.activeElement)) this.screen.focus({ preventScroll: true });
    this.live.textContent = said;
  }

  relabel(): void {
    this.details.relabel();
    if (this.config) this.draw();
  }

  setMode(mode: DisplayMode): void {
    document.body.classList.toggle("full", mode === "fullscreen");
    if (this.config && this.offersFull()) {
      const focused = document.activeElement?.classList.contains("cmp-full") ?? false;
      this.drawControls(); // the button's icon follows the mode
      if (focused) this.controls.querySelector<HTMLElement>(".cmp-full")?.focus({ preventScroll: true });
    }
    this.layout();
  }

  // The whole window, where the chat program offers it.
  private offersFull(): boolean {
    return this.context.info?.availableDisplayModes.includes("fullscreen") ?? false;
  }

  /** The button for it, last among the controls. */
  private addFull(): void {
    if (!this.offersFull()) return;
    const leave = this.context.mode === "fullscreen";
    this.controls.append(this.button("cmp-icon cmp-glass cmp-full", leave ? "shrink" : "expand", "", () => this.toggleFull(), this.t(leave ? "common.leave_full_window" : "common.full_window")));
  }

  private toggleFull(): void {
    this.context.host.requestDisplayMode(this.context.mode === "fullscreen" ? "inline" : "fullscreen").then((given) => {
      this.context.mode = given;
      this.setMode(given);
    }).catch(() => undefined); // the host said no: stay as we are
  }

  // ----- Drawing -------------------------------------------------------------

  private draw(): void {
    this.drawCells();
    this.drawControls();
    this.drawInfo();
    this.layout();
  }

  /** One picture, shown alone with only the zoom. */
  private get single(): boolean {
    return this.items.length === 1;
  }

  /** Whether two pictures lie one over the other: the slider, or swapping. */
  private get stacked(): boolean {
    return this.solo === null && this.pair !== null && (this.mode === "slider" || this.mode === "blink");
  }

  private get inGrid(): boolean {
    return this.solo === null && this.pair === null;
  }

  /** The pictures on screen, by index. */
  private get shown(): number[] {
    if (this.solo !== null) return [this.solo];
    if (this.pair) return [...this.pair];
    return this.items.map((item) => item.index);
  }

  private number(item: Item): number {
    return item.number ?? item.index + 1;
  }

  private name(item: Item): string {
    return item.label ?? this.t("common.picture", { n: this.number(item) });
  }

  private drawCells(): void {
    const t = this.t;
    this.cellsBox.replaceChildren();
    this.cells = [];
    this.handle = null;
    this.layers = null;
    const picture = (item: Item): Node => {
      if (item.loaded === false) {
        return h("div", { class: "cmp-failed" }, h("p", {}, t("compare.image_failed")), h("p", {}, t("compare.image_failed_hint")));
      }
      item.img.alt = this.name(item);
      item.img.dataset["index"] = String(item.index);
      return item.img;
    };
    const tag = (item: Item): HTMLElement =>
      h("div", { class: "cmp-tag" },
        h("span", { class: "cmp-n" }, String(this.number(item))),
        item.label ? h("span", { class: "cmp-label" }, item.label) : null,
        item.meta ? h("span", { class: "cmp-meta" }, item.meta) : null);

    const columns = this.stacked || this.shown.length === 1 ? 1 : 2;
    this.cellsBox.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
    if (this.stacked && this.mode === "slider" && this.pair) {
      const [a, b] = [this.items[this.pair[0]]!, this.items[this.pair[1]]!];
      const cell = h("div", { class: "cmp-cell" });
      const under = h("div", { class: "cmp-layer" }, picture(a));
      const over = h("div", { class: "cmp-layer" }, picture(b));
      const [tagA, tagB] = [tag(a), tag(b)];
      this.handle = h("div", {
        class: "cmp-handle", role: "slider", tabindex: "0", "aria-label": t("compare.divider", { a: this.name(a), b: this.name(b) }),
        "aria-valuemin": "0", "aria-valuemax": "100",
      }, h("span", { class: "cmp-knob" }));
      this.handle.firstElementChild!.innerHTML = icon("divider");
      this.layers = [under, over];
      cell.append(under, over, tagA, tagB, this.handle);
      this.cells.push({ element: cell, tags: [[tagA, "left"], [tagB, "right"]] });
      this.cellsBox.append(cell);
      this.wireHandle(this.handle);
      return;
    }
    if (this.stacked && this.mode === "blink" && this.pair) {
      // Both pictures stay in place and only take turns: no blank frame between them.
      const cell = h("div", { class: "cmp-cell" });
      const tags: [HTMLElement, "left"][] = [];
      const layers = this.pair.map((index, turn) => {
        const item = this.items[index]!;
        const label = tag(item);
        const layer = h("div", { class: "cmp-layer" }, picture(item), label);
        layer.hidden = turn !== this.swapped;
        tags.push([label, "left"]);
        return layer;
      }) as [HTMLElement, HTMLElement];
      this.layers = layers;
      cell.append(...layers);
      this.cells.push({ element: cell, tags });
      this.cellsBox.append(cell);
      return;
    }
    for (const index of this.shown) {
      const item = this.items[index]!;
      const grid = this.inGrid;
      const cell = h("div", { class: `cmp-cell${grid ? " pickable" : ""}${grid && this.picked === index ? " picked" : ""}` });
      const label = tag(item);
      cell.append(picture(item), label);
      if (grid) {
        cell.dataset["index"] = String(index);
        cell.tabIndex = 0;
        cell.setAttribute("role", "button");
        cell.setAttribute("aria-pressed", String(this.picked === index));
        cell.setAttribute("aria-label", this.name(item));
      }
      this.cells.push({ element: cell, tags: [[label, "left"]] });
      this.cellsBox.append(cell);
    }
  }

  private button(className: string, iconName: IconName | null, text: string, onClick: () => void, title = text): HTMLButtonElement {
    const button = h("button", { class: className, type: "button", title, "aria-label": title }) as HTMLButtonElement;
    button.innerHTML = iconName ? icon(iconName) : "";
    button.append(h("span", { class: "cmp-text" }, text));
    button.addEventListener("click", onClick);
    return button;
  }

  /** Draws the controls again, keeping focus on the same control when it had it. */
  private drawControls(): void {
    const focused = this.controls.contains(document.activeElement) ? document.activeElement!.getAttribute("aria-label") : null;
    this.buildControls();
    if (focused) this.controls.querySelector<HTMLElement>(`[aria-label="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  }

  private buildControls(): void {
    const t = this.t;
    this.controls.replaceChildren();
    this.hint?.remove();
    this.hint = null;
    this.scale = this.real = null;
    const back = this.extras.back;
    if (back && (this.inGrid || (!this.fromGrid && (this.solo === null || this.single)))) {
      // Back always leads to a grid: its own icon, never mistaken for the previous picture.
      this.controls.append(this.button("cmp-chip cmp-glass", "grid", back.label, back.go));
    }
    const groups: DetailGroup[] = this.inGrid ? [] : this.shown.flatMap((index) => {
      const item = this.items[index]!;
      return item.details ? [{ label: String(this.number(item)), details: item.details }] : [];
    });
    this.details.set(groups);
    if (groups.length) this.controls.append(this.details.button);
    if (this.inGrid) {
      // The grid's one instruction stays on screen: it is how a pair is opened.
      this.hint = h("div", { class: "cmp-hint cmp-glass" }, this.picked === null ? t("compare.pick_two") : t("compare.pick_second"));
      this.screen.append(this.hint);
      this.controls.append(h("span", { class: "cmp-gap" }));
      this.addFull();
      return;
    }
    if (this.single) {
      const step = this.extras.step;
      if (step) {
        const steps = h("div", { class: "cmp-modes cmp-glass", role: "group" });
        steps.append(this.button("cmp-icon", "previous", "", () => step(-1), t("compare.previous_picture")), this.button("cmp-icon", "next", "", () => step(1), t("compare.next_picture")));
        this.controls.append(steps);
      }
    } else if (this.solo !== null) {
      this.controls.append(this.button("cmp-chip cmp-glass", "previous", t("compare.back"), () => this.setSolo(null)));
    } else {
      if (this.fromGrid) this.controls.append(this.button("cmp-chip cmp-glass", "grid", t("compare.back_to_grid"), () => this.toGrid()));
      const modes = h("div", { class: "cmp-modes cmp-glass", role: "group", "aria-label": t("compare.modes") });
      const choices: [CompareMode, IconName, string][] = [["slider", "slider", t("compare.slider")], ["side", "side", t("compare.side")], ["blink", "swap", t("compare.swap")]];
      for (const [mode, iconName, text] of choices) {
        if (mode === "slider" && this.mixed) continue;
        const button = this.button("", iconName, text, () => this.setView(mode));
        button.setAttribute("aria-pressed", String(this.mode === mode));
        modes.append(button);
      }
      this.controls.append(modes);
    }
    this.controls.append(h("span", { class: "cmp-gap" }));
    const zoom = h("div", { class: "cmp-zoom cmp-glass" });
    zoom.append(this.button("cmp-icon", "minus", "", () => this.zoomBy(1 / 1.5), t("compare.zoom_out")));
    this.scale = h("span", { class: "cmp-scale", title: t("compare.scale") });
    zoom.append(this.scale);
    zoom.append(this.button("cmp-icon", "plus", "", () => this.zoomBy(1.5), t("compare.zoom_in")));
    // One button: 100% goes to the real size, Fit comes back.
    this.real = this.button("cmp-real", null, this.text.percent(1), () => (this.zoom > 1.001 ? this.setZoom(1, 0.5, 0.5) : this.zoomToReal()), t("compare.real_size"));
    zoom.append(this.real);
    this.controls.append(zoom);
    this.addFull();
  }

  private drawInfo(): void {
    const { t, config } = this;
    if (!config) return;
    this.info.replaceChildren();
    const names = h("div", { class: "cmp-names" }, h("strong", { class: "cmp-title" }, config.title ?? t("common.compare")));
    if (config.subtitle) names.append(h("span", { class: "cmp-subtitle" }, config.subtitle));
    const reduced = this.shown.flatMap((index) => (this.items[index]?.reduced ? [this.items[index]!] : []));
    const note = h("span", { class: "cmp-note", role: "status" }, reduced.length ? this.t("compare.reduced") : "");
    // Why, on hover.
    const reason = reduced.find((item) => item.reason)?.reason;
    if (reason) note.title = reason;
    this.info.append(names, note);
    // Pictures that came as bytes have no address to download or open: the file is on the user's computer.
    const usable = this.items.filter((item): item is Item & { src: string } => item.loaded !== false && item.src !== undefined);
    const shown = this.shown.map((index) => this.items[index]!).filter((item) => !item.src);
    if (shown.length === 1) this.info.append(h("span", { class: "cmp-file", title: fileName(shown[0]!, "image") }, fileName(shown[0]!, "image")));
    const menuButton = (className: string, iconName: IconName, text: string, act: (item: Item & { src: string }) => void): HTMLElement => {
      const wrap = h("div", { class: "cmp-act" });
      const button = this.button(className, iconName, text, () => {
        if (usable.length === 1) {
          act(usable[0]!);
          return;
        }
        const open = wrap.querySelector(".cmp-menu");
        this.closeMenus();
        if (open) return;
        const menu = h("div", { class: "cmp-menu", role: "menu" });
        for (const item of usable) {
          const entry = h("button", { type: "button", role: "menuitem" }, h("span", { class: "cmp-n" }, String(this.number(item))), this.name(item));
          entry.addEventListener("click", () => {
            this.closeMenus();
            act(item);
          });
          menu.append(entry);
        }
        wrap.append(menu);
        (menu.firstElementChild as HTMLElement | null)?.focus();
      });
      if (usable.length > 1) {
        button.setAttribute("aria-haspopup", "menu");
        button.insertAdjacentHTML("beforeend", icon("caret").replace("<svg ", '<svg class="cmp-caret" '));
      }
      wrap.append(button);
      return wrap;
    };
    if (!usable.length) return;
    if (this.context.info?.downloadFile) {
      this.info.append(menuButton("ghost", "download", t("common.download"), (item) => {
        const name = fileName(item, "image");
        this.context.host.downloadFile(item.download ?? item.src, name, imageMimeOf(name)).catch(() => this.note(t("compare.image_download_failed")));
      }));
    }
    this.info.append(menuButton("solid", "open", t("common.open_new_tab"), (item) => this.openLink(item.src)));
  }

  private openLink(url: string): void {
    if (this.context.info?.openLinks) {
      this.context.host.openLink(url).catch(() => this.note(this.t("common.link_failed")));
      return;
    }
    // No host to ask: the browser opens it where the frame allows new tabs, and says null where it does not.
    const opened = window.open(url, "_blank");
    if (opened) opened.opener = null;
    else this.note(this.t("common.link_failed"));
  }

  /** A line beside the title, for five seconds, or until the next one when `ms` is 0. */
  private note(text: string, ms = 5000): void {
    const note = this.info.querySelector(".cmp-note");
    if (!note) return;
    note.textContent = text;
    if (ms) setTimeout(() => {
      if (note.textContent === text) note.textContent = "";
    }, ms);
  }

  private closeMenus(): void {
    for (const menu of this.root.querySelectorAll(".cmp-menu")) menu.remove();
  }

  // ----- Geometry: one zoom and one centre (u, v from 0 to 1 of the picture) for every cell -----

  layout(): void {
    if (this.root.hidden || !this.config) return;
    if (this.choose()) {
      this.draw(); // which lays out what was chosen
      return;
    }
    const count = this.shown.length;
    const columns = this.stacked || count === 1 ? 1 : 2;
    const rows = count > 2 ? 2 : 1;
    const room = document.documentElement.clientWidth;
    const full = this.context.mode === "fullscreen";
    const tallest = full ? window.innerHeight - this.infoHeight - 2 : this.tallest;
    // Past the most it may be, the pictures stand in the middle, with the screen on both
    // sides as in the player: the controls, the texts and the zoom keep the whole width.
    let height = ((room - (columns - 1) * GAP) / columns / this.aspect) * rows + (rows - 1) * GAP;
    // In fullscreen the bar under the pictures stays at the foot of the window.
    if (full || height > tallest) height = tallest;
    this.screen.style.height = `${Math.max(Math.min(160, tallest), Math.floor(height))}px`;
    // A grid has no zoom to use the room beside it: tall pictures stay next to each other.
    const grid = count > 2 ? Math.round(((height - GAP) / 2) * this.aspect * 2 + GAP) : room;
    this.cellsBox.style.marginInline = `${Math.max(0, Math.floor((room - grid) / 2))}px`;
    this.root.classList.toggle("narrow", room < 560);
    // More buttons than room (a way back, steps): the short form of the controls.
    if (this.controls.scrollWidth > this.controls.clientWidth + 1) this.root.classList.add("narrow");
    this.root.classList.toggle("tiny", room < 400);
    this.clampCentre();
    const ratio = window.devicePixelRatio || 1;
    for (const { element, tags } of this.cells) {
      const box = this.place(element);
      const boxes = new Map<Element, Placed>();
      for (const img of element.querySelectorAll("img")) {
        const item = this.items[Number(img.dataset["index"])];
        const own = this.within(box, item?.shape || this.aspect);
        boxes.set(img, own);
        img.style.width = `${own.width}px`;
        img.style.height = `${own.height}px`;
        img.style.transform = `translate(${own.left}px, ${own.top}px)`;
        // Smoothing hides what an upscale did: close up, pixels are shown as they are.
        img.classList.toggle("hard", img.naturalWidth > 0 && (own.width * ratio) / img.naturalWidth > HARD_PIXELS);
      }
      // Labels sit on the picture, not on the dark bars beside it.
      const cellWidth = element.clientWidth;
      const edges = (own: Placed) => [Math.max(0, own.left), Math.min(cellWidth, own.left + own.width), Math.max(0, own.top)] as const;
      const first = element.querySelector("img");
      const [x0, x1] = edges((first && boxes.get(first)) || box);
      for (const [label, side] of tags) {
        // A label goes on its own picture: the one beside it in its layer, else the cell's.
        const near = label.parentElement?.querySelector(":scope > img");
        const [x0, x1, y0] = edges((near && boxes.get(near)) || (first && boxes.get(first)) || box);
        label.style.top = `${y0 + 12}px`;
        label.style.left = side === "left" ? `${x0 + 12}px` : "";
        label.style.right = side === "right" ? `${cellWidth - x1 + 12}px` : "";
        label.style.maxWidth = `${Math.max(60, (x1 - x0) / (this.handle ? 2 : 1) - 24)}px`;
      }
      if (this.handle && this.layers) {
        const at = x0 + this.split * (x1 - x0);
        this.layers[0].style.clipPath = `inset(0 ${cellWidth - at}px 0 0)`;
        this.layers[1].style.clipPath = `inset(0 0 0 ${at}px)`;
        this.handle.style.left = `${at}px`;
        this.handle.setAttribute("aria-valuenow", String(Math.round(this.split * 100)));
      }
    }
    const zoomed = this.zoom > 1.001;
    this.screen.classList.toggle("zoomed", zoomed);
    if (this.scale && this.real) {
      const real = this.realZoom();
      this.scale.textContent = real ? this.text.percent(this.zoom / real) : "";
      const text = this.real.querySelector(".cmp-text");
      if (text) text.textContent = zoomed ? this.t("compare.fit") : this.text.percent(1);
      this.real.title = zoomed ? this.t("compare.fit_title") : this.t("compare.real_size");
      this.real.setAttribute("aria-label", this.real.title);
      // At fit a picture already shown at its real size or larger needs no 100%.
      this.real.hidden = !zoomed && !(real > 1.01);
    }
  }

  /** The size of the picture fitted to a cell, before the zoom. */
  private fit(cell: HTMLElement): { width: number; height: number } {
    const width = Math.min(cell.clientWidth, cell.clientHeight * this.aspect);
    return { width, height: width / this.aspect };
  }

  /** A picture of the given shape fitted inside the shared box, centred. */
  private within(box: Placed, shape: number): Placed {
    if (Math.abs(shape - this.aspect) < 0.001) return box;
    const width = Math.min(box.width, box.height * shape);
    const height = width / shape;
    return { width, height, left: box.left + (box.width - width) / 2, top: box.top + (box.height - height) / 2 };
  }

  private place(cell: HTMLElement): Placed {
    const fit = this.fit(cell);
    const width = fit.width * this.zoom;
    const height = fit.height * this.zoom;
    return { width, height, left: cell.clientWidth / 2 - this.u * width, top: cell.clientHeight / 2 - this.v * height };
  }

  /** The centre keeps the picture over its cell: no empty band at an edge once zoomed in. */
  private clampCentre(): void {
    const cell = this.cells[0]?.element;
    if (!cell) return;
    const { width, height } = this.place(cell);
    const clamp = (value: number, size: number, room: number) =>
      size <= room ? 0.5 : Math.min(1 - room / (2 * size), Math.max(room / (2 * size), value));
    this.u = clamp(this.u, width, cell.clientWidth);
    this.v = clamp(this.v, height, cell.clientHeight);
  }

  /** The zoom at which the largest picture shows one of its pixels on one of the screen's. */
  private realZoom(): number {
    const cell = this.cells[0]?.element;
    if (!cell) return 0;
    const fit = this.fit(cell);
    const box = { ...fit, left: 0, top: 0 };
    const zooms = this.items.map((item) => (item.natural || item.width || 0) / (window.devicePixelRatio || 1) / this.within(box, item.shape || this.aspect).width);
    return Math.max(0, ...zooms.filter((zoom) => Number.isFinite(zoom)));
  }

  private setZoom(zoom: number, u: number, v: number): void {
    this.zoom = Math.min(MOST_ZOOM, Math.max(1, zoom));
    this.u = u;
    this.v = v;
    this.layout();
  }

  private zoomToReal(): void {
    const real = this.realZoom();
    if (real > 1) this.setZoom(real, this.u, this.v);
  }

  /** Zooms by a factor, keeping the spot under (x, y) of a cell where it is. */
  private zoomAt(cell: HTMLElement, x: number, y: number, factor: number): void {
    const before = this.place(cell);
    const pu = (x - before.left) / before.width;
    const pv = (y - before.top) / before.height;
    this.zoom = Math.min(MOST_ZOOM, Math.max(1, this.zoom * factor));
    this.choosing = false; // the user is at work on this view
    const after = this.place(cell);
    this.u = (cell.clientWidth / 2 - (x - pu * after.width)) / after.width;
    this.v = (cell.clientHeight / 2 - (y - pv * after.height)) / after.height;
    this.layout();
  }

  private zoomBy(factor: number): void {
    const cell = this.cells[0]?.element;
    if (cell) this.zoomAt(cell, cell.clientWidth / 2, cell.clientHeight / 2, factor);
  }

  /** Whether a press is on the slider's pictures, not on the screen beside them. */
  private onPicture(clientX: number): boolean {
    const cell = this.cells[0]?.element;
    if (!cell || !this.handle) return false;
    const box = this.place(cell);
    const x = clientX - cell.getBoundingClientRect().left;
    return x >= box.left && x <= box.left + box.width;
  }

  private splitAt(clientX: number): void {
    const cell = this.cells[0]?.element;
    if (!cell) return;
    const box = this.place(cell);
    const x0 = Math.max(0, box.left);
    const x1 = Math.min(cell.clientWidth, box.left + box.width);
    this.split = Math.min(1, Math.max(0, (clientX - cell.getBoundingClientRect().left - x0) / Math.max(1, x1 - x0)));
    this.choosing = false; // the user is at work on this view
    this.layout();
  }

  // ----- Changes of view ------------------------------------------------------

  private setView(mode: CompareMode): void {
    this.mode = mode;
    this.choosing = false;
    this.swapped = 0;
    this.draw();
    if (mode === "blink") this.say(this.t("compare.swap_hint"));
  }

  private setSolo(index: number | null): void {
    this.solo = index;
    this.draw();
    this.live.textContent = index === null ? "" : this.name(this.items[index]!);
  }

  private toGrid(): void {
    this.pair = null;
    this.fromGrid = false;
    this.picked = null;
    this.mode = "grid";
    this.draw();
  }

  private pick(index: number): void {
    if (this.picked === null) this.picked = index;
    else if (this.picked === index) this.picked = null;
    else {
      this.pair = [this.picked, index];
      this.picked = null;
      this.fromGrid = true;
      this.mode = this.mixed ? "side" : "slider";
    }
    this.draw();
  }

  private swap(): void {
    this.swapped = this.swapped ? 0 : 1;
    if (this.layers && this.mode === "blink") this.layers.forEach((layer, turn) => (layer.hidden = turn !== this.swapped));
    else this.drawCells();
    this.layout();
    if (this.pair) this.live.textContent = this.name(this.items[this.pair[this.swapped]!]!);
  }

  private say(text: string): void {
    this.toast.textContent = text;
    this.toast.classList.add("on");
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.classList.remove("on"), 1400);
  }

  // ----- Input ---------------------------------------------------------------

  /** The controls step aside when the pointer rests, unless the focus or a menu is on them. */
  private wake(): void {
    this.screen.classList.remove("idle");
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      // A button clicked keeps the focus: only one reached by the keyboard holds the controls on screen.
      if (!this.controls.querySelector(":focus-visible") && !this.root.querySelector(".cmp-menu")) this.screen.classList.add("idle");
    }, IDLE_MS);
  }

  private wireHandle(handle: HTMLElement): void {
    handle.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      handle.setPointerCapture(event.pointerId);
      const move = (moved: PointerEvent) => this.splitAt(moved.clientX);
      const up = () => {
        handle.removeEventListener("pointermove", move);
        handle.removeEventListener("pointerup", up);
        handle.removeEventListener("pointercancel", up);
      };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", up);
      handle.addEventListener("pointercancel", up);
    });
  }

  private wire(): void {
    const screen = this.screen;
    screen.addEventListener("pointermove", () => this.wake());
    screen.addEventListener("focusin", () => this.wake());
    screen.addEventListener("pointerleave", (event) => {
      if (event.pointerType === "mouse") this.wake();
    });
    document.addEventListener("click", (event) => {
      if (!(event.target as Element | null)?.closest(".cmp-act")) this.closeMenus();
    });
    // The wheel alone scrolls the chat around the page; with Ctrl or ⌘ (a trackpad's pinch comes so) it zooms.
    screen.addEventListener("wheel", (event) => {
      if (!(event.ctrlKey || event.metaKey)) {
        this.say(this.t("compare.wheel_hint"));
        return;
      }
      event.preventDefault();
      const cell = (event.target as Element).closest<HTMLElement>(".cmp-cell") ?? this.cells[0]?.element;
      if (!cell) return;
      const box = cell.getBoundingClientRect();
      this.zoomAt(cell, event.clientX - box.left, event.clientY - box.top, Math.exp(-event.deltaY * 0.0022));
    }, { passive: false });
    screen.addEventListener("dblclick", (event) => {
      if ((event.target as Element).closest("button, .cmp-handle") || this.inGrid) return;
      const cell = (event.target as Element).closest<HTMLElement>(".cmp-cell");
      if (!cell) return;
      const box = cell.getBoundingClientRect();
      if (this.zoom > 1.01) this.setZoom(1, 0.5, 0.5);
      else this.zoomAt(cell, event.clientX - box.left, event.clientY - box.top, 2);
    });

    // Dragging: the slider at fit (with a mouse), the pictures once zoomed in, two fingers to zoom.
    const pointers = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number; u: number; v: number; cell: HTMLElement | null; split: boolean } | null = null;
    let moved = false;
    let pinch: { distance: number; cell: HTMLElement } | null = null;
    screen.addEventListener("pointerdown", (event) => {
      if ((event.target as Element).closest("button, .cmp-handle, .cmp-controls")) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      moved = false;
      const cell = (event.target as Element).closest<HTMLElement>(".cmp-cell");
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        pinch = { distance: Math.hypot(a.x - b.x, a.y - b.y), cell: cell ?? this.cells[0]!.element };
        screen.setPointerCapture(event.pointerId);
        return;
      }
      start = { x: event.clientX, y: event.clientY, u: this.u, v: this.v, cell, split: this.zoom <= 1.001 && this.onPicture(event.clientX) && event.pointerType === "mouse" };
      // Held even at fit, so a release outside the frame still ends the press.
      screen.setPointerCapture(event.pointerId);
      if (this.zoom > 1.001 || start.split) screen.classList.add("dragging");
    });
    screen.addEventListener("pointermove", (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        const box = pinch.cell.getBoundingClientRect();
        this.zoomAt(pinch.cell, (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top, distance / pinch.distance);
        pinch.distance = distance;
        moved = true;
        return;
      }
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      if (start.split) {
        this.splitAt(event.clientX);
        return;
      }
      if (this.zoom > 1.001 && start.cell) {
        const fit = this.fit(start.cell);
        this.u = start.u - dx / (fit.width * this.zoom);
        this.v = start.v - dy / (fit.height * this.zoom);
        this.layout();
      }
    });
    const end = (event: PointerEvent) => {
      pointers.delete(event.pointerId);
      screen.classList.remove("dragging");
      if (pinch && pointers.size === 1) {
        // One finger stays: it pans on from where the pinch left the pictures.
        const [rest] = [...pointers.values()] as [{ x: number; y: number }];
        start = { x: rest.x, y: rest.y, u: this.u, v: this.v, cell: pinch.cell, split: false };
        moved = true;
      }
      if (pointers.size < 2) pinch = null;
      if (start && !moved && event.type === "pointerup") {
        // The press is held by the screen, so the cell is the one it began on.
        const index = start.cell?.dataset["index"];
        if (index !== undefined) this.pick(Number(index));
        else if (this.mode === "blink" && this.stacked) this.swap();
        else if (start.split) this.splitAt(event.clientX);
      }
      if (!pointers.size) start = null;
    };
    screen.addEventListener("pointerup", end);
    screen.addEventListener("pointercancel", end);
  }

  key(event: KeyboardEvent): void {
    if (!this.config || event.ctrlKey || event.metaKey || event.altKey) return;
    if (this.details.owns(event.target)) return; // the panel's own keys
    if (event.key === "Escape" && this.details.isOpen) {
      event.preventDefault();
      this.details.setOpen(false);
      return;
    }
    const target = event.target as HTMLElement | null;
    const onButton = target?.tagName === "BUTTON" || target?.tagName === "A";
    const key = event.key;
    if (key === " " && onButton) return; // the button's own click
    this.wake();
    const cell = (target instanceof Element ? target.closest<HTMLElement>(".cmp-cell[data-index]") : null);
    if ((key === "Enter" || key === " ") && cell && this.root.contains(cell)) {
      event.preventDefault();
      const index = Number(cell.dataset["index"]);
      this.pick(index);
      this.cellsBox.querySelector<HTMLElement>(`.cmp-cell[data-index="${index}"]`)?.focus();
      return;
    }
    if (/^[1-4]$/.test(key) && Number(key) <= this.items.length && !this.single) {
      event.preventDefault();
      const index = Number(key) - 1;
      this.setSolo(this.solo === index ? null : index);
    } else if (key === "Escape") {
      if (this.root.querySelector(".cmp-menu")) this.closeMenus();
      else if (this.solo !== null && !this.single) this.setSolo(null);
      else if (this.fromGrid) this.toGrid();
      else if (this.picked !== null) this.pick(this.picked);
      else if (this.extras.back) this.extras.back.go();
      else if (this.context.mode === "fullscreen" && this.offersFull()) this.toggleFull();
    } else if (key === " " && this.pair && this.solo === null) {
      event.preventDefault();
      if (this.mode !== "blink") this.setView("blink");
      else this.swap();
    } else if (key === "+" || key === "=") {
      event.preventDefault();
      this.zoomBy(1.5);
    } else if (key === "-") {
      event.preventDefault();
      this.zoomBy(1 / 1.5);
    } else if (key === "0") {
      event.preventDefault();
      this.setZoom(1, 0.5, 0.5);
    } else if ((key === "ArrowLeft" || key === "ArrowRight") && this.handle) {
      event.preventDefault();
      this.split = Math.min(1, Math.max(0, this.split + (key === "ArrowLeft" ? -0.05 : 0.05)));
      this.layout();
    } else if ((key === "ArrowLeft" || key === "ArrowRight") && this.single && this.extras.step) {
      event.preventDefault();
      this.extras.step(key === "ArrowLeft" ? -1 : 1);
    }
  }
}
