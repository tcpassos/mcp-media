// Builds dist/playground.html: the page framed by a stand-in chat program, to try the
// player in a browser with no server and no chat. Paste the URL of a video, or use the
// sample.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// One choice per table in src/locales, so a new language shows up here.
const locales = readdirSync(new URL("../src/locales/", import.meta.url)).filter((n) => n.endsWith(".json")).map((n) => n.slice(0, -5));
const page = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const SAMPLE = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.webm";

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>mcp-media playground</title>
<style>
  body { font: 14px/1.5 system-ui, sans-serif; margin: 0; padding: 16px; background: #f3f4f6; color: #111827; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p { margin: 0 0 12px; color: #4b5563; }
  .controls { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; margin-bottom: 12px; }
  .controls input[type=url] { width: min(520px, 90vw); }
  .chat { max-width: 900px; background: #fff; border: 1px solid #d1d5db; border-radius: 10px; padding: 8px; }
  body.dark { background: #111; color: #eee; } body.dark .chat { background: #1b1b1e; border-color: #333; }
  #app { width: 100%; height: 200px; border: 0; display: block; }
  #app.fullscreen { position: fixed; inset: 0; width: 100vw; height: 100vh !important; z-index: 10; }
  pre { margin: 12px 0 0; padding: 10px; background: #111827; color: #e5e7eb; border-radius: 8px; max-height: 200px; overflow: auto; font-size: 12px; }
</style>
</head>
<body class="dark">
<h1>mcp-media playground</h1>
<p>The page as a chat program would show it, with this file playing the chat program and the server.</p>
<div class="controls">
  <label>Video <input id="src" type="url" value="${SAMPLE}"></label>
  <label>fps <input id="fps" type="number" value="24" min="0" style="width:60px"></label>
  <label><input id="audio" type="checkbox"> has sound</label>
  <label>Chat <select id="look"><option value="dark">dark</option><option value="light">light</option></select></label>
  <label>Language <select id="locale">${locales.map((tag) => `<option>${tag}</option>`).join("")}</select></label>
  <label><input id="full" type="checkbox" checked> the chat offers the whole window</label>
  <button id="reload">Open again</button>
</div>
<div class="chat"><iframe id="app" title="player" sandbox="allow-scripts allow-popups"></iframe></div>
<pre id="log"></pre>
<script>
const PAGE = ${JSON.stringify(page).replaceAll("</", "<\\/")};
const $ = (id) => document.getElementById(id);
const frame = $("app");
let mode = "inline";
const send = (message) => frame.contentWindow.postMessage({ jsonrpc: "2.0", ...message }, "*");
const log = (text) => { $("log").textContent = text + "\\n" + $("log").textContent; };
function config() {
  const fps = Number($("fps").value);
  return { version: 1, kind: "video", src: $("src").value, title: "Sample clip", subtitle: "playground",
           chips: fps ? [fps + " fps"] : [], ...(fps ? { fps } : {}), audio: $("audio").checked };
}
window.addEventListener("message", (event) => {
  const msg = event.data;
  if (event.source !== frame.contentWindow || !msg || !msg.method) return;
  const answer = (result) => send({ id: msg.id, result });
  if (msg.method !== "ui/notifications/size-changed") log(msg.method + " " + JSON.stringify(msg.params || {}));
  if (msg.method === "ui/initialize") {
    answer({ hostCapabilities: { openLinks: {}, downloadFile: {} }, hostContext: {
      theme: $("look").value, locale: $("locale").value, displayMode: "inline",
      availableDisplayModes: $("full").checked ? ["inline", "fullscreen"] : ["inline"] } });
  } else if (msg.method === "ui/notifications/initialized") {
    send({ method: "ui/notifications/tool-result", params: { content: [{ type: "text", text: "{}" }], _meta: { "mcp-media": config() } } });
  } else if (msg.method === "ui/request-display-mode") {
    mode = msg.params.mode; frame.className = mode; answer({ mode });
    send({ method: "ui/notifications/host-context-changed", params: { displayMode: mode } });
  } else if (msg.method === "ui/notifications/size-changed") {
    if (mode === "inline") frame.style.height = msg.params.height + "px";
  } else if (msg.method === "ui/open-link") {
    window.open(msg.params.url, "_blank", "noopener"); answer({});
  } else if (msg.id !== undefined) {
    answer({});
  }
});
function open() {
  mode = "inline"; frame.className = "";
  document.body.className = $("look").value;
  frame.srcdoc = PAGE;
}
$("reload").addEventListener("click", open);
open();
</script>
</body>
</html>`;
writeFileSync(new URL("../dist/playground.html", import.meta.url), html);
console.log("dist/playground.html");
