// Touch QA uses Chromium CDP touch points because Playwright's touchscreen.tap()
// cannot hold a pointer or keep two fingers down across controlled game frames.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2] || 'http://127.0.0.1:8000';

(async () => {
  fs.mkdirSync('artifacts', { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'],
  });
  const touchContext = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true,
    deviceScaleFactor: 1,
  });
  const page = await touchContext.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => {
    let callbacks = [], time = performance.now();
    window.requestAnimationFrame = fn => callbacks.push(fn);
    window.__advance = (ms = 50) => {
      time += ms;
      const batch = callbacks; callbacks = [];
      batch.forEach(fn => fn(time));
    };
  });
  const cdp = await touchContext.newCDPSession(page);
  const step = async (n = 1, ms = 50) => {
    for (let i = 0; i < n; i++) await page.evaluate(ms => __advance(ms), ms);
  };
  const snap = () => page.evaluate(() => Lanternfall.snapshot());
  const point = async selector => page.locator(selector).evaluate(el => {
    const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  const points = list => list.map(p => ({ ...p, radiusX: 1, radiusY: 1, force: 1 }));
  const down = async (id, p, active = []) => cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart', touchPoints: points([...active, { ...p, id }]),
  });
  const move = async active => cdp.send('Input.dispatchTouchEvent', {
    type: 'touchMove', touchPoints: points(active),
  });
  const up = async (id, active = []) => cdp.send('Input.dispatchTouchEvent', {
    type: 'touchEnd', touchPoints: points(active),
  });
  const tap = async (selector, id = 1) => {
    await down(id, await point(selector));
    await up(id);
  };
  const open = async () => {
    await page.goto(base);
    await page.waitForFunction(() => window.Lanternfall);
    await step();
    assert.equal(await page.locator('body').evaluate(el => el.classList.contains('touch')), true,
      'coarse-pointer context adds touch mode');
  };
  const start = async () => {
    await page.click('#primary'); await step(3);
    assert.equal((await snap()).state, 'playing');
    assert.equal(await page.locator('#touch-controls').isVisible(), true);
  };

  await open();
  await page.screenshot({ path: 'artifacts/touch-title-390.png' });
  assert.match(await page.locator('#instructions').innerText(), /DRAG.*AIM LIGHT/s);
  await start();

  const dimensions = await page.evaluate(() => {
    const box = el => { const r = el.getBoundingClientRect(); return { x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height }; };
    return {
      controls: [...document.querySelectorAll('#touch-controls button')].map(box),
      hud: box(document.querySelector('#hud')),
      footer: box(document.querySelector('#play-footer')),
      pause: box(document.querySelector('#pause-button')),
      mute: box(document.querySelector('#mute-button')),
      clock: box(document.querySelector('#clock')),
    };
  });
  assert.ok(dimensions.controls.every(r => Math.min(r.width, r.height) >= 64), JSON.stringify(dimensions));
  assert.ok(dimensions.controls.find((_,i) => i === 3).width >= 84, 'jump target is at least 84px wide');
  for (let i = 0; i < dimensions.controls.length; i++) {
    const a = dimensions.controls[i];
    assert.ok(a.y > dimensions.hud.bottom, 'controls stay below HUD');
    assert.ok(a.bottom < dimensions.footer.y, 'controls stay above footer and clock');
    assert.ok(a.right < dimensions.pause.x || a.x > dimensions.pause.right || a.bottom < dimensions.pause.y || a.y > dimensions.pause.bottom,
      'controls do not overlap pause');
    assert.ok(a.right < dimensions.mute.x || a.x > dimensions.mute.right || a.bottom < dimensions.mute.y || a.y > dimensions.mute.bottom,
      'controls do not overlap mute');
    for (let j = i + 1; j < dimensions.controls.length; j++) {
      const b = dimensions.controls[j];
      assert.ok(a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y,
        'touch targets do not overlap');
    }
  }
  assert.ok(dimensions.pause.width >= 44 && dimensions.pause.height >= 44);
  assert.ok(dimensions.clock.x >= dimensions.footer.x && dimensions.clock.right <= dimensions.footer.right);
  assert.ok(await page.locator('#game').evaluate(el => getComputedStyle(el).touchAction) === 'none');
  for (const b of await page.locator('#touch-controls button').all())
    assert.equal(await b.evaluate(el => getComputedStyle(el).touchAction), 'none');

  const x0 = (await snap()).player.x;
  await down(1, await point('#touch-left'));
  await step(10);
  const xLeft = (await snap()).player.x;
  await up(1); await step(1);
  assert.ok(xLeft < x0 - 1, `held left moves left: ${x0} -> ${xLeft}`);
  console.log('Passed held left movement', x0.toFixed(2), '->', xLeft.toFixed(2));

  await open(); await start();
  const xRight0 = (await snap()).player.x;
  await down(1, await point('#touch-right'));
  await step(10);
  const xRight = (await snap()).player.x;
  await up(1); await step();
  assert.ok(xRight > xRight0 + 1, `held right moves right: ${xRight0} -> ${xRight}`);
  console.log('Passed held right movement', xRight0.toFixed(2), '->', xRight.toFixed(2));

  // Release after two 50 ms frames for the short jump, then compare with a full hold.
  await open(); await start();
  const shortStart = (await snap()).player.y;
  await down(1, await point('#touch-jump')); await step(2);
  const shortVelocityBeforeRelease = (await snap()).player.vy;
  assert.ok(shortVelocityBeforeRelease > 0, 'pointerdown sets the buffered keyboard jump path');
  await up(1);
  const shortVelocityAfterRelease = (await snap()).player.vy;
  assert.ok(shortVelocityAfterRelease < shortVelocityBeforeRelease * .6,
    'early pointerup applies the same 0.48 jump cut as keyboard keyup');
  let shortApex = shortStart;
  for (let i=0;i<24;i++) { await step(); shortApex = Math.max(shortApex,(await snap()).player.y); }
  assert.ok(shortApex > shortStart, 'tap jump leaves the ground');
  console.log('Passed buffered tap and early-release cut; short apex', (shortApex-shortStart).toFixed(2));

  await open(); await start();
  const fullStart = (await snap()).player.y;
  await down(1, await point('#touch-jump')); let fullApex = fullStart;
  for (let i=0;i<14;i++) { await step(); fullApex=Math.max(fullApex,(await snap()).player.y); }
  await up(1);
  assert.ok(fullApex > shortApex + .65,
    `full hold reaches higher apex than early release (${fullApex} vs ${shortApex})`);
  console.log('Passed short/full jump apex comparison', (shortApex-fullStart).toFixed(2), 'vs', (fullApex-fullStart).toFixed(2));

  await open(); await start();
  const colorStart = await snap();
  const drainRate = (await page.evaluate(() => Lanternfall.levelData())).fuel.drain;
  await tap('#touch-colour'); await step();
  assert.equal((await snap()).lanternColor, 'teal');
  assert.equal((await page.locator('#lantern-color').textContent()).trim(), 'TEAL');
  assert.equal((await page.locator('#touch-colour .color-indicator').textContent()).trim(), 'TEAL');
  assert.equal(await page.locator('#touch-colour .color-indicator').getAttribute('data-color'), 'teal');
  const tealSwatch = await page.locator('#touch-colour .color-indicator').evaluate(el => getComputedStyle(el).color);
  assert.notEqual(tealSwatch, 'rgb(255, 201, 40)');
  await tap('#touch-colour');
  assert.equal((await snap()).lanternColor, 'teal', 'rapid colour tap inside cooldown is ignored');
  const colorNow = await snap();
  assert.ok(Math.abs((colorStart.fuel - colorNow.fuel) - (colorNow.elapsed - colorStart.elapsed) * drainRate) < 1e-6,
    'colour switching adds no fuel cost beyond ordinary time-based drain');
  await step(11);
  await tap('#touch-colour'); await step();
  assert.equal((await snap()).lanternColor, 'rose');
  assert.equal((await page.locator('#lantern-color').textContent()).trim(), 'ROSE');
  assert.equal(await page.locator('#touch-colour .color-indicator').getAttribute('data-color'), 'rose');
  assert.equal(await page.locator('#touch-colour .color-indicator').evaluate(el => getComputedStyle(el).color), 'rgb(255, 67, 135)');
  console.log('Passed GOLD → TEAL → ROSE, matching HUD swatch, cooldown and zero fuel cost');

  await open(); await start();
  const beforeAim = await snap();
  // On a narrow phone viewport the spawn is briefly outside the initial camera
  // framing while it eases toward the keeper. Drag from the playfield center to
  // a high on-screen point so the resulting upward aim is unambiguous.
  await down(1, {x: 320, y: 440});
  await move([{x: 195, y: 110, id: 1}]); await step(2);
  const dragged = await snap();
  assert.ok(dragged.pool.y > beforeAim.pool.y + 1,
    `drag aims the lantern toward the high touch point: ${JSON.stringify({before:beforeAim.pool,after:dragged.pool})}`);
  await up(1); await step();
  const fallback = await snap();
  assert.ok(fallback.pool.x > fallback.player.x + 2, 'ended drag restores forward-facing auto-aim');
  assert.ok(Math.abs((fallback.pool.y - fallback.player.y) - .2) < .35, 'fallback keeps the existing slight downward angle');
  console.log('Passed drag aim and forward auto-aim fallback');

  // The core phone gesture: maintain a right pointer while a second finger taps jump.
  await open(); await start();
  const multiStart = (await snap()).player.x;
  const rightPoint = await point('#touch-right'), jumpPoint = await point('#touch-jump');
  await down(1, rightPoint); await step(1);
  await down(2, jumpPoint, [{...rightPoint,id:1}]); await step(5);
  const simultaneous = await snap();
  assert.ok(simultaneous.player.x > multiStart + .5, 'right remains held while the second pointer jumps');
  assert.ok(simultaneous.player.y > .2 && simultaneous.player.vy > 0, 'second pointer launches jump while moving');
  await up(2, [{...rightPoint,id:1}]); await step(2);
  assert.ok((await snap()).player.x > simultaneous.player.x, 'right continues after jump pointer lifts');
  await up(1); await step();
  console.log('Passed multi-touch right + jump', multiStart.toFixed(2), '->', simultaneous.player.x.toFixed(2));
  await page.screenshot({ path: 'artifacts/touch-play-390.png' });

  await tap('#pause-button');
  assert.equal((await snap()).state, 'paused', 'touch can tap pause');
  console.log('Passed 44px pause tap target');
  assert.deepEqual(errors, []);
  await touchContext.close();

  const desktopContext = await browser.newContext({
    viewport: { width: 1024, height: 640 }, hasTouch: false,
  });
  const desktop = await desktopContext.newPage();
  desktop.on('pageerror', e => errors.push(e.message));
  desktop.on('console', m => { if(m.type()==='error') errors.push(m.text()); });
  await desktop.addInitScript(() => {
    let callbacks=[],time=performance.now();
    window.requestAnimationFrame=fn=>callbacks.push(fn);
    window.__advance=(ms=50)=>{time+=ms;const batch=callbacks;callbacks=[];batch.forEach(fn=>fn(time));};
  });
  await desktop.goto(base); await desktop.waitForFunction(()=>window.Lanternfall); await desktop.evaluate(()=>__advance());
  assert.equal(await desktop.locator('body').evaluate(el=>el.classList.contains('touch')),false);
  assert.equal(await desktop.locator('#touch-controls').isVisible(),false,'touch buttons stay hidden on desktop');
  await desktop.screenshot({ path: 'artifacts/touch-play-1024.png' });
  await desktop.click('#primary'); await desktop.evaluate(()=>__advance());
  assert.equal((await desktop.evaluate(()=>Lanternfall.snapshot())).state,'playing');
  assert.equal(await desktop.locator('#touch-controls').isVisible(),false);
  assert.deepEqual(errors, []);
  console.log('Passed desktop 1024x640: controls hidden and keyboard/mouse mode remains active');
  await desktopContext.close();
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
