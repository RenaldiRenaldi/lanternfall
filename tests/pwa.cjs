/* PWA install, precache, offline reload, and file:// registration-guard checks. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const base = new URL(process.argv[2] || "http://127.0.0.1:8000/");
const baseUrl = base.href.endsWith("/") ? base : new URL(`${base.href}/`);
const expectedPrecache = [
  "index.html",
  "style.css",
  "vendor/three.min.js",
  "levels/bundle.js",
  "game.js",
  "manifest.json",
  "icons/lantern-192.png",
  "icons/lantern-512.png",
  "icons/lantern-maskable-512.png",
];

(async () => {
  fs.mkdirSync("artifacts", { recursive: true });

  const manifestResponse = await fetch(new URL("manifest.json", baseUrl));
  assert.equal(manifestResponse.status, 200, "manifest is served successfully");
  assert.match(
    manifestResponse.headers.get("content-type") || "",
    /^application\/json(?:\s*;|$)/i,
    "manifest is served with a JSON content type",
  );
  const manifest = await manifestResponse.json();
  assert.equal(manifest.name, "REY");
  assert.equal(manifest.short_name, "REY");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.orientation, "any");
  assert.equal(manifest.theme_color, "#0B1026");
  assert.equal(manifest.background_color, "#0B1026");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(
    manifest.description,
    "A tiny night platformer. Aim your lantern. Make stone real. Reach the lighthouse.",
  );
  assert.equal(manifest.icons.length, 3);
  for (const icon of manifest.icons) {
    const file = path.resolve(__dirname, "..", icon.src);
    assert.ok(fs.existsSync(file), `icon exists: ${icon.src}`);
    const png = fs.readFileSync(file);
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a", `${icon.src} is PNG`);
    const dimensions = icon.sizes.split("x").map(Number);
    assert.equal(png.readUInt32BE(16), dimensions[0], `${icon.src} width matches manifest`);
    assert.equal(png.readUInt32BE(20), dimensions[1], `${icon.src} height matches manifest`);
    assert.equal(icon.type, "image/png");
  }
  assert.ok(manifest.icons.some((icon) => icon.purpose === "maskable"));
  console.log("PASS manifest fields, JSON content type, and PNG icon dimensions");

  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
  const errors = [];
  const failedRequests = [];
  const requests = [];
  const remoteRequests = [];
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "http:" || url.protocol === "https:") {
      if (url.origin !== baseUrl.origin) remoteRequests.push(url.href);
      else requests.push(url.pathname);
    }
  });
  page.on("requestfailed", (request) => {
    failedRequests.push({ url: request.url(), error: request.failure()?.errorText });
  });

  const firstStart = Date.now();
  await page.goto(baseUrl.href, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.Lanternfall?.snapshot().render.calls > 0, null, { timeout: 10000 });
  const firstFrameMs = Date.now() - firstStart;
  assert.ok(firstFrameMs < 10000, `first frame renders under 10 seconds (${firstFrameMs} ms)`);
  await page.screenshot({ path: "artifacts/pwa-title-390.png" });

  await page.evaluate(() => navigator.serviceWorker.ready);
  const registration = await page.evaluate(async () => {
    const reg = await navigator.serviceWorker.ready;
    return { active: reg.active?.state, scriptURL: reg.active?.scriptURL };
  });
  assert.equal(registration.active, "activated");
  assert.ok(registration.scriptURL.endsWith("/sw.js"));

  // A second online navigation makes the newly installed worker control this page.
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === "activated");
  await page.waitForFunction(() => window.Lanternfall?.snapshot().render.calls > 0, null, { timeout: 10000 });

  const cacheCheck = await page.evaluate(async (expected) => {
    const names = await caches.keys();
    const cache = await caches.open("lanternfall-v2-depth");
    const present = {};
    for (const item of expected) {
      const url = new URL(item, location.href).href;
      present[item] = Boolean(await cache.match(url));
    }
    return { names, present, controlled: Boolean(navigator.serviceWorker.controller) };
  }, expectedPrecache);
  assert.ok(cacheCheck.names.includes("lanternfall-v2-depth"));
  assert.equal(cacheCheck.controlled, true);
  for (const [asset, found] of Object.entries(cacheCheck.present)) {
    assert.equal(found, true, `precache contains ${asset}`);
  }

  const observed = new Set(requests);
  const requiredPageRequests = [
    new URL("style.css", baseUrl).pathname,
    new URL("vendor/three.min.js", baseUrl).pathname,
    new URL("levels/bundle.js", baseUrl).pathname,
    new URL("game.js", baseUrl).pathname,
  ];
  for (const asset of requiredPageRequests) {
    assert.ok(observed.has(asset), `network log observed ${asset}`);
  }
  console.log("PASS service worker activates, controls the page, and precaches every required file");
  console.log("Online local request log:", [...observed].sort());

  await page.locator("#primary").click();
  await page.waitForFunction(() => window.Lanternfall?.snapshot().state === "playing");
  await page.waitForFunction(() => window.Lanternfall?.snapshot().render.calls > 0);
  await page.screenshot({ path: "artifacts/pwa-play-390.png" });
  const onlineState = await page.evaluate(() => Lanternfall.snapshot());
  assert.equal(onlineState.state, "playing");

  const failedBeforeOffline = failedRequests.length;
  await context.setOffline(true);
  const offlineStart = Date.now();
  await page.reload({ waitUntil: "domcontentloaded", timeout: 10000 });
  await page.waitForFunction(() => window.Lanternfall?.snapshot().render.calls > 0, null, { timeout: 10000 });
  const offlineFirstFrameMs = Date.now() - offlineStart;
  const offlineState = await page.evaluate(() => Lanternfall.snapshot());
  assert.equal(offlineState.render.calls > 0, true);
  assert.equal(offlineState.state, "title");
  assert.deepEqual(failedRequests.slice(failedBeforeOffline), [], "offline reload has zero failed requests");
  await page.screenshot({ path: "artifacts/pwa-offline-title-390.png" });
  await page.locator("#primary").click();
  await page.waitForFunction(() => window.Lanternfall?.snapshot().state === "playing");
  const offlinePlay = await page.evaluate(() => Lanternfall.snapshot());
  assert.ok(offlinePlay.render.calls > 0);
  await page.screenshot({ path: "artifacts/pwa-offline-play-390.png" });
  assert.deepEqual(errors, []);
  assert.deepEqual(remoteRequests, []);
  console.log("PASS offline navigation and game render", {
    firstFrameMs,
    offlineFirstFrameMs,
    offlineRender: offlinePlay.render,
    failedRequests: failedRequests.slice(failedBeforeOffline),
    remoteRequests,
  });

  // The local-file mode must continue to run without attempting SW registration.
  const fileContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const filePage = await fileContext.newPage();
  const fileErrors = [];
  filePage.on("pageerror", (error) => fileErrors.push(error.message));
  filePage.on("console", (message) => {
    if (message.type() === "error") fileErrors.push(message.text());
  });
  await filePage.goto(pathToFileURL(path.resolve(__dirname, "..", "index.html")).href);
  await filePage.waitForFunction(() => window.Lanternfall?.snapshot().render.calls > 0, null, { timeout: 10000 });
  assert.equal(await filePage.evaluate(() => location.protocol), "file:");
  assert.deepEqual(fileErrors, [], "file:// registration guard produces no page errors");
  await fileContext.close();
  await context.close();
  await browser.close();
  console.log("PASS file:// play remains error-free; phone screenshots saved under artifacts/pwa-*");
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
