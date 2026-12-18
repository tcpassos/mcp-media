// End-to-end tests of the built page, in a real browser, framed by a stand-in chat
// program, with the videos of tests/fixtures served over HTTP. Run `npm run build`
// first. Needs Playwright with Chromium.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { hostHtml } from "./host.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const pageHtml = readFileSync(new URL("../../dist/index.html", import.meta.url), "utf8");
const work = mkdtempSync(join(tmpdir(), "mcp-media-"));

// The fixtures, with Range answered as a video server does, so the browser can seek.
const server = createServer((request, response) => {
  const name = new URL(request.url, "http://x").pathname.slice(1);
  let body;
  try {
    if (!/^[a-z]+\.(webm|png)$/.test(name)) throw new Error("no");
    body = readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
  } catch {
    response.writeHead(404).end();
    return;
  }
  if (name.endsWith(".png")) {
    response.writeHead(200, { "Content-Type": "image/png", "Content-Length": body.length });
    response.end(body);
    return;
  }
  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? "");
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : body.length - 1;
    response.writeHead(206, { "Content-Type": "video/webm", "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${body.length}`, "Content-Length": end - start + 1 });
    response.end(body.subarray(start, end + 1));
  } else {
    response.writeHead(200, { "Content-Type": "video/webm", "Accept-Ranges": "bytes", "Content-Length": body.length });
    response.end(body);
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

const config = (extra = {}) => ({
  version: 1, kind: "video", src: `${ORIGIN}/clip.webm`, title: "Wan 2.2, image to video", subtitle: "seed 264244520",
  chips: ["2 s", "160 × 90", "16 fps"], fps: 16, width: 160, height: 90, ...extra,
});
const result = (cfg) => ({ content: [{ type: "text", text: "{}" }], _meta: { "mcp-media": cfg } });

const browser = await chromium.launch();
let failures = 0;

async function scenario(name, options, body) {
  const context = await browser.newContext({ viewport: { width: 1000, height: 1000 }, colorScheme: "dark" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const file = join(work, `${name.replace(/\W+/g, "-")}.html`);
  writeFileSync(file, hostHtml(pageHtml, { toolResult: result(config()), ...options }));
  try {
    await page.goto(pathToFileURL(file).href);
    const app = page.frameLocator("#app");
    await body({ page, app });
    assert.deepEqual(errors, [], "the page raised errors");
    console.log(`ok   ${name}`);
  } catch (error) {
    failures++;
    console.log(`FAIL ${name}\n     ${String(error.message).split("\n").join("\n     ")}`);
  }
  await context.close();
}

const video = (app) => app.locator("#video");
const state = (app) => video(app).evaluate((v) => ({ time: v.currentTime, paused: v.paused, rate: v.playbackRate, loop: v.loop, muted: v.muted, volume: v.volume, ready: v.readyState }));
const ready = async (app) => {
  await app.locator("#total").filter({ hasText: "0:02" }).waitFor();
  await app.locator("#frames").filter({ hasText: "/32" }).waitFor();
};
const calls = (page, method) => page.evaluate((m) => window.calls.filter((c) => c.method === m).map((c) => c.params), method);

await scenario("shows the video, its words, and steps frame by frame", { sandbox: true, csp: `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src ${"http://127.0.0.1:*"}` }, async ({ page, app }) => {
  await ready(app);
  assert.equal(await app.locator("#title").textContent(), "Wan 2.2, image to video");
  assert.equal(await app.locator("#badge").textContent(), "W");
  assert.deepEqual(await app.locator("#chips span").allTextContents(), ["2 s", "160 × 90", "16 fps"]);
  assert.match(await app.locator("#frames").textContent(), /frame 1\/32/);
  await app.locator("#next").click();
  await app.locator("#frames").filter({ hasText: "frame 2/32" }).waitFor();
  await app.locator("#next").click();
  await app.locator("#previous").click();
  await app.locator("#frames").filter({ hasText: "frame 2/32" }).waitFor();
  // No open-link capability: the link is a plain one; no download, no full window.
  assert.equal(await app.locator("#open").getAttribute("href"), `${ORIGIN}/clip.webm`);
  assert.equal(await app.locator("#download").isHidden(), true);
  assert.equal(await app.locator("#expand").isHidden(), true);
  assert.equal(await app.locator("#audio").isHidden(), true);
  // The frame takes the video's shape at its width, and the bar under it.
  const sizes = await page.evaluate(() => window.sizes);
  const last = sizes.at(-1);
  const screen = await app.locator("#screen").boundingBox();
  assert.ok(Math.abs(screen.height - 700 * 90 / 160) <= 2, `screen ${screen.height}`);
  assert.ok(last.height > screen.height + 40 && last.height < screen.height + 90, `size ${JSON.stringify(last)}`);
});

await scenario("plays, slows down, loops, and answers the keyboard", {}, async ({ app }) => {
  await ready(app);
  await app.locator("#big-play").click();
  await app.locator("#screen.playing").waitFor();
  await app.locator("#speeds button", { hasText: "0.5×" }).click();
  let now = await state(app);
  assert.equal(now.rate, 0.5);
  assert.equal(now.loop, true);
  assert.equal(now.muted, true, "a video without audio plays muted");
  await app.locator("#loop").click();
  assert.equal((await state(app)).loop, false);
  await app.locator("#title").click(); // focus inside the page, off the buttons
  await app.locator("body").press(" ");
  await app.locator("#screen:not(.playing)").waitFor();
  const before = (await state(app)).time;
  await app.locator("body").press("ArrowRight");
  await app.locator("#screen").evaluate(() => new Promise((r) => setTimeout(r, 200)));
  now = await state(app);
  assert.ok(now.time > before && now.time - before < 0.13, `stepped ${before} -> ${now.time}`);
});

await scenario("a portrait video stays on screen", { toolResult: result(config({ src: `${ORIGIN}/tall.webm`, width: 90, height: 160 })) }, async ({ app }) => {
  await ready(app);
  const screen = await app.locator("#screen").boundingBox();
  assert.ok(Math.abs(screen.height - 560) <= 1, `screen ${screen.height}`);
});

await scenario("a video that does not load says why", { sandbox: true, toolResult: result(config({ src: `${ORIGIN}/gone.webm` })) }, async ({ app }) => {
  await app.locator("#message").waitFor();
  assert.match(await app.locator("#message-hint").textContent(), /expired/);
  // Without the host's openLinks, in a frame that allows no new tab, the user is told.
  await app.locator("#open").click();
  await app.locator("#note").filter({ hasText: "did not open" }).waitFor();
  assert.equal(await app.locator("#open").isVisible(), true);
});

await scenario("a bad config is told, not played", { toolResult: result(config({ src: "javascript:alert(1)" })) }, async ({ app }) => {
  await app.locator("#status").filter({ hasText: "http or https" }).waitFor();
  assert.equal(await app.locator("#app").isHidden(), true);
});

await scenario("a tool error is shown", { toolResult: { isError: true, content: [{ type: "text", text: "generation g1 is still rendering" }] } }, async ({ app }) => {
  await app.locator("#status").filter({ hasText: "still rendering" }).waitFor();
});

await scenario("uses the host to open, download and fill the window", {
  capabilities: { openLinks: {}, downloadFile: {} }, modes: ["inline", "fullscreen"],
}, async ({ page, app }) => {
  await ready(app);
  await app.locator("#open").click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/open-link"));
  assert.deepEqual(await calls(page, "ui/open-link"), [{ url: `${ORIGIN}/clip.webm` }]);
  await app.locator("#download").click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/download-file"));
  const [download] = await calls(page, "ui/download-file");
  assert.deepEqual(download.contents, [{ type: "resource_link", uri: `${ORIGIN}/clip.webm`, name: "clip.webm", mimeType: "video/webm" }]);
  await app.locator("#expand").click();
  await app.locator("body.full").waitFor();
  const screen = await app.locator("#screen").boundingBox();
  assert.ok(screen.height > 800, `full screen ${screen.height}`);
  await app.locator("#expand").click();
  await app.locator("body:not(.full)").waitFor();
});

await scenario("speaks Portuguese, with sound and a light chat", {
  context: { locale: "pt-BR", theme: "light" },
  toolResult: result(config({ audio: true, loop: false })),
}, async ({ page, app }) => {
  await ready(app);
  assert.match(await app.locator("#frames").textContent(), /quadro 1\/32/);
  assert.equal(await app.locator("#open").textContent(), "Abrir em nova aba");
  assert.deepEqual(await app.locator("#speeds button").allTextContents(), ["0,25×", "0,5×", "1×"]);
  assert.equal(await app.locator("#sound").isVisible(), true);
  assert.equal((await state(app)).loop, false);
  assert.equal(await app.locator("html").getAttribute("data-theme"), "light");
  await app.locator("#sound").click();
  assert.equal((await state(app)).muted, true);
  // The volume bar opens beside the button, without moving it from under the pointer.
  const bar = app.locator("#volume");
  // The click left the pointer on the button: off it, the bar closes (a timing race otherwise).
  await page.mouse.move(0, 0);
  await page.waitForTimeout(300);
  assert.ok(((await bar.boundingBox())?.width ?? 0) < 10, "the bar is closed at first");
  const button = await app.locator("#sound").boundingBox();
  const spot = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  await page.mouse.move(spot.x, spot.y);
  await page.waitForTimeout(300);
  assert.ok((await bar.boundingBox()).width > 60, "the bar opens on hover");
  assert.equal(await bar.inputValue(), "0");
  await page.mouse.click(spot.x, spot.y); // the same spot is still the button
  assert.equal((await state(app)).muted, false, "the button gives the sound back");
  await bar.fill("30");
  await bar.dispatchEvent("change");
  let now = await state(app);
  assert.equal(now.muted, false);
  assert.equal(now.volume, 0.3);
  await bar.press("ArrowRight"); // the bar's own arrows, not a frame step
  assert.equal((await state(app)).volume, 0.35);
  await bar.fill("0"); // dragged down to silence
  assert.equal((await state(app)).muted, true);
  await page.mouse.click(spot.x, spot.y);
  assert.equal((await state(app)).volume, 0.35, "the button gives back the volume from before");
  await page.mouse.click(spot.x, spot.y);
  await app.locator("#title").click();
  await app.locator("body").press("ArrowUp"); // muted: back to what was heard
  now = await state(app);
  assert.equal(now.muted, false);
  assert.equal(now.volume, 0.35);
  await app.locator("body").press("ArrowDown");
  assert.equal((await state(app)).volume, 0.25);
  assert.equal(await app.locator("#audio.open").count(), 1, "the keyboard shows the bar");
});

await scenario("a newer tool result replaces the video", {}, async ({ page, app }) => {
  await ready(app);
  await page.evaluate((r) => window.sendResult(r), result(config({ src: `${ORIGIN}/tall.webm`, width: 90, height: 160, title: "Second" })));
  await app.locator("#title").filter({ hasText: "Second" }).waitFor();
  assert.match(await video(app).getAttribute("src"), /tall\.webm/);
});

await scenario("the chat's own light-dark colours follow the chat, not the system", {
  context: { theme: "light", styles: { variables: {
    "--color-background-primary": "light-dark(#ffffff, #171717)", "--color-text-primary": "light-dark(#171717, #fafafa)" } } },
}, async ({ app }) => {
  await ready(app);
  const colours = await app.locator("#info").evaluate((info) => [getComputedStyle(info).color, getComputedStyle(info.parentElement).backgroundColor]);
  assert.deepEqual(colours, ["rgb(23, 23, 23)", "rgb(255, 255, 255)"]);
});

await scenario("words only, or an error after a video, take the page's place", {
  toolResult: { content: [{ type: "text", text: '{"status": "running"}' }] },
}, async ({ page, app }) => {
  await app.locator("#status").filter({ hasText: "assistant says why" }).waitFor();
  await page.evaluate((r) => window.sendResult(r), result(config()));
  await ready(app);
  await page.evaluate(() => window.sendResult({ isError: true, content: [{ type: "text", text: "gone" }] }));
  await app.locator("#status").filter({ hasText: "gone" }).waitFor();
  assert.equal(await app.locator("#app").isHidden(), true);
  const last = (await page.evaluate(() => window.sizes)).at(-1);
  assert.ok(last.height < 120, `size ${JSON.stringify(last)}`);
});

// ----- The comparison -----

const pictures = (extra = {}) => ({
  version: 1, kind: "compare", title: "Upscale 2x", subtitle: "4x-UltraSharp", items: [
    { src: `${ORIGIN}/small.png`, label: "Original", meta: "80 × 80", width: 80, height: 80 },
    { src: `${ORIGIN}/large.png`, label: "Upscale 2x", meta: "160 × 160", width: 160, height: 160, filename: "upscale.png" },
  ], ...extra,
});
const loaded = (app, count) => app.locator(".cmp-cell img").evaluateAll(
  (images, n) => images.length === n && images.every((i) => i.complete && i.naturalWidth > 0), count);
const waitLoaded = async (app, count = 2) => {
  for (let i = 0; i < 50 && !(await loaded(app, count)); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(await loaded(app, count), "the pictures loaded");
};
const OWUI_CSP = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src ${"http://127.0.0.1:*"}`;

await scenario("compares two pictures with a slider, narrowing to them", { sandbox: true, csp: OWUI_CSP, toolResult: result(pictures()) }, async ({ page, app }) => {
  await waitLoaded(app);
  assert.equal(await app.locator("#app").isHidden(), true, "the player stays hidden");
  assert.deepEqual(await app.locator("#compare .cmp-tag").allTextContents(), ["1Original80 × 80", "2Upscale 2x160 × 160"]);
  assert.equal(await app.locator("#compare .cmp-title").textContent(), "Upscale 2x");
  // Square pictures in a 700 px frame: the screen stops at 560 px and the card narrows to it.
  const card = await app.locator("#compare").boundingBox();
  const screen = await app.locator("#compare .cmp-screen").boundingBox();
  assert.ok(Math.abs(screen.height - 560) <= 1 && Math.abs(card.width - 560) <= 3, `card ${card.width}, screen ${screen.height}`);
  const last = (await page.evaluate(() => window.sizes)).at(-1);
  assert.equal(last.width, 700, "the frame keeps its width");
  assert.ok(last.height > 600 && last.height < 660, `size ${JSON.stringify(last)}`);
  // The slider: dragging its handle shows more of the second picture.
  const handle = app.locator("#compare .cmp-handle");
  const knob = await handle.boundingBox();
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  await page.mouse.move(card.x + card.width * 0.25, knob.y + knob.height / 2, { steps: 4 });
  await page.mouse.up();
  const value = Number(await handle.getAttribute("aria-valuenow"));
  assert.ok(value > 15 && value < 35, `split ${value}`);
  // No download capability: no Download button; Open asks which picture.
  assert.equal(await app.locator("#compare .cmp-act .ghost").count(), 0);
});

await scenario("keeps the controls whole beside tall pictures", { toolResult: result(pictures({ items: [
  { src: `${ORIGIN}/small.png`, label: "A", width: 40, height: 160 },
  { src: `${ORIGIN}/large.png`, label: "B", width: 40, height: 160 },
] })) }, async ({ app }) => {
  await waitLoaded(app);
  const card = await app.locator("#compare").boundingBox();
  assert.ok(card.width >= 419, `card ${card.width}`);
  for (const box of await app.locator("#compare .cmp-controls > *").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON()))) {
    assert.ok(box.right <= card.x + card.width + 1 && box.left >= card.x - 1, `control ${JSON.stringify(box)} in card ${card.x}..${card.x + card.width}`);
  }
});

await scenario("zooms every picture on the same spot", { toolResult: result(pictures()) }, async ({ page, app }) => {
  await waitLoaded(app);
  assert.equal(await app.locator("#compare .cmp-real").isHidden(), true, "at fit the pictures are shown larger than real: no 100%");
  const screen = await app.locator("#compare .cmp-screen").boundingBox();
  await page.mouse.move(screen.x + screen.width * 0.6, screen.y + screen.height * 0.3);
  await page.mouse.wheel(0, 300); // the wheel alone scrolls the chat
  assert.equal(await app.locator("#compare .cmp-screen.zoomed").count(), 0);
  await page.keyboard.down("Control");
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, -200);
  await page.keyboard.up("Control");
  await app.locator("#compare .cmp-screen.zoomed").waitFor();
  const boxes = await app.locator("#compare .cmp-cell img").evaluateAll((images) => images.map((i) => [i.style.width, i.style.transform]));
  assert.equal(boxes[0][0], boxes[1][0], "one zoom for both");
  assert.equal(boxes[0][1], boxes[1][1], "one centre for both");
  assert.equal(await app.locator("#compare .cmp-cell img.hard").count(), 2, "close up, pixels are hard");
  assert.match(await app.locator("#compare .cmp-scale").textContent(), /^\d+%$/);
  await app.locator("#compare .cmp-real").click(); // now "Fit"
  await app.locator("#compare .cmp-screen:not(.zoomed)").waitFor();
});

await scenario("a grid of three opens a pair, and a picture that fails says so", {
  toolResult: result(pictures({ items: [...pictures().items, { src: `${ORIGIN}/gone.png`, label: "Seed 7" }] })),
}, async ({ app }) => {
  await app.locator("#compare .cmp-failed").waitFor();
  assert.match(await app.locator("#compare .cmp-failed").textContent(), /did not load/);
  assert.equal(await app.locator("#compare .cmp-hint").textContent(), "Select two pictures to compare");
  assert.equal(await app.locator("#compare .cmp-zoom").count(), 0, "no zoom in the grid");
  await app.locator("#compare .cmp-cell").nth(0).click();
  assert.equal(await app.locator("#compare .cmp-hint").textContent(), "Now select another");
  await app.locator("#compare .cmp-cell").nth(1).click();
  await app.locator("#compare .cmp-handle").waitFor();
  assert.equal(await app.locator("#compare .cmp-modes button[aria-pressed=true]").textContent(), "Slider");
  await app.locator("#compare .cmp-chip", { hasText: "Back to the grid" }).click();
  await app.locator("#compare .cmp-hint").waitFor();
  assert.equal(await app.locator("#compare .cmp-cell").count(), 3);
});

await scenario("pictures of other shapes keep theirs, sized or not", {
  toolResult: result(pictures({ items: [pictures().items[0], { src: `${ORIGIN}/wide.png`, label: "Expanded" }] })),
}, async ({ app }) => {
  await waitLoaded(app);
  await app.locator("#compare .cmp-modes button[aria-pressed=true]", { hasText: "Side by side" }).waitFor();
  assert.equal(await app.locator("#compare .cmp-modes button", { hasText: "Slider" }).count(), 0, "no slider for two shapes");
  const shapes = await app.locator("#compare .cmp-cell img").evaluateAll((images) => images.map((i) => parseFloat(i.style.width) / parseFloat(i.style.height)));
  assert.ok(Math.abs(shapes[0] - 1) < 0.02 && Math.abs(shapes[1] - 320 / 90) < 0.05, `shapes ${shapes}`);
});

await scenario("swaps, and answers the keyboard", { toolResult: result(pictures({ mode: "side" })) }, async ({ app }) => {
  await waitLoaded(app);
  assert.equal(await app.locator("#compare .cmp-cell").count(), 2);
  await app.locator("#compare .cmp-title").click(); // focus inside the page, off the buttons
  await app.locator("body").press(" ");
  assert.equal(await app.locator("#compare .cmp-modes button[aria-pressed=true]").textContent(), "Swap");
  const front = app.locator("#compare .cmp-layer:not([hidden]) .cmp-tag");
  assert.equal(await front.textContent(), "1Original80 × 80");
  const before = await app.locator("#compare .cmp-cell img").evaluateAll((images) => images);
  await app.locator("body").press(" ");
  assert.equal(await front.textContent(), "2Upscale 2x160 × 160");
  assert.equal(await app.locator("#compare .cmp-cell img").count(), 2, "both pictures stay and take turns");
  assert.equal(before.length, 2);
  await app.locator("body").press("1");
  assert.equal(await app.locator("#compare .cmp-chip", { hasText: "Back" }).count(), 1);
  await app.locator("body").press("Escape");
  await app.locator("body").press("=");
  await app.locator("#compare .cmp-screen.zoomed").waitFor();
  await app.locator("body").press("0");
  await app.locator("#compare .cmp-screen:not(.zoomed)").waitFor();
});

await scenario("speaks Portuguese, and downloads and opens through the host", {
  context: { locale: "pt-BR", theme: "light" }, capabilities: { openLinks: {}, downloadFile: {} }, toolResult: result(pictures()),
}, async ({ page, app }) => {
  await waitLoaded(app);
  assert.deepEqual(await app.locator("#compare .cmp-modes button").allTextContents(), ["Deslizador", "Lado a lado", "Trocar"]);
  await app.locator("#compare .cmp-act .ghost").click();
  assert.deepEqual(await app.locator("#compare .cmp-menu button").allTextContents(), ["1Original", "2Upscale 2x"]);
  await app.locator("#compare .cmp-menu button").nth(1).click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/download-file"));
  const [download] = await calls(page, "ui/download-file");
  assert.deepEqual(download.contents, [{ type: "resource_link", uri: `${ORIGIN}/large.png`, name: "upscale.png", mimeType: "image/png" }]);
  await app.locator("#compare .cmp-act .solid").click();
  await app.locator("#compare .cmp-menu button").nth(0).click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/open-link"));
  assert.deepEqual(await calls(page, "ui/open-link"), [{ url: `${ORIGIN}/small.png` }]);
  assert.equal(await app.locator("#compare .cmp-menu").count(), 0);
});

await scenario("a comparison after a video takes its place", {}, async ({ page, app }) => {
  await ready(app);
  await app.locator("#big-play").click();
  await app.locator("#screen.playing").waitFor();
  await page.evaluate((r) => window.sendResult(r), result(pictures()));
  await waitLoaded(app);
  assert.equal(await app.locator("#app").isHidden(), true);
  assert.equal((await state(app)).paused, true, "the video stops");
  await page.evaluate((r) => window.sendResult(r), result(config()));
  await ready(app);
  assert.equal(await app.locator("#compare").isHidden(), true);
});

// ----- The gallery, and pictures that come as bytes ----------------------------------

const fixture = (name) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url)).toString("base64");
const resources = Object.fromEntries(["small", "large", "wide", "cut"].map((name) => [`test://image/${name}`, { mimeType: "image/png", blob: fixture(`${name}.png`) }]));
const thumb = `data:image/png;base64,${fixture("small.png")}`;
const byBytes = (name, extra = {}) => ({ resource: `test://image/${name}`, thumb, filename: `${name}.png`, ...extra });
const gallery = (items, extra = {}) => ({ version: 1, kind: "gallery", title: "Renders", items, ...extra });
// An MCP App's own policy when the server names no domain: pictures from data: only.
const APP_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:";
const viewerImg = (app) => app.locator("#gallery .gal-viewer .cmp-cell img");
const fullRead = async (app, width) => {
  for (let i = 0; i < 50; i++) {
    const natural = await viewerImg(app).evaluate((img) => (img.complete ? img.naturalWidth : 0)).catch(() => 0);
    if (natural === width) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(`the full picture (${width} px wide) was not shown`);
};
const largeWidth = (await (async () => {
  const b = Buffer.from(fixture("large.png"), "base64");
  return b.readUInt32BE(16);
})());

await scenario("one picture that comes as bytes shows large, read through the chat", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources,
  toolResult: result(gallery([byBytes("large", { label: "Upscale" })])),
}, async ({ page, app }) => {
  await fullRead(app, largeWidth);
  assert.match(await viewerImg(app).getAttribute("src"), /^data:image\/png;base64,/);
  const reads = await page.evaluate(() => window.calls.filter((c) => c.method === "resources/read").map((c) => c.params.uri));
  assert.deepEqual(reads, ["test://image/large"]);
  assert.equal(await app.locator("#gallery .gal-sheet").isHidden(), true, "one picture has no grid");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-file").textContent(), "large.png");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-act").count(), 0, "nothing to download or open by bytes");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-controls .cmp-chip").count(), 0, "no way back from the only picture");
  await app.locator("#gallery .gal-viewer .cmp-zoom").waitFor();
});

await scenario("a grid of five opens one, steps through them, and compares two", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources, width: 760,
  toolResult: result(gallery(["small", "large", "wide", "cut", "small"].map((name, i) => byBytes(name, { label: `Seed ${i + 1}` })))),
}, async ({ page, app }) => {
  const tiles = app.locator("#gallery .gal-tile");
  await tiles.first().waitFor();
  assert.equal(await tiles.count(), 5);
  assert.deepEqual(await app.locator("#gallery .gal-n").allTextContents(), ["1", "2", "3", "4", "5"]);
  assert.equal(await page.evaluate(() => window.calls.filter((c) => c.method === "resources/read").length), 0, "the grid shows thumbnails only");
  await tiles.nth(1).click();
  await fullRead(app, largeWidth);
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-subtitle").textContent(), "2 / 5");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("ArrowRight");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-subtitle").textContent(), "3 / 5");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-tag .cmp-n").textContent(), "3");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("Escape");
  await app.locator("#gallery .gal-sheet").waitFor();
  await app.locator("#gallery .gal-sheet .cmp-act .solid").click(); // Compare
  await tiles.nth(1).click();
  await tiles.nth(4).click();
  const go = app.locator("#gallery .gal-sheet .cmp-act .solid");
  assert.match(await go.textContent(), /\(2\)/);
  await go.click();
  await app.locator("#gallery .gal-viewer .cmp-handle").waitFor();
  assert.deepEqual(await app.locator("#gallery .gal-viewer .cmp-tag .cmp-n").allTextContents(), ["2", "5"], "the gallery's numbers stay");
  await app.locator("#gallery .gal-viewer .cmp-chip").first().click(); // back
  await app.locator("#gallery .gal-sheet").waitFor();
});

const byTool = (name, extra = {}) => byBytes(name, { tool: { name: "picture_bytes", arguments: { uri: `test://image/${name}` } }, ...extra });
await scenario("where the chat reads no resources, the pictures come by their tool", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources, refuseReads: true, pictureTool: "picture_bytes", width: 760,
  toolResult: result(gallery([byTool("large", { label: "Upscale" }), byTool("wide"), byTool("missing")])),
}, async ({ page, app }) => {
  const tiles = app.locator("#gallery .gal-tile");
  await tiles.first().waitFor();
  await tiles.nth(0).click();
  await fullRead(app, largeWidth);
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-note").textContent(), "", "no reduced copy");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("ArrowRight");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("ArrowRight");
  const note = app.locator("#gallery .gal-viewer .cmp-note").filter({ hasText: "reduced copy" });
  await note.waitFor({ timeout: 9000 });
  assert.equal(await note.getAttribute("title"), "no such picture", "the reason shows on hover");
  const asked = await page.evaluate(() => window.calls.filter((c) => c.method === "resources/read" || c.method === "tools/call")
    .map((c) => (c.method === "tools/call" ? `call ${c.params.arguments.uri}` : `read ${c.params.uri}`)));
  assert.deepEqual(asked.slice(0, 2), ["read test://image/large", "call test://image/large"]);
  assert.ok(asked.slice(2).every((step) => step.startsWith("call ")), "after a refusal, straight to the tool");
});

await scenario("where the chat lets the page neither read nor call, a picture sent along shows whole", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources, refuseReads: true,
  toolResult: result(gallery([byTool("large", { full: `data:image/png;base64,${fixture("large.png")}` })])),
}, async ({ page, app }) => {
  await fullRead(app, largeWidth);
  await page.waitForTimeout(300); // the read and the call fail
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-note").textContent(), "", "no reduced copy");
  assert.match(await viewerImg(app).getAttribute("src"), /^data:image\/png;base64,/, "the picture sent along stays");
  assert.equal(await page.evaluate(() => window.calls.filter((c) => c.method === "tools/call").length), 0,
    "no tool is called for a picture sent along: the chat would warn for nothing");
});

await scenario("a read that never comes leaves the thumbnail, and says so", {
  csp: APP_CSP, ignoreReads: true, context: { locale: "pt-BR" },
  toolResult: result(gallery([byBytes("large")])),
}, async ({ app }) => {
  await app.locator("#gallery .gal-viewer .cmp-note").filter({ hasText: "Cópia reduzida" }).waitFor({ timeout: 9000 });
  assert.match(await viewerImg(app).getAttribute("src"), /^data:image\/png/);
});

await scenario("a gallery of pictures by URL, after a comparison, takes its place", { toolResult: result(pictures()) }, async ({ page, app }) => {
  await page.evaluate((r) => window.sendResult(r), result(gallery([
    { src: `${ORIGIN}/small.png`, label: "A" }, { src: `${ORIGIN}/wide.png`, label: "B" }])));
  await app.locator("#gallery .gal-tile").nth(1).waitFor();
  assert.equal(await app.locator("#compare").isHidden(), true);
  await app.locator("#gallery .gal-sheet .cmp-act .solid").click(); // two pictures: straight to the comparison
  await app.locator("#gallery .gal-viewer .cmp-cell img").first().waitFor();
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-act .solid").count(), 1, "pictures by URL can be opened");
});

const words = { title: "Prompt", text: "a cat on a mat, soft light" };
await scenario("texts of a picture open over it, by tab, copy and close", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources, width: 760,
  toolResult: result(gallery([byBytes("large", { details: [words, { title: "Negative", text: "blurry", note: "from 2", note_title: "Made from picture 2" }] })])),
}, async ({ app }) => {
  const viewer = app.locator("#gallery .gal-viewer");
  const open = viewer.locator(".det-open");
  await open.waitFor();
  assert.equal((await open.textContent()).trim(), "Prompt, Negative", "the button says the server's names");
  assert.equal(await viewer.locator(".det-panel").isHidden(), true);
  await open.click();
  const panel = viewer.locator(".det-panel.on");
  await panel.waitFor();
  assert.equal(await viewer.locator(".det-text").textContent(), "a cat on a mat, soft light");
  await viewer.locator(".det-tab").nth(1).click();
  assert.equal(await viewer.locator(".det-text").textContent(), "blurry");
  assert.equal(await viewer.locator(".det-note").textContent(), "from 2");
  await viewer.locator(".det-text").press("ArrowRight"); // keys in the panel are not the viewer's
  assert.equal(await viewer.locator(".det-text").textContent(), "blurry", "the arrow scrolls the text, it does not step the picture");
  await viewer.locator(".det-copy").click(); // a framed page may not write the clipboard: the text is selected
  await viewer.locator(".det-said.on").waitFor();
  await viewer.locator(".det-copy").press("Escape");
  await viewer.locator(".det-panel").waitFor({ state: "hidden" });
  assert.equal(await viewer.isVisible(), true, "Escape closed the panel, not the picture");
});

await scenario("a picture with no texts has no button, and a video has its own", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources,
  toolResult: result(gallery([byBytes("large")])),
}, async ({ page, app }) => {
  await app.locator("#gallery .gal-viewer .cmp-zoom").waitFor();
  assert.equal(await app.locator("#gallery .det-open:visible").count(), 0);
  await page.evaluate((r) => window.sendResult(r), result(config({ details: [{ text: "x".repeat(20000) }] })));
  const open = app.locator("#controls .det-open");
  await open.waitFor();
  assert.equal((await open.textContent()).trim(), "Details", "no title: the page's own neutral name");
  await open.click();
  await app.locator("#screen .det-panel.on").waitFor();
  assert.match(await app.locator("#screen .det-cut").textContent(), /20,000/);
  assert.equal((await app.locator("#screen .det-text").textContent()).length, 16000);
  const paused = await app.locator("#screen video").evaluate((v) => v.paused);
  await page.waitForTimeout(500); // the slide in
  const [shown, under] = [await app.locator("#screen .det-panel").boundingBox(), await app.locator("#screen video").boundingBox()];
  assert.ok(under.y + under.height > shown.y + shown.height + 40, "the video shows below the panel");
  await app.locator("#screen video").click({ position: { x: 20, y: shown.y + shown.height - under.y + 20 }, force: true });
  await app.locator("#screen .det-panel").waitFor({ state: "hidden" });
  assert.equal(await app.locator("#screen video").evaluate((v) => v.paused), paused, "the press that closed the panel did not also play or pause");
  await open.click();
  await app.locator("#screen .det-panel.on").waitFor();
  await page.evaluate((r) => window.sendResult(r), result(gallery([byBytes("large")])));
  await app.locator("#gallery .gal-viewer .cmp-zoom").waitFor();
  assert.equal(await app.locator("#screen .det-panel").evaluate((p) => p.hidden), true, "a view hidden with its panel open leaves it hidden");
});

await browser.close();
server.close();
if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");
