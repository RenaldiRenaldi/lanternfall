/* LANTERNFALL — original jam implementation. World units: player feet, platform tops. */
(() => {
'use strict';
const $ = id => document.getElementById(id);
const level = window.LANTERN_LEVELS[0];
const T = THREE;
let renderer;
try { renderer = new T.WebGLRenderer({antialias:true, powerPreference:'high-performance'}); }
catch (e) { $('error').hidden=false; $('error').textContent='LANTERNFALL needs WebGL. Please enable hardware acceleration and reopen the game.'; return; }
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setClearColor(0x0b1026); renderer.outputColorSpace=T.SRGBColorSpace;
$('game').appendChild(renderer.domElement);
const scene = new T.Scene();
scene.fog = new T.FogExp2(0x10162e, .016);
const camera = new T.OrthographicCamera(-14,14,8,-8,.1,160);
const ambient = new T.HemisphereLight(0xa8b9ec,0x342344,2.1); scene.add(ambient);
const moon = new T.DirectionalLight(0xa6b7ee,2.5); moon.position.set(-8,14,9);scene.add(moon);
const warm = new T.PointLight(0xffbd58,22,11,1.7);scene.add(warm);
const beaconLight = new T.PointLight(0xffd166,55,19,1.5);beaconLight.position.set(level.goal.x,7,2);scene.add(beaconLight);
let seed=731;function rand(){seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;}
const material=(color,extra={})=>new T.MeshStandardMaterial({color,flatShading:true,roughness:1,...extra});
function mesh(geo,mat,x=0,y=0,z=0,parent=scene){const m=new T.Mesh(geo,mat);m.position.set(x,y,z);parent.add(m);return m;}
function box(w,h,d,mat,x,y,z,parent){return mesh(new T.BoxGeometry(w,h,d),mat,x,y,z,parent);}
const uniforms={pool:{value:new T.Vector2(3,0)},power:{value:1},clock:{value:0}};
const rockMaterial = new T.ShaderMaterial({transparent:true, uniforms,vertexShader:`
 varying vec3 world; varying vec3 norm;
 void main(){ world=(modelMatrix*vec4(position,1.)).xyz;norm=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.); }`,fragmentShader:`
 uniform vec2 pool; uniform float power; uniform float clock; varying vec3 world; varying vec3 norm;
 void main(){float d=distance(world.xy,pool);float lit=(1.-smoothstep(3.35,3.7,d))*power;
 float facet=.38+.45*max(0.,dot(normalize(norm),normalize(vec3(-.4,1.,.8))));
 vec3 ghost=vec3(.19,.28,.43)*facet;vec3 stone=mix(vec3(.29,.30,.40),vec3(.86,.64,.29),max(0.,norm.y)) * facet;
 gl_FragColor=vec4(mix(ghost,stone,lit)+vec3(.17,.10,.025)*lit,mix(.19,1.,lit)); }`});
const platforms=level.platforms.map((p,i)=>{
 const group=new T.Group();scene.add(group);
 box(p.width,.3,p.depth,rockMaterial,p.x,p.y-.15,0,group);
 const rock=mesh(new T.CylinderGeometry(1,.35,1.65,5,1),rockMaterial,p.x,p.y-1.1,0,group);rock.scale.set(p.width*.56,1,p.depth*.6);rock.rotation.y=.3+i*.71;
 // Fine edge glints make the next island legible even before it wakes.
 const edge=box(p.width,.025,.035,material(0x7084a5,{emissive:0x283955,emissiveIntensity:.45,transparent:true,opacity:.5}),p.x,p.y+.015,p.depth/2,group);
 return {...p,group,edge};
});
// A radial, warm pool in the actual XY collision plane. No textures.
const haloMat = new T.ShaderMaterial({transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{gold:{value:new T.Color(0xf5a623)}},vertexShader:`varying vec2 uvv;void main(){uvv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,fragmentShader:`varying vec2 uvv;uniform vec3 gold;void main(){float d=length(uvv-.5)*2.;float a=pow(max(0.,1.-d),2.2)*.17;gl_FragColor=vec4(gold,a);}`});
const poolHalo=mesh(new T.PlaneGeometry(8.8,8.8),haloMat,3,0,-.5);
const personalHalo=mesh(new T.PlaneGeometry(6,6),haloMat.clone(),0,1,1);
const beamGeo=new T.BufferGeometry();beamGeo.setAttribute('position',new T.BufferAttribute(new Float32Array(9),3));
const beam=mesh(beamGeo,new T.MeshBasicMaterial({color:0xffc45c,transparent:true,opacity:.065,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
// Keeper: oversized hood, weatherproof coat, boots, and a carried lantern.
const keeper = new T.Group();scene.add(keeper);
const coat=material(0x2e6372),gold=material(0xffd166,{emissive:0xffa622,emissiveIntensity:1.6}),dark=material(0x162039),skin=material(0xeac19a);
mesh(new T.ConeGeometry(.37,.85,6),coat,0,.7,0,keeper);
mesh(new T.IcosahedronGeometry(.3,0),material(0x355967),0,1.3,0,keeper);
box(.26,.23,.1,skin,.07,1.28,.24,keeper);
const legs=[box(.17,.38,.22,dark,-.16,.2,0,keeper),box(.17,.38,.22,dark,.16,.2,0,keeper)];
const arm=box(.5,.13,.15,coat,.35,.95,.06,keeper);
const lantern=new T.Group();keeper.add(lantern);lantern.position.set(.64,.85,.1);
box(.2,.3,.19,gold,0,0,0,lantern);box(.27,.055,.25,dark,0,.18,0,lantern);box(.26,.05,.24,dark,0,-.18,0,lantern);
mesh(new T.TorusGeometry(.10,.02,4,8),dark,0,.25,0,lantern);
// Black sea and scattered moonlit ripples beneath the crossing.
const sea=mesh(new T.PlaneGeometry(240,160),material(0x071323,{metalness:.5,roughness:.45}),22,-5.7,-18);sea.rotation.x=-Math.PI/2;
const ripples=[];
for(let i=0;i<95;i++){const m=box(.2+rand()*2,.012,.035,material(i%5===0?0x375169:0x1b304c),rand()*100-25,-5.64,rand()*55-22);ripples.push(m);}
for(let i=0;i<28;i++){
 const x=rand()*120-35, h=3+rand()*9;
 const m=mesh(new T.ConeGeometry(2+rand()*4,h,4),material(i%2?0x171c38:0x20223d),x,-5.4+h/2,-14-rand()*22);m.rotation.y=rand()*3;
}
const starPositions=[];for(let i=0;i<220;i++)starPositions.push(rand()*160-50,rand()*36+3,-28-rand()*25);
const starGeo=new T.BufferGeometry();starGeo.setAttribute('position',new T.Float32BufferAttribute(starPositions,3));
scene.add(new T.Points(starGeo,new T.PointsMaterial({color:0xb9c9e4,size:.055,transparent:true,opacity:.65,sizeAttenuation:true})));
// Lighthouse: warm window, octagonal stone tower, balcony, and a long amber beam.
const tower=new T.Group();tower.position.set(level.goal.x,level.goal.y,0);scene.add(tower);
mesh(new T.CylinderGeometry(.51,.8,4.2,8),material(0xabb3bf),0,2.1,0,tower);
mesh(new T.CylinderGeometry(.56,.66,.55,8),material(0x334b63),0,.3,0,tower);
box(.35,.65,.05,dark,0,.36,.77,tower);
for(let y=1.4;y<4;y+=1.1)box(.19,.33,.06,gold,0,y,.62-y*.022,tower);
mesh(new T.CylinderGeometry(.92,.92,.15,8),material(0x263a50),0,4.2,0,tower);
mesh(new T.CylinderGeometry(.58,.58,.85,8),gold,0,4.72,0,tower);
for(let i=0;i<8;i++){const a=i*Math.PI/4;box(.055,1,.055,dark,Math.cos(a)*.6,4.7,Math.sin(a)*.6,tower);}
mesh(new T.ConeGeometry(.95,.7,8),material(0x243b50),0,5.5,0,tower);
mesh(new T.ConeGeometry(.05,.6,4),gold,0,6.1,0,tower);
const beaconBeam=mesh(new T.ConeGeometry(4.5,25,32,1,true),new T.MeshBasicMaterial({color:0xffc361,transparent:true,opacity:.045,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending}),-12,4.7,-1,tower);beaconBeam.rotation.z=-Math.PI/2;
for(let i=0;i<14;i++){const a=rand()*Math.PI*2;mesh(new T.ConeGeometry(.3+rand()*.4,.6+rand(),4),material(0x42616a),level.goal.x+Math.cos(a)*2,level.goal.y-.1,Math.sin(a)*1.5);}
const fireflies=level.fireflies.map((f,i)=>{
 const group=new T.Group();scene.add(group);group.position.set(f.x,f.y,0);
 const core=mesh(new T.OctahedronGeometry(.13),material(0x72ffe0,{emissive:0x2ec4b6,emissiveIntensity:2}),0,0,0,group);
 const glow=mesh(new T.PlaneGeometry(1.5,1.5),haloMat.clone(),0,0,.05,group);glow.material.uniforms.gold.value=new T.Color(0x2ec4b6);
 for(let k=0;k<3;k++)mesh(new T.OctahedronGeometry(.035),material(0xc1fff0,{emissive:0x2ec4b6,emissiveIntensity:2}),Math.sin(k*2)*.3,Math.cos(k*2)*.25,.1,group);
 return {...f,group,core,taken:false,index:i};
});
let audio=null,hum=null;
function startAudio(){
 if(!audio){audio=new (window.AudioContext||window.webkitAudioContext)();const o=audio.createOscillator(),g=audio.createGain();o.type='sine';o.frequency.value=73.42;g.gain.value=.012;o.connect(g).connect(audio.destination);o.start();hum=g;}
 audio.resume();
}
function sound(type){if(!audio)return;const notes={jump:[260,390],pickup:[659,988,1318],fall:[180,110,65],win:[392,494,587,784,988]}[type];notes.forEach((n,i)=>{const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*.075;o.type=type==='jump'?'triangle':'sine';o.frequency.setValueAtTime(n,t);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.055,t+.012);g.gain.exponentialRampToValueAtTime(.001,t+.23);o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.25);});}
let state='title', lives=3, fuel=100, elapsed=0, collected=0, deaths=0, toastTime=0;
const player={x:0,y:0,vx:0,vy:0,grounded:true,coyote:.12,buffer:0,facing:1};
const keys=new Set();const mouse={x:innerWidth*.65,y:innerHeight*.56,active:false};
let aim=new T.Vector2(1,-.25),cameraX=5,cameraY=2.1,accumulator=0,last=performance.now(),simTime=0;
const ray=new T.Raycaster(),ndc=new T.Vector2(),worldMouse=new T.Vector3(),plane=new T.Plane(new T.Vector3(0,0,1),0);
function resize(){const w=innerWidth,h=innerHeight;renderer.setSize(w,h);const halfH=Math.max(6.8,Math.min(10.5,14*h/w));camera.left=-halfH*w/h;camera.right=halfH*w/h;camera.top=halfH;camera.bottom=-halfH;camera.updateProjectionMatrix();}
addEventListener('resize',resize);resize();
function updateAim(){
 if(mouse.active){ndc.set(mouse.x/innerWidth*2-1,1-mouse.y/innerHeight*2);ray.setFromCamera(ndc,camera);ray.ray.intersectPlane(plane,worldMouse);aim.set(worldMouse.x-player.x,worldMouse.y-(player.y+.9));if(aim.length()>.1)aim.normalize();}
 else aim.set(player.facing,-.25).normalize();
 uniforms.pool.value.set(player.x+aim.x*2.8,player.y+.9+aim.y*2.8);uniforms.power.value=fuel>0?1:0;
}
function isLit(x,y){return fuel>0 && Math.hypot(x-uniforms.pool.value.x,y-uniforms.pool.value.y)<3.55;}
function notify(text,duration=3){$('toast').textContent=text;toastTime=duration;$('toast').style.opacity=1;}
function resetLevel(newRun=false){
 if(newRun){lives=3;deaths=0;}fuel=level.fuel.capacity;elapsed=0;collected=0;
 Object.assign(player,{x:level.spawn.x,y:level.spawn.y,vx:0,vy:0,grounded:true,coyote:.12,buffer:0,facing:1});
 fireflies.forEach(f=>{f.taken=false;f.group.visible=true;});cameraX=5;cameraY=2.1;mouse.active=false;keys.clear();updateAim();
}
function formatTime(t){return `${String(Math.floor(t/60)).padStart(2,'0')}:${String(Math.floor(t%60)).padStart(2,'0')}`;}
function setState(next){
 state=next;keys.clear();player.buffer=0;accumulator=0;
 const playing=next==='playing';$('hud').hidden=!playing;$('play-footer').hidden=!playing;$('screen').hidden=playing;
 if(hum)hum.gain.setTargetAtTime(playing?.012:.004,audio.currentTime,.2);
 if(playing)return;
 $('results').hidden=true;$('secondary').hidden=next==='title';$('instructions').hidden=next!=='title';$('screen-note').hidden=next!=='title';
 const info={title:['A NIGHTFALL PLATFORMER','LANTERN<span>FALL</span>','LIGHT IS THE PATH','The sea took the roads.<br>Carry their light back to the lighthouse.','Enter the night'],paused:['THE NIGHT CAN WAIT','TAKE A<span>BREATH</span>','PAUSED','Your light is safe here.','Continue crossing'],dead:['THE SEA REMEMBERS','LIGHT<span>LOST</span>','KEEP THE FLAME',`${lives} ${lives===1?'life':'lives'} left. Aim toward the next landing.<br>Fireflies refill your lantern.`,'Try the crossing'],gameover:['THE LAST EMBER','NIGHT<span>FALLS</span>','GAME OVER','Even a lighthouse keeper starts again.<br>Three new lives. One small light.','Rekindle lantern'],complete:['WORLD 01 / VESPER','A LIGHT<span>RETURNS</span>','THE SHORE REMEMBERS','The lighthouse is burning again.<br>For tonight, the sea has lost.','Cross again']}[next];
 $('screen-kicker').textContent=info[0];$('screen-title').innerHTML=info[1];$('screen-rule').textContent=info[2];$('screen-description').innerHTML=info[3];$('primary').innerHTML=info[4]+' <span>→</span>';
 if(next==='complete'){
 const earned=[true,collected>=level.charts.fireflyTarget,elapsed<=level.charts.timeTarget];
 $('results').hidden=false;$('results').innerHTML=`<div class="stats"><div>${formatTime(elapsed)}<small>CROSSING TIME</small></div><div>${collected} / ${fireflies.length}<small>FIREFLIES</small></div><div>${earned.filter(Boolean).length} / 3<small>STAR CHARTS</small></div></div><div class="charts">${earned.map((e,i)=>`<div class="chart ${e?'earned':''}" title="${level.charts.descriptions[i]}" aria-label="${level.charts.descriptions[i]}: ${e?'earned':'not earned'}">✧</div>`).join('')}</div>`;
 }
}
$('primary').onclick=()=>{startAudio();if(state==='paused'){setState('playing');return;}resetLevel(state!=='dead');setState('playing');notify('AIM AT THE STONE. JUMP INTO THE LIGHT.',4);};
$('secondary').onclick=()=>{resetLevel(true);setState('title');};
function pause(){if(state==='playing')setState('paused');else if(state==='paused')setState('playing');}
$('pause-button').onclick=pause;
addEventListener('keydown',e=>{
 if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();
 if(e.repeat)return;if(e.code==='Escape'||e.code==='KeyP'){pause();return;}
 keys.add(e.code);if(state==='playing'&&['Space','KeyW','ArrowUp'].includes(e.code))player.buffer=.12;
});
addEventListener('keyup',e=>{keys.delete(e.code);if(['Space','KeyW','ArrowUp'].includes(e.code)&&player.vy>3)player.vy*=.52;});
addEventListener('mousemove',e=>{mouse.x=e.clientX;mouse.y=e.clientY;mouse.active=true;});
addEventListener('blur',()=>{keys.clear();if(state==='playing')setState('paused');});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&state==='playing')setState('paused');});
function loseLife(){lives--;deaths++;sound('fall');setState(lives>0?'dead':'gameover');}
function tick(dt){
 if(state!=='playing')return;
 elapsed+=dt;fuel=Math.max(0,fuel-level.fuel.drain*dt);updateAim();
 const direction=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0);
 const target=direction*5.8;player.vx=T.MathUtils.moveTowards?T.MathUtils.moveTowards(player.vx,target,35*dt):player.vx+Math.max(-35*dt,Math.min(35*dt,target-player.vx));
 if(direction)player.facing=direction;
 player.coyote=player.grounded?.12:Math.max(0,player.coyote-dt);player.buffer=Math.max(0,player.buffer-dt);
 if(player.buffer>0&&player.coyote>0){player.vy=9.4;player.grounded=false;player.coyote=0;player.buffer=0;sound('jump');}
 const oldY=player.y;player.vy-=24*dt;player.x+=player.vx*dt;player.y+=player.vy*dt;player.grounded=false;
 updateAim();
 if(player.vy<=0){for(const p of platforms){if(player.x+.22>p.x-p.width/2&&player.x-.22<p.x+p.width/2&&oldY>=p.y-.035&&player.y<=p.y&&isLit(player.x,p.y)){player.y=p.y;player.vy=0;player.grounded=true;break;}}}
 for(const f of fireflies){if(!f.taken&&Math.hypot(player.x-f.x,player.y+.8-f.y)<.85){f.taken=true;f.group.visible=false;collected++;fuel=Math.min(level.fuel.capacity,fuel+level.fuel.pickup);sound('pickup');notify('+24 LIGHT · FIREFLY FOUND',1.3);}}
 if(player.y<level.hazards.find(h=>h.type==='sea').y){loseLife();return;}
 if(player.grounded&&Math.abs(player.x-level.goal.x)<1){sound('win');setState('complete');return;}
 if(fuel<20&&toastTime<=0)notify('LOW LIGHT · FIND A FIREFLY',1.5);
 if(toastTime>0){toastTime-=dt;if(toastTime<=0)$('toast').style.opacity=0;}
}
function draw(dt){
 simTime+=dt;uniforms.clock.value=simTime;
 const title=state==='title';
 const tx=title?5.3:Math.max(3.5,Math.min(40,player.x+4)),ty=title?2:Math.max(1.5,player.y*.35+1.8);
 cameraX+=(tx-cameraX)*(1-Math.exp(-dt*4));cameraY+=(ty-cameraY)*(1-Math.exp(-dt*4));
 camera.position.set(cameraX,cameraY+5.5,24);camera.lookAt(cameraX,cameraY,0);camera.updateMatrixWorld();
 if(title){player.x=0;player.y=0;aim.set(.97,-.25);uniforms.pool.value.set(2.8,.1);uniforms.power.value=1;}else updateAim();
 keeper.position.set(player.x,player.y,0);keeper.rotation.y=player.facing<0?-.35:.1;
 keeper.rotation.z=state==='playing'?-player.vx*.015:0;
 legs.forEach((l,i)=>{l.rotation.z=player.grounded?Math.sin(simTime*15+i*Math.PI)*Math.abs(player.vx)*.065:(i?-.25:.35);});
 warm.position.set(player.x+.5,player.y+1,1.5);
 lantern.children[0].material.emissiveIntensity=fuel>0?1.6+Math.sin(simTime*11)*.15:.15;
 personalHalo.position.set(player.x,player.y+.7,1);poolHalo.position.set(uniforms.pool.value.x,uniforms.pool.value.y,-.4);poolHalo.visible=fuel>0;
 const pos=beamGeo.attributes.position;const startX=player.x+.5,startY=player.y+.9,px=uniforms.pool.value.x,py=uniforms.pool.value.y;
 pos.setXYZ(0,startX,startY,.1);pos.setXYZ(1,px-aim.y*2.8,py+aim.x*2.8,-.2);pos.setXYZ(2,px+aim.y*2.8,py-aim.x*2.8,-.2);pos.needsUpdate=true;beamGeo.computeBoundingSphere();beam.visible=fuel>0;
 fireflies.forEach(f=>{f.group.position.y=f.y+Math.sin(simTime*2.2+f.index)*.12;f.core.rotation.y=simTime;});
 beaconBeam.rotation.x=Math.sin(simTime*.2)*.08;
 const dawn=T.MathUtils.smoothstep(player.x,34,45);ambient.intensity=2.1+dawn*1.2;scene.background=null;renderer.setClearColor(new T.Color(0x0b1026).lerp(new T.Color(0x40405c),dawn*.7));
 $('fuel-bar').style.width=fuel+'%';$('fuel-number').textContent=Math.ceil(fuel);$('fuel-bar').style.background=fuel<20?'#ef826f':'#ffd166';$('fuel-status').textContent=fuel===0?'THE FLAME IS OUT':fuel<20?'LOW LIGHT — SEEK FIREFLIES':'YOUR LANTERN MAKES STONE REAL';
 $('flies').textContent=`✧ ${collected} / ${fireflies.length}`;$('lives').textContent='Ⅰ'.repeat(lives);$('clock').textContent=formatTime(elapsed);
 renderer.render(scene,camera);
}
function frame(now){const dt=Math.min((now-last)/1000,.05);last=now;if(state==='playing'){accumulator+=dt;while(accumulator>=1/120){tick(1/120);accumulator-=1/120;}}draw(dt);requestAnimationFrame(frame);}
resetLevel(true);setState('title');requestAnimationFrame(frame);
// Read-only snapshots for reproducible browser QA. No gameplay cheats or query flags.
window.Lanternfall={snapshot:()=>({state,player:{...player},fuel,elapsed,collected,lives,lit:platforms.map(p=>isLit(p.x,p.y)),pool:{x:uniforms.pool.value.x,y:uniforms.pool.value.y},camera:{x:cameraX,y:cameraY},render:{calls:renderer.info.render.calls,triangles:renderer.info.render.triangles}}),project:(x,y)=>{const p=new T.Vector3(x,y,0).project(camera);return {x:(p.x+1)*innerWidth/2,y:(1-p.y)*innerHeight/2};}};
})();
