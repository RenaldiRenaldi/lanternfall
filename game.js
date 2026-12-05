/* LANTERNFALL — original jam implementation. World units: player feet, platform tops. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const touchDevice = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
  if (touchDevice) {
    document.body.classList.add("touch");
    $("play-footer").firstElementChild.textContent = "◀ ▶ MOVE · JUMP · DRAG TO AIM · ● SWITCH COLOUR";
    $("instructions").innerHTML = '<div><b>◀ ▶</b><span>MOVE</span></div><div><b>JUMP</b><span>JUMP</span></div><div><b>DRAG</b><span>AIM LIGHT</span></div><div><b>● COLOUR</b><span>SWITCH COLOUR</span></div>';
  }
  const requested = new URLSearchParams(location.search).get("level");
  const requestedId=requested==="vesper01"?"vesper-01":requested;
  const level = window.LANTERN_LEVELS.find((l) => l.id === requestedId) || window.LANTERN_LEVELS[0];
  const prismatic = level.world !== "VESPER";
  const campaign = [
    ["vesper-01", ...Array.from({length:7},(_,i)=>"vesper"+String(i+2).padStart(2,"0"))],
    Array.from({length:8},(_,i)=>"ember"+String(i+1).padStart(2,"0")),
    Array.from({length:8},(_,i)=>"solenne"+String(i+1).padStart(2,"0")),
  ];
  const campaignIds = campaign.flat();
  const campaignIndex = campaignIds.indexOf(level.id);
  const worldNumber = campaign.findIndex((list)=>list.includes(level.id));
  const memoryStore = {};
  const blankProfile = () => ({
    unlocked:["vesper-01"], bank:0, banked:[], upgrades:{capacity:0,radius:0,magnet:0},
    autoAdvance:false, muted:false, bestLevels:{}, bestWorlds:{}, bestTotal:{bestTime:null,bestScore:0},
    runWorlds:{}, runLevels:{}, runTime:0, runScore:0,
  });
  function availableStores() {
    const stores=[];
    try{stores.push(window.localStorage)}catch{}
    try{stores.push(window.sessionStorage)}catch{}
    return stores;
  }
  function readStored(key, fallback) {
    for (const store of availableStores()) {
      try { const value=store.getItem(key); if(value!==null) return JSON.parse(value); } catch {}
    }
    return memoryStore[key] === undefined ? fallback : memoryStore[key];
  }
  function writeStored(key, value) {
    memoryStore[key]=value;
    for (const store of availableStores()) {
      try { store.setItem(key,JSON.stringify(value)); return true; } catch {}
    }
    return false;
  }
  const profile = Object.assign(blankProfile(), readStored("lanternfall-profile",{}));
  profile.upgrades = Object.assign({capacity:0,radius:0,magnet:0},profile.upgrades||{});
  for (const key of ["capacity","radius","magnet"]) profile.upgrades[key]=Math.max(0,Math.min(2,Math.floor(Number(profile.upgrades[key])||0)));
  profile.unlocked = Array.isArray(profile.unlocked) ? profile.unlocked : ["vesper-01"];
  profile.banked = Array.isArray(profile.banked) ? profile.banked : [];
  profile.bestWorlds ||= {}; profile.runWorlds ||= {};
  const isUnlocked = (id) => profile.unlocked.includes(id);
  function saveProfile(){ writeStored("lanternfall-profile",profile); }
  function sessionGet(key) { try{return sessionStorage.getItem(key)}catch{return memoryStore[key]??null} }
  function sessionSet(key,value) { try{sessionStorage.setItem(key,String(value))}catch{memoryStore[key]=String(value)} }
  function sessionRemove(key) { try{sessionStorage.removeItem(key)}catch{} delete memoryStore[key]; }
  const colors = ["gold", "teal", "rose"];
  // Bright hues stay legible as the primary visual signal at small sizes.
  const palette = { gold: 0xffc928, teal: 0x00edc2, rose: 0xff4387 };
  let lanternColor = "gold", switchCooldown = 0;
  const matches = (color) => !color || color === "any" || color === lanternColor;
  const T = THREE;
  let renderer;
  try {
    renderer = new T.WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch (e) {
    $("error").hidden = false;
    $("error").textContent =
      "LANTERNFALL needs WebGL. Please enable hardware acceleration and reopen the game.";
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.setClearColor(0x0b1026);
  renderer.outputColorSpace = T.SRGBColorSpace;
  $("game").appendChild(renderer.domElement);
  const scene = new T.Scene();
  scene.fog = new T.FogExp2(0x18244d, 0.015);
  const camera = new T.OrthographicCamera(-14, 14, 8, -8, 0.1, 160);
  const ambient = new T.HemisphereLight(0xb8ceff, 0x3d2d65, 2.35);
  scene.add(ambient);
  const moon = new T.DirectionalLight(0xb1c8ff, 2.8);
  moon.position.set(-8, 14, 9);
  scene.add(moon);
  const warm = new T.PointLight(0xffbd58, 22, 11, 1.7);
  scene.add(warm);
  const beaconLight = new T.PointLight(0xffd166, 55, 19, 1.5);
  beaconLight.position.set(level.goal.x, 7, 2);
  scene.add(beaconLight);
  let seed = 731;
  function rand() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const material = (color, extra = {}) =>
    new T.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: 1,
      ...extra,
    });
  function mesh(geo, mat, x = 0, y = 0, z = 0, parent = scene) {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function box(w, h, d, mat, x, y, z, parent) {
    return mesh(new T.BoxGeometry(w, h, d), mat, x, y, z, parent);
  }
  const uniforms = {
    pool: { value: new T.Vector2(3, 0) },
    power: { value: 1 },
    clock: { value: 0 },
    tint: { value: new T.Color(0xffd166) },
    stoneMode: { value: 0 },
    activeMode: { value: 1 },
    litRadius: { value: 3.8 },
  };
  const rockMaterial = new T.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: `
 varying vec3 world; varying vec3 norm;
 void main(){ world=(modelMatrix*vec4(position,1.)).xyz;norm=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.); }`,
    fragmentShader: `
 uniform vec3 tint; uniform float stoneMode; uniform float activeMode; uniform vec2 pool; uniform float power; uniform float clock; uniform float litRadius; uniform float crumbleAlpha; varying vec3 world; varying vec3 norm;
 void main(){float d=distance(world.xy,pool);float lit=(1.-smoothstep(litRadius-.35,litRadius+.05,d))*power;
 if(stoneMode>0. && abs(stoneMode-activeMode)>.1) lit=0.;
 float facet=.38+.45*max(0.,dot(normalize(norm),normalize(vec3(-.4,1.,.8))));
 vec3 ghost=vec3(.12,.16,.29)*facet;vec3 stone=mix(vec3(.31,.30,.38),vec3(1.,.72,.20),max(0.,norm.y))*facet;
 if(activeMode>1. || stoneMode>0.) stone=mix(vec3(.20,.24,.34),tint,max(0.,norm.y))*facet;
 vec3 litStone=stone*(1.+lit*.72)+tint*lit*.32;
 gl_FragColor=vec4(mix(ghost,litStone,lit),mix(.32,1.,lit)*crumbleAlpha);
 #include <colorspace_fragment>
 }`,
  });
  const platforms = level.platforms.map((p, i) => {
    const group = new T.Group();
    scene.add(group);
    const mode = colors.indexOf(p.color) + 1;
    const stone = rockMaterial.clone();
    stone.uniforms = { ...uniforms, stoneMode: { value: mode }, crumbleAlpha: { value: 1 } };
    box(p.width, 0.3, p.depth, stone, p.x, p.y - 0.15, 0, group);
    const rock = mesh(
      new T.CylinderGeometry(1, 0.35, 1.65, 5, 1),
      stone,
      p.x,
      p.y - 1.1,
      0,
      group,
    );
    rock.scale.set(p.width * 0.56, 1, p.depth * 0.6);
    rock.rotation.y = 0.3 + i * 0.71;
    // Fine edge glints make the next island legible even before it wakes.
    const edge = box(
      p.width,
      0.025,
      0.035,
      material(0x8ea6c9, {
        emissive: 0x4b668e,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.68,
      }),
      p.x,
      p.y + 0.015,
      p.depth / 2,
      group,
    );
    if (mode) {
      edge.visible = false;
      // One shader face per stone: solid / dotted / dashed rim and distinct runes.
      const face = new T.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { ...uniforms, mode: { value: mode },
          hue: { value: new T.Color(palette[p.color]) },
          center: { value: new T.Vector2(p.x, p.y) }, width: { value: p.width } },
        vertexShader: `varying vec2 uvv;void main(){uvv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 uvv;uniform vec3 hue;uniform float mode;uniform float activeMode;
          uniform float width;uniform vec2 center;uniform vec2 pool;uniform float power;uniform float litRadius;
          void main(){vec2 w=center+vec2((uvv.x-.5)*width,(uvv.y-1.)*.52);
          float lit=(1.-smoothstep(litRadius-.35,litRadius+.05,distance(w,pool)))*power*step(abs(mode-activeMode),.1);
          float phase=mod(uvv.x*width,.44);
          float pattern=mode<1.5?1.:mode<2.5?1.-step(.10,phase):1.-step(.29,phase);
          float rim=step(.89,uvv.y)*pattern;
          vec2 r=vec2(fract(uvv.x*width/ .8)-.5,(uvv.y-.47)*1.4);
          float rune=mode<1.5?1.-step(.055,abs(abs(r.x)+abs(r.y)-.26)):
            mode<2.5?1.-step(.055,abs(length(r)-.23)):
            1.-step(.055,abs(abs(r.x)-abs(r.y)));
          rune*=step(.20,uvv.y)*(1.-step(.77,uvv.y));
          float a=max(rim,rune);float brightness=mode<1.5?1.:mode<2.5?.78:.58;
          gl_FragColor=vec4(mix(hue,vec3(1.),.24*(1.-lit))*brightness*(1.+lit*1.8),a*(.66+.34*lit));
          #include <colorspace_fragment>
          }`,
      });
      mesh(new T.PlaneGeometry(p.width, .52), face, p.x, p.y-.16, p.depth/2+.025, group);
    }
    const cracks = [];
    if (p.crumble) {
      for (const [ox, oy, angle] of [[-.28, .02, .75], [.08, -.02, -1.1], [.36, .01, .55]]) {
        const mark = box(.34, .035, .035, material(0x171423, { emissive: 0x46334c, emissiveIntensity: .45, transparent:true }), p.x + ox, p.y + oy, p.depth / 2 + .045, group);
        mark.rotation.z = angle; mark.visible = false; cracks.push(mark);
      }
    }
    return { ...p, group, edge, cracks, stone, crumbleTime: 0, crumbleActivated: false, crumbled: false };
  });
  // A radial, warm pool in the actual XY collision plane. No textures.
  const haloMat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { gold: { value: new T.Color(0xffbc25) } },
    vertexShader: `varying vec2 uvv;void main(){uvv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 uvv;uniform vec3 gold;void main(){float d=length(uvv-.5)*2.;float a=pow(max(0.,1.-d),1.8)*.27;gl_FragColor=vec4(gold,a);
      #include <colorspace_fragment>
    }`,
  });
  const poolHalo = mesh(new T.PlaneGeometry(8.8, 8.8), haloMat, 3, 0, -0.5);
  const personalHalo = mesh(
    new T.PlaneGeometry(6, 6),
    haloMat.clone(),
    0,
    -0.55,
    1,
  );
  const keeperTrail = [];
  for (let i = 0; i < 3; i++) {
    keeperTrail.push(mesh(new T.CircleGeometry(0.16 - i * 0.025, 12),
      new T.MeshBasicMaterial({ color: i === 0 ? 0xffd166 : 0xf5a623,
        transparent: true, opacity: 0.18 - i * 0.045, depthWrite: false }),
      0, 0, 1.2 - i * 0.02));
  }
  // One quad, with analytic angular/longitudinal falloff: no hard triangle edge.
  const beamGeo = new T.PlaneGeometry(1, 1);
  const beam = mesh(beamGeo, new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: { tint: { value: new T.Color(palette.gold) } },
    vertexShader: `varying vec2 uvv;void main(){uvv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 uvv;uniform vec3 tint;void main(){
      float along=uvv.y;
      float spread=.025+.975*along;
      float radial=abs(uvv.x-.5)*2./spread;
      float feather=exp(-radial*radial*3.5)*(1.-smoothstep(.65,1.,radial));
      float endFade=1.-smoothstep(.32,1.,along);
      float density=(.64*exp(-along*2.2)+.14)*endFade;
      gl_FragColor=vec4(tint*1.3,feather*density);
      #include <colorspace_fragment>
    }`,
  }));
  const lanternWorld = new T.Vector3();
  const sourceGlow = mesh(new T.PlaneGeometry(2.3, 2.3), new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { tint: { value: new T.Color(palette.gold) } },
    vertexShader: `varying vec2 uvv;void main(){uvv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 uvv;uniform vec3 tint;void main(){
      float d=length(uvv-.5)*2.;
      float halo=exp(-d*d*7.)*(1.-smoothstep(.65,1.,d))*.52;
      float core=exp(-d*d*270.);
      gl_FragColor=vec4(mix(tint,vec3(1.,.97,.85),core),halo+core*.9);
      #include <colorspace_fragment>
    }`,
  }));
  // Controlled black/navy cloth with a thin hue rim; bright scene lights cannot
  // turn the coat into a saturated body. The same material works on every screen.
  const keeperTint = { value: new T.Color(palette.gold) };
  function cloth(base) {
    return new T.ShaderMaterial({
      uniforms: { tint: keeperTint, base: { value: new T.Color(base) } },
      vertexShader: `varying vec3 n;varying vec3 eye;void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);
        eye=normalize(-p.xyz);gl_Position=projectionMatrix*p;}`,
      fragmentShader: `uniform vec3 tint;uniform vec3 base;varying vec3 n;varying vec3 eye;
        void main(){float rim=pow(1.-abs(dot(normalize(n),normalize(eye))),5.);
        float lanternEdge=smoothstep(-.1,.9,normalize(n).x);
        gl_FragColor=vec4(base*(.7+.3*max(0.,normalize(n).y))+tint*(rim*.17+lanternEdge*.018),1.);
        #include <colorspace_fragment>
      }`,
    });
  }
  // Keeper: oversized hood, weatherproof coat, boots, and a carried lantern.
  const keeper = new T.Group();
  scene.add(keeper);
  const coat = cloth(0x080d1c),
    gold = material(0xffffb7, { emissive: 0xffb522, emissiveIntensity: 0.9 }),
    dark = cloth(0x030611),
    skin = cloth(0x141a28);
  mesh(new T.ConeGeometry(0.37, 0.85, 6), coat, 0, 0.7, 0, keeper);
  mesh(
    new T.IcosahedronGeometry(0.3, 0),
    cloth(0x070b18),
    0,
    1.3,
    0,
    keeper,
  );
  box(0.26, 0.23, 0.1, skin, 0.07, 1.28, 0.24, keeper);
  const legs = [
    box(0.17, 0.38, 0.22, dark, -0.16, 0.2, 0, keeper),
    box(0.17, 0.38, 0.22, dark, 0.16, 0.2, 0, keeper),
  ];
  const arm = box(0.5, 0.13, 0.15, coat, 0.35, 0.95, 0.06, keeper);
  const coatAccent = cloth(0x101627);
  box(0.3, 0.08, 0.2, coatAccent, 0, 0.78, 0.23, keeper);
  const lantern = new T.Group();
  keeper.add(lantern);
  lantern.position.set(0.64, 0.85, 0.1);
  const lanternMaterial = gold.clone();
  box(0.2, 0.3, 0.19, lanternMaterial, 0, 0, 0, lantern);
  box(0.27, 0.055, 0.25, dark, 0, 0.18, 0, lantern);
  box(0.26, 0.05, 0.24, dark, 0, -0.18, 0, lantern);
  mesh(new T.TorusGeometry(0.1, 0.02, 4, 8), dark, 0, 0.25, 0, lantern);
  // Black sea and scattered moonlit ripples beneath the crossing.
  const sea = mesh(
    new T.PlaneGeometry(240, 160),
    material(0x071323, { metalness: 0.5, roughness: 0.45 }),
    22,
    -5.7,
    -18,
  );
  sea.rotation.x = -Math.PI / 2;
  const ripples = [];
  for (let i = 0; i < 95; i++) {
    const m = box(
      0.2 + rand() * 2,
      0.012,
      0.035,
      material(i % 5 === 0 ? 0x375169 : 0x1b304c),
      rand() * 100 - 25,
      -5.64,
      rand() * 55 - 22,
    );
    ripples.push(m);
  }
  for (let i = 0; i < 20; i++) {
    const x = rand() * 120 - 35,
      h = 1 + rand() * 1.4;
    const m = mesh(
      new T.ConeGeometry(0.9 + rand() * 1.5, h, 4),
      material(i % 2 ? 0x171c38 : 0x20223d),
      x,
      -5.2 + h / 2,
      -8 - rand() * 14,
    );
    m.rotation.y = rand() * 3;
  }
  // Blue hour: clip-space geometry remains a distant backdrop at every aspect
  // ratio. Reserve the top 19% for HUD, and end the veils above the play line.
  // A separate PRNG deliberately leaves every existing atmosphere seed intact.
  let skySeed = 190731;
  const skyRand = () => ((skySeed = (skySeed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const skyClock = { value: 0 };
  const skyBlocks = { value:Array.from({length:4},()=>new T.Vector4(-2,-2,-1,-1)) };
  let skyLayoutKey="";
  const skyMaskShader=`uniform vec4 skyBlocks[4];
    float clearSky(vec2 p){float a=1.;for(int i=0;i<4;i++){
      vec4 b=skyBlocks[i];a*=1.-step(b.x,p.x)*step(p.x,b.z)*step(b.y,p.y)*step(p.y,b.w);
    }return a;}`;
  const skyLayer = new T.Group();
  scene.add(skyLayer);
  const skyVertex = `varying vec2 uvv;varying vec2 screenUV;
    void main(){uvv=uv;vec4 p=modelMatrix*vec4(position,1.);screenUV=p.xy*.5+.5;
    gl_Position=vec4(p.xy,-.16+p.z,1.);}`;
  function skyQuad(w,h,x,y,fragment,extra={},additive=true,order=-100) {
    const m = mesh(new T.PlaneGeometry(w,h),new T.ShaderMaterial({
      transparent:additive,depthWrite:!additive,depthTest:true,fog:false,
      blending:additive?T.AdditiveBlending:T.NormalBlending,
      uniforms:{clock:skyClock,skyBlocks,...extra},vertexShader:skyVertex,
      fragmentShader:`varying vec2 uvv;varying vec2 screenUV;uniform float clock;
        ${skyMaskShader}
        ${additive?fragment.replace("void main()","void skyFragment()"):fragment}
        ${additive?"void main(){skyFragment();gl_FragColor.a*=clearSky(screenUV);}":""}`,
    }),x,y,0,skyLayer);
    m.frustumCulled=false;m.renderOrder=order;
    return m;
  }
  const skyGradient = skyQuad(2,2,0,0,`
    void main(){float y=screenUV.y;
      vec3 indigo=vec3(.0431,.0627,.1490),violet=vec3(.1647,.1294,.3137);
      vec3 rose=vec3(.4196,.2275,.3686),gold=vec3(.7882,.5412,.2941);
      vec3 c=mix(violet,indigo,smoothstep(.68,1.,y));
      c=mix(c,rose*.53,exp(-pow((y-.68)/.12,2.)));
      c=mix(c,gold*.38,exp(-pow((y-.625)/.025,2.))*.72);
      c=mix(vec3(.026,.043,.094),c,smoothstep(.48,.63,y));
      gl_FragColor=vec4(c,1.);
    }`,{},false);
  // One faint stellar river, with a broad, irregular dust glow underneath.
  const milkyGlow = skyQuad(2,.46,0,.44,`
    void main(){float d=(uvv.y-.5-(uvv.x-.5)*.38)*4.;
      float dust=.62+.22*sin(uvv.x*27.)+.16*sin(uvv.x*63.+uvv.y*18.);
      float a=exp(-d*d*8.)*dust*.065;
      a*=(1.-smoothstep(.76,.80,screenUV.y))*smoothstep(.63,.68,screenUV.y);
      gl_FragColor=vec4(vec3(.42,.46,.67),a);
    }`);
  function skyPoints(count,heroes) {
    const pos=[],tints=[],sizes=[],phases=[];
    for(let i=0;i<count;i++) {
      const x=skyRand()*1.98-.99;
      const y=heroes ? .18+skyRand()*.43 : .44+x*.085+(skyRand()+skyRand()+skyRand()-1.5)*.065;
      pos.push(x,y,0);
      const c=new T.Color([0xf4eedb,0xd5e4ef,0xa6d5d7][i%3]);
      tints.push(c.r,c.g,c.b);sizes.push(heroes?1.8+skyRand()*.8:.6+skyRand());
      phases.push(heroes&&i<7?skyRand()*6.28:-10);
    }
    const geo=new T.BufferGeometry();
    for(const [key,values,n] of [['position',pos,3],['tint',tints,3],['size',sizes,1],['phase',phases,1]])
      geo.setAttribute(key,new T.Float32BufferAttribute(values,n));
    const points=new T.Points(geo,new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{clock:skyClock,skyBlocks,pixelRatio:{value:Math.min(devicePixelRatio,1.75)}},
      vertexShader:`attribute vec3 tint;attribute float size;attribute float phase;uniform float pixelRatio;
        varying vec3 color;varying vec2 screenUV;varying float twinkle;varying float glow;uniform float clock;
        void main(){color=tint;screenUV=position.xy*.5+.5;glow=phase<0.?0.:1.;twinkle=phase<0.?1.:.94+.06*sin(clock*.65+phase);
        gl_Position=vec4(position.xy,-.17,1.);gl_PointSize=size*pixelRatio${heroes?'*(phase<0.?1.:2.4)':''};}`,
      fragmentShader:`varying vec3 color;varying vec2 screenUV;varying float twinkle;varying float glow;${skyMaskShader}
        void main(){float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(color,clearSky(screenUV)*${heroes?'.96':'.50'}*twinkle*mix(1.-smoothstep(.45,1.,r),(1.-smoothstep(.15,.43,r))+.08*pow(max(0.,1.-r),2.),glow));
        #include <colorspace_fragment>
        }`,
    }));
    points.frustumCulled=false;points.renderOrder=-98;skyLayer.add(points);return points;
  }
  const milkyStars=skyPoints(580,false),heroStars=skyPoints(52,true);
  // Two curtains, each one quad: vertical folds with a feathered lower edge.
  const auroras=[0x2ec4b6,0xff4387].map((color,i)=>skyQuad(1.7,.37,i?.18:-.16,i?.36:.42,`
    uniform vec3 tint;uniform float phase;uniform float alpha;
    void main(){float x=uvv.x+sin(clock*.209+phase)*.016;
      float crest=.60+.12*sin(x*7.+clock*.16+phase)+.045*sin(x*20.-clock*.12);
      float folds=pow(.5+.5*sin(x*92.+sin(x*17.+clock*.2)*2.),3.);
      float veil=exp(-pow((uvv.y-crest)/.22,2.))*(.24+folds*.76);
      float mask=smoothstep(0.,.18,uvv.x)*(1.-smoothstep(.80,1.,uvv.x));
      mask*=smoothstep(.60,.65,screenUV.y)*(1.-smoothstep(.78,.81,screenUV.y));
      gl_FragColor=vec4(tint,veil*mask*alpha);
      #include <colorspace_fragment>
    }`,{tint:{value:new T.Color(color)},phase:{value:i*2.4},alpha:{value:i?.055:.115}},true,-97));
  // Three broad scalloped puffs, lit above with a dark belly. Each costs one quad.
  const skyClouds=[[-.71,.35,.88,.23,.0016], [.12,.30,.73,.21,-.0011], [.70,.38,.66,.22,.0008]].map(([x,y,w,h,speed],i)=>{
    const m=skyQuad(w,h,x,y,`
      void main(){vec2 p=uvv;
        float d=min(length((p-vec2(.25,.45))/vec2(.25,.31)),
          min(length((p-vec2(.48,.55))/vec2(.28,.39)),length((p-vec2(.74,.43))/vec2(.25,.28))));
        float a=(1.-smoothstep(.50,1.,d))*.145;
        vec3 c=mix(vec3(.11,.14,.28),vec3(.682,.729,.867),smoothstep(.33,.70,p.y));
        gl_FragColor=vec4(c,a);
        #include <colorspace_fragment>
      }`,{},true,-96);
    // Normal blending preserves the darker underside rather than adding haze.
    m.material.blending=T.NormalBlending;
    m.position.z=-i*.002;
    return {mesh:m,x,speed,phase:i};
  });
  // Keep the moon's established lighthouse-side position, with soft layered halos.
  const moonSkyVertex=`varying vec2 uvv;varying vec2 screenUV;void main(){uvv=uv;
    vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);
    // Counter the downward view's depth offset; the moon stays at its world X.
    p.y=.49+position.y*projectionMatrix[1][1];p.z=-.2;screenUV=p.xy*.5+.5;gl_Position=p;}`;
  const moonHalos=[ [5.4,.045], [3.5,.085], [2.1,.18] ].map(([radius,alpha])=>
    mesh(new T.PlaneGeometry(radius*2,radius*2),new T.ShaderMaterial({
      transparent:true,depthWrite:false,blending:T.AdditiveBlending,
      uniforms:{alpha:{value:alpha},skyBlocks},vertexShader:moonSkyVertex,
      fragmentShader:`varying vec2 uvv;varying vec2 screenUV;uniform float alpha;${skyMaskShader}
      void main(){float r=length((uvv-.5)*2.);
        gl_FragColor=vec4(.52,.63,.88,pow(max(0.,1.-r),2.)*alpha*clearSky(screenUV));
        #include <colorspace_fragment>
      }`,
    }),31,6.4,-27));
  const moonDisc=mesh(new T.CircleGeometry(1.35,32),new T.ShaderMaterial({
    transparent:true,uniforms:{skyBlocks},vertexShader:moonSkyVertex,
    fragmentShader:`varying vec2 screenUV;${skyMaskShader}
      void main(){float a=clearSky(screenUV);if(a<.5)discard;gl_FragColor=vec4(.894,.898,.957,.94);}`,
  }),31,6.4,-26.8);
  moonDisc.frustumCulled=false;
  moonHalos.forEach(m=>{m.frustumCulled=false;});
  const mist = [];
  const mistMaterial = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { tint: { value: new T.Color(0x8794b5) }, alpha: { value: 0.05 } },
    vertexShader: `varying vec2 uvv;void main(){uvv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 uvv;uniform vec3 tint;uniform float alpha;void main(){float d=length((uvv-.5)*2.);float a=pow(max(0.,1.-d),2.)*alpha;gl_FragColor=vec4(tint,a);
      #include <colorspace_fragment>
    }`,
  });
  for (let i = 0; i < 7; i++) {
    const puff = mesh(new T.PlaneGeometry(1, 1), mistMaterial.clone(),
      rand() * 70 - 12, -0.3 + rand() * 6, -13 - rand() * 8);
    puff.scale.set(4 + rand() * 6, 0.45 + rand() * 0.65, 1);
    puff.material.uniforms.alpha.value = 0.045 + rand() * 0.025;
    mist.push({ mesh: puff, speed: 0.08 + rand() * 0.12 });
  }
  const motes = [];
  for (let i = 0; i < 34; i++) {
    const mote = mesh(new T.IcosahedronGeometry(0.045 + rand() * 0.045, 0),
      new T.MeshBasicMaterial({ color: i % 4 ? 0x2ec4b6 : 0xffd166,
        transparent: true, opacity: 0.32 + rand() * 0.45 }),
      rand() * 78 - 12, rand() * 10 - 1, -5 - rand() * 8);
    motes.push({ mesh: mote, x: mote.position.x, y: mote.position.y, phase: rand() * 6.28, speed: 0.2 + rand() * 0.25 });
  }
  // Water reads as a distant surface through sparse moving moonlit strokes.
  const waterGlints = [];
  for (let i = 0; i < 36; i++) {
    const glint = box(0.35 + rand() * 1.5, 0.018, 0.025,
      material(i % 4 ? 0x314766 : 0x607392, { transparent: true, opacity: 0.18 + rand() * 0.22, emissive: 0x182942, emissiveIntensity: 0.3 }),
      rand() * 90 - 15, -2.4 - rand() * 2.2, -3 - rand() * 7);
    waterGlints.push({ mesh: glint, x: glint.position.x, phase: rand() * 6.28 });
  }
  const starPositions = [];
  for (let i = 0; i < 220; i++)
    starPositions.push(rand() * 160 - 50, rand() * 18 - 5, -28 - rand() * 25);
  const starGeo = new T.BufferGeometry();
  starGeo.setAttribute(
    "position",
    new T.Float32BufferAttribute(starPositions, 3),
  );
  scene.add(
    new T.Points(
      starGeo,
      new T.PointsMaterial({
        color: 0xb9c9e4,
        size: 1.2,
        transparent: true,
        opacity: 0.65,
        sizeAttenuation: false,
      }),
    ),
  );
  // Lighthouse: warm window, octagonal stone tower, balcony, and a long amber beam.
  const tower = new T.Group();
  tower.position.set(level.goal.x, level.goal.y, 0);
  scene.add(tower);
  mesh(
    new T.CylinderGeometry(0.51, 0.8, 4.2, 8),
    material(0xabb3bf),
    0,
    2.1,
    0,
    tower,
  );
  mesh(
    new T.CylinderGeometry(0.56, 0.66, 0.55, 8),
    material(0x334b63),
    0,
    0.3,
    0,
    tower,
  );
  box(0.35, 0.65, 0.05, dark, 0, 0.36, 0.77, tower);
  for (let y = 1.4; y < 4; y += 1.1)
    box(0.19, 0.33, 0.06, gold, 0, y, 0.62 - y * 0.022, tower);
  mesh(
    new T.CylinderGeometry(0.92, 0.92, 0.15, 8),
    material(0x263a50),
    0,
    4.2,
    0,
    tower,
  );
  mesh(new T.CylinderGeometry(0.58, 0.58, 0.85, 8), gold, 0, 4.72, 0, tower);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    box(
      0.055,
      1,
      0.055,
      dark,
      Math.cos(a) * 0.6,
      4.7,
      Math.sin(a) * 0.6,
      tower,
    );
  }
  mesh(new T.ConeGeometry(0.95, 0.7, 8), material(0x243b50), 0, 5.5, 0, tower);
  mesh(new T.ConeGeometry(0.05, 0.6, 4), gold, 0, 6.1, 0, tower);
  const beaconBeam = mesh(
    new T.ConeGeometry(0.85, 12, 32, 1, true),
    new T.MeshBasicMaterial({
      color: 0xfff0bd,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
    }),
    -7,
    4.7,
    -1,
    tower,
  );
  beaconBeam.rotation.z = -Math.PI / 2;
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    mesh(
      new T.ConeGeometry(0.3 + rand() * 0.4, 0.6 + rand(), 4),
      material(0x42616a),
      level.goal.x + Math.cos(a) * 2,
      level.goal.y - 0.1,
      Math.sin(a) * 1.5,
    );
  }
  const fireflies = level.fireflies.map((f, i) => {
    const group = new T.Group();
    scene.add(group);
    group.position.set(f.x, f.y, 0);
    const core = mesh(
      new T.OctahedronGeometry(0.13),
      material(0x72ffe0, { emissive: 0x2ec4b6, emissiveIntensity: 2 }),
      0,
      0,
      0,
      group,
    );
    const glow = mesh(
      new T.PlaneGeometry(1.5, 1.5),
      haloMat.clone(),
      0,
      0,
      0.05,
      group,
    );
    glow.material.uniforms.gold.value = new T.Color(0x2ec4b6);
    for (let k = 0; k < 3; k++)
      mesh(
        new T.OctahedronGeometry(0.035),
        material(0xc1fff0, { emissive: 0x2ec4b6, emissiveIntensity: 2 }),
        Math.sin(k * 2) * 0.3,
        Math.cos(k * 2) * 0.25,
        0.1,
        group,
      );
    const lock = mesh(new T.TorusGeometry(.24, .025, 4, 12),
      new T.MeshBasicMaterial({ color: palette[f.color] || 0xffffff }), 0, 0, .12, group);
    lock.visible = false;
    return { ...f, group, core, glow, lock, taken: false, index: i };
  });
  const signs = (level.signs || []).map((sign) => {
    const canvas = document.createElement("canvas");
    canvas.width = 1024; canvas.height = 100;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#10182ddd"; ctx.fillRect(0, 0, 1024, 100);
    ctx.strokeStyle = "#7186a1"; ctx.strokeRect(2, 2, 1020, 96);
    ctx.font = "bold 34px Arial"; ctx.textAlign = "center";
    ctx.fillStyle = "#e4ebed"; ctx.fillText(sign.text, 512, 62);
    const sprite = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(canvas), depthTest: false }));
    sprite.position.set(sign.x, sign.y, 0); sprite.scale.set(7.5, .73, 1);
    scene.add(sprite); return { sprite, x: sign.x };
  });
  // Authored hazards; seabirds keep a generous band above the main route.
  const wisps = (level.hazards || []).filter((h) => h.type === "wisp").map((h) => {
    const group = new T.Group(); scene.add(group);
    const body = mesh(new T.IcosahedronGeometry(.48, 1),
      new T.MeshStandardMaterial({ color: 0x121225, emissive: 0x211a35, roughness: .72, flatShading: true }), 0, 0, 0, group);
    const ring = mesh(new T.TorusGeometry(.56, .035, 5, 18),
      new T.MeshBasicMaterial({ color: 0x8c78aa, transparent: true, opacity: .72 }), 0, 0, .03, group);
    const beads = [];
    for (let i=0;i<6;i++) {
      const a=i*Math.PI/3;
      beads.push(mesh(new T.IcosahedronGeometry(.055,0),
        new T.MeshBasicMaterial({color:0xc1a8dc}),Math.cos(a)*.57,Math.sin(a)*.57,.05,group));
    }
    group.position.set(h.x,h.y,-.2);
    return {...h,group,body,ring,beads};
  });
  // One mesh, ten flat triangles: dark seabird, pale belly and warm wing edges.
  // Constant horizontal speed, reflected at the band ends; no dives or targeting.
  function birdPose(b, time) {
    const width = b.x2-b.x1, travel = (time*b.speed+b.phase) % (2*width);
    return {x:b.x1+(travel<=width?travel:2*width-travel),
      y:b.y+Math.sin(time*.8+b.phase)*b.bob, facing:travel<=width?1:-1};
  }
  const birds = (level.hazards || []).filter(h=>h.type === "bird").map(h=>{
    const vertices=[], tints=[], wingVertices=[];
    function triangle(points,color,wing=false) {
      const c=new T.Color(color);
      for(const [x,y] of points){if(wing)wingVertices.push(vertices.length/3);vertices.push(x,y,0);tints.push(c.r,c.g,c.b);}
    }
    triangle([[-.42,0],[.32,.2],[.46,-.08]],0x202337);
    triangle([[-.42,0],[.46,-.08],[-.18,-.2]],0x323449);
    triangle([[-.28,-.07],[.35,-.08],[-.12,-.16]],0xd7b99a);
    triangle([[.28,.12],[.43,.29],[.57,.08]],0x282b3f);
    triangle([[.51,.16],[.73,.1],[.54,.05]],0xc9a783);
    triangle([[-.3,0],[-.68,.16],[-.59,-.14]],0x38394c);
    for(const side of [-1,1]){
      triangle([[0,.04],[side*1.02,.46],[side*.58,-.09]],0x24283d,true);
      triangle([[0,.04],[side*.99,.48],[side*1.02,.40]],0xc5a58d,true);
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    geometry.setAttribute("color",new T.Float32BufferAttribute(tints,3));
    const group=mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,fog:false}),0,0,.1);
    group.frustumCulled=false;
    return {...h,group,wingVertices,rest:vertices};
  });
  const winds = (level.hazards || []).filter((h) => h.type === "wind").map((h) => {
    const group = new T.Group(); scene.add(group);
    const width = h.x2-h.x1, height = h.y2-h.y1;
    const band = mesh(new T.PlaneGeometry(width,height),
      new T.MeshBasicMaterial({color:0x9dc6d8,transparent:true,opacity:.055,depthWrite:false,side:T.DoubleSide}),
      (h.x1+h.x2)/2,(h.y1+h.y2)/2,-.45,group);
    const streaks=[];
    for(let i=0;i<16;i++) {
      const y=h.y1+(height*(i+.5)/16), x=h.x1+((i*7)%13)/13*width;
      const streak=box(.55,.025,.025,new T.MeshBasicMaterial({color:0xa7d9e8,transparent:true,opacity:.32}),x,y,-.38,group);
      streaks.push({mesh:streak,x,y,phase:i*.67});
    }
    return {...h,group,band,streaks};
  });
  const nextButton = document.createElement("button");
  nextButton.id = "next-level"; nextButton.className = "secondary"; nextButton.hidden = true;
  nextButton.textContent = "Next crossing →";
  $("primary").after(nextButton);
  nextButton.onclick = () => {
    if (state === "paused") { showLevelSelect(); return; }
    if (state !== "complete") return;
    if ((campaignIndex + 1) % 8 === 0) { showShop(); return; }
    navigateTo(campaignIds[campaignIndex + 1], true, true);
  };
  const worldNames = ["VESPER / THE DROWNED SHORE","EMBER / THE PRISMATIC CROSSING","SOLENNE / THE LAST NIGHT"];
  const levelNumber = String((campaignIndex % 8) + 1).padStart(2,"0");
  document.querySelector(".location .eyebrow").textContent = "WORLD 0" + (worldNumber+1) + " / " + worldNames[worldNumber].split(" / ")[1];
  document.querySelector(".location strong").innerHTML = level.world + " <small>" + levelNumber + "</small>";
  let audio = null, hum = null, ambientGain = null, ambientNoiseGain = null, muted = !!profile.muted;
  function startAudio() {
    if (!audio) {
      try {
        audio = new (window.AudioContext || window.webkitAudioContext)();
        const o=audio.createOscillator(),g=audio.createGain();
        o.type="sine";o.frequency.value=73.42;g.gain.value=muted?0:.006;o.connect(g).connect(audio.destination);o.start();hum=g;
        const filter=audio.createBiquadFilter();filter.type="lowpass";filter.frequency.value=380;
        const wind=audio.createOscillator(),windGain=audio.createGain();
        wind.type="triangle";wind.frequency.value=47;windGain.gain.value=muted?0:.003;
        wind.connect(filter).connect(windGain).connect(audio.destination);wind.start();
        const buffer=audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate),data=buffer.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        const noise=audio.createBufferSource(),noiseFilter=audio.createBiquadFilter(),noiseGain=audio.createGain();
        noise.buffer=buffer;noise.loop=true;noiseFilter.type="bandpass";noiseFilter.frequency.value=260;noiseFilter.Q.value=.45;
        noiseGain.gain.value=muted?0:.006;noise.connect(noiseFilter).connect(noiseGain).connect(audio.destination);noise.start();
        ambientGain=windGain;ambientNoiseGain=noiseGain;
      } catch { return; }
    }
    audio.resume();
  }
  function sound(type) {
    if (!audio || muted) return;
    const notes={
      jump:[260,390],land:[150,220],pickup:[659,988,1318],
      "colour-switch":[440,660],"hazard-hit":[190,135,85],
      death:[180,110,65],win:[392,494,587,784,988],
    }[type];
    if(!notes)return;
    notes.forEach((n,i)=>{
      const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+i*(type==="win"?.11:.075);
      o.type=type==="jump"||type==="colour-switch"?"triangle":"sine";
      o.frequency.setValueAtTime(n,t);
      if(type==="hazard-hit")o.frequency.exponentialRampToValueAtTime(Math.max(40,n*.62),t+.18);
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(type==="win"?.06:.05,t+.012);
      g.gain.exponentialRampToValueAtTime(.001,t+.24);
      o.connect(g).connect(audio.destination);o.start(t);o.stop(t+.26);
    });
  }
  function setMuted(value) {
    muted=!!value;profile.muted=muted;saveProfile();
    const gain=muted?0:1;
    if(audio)[hum,ambientGain,ambientNoiseGain].forEach((g,i)=>g?.gain.setTargetAtTime(gain*[.006,.003,.006][i],audio.currentTime,.08));
    document.querySelectorAll("#mute-button").forEach((b)=>b.textContent=muted?"Sound: off":"Sound: on");
  }
  addEventListener("pointerdown",()=>startAudio(),{once:true});
  let state = "title",
    lives = 3,
    fuel = 100,
    elapsed = 0,
    collected = 0,
    deaths = 0,
    toastTime = 0,
    hazardInvuln = 0;
  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    grounded: true,
    coyote: 0.14,
    buffer: 0,
    facing: 1,
  };
  const keys = new Set();
  // Each button owns its pointers; moving and jumping never share a held flag.
  const touchHeld = new Map();
  const aimTouches = new Map();
  function clearTouchInput() {
    for (const pointers of touchHeld.values()) pointers.clear();
    aimTouches.clear();
    document.querySelectorAll("#touch-controls .pressed").forEach(b => b.classList.remove("pressed"));
    if (touchDevice) mouse.active = false;
  }
  function pressJump() { if (state === "playing") player.buffer = 0.14; }
  function releaseJump() { if (player.vy > 3) player.vy *= 0.48; }
  function selectColor(next) {
    if (state === "playing" && switchCooldown <= 0 && next !== lanternColor) {
      lanternColor = next;
      switchCooldown = .5;
      sound("colour-switch");
    }
  }
  const cycleColor = () => selectColor(colors[(colors.indexOf(lanternColor)+1)%3]);
  const mouse = { x: innerWidth * 0.65, y: innerHeight * 0.56, active: false };
  let aim = new T.Vector2(1, -0.25),
    cameraX = 5,
    cameraY = 2.1,
    accumulator = 0,
    last = performance.now(),
    simTime = 0;
  const ray = new T.Raycaster(),
    ndc = new T.Vector2(),
    worldMouse = new T.Vector3(),
    plane = new T.Plane(new T.Vector3(0, 0, 1), 0);
  function resize() {
    const w = innerWidth,
      h = innerHeight;
    renderer.setSize(w, h);
    // SOLENNE keeps the destination in view from the first landing to the last.
    const halfH = level.world === "SOLENNE"
      ? Math.max(6.8, (level.goal.x-level.spawn.x+8)*h/(2*w))
      : Math.max(6.8, Math.min(10.5, (14 * h) / w));
    camera.left = (-halfH * w) / h;
    camera.right = (halfH * w) / h;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();
  }
  addEventListener("resize", resize);
  resize();
  function updateAim() {
    if (mouse.active) {
      ndc.set((mouse.x / innerWidth) * 2 - 1, 1 - (mouse.y / innerHeight) * 2);
      ray.setFromCamera(ndc, camera);
      ray.ray.intersectPlane(plane, worldMouse);
      aim.set(worldMouse.x - player.x, worldMouse.y - (player.y + 0.9));
      if (aim.length() > 0.1) aim.normalize();
    } else aim.set(player.facing, -0.25).normalize();
    uniforms.pool.value.set(
      player.x + aim.x * 2.8,
      player.y + 0.9 + aim.y * 2.8,
    );
    uniforms.power.value = fuel > 0 ? 1 : 0;
  }
  // Three tiers include the starting lantern; two purchases reach the final tier.
  const upgradeCosts = [6, 12];
  const runUpgrades = Object.assign({ capacity: 0, radius: 0, magnet: 0 }, profile.upgrades);
  const upgradeEffects = () => ({
    capacity: 100 + 25 * runUpgrades.capacity,
    radius: 3.8 + 0.4 * runUpgrades.radius,
    magnet: [0.85, 1.36, 1.87][runUpgrades.magnet],
  });
  function isLit(x, y) {
    return fuel > 0 && Math.hypot(x - uniforms.pool.value.x, y - uniforms.pool.value.y) < upgradeEffects().radius;
  }
  function notify(text, duration = 3) {
    $("toast").textContent = text;
    toastTime = duration;
    $("toast").style.opacity = 1;
  }
  function resetLevel(newRun = false) {
    if (newRun) {
      lives = 3;
      deaths = 0;
    }
    lanternColor = "gold";
    switchCooldown = 0;
    hazardInvuln = 0;
    fuel = upgradeEffects().capacity;
    elapsed = 0;
    collected = 0;
    Object.assign(player, {
      x: level.spawn.x,
      y: level.spawn.y,
      vx: 0,
      vy: 0,
      grounded: true,
      coyote: 0.14,
      buffer: 0,
      facing: 1,
    });
    platforms.forEach((p) => {
      p.crumbleTime = 0; p.crumbleActivated = false; p.crumbled = false; p.group.visible = true;
      p.stone.uniforms.crumbleAlpha.value = 1;
      p.cracks.forEach((c)=>c.visible=false);
      p.group.children.forEach((child) => { if (child.material) child.material.opacity = 1; });
    });
    fireflies.forEach((f) => {
      f.taken = false;
      f.group.visible = true;
    });
    cameraX = level.world === "SOLENNE" ? (level.spawn.x+level.goal.x)/2 : 5;
    cameraY = 2.1;
    mouse.active = false;
    keys.clear();
    updateAim();
  }
  function formatTime(t) {
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  }
  function scoreForLevel() {
    const target=level.charts.timeTarget;
    const timePoints=Math.round(500*Math.max(0,Math.min(1,2-elapsed/target)));
    return 1000+timePoints+collected*100;
  }
  const medalFor = (time, par) => time <= par ? "gold" : time <= par * 1.25 ? "silver" : time <= par * 1.6 ? "bronze" : null;
  function recordCompletion() {
    profile.bestLevels ||= {};
    const best=profile.bestLevels[level.id];
    const bestTime=best ? Math.min(best.bestTime,elapsed) : elapsed;
    profile.bestLevels[level.id]={bestTime,medal:medalFor(bestTime,level.par)};
    const previous=profile.bestWorlds[level.world]||{bestTime:null,bestScore:0};
    // Replaying one crossing must neither duplicate its score nor turn a
    // selected world finale into a faster eight-crossing world record.
    profile.runLevels ||= {};
    profile.runLevels[level.id]={time:elapsed,score:scoreForLevel()};
    const sum=(ids)=>ids.reduce((total,id)=>{
      const result=profile.runLevels[id];
      if(result){total.time+=result.time;total.score+=result.score;}
      return total;
    },{time:0,score:0});
    const run=sum(campaign[worldNumber]);profile.runWorlds[level.world]=run;
    if(campaign[worldNumber].every(id=>profile.runLevels[id]))profile.bestWorlds[level.world]={
      bestTime:previous.bestTime==null?run.time:Math.min(previous.bestTime,run.time),
      bestScore:Math.max(previous.bestScore,run.score)};
    const aggregate=sum(campaignIds);profile.runTime=aggregate.time;profile.runScore=aggregate.score;
    if(campaignIds.every(id=>profile.runLevels[id])){
      const total=profile.bestTotal||{bestTime:null,bestScore:0};
      profile.bestTotal={bestTime:total.bestTime==null?profile.runTime:Math.min(total.bestTime,profile.runTime),
        bestScore:Math.max(total.bestScore,profile.runScore)};
    }
    const next=campaignIds[campaignIndex+1];
    if(next&&!profile.unlocked.includes(next))profile.unlocked.push(next);
    saveProfile();
  }
  function navigateTo(id,carryLives=false,continueRun=false) {
    if(carryLives)sessionSet("lanternfall-next-lives",lives);
    if(continueRun){sessionSet("lanternfall-continue-run","1");sessionSet("lanternfall-autostart","1");}
    const url=new URL(location.href);url.searchParams.set("level",id);location.href=url.href;
  }
  function showTitleTools(visible) {
    const tools=$("title-tools");if(tools)tools.hidden=!visible;
    nextButton.hidden=visible||!["paused","complete"].includes(state);
  }
  function showMenu(title,kicker,description,html) {
    $("screen-kicker").textContent=kicker;$("screen-title").innerHTML=title;
    $("screen-rule").textContent="";$("screen-description").innerHTML=description;
    $("primary").hidden=true;$("secondary").hidden=true;
    $("instructions").hidden=true;$("screen-note").hidden=true;
    $("results").hidden=false;$("results").innerHTML=html;
    document.querySelector(".intro-line").hidden=true;showTitleTools(false);
  }
  function returnToTitle(){setState("title");showTitleTools(true);}
  function showLevelSelect() {
    setState("title");
    const worlds=[["VESPER",campaign[0]],["EMBER",campaign[1]],["SOLENNE",campaign[2]]];
    const groups=worlds.map(([world,ids],wi)=>'<section class="level-world"><h3>0'+(wi+1)+' · '+world+'</h3><div class="level-grid">'+ids.map((id,i)=>{
      const data=window.LANTERN_LEVELS.find((l)=>l.id===id),unlocked=isUnlocked(id);
      const medal=profile.bestLevels?.[id]?.medal;
      return '<button class="level-choice '+(unlocked?"":"locked")+'" data-level="'+id+'" '+(unlocked?"":"disabled")+'><b>'+String(i+1).padStart(2,"0")+'</b><span>'+data.name+'</span>'+(medal?'<i class="medal '+medal+'" aria-label="'+medal+' medal">◆</i>':unlocked?"":"<i>LOCKED</i>")+'</button>';
    }).join("")+'</div></section>').join("");
    showMenu("CHOOSE A<span> CROSSING</span>","WORLD / LEVEL SELECT","The route opens one crossing at a time.",groups+'<button class="secondary" data-back>Back to the night</button>');
    $("results").querySelectorAll("[data-level]").forEach((b)=>b.onclick=()=>navigateTo(b.dataset.level));
    $("results").querySelector("[data-back]").onclick=returnToTitle;
  }
  function showLeaderboard() {
    setState("title");
    const rows=["VESPER","EMBER","SOLENNE"].map((world,i)=>{
      const r=profile.bestWorlds[world]||{};
      return '<tr><th>0'+(i+1)+' · '+world+'</th><td>'+(r.bestTime==null?"—":formatTime(r.bestTime))+'</td><td>'+(r.bestScore||0).toLocaleString()+'</td></tr>';
    }).join("");
    const total=profile.bestTotal||{};
    showMenu("NIGHT<span> RECORDS</span>","LOCAL BESTS","Your fastest crossings and highest scores stay on this device.",
      '<div class="leaderboard"><table><thead><tr><th>WORLD</th><th>BEST TIME</th><th>BEST SCORE</th></tr></thead><tbody>'+rows+'</tbody><tfoot><tr><th>TOTAL</th><td>'+(total.bestTime==null?"—":formatTime(total.bestTime))+'</td><td>'+(total.bestScore||0).toLocaleString()+'</td></tr></tfoot></table></div><button class="secondary" data-back>Back</button>');
    $("results").querySelector("[data-back]").onclick=returnToTitle;
  }
  function showShop() {
    setState("title");
    const effects=upgradeEffects();
    const names={capacity:"Lantern capacity",radius:"Lit radius",magnet:"Firefly magnet"};
    const values={capacity:["100","125","150"],radius:["3.8","4.2","4.6"],magnet:["0.85","1.36","1.87"]};
    const cards=Object.keys(names).map((key)=>{
      const tier=runUpgrades[key],cost=upgradeCosts[tier],max=tier>=2;
      const effect=key==="capacity"?values.capacity[tier+1]+" LIGHT":key==="radius"?values.radius[tier+1]+" units":values.magnet[tier+1]+" units";
      return '<article class="upgrade-card"><h3>'+names[key]+' · TIER '+(tier+1)+'/3</h3><p>Current: '+(key==="capacity"?effects.capacity+" LIGHT":key==="radius"?effects.radius+" units":effects.magnet+" units")+'</p><p>Next: '+(max?"MAX":effect)+'</p><button class="upgrade-buy" data-upgrade="'+key+'" '+(max||profile.bank<cost?"disabled":"")+'>Buy · '+(max?"MAX":cost+" fireflies")+'</button></article>';
    }).join("");
    const nextWorld=worldNumber<2?campaign[worldNumber+1][0]:null;
    const story=worldNumber===0?"Beyond the drowned shore, the stones begin answering colours.":worldNumber===1?"The coloured tides converge. The lighthouse is almost within reach.":"The final lamp burns steady; the keeper has found the way home.";
    showMenu("BETWEEN<span> WORLDS</span>","THE LIGHT YOU CARRY","“"+story+"”<br>Each little light found along the way can strengthen the next crossing.",
      '<p class="bank">FIREFLY BANK · <b id="shop-bank">'+profile.bank+'</b></p><div class="upgrade-shop">'+cards+'</div><button class="primary" id="next-world">'+(nextWorld?"Set out for "+(worldNumber===0?"EMBER":"SOLENNE"):"Return to the lighthouse")+' →</button><button class="secondary" data-leaderboard>View local bests</button>');
    $("results").querySelectorAll("[data-upgrade]").forEach((b)=>b.onclick=()=>{
      const key=b.dataset.upgrade,tier=runUpgrades[key],cost=upgradeCosts[tier];
      if(tier<2&&profile.bank>=cost){profile.bank-=cost;runUpgrades[key]++;profile.upgrades[key]=runUpgrades[key];saveProfile();showShop();}
    });
    $("results").querySelector("#next-world").onclick=()=>nextWorld?navigateTo(nextWorld,true,true):returnToTitle();
    $("results").querySelector("[data-leaderboard]").onclick=showLeaderboard;
  }

  let autoAdvanceTimer=null;
  function setState(next) {
    if(autoAdvanceTimer){clearTimeout(autoAdvanceTimer);autoAdvanceTimer=null;}
    const previousState=state;
    state = next;
    if(next==="complete"&&previousState!=="complete")recordCompletion();
    if (next === "title") {
      cameraX = 34;
      cameraY = 2;
    } else if (["dead", "gameover", "complete"].includes(next)) {
      const fell = ["dead", "gameover"].includes(next) &&
        player.y < level.hazards.find((h) => h.type === "sea").y;
      cameraX = (fell ? level.spawn.x : player.x) - 8;
      cameraY = Math.max(1.5, (fell ? level.spawn.y : player.y) * 0.35 + 1.8);
    }
    keys.clear();
    clearTouchInput();
    player.buffer = 0;
    accumulator = 0;
    const playing = next === "playing";
    $("hud").hidden = !playing;
    $("play-footer").hidden = !playing;
    $("touch-controls").hidden = !playing;
    $("screen").hidden = playing;
    if (hum)
      hum.gain.setTargetAtTime(muted?0:(playing ? 0.012 : 0.004), audio.currentTime, 0.2);
    nextButton.hidden = !["paused", "complete"].includes(next);
    if (playing) { showTitleTools(false); return; }
    showTitleTools(next === "title");
    $("toast").style.opacity = 0;
    toastTime = 0;
    $("results").hidden = true;
    $("primary").hidden = false;
    $("secondary").hidden = next === "title";
    $("secondary").textContent = "Return to title";
    $("primary").textContent = "Continue crossing →";
    $("instructions").hidden = next !== "title";
    $("screen-note").hidden = next !== "title";
    document.querySelector(".intro-line").hidden = next !== "title";
    const info = {
      title: [
        "A NIGHTFALL PLATFORMER",
        "LANTERN<span>FALL</span>",
        "LIGHT IS THE PATH",
        "The sea took the roads.<br>Carry their light back to the lighthouse.",
        "Enter the night",
      ],
      paused: [
        "THE NIGHT CAN WAIT",
        "TAKE A<span>BREATH</span>",
        "PAUSED",
        "Your light is safe here.",
        "Continue crossing",
      ],
      dead: [
        "THE SEA REMEMBERS",
        "LIGHT<span>LOST</span>",
        "KEEP THE FLAME",
        `${lives} ${lives === 1 ? "life" : "lives"} left. Aim toward the next landing.<br>Fireflies refill your lantern.`,
        "Try the crossing",
      ],
      gameover: [
        "THE LAST EMBER",
        "NIGHT<span>FALLS</span>",
        "GAME OVER",
        "Even a lighthouse keeper starts again.<br>Three new lives. One small light.",
        "Rekindle lantern",
      ],
      complete: [
        "WORLD 0" + (worldNumber+1) + " / " + level.world,
        (campaignIndex+1)%8===0 ? "A WORLD<span> REMEMBERS</span>" : "A LIGHT<span> RETURNS</span>",
        (campaignIndex+1)%8===0 ? "WORLD COMPLETE" : "THE SHORE REMEMBERS",
        (campaignIndex+1)%8===0 ? "The lighthouse opens a new horizon.<br>Your fireflies can strengthen the next crossing." : "The lighthouse is burning again.<br>For tonight, the sea has lost.",
        "Cross again",
      ],
    }[next];
    $("screen-kicker").textContent = info[0];
    $("screen-title").innerHTML = info[1];
    $("screen-rule").textContent = info[2];
    $("screen-description").innerHTML = info[3];
    $("primary").innerHTML = info[4] + " <span>→</span>";
    if (next === "complete") {
      nextButton.textContent=(campaignIndex+1)%8===0?"Open the upgrade shop →":"Next crossing →";
      $("primary").textContent="Replay this crossing";
      $("secondary").textContent="World / level select";
      $("secondary").hidden=false;
      const earned = [
        true,
        collected >= level.charts.fireflyTarget,
        elapsed <= level.charts.timeTarget,
      ];
      $("results").hidden = false;
      $("results").innerHTML =
        `<div class="stats"><div>${formatTime(elapsed)}<small>CROSSING TIME</small></div><div>${collected} / ${fireflies.length}<small>FIREFLIES</small></div><div>${earned.filter(Boolean).length} / 3<small>STAR CHARTS</small></div></div><div class="charts">${earned.map((e, i) => `<div class="chart ${e ? "earned" : ""}" title="${level.charts.descriptions[i]}" aria-label="${level.charts.descriptions[i]}: ${e ? "earned" : "not earned"}">✧</div>`).join("")}</div>`;
      const medal=medalFor(elapsed,level.par);
      $("results").insertAdjacentHTML("afterbegin",`<p class="medal ${medal||""}" id="level-medal">PAR ${formatTime(level.par)} — ${medal?medal.toUpperCase():"NO MEDAL"}</p>`);
    }
    if(next==="complete"&&profile.autoAdvance&&campaignIndex<23)autoAdvanceTimer=setTimeout(()=>nextButton.click(),3200);
  }
  $("primary").onclick = () => {
    startAudio();
    if (state === "paused") {
      setState("playing");
      return;
    }
    const startingTitle=state==="title";
    const startingNewRun=startingTitle||state==="gameover";
    const continuingRun=startingTitle&&sessionGet("lanternfall-continue-run")==="1";
    if(startingNewRun){
      sessionRemove("lanternfall-continue-run");
      if(!continuingRun){
        profile.bank=0;profile.banked=[];profile.upgrades={capacity:0,radius:0,magnet:0};
        profile.runWorlds={};profile.runLevels={};profile.runTime=0;profile.runScore=0;
        runUpgrades.capacity=runUpgrades.radius=runUpgrades.magnet=0;saveProfile();
      }
    }
    resetLevel(state !== "dead");
    if(startingTitle){
      const carried=Number(sessionGet("lanternfall-next-lives"));
      if(carried>=1&&carried<=3)lives=carried;
      sessionRemove("lanternfall-next-lives");
    }
    setState("playing");
    notify("AIM AT THE STONE. JUMP INTO THE LIGHT.", 4);
  };
  $("secondary").onclick = () => {
    if(state==="complete"||state==="paused"){showLevelSelect();return;}
    resetLevel(true);returnToTitle();
  };
  $("select-open").onclick=showLevelSelect;
  $("leaderboard-open").onclick=showLeaderboard;
  $("auto-advance").onclick=()=>{profile.autoAdvance=!profile.autoAdvance;saveProfile();$("auto-advance").textContent="Auto advance: "+(profile.autoAdvance?"ON":"OFF")};
  $("auto-advance").textContent="Auto advance: "+(profile.autoAdvance?"ON":"OFF");
  $("mute-button").textContent=muted?"Sound: off":"Sound: on";
  $("mute-button").onclick=()=>{startAudio();setMuted(!muted)};
  function pause() {
    if (state === "playing") setState("paused");
    else if (state === "paused") setState("playing");
  }
  $("pause-button").onclick = pause;
  addEventListener("keydown", (e) => {
    if (
      ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(
        e.code,
      )
    )
      e.preventDefault();
    if (e.repeat) return;
    if (e.code === "Escape" || e.code === "KeyP") {
      pause();
      return;
    }
    if (state === "playing" && ["KeyQ", "Digit1", "Digit2", "Digit3"].includes(e.code)) {
      const next = e.code === "KeyQ" ? colors[(colors.indexOf(lanternColor)+1)%3] : colors[Number(e.code.slice(-1))-1];
      selectColor(next);
      return;
    }
    keys.add(e.code);
    if (state === "playing" && ["Space", "KeyW", "ArrowUp"].includes(e.code))
      pressJump();
  });
  addEventListener("keyup", (e) => {
    keys.delete(e.code);
    if (["Space", "KeyW", "ArrowUp"].includes(e.code)) releaseJump();
  });
  addEventListener("mousemove", (e) => {
    // Touch compatibility mouse events must not latch aim after a drag/tap ends.
    if (touchDevice) return;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  });
  if (touchDevice) {
    for (const [id, action] of [["touch-left", "left"], ["touch-right", "right"], ["touch-jump", "jump"], ["touch-colour", "colour"]]) {
      const button = $(id), pointers = new Set();
      touchHeld.set(action, pointers);
      button.addEventListener("touchstart", e => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
      button.addEventListener("pointerdown", e => {
        e.preventDefault(); e.stopPropagation();
        if (state !== "playing" || pointers.has(e.pointerId)) return;
        // Re-register after pause/reset clears all input.
        touchHeld.set(action, pointers);
        pointers.add(e.pointerId); button.classList.add("pressed");
        if (action === "jump") pressJump();
        if (action === "colour") cycleColor();
      });
      const release = e => {
        e.preventDefault(); e.stopPropagation();
        if (!pointers.delete(e.pointerId)) return;
        if (!pointers.size) {
          button.classList.remove("pressed");
          if (action === "jump") releaseJump();
        }
      };
      for (const event of ["pointerup", "pointercancel", "pointerleave", "lostpointercapture"]) button.addEventListener(event, release);
      // Touch pointers implicitly capture: release that capture so sliding off
      // a button produces pointerleave, just like mouse/pen input.
      button.addEventListener("gotpointercapture", e => button.releasePointerCapture(e.pointerId));
      button.addEventListener("click", e => { e.preventDefault(); e.stopPropagation(); });
    }
    const canvas = renderer.domElement;
    const aimTouch = e => {
      if (e.pointerType !== "touch" || state !== "playing") return;
      e.preventDefault();
      aimTouches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      Object.assign(mouse, aimTouches.get(e.pointerId), { active: true });
    };
    canvas.addEventListener("pointerdown", e => {
      aimTouch(e);
      if (aimTouches.has(e.pointerId)) canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", e => { if (aimTouches.has(e.pointerId)) aimTouch(e); });
    const endAim = e => {
      if (!aimTouches.delete(e.pointerId)) return;
      const remaining = [...aimTouches.values()].pop();
      if (remaining) Object.assign(mouse, remaining, { active: true });
      else mouse.active = false;
    };
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(event, endAim);
  }
  addEventListener("blur", () => {
    keys.clear();
    if (state === "playing") setState("paused");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && state === "playing") setState("paused");
  });
  function loseLife() {
    lives--;
    deaths++;
    sound("death");
    setState(lives > 0 ? "dead" : "gameover");
  }
  function tick(dt) {
    if (state !== "playing") return;
    elapsed += dt;
    switchCooldown = Math.max(0, switchCooldown - dt);
    fuel = Math.max(0, fuel - level.fuel.drain * dt);
    updateAim();
    const direction =
      (keys.has("KeyD") || keys.has("ArrowRight") || touchHeld.get("right")?.size ? 1 : 0) -
      (keys.has("KeyA") || keys.has("ArrowLeft") || touchHeld.get("left")?.size ? 1 : 0);
    // Include wind in the desired airborne drift so input acceleration does not
    // erase the gust on the following physics tick.
    const gust = player.grounded ? 0 : winds.reduce((sum,w)=>sum+(
      player.x>=w.x1&&player.x<=w.x2&&player.y>=w.y1&&player.y<=w.y2
        ? w.strength*w.direction*.45 : 0),0);
    const target = T.MathUtils.clamp(direction * 5.8 + gust,-8.5,8.5);
    player.vx += Math.max(-35 * dt, Math.min(35 * dt, target - player.vx));
    if (direction) player.facing = direction;
    player.coyote = player.grounded ? 0.14 : Math.max(0, player.coyote - dt);
    player.buffer = Math.max(0, player.buffer - dt);
    if (player.buffer > 0 && player.coyote > 0) {
      player.vy = 9.6;
      player.grounded = false;
      player.coyote = 0;
      player.buffer = 0;
      sound("jump");
    }
    const oldY = player.y;
    const wasGrounded = player.grounded;
    player.vy -= 24 * dt;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.grounded = false;
    updateAim();
    if (player.vy <= 0) {
      for (const p of platforms) {
        if (
          player.x + 0.22 > p.x - p.width / 2 &&
          player.x - 0.22 < p.x + p.width / 2 &&
          oldY >= p.y - 0.035 &&
          player.y <= p.y &&
          isLit(player.x, p.y) && matches(p.color) && !p.crumbled
        ) {
          player.y = p.y;
          player.vy = 0;
          player.grounded = true;
          if (!wasGrounded) {
            player.landSquash = 0.14;
            sound("land");
          }
          break;
        }
      }
    }
    const standing = platforms.find((p) => player.grounded && Math.abs(player.y-p.y)<.001 &&
      player.x+.22>p.x-p.width/2 && player.x-.22<p.x+p.width/2);
    for (const p of platforms) {
      if (!p.crumble) continue;
      if (standing === p && !p.crumbled) p.crumbleActivated = true;
      if (p.crumbleActivated && !p.crumbled) {
        p.crumbleTime += dt;
        if (p.crumbleTime >= 2) { p.crumbled = true; if(standing===p){player.grounded=false;player.vy=Math.min(player.vy,0);} }
      }
    }
    for (const f of fireflies) {
      if (!f.taken && matches(f.color) && Math.hypot(player.x - f.x, player.y + 0.8 - f.y) < upgradeEffects().magnet) {
        f.taken = true;
        f.group.visible = false;
        collected++;
        const bankKey=level.id+":"+f.index;
        if(!profile.banked.includes(bankKey)){profile.banked.push(bankKey);profile.bank++;saveProfile();}
        fuel = Math.min(upgradeEffects().capacity, fuel + level.fuel.pickup);
        sound("pickup");
        notify("+24 LIGHT · FIREFLY FOUND", 1.3);
      }
    }
    hazardInvuln = Math.max(0, hazardInvuln - dt);
    if (hazardInvuln <= 0) {
      for (const w of wisps) {
        if (Math.hypot(player.x-w.group.position.x, player.y+.75-w.group.position.y) < .82) {
          fuel = Math.max(0, fuel - 15);
          hazardInvuln = 1;
          const away = player.x < w.group.position.x ? -1 : 1;
          player.vx = away * 5.2; player.vy = Math.max(player.vy, 3.1); player.grounded = false;
          sound("hazard-hit");
          notify("GLOOM WISP · −15 LIGHT",1.2);
          break;
        }
      }
    }
    if (hazardInvuln <= 0) {
      for (const b of birds) {
        const p=birdPose(b,elapsed);
        if (Math.hypot(player.x-p.x,player.y+.75-p.y) < .72) {
          fuel=Math.max(0,fuel-10); hazardInvuln=1;
          const away=player.x<p.x?-1:1;
          // A tiny nudge only on safe support. Never add lateral motion in air
          // or toward a ledge; the small upward lift cannot remove support.
          const support=platforms.find(p=>player.grounded && !p.crumbled &&
            matches(p.color) && isLit(p.x,p.y) && Math.abs(player.y-p.y)<.1 &&
            Math.abs(player.x+away*.3-p.x)<p.width/2-.5);
          player.vx=support?away*.6:0;
          player.vy=Math.max(player.vy,1.2); player.grounded=false;
          sound("hazard-hit"); notify("SEABIRD · −10 LIGHT",1.2);
          break;
        }
      }
    }
    if (player.y < level.hazards.find((h) => h.type === "sea").y) {
      loseLife();
      return;
    }
    if (player.grounded && Math.abs(player.x - level.goal.x) < 1) {
      sound("win");
      setState("complete");
      return;
    }
    if (fuel < 20 && toastTime <= 0) notify("LOW LIGHT · FIND A FIREFLY", 1.5);
    if (toastTime > 0) {
      toastTime -= dt;
      if (toastTime <= 0) $("toast").style.opacity = 0;
    }
  }
  function draw(dt) {
    simTime += dt;
    uniforms.clock.value = simTime;
    skyClock.value += dt;
    // Read layout only on state/viewport changes, before this frame's DOM writes.
    const skyKey=state+":"+innerWidth+":"+innerHeight;
    if(skyKey!==skyLayoutKey){
      skyLayoutKey=skyKey;
      [".location",".fuel-block",".counters","#mute-button"].forEach((selector,i)=>{
        const el=document.querySelector(selector),r=el.getBoundingClientRect();
        const visible=r.width>0&&r.height>0;
        skyBlocks.value[i].set(visible?(r.left-8)/innerWidth:-2,visible?1-(r.bottom+8)/innerHeight:-2,
          visible?(r.right+8)/innerWidth:-1,visible?1-(r.top-8)/innerHeight:-1);
      });
    }
    auroras.forEach((veil,i)=>{veil.position.x=(i?.18:-.16)+Math.sin(skyClock.value*.209+i*2.4)*.028;});
    skyClouds.forEach(cloud=>{cloud.mesh.position.x=cloud.x+Math.sin(skyClock.value*.04+cloud.phase)*cloud.speed/.04;});
    uniforms.activeMode.value = colors.indexOf(lanternColor) + 1;
    uniforms.litRadius.value = upgradeEffects().radius;
    uniforms.tint.value.set(palette[lanternColor]);
    warm.color.set(palette[lanternColor]);
    beam.material.uniforms.tint.value.set(palette[lanternColor]);
    haloMat.uniforms.gold.value.set(palette[lanternColor]);
    personalHalo.material.uniforms.gold.value.copy(haloMat.uniforms.gold.value);
    keeperTint.value.set(palette[lanternColor]);
    lanternMaterial.color.set(0xfff5db).lerp(keeperTint.value, .25);
    lanternMaterial.emissive.set(palette[lanternColor]);
    sourceGlow.material.uniforms.tint.value.copy(keeperTint.value);
    keeperTrail.forEach((t) => t.material.color.set(palette[lanternColor]));
    wisps.forEach((w) => {
      w.group.position.set(w.x + Math.sin(simTime*w.speed+w.phase)*w.rangeX,
        w.y + Math.sin(simTime*w.speed*.73+w.phase)*w.rangeY,-.2);
      w.group.rotation.z = simTime*.28;
      w.ring.material.opacity = .58 + .16*Math.sin(simTime*3+w.phase);
    });
    birds.forEach(b=>{
      const pose=birdPose(b,elapsed);
      b.group.position.set(pose.x,pose.y,.1); b.group.scale.x=pose.facing;
      const points=b.group.geometry.attributes.position;
      const flap=Math.sin(elapsed*2.2)*.2;
      b.wingVertices.forEach(i=>{points.array[i*3+1]=b.rest[i*3+1]+Math.abs(b.rest[i*3])*flap;});
      points.needsUpdate=true;
    });
    winds.forEach((w) => w.streaks.forEach((st) => {
      const bandWidth=w.x2-w.x1;
      const drift=(st.x-w.x1 + simTime*(.65+Math.abs(w.strength)*.12)*w.direction + bandWidth)%bandWidth;
      st.mesh.position.x=w.x1+(drift+bandWidth)%bandWidth;
      st.mesh.position.y = st.y + Math.sin(simTime*1.5+st.phase)*.05;
    }));
    platforms.forEach((p) => {
      if (!p.crumble) return;
      const fading = p.crumbleTime >= 1.5;
      p.stone.uniforms.crumbleAlpha.value = fading ? Math.max(.22,1-(p.crumbleTime-1.5)*1.25) : 1;
      p.cracks.forEach((c,i) => { c.visible = fading; c.material.opacity = Math.min(.95,.25+(p.crumbleTime-1.5)*1.35+i*.12); });
      if (fading && !p.crumbled) p.group.children.forEach((child) => {
        if (child.material) child.material.opacity = Math.max(.22,1-(p.crumbleTime-1.5)*1.25);
      });
      if (p.crumbled) p.group.visible = false;
    });
    signs.forEach((s) => {
      s.sprite.visible = state === "playing" || state === "paused";
      s.sprite.position.x = Math.max(s.x, cameraX - camera.right + 4.25);
    });
    const title = state === "title";
    const outcomePose = ["dead", "gameover"].includes(state) &&
      player.y < level.hazards.find((h) => h.type === "sea").y;
    const titlePlatform = title ? level.platforms.reduce((best, p) =>
      Math.abs(p.x - (cameraX + 4)) < Math.abs(best.x - (cameraX + 4)) ? p : best,
    level.platforms[0]) : null;
    const displayX = title ? titlePlatform.x : outcomePose ? level.spawn.x : state === "complete" ? player.x - 2 : player.x;
    const displayY = title ? titlePlatform.y : outcomePose ? level.spawn.y : player.y;
    const resultScreen = ["dead", "gameover", "complete"].includes(state);
    const tx = title ? 34 : resultScreen
      ? displayX - 8
      : level.world === "SOLENNE" ? (level.spawn.x+level.goal.x)/2
      : Math.max(3.5, Math.min(40, player.x + 4)),
      ty = title ? 2 : Math.max(1.5, displayY * 0.35 + 1.8);
    cameraX += (tx - cameraX) * (1 - Math.exp(-dt * 4));
    cameraY += (ty - cameraY) * (1 - Math.exp(-dt * 4));
    camera.position.set(cameraX, cameraY + 5.5, 24);
    camera.lookAt(cameraX, cameraY, 0);
    camera.updateMatrixWorld();
    if (title) {
      player.x = 0;
      player.y = 0;
      aim.set(0.98, -0.18).normalize();
      uniforms.pool.value.set(displayX + aim.x * 2.8, displayY + 0.9 + aim.y * 2.8);
      uniforms.power.value = 1;
    } else if (outcomePose || state === "complete") {
      aim.set(player.facing, -0.25).normalize();
      uniforms.pool.value.set(displayX + aim.x * 2.8, displayY + 0.9 + aim.y * 2.8);
      uniforms.power.value = 1;
    } else updateAim();
    keeper.position.set(displayX, displayY, 0);
    keeper.rotation.y = player.facing < 0 ? -0.35 : 0.1;
    keeper.rotation.z = state === "playing" ? -player.vx * 0.015 : 0;
    if (player.landSquash > 0) player.landSquash = Math.max(0, player.landSquash - dt);
    const squash = player.landSquash ? 1 - Math.sin((player.landSquash / 0.14) * Math.PI) * 0.14 : 1;
    keeper.scale.set(1.22 + (1 - squash) * 0.35, 1.22 * squash, 1.22);
    legs.forEach((l, i) => {
      l.rotation.z = player.grounded
        ? Math.sin(simTime * 15 + i * Math.PI) * Math.abs(player.vx) * 0.065
        : i
          ? -0.25
          : 0.35;
    });
    warm.position.set(displayX + 0.5, displayY + 1, 1.5);
    lantern.children[0].material.emissiveIntensity =
      fuel > 0 || outcomePose ? 0.85 + Math.sin(simTime * 11) * 0.1 : 0.15;
    personalHalo.position.set(displayX, displayY + 0.7, -0.55);
    keeperTrail.forEach((trail, i) => {
      trail.position.set(displayX - player.vx * (0.035 + i * 0.035),
        displayY + 0.65 - i * 0.06, 1.18 - i * 0.025);
      trail.material.opacity = state === "playing" && !player.grounded ? 0.18 - i * 0.045 : 0.035 - i * 0.008;
    });
    poolHalo.position.set(uniforms.pool.value.x, uniforms.pool.value.y, -0.4);
    poolHalo.visible = fuel > 0 || outcomePose;
    // Use the carried lantern after keeper scale, lean and facing are applied.
    keeper.updateMatrixWorld(true);
    lantern.getWorldPosition(lanternWorld);
    sourceGlow.position.copy(lanternWorld);
    sourceGlow.position.z += .2;
    warm.position.copy(lanternWorld);
    warm.position.z += 1.3;
    const pos = beamGeo.attributes.position;
    const dx = uniforms.pool.value.x - lanternWorld.x;
    const dy = uniforms.pool.value.y - lanternWorld.y;
    const length = Math.hypot(dx, dy) || 1;
    const ux = dx / length, uy = dy / length;
    const reach = length + 2.4, width = 3.8;
    // PlaneGeometry vertex order: upper-left, upper-right, lower-left, lower-right.
    for (let i = 0; i < 4; i++) {
      const far = i < 2, side = i % 2 ? 1 : -1;
      pos.setXYZ(i, lanternWorld.x + (far ? ux * reach : 0) - uy * width * side,
        lanternWorld.y + (far ? uy * reach : 0) + ux * width * side,
        far ? -.25 : lanternWorld.z);
    }
    pos.needsUpdate = true;
    beamGeo.computeBoundingSphere();
    beam.visible = sourceGlow.visible = fuel > 0 || outcomePose;
    fireflies.forEach((f) => {
      f.group.position.y = f.y + Math.sin(simTime * 2.2 + f.index) * 0.12;
      f.core.rotation.y = simTime;
      const locked = !matches(f.color);
      f.lock.visible = locked;
      f.core.material.emissiveIntensity = locked ? .15 : 2;
      f.core.material.color.set(f.color && f.color !== "any" ? palette[f.color] : 0x72ffe0);
      f.core.material.emissive.set(f.color && f.color !== "any" ? palette[f.color] : 0x2ec4b6);
      f.glow.visible = !locked;
      f.glow.material.uniforms.gold.value.copy(f.core.material.emissive);
    });
    mist.forEach(({ mesh: cloud, speed }, i) => {
      cloud.position.x += dt * speed;
      if (cloud.position.x > cameraX + 28) cloud.position.x = cameraX - 40 - i * 2;
    });
    motes.forEach((m) => {
      m.mesh.position.x = m.x + Math.sin(simTime * m.speed + m.phase) * 0.7;
      m.mesh.position.y = m.y + Math.sin(simTime * m.speed * 1.7 + m.phase) * 0.36;
    });
    waterGlints.forEach((g) => {
      g.mesh.position.x = g.x + Math.sin(simTime * 0.45 + g.phase) * 0.18;
      g.mesh.material.opacity = 0.18 + (0.5 + 0.5 * Math.sin(simTime * 1.5 + g.phase)) * 0.24;
    });
    beaconBeam.rotation.z = -Math.PI / 2 + Math.sin(simTime * 0.15) * 0.14;
    beaconBeam.rotation.x = Math.sin(simTime * 0.2) * 0.035;
    const dawn = T.MathUtils.smoothstep(player.x, 34, 45);
    ambient.intensity = 2.1 + dawn * 1.2;
    scene.background = null;
    const solenne = level.world === "SOLENNE";
    scene.fog.color.set(solenne?0x10152e:0x18244d).lerp(new T.Color(0x9a91b8), solenne?0:dawn*.65);
    scene.fog.density = solenne ? .021 : .015;

    $("fuel-bar").style.width = (100 * fuel / upgradeEffects().capacity) + "%";
    $("fuel-number").textContent = Math.ceil(fuel);
    $("fuel-number").dataset.capacity = String(upgradeEffects().capacity);
    $("fuel-label").textContent = "✦ LIGHT / " + upgradeEffects().capacity;
    $("fuel-bar").style.background = fuel < 20 ? "#ef826f" : "#ffd166";
    $("fuel-status").textContent =
      fuel === 0
        ? "THE FLAME IS OUT"
        : fuel < 20
          ? "LOW LIGHT — SEEK FIREFLIES"
          : "YOUR LANTERN MAKES STONE REAL";
    document.querySelectorAll(".color-indicator").forEach(indicator => {
      indicator.textContent = lanternColor.toUpperCase();
      indicator.dataset.color = lanternColor;
      indicator.style.setProperty("--light", "#"+palette[lanternColor].toString(16).padStart(6,"0"));
    });
    $("flies").textContent = `✧ ${collected} / ${fireflies.length}`;
    $("lives").textContent = "Ⅰ".repeat(lives);
    $("clock").textContent = formatTime(elapsed);
    renderer.render(scene, camera);
  }
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (state === "playing") {
      accumulator += dt;
      while (accumulator >= 1 / 120) {
        tick(1 / 120);
        accumulator -= 1 / 120;
      }
    }
    draw(dt);
    requestAnimationFrame(frame);
  }
  resetLevel(true);
  setState("title");
  if(sessionGet("lanternfall-autostart")==="1"){
    sessionRemove("lanternfall-autostart");
    setTimeout(()=>$("primary").click(),80);
  }
  requestAnimationFrame(frame);
  // Read-only snapshots for reproducible browser QA. No gameplay state writes.
  window.Lanternfall = {
    medalFor,
    snapshot: () => ({
      state,
      level: level.id,
      world:level.world,
      upgrades:{...runUpgrades},
      effects:upgradeEffects(),
      bank:profile.bank,
      profile:JSON.parse(JSON.stringify(profile)),
      hazards:{birds:birds.map(b=>({...birdPose(b,elapsed),invulnerable:hazardInvuln})),wisps:wisps.map(w=>({x:w.group.position.x,y:w.group.position.y,invulnerable:hazardInvuln})),
        winds:winds.map(w=>({x1:w.x1,x2:w.x2,y1:w.y1,y2:w.y2,direction:w.direction,strength:w.strength})),
        crumble:platforms.map((p,i)=>({index:i,time:p.crumbleTime,crumbled:p.crumbled,alpha:p.stone.uniforms.crumbleAlpha.value}))},
      lanternColor,
      switchCooldown,
      solid: platforms.map((p) => isLit(p.x, p.y) && matches(p.color) && !p.crumbled),
      fireflies: fireflies.map((f) => ({ taken: f.taken, locked: !matches(f.color) })),
      player: { ...player },
      fuel,
      elapsed,
      collected,
      lives,
      lit: platforms.map((p) => isLit(p.x, p.y)),
      pool: { x: uniforms.pool.value.x, y: uniforms.pool.value.y },
      camera: { x: cameraX, y: cameraY },
      light: {
        beamTint: beam.material.uniforms.tint.value.getHex(),
        sourceTint: sourceGlow.material.uniforms.tint.value.getHex(),
        rimTint: keeperTint.value.getHex(),
        lanternPosition: lanternWorld.toArray(),
        beamOrigin: [0, 1, 2].map((i) => (beamGeo.attributes.position.array[6+i] +
          beamGeo.attributes.position.array[9+i]) / 2),
      },
      sky: {
        milkyStars:milkyStars.geometry.attributes.position.count,heroStars:heroStars.geometry.attributes.position.count,
        veils:auroras.map(m=>({x:m.position.x,alpha:m.material.uniforms.alpha.value})),
        clouds:skyClouds.map(c=>({x:c.mesh.position.x,y:c.mesh.position.y,depth:c.mesh.position.z})),
        exclusions:skyBlocks.value.map(b=>b.toArray()),
        moonRadius:moonDisc.geometry.parameters.radius,haloRadii:[5.4,3.5,2.1],clock:skyClock.value,
      },
      render: {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      },
    }),
    levelData: () => level,
    project: (x, y) => {
      const p = new T.Vector3(x, y, 0).project(camera);
      return {
        x: ((p.x + 1) * innerWidth) / 2,
        y: ((1 - p.y) * innerHeight) / 2,
      };
    },
  };
})();
