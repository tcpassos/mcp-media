import { McpAppHost } from "./host/mcpAppHost.js";
import { Compare } from "./ui/compare.js";
import { findDom } from "./ui/dom.js";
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
const compareRoot = document.getElementById("compare");
if (!compareRoot) throw new Error("the page has no #compare");
void new Page(context, { video: new Player(context, dom), compare: new Compare(context, compareRoot) }, dom.status).start();
