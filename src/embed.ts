/**
 * The details panel alone, for a page of another MCP App that wants the same panel the
 * media page shows: built to dist-embed/details.js, a script that brings its own styles
 * and texts and sets `McpMediaDetails` on the page.
 *
 *     const details = McpMediaDetails.attach(surface, { screen, locale: "pt-BR" });
 *     controls.append(details.button);
 *     details.set(serverDetails); // the `details` of a picture, as a server writes them
 */
import css from "./ui/details.css?inline";
import { parseDetails } from "./core/config.js";
import type { Text } from "./core/i18n.js";
import { DetailsPanel } from "./ui/details.js";
import { textFor } from "./ui/locales.js";

declare const __VERSION__: string;

const STYLE_ID = "mcp-media-details";

export interface AttachOptions {
  /** The picture or video the panel is about, inside `surface`: a press on it that only
   * closes the panel does nothing else. The surface when not given. */
  readonly screen?: HTMLElement;
  /** The page's language (`pt-BR`); the browser's when not given. */
  readonly locale?: string;
}

export interface EmbeddedDetails {
  /** The button that opens the panel, to put among the page's controls. Hidden while there is nothing to show. */
  readonly button: HTMLButtonElement;
  /** What the panel shows: the `details` of one picture or video, as a server writes them. Nothing: no button. */
  set(details: unknown): void;
  setLocale(locale: string | undefined): void;
  /** Whether a key or a click is the panel's, for the page to leave alone. */
  owns(target: EventTarget | null): boolean;
  readonly isOpen: boolean;
  /** Closes the panel at once. */
  dismiss(): void;
  /** Takes the panel and its button out of the page. */
  destroy(): void;
}

/** The panel's styles, once per page, after the page's own so that they win at equal weight. */
function addStyles(): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = css;
  document.head.append(style);
}

/** A details panel that slides over `surface` (which it makes its positioned box, if it is not one). */
export function attach(surface: HTMLElement, options: AttachOptions = {}): EmbeddedDetails {
  addStyles();
  if (getComputedStyle(surface).position === "static") surface.style.position = "relative";
  let text: Text = textFor(options.locale ?? navigator.language);
  const panel = new DetailsPanel(() => text, options.screen ?? surface, surface);
  return {
    button: panel.button,
    set: (details) => panel.set([{ details: parseDetails(details) ?? [] }]),
    setLocale(locale) {
      text = textFor(locale ?? navigator.language);
      panel.relabel();
    },
    owns: (target) => panel.owns(target) || (panel.isOpen && target instanceof Node && panel.button.contains(target)),
    get isOpen() {
      return panel.isOpen;
    },
    dismiss: () => panel.dismiss(),
    destroy: () => panel.destroy(),
  };
}

(globalThis as { McpMediaDetails?: unknown }).McpMediaDetails = { attach, version: __VERSION__ };
