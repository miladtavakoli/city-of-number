// The 3D city: sky, sea, numbered towers, traffic and the exhibit on each plaza.
import * as THREE from 'three';
import { MapControls } from 'three/addons/controls/MapControls.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DISTRICTS, rng, fa, fitLine } from './missions.js';

const BLOCK = 34, LOT = 7, GRID = 10, HALF = 185;
const BLUE = 0x0b4f9e, ORANGE = 0xff8a2b, WHITE = 0xf4f1ec;
const FONT = '"Vazirmatn", Tahoma, sans-serif';
const blockAt = i => -170 + 17 + BLOCK * i;
export const plazaAt = i => new THREE.Vector3(blockAt(DISTRICTS[i].block[0]), 0, blockAt(DISTRICTS[i].block[1]));

// One sky function drives the dome, the reflections and the fog, so the horizon never shows a seam.
// The fog colour uniform carries the dusk amount in its red channel.
const SKY = /* glsl */`
vec3 skyCol(vec3 d, float t){
  vec2 az = normalize(d.xz + 1e-5);
  float s = pow(max(dot(az, normalize(vec2(-.42,-.91)))*.5+.5, 1e-4), 2.5);
  vec3 hor = mix(vec3(.50,.36,.40), vec3(1.25,.52,.17), s);
  vec3 mid = mix(vec3(.22,.29,.42), vec3(.72,.42,.32), s);
  vec3 zen = vec3(.055,.15,.30);
  hor = mix(hor, mix(vec3(.12,.13,.22), vec3(.75,.22,.10), s), t);
  mid = mix(mid, mix(vec3(.05,.08,.17), vec3(.22,.13,.18), s), t);
  zen = mix(zen, vec3(.010,.025,.075), t);
  float y = max(d.y, 0.);
  vec3 c = mix(hor, mid, smoothstep(0., .22, y));
  return mix(c, zen, smoothstep(.12, .75, y));
}`;
// One NaN or infinite pixel is enough for the bloom to blacken the whole picture, and GPUs differ in where they
// produce one. Comparisons with NaN are false, so this turns such pixels black before anything can spread them.
const CLEAN = 'gl_FragColor = vec4(mix(vec3(0.), clamp(gl_FragColor.rgb, 0., 60.), greaterThanEqual(gl_FragColor.rgb, vec3(0.))), gl_FragColor.a >= 0. ? min(gl_FragColor.a, 1.) : 1.);\n';
// Fog is mixed in linear light, so tone mapping has to follow it when a material draws straight to the screen.
const FINISH = CLEAN + THREE.ShaderChunk.tonemapping_fragment + '\n' + THREE.ShaderChunk.colorspace_fragment;
THREE.ShaderChunk.tonemapping_fragment = THREE.ShaderChunk.colorspace_fragment = '';
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying float vFogDepth;\nvarying vec3 vFogDir;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogDepth = -mvPosition.z;\nvFogDir = transpose(mat3(viewMatrix)) * mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor; uniform float fogDensity; varying float vFogDepth; varying vec3 vFogDir;
${SKY}
#endif`;
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
{ float dist = length(vFogDir); vec3 fd = vFogDir / dist;
  float wy = max(cameraPosition.y + vFogDir.y, 0.);
  float k = fogDensity * dist * (.35 + .65 * exp(-wy * .03));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, skyCol(vec3(fd.x, .015, fd.z), fogColor.r), 1. - exp(-k*k)); }
#endif
${FINISH}`;

// Ulam spiral on an even grid: 1 sits in the middle and primes line up on diagonals.
function ulam(size) {
  const at = new Map(); let x = size / 2 - 1, y = size / 2, dx = 1, dy = 0, run = 1, step = 0, turns = 0;
  for (let n = 1; at.size < size * size; n++) {
    if (x >= 0 && y >= 0 && x < size && y < size) at.set(x + ',' + y, n);
    x += dx; y += dy;
    if (++step === run) { step = 0; [dx, dy] = [dy, -dx]; if (++turns % 2 === 0) run++; }
  }
  return at;
}
const divisors = n => { let c = 0; for (let i = 1; i * i <= n; i++) if (n % i === 0) c += i * i === n ? 1 : 2; return c; };

export function createCity(canvas, opts) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .95;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0, .00098);
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 4000);
  const controls = new MapControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: .07, maxPolarAngle: 1.5, minDistance: 14, maxDistance: 430, zoomToCursor: true });

  const U = { uTime: { value: 0 }, uDusk: { value: 0 }, uPow: { value: new Float32Array(DISTRICTS.length) }, uAll: { value: 0 }, uWave: { value: new THREE.Vector4(0, 0, -1, 0) } };
  const r = rng(20);

  // Sky dome
  const sunDir = new THREE.Vector3();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: { uTime: U.uTime, uDusk: U.uDusk, uSun: { value: sunDir }, uDisc: { value: 1 } },
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `varying vec3 vD; uniform float uTime,uDusk,uDisc; uniform vec3 uSun; ${SKY}
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*n(p); p=p*2.03+17.; a*=.5; } return s; }
      void main(){ vec3 d=normalize(vD); vec3 c=skyCol(d,uDusk);
        float sd=max(dot(d,uSun),0.);
        c += vec3(1.,.42,.14)*(pow(sd,14.)*.35 + pow(sd,220.)*.9)*(1.-uDusk*.35);
        if(d.y>.01){ vec2 p=d.xz/(d.y+.16); p.x*=.55; float w=fbm(p*1.7+uTime*.006); w=smoothstep(.48,.86,w+.12*fbm(p*7.));
          float fade=smoothstep(.02,.16,d.y);
          vec3 lit=mix(vec3(.62,.36,.38),vec3(1.9,.78,.36),pow(sd,2.5)); lit=mix(lit,lit*vec3(.42,.3,.42),uDusk);
          c=mix(c,lit,w*fade*.72);
          vec2 g=floor(d.xz/(d.y+.3)*170.); float st=step(.9975,h(g))*smoothstep(.25,.6,d.y)*smoothstep(.45,1.,uDusk); c+=st*(1.-w)*.9; }
        c += uDisc*smoothstep(.99955,.99975,sd)*vec3(16.,7.,2.4);
        gl_FragColor=vec4(c,1.);
${FINISH} }`,
  }));
  sky.frustumCulled = false; scene.add(sky);

  // Light
  const sun = new THREE.DirectionalLight(0xffa35c, 5);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -.0006; sun.shadow.normalBias = .25;
  Object.assign(sun.shadow.camera, { left: -250, right: 250, top: 130, bottom: -130, near: 10, far: 1000 });
  scene.add(sun, sun.target);
  const stage = new THREE.PointLight(0xffe2c0, 0, 60, 1.4); scene.add(stage);
  const fill = new THREE.DirectionalLight(0xffd9c4, .9); fill.position.set(.35, .8, 1); scene.add(fill);
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(); let env;
  function setDusk(t) {
    U.uDusk.value = t; scene.fog.color.setRGB(t, 0, 0);
    const el = THREE.MathUtils.lerp(.165, .06, t);
    sunDir.set(-.42, 0, -.91).normalize().multiplyScalar(Math.cos(el)).setY(Math.sin(el));
    sun.position.copy(sunDir).multiplyScalar(480);
    sun.color.setRGB(1, .5 - .2 * t, .22 - .12 * t); sun.intensity = 6 - 3.4 * t; fill.intensity = (.95 - .55 * t) * (path > 2 ? 3 : 1); stage.intensity = 60 + 90 * t;
    sky.material.uniforms.uDisc.value = 0; envScene.add(sky);
    env?.dispose(); env = pmrem.fromScene(envScene, .02, 1, 4000); scene.environment = path > 2 ? null : env.texture; scene.environmentIntensity = 1 - .15 * t;
    scene.add(sky); sky.material.uniforms.uDisc.value = 1;
    water.material.uniforms.sunDirection.value.copy(sunDir);
    renderer.shadowMap.needsUpdate = true;
  }

  // Sea
  const N = 256, nd = new Uint8Array(N * N * 4), waves = Array.from({ length: 26 }, () => { const k = 1 + Math.floor(r() * 13); return [Math.round((r() - .5) * 2 * k), Math.round((r() - .5) * 2 * k), r() * 6.28, 1 / (1 + k * .45)]; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let gx = 0, gy = 0; for (const [a, b, p, w] of waves) { const c = Math.cos((a * x + b * y) / N * 6.28318 + p) * w; gx += a * c; gy += b * c; }
    const l = Math.hypot(gx * .09, gy * .09, 1), i = (y * N + x) * 4;
    nd[i] = (gx * .09 / l * .5 + .5) * 255; nd[i + 1] = (gy * .09 / l * .5 + .5) * 255; nd[i + 2] = (1 / l * .5 + .5) * 255; nd[i + 3] = 255;
  }
  const normals = new THREE.DataTexture(nd, N, N); normals.wrapS = normals.wrapT = THREE.RepeatWrapping; normals.generateMipmaps = true; normals.minFilter = THREE.LinearMipmapLinearFilter; normals.magFilter = THREE.LinearFilter; normals.anisotropy = 8; normals.needsUpdate = true;
  const seaGeo = new THREE.PlaneGeometry(5000, 5000);
  const water = new Water(seaGeo, { textureWidth: 1024, textureHeight: 1024, waterNormals: normals, sunDirection: sunDir, sunColor: 0xff9a4d, waterColor: 0x06222e, distortionScale: 2.6, fog: true });
  water.material.uniforms.size.value = 1.6;
  water.rotation.x = -Math.PI / 2; water.position.y = -3; scene.add(water);
  const plainSea = new THREE.Mesh(seaGeo, new THREE.MeshStandardMaterial({ color: 0x08242f, roughness: .16, metalness: .35, normalMap: normals, normalScale: new THREE.Vector2(.5, .5) }));
  plainSea.material.normalMap = normals.clone(); plainSea.material.normalMap.repeat.set(160, 160);
  plainSea.rotation.x = -Math.PI / 2; plainSea.position.y = -3; plainSea.visible = false; scene.add(plainSea);

  // Mountains across the water
  [[1150, 95, 7, 0x3a3142], [1700, 215, 5, 0x43384a]].forEach(([rad, ht, f, col], li) => {
    const g = new THREE.CylinderGeometry(rad, rad * 1.04, 1, 360, 10, true), p = g.attributes.position;
    const ridge = a => { let s = 0; for (let o = 0; o < 6; o++) s += Math.abs(Math.sin(a * f * 1.7 ** o * .5 + o * 2.1 + li * 4)) / 1.75 ** o; return s / 2.3; };
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), t = p.getY(i) + .5, k = 1 + (1 - t) * -.22 * (.8 + .2 * Math.sin(a * 23 + t * 3)); p.setXYZ(i, p.getX(i) * k, t * ht * ridge(a) - 6, p.getZ(i) * k); }
    g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: col, roughness: 1, side: THREE.DoubleSide, flatShading: true })));
  });

  // Island with streets drawn in the shader
  const sh = new THREE.Shape(), q = 26; sh.moveTo(-HALF + q, -HALF); sh.lineTo(HALF - q, -HALF); sh.quadraticCurveTo(HALF, -HALF, HALF, -HALF + q); sh.lineTo(HALF, HALF - q); sh.quadraticCurveTo(HALF, HALF, HALF - q, HALF); sh.lineTo(-HALF + q, HALF); sh.quadraticCurveTo(-HALF, HALF, -HALF, HALF - q); sh.lineTo(-HALF, -HALF + q); sh.quadraticCurveTo(-HALF, -HALF, -HALF + q, -HALF);
  const land = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 5, bevelEnabled: true, bevelSize: 2, bevelThickness: .6, bevelSegments: 2, curveSegments: 12 }), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .92 }));
  land.rotation.x = -Math.PI / 2; land.position.y = -5.6; land.receiveShadow = true;
  land.material.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uAll: U.uAll });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uAll; float road; float pool;')
      .replace('#include <color_fragment>', `
        vec2 w = vW.xz; vec2 c = abs(mod(w + 170. + 17., 34.) - 17.); vec2 fw = fwidth(w) + .001;
        float inC = step(max(abs(w.x),abs(w.y)), 173.);
        vec2 rd = (1. - smoothstep(3. - fw, 3. + fw, c)) * inC; road = max(rd.x, rd.y); float cross_ = rd.x * rd.y;
        vec2 curb = (1. - smoothstep(3.35 - fw, 3.35 + fw, c)) * inC; float cb = max(curb.x, curb.y) - road;
        float tile = .93 + .07 * step(.08, fract(w.x*.5)) * step(.08, fract(w.y*.5)); tile = mix(tile, .98, smoothstep(.1,.5,max(fw.x,fw.y)));
        vec3 col = vec3(.30,.255,.225) * tile; col = mix(col, vec3(.52,.47,.42), clamp(cb,0.,1.));
        vec3 asp = vec3(.052,.05,.058);
        vec2 dash = step(.5, fract(w.yx / 4.)); vec2 ln = (1. - smoothstep(vec2(.09), .09 + fw, c)) * dash * (1.-cross_);
        float ln1 = max(ln.x * rd.x * (1.-rd.y), ln.y * rd.y * (1.-rd.x));
        vec2 zb = step(.5, fract(w * 1.1)); vec2 far_ = step(3.5, c.yx) * step(c.yx, vec2(5.2));
        float zebra = max(rd.x * far_.x * zb.x, rd.y * far_.y * zb.y) * (1.-smoothstep(.2,.6,max(fw.x,fw.y)));
        asp = mix(asp, vec3(.62), max(ln1 * .7, zebra * .75)); col = mix(col, asp, road);
        vec2 lp = abs(mod(w + 170. + 8.5, 17.) - 8.5); float dl = min(length(vec2(c.x - 3.6, lp.y)), length(vec2(c.y - 3.6, lp.x)));
        pool = exp(-dl*dl*.09) * inC;
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.9, .42, road);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(1.,.55,.22) * pool * (.05 + .3 * uAll) * (diffuseColor.rgb*2.+.05);');
  };
  scene.add(land);

  // Persian digit atlas, drawn once and sampled by every tower
  const ac = document.createElement('canvas'); ac.width = 1280; ac.height = 128;
  const digits = new THREE.CanvasTexture(ac); digits.anisotropy = 8;
  function drawDigits() { const c = ac.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, 1280, 128); c.fillStyle = '#fff'; c.font = `800 118px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 10; i++) c.fillText('۰۱۲۳۴۵۶۷۸۹'[i], i * 128 + 64, 68); digits.needsUpdate = true; }
  drawDigits();

  // Numbered towers
  const lots = new Map(), plazaBlocks = new Set(DISTRICTS.map(d => d.block.join())), plazas = DISTRICTS.map((_, i) => plazaAt(i));
  const kinds = [[], [], [], []], parks = [];
  for (const [key, n] of ulam(GRID * 4)) {
    const [gx, gz] = key.split(',').map(Number), bx = gx >> 2, bz = gz >> 2;
    if (plazaBlocks.has(bx + ',' + bz)) { lots.set(n, { n, plaza: DISTRICTS.findIndex(d => d.block.join() === bx + ',' + bz) }); continue; }
    const x = blockAt(bx) + (gx % 4 - 1.5) * LOT, z = blockAt(bz) + (gz % 4 - 1.5) * LOT;
    let zone = 0, zd = 1e9; plazas.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < zd) { zd = d; zone = i; } });
    const lot = { n, x, z, zone }; lots.set(n, lot);
    if (Math.sqrt(n) % 1 === 0) { lot.park = true; lot.h = 1; parks.push(lot); continue; }
    const c = divisors(n), prime = c === 2, fall = .55 + 1.35 * Math.exp(-((x * x + z * z) / 11500));
    // Towers in front of a plaza (towards the visitor's camera) stay low so the exhibit is always visible.
    let cap = 90; plazas.forEach(p => { const dx = Math.abs(p.x - x), dz = z - p.z; if (dx < 26 && dz > 0 && dz < 62) cap = Math.min(cap, 4 + dz * .14); else if (dx < 30 && dz > -30 && dz <= 0) cap = Math.min(cap, 12); });
    const h = Math.min(cap, prime ? (15 + r() * 9) * fall : (2 + 4.9 * Math.sqrt(c) + r() * 3) * fall);
    Object.assign(lot, { h, w: prime ? 4.3 : 4.6 + r() * 1.5, d: prime ? 4.3 : 4.6 + r() * 1.5, prime, seed: r() });
    kinds[prime ? 3 : h < 15 ? 0 : r() < .5 ? 1 : 2].push(lot);
  }
  const box = (w, h, d, y, x = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
  const geos = [
    box(1, 1, 1, 0),
    mergeGeometries([box(1, .6, 1, 0), box(.8, .28, .8, .6), box(.56, .12, .56, .88)]),
    mergeGeometries([box(1, .82, .62, 0), box(.62, .92, 1, 0), box(.5, 1, .5, 0)]),
    mergeGeometries([new THREE.CylinderGeometry(.36, .5, .9, 6).translate(0, .45, 0), new THREE.CylinderGeometry(.16, .3, .06, 6).translate(0, .93, 0), new THREE.CylinderGeometry(.012, .04, .22, 6).translate(0, 1.05, 0)]),
  ];
  const roofHalf = [.5, .28, .25, 0];
  const PAL = [0xb9a99b, 0x8f7f7a, 0xd3c4b4, 0x6e7780, 0xa56f55, 0x59636e];
  const towers = kinds.map((list, k) => {
    const mat = new THREE.MeshStandardMaterial({ roughness: k === 3 ? .28 : .8, metalness: k === 3 ? .85 : 0 });
    mat.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, { uDig: { value: digits } });
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec3 aDim; attribute vec3 aInfo; varying vec3 vP, vN; flat varying vec3 vDim, vInfo; varying vec3 vW;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vN = normal; vDim = aDim; vInfo = aInfo; vW = (instanceMatrix * vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vP, vN; flat varying vec3 vDim, vInfo; varying vec3 vW; uniform float uPow[${DISTRICTS.length}]; uniform float uTime, uDusk; uniform vec4 uWave; uniform sampler2D uDig;
        float glass, lit; vec3 warm; vec3 plq;
        float hh(vec3 p){ p = fract(p*.1031); p += dot(p, p.zyx+31.32); return fract((p.x+p.y)*p.z); }
        float number(vec2 p, float half_, float n, out float plate){
          int N = int(n + .5); int k = N < 10 ? 1 : N < 100 ? 2 : N < 1000 ? 3 : 4; float fk = float(k);
          float hgt = min(half_ * .62, half_ * 1.55 / fk); vec2 t = vec2((p.x / (hgt * .62) + fk) * .5, p.y / hgt * .5 + .5);
          vec2 gx = dFdx(t), gy = dFdy(t); vec2 e = abs(p) - vec2(hgt * .62 * fk + hgt*.25, hgt * 1.05); plate = step(max(e.x, e.y), 0.);
          if (t.x < 0. || t.x >= fk || t.y < 0. || t.y > 1.) return 0.;
          int id = int(floor(t.x)); int dv = 1; for (int j = 0; j < k - 1 - id; j++) dv *= 10;
          float dg = float((N / dv) % 10); vec2 s = vec2(.62/10., 1.); 
          return textureGrad(uDig, vec2((dg + .5 + (fract(t.x) - .5) * .62) / 10., t.y), gx * s, gy * s).r; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float wall = 1. - smoothstep(.55, .6, abs(vN.y)); vec3 an = abs(vN);
          ${k === 3 ? 'float u = atan(vP.z, vP.x) * vDim.x * .5;' : 'float u = (an.x > .5 ? vP.z : vP.x) * (an.x > .5 ? vDim.z : vDim.x);'}
          float v = vP.y * vDim.y; vec2 cs = ${k === 3 ? 'vec2(.52, 1.5)' : 'vInfo.z > .5 ? vec2(.72, .95) : vec2(1.15, .95)'};
          vec2 g = vec2(u, v) / cs; vec2 id = floor(g), f = fract(g); vec2 aa = fwidth(g) + .0001;
          vec2 lo = vec2(.16, .24), hi = vec2(.84, .84);
          vec2 m2 = smoothstep(lo - aa, lo + aa, f) * (1. - smoothstep(hi - aa, hi + aa, f)); float win = m2.x * m2.y;
          float blur = smoothstep(.35, 1.1, max(aa.x, aa.y)); win = mix(win, .40, blur) * wall * step(.9, v);
          float hs = hh(vec3(id, vInfo.z * 97. + dot(vN, vec3(3.,7.,11.)))); int zn = int(vInfo.y + .5); float pw = uPow[zn];
          float on = smoothstep(0., .05, mix(.08, ${k === 3 ? '.72' : '.46'}, pw) - hs); on = mix(on, mix(.06, .42, pw), blur);
          lit = win * on; glass = win; warm = mix(vec3(1.,.50,.18), vec3(1.,.78,.48), fract(hs * 57.)); 
          diffuseColor.rgb *= ${k === 3 ? 'vec3(1.)' : 'mix(.93, 1.05, hh(vec3(floor(g.y), vInfo.z, 2.)))'};
          diffuseColor.rgb = mix(diffuseColor.rgb, ${k === 3 ? 'vec3(.10,.07,.05)' : 'vec3(.035,.05,.065)'}, win * .92);
          diffuseColor.rgb *= mix(.42, 1., smoothstep(0., 7., vW.y)) ;
          plq = vec3(0.); float plate = 0.;
          ${k === 3 ? '' : `if (vN.y > .9 && vP.y > .985) { vec2 rp = vP.xz * vDim.xz * vec2(1., -1.); float half_ = ${roofHalf[k].toFixed(2)} * min(vDim.x, vDim.z) * .92; float nm = number(rp, half_, vInfo.x, plate);
            diffuseColor.rgb = mix(diffuseColor.rgb * .6, mix(vec3(.012,.085,.30), vec3(.92), nm), plate); plq = plate * mix(vec3(.004,.02,.08), vec3(.55,.52,.48), nm); }`}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .12, glass);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .55, glass * (1. - lit));')
        .replace('#include <emissivemap_fragment>', `
          totalEmissiveRadiance += lit * warm * (.75 + uDusk * .55) + plq * (.35 + .5 * uDusk);
          float wd = length(vW.xz - uWave.xy); float ring = uWave.z < 0. ? 0. : exp(-(wd - uWave.z) * (wd - uWave.z) * .0256) * uWave.w; totalEmissiveRadiance += ring * vec3(1., .5, .18) * (.15 + glass * 2.2);`);
    };
    mat.customProgramCacheKey = () => 'tower' + k;
    const im = new THREE.InstancedMesh(geos[k], mat, list.length), M = new THREE.Matrix4(), C = new THREE.Color();
    const dim = new Float32Array(list.length * 3), info = new Float32Array(list.length * 3);
    list.forEach((l, i) => {
      im.setMatrixAt(i, M.makeScale(l.w, l.h, l.d).setPosition(l.x, 0, l.z));
      im.setColorAt(i, k === 3 ? C.setRGB(.95, .56, .22) : C.set(PAL[Math.floor(l.seed * PAL.length)]).multiplyScalar(.85 + r() * .25));
      dim.set([l.w, l.h, l.d], i * 3); info.set([l.n, l.zone, l.seed], i * 3);
    });
    geos[k].setAttribute('aDim', new THREE.InstancedBufferAttribute(dim, 3)); geos[k].setAttribute('aInfo', new THREE.InstancedBufferAttribute(info, 3));
    im.castShadow = im.receiveShadow = true; im.userData.list = list; im.computeBoundingSphere(); scene.add(im); return im;
  });

  // Trees: parks sit on the perfect squares, and a double row runs along the waterfront
  const trees = [];
  for (const p of parks) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + r(), d = 1.7 + r() * .7; trees.push([p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, .75 + r() * .5]); }
  for (let t = -150; t <= 150; t += 6) for (const s of [-1, 1]) { trees.push([t + r(), s * 178.5, .8 + r() * .5], [s * 178.5, t + r(), .8 + r() * .5]); }
  plazas.forEach(p => { for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) if (i) trees.push([p.x + s * 13, p.z + i * 5.2, .7 + r() * .3]); });
  const paint = (g, c) => { const col = new THREE.Color(c), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) col.toArray(a, i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const blob = (x, y, z, s) => { const g = new THREE.IcosahedronGeometry(s, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + .14 * Math.sin(p.getX(i) * 9 + p.getY(i) * 13) * Math.cos(p.getZ(i) * 11); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * .9, p.getZ(i) * k); } g.computeVertexNormals(); return g.translate(x, y, z); };
  const treeGeo = mergeGeometries([paint(new THREE.CylinderGeometry(.09, .15, 1.5, 6).translate(0, .75, 0).toNonIndexed(), 0x4a3426), paint(blob(0, 2, 0, .85), 0x4f6b2c), paint(blob(.45, 1.7, .2, .55), 0x5d7a30), paint(blob(-.4, 1.75, -.25, .58), 0x47632a)]);
  const treeMesh = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 }), trees.length);
  { const o = new THREE.Object3D(); trees.forEach(([x, z, s], i) => { o.position.set(x, 0, z); o.scale.setScalar(s * 1.25); o.rotation.y = i * 2.4; o.updateMatrix(); treeMesh.setMatrixAt(i, o.matrix); }); }
  treeMesh.castShadow = treeMesh.receiveShadow = true; scene.add(treeMesh);
  const lawn = new THREE.InstancedMesh(new RoundedBoxGeometry(6.2, .5, 6.2, 2, .2), new THREE.MeshStandardMaterial({ color: 0x55702f, roughness: 1 }), parks.length);
  parks.forEach((p, i) => lawn.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, .1, p.z))); lawn.receiveShadow = true; lawn.userData.list = parks; scene.add(lawn);

  // Street lamps
  const lampPos = []; for (let i = 0; i <= GRID; i++) for (let j = 0; j < GRID * 2; j++) { const a = -170 + BLOCK * i, b = -170 + 8.5 + 17 * j; for (const s of [-3.6, 3.6]) { if (Math.abs(a + s) < 174) lampPos.push([a + s, b], [b, a + s]); } }
  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(.04, .06, 2.6, 5).translate(0, 1.3, 0), new THREE.MeshStandardMaterial({ color: 0x2b2a30, roughness: .5, metalness: .6 }), lampPos.length);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(.17, 8, 6).translate(0, 2.7, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), lampPos.length);
  lampPos.forEach(([x, z], i) => { const M = new THREE.Matrix4().makeTranslation(x, 0, z); poles.setMatrixAt(i, M); bulbs.setMatrixAt(i, M); }); scene.add(poles, bulbs);

  // Traffic
  const carGeo = mergeGeometries([new RoundedBoxGeometry(1.7, .42, .8, 2, .1).translate(0, .4, 0), new RoundedBoxGeometry(.95, .36, .7, 2, .1).translate(-.08, .72, 0)]);
  const carMat = new THREE.MeshStandardMaterial({ roughness: .3, metalness: .3 });
  carMat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vP;').replace('#include <emissivemap_fragment>', 'float lamp = step(.18, abs(vP.z)) * step(.3, vP.y) * step(vP.y, .5); totalEmissiveRadiance += lamp * (step(.78, vP.x) * vec3(5.,4.2,3.) + step(vP.x, -.78) * vec3(4.,.12,.05));');
  };
  const CARS = 300, cars = new THREE.InstancedMesh(carGeo, carMat, CARS), carData = Array.from({ length: CARS }, () => ({ road: -170 + BLOCK * Math.floor(r() * 11), ax: r() < .5, dir: r() < .5 ? 1 : -1, s: r() * 340, v: 6 + r() * 6 }));
  carData.forEach((c, i) => cars.setColorAt(i, new THREE.Color([0xeeeae4, 0x23252b, BLUE, 0x8b8f96, 0xb5432a, 0xeeeae4][i % 6])));
  cars.frustumCulled = false; scene.add(cars);
  const carObj = new THREE.Object3D();
  function moveCars(dt) {
    carData.forEach((c, i) => { c.s = (c.s + c.v * dt) % 340; const t = (c.s - 170) * c.dir, lane = 1.45 * c.dir; carObj.position.set(c.ax ? t : c.road - lane, 0, c.ax ? c.road + lane : t); carObj.rotation.y = c.ax ? (c.dir > 0 ? 0 : Math.PI) : (c.dir > 0 ? -Math.PI / 2 : Math.PI / 2); carObj.updateMatrix(); cars.setMatrixAt(i, carObj.matrix); });
    cars.instanceMatrix.needsUpdate = true;
  }
  moveCars(0);

  // Balloons carrying digits
  const balloons = [3, 1, 4, 1, 5].map((n, i) => {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const draw = () => { for (let k = 0; k < 8; k++) { x.fillStyle = (k + i) % 2 ? '#f4f1ec' : i % 2 ? '#0b4f9e' : '#ff8a2b'; x.fillRect(k * 128, 0, 128, 512); } x.fillStyle = '#f4f1ec'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `800 200px ${FONT}`; for (const k of [0, 2]) { const cx = k * 256 + 256; x.fillStyle = '#0b2f5e'; x.beginPath(); x.arc(cx, 235, 122, 0, 7); x.fill(); x.fillStyle = '#fff'; x.fillText('۰۱۲۳۴۵۶۷۸۹'[n], cx, 245); } tex.needsUpdate = true; };
    draw();
    const pts = Array.from({ length: 25 }, (_, k) => { const a = k / 24 * Math.PI; return new THREE.Vector2(Math.sin(a) * 6 * (a < 1.57 ? .35 + .65 * Math.sin(a) : 1), -Math.cos(a) * (a < 1.57 ? 8 : 6)); });
    const g = new THREE.Group(), env = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), new THREE.MeshStandardMaterial({ map: tex, roughness: .6, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .12 }));
    const basket = new THREE.Mesh(new RoundedBoxGeometry(1.6, 1.3, 1.6, 2, .2), new THREE.MeshStandardMaterial({ color: 0x6d4526, roughness: 1 })); basket.position.y = -10.6;
    g.add(env, basket); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(.04, .04, 2.6), basket.material); w.position.set(a * .7, -8.9, b * .7); g.add(w); }
    g.userData = { x: -150 + i * 72, y: 62 + (i * 37 % 40), z: [70, -30, 20, 110, -60][i], draw }; scene.add(g); return g;
  });

  // ---------- exhibits ----------
  const labelTex = (text, bg) => {
    const c = document.createElement('canvas'), x = c.getContext('2d'); x.font = `800 72px ${FONT}`; const w = Math.max(110, Math.ceil(x.measureText(text).width) + 56); c.width = w; c.height = 112;
    x.font = `800 72px ${FONT}`; x.direction = 'rtl'; x.fillStyle = bg; x.beginPath(); x.roundRect(4, 4, w - 8, 104, 18); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 5; x.beginPath(); x.roundRect(11, 11, w - 22, 90, 12); x.stroke();
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, w / 2, 60);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return [t, w / 112];
  };
  const plaque = (text, size = 1.3, bg = '#0b4f9e') => { const [t, a] = labelTex(text, bg); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, fog: false, color: 0xd8d8d8 })); s.scale.set(size * a, size, 1); return s; };
  const std = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: .38, metalness: .05, ...o });
  const base = plazas.map((p, i) => {
    const g = new THREE.Group(); g.position.copy(p);
    const slab = new THREE.Mesh(new RoundedBoxGeometry(27.6, 1, 27.6, 3, .4), std(0xa3968a, { roughness: .7 })); slab.position.y = .1;
    const deck = new THREE.Mesh(new RoundedBoxGeometry(23, .5, 13, 3, .2), std(0x23303f, { roughness: .22, metalness: .3 })); deck.position.y = .75;
    slab.receiveShadow = deck.receiveShadow = true; g.add(slab, deck); scene.add(g);
    const ex = new THREE.Group(); ex.position.y = 1; g.add(ex); return ex;
  });
  const live = plazas.map(() => null);
  const slabGeo = new RoundedBoxGeometry(1, 1, 1, 2, .06), sph = new THREE.SphereGeometry(1, 32, 20);
  const M4 = new THREE.Matrix4(), CO = new THREE.Color(), V3 = new THREE.Vector3(), QT = new THREE.Quaternion();
  const beam = (mesh, a, b, t) => { const d = V3.subVectors(b, a), l = Math.max(d.length(), .001); mesh.position.copy(a).addScaledVector(d, .5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.divideScalar(l)); mesh.scale.set(l, t, t); };
  const glassPlane = (w, d) => new THREE.Mesh(new THREE.BoxGeometry(w, .1, d), new THREE.MeshStandardMaterial({ color: 0x9fd8ff, transparent: true, opacity: .34, roughness: .05, metalness: .2, emissive: 0x3f8fd0, emissiveIntensity: .35, depthWrite: false }));

  const build = {
    cols(g, e) {
      const n = e.vals.length, top = Math.max(e.max || 0, ...e.vals.map(v => v || 0)), H = 11, sc = H / top, raw = top / 24, unit = raw <= 1 ? 1 : [1, 2, 5, 10, 20, 25, 50].map(k => k * 10 ** Math.floor(Math.log10(raw))).find(k => k >= raw), step = Math.min(21 / n, 3.4), w = step * .68;
      const cells = []; e.vals.forEach((v, i) => { for (let y = 0; v && y < v - 1e-9; y += unit) cells.push([i, y, Math.min(unit, v - y)]); });
      const im = new THREE.InstancedMesh(slabGeo, std(0xffffff), Math.max(1, cells.length)), X = i => (i - (n - 1) / 2) * step; im.castShadow = im.receiveShadow = true; g.add(im);
      cells.forEach(([i, y, h], k) => im.setMatrixAt(k, M4.makeScale(w, h * sc * .92, w).setPosition(X(i), (y + h / 2) * sc, 0)));
      let ghostLabel; e.vals.forEach((v, i) => { const s = plaque(v === null ? '؟' : fa(v, 2), Math.min(1.35, step * .7), v === null ? '#b34700' : '#0b4f9e'); s.position.set(X(i), (v || 0) * sc + 1.1, 0); if (!e.hide) g.add(s); if (v === null) ghostLabel = s; });
      e.labels?.slice(0, n).forEach((t, i) => { const s = plaque(t, Math.min(.95, step * .3), '#0b2f5e'); s.position.set(X(i), .45, w / 2 + 1.6); g.add(s); });
      const gi = e.vals.indexOf(null), ghost = gi < 0 ? null : new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: ORANGE, transparent: true, opacity: .5, emissive: ORANGE, emissiveIntensity: .3 }));
      if (ghost) g.add(ghost);
      const plane = glassPlane(n * step + 1.5, 5); plane.visible = false; g.add(plane);
      const color = lv => { cells.forEach(([i, y, h], k) => im.setColorAt(k, CO.set(e.split ? (i < e.split ? 0x2f7fd6 : ORANGE) : lv != null && y + h / 2 > lv ? ORANGE : lv != null ? 0x2f7fd6 : i % 2 ? 0xe9e1d6 : 0x2f7fd6))); if (cells.length) im.instanceColor.needsUpdate = true; };
      im.visible = cells.length > 0;
      const set = v => {
        if (ghost) { const h = Math.max(.02, Math.min(v || 0, top * 1.15) * sc); ghost.scale.set(w, h, w); ghost.position.set(X(gi), h / 2, 0); ghostLabel.position.y = h + 1.1; return; }
        const l = v ?? e.plane; plane.visible = l != null && l >= 0 && l <= top * 1.1; plane.position.y = (l || 0) * sc; color(plane.visible ? l : null);
      };
      color(null); set(null); return { set: x => set(e.plane != null ? null : x) };
    },
    bell(g, e) {
      const n = 61, im = new THREE.InstancedMesh(slabGeo, std(0xffffff), n), z = i => (i - 30) / 9; im.castShadow = im.receiveShadow = true; g.add(im);
      for (let i = 0; i < n; i++) { const h = 10.5 * Math.exp(-(z(i) ** 2) / 2) + .15, on = z(i) >= e.lo - 1e-6 && z(i) <= e.hi + 1e-6; im.setMatrixAt(i, M4.makeScale(.31, h, 2.6).setPosition((i - 30) * .345, h / 2, 0)); im.setColorAt(i, CO.set(on ? ORANGE : 0x2f7fd6)); }
      for (let k = -3; k <= 3; k++) { const s = plaque(fa(e.mu + k * e.s, 1), .95); s.position.set(k * 9 * .345, .7, 3.4); g.add(s); }
      return {};
    },
    scatter(g, e) {
      const X = x => (x - 5) * 2.15, Y = y => y * .8 + .3, end = [.2, 9.8];
      e.pts.forEach(([x, y]) => { const p = new THREE.Mesh(new THREE.CylinderGeometry(.09, .13, Y(y), 8), std(0xb8c0c8, { metalness: .7 })); p.position.set(X(x), Y(y) / 2, 0); const b = new THREE.Mesh(sph, std(0x2f7fd6, { roughness: .15 })); b.scale.setScalar(.46); b.position.set(X(x), Y(y), 0); p.castShadow = b.castShadow = true; g.add(p, b); });
      if (!e.line) return {};
      const rail = new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: .8 })); g.add(rail);
      const res = e.fixed ? [] : e.pts.map(() => { const m = new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffd0a0, emissiveIntensity: .5 })); g.add(m); return m; });
      const set = ([b, a]) => { beam(rail, new THREE.Vector3(X(end[0]), Y(a + b * end[0]), 0), new THREE.Vector3(X(end[1]), Y(a + b * end[1]), 0), .26); res.forEach((m, i) => { const [x, y] = e.pts[i]; beam(m, new THREE.Vector3(X(x), Y(y), 0), new THREE.Vector3(X(x) + .001, Y(a + b * x), 0), .1); }); };
      set(e.line); return { set: v => v && Array.isArray(v) && set(v) };
    },
    grid(g, e) {
      const s = Math.min(3.4, 11 / e.a), ox = -e.b * s / 2, oz = e.a * s / 2 - .2, P = (i, j) => new THREE.Vector3(ox + i * s, .35 + j * 1.5, oz - j * s), mat = std(0x9fb2c4, { metalness: .5 });
      for (let j = 0; j <= e.a; j++) for (let i = 0; i <= e.b; i++) {
        const k = new THREE.Mesh(sph, std(i + j === 0 || (i === e.b && j === e.a) ? ORANGE : WHITE)); k.scale.setScalar(i + j === 0 || (i === e.b && j === e.a) ? .55 : .3); k.position.copy(P(i, j)); k.castShadow = true; g.add(k);
        const post = new THREE.Mesh(new THREE.CylinderGeometry(.07, .07, P(i, j).y, 6), mat); post.position.copy(P(i, j)).setY(P(i, j).y / 2); g.add(post);
        if (i < e.b) { const m = new THREE.Mesh(slabGeo, mat); beam(m, P(i, j), P(i + 1, j), .16); g.add(m); } if (j < e.a) { const m = new THREE.Mesh(slabGeo, mat); beam(m, P(i, j), P(i, j + 1), .16); g.add(m); }
      }
      const run = new THREE.Mesh(sph, new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: 2 })); run.scale.setScalar(.42); g.add(run);
      const segs = Array.from({ length: e.a + e.b }, () => { const m = new THREE.Mesh(slabGeo, new THREE.MeshStandardMaterial({ color: ORANGE, emissive: ORANGE, emissiveIntensity: .7 })); g.add(m); return m; });
      let path, last = 9;
      const draw = () => { const steps = [...Array(e.a).fill(1), ...Array(e.b).fill(0)].sort(() => Math.random() - .5); path = [P(0, 0)]; let i = 0, j = 0; steps.forEach((u, k) => { u ? j++ : i++; path.push(P(i, j)); beam(segs[k], path[k], path[k + 1], .24); }); };
      draw(); run.position.copy(path[0]);
      return { tick(t) { const n = path.length - 1, u = t * 2 % (n + 2); if (u < last) draw(); last = u; const k = Math.min(Math.floor(u), n - 1); run.position.lerpVectors(path[k], path[k + 1], Math.min(1, u - k)); segs.forEach((m, i) => m.visible = i <= k); } };
    },
    balls(g, e) {
      const per = Math.ceil(e.n / 2), step = Math.min(4, 21 / per);
      for (let i = 0; i < e.n; i++) { const row = i < per ? 0 : 1, on = i < e.k, cnt = row ? e.n - per : per, b = new THREE.Mesh(sph, std(on ? ORANGE : 0x2f7fd6, { roughness: .08 })); b.scale.setScalar(1.25); const x = ((i - row * per) - (cnt - 1) / 2) * step, y = row ? 1.6 : 4.8, z = row ? 2 : -1.6; b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; const p = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.15, y - 1.1, 32), std(0xe9e1d6)); p.position.set(x, (y - 1.1) / 2, z); p.castShadow = p.receiveShadow = true; g.add(b, p); }
      return {};
    },
    // Numbered blocks for tile games: each one can light up, grow or change its text.
    tiles(g, e) {
      const n = e.items.length, per = Math.min(n, n > 16 ? 8 : 6), rows = Math.ceil(n / per), step = Math.min(3.6, 21 / per), w = step * .74;
      const cells = e.items.map((it, i) => {
        const row = Math.floor(i / per), cnt = Math.min(per, n - row * per), x = ((i % per) - (cnt - 1) / 2) * step, z = (row - (rows - 1) / 2) * 3.4;
        const b = new THREE.Mesh(slabGeo, std(0x2f7fd6)); b.castShadow = b.receiveShadow = true; b.position.set(x, 0, z); g.add(b); return { b, it: { h: 1.6, ...it } };
      });
      const draw = c => { const { b, it } = c, h = Math.max(.2, it.h) + (it.on ? 1 : 0); b.scale.set(w, h, Math.min(w, 2.5)); b.position.y = h / 2; b.material.color.set(it.on ? ORANGE : 0x2f7fd6); if (c.t !== it.t) { if (c.s) { g.remove(c.s); c.s.material.map.dispose(); c.s.material.dispose(); } c.t = it.t; c.s = plaque(it.t, Math.min(1.25, step * .5)); g.add(c.s); } c.s.position.set(b.position.x, h + .8, b.position.z); };
      cells.forEach(draw); return { set(i, o) { const c = cells[i]; if (!c) return; Object.assign(c.it, o); draw(c); dirty(); } };
    },
    // Nine bins under a peg board; drop() fills them with the counts every player shares.
    rain(g, e) {
      const X = i => (i - 4) * 2.2, peg = new THREE.InstancedMesh(sph, std(WHITE), 36); let k = 0;
      for (let row = 0; row < 8; row++) for (let j = 0; j <= row; j++) peg.setMatrixAt(k++, M4.makeScale(.16, .16, .16).setPosition((j - row / 2) * 2.2, 13 - row * .75, 0));
      const bins = Array.from({ length: 9 }, (_, i) => { const b = new THREE.Mesh(slabGeo, std(0x2f7fd6)), s = plaque(fa(i + 1), .95); b.castShadow = true; b.position.x = X(i); s.position.set(X(i), .5, 2.2); g.add(b, s); return b; });
      const balls = new THREE.InstancedMesh(sph, std(ORANGE, { roughness: .1 }), 40), h = Array(9).fill(.15), to = Array(9).fill(.15); balls.frustumCulled = false; g.add(peg, balls); let go = 0;
      const draw = () => bins.forEach((b, i) => { b.scale.set(1.8, h[i], 2.4); b.position.y = h[i] / 2; });
      const hide = i => balls.setMatrixAt(i, M4.makeScale(0, 0, 0)); for (let i = 0; i < 40; i++) hide(i); draw();
      return {
        coins(v) { v.forEach((c, i) => { h[i] = to[i] = .15 + c * .5; bins[i].material.color.set(c ? ORANGE : 0x2f7fd6); }); draw(); dirty(); },
        drop(c, path) { const top = Math.max(...c); c.forEach((v, i) => { to[i] = .15 + 6 * v / top; h[i] = opts.still() ? to[i] : .15; bins[i].material.color.set(0x2f7fd6); }); this.path = path; go = opts.still() ? 0 : 5; draw(); dirty(); },
        tick(_, dt) { if (!go) return; go = Math.max(0, go - dt); const t = 5 - go; for (let i = 0; i < 40; i++) { const u = (t - i * .09) / 1.3, p = this.path[i]; if (u < 0 || u > 1 || !p) { hide(i); continue; } const f = u * 8, r0 = Math.min(7, Math.floor(f)), sum = p.slice(0, r0).reduce((a, b) => a + b, 0), a = (sum - r0 / 2) * 2.2, b = (sum + p[r0] - (r0 + 1) / 2) * 2.2, q = f - r0; balls.setMatrixAt(i, M4.makeScale(.32, .32, .32).setPosition(a + (b - a) * q, 13.6 - (r0 + q) * .75 + Math.sin(q * Math.PI) * .35 - (u > .92 ? (u - .92) * 60 : 0), .5)); } balls.instanceMatrix.needsUpdate = true; const k = Math.min(1, t / 4.6); for (let i = 0; i < 9; i++) h[i] = .15 + (to[i] - .15) * k; draw(); if (!go) dirty(); },
      };
    },
    // Score towers at the back, the current game's prop in front.
    arena(g, e) {
      const n = e.players.length, step = Math.min(5, 24 / n), top = Math.max(60, ...e.players.map(p => p.score)), sub = new THREE.Group();
      e.players.forEach((p, i) => { const h = .6 + 11 * p.score / top, b = new THREE.Mesh(slabGeo, std(p.me ? ORANGE : 0xe9e1d6)); b.scale.set(step * .6, h, 2.4); b.position.set((i - (n - 1) / 2) * step, h / 2 - .4, -9.6); b.castShadow = b.receiveShadow = true; const s = plaque(p.name, Math.min(1.5, step * .34), p.me ? '#b34700' : '#0b4f9e'); s.position.set(b.position.x, h + .7, -9.6); g.add(b, s); });
      sub.scale.setScalar(.72); sub.position.z = 2; g.add(sub); const h = e.prop ? build[e.prop.type](sub, e.prop) : {}; return { prop: h, tick: (t, dt) => h.tick?.(t, dt) };
    },
    dice(g, e) {
      const face = n => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#f7f3ec'; x.fillRect(0, 0, 256, 256); x.fillStyle = n === 6 ? '#e25a00' : '#0b2f5e'; const a = 62, m = 128, z = 194; ({ 1: [[m, m]], 2: [[a, a], [z, z]], 3: [[a, a], [m, m], [z, z]], 4: [[a, a], [a, z], [z, a], [z, z]], 5: [[a, a], [a, z], [z, a], [z, z], [m, m]], 6: [[a, a], [a, m], [a, z], [z, a], [z, m], [z, z]] })[n].forEach(([u, v]) => { x.beginPath(); x.arc(u, v, 25, 0, 7); x.fill(); }); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return std(0xffffff, { map: t, roughness: .25 }); };
      const order = [3, 4, 1, 6, 2, 5], count = e.n || 2, single = !e.ok.length, geo = new RoundedBoxGeometry(2.6, 2.6, 2.6, 4, .35), mats = order.map(face);
      const dice = Array.from({ length: count }, (_, i) => { const d = new THREE.Mesh(geo, mats); d.position.set((i - (count - 1) / 2) * 4.4, 1.4, 4.8); d.castShadow = true; g.add(d); return d; });
      const up = { 1: [0, 0, 0], 6: [Math.PI, 0, 0], 3: [0, 0, Math.PI / 2], 4: [0, 0, -Math.PI / 2], 2: [-Math.PI / 2, 0, 0], 5: [Math.PI / 2, 0, 0] };
      const keys = single ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], tally = keys.map(() => 0); let total = 0, hits = 0;
      const step = 21 / keys.length, bars = keys.map((k, i) => { const b = new THREE.Mesh(slabGeo, std((single ? k === 6 : e.ok.includes(k)) ? ORANGE : 0x2f7fd6)), x = (i - (keys.length - 1) / 2) * step; b.position.x = x; b.position.z = -2.2; b.castShadow = true; const s = plaque(fa(k), 1); s.position.set(x, .7, -.4); g.add(b, s); return b; });
      const show = () => { const top = Math.max(1, ...tally); bars.forEach((b, i) => { const h = .3 + 8.5 * tally[i] / top; b.scale.set(step * .74, h, 1.6); b.position.y = h / 2; }); };
      let anim = 0; const d6 = () => 1 + Math.floor(Math.random() * 6);
      const land = vals => dice.forEach((d, i) => d.rotation.set(...up[vals[i]])); land([1, 6, 2, 5]); show();
      return {
        put(v) { land(v); dirty(); },
        roll(times) { let v; for (let i = 0; i < times; i++) { v = dice.map(d6); total++; if (single) { v.forEach(x => tally[x - 1]++); hits += v.includes(6); } else { const s = v[0] + v[1]; tally[s - 2]++; hits += e.ok.includes(s); } } this.v = v; anim = opts.still() ? .001 : 1; if (opts.still()) { land(v); anim = 0; dirty(); } show(); return { total, hits, v }; },
        tick(_, dt) { if (!anim) return; anim = Math.max(0, anim - dt * 1.3); dice.forEach((d, i) => { const [x, y, z] = up[this.v[i]]; d.rotation.set(x + anim * 9, y + anim * 7, z + anim * 11); d.position.y = 1.4 + Math.abs(Math.sin(anim * 6.3)) * 5 * anim; }); dirty(); },
      };
    },
  };
  const dirty = () => { renderer.shadowMap.needsUpdate = true; };
  function setExhibit(i, spec) {
    const g = base[i]; g.traverse(o => { if (o.isSprite) { o.material.map.dispose(); o.material.dispose(); } else if (o.isMesh) { for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } if (o.geometry !== slabGeo && o.geometry !== sph) o.geometry.dispose(); o.dispose?.(); } });
    g.clear(); live[i] = build[spec.type](g, spec); dirty(); return live[i];
  }

  // ---------- picking a tower ----------
  const ray = new THREE.Raycaster(), mark = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1)), new THREE.LineBasicMaterial({ color: new THREE.Color(4, 1.8, .5), fog: false })); mark.visible = false; scene.add(mark);
  function select(n) { const l = lots.get(n); mark.visible = !!l && l.h != null; if (mark.visible) { const h = Math.max(l.h * (l.prime ? 1.15 : 1), 4) + .6; mark.scale.set(6.6, h, 6.6); mark.position.set(l.x, h / 2, l.z); } return l; }
  let down; canvas.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; fly = null; auto = false; });
  canvas.addEventListener('pointerup', e => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
    const b = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera);
    const hit = ray.intersectObjects([...towers, lawn, land, ...base.map(g => g.parent.children[0])], false)[0]; if (!hit) return;
    const pi = base.findIndex(g => g.parent.children[0] === hit.object); if (pi >= 0) opts.onPlaza(pi); else if (hit.object.userData.list) opts.onPick(hit.object.userData.list[hit.instanceId].n);
  });
  canvas.addEventListener('wheel', () => { fly = null; auto = false; }, { passive: true });

  // ---------- camera ----------
  let fly = null, auto = false, inset = [0, 0], insetTo = [0, 0], W = 1, H = 1;
  function goTo(pos, tgt, sec = 2.2) { auto = false; if (opts.still()) { camera.position.copy(pos); controls.target.copy(tgt); fly = null; return; } fly = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos, t1: tgt, k: 0, sec }; }
  // Distance factor that keeps a full plaza inside the part of the screen the panel leaves free.
  const aspectK = () => Math.max(1, 26 / (.768 * Math.max(120, W - insetTo[0]) / H) / 32);
  const overview = [new THREE.Vector3(62, 50, 338), new THREE.Vector3(-22, 34, 0)];
  function home(jump) { const k = Math.min(1.35, aspectK()), p = overview[0].clone().multiplyScalar(k).setY(overview[0].y * (k > 1 ? 1.25 : 1)); if (jump) { camera.position.copy(p); controls.target.copy(overview[1]); } else goTo(p, overview[1].clone(), 2.6); auto = true; }
  function visit(i) { const p = plazas[i], k = aspectK(); stage.position.set(p.x + 4, 17, p.z + 13); goTo(p.clone().add(new THREE.Vector3(-3 * k, 5 + 13 * k, 27 * k)), p.clone().add(new THREE.Vector3(0, 6.2, 0))); }
  function visitLot(n) { const l = select(n); if (!l) return; if (l.plaza != null) return visit(l.plaza); const k = Math.min(1.4, aspectK()); goTo(new THREE.Vector3(l.x - 14 * k, l.h + 24 * k, l.z + 30 * k), new THREE.Vector3(l.x, l.h * .7, l.z)); }
  const keys = new Set(), typing = e => /INPUT|TEXTAREA|SELECT|BUTTON/.test(e.target.tagName) || document.querySelector('dialog[open]');
  addEventListener('keydown', e => { if (!typing(e) && /^(Arrow|Key[WASDQE])/.test(e.code) && !e.ctrlKey && !e.metaKey) { keys.add(e.code); fly = null; auto = false; } });
  addEventListener('keyup', e => keys.delete(e.code)); addEventListener('blur', () => keys.clear());
  function walk(dt) {
    if (!keys.size) return; const has = (...k) => k.some(x => keys.has(x)) ? 1 : 0, f = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'), s = has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft'), y = has('KeyE') - has('KeyQ');
    const d = V3.subVectors(controls.target, camera.position).setY(0).normalize(), v = Math.max(14, camera.position.distanceTo(controls.target) * .7) * dt, mv = new THREE.Vector3(d.x * f - d.z * s, 0, d.z * f + d.x * s).multiplyScalar(v);
    camera.position.add(mv); controls.target.add(mv); camera.position.y += y * v;
  }

  // ---------- rendering ----------
  let composer, bloom, quality = 'auto', ratio = 1, lite = false;
  // Drawing paths, richest first: 0 full, 1 no multisampling, 2 straight to the screen, 3 also without shadows and reflections.
  // Some phone GPUs accept a path and still draw nothing, so the result is measured and the next path tried.
  let path = 0, seen = 0, ok = false;
  const px = new Uint8Array(4), SPOTS = [[.5, .97], [.08, .75], [.92, .75], [.5, .6], [.3, .5], [.7, .5], [.5, .4]];
  function black() {
    const gl = renderer.getContext(); renderer.setRenderTarget(null);
    return SPOTS.every(([x, y]) => { gl.readPixels(Math.floor(x * canvas.width), Math.floor(y * canvas.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return px[0] + px[1] + px[2] < 9; });
  }
  function check() {
    seen++; if (path > 3 || !(seen === 4 || seen === 30 || seen % 300 === 0)) return;
    if (!black()) { if (!ok) { ok = true; opts.onDraw?.(path); } return; }
    path++; seen = 0; ok = false; console.warn('Nothing was drawn, trying drawing path', path);
    if (path > 3) return opts.onDraw?.(path);
    if (path === 3) { renderer.shadowMap.enabled = false; scene.environment = null; fill.intensity *= 3; scene.traverse(o => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; }); }
    makeComposer(); resize();
  }
  function resize() {
    W = canvas.clientWidth || innerWidth; H = canvas.clientHeight || innerHeight; renderer.setPixelRatio(ratio); renderer.setSize(W, H, false); camera.aspect = W / H;
    composer?.setPixelRatio(ratio); composer?.setSize(W, H); view();
  }
  function view() { camera.setViewOffset(W, H, inset[0] / 2, inset[1] / 2, W, H); }
  function makeComposer() {
    composer?.dispose(); composer = bloom = null; if (path > 1) return; const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: lite || path ? 0 : 4 });
    composer = new EffectComposer(renderer, rt); composer.addPass(new RenderPass(scene, camera)); bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .42, .55, 1.0); composer.addPass(bloom); composer.addPass(new OutputPass());
  }
  function setQuality(q) { quality = q; lite = q === 'low'; ratio = lite ? Math.min(devicePixelRatio, 1) : Math.min(devicePixelRatio, 2); water.visible = !lite; plainSea.visible = lite; makeComposer(); resize(); slow = 0; frames = 0; seen = 0; dirty(); }
  let last = performance.now(), slow = 0, frames = 0, simT = 0;
  const powTo = new Float32Array(DISTRICTS.length), lampCol = new THREE.Color();
  function frame(now) {
    requestAnimationFrame(frame); if (document.hidden) { last = now; return; }
    // The first frame's timestamp can predate `last`, so never let time run backwards.
    const raw = Math.max(0, now - last) / 1000, dt = Math.min(raw, .05); last = now; const still = opts.still(); if (!still) simT += dt;
    // Automatic quality: step down only after a sustained slow stretch.
    if (quality === 'auto' && !lite) { frames++; if (raw > .034) slow++; if (frames >= 90) { if (slow > 60) { if (ratio > 1.01) { ratio = Math.max(1, ratio * .75); resize(); } else { lite = true; ratio = Math.min(1, devicePixelRatio); water.visible = false; plainSea.visible = true; makeComposer(); resize(); } } frames = slow = 0; } }
    U.uTime.value = simT;
    let all = 0; for (let i = 0; i < powTo.length; i++) { U.uPow.value[i] += (powTo[i] - U.uPow.value[i]) * Math.min(1, dt * 1.4); all += U.uPow.value[i] / powTo.length; } U.uAll.value = all; bulbs.material.color.copy(lampCol.setRGB(1, .62, .3).multiplyScalar(.8 + 3.2 * all));
    if (U.uWave.value.z >= 0) { U.uWave.value.z += dt * 75; U.uWave.value.w = Math.max(0, 1 - U.uWave.value.z / 260); if (U.uWave.value.z > 260) U.uWave.value.z = -1; }
    if (!still) { moveCars(dt); water.material.uniforms.time.value += dt * .45; plainSea.material.normalMap.offset.set(simT * .01, simT * .006); }
    balloons.forEach((b, i) => { const u = b.userData; b.position.set(u.x + Math.sin(simT * .05 + i * 2) * 14, u.y + Math.sin(simT * .3 + i) * 2, u.z); b.rotation.y = Math.sin(simT * .12 + i) * .5 - .1; });
    for (const l of live) l?.tick?.(simT, dt);
    walk(dt);
    if (fly) { fly.k = Math.min(1, fly.k + dt / fly.sec); const e = fly.k * fly.k * fly.k * (fly.k * (fly.k * 6 - 15) + 10); camera.position.lerpVectors(fly.p0, fly.p1, e); camera.position.y += Math.sin(e * Math.PI) * Math.min(30, fly.p0.distanceTo(fly.p1) * .12); controls.target.lerpVectors(fly.t0, fly.t1, e); if (fly.k === 1) fly = null; }
    else if (auto && !still) { const o = V3.subVectors(camera.position, controls.target), a = Math.sin(simT * .07) * .0006 * dt * 60; camera.position.set(controls.target.x + o.x * Math.cos(a) - o.z * Math.sin(a), camera.position.y, controls.target.z + o.x * Math.sin(a) + o.z * Math.cos(a)); }
    controls.target.x = THREE.MathUtils.clamp(controls.target.x, -190, 190); controls.target.z = THREE.MathUtils.clamp(controls.target.z, -190, 190); controls.target.y = THREE.MathUtils.clamp(controls.target.y, 0, 60);
    controls.update(); if (camera.position.y < 3) camera.position.y = 3;
    if (Math.abs(inset[0] - insetTo[0]) + Math.abs(inset[1] - insetTo[1]) > .5) { const k = still ? 1 : Math.min(1, dt * 5); inset = inset.map((v, i) => v + (insetTo[i] - v) * k); view(); }
    sky.position.copy(camera.position); composer ? composer.render(dt) : renderer.render(scene, camera); check(); opts.onFrame();
  }

  DISTRICTS.forEach((d, i) => setExhibit(i, d.arena ? { type: 'arena', players: [7, 10, 5, 8].map((score, k) => ({ name: 'آبپت'[k], score })), prop: { type: 'dice', ok: [], n: 1 } } : d.own ? { type: 'cols', vals: [3, 1, 4, 1, 5, 9, 2, 6] } : d.rounds[0](rng(4)).ex));
  // The regression plaza shows a finished line until someone plays it.
  { const i = DISTRICTS.findIndex(d => d.id === 'fit'), ex = DISTRICTS[i].rounds[0](rng(4)).ex, f = fitLine(ex.pts); live[i].set([f.b, f.a]); }
  setDusk(0); setQuality(opts.quality);
  new ResizeObserver(resize).observe(canvas);

  return {
    start() { home(true); requestAnimationFrame(frame); }, home, visit, visitLot, select, setExhibit, setQuality, lots,
    fontsReady() { drawDigits(); balloons.forEach(b => b.userData.draw()); },
    setInset(x, y) { insetTo = [x, y]; },
    setPower(arr, dusk) { powTo.set(arr); if (Math.abs(dusk - U.uDusk.value) > .001) setDusk(dusk); },
    wave(i) { if (!opts.still()) U.uWave.value.set(plazas[i].x, plazas[i].z, 0, 1); },
    project(i, out) { V3.copy(plazas[i]).setY(17).project(camera); out.x = (V3.x + 1) / 2 * W; out.y = (1 - V3.y) / 2 * H; out.ok = V3.z < 1 && out.x > -60 && out.x < W + 60 && out.y > 0 && out.y < H; out.d = camera.position.distanceTo(plazas[i]); return out; },
    gpu() { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); },
    debug: { camera, controls, renderer, scene, U, gfx: () => path },
  };
}
