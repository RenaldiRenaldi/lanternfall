// Optional Playwright smoke test: direct file://, network disabled, real animation frames.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    offline: true,
  });
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.addInitScript(() => {
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(...args) {
        super(...args);
        window.__audio = this;
        window.__oscillators = 0;
      }
      createOscillator() {
        window.__oscillators++;
        return super.createOscillator();
      }
    };
  });
  require("node:fs").mkdirSync("artifacts", { recursive: true });
  const start = Date.now();
  await page.goto(
    require("node:url").pathToFileURL(
      require("node:path").resolve("index.html"),
    ).href,
  );
  await page.waitForFunction(
    () => window.Lanternfall?.snapshot().render.calls > 0,
  );
  const startup = Date.now() - start;
  assert.ok(startup < 10000, `first frame must render within 10 seconds (measured ${startup} ms)`);
  const firstFrameMemory = await page.evaluate(() => ({
    jsHeapBytes: performance.memory?.usedJSHeapSize ?? null,
    renderer: Lanternfall.snapshot().render,
  }));
  assert.ok(firstFrameMemory.jsHeapBytes < 50 * 1024 * 1024, "first-frame JS heap must remain below 50 MB");
  await page.screenshot({ path: "artifacts/keeper-beam-offline-title.png" });
  await page.click("#primary");
  await page.waitForTimeout(200);
  await page.keyboard.down("KeyD");
  await page.waitForTimeout(240);
  await page.keyboard.down("Space");
  await page.waitForTimeout(150);
  await page.keyboard.up("Space");
  await page.keyboard.up("KeyD");
  const s = await page.evaluate(() => Lanternfall.snapshot());
  assert.equal(s.state, "playing");
  assert.ok(s.player.x > 0);
  assert.ok(s.player.y > 0);
  assert.ok(s.fuel < 100);
  const audio = await page.evaluate(() => ({
    state: __audio.state,
    oscillators: __oscillators,
  }));
  assert.equal(audio.state, "running");
  assert.ok(audio.oscillators >= 3);
  await page.keyboard.press("KeyQ");
  assert.equal((await page.evaluate(() => Lanternfall.snapshot())).lanternColor, "teal");
  await page.waitForFunction(() => Lanternfall.snapshot().switchCooldown <= 0);
  await page.keyboard.press("Digit3");
  assert.equal((await page.evaluate(() => Lanternfall.snapshot())).lanternColor, "rose");
  await page.waitForFunction(() => document.getElementById("lantern-color").textContent === "ROSE");
  assert.equal(await page.locator("#lantern-color").textContent(), "ROSE");
  // Both packed levels and generated sign textures must also load without HTTP.
  const ember = new URL(page.url()); ember.searchParams.set("level", "ember01");
  await page.goto(ember.href);
  await page.waitForFunction(() => window.Lanternfall?.snapshot().render.calls > 0);
  await page.click("#primary");
  await page.keyboard.press("KeyQ");
  await page.waitForTimeout(50);
  assert.equal((await page.evaluate(() => Lanternfall.snapshot())).level, "ember01");
  assert.equal((await page.evaluate(() => Lanternfall.snapshot())).lanternColor, "teal");
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(100);
  await page.screenshot({ path: "artifacts/keeper-beam-offline-1080p.png" });
  assert.deepEqual(errors, []);
  assert.deepEqual(requests, []);
  console.log(
    JSON.stringify(
      {
        offlineFirstRenderedFrameMs: startup,
        firstFrameMemory,
        realTimeMovement: s.player,
        offlineColorSwitching: true,
        emberRenderer: await page.evaluate(() => Lanternfall.snapshot().render),
        webAudio: audio,
        errors,
        networkRequests: requests,
        canvas: await page.evaluate(() => ({
          width: document.querySelector("canvas").clientWidth,
          height: document.querySelector("canvas").clientHeight,
        })),
      },
      null,
      2,
    ),
  );
  await browser.close();
})();
