/* Session 3 campaign, hazard, economy, persistence, and offline visual checks. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const base=process.argv[2]||'http://127.0.0.1:8000';
const campaign=['vesper-01',...Array.from({length:7},(_,i)=>'vesper'+String(i+2).padStart(2,'0')),
  ...Array.from({length:8},(_,i)=>'ember'+String(i+1).padStart(2,'0')),
  ...Array.from({length:8},(_,i)=>'solenne'+String(i+1).padStart(2,'0'))];
(async()=>{
  fs.mkdirSync('artifacts',{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,
    args:['--no-sandbox','--enable-unsafe-swiftshader']});
  // This suite rewrites network fixtures; the separate PWA suite owns SW behavior.
  const context=await browser.newContext({viewport:{width:1024,height:640},serviceWorkers:'block'});
  const page=await context.newPage(),errors=[];
  const screenRenders={};
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.addInitScript(()=>{
    let callbacks=[],time=performance.now();
    window.requestAnimationFrame=fn=>callbacks.push(fn);
    window.__advance=(ms=50)=>{time+=ms;const batch=callbacks;callbacks=[];batch.forEach(fn=>fn(time))};
  });
  const step=async(n=1,ms=50)=>{for(let i=0;i<n;i++)await page.evaluate(ms=>__advance(ms),ms)};
  const snap=()=>page.evaluate(()=>Lanternfall.snapshot());
  const aim=async(x,y)=>{const p=await page.evaluate(([x,y])=>Lanternfall.project(x,y),[x,y]);await page.mouse.move(p.x,p.y)};
  const openLevel=async(id)=>{
    const url=new URL(base);url.searchParams.set('level',id);await page.goto(url.href);
    await page.waitForFunction(()=>window.Lanternfall);await step();
    await page.waitForFunction(()=>window.Lanternfall.snapshot().render.calls>0);
  };
  const start=async()=>{
    if((await snap()).state==='title'){await page.click('#primary');await step()}
    assert.equal((await snap()).state,'playing');
  };
  const completeLevel=async({captureAt=null}={})=>{
    // Navigation auto-starts gameplay while this test owns RAF. Render the
    // destination camera before projecting aim points or checking visibility.
    await step();
    const data=await page.evaluate(()=>Lanternfall.levelData());
    // Session 4a authors the upper branch first; lower stones are an alternate
    // route, exercised independently by depth.cjs, not successive landings.
    const route=data.platforms.filter(p=>p.route!=="lower");
    let current=0,jumping=false,switched=false;
    await page.keyboard.down('KeyD');
    for(let frame=0;frame<1600;frame++){
      const s=await snap();
      if(s.state==='complete'){await page.keyboard.up('Space');await page.keyboard.up('KeyD');return s}
      assert.equal(s.state,'playing','unexpected state '+s.state+' at '+data.id+' island '+current);
      if(data.world==='SOLENNE'&&frame%20===0){
        const tower=await page.evaluate(g=>[Lanternfall.project(g.x,g.y),Lanternfall.project(g.x,g.y+6.1)],data.goal);
        assert.ok(tower.every(p=>p.x>0&&p.x<1024&&p.y>0&&p.y<640),'SOLENNE lighthouse stays on screen');
      }
      const p=route[Math.min(current,route.length-1)];
      const next=route[Math.min(current+1,route.length-1)];
      await aim(s.player.x+5,s.player.y+.1);
      if(jumping&&captureAt===current&&s.player.grounded){
        screenRenders['solenne-play']={...s.render};
        await page.screenshot({path:'artifacts/session3-solenne-play.png'});
        await page.setViewportSize({width:512,height:320});await step();
        await page.screenshot({path:'artifacts/session3-solenne-play-512-review.png'});
        await page.setViewportSize({width:1024,height:640});await step();captureAt=null;
      }
      let required=next.color&&next.color!=='any'?next.color:null;
      const targetFly=data.fireflies.find(f=>Math.abs(f.x-next.x)<.2);
      if(!required&&targetFly?.color)required=targetFly.color;
      if(jumping&&!switched&&required&&required!==s.lanternColor&&s.player.y>p.y+.55&&s.switchCooldown<=0){
        await page.keyboard.press({gold:'Digit1',teal:'Digit2',rose:'Digit3'}[required]);switched=true;
      }
      if(!jumping&&s.player.grounded&&s.player.x>p.x+p.width/2-.55){
        await page.keyboard.down('Space');jumping=true;switched=false;
      }
      if(jumping&&s.player.x>next.x-.45)await page.keyboard.up('KeyD');
      if(jumping&&s.player.grounded&&s.player.x>p.x+p.width/2+.1){
        current++;jumping=false;await page.keyboard.up('Space');await page.keyboard.down('KeyD');
      }
      await step();
    }
    await page.keyboard.up('KeyD');await page.keyboard.up('Space');
    throw new Error('auto-player timed out on '+data.id+' at platform '+current+' snapshot '+JSON.stringify(await snap()));
  };
  const continueNext=async()=>{
    const before=await snap();
    if(before.level==='vesper08'||before.level==='ember08'){
      await page.click('#next-level');
      await page.waitForFunction(()=>document.querySelector('#next-world'));return;
    }
    if(before.level==='solenne08')return;
    const target=campaign[campaign.indexOf(before.level)+1];
    console.log('Continue',before.level,'=>',target);
    await Promise.all([page.waitForURL(u=>u.searchParams.get('level')===target),page.click('#next-level')]);
    await page.waitForTimeout(120);
    assert.equal((await snap()).state,'playing','next crossing must auto-start');
  };
  const screenshotPair=async(name)=>{
    await step();
    await page.screenshot({path:'artifacts/session3-'+name+'.png'});
    console.log('Screen render',name,(await snap()).render);
    screenRenders[name]={...(await snap()).render};
    await page.setViewportSize({width:512,height:320});await step();
    await page.screenshot({path:'artifacts/session3-'+name+'-512-review.png'});
    await page.setViewportSize({width:1024,height:640});await step();
  };

  const fallbackContext=await browser.newContext({viewport:{width:800,height:600},serviceWorkers:'block'});
  const fallback=await fallbackContext.newPage(),fallbackErrors=[];
  fallback.on('pageerror',e=>fallbackErrors.push(e.message));
  await fallback.addInitScript(()=>{
    Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new Error('storage denied')}});
    let callbacks=[],time=performance.now();
    window.requestAnimationFrame=fn=>callbacks.push(fn);
    window.__advance=(ms=50)=>{time+=ms;const batch=callbacks;callbacks=[];batch.forEach(fn=>fn(time))};
  });
  const u=new URL(base);u.searchParams.set('level','vesper-01');await fallback.goto(u.href);
  await fallback.waitForFunction(()=>window.Lanternfall);await fallback.evaluate(()=>__advance(50));
  await fallback.waitForFunction(()=>window.Lanternfall.snapshot().render.calls>0);await fallback.click('#primary');
  const savedProfile=await fallback.evaluate(()=>sessionStorage.getItem('lanternfall-profile'));
  assert.ok(savedProfile);
  assert.equal((await fallback.evaluate(()=>Lanternfall.snapshot())).state,'playing');
  await fallback.reload();
  await fallback.waitForFunction(()=>window.Lanternfall);await fallback.evaluate(()=>__advance(50));
  await fallback.waitForFunction(()=>window.Lanternfall.snapshot().render.calls>0);
  assert.ok((await fallback.evaluate(()=>Lanternfall.snapshot().profile.unlocked)).includes('vesper-01'));
  assert.deepEqual(fallbackErrors,[]);await fallbackContext.close();
  console.log('Passed storage fallback');

  const hazardContext=await browser.newContext({viewport:{width:1024,height:640},serviceWorkers:'block'});
  const hazardPage=await hazardContext.newPage(),hazardErrors=[];
  hazardPage.on('pageerror',e=>hazardErrors.push(e.message));
  await hazardPage.addInitScript(()=>{
    let callbacks=[],time=performance.now();window.requestAnimationFrame=fn=>callbacks.push(fn);
    window.__advance=(ms=50)=>{time+=ms;const b=callbacks;callbacks=[];b.forEach(fn=>fn(time))};
  });
  const hs=async(n=1)=>{for(let i=0;i<n;i++)await hazardPage.evaluate(()=>__advance(50))};
  const hSnap=()=>hazardPage.evaluate(()=>Lanternfall.snapshot());
  const hAim=async(x,y)=>{const p=await hazardPage.evaluate(([x,y])=>Lanternfall.project(x,y),[x,y]);await hazardPage.mouse.move(p.x,p.y)};
  const hu=new URL(base);hu.searchParams.set('level','solenne04');await hazardPage.goto(hu.href);
  await hazardPage.waitForFunction(()=>window.Lanternfall);await hs();
  await hazardPage.waitForFunction(()=>window.Lanternfall.snapshot().render.calls>0);await hazardPage.click('#primary');await hs();
  const hData=await hazardPage.evaluate(()=>Lanternfall.levelData());
  let c=0,j=false;await hazardPage.keyboard.down('KeyD');
  for(let frame=0;c<2&&frame<300;frame++){
    const a=await hSnap(),p=hData.platforms[c],n=hData.platforms[c+1];await hAim(a.player.x+5,a.player.y+.1);
    assert.equal(a.state,'playing','crumble approach must remain alive');
    if(!j&&a.player.grounded&&a.player.x>p.x+p.width/2-.55){await hazardPage.keyboard.down('Space');j=true}
    if(j&&a.player.x>n.x-.45)await hazardPage.keyboard.up('KeyD');
    if(j&&a.player.grounded&&a.player.x>p.x+p.width/2+.1){c++;j=false;await hazardPage.keyboard.up('Space');await hazardPage.keyboard.down('KeyD')}
    await hs();
  }
  assert.equal(c,2,'crumble approach reaches the test stone');
  await hazardPage.keyboard.up('KeyD');
  let cs=await hSnap();assert.equal(cs.solid[2],true);assert.equal(cs.hazards.crumble[2].crumbled,false);
  await hs(34);cs=await hSnap();assert.ok(cs.hazards.crumble[2].time>=1.5);assert.equal(cs.hazards.crumble[2].crumbled,false);
  assert.ok(cs.hazards.crumble[2].alpha<.9,'the actual stone shader must visibly fade before losing collision');
  await hs(12);cs=await hSnap();assert.equal(cs.hazards.crumble[2].crumbled,true);assert.equal(cs.solid[2],false);
  console.log('Passed crumble hold, shader fade and collision removal');

  const wu=new URL(base);wu.searchParams.set('level','ember02');await hazardPage.goto(wu.href);
  await hazardPage.waitForFunction(()=>window.Lanternfall);await hs();
  await hazardPage.waitForFunction(()=>window.Lanternfall.snapshot().render.calls>0);await hazardPage.click('#primary');await hs();
  const wd=await hazardPage.evaluate(()=>Lanternfall.levelData());
  let wi=0,wj=false,wsw=false;await hazardPage.keyboard.down('KeyD');
  for(let frame=0;wi<4&&frame<600;frame++){
    const a=await hSnap(),p=wd.platforms[wi],n=wd.platforms[wi+1];await hAim(a.player.x+5,a.player.y+.1);
    assert.equal(a.state,'playing','wisp approach must remain alive');
    if(wj&&!wsw&&n.color&&n.color!==a.lanternColor&&a.player.y>p.y+.55&&a.switchCooldown<=0){await hazardPage.keyboard.press({gold:'Digit1',teal:'Digit2',rose:'Digit3'}[n.color]);wsw=true}
    if(!wj&&a.player.grounded&&a.player.x>p.x+p.width/2-.55){await hazardPage.keyboard.down('Space');wj=true;wsw=false}
    if(wj&&a.player.x>n.x-.45)await hazardPage.keyboard.up('KeyD');
    if(wj&&a.player.grounded&&a.player.x>p.x+p.width/2+.1){wi++;wj=false;await hazardPage.keyboard.up('Space');await hazardPage.keyboard.down('KeyD')}
    await hs();
  }
  assert.equal(wi,4,'wisp approach reaches the launch stone');
  await hazardPage.keyboard.up('KeyD');
  const before=await hSnap();await hAim(before.player.x+5,before.player.y+.1);
  await hazardPage.keyboard.down('KeyD');await hazardPage.keyboard.down('Space');
  let hit=null;
  // Observe contact at 10 ms resolution before normal input reduces knockback.
  for(let i=0;i<450;i++){await hazardPage.evaluate(()=>__advance(10));const z=await hSnap();if(z.hazards.wisps[0].invulnerable>.9){hit=z;break}}
  await hazardPage.keyboard.up('Space');await hazardPage.keyboard.up('KeyD');
  assert.ok(hit,'the moving wisp should be touchable on its crossing');
  assert.ok(Math.abs((before.fuel-hit.fuel)-15-(hit.elapsed-before.elapsed)*3.2)<.2,'wisp damage is exactly 15 after accounting for normal drain');
  assert.ok(Math.abs(hit.player.vx)>4,'wisp contact knocks the keeper away');
  assert.ok(hit.hazards.wisps[0].invulnerable>0);
  console.log('Passed wisp 15-LIGHT damage, knockback and immunity');

  const windRun=async(enabled)=>{
    // Identical geometry/input; the control fixture removes only the wind field.
    await hazardPage.route('**/levels/bundle.js',async route=>{
      const body=fs.readFileSync('levels/bundle.js','utf8');
      const levels=JSON.parse(body.slice(body.indexOf('=')+1).trim().replace(/;$/,''));
      if(!enabled)levels.find(l=>l.id==='vesper04').hazards=levels.find(l=>l.id==='vesper04').hazards.filter(h=>h.type!=='wind');
      await route.fulfill({contentType:'application/javascript',body:'window.LANTERN_LEVELS='+JSON.stringify(levels)+';'});
    });
    const u=new URL(base);u.searchParams.set('level','vesper04');await hazardPage.goto(u.href);
    await hazardPage.waitForFunction(()=>window.Lanternfall);await hs();
    await hazardPage.waitForFunction(()=>window.Lanternfall.snapshot().render.calls>0);await hazardPage.click('#primary');await hs();
    let a=await hSnap();const d=await hazardPage.evaluate(()=>Lanternfall.levelData());
    let index=0,jumping=false;await hazardPage.keyboard.down('KeyD');
    for(let frame=0;index<2&&frame<300;frame++){
      a=await hSnap();assert.equal(a.state,'playing','wind approach must remain alive');
      const p=d.platforms[index],next=d.platforms[index+1];await hAim(a.player.x+5,a.player.y+.1);
      if(!jumping&&a.player.grounded&&a.player.x>p.x+p.width/2-.55){await hazardPage.keyboard.down('Space');jumping=true}
      if(jumping&&a.player.x>next.x-.45)await hazardPage.keyboard.up('KeyD');
      if(jumping&&a.player.grounded&&a.player.x>p.x+p.width/2+.1){index++;jumping=false;await hazardPage.keyboard.up('Space');await hazardPage.keyboard.down('KeyD')}
      await hs();
    }
    assert.equal(index,2,'wind approach reaches the launch stone');
    const p=d.platforms[2];
    for(let frame=0;(await hSnap()).player.x<p.x+p.width/2-.55&&frame<80;frame++)await hs();
    await hazardPage.keyboard.down('Space');let entered=null;
    const launch=await hSnap();
    for(let i=0;i<10;i++){a=await hSnap();await hAim(a.player.x+5,a.player.y+.1);if(a.player.x>11&&a.player.y>1.2&&!entered)entered=a.player.x;await hs()}
    const finish=await hSnap();await hazardPage.keyboard.up('KeyD');await hazardPage.keyboard.up('Space');
    await hazardPage.unroute('**/levels/bundle.js');
    return {launch:launch.player.x,start:entered,end:finish.player.x,wind:finish.hazards.winds.length};
  };
  const control=await windRun(false),wind=await windRun(true);
  assert.ok(Math.abs(wind.launch-control.launch)<.001,'same launch position for the wind comparison');
  assert.equal(control.wind,0);assert.equal(wind.wind,1);assert.ok(wind.end-control.end>.15,JSON.stringify({control,wind}));
  console.log('Passed identical-layout wind comparison',JSON.stringify({control,wind}));
  assert.deepEqual([...errors,...hazardErrors],[]);await hazardContext.close();

  await openLevel('vesper-01');await step();
  assert.deepEqual((await page.evaluate(()=>LANTERN_LEVELS.map(l=>l.id))).sort(), [...campaign].sort());
  assert.equal(await page.evaluate(()=>LANTERN_LEVELS.filter(l=>l.world==='VESPER').flatMap(l=>l.platforms).filter(p=>p.color&&p.color!=='any').length),0);
  await page.click('#select-open');
  assert.equal(await page.locator('[data-level]:not(:disabled)').count(),1);
  assert.equal(await page.locator('[data-level="ember01"]:disabled').count(),1);
  await screenshotPair('world-select');
  await page.click('[data-back]');
  await page.click('#auto-advance');
  assert.ok((await page.locator('#auto-advance').textContent()).includes('ON'));
  await page.click('#auto-advance');await start();

  let all=[],shopBank1=0,shopBank2=0,shopBank3=0;
  for(let i=0;i<campaign.length;i++){
    const id=campaign[i],s=await snap();
    assert.equal(s.level,id);assert.equal(s.state,'playing');
    const done=await completeLevel(i===19?{captureAt:2}:{});
    assert.equal(done.state,'complete');
    assert.ok(done.fuel>0,id+' must finish with fuel remaining: '+done.fuel);
    assert.equal(done.lives,s.lives,id+' clean crossing must retain lives');
    assert.equal(done.collected,await page.evaluate(()=>Lanternfall.levelData().fireflies.length),id+' all fireflies');
    console.log('Completed',id,done.collected,done.fuel.toFixed(2));
    all.push({id,fuel:+done.fuel.toFixed(2),fireflies:done.collected,elapsed:+done.elapsed.toFixed(2),render:done.render});
    if(i===0)assert.equal(done.profile.bestWorlds.VESPER,undefined,'one crossing cannot establish a world record');
    if((i+1)%8===0){
      await page.click('#next-level');
      await page.waitForFunction(()=>document.querySelector('#next-world'));
      const shop=await snap();
      if(i===7){
        shopBank1=shop.bank;
        assert.equal(shop.effects.capacity,100);assert.equal(shop.effects.radius,3.8);assert.equal(shop.effects.magnet,.85);
        await screenshotPair('shop');
        await page.click('[data-upgrade="capacity"]');await page.click('[data-upgrade="capacity"]');
        await page.click('[data-upgrade="radius"]');await page.click('[data-upgrade="magnet"]');await page.click('[data-upgrade="magnet"]');
        assert.equal((await snap()).upgrades.capacity,2);assert.equal((await snap()).upgrades.magnet,2);
        assert.equal(await page.locator('[data-upgrade="radius"]:disabled').count(),1);
        assert.equal((await snap()).bank,1);
      }else if(i===15){
        shopBank2=shop.bank;
        assert.equal(shop.effects.capacity,150);assert.equal(shop.effects.radius,4.2);assert.equal(shop.effects.magnet,1.87);
        assert.equal(await page.locator('[data-upgrade="capacity"]:disabled').count(),1);
        await page.click('[data-upgrade="radius"]');
      }else{
        shopBank3=shop.bank;
        assert.equal(shop.effects.capacity,150);assert.equal(shop.effects.radius,4.6);assert.equal(shop.effects.magnet,1.87);
        assert.equal(await page.locator('[data-upgrade]:disabled').count(),3);
        const render=(await snap()).render;
        assert.ok(render.calls>=100&&render.calls<=200,JSON.stringify(render));
        // Final shop renders the SOLENNE 08 scene behind it (heaviest level:
        // crumble stones, wisps, lighthouse in frame) — 2,896 triangles on the
        // 2026-12-05 full-campaign run, vs 1,718 on the VESPER shop. Same order
        // of magnitude as the 2,032-triangle title; the cap covers the heaviest
        // legitimate screen and still guards against real bloat.
        assert.ok(render.triangles>=1000&&render.triangles<=3200,JSON.stringify(render));
        await page.click('#next-world');
        await page.waitForFunction(()=>window.Lanternfall?.snapshot().state==='title');
        await page.click('#leaderboard-open');await screenshotPair('leaderboard');
        const records=await page.evaluate(()=>Lanternfall.snapshot().profile);
        assert.ok(records.bestWorlds.VESPER.bestScore>0&&records.bestWorlds.EMBER.bestScore>0&&records.bestWorlds.SOLENNE.bestScore>0);
        assert.ok(records.bestTotal.bestScore>0);
        assert.equal(records.bestTotal.bestScore,all.reduce((sum,l)=>sum+1500+100*l.fireflies,0));
        for(const world of ['VESPER','EMBER','SOLENNE']){
          const runs=all.slice(['VESPER','EMBER','SOLENNE'].indexOf(world)*8,['VESPER','EMBER','SOLENNE'].indexOf(world)*8+8);
          assert.ok(Math.abs(records.bestWorlds[world].bestTime-runs.reduce((sum,l)=>sum+l.elapsed,0))<.05,'world record includes all eight crossings');
        }
        await page.click('[data-back]');await page.click('#primary');
        assert.equal((await snap()).upgrades.capacity,0);assert.equal((await snap()).upgrades.radius,0);
        assert.equal((await snap()).upgrades.magnet,0);assert.equal((await snap()).bank,0);
        assert.equal((await snap()).effects.capacity,100);
        await openLevel('solenne08');await start();
        const replay=await completeLevel();
        assert.deepEqual(replay.profile.bestWorlds,records.bestWorlds,'selected finale cannot replace a full-world record');
        assert.deepEqual(replay.profile.bestTotal,records.bestTotal,'selected finale cannot replace the total record');
        break;
      }
      if(i<23){
        const expected=i===7?'ember01':'solenne01';
        await Promise.all([page.waitForURL(u=>u.searchParams.get('level')===expected),page.click('#next-world')]);
        await page.waitForTimeout(120);assert.equal((await snap()).state,'playing');
        if(i===7){
          const q=await snap();assert.deepEqual(q.upgrades,{capacity:2,radius:1,magnet:2});
          await step();
          assert.equal(await page.locator('#fuel-number').getAttribute('data-capacity'),'150');
          assert.match(await page.locator('#fuel-label').textContent(),/150/);
        }
      }
    }else if(i<23)await continueNext();
  }
  assert.equal(all.length,24);
  assert.ok(shopBank1>=40&&shopBank2>=35&&shopBank3>=35,JSON.stringify({shopBank1,shopBank2,shopBank3}));
  const data=await page.evaluate(()=>LANTERN_LEVELS);
  const byWorld=Object.fromEntries(['VESPER','EMBER','SOLENNE'].map(world=>{
    const ls=data.filter(l=>l.world===world),ps=ls.flatMap(l=>l.platforms),n=ps.filter(p=>p.color&&p.color!=='any').length;
    return [world,{levels:ls.length,colored:n,platforms:ps.length,share:+(100*n/ps.length).toFixed(1)}];
  }));
  assert.deepEqual(byWorld.VESPER,{levels:8,colored:0,platforms:59,share:0});
  assert.deepEqual(byWorld.EMBER,{levels:8,colored:19,platforms:57,share:33.3});
  assert.deepEqual(byWorld.SOLENNE,{levels:8,colored:30,platforms:70,share:42.9});

  const report={levels:all.length,cleanRuns:all,worldShares:byWorld,
    shopBanks:[shopBank1,shopBank2,shopBank3],fallbackStorage:true,crumble:true,wispHit:hit,
    wind:{control,wind},leaderboard:true,upgradeTiers:true,screenRenders,render:(await snap()).render};
  fs.writeFileSync('artifacts/session3-qa.json',JSON.stringify(report,null,2));
  console.log('PASS: campaign, hazards, economy, persistence, records',JSON.stringify(report,null,2));
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
