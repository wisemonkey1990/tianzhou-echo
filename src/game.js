// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';

// ---------- utils ----------
const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rand = (() => { let s = 1234567; return () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; }; })();
const rr = (a, b) => a + rand() * (b - a);
function hash(i, j) { let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }
function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z); let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = hash(ix, iz), b = hash(ix + 1, iz), c = hash(ix, iz + 1), d = hash(ix + 1, iz + 1);
  return (a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz) * 2 - 1;
}
function fbm(x, z, o) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { s += vnoise(x * f + i * 17.3, z * f - i * 9.1) * a; n += a; a *= 0.5; f *= 2.03; } return s / n; }
function ridged(x, z, o) { let s = 0, a = 0.5, f = 1, n = 0; for (let i = 0; i < o; i++) { const v = 1 - Math.abs(vnoise(x * f + i * 5.7, z * f + i * 3.3)); s += v * v * a; n += a; a *= 0.5; f *= 2.1; } return s / n; }
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

// shared mutable state written by more than one module
const S = {};
// late-bound functions: later modules register here so earlier ones can call them without import cycles
const fn = {};

// ---------- renderer / scene ----------
const canvas = $('#c');
let forcedRot = false;
const VW = () => (forcedRot ? innerHeight : innerWidth), VH = () => (forcedRot ? innerWidth : innerHeight);
// convert screen coords to (possibly rotated) UI coords
const toUI = (x, y) => (forcedRot ? [y, innerWidth - x] : [x, y]);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.setSize(VW(), VH());
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xbfd8e8, 120, 900);
const camera = new THREE.PerspectiveCamera(60, VW() / VH(), 0.1, 2200);
S.post = null;
function onResize() { renderer.setSize(VW(), VH()); camera.aspect = VW() / VH(); camera.updateProjectionMatrix(); S.post && S.post.setSize(VW(), VH(), renderer.getPixelRatio()); }
addEventListener('resize', () => { if (forcedRot && innerWidth > innerHeight) setForcedRot(false); onResize(); });
function setForcedRot(on) { forcedRot = on; document.documentElement.classList.toggle('rot', on); onResize(); }
async function goLandscape() {
  if (innerWidth > innerHeight) { if (forcedRot) setForcedRot(false); return; }
  let ok = false;
  try { if (!document.fullscreenElement && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); await screen.orientation.lock('landscape'); ok = true; } catch (_) {}
  setTimeout(() => { if (!ok || innerWidth < innerHeight) setForcedRot(true); }, ok ? 400 : 0);
}
function toggleLandscape() { if (forcedRot) { setForcedRot(false); try { screen.orientation.unlock(); } catch (_) {} } else goLandscape(); }

import { makeBlob, bake, gradTex, toon, outline, mesh, mergeGeos, broadleafGeos, pineGeo, rockGeo, bushGeo, buildHuman, buildSword, buildBow, buildGlider, buildMistling, buildArcher, buildBrute, buildOwl, buildHouse, buildFence, buildLamp, outlineMat } from './render/models.js';
import { loadRig, buildSkinned, aimBone, worldRot, ClipBlend } from './render/skinned.js';
import { makePost } from './render/post.js';
import { loadKit, buildKitHouse, buildKitProp, buildKitFloor } from './render/kit.js';
import { makePhysics, initRapier } from './world/physics.js';
{ // download + decode everything in parallel, with progress on the title screen
  const ld = document.querySelector('#loading'); let n = 0; const tick = (p) => p.then((v) => { n++; ld.textContent = `正在载入资源…… ${n}/3`; return v; });
  ld.textContent = '正在载入资源…… 0/3';
  const fail = (what) => (e) => { console.error(what, e); ld.textContent = what + '载入失败：' + (e && e.message || e); throw e; };
  const slow = setTimeout(() => { ld.textContent += '（网络较慢，请稍候）'; }, 15000);
  await Promise.all([tick(loadKit().catch(fail('建筑模型'))), tick(loadRig().catch(fail('角色模型'))), tick(initRapier().then(() => true, (e) => { console.warn('physics off', e); return false; }))]);
  clearTimeout(slow);
  ld.textContent = '正在生成世界……';
}

const blobs = [];
function addBlob(getPos, r, vis) { const m = makeBlob(r); scene.add(m); blobs.push({ m, getPos, r, vis }); return m; }
const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x4a5a3a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, near: 1, far: 450 });
sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.5;
scene.add(sun, sun.target);

// ---------- shared state ----------
const P = {
  pos: new THREE.Vector3(-60, 0, 128), vel: new THREE.Vector3(), yaw: Math.PI, state: 'ground', hp: 12, maxHp: 12, st: 100, maxSt: 100, ex: false, en: 100,
  inv: { apple: 3, mush: 0, gold: 0, pepper: 0, lotus: 0, cryst: 0, horn: 0 }, foods: [], arrows: 10, weapons: ['travel'], weapon: 'travel',
  abil: [false, false, false], sel: 0, inv0: 0, atkT: 0, combo: 0, comboT: 0, aim: false, bowCd: 0, climbT: 0, climb: null, zip: null, roll: 0, rollDir: new THREE.Vector3(),
  lastSafe: new THREE.Vector3(-60, 0, 128), safeT: 0, atkBuff: 0, hurtT: 0, stDelay: 0, fallStart: 0, airT: 0, anim: 0,
};
const RAD = 0.42, HEIGHT = 1.75;
const camFwd = new THREE.Vector3();
const dlg = { open: false, q: [], cb: null, typing: 0, full: '' };
const Q = { main: 0, shrines: [false, false, false, false], shroom: 0, opened: [], intro: 0, bossIntro: 0, seeds: 0, visited: {} };
const dayNight = { t: 0.32, len: 600, night: 0 };
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const T = { lx: 0, ly: 0, jump: false, jumpHeld: false, attack: false, roll: false, use: false, sprint: false, abil: false, aim: false, cycle: false };
const perf = { t: 0, n: 0, lowSince: 0, userSet: false };

// ---------- hud helpers ----------
function toast(t) { const d = document.createElement('div'); d.textContent = t; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 3800); while ($('#toasts').children.length > 5) $('#toasts').firstChild.remove(); }
const dmgEls = [];
function showDmg(p, n) { const d = document.createElement('div'); d.textContent = n; d.style.cssText = 'position:absolute;font:700 18px sans-serif;color:#fff2c0;pointer-events:none;transition:opacity .6s'; $('#hud').appendChild(d); dmgEls.push({ d, p: p.clone(), t: 0.8 }); }
function flashHud() { $('#hud').style.boxShadow = 'inset 0 0 120px rgba(255,40,40,.55)'; setTimeout(() => ($('#hud').style.boxShadow = ''), 180); }
const uiOpen = () => !$('#menu').classList.contains('hide') || !$('#cook').classList.contains('hide') || !$('#title').classList.contains('hide') || !$('#story').classList.contains('hide') || !$('#dead').classList.contains('hide');
function unlockPointer() { if (document.pointerLockElement) document.exitPointerLock(); }
function closePanels() { $('#menu').classList.add('hide'); $('#cook').classList.add('hide'); }
function fadeTo(mid) { const f = $('#fade'); f.style.opacity = 1; setTimeout(() => { mid(); setTimeout(() => (f.style.opacity = 0), 150); }, 650); }

// ---------- world heightfield ----------
const WH = 500, N = 320, STEP = (WH * 2) / N, NP = N + 1;
const SEA = 0;
const FLATS = [
  { id: 'village', x: -60, z: 140, r: 46, f: 30 },
  { id: 'plaza', x: 0, z: 0, r: 34, f: 24 },
  { id: 's0', x: -130, z: 215, r: 9, f: 10 },
  { id: 's1', x: -285, z: -40, r: 9, f: 10 },
  { id: 's2', x: 70, z: -275, r: 10, f: 14 },
  { id: 's3', x: 285, z: 295, r: 9, f: 10 },
  { id: 't0', x: -175, z: 70, r: 8, f: 10 },
  { id: 't1', x: 205, z: -120, r: 8, f: 10 },
  { id: 'lakehut', x: 112, z: 78, r: 10, f: 10 },
  { id: 'camp1', x: -250, z: 60, r: 8, f: 8 },
  { id: 'camp2', x: 250, z: 210, r: 8, f: 8 },
  { id: 'camp3', x: 20, z: -200, r: 8, f: 10 },
  { id: 'm4', x: 60, z: 110, r: 8, f: 10 }, { id: 'm5', x: -200, z: -150, r: 8, f: 10 }, { id: 'm6', x: 175, z: -20, r: 8, f: 10 }, { id: 'm7', x: -70, z: -110, r: 8, f: 10 }, { id: 'm8', x: 300, z: 40, r: 8, f: 10 },
];
function baseH(x, z) {
  const d = Math.hypot(x, z);
  let h = 12 + fbm(x * 0.006, z * 0.006, 5) * 26;
  h += Math.max(0, fbm(x * 0.0032 + 7, z * 0.0032 - 3, 3)) * 46;
  const north = smooth(-110, -330, z);
  h += north * (40 + ridged(x * 0.0085, z * 0.0085, 4) * 150);
  const des = 1 - smooth(110, 210, Math.hypot(x - 260, z - 280));
  h = lerp(h, 7 + Math.sin(x * 0.045 + vnoise(x * 0.01, z * 0.01) * 3) * 2.5 + fbm(x * 0.02, z * 0.02, 2) * 3, des);
  const lk = 1 - smooth(36, 88, Math.hypot(x - 170, z - 115));
  h = lerp(h, -9, lk);
  const coast = smooth(370, 470, d + fbm(x * 0.01, z * 0.01, 2) * 40);
  h = lerp(h, -28, coast);
  return h;
}
for (const f of FLATS) f.h = Math.max(baseH(f.x, f.z), 4);
FLATS.find((f) => f.id === 'village').h = Math.max(FLATS.find((f) => f.id === 'village').h, 8);
function rawH(x, z) {
  let h = baseH(x, z);
  for (const f of FLATS) { const w = 1 - smooth(f.r, f.r + f.f, Math.hypot(x - f.x, z - f.z)); if (w > 0) h = lerp(h, f.h, w); }
  return h;
}
const HT = new Float32Array(NP * NP);
for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) HT[j * NP + i] = rawH(-WH + i * STEP, -WH + j * STEP);
function terrainH(x, z) {
  if (x < -WH || x > WH || z < -WH || z > WH) return x > 1500 ? -9999 : -30;
  const gx = (x + WH) / STEP, gz = (z + WH) / STEP;
  const i = Math.min(Math.floor(gx), N - 1), j = Math.min(Math.floor(gz), N - 1);
  const fx = gx - i, fz = gz - j;
  const a = HT[j * NP + i], b = HT[j * NP + i + 1], c = HT[(j + 1) * NP + i], d = HT[(j + 1) * NP + i + 1];
  // match PlaneGeometry triangulation (diag from b to c)
  if (fx + fz <= 1) return a + (b - a) * fx + (c - a) * fz;
  return d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
function terrainGrad(x, z) { const e = 1.2; return [(terrainH(x + e, z) - terrainH(x - e, z)) / (2 * e), (terrainH(x, z + e) - terrainH(x, z - e)) / (2 * e)]; }
function biome(x, z, h) {
  if (Math.hypot(x - 260, z - 280) < 170 && h < 30) return 'desert';
  if (h > 95) return 'snow';
  if (z < -150 && h > 50) return 'alpine';
  if (fbm(x * 0.01 + 40, z * 0.01, 3) + (x < -150 ? 0.25 : 0) > 0.12) return 'forest';
  return 'meadow';
}

// terrain mesh with vertex colors
const grassDensity = new Float32Array(NP * NP);
const terrain = (() => {
  const g = new THREE.PlaneGeometry(WH * 2, WH * 2, N, N); g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const C = (h) => new THREE.Color(h);
  const cs = { grass: C(0x7fb84e), grass2: C(0x5c9a3c), forest: C(0x4d8636), sand: C(0xe3cf95), desert: C(0xe6b873), rock: C(0x8d8478), rock2: C(0x6c6a70), snow: C(0xf3f6fb), alpine: C(0x8fa56b), mud: C(0x7d6a4c), path: C(0xc8b088) };
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    const x = pos.getX(k), z = pos.getZ(k), i = k % NP, j = Math.floor(k / NP);
    const h = HT[k]; pos.setY(k, h);
    const hx = HT[j * NP + Math.min(i + 1, N)] - HT[j * NP + Math.max(i - 1, 0)], hz = HT[Math.min(j + 1, N) * NP + i] - HT[Math.max(j - 1, 0) * NP + i];
    const slope = Math.hypot(hx, hz) / (2 * STEP);
    const b = biome(x, z, h); let gd = 0;
    if (h < 1.6) c.copy(h < -3 ? cs.mud : cs.sand);
    else if (b === 'desert') c.copy(cs.desert).lerp(cs.sand, (vnoise(x * 0.05, z * 0.05) + 1) * 0.3);
    else if (b === 'snow') c.copy(cs.snow);
    else if (b === 'alpine') { c.copy(cs.alpine).lerp(cs.rock, (vnoise(x * 0.04, z * 0.04) + 1) * 0.3); gd = 0.35; }
    else if (b === 'forest') { c.copy(cs.forest).lerp(cs.grass2, (vnoise(x * 0.03, z * 0.03) + 1) * 0.5); gd = 0.9; }
    else { c.copy(cs.grass).lerp(cs.grass2, (vnoise(x * 0.02, z * 0.02) + 1) * 0.45); gd = 1; }
    if (slope > 0.75) { c.lerp((vnoise(x * 0.1, z * 0.1) > 0 ? cs.rock : cs.rock2), smooth(0.75, 1.05, slope)); gd *= 1 - smooth(0.6, 0.9, slope); }
    // paths: village to plaza & shrines
    const pv = pathDist(x, z); if (pv < 3.2 && h > 1.6 && b !== 'snow') { c.lerp(cs.path, 0.75 * (1 - pv / 3.2)); gd *= pv / 3.2; }
    if (h < 2.2) gd = 0;
    grassDensity[k] = gd;
    col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const tmat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradTex });
  // painterly ground detail: macro colour patches, fine grain, rock on steep slopes, warm dirt in hollows
  tmat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWP; varying vec3 vWN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz; vWN=normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = `varying vec3 vWP; varying vec3 vWN;
      float th(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float tn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(th(i),th(i+vec2(1,0)),f.x),mix(th(i+vec2(0,1)),th(i+vec2(1,1)),f.x),f.y); }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float macro=tn(vWP.xz*.035)*.6+tn(vWP.xz*.11)*.4; float grain=tn(vWP.xz*1.7)*.5+tn(vWP.xz*4.3)*.5;
        float dist=length(vWP-cameraPosition); float near=1.-smoothstep(40.,140.,dist);
        diffuseColor.rgb*=mix(.9,1.08,macro)*mix(1.,mix(.92,1.06,grain),near);
        float slope=1.-clamp(vWN.y,0.,1.);
        vec3 rock=vec3(.52,.5,.47)*mix(.85,1.1,tn(vWP.xz*.6+vWP.y*.3));
        diffuseColor.rgb=mix(diffuseColor.rgb,rock,smoothstep(.32,.55,slope)*.85);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.06,.98,.86),smoothstep(.55,.8,macro)*.4); }`);
  };
  const m = new THREE.Mesh(g, tmat);
  m.receiveShadow = true;
  scene.add(m);
  return m;
})();
function pathDist(x, z) {
  const segs = [[-60, 140, 0, 0], [-60, 140, -130, 215], [-60, 140, 112, 78], [0, 0, 205, -120], [0, 0, -175, 70], [-60, 140, -175, 70]];
  let best = 1e9;
  for (const [ax, az, bx, bz] of segs) {
    const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const wob = vnoise(x * 0.05, z * 0.05) * 2;
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t) + wob);
  }
  return best;
}

// heightmap texture for GPU grass & water foam
const hmTex = (() => {
  const d = new Float32Array(NP * NP * 4);
  for (let k = 0; k < NP * NP; k++) { d[k * 4] = HT[k]; d[k * 4 + 1] = grassDensity[k]; d[k * 4 + 3] = 1; }
  const t = new THREE.DataTexture(d, NP, NP, THREE.RGBAFormat, THREE.FloatType);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.needsUpdate = true; return t;
})();
const HM_GLSL = `
uniform sampler2D hmap;
float hmH(vec2 p){ vec2 g=(p+${WH.toFixed(1)})/${STEP.toFixed(5)}; ivec2 i=ivec2(floor(g)); i=clamp(i,ivec2(0),ivec2(${N - 1})); vec2 f=clamp(g-vec2(i),0.,1.);
 float a=texelFetch(hmap,i,0).r,b=texelFetch(hmap,i+ivec2(1,0),0).r,c=texelFetch(hmap,i+ivec2(0,1),0).r,d=texelFetch(hmap,i+ivec2(1,1),0).r;
 return (f.x+f.y<=1.)? a+(b-a)*f.x+(c-a)*f.y : d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);}
float hmG(vec2 p){ vec2 g=(p+${WH.toFixed(1)})/${STEP.toFixed(5)}; ivec2 i=clamp(ivec2(floor(g+.5)),ivec2(0),ivec2(${N})); return texelFetch(hmap,i,0).g; }
`;

// ---------- sky ----------
const skyU = { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunCol: { value: new THREE.Color() }, night: { value: 0 } };
const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({
  uniforms: skyU, side: THREE.BackSide, depthWrite: false, fog: false,
  vertexShader: `varying vec3 vd; void main(){ vd=normalize(position); vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=p.xyww; }`,
  fragmentShader: `uniform vec3 top,hor,bot,sunDir,sunCol; uniform float night; varying vec3 vd;
  float h21(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
  void main(){ float y=vd.y; vec3 c= y>0.? mix(hor,top,pow(clamp(y,0.,1.),0.55)) : mix(hor,bot,clamp(-y*3.,0.,1.));
   float s=max(dot(vd,sunDir),0.); c+=sunCol*(pow(s,600.)*3.+pow(s,8.)*.35);
   vec3 md=-sunDir; float m=max(dot(vd,md),0.); c+=vec3(.85,.9,1.)*smoothstep(.9985,.999,m)*night;
   vec2 sp=vec2(atan(vd.z,vd.x)*120., vd.y*240.); float st=step(.996,h21(floor(sp)))*smoothstep(0.,.3,y)*night; c+=vec3(st);
   gl_FragColor=vec4(c,1.);
   #include <colorspace_fragment>
  }`
}));
sky.renderOrder = -1; sky.frustumCulled = false;
scene.add(sky);

// clouds
const clouds = new THREE.Group();
{
  const cg = new THREE.IcosahedronGeometry(1, 2);
  const cm = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(1, 1, 1) }, skyHor: { value: new THREE.Color() }, skyTop: { value: new THREE.Color() }, night: { value: 0 } }]), fog: true,
    vertexShader: `varying vec3 vN; varying vec3 vW; #include <fog_pars_vertex>
      void main(){ vec3 p=position; vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal);
        vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
    fragmentShader: `uniform vec3 sunDir,sunCol,skyHor,skyTop; uniform float night; varying vec3 vN; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){ vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
        float l=dot(N,sunDir)*.5+.5; l=smoothstep(.15,.95,l);
        vec3 lit=mix(vec3(1.),sunCol,.35); vec3 shade=mix(skyHor,skyTop,.5)*.78;
        vec3 c=mix(shade,lit,l*.85+.15*max(N.y,0.));
        float back=pow(max(dot(-V,sunDir),0.),6.)*pow(1.-max(dot(N,V),0.),2.);   // silver lining when backlit
        c+=sunCol*back*1.2;
        c*=mix(1.,.28,night);
        gl_FragColor=vec4(c,1.);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  clouds.userData.mat = cm;
  for (let i = 0; i < 46; i++) {
    const g = new THREE.Group(); const n = 4 + (rand() * 5 | 0), s = rr(8, 20);
    const parts = []; for (let k = 0; k < n; k++) { const pg = cg.clone(); pg.scale(s * rr(0.7, 1.2), s * rr(0.45, 0.7), s * rr(0.7, 1.1)); pg.translate(rr(-1.6, 1.6) * s, rr(-0.2, 0.5) * s, rr(-0.8, 0.8) * s); parts.push(pg); }
    g.add(new THREE.Mesh(mergeGeos(parts), cm));
    g.position.set(rr(-700, 700), rr(95, 230), rr(-700, 700)); g.userData.v = rr(1, 3);
    clouds.add(g);
  }
  scene.add(clouds);
}

// ---------- water ----------
const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
const waterU = { tRefl: { value: reflRT.texture }, reflOn: { value: 0 }, reflMat: { value: new THREE.Matrix4() }, skyTop: { value: new THREE.Color() }, skyHor: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, time: { value: 0 }, hmap: { value: hmTex }, light: { value: 1 }, deep: { value: new THREE.Color(0x1f6f8b) }, shal: { value: new THREE.Color(0x5fc7c9) } };
const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
  uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, waterU]), transparent: true, fog: true, depthWrite: false,
  vertexShader: `varying vec3 wp; #include <fog_pars_vertex>
  void main(){ vec4 w=modelMatrix*vec4(position,1.); wp=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition; #include <fog_vertex> }`.replace(/#include <(\w+)>/g, '\n#include <$1>\n'),
  fragmentShader: `uniform float time,light,reflOn; uniform sampler2D tRefl; uniform mat4 reflMat; uniform vec3 deep,shal,skyTop,skyHor,sunCol,sunDir; varying vec3 wp; ${HM_GLSL}
  #include <fog_pars_fragment>
  float n2(vec2 p){ return sin(p.x)*sin(p.y); }
  void main(){ float h=(abs(wp.x)<${WH}.&&abs(wp.z)<${WH}.)?hmH(wp.xz):-30.;
   float depth=clamp(-h/12.,0.,1.); vec3 c=mix(shal,deep,depth);
   float r=n2(wp.xz*.35+vec2(time*.7,time*.5))+n2(wp.xz*.6-vec2(time*.4,-time*.6))*.6;
   // wave normal from two scrolling ripple fields
   vec2 q=wp.xz; float e=.25;
   float hA=n2(q*.35+vec2(time*.7,time*.5))+n2(q*.6-vec2(time*.4,-time*.6))*.6+n2(q*1.7+vec2(time*1.3,0.))*.25;
   float hX=n2((q+vec2(e,0.))*.35+vec2(time*.7,time*.5))+n2((q+vec2(e,0.))*.6-vec2(time*.4,-time*.6))*.6+n2((q+vec2(e,0.))*1.7+vec2(time*1.3,0.))*.25;
   float hZ=n2((q+vec2(0.,e))*.35+vec2(time*.7,time*.5))+n2((q+vec2(0.,e))*.6-vec2(time*.4,-time*.6))*.6+n2((q+vec2(0.,e))*1.7+vec2(time*1.3,0.))*.25;
   vec3 N=normalize(vec3(-(hX-hA)/e*.12,1.,-(hZ-hA)/e*.12));
   vec3 V=normalize(cameraPosition-wp);
   float fres=.04+.96*pow(1.-max(dot(N,V),0.),5.);
   vec3 R=reflect(-V,N); vec3 skyR=mix(skyHor,skyTop,smoothstep(0.,.5,R.y));
   if(reflOn>0.){ vec4 rp=reflMat*vec4(wp,1.); vec2 ruv=rp.xy/rp.w*.5+.5+N.xz*.04; skyR=mix(skyR,texture2D(tRefl,ruv).rgb,reflOn*(1.-smoothstep(.9,1.,max(abs(ruv.x-.5),abs(ruv.y-.5))*2.))); }
   c=mix(c,skyR,fres*.85);
   float spec=pow(max(dot(R,sunDir),0.),220.)*step(0.,sunDir.y);
   c+=sunCol*spec*3.;
   c+=vec3(.8,.95,1.)*smoothstep(1.15,1.45,r)*.35;
   // shoreline foam bands + clearer shallows
   float foam=smoothstep(-1.2,-.2,h)*(.6+.4*sin(time*2.+h*6.)) + smoothstep(-2.4,-1.6,h)*smoothstep(-1.,-1.6,h)*(.5+.5*sin(time*1.3-h*4.+q.x*.2))*.5;
   c=mix(c,vec3(1.),clamp(foam,0.,1.)*.8);
   c*=light; gl_FragColor=vec4(c, mix(.55,.96,depth)+fres*.2);
   #include <colorspace_fragment>
   #include <fog_fragment>
  }`
}));
water.position.y = SEA; water.renderOrder = 1;
scene.add(water);
Object.assign(water.material.uniforms, { tRefl: waterU.tRefl, reflOn: waterU.reflOn, reflMat: waterU.reflMat, skyTop: waterU.skyTop, skyHor: waterU.skyHor, sunDir: waterU.sunDir, sunCol: waterU.sunCol, time: waterU.time, hmap: waterU.hmap, light: waterU.light, deep: waterU.deep, shal: waterU.shal });

// ---------- GPU grass ----------
const GRASS_SIZE = 110, GRASS_N = 70000;
const grassHoles = Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, -1, -1));
const grassU = { holes: { value: grassHoles }, time: { value: 0 }, hmap: { value: hmTex }, center: { value: new THREE.Vector2() }, light: { value: 1 }, push: { value: new THREE.Vector3() } };
const grass = (() => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.06, 0, 0, 0.06, 0, 0, -0.035, 0.5, 0.02, 0.035, 0.5, 0.02, 0, 1, 0.05]), 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const off = new Float32Array(GRASS_N * 4);
  for (let i = 0; i < GRASS_N; i++) { off[i * 4] = rand(); off[i * 4 + 1] = rand(); off[i * 4 + 2] = rand(); off[i * 4 + 3] = rand(); }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4));
  g.instanceCount = GRASS_N;
  const m = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, grassU]), fog: true, side: THREE.DoubleSide,
    vertexShader: `uniform vec4 holes[8]; uniform float time; uniform vec2 center; uniform vec3 push; attribute vec4 aOff; varying float vy; varying float vr; varying vec3 vtint; ${HM_GLSL}
    #include <fog_pars_vertex>
    void main(){ float S=${GRASS_SIZE}.; vec2 wp=center+mod(aOff.xy*S-center+S*.5,S)-S*.5;
      float dens=hmG(wp); float h=hmH(wp); float d=distance(wp,center);
      float cd=distance(wp,cameraPosition.xz); float k=step(aOff.z,dens)*(1.-smoothstep(S*.32,S*.5,d))*smoothstep(1.5,5.,cd);
      for(int i=0;i<8;i++){ vec4 hq=holes[i]; if(abs(wp.x-hq.x)<hq.z&&abs(wp.y-hq.y)<hq.w) k=0.; }
      float sc=(.45+aOff.w*.45)*k; float a=aOff.w*31.4; float ca=cos(a),sa=sin(a);
      vec3 p=position*vec3(1.,sc*(.55+aOff.z*.45),1.); p.xz*=sc>0.?1.:0.; p=vec3(p.x*ca-p.z*sa,p.y,p.x*sa+p.z*ca);
      float wv=sin(time*1.8+wp.x*.15+wp.y*.11)*.5+sin(time*3.1+wp.x*.4)*.2;
      vec2 pd=wp-push.xz; float pl=length(pd); float pw=(1.-smoothstep(0.,1.6,pl))*step(abs(push.y-h),2.);
      p.xz+=(vec2(wv*.25,wv*.12)+normalize(pd+1e-4)*pw*.7)*position.y;
      p.y*=1.-pw*.4;
      vec4 mvPosition=viewMatrix*vec4(wp.x+p.x,h+p.y,wp.y+p.z,1.); gl_Position=projectionMatrix*mvPosition;
      vy=position.y; vr=aOff.z; vtint=mix(vec3(.30,.55,.18),vec3(.42,.62,.2),aOff.w);
      #include <fog_vertex>
    }`,
    fragmentShader: `uniform float light; varying float vy; varying float vr; varying vec3 vtint;
    #include <fog_pars_fragment>
    void main(){ vec3 c=mix(vtint*.55,vtint*1.45+vec3(.08,.08,0.),vy); c=mix(c,c*vec3(1.1,1.05,.6),step(.93,vr)); gl_FragColor=vec4(c*light,1.);
    #include <colorspace_fragment>
    #include <fog_fragment>
    }`
  });
  Object.assign(m.uniforms, { holes: grassU.holes, time: grassU.time, hmap: grassU.hmap, center: grassU.center, light: grassU.light, push: grassU.push });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; scene.add(me); return me;
})();

// ---------- colliders (spatial hash) ----------
const CS = 16, cgrid = new Map(); let colStamp = 0;
function cellsOf(c, fn) {
  const x0 = c.t === 'box' ? c.x0 : c.x - c.r, x1 = c.t === 'box' ? c.x1 : c.x + c.r, z0 = c.t === 'box' ? c.z0 : c.z - c.r, z1 = c.t === 'box' ? c.z1 : c.z + c.r;
  for (let i = Math.floor(x0 / CS); i <= Math.floor(x1 / CS); i++) for (let j = Math.floor(z0 / CS); j <= Math.floor(z1 / CS); j++) fn(i + ',' + j);
}
function addCol(c) { c.climb ??= true; cellsOf(c, (k) => { let a = cgrid.get(k); if (!a) cgrid.set(k, (a = [])); a.push(c); }); return c; }
function remCol(c) { c.dead = true; cellsOf(c, (k) => { const a = cgrid.get(k); if (a) { const i = a.indexOf(c); if (i >= 0) a.splice(i, 1); } }); }
function boxCol(x, y, z, w, h, d, o = {}) { return addCol({ t: 'box', x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h, z0: z - d / 2, z1: z + d / 2, ...o }); }
function nearCols(x, z, r = 2) {
  colStamp++; const out = [];
  for (let i = Math.floor((x - r) / CS); i <= Math.floor((x + r) / CS); i++) for (let j = Math.floor((z - r) / CS); j <= Math.floor((z + r) / CS); j++) {
    const a = cgrid.get(i + ',' + j); if (!a) continue;
    for (const c of a) if (c._s !== colStamp) { c._s = colStamp; out.push(c); }
  }
  return out;
}
function inFoot(c, x, z, pad = 0) { return c.t === 'box' ? x > c.x0 - pad && x < c.x1 + pad && z > c.z0 - pad && z < c.z1 + pad : (x - c.x) ** 2 + (z - c.z) ** 2 < (c.r + pad) ** 2; }
function groundAt(x, z, y, pad = 0.25) {
  let g = terrainH(x, z), col = null;
  for (const c of nearCols(x, z, 1)) { if (c.noStand || !inFoot(c, x, z, pad)) continue; if (c.y1 <= y + 0.7 && c.y1 > g) { g = c.y1; col = c; } }
  return { h: g, col };
}
function pushOut(p, rad, height) {
  let wall = null;
  for (const c of nearCols(p.x, p.z, rad + 1)) {
    if (c.y1 <= p.y + 0.55 || c.y0 >= p.y + height) continue;
    if (c.t === 'box') {
      const cx = clamp(p.x, c.x0, c.x1), cz = clamp(p.z, c.z0, c.z1); let dx = p.x - cx, dz = p.z - cz; const d = Math.hypot(dx, dz);
      if (d >= rad) continue;
      if (d > 1e-5) { dx /= d; dz /= d; p.x = cx + dx * rad; p.z = cz + dz * rad; wall = { nx: dx, nz: dz, c }; }
      else {
        const opts = [[p.x - c.x0, -1, 0], [c.x1 - p.x, 1, 0], [p.z - c.z0, 0, -1], [c.z1 - p.z, 0, 1]].sort((a, b) => a[0] - b[0])[0];
        if (opts[1]) p.x = opts[1] < 0 ? c.x0 - rad : c.x1 + rad; else p.z = opts[2] < 0 ? c.z0 - rad : c.z1 + rad;
        wall = { nx: opts[1], nz: opts[2], c };
      }
    } else {
      let dx = p.x - c.x, dz = p.z - c.z; const d = Math.hypot(dx, dz) || 1e-4;
      if (d >= c.r + rad) continue;
      dx /= d; dz /= d; p.x = c.x + dx * (c.r + rad); p.z = c.z + dz * (c.r + rad); wall = { nx: dx, nz: dz, c };
    }
  }
  return wall;
}
function pointSolid(x, y, z) {
  if (y < terrainH(x, z)) return { terrain: true };
  for (const c of nearCols(x, z, 0.5)) { if (y > c.y0 && y < c.y1 && inFoot(c, x, z)) return { c }; }
  return null;
}
const _rv = new THREE.Vector3();
function raycast(o, dir, maxD, step = 0.35) {
  let prev = o.clone();
  for (let t = step; t <= maxD; t += step) {
    _rv.copy(o).addScaledVector(dir, t);
    const s = pointSolid(_rv.x, _rv.y, _rv.z);
    if (s) {
      // refine
      let a = t - step, b = t; for (let k = 0; k < 6; k++) { const m = (a + b) / 2; _rv.copy(o).addScaledVector(dir, m); if (pointSolid(_rv.x, _rv.y, _rv.z)) b = m; else a = m; }
      const p = o.clone().addScaledVector(dir, a);
      let n = new THREE.Vector3(0, 1, 0);
      if (s.terrain) { const [gx, gz] = terrainGrad(p.x, p.z); n.set(-gx, 1, -gz).normalize(); }
      else if (s.c.t === 'box') { const c = s.c; const ds = [[Math.abs(p.y - c.y1), 0, 1, 0], [Math.abs(p.y - c.y0), 0, -1, 0], [Math.abs(p.x - c.x0), -1, 0, 0], [Math.abs(p.x - c.x1), 1, 0, 0], [Math.abs(p.z - c.z0), 0, 0, -1], [Math.abs(p.z - c.z1), 0, 0, 1]].sort((u, v) => u[0] - v[0])[0]; n.set(ds[1], ds[2], ds[3]); }
      else { const c = s.c; if (Math.abs(p.y - c.y1) < 0.4) n.set(0, 1, 0); else n.set(p.x - c.x, 0, p.z - c.z).normalize(); }
      return { point: p, normal: n, col: s.c || null, dist: a };
    }
  }
  return null;
}

// ---------- vegetation ----------
const windU = { value: 0 }; const leafSun = { value: new THREE.Vector3(0, 1, 0) };
const trees = []; // {x,z,y,type}
const outlineMeshes = [];
function canPlace(x, z) { if (Math.hypot(x, z) > 430) return false; for (const f of FLATS) if (Math.hypot(x - f.x, z - f.z) < f.r + 6) return false; return pathDist(x, z) > 5; }
{
  for (let n = 0; n < 9000 && trees.length < 2600; n++) {
    const x = rr(-450, 450), z = rr(-450, 450), h = terrainH(x, z); if (h < 2.5 || !canPlace(x, z)) continue;
    const [gx, gz] = terrainGrad(x, z); if (Math.hypot(gx, gz) > 0.7) continue;
    const b = biome(x, z, h); let p = b === 'forest' ? 0.9 : b === 'meadow' ? 0.12 : b === 'alpine' ? 0.5 : b === 'desert' ? 0.03 : 0.05;
    if (rand() > p) continue;
    const type = b === 'alpine' || b === 'snow' || (b === 'forest' && rand() < 0.3) ? 'pine' : b === 'desert' ? 'dry' : 'round';
    trees.push({ x, z, y: h, type, s: rr(0.8, 1.35) });
  }
  const groups = { round: [], pine: [], dry: [] }; trees.forEach((t) => groups[t.type].push(t));
  const BL = broadleafGeos(), PG = pineGeo(), RG = rockGeo(3), BG = bushGeo();
  const vc = (c) => toon(0xffffff, { vertexColors: true });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), cc = new THREE.Color();
  const SWAY = 'float swk=max(p0.y+0.6,0.)*0.05; vec3 ip=vec3(instanceMatrix[3][0],0.,instanceMatrix[3][2]); p0.x+=sin(windT*1.3+ip.x*0.31+ip.z*0.17)*swk; p0.z+=sin(windT*1.05+ip.z*0.27)*swk*0.7;';
  const swayToon = (m) => { const c = m.clone(); c.onBeforeCompile = (sh) => { sh.uniforms.windT = windU; sh.uniforms.leafSun = leafSun; sh.vertexShader = 'uniform float windT;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n{ vec3 p0=transformed; ' + SWAY + ' transformed=p0; }'); sh.vertexShader = 'varying vec3 vLP;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvLP=position;'); sh.fragmentShader = 'uniform vec3 leafSun; varying vec3 vLP;\nfloat lh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);} float ln3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(lh(i),lh(i+vec3(1,0,0)),f.x),mix(lh(i+vec3(0,1,0)),lh(i+vec3(1,1,0)),f.x),f.y),mix(mix(lh(i+vec3(0,0,1)),lh(i+vec3(1,0,1)),f.x),mix(lh(i+vec3(0,1,1)),lh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n{ float cl=ln3(vLP*3.2)*.65+ln3(vLP*7.5)*.35; diffuseColor.rgb*=mix(.72,1.16,smoothstep(.25,.75,cl)); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.08,1.1,.82),smoothstep(.6,.85,cl)*smoothstep(0.,.6,vLP.y)); }').replace('#include <opaque_fragment>', 'vec3 sv=normalize((viewMatrix*vec4(leafSun,0.)).xyz); float bk=pow(max(dot(-normalize(vViewPosition),sv),0.),5.)*step(0.,leafSun.y); outgoingLight+=diffuseColor.rgb*vec3(.55,.7,.25)*bk*.9;\n#include <opaque_fragment>'); }; c.customProgramCacheKey = () => 'sway'; return c; };
  const swayOutline = (w) => { const o = outlineMat.clone(); o.uniforms.w.value = w; o.uniforms.windT = windU; o.vertexShader = 'uniform float windT;\n' + o.vertexShader.replace('vec4 p=vec4(position,1.);', 'vec3 p0=position; ' + SWAY + ' vec4 p=vec4(p0,1.);'); return o; };
  const mk = (geo, mat, list, f, ol = 0.02, sway = false) => {
    if (sway) mat = swayToon(mat);
    const chunks = new Map(); for (const t of list) { const k = Math.floor(t.x / 160) + ',' + Math.floor(t.z / 160); if (!chunks.has(k)) chunks.set(k, []); chunks.get(k).push(t); }
    for (const part of chunks.values()) {
      const im = new THREE.InstancedMesh(geo, mat, part.length); im.castShadow = true; im.receiveShadow = true;
      part.forEach((t, i) => { f(t, pv, e, sv, cc); q.setFromEuler(e); m4.compose(pv, q, sv); im.setMatrixAt(i, m4); im.setColorAt(i, cc); });
      im.computeBoundingSphere(); scene.add(im);
      if (ol) { const om = sway ? swayOutline(ol) : outlineMat.clone(); om.uniforms.w.value = ol; const o = new THREE.InstancedMesh(geo, om, part.length); o.instanceMatrix = im.instanceMatrix; o.boundingSphere = im.boundingSphere; scene.add(o); outlineMeshes.push(o); }
    }
  };
  const trunkM = toon(0xffffff);
  mk(BL.trunk, trunkM, trees.filter((t) => t.type !== 'pine'), (t, p, e, s, c) => { p.set(t.x, t.y - 0.2, t.z); e.set(0, t.s * 9, 0); const H = t.type === 'dry' ? 2.8 : 3.4; s.set(t.s * 1.2, H * t.s, t.s * 1.2); c.set(t.type === 'dry' ? 0x9a7a55 : 0x6e4a30); });
  mk(new THREE.CylinderGeometry(0.15, 0.3, 1, 8).translate(0, 0.5, 0), trunkM, groups.pine, (t, p, e, s, c) => { p.set(t.x, t.y - 0.2, t.z); e.set(0, 0, 0); s.set(t.s, 2 * t.s, t.s); c.set(0x5e3e28); });
  mk(BL.crown, vc(), groups.round, (t, p, e, s, c) => { p.set(t.x, t.y + 3.9 * t.s, t.z); e.set(0, t.s * 7, 0); s.set(2.0 * t.s, 1.75 * t.s, 2.0 * t.s); c.setHSL(0.25 + vnoise(t.x * 0.02, t.z * 0.02) * 0.05, 0.55, 0.42 + rand() * 0.08); }, 0.02, true);
  mk(PG, vc(), groups.pine, (t, p, e, s, c) => { p.set(t.x, t.y, t.z); e.set(0, t.s * 5, 0); s.setScalar(t.s * 1.05); c.setHSL(0.38, 0.4, t.y > 90 ? 0.55 : 0.32); });
  mk(BL.crown, vc(), groups.dry, (t, p, e, s, c) => { p.set(t.x, t.y + 3 * t.s, t.z); e.set(0, t.s * 3, 0); s.set(1.7 * t.s, 0.8 * t.s, 1.7 * t.s); c.set(0xb7ad5a); });
  // bushes
  const bushes = [];
  for (let n = 0; n < 4000 && bushes.length < 900; n++) { const x = rr(-440, 440), z = rr(-440, 440), h = terrainH(x, z); if (h < 2.5 || !canPlace(x, z)) continue; const b = biome(x, z, h); if (b !== 'forest' && b !== 'meadow' || rand() > (b === 'forest' ? 0.8 : 0.3)) continue; bushes.push({ x, z, y: h, s: rr(0.7, 1.4) }); }
  mk(BG, vc(), bushes, (t, p, e, s, c) => { p.set(t.x, t.y + 0.3 * t.s, t.z); e.set(0, t.s * 9, 0); s.setScalar(t.s); c.setHSL(0.27, 0.5, 0.36 + rand() * 0.08); }, 0.015);
  for (const t of trees) addCol({ t: 'cyl', x: t.x, z: t.z, r: 0.45 * t.s, y0: t.y - 1, y1: t.y + 3 * t.s, climb: false, noStand: true, tree: t });
  // rocks
  const rocks = [];
  for (let n = 0; n < 2500 && rocks.length < 700; n++) { const x = rr(-450, 450), z = rr(-450, 450), h = terrainH(x, z); if (h < -2 || !canPlace(x, z)) continue; rocks.push({ x, z, y: h, s: rand() < 0.12 ? rr(2.5, 5) : rr(0.4, 1.3) }); }
  const rockM = toon(0xffffff, { vertexColors: true, noCache: true });
  rockM.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vRP; varying vec3 vRN;\n' + sh.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n{ mat4 rm=modelMatrix;\n#ifdef USE_INSTANCING\n rm=rm*instanceMatrix;\n#endif\n vRP=(rm*vec4(transformed,1.)).xyz; vRN=normalize(mat3(rm)*objectNormal); }');
    sh.fragmentShader = 'varying vec3 vRP; varying vec3 vRN;\nfloat lh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);} float ln3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(lh(i),lh(i+vec3(1,0,0)),f.x),mix(lh(i+vec3(0,1,0)),lh(i+vec3(1,1,0)),f.x),f.y),mix(mix(lh(i+vec3(0,0,1)),lh(i+vec3(1,0,1)),f.x),mix(lh(i+vec3(0,1,1)),lh(i+vec3(1,1,1)),f.x),f.y),f.z);}\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      { float g=ln3(vRP*2.3)*.55+ln3(vRP*6.1)*.3+ln3(vRP*14.)*.15; float st=sin(vRP.y*5.5+ln3(vRP*.8)*6.)*.5+.5;
        diffuseColor.rgb*=mix(.78,1.12,g)*mix(.93,1.04,st);
        float crack=smoothstep(.47,.5,ln3(vRP*3.7))*(1.-smoothstep(.5,.53,ln3(vRP*3.7))); diffuseColor.rgb*=1.-crack*.35;
        float top=smoothstep(.45,.85,vRN.y)*smoothstep(.35,.6,ln3(vRP*1.4+3.))*(1.-smoothstep(70.,95.,vRP.y));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.36,.5,.22)*mix(.8,1.15,g),top*.85); }`);
  };
  const RG2 = rockGeo(11); RG2.scale(1.25, 0.7, 1.05);
  mk(RG2, rockM, rocks.filter((r, i) => i % 2), (t, p, e, s, c) => { p.set(t.x, t.y + t.s * 0.02, t.z); e.set(0, t.s * 5, 0); s.set(t.s * 1.1, t.s * 0.9, t.s); c.setHSL(0.08, 0.05, 0.58 + rand() * 0.14); });
  mk(RG, rockM, rocks.filter((r, i) => !(i % 2)), (t, p, e, s, c) => { p.set(t.x, t.y + t.s * 0.05, t.z); e.set(0, t.s * 3, 0); s.set(t.s * 1.2, t.s * 0.85, t.s); c.setHSL(0.08, 0.06, 0.55 + rand() * 0.15); });
  for (const r of rocks) if (r.s > 2) addCol({ t: 'cyl', x: r.x, z: r.z, r: r.s * 0.95, y0: r.y - 2, y1: r.y + r.s * 0.95 });
}
// ---------- structure helpers ----------
const STONE = toon(0xb9ad98), STONE2 = toon(0x8f8676), WOOD = toon(0x8a5a36), ROOF = toon(0xb5523b), ROOF2 = toon(0x3f6f8f), PLASTER = toon(0xf0e4c8);
const GLOW = new THREE.MeshBasicMaterial({ color: 0x7fe0ff }), GLOWG = new THREE.MeshBasicMaterial({ color: 0xffd36b });
function sbox(parent, x, y, z, w, h, d, mat, col = true, o = {}) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); parent.add(m);
  if (col) m.userData.col = boxCol(x, y, z, w, h, d, o);
  return m;
}
function scyl(parent, x, y, z, r, h, mat, col = true, seg = 10, o = {}) {
  const m = mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); m.position.set(x, y + h / 2, z); parent.add(m);
  if (col) addCol({ t: 'cyl', x, z, r, y0: y, y1: y + h, ...o });
  return m;
}
// enterable houses: hollow walls, a hinged door, wooden floor, furniture and a warm interior light
const houses = [];
const FURN = { wood: toon(0x8a5a36, { rim: 0.2 }), dark: toon(0x5b3a24), cloth: toon(0xd8c8a8), red: toon(0xb04a3a), blue: toon(0x3f6f8f), clay: toon(0xc0784a, { rim: 0.2 }) };
function furnBox(parent, x, y, z, w, h, d, mat) { const m = mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); outline(m, 0.008); parent.add(m); return m; }
function house(x, z, rot, w, d, roofMat, opts = {}) {
  const nx = Math.max(2, Math.round(w / 2)), nz = Math.max(3, Math.round(d / 2));
  // floor must clear the terrain everywhere inside the footprint
  let y = -1e9; for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.25) y = Math.max(y, terrainH(x + i * nx, z + j * nz));
  y -= 0.05;
  const k = buildKitHouse({ nx, nz, style: opts.brick ? 'brick' : 'plaster', roofTint: roofMat === ROOF2 ? 0x8fb4d8 : null, wallTint: opts.wall || null, seed: Math.abs(x * 7 + z) | 0, vines: (x + z) % 2 === 0 });
  const g = k.group; g.position.set(x, y, z); g.rotation.y = rot; scene.add(g);
  const W = k.w, D = k.d, H = k.h, FL = 0.12;
  const found = mesh(new THREE.BoxGeometry(W + 0.5, 2.4, D + 0.5), toon(0x9e958a)); found.position.y = FL - 1.2; g.add(found);
  const fl = buildKitFloor(nx, nz); fl.position.y = FL + 0.01; g.add(fl);
  // local -> world AABB collider
  const cR = Math.cos(rot), sR = Math.sin(rot);
  const wpt = (lx, lz) => [x + lx * cR + lz * sR, z - lx * sR + lz * cR];
  const lbox = (x0, x1, y0, y1, z0, z1, o = {}) => { const a = wpt(x0, z0), b2 = wpt(x1, z1); return addCol({ t: 'box', x0: Math.min(a[0], b2[0]), x1: Math.max(a[0], b2[0]), z0: Math.min(a[1], b2[1]), z1: Math.max(a[1], b2[1]), y0: y + y0, y1: y + y1, house: true, ...o }); };
  const T0 = -0.31, T1 = 0.09; // wall thickness around the wall line (outer, inner)
  // floor you can stand on
  lbox(-W / 2, W / 2, -1, FL, -D / 2, D / 2, { climb: false });
  // walls (front wall has a doorway)
  const dx = k.doorX;
  lbox(-W / 2, dx - 0.62, 0, H, -D / 2 + T0, -D / 2 + T1); lbox(dx + 0.62, W / 2, 0, H, -D / 2 + T0, -D / 2 + T1);
  lbox(dx - 0.62, dx + 0.62, 2.45, H, -D / 2 + T0, -D / 2 + T1);
  lbox(-W / 2, W / 2, 0, H, D / 2 - T1, D / 2 - T0);
  lbox(-W / 2 + T0, -W / 2 + T1, 0, H, -D / 2, D / 2); lbox(W / 2 - T1, W / 2 - T0, 0, H, -D / 2, D / 2);
  // roof: stand on it from outside, and a ceiling so the camera stays inside
  lbox(-W / 2 - 0.4, W / 2 + 0.4, H, H + 0.35, -D / 2 - 0.4, D / 2 + 0.4, { climb: false }); // ceiling: closes the gap between wall tops and roof
  lbox(-W * 0.3, W * 0.3, H, H + (k.roofTop - H) * 0.6, -D / 2, D / 2, { climb: false });
  // door
  const hingeW = new THREE.Vector3(); k.door.getWorldPosition(hingeW);
  const hx0 = dx - 0.55, hz0 = -D / 2 - 0.02;
  const doorCol = (ang = 0) => { // AABB of the door leaf at its current swing angle (house-local), 1.1 m wide
    const ex = hx0 + Math.cos(ang) * 1.1, ez = hz0 - Math.sin(ang) * 1.1;
    return lbox(Math.min(hx0, ex) - 0.07, Math.max(hx0, ex) + 0.07, 0, 2.4, Math.min(hz0, ez) - 0.07, Math.max(hz0, ez) + 0.07, { climb: false, noCam: true }); };
  const hs = { dx, g, x, y, z, rot, W, D, H, FL, door: k.door, open: 0, want: 0, doorCol: doorCol(), mkDoorCol: doorCol, wpt, inside: false };
  // furniture (original designs)
  const inr = new THREE.Group(); inr.position.y = FL; g.add(inr);
  const bx = W / 2 - 1.1, bz = D / 2 - 1.3;
  furnBox(inr, bx, 0, bz, 1.2, 0.45, 2.1, FURN.wood); furnBox(inr, bx, 0.45, bz + 0.1, 1.1, 0.14, 1.85, FURN.cloth); furnBox(inr, bx, 0.45, bz - 0.85, 0.8, 0.16, 0.35, FURN.blue); furnBox(inr, bx, 0, bz + 1.0, 1.2, 0.9, 0.1, FURN.dark);
  lbox(bx - 0.6, bx + 0.6, FL, FL + 0.55, bz - 1.05, bz + 1.05, { climb: false });
  const tx = -W / 2 + 1.6, tz = 0.4;
  furnBox(inr, tx, 0.72, tz, 1.3, 0.08, 0.9, FURN.wood); for (const [a, c] of [[-0.55, -0.35], [0.55, -0.35], [-0.55, 0.35], [0.55, 0.35]]) furnBox(inr, tx + a, 0, tz + c, 0.08, 0.72, 0.08, FURN.dark);
  lbox(tx - 0.65, tx + 0.65, FL, FL + 0.8, tz - 0.45, tz + 0.45, { climb: false });
  const chairs = [];
  for (const sd of [-1, 1]) { const cz = tz + sd * 0.85, c = new THREE.Group(); c.position.set(tx, 0, cz); inr.add(c);
    furnBox(c, 0, 0.42, 0, 0.45, 0.06, 0.45, FURN.wood); for (const [a, b3] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) furnBox(c, a, 0, b3, 0.05, 0.42, 0.05, FURN.dark); furnBox(c, 0, 0.42, sd * 0.2, 0.45, 0.5, 0.05, FURN.wood);
    lbox(tx - 0.24, tx + 0.24, FL, FL + 0.48, cz - 0.24, cz + 0.24, { climb: false, noCam: true });
    chairs.push({ lx: tx, lz: cz, face: sd > 0 ? 0 : Math.PI }); }
  // shelf with jars
  const sx = -W / 2 + 0.45, sz = D / 2 - 1.2;
  furnBox(inr, sx, 0, sz, 0.4, 1.6, 1.2, FURN.dark); for (let i = 0; i < 3; i++) furnBox(inr, sx + 0.05, 0.4 + i * 0.5, sz, 0.38, 0.05, 1.15, FURN.wood);
  lbox(sx - 0.2, sx + 0.25, FL, FL + 1.6, sz - 0.6, sz + 0.6, { climb: false });
  // rug
  const rug = mesh(new THREE.CircleGeometry(1.1, 24), FURN.red); rug.rotation.x = -Math.PI / 2; rug.scale.set(1.2, 0.8, 1); rug.position.set(0, 0.015, -0.6); inr.add(rug);
  // interactions
  const toW = (lx, lz, ly = 0) => { const [wx, wz] = wpt(lx, lz); return new THREE.Vector3(wx, y + FL + ly, wz); };
  const doorPos = toW(dx, -D / 2, 0);
  S.interactables.push({ pos: doorPos, r: 2.2, get label() { return hs.want ? '关门' : '开门'; }, act: () => { hs.want = hs.want ? 0 : 1; audio.sfx('door'); } });
  S.interactables.push({ pos: toW(bx, bz), r: 1.9, label: '睡觉（到第二天早晨）', act: () => fn.sleepInBed(toW(bx, bz, 0.55), rot) });
  for (const ch of chairs) S.interactables.push({ pos: toW(ch.lx, ch.lz), r: 1.3, label: '坐下', act: () => fn.sitOn(toW(ch.lx, ch.lz, 0), rot + ch.face) });
  bake(inr); hs.inr = inr;
  hs.lightPos = toW(0, 0, 2.5);
  hs.chimney = toW(W / 2 - 1.2, D / 2 - 1.5, H + 3.4 - FL);
  // breakables: pots on the floor and shelf, barrel + pots outside by the wall
  queueMicrotask(() => {
    const pp = (lx, lz, ly, big) => { const v = toW(lx, lz, ly); fn.addPot(v.x, v.y, v.z, big); };
    pp(sx + 0.6, sz + 0.2, 0, true); pp(sx + 0.55, sz - 0.5, 0, false); pp(sx + 0.02, sz - 0.3, 0.45, false); pp(sx + 0.02, sz + 0.3, 0.95, false);
    const out = (lx, lz) => { const [wx, wz] = wpt(lx, lz); return [wx, terrainH(wx, wz), wz]; };
    { const [a1, b1, c1] = out(-W / 2 + 0.6, -D / 2 - 0.8); fn.addBarrel(a1, b1, c1); }
    { const [a1, b1, c1] = out(-W / 2 + 1.4, -D / 2 - 0.7); fn.addPot(a1, b1, c1, true); }
    { const [a1, b1, c1] = out(W / 2 + 0.8, 0.5); fn.addPot(a1, b1, c1, false); fn.addBarrel(a1, b1, c1 + 0.9 * Math.cos(rot)); }
  });
  { const i = houses.length; if (i < 8) { const rx = Math.abs(Math.cos(rot)) > 0.5; grassHoles[i].set(x, z, (rx ? W : D) / 2 + 0.3, (rx ? D : W) / 2 + 0.3); } }
  houses.push(hs);
  return g;
}
const houseLight = new THREE.PointLight(0xffc888, 0, 10, 1.4); scene.add(houseLight);
// night lighting: a fixed pool of lights follows the nearest street lamps (fixed count = no shader recompiles)
const lamps = [];
const lampPool = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffc070, 0, 16, 1.5); scene.add(l); return l; });
function updateLamps(dt) {
  const n = dayNight.night;
  const sorted = lamps.slice().sort((a, b) => a.p.distanceToSquared(P.pos) - b.p.distanceToSquared(P.pos));
  lampPool.forEach((l, i) => { const lp = sorted[i]; if (!lp || S.inShrine) { l.intensity = 0; return; } l.position.copy(lp.p); l.intensity = lerp(l.intensity, n * 14 * (1 + Math.sin(S.animT * 7 + i) * 0.04), Math.min(1, dt * 3)); });
  for (const lp of lamps) lp.lan.material.color.setRGB(1, 0.83, 0.54).multiplyScalar(0.55 + n * 0.9);
}
function updateHouses(dt) {
  let near = null, nd = 1e9;
  for (const h of houses) {
    const d = Math.hypot(P.pos.x - h.x, P.pos.z - h.z);
    if (d < nd) { nd = d; near = h; }
    h.inr.visible = d < 45;
    // doors swing smoothly; collider only while (mostly) closed
    if (d < 40) {
      const prev = h.open; h.open = lerp(h.open, h.want, Math.min(1, dt * 5)); if (Math.abs(h.open - h.want) < 0.002) h.open = h.want;
      h.door.rotation.y = -h.open * 1.75;
      if (h.open !== prev || !h.doorCol) { // the leaf is solid at every angle; while swinging it nudges the player aside
        if (h.doorCol) remCol(h.doorCol); h.doorCol = h.mkDoorCol(-h.open * 1.75);
        pushOut(P.pos, RAD, HEIGHT);
      }
    }
  }
  if (near && nd < 14) { houseLight.position.copy(near.lightPos); houseLight.intensity = lerp(houseLight.intensity, 6 + dayNight.night * 10, Math.min(1, dt * 3)); }
  else houseLight.intensity = lerp(houseLight.intensity, 0, Math.min(1, dt * 3));
}
// ---------- breakables: clay pots, barrels (and crates, see props) ----------
Object.assign(fn, { addPot, addBarrel }); // called from earlier modules
const breakables = [], debris = [];
const POT_COLS = [0xc0784a, 0xb5653a, 0xd09a62, 0x9a6a4a];
const potGeos = [
  new THREE.LatheGeometry([[0, 0], [0.16, 0.01], [0.24, 0.12], [0.27, 0.28], [0.22, 0.44], [0.12, 0.52], [0.13, 0.6], [0.15, 0.62]].map(([a, b]) => new THREE.Vector2(a, b)), 16),
  new THREE.LatheGeometry([[0, 0], [0.12, 0.01], [0.2, 0.08], [0.21, 0.22], [0.14, 0.32], [0.09, 0.36], [0.11, 0.4]].map(([a, b]) => new THREE.Vector2(a, b)), 14),
];
const shardGeo = new THREE.TetrahedronGeometry(0.09, 0);
const plankGeo = new THREE.BoxGeometry(0.5, 0.06, 0.14);
function addPot(x, y, z, big = true, col) {
  const g = new THREE.Group(); const c = col ?? POT_COLS[(Math.abs(x * 13 + z * 7) | 0) % POT_COLS.length];
  const m = mesh(potGeos[big ? 0 : 1], toon(c, { rim: 0.3, side: THREE.DoubleSide })); outline(m, 0.008); g.add(m);
  const band = mesh(new THREE.TorusGeometry(big ? 0.25 : 0.19, 0.015, 6, 20), toon(0x7a4a2a), false); band.rotation.x = Math.PI / 2; band.position.y = big ? 0.3 : 0.2; g.add(band);
  g.position.set(x, y, z); g.rotation.y = x * 3.1; scene.add(g);
  const r = big ? 0.28 : 0.22, h = big ? 0.62 : 0.4;
  const b = { kind: 'pot', g, pos: g.position, r, h, hp: 1, col: addCol({ t: 'cyl', x, z, r, y0: y, y1: y + h, climb: false, noCam: true }), color: c };
  breakables.push(b); return b;
}
function addBarrel(x, y, z) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.3, 0], [0.36, 0.25], [0.38, 0.45], [0.36, 0.65], [0.3, 0.9], [0, 0.9]].map(([a, b]) => new THREE.Vector2(a, b));
  const m = mesh(new THREE.LatheGeometry(prof, 18), toon(0x8a5a36, { rim: 0.2 })); outline(m, 0.01); g.add(m);
  for (const yy of [0.12, 0.45, 0.78]) { const hoop = mesh(new THREE.TorusGeometry(yy === 0.45 ? 0.385 : 0.345, 0.02, 6, 24), toon(0x4a4a50), false); hoop.rotation.x = Math.PI / 2; hoop.position.y = yy; g.add(hoop); }
  g.position.set(x, y, z); scene.add(g);
  const b = { kind: 'barrel', g, pos: g.position, r: 0.38, h: 0.9, hp: 2, col: addCol({ t: 'cyl', x, z, r: 0.38, y0: y, y1: y + 0.9, climb: true }), color: 0x8a5a36 };
  breakables.push(b); return b;
}
function breakObj(b, from) {
  if (b.broken) return; b.broken = true; scene.remove(b.g); if (b.col) remCol(b.col);
  const c = b.pos.clone(); c.y += b.h * 0.5;
  const n = b.kind === 'pot' ? 12 : 9; const isPot = b.kind === 'pot';
  const mat = toon(b.color, { rim: 0.2 });
  for (let i = 0; i < n; i++) {
    const m = mesh(isPot ? shardGeo : plankGeo, mat, false); m.position.copy(c).add(new THREE.Vector3(rr(-0.2, 0.2), rr(-0.2, 0.3), rr(-0.2, 0.2)));
    m.rotation.set(rr(0, 6), rr(0, 6), rr(0, 6)); scene.add(m);
    const away = m.position.clone().sub(from || c).setY(0).normalize();
    debris.push({ m, v: new THREE.Vector3(away.x * rr(1.5, 4) + rr(-1, 1), rr(2.5, 5.5), away.z * rr(1.5, 4) + rr(-1, 1)), w: new THREE.Vector3(rr(-9, 9), rr(-9, 9), rr(-9, 9)), t: rr(2.5, 3.5) });
  }
  emit(c, 10, isPot ? 0xd8b48a : 0xb08a5a, 3, 0.5, 0.35, 3);
  audio.sfx(isPot ? 'shatter' : 'splinter');
  // something inside?
  const roll = Math.random();
  if (roll < 0.3) fn.addItem('apple', 1); else if (roll < 0.5) { P.arrows += 3; toast('获得 箭 ×3'); audio.sfx('pickup'); } else if (roll < 0.6) fn.addItem('gold', 1);
  if (b.onBreak) b.onBreak();
  b.respawn = 240; // regrows after a while so the world never runs dry
}
function hitBreakables(center, radius, fwd, dmg, from) {
  let hit = false;
  for (const b of breakables) {
    if (b.broken) continue;
    const dx = b.pos.x - center.x, dz = b.pos.z - center.z, d = Math.hypot(dx, dz);
    if (d > radius + b.r || Math.abs(b.pos.y + b.h / 2 - center.y) > 1.6) continue;
    if (fwd && d > 0.4 && (dx * fwd.x + dz * fwd.z) / d < -0.1) continue;
    b.hp -= dmg; hit = true;
    if (b.hp <= 0) breakObj(b, from || center); else { b.g.rotation.z = 0.15; audio.sfx('thunk'); emit(b.pos.clone().setY(b.pos.y + b.h * 0.6), 5, 0xb08a5a, 2, 0.3, 0.25); }
  }
  return hit;
}
function updateBreakables(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t -= dt; d.v.y -= 18 * dt; d.m.position.addScaledVector(d.v, dt);
    d.m.rotation.x += d.w.x * dt; d.m.rotation.y += d.w.y * dt; d.m.rotation.z += d.w.z * dt;
    const gh = groundAt(d.m.position.x, d.m.position.z, d.m.position.y + 0.3).h + 0.04;
    if (d.m.position.y < gh) { d.m.position.y = gh; d.v.y *= -0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.w.multiplyScalar(0.5); }
    if (d.t < 0.6) d.m.scale.setScalar(Math.max(0.01, d.t / 0.6));
    if (d.t <= 0) { scene.remove(d.m); debris.splice(i, 1); }
  }
  for (const b of breakables) {
    if (!b.broken) { b.g.visible = Math.abs(b.pos.x - P.pos.x) + Math.abs(b.pos.z - P.pos.z) < 80; if (b.g.rotation.z) b.g.rotation.z *= Math.max(0, 1 - dt * 10); continue; }
    b.respawn -= dt;
    if (b.respawn <= 0 && b.pos.distanceTo(P.pos) > 30) { b.broken = false; b.hp = b.kind === 'pot' ? 1 : 2; scene.add(b.g); if (b.col) { b.col.dead = false; addCol(b.col); } }
  }
  // rolling into pots breaks them
  if (P.state === 'roll') hitBreakables(P.pos.clone().setY(P.pos.y + 0.4), 0.6, null, 1, P.pos);
}
function breakCrate(c) {
  c.broken = true; scene.remove(c.mesh); remCol(c.col); if (S.phys.world) S.phys.world.removeRigidBody(c.body);
  breakObj({ kind: 'crate', g: new THREE.Group(), pos: c.mesh.position.clone().setY(c.mesh.position.y - 0.5), r: 0.6, h: 1, color: 0xa07a4a }, P.pos);
  S.crates.splice(S.crates.indexOf(c), 1);
}
function nearTrees(x, z, r) { const out = []; for (const c of nearCols(x, z, r)) if (c.tree && Math.hypot(c.x - x, c.z - z) < r + c.r) out.push(c.tree); return out; }
// ---------- ambient life: butterflies, birds, chimney smoke ----------
Object.assign(fn, { sitOn, sleepInBed }); // called from earlier modules
const life = (() => {
  const wingG = new THREE.PlaneGeometry(0.16, 0.12).translate(0.08, 0, 0);
  const cols = [0xffd36b, 0xff9a7a, 0x9ad8ff, 0xffffff, 0xd8a0ff];
  const bf = [];
  for (let i = 0; i < 14; i++) {
    const g = new THREE.Group(); const mat = new THREE.MeshBasicMaterial({ color: cols[i % cols.length], side: THREE.DoubleSide });
    const L = new THREE.Mesh(wingG, mat), R = new THREE.Mesh(wingG, mat); R.scale.x = -1; g.add(L, R); scene.add(g); g.visible = false;
    bf.push({ g, L, R, p: new THREE.Vector3(), v: new THREE.Vector3(), ph: Math.random() * 6, home: new THREE.Vector3(), t: 0 });
  }
  const birdG = new THREE.BufferGeometry(); birdG.setAttribute('position', new THREE.Float32BufferAttribute([-0.6, 0, 0.1, 0, 0, -0.15, 0, 0, 0.15, 0.6, 0, 0.1, 0, 0, -0.15, 0, 0, 0.15], 3)); birdG.computeVertexNormals();
  const birds = [];
  const flocks = [[-60, 140, 38], [40, -60, 55], [-180, 60, 70]];
  flocks.forEach(([cx, cz, h], fi) => { for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(birdG.clone(), new THREE.MeshBasicMaterial({ color: 0x2a2a30, side: THREE.DoubleSide })); scene.add(m); birds.push({ m, cx, cz, h: h + terrainH(cx, cz), r: 22 + i * 2.5, a: i * 0.35 + fi, sp: 0.22 + i * 0.01, ph: i }); } });
  return {
    update(dt, tt) {
      const day = dayNight.night < 0.5 && !S.inShrine;
      // butterflies stay near the player in grassy places by day
      for (const b of bf) {
        b.t -= dt;
        if (!day) { b.g.visible = false; continue; }
        if (!b.g.visible || b.p.distanceTo(P.pos) > 35) { const a = Math.random() * 6.28, r = 8 + Math.random() * 18; const x = P.pos.x + Math.cos(a) * r, z = P.pos.z + Math.sin(a) * r; const h = terrainH(x, z); if (h < 1.5) continue; b.home.set(x, h, z); b.p.set(x, h + 0.6 + Math.random(), z); b.g.visible = true; }
        if (b.t <= 0) { b.t = 0.6 + Math.random() * 1.2; b.v.set((Math.random() - 0.5) * 2.4, (Math.random() - 0.3) * 1.2, (Math.random() - 0.5) * 2.4); }
        const toHome = b.home.clone().sub(b.p); toHome.y = 0; b.v.addScaledVector(toHome, dt * 0.25);
        const dp = b.p.clone().sub(P.pos); if (dp.length() < 2.2) b.v.addScaledVector(dp.normalize(), dt * 12); // shy
        b.p.addScaledVector(b.v, dt); const gh = terrainH(b.p.x, b.p.z); b.p.y = clamp(b.p.y, gh + 0.25, gh + 2.5);
        b.g.position.copy(b.p); b.g.rotation.y = Math.atan2(b.v.x, b.v.z) + Math.PI / 2;
        const f = Math.sin(tt * 22 + b.ph) * 1.1; b.L.rotation.y = f; b.R.rotation.y = -f;
      }
      for (const b of birds) {
        b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.r, z = b.cz + Math.sin(b.a) * b.r, y = b.h + Math.sin(b.a * 3 + b.ph) * 2;
        b.m.position.set(x, y, z); b.m.rotation.set(0, -b.a, Math.sin(b.a) * 0.2);
        const f = Math.sin(tt * 9 + b.ph) * 0.35; const pa = b.m.geometry.attributes.position; pa.setY(0, f); pa.setY(3, f); pa.needsUpdate = true;
        b.m.visible = !S.inShrine;
      }
      // chimney smoke from nearby houses
      if (!S.inShrine) for (const h of houses) if (h.chimney && Math.random() < dt * 4 && h.chimney.distanceTo(P.pos) < 90) emit(h.chimney.clone(), 1, 0xd8d4cc, 0.6, 3.2, 0.9, -1.2, 0.3);
    },
  };
})();
// planar water reflection (high quality only): mirror the camera across the sea plane and render at low res
const mirrorCam = new THREE.PerspectiveCamera(); const reflPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); let reflTick = 0;
function updateReflection() {
  const on = S.quality !== 'low' && !S.inShrine && camera.position.y - SEA < 120;
  waterU.reflOn.value = on ? 0.9 : 0; if (!on || (reflTick++ & 1)) return;
  mirrorCam.copy(camera); mirrorCam.position.y = 2 * SEA - camera.position.y;
  const tgt = camera.position.clone().add(camFwd); tgt.y = 2 * SEA - tgt.y; mirrorCam.up.set(0, 1, 0); mirrorCam.lookAt(tgt); mirrorCam.updateMatrixWorld(); mirrorCam.updateProjectionMatrix();
  waterU.reflMat.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
  reflPlane.constant = -SEA;
  const wv = water.visible, gv = grass.visible; water.visible = false; grass.visible = false;
  const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  renderer.clippingPlanes = [reflPlane]; renderer.setRenderTarget(reflRT); renderer.render(scene, mirrorCam); renderer.setRenderTarget(null); renderer.clippingPlanes = [];
  renderer.shadowMap.autoUpdate = sh; water.visible = wv; grass.visible = gv;
}
// sit / sleep
function sitOn(p, yaw) { P.sit = { pos: p.clone(), yaw }; P.pos.copy(p); P.yaw = yaw; P.vel.set(0, 0, 0); toast('移动即可起身'); }
function sleepInBed(p, rot) {
  if (!dayNight) return;
  fadeTo(() => { P.pos.copy(p); dayNight.t = 0.27; P.hp = P.maxHp; P.st = P.maxSt; toast('睡了个好觉，生命和体力都恢复了'); });
}

// ---------- points of interest ----------
const interactables = []; // {pos:Vector3, r, label, act, cond?}
S.interactables = interactables; // read by earlier modules
const markers = []; // map/compass markers {x,z,label,type}
const campfires = [];
const campRock = rockGeo(9);
function campfire(x, z, name) {
  const y = groundAt(x, z, 999).h; const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  for (let i = 0; i < 8; i++) { const s = mesh(campRock, toon(0x9a958c, { vertexColors: true })); s.scale.setScalar(0.24); s.position.set(Math.cos(i * 0.785) * 0.8, 0.05, Math.sin(i * 0.785) * 0.8); s.rotation.y = i; outline(s, 0.01); g.add(s); }
  for (let i = 0; i < 3; i++) { const l = mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.1, 5), WOOD); l.rotation.set(Math.PI / 2, i * 1.05, 0.25); l.position.y = 0.2; g.add(l); }
  const fl = new THREE.Group(); fl.position.y = 0.25; g.add(fl); [[0.32, 0xff7a2a, 0], [0.22, 0xffb040, 0.25], [0.12, 0xfff0a0, 0.42]].forEach(([r, c, y]) => { const f = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10).scale(1, 2, 1).translate(0, r * 1.6, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9 })); f.position.y = y; fl.add(f); });
  const pl = new THREE.PointLight(0xff9a40, 8, 14, 1.6); pl.position.y = 1.2; g.add(pl);
  const cf = { x, z, y, name, fl, pl };
  queueMicrotask(() => { for (const [ox, oz, big] of [[2.4, 1.1, true], [2.8, 0.4, false], [-2.3, 1.6, true]]) addPot(x + ox, terrainH(x + ox, z + oz), z + oz, big); addBarrel(x - 2.6, terrainH(x - 2.6, z + 0.6), z + 0.6); });
  campfires.push(cf);
  interactables.push({ pos: new THREE.Vector3(x, y, z), r: 2.6, label: '烹饪 / 休息', act: () => fn.openCook(cf) });
  markers.push({ x, z, label: name, type: 'fire' });
  return cf;
}
// village 晨钟村
const VIL = FLATS[0];
{
  house(-80, 125, 0, 7, 6, ROOF); house(-40, 122, 0, 6, 6, ROOF2, { shutter: 0x8a4a3a }); house(-85, 160, Math.PI, 6, 7, ROOF2, { wall: 0xe9dcc0 }); house(-35, 165, Math.PI, 8, 6, ROOF, { shutter: 0x3f5a8a });
  for (const [fx, fz, fr, fl] of [[-92, 140, Math.PI / 2, 14], [-28, 140, Math.PI / 2, 14], [-68, 112, 0, 10], [-52, 112, 0, 10]]) { const f = buildFence(fl); f.position.set(fx, terrainH(fx, fz) - 0.05, fz); f.rotation.y = fr; scene.add(f); const along = Math.abs(Math.sin(fr)) > 0.5; const fy = terrainH(fx, fz) - 0.3; addCol(along ? { t: 'box', x0: fx - 0.12, x1: fx + 0.12, z0: fz - fl / 2, z1: fz + fl / 2, y0: fy, y1: fy + 1.35, climb: false } : { t: 'box', x0: fx - fl / 2, x1: fx + fl / 2, z0: fz - 0.12, z1: fz + 0.12, y0: fy, y1: fy + 1.35, climb: false }); }
  for (const [lx, lz] of [[-66, 132], [-48, 132], [-66, 150], [-50, 154], [-60, 118]]) { const l = buildLamp(); l.position.set(lx, terrainH(lx, lz) - 0.05, lz); scene.add(l); lamps.push({ p: new THREE.Vector3(lx + 0.45, terrainH(lx, lz) + 2.1, lz), lan: l.userData.lantern }); addCol({ t: 'cyl', x: lx, z: lz, r: 0.12, y0: 0, y1: 99, climb: false, noStand: true }); }
  // clock tower
  const ty = VIL.h - 0.3, g = new THREE.Group(); scene.add(g);
  sbox(g, -60, ty, 150, 6, 16, 6, STONE);
  sbox(g, -60, ty + 16, 150, 7, 1, 7, STONE2);
  outline(g.children[g.children.length - 1], 0.02); outline(g.children[g.children.length - 2], 0.02);
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) { const q = mesh(new THREE.BoxGeometry(0.8, 16, 0.8), STONE2); q.position.set(-60 + dx, ty + 8, 150 + dz); outline(q, 0.015); g.add(q); }
  for (let k = 1; k < 4; k++) { const band = mesh(new THREE.BoxGeometry(6.3, 0.3, 6.3), STONE2); band.position.set(-60, ty + k * 4, 150); g.add(band); }
  for (const z2 of [146.96, 153.04]) for (const yy of [5, 9]) { const wv = mesh(new THREE.BoxGeometry(0.8, 1.4, 0.1), toon(0x34506a)); wv.position.set(-60, ty + yy, z2); g.add(wv); }
  { const door = mesh(new THREE.BoxGeometry(1.6, 2.6, 0.12), toon(0x6b4228)); door.position.set(-60, ty + 1.3, 153.05); outline(door, 0.01); g.add(door); }
  const bell = mesh(new THREE.CylinderGeometry(0.6, 1.4, 2, 12, 1, true), toon(0xd9a441, { side: THREE.DoubleSide })); bell.position.set(-60, ty + 18.5, 150); g.add(bell);
  for (const [dx, dz] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) sbox(g, -60 + dx, ty + 17, 150 + dz, 0.6, 4, 0.6, WOOD);
  const r = mesh(new THREE.ConeGeometry(5.6, 4, 4), ROOF); r.rotation.y = Math.PI / 4; r.position.set(-60, ty + 23, 150); g.add(r);
  const face = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24), toon(0xfdf3d8)); face.position.set(-60, ty + 12, 153.02); g.add(face);
  const hand = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.2, 0.05), toon(0x222222)); hand.position.set(-60, ty + 12.4, 153.06); g.add(hand);
  // fences, well
  { const wl = new THREE.Group(); wl.position.set(-55, ty, 132); g.add(wl); addCol({ t: 'cyl', x: -55, z: 132, r: 1.4, y0: ty, y1: ty + 1.1 });
    const ring = mesh(new THREE.LatheGeometry([[1.1, 0], [1.4, 0], [1.4, 1.0], [1.3, 1.1], [1.1, 1.1]].map(([a, b]) => new THREE.Vector2(a, b)), 24), toon(0xb3aa9c)); outline(ring, 0.015); wl.add(ring);
    const wat = mesh(new THREE.CircleGeometry(1.1, 20).rotateX(-Math.PI / 2), toon(0x2f6f8b), false); wat.position.y = 0.6; wl.add(wat);
    for (const sx of [-1, 1]) { const po = mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8), WOOD); po.position.set(sx * 1.25, 1.2, 0); outline(po, 0.01); wl.add(po); }
    const rf = mesh(new THREE.ConeGeometry(1.9, 1, 4), ROOF); rf.position.y = 2.7; rf.rotation.y = Math.PI / 4; outline(rf, 0.015); wl.add(rf);
    const bucket = mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.3, 12), WOOD); bucket.position.set(0, 1.5, 0); wl.add(bucket); }
  markers.push({ x: -60, z: 140, label: '晨钟村', type: 'town' });
}
campfire(-52, 140, '晨钟村篝火');
campfire(-250, 60, '苔语林营地');
campfire(118, 82, '镜湖小屋');
campfire(250, 210, '赤砂原绿洲');
campfire(20, -200, '霜脊山脚');

// central plaza: broken axle
const AXLE = { x: 0, z: 0, y: FLATS[1].h };
const pillarGlow = [];
{
  const g = new THREE.Group(); scene.add(g); const y = AXLE.y - 0.5;
  scyl(g, 0, y, 0, 26, 0.8, STONE, true, 32);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, h = 4 + (i % 3) * 3; const p = scyl(g, Math.cos(a) * 22, y, Math.sin(a) * 22, 1.1, h, STONE2, true, 8); p.rotation.z = (i % 4 === 0 ? 0.2 : 0); }
  // broken axle stump
  const st = scyl(g, 0, y + 0.8, 0, 5, 9, toon(0x6d7f8f), false, 6); addCol({ t: 'cyl', x: 0, z: 0, r: 5, y0: y, y1: y + 9.8 });
  st.rotation.y = 0.3;
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.4; const gm = new THREE.Mesh(new THREE.OctahedronGeometry(1.2), new THREE.MeshBasicMaterial({ color: 0x555a66 })); gm.name = 'pg'; gm.position.set(Math.cos(a) * 14, y + 3, Math.sin(a) * 14); g.add(gm); pillarGlow.push(gm); }
  markers.push({ x: 0, z: 0, label: '天轴遗址', type: 'axle' });
}

// ---------- wind pillars (updrafts) ----------
const updrafts = []; // {x,z,r,y0,top,active,mesh}
const windMat = new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, col: { value: new THREE.Color(0xbaffd8) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  vertexShader: `varying vec2 vu; void main(){ vu=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform float time; uniform vec3 col; varying vec2 vu; void main(){ float s=sin(vu.x*40.+vu.y*30.-time*14.)*.5+.5; float a=smoothstep(.55,1.,s)*.35*(1.-vu.y)*smoothstep(0.,.05,vu.y); gl_FragColor=vec4(col,a);
  #include <colorspace_fragment>
  }`
});
function updraft(x, z, r, top, active = true, baseY) {
  const y0 = baseY ?? groundAt(x, z, 999).h;
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.15, top - y0, 20, 1, true), windMat); m.position.set(x, y0 + (top - y0) / 2, z); m.visible = active; scene.add(m);
  const u = { x, z, r, y0, top, active, mesh: m }; updrafts.push(u); return u;
}
function windTower(x, z, top, name) {
  const y = groundAt(x, z, 999).h, g = new THREE.Group(); scene.add(g);
  scyl(g, x, y - 0.5, z, 6, 0.9, STONE, true, 16);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; scyl(g, x + Math.cos(a) * 5.4, y, z + Math.sin(a) * 5.4, 0.5, 7, STONE2, true, 6); }
  const ring = mesh(new THREE.TorusGeometry(5.6, 0.35, 6, 24), toon(0x7fd9b0, { emissive: 0x2a6a50 })); ring.rotation.x = Math.PI / 2; ring.position.set(x, y + 7.2, z); g.add(ring);
  markers.push({ x, z, label: name, type: 'tower' });
  return updraft(x, z, 3.6, top, true, y + 0.4);
}
windTower(-175, 70, 205, '林间风塔');
windTower(205, -120, 215, '东原风塔');
const AXLE_DRAFT = updraft(0, 18, 4.5, 292, false, AXLE.y);

// ---------- sky islands ----------
const islands = [];
const chests = [];
function island(x, y, z, r, opts = {}) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const top = mesh(new THREE.CylinderGeometry(r, r * 0.96, 2.4, 28), toon(opts.grass ?? 0x86c25a)); top.position.y = -1.2; g.add(top);
  const ug = new THREE.ConeGeometry(r * 0.97, r * 1.25, 18, 5); ug.rotateX(Math.PI);
  const pp = ug.attributes.position; for (let i = 0; i < pp.count; i++) { const vx = pp.getX(i), vy = pp.getY(i), vz = pp.getZ(i); const n = 1 + vnoise(vx * 0.3 + x, vz * 0.3 + vy * 0.2) * 0.22; pp.setXYZ(i, vx * n, vy, vz * n); }
  ug.computeVertexNormals();
  const under = mesh(ug, toon(0x8b7a66)); under.position.y = -2.4 - r * 0.625; g.add(under);
  const dirt = mesh(new THREE.CylinderGeometry(r * 0.985, r * 0.97, 1.2, 28), toon(0x9c7b52)); dirt.position.y = -2.6; g.add(dirt);
  addCol({ t: 'cyl', x, z, r: r * 0.98, y0: y - 4, y1: y });
  // decorations
  for (let i = 0; i < r / 3; i++) {
    const a = rand() * 6.28, d = rr(0.2, 0.8) * r, px = Math.cos(a) * d, pz = Math.sin(a) * d;
    if (rand() < 0.6) { const t = mesh(new THREE.IcosahedronGeometry(1.6, 1), toon(0x5d9e3d)); t.position.set(px, 3.4, pz); g.add(t); const tr = mesh(new THREE.CylinderGeometry(0.25, 0.35, 3, 6), WOOD); tr.position.set(px, 1.5, pz); g.add(tr); addCol({ t: 'cyl', x: x + px, z: z + pz, r: 0.4, y0: y, y1: y + 3, climb: false, noStand: true }); }
    else { const p = mesh(new THREE.BoxGeometry(1.2, rr(2, 5), 1.2), STONE); p.position.set(px, p.geometry.parameters.height / 2, pz); p.rotation.y = rand(); g.add(p); boxCol(x + px, y, z + pz, 1.2, p.geometry.parameters.height, 1.2); }
  }
  const isl = { x, y, z, r, g }; islands.push(isl);
  if (opts.chest) chest(x + (opts.cx ?? 0), y, z + (opts.cz ?? 0), opts.chest);
  return isl;
}
function chest(x, y, z, loot) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
  const b = outline(mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), toon(0x7a4a2a)), 1.05); b.position.y = 0.4; g.add(b);
  const lid = new THREE.Group(); lid.position.set(0, 0.8, -0.45); g.add(lid);
  const l = outline(mesh(new THREE.BoxGeometry(1.45, 0.35, 0.95), toon(0xc9963b)), 1.05); l.position.set(0, 0.17, 0.45); lid.add(l);
  boxCol(x, y, z, 1.4, 0.8, 0.9);
  const c = { x, y, z, loot, lid, open: false, id: chests.length };
  chests.push(c);
  interactables.push({ pos: new THREE.Vector3(x, y, z), r: 2.2, label: '打开宝箱', cond: () => !c.open, act: () => fn.openChest(c) });
  return c;
}
island(-205, 150, 30, 22, { chest: { arrows: 10, cryst: 3 }, cx: 4 });
island(-255, 138, 105, 16, { chest: { weapon: 'frost' }, cx: -3 });
island(-150, 168, 150, 15, { chest: { seed: 1 } });
island(-90, 158, 60, 12, { chest: { food: 'goldsoup', cryst: 5 } });
island(230, 160, -185, 24, { chest: { arrows: 15 }, cz: 5 });
island(295, 175, -95, 15, { chest: { seed: 1 } });
island(150, 185, -255, 18, { chest: { cryst: 8, arrows: 5 } });
island(90, 172, -150, 11, {});
const CROWN = island(0, 252, -64, 42, { grass: 0x9bd36a });
{
  // crown ruins: ring of pillars & altar
  const g = CROWN.g;
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const p = mesh(new THREE.CylinderGeometry(1, 1.2, 9, 8), STONE); p.position.set(Math.cos(a) * 34, 4.5, Math.sin(a) * 34); g.add(p); addCol({ t: 'cyl', x: CROWN.x + Math.cos(a) * 34, z: CROWN.z + Math.sin(a) * 34, r: 1.1, y0: CROWN.y, y1: CROWN.y + 9 }); }
  markers.push({ x: 0, z: -64, label: '天轴之冠', type: 'crown' });
}

// ---------- shrines (回响试炼) ----------
const SHRINES = [
  { id: 0, name: '光索之试', ability: 0, x: -130, z: 215, ox: 2000 },
  { id: 1, name: '构筑之试', ability: 1, x: -285, z: -40, ox: 2300 },
  { id: 2, name: '风铃之试', ability: 2, x: 70, z: -275, ox: 2600 },
  { id: 3, name: '战之试', ability: -1, x: 285, z: 295, ox: 2900 },
  { id: 4, name: '折光小试', mini: 'prism', ability: -2, x: 60, z: 110, ox: 3300 },
  { id: 5, name: '浮台小试', mini: 'mover', ability: -2, x: -200, z: -150, ox: 3600 },
  { id: 6, name: '疾风小试', mini: 'race', ability: -2, x: 175, z: -20, ox: 3900 },
  { id: 7, name: '鹰眼小试', mini: 'target', ability: -2, x: -70, z: -110, ox: 4200 },
  { id: 8, name: '乘风小试', mini: 'fan', ability: -2, x: 300, z: 40, ox: 4500 },
];
const MAIN_SHRINES = SHRINES.filter((s) => !s.mini);
const mainDone = () => MAIN_SHRINES.filter((s) => Q.shrines[s.id]).length;
const SHRINE_MAT0 = toon(0x3c4654), SHRINE_TRIM0 = new THREE.MeshBasicMaterial({ color: 0x6fe3ff }), shrineMat = SHRINE_MAT0, shrineTrim = new THREE.MeshBasicMaterial({ color: 0x6fe3ff }), miniTrim = new THREE.MeshBasicMaterial({ color: 0x9fffd0 }), miniMat = toon(0x4a5a52);
for (const s of SHRINES) {
  const y = groundAt(s.x, s.z, 999).h; s.y = y; const g = new THREE.Group(); g.position.set(s.x, y, s.z); scene.add(g);
  const shrineMat = s.mini ? miniMat : SHRINE_MAT0, shrineTrim = s.mini ? miniTrim : SHRINE_TRIM0;
  const base = mesh(new THREE.CylinderGeometry(5.5, 6.2, 0.8, 6), STONE2); base.position.y = 0.2; g.add(base); addCol({ t: 'cyl', x: s.x, z: s.z, r: 5.6, y0: y - 1, y1: y + 0.6 });
  for (const sx of [-1, 1]) { const p = mesh(new THREE.BoxGeometry(1.1, 7, 1.1), shrineMat); p.position.set(sx * 2.4, 4, 0); g.add(p); boxCol(s.x + sx * 2.4, y, s.z, 1.1, 7.5, 1.1); const tl = new THREE.Mesh(new THREE.BoxGeometry(0.15, 6, 0.15), shrineTrim); tl.position.set(sx * 2.4, 4, 0.58); g.add(tl); }
  const arch = mesh(new THREE.BoxGeometry(6.2, 1, 1.4), shrineMat); arch.position.y = 8; g.add(arch);
  const gem = new THREE.Mesh(new THREE.OctahedronGeometry(1.1), shrineTrim.clone()); gem.name = 'gem'; gem.position.y = 10.2; g.add(gem); s.gem = gem;
  const portal = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 6.4), new THREE.MeshBasicMaterial({ color: 0x6fe3ff, transparent: true, opacity: 0.35, side: THREE.DoubleSide })); portal.position.y = 3.8; g.add(portal); s.portal = portal;
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 400, 8, 1, true), new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.35, depthWrite: false })); beam.position.y = 200; beam.visible = false; g.add(beam); s.beam = beam;
  interactables.push({ pos: new THREE.Vector3(s.x, y, s.z), r: 3.4, label: (s.mini ? '进入回响小试 · ' : '进入回响试炼 · ') + s.name, act: () => fn.enterShrine(s) });
  markers.push({ x: s.x, z: s.z, label: s.name, type: 'shrine', s });
}

// ---------- pickups ----------
const ITEMS = {
  apple: { name: '红果', desc: '甜脆的野果。恢复半颗心。', heal: 2, food: true },
  mush: { name: '林菌', desc: '苔语林常见的菌子。恢复半颗心。', heal: 2, food: true },
  gold: { name: '金叶草', desc: '据说能让人精神百倍。', heal: 1, stam: 30, food: true },
  pepper: { name: '赤焰椒', desc: '辛辣的果实，吃了浑身是劲。', heal: 1, atk: 1, food: true },
  lotus: { name: '霜莲', desc: '高山上的清冷花朵。恢复一颗心。', heal: 4, food: true },
  cryst: { name: '雾晶', desc: '雾傀消散后残留的晶体，可以用来交易。' },
  horn: { name: '雾傀角', desc: '坚硬的角，商人愿意收购。' },
};
const pickupDefs = {
  apple: { geo: new THREE.SphereGeometry(0.22, 10, 8), mat: toon(0xd9352b), where: (b) => b === 'meadow' || b === 'forest', n: 120 },
  mush: { geo: new THREE.LatheGeometry([new THREE.Vector2(0.06, 0), new THREE.Vector2(0.07, 0.22), new THREE.Vector2(0.28, 0.24), new THREE.Vector2(0.22, 0.36), new THREE.Vector2(0.01, 0.42)], 10), mat: toon(0xe0753d), where: (b) => b === 'forest', n: 110 },
  gold: { geo: new THREE.ConeGeometry(0.18, 0.55, 5).translate(0, 0.27, 0), mat: toon(0xf2c94c, { emissive: 0x6a5010 }), where: (b) => b === 'meadow' || b === 'alpine', n: 70 },
  pepper: { geo: new THREE.CapsuleGeometry(0.1, 0.3, 3, 6).rotateZ(1.2).translate(0, 0.12, 0), mat: toon(0xff3b1f), where: (b) => b === 'desert', n: 60 },
  lotus: { geo: new THREE.ConeGeometry(0.3, 0.3, 6, 1, true).rotateX(Math.PI).translate(0, 0.25, 0), mat: toon(0xf6d6ee, { side: THREE.DoubleSide, emissive: 0x403040 }), where: (b) => b === 'snow' || b === 'alpine', n: 50 },
};
const pickups = []; // {type, x,y,z, im, idx, taken, t}
for (const [type, d] of Object.entries(pickupDefs)) {
  const list = [];
  for (let n = 0; n < 6000 && list.length < d.n; n++) {
    let x = rr(-440, 440), z = rr(-440, 440);
    if (type === 'apple' && trees.length && rand() < 0.8) { const t = trees[(rand() * trees.length) | 0]; if (t.type !== 'round') continue; x = t.x + rr(-2.5, 2.5); z = t.z + rr(-2.5, 2.5); }
    const h = terrainH(x, z); if (h < 2 || !d.where(biome(x, z, h))) continue;
    list.push({ x, y: h, z });
  }
  const im = new THREE.InstancedMesh(d.geo, d.mat, list.length); im.castShadow = true; scene.add(im);
  const m4 = new THREE.Matrix4();
  list.forEach((p, i) => { m4.makeRotationY(rand() * 6); m4.setPosition(p.x, p.y + 0.05, p.z); im.setMatrixAt(i, m4); pickups.push({ type, ...p, im, idx: i, taken: false, t: 0 }); });
}
function setPickupVisible(p, v) { const m4 = new THREE.Matrix4(); if (v) { m4.makeRotationY(p.idx); m4.setPosition(p.x, p.y + 0.05, p.z); } else m4.makeScale(0, 0, 0); p.im.setMatrixAt(p.idx, m4); p.im.instanceMatrix.needsUpdate = true; }

// ---------- shrine interiors ----------
const SFLOOR = toon(0x2f3742), SWALL = toon(0x46505e), SLINE = new THREE.MeshBasicMaterial({ color: 0x6fe3ff });
function sPlat(s, x, y, z, w, h, d, opt = {}) {
  const m = sbox(s.int, s.ox + x, y, z, w, h, d, opt.mat || SFLOOR, true, { climb: false, ...opt });
  const t = new THREE.Mesh(new THREE.BoxGeometry(w + 0.04, 0.08, 0.12), SLINE); t.position.set(s.ox + x, y + h, z + d / 2); s.int.add(t);
  const t2 = t.clone(); t2.position.z = z - d / 2; s.int.add(t2);
  return m;
}
function buildShrine(s) {
  s.int = new THREE.Group(); s.int.visible = false; scene.add(s.int);
  const O = s.ox;
  const orb = (x, y, z) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.9, 2), new THREE.MeshBasicMaterial({ color: 0xffe08a })); m.name = 'orb'; m.position.set(O + x, y + 1.6, z); s.int.add(m);
    const ped = mesh(new THREE.CylinderGeometry(0.8, 1, 0.8, 6), SWALL); ped.position.set(O + x, y + 0.4, z); s.int.add(ped);
    s.orb = m; s.orbPos = new THREE.Vector3(O + x, y, z);
    interactables.push({ pos: s.orbPos, r: 2.6, label: '触碰回响之核', cond: () => S.inShrine === s && m.visible, act: () => fn.completeShrine(s) });
  };
  s.start = new THREE.Vector3(O, 0, 4);
  if (s.id === 0) { // 光索
    sPlat(s, 0, -2, 0, 14, 2, 14);
    sPlat(s, 0, -2, -26, 10, 6, 10);
    sPlat(s, 0, -2, -44, 6, 6, 6);
    sPlat(s, 0, -2, -62, 12, 14, 12);
    orb(0, 12, -64);
    for (let i = 0; i < 6; i++) { const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), SLINE); c.position.set(O + (i % 2 ? 9 : -9), 4 + i * 2, -10 - i * 9); s.int.add(c); }
  } else if (s.id === 1) { // 构筑
    sPlat(s, 0, -2, -6, 20, 2, 24);
    sPlat(s, -10.5, -2, -6, 1, 16, 24); sPlat(s, 10.5, -2, -6, 1, 16, 24);
    sPlat(s, -6.5, 0, -18, 7, 9, 1.4); sPlat(s, 6.5, 0, -18, 7, 9, 1.4);
    s.gate = sbox(s.int, O, 0, -18, 6, 9, 1.2, new THREE.MeshBasicMaterial({ color: 0x3a8fb0, transparent: true, opacity: 0.7 }), true, { climb: false });
    // plate
    s.plate = { x: O + 7, z: -9, w: 2.6 };
    const pl = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 2.6), new THREE.MeshBasicMaterial({ color: 0xffb347 })); pl.name = 'plate'; pl.position.set(O + 7, 0.08, -9); s.int.add(pl); s.plateMesh = pl;
    sPlat(s, 0, -2, -34, 20, 2, 30);
    sPlat(s, 0, 0, -42, 20, 3.6, 12);
    sPlat(s, -10.5, -2, -34, 1, 16, 30); sPlat(s, 10.5, -2, -34, 1, 16, 30);
    orb(0, 3.6, -45);
  } else if (s.id === 2) { // 风铃
    sPlat(s, 0, -2, -6, 16, 2, 22);
    sPlat(s, 0, 0, -18, 16, 13, 2);
    sPlat(s, 0, -2, -32, 16, 2, 22);
    sPlat(s, 0, 0, -40, 16, 16, 8);
    sPlat(s, -8.5, -2, -20, 1, 30, 50); sPlat(s, 8.5, -2, -20, 1, 30, 50);
    orb(0, 16, -41);
  } else if (s.mini) {
    buildMini(s, orb);
  } else { // 战
    sPlat(s, 0, -2, -10, 34, 2, 34);
    for (const [x, z, w, d] of [[-17.5, -10, 1, 34], [17.5, -10, 1, 34], [0, -27.5, 34, 1], [0, 7.5, 34, 1]]) sPlat(s, x, -2, z, w, 10, d);
    for (const [x, z] of [[-8, -4], [8, -4], [-8, -18], [8, -18]]) sPlat(s, x, 0, z, 2, 4, 2);
    orb(0, 0, -22); s.orb.visible = false;
  }
}
const PRISM_DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
function buildMini(s, orb) {
  const O = s.ox;
  const gate = (x, z, w = 6) => { s.gate = sbox(s.int, O + x, 0, z, w, 7, 1.2, new THREE.MeshBasicMaterial({ color: 0x3a8fb0, transparent: true, opacity: 0.7 }), true, { climb: false }); };
  const walls = (z0, z1, half = 12, h = 12) => { sPlat(s, -half - 0.5, -2, (z0 + z1) / 2, 1, h, Math.abs(z1 - z0)); sPlat(s, half + 0.5, -2, (z0 + z1) / 2, 1, h, Math.abs(z1 - z0)); };
  if (s.mini === 'prism') {
    // 5x5 grid, cell 6 units. grid (gx,gz) -> x = O-12+gx*6, z = -4-gz*6
    s.cell = (gx, gz) => [O - 12 + gx * 6, -4 - gz * 6];
    sPlat(s, 0, -2, -12, 34, 2, 44); walls(10, -34, 17);
    sPlat(s, 0, -2, -40, 12, 2, 12); orb(0, 0, -42);
    gate(0, -34.5, 8); sPlat(s, -10.5, 0, -34.5, 13, 9, 1.2); sPlat(s, 10.5, 0, -34.5, 13, 9, 1.2);
    s.emitter = { gx: -1, gz: 1, dir: 0 }; s.receiver = { gx: 4, gz: 5 };
    const [ex, ez] = s.cell(-1, 1); const em = mesh(new THREE.CylinderGeometry(0.7, 0.9, 2, 8), SWALL); em.position.set(ex + 1.5, 1, ez); s.int.add(em);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff2a0 })); lens.name = 'lens'; lens.position.set(ex + 2.1, 1.3, ez); s.int.add(lens);
    const [rx, rz] = s.cell(4, 5); const rc = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.2, 8, 20), new THREE.MeshBasicMaterial({ color: 0x556070 })); rc.name = 'recv'; rc.position.set(rx, 1.3, rz + 1.6); s.int.add(rc); s.recvMesh = rc;
    s.prisms = [[2, 1, 2], [2, 4, 3], [4, 4, 2], [0, 3, 0]].map(([gx, gz, d]) => {
      const [x, z] = s.cell(gx, gz); const g = new THREE.Group(); g.position.set(x, 0, z); s.int.add(g);
      const base = mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.6, 6), SWALL); base.position.y = 0.3; g.add(base);
      const cr = new THREE.Mesh(new THREE.OctahedronGeometry(0.6), new THREE.MeshBasicMaterial({ color: 0x9ff0ff })); cr.name = 'cr'; cr.position.y = 1.3; cr.scale.set(0.7, 1.2, 0.7); g.add(cr);
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.8, 8).rotateZ(-Math.PI / 2).translate(1, 0, 0), new THREE.MeshBasicMaterial({ color: 0xffd36b })); arrow.name = 'arr'; arrow.position.y = 1.3; g.add(arrow);
      addCol({ t: 'cyl', x, z, r: 1.0, y0: 0, y1: 1.6, climb: false });
      const pr = { gx, gz, d, g, arrow };
      interactables.push({ pos: new THREE.Vector3(x, 0, z), r: 2.6, label: '转动棱晶', cond: () => S.inShrine === s && !s.gateOpen, act: () => { pr.d = (pr.d + 1) % 4; audio.sfx('tick'); } });
      return pr;
    });
    s.beamLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(new Array(16).fill(0).map(() => new THREE.Vector3())), new THREE.LineBasicMaterial({ color: 0xfff2a0 })); s.beamLine.frustumCulled = false; s.int.add(s.beamLine);
  } else if (s.mini === 'mover') {
    sPlat(s, 0, -2, 0, 12, 2, 12); sPlat(s, 0, -2, -50, 12, 2, 12); orb(0, 0, -52);
    s.movers = [[-14, 0], [-22, 1.6], [-30, 3.2], [-38, 4.8]].map(([z, ph], i) => {
      const m = mesh(new THREE.BoxGeometry(4.5, 1, 4.5), toon(0x7fbfa8)); m.name = 'mv'; m.position.set(O, -0.5, z); s.int.add(m);
      const c = boxCol(O, -1, z, 4.5, 1, 4.5, { climb: false, mover: true, dx: 0, dz: 0 });
      return { m, c, z, ph, amp: 7 + i, spd: 0.9 + i * 0.15 };
    });
  } else if (s.mini === 'race') {
    sPlat(s, 0, -2, -26, 16, 2, 64); walls(6, -58, 8, 10);
    const pl = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.15, 2.6), new THREE.MeshBasicMaterial({ color: 0xffb347 })); pl.name = 'plate'; pl.position.set(O, 0.08, -2); s.int.add(pl); s.plateMesh = pl; s.racePlate = { x: O, z: -2 };
    for (const [z, x, w] of [[-14, -3, 10], [-24, 3, 10], [-34, -3, 10]]) sPlat(s, x, 0, z, w, 1.6, 2);
    for (const z of [-42, -46]) { /* gaps */ }
    gate(0, -50, 16); orb(0, 0, -55);
  } else if (s.mini === 'target') {
    sPlat(s, 0, -2, -14, 30, 2, 36); walls(4, -32, 15, 16); sPlat(s, 0, -2, -32.5, 30, 16, 1);
    gate(0, -26, 8); sPlat(s, -9.5, 0, -26, 11, 8, 1); sPlat(s, 9.5, 0, -26, 11, 8, 1); orb(0, 0, -30);
    s.targets = [[-12, 9, -18], [12, 6, -10], [0, 12, -26.5]].map(([x, y, z]) => {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.2, 20), new THREE.MeshBasicMaterial({ color: 0xff7a5c })); t.name = 'tg'; t.position.set(O + x, y, z);
      t.rotation.set(Math.abs(x) > 5 ? 0 : Math.PI / 2, 0, Math.abs(x) > 5 ? Math.PI / 2 : 0); s.int.add(t);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.1, 6, 20), new THREE.MeshBasicMaterial({ color: 0xffffff })); ring.name = 'tr'; ring.rotation.x = Math.PI / 2; t.add(ring);
      return { m: t, lit: false };
    });
  } else if (s.mini === 'fan') {
    sPlat(s, 0, -2, 0, 12, 10, 12); sPlat(s, 0, -2, -64, 12, 18, 12); orb(0, 16, -66);
    s.start = new THREE.Vector3(O, 8, 4);
    sPlat(s, 0, -2, -30, 6, 4, 6);
    sPlat(s, 0, -2, -70.5, 14, 40, 1); walls(6, -71, 8, 40);
    for (const [z, top] of [[-18, 22], [-42, 30]]) {
      const u = updraft(O, z, 4.5, top, true, -2); u.mesh.material = windMat; s.int.add(u.mesh);
      const fan = mesh(new THREE.CylinderGeometry(4.5, 4.5, 0.5, 20), SWALL); fan.position.set(O, -1.6, z); s.int.add(fan);
      for (let k = 0; k < 4; k++) { const bl = mesh(new THREE.BoxGeometry(8.4, 0.1, 0.8), toon(0x9fffd0)); bl.name = 'blade'; bl.position.set(O, -1.2, z); bl.rotation.y = k * Math.PI / 4; s.int.add(bl); (s.blades ||= []).push(bl); }
    }
  }
}
function updatePuzzles(dt, tt) {
  const s = S.inShrine; if (!s || !s.mini) return;
  if (s.mini === 'prism') {
    const pts = []; let { gx, gz } = s.emitter, [dx, dz] = PRISM_DIRS[s.emitter.dir]; const [ex, ez] = s.cell(gx, gz); pts.push(new THREE.Vector3(ex + 2.1, 1.3, ez)); let hit = false;
    for (let k = 0; k < 14; k++) {
      gx += dx; gz += dz;
      if (gx === s.receiver.gx && gz === s.receiver.gz) { const [x, z] = s.cell(gx, gz); pts.push(new THREE.Vector3(x, 1.3, z + 1.6)); hit = true; break; }
      if (gx < -1 || gx > 5 || gz < 0 || gz > 5) { const [x, z] = s.cell(gx, gz); pts.push(new THREE.Vector3(x, 1.3, z)); break; }
      const pr = s.prisms.find((p) => p.gx === gx && p.gz === gz);
      if (pr) { const [x, z] = s.cell(gx, gz); pts.push(new THREE.Vector3(x, 1.3, z)); const nd = PRISM_DIRS[pr.d]; if (nd[0] === -dx && nd[1] === -dz) break; [dx, dz] = nd; }
    }
    const a = s.beamLine.geometry.attributes.position; for (let i = 0; i < 16; i++) { const p = pts[Math.min(i, pts.length - 1)]; a.setXYZ(i, p.x, p.y, p.z); } a.needsUpdate = true;
    for (const p of s.prisms) { p.arrow.rotation.y = -Math.atan2(-PRISM_DIRS[p.d][1], PRISM_DIRS[p.d][0]); }
    if (hit && !s.gateOpen) { fn.openGate(s); s.recvMesh.material.color.set(0xffd36b); }
  } else if (s.mini === 'mover') {
    for (const m of s.movers) {
      const nx = s.ox + Math.sin(tt * m.spd + m.ph) * m.amp; const c = m.c; const dx = nx - (c.x0 + c.x1) / 2;
      remCol(c); c.dead = false; c.x0 += dx; c.x1 += dx; c.dx = dx; addCol(c); m.m.position.x = nx;
    }
  } else if (s.mini === 'race') {
    const pl = s.racePlate;
    if (!s.gateOpen && !s.passed && P.state === 'ground' && Math.abs(P.pos.x - pl.x) < 1.4 && Math.abs(P.pos.z - pl.z) < 1.4) { fn.openGate(s, true); s.raceT = 9; toast('晶门开启 9 秒——快跑！'); }
    if (s.gateOpen && !s.passed) {
      s.raceT -= dt; if (Math.floor(s.raceT + dt) !== Math.floor(s.raceT)) audio.sfx('tick');
      if (P.pos.z < -50.8) { s.passed = true; toast('冲过去了！'); }
      else if (s.raceT <= 0) fn.closeGate(s);
    }
  } else if (s.mini === 'target') {
    if (!s.gateOpen && s.targets.every((t) => t.lit)) fn.openGate(s);
  } else if (s.mini === 'fan') {
    for (const b of s.blades) b.rotation.y += dt * 8;
  }
}
SHRINES.forEach(buildShrine);

bake(scene);

// ---------- rigid-body props (Rapier) ----------
S.phys = undefined;
try { S.phys = await makePhysics({ terrainH }); }
catch (e) { // physics engine unavailable (e.g. WebAssembly blocked): props stay put, game still runs
  console.warn('physics disabled', e);
  S.phys = { props: [], addStatic() {}, remStatic() {}, addBox(mesh) { const pr = { mesh, body: { isSleeping: () => true, wakeUp() {} } }; return pr; }, step() {}, push() {}, impulse() {} };
}
const crates = []; S.crates = crates; // read by earlier modules
function crateStack(cx, cz, n, rot = 0) {
  // nearby static scenery so crates rest on / bump into it
  for (let i = Math.floor((cx - 24) / CS); i <= Math.floor((cx + 24) / CS); i++) for (let j = Math.floor((cz - 24) / CS); j <= Math.floor((cz + 24) / CS); j++) for (const c of cgrid.get(i + ',' + j) || []) if (!c.temp && !c.dyn) S.phys.addStatic(c);
  const spots = [[0, 0, 0], [1.15, 0, 0.1], [0.55, 1, 0.05], [-1.1, 0, 0.3], [-0.5, 1, 0.2], [0.05, 2, 0.1]];
  for (let k = 0; k < n; k++) {
    const [ox, oy, oz] = spots[k % spots.length];
    const x = cx + ox * Math.cos(rot) - oz * Math.sin(rot), z = cz + ox * Math.sin(rot) + oz * Math.cos(rot);
    const m = buildKitProp('Prop_Crate', k % 2 ? 0xe8d8c0 : null); const y = terrainH(x, z) + 0.545 + oy * 1.09;
    m.position.set(x, y, z); m.rotation.y = rot + (k * 0.37) % 0.3; scene.add(m);
    const pr = S.phys.addBox(m, 0.53, 0.53, 0.53, 6);
    pr.col = boxCol(x, y - 0.53, z, 1.06, 1.06, 1.06, { dyn: true, climb: false }); crates.push(pr);
    addBlob(() => m.position, 0.7, () => m.position.y - terrainH(m.position.x, m.position.z) < 0.9);
  }
}
crateStack(-66, 141, 6, 0.3); crateStack(-50, 152, 3, 1.2); crateStack(-72, 152, 4, -0.4); crateStack(-58, 110, 3, 0.8);
function updateProps(dt) {
  if (S.inShrine) return;
  // shove crates we walk into
  const wd = fn.wishDir(), sp = wd.mag * 7;
  if (P.state === 'ground' && wd.mag > 0.2) {
    const fx = wd.x / Math.hypot(wd.x, wd.z), fz = wd.z / Math.hypot(wd.x, wd.z);
    for (const c of crates) { const m = c.mesh.position; const dx = m.x - P.pos.x, dz = m.z - P.pos.z, d = Math.hypot(dx, dz);
      if (Math.abs(dx) < 1.15 && Math.abs(dz) < 1.15 && m.y - P.pos.y < 1.6 && m.y - P.pos.y > -0.45 && (dx * fx + dz * fz) / d > 0.35) { const v = Math.min(sp, 3.2); S.phys.push(c, fx * v, fz * v); P.pushT = 0.2; P.pushN = (P.pushN || 0) + 1; } }
  }
  S.phys.step(dt, P.pos);
  for (const c of crates) {
    if (c.body.isSleeping()) continue;
    const m = c.mesh.position; remCol(c.col); c.col = boxCol(m.x, m.y - 0.6, m.z, 1.15, 1.2, 1.15, { dyn: true, climb: false });
  }
}

// ---------- player ----------
P.pos.y = P.lastSafe.y = VIL.h; // P itself lives in shared state
const WEAPONS = { travel: { name: '旅者短剑', dmg: 9, spd: 1 }, gale: { name: '青岚刃', dmg: 15, spd: 1.1 }, frost: { name: '霜脊大剑', dmg: 24, spd: 0.75 } };

// player model: skeletal-animated rig (CC0 motion library) dressed in 岚's original outfit
const pm = (() => {
  const h = buildSkinned({ gauntlet: true, hairStyle: 'tail', height: 1.72 });
  scene.add(h.root);
  const B = h.bones;
  const sword = bake(buildSword('travel'));
  const bow = buildBow(); B.spine003.add(bow); bow.position.set(0.05, 0.0, -0.17); bow.rotation.set(0, Math.PI / 2, 0.6);
  const quiver = mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.5, 12), toon(0x7a4a2a, { rim: 0.3 })); outline(quiver, 0.008); quiver.position.set(-0.1, 0.0, -0.17); quiver.rotation.z = -0.5; B.spine003.add(quiver);
  for (let i = 0; i < 4; i++) { const f = mesh(new THREE.ConeGeometry(0.02, 0.08, 6), toon(0xf2f2f2), false); f.position.set(Math.cos(i * 1.6) * 0.03, 0.27, Math.sin(i * 1.6) * 0.03); quiver.add(f); }
  const wing = buildGlider(); wing.position.y = 2.2; h.root.add(wing); wing.visible = false;
  const anim = new ClipBlend(h);
  return { ...h, B, sword, bow, wing, tailS: h.scarfTail, anim, swords: {}, hips: B.spine003, handR: B.handR };
})();
function swordToBack(s) { pm.B.spine003.add(s); s.position.set(0.12, 0.05, -0.2); s.rotation.set(0, 0, 2.6); }
function swordToHand(s) { pm.B.handR.add(s); s.position.set(0, 0.08, 0.02); s.rotation.set(0, Math.PI / 2, 0); }
swordToBack(pm.sword);
function setSwordModel(kind) {
  if (pm.curSword === kind) return; pm.curSword = kind;
  const old = pm.sword; const inHand = old.parent === pm.B.handR; old.parent.remove(old);
  const s = bake(buildSword(kind)); pm.sword = s; inHand ? swordToHand(s) : swordToBack(s);
}

addBlob(() => P.pos, 0.42, () => P.state !== 'swim' && P.state !== 'climb');
// owl companion 萤
const owl = (() => { const g = buildOwl(); scene.add(g); return g; })();

// ---------- input ----------
const keys = new Set(), pressed = new Set(); let mbL = false, mbR = false; S.mouseDX = 0; S.mouseDY = 0; S.mbLp = false; S.wheel = 0;
const pad = { lx: 0, ly: 0, rx: 0, ry: 0, b: [], pb: [] };
addEventListener('keydown', (e) => { if (e.code === 'Tab') e.preventDefault(); if (!keys.has(e.code)) pressed.add(e.code); keys.add(e.code); fn.onAnyKey(e); });
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mbL = mbR = false; });
canvas.addEventListener('mousedown', (e) => {
  if (!locked && !uiOpen()) { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {} }
  if (e.button === 0) { mbL = true; S.mbLp = true; } if (e.button === 2) mbR = true;
  audio.init();
});
addEventListener('mouseup', (e) => { if (e.button === 0) mbL = false; if (e.button === 2) mbR = false; });
addEventListener('contextmenu', (e) => e.preventDefault());
let locked = false, dragging = false;
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (!locked && S.gameOn && !uiOpen() && !dlg.open) fn.openMenu('sys'); });
addEventListener('mousemove', (e) => { if (locked) { S.mouseDX += e.movementX; S.mouseDY += e.movementY; } else if (e.buttons & 1 && S.gameOn && !uiOpen()) { S.mouseDX += e.movementX * 1.5; S.mouseDY += e.movementY * 1.5; } });
addEventListener('wheel', (e) => { S.wheel += Math.sign(e.deltaY); }, { passive: true });
const down = (c) => keys.has(c), tap = (c) => pressed.has(c);
function pollPad() {
  const gp = navigator.getGamepads ? [...navigator.getGamepads()].find((g) => g) : null;
  pad.pb = pad.b; pad.b = [];
  if (!gp) { pad.lx = pad.ly = pad.rx = pad.ry = 0; return; }
  const dz = (v) => (Math.abs(v) < 0.15 ? 0 : v);
  pad.lx = dz(gp.axes[0]); pad.ly = dz(gp.axes[1]); pad.rx = dz(gp.axes[2]); pad.ry = dz(gp.axes[3]);
  pad.b = gp.buttons.map((b) => b.pressed);
}
const pb = (i) => !!pad.b[i], pbt = (i) => !!pad.b[i] && !pad.pb[i];
const act = {
  jump: () => tap('Space') || pbt(0), jumpHeld: () => down('Space') || pb(0),
  sprint: () => down('ShiftLeft') || down('ShiftRight') || pb(1),
  attack: () => S.mbLp || pbt(2) || (pbt(7) && !P.aim),
  interact: () => tap('KeyE') || pbt(3),
  aim: () => mbR || pb(6), shoot: () => S.mbLp || pbt(7),
  roll: () => tap('KeyC') || pbt(13),
  abilHeld: () => down('KeyQ') || pb(5), abilCycle: () => pbt(4),
};

// ---------- camera ----------
const cam = { yaw: Math.PI, pitch: 0.28, dist: 7, sens: 0.0024, cur: new THREE.Vector3(), shake: 0 };
function camBlocked(q) {
  for (const c of nearCols(q.x, q.z, 0.3)) { if (c.dyn || c.temp || c.noCam) continue; if (c.t === 'box' ? (q.x > c.x0 - 0.2 && q.x < c.x1 + 0.2 && q.z > c.z0 - 0.2 && q.z < c.z1 + 0.2 && q.y > c.y0 - 0.2 && q.y < c.y1 + 0.2) : (Math.hypot(q.x - c.x, q.z - c.z) < c.r + 0.2 && q.y > c.y0 && q.y < c.y1)) return true; }
  return false;
}
function updateCamera(dt) {
  cam.yaw -= S.mouseDX * cam.sens + pad.rx * 2.6 * dt; cam.pitch += S.mouseDY * cam.sens + pad.ry * 1.8 * dt;
  S.mouseDX = S.mouseDY = 0;
  cam.pitch = clamp(cam.pitch, -0.9, 1.25);
  const aiming = P.aim || S.abilAiming;
  const dist = lerp(cam.dist, aiming ? 3.2 : P.state === 'glide' ? 8.5 : 6.5, 1);
  cam.dist = lerp(cam.dist, dist, Math.min(1, dt * 6));
  const tgt = P.pos.clone(); tgt.y += 1.55;
  if (aiming) { tgt.x += Math.cos(cam.yaw) * 0.9; tgt.z -= Math.sin(cam.yaw) * 0.9; tgt.y += 0.2; }
  const off = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  // terrain/collider occlusion
  let d = cam.dist;
  for (let t = 0.6; t < cam.dist; t += 0.3) { const q = tgt.clone().addScaledVector(off, t); if (q.y < terrainH(q.x, q.z) + 0.4 || camBlocked(q)) { d = t - 0.35; break; } }
  const want = tgt.clone().addScaledVector(off, Math.max(d, 0.8));
  const gh = terrainH(want.x, want.z) + 0.5; if (want.y < gh) want.y = gh;
  cam.cur.lerp(want, Math.min(1, dt * 18));
  if (cam.cur.distanceTo(want) > 20) cam.cur.copy(want);
  camera.position.copy(cam.cur);
  if (cam.shake > 0) { cam.shake -= dt; camera.position.x += (Math.random() - 0.5) * cam.shake * 0.8; camera.position.y += (Math.random() - 0.5) * cam.shake * 0.8; }
  camera.lookAt(tgt);
  camera.getWorldDirection(camFwd);
  const fovT = P.state === 'glide' || (P.state === 'ground' && P.sprinting) ? 68 : aiming ? 52 : 60;
  camera.fov = lerp(camera.fov, fovT, Math.min(1, dt * 4)); camera.updateProjectionMatrix();
}

// ---------- player update ----------
Object.assign(fn, { wishDir }); // called from earlier modules
S.inShrine = null;
const G = 25;
function inUpdraft(p) {
  for (const u of updrafts) if (u.active && (p.x - u.x) ** 2 + (p.z - u.z) ** 2 < u.r * u.r && p.y > u.y0 - 2 && p.y < u.top) return u;
  return null;
}
function useStamina(n) { P.st = Math.max(0, P.st - n); P.stDelay = 0.9; if (P.st <= 0) P.ex = true; }
function wishDir() {
  let mx = (down('KeyD') ? 1 : 0) - (down('KeyA') ? 1 : 0) + pad.lx + T.lx, my = (down('KeyW') ? 1 : 0) - (down('KeyS') ? 1 : 0) - pad.ly - T.ly;
  const l = Math.hypot(mx, my); if (l > 1) { mx /= l; my /= l; }
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw), rx = Math.cos(cam.yaw), rz = -Math.sin(cam.yaw);
  return { x: fx * my + rx * mx, z: fz * my + rz * mx, mag: Math.min(1, l), mx, my };
}
function insideHouse(p, pad = 0) { for (const h of houses) { const dx = p.x - h.x, dz = p.z - h.z, c = Math.cos(h.rot), sn = Math.sin(h.rot); if (Math.abs(dx * c - dz * sn) < h.W / 2 + pad && Math.abs(dx * sn + dz * c) < h.D / 2 + pad && p.y < h.y + h.H + 0.5) return h; } return null; }
function headroom(x, y, z, h = 1.7) { for (const c of nearCols(x, z, 0.5)) { if (!c.house || !inFoot(c, x, z, 0.3)) continue; if (c.y0 < y + h && c.y1 > y + 0.05) return false; } return true; }
function startClimb(kind, n, c) {
  if (P.st <= 1 || P.ex) return false;
  if (c && c.house && insideHouse(P.pos, -0.05)) return false; // no climbing house walls from the inside
  P.state = 'climb'; P.climb = { kind, nx: n.x, nz: n.z, c }; P.vel.set(0, 0, 0); P.yaw = Math.atan2(n.x, n.z); return true;
}
function land() {
  const vy = P.vel.y;
  if (P.state === 'air' && vy < -20) { const dmg = vy < -40 ? 99 : Math.ceil((-vy - 20) * 0.55); hurt(dmg, null, true); cam.shake = 0.3; }
  if (vy < -6) { P.landT = Math.min(0.35, -vy * 0.012); footDust(P.pos, Math.min(18, -vy * 0.8)); }
  P.state = 'ground'; P.vel.y = 0; P.airT = 0; audio.sfx('land');
}
function dustColor(x, z) { const h = terrainH(x, z), b = biome(x, z, h); return b === 'desert' ? 0xe8cf9a : b === 'snow' ? 0xffffff : S.inShrine ? 0x8fa0b0 : 0xc8b890; }
function footDust(p, n = 4) { emit(new THREE.Vector3(p.x, p.y + 0.08, p.z), n | 0, dustColor(p.x, p.z), 1.6, 0.5, 0.35, 1.5, 0.3); }
function updatePlayer(dt) {
  const w = wishDir();
  if (P.sit) { // seated on a chair: stay put until the player moves or jumps
    if (w.mag > 0.3 || act.jump() || P.state !== 'ground') { P.sit = null; }
    else { P.pos.copy(P.sit.pos); P.vel.set(0, 0, 0); P.yaw = P.sit.yaw; P.st = Math.min(P.maxSt, P.st + 30 * dt); return; }
  }
  P.sprinting = false; P.hurtT = Math.max(0, P.hurtT - dt); P.atkBuff = Math.max(0, P.atkBuff - dt);
  const up = inUpdraft(P.pos);
  // stamina regen
  P.stDelay -= dt;
  if ((P.state === 'ground' || P.state === 'roll') && P.stDelay <= 0) { P.st = Math.min(P.maxSt, P.st + (P.ex ? 26 : 40) * dt); if (P.ex && P.st >= P.maxSt * 0.35) P.ex = false; }
  P.en = Math.min(100, P.en + (P.state === 'ground' ? 14 : 5) * dt);
  P.aim = act.aim() && (P.state === 'ground' || P.state === 'air' || P.state === 'glide') && !S.abilAiming;
  const tryAttack = act.attack() && !P.aim && !S.abilAiming && P.atkT <= 0 && (P.state === 'ground' || P.state === 'air');
  if (tryAttack) { const wpn = WEAPONS[P.weapon]; P.combo = P.comboT > 0 ? (P.combo + 1) % 3 : 0; P.atkT = 0.42 / wpn.spd; P.atkHit = false; P.comboT = 0.75; audio.sfx('swing'); }
  P.comboT -= dt;
  if (P.atkT > 0) { P.atkT -= dt; const wpn = WEAPONS[P.weapon]; if (!P.atkHit && P.atkT < 0.3 / wpn.spd) { P.atkHit = true; fn.meleeHit(wpn.dmg * (P.combo === 2 ? 1.6 : 1) * (P.atkBuff > 0 ? 1.5 : 1)); } }
  // bow
  P.bowCd -= dt;
  if (P.aim && act.shoot() && P.bowCd <= 0) { if (P.arrows > 0) { fn.shootArrow(); P.bowCd = 0.45; } else toast('没有箭了'); }

  const S = P.state;
  if (S === 'ground') {
    if (act.roll()) { P.state = 'roll'; P.roll = 0.42; const l = Math.hypot(w.x, w.z); P.rollDir.set(l > 0.1 ? w.x / l : -Math.sin(P.yaw), 0, l > 0.1 ? w.z / l : -Math.cos(P.yaw)); P.hurtT = Math.max(P.hurtT, 0.35); audio.sfx('roll'); return; }
    let sp = 7.2;
    if (act.sprint() && w.mag > 0.2 && !P.ex && !P.aim) { sp = 11.5; P.sprinting = true; useStamina(16 * dt); }
    if (P.aim || P.atkT > 0) sp = 3;
    const ws = w.mag < 0.6 && w.mag > 0 ? sp * 0.55 : sp;
    const accR = w.mag > 0.1 ? 9 : 11; P.vel.x = lerp(P.vel.x, w.x * ws, Math.min(1, dt * accR)); P.vel.z = lerp(P.vel.z, w.z * ws, Math.min(1, dt * accR));
    // steep slope check
    const nx = P.pos.x + P.vel.x * dt, nz = P.pos.z + P.vel.z * dt;
    const [gx, gz] = terrainGrad(nx, nz), sl = Math.hypot(gx, gz);
    const onTerrain = groundAt(P.pos.x, P.pos.z, P.pos.y).col === null;
    if (onTerrain && sl > 1.15 && w.mag > 0.3 && (gx * w.x + gz * w.z) / sl / w.mag > 0.45) {
      P.tclimbT = (P.tclimbT || 0) + dt;
      if (P.tclimbT > 0.12 && startClimb('terrain', new THREE.Vector3(-gx, 0, -gz).normalize(), null)) return;
      P.vel.x *= 0.1; P.vel.z *= 0.1;
    } else P.tclimbT = 0;
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
    const wall = pushOut(P.pos, RAD, HEIGHT);
    if (!wall) P.climbT = 0;
    if (wall && wall.c.climb && (w.x * -wall.nx + w.z * -wall.nz) > 0.6) { P.climbT += dt * 2; if (P.climbT > 0.2 && startClimb('col', new THREE.Vector3(wall.nx, 0, wall.nz), wall.c)) return; }
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y);
    // slide down very steep terrain
    const [sgx, sgz] = terrainGrad(P.pos.x, P.pos.z);
    if (!g.col && Math.hypot(sgx, sgz) > 1.3 && (w.x * sgx + w.z * sgz) <= 0.2) { P.pos.x -= sgx * 4 * dt; P.pos.z -= sgz * 4 * dt; }
    if (g.h < P.pos.y - 0.5 - Math.hypot(P.vel.x, P.vel.z) * dt * 1.6) { P.state = 'air'; P.vel.y = 0; P.fallStart = P.pos.y; }
    else P.pos.y = g.h;
    if (g.col && g.col.mover) { P.pos.x += g.col.dx || 0; P.pos.z += g.col.dz || 0; }
    if (act.jump()) { P.state = 'air'; P.vel.y = 8.8; audio.sfx('jump'); }
    if (up && up.top - P.pos.y > 4) { P.state = 'air'; P.vel.y = 12; audio.sfx('wind'); }
    if (P.pos.y < SEA - 0.9 && terrainH(P.pos.x, P.pos.z) < SEA - 1 && !S.inShrine) P.state = 'swim';
    P.safeT += dt; if (P.safeT > 1 && !g.col?.temp && Math.hypot(sgx, sgz) < 0.6 && P.pos.y > SEA + 0.5) { P.safeT = 0; P.lastSafe.copy(P.pos); }
  } else if (S === 'roll') {
    P.roll -= dt; const sp = 12 * (P.roll / 0.42 + 0.3);
    P.pos.x += P.rollDir.x * sp * dt; P.pos.z += P.rollDir.z * sp * dt; pushOut(P.pos, RAD, HEIGHT);
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y); if (g.h < P.pos.y - 0.8) { P.state = 'air'; P.vel.set(P.rollDir.x * 6, 0, P.rollDir.z * 6); } else P.pos.y = g.h;
    if (P.roll <= 0) P.state = 'ground';
  } else if (S === 'air' || S === 'glide') {
    P.airT += dt;
    const glide = S === 'glide';
    if (glide) {
      const l = Math.hypot(w.x, w.z); const dx = l > 0.1 ? w.x : -Math.sin(P.yaw) * 0.6, dz = l > 0.1 ? w.z : -Math.cos(P.yaw) * 0.6;
      P.vel.x = lerp(P.vel.x, dx * 10, dt * 2.2); P.vel.z = lerp(P.vel.z, dz * 10, dt * 2.2);
      P.vel.y = up ? lerp(P.vel.y, up.top - P.pos.y > 6 ? 24 : 2, dt * 7) : lerp(P.vel.y, -2.6, dt * 4);
      if (!up) useStamina(3.2 * dt);
      if (P.st <= 0 || act.jump()) { P.state = 'air'; audio.sfx('fold'); }
    } else {
      P.vel.x = lerp(P.vel.x, w.x * 7, dt * (P.vel.y > 0 ? 3 : 2)); P.vel.z = lerp(P.vel.z, w.z * 7, dt * (P.vel.y > 0 ? 3 : 2));
      P.vel.y -= G * dt;
      if (up) P.vel.y = lerp(P.vel.y, up.top - P.pos.y > 4 ? 24 : 0, dt * 3);
      P.vel.y = Math.max(P.vel.y, -55);
      const gb = groundAt(P.pos.x, P.pos.z, P.pos.y);
      if (act.jump() && P.pos.y - gb.h > 2.2 && P.st > 0 && !P.ex) { P.state = 'glide'; audio.sfx('glide'); }
    }
    P.pos.addScaledVector(P.vel, dt);
    const wall = pushOut(P.pos, RAD, HEIGHT);
    if (wall && wall.c.climb && (w.x * -wall.nx + w.z * -wall.nz) > 0.5 && P.vel.y < 7) { if (startClimb('col', new THREE.Vector3(wall.nx, 0, wall.nz), wall.c)) return; }
    const th = terrainH(P.pos.x, P.pos.z);
    if (th > P.pos.y + 0.3) {
      const [gx, gz] = terrainGrad(P.pos.x, P.pos.z);
      if (Math.hypot(gx, gz) > 1.1 && (w.x * gx + w.z * gz) > 0.1 && startClimb('terrain', new THREE.Vector3(-gx, 0, -gz).normalize(), null)) { P.pos.y = th; return; }
    }
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y - P.vel.y * dt);
    if (P.pos.y <= g.h && P.vel.y <= 0.5) { P.pos.y = g.h; if (glide) { P.state = 'ground'; P.vel.y = 0; P.landT = 0.12; footDust(P.pos, 6); } else land(); }
    if (P.pos.y < SEA - 0.9 && th < SEA - 1 && !S.inShrine) { P.state = 'swim'; P.vel.y = 0; audio.sfx('splash'); }
  } else if (S === 'climb') {
    const C = P.climb; const moving = Math.abs(w.my) + Math.abs(w.mx) > 0.1;
    useStamina((moving ? 9 : 2) * dt);
    let vUp = w.my * 2.8, vLat = w.mx * 2.6;
    if (act.jump() && P.st > 5) { P.climbBoost = 0.3; useStamina(18); audio.sfx('jump'); }
    if (P.climbBoost > 0) { P.climbBoost -= dt; vUp = 9; }
    if (act.roll() || P.st <= 0 || P.ex) { P.state = 'air'; P.vel.set(C.nx * 3, 0, C.nz * 3); P.climb = null; return; }
    const tx = C.nz, tz = -C.nx; // tangent (right when facing wall)
    if (C.kind === 'terrain') {
      const [gx, gz] = terrainGrad(P.pos.x, P.pos.z); const sl = Math.max(1, Math.hypot(gx, gz));
      P.pos.x += (-C.nx * vUp / sl - tx * vLat) * dt; P.pos.z += (-C.nz * vUp / sl - tz * vLat) * dt;
      pushOut(P.pos, RAD, HEIGHT);
      P.pos.y = terrainH(P.pos.x, P.pos.z);
      const [g2x, g2z] = terrainGrad(P.pos.x, P.pos.z), s2 = Math.hypot(g2x, g2z);
      if (s2 < 0.95) { P.state = 'ground'; P.climb = null; return; }
      C.nx = lerp(C.nx, -g2x / s2, 0.2); C.nz = lerp(C.nz, -g2z / s2, 0.2); const l = Math.hypot(C.nx, C.nz); C.nx /= l; C.nz /= l;
      P.yaw = Math.atan2(C.nx, C.nz);
    } else {
      const c = C.c;
      if (c.dead) { P.state = 'air'; P.climb = null; return; }
      P.pos.y += vUp * dt;
      if (c.t === 'cyl') {
        const ang = Math.atan2(P.pos.z - c.z, P.pos.x - c.x) + (vLat * dt) / (c.r + RAD) * -1;
        P.pos.x = c.x + Math.cos(ang) * (c.r + RAD); P.pos.z = c.z + Math.sin(ang) * (c.r + RAD); C.nx = Math.cos(ang); C.nz = Math.sin(ang);
      } else {
        P.pos.x -= tx * vLat * dt; P.pos.z -= tz * vLat * dt;
        P.pos.x = C.nx ? (C.nx > 0 ? c.x1 + RAD : c.x0 - RAD) : clamp(P.pos.x, c.x0 + 0.1, c.x1 - 0.1);
        P.pos.z = C.nz ? (C.nz > 0 ? c.z1 + RAD : c.z0 - RAD) : clamp(P.pos.z, c.z0 + 0.1, c.z1 - 0.1);
      }
      P.yaw = Math.atan2(C.nx, C.nz);
      if (P.pos.y > c.y1 - 1.0 && !headroom(P.pos.x - C.nx * (RAD + 0.5), c.y1, P.pos.z - C.nz * (RAD + 0.5))) { P.pos.y = Math.min(P.pos.y, c.y1 - 1.0); }
      else if (P.pos.y > c.y1 - 1.0) { // mantle
        P.pos.x -= C.nx * (RAD + 0.5); P.pos.z -= C.nz * (RAD + 0.5); P.pos.y = c.y1; P.state = 'ground'; P.climb = null; P.vel.set(0, 0, 0); return;
      }
      const g = groundAt(P.pos.x + C.nx * 0.3, P.pos.z + C.nz * 0.3, P.pos.y);
      if (P.pos.y <= g.h && w.my < 0) { P.pos.y = g.h; P.state = 'ground'; P.climb = null; return; }
      if (P.pos.y < g.h) P.pos.y = g.h;
      // another wall overrides
      pushOut(P.pos, RAD, HEIGHT);
    }
  } else if (S === 'swim') {
    let sp = 3.4; if (act.sprint() && !P.ex) { sp = 6.5; useStamina(22 * dt); }
    if (w.mag > 0.1) useStamina(1.5 * dt); else P.st = Math.min(P.maxSt, P.st + 4 * dt);
    P.vel.x = lerp(P.vel.x, w.x * sp, dt * 4); P.vel.z = lerp(P.vel.z, w.z * sp, dt * 4);
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; P.pos.y = lerp(P.pos.y, SEA - 1.15, dt * 5);
    pushOut(P.pos, RAD, HEIGHT);
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y + 0.6);
    if (g.h > SEA - 1.3) { P.pos.y = Math.max(P.pos.y, g.h); P.state = 'ground'; }
    if (P.ex && P.st <= 0) { hurt(4, null, true); toast('体力耗尽，被冲回了岸边'); P.pos.copy(P.lastSafe); P.state = 'ground'; P.st = P.maxSt; P.ex = false; }
  } else if (S === 'zip') {
    const Z = P.zip; Z.t += dt;
    const d = Z.to.clone().sub(P.pos); const L = d.length();
    if (L < 0.9 || Z.t > 2.2) { zipArrive(Z); return; }
    P.pos.addScaledVector(d.normalize(), Math.min(L, 34 * dt));
    P.yaw = Math.atan2(-d.x, -d.z);
  }
  // facing
  if (P.state === 'ground' || P.state === 'air' || P.state === 'glide' || P.state === 'swim' || P.state === 'roll') {
    let ty = null;
    if (P.aim || S.abilAiming) ty = cam.yaw; else if (P.state === 'roll') ty = Math.atan2(-P.rollDir.x, -P.rollDir.z); else if (w.mag > 0.1) ty = Math.atan2(-w.x, -w.z);
    if (ty !== null) P.yaw += angDiff(P.yaw, ty) * Math.min(1, dt * (P.aim || S.abilAiming ? 14 : P.state === 'glide' ? 4 : 10));
  }
  // fell out of world / shrine
  if (S.inShrine && P.pos.y < -18) { hurt(2, null, true); P.pos.copy(S.inShrine.start); P.vel.set(0, 0, 0); P.state = 'ground'; }
  if (!S.inShrine && P.pos.y < -40) { P.pos.copy(P.lastSafe); P.vel.set(0, 0, 0); P.state = 'ground'; }
  // world bounds
  if (!S.inShrine) { const d = Math.hypot(P.pos.x, P.pos.z); if (d > 490) { P.pos.x *= 490 / d; P.pos.z *= 490 / d; } }
}
function zipArrive(Z) {
  const n = Z.normal;
  if (n.y > 0.6) { P.pos.copy(Z.to); P.state = 'ground'; P.vel.set(0, 0, 0); return; }
  if (Z.col && Z.col.y1 - Z.to.y < 4.5) { P.pos.set(Z.to.x - n.x * (RAD + 0.6), Z.col.y1, Z.to.z - n.z * (RAD + 0.6)); P.state = 'ground'; P.vel.set(0, 0, 0); return; }
  if (Z.col && Z.col.climb) { P.pos.copy(Z.to); if (startClimb('col', new THREE.Vector3(n.x, 0, n.z).normalize(), Z.col)) return; }
  if (!Z.col) { const [gx, gz] = terrainGrad(Z.to.x, Z.to.z); if (Math.hypot(gx, gz) > 0.95) { P.pos.copy(Z.to); P.pos.y = terrainH(P.pos.x, P.pos.z); if (startClimb('terrain', new THREE.Vector3(-gx, 0, -gz).normalize(), null)) return; } else { P.pos.copy(Z.to); P.pos.y = terrainH(Z.to.x, Z.to.z); P.state = 'ground'; return; } }
  P.state = 'air'; P.vel.set(0, 6, 0);
}
function hurt(n, from, env = false) {
  if (P.hurtT > 0 && !env) return; if (P.state === 'dead') return;
  P.hp -= n; P.hurtT = 0.9; cam.shake = 0.25; audio.sfx('hurt'); flashHud();
  if (from && P.state !== 'climb') { const d = P.pos.clone().sub(from); d.y = 0; d.normalize(); P.vel.set(d.x * 8, 5, d.z * 8); if (P.state === 'ground') P.state = 'air'; }
  if (P.hp <= 0) { P.hp = 0; fn.die(); }
}

// ---------- particles ----------
const PMAX = 1500;
const parts = { pos: new Float32Array(PMAX * 3), col: new Float32Array(PMAX * 3), size: new Float32Array(PMAX), vel: new Float32Array(PMAX * 3), life: new Float32Array(PMAX), grav: new Float32Array(PMAX), n: 0 };
const pgeo = new THREE.BufferGeometry();
pgeo.setAttribute('position', new THREE.BufferAttribute(parts.pos, 3)); pgeo.setAttribute('color', new THREE.BufferAttribute(parts.col, 3)); pgeo.setAttribute('size', new THREE.BufferAttribute(parts.size, 1));
const pts = new THREE.Points(pgeo, new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
  vertexShader: `attribute float size; varying vec3 vc; void main(){ vc=color; vec4 mv=modelViewMatrix*vec4(position,1.); gl_PointSize=size*300./-mv.z; gl_Position=projectionMatrix*mv; }`,
  fragmentShader: `varying vec3 vc; void main(){ float d=length(gl_PointCoord-.5); if(d>.5) discard; gl_FragColor=vec4(vc,(1.-d*2.)); }`
}));
pts.frustumCulled = false; scene.add(pts);
function emit(p, n, color, spd = 4, life = 0.8, size = 0.35, grav = 4, spread = 1) {
  const c = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    let i = parts.n < PMAX ? parts.n++ : (Math.random() * PMAX) | 0;
    parts.pos.set([p.x + (Math.random() - 0.5) * spread, p.y + (Math.random() - 0.5) * spread, p.z + (Math.random() - 0.5) * spread], i * 3);
    const a = Math.random() * 6.28, u = Math.random() * 2 - 1, s = spd * (0.4 + Math.random() * 0.6);
    parts.vel.set([Math.cos(a) * Math.sqrt(1 - u * u) * s, Math.abs(u) * s, Math.sin(a) * Math.sqrt(1 - u * u) * s], i * 3);
    parts.col.set([c.r, c.g, c.b], i * 3); parts.size[i] = size * (0.6 + Math.random() * 0.8); parts.life[i] = life * (0.6 + Math.random() * 0.6); parts.grav[i] = grav;
  }
}
function updateParticles(dt) {
  for (let i = 0; i < parts.n; i++) {
    parts.life[i] -= dt;
    if (parts.life[i] <= 0) { const j = --parts.n; parts.pos.copyWithin(i * 3, j * 3, j * 3 + 3); parts.vel.copyWithin(i * 3, j * 3, j * 3 + 3); parts.col.copyWithin(i * 3, j * 3, j * 3 + 3); parts.size[i] = parts.size[j]; parts.life[i] = parts.life[j]; parts.grav[i] = parts.grav[j]; i--; continue; }
    parts.vel[i * 3 + 1] -= parts.grav[i] * dt;
    parts.pos[i * 3] += parts.vel[i * 3] * dt; parts.pos[i * 3 + 1] += parts.vel[i * 3 + 1] * dt; parts.pos[i * 3 + 2] += parts.vel[i * 3 + 2] * dt;
    parts.size[i] *= 1 - dt * 0.8;
  }
  pgeo.setDrawRange(0, parts.n);
  pgeo.attributes.position.needsUpdate = pgeo.attributes.color.needsUpdate = pgeo.attributes.size.needsUpdate = true;
}

// ---------- enemies ----------
Object.assign(fn, { meleeHit }); // called from earlier modules
const enemies = [];
const EDEF = {
  mist: { name: '雾傀', hp: 28, r: 0.8, spd: 4.6, dmg: 4, range: 1.9, sight: 24, drops: [['cryst', 0.7], ['horn', 0.5]] },
  archer: { name: '雾射手', hp: 20, r: 0.7, spd: 3.2, dmg: 3, range: 22, sight: 32, drops: [['cryst', 1], ['horn', 0.3]] },
  brute: { name: '岩甲兽', hp: 110, r: 1.5, spd: 3.4, dmg: 8, range: 3.2, sight: 26, drops: [['cryst', 1], ['cryst', 1], ['horn', 1]] },
};
function makeEnemyMesh(type) {
  const g = type === 'brute' ? buildBrute() : type === 'archer' ? buildArcher() : buildMistling();
  bake(g, [g.userData.eye]); scene.add(g); return g;
}
function spawnEnemy(type, x, z, y, home = null) {
  const d = EDEF[type]; const m = makeEnemyMesh(type);
  const yy = y ?? groundAt(x, z, 999).h;
  const e = { type, d, hp: d.hp, maxHp: d.hp, pos: new THREE.Vector3(x, yy, z), vel: new THREE.Vector3(), home: home || new THREE.Vector3(x, yy, z), state: 'idle', t: rand() * 3, atkT: 0, yaw: rand() * 6, m, hitT: 0, alive: true, wander: null, shrine: null };
  addBlob(() => e.pos, d.r * 0.9, () => e.alive && e.m.visible);
  enemies.push(e); return e;
}
const CAMPS = [[-20, 60, ['mist', 'mist']], [60, 180, ['mist', 'mist', 'archer']], [-190, 230, ['mist', 'mist']], [-300, 10, ['mist', 'archer', 'mist']], [-220, -120, ['brute']], [120, -60, ['mist', 'mist', 'archer']],
  [40, -150, ['mist', 'archer']], [-60, -250, ['brute', 'mist']], [200, 30, ['mist', 'mist']], [300, 140, ['archer', 'mist', 'mist']], [200, 330, ['mist', 'brute']], [330, 250, ['archer', 'archer']], [-120, -40, ['mist', 'mist']], [150, 260, ['mist', 'archer']]];
for (const [x, z, list] of CAMPS) list.forEach((t, i) => spawnEnemy(t, x + Math.cos(i * 2.1) * 4, z + Math.sin(i * 2.1) * 4));
// sky island guards
spawnEnemy('mist', -205, 26, 150); spawnEnemy('archer', 225, -180, 160); spawnEnemy('mist', 150, -250, 185);

const enemyShots = []; // {pos, vel, m, dmg}
const orbGeo = new THREE.SphereGeometry(0.3, 8, 8), orbMat = new THREE.MeshBasicMaterial({ color: 0xc47bff });
function enemyShoot(from, to, spd = 18, dmg = 3, big = false) {
  const m = new THREE.Mesh(orbGeo, orbMat); m.scale.setScalar(big ? 2.2 : 1); m.position.copy(from); scene.add(m);
  const d = to.clone().sub(from); const t = d.length() / spd; const vel = d.divideScalar(t); vel.y += 0.5 * 6 * t;
  enemyShots.push({ pos: m.position, vel, m, dmg, life: 5, big });
}
function damageEnemy(e, dmg, from, kb = 6) {
  if (!e.alive) return;
  e.hp -= dmg; e.hitT = 0.25; e.state = 'chase'; audio.sfx('hit');
  emit(e.pos.clone().setY(e.pos.y + 1), 10, 0xffe0a0, 6, 0.4, 0.3);
  if (from) { const d = e.pos.clone().sub(from); d.y = 0; d.normalize(); e.vel.x = d.x * kb * (e.type === 'brute' ? 0.3 : 1); e.vel.z = d.z * kb * (e.type === 'brute' ? 0.3 : 1); }
  showDmg(e.pos.clone().setY(e.pos.y + 2), Math.round(dmg));
  if (e.hp <= 0) killEnemy(e);
}
function killEnemy(e) {
  e.alive = false; e.m.visible = false; e.deadT = 0;
  emit(e.pos.clone().setY(e.pos.y + 0.8), 40, 0x9a6ad0, 5, 1.1, 0.6, -1, 1.2);
  audio.sfx('poof');
  for (const [it, p] of e.d.drops) if (rand() < p) fn.addItem(it, 1);
  if (e.shrine) fn.checkCombatShrine(e.shrine);
}
function meleeHit(dmg) {
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); let hit = false;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, dy = e.pos.y - P.pos.y, d = Math.hypot(dx, dz);
    if (d < 2.6 + e.d.r && Math.abs(dy) < 2.5 && (dx * fx + dz * fz) / (d || 1) > -0.1) { damageEnemy(e, dmg, P.pos); hit = true; }
  }
  if (S.boss.active && S.boss.alive) { const d = S.boss.core.position.distanceTo(P.pos.clone().setY(P.pos.y + 1)); if (d < 4.5 + (S.boss.stun > 0 ? 1.5 : 0)) { fn.damageBoss(dmg * (S.boss.stun > 0 ? 1.4 : 0.35)); hit = true; } }
  if (hitBreakables(P.pos.clone().setY(P.pos.y + 0.8), 2.2, { x: fx, z: fz }, 1, P.pos)) hit = true;
  for (const c of crates) { const m = c.mesh.position; const dx = m.x - P.pos.x, dz = m.z - P.pos.z, d = Math.hypot(dx, dz);
    if (!c.broken && d < 2.4 && Math.abs(m.y - P.pos.y - 0.6) < 1.8 && (dx * fx + dz * fz) / (d || 1) > 0.2) { c.hp = (c.hp ?? 3) - (P.combo === 2 ? 2 : 1);
      if (c.hp <= 0) breakCrate(c); else { S.phys.impulse(c, fx * dmg * 4, 6 + dmg * 0.6, fz * dmg * 4, { x: m.x, y: m.y + 0.3, z: m.z }); audio.sfx('hit'); emit(m.clone(), 6, 0xc8a070, 3, 0.4, 0.3); } hit = true; } }
  // shake trees: leaves fall, broadleaf trees may drop fruit
  for (const t of nearTrees(P.pos.x, P.pos.z, 2.6)) {
    const dx = t.x - P.pos.x, dz = t.z - P.pos.z, d = Math.hypot(dx, dz); if ((dx * fx + dz * fz) / (d || 1) < 0.2) continue;
    hit = true; audio.sfx('thunk'); emit(new THREE.Vector3(t.x, t.y + 3.5 * t.s, t.z), 18, t.type === 'pine' ? 0x4a7a52 : t.type === 'dry' ? 0xc8b860 : 0x7ab04a, 2.5, 1.6, 0.35, 1.2, 2.5);
    if (t.type === 'round' && !(t.fruitT > S.animT) && Math.random() < 0.45) { t.fruitT = S.animT + 60; fn.addItem('apple', 1); }
    break;
  }
  if (hit) { cam.shake = 0.12; S.hitstop = 0.05; }
}
S.hitstop = 0;
function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) { e.deadT += dt; continue; }
    if (S.inShrine && e.shrine !== S.inShrine) continue;
    if (!S.inShrine && e.shrine) continue;
    const dp = P.pos.clone().sub(e.pos); const dist = Math.hypot(dp.x, dp.z);
    if (dist > 85) { e.m.visible = false; continue; } e.m.visible = true;
    e.t += dt; e.hitT -= dt; e.atkT -= dt;
    const d = e.d; const night = dayNight.night > 0.6;
    const sight = d.sight * (night ? 0.7 : 1) * (P.sprinting ? 1.2 : 1);
    if (e.state === 'idle' || e.state === 'wander') {
      if (dist < sight && Math.abs(dp.y) < 12 && P.state !== 'dead') { e.state = 'alert'; e.t = 0; audio.sfx('alert'); emit(e.pos.clone().setY(e.pos.y + 2.4), 6, 0xff6040, 2, 0.5, 0.4, 0); }
      else {
        if (!e.wander || e.t > 5) { e.t = 0; const a = rand() * 6.28; e.wander = e.home.clone().add(new THREE.Vector3(Math.cos(a) * 6, 0, Math.sin(a) * 6)); }
        const wd = e.wander.clone().sub(e.pos); wd.y = 0; if (wd.length() > 0.6) { wd.normalize(); e.vel.x = lerp(e.vel.x, wd.x * 1.4, dt * 3); e.vel.z = lerp(e.vel.z, wd.z * 1.4, dt * 3); e.yaw += angDiff(e.yaw, Math.atan2(-wd.x, -wd.z)) * dt * 4; } else { e.vel.x *= 0.9; e.vel.z *= 0.9; }
      }
    } else if (e.state === 'alert') {
      e.yaw += angDiff(e.yaw, Math.atan2(-dp.x, -dp.z)) * dt * 8; e.vel.x *= 0.8; e.vel.z *= 0.8;
      if (e.t > 0.6) e.state = 'chase';
    } else if (e.state === 'chase') {
      const toHome = e.pos.distanceTo(e.home);
      if (dist > sight * 1.8 || toHome > 60 || P.state === 'dead') { e.state = 'wander'; e.wander = e.home.clone(); }
      e.yaw += angDiff(e.yaw, Math.atan2(-dp.x, -dp.z)) * dt * 6;
      const want = e.type === 'archer' ? (dist < 9 ? -1 : dist > 20 ? 1 : 0) : 1;
      const dn = new THREE.Vector3(dp.x, 0, dp.z).normalize();
      if (dist > d.range * 0.8 || e.type === 'archer') { e.vel.x = lerp(e.vel.x, dn.x * d.spd * want, dt * 4); e.vel.z = lerp(e.vel.z, dn.z * d.spd * want, dt * 4); } else { e.vel.x *= 0.85; e.vel.z *= 0.85; }
      if (dist < d.range && e.atkT <= 0 && Math.abs(dp.y) < 4) { e.state = 'windup'; e.t = 0; e.eyeFlash = 1; }
    } else if (e.state === 'windup') {
      e.vel.x *= 0.85; e.vel.z *= 0.85; e.yaw += angDiff(e.yaw, Math.atan2(-dp.x, -dp.z)) * dt * 3;
      const wt = e.type === 'brute' ? 0.9 : e.type === 'archer' ? 0.7 : 0.55;
      if (e.t > wt) {
        e.state = 'attack'; e.t = 0; e.atkT = e.type === 'brute' ? 2.6 : e.type === 'archer' ? 2.2 : 1.4;
        if (e.type === 'archer') enemyShoot(e.pos.clone().setY(e.pos.y + 1.9), P.pos.clone().setY(P.pos.y + 1), 20, d.dmg);
        else if (e.type === 'brute') { emit(e.pos.clone().setY(e.pos.y + 0.3), 30, 0xc0a080, 8, 0.6, 0.5, 6, 2); cam.shake = Math.max(cam.shake, dist < 10 ? 0.3 : 0); if (dist < d.range + 1.2 && Math.abs(dp.y) < 2.5) hurt(d.dmg, e.pos); audio.sfx('slam'); }
        else { e.vel.x = -Math.sin(e.yaw) * 11; e.vel.z = -Math.cos(e.yaw) * 11; e.lunge = 0.25; }
      }
    } else if (e.state === 'attack') {
      if (e.lunge > 0) { e.lunge -= dt; if (dist < d.range && Math.abs(dp.y) < 2) { hurt(d.dmg, e.pos); e.lunge = 0; } }
      else { e.vel.x *= 0.85; e.vel.z *= 0.85; }
      if (e.t > 0.6) e.state = 'chase';
    }
    // physics
    e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
    pushOut(e.pos, d.r * 0.7, 1.5);
    const g = groundAt(e.pos.x, e.pos.z, e.pos.y + 0.5);
    if (g.h < e.pos.y - 0.3) { e.vy = (e.vy || 0) - G * dt; e.pos.y += e.vy * dt; if (e.pos.y < g.h) { e.pos.y = g.h; e.vy = 0; } }
    else { e.pos.y = g.h; e.vy = 0; }
    if (e.pos.y < SEA - 1.5 && !e.shrine) { e.pos.y = SEA - 1.5; } // wade
    if (e.pos.y < -40) { e.hp = 0; killEnemy(e); continue; }
    // separation from player
    if (dist < d.r + RAD) { const k = (d.r + RAD - dist); e.pos.x -= (dp.x / (dist || 1)) * k; e.pos.z -= (dp.z / (dist || 1)) * k; }
    // visuals
    e.m.position.copy(e.pos); e.m.rotation.y = e.yaw;
    const b = e.m.children[0]; const bob = Math.sin(e.t * (e.state === 'chase' ? 12 : 4));
    b.position.y = e.type === 'archer' ? 0.4 + bob * 0.15 : Math.abs(bob) * 0.12;
    b.scale.set(1 + (e.state === 'windup' ? 0.12 : 0), 1 - (e.state === 'windup' ? 0.12 : 0) + (e.hitT > 0 ? -0.15 : 0), 1);
    for (const sgn of [-1, 1]) { const arm = b.getObjectByName('arm' + sgn); if (arm) arm.rotation.x = e.state === 'windup' ? -1.2 : e.state === 'attack' ? 0.9 : Math.sin(e.t * 6 + sgn) * 0.25; }
    e.m.userData.eye.color.setHex(e.state === 'windup' ? (Math.sin(e.t * 40) > 0 ? 0xffffff : 0xff3020) : e.state === 'chase' || e.state === 'attack' ? 0xff4020 : 0xffa030);
  }
  // shots
  for (let i = enemyShots.length - 1; i >= 0; i--) {
    const s = enemyShots[i]; s.life -= dt; s.vel.y -= 6 * dt; s.pos.addScaledVector(s.vel, dt);
    if (Math.random() < 0.5) emit(s.pos, 1, 0xa060ff, 0.5, 0.4, s.big ? 0.8 : 0.4, 0);
    const pc = P.pos.clone().setY(P.pos.y + 1);
    let gone = s.life <= 0 || pointSolid(s.pos.x, s.pos.y, s.pos.z);
    if (s.pos.distanceTo(pc) < (s.big ? 1.6 : 0.9)) { hurt(s.dmg, s.pos); gone = true; }
    if (gone) { emit(s.pos, 12, 0xa060ff, 4, 0.4, 0.4); scene.remove(s.m); enemyShots.splice(i, 1); }
  }
}
function respawnEnemies() {
  for (const e of enemies) if (!e.alive && !e.shrine && e.deadT > 30 && e.home.distanceTo(P.pos) > 60) { e.alive = true; e.hp = e.maxHp; e.pos.copy(e.home); e.state = 'idle'; e.m.visible = true; }
}

// ---------- arrows ----------
Object.assign(fn, { shootArrow }); // called from earlier modules
const arrows = [];
const arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4).rotateX(Math.PI / 2), arrowMat = toon(0xe8d8b0);
function shootArrow() {
  P.arrows--; audio.sfx('bow');
  const o = P.pos.clone(); o.y += 1.45; o.x += Math.cos(cam.yaw) * 0.4; o.z -= Math.sin(cam.yaw) * 0.4;
  const hit = raycast(camera.position.clone().addScaledVector(camFwd, cam.dist), camFwd, 140, 0.6);
  const tgt = hit ? hit.point : camera.position.clone().addScaledVector(camFwd, 150);
  const dir = tgt.sub(o).normalize();
  const m = new THREE.Mesh(arrowGeo, arrowMat); m.position.copy(o); scene.add(m);
  arrows.push({ m, pos: m.position, vel: dir.multiplyScalar(62), life: 8, stuck: false });
}
function updateArrows(dt) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i]; a.life -= dt;
    if (a.life <= 0) { scene.remove(a.m); arrows.splice(i, 1); continue; }
    if (a.stuck) continue;
    const steps = 3;
    for (let k = 0; k < steps; k++) {
      a.vel.y -= 9 * dt / steps; a.pos.addScaledVector(a.vel, dt / steps);
      let hit = false;
      for (const e of enemies) if (e.alive && e.m.visible && a.pos.distanceTo(e.pos.clone().setY(e.pos.y + (e.type === 'brute' ? 1.6 : 0.9))) < e.d.r + 0.4) { damageEnemy(e, 14, a.pos.clone().sub(a.vel)); hit = true; break; }
      if (!hit && S.boss.active && S.boss.alive) {
        if (a.pos.distanceTo(S.boss.eyeWorld) < 1.6 && S.boss.eyeOpen > 0.5) { S.boss.stunHit(); hit = true; }
        else if (a.pos.distanceTo(S.boss.core.position) < 4) { fn.damageBoss(4); emit(a.pos, 8, 0xffffff, 3, 0.3, 0.3); hit = true; }
      }
      if (!hit && hitBreakables(a.pos, 0.15, null, 2, a.pos.clone().sub(a.vel))) hit = true;
      if (hit) { scene.remove(a.m); arrows.splice(i, 1); break; }
      if (S.inShrine && S.inShrine.targets) { const tg = S.inShrine.targets.find((t) => !t.lit && t.m.position.distanceTo(a.pos) < 1.1); if (tg) { tg.lit = true; tg.m.material.color.set(0xffd36b); audio.sfx('chest'); emit(a.pos, 16, 0xffd36b, 3, 0.5, 0.3); toast(`靶心命中（${S.inShrine.targets.filter((t) => t.lit).length}/3）`); scene.remove(a.m); arrows.splice(i, 1); break; } }
      if (pointSolid(a.pos.x, a.pos.y, a.pos.z)) { a.stuck = true; a.life = 6; audio.sfx('thunk'); break; }
    }
    if (!a.stuck) a.m.lookAt(a.pos.clone().add(a.vel));
  }
}

// ---------- abilities (织光手甲) ----------
const ABIL = [
  { name: '光索', cost: 20, desc: '向准星处射出光索，将自己拉过去。可以拉上较高的平台边缘。' },
  { name: '星砂构筑', cost: 25, desc: '在准星处凝出一块星砂踏台；在空中对着天空使用则会出现在脚下。最多同时存在 3 块。' },
  { name: '风铃', cost: 35, desc: '在脚下唤起上升气流，把你托上高空，之后可以展开叶翼滑翔。' },
];
let abilWas = false; S.abilAiming = false;
const blocks = [];
const blockMat = new THREE.MeshToonMaterial({ color: 0x8fe8ff, gradientMap: gradTex, emissive: 0x1d5f7a, transparent: true, opacity: 0.92 });
const ghost = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 3), new THREE.MeshBasicMaterial({ color: 0x8fe8ff, transparent: true, opacity: 0.3, depthWrite: false })); ghost.visible = false; scene.add(ghost);
const ring = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.08, 6, 24), new THREE.MeshBasicMaterial({ color: 0x7fe0ff })); ring.visible = false; scene.add(ring);
const rope = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0x9ff0ff })); rope.visible = false; rope.frustumCulled = false; scene.add(rope);
function abilRay() { const o = camera.position.clone().addScaledVector(camFwd, Math.max(1, cam.dist - 0.5)); return raycast(o, camFwd, 44); }
function blockSpot() {
  const h = abilRay();
  const airborne = P.state === 'air' || P.state === 'glide';
  if (airborne && (!h || h.point.y < P.pos.y - 2.5) && cam.pitch > 0.5) return new THREE.Vector3(P.pos.x, P.pos.y - 1.25, P.pos.z);
  if (h && h.point.distanceTo(P.pos) < 30) {
    if (h.normal.y > 0.6) return new THREE.Vector3(h.point.x, h.point.y, h.point.z);
    const p = h.point.clone().addScaledVector(h.normal, 1.7); p.y = groundAt(p.x, p.z, p.y + 0.5).h; return p;
  }
  if (P.state === 'air' || P.state === 'glide') return new THREE.Vector3(P.pos.x, P.pos.y - 1.25, P.pos.z);
  return null;
}
function updateAbility(dt) {
  if (S.wheel) { cycleAbil(S.wheel > 0 ? 1 : -1); S.wheel = 0; }
  if (tap('Digit1')) selAbil(0); if (tap('Digit2')) selAbil(1); if (tap('Digit3')) selAbil(2);
  if (act.abilCycle()) cycleAbil(1);
  const held = act.abilHeld() && P.abil[P.sel] && ['ground', 'air', 'glide', 'climb', 'swim'].includes(P.state);
  S.abilAiming = held && P.sel !== 2;
  ghost.visible = ring.visible = false;
  if (held && P.sel === 1) { const s = blockSpot(); if (s) { ghost.visible = true; ghost.position.set(s.x, s.y + 0.6, s.z); } }
  if (held && P.sel === 0) { const h = abilRay(); if (h) { ring.visible = true; ring.position.copy(h.point); ring.lookAt(h.point.clone().add(h.normal)); } }
  if (!held && abilWas && P.abil[P.sel]) useAbility();
  abilWas = held;
  // blocks lifetime
  for (let i = blocks.length - 1; i >= 0; i--) { const b = blocks[i]; b.t -= dt; if (b.t < 3) b.m.material.opacity = 0.3 + 0.6 * Math.abs(Math.sin(b.t * 8)); if (b.t <= 0) removeBlock(b); }
  // rope visual
  if (P.state === 'zip') { rope.visible = true; const a = rope.geometry.attributes.position; a.setXYZ(0, P.pos.x, P.pos.y + 1.2, P.pos.z); a.setXYZ(1, P.zip.to.x, P.zip.to.y, P.zip.to.z); a.needsUpdate = true; } else rope.visible = false;
  // temp updrafts
  for (let i = updrafts.length - 1; i >= 0; i--) { const u = updrafts[i]; if (u.life !== undefined) { u.life -= dt; u.mesh.material.opacity = Math.min(1, u.life); if (u.life <= 0) { scene.remove(u.mesh); updrafts.splice(i, 1); } } }
  // shrine plate
  if (S.inShrine && S.inShrine.plate && !S.inShrine.gateOpen) {
    const pl = S.inShrine.plate; for (const b of blocks) if (Math.abs(b.x - pl.x) < 2.6 && Math.abs(b.z - pl.z) < 2.6 && b.y < 0.6) { fn.openGate(S.inShrine); break; }
  }
}
function removeBlock(b) { scene.remove(b.m); remCol(b.col); S.phys.remStatic(b.col); for (const c of crates) c.body.wakeUp(); blocks.splice(blocks.indexOf(b), 1); emit(new THREE.Vector3(b.x, b.y + 0.6, b.z), 14, 0x8fe8ff, 3, 0.6, 0.4, -1, 2); }
function selAbil(i) { if (P.abil[i]) { P.sel = i; audio.sfx('tick'); } }
function cycleAbil(d) { for (let k = 1; k <= 3; k++) { const i = (P.sel + d * k + 9) % 3; if (P.abil[i]) { P.sel = i; audio.sfx('tick'); return; } } }
function useAbility() {
  const A = ABIL[P.sel];
  if (P.en < A.cost) { toast('手甲灵能不足'); return; }
  if (P.sel === 0) {
    const h = abilRay(); if (!h || h.point.distanceTo(P.pos) > 42) { toast('光索够不到那里'); return; }
    P.en -= A.cost; P.state = 'zip'; P.climb = null; P.zip = { to: h.point.clone(), normal: h.normal.clone(), col: h.col, t: 0 }; audio.sfx('zip');
    emit(P.pos.clone().setY(P.pos.y + 1), 10, 0x9ff0ff, 3, 0.4, 0.3);
  } else if (P.sel === 1) {
    const s = blockSpot(); if (!s) { toast('无法在那里构筑'); return; }
    P.en -= A.cost;
    if (blocks.length >= 3) removeBlock(blocks[0]);
    const m = new THREE.Mesh(new THREE.BoxGeometry(3, 1.2, 3), blockMat.clone()); m.castShadow = m.receiveShadow = true; m.position.set(s.x, s.y + 0.6, s.z); scene.add(m);
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), new THREE.LineBasicMaterial({ color: 0xffffff })); m.add(edges);
    const col = boxCol(s.x, s.y, s.z, 3, 1.2, 3, { temp: true });
    S.phys.addStatic(col);
    const b = { m, col, x: s.x, y: s.y, z: s.z, t: 45 }; blocks.push(b);
    if (Math.abs(P.pos.x - s.x) < 1.5 + RAD && Math.abs(P.pos.z - s.z) < 1.5 + RAD && P.pos.y < s.y + 1.2 && P.pos.y > s.y - 1.8) { P.pos.y = s.y + 1.2; if (P.state !== 'climb') { P.state = 'ground'; P.vel.y = 0; } }
    emit(m.position, 20, 0x8fe8ff, 4, 0.6, 0.4, 0, 2.5); audio.sfx('build');
  } else {
    P.en -= A.cost;
    const u = updraft(P.pos.x, P.pos.z, 2.4, P.pos.y + 30, true, P.pos.y - 1.5); u.life = 4.5; u.mesh.material = windMat.clone(); u.mesh.material.transparent = true;
    u.mesh.material.uniforms = windMat.uniforms;
    if (P.state === 'ground' || P.state === 'climb' || P.state === 'swim') { P.state = 'air'; P.vel.y = 14; P.climb = null; }
    emit(P.pos, 30, 0xbaffd8, 6, 0.8, 0.4, -4, 2); audio.sfx('wind');
  }
}

// ---------- boss 蚀心 ----------
Object.assign(fn, { damageBoss }); // called from earlier modules
const boss = (() => {
  const g = new THREE.Group(); scene.add(g); g.visible = false;
  const core = new THREE.Group(); g.add(core);
  const shellM = toon(0x2a2036);
  const shell = outline(mesh(new THREE.IcosahedronGeometry(3.2, 1), shellM), 1.04); core.add(shell);
  const cracks = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.25, 1)), new THREE.LineBasicMaterial({ color: 0xc47bff })); core.add(cracks);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffb030 });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), eyeM); eye.position.z = -2.75; core.add(eye);
  const lidT = mesh(new THREE.SphereGeometry(1.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), shellM), lidB = mesh(new THREE.SphereGeometry(1.35, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellM);
  lidT.position.z = lidB.position.z = -2.65; core.add(lidT, lidB);
  const spikes = new THREE.Group(); g.add(spikes);
  for (let i = 0; i < 8; i++) { const s = outline(mesh(new THREE.ConeGeometry(0.6, 3, 5), toon(0x3d2c55))); const a = i / 8 * Math.PI * 2; s.position.set(Math.cos(a) * 6, 0, Math.sin(a) * 6); s.rotation.z = Math.PI / 2; s.rotation.y = -a; spikes.add(s); }
  const B = { g, core, eye, eyeM, lidT, lidB, spikes, active: false, alive: true, hp: 320, maxHp: 320, t: 0, phase: 'float', eyeOpen: 0, stun: 0, atk: 0, eyeWorld: new THREE.Vector3(), minions: [] };
  B.home = new THREE.Vector3(CROWN.x, CROWN.y + 9, CROWN.z);
  core.position.copy(B.home);
  B.stunHit = () => { B.stun = 6; B.eyeOpen = 0; audio.sfx('stun'); emit(B.eyeWorld, 30, 0xffd36b, 6, 0.8, 0.5); toast('蚀心失去平衡坠落了——快攻击！'); };
  return B;
})(); S.boss = boss; // read by earlier modules
function damageBoss(d) {
  boss.hp -= d; showDmg(boss.core.position.clone().setY(boss.core.position.y + 4), Math.round(d)); audio.sfx('hit');
  if (boss.hp <= 0 && boss.alive) { boss.alive = false; bossDefeated(); }
}
function updateBoss(dt) {
  const near = !S.inShrine && Q.main >= 2 && boss.alive && P.pos.distanceTo(boss.home) < 70 && P.pos.y > CROWN.y - 6;
  if (near && !boss.active) { boss.active = true; boss.g.visible = true; boss.hp = boss.maxHp; $('#bossbar').classList.remove('hide'); audio.mood = 'boss'; toast('蚀心苏醒了！'); if (!Q.bossIntro) { Q.bossIntro = 1; fn.say([{ n: '萤', t: '那就是蚀心……它的眼睛睁开时，用箭射它！它坠落后就用剑狠狠攻击！' }]); } }
  if (boss.active && (!near && boss.alive)) { if (P.pos.distanceTo(boss.home) > 110 || P.pos.y < CROWN.y - 30) { boss.active = false; boss.g.visible = false; $('#bossbar').classList.add('hide'); audio.mood = null; boss.minions.forEach((m) => { m.alive = false; m.m.visible = false; }); } }
  if (!boss.active) return;
  const B = boss; B.t += dt;
  B.spikes.rotation.y += dt * (B.hp < B.maxHp / 2 ? 1.4 : 0.8); B.spikes.position.copy(B.core.position);
  const pp = P.pos.clone().setY(P.pos.y + 1);
  if (B.stun > 0) {
    B.stun -= dt; const gy = CROWN.y + 3.2; B.core.position.y = lerp(B.core.position.y, gy, dt * 5); B.core.rotation.z = Math.sin(B.t * 6) * 0.15;
    B.eyeM.color.setHex(0xff6060); if (B.stun <= 0) B.atk = 1.5;
  } else {
    B.eyeM.color.setHex(0xffb030);
    const a = B.t * 0.35; const tgt = new THREE.Vector3(B.home.x + Math.cos(a) * 14, B.home.y + Math.sin(B.t * 1.3) * 1.5 + 3, B.home.z + Math.sin(a) * 14);
    B.core.position.lerp(tgt, dt * 1.2);
    const look = Math.atan2(-(pp.x - B.core.position.x), -(pp.z - B.core.position.z)); B.core.rotation.y += angDiff(B.core.rotation.y, look) * dt * 3; B.core.rotation.z *= 0.9;
    B.atk -= dt;
    const cycle = B.t % 9; B.eyeOpen = lerp(B.eyeOpen, cycle > 5.5 && cycle < 8.5 ? 1 : 0, dt * 6);
    if (B.atk <= 0) {
      const r = rand(); const rage = B.hp < B.maxHp / 2;
      if (r < 0.55) { const n = rage ? 5 : 3; for (let i = 0; i < n; i++) setTimeout(() => B.active && enemyShoot(B.core.position.clone(), P.pos.clone().add(new THREE.Vector3(rr(-2, 2), 1, rr(-2, 2))), 22, 4, true), i * 260); B.atk = rage ? 2.2 : 3; audio.sfx('boom'); }
      else if (r < 0.8 && B.minions.filter((m) => m.alive).length < 3) { for (let i = 0; i < 2; i++) { const a2 = rand() * 6.28; const e = spawnEnemy('mist', CROWN.x + Math.cos(a2) * 20, CROWN.z + Math.sin(a2) * 20, CROWN.y); e.state = 'chase'; e.home = new THREE.Vector3(CROWN.x, CROWN.y, CROWN.z); B.minions.push(e); emit(e.pos, 30, 0x9a6ad0, 5, 1, 0.6, -2, 1.5); } B.atk = 4; toast('蚀心召唤了雾傀'); }
      else { B.slam = 1.2; B.atk = 3.5; }
    }
    if (B.slam > 0) { B.slam -= dt; B.core.position.lerp(new THREE.Vector3(pp.x, pp.y + 9, pp.z), dt * 2); if (B.slam <= 0) { B.core.position.y = CROWN.y + 3.5; cam.shake = 0.5; emit(B.core.position.clone().setY(CROWN.y + 0.3), 50, 0xa060ff, 10, 0.8, 0.7, 4, 3); audio.sfx('slam'); if (B.core.position.distanceTo(pp) < 6.5) hurt(8, B.core.position); } }
  }
  B.lidT.rotation.x = -B.eyeOpen * 1.3; B.lidB.rotation.x = B.eyeOpen * 1.3;
  B.eye.getWorldPosition(B.eyeWorld);
  if (B.core.position.distanceTo(pp) < 4.2) hurt(4, B.core.position);
  $('#bossbar i').style.width = (Math.max(0, B.hp) / B.maxHp * 100) + '%';
}
function bossDefeated() {
  boss.g.visible = false; $('#bossbar').classList.add('hide'); audio.mood = null; boss.active = false;
  for (const m of boss.minions) if (m.alive) killEnemy(m);
  for (let i = 0; i < 6; i++) setTimeout(() => emit(boss.core.position, 60, [0xffd36b, 0xc47bff, 0xffffff][i % 3], 12, 1.5, 0.8, 1, 3), i * 300);
  Q.main = 3; fn.saveGame(); audio.sfx('fanfare');
  setTimeout(() => fn.story([
    '蚀心碎裂的瞬间，一道金色的光从天轴之冠直贯云霄。',
    '断裂的天轴开始自行生长，一节一节地，重新连起了大地与天空。灰紫色的雾在晨光里退散。',
    '晨钟村的钟，时隔许久再次响起。墨衡站在钟楼下，抬头望着你从天空落下的方向。',
    '苍垣的旅途并未结束——浮岛上还有未开的宝箱，大地上还有未尝的料理。\n\n—— 感谢游玩《天轴回响》 ——',
  ], () => toast('你可以继续自由探索这个世界')), 2200);
}

// ---------- NPCs & dialogue ----------
Object.assign(fn, { say }); // called from earlier modules
const npcs = [];
function makeNPC(name, x, z, look, talk) {
  const y = groundAt(x, z, 999).h; const h = buildSkinned({ scarf: !!look.accent, ...look }); const g = h.root; g.position.set(x, y, z); scene.add(g);
  if (look.cane) { const cn = mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.95, 8), toon(0x6b4a2e)); cn.position.set(0, -0.4, 0.04); h.bones.handR.add(cn); }
  const n = { name, g, h, pos: new THREE.Vector3(x, y, z), talk, blend: new ClipBlend(h), ph: Math.random() * 10 };
  addCol({ t: 'cyl', x, z, r: 0.38, y0: y, y1: y + 1.7, climb: false, noStand: true, noCam: true });
  addBlob(() => n.pos, 0.4);
  npcs.push(n);
  interactables.push({ pos: n.pos, r: 2.8, label: '与' + name + '交谈', act: () => { g.lookAt(P.pos.x, y, P.pos.z); g.rotateY(Math.PI); talk(); } });
  return n;
}
function say(lines, cb) { dlg.q = lines.slice(); dlg.cb = cb; dlg.open = true; $('#dialog').classList.remove('hide'); nextLine(); }
function nextLine() {
  const L = dlg.q.shift();
  if (!L) { dlg.open = false; $('#dialog').classList.add('hide'); const cb = dlg.cb; dlg.cb = null; cb && cb(); return; }
  $('#dialog .nm').textContent = L.n || ''; dlg.full = L.t; dlg.typing = 0; dlg.cur = L;
  const ch = $('#dialog .ch'); ch.innerHTML = '';
  if (L.c) L.c.forEach(([t, f], i) => { const b = document.createElement('button'); b.className = 'btn' + (i === 0 ? ' sel' : ''); b.textContent = t; b.onclick = (ev) => { ev.stopPropagation(); dlg.q = []; dlg.cb = null; $('#dialog').classList.add('hide'); dlg.open = false; f(); }; ch.appendChild(b); });
  $('#dialog .nx').style.display = L.c ? 'none' : '';
}
function dlgAdvance() {
  if (!dlg.open) return;
  if (dlg.typing < dlg.full.length) { dlg.typing = dlg.full.length; return; }
  if (dlg.cur && dlg.cur.c) return;
  nextLine();
}
$('#dialog').addEventListener('click', dlgAdvance);
function updateDialog(dt) {
  if (!dlg.open) return;
  dlg.typing = Math.min(dlg.full.length, dlg.typing + dt * 40);
  $('#dialog .tx').textContent = dlg.full.slice(0, Math.floor(dlg.typing));
  if (tap('KeyE') || tap('Space') || tap('Enter') || pbt(0) || pbt(3)) {
    if (dlg.cur && dlg.cur.c && dlg.typing >= dlg.full.length) { const b = $('#dialog .ch .btn.sel') || $('#dialog .ch .btn'); b && b.click(); }
    else dlgAdvance();
  }
  if (dlg.cur && dlg.cur.c && (tap('ArrowDown') || tap('ArrowUp') || tap('KeyW') || tap('KeyS') || pbt(12) || pbt(13))) {
    const bs = [...document.querySelectorAll('#dialog .ch .btn')]; let i = bs.findIndex((b) => b.classList.contains('sel')); bs[i]?.classList.remove('sel'); i = (i + ((tap('ArrowUp') || tap('KeyW') || pbt(12)) ? -1 : 1) + bs.length) % bs.length; bs[i].classList.add('sel');
  }
}

const MO = '墨衡', AP = '阿朴', XI = '汐';
makeNPC(MO, -56, 147, { coat: 0x5a4a7a, coat2: 0x463a60, hair: 0xd8d4cc, hairStyle: 'short', beard: true, hat: 'cap', hatCol: 0x3a2a4a, accent: 0xc9a24b, pants: 0x3a3440, cane: true, height: 1.6, eye: 0x4a3a2a }, () => {
  if (Q.main === 0) {
    say([
      { n: MO, t: '岚！你总算醒了。整整七天，钟声一次也没响过。' },
      { n: MO, t: '那一夜天轴崩裂，碎片坠向四方，雾蚀从裂隙里涌出来，把野兽都变成了雾傀。' },
      { n: MO, t: '你手上那只手甲……是先民的「织光手甲」。它是在你昏迷时自己缠上去的。看来它选中了你。' },
      { n: MO, t: '天轴的力量化作了四处「回响试炼」，分散在苍垣各地。每通过一处，手甲就会记起一种力量。' },
      { n: MO, t: '等四处试炼的灯标都亮起，广场中央的天风之柱就会重新升起，把你送上天轴之冠——蚀心就盘踞在那里。' },
      { n: MO, t: '先去村子南边的「光索之试」吧。路上饿了就用篝火做点吃的。还有，跟着那只发光的小猫头鹰走，它叫萤，会给你提示。' },
    ], () => { Q.main = 1; toast('新任务：完成四处回响试炼'); fn.saveGame(); });
  } else if (Q.main === 1) {
    const n = mainDone();
    say([{ n: MO, t: `已经亮了 ${n} 处灯标了。还剩 ${4 - n} 处。打开地图（M）可以看到试炼的位置。` }, { n: MO, t: '对了，攀爬会消耗精力，精力耗尽前记得找个落脚点。料理里的金叶草能帮你恢复精力。' }]);
  } else if (Q.main === 2) say([{ n: MO, t: '天风之柱已经升起了！从广场中央乘风而上，去天轴之冠吧。孩子，小心。' }]);
  else say([{ n: MO, t: '钟声又响了。……谢谢你，岚。' }]);
});
makeNPC(AP, -44, 134, { coat: 0xb5733b, coat2: 0x8a5228, hair: 0x2a2220, hairStyle: 'short', hat: 'wide', hatCol: 0x5a7a4a, accent: 0xe9d36b, pack: true, height: 1.82, eye: 0x3a2a1a }, () => {
  say([{ n: AP, t: '走过路过！旅途用品应有尽有——好吧，其实只有箭。', c: [
    ['买 10 支箭（3 雾晶）', () => { if (P.inv.cryst >= 3) { P.inv.cryst -= 3; P.arrows += 10; toast('获得 箭 ×10'); audio.sfx('coin'); } else say([{ n: AP, t: '雾晶不够哦。打倒雾傀就能拿到。' }]); }],
    ['卖出 雾傀角（每个换 1 雾晶）', () => { const n = P.inv.horn; if (n) { P.inv.horn = 0; P.inv.cryst += n; toast(`卖出 雾傀角 ×${n}`); audio.sfx('coin'); } else say([{ n: AP, t: '你身上没有雾傀角呢。' }]); }],
    ['随便看看', () => say([{ n: AP, t: '听说东边和林子里的风塔能把人送上浮岛，岛上有先民留下的宝箱。' }])],
  ] }]);
});
{ // lake hut
  const g = new THREE.Group(); scene.add(g); const y = groundAt(108, 72, 999).h - 0.3;
  sbox(g, 105, y, 70, 5, 3.4, 4.5, toon(0xc9b28a)); const r = mesh(new THREE.ConeGeometry(4.2, 2.2, 4), ROOF2); r.rotation.y = Math.PI / 4; r.position.set(105, y + 4.5, 70); g.add(r);
  for (let i = 0; i < 5; i++) sbox(g, 124 + i * 2, -1.2, 92 + i * 1.6, 2.2, 1.4, 1.4, WOOD);
}
makeNPC(XI, 114, 79, { coat: 0xf2efe6, coat2: 0xdcd6c6, dress: 0x3f8fb0, hair: 0x1f2a3a, hairStyle: 'long', accent: 0xff8a7a, height: 1.6, eye: 0x2a5a9a }, () => {
  if (Q.shroom === 0) say([{ n: XI, t: '你好呀，旅人。我在镜湖边等爷爷回来，想给他煮一锅菌菇汤……可是林子里到处都是雾傀。' }, { n: XI, t: '你能帮我采 5 个「林菌」吗？苔语林里很多。我会把爷爷的旧剑送给你！', c: [['好，交给我', () => { Q.shroom = 1; toast('新任务：为汐采集 5 个林菌'); }], ['下次吧', () => {}]] }]);
  else if (Q.shroom === 1) {
    if (P.inv.mush >= 5) say([{ n: XI, t: '哇，是新鲜的林菌！谢谢你！这把「青岚刃」是爷爷年轻时用的，比普通的剑锋利多了。' }], () => { P.inv.mush -= 5; Q.shroom = 2; if (!P.weapons.includes('gale')) P.weapons.push('gale'); P.weapon = 'gale'; toast('获得 青岚刃（已装备）'); audio.sfx('fanfare'); fn.saveGame(); });
    else say([{ n: XI, t: `还差 ${5 - P.inv.mush} 个林菌。苔语林在村子的西边。` }]);
  } else say([{ n: XI, t: '湖面又能映出天空了。你看，云在动呢。' }]);
});

// ---------- items / cooking ----------
Object.assign(fn, { addItem, openCook, openChest }); // called from earlier modules
function addItem(k, n) { P.inv[k] = (P.inv[k] || 0) + n; toast(`获得 ${ITEMS[k].name} ×${n}`); audio.sfx('pickup'); }
const FOODS = { goldsoup: { name: '金叶养神汤', heal: 4, stam: 100 } };
function cookResult(sel) {
  if (!sel.length) return null;
  const cnt = {}; sel.forEach((k) => (cnt[k] = (cnt[k] || 0) + 1));
  const foodIng = sel.filter((k) => ITEMS[k].food);
  if (!foodIng.length) return { name: '可疑的黑块', heal: 1, desc: '……还是别多想它是什么做的了。' };
  let heal = foodIng.reduce((s, k) => s + ITEMS[k].heal * 2, 0), stam = foodIng.reduce((s, k) => s + (ITEMS[k].stam || 0), 0), atk = foodIng.some((k) => k === 'pepper');
  const kinds = Object.keys(cnt).filter((k) => ITEMS[k].food);
  let name;
  if (kinds.length >= 3) name = '山野什锦饭';
  else if (cnt.pepper) name = kinds.length > 1 ? '火椒烩菜' : '烈焰炒椒';
  else if (cnt.gold) name = '金叶养神汤';
  else if (cnt.lotus) name = '霜莲甜羹';
  else if (cnt.mush && cnt.apple) name = '果香菌菇煲';
  else if (cnt.mush) name = '香煎林菌';
  else name = '烤红果';
  if (sel.some((k) => !ITEMS[k].food)) heal = Math.max(1, heal - 2);
  const r = { name, heal: Math.min(heal, 40), stam: Math.min(stam * 1.5, 100), atk: atk ? 60 * cnt.pepper : 0 };
  r.desc = foodDesc(r); return r;
}
function foodDesc(f) { const a = []; if (f.heal) a.push(`恢复 ${f.heal / 4} 颗心`); if (f.stam) a.push(`恢复 ${Math.round(f.stam)} 精力`); if (f.atk) a.push(`攻击提升 ${f.atk} 秒`); return a.join('，'); }
function eatFood(i) {
  const f = P.foods[i]; if (!f) return; P.foods.splice(i, 1);
  P.hp = Math.min(P.maxHp, P.hp + f.heal); if (f.stam) { P.st = Math.min(P.maxSt, P.st + f.stam); P.ex = false; } if (f.atk) P.atkBuff = f.atk;
  audio.sfx('eat'); toast(`吃下了 ${f.name}`);
}
function eatRaw(k) { const it = ITEMS[k]; if (!it.food || !P.inv[k]) return; P.inv[k]--; P.hp = Math.min(P.maxHp, P.hp + it.heal); if (it.stam) P.st = Math.min(P.maxSt, P.st + it.stam * 0.5); if (it.atk) P.atkBuff = 20; audio.sfx('eat'); toast(`生吃了 ${it.name}`); }
let cookSel = [], curFire = null;
function openCook(cf) { curFire = cf; cookSel = []; $('#cook').classList.remove('hide'); unlockPointer(); renderCook(); P.lastSafe.set(cf.x + 2, cf.y, cf.z + 2); Q.lastFire = campfires.indexOf(cf); }
function renderCook() {
  $('#cookpot').innerHTML = cookSel.length ? cookSel.map((k) => `<span>${ITEMS[k].name}</span>`).join('') : '<span style="opacity:.5">锅里还是空的</span>';
  const avail = Object.keys(P.inv).filter((k) => P.inv[k] - cookSel.filter((s) => s === k).length > 0);
  $('#cookinv').innerHTML = avail.length ? avail.map((k) => `<button class="item" data-k="${k}"><b>${ITEMS[k].name} ×${P.inv[k] - cookSel.filter((s) => s === k).length}</b><small>${ITEMS[k].desc}</small></button>`).join('') : '<div>没有食材了。去野外采集红果、林菌、金叶草吧。</div>';
  $('#cookinv').querySelectorAll('.item').forEach((b) => (b.onclick = () => { if (cookSel.length < 5) { cookSel.push(b.dataset.k); audio.sfx('tick'); renderCook(); } }));
}
$('#cookgo').onclick = () => { const r = cookResult(cookSel); if (!r) return; cookSel.forEach((k) => P.inv[k]--); cookSel = []; P.foods.push(r); audio.sfx('cook'); toast(`做好了「${r.name}」：${r.desc}`); emit(new THREE.Vector3(curFire.x, curFire.y + 1, curFire.z), 30, 0xffd36b, 3, 1, 0.4, -2); renderCook(); };
$('#cookclr').onclick = () => { cookSel = []; renderCook(); };
$('#rest').onclick = () => { closePanels(); fadeTo(() => { dayNight.t = 0.27; P.hp = P.maxHp; respawnEnemies(); toast('在篝火旁休息了一夜，体力完全恢复'); fn.saveGame(); }); };
function openChest(c) {
  P.crouchT = 0.6; P.yaw = Math.atan2(-(c.x - P.pos.x), -(c.z - P.pos.z));
  c.open = true; Q.opened.push(c.id); audio.sfx('chest'); emit(new THREE.Vector3(c.x, c.y + 1, c.z), 30, 0xffd36b, 4, 0.8, 0.4, -1);
  const L = c.loot;
  if (L.arrows) { P.arrows += L.arrows; toast(`获得 箭 ×${L.arrows}`); }
  if (L.cryst) addItem('cryst', L.cryst);
  if (L.weapon) { if (!P.weapons.includes(L.weapon)) P.weapons.push(L.weapon); toast(`获得 ${WEAPONS[L.weapon].name}！在背包中可以装备`); }
  if (L.food) { P.foods.push({ ...FOODS[L.food], desc: foodDesc(FOODS[L.food]) }); toast(`获得 ${FOODS[L.food].name}`); }
  if (L.seed) { P.maxSt += 20; P.st = P.maxSt; toast('获得 天风羽：精力上限提升！'); }
  fn.saveGame();
}

// ---------- shrine flow ----------
Object.assign(fn, { enterShrine, openGate, closeGate, checkCombatShrine, completeShrine }); // called from earlier modules
let savedOutside = null;
function enterShrine(s) {
  fadeTo(() => {
    savedOutside = new THREE.Vector3(s.x, s.y + 0.6, s.z + 6.5);
    S.inShrine = s; s.int.visible = true; P.pos.copy(s.start); P.vel.set(0, 0, 0); P.state = 'ground'; P.yaw = 0; cam.yaw = 0; cam.pitch = 0.25;
    sky.visible = clouds.visible = water.visible = grass.visible = false; scene.background = new THREE.Color(0x0b1218); scene.fog.near = 30; scene.fog.far = 140; scene.fog.color.set(0x0b1218);
    audio.mood = 'shrine';
    if (s.ability >= 0 && !P.abil[s.ability]) {
      P.abil[s.ability] = true; P.sel = s.ability;
      say([{ n: '回响', t: `「${s.name}」……织光手甲记起了「${ABIL[s.ability].name}」的力量。` }, { n: '萤', t: ABIL[s.ability].desc + (isTouch ? ' 按住「能」键瞄准，松开释放。' : ' 按住 Q 瞄准，松开释放。') }]);
    } else if (s.ability === -1 && !Q.shrines[3]) {
      say([{ n: '回响', t: '「战之试」——以你的剑证明你的意志。击败所有对手。' }]);
      enemies.filter((e) => e.shrine === s).forEach((e) => { scene.remove(e.m); e.alive = false; });
      for (const [t, x, z] of [['brute', 0, -18], ['mist', -8, -12], ['mist', 8, -12], ['archer', 0, -24]]) { const e = spawnEnemy(t, s.ox + x, z, 0); e.shrine = s; e.home = new THREE.Vector3(s.ox, 0, -10); e.state = 'alert'; }
    }
    if (s.mini) {
      const tips = { prism: '让光束抵达远处的接收环。靠近棱晶按交互键可以转动它的朝向。', mover: '踩着移动的浮台跳到对岸。掉下去会回到起点。', race: '踩下橙色机关后晶门只开 9 秒，冲刺跑过去！', target: '用弓箭射中三个靶心，晶门就会打开。', fan: '从高台跳下展开叶翼，借风扇的上升气流飞到对面。' };
      if (s.gate && !Q.shrines[s.id]) { s.passed = false; if (s.gateOpen) { s.gateOpen = false; const c = s.gate.userData.col; c.dead = false; addCol(c); s.gate.visible = true; } }
      if (s.targets) { s.targets.forEach((t) => { t.lit = Q.shrines[s.id]; t.m.material.color.set(t.lit ? 0xffd36b : 0xff7a5c); }); if (P.arrows < 6) { P.arrows = 6; toast('试炼为你准备了箭'); } }
      say([{ n: '回响', t: `「${s.name}」—— ${tips[s.mini]}` }]);
    }
    if (Q.shrines[s.id] && s.orb) s.orb.visible = true;
    if (s.gate && Q.shrines[s.id]) openGate(s);
  });
}
function exitShrine() {
  if (!S.inShrine) return; const s = S.inShrine;
  fadeTo(() => {
    s.int.visible = false; S.inShrine = null; P.pos.copy(savedOutside); P.vel.set(0, 0, 0); P.state = 'ground'; cam.yaw = 0;
    sky.visible = clouds.visible = water.visible = grass.visible = true; scene.background = null; scene.fog.near = 120; scene.fog.far = 900;
    blocks.slice().forEach(removeBlock); audio.mood = null;
  });
}
function openGate(s, quiet) { if (s.gateOpen) return; s.gateOpen = true; remCol(s.gate.userData.col); s.gate.visible = false; if (s.plateMesh) s.plateMesh.material.color.set(0x7fe0c4); audio.sfx('gate'); if (!quiet) toast('晶门开启了'); }
function closeGate(s) { if (!s.gateOpen) return; s.gateOpen = false; const c = s.gate.userData.col; c.dead = false; addCol(c); s.gate.visible = true; if (s.plateMesh) s.plateMesh.material.color.set(0xffb347); audio.sfx('thunk'); toast('晶门关闭了'); }
function checkCombatShrine(s) { if (enemies.filter((e) => e.shrine === s && e.alive).length === 0) { s.orb.visible = true; toast('回响之核出现了'); audio.sfx('gate'); } }
function completeShrine(s) {
  const first = !Q.shrines[s.id];
  Q.shrines[s.id] = true; audio.sfx('fanfare'); emit(s.orbPos.clone().setY(s.orbPos.y + 1.6), 60, 0xffd36b, 6, 1.2, 0.5, -1);
  s.gem.material.color.set(0xffd36b); s.portal.material.color.set(0xffd36b); s.beam.visible = !s.mini;
  if (pillarGlow[s.id]) pillarGlow[s.id].material.color.set(0xffd36b);
  if (first && s.mini) {
    Q.seals = (Q.seals || 0) + 1;
    const ch = [['获得一颗新的心（生命上限 +1）', () => { P.maxHp += 4; P.hp = P.maxHp; toast('生命上限提升！'); fn.saveGame(); setTimeout(exitShrine, 600); }], ['获得天风羽（精力上限 +20）', () => { P.maxSt += 20; P.st = P.maxSt; toast('精力上限提升！'); fn.saveGame(); setTimeout(exitShrine, 600); }]];
    if (Q.seals % 4 === 0) say([{ n: '回响', t: `「${s.name}」已完成。四枚回响之印在手甲上共鸣……`, c: ch }]);
    else { say([{ n: '回响', t: `「${s.name}」已完成。获得回响之印（${Q.seals % 4} / 4）。` }], () => { fn.saveGame(); setTimeout(exitShrine, 400); }); }
  } else if (first) {
    say([{ n: '回响', t: `「${s.name}」已完成。远方的灯标亮起了。`, c: [['获得一颗新的心（生命上限 +1）', () => { P.maxHp += 4; P.hp = P.maxHp; toast('生命上限提升！'); after(); }], ['获得天风羽（精力上限 +20）', () => { P.maxSt += 20; P.st = P.maxSt; toast('精力上限提升！'); after(); }]] }]);
  } else exitShrine();
  function after() {
    const n = mainDone();
    if (n === 4 && Q.main < 2) { Q.main = 2; activateAxle(); setTimeout(() => say([{ n: '萤', t: '四处灯标全部亮起了！快看天轴遗址——天风之柱升起来了！' }]), 1400); }
    else toast(`已完成试炼 ${n} / 4`);
    fn.saveGame(); setTimeout(exitShrine, 600);
  }
}
function activateAxle() { AXLE_DRAFT.active = true; AXLE_DRAFT.mesh.visible = true; markers.find((m) => m.type === 'axle').label = '天风之柱'; }

// ---------- UI ----------
Object.assign(fn, { openMenu }); // called from earlier modules
const heartSVG = (f) => `<svg viewBox="0 0 24 24"><defs><clipPath id="hc${f}"><rect x="0" y="${24 - 24 * f}" width="24" height="24"/></clipPath></defs><path d="M12 2 L21 11 L12 22 L3 11Z" fill="rgba(0,0,0,.45)" stroke="#f2c66d" stroke-width="1.5"/><path d="M12 2 L21 11 L12 22 L3 11Z" fill="#ff6b5a" clip-path="url(#hc${f})"/><path d="M12 5 L17 11 L12 9Z" fill="rgba(255,255,255,.5)" clip-path="url(#hc${f})"/></svg>`;
let lastHud = '';
function renderHUD() { renderHUD1(); renderHUD2(); }
function renderHUD1() {
  const key = P.hp + '/' + P.maxHp;
  if (key !== lastHud) { lastHud = key; let h = ''; for (let i = 0; i < P.maxHp / 4; i++) h += heartSVG(clamp((P.hp - i * 4) / 4, 0, 1)); $('#hearts').innerHTML = h; }
  $('#energy i').style.width = P.en + '%';
  renderStam();
}
function renderStam() {
  const sp = P.pos.clone().setY(P.pos.y + 2.3).project(camera); const st = $('#stam');
  st.style.left = ((sp.x + 1) / 2 * VW()) + 'px'; st.style.top = ((1 - sp.y) / 2 * VH()) + 'px';
  st.style.opacity = P.st < P.maxSt - 0.5 ? 1 : 0; st.style.width = (64 * P.maxSt / 100) + 'px'; st.style.marginLeft = (-32 * P.maxSt / 100) + 'px';
  st.firstChild.style.width = (P.st / P.maxSt * 100) + '%'; st.classList.toggle('ex', P.ex);
}
function renderHUD2() {
  $('#cross').classList.toggle('hide', !(P.aim || S.abilAiming));
  const wp = WEAPONS[P.weapon];
  $('#weapon').innerHTML = `<b>${wp.name}</b><br>攻击 ${wp.dmg}${P.atkBuff > 0 ? ' <span style="color:#ff8a5c">▲ 火椒之力</span>' : ''}<br>箭 × ${P.arrows}　雾晶 × ${P.inv.cryst}`;
  // abilities
  const icons = ['<svg viewBox="0 0 24 24" fill="none" stroke="#9ff0ff" stroke-width="2"><path d="M4 20 L18 6"/><circle cx="19" cy="5" r="2.5"/><path d="M4 20 l3-1 -2-2z" fill="#9ff0ff"/></svg>', '<svg viewBox="0 0 24 24" fill="none" stroke="#9ff0ff" stroke-width="2"><path d="M3 15 L12 19 L21 15 L12 11Z"/><path d="M3 15 v-4 L12 7 L21 11 v4"/></svg>', '<svg viewBox="0 0 24 24" fill="none" stroke="#baffd8" stroke-width="2"><path d="M6 20 C4 14 10 12 8 6"/><path d="M12 21 C10 15 16 12 14 4"/><path d="M18 20 C16 14 20 12 19 8"/></svg>'];
  const ak = P.abil.map((a) => +a).join('') + P.sel;
  if ($('#ability').dataset.k !== ak) { $('#ability').dataset.k = ak; $('#ability').innerHTML = ABIL.map((a, i) => `<div class="ab ${P.sel === i ? 'on' : ''} ${P.abil[i] ? '' : 'lock'}" data-i="${i}"><kbd>${i + 1}</kbd>${icons[i]}<small>${a.name}</small></div>`).join(''); $('#ability').querySelectorAll('.ab').forEach((d) => d.addEventListener('pointerdown', (e) => { e.stopPropagation(); selAbil(+d.dataset.i); })); }
  // compass
  const items = [['北', 0], ['东', Math.PI / 2], ['南', Math.PI], ['西', -Math.PI / 2]].map(([t, a]) => ({ t, a, c: 'dir' }));
  const qt = questTarget();
  for (const m of markers) { if (m.type === 'fire' || m.type === 'town') continue; const d = Math.hypot(m.x - P.pos.x, m.z - P.pos.z); if (d > 260 || d < 4) continue; items.push({ t: m.type === 'shrine' ? (Q.shrines[m.s.id] ? '◆' : '◇') : '▲', a: Math.atan2(m.x - P.pos.x, -(m.z - P.pos.z)), c: 'mk' }); }
  if (qt) items.push({ t: '★', a: Math.atan2(qt.x - P.pos.x, -(qt.z - P.pos.z)), c: 'mk q' });
  const heading = Math.atan2(-Math.sin(cam.yaw), Math.cos(cam.yaw)) ; // facing angle measured from north (−z) clockwise
  const hd = heading;
  const W = $('#compass').clientWidth;
  $('#compass').innerHTML = items.map((it) => { const d = angDiff(hd, it.a); if (Math.abs(d) > 1.4) return ''; return `<span class="${it.c}" style="left:${W / 2 + d / 1.4 * W / 2}px">${it.t}</span>`; }).join('');
  // quest
  const qh = questText(); if ($('#quest')._h !== qh) { $('#quest')._h = qh; $('#quest').innerHTML = qh; }
}
function questTarget() {
  if (Q.main === 0) return { x: -56, z: 147 };
  if (Q.main === 1) { let best = null, bd = 1e9; for (const s of MAIN_SHRINES) if (!Q.shrines[s.id]) { const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z); if (d < bd) { bd = d; best = s; } } return best; }
  if (Q.main === 2) return P.pos.y > 200 ? { x: CROWN.x, z: CROWN.z } : { x: 0, z: 18 };
  return null;
}
function questText() {
  if (S.inShrine) return `<b>回响试炼 · ${S.inShrine.name}</b>找到并触碰回响之核<br><span style="opacity:.7">（暂停菜单中可离开试炼）</span>`;
  const n = mainDone();
  const m = ['<b>醒来</b>和钟楼下的墨衡谈谈', `<b>回响试炼</b>点亮四处灯标（${n}/4）`, '<b>登临天轴</b>乘天风之柱登上天轴之冠，击败蚀心', '<b>天轴回响</b>自由探索苍垣'][Q.main];
  return m + (Q.shroom === 1 ? `<br><br><b>汐的菌菇汤</b>采集林菌（${Math.min(P.inv.mush, 5)}/5）` : '');
}
function updateDmg(dt) { for (let i = dmgEls.length - 1; i >= 0; i--) { const e = dmgEls[i]; e.t -= dt; e.p.y += dt * 1.5; const s = e.p.clone().project(camera); e.d.style.left = ((s.x + 1) / 2 * VW()) + 'px'; e.d.style.top = ((1 - s.y) / 2 * VH()) + 'px'; e.d.style.opacity = e.t * 2; if (e.t <= 0 || s.z > 1) { e.d.remove(); dmgEls.splice(i, 1); } } }
let regionName = '';
const REGIONS = [[-60, 140, 60, '晨钟村', '钟声停歇的村落'], [0, 0, 40, '天轴遗址', '天与地曾经相连之处'], [170, 115, 95, '镜湖', '倒映天空的湖'], [260, 280, 170, '赤砂原', '风与沙的旷野'], [-280, 0, 160, '苔语林', '古木低语的森林'], [0, -320, 190, '霜脊山', '终年积雪的山脊']];
function updateRegion() {
  if (S.inShrine) return;
  let name = null, sub = '';
  if (P.pos.y > 120) { name = P.pos.y > 230 ? '天轴之冠' : '云上浮岛'; sub = '风之上的遗迹'; }
  else for (const [x, z, r, n, s] of REGIONS) if (Math.hypot(P.pos.x - x, P.pos.z - z) < r) { name = n; sub = s; break; }
  if (!name) name = '苍垣原野', sub = '辽阔的大地';
  if (name !== regionName) { regionName = name; const R = $('#region'); R.querySelector('b').textContent = name; R.querySelector('small').textContent = sub; R.classList.add('show'); clearTimeout(R._t); R._t = setTimeout(() => R.classList.remove('show'), 3200); if (!Q.visited[name]) Q.visited[name] = 1; }
}
let promptTarget = null;
function updateInteract() {
  promptTarget = null; let bd = 1e9;
  for (const it of interactables) { if (it.cond && !it.cond()) continue; const d = it.pos.distanceTo(P.pos); if (d < it.r && d < bd) { bd = d; promptTarget = it; } }
  // pickups
  let pk = null;
  if (!S.inShrine) for (const p of pickups) { if (p.taken) continue; const d = Math.abs(p.x - P.pos.x) + Math.abs(p.z - P.pos.z); if (d < 2.2 && Math.abs(p.y - P.pos.y) < 2 && d < bd) { bd = d; pk = p; } }
  const pr = $('#prompt');
  if ((promptTarget || pk) && P.state !== 'dead') { pr.classList.remove('hide'); pr.innerHTML = `<kbd>${isTouch ? '交' : 'E'}</kbd>` + (pk ? '采集 ' + ITEMS[pk.type].name : promptTarget.label); } else pr.classList.add('hide');
  if (S.touchBtns) {
    S.touchBtns.use.classList.toggle('hide', !(promptTarget || pk));
    S.touchBtns.abil.classList.toggle('hide', !P.abil.some(Boolean));
    S.touchBtns.aim.classList.toggle('idle', P.arrows <= 0 && !T.aim);
    const busy = P.state === 'climb' || P.state === 'glide' || P.state === 'swim';
    S.touchBtns.attack.classList.toggle('idle', busy && !T.aim);
    S.touchBtns.jump.textContent = P.state === 'climb' ? '蹬' : (P.state === 'air' || P.state === 'glide') ? '翔' : P.state === 'swim' ? '游' : '跳';
  }
  if (act.interact() && !dlg.open && (P.state === 'ground' || P.state === 'swim')) {
    if (pk) { P.crouchT = 0.45; P.lookAt = new THREE.Vector3(pk.x, pk.y, pk.z); pk.taken = true; pk.t = 300; setPickupVisible(pk, false); addItem(pk.type, 1); emit(new THREE.Vector3(pk.x, pk.y + 0.3, pk.z), 8, 0xffffff, 2, 0.5, 0.3, -1); }
    else if (promptTarget) promptTarget.act();
  }
}
function updatePickups(dt) { for (const p of pickups) if (p.taken) { p.t -= dt; if (p.t <= 0) { p.taken = false; setPickupVisible(p, true); } } }

// menus
let menuTab = 'inv';
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closePanels));
function openMenu(tab) { menuTab = tab; $('#menu').classList.remove('hide'); unlockPointer(); renderMenu(); }
function renderMenu() {
  const tabs = [['inv', '背包'], ['map', '地图'], ['quest', '任务'], ['sys', '系统']];
  $('#mtabs').innerHTML = tabs.map(([k, t]) => `<button class="${k === menuTab ? 'on' : ''}" data-t="${k}">${t}</button>`).join('');
  $('#mtabs').querySelectorAll('button').forEach((b) => (b.onclick = () => { menuTab = b.dataset.t; renderMenu(); }));
  const B = $('#mbody');
  if (menuTab === 'inv') {
    B.innerHTML = `<h2>料理</h2><div class="grid" id="fl">${P.foods.length ? P.foods.map((f, i) => `<button class="item" data-i="${i}"><b>${f.name}</b><small>${f.desc}</small></button>`).join('') : '<div style="opacity:.6">还没有料理。在篝火旁按 E 烹饪。</div>'}</div>
    <h2 style="margin-top:22px">食材与素材</h2><div class="grid" id="il">${Object.keys(P.inv).filter((k) => P.inv[k] > 0).map((k) => `<button class="item" data-k="${k}"><b>${ITEMS[k].name} ×${P.inv[k]}</b><small>${ITEMS[k].desc}${ITEMS[k].food ? '（点击生吃）' : ''}</small></button>`).join('') || '<div style="opacity:.6">空空如也</div>'}</div>
    <h2 style="margin-top:22px">武器</h2><div class="grid" id="wl">${P.weapons.map((w) => `<button class="item ${w === P.weapon ? 'sel' : ''}" data-w="${w}"><b>${WEAPONS[w].name}</b><small>攻击 ${WEAPONS[w].dmg} · ${WEAPONS[w].spd < 1 ? '沉重' : WEAPONS[w].spd > 1 ? '轻快' : '均衡'}${w === P.weapon ? ' · 已装备' : ''}</small></button>`).join('')}</div>
    <div style="margin-top:16px;opacity:.75">生命 ${P.hp / 4} / ${P.maxHp / 4} 心 · 精力上限 ${P.maxSt}</div>`;
    B.querySelectorAll('#fl .item').forEach((b) => (b.onclick = () => { eatFood(+b.dataset.i); renderMenu(); }));
    B.querySelectorAll('#il .item').forEach((b) => (b.onclick = () => { eatRaw(b.dataset.k); renderMenu(); }));
    B.querySelectorAll('#wl .item').forEach((b) => (b.onclick = () => { P.weapon = b.dataset.w; audio.sfx('tick'); renderMenu(); }));
  } else if (menuTab === 'map') {
    B.innerHTML = '<canvas id="mapc" width="720" height="720"></canvas><div style="margin-top:8px;opacity:.7;font-size:14px">◇ 未完成的试炼　◆ 已完成　▲ 风塔 / 遗迹　🔥 篝火　★ 当前目标</div>';
    drawMap($('#mapc'));
  } else if (menuTab === 'quest') {
    const n = mainDone();
    B.innerHTML = `<div class="qlist">
    <div class="${Q.main > 0 ? 'done' : ''}"><b>醒来</b><br>和晨钟村钟楼下的墨衡谈谈。</div>
    <div class="${Q.main > 1 ? 'done' : ''}"><b>回响试炼（${n}/4）</b><br>${MAIN_SHRINES.map((s) => (Q.shrines[s.id] ? '◆ ' : '◇ ') + s.name).join('　')}</div>
    <div><b>回响小试（${SHRINES.filter((s) => s.mini && Q.shrines[s.id]).length}/5）</b><br>${SHRINES.filter((s) => s.mini).map((s) => (Q.shrines[s.id] ? '◆ ' : '◇ ') + s.name).join('　')}<br>回响之印 ${Q.seals || 0} 枚（每 4 枚可换一次属性提升）</div>
    <div class="${Q.main > 2 ? 'done' : ''}"><b>登临天轴</b><br>四处灯标亮起后，乘天轴遗址的天风之柱登上天轴之冠，击败蚀心。</div>
    ${Q.shroom ? `<div class="${Q.shroom > 1 ? 'done' : ''}"><b>汐的菌菇汤</b><br>为镜湖边的汐采集 5 个林菌。</div>` : ''}
    <div><b>浮岛宝藏</b><br>乘风塔登上浮岛，寻找先民的宝箱（已开启 ${Q.opened.length} / ${chests.length}）。</div></div>`;
  } else {
    B.innerHTML = `<h2>暂停</h2><div class="row"><button class="btn" id="mres">继续游戏</button><button class="btn" id="msave">保存游戏</button>${S.inShrine ? '<button class="btn" id="mexit">离开试炼</button>' : ''}<button class="btn" id="mstuck">回到上一个安全点</button>${isTouch ? '<button class="btn" id="mrot">切换横屏</button>' : ''}</div>
    <div class="row">视角灵敏度 <input type="range" id="sens" min="0.0008" max="0.006" step="0.0002" value="${cam.sens}"></div>
    <div class="row">音量 <input type="range" id="vol" min="0" max="1" step="0.05" value="${audio.vol}"></div>
    <div class="row">画质 <button class="btn ${S.quality === 'low' ? 'sel' : ''}" data-q="low">流畅</button><button class="btn ${S.quality === 'high' ? 'sel' : ''}" data-q="high">精美</button></div>
    <h2 style="margin-top:18px;font-size:22px">操作</h2>${$('#keyhelp').innerHTML}${isTouch ? '<p>触屏：左侧拖动移动，摇杆拖出圈外即冲刺；右侧滑动转视角，双击右侧翻滚；右下大键攻击，周围小键为跳跃、能力、弓，靠近可交互物体时出现「交」键；右上 ☰ 展开背包、地图等。</p>' : ''}`;
    $('#mres').onclick = closePanels; $('#msave').onclick = () => { fn.saveGame(); toast('已保存'); };
    if ($('#mexit')) $('#mexit').onclick = () => { closePanels(); exitShrine(); };
    if ($('#mrot')) $('#mrot').onclick = () => { toggleLandscape(); closePanels(); };
    $('#mstuck').onclick = () => { closePanels(); if (S.inShrine) P.pos.copy(S.inShrine.start); else P.pos.copy(P.lastSafe); P.state = 'ground'; P.vel.set(0, 0, 0); };
    $('#sens').oninput = (e) => (cam.sens = +e.target.value); $('#vol').oninput = (e) => audio.setVol(+e.target.value);
    B.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { perf.userSet = true; S.renderScale = 1; fn.setQuality(b.dataset.q); renderMenu(); }));
  }
}
let mapImg = null;
function drawMap(cv) {
  const x = cv.getContext('2d'), S = cv.width;
  if (!mapImg) {
    mapImg = document.createElement('canvas'); mapImg.width = mapImg.height = NP; const c = mapImg.getContext('2d'); const id = c.createImageData(NP, NP); const col = terrain.geometry.attributes.color.array;
    const lin = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    for (let k = 0; k < NP * NP; k++) { const h = HT[k]; const sh = k % NP > 0 ? clamp(1 + (HT[k] - HT[k - 1]) * 0.08, 0.7, 1.3) : 1; let r = lin(col[k * 3]) * sh, g = lin(col[k * 3 + 1]) * sh, b = lin(col[k * 3 + 2]) * sh; if (h < SEA) { const d = clamp(-h / 20, 0, 1); r = lerp(110, 30, d); g = lerp(190, 100, d); b = lerp(200, 140, d); } id.data.set([r, g, b, 255], k * 4); }
    c.putImageData(id, 0, 0);
  }
  x.imageSmoothingEnabled = true; x.drawImage(mapImg, 0, 0, S, S);
  const tp = (wx, wz) => [(wx + WH) / (WH * 2) * S, (wz + WH) / (WH * 2) * S];
  x.font = '600 16px "Noto Sans SC",sans-serif'; x.textAlign = 'center';
  for (const m of markers) {
    const [px, py] = tp(m.x, m.z);
    const sym = m.type === 'shrine' ? (Q.shrines[m.s.id] ? '◆' : '◇') : m.type === 'fire' ? '🔥' : m.type === 'town' ? '⌂' : '▲';
    x.fillStyle = m.type === 'shrine' ? (Q.shrines[m.s.id] ? '#ffd36b' : '#7fe0ff') : '#fff'; x.strokeStyle = 'rgba(0,0,0,.7)'; x.lineWidth = 3;
    x.strokeText(sym, px, py + 6); x.fillText(sym, px, py + 6);
    if (m.type !== 'fire') { x.font = '13px "Noto Sans SC",sans-serif'; x.strokeText(m.label, px, py + 24); x.fillText(m.label, px, py + 24); x.font = '600 16px "Noto Sans SC",sans-serif'; }
  }
  for (const i of islands) { const [px, py] = tp(i.x, i.z); x.strokeStyle = 'rgba(255,255,255,.6)'; x.setLineDash([4, 4]); x.beginPath(); x.arc(px, py, i.r / (WH * 2) * S, 0, 7); x.stroke(); x.setLineDash([]); }
  const qt = questTarget(); if (qt) { const [px, py] = tp(qt.x, qt.z); x.fillStyle = '#ffd36b'; x.font = '700 22px sans-serif'; x.strokeText('★', px, py - 10); x.fillText('★', px, py - 10); }
  const pp = S.inShrine ? savedOutside : P.pos; const [px, py] = tp(pp.x, pp.z);
  x.save(); x.translate(px, py); x.rotate(-P.yaw); x.fillStyle = '#ff5a4a'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath(); x.fill(); x.stroke(); x.restore();
}

// ---------- audio (procedural) ----------
const audio = (() => {
  const A = { ctx: null, vol: 0.6, mood: null };
  let master, musicG, sfxG, rev, nextNote = 0, step = 0, padT = 0;
  A.init = () => {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    try { A.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (_) { return; }
    const c = A.ctx; master = c.createGain(); master.gain.value = A.vol; master.connect(c.destination);
    musicG = c.createGain(); musicG.gain.value = 0.32; sfxG = c.createGain(); sfxG.gain.value = 0.7;
    rev = c.createConvolver(); const len = c.sampleRate * 2.6, buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = buf.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
    rev.buffer = buf; const rg = c.createGain(); rg.gain.value = 0.45; rev.connect(rg); rg.connect(master);
    musicG.connect(master); musicG.connect(rev); sfxG.connect(master); sfxG.connect(rev);
    nextNote = c.currentTime + 0.3;
  };
  A.setVol = (v) => { A.vol = v; if (master) master.gain.value = v; };
  const tone = (f, t, dur, type = 'sine', g = 0.2, dest = musicG, attack = 0.01) => {
    const c = A.ctx, o = c.createOscillator(), e = c.createGain(); o.type = type; o.frequency.value = f;
    e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + attack); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(e); e.connect(dest); o.start(t); o.stop(t + dur + 0.05); return o;
  };
  const noise = (t, dur, g = 0.3, fq = 1200, type = 'bandpass', dest = sfxG) => {
    const c = A.ctx, n = c.createBufferSource(), b = c.createBuffer(1, c.sampleRate * dur, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; n.buffer = b;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = fq; const e = c.createGain(); e.gain.setValueAtTime(g, t); e.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f); f.connect(e); e.connect(dest); n.start(t); n.stop(t + dur);
  };
  const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const SCALES = { day: [62, 64, 66, 69, 71, 74, 76, 78, 81], night: [57, 60, 62, 64, 67, 69, 72, 74], shrine: [60, 62, 64, 66, 68, 70, 72, 76], boss: [50, 53, 55, 56, 58, 62, 65], combat: [57, 60, 62, 63, 64, 67, 69] };
  A.tick = () => {
    if (!A.ctx || A.ctx.state !== 'running') return;
    const c = A.ctx; const m = A.mood || (A.combat ? 'combat' : dayNight.night > 0.5 ? 'night' : 'day');
    const bpm = { day: 84, night: 60, shrine: 52, boss: 132, combat: 118 }[m]; const spb = 60 / bpm / 2;
    while (nextNote < c.currentTime + 0.2) {
      const sc = SCALES[m]; const t = nextNote;
      if (m === 'boss' || m === 'combat') {
        if (step % 2 === 0) tone(mtof(sc[0] - 12 + (step % 16 > 11 ? 3 : 0)), t, spb * 1.8, 'sawtooth', 0.07);
        if (step % 4 === 0) noise(t, 0.12, 0.25, 140, 'lowpass', musicG);
        if (step % 8 === 4) noise(t, 0.1, 0.15, 2500, 'bandpass', musicG);
        if (Math.random() < 0.35) tone(mtof(sc[(Math.random() * sc.length) | 0] + 12), t, spb * 2, 'square', 0.025);
      } else {
        const p = m === 'shrine' ? 0.28 : m === 'night' ? 0.3 : 0.45;
        if (Math.random() < p) { const n = sc[(Math.random() * sc.length) | 0]; tone(mtof(n), t, 2.2, 'triangle', 0.09); if (Math.random() < 0.3) tone(mtof(n + 12), t + spb, 1.6, 'sine', 0.05); }
        if (step % 16 === 0) { const root = sc[0] - 12 + [0, 5, -3, 7][(step / 16) % 4 | 0]; [0, 7, 12].forEach((iv) => tone(mtof(root + iv), t, spb * 16, 'sine', 0.035, musicG, 1.2)); }
      }
      nextNote += spb; step++;
    }
  };
  A.sfx = (k) => {
    if (!A.ctx || A.ctx.state !== 'running') return; const t = A.ctx.currentTime, S = sfxG;
    switch (k) {
      case 'swing': noise(t, 0.16, 0.25, 2200); break;
      case 'hit': noise(t, 0.08, 0.5, 800); tone(180, t, 0.12, 'square', 0.08, S); break;
      case 'jump': tone(420, t, 0.12, 'sine', 0.06, S); break;
      case 'land': noise(t, 0.1, 0.2, 300, 'lowpass'); break;
      case 'step': noise(t, 0.05, 0.06, 500, 'lowpass'); break;
      case 'stepRun': noise(t, 0.06, 0.1, 650, 'lowpass'); break;
      case 'glide': noise(t, 0.4, 0.2, 900); tone(660, t, 0.2, 'sine', 0.05, S); break;
      case 'fold': noise(t, 0.15, 0.15, 700); break;
      case 'roll': noise(t, 0.25, 0.15, 500); break;
      case 'hurt': tone(220, t, 0.25, 'sawtooth', 0.1, S); tone(160, t + 0.08, 0.25, 'sawtooth', 0.08, S); break;
      case 'pickup': tone(880, t, 0.15, 'sine', 0.1, S); tone(1320, t + 0.07, 0.25, 'sine', 0.08, S); break;
      case 'coin': tone(1046, t, 0.1, 'square', 0.05, S); tone(1568, t + 0.06, 0.2, 'square', 0.05, S); break;
      case 'tick': tone(1200, t, 0.05, 'sine', 0.05, S); break;
      case 'door': noise(t, 0.35, 0.12, 380, 'lowpass'); tone(140, t + 0.25, 0.12, 'triangle', 0.06, S); break;
      case 'shatter': noise(t, 0.35, 0.3, 2600); tone(1900, t, 0.08, 'triangle', 0.05, S); tone(2500, t + 0.05, 0.1, 'triangle', 0.04, S); break;
      case 'splinter': noise(t, 0.3, 0.3, 900, 'lowpass'); tone(110, t, 0.15, 'square', 0.05, S); break;
      case 'bow': noise(t, 0.12, 0.3, 1600); tone(300, t, 0.1, 'triangle', 0.08, S); break;
      case 'thunk': noise(t, 0.06, 0.3, 400); break;
      case 'zip': tone(600, t, 0.3, 'sawtooth', 0.04, S).frequency.exponentialRampToValueAtTime(1800, t + 0.3); break;
      case 'build': [523, 659, 784].forEach((f, i) => tone(f, t + i * 0.05, 0.4, 'triangle', 0.07, S)); break;
      case 'wind': noise(t, 1.2, 0.3, 500); tone(880, t, 1, 'sine', 0.04, S); break;
      case 'alert': tone(990, t, 0.1, 'square', 0.05, S); tone(1320, t + 0.1, 0.15, 'square', 0.05, S); break;
      case 'poof': noise(t, 0.4, 0.3, 600); break;
      case 'slam': noise(t, 0.5, 0.6, 120, 'lowpass'); break;
      case 'boom': noise(t, 0.6, 0.4, 200, 'lowpass'); break;
      case 'splash': noise(t, 0.5, 0.35, 1500); break;
      case 'chest': [523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.1, 0.6, 'triangle', 0.08, S)); break;
      case 'gate': tone(196, t, 1.2, 'sine', 0.15, S); tone(294, t + 0.2, 1, 'sine', 0.1, S); break;
      case 'stun': tone(1400, t, 0.4, 'square', 0.06, S); noise(t, 0.3, 0.4, 3000); break;
      case 'eat': noise(t, 0.08, 0.2, 900); noise(t + 0.15, 0.08, 0.2, 900); break;
      case 'cook': [392, 523, 659, 784, 1046].forEach((f, i) => tone(f, t + i * 0.08, 0.5, 'triangle', 0.07, S)); break;
      case 'fanfare': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => tone(f, t + i * 0.13, 0.8, 'triangle', 0.09, S)); break;
    }
  };
  return A;
})();

// ---------- day / night ----------
const C = (h) => new THREE.Color(h);
const SKY_KEYS = [ // t, top, hor, sunCol, light
  [0.0, C(0x070b1c), C(0x1a2340), C(0x000000), 0.18],
  [0.22, C(0x1c2a55), C(0xe58a5c), C(0xff9a50), 0.5],
  [0.3, C(0x3f86d1), C(0xbfe2f0), C(0xfff0d0), 1],
  [0.5, C(0x2f7fd6), C(0xc8e8f4), C(0xffffff), 1.05],
  [0.7, C(0x3f86d1), C(0xbfe2f0), C(0xfff0d0), 1],
  [0.78, C(0x2c2f6a), C(0xf08a50), C(0xff8040), 0.55],
  [0.86, C(0x070b1c), C(0x1a2340), C(0x000000), 0.18],
  [1.0, C(0x070b1c), C(0x1a2340), C(0x000000), 0.18],
];
function updateDay(dt) {
  dayNight.t = (dayNight.t + dt / dayNight.len) % 1; const t = dayNight.t;
  let i = 0; while (SKY_KEYS[i + 1][0] < t) i++; const a = SKY_KEYS[i], b = SKY_KEYS[i + 1], k = (t - a[0]) / (b[0] - a[0]);
  skyU.top.value.copy(a[1]).lerp(b[1], k); skyU.hor.value.copy(a[2]).lerp(b[2], k); skyU.bot.value.copy(skyU.hor.value).multiplyScalar(0.6); skyU.sunCol.value.copy(a[3]).lerp(b[3], k);
  const L = lerp(a[4], b[4], k); dayNight.night = clamp(1 - (L - 0.18) / 0.5, 0, 1); skyU.night.value = dayNight.night;
  const ang = (t - 0.25) * Math.PI * 2; const sd = new THREE.Vector3(Math.cos(ang) * 0.8, Math.sin(ang), 0.45).normalize();
  skyU.sunDir.value.copy(sd); leafSun.value.copy(sd); { const cu = clouds.userData.mat.uniforms; cu.sunDir.value.copy(sd); cu.sunCol.value.copy(skyU.sunCol.value); cu.skyHor.value.copy(skyU.hor.value); cu.skyTop.value.copy(skyU.top.value); cu.night.value = dayNight.night; } waterU.sunDir.value.copy(sd); waterU.skyTop.value.copy(skyU.top.value); waterU.skyHor.value.copy(skyU.hor.value); waterU.sunCol.value.copy(skyU.sunCol.value);
  const lightDir = sd.y > 0 ? sd : sd.clone().negate(); // moon
  sun.position.copy(P.pos).addScaledVector(lightDir, 200); sun.target.position.copy(P.pos);
  sun.intensity = sd.y > 0 ? 2.3 * L : 0.5; sun.color.copy(sd.y > 0 ? skyU.sunCol.value : C(0x9fb4ff)).lerp(C(0xffffff), 0.4);
  hemi.intensity = 0.35 + 0.65 * L; hemi.color.copy(skyU.hor.value).lerp(C(0xffffff), 0.5);
  if (!S.inShrine) scene.fog.color.copy(skyU.hor.value);
  waterU.light.value = grassU.light.value = 0.35 + 0.65 * L;
  if (S.inShrine) { hemi.intensity = 0.9; sun.intensity = 1.2; hemi.color.set(0x9fdfff); }
}

// ---------- save / load ----------
Object.assign(fn, { saveGame }); // called from earlier modules
const SAVE_KEY = 'tianzhou_echo_save_v1';
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ p: { pos: (S.inShrine ? savedOutside : P.pos).toArray(), hp: P.hp, maxHp: P.maxHp, maxSt: P.maxSt, inv: P.inv, foods: P.foods, arrows: P.arrows, weapons: P.weapons, weapon: P.weapon, abil: P.abil, sel: P.sel }, q: Q, t: dayNight.t })); } catch (_) {}
}
function loadGame() {
  let d; try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (_) { return false; }
  if (!d) return false;
  Object.assign(P, d.p, { pos: new THREE.Vector3().fromArray(d.p.pos) }); P.lastSafe.copy(P.pos); P.st = P.maxSt;
  Object.assign(Q, d.q); dayNight.t = d.t ?? 0.3;
  Q.opened.forEach((id) => { if (chests[id]) chests[id].open = true; });
  SHRINES.forEach((s) => { if (Q.shrines[s.id]) { s.gem.material.color.set(0xffd36b); s.portal.material.color.set(0xffd36b); s.beam.visible = !s.mini; if (pillarGlow[s.id]) pillarGlow[s.id].material.color.set(0xffd36b); } });
  if (Q.main >= 2) activateAxle(); if (Q.main >= 3) boss.alive = false;
  return true;
}
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (_) { return false; } }

// ---------- flow: title, story, death ----------
Object.assign(fn, { story, onAnyKey, die }); // called from earlier modules
let storyCb = null, storyQ = []; S.gameOn = false;
function story(lines, cb) { storyQ = lines.slice(); storyCb = cb; $('#story').classList.remove('hide'); unlockPointer(); storyNext(); }
function storyNext() { const l = storyQ.shift(); if (l === undefined) { $('#story').classList.add('hide'); const c = storyCb; storyCb = null; c && c(); return; } const p = $('#story p'); p.style.animation = 'none'; p.offsetHeight; p.style.animation = ''; p.innerText = l; }
$('#story').addEventListener('click', storyNext);
function onAnyKey(e) {
  if (!$('#story').classList.contains('hide')) { storyNext(); return; }
  if (!S.gameOn) return;
  if (e.code === 'Escape') { if (!$('#menu').classList.contains('hide') || !$('#cook').classList.contains('hide')) closePanels(); return; }
  if (dlg.open) return;
  if (e.code === 'Tab' || e.code === 'KeyI') { if ($('#menu').classList.contains('hide')) openMenu('inv'); else closePanels(); }
  if (e.code === 'KeyM') { if ($('#menu').classList.contains('hide')) openMenu('map'); else closePanels(); }
  if (e.code === 'KeyH' && !uiOpen()) owlHint();
}
function owlHint() {
  const n = mainDone();
  const tips = Q.main === 0 ? ['先去钟楼下找墨衡爷爷吧，就在村子正中间。'] : Q.main === 1 ? [
    !P.abil[0] ? '最近的试炼在村子南边，指南针上的 ★ 就是方向。' : !P.abil[1] ? '西边的苔语林深处有「构筑之试」。树林里还长着很多林菌。' : !P.abil[2] ? '「风铃之试」在北边的霜脊山上。山很陡，带上金叶草料理再出发！' : '最后一处是东南赤砂原的「战之试」。多准备些能回血的料理。',
    '想上浮岛？林间风塔和东原风塔能把你吹上高空，然后展开叶翼滑过去。',
    `精力不够爬到山顶的话，可以先爬一段，找个凸起处歇一会儿。现在已完成 ${n}/4 处试炼。`,
  ] : Q.main === 2 ? ['天风之柱在天轴遗址正中，走进去就会被托上天空。然后朝天轴之冠滑翔！'] : ['我们做到了！去浮岛上找找还没开的宝箱吧。'];
  say([{ n: '萤', t: tips[(Math.random() * tips.length) | 0] }]);
}
function die() {
  P.state = 'dead'; audio.sfx('hurt'); unlockPointer();
  setTimeout(() => $('#dead').classList.remove('hide'), 900);
}
$('#brevive').onclick = () => {
  $('#dead').classList.add('hide');
  fadeTo(() => {
    P.hp = P.maxHp; P.st = P.maxSt; P.ex = false; P.state = 'ground'; P.vel.set(0, 0, 0);
    if (S.inShrine) P.pos.copy(S.inShrine.start);
    else { const cf = campfires[Q.lastFire ?? 0] || campfires[0]; P.pos.set(cf.x + 2, cf.y, cf.z + 2); if (boss.active) { boss.active = false; boss.g.visible = false; $('#bossbar').classList.add('hide'); audio.mood = null; } }
  });
};
function startGame(fresh) {
  audio.init();
  if (isTouch && innerWidth < innerHeight) goLandscape();
  $('#title').classList.add('hide');
  const go = () => { S.gameOn = true; $('#hud').classList.remove('hide'); cam.yaw = P.yaw; cam.cur.copy(P.pos).add(new THREE.Vector3(0, 4, 8)); toast(isTouch ? '左侧拖动移动（拖出圈外冲刺）· 右侧滑动看四周 · 双击右侧翻滚' : '点击画面锁定鼠标 · WASD 移动'); if (Q.main === 0) setTimeout(() => say([{ n: '萤', t: '咕——你醒啦！我是萤。墨衡爷爷在钟楼下等你，我们去找他吧。' }]), 900); };
  if (fresh) { try { localStorage.removeItem(SAVE_KEY); } catch (_) {} story([
    '很久以前，先民以「天轴」贯通天地。\n浮岛因之悬于云端，风与光在苍垣大地上流转。',
    '直到那一夜——天轴崩裂，碎片坠向四方。\n裂隙中涌出灰紫色的「雾蚀」，草木枯萎，野兽化作游荡的雾傀。',
    '你是晨钟村的守钟学徒「岚」。\n在钟声停止的第七天，你从昏迷中醒来。\n左臂上缠着一只陌生的手甲，正微微发着光。',
  ], go); }
  else { loadGame(); go(); }
}
$('#bnew').onclick = () => startGame(true);
$('#bcont').onclick = () => startGame(false);
$('#bkeys').onclick = () => { const t = $('#title .menu'); if ($('#tkeys')) { $('#tkeys').remove(); return; } const d = document.createElement('div'); d.id = 'tkeys'; d.style.cssText = 'margin-top:18px;max-width:640px;background:rgba(0,0,0,.5);padding:16px;border-radius:12px;text-align:left'; d.innerHTML = $('#keyhelp').innerHTML; t.after(d); };
if (hasSave()) $('#bcont').classList.remove('hide');

// ---------- quality ----------
Object.assign(fn, { setQuality }); // called from earlier modules
S.quality = isTouch ? 'low' : 'high';
S.renderScale = 1;
function setQuality(q) {
  S.quality = q;
  renderer.setPixelRatio((q === 'low' ? Math.min(devicePixelRatio, 1) : Math.min(devicePixelRatio, 1.5)) * S.renderScale);
  sun.castShadow = q !== 'low';
  for (const o of outlineMeshes) o.visible = q !== 'low';
  renderer.setSize(VW(), VH());
  if (!S.post) S.post = makePost(renderer, scene, camera);
  S.post.enabled = q !== 'low'; S.post.setSize(VW(), VH(), renderer.getPixelRatio());
  grass.geometry.instanceCount = q === 'low' ? 14000 : 45000;
  sun.shadow.mapSize.set(q === 'low' ? 1024 : 2048, q === 'low' ? 1024 : 2048);
  { const e = q === 'low' ? 50 : 36; Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e }); sun.shadow.camera.updateProjectionMatrix(); sun.shadow.radius = q === 'low' ? 1 : 3; } if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  camera.far = q === 'low' ? 1000 : 2000; if (!S.inShrine) scene.fog.far = q === 'low' ? 700 : 900; camera.updateProjectionMatrix();
  renderer.shadowMap.type = q === 'low' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
}
setQuality(S.quality);

// ---------- touch controls ----------
S.touchBtns = null;
if (isTouch) {
  $('#hint').textContent = '左侧拖动移动 · 右侧滑动转视角';
  const css = document.createElement('style');
  css.textContent = `#tc{position:fixed;inset:0;z-index:3;touch-action:none}
  .tb{position:absolute;width:64px;height:64px;border-radius:50%;background:rgba(10,22,28,.5);border:1.5px solid rgba(242,198,109,.6);color:#fff;font:700 18px "Noto Serif SC",serif;display:grid;place-items:center;touch-action:none;-webkit-tap-highlight-color:transparent}
  .tb.on{background:rgba(242,198,109,.45);opacity:1} .tb.s{width:48px;height:48px;font-size:14px}
  .tb.act{opacity:.78;transition:opacity .4s} .tb.idle{opacity:.38}
  .tb.xl{width:78px;height:78px;font-size:24px;border-width:2px} .tb.m{width:58px;height:58px;font-size:18px} .tb.xs{width:44px;height:44px;font-size:14px}
  .tb.ctx{background:rgba(242,198,109,.38);border-color:#f2c66d;animation:ctxp 1.2s ease-in-out infinite} @keyframes ctxp{50%{box-shadow:0 0 14px rgba(242,198,109,.7)}}
  .tb.top{width:40px;height:40px;font-size:13px;opacity:.8} #tc .fan{transition:transform .2s,opacity .2s} #tc .fan.shut{opacity:0;pointer-events:none;transform:scale(.6)}
  #joy.run{border-color:#f2c66d;box-shadow:0 0 16px rgba(242,198,109,.55)} #joy.run i{background:#f2c66d}
  #joy{position:absolute;width:120px;height:120px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(0,0,0,.18);display:none;pointer-events:none}
  #joy i{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px;border-radius:50%;background:rgba(242,198,109,.6)}
  body.touch #ability{bottom:auto;top:58px;right:12px;transform:scale(.8);transform-origin:top right} body.touch #weapon{bottom:auto;top:66px;left:20px;font-size:12px} body.touch #weapon b{font-size:14px}
  body.touch #quest{top:150px;font-size:12px} body.touch #compass{top:6px} body.touch #prompt{top:auto;bottom:230px}
  body.touch #dialog{bottom:2%;font-size:15px} body.touch #hint{display:none} body.touch #toasts{top:130px;left:12px} body.touch #toasts div{font-size:12px} body.touch #compass{width:38vw;left:38%} body.touch #region b{font-size:28px}`;
  document.head.appendChild(css); document.body.classList.add('touch');
  const tc = document.createElement('div'); tc.id = 'tc'; tc.className = 'hide'; document.body.appendChild(tc);
  const joy = document.createElement('div'); joy.id = 'joy'; joy.innerHTML = '<i></i>'; tc.appendChild(joy);
  const R = (r, b) => `right:calc(${r}px + env(safe-area-inset-right));bottom:calc(${b}px + env(safe-area-inset-bottom))`;
  // compact cluster: one big attack key, the rest on a small arc around it (all within right-thumb reach)
  const TOP = (r) => `right:calc(${r}px + env(safe-area-inset-right));top:calc(10px + env(safe-area-inset-top))`;
  const defs = [['attack', '攻', R(20, 22), '', 'xl act'], ['jump', '跳', R(112, 18), '', 'm act'], ['abil', '能', R(92, 96), '', 'xs act'], ['aim', '弓', R(36, 112), 'toggle', 'xs act'], ['use', '交', R(140, 104), '', 'm ctx'],
    ['more', '☰', TOP(10), '', 'top'], ['menu', '包', TOP(56), '', 'top fan shut'], ['map', '图', TOP(100), '', 'top fan shut'], ['hint', '萤', TOP(144), '', 'top fan shut'], ['rot', '横', TOP(188), '', 'top fan shut'], ['pause', '停', TOP(232), '', 'top fan shut']];
  S.touchBtns = {}; let fanOpen = false;
  for (const [k, label, pos, mode, size] of defs) {
    const b = document.createElement('div'); b.className = 'tb ' + (size || ''); b.textContent = label; b.style.cssText = pos; tc.appendChild(b); S.touchBtns[k] = b;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); audio.init(); b.classList.add('on');
      if (dlg.open) { if (k !== 'menu' && k !== 'map' && k !== 'pause') { const cb = $('#dialog .ch .btn.sel'); if (dlg.cur?.c && dlg.typing >= dlg.full.length && cb) cb.click(); else dlgAdvance(); } return; }
      if (k === 'jump') { T.jump = true; T.jumpHeld = true; }
      else if (k === 'attack') T.attack = true; else if (k === 'roll') T.roll = true; else if (k === 'use') T.use = true;
      else if (k === 'sprint') T.sprint = true; else if (k === 'abil') T.abil = true;
      else if (k === 'aim') { T.aim = !T.aim; }
      else if (k === 'more') { fanOpen = !fanOpen; for (const f of tc.querySelectorAll('.fan')) f.classList.toggle('shut', !fanOpen); b.textContent = fanOpen ? '✕' : '☰'; }
      else if (k === 'menu') openMenu('inv'); else if (k === 'map') openMenu('map'); else if (k === 'pause') openMenu('sys'); else if (k === 'hint') owlHint(); else if (k === 'rot') toggleLandscape();
    });
    if (['menu', 'map', 'hint', 'rot', 'pause'].includes(k)) b.addEventListener('pointerup', () => { fanOpen = false; for (const f of tc.querySelectorAll('.fan')) f.classList.add('shut'); S.touchBtns.more.textContent = '☰'; });
    const up = () => { if (k !== 'aim') b.classList.remove('on'); if (k === 'jump') T.jumpHeld = false; if (k === 'sprint') T.sprint = false; if (k === 'abil') T.abil = false; };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  }
  S.touchBtns.use.classList.add('hide');
  let joyId = null, joyO = null, lookId = null, lookP = null, joyRun = false, lastTap = 0, tapP = null, tapT = 0;
  tc.addEventListener('pointerdown', (e) => {
    audio.init();
    if (dlg.open) { dlgAdvance(); return; }
    const [ux, uy] = toUI(e.clientX, e.clientY);
    if (ux < VW() * 0.45 && joyId === null) { joyId = e.pointerId; joyO = [ux, uy]; joy.style.display = 'block'; joy.style.left = (ux - 60) + 'px'; joy.style.top = (uy - 60) + 'px'; joy.firstChild.style.transform = ''; }
    else {
      const now = performance.now();
      if (now - lastTap < 350 && tapP && Math.hypot(ux - tapP[0], uy - tapP[1]) < 70) { T.roll = true; lastTap = 0; } else { lastTap = now; }
      tapP = [ux, uy]; tapT = now;
      if (lookId === null) { lookId = e.pointerId; lookP = [ux, uy]; }
    }
  });
  tc.addEventListener('pointermove', (e) => {
    const [ux, uy] = toUI(e.clientX, e.clientY);
    if (e.pointerId === joyId) { let dx = ux - joyO[0], dy = uy - joyO[1]; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx *= m / l; dy *= m / l; } T.lx = dx / m; T.ly = dy / m; joy.firstChild.style.transform = `translate(${dx}px,${dy}px)`; const run = l > 78; if (run !== joyRun) { joyRun = run; joy.classList.toggle('run', run); } }
    else if (e.pointerId === lookId) { S.mouseDX += (ux - lookP[0]) * 1.7; S.mouseDY += (uy - lookP[1]) * 1.7; lookP = [ux, uy]; }
  });
  const end = (e) => { if (e.pointerId === joyId) { joyId = null; T.lx = T.ly = 0; joy.style.display = 'none'; joyRun = false; joy.classList.remove('run'); }
    if (e.pointerId === lookId && tapP) { const [ux, uy] = toUI(e.clientX, e.clientY); if (performance.now() - tapT > 250 || Math.hypot(ux - tapP[0], uy - tapP[1]) > 25) lastTap = 0; } if (e.pointerId === lookId) lookId = null; };
  tc.addEventListener('pointerup', end); tc.addEventListener('pointercancel', end);
  // patch actions
  const o = { ...act };
  act.jump = () => o.jump() || T.jump; act.jumpHeld = () => o.jumpHeld() || T.jumpHeld; act.sprint = () => o.sprint() || T.sprint || joyRun;
  act.attack = () => (o.attack() || T.attack) && !T.aim; act.shoot = () => o.shoot() || (T.attack && T.aim);
  act.interact = () => o.interact() || T.use; act.aim = () => o.aim() || T.aim; act.roll = () => o.roll() || T.roll; act.abilHeld = () => o.abilHeld() || T.abil;
  const ow = wishDir;
}
function clearTouchTaps() { T.jump = T.attack = T.roll = T.use = false; }

// ---------- contact shadows ----------
const _up = new THREE.Vector3(0, 1, 0), _n = new THREE.Vector3();
function updateBlobs() {
  for (const b of blobs) {
    const p = b.getPos(); if (!p || (b.vis && !b.vis())) { b.m.visible = false; continue; }
    if (p.distanceToSquared(camera.position) > 3600) { b.m.visible = false; continue; }
    const g = groundAt(p.x, p.z, p.y + 0.3); const hgt = p.y - g.h;
    if (hgt > 30 || hgt < -1) { b.m.visible = false; continue; }
    b.m.visible = true; b.m.position.set(p.x, g.h + 0.04, p.z);
    if (!g.col) { const [gx, gz] = terrainGrad(p.x, p.z); _n.set(-gx, 1, -gz).normalize(); b.m.quaternion.setFromUnitVectors(_up, _n); } else b.m.quaternion.identity();
    const k = clamp(1 - hgt / 12, 0.15, 1); const sc = b.r * 2 * (1 + (1 - k) * 0.8); b.m.scale.set(sc, 1, sc); b.m.material.opacity = k * 0.85;
  }
}

// ---------- animation ----------
S.animT = 0;
const SPR = {};
// critically-damped-ish spring per channel; sub-stepped so it stays stable on slow frames
function spring(key, target, dt, k = 170, c = 22) {
  let st = SPR[key]; if (!st) st = SPR[key] = { x: target, v: 0 };
  let t = dt; while (t > 0) { const h = Math.min(t, 1 / 120); st.v += (k * (target - st.x) - c * st.v) * h; st.x += st.v * h; t -= h; }
  return st.x;
}
// gait table: clip, game speed at which it plays 1:1, metres travelled per clip cycle
const GAIT = [['Walk_Loop', 1.6, 1.5], ['Jog_Fwd_Loop', 4.2, 3.7], ['Sprint_Loop', 9.5, 5.2]];
const UP = new THREE.Vector3(0, 1, 0), _rq = new THREE.Quaternion(), _d = new THREE.Vector3();
const rootDir = (x, y, z) => _d.set(x, y, z).applyQuaternion(pm.root.getWorldQuaternion(_rq)).clone();
function animatePlayer(dt) {
  S.animT += dt; const r = pm.root; r.position.copy(P.pos);
  if (P.state === 'climb') { r.position.x += P.climb.nx * (P.climb.kind === 'terrain' ? 0.25 : -0.05); r.position.z += P.climb.nz * (P.climb.kind === 'terrain' ? 0.25 : -0.05); }
  r.rotation.y = P.yaw;
  setSwordModel(P.weapon);
  const sp = Math.hypot(P.vel.x, P.vel.z);
  P.gSp = lerp(P.gSp ?? 0, P.state === 'ground' ? sp : 0, Math.min(1, dt * 10));
  const gs = P.gSp;
  const acc = (gs - (P.prevSp ?? gs)) / Math.max(dt, 1e-3); P.prevSp = gs;
  const T = {}; let rate = 9;
  const st = P.state;
  if (P.prevState !== st) { P.stateT = 0; P.prevState = st; } P.stateT = (P.stateT || 0) + dt;
  pm.wing.visible = st === 'glide';
  // --- base layer ---
  if (st === 'ground') {
    // locomotion blend tree: idle -> walk -> jog -> sprint, all sharing one normalised gait phase
    let wIdle = clamp(1 - gs / 1.0, 0, 1);
    const ws = [0, 0, 0];
    if (gs < GAIT[1][1]) { const k = clamp((gs - 0.3) / (GAIT[1][1] - 0.3), 0, 1); ws[0] = 1 - k; ws[1] = k; }
    else { const k = clamp((gs - GAIT[1][1]) / (GAIT[2][1] - GAIT[1][1]), 0, 1); ws[1] = 1 - k; ws[2] = k; }
    let cyc = 0; for (let i = 0; i < 3; i++) cyc += ws[i] * GAIT[i][2];
    P.gait = ((P.gait || 0) + dt * gs / Math.max(cyc, 0.5)) % 1;
    const prevHalf = P.gHalf; P.gHalf = P.gait < 0.5 ? 0 : 1;
    if (gs > 1.5 && prevHalf !== undefined && prevHalf !== P.gHalf) {
      const side = P.gHalf ? 1 : -1, cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
      footDust(new THREE.Vector3(P.pos.x + cy * 0.1 * side, P.pos.y, P.pos.z - sy * 0.1 * side), P.sprinting ? 4 : 2); audio.sfx(P.sprinting ? 'stepRun' : 'step');
    }
    P.idleT = (P.idleT || 0) + dt;
    T.Idle_Loop = { w: wIdle, t: P.idleT % 2.5 };
    for (let i = 0; i < 3; i++) if (ws[i] > 0.001) T[GAIT[i][0]] = { w: ws[i] * (1 - wIdle), u: P.gait };
    if (P.landT > 0) { const k = 1 - P.landT / 0.35; for (const n in T) T[n].w *= k; T.Jump_Land = { w: 1 - k, t: 0.15 + k * 0.45, rate: 30 }; }
  } else if (st === 'air') {
    if (P.vel.y > 1 && P.stateT < 0.5) T.Jump_Start = { w: 1, t: 0.55 + P.stateT * 1.4, rate: 18 };
    else T.Jump_Loop = { w: 1, t: (S.animT * 1.0) % 2.5 };
  } else if (st === 'glide' || st === 'zip') {
    T.Jump_Loop = { w: 1, t: (S.animT * 0.6) % 2.5 };
  } else if (st === 'climb') {
    T.Idle_Loop = { w: 1, t: 0.4 }; rate = 14;
  } else if (st === 'swim') {
    if (sp > 0.6) T.Swim_Fwd_Loop = { w: 1, t: (S.animT * clamp(sp / 3.4, 0.6, 1.6)) % 1.333 }; else T.Swim_Idle_Loop = { w: 1, t: S.animT % 3.333 };
  } else if (st === 'roll') {
    T.Roll = { w: 1, t: (1 - P.roll / 0.42) * 1.2 + 0.1, rate: 25 };
  } else if (st === 'dead') {
    T.Death01 = { w: 1, t: Math.min(P.stateT * 1.2, 2.3), rate: 12 };
  }
  // --- action overrides ---
  let atk = false;
  if (P.atkT > 0) {
    atk = true;
    const w = WEAPONS[P.weapon]; const k = clamp(1 - P.atkT / (0.42 / w.spd), 0, 1);
    if (P.combo === 1) T.Punch_Cross = { w: 1, t: 0.1 + k * 0.6, rate: 30 };
    else T.Sword_Attack = { w: 1, t: (P.combo === 2 ? 0.25 : 0.35) + k * 0.75, rate: 30 };
    for (const n in T) if (n !== 'Sword_Attack' && n !== 'Punch_Cross') T[n].w *= 0.0;
  }
  if (P.crouchT > 0 && st === 'ground') { const k = 1 - P.crouchT / 0.45; for (const n in T) T[n].w = 0; T.PickUp_Table = { w: 1, t: k * 0.8, rate: 25 }; }
  P.landT = Math.max(0, (P.landT || 0) - dt); P.crouchT = Math.max(0, (P.crouchT || 0) - dt);
  if (P.aim && st !== 'swim') { for (const n in T) if (st !== 'ground' || n === 'Idle_Loop') T[n].w *= 0.3; T.Spell_Simple_Idle_Loop = { w: 1, t: S.animT % 2.08 }; }
  P.pushT = Math.max(0, (P.pushT || 0) - dt);
  if (P.pushT > 0 && st === 'ground' && !atk) { for (const n in T) T[n].w *= 0.15; T.Push_Loop = { w: 1, u: (P.gait || 0) }; }
  if (P.sit) { for (const n in T) T[n].w = 0; T.Sitting_Idle_Loop = { w: 1, t: S.animT % 1.66 }; }
  if (dlg.open && st === 'ground' && gs < 0.5) { T.Idle_Talking_Loop = { w: 1, t: S.animT % 2.9 }; T.Idle_Loop.w = 0; }
  pm.anim.apply(T, dt, atk ? 30 : rate);
  // --- procedural layer on top of clips ---
  const B = pm.B;
  // body lean from acceleration / speed, bank into turns
  const turn = angDiff(P.prevYaw ?? P.yaw, P.yaw) / Math.max(dt, 1e-3); P.prevYaw = P.yaw;
  const leanF = st === 'ground' ? clamp(acc * 0.012, -0.12, 0.14) : st === 'glide' ? 0.15 : 0;
  const bank = st === 'ground' ? clamp(-turn * 0.035 * Math.min(1, gs / 6), -0.22, 0.22) : st === 'glide' ? clamp(-turn * 0.09, -0.45, 0.45) : 0;
  pm.model.rotation.x = spring('lean', -leanF, dt, 80, 14); pm.model.rotation.z = spring('bank', bank, dt, 60, 12);
  // ground contact on slopes: drop the body onto the lower foot
  let drop = 0;
  if (st === 'ground') {
    const cy = Math.cos(P.yaw), sy = Math.sin(P.yaw);
    const gL = groundAt(P.pos.x - cy * 0.1, P.pos.z + sy * 0.1, P.pos.y + 0.5).h - P.pos.y, gR = groundAt(P.pos.x + cy * 0.1, P.pos.z - sy * 0.1, P.pos.y + 0.5).h - P.pos.y;
    drop = clamp(Math.min(gL, gR, 0), -0.25, 0);
  }
  pm.model.position.y = spring('drop', drop + (st === 'swim' ? -0.35 : 0), dt, 120, 20);
  if (st === 'glide') {
    for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R';
      aimBone(B['upper_arm' + L], rootDir(sd * 0.25, 1, 0.05)); aimBone(B['forearm' + L], rootDir(sd * 0.08, 1, 0)); }
    for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R'; const sw = Math.sin(S.animT * 2.4 + (sd > 0 ? Math.PI : 0)) * 0.25;
      aimBone(B['thigh' + L], rootDir(sd * 0.05, -1, -0.15 - sw), 0.8); aimBone(B['shin' + L], rootDir(0, -1, 0.35 - sw), 0.8); }
    pm.wing.rotation.x = -0.1 + Math.sin(S.animT * 1.7) * 0.03;
  } else if (st === 'zip') {
    aimBone(B.upper_armL, rootDir(-0.1, 1, -0.2)); aimBone(B.forearmL, rootDir(0, 1, -0.2));
  } else if (st === 'climb') {
    // climb rhythm follows how far we actually moved on the wall (velocity is zeroed while climbing)
    const cp = P.climbPrev || P.pos; const moved = Math.hypot(P.pos.x - cp.x, P.pos.y - cp.y, P.pos.z - cp.z); P.climbPrev = P.pos.clone();
    P.climbPh = (P.climbPh || 0) + Math.min(moved, 0.5) * 4.2;
    const c = Math.sin(P.climbPh);
    // hang: body sways slightly toward the reaching hand
    pm.model.rotation.z = c * 0.08;
    for (const sd of [-1, 1]) { const L = sd < 0 ? 'L' : 'R'; const k = c * sd;
      aimBone(B['upper_arm' + L], rootDir(sd * 0.4, 0.35 + Math.max(0, k) * 0.9, -0.55)); aimBone(B['forearm' + L], rootDir(sd * 0.1, 0.6 + k * 0.5, -0.5 + Math.max(0, -k) * 0.3));
      aimBone(B['thigh' + L], rootDir(sd * 0.25, -0.6 - k * 0.55, -0.75)); aimBone(B['shin' + L], rootDir(0, -1, 0.3 + Math.max(0, -k) * 0.4)); }
    worldRot(B.head, rootDir(1, 0, 0), -0.35);
  }
  // breathing on the chest when idle
  if (st === 'ground' && gs < 0.5) worldRot(B.spine003, rootDir(1, 0, 0), Math.sin(S.animT * 1.9) * 0.02);
  // head: look at the interactable in front of us
  let lookY = 0; const lt = promptTarget ? promptTarget.pos : null;
  if (lt && st === 'ground' && !atk) lookY = clamp(angDiff(P.yaw, Math.atan2(-(lt.x - P.pos.x), -(lt.z - P.pos.z))), -1, 1);
  worldRot(B.head, UP, spring('look', lookY * 0.8, dt, 60, 12));
  // bow when aiming: in the left hand
  if (P.aim) { if (pm.bow.parent !== B.handL) { B.handL.add(pm.bow); pm.bow.position.set(0, 0.08, 0); pm.bow.rotation.set(0, 0, 0); } }
  else if (pm.bow.parent !== B.spine003) { B.spine003.add(pm.bow); pm.bow.position.set(0.05, 0.0, -0.17); pm.bow.rotation.set(0, Math.PI / 2, 0.6); }
  // secondary motion: scarf tail & ponytail lag behind body motion (bouncy springs)
  const vy = st === 'climb' ? 0 : P.vel.y;
  const drag = Math.min(sp, 14) * 0.075 + clamp(-vy * 0.03, -0.3, 0.6) + (st === 'glide' ? 0.6 : 0) + leanF;
  if (pm.tailS) { pm.tailS.rotation.x = -0.3 - spring('scx', drag + Math.sin(S.animT * 11) * 0.05 * Math.min(1, sp / 6), dt, 45, 5); pm.tailS.rotation.z = spring('scz', clamp(turn * 0.08, -0.6, 0.6) + Math.sin(S.animT * 3.1) * 0.08, dt, 40, 4); }
  if (pm.tail) { pm.tail.rotation.x = 0.4 + spring('tlx', drag * 0.8, dt, 55, 5); pm.tail.rotation.z = spring('tlz', clamp(turn * 0.07, -0.5, 0.5) + bank * 1.5, dt, 45, 4); }
  const inHand = P.atkT > 0 || P.comboT > -2.5;
  if (inHand && pm.sword.parent !== B.handR) swordToHand(pm.sword);
  if (!inHand && pm.sword.parent === B.handR) swordToBack(pm.sword);
  r.visible = !(P.hurtT > 0.3 && Math.sin(S.animT * 50) > 0);
  // owl
  const ot = P.pos.clone().add(new THREE.Vector3(Math.cos(P.yaw) * 1.2 + Math.sin(P.yaw) * 0.8, 2.6 + Math.sin(S.animT * 2) * 0.25, -Math.sin(P.yaw) * 1.2 + Math.cos(P.yaw) * 0.8));
  owl.position.lerp(ot, Math.min(1, dt * 3)); if (owl.position.distanceTo(ot) > 30) owl.position.copy(ot);
  owl.rotation.y = P.yaw; owl.userData.wings[0].rotation.z = Math.sin(S.animT * 14) * 0.6; owl.userData.wings[1].rotation.z = -Math.sin(S.animT * 14) * 0.6;
}

// ---------- main loop ----------
let last = performance.now(), slowT = 0, saveT = 0, titleT = 0, hudT = 0;
function adaptQuality(rawDt) {
  if (perf.userSet) return;
  perf.t += rawDt; perf.n++;
  if (perf.t < 2) return;
  const fps = perf.n / perf.t; perf.t = 0; perf.n = 0;
  if (fps < 40 && S.quality === 'high') { setQuality('low'); toast('已自动切换为流畅画质'); }
  else if (fps < 28 && S.quality === 'low' && S.renderScale > 0.6) { S.renderScale = Math.max(0.6, S.renderScale - 0.15); setQuality('low'); }
}
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000; let dt = Math.min(0.05, rawDt); last = now;
  if (S.gameOn && !uiOpen()) adaptQuality(rawDt);
  pollPad();
  const wdt = dt;
  if (S.gameOn) {
    if (!uiOpen()) {
      if (pbt(9)) openMenu('sys'); if (pbt(8)) openMenu('map');
      updateDialog(dt);
      if (!dlg.open && P.state !== 'dead') {
        if (S.hitstop > 0) { S.hitstop -= dt; dt *= 0.15; }
        updatePlayer(dt); updateAbility(dt); updateInteract();
      }
      if (!dlg.open) { updateEnemies(dt); updateBoss(dt); }
      updateArrows(dt); updatePickups(dt); updatePuzzles(dt, now / 1000); updateProps(dt); updateHouses(dt); updateLamps(dt); updateBreakables(dt); life.update(dt, now / 1000);
      updateCamera(wdt); updateDay(dt); updateRegion();
      slowT += dt; if (slowT > 5) { slowT = 0; respawnEnemies(); audio.combat = enemies.some((e) => e.alive && e.m.visible && (e.state === 'chase' || e.state === 'windup' || e.state === 'attack') && e.pos.distanceTo(P.pos) < 35); }
      saveT += dt; if (saveT > 30) { saveT = 0; if (P.state === 'ground') saveGame(); }
    } else if (pbt(1) || pbt(9)) { if (!$('#menu').classList.contains('hide') || !$('#cook').classList.contains('hide')) closePanels(); }
    animatePlayer(dt);
    hudT += dt; if (hudT > 0.1) { hudT = 0; renderHUD(); } else renderStam(); updateDmg(dt);
  } else {
    // title backdrop
    titleT += dt * 0.05; const cx = -60 + Math.cos(titleT) * 70, cz = 100 + Math.sin(titleT) * 70;
    camera.position.set(cx, terrainH(cx, cz) + 30, cz); camera.lookAt(-30, 40, 60); updateDay(0.002 / 1);
    pm.root.position.copy(P.pos); owl.position.set(P.pos.x + 1, P.pos.y + 2.5, P.pos.z);
  }
  // world anim
  const tt = now / 1000;
  waterU.time.value = tt; grassU.time.value = tt; windU.value = tt; windMat.uniforms.time.value = tt;
  grassU.center.value.set(camera.position.x, camera.position.z); grassU.push.value.copy(P.pos);
  for (const c of clouds.children) { c.position.x += c.userData.v * dt; if (c.position.x > 750) c.position.x = -750; }
  for (const f of campfires) { f.fl.scale.set(1, 0.8 + Math.sin(tt * 13 + f.x) * 0.2 + Math.random() * 0.1, 1); f.pl.intensity = 7 + Math.sin(tt * 20 + f.z) * 1.5; }
  for (const s of SHRINES) { s.gem.rotation.y = tt; s.gem.position.y = 10.2 + Math.sin(tt * 1.5 + s.id) * 0.3; if (s.orb) s.orb.rotation.y = tt; }
  for (const c of chests) c.lid.rotation.x = lerp(c.lid.rotation.x, c.open ? -1.9 : 0, 0.1);
  for (const n of npcs) {
    const d = n.pos.distanceTo(P.pos); if (d > 70) continue;
    const talking = dlg.open && dlg.cur && dlg.cur.n === n.name;
    n.blend.apply(talking ? { Idle_Talking_Loop: { w: 1, t: (tt + n.ph) % 2.9 } } : { Idle_Loop: { w: 1, t: (tt * 0.9 + n.ph) % 2.5 } }, dt, 4);
    let look = Math.sin(tt * 0.5 + n.pos.z) * 0.3;
    if (d < 7) { const want = Math.atan2(-(P.pos.x - n.pos.x), -(P.pos.z - n.pos.z)); const diff = angDiff(n.g.rotation.y, want);
      if (Math.abs(diff) > 0.9) n.g.rotation.y += diff * Math.min(1, dt * 2.5); look = clamp(angDiff(n.g.rotation.y, want), -0.9, 0.9); }
    n.look = lerp(n.look || 0, look, Math.min(1, dt * 4)); worldRot(n.h.bones.head, UP, n.look * 0.8);
  }
  if (AXLE_DRAFT.active && Math.random() < 0.5) emit(new THREE.Vector3(AXLE_DRAFT.x + rr(-3, 3), AXLE_DRAFT.y0 + rr(0, 60), AXLE_DRAFT.z + rr(-3, 3)), 1, 0xbaffd8, 2, 1.5, 0.6, -12);
  if (!S.inShrine && dayNight.night > 0.5 && Math.random() < 0.3) emit(P.pos.clone().add(new THREE.Vector3(rr(-15, 15), rr(0.5, 3), rr(-15, 15))), 1, 0xd8ff80, 0.4, 3, 0.25, 0);
  if (S.gameOn) updateBlobs();
  updateParticles(dt);
  audio.tick();
  updateReflection();
  if (S.post && S.post.enabled) S.post.fx({ sunDir: skyU.sunDir.value, fogCol: skyU.hor.value, sunCol: skyU.sunCol.value, fogDen: S.inShrine ? 0 : 0.0009, fogFall: 0.016, rayK: S.inShrine ? 0 : 1 });
  if (S.post && S.post.enabled) S.post.render(camera.position.distanceTo(P.pos), S.inShrine ? 0.3 : dayNight.night, dt); else renderer.render(scene, camera);
  pressed.clear(); S.mbLp = false; clearTouchTaps();
}
// show touch layer when game starts
const _go = startGame;
if (isTouch) { const obs = new MutationObserver(() => { const tc = $('#tc'); if (tc) tc.classList.toggle('hide', !$('#hud') || $('#hud').classList.contains('hide') || uiOpen()); }); obs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] }); }
// compile shaders while the title is up so the first gameplay frames don't stall
$('#loading').textContent = '正在准备画面……';
(renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve()).catch(() => {}).finally(() => { $('#loading').textContent = '世界已生成'; });
requestAnimationFrame(frame);
window.__game = { T, dayNight, breakables, nearCols, houses, pm, crates, phys: S.phys, perf, post: () => S.post, updatePuzzles, interactables, arrowsL: arrows, shootArrow, renderer, setQuality, sim: (n, dt) => { for (let i = 0; i < n; i++) { updatePlayer(dt); updateAbility(dt); pressed.clear(); } },  exitShrine, blocks, updraftsL: updrafts, P, Q, keys, pressed, cam, act, useAbility, openMenu, openCook, campfires, say, dlg,  enemies, SHRINES, enterShrine, completeShrine, boss, CROWN, startGame, terrainH };
