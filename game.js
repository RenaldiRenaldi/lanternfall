/* LANTERNFALL — original jam implementation. World units: player feet, platform tops. */
(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const requested = new URLSearchParams(location.search).get("level");
  const level = window.LANTERN_LEVELS.find((l) => l.id === requested) || window.LANTERN_LEVELS[0];
  const prismatic = level.world === "EMBER";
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
  renderer.setClearColor(0x111a3d);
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
  };
  const rockMaterial = new T.ShaderMaterial({
    transparent: true,
    uniforms,
    vertexShader: `
 varying vec3 world; varying vec3 norm;
 void main(){ world=(modelMatrix*vec4(position,1.)).xyz;norm=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*vec4(world,1.); }`,
    fragmentShader: `
 uniform vec3 tint; uniform float stoneMode; uniform float activeMode; uniform vec2 pool; uniform float power; uniform float clock; varying vec3 world; varying vec3 norm;
 void main(){float d=distance(world.xy,pool);float lit=(1.-smoothstep(3.3,3.7,d))*power;
 if(stoneMode>0. && abs(stoneMode-activeMode)>.1) lit=0.;
 float facet=.38+.45*max(0.,dot(normalize(norm),normalize(vec3(-.4,1.,.8))));
 vec3 ghost=vec3(.12,.16,.29)*facet;vec3 stone=mix(vec3(.31,.30,.38),vec3(1.,.72,.20),max(0.,norm.y))*facet;
 if(activeMode>1. || stoneMode>0.) stone=mix(vec3(.20,.24,.34),tint,max(0.,norm.y))*facet;
 vec3 litStone=stone*(1.+lit*.72)+tint*lit*.32;
 gl_FragColor=vec4(mix(ghost,litStone,lit),mix(.32,1.,lit));
 #include <colorspace_fragment>
 }`,
  });
  const platforms = level.platforms.map((p, i) => {
    const group = new T.Group();
    scene.add(group);
    const mode = colors.indexOf(p.color) + 1;
    const stone = rockMaterial.clone();
    stone.uniforms = { ...uniforms, stoneMode: { value: mode } };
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
          uniform float width;uniform vec2 center;uniform vec2 pool;uniform float power;
          void main(){vec2 w=center+vec2((uvv.x-.5)*width,(uvv.y-1.)*.52);
          float lit=(1.-smoothstep(3.3,3.7,distance(w,pool)))*power*step(abs(mode-activeMode),.1);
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
    return { ...p, group, edge };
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
  // A broad, translucent moon haze and layered mist sit behind the play line.
  const moonGlow = mesh(new T.CircleGeometry(6.8, 32), new T.MeshBasicMaterial({
    color: 0x7389c8, transparent: true, opacity: 0.1, depthWrite: false,
    blending: T.AdditiveBlending,
  }), 31, 6.4, -27);
  mesh(new T.CircleGeometry(1.05, 32), new T.MeshBasicMaterial({
    color: 0xd7dcf2, transparent: true, opacity: 0.88,
  }), 31, 6.4, -26.8);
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
  const nextButton = document.createElement("button");
  nextButton.id = "next-level"; nextButton.className = "secondary"; nextButton.hidden = true;
  nextButton.textContent = "Next: EMBER 01 →";
  $("primary").after(nextButton);
  nextButton.onclick = () => {
    if (state === "complete") sessionStorage.setItem("lanternfall-next-lives", String(lives));
    const url = new URL(location.href); url.searchParams.set("level", "ember01"); location.href = url.href;
  };
  if (prismatic) {
    document.querySelector(".location .eyebrow").textContent = "WORLD 02 / THE PRISMATIC CROSSING";
    document.querySelector(".location strong").innerHTML = "EMBER <small>01</small>";
  }
  let audio = null,
    hum = null;
  function startAudio() {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
      const o = audio.createOscillator(),
        g = audio.createGain();
      o.type = "sine";
      o.frequency.value = 73.42;
      g.gain.value = 0.012;
      o.connect(g).connect(audio.destination);
      o.start();
      hum = g;
    }
    audio.resume();
  }
  function sound(type) {
    if (!audio) return;
    const notes = {
      jump: [260, 390],
      land: [150, 220],
      pickup: [659, 988, 1318],
      fall: [180, 110, 65],
      win: [392, 494, 587, 784, 988],
    }[type];
    notes.forEach((n, i) => {
      const o = audio.createOscillator(),
        g = audio.createGain(),
        t = audio.currentTime + i * 0.075;
      o.type = type === "jump" ? "triangle" : "sine";
      o.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
      o.connect(g).connect(audio.destination);
      o.start(t);
      o.stop(t + 0.25);
    });
  }
  let state = "title",
    lives = 3,
    fuel = 100,
    elapsed = 0,
    collected = 0,
    deaths = 0,
    toastTime = 0;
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
    const halfH = Math.max(6.8, Math.min(10.5, (14 * h) / w));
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
  function isLit(x, y) {
    return (
      fuel > 0 &&
      Math.hypot(x - uniforms.pool.value.x, y - uniforms.pool.value.y) < 3.65
    );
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
    fuel = level.fuel.capacity;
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
    fireflies.forEach((f) => {
      f.taken = false;
      f.group.visible = true;
    });
    cameraX = 5;
    cameraY = 2.1;
    mouse.active = false;
    keys.clear();
    updateAim();
  }
  function formatTime(t) {
    return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  }
  function setState(next) {
    state = next;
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
    player.buffer = 0;
    accumulator = 0;
    const playing = next === "playing";
    $("hud").hidden = !playing;
    $("play-footer").hidden = !playing;
    $("screen").hidden = playing;
    if (hum)
      hum.gain.setTargetAtTime(playing ? 0.012 : 0.004, audio.currentTime, 0.2);
    nextButton.hidden = prismatic || !["paused", "complete"].includes(next);
    if (playing) return;
    $("toast").style.opacity = 0;
    toastTime = 0;
    $("results").hidden = true;
    $("secondary").hidden = next === "title";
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
        prismatic ? "WORLD 02 / EMBER" : "WORLD 01 / VESPER",
        "A LIGHT<span>RETURNS</span>",
        "THE SHORE REMEMBERS",
        "The lighthouse is burning again.<br>For tonight, the sea has lost.",
        "Cross again",
      ],
    }[next];
    $("screen-kicker").textContent = info[0];
    $("screen-title").innerHTML = info[1];
    $("screen-rule").textContent = info[2];
    $("screen-description").innerHTML = info[3];
    $("primary").innerHTML = info[4] + " <span>→</span>";
    if (next === "complete") {
      const earned = [
        true,
        collected >= level.charts.fireflyTarget,
        elapsed <= level.charts.timeTarget,
      ];
      $("results").hidden = false;
      $("results").innerHTML =
        `<div class="stats"><div>${formatTime(elapsed)}<small>CROSSING TIME</small></div><div>${collected} / ${fireflies.length}<small>FIREFLIES</small></div><div>${earned.filter(Boolean).length} / 3<small>STAR CHARTS</small></div></div><div class="charts">${earned.map((e, i) => `<div class="chart ${e ? "earned" : ""}" title="${level.charts.descriptions[i]}" aria-label="${level.charts.descriptions[i]}: ${e ? "earned" : "not earned"}">✧</div>`).join("")}</div>`;
    }
  }
  $("primary").onclick = () => {
    startAudio();
    if (state === "paused") {
      setState("playing");
      return;
    }
    resetLevel(state !== "dead");
    if (prismatic && state === "title") {
      const carried = Number(sessionStorage.getItem("lanternfall-next-lives"));
      if (carried >= 1 && carried <= 3) lives = carried;
      sessionStorage.removeItem("lanternfall-next-lives");
    }
    setState("playing");
    notify("AIM AT THE STONE. JUMP INTO THE LIGHT.", 4);
  };
  $("secondary").onclick = () => {
    resetLevel(true);
    setState("title");
  };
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
      if (switchCooldown <= 0 && next !== lanternColor) {
        lanternColor = next;
        switchCooldown = .5;
      }
      return;
    }
    keys.add(e.code);
    if (state === "playing" && ["Space", "KeyW", "ArrowUp"].includes(e.code))
      player.buffer = 0.14;
  });
  addEventListener("keyup", (e) => {
    keys.delete(e.code);
    if (["Space", "KeyW", "ArrowUp"].includes(e.code) && player.vy > 3)
      player.vy *= 0.48;
  });
  addEventListener("mousemove", (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.active = true;
  });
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
    sound("fall");
    setState(lives > 0 ? "dead" : "gameover");
  }
  function tick(dt) {
    if (state !== "playing") return;
    elapsed += dt;
    switchCooldown = Math.max(0, switchCooldown - dt);
    fuel = Math.max(0, fuel - level.fuel.drain * dt);
    updateAim();
    const direction =
      (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) -
      (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
    const target = direction * 5.8;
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
          isLit(player.x, p.y) && matches(p.color)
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
    for (const f of fireflies) {
      if (!f.taken && matches(f.color) && Math.hypot(player.x - f.x, player.y + 0.8 - f.y) < 0.85) {
        f.taken = true;
        f.group.visible = false;
        collected++;
        fuel = Math.min(level.fuel.capacity, fuel + level.fuel.pickup);
        sound("pickup");
        notify("+24 LIGHT · FIREFLY FOUND", 1.3);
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
    uniforms.activeMode.value = colors.indexOf(lanternColor) + 1;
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
    scene.fog.color.set(0x18244d).lerp(new T.Color(0x9a91b8), dawn * 0.65);
    renderer.setClearColor(
      new T.Color(0x111a3d).lerp(new T.Color(0xb2a7ca), dawn * 0.85),
    );
    $("fuel-bar").style.width = fuel + "%";
    $("fuel-number").textContent = Math.ceil(fuel);
    $("fuel-bar").style.background = fuel < 20 ? "#ef826f" : "#ffd166";
    $("fuel-status").textContent =
      fuel === 0
        ? "THE FLAME IS OUT"
        : fuel < 20
          ? "LOW LIGHT — SEEK FIREFLIES"
          : "YOUR LANTERN MAKES STONE REAL";
    $("lantern-color").textContent = lanternColor.toUpperCase();
    $("lantern-color").dataset.color = lanternColor;
    $("lantern-color").style.setProperty("--light", "#"+palette[lanternColor].toString(16).padStart(6,"0"));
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
  requestAnimationFrame(frame);
  // Read-only snapshots for reproducible browser QA. No gameplay state writes.
  window.Lanternfall = {
    snapshot: () => ({
      state,
      level: level.id,
      lanternColor,
      switchCooldown,
      solid: platforms.map((p) => isLit(p.x, p.y) && matches(p.color)),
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
      render: {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      },
    }),
    project: (x, y) => {
      const p = new T.Vector3(x, y, 0).project(camera);
      return {
        x: ((p.x + 1) * innerWidth) / 2,
        y: ((1 - p.y) * innerHeight) / 2,
      };
    },
  };
})();
