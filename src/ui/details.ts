import { wordsIn, type Detail, type DetailField } from "../core/config.js";
import type { Text } from "../core/i18n.js";
import { icon } from "./icons.js";

/** The texts of one picture or video, and what tells them from another's ("2"): what a panel shows. */
export interface DetailGroup {
  /** Put before each tab's name when the panel shows the texts of more than one picture. */
  readonly label?: string;
  readonly details: readonly Detail[];
}

interface Tab {
  /** The picture's mark ("2"), when the panel shows the texts of more than one. */
  readonly label?: string;
  readonly detail: Detail;
}

function h(tag: string, attributes: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElement {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

/** Tells the panels of one page apart, for the ids that tie a tab to what it shows. */
let panels = 0;

const MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
const COPIED_MS = 1600;
/** Longer than the slide out: a panel still shown after it was closed is hidden then. */
const CLOSE_MS = 400;

/**
 * The texts that go with what is on screen, behind one quiet button: a glass panel that
 * slides down over the top of the screen, with a tab for each text, a button that copies
 * it and one that closes it. The panel is read-only, and knows nothing of what the texts
 * are: their names come from the server.
 */
export class DetailsPanel {
  /** The button that opens the panel: the view puts it among its controls. */
  readonly button: HTMLButtonElement;
  private readonly panel: HTMLElement;
  private readonly tabsBox: HTMLElement;
  private readonly note: HTMLElement;
  /** What the note means, read out with it (its `title` only shows on hover). */
  private readonly noteSaid: HTMLElement;
  private readonly id = `mcp-media-det${++panels}`;
  private readonly body: HTMLPreElement;
  /** Where a detail made of named values shows them, in place of `body`. */
  private readonly list: HTMLElement;
  private readonly cut: HTMLElement;
  private readonly said: HTMLElement;
  private readonly live: HTMLElement;
  private readonly copy: HTMLButtonElement;
  private readonly close: HTMLButtonElement;
  private tabs: Tab[] = [];
  private current = 0;
  /** What the panel shows, to keep it open and on its tab when the same texts are set again. */
  private shownKey = "";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closing: ReturnType<typeof setTimeout> | undefined;
  /** Closes the panel on a press outside it; removed by `destroy`. */
  private readonly outside: (event: PointerEvent) => void;
  private resized: ResizeObserver | undefined;

  /**
   * `screen` is what the panel covers and what a press that only closes it spares (the
   * picture that would swap, the video that would play). `surface`, when given, is what
   * the panel covers in its place, a larger area around the screen.
   */
  constructor(
    private readonly text: () => Text,
    private readonly screen: HTMLElement,
    surface: HTMLElement = screen,
  ) {
    this.button = h("button", { type: "button", class: "det-open", "aria-expanded": "false" }) as HTMLButtonElement;
    this.button.hidden = true;
    this.tabsBox = h("div", { class: "det-tabs", role: "tablist" });
    this.note = h("span", { class: "det-note" });
    this.noteSaid = h("span", { class: "det-live", id: `${this.id}-note`, "aria-hidden": "true" });
    this.said = h("span", { class: "det-said", "aria-hidden": "true" });
    this.copy = h("button", { type: "button", class: "det-icon det-copy" }) as HTMLButtonElement;
    this.close = h("button", { type: "button", class: "det-icon" }) as HTMLButtonElement;
    this.body = h("pre", { class: "det-text", tabindex: "0" }) as HTMLPreElement;
    this.list = h("dl", { class: "det-list det-fields", tabindex: "0" });
    this.list.hidden = true;
    this.cut = h("p", { class: "det-cut" });
    this.live = h("span", { class: "det-live", "aria-live": "polite" });
    this.panel = h("div", { class: "det-panel", role: "region" },
      h("div", { class: "det-head" }, this.tabsBox, this.note, h("span", { class: "det-gap" }), this.said, this.copy, this.close),
      // The tab panel holds the text or the list, which keep their own roles.
      h("div", { class: "det-body", role: "tabpanel", id: `${this.id}-panel` }, this.body, this.list, this.cut),
      this.noteSaid,
      this.live);
    this.panel.hidden = true;
    surface.append(this.panel);

    this.button.addEventListener("click", () => this.setOpen(!this.isOpen));
    // Focus that leaves the panel for the page (Tab past it, a field under it) closes it,
    // so nothing hidden under the panel holds the focus. One that covers nothing stays.
    this.panel.addEventListener("focusout", (event) => {
      const to = event.relatedTarget;
      if (this.isOpen && !this.inFlow && to instanceof Node && !this.panel.contains(to) && !this.button.contains(to)) this.setOpen(false, false);
    });
    this.close.addEventListener("click", () => this.setOpen(false));
    this.copy.addEventListener("click", () => void this.copyText());
    this.body.addEventListener("scroll", () => this.fade());
    this.list.addEventListener("scroll", () => this.fade());
    this.tabsBox.addEventListener("scroll", () => this.edges(), { passive: true });
    if (typeof ResizeObserver !== "undefined") {
      this.resized = new ResizeObserver(() => this.edges());
      this.resized.observe(this.tabsBox);
    }
    // The screen under the panel pans, zooms and plays on its own pointer events: the panel's stay in it.
    for (const type of ["pointerdown", "click", "dblclick", "wheel", "touchstart"]) {
      this.panel.addEventListener(type, (event) => event.stopPropagation(), { passive: true });
    }
    this.panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        this.setOpen(false);
      } else if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key) && (event.target as Element).closest(".det-tabs") && this.tabs.length > 1) {
        event.preventDefault();
        const count = this.tabs.length;
        const next = event.key === "Home" ? 0 : event.key === "End" ? count - 1
          : (this.current + (event.key === "ArrowRight" ? 1 : count - 1)) % count;
        this.showTab(next);
        (this.tabsBox.children[this.current] as HTMLElement | undefined)?.focus();
      }
    });
    // Opening shows the panel and lets the next frame slide it in; closing waits for the slide.
    this.panel.addEventListener("transitionend", (event) => {
      if (event.target === this.panel && !this.isOpen) this.panel.hidden = true;
    });
    // A press outside closes the panel. On the screen under it, that press does only
    // that: it does not also swap the pictures, move the split or play the video.
    this.outside = (event) => {
      const target = event.target as Node;
      if (!this.isOpen || this.inFlow || this.panel.contains(target) || this.button.contains(target)) return;
      this.setOpen(false, false);
      // A control (play, the slider, a mode, a field) still does its job: only the picture or the video is spared.
      if (this.screen.contains(target) && !(target instanceof Element && target.closest("button, input, select, textarea, label, a, [role=slider], [contenteditable]"))) {
        event.stopPropagation();
        this.swallowClick();
      }
    };
    document.addEventListener("pointerdown", this.outside, true);
    this.relabel();
  }

  get isOpen(): boolean {
    return this.panel.classList.contains("on");
  }

  /** Whether the view gives the panel a place of its own, where it covers nothing: it then stays until it is closed. */
  private get inFlow(): boolean {
    return getComputedStyle(this.panel).position === "relative";
  }

  /** Whether a key or a click belongs to the panel, so the view leaves it alone. */
  owns(target: EventTarget | null): boolean {
    return target instanceof Node && this.panel.contains(target);
  }

  /** The texts of what is on screen. None: no button. */
  set(groups: readonly DetailGroup[]): void {
    const many = groups.filter((group) => group.details.length).length > 1;
    const tabs: Tab[] = [];
    for (const group of groups) {
      for (const detail of group.details) tabs.push(many && group.label ? { label: group.label, detail } : { detail });
    }
    const key = JSON.stringify(tabs.map((tab) => [tab.label, tab.detail.title, tab.detail.text.length, tab.detail.text.slice(0, 64), tab.detail.fields]));
    const same = key === this.shownKey;
    this.shownKey = key;
    this.tabs = tabs;
    this.button.hidden = !tabs.length;
    if (!tabs.length) {
      this.setOpen(false, false);
      return;
    }
    // The same texts again (the view redraws its controls often): the tabs stay, and the one in focus keeps it.
    if (same && this.tabsBox.children.length === tabs.length) return;
    this.drawTabs();
    this.showTab(0);
    this.relabel();
  }

  /** A tab's name in the page's language: the text's own title, or "Details". */
  private nameOf(tab: Tab): string {
    const text = this.text();
    const name = wordsIn(tab.detail.title, text.tag) ?? text.t("details.label");
    return tab.label ? `${tab.label}: ${name}` : name;
  }

  relabel(): void {
    const t = this.text().t;
    const tag = this.text().tag;
    const names = [...new Set(this.tabs.map((tab) => wordsIn(tab.detail.title, tag) ?? t("details.label")))];
    const name = names.length ? names.join(", ") : t("details.label");
    this.button.innerHTML = icon("text");
    // Up to two names fit on the button; more would cover the picture, and are said in its label.
    this.button.append(h("span", { class: "det-label" }, names.length > 2 ? t("details.label") : name));
    this.button.title = t("details.open", { name });
    this.button.setAttribute("aria-label", t("details.open", { name }));
    this.panel.setAttribute("aria-label", name);
    const plain = h("span", { class: "det-a" });
    plain.innerHTML = icon("clipboard");
    const done = h("span", { class: "det-b" });
    done.innerHTML = icon("check");
    this.copy.replaceChildren(plain, done);
    this.copy.title = t("details.copy");
    this.close.innerHTML = icon("close");
    this.close.title = t("details.close");
    this.close.setAttribute("aria-label", t("details.close"));
    [...this.tabsBox.children].forEach((button, at) => {
      const tab = this.tabs[at];
      if (tab) button.textContent = this.nameOf(tab);
    });
    if (this.tabs.length) this.showTab(this.current, false);
  }

  /** Takes the panel and its button out of the page, for good. */
  destroy(): void {
    this.dismiss();
    document.removeEventListener("pointerdown", this.outside, true);
    this.resized?.disconnect();
    clearTimeout(this.timer);
    this.panel.remove();
    this.button.remove();
  }

  /** Closes the panel at once, with no slide: its view is being hidden. */
  dismiss(): void {
    this.setOpen(false, false);
    clearTimeout(this.closing);
    this.panel.hidden = true;
  }

  setOpen(open: boolean, focus = true): void {
    if (open === this.isOpen) return;
    this.button.setAttribute("aria-expanded", String(open));
    clearTimeout(this.closing);
    if (open) {
      this.panel.hidden = false;
      void this.panel.offsetWidth; // start the slide from where it is hidden
      this.panel.classList.add("on");
      this.button.classList.add("det-hiding");
      requestAnimationFrame(() => {
        this.fade();
        this.edges();
      });
      if (focus) {
        const tab = this.tabs.length > 1 ? (this.tabsBox.children[this.current] as HTMLElement | undefined) : this.copy;
        tab?.focus({ preventScroll: true });
      }
    } else {
      this.panel.classList.remove("on");
      this.button.classList.remove("det-hiding");
      // No slide to wait for when motion is reduced, the panel has a place of its own or the panel is no longer drawn (its view
      // was hidden in the same moment); and none comes if the slide is cut short.
      if (matchMedia("(prefers-reduced-motion: reduce)").matches || this.inFlow || !this.panel.getClientRects().length) this.panel.hidden = true;
      else this.closing = setTimeout(() => { if (!this.isOpen) this.panel.hidden = true; }, CLOSE_MS);
      if (focus) this.button.focus({ preventScroll: true });
    }
  }

  private drawTabs(): void {
    const single = this.tabs.length === 1;
    this.tabsBox.classList.toggle("single", single);
    this.tabsBox.replaceChildren(...this.tabs.map((tab, index) => {
      const button = h("button", { type: "button", role: "tab", class: "det-tab", id: `${this.id}-tab${index}` }, this.nameOf(tab)) as HTMLButtonElement;
      if (single) button.tabIndex = -1;
      button.addEventListener("click", () => this.showTab(index));
      return button;
    }));
  }

  private showTab(index: number, animate = true): void {
    const tab = this.tabs[index];
    if (!tab) return;
    const fields = tab.detail.fields;
    const changed = index !== this.current || this.body.textContent !== tab.detail.text
      || (fields !== undefined && this.list.dataset["key"] !== JSON.stringify(fields));
    this.current = index;
    [...this.tabsBox.children].forEach((button, at) => {
      button.setAttribute("aria-selected", String(at === index));
      button.setAttribute("aria-controls", `${this.id}-panel`);
      if (this.tabs.length > 1) (button as HTMLElement).tabIndex = at === index ? 0 : -1;
    });
    const text = this.text();
    this.body.textContent = tab.detail.text;
    this.body.hidden = fields !== undefined;
    this.list.hidden = fields === undefined;
    if (fields) {
      this.list.dataset["key"] = JSON.stringify(fields);
      this.list.replaceChildren(...fields.map((field) => this.row(field, text.tag)));
    }
    this.shown.setAttribute("aria-label", this.nameOf(tab));
    this.body.parentElement?.setAttribute("aria-labelledby", `${this.id}-tab${index}`);
    const t = text.t;
    this.copy.setAttribute("aria-label", `${t("details.copy")}: ${this.nameOf(tab)}`);
    const note = wordsIn(tab.detail.note, text.tag);
    const noteTitle = wordsIn(tab.detail.noteTitle, text.tag);
    this.note.textContent = note ?? "";
    this.note.hidden = !note;
    // The note's meaning is on hover, and read out with the note to whoever cannot hover.
    this.noteSaid.textContent = noteTitle ?? "";
    if (noteTitle) {
      this.note.title = noteTitle;
      this.note.tabIndex = 0;
      this.note.setAttribute("aria-describedby", this.noteSaid.id);
    } else {
      this.note.removeAttribute("title");
      this.note.removeAttribute("tabindex");
      this.note.removeAttribute("aria-describedby");
    }
    this.cut.hidden = tab.detail.length === undefined;
    this.cut.textContent = tab.detail.length === undefined ? ""
      : text.t("details.cut", { n: new Intl.NumberFormat(text.tag).format(tab.detail.length) });
    if (changed) this.shown.scrollTop = 0;
    if (changed && animate && this.isOpen && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.shown.animate?.([{ opacity: 0, transform: "translateY(4px)" }, { opacity: 1, transform: "none" }],
        { duration: 180, easing: "cubic-bezier(.22,1,.36,1)" });
    }
    this.keepInView(this.tabsBox.children[index] as HTMLElement | undefined);
    requestAnimationFrame(() => this.fade());
  }

  /** Scrolls the strip of tabs, and only it, so that `tab` is in view. */
  private keepInView(tab: HTMLElement | undefined): void {
    const strip = this.tabsBox;
    if (!tab || strip.scrollWidth <= strip.clientWidth) return this.edges();
    const left = tab.offsetLeft - strip.offsetLeft;
    if (left < strip.scrollLeft) strip.scrollLeft = left - 16;
    else if (left + tab.offsetWidth > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = left + tab.offsetWidth - strip.clientWidth + 16;
    this.edges();
  }

  /** The strip of tabs fades at an edge past which there are more. */
  private edges(): void {
    const strip = this.tabsBox;
    const more = strip.scrollWidth - strip.clientWidth;
    strip.classList.toggle("over-l", more > 1 && strip.scrollLeft > 1);
    strip.classList.toggle("over-r", more > 1 && strip.scrollLeft < more - 1);
  }

  /** What the current tab shows: its text, or its list of named values. */
  private get shown(): HTMLElement {
    return this.list.hidden ? this.body : this.list;
  }

  /** One named value: its name, then the value and its quieter second value. */
  private row(field: DetailField, tag: string): HTMLElement {
    // A long file name breaks after a _ - . or /, not inside a word.
    const value = h("dd", {});
    field.value.split(/(?<=[_\-./\\])/).forEach((part, at) => {
      if (at) value.append(h("wbr"));
      value.append(part);
    });
    if (field.aside) value.append(" ", h("span", { class: "det-aside" }, field.aside));
    return h("div", { class: "det-row" }, h("dt", {}, wordsIn(field.label, tag)), value);
  }

  /** The text the copy button writes: the tab's text, or its values one to a line in the page's language. */
  private copiedText(detail: Detail): string {
    if (!detail.fields) return detail.text;
    const tag = this.text().tag;
    return detail.fields.map((field) => `${wordsIn(field.label, tag)}: ${field.value}${field.aside ? ` ${field.aside}` : ""}`).join("\n");
  }

  /** Drops the click that ends a press which only closed the panel. */
  private swallowClick(): void {
    const drop = (event: Event) => {
      event.stopPropagation();
      event.preventDefault();
    };
    document.addEventListener("click", drop, { capture: true, once: true });
    // A press that ends with no click (a drag, a touch that scrolled) leaves no listener behind.
    document.addEventListener("pointerdown", () => document.removeEventListener("click", drop, true), { capture: true, once: true });
    setTimeout(() => document.removeEventListener("click", drop, true), 1000);
  }

  /** The text fades out at its foot while there is more below. */
  private fade(): void {
    const body = this.shown;
    body.classList.toggle("more", body.scrollHeight - body.scrollTop - body.clientHeight > 4);
  }

  private async copyText(): Promise<void> {
    const tab = this.tabs[this.current];
    if (!tab) return;
    const t = this.text().t;
    let said: string;
    try {
      await navigator.clipboard.writeText(this.copiedText(tab.detail));
      said = t("details.copied");
      this.copy.classList.add("done");
    } catch {
      // A chat may not let the page write to the clipboard: the text is selected for the user to copy.
      const range = document.createRange();
      range.selectNodeContents(this.shown);
      const selection = getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      said = MAC ? t("details.selected_mac") : t("details.selected");
    }
    this.said.textContent = said;
    this.said.classList.add("on");
    this.live.textContent = said;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.said.classList.remove("on");
      this.copy.classList.remove("done");
    }, COPIED_MS);
  }
}
