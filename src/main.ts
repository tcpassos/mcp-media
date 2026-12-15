import { McpAppHost } from "./host/mcpAppHost.js";
import { Compare } from "./ui/compare.js";
import { findDom } from "./ui/dom.js";
import { Gallery } from "./ui/gallery.js";
import { ImageReader } from "./ui/images.js";
import { Page, type Context } from "./ui/page.js";
import { Player } from "./ui/player.js";
import { wordsFor } from "./ui/words.js";

declare const __VERSION__: string;

const dom = findDom();
const context: Context = {
  host: new McpAppHost({ name: "mcp-media", version: __VERSION__ }),
  info: undefined,
  words: wordsFor(navigator.language),
  locale: navigator.language,
  maxHeight: undefined,
  mode: "inline",
};
context.images = new ImageReader(context.host, () => context.info?.serverResources ?? true);
const compareRoot = document.getElementById("compare");
const galleryRoot = document.getElementById("gallery");
if (!compareRoot || !galleryRoot) throw new Error("the page has no #compare or #gallery");
void new Page(context, {
  video: new Player(context, dom),
  compare: new Compare(context, compareRoot),
  gallery: new Gallery(context, galleryRoot),
}, dom.status).start();
