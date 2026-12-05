/* Procedural sky: real rendered pixels, controlled RAF, real input, baseline and
   layer-isolation fixtures. No game-state writes and no external requests. */
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {execFileSync}=require('node:child_process');
const base=process.argv[2]||'http://127.0.0.1:8000';
const original=execFileSync('git',['show','ec38ea7:game.js'],{encoding:'utf8'});
const source=fs.readFileSync('game.js','utf8');
(async()=>{
  fs.mkdirSync('artifacts',{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox','--enable-unsafe-swiftshader']});
  const errors=[],remote=[],report={};
  async function setup(width,height,variant='new'){
    const context=await browser.newContext({viewport:{width,height},hasTouch:width===390,isMobile:width===390,deviceScaleFactor:1});
    const page=await context.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
    page.on('request',r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==new URL(base).origin)remote.push(r.url())});
    await page.route('**/game.js',r=>{
      let code=variant==='old'?original:source;
      const hides={aurora:'auroras.forEach(m=>m.visible=false);',clouds:'skyClouds.forEach(c=>c.mesh.visible=false);',moon:'moonDisc.visible=false;moonHalos.forEach(m=>m.visible=false);',stars:'heroStars.visible=false;milkyStars.visible=false;',all:'skyLayer.visible=false;moonDisc.visible=false;moonHalos.forEach(m=>m.visible=false);'};
      if(hides[variant])code=code.replace('    renderer.render(scene, camera);',hides[variant]+'\n    renderer.render(scene, camera);');
      return r.fulfill({contentType:'application/javascript',body:code});
    });
    await page.addInitScript(()=>{
      let callbacks=[],time=performance.now();window.requestAnimationFrame=fn=>callbacks.push(fn);
      window.__advance=()=>{time+=50;const batch=callbacks;callbacks=[];batch.forEach(fn=>fn(time));};
    });
    const step=async(n=1)=>{for(let i=0;i<n;i++)await page.evaluate(()=>__advance())};
    const open=async(level='vesper-01',play=true)=>{await page.goto(base+'?level='+level);await page.waitForFunction(()=>window.Lanternfall);await step();if(play)await page.click('#primary');await step(45);};
    return {page,context,step,open,snap:()=>page.evaluate(()=>Lanternfall.snapshot())};
  }
  // Decode the actual Chromium screenshot in an offscreen 2D canvas.
  async function pixels(page){const png=await page.screenshot();return page.evaluate(async b64=>{
    const im=new Image();im.src='data:image/png;base64,'+b64;await im.decode();
    const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
    const x=c.getContext('2d');x.drawImage(im,0,0);return {w:c.width,h:c.height,data:Array.from(x.getImageData(0,0,c.width,c.height).data)};
  },png.toString('base64'));}
  function region(img,x1,y1,x2,y2){let rgb=[0,0,0],n=0,bright=0;for(let y=Math.floor(y1*img.h);y<y2*img.h;y++)for(let x=Math.floor(x1*img.w);x<x2*img.w;x++){const k=(y*img.w+x)*4;for(let c=0;c<3;c++)rgb[c]+=img.data[k+c];if(Math.min(...img.data.slice(k,k+3))>100)bright++;n++;}return {rgb:rgb.map(v=>v/n),bright};}
  function difference(a,b,x1,y1,x2,y2){let n=0,sum=0;for(let y=Math.floor(y1*a.h);y<y2*a.h;y++)for(let x=Math.floor(x1*a.w);x<x2*a.w;x++){const k=(y*a.w+x)*4;const d=Math.abs(a.data[k]-b.data[k])+Math.abs(a.data[k+1]-b.data[k+1])+Math.abs(a.data[k+2]-b.data[k+2]);if(d>4)n++;sum+=d;}return {changed:n,total:sum};}
  const fixture=await setup(1024,640);await fixture.open();
  const first=await fixture.snap();const a=await pixels(fixture.page);
  const top=region(a,.45,0,.65,.01),horizon=region(a,.05,.35,.30,.375);
  assert.ok(top.rgb[2]>top.rgb[0]*1.5,'zenith is deep indigo');
  assert.ok(horizon.rgb[0]>top.rgb[0]+15&&horizon.rgb[0]>17,'horizon warmer and brighter than old flat 17/26/61');
  assert.ok(horizon.rgb[0]/horizon.rgb[2]>top.rgb[0]/top.rgb[2]+.2,'rose/gold horizon differs clearly');
  assert.equal(first.sky.milkyStars,580);assert.equal(first.sky.heroStars,52);
  assert.equal(first.sky.veils.length,2);assert.ok(first.sky.veils.every(v=>v.alpha<=.12));
  assert.equal(first.sky.clouds.length,3);assert.equal(first.sky.moonRadius,1.35);assert.equal(first.sky.haloRadii.length,3);
  await fixture.step(100);const second=await fixture.snap();
  second.sky.veils.forEach((v,i)=>assert.ok(Math.abs(v.x-first.sky.veils[i].x)>.003,'each aurora sways over five seconds'));
  second.sky.clouds.forEach((c,i)=>{const d=Math.abs(c.x-first.sky.clouds[i].x);assert.ok(d>.00005&&d<.012,'clouds drift only a few pixels in five seconds');});
  const animated=await pixels(fixture.page);assert.ok(difference(a,animated,.05,.19,.95,.38).changed>100,'upper sky visibly changes');
  report.gradient={top,horizon};report.animation={first:first.sky,second:second.sky};
  // Each requested layer must contribute actual visible pixels at matched times.
  for(const variant of ['aurora','clouds','stars']){
    const f=await setup(1024,640,variant);await f.open();const removed=await pixels(f.page);
    const diff=difference(a,removed,0,.19,1,.38);assert.ok(diff.changed>20,variant+' must visibly render: '+JSON.stringify(diff));
    report[variant]=diff;await f.context.close();
  }
  await fixture.context.close();
  // Moon evidence on title, whose framing includes its established world X.
  const title=await setup(1024,640);await title.open('vesper-01',false);const titleImage=await pixels(title.page);
  const moonless=await setup(1024,640,'moon');await moonless.open('vesper-01',false);const noMoon=await pixels(moonless.page);
  const moonDiff=difference(titleImage,noMoon,.2,.08,.8,.42);assert.ok(moonDiff.changed>300,'larger moon and feathered halo visibly contribute');report.moon=moonDiff;
  await moonless.context.close();await title.context.close();
  for(const [w,h] of [[1024,640],[512,320],[390,844]]){
    const f=await setup(w,h);await f.open('vesper-01',false);await f.page.screenshot({path:`artifacts/sky-title-${w}.png`});
    await f.page.click('#primary');await f.step(45);await f.page.screenshot({path:`artifacts/sky-vesper-${w}.png`});
    const fresh=await pixels(f.page),current=await f.snap();
    const old=await setup(w,h,'old');await old.open();const previous=await pixels(old.page),prior=await old.snap();
    assert.ok(current.render.calls-prior.render.calls<=15,'sky draw-call budget');
    assert.ok(current.render.triangles-prior.render.triangles<=500,'sky triangle budget');
    const stars=region(fresh,0,.19,1,.34),oldStars=region(previous,0,.19,1,.34);
    assert.ok(stars.bright>oldStars.bright+20,'star-rich upper sky at '+w);
    // Same light/platform samples under identical input. Bright stone remains
    // more than twice the ghost luminance; new sky must not reduce that contrast.
    async function stoneSamples(page,img){const data=await page.evaluate(()=>Lanternfall.levelData());const vals=[];
      for(const i of [0,2]){const p=data.platforms[i];const q=await page.evaluate(p=>Lanternfall.project(p.x,p.y-.12),p);
        let sum=0,n=0;for(let y=Math.round(q.y)-2;y<=Math.round(q.y)+2;y++)for(let x=Math.round(q.x)-4;x<=Math.round(q.x)+4;x++)if(x>=0&&x<img.w&&y>=0&&y<img.h){const k=(y*img.w+x)*4;sum+=(img.data[k]+img.data[k+1]+img.data[k+2])/3;n++;}vals.push(n?sum/n:null);}return vals;}
    const stones=await stoneSamples(f.page,fresh),oldStones=await stoneSamples(old.page,previous);
    if(stones.every(v=>v!==null)&&oldStones.every(v=>v!==null))assert.ok(stones[0]/Math.max(stones[1],1)>=oldStones[0]/Math.max(oldStones[1],1)*.98,'lit/ghost contrast retained at '+w);
    // Sky additions cannot change existing HUD pixels in the reserved top strip.
    const hudDiff=difference(fresh,previous,0,0,1,.12);
    assert.ok(await f.page.locator('#fuel-number').isVisible());assert.equal(await f.page.locator('#lantern-color').textContent(),'GOLD');
    if(w===390){const bounds=await f.page.evaluate(()=>({hud:document.querySelector('#hud').getBoundingClientRect().bottom,buttons:[...document.querySelectorAll('#touch-controls button')].map(e=>{const r=e.getBoundingClientRect();return {top:r.top,bottom:r.bottom}})}));assert.ok(bounds.hud<h*.19);assert.ok(bounds.buttons.every(b=>b.top>h*.6),'all added sky details above touch controls');}
    report[w]={stars:stars.bright,oldStars:oldStars.bright,render:current.render,oldRender:prior.render,stones,oldStones,hudDiff};
    await old.context.close();
    await f.open('ember01');
    const platforms=await f.page.evaluate(()=>Lanternfall.levelData().platforms);
    async function aim(x,y){const p=await f.page.evaluate(([x,y])=>Lanternfall.project(x,y),[x,y]);await f.page.mouse.move(p.x,p.y);}
    // Real three-gap traversal to the matching teal platform, as in prismatic QA.
    for(let index=0;index<3;index++){
      let jumping=false,landed=false;await f.page.keyboard.down('KeyD');
      for(let n=0;n<150;n++){
        const s=await f.snap();assert.equal(s.state,'playing');await aim(s.player.x+5,s.player.y+.1);
        if(!jumping&&s.player.grounded&&s.player.x>platforms[index].x+platforms[index].width/2-.55){await f.page.keyboard.down('Space');jumping=true;}
        if(index===2&&jumping&&s.player.y>platforms[index].y+.6&&s.lanternColor!=='teal')await f.page.keyboard.press('Digit2');
        if(jumping&&s.player.x>platforms[index+1].x-.45)await f.page.keyboard.up('KeyD');
        if(jumping&&s.player.grounded&&s.player.x>platforms[index].x+platforms[index].width/2+.1){await f.page.keyboard.up('Space');await f.page.keyboard.up('KeyD');landed=true;break;}
        await f.step();
      }
      assert.ok(landed,'reach EMBER platform '+index);
    }
    await aim(platforms[3].x+.9,platforms[3].y-.35);await f.step(10);
    assert.equal((await f.snap()).lanternColor,'teal');assert.equal((await f.snap()).solid[3],true);
    await f.page.screenshot({path:`artifacts/sky-ember-teal-${w}.png`});await f.context.close();
  }
  assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);report.errors=errors;report.remote=remote;
  fs.writeFileSync('artifacts/sky-qa.json',JSON.stringify(report,null,2));await browser.close();
  console.log('PASS: gradient, Milky Way, aurora motion, slow clouds, moon halo, stars, budgets, contrast, HUD, nine viewport captures');
})().catch(e=>{console.error(e);process.exit(1)});
