/* Optional QA dependency: npm install --no-save playwright (outside the runtime).
   Run with a local server: node tests/browser.cjs [URL]
   CHROMIUM_PATH can select a preinstalled browser. Screenshots go to artifacts/.
   Uses actual key/mouse events and controlled animation timestamps, never state writes. */
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const url = process.argv[2] || "http://127.0.0.1:8000";
(async () => {
  fs.mkdirSync("artifacts", { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ["--no-sandbox", "--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1024, height: 640 },
  });
  const errors = [],
    remote = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("request", (r) => {
    if (/^https?:/.test(r.url()) && new URL(r.url()).hostname !== "127.0.0.1")
      remote.push(r.url());
  });
  await page.addInitScript(() => {
    let callbacks = [],
      time = performance.now();
    window.requestAnimationFrame = (fn) => callbacks.push(fn);
    window.__advance = (ms = 50) => {
      time += ms;
      const batch = callbacks;
      callbacks = [];
      for (const fn of batch) fn(time);
    };
  });
  await page.goto(url);
  await page.waitForFunction(() => window.Lanternfall);
  const step = async (n = 1, ms = 50) => {
    for (let i = 0; i < n; i++) await page.evaluate((ms) => __advance(ms), ms);
  };
  const capture = async (name) => page.screenshot({ path: `artifacts/${name}.png` });
  const snapshot = () => page.evaluate(() => Lanternfall.snapshot());
  const aimAt = async (x, y) => {
    const p = await page.evaluate(
      ([x, y]) => Lanternfall.project(x, y),
      [x, y],
    );
    await page.mouse.move(p.x, p.y);
  };
  await step();
  await capture("keeper-beam-title");
  await page.click("#select-open");
  await page.click('[data-level="vesper-01"]');
  await page.waitForFunction(() => window.Lanternfall);
  await page.click("#primary");
  await step(4);
  assert.equal((await snapshot()).state, "playing");
  await capture("keeper-beam-play-gold");
  // Pause freezes position, fuel, and the crossing clock.
  await page.keyboard.press("KeyP");
  const paused = await snapshot();
  await step(8);
  assert.equal((await snapshot()).fuel, paused.fuel);
  assert.equal((await snapshot()).elapsed, paused.elapsed);
  await page.keyboard.press("Escape");
  const platforms = await page.evaluate(() => LANTERN_LEVELS[0].platforms);
  let current = 0,
    jumping = false,
    lastFuel = 100,
    refills = 0,
    jumpLog = [],
    activeJump = null;
  await page.keyboard.down("KeyD");
  for (let frame = 0; frame < 500; frame++) {
    const s = await snapshot();
    if (s.state !== "playing") break;
    if (!activeJump && jumping) activeJump = { startY: platforms[current].y, apexY: s.player.y, airtime: 0 };
    if (activeJump) {
      activeJump.airtime += 0.05;
      activeJump.apexY = Math.max(activeJump.apexY, s.player.y);
    }
    if (jumping && s.player.x > platforms[current + 1].x - 0.45)
      await page.keyboard.up("KeyD");
    await aimAt(s.player.x + 5, s.player.y + 0.1);
    if (s.fuel > lastFuel + 0.1) refills++;
    lastFuel = s.fuel;
    if (
      !jumping &&
      current < platforms.length - 1 &&
      s.player.grounded &&
      s.player.x > platforms[current].x + platforms[current].width / 2 - 0.55
    ) {
      await page.keyboard.down("Space");
      jumping = true;
    }
    if (
      jumping &&
      s.player.grounded &&
      s.player.x > platforms[current].x + platforms[current].width / 2 + 0.1
    ) {
      current++;
      if (activeJump) {
        activeJump.apex = +(activeJump.apexY - activeJump.startY).toFixed(2);
        activeJump.airtime = +activeJump.airtime.toFixed(2);
        jumpLog.push(activeJump);
        activeJump = null;
      }
      jumping = false;
      await page.keyboard.up("Space");
      await page.keyboard.down("KeyD");
      console.log("Landed on island", current, "fireflies", s.collected);
    }
    await step();
  }
  const win = await snapshot();
  assert.equal(win.state, "complete");
  assert.equal(win.collected, 8);
  assert.equal(win.lives, 3);
  assert.equal(refills, 8);
  assert.equal(await page.locator(".chart.earned").count(), 3);
  await capture("keeper-beam-finish");
  console.log(
    "Full crossing:",
    win.elapsed.toFixed(2),
    "seconds; all eight refills; three charts",
  );
  await page.keyboard.up("KeyD");
  await page.keyboard.up("Space");
  assert.equal(await page.locator("#next-level").textContent(), "Next crossing →");
  await Promise.all([page.waitForURL(u => u.searchParams.get("level") === "vesper02"), page.click("#next-level")]);
  await page.waitForTimeout(120);
  assert.equal((await snapshot()).state,"playing");
  assert.equal((await snapshot()).lives, win.lives, "Next preserves the run's lives");
  await page.keyboard.press("Escape");
  await page.click("#next-level");
  assert.equal(await page.locator('[data-level="vesper02"]:not(:disabled)').count(),1);
  const selection = new URL(url); selection.searchParams.set("level","vesper-01");
  await page.goto(selection.href);
  await page.waitForFunction(() => window.Lanternfall);
  await page.click("#select-open");
  assert.equal(await page.locator('[data-level="vesper-01"]:not(:disabled)').count(),1);
  assert.equal(await page.locator('[data-level="ember01"]:disabled').count(),1);
  await page.click('[data-back]');
  await page.goto(url);
  await page.waitForFunction(() => window.Lanternfall);
  await step();
  await page.click("#primary");
  await step();
  // Walk just past the edge; a jump during coyote time must rise.
  await page.keyboard.down("KeyD");
  for (let i = 0; i < 100; i++) {
    const s = await snapshot();
    await aimAt(s.player.x + 5, s.player.y + 0.1);
    if (!s.player.grounded) break;
    await step(1, 10);
  }
  const edge = await snapshot();
  assert.equal(edge.player.grounded, false);
  assert.ok(edge.player.coyote > 0);
  await page.keyboard.down("Space");
  await step(2, 10);
  const heldJumpVy = (await snapshot()).player.vy;
  assert.ok(heldJumpVy > 0);
  const coyoteRemaining = edge.player.coyote;
  console.log("Coyote jump passed; window at edge:", coyoteRemaining.toFixed(3), "s");
  // Stop over first island, then buffer another jump shortly before touching down.
  await page.keyboard.up("Space");
  const releasedJumpVy = (await snapshot()).player.vy;
  assert.ok(releasedJumpVy < heldJumpVy * 0.6, "early release should shorten the hop");
  console.log("Variable jump release:", heldJumpVy.toFixed(2), "to", releasedJumpVy.toFixed(2), "m/s");
  let buffered = false,
    bounced = false;
  for (let i = 0; i < 200; i++) {
    const s = await snapshot();
    assert.equal(s.state, "playing");
    await aimAt(s.player.x + 5, s.player.y + 0.1);
    if (s.player.x > 4.8) await page.keyboard.up("KeyD");
    if (
      !buffered &&
      s.player.x > 4 &&
      s.player.vy < 0 &&
      s.player.y > 0.5 &&
      s.player.y < 0.85
    ) {
      await page.keyboard.down("Space");
      buffered = true;
    }
    if (buffered && s.player.vy > 0) {
      bounced = true;
      break;
    }
    await step(1, 10);
  }
  assert.ok(bounced, "buffered jump should fire on landing");
  console.log("Jump buffering passed");
  await page.keyboard.up("Space");
  // Aim away: previously lit stone must ghost and cease supporting the keeper.
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.keyboard.down("KeyD");
    for (let i = 0; i < 120; i++) {
      const s = await snapshot();
      if (s.state !== "playing") break;
      await aimAt(s.player.x, s.player.y + 10);
      await step();
    }
    await page.keyboard.up("KeyD");
    const s = await snapshot();
    console.log("Death attempt",attempt,{state:s.state,lives:s.lives,player:s.player,fuel:s.fuel});
    assert.equal(s.lives, 2 - attempt);
    assert.equal(s.state, attempt === 2 ? "gameover" : "dead");
    if (attempt < 2) {
      await page.click("#primary");
      await step();
    }
  }
  await capture("keeper-beam-gameover");
  await page.click("#primary");
  await step();
  assert.equal((await snapshot()).lives, 3);
  assert.equal((await snapshot()).fuel > 99, true);
  await page.setViewportSize({ width: 800, height: 1000 });
  await page.waitForTimeout(50);
  await step();
  assert.deepEqual(
    await page.evaluate(() => ({
      w: document.querySelector("canvas").clientWidth,
      h: document.querySelector("canvas").clientHeight,
    })),
    { w: 800, h: 1000 },
  );
  await page.screenshot({ path: "artifacts/keeper-beam-portrait.png" });
  assert.deepEqual(errors, []);
  assert.deepEqual(remote, []);
  fs.writeFileSync(
    "artifacts/keeper-beam-vesper-qa.json",
    JSON.stringify(
      {
        url,
        win,
        refills,
        coyote: true,
        buffer: true,
        gameover: true,
        retry: true,
        jumpLog,
        coyoteWindowAtEdge: coyoteRemaining,
        earlyRelease: { heldVy: heldJumpVy, releasedVy: releasedJumpVy },
        resize: true,
        errors,
        remote,
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: win, fuel, pause, coyote, buffer, ghost fall, three lives, retry, resize, zero errors/network dependencies",
  );
  console.log("Jump feel log (apex / airtime):", jumpLog);
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
