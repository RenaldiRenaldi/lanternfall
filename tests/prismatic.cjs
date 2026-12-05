/* Real keyboard/mouse events and a controlled animation clock; read-only game snapshots. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2] || 'http://127.0.0.1:8000';
(async () => {
  fs.mkdirSync('artifacts', { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--no-sandbox', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  const errors = [], remote = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', r => { if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== new URL(base).origin) remote.push(r.url()); });
  await page.addInitScript(() => {
    let callbacks = [], time = performance.now();
    window.requestAnimationFrame = fn => callbacks.push(fn);
    window.__advance = (ms = 50) => { time += ms; const batch = callbacks; callbacks = []; batch.forEach(fn => fn(time)); };
  });
  const step = async (n = 1, ms = 50) => { for (let i = 0; i < n; i++) await page.evaluate(ms => __advance(ms), ms); };
  const snap = () => page.evaluate(() => Lanternfall.snapshot());
  const aim = async (x, y) => { const p = await page.evaluate(([x,y]) => Lanternfall.project(x,y), [x,y]); await page.mouse.move(p.x,p.y); };
  const capture = async name => page.screenshot({ path: `artifacts/${name}.png` });
  const aimAtWorld = async (x,y) => {
    const p = await page.evaluate(([x,y]) => Lanternfall.project(x,y),[x,y]);
    await page.mouse.move(p.x,p.y); await step();
  };
  // VESPER remains first; direct test selection keeps this prismatic fixture isolated.
  await page.goto(base+'?level=ember01');
  await page.waitForFunction(() => window.Lanternfall?.snapshot().level === 'ember01');
  await step(); await page.click('#primary'); await step();
  assert.equal((await snap()).level, 'ember01');
  const platforms = await page.evaluate(() => LANTERN_LEVELS.find(l=>l.id==='ember01').platforms);
  assert.equal(platforms.length, 6);
  // Q order, ignored cooldown inputs (including numeric keys), no queue, no fuel cost.
  let initial = await snap();
  for (const [key, expected] of [['KeyQ','teal'], ['KeyQ','rose'], ['KeyQ','gold']]) {
    await page.keyboard.press(key);
    assert.equal((await snap()).lanternColor, expected);
    assert.equal((await snap()).fuel, initial.fuel);
    await page.keyboard.press('KeyQ'); await page.keyboard.press('Digit2');
    assert.equal((await snap()).lanternColor, expected);
    await step();
    assert.equal(await page.locator('#lantern-color').textContent(), expected.toUpperCase());
    const light = (await snap()).light;
    const hue = { gold: 0xffc928, teal: 0x00edc2, rose: 0xff4387 }[expected];
    assert.deepEqual([light.beamTint, light.sourceTint, light.rimTint], [hue, hue, hue],
      'first rendered frame after Q must update beam, source and rim together');
    light.beamOrigin.forEach((v, i) => assert.ok(Math.abs(v-light.lanternPosition[i]) < .00001,
      'cone must start at actual transformed lantern, including keeper lean and scale'));
    await step(10);
    assert.equal((await snap()).lanternColor, expected, 'cooldown input must never queue');
    initial = await snap();
  }
  const select = async color => {
    const s = await snap();
    if (s.lanternColor === color) return;
    if (s.switchCooldown > 0) await step(Math.ceil(s.switchCooldown/.05)+1);
    await page.keyboard.press({gold:'Digit1',teal:'Digit2',rose:'Digit3'}[color]);
    await step();
    assert.equal((await snap()).lanternColor, color);
    assert.equal(await page.locator('#lantern-color').textContent(), color.toUpperCase());
  };
  // Cross a single gap, stopping on the next island; all movement is event driven.
  const cross = async index => {
    const p = platforms[index], next = platforms[index+1];
    let jumping = false;
    await page.keyboard.down('KeyD');
    for (let i=0; i<150; i++) {
      const s = await snap();
      if (s.state === 'complete' && index === platforms.length-2) {
        await page.keyboard.up('Space'); await page.keyboard.up('KeyD'); return s;
      }
      assert.equal(s.state, 'playing', JSON.stringify(s));
      await aim(s.player.x+5,s.player.y+.1);
      if (jumping && s.player.x > next.x-.45) await page.keyboard.up('KeyD');
      if (!jumping && s.player.grounded && s.player.x > p.x+p.width/2-.55) {
        await page.keyboard.down('Space'); jumping = true;
      }
      if (jumping && s.player.grounded && s.player.x > p.x+p.width/2+.1) {
        await page.keyboard.up('Space'); await page.keyboard.up('KeyD');
        await step(4); return await snap();
      }
      await step();
    }
    throw Error('Did not land on '+(index+1));
  };
  await cross(0);
  const locked = await snap();
  assert.equal(locked.collected,0);
  assert.equal(locked.fireflies[0].locked,true);
  assert.equal(locked.fireflies[0].taken,false);
  await select('teal');
  assert.equal((await snap()).fireflies[0].taken,true);
  await select('gold'); await cross(1);
  const supported = await snap();
  assert.equal(supported.player.grounded,true);
  assert.equal(supported.solid[2],true);
  await aimAtWorld(platforms[2].x+.9,platforms[2].y-.35);
  await capture('keeper-beam-play-ember-gold');
  await aim(supported.player.x+5,supported.player.y+.1);
  await select('teal');
  const wrong = await snap();
  assert.equal(wrong.lit[2],true,'same stone remains illuminated');
  assert.equal(wrong.solid[2],false);
  await step(6);
  const falling = await snap();
  assert.equal(falling.player.grounded,false);
  assert.ok(falling.player.y < supported.player.y-.5, 'wrong colour must fall through the same stone');
  await step(30);
  assert.equal((await snap()).state,'dead');
  // Restart attempt, then complete all six islands with all four locked pickups.
  await page.click('#primary'); await step();
  await cross(0); await select('teal'); await select('gold'); await cross(1);
  // Switch in the air; removing support too early would make the keeper fall.
  const crossWithSwitch = async (index,color,capture=false) => {
    const p = platforms[index], next=platforms[index+1]; let jumping=false, switched=false;
    await page.keyboard.down('KeyD');
    for (let i=0;i<150;i++) {
      const s=await snap(); assert.equal(s.state,'playing');
      await aim(s.player.x+5,s.player.y+.1);
      if (!jumping && s.player.grounded && s.player.x>p.x+p.width/2-.55) { await page.keyboard.down('Space'); jumping=true; }
      if (jumping && !switched && s.player.y>p.y+.6) {
        assert.ok(s.switchCooldown<.001); await select(color); switched=true;
      }
      if(jumping && s.player.x>next.x-.45) await page.keyboard.up('KeyD');
      if(jumping && s.player.grounded && s.player.x>p.x+p.width/2+.1) {
        await page.keyboard.up('Space'); await page.keyboard.up('KeyD'); await step(4);
        if(capture) {
          const target=platforms[index+1];
          await aimAtWorld(target.x+.9,target.y-.35);
          await captureScreenshot(color);
        }
        return;
      }
      await step();
    }
    throw Error('Colour crossing failed');
  };
  const captureScreenshot = color => capture(`keeper-beam-play-ember-${color}`);
  await crossWithSwitch(2,'teal',true);
  await crossWithSwitch(3,'rose',true);
  // Final ANY platform must accept rose.
  await cross(4);
  await page.keyboard.down('KeyD');
  for(let i=0;i<50 && (await snap()).state==='playing';i++) {
    const s=await snap(); await aim(s.player.x+5,s.player.y+.1); await step();
  }
  const win=await snap();
  assert.equal(win.state,'complete'); assert.equal(win.collected,4); assert.equal(win.lives,2);
  await page.keyboard.up('KeyD');
  await capture('keeper-beam-ember-finish');
  // Verify packed membership and the default level after returning to a fresh URL.
  await page.goto(base); await page.waitForFunction(()=>window.Lanternfall); await step();
  // Bundle file order differs from progression; all 24 canonical IDs must exist.
  const expected=['vesper-01',...Array.from({length:7},(_,i)=>'vesper'+String(i+2).padStart(2,'0')),
    ...['ember','solenne'].flatMap(w=>Array.from({length:8},(_,i)=>w+String(i+1).padStart(2,'0')))];
  assert.deepEqual(await page.evaluate(()=>LANTERN_LEVELS.map(l=>l.id).sort()),expected.sort());
  assert.equal((await snap()).level,'vesper-01');
  assert.ok(await page.evaluate(()=>LANTERN_LEVELS[0].platforms.every(p=>!p.color || p.color==='any')));
  assert.deepEqual(errors,[]); assert.deepEqual(remote,[]);
  fs.writeFileSync('artifacts/keeper-beam-prismatic-qa.json',JSON.stringify({qCycle:true,cooldownIgnored:true,noSwitchCost:true,
    lockedWrong:locked, matching:supported,wrong,falling,win,errors,remote},null,2));
  console.log('PASS: Q cycle, numeric selection, cooldown/no queue/no cost, HUD, locked pickup, same-stone ghost fall, full EMBER crossing',win.render);
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
