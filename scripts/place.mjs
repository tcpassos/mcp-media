// Puts the built page, and the details panel on its own, where the Python package reads them from.
import { copyFileSync, readFileSync, statSync } from "node:fs";

const placed = [
  ["../dist/index.html", "../python/mcp_media/media.html"],
  ["../dist-embed/details.js", "../python/mcp_media/details.js"],
];
for (const [fromPath, toPath] of placed) {
  const from = new URL(fromPath, import.meta.url);
  const to = new URL(toPath, import.meta.url);
  copyFileSync(from, to);
  console.log(`${toPath.split("/").pop()}: ${(statSync(to).size / 1024).toFixed(1)} KB`);
}
// The script goes inside another page's <script> element: nothing in it may end that element.
const script = readFileSync(new URL("../dist-embed/details.js", import.meta.url), "utf8");
if (/<\/script|<!--/i.test(script)) throw new Error("details.js holds '</script' or '<!--': it cannot be put inline");
