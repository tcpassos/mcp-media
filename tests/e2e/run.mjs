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
    if (!/^[a-z]+\.webm$/.test(name)) throw new Error("no");
    body = readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
  } catch {
    response.writeHead(404).end();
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
  version: 1, kind: "video", src: `${ORIGIN}/clip.webm`, title: "Wan 2.2 · image to video", subtitle: "seed 264244520",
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
  assert.equal(await app.locator("#title").textContent(), "Wan 2.2 · image to video");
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

await browser.close();
server.close();
if (failures) {
  console.log(`${failures} failed`);
  process.exit(1);
}
console.log("all passed");
