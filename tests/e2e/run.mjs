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
    if (!/^[a-z]+\.(webm|png|flac)$/.test(name)) throw new Error("no");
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
  const type = name.endsWith(".flac") ? "audio/flac" : "video/webm";
  const range = /bytes=(\d+)-(\d*)/.exec(request.headers.range ?? "");
  if (range) {
    const start = Number(range[1]);
    const end = range[2] ? Number(range[2]) : body.length - 1;
    response.writeHead(206, { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${body.length}`, "Content-Length": end - start + 1 });
    response.end(body.subarray(start, end + 1));
  } else {
    response.writeHead(200, { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Length": body.length });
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

await scenario("downloads from the address to save from, and opens the other", {
  capabilities: { openLinks: {}, downloadFile: {} }, toolResult: result(config({ download: `${ORIGIN}/clip.webm?download=1` })),
}, async ({ page, app }) => {
  await ready(app);
  await app.locator("#download").click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/download-file"));
  const [download] = await calls(page, "ui/download-file");
  assert.deepEqual(download.contents, [{ type: "resource_link", uri: `${ORIGIN}/clip.webm?download=1`, name: "clip.webm", mimeType: "video/webm" }]);
  await app.locator("#open").click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/open-link"));
  assert.deepEqual(await calls(page, "ui/open-link"), [{ url: `${ORIGIN}/clip.webm` }]);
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

// ----- An audio -----

const audio = (extra = {}) => ({ version: 1, kind: "audio", src: `${ORIGIN}/tone.flac`, title: "VoxCPM2, speak", subtitle: "seed 3", ...extra });
const FULL = `data:audio/flac;base64,${readFileSync(new URL("../fixtures/tone.flac", import.meta.url)).toString("base64")}`;
/** The policy MCP Apps gives a page that names no origin. */
const APPS_CSP = "default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data:; connect-src 'none'";
const heard = (app) => app.locator("#total").filter({ hasText: "0:02" }).waitFor();

await scenario("plays an audio in a low card, unlooped and with sound", {
  capabilities: { openLinks: {}, downloadFile: {} }, modes: ["inline", "fullscreen"], toolResult: result(audio({ details: [{ title: "Text", text: "Good morning.\n".repeat(40) }] })),
}, async ({ page, app }) => {
  await heard(app);
  assert.deepEqual([await app.locator("#big-play").isVisible(), await app.locator("#expand").isVisible(), await app.locator("#sound").isVisible()], [false, false, true]);
  let now = await state(app);
  assert.deepEqual([now.loop, now.muted], [false, false]);
  const low = await app.locator("#app").boundingBox();
  assert.ok(low.height < 200, `card ${low.height}`);
  await app.locator("#toggle").click();
  await app.locator("#screen.playing").waitFor();
  await page.waitForTimeout(400);
  assert.ok((await state(app)).time > 0.1, "it plays");
  await app.locator("#screen:not(.playing)").waitFor(); // to its end, once
  await app.locator("#title").click();
  await app.locator("body").press("ArrowLeft");
  now = await state(app);
  assert.ok(Math.abs(now.time - 1) < 0.1, `a second back: ${now.time}`);
  // Its texts take room of their own: the controls stay in sight, and the frame grows.
  await app.locator(".det-open").click();
  await app.locator("#app .det-panel.on").waitFor();
  await page.waitForTimeout(500);
  const panel = await app.locator("#app .det-panel").boundingBox();
  const controls = await app.locator("#controls").boundingBox();
  assert.ok(panel.height > 150 && panel.y + panel.height <= controls.y + 1, `panel ${JSON.stringify(panel)}, controls ${controls.y}`);
  assert.ok((await page.evaluate(() => window.sizes)).at(-1).height > low.height + 150, "the frame grows");
  await app.locator("#app .det-panel").getByRole("button", { name: "Close" }).click();
  await page.waitForTimeout(500);
  assert.ok((await page.evaluate(() => window.sizes)).at(-1).height < 200, "and shrinks back");
  await app.locator("#download").click();
  await page.waitForFunction(() => window.calls.some((c) => c.method === "ui/download-file"));
  assert.equal((await calls(page, "ui/download-file"))[0].contents[0].mimeType, "audio/flac");
});

await scenario("plays an audio that came with the result, under the policy of MCP Apps", {
  sandbox: true, csp: APPS_CSP, capabilities: { openLinks: {}, downloadFile: {} }, toolResult: result(audio({ src: undefined, full: FULL })),
}, async ({ app }) => {
  await heard(app);
  await app.locator("#toggle").click();
  await app.locator("#screen.playing").waitFor();
  assert.deepEqual([await app.locator("#open").isVisible(), await app.locator("#download").isVisible()], [false, false]);
});

await scenario("an audio the chat's policy blocks says so, with no link to follow", {
  sandbox: true, csp: "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'", toolResult: result(audio({ src: undefined, full: FULL })),
}, async ({ app }) => {
  await app.locator("#message").waitFor();
  assert.match(await app.locator("#message-hint").textContent(), /Ask the assistant where the file is/);
  assert.equal(await app.locator("#controls").isVisible(), false);
});

await scenario("an audio's texts stay open while it plays, and the button closes them", {
  toolResult: result(audio({ details: [{ title: "Text", text: "Good morning." }] })),
}, async ({ app }) => {
  await heard(app);
  const button = app.locator("#app .det-open");
  await button.click();
  const toggle = await app.locator("#toggle").boundingBox();
  await app.locator("#toggle").click({ delay: 300 }); // a slow press: nothing may move from under it
  await app.locator("#screen.playing").waitFor();
  assert.equal((await app.locator("#toggle").boundingBox()).y, toggle.y);
  assert.equal(await app.locator("#app .det-panel").isVisible(), true);
  await button.click();
  assert.equal(await app.locator("#app .det-panel").isVisible(), false);
});

await scenario("an audio's controls fit at any width", {
  context: { locale: "pt-BR" }, toolResult: result(audio({ details: [{ title: "Texto", text: "Bom dia." }, { title: "Parâmetros", text: "1" }] })),
}, async ({ page, app }) => {
  await heard(app);
  await app.locator("#audio").evaluate((audio) => audio.classList.add("open"));
  for (let width = 320; width <= 800; width += 20) {
    await page.evaluate((w) => { document.getElementById("app").style.width = `${w}px`; }, width);
    await app.locator("#audio").evaluate(() => new Promise((r) => setTimeout(r, 30)));
    const over = await app.locator("#controls .row").evaluate((row) => {
      const time = row.querySelector("#time");
      return [row.scrollWidth - row.clientWidth, time.scrollWidth - time.clientWidth];
    });
    assert.ok(over.every((n) => n <= 0), `${width}: ${over}`);
  }
});

await scenario("an audio that did not load keeps its texts, and is asked for again", {
  toolResult: result(audio({ src: `${ORIGIN}/gone.flac`, details: [{ title: "Text", text: "Good morning." }] })),
}, async ({ page, app }) => {
  await app.locator("#message").waitFor();
  assert.equal(await app.locator("#toggle").isVisible(), false);
  await app.locator("#app .det-open").click();
  assert.equal(await app.locator("#app .det-text").textContent(), "Good morning.");
  let asked = 0;
  page.on("request", (request) => { if (request.url().endsWith("/gone.flac")) asked++; });
  await page.evaluate((r) => window.sendResult(r), result(audio({ src: `${ORIGIN}/gone.flac` })));
  await page.waitForTimeout(300);
  assert.ok(asked > 0, "the link is tried again");
});

await scenario("an audio the page cannot hold is loaded from its address", {
  toolResult: result(audio({ full: "data:audio/flac;base64,AAAA" })),
}, async ({ app }) => {
  await heard(app);
  assert.equal(await app.locator("#message").isVisible(), false);
});

await scenario("a video after an audio has its screen back", { toolResult: result(audio()) }, async ({ page, app }) => {
  await heard(app);
  await page.evaluate((r) => window.sendResult(r), result(config()));
  await ready(app);
  assert.equal(await app.locator("#big-play").isVisible(), true);
  assert.ok((await app.locator("#screen").boundingBox()).height > 300);
  assert.equal((await state(app)).loop, true);
  // And an audio after a video whose controls had stepped aside shows its own.
  await app.locator("#screen").evaluate((screen) => screen.classList.add("idle"));
  await page.evaluate((r) => window.sendResult(r), result(audio()));
  await heard(app);
  await app.locator("#screen:not(.idle)").waitFor();
  const { muted, loop } = await state(app);
  assert.deepEqual([muted, loop], [false, false]);
});

// ----- The comparison -----

const pictures = (extra = {}) => ({
  version: 1, kind: "compare", title: "Upscale 2x", subtitle: "4x-UltraSharp", items: [
    { src: `${ORIGIN}/small.png`, label: "Original", meta: "80 × 80", width: 80, height: 80 },
    { src: `${ORIGIN}/large.png`, label: "Upscale 2x", meta: "160 × 160", width: 160, height: 160, filename: "upscale.png", download: `${ORIGIN}/large.png?download=1` },
  ], ...extra,
});
const loaded = (app, count) => app.locator(".cmp-cell img").evaluateAll(
  (images, n) => images.length === n && images.every((i) => i.complete && i.naturalWidth > 0), count);
const waitLoaded = async (app, count = 2) => {
  for (let i = 0; i < 50 && !(await loaded(app, count)); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(await loaded(app, count), "the pictures loaded");
};
const OWUI_CSP = `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src ${"http://127.0.0.1:*"}`;

// Whatever the system prefers, the chat's theme decides, or the browser paints the frame opaque.
for (const [theme, system] of [["light", "dark"], ["dark", "light"]]) {
  await scenario(`a ${theme} chat on a ${system} system shows behind a line of words`, {
    sandbox: true, csp: OWUI_CSP, scheme: theme, context: { theme }, toolResult: { isError: true, content: [{ type: "text", text: "gone" }] },
  }, async ({ page, app }) => {
    await page.emulateMedia({ colorScheme: system });
    await app.locator("#status").filter({ hasText: "gone" }).waitFor();
    await app.locator(`html[data-theme=${theme}]`).waitFor();
    const pixel = (x) => page.screenshot({ clip: { x, y: 5, width: 1, height: 1 } });
    assert.ok((await pixel(600)).equals(await pixel(900)), "the chat's own background, inside the frame as outside it");
  });
}

await scenario("compares two pictures with a slider", { sandbox: true, csp: OWUI_CSP, toolResult: result(pictures()) }, async ({ page, app }) => {
  await waitLoaded(app);
  assert.equal(await app.locator("#app").isHidden(), true, "the player stays hidden");
  assert.deepEqual(await app.locator("#compare .cmp-tag").allTextContents(), ["1Original80 × 80", "2Upscale 2x160 × 160"]);
  assert.equal(await app.locator("#compare .cmp-title").textContent(), "Upscale 2x");
  // Square pictures in a 700 px frame: the screen stops at 560 px, with the pictures in the middle of it.
  const card = await app.locator("#compare").boundingBox();
  const screen = await app.locator("#compare .cmp-screen").boundingBox();
  assert.ok(Math.abs(screen.height - 560) <= 1 && card.width === 700, `card ${card.width}, screen ${screen.height}`);
  const shown = await app.locator("#compare .cmp-layer img").first().boundingBox();
  assert.ok(Math.abs(shown.width - 560) <= 3 && Math.abs(shown.x + shown.width / 2 - 350) <= 2, `picture ${JSON.stringify(shown)}`);
  const last = (await page.evaluate(() => window.sizes)).at(-1);
  assert.equal(last.width, 700, "the frame keeps its width");
  assert.ok(last.height > 600 && last.height < 660, `size ${JSON.stringify(last)}`);
  // The slider: dragging its handle shows more of the second picture.
  const handle = app.locator("#compare .cmp-handle");
  const knob = await handle.boundingBox();
  await page.mouse.move(knob.x + knob.width / 2, knob.y + knob.height / 2);
  await page.mouse.down();
  await page.mouse.move(shown.x + shown.width * 0.25, knob.y + knob.height / 2, { steps: 4 });
  await page.mouse.up();
  const value = Number(await handle.getAttribute("aria-valuenow"));
  assert.ok(value > 15 && value < 35, `split ${value}`);
  // A click on the dark beside the pictures leaves the divider where it is.
  await page.mouse.click(shown.x - 30, knob.y + 60);
  assert.equal(Number(await handle.getAttribute("aria-valuenow")), value);
  await page.mouse.click(shown.x + shown.width * 0.75, knob.y + 60);
  assert.ok(Math.abs(Number(await handle.getAttribute("aria-valuenow")) - 75) <= 2, "a click on them moves it");
  // No download capability: no Download button; Open asks which picture.
  assert.equal(await app.locator("#compare .cmp-act .ghost").count(), 0);
});

await scenario("a comparison fills the window, and comes back by its button and by Escape", {
  capabilities: { openLinks: {}, downloadFile: {} }, modes: ["inline", "fullscreen"], toolResult: result(pictures()),
}, async ({ page, app }) => {
  await waitLoaded(app);
  const before = await app.locator("#compare").boundingBox();
  const button = app.locator("#compare .cmp-full");
  await button.focus();
  await page.keyboard.press("Enter");
  await app.locator("body.full").waitFor();
  assert.ok((await app.locator("#compare .cmp-screen").boundingBox()).height > 700, "the pictures use the window");
  assert.equal(await button.getAttribute("aria-label"), "Leave full window");
  assert.equal(await button.evaluate((b) => b === document.activeElement), true, "focus stays on the button");
  await page.keyboard.press("Enter");
  await app.locator("body:not(.full)").waitFor();
  assert.deepEqual(await app.locator("#compare").boundingBox(), before, "back to its size");
  await button.click();
  await app.locator("body.full").waitFor();
  await page.keyboard.press("Escape");
  await app.locator("body:not(.full)").waitFor();
  assert.deepEqual(await calls(page, "ui/request-display-mode"), ["fullscreen", "inline", "fullscreen", "inline"].map((mode) => ({ mode })));
});

await scenario("a grid fills the window too, and a pair opened there leads back to it", {
  modes: ["inline", "fullscreen"], width: 360, toolResult: result(pictures({ items: [...pictures().items, { src: `${ORIGIN}/wide.png`, label: "Wide" }] })),
}, async ({ app }) => {
  await waitLoaded(app, 3);
  const button = app.locator("#compare .cmp-full");
  const hint = await app.locator("#compare .cmp-hint").boundingBox();
  assert.ok(hint.x + hint.width < (await button.boundingBox()).x, "the hint leaves room for the button");
  await app.locator("#compare .cmp-cell").nth(0).click();
  await app.locator("#compare .cmp-cell").nth(1).click();
  await button.click();
  await app.locator("body.full").waitFor();
  await app.locator("#compare .cmp-chip").first().click();
  await app.locator("#compare .cmp-hint").waitFor();
  await button.click();
  await app.locator("body:not(.full)").waitFor();
});

await scenario("a gallery's picture fills the window, and going back to the grid leaves it", {
  modes: ["inline", "fullscreen"], toolResult: result({ ...pictures(), kind: "gallery" }),
}, async ({ app }) => {
  await app.locator(".gal-tile").first().click();
  await app.locator(".cmp-full:visible").click();
  await app.locator("body.full").waitFor();
  await app.locator(".cmp-chip:visible").first().click();
  await app.locator("body:not(.full)").waitFor();
  await app.locator(".gal-tile").first().waitFor();
});

await scenario("a comparison offers no full window where the chat does not", { toolResult: result(pictures()) }, async ({ app }) => {
  await waitLoaded(app);
  assert.equal(await app.locator("#compare .cmp-full").count(), 0);
});

// Two pictures with no mode in the config: the page chooses how they open, once.
const tall = (sized) => pictures({ items: ["Before", "After"].map((label) => ({ src: `${ORIGIN}/tall.png`, label, ...(sized ? { width: 70, height: 90 } : {}) })) });
const pressed = (app) => app.locator("#compare .cmp-modes button[aria-pressed=true]").textContent();
for (const sized of [true, false]) {
  await scenario(`tall pictures ${sized ? "with" : "without"} a size open side by side, filling a wide chat`, { width: 860, toolResult: result(tall(sized)) }, async ({ page, app }) => {
    await waitLoaded(app);
    await app.locator("#compare .cmp-modes button[aria-pressed=true]", { hasText: "Side by side" }).waitFor();
    const [one, two] = await app.locator("#compare .cmp-cell img").evaluateAll((images) => images.map((i) => parseFloat(i.style.width)));
    assert.ok(one > 420 && one === two, `the pictures fill the frame: ${one}, ${two}`);
    // The chat gets narrower: the view stays the one the user is looking at.
    await page.locator("#app").evaluate((frame) => { frame.style.width = "400px"; });
    await page.waitForTimeout(200);
    assert.equal(await pressed(app), "Side by side");
    await app.locator("#compare .cmp-modes button").first().click();
    await app.locator("#compare .cmp-handle").waitFor();
  });
}

for (const [where, options] of [["in a narrow chat", { width: 400, toolResult: result(tall(true)) }],
  ["when the server asks for it", { width: 860, toolResult: result({ ...tall(true), mode: "slider" }) }]]) {
  await scenario(`tall pictures open on the slider ${where}`, options, async ({ app }) => {
    await waitLoaded(app);
    await app.locator("#compare .cmp-handle").waitFor();
  });
}

await scenario("the texts of a tall picture take the frame's width on the slider too", {
  width: 860, toolResult: result({ ...tall(true), mode: "slider", items: tall(true).items.map((item) => ({ ...item, details: [{ title: "Prompt", text: "a cat" }, { title: "Settings", text: "steps 20" }] })) }),
}, async ({ app }) => {
  await waitLoaded(app);
  assert.ok((await app.locator("#compare .cmp-layer img").first().boundingBox()).width < 440, "the pictures are narrow");
  await app.locator("#compare .det-open").click();
  await app.locator("#compare .det-panel.on").waitFor();
  assert.ok((await app.locator("#compare .det-panel").boundingBox()).width > 855, "the panel is as wide as the frame");
  assert.equal(await app.locator("#compare .det-tabs.over-l, #compare .det-tabs.over-r").count(), 0, "every tab is in view");
});

await scenario("a grid of tall pictures keeps them next to each other", {
  width: 860, toolResult: result(pictures({ items: [1, 2, 3, 4].map((n) => ({ src: `${ORIGIN}/tall.png`, label: `Seed ${n}`, width: 70, height: 90 })) })),
}, async ({ app }) => {
  await waitLoaded(app, 4);
  const [one, two] = await app.locator("#compare .cmp-cell img").evaluateAll((images) => images.map((i) => i.getBoundingClientRect().toJSON()));
  assert.ok(two.left - one.right < 6, `gap ${two.left - one.right}`);
  assert.ok(Math.abs(one.left - (860 - two.right)) <= 3, "in the middle of the frame");
});

await scenario("keeps the controls whole beside tall pictures", { width: 420, toolResult: result(pictures({ items: [
  { src: `${ORIGIN}/small.png`, label: "A", width: 40, height: 160 },
  { src: `${ORIGIN}/large.png`, label: "B", width: 40, height: 160 },
], mode: "slider" })) }, async ({ app }) => {
  await waitLoaded(app);
  const card = await app.locator("#compare").boundingBox();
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
  assert.deepEqual(download.contents, [{ type: "resource_link", uri: `${ORIGIN}/large.png?download=1`, name: "upscale.png", mimeType: "image/png" }]);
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

await scenario("a grid of five opens one, steps through them, and offers no comparison", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources, width: 760,
  toolResult: result(gallery(["small", "large", "wide", "cut", "small"].map((name, i) => byBytes(name, { label: `Seed ${i + 1}` })))),
}, async ({ page, app }) => {
  const tiles = app.locator("#gallery .gal-tile");
  await tiles.first().waitFor();
  assert.equal(await tiles.count(), 5);
  assert.equal(await tiles.first().evaluate((el) => el === document.activeElement), false, "a new grid takes no focus");
  assert.deepEqual(await app.locator("#gallery .gal-n").allTextContents(), ["1", "2", "3", "4", "5"]);
  assert.equal(await page.evaluate(() => window.calls.filter((c) => c.method === "resources/read").length), 0, "the grid shows thumbnails only");
  await tiles.nth(1).click();
  await fullRead(app, largeWidth);
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-subtitle").textContent(), "2 / 5");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-live").textContent(), "2: Seed 2, 2 / 5", "the opened picture is announced");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-screen").evaluate((el) => el === document.activeElement), true, "focus follows into the picture");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("ArrowRight");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-subtitle").textContent(), "3 / 5");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-tag .cmp-n").textContent(), "3");
  const next = app.locator('#gallery .gal-viewer button[aria-label="Next picture"]');
  await next.press("Enter");
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-subtitle").textContent(), "4 / 5");
  assert.equal(await next.evaluate((el) => el === document.activeElement), true, "focus stays on Next");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("Escape");
  await app.locator("#gallery .gal-sheet").waitFor();
  assert.equal(await app.locator("#gallery .gal-sheet button:not(.gal-tile)").count(), 0, "the grid has no buttons of its own");
  await tiles.nth(4).click();
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-subtitle").textContent(), "5 / 5");
});

await scenario("a whole picture sent along shows whole where the chat reads nothing, and the reason shows for one that is not", {
  sandbox: true, csp: APP_CSP, capabilities: { serverResources: {} }, resources, refuseReads: true, width: 760,
  toolResult: result(gallery([byBytes("large", { full: `data:image/png;base64,${fixture("large.png")}` }), byBytes("wide")])),
}, async ({ page, app }) => {
  await app.locator("#gallery .gal-tile").first().click();
  await fullRead(app, largeWidth);
  await page.waitForTimeout(300); // the read fails
  assert.equal(await app.locator("#gallery .gal-viewer .cmp-note").textContent(), "", "no reduced copy");
  await app.locator("#gallery .gal-viewer .cmp-screen").press("ArrowRight");
  const note = app.locator("#gallery .gal-viewer .cmp-note").filter({ hasText: "reduced copy" });
  await note.waitFor({ timeout: 9000 });
  assert.match(await note.getAttribute("title"), /read_failed/, "the reason shows on hover");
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
  await app.locator("#gallery .gal-tile").nth(1).click();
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

// The panel on its own, in a page of another app whose styles would break it if it leaned on the media page's.
const detailsScript = readFileSync(new URL("../../dist-embed/details.js", import.meta.url), "utf8");
await (async () => {
  const name = "the details panel works embedded in another page";
  const context = await browser.newContext({ viewport: { width: 600, height: 700 }, colorScheme: "light" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const file = join(work, "embedded.html");
  writeFileSync(file, `<!doctype html><html><head><style>
    *{box-sizing:border-box;min-width:0} button{background:#c00;border:3px solid #0c0;padding:9px}
    svg{width:40px;height:40px} :root{--line:red} .ghost,.row,.icon,.gap{display:none}
    #area{width:400px;height:360px;background:#123} #scr{width:200px;height:200px;background:#000}
  </style></head><body><div id="area"><div id="scr"></div><textarea id="tx"></textarea></div><div id="bar"></div>
  <script>${detailsScript}</script>
  <script>window.d = McpMediaDetails.attach(document.getElementById("area"), {screen: document.getElementById("scr"), locale: "pt-BR"});
  document.getElementById("bar").append(window.d.button);</script></body></html>`);
  try {
    await page.goto(pathToFileURL(file).href);
    const open = page.locator("#bar .det-open");
    assert.equal(await open.isHidden(), true, "nothing to show: no button");
    await page.evaluate(() => window.d.set([{ title: { en: "Prompt", "pt-BR": "Prompt" }, text: "a red fox" },
      { title: { en: "Settings", "pt-BR": "Parâmetros" }, fields: [{ label: { en: "Seed", "pt-BR": "Semente" }, value: "42" }] }]));
    assert.equal((await open.textContent()).trim(), "Prompt, Parâmetros");
    const icon = await open.locator("svg").boundingBox();
    assert.ok(Math.abs(icon.width - 16) < 1, `icon ${icon.width}`);
    await open.click();
    const panel = page.locator("#area .det-panel.on");
    await panel.waitFor();
    await page.waitForTimeout(450);
    const tabs = await page.locator(".det-tab").evaluateAll((all) => all.map((t) => t.getBoundingClientRect().toJSON()));
    assert.ok(tabs[0].right <= tabs[1].left + 0.5, "the tabs do not overlap");
    assert.notEqual(await page.locator(".det-tab").first().evaluate((t) => getComputedStyle(t).backgroundColor), "rgb(204, 0, 0)", "the page's button style stays out");
    assert.equal(await page.evaluate(() => window.d.owns(document.querySelector(".det-text"))), true);
    await page.keyboard.press("Escape");
    await page.locator("#area .det-panel").waitFor({ state: "hidden" });
    await open.click();
    await panel.waitFor();
    await page.locator("#tx").click();
    assert.equal(await page.evaluate(() => document.activeElement.id), "tx", "a press on a field outside the screen still reaches it");
    await page.evaluate(() => window.d.set([]));
    assert.equal(await open.isHidden(), true);
    await page.evaluate(() => window.d.destroy());
    assert.equal(await page.locator(".det-open, .det-panel").count(), 0);
    assert.equal(await page.locator("style#mcp-media-details").count(), 1);
    assert.deepEqual(errors, [], "the page raised errors");
    console.log(`ok   ${name}`);
  } catch (error) {
    failures++;
    console.log(`FAIL ${name}\n     ${String(error.message).split("\n").join("\n     ")}`);
  }
  await context.close();
})();

await browser.close();
server.close();
if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");
