// 天轴回响 — original open-world adventure. All content original.
// Stage 4 weather at runtime: the front clock, the climate under the hero, rain / snow / blown sand around the
// camera, lightning, and what the weather does to light, fog, fire, climbing, gliding and the music.
// The rules live in sim/weather.js. Nothing is built at load: the precipitation meshes and the bolt are made
// the first time they are needed, so the world fingerprint and the start view stay as they were.
import * as THREE from 'three';
import { $, S, fn, lerp } from '../core/util.js';
import { camera, hemi, scene, sun } from '../core/renderer.js';
import { P, Q, dayNight } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { EL } from '../sim/elements.js';
import { BOLT, WX, boltSpot, climateAt, clockText, forecast, nextBolt, pickPiece, stepFront, weatherNow } from '../sim/weather.js';
import { terrainH } from '../world/terrain.js';
import { skyU } from '../world/sky.js';
import { waterU } from '../world/water.js';
import { grassU } from '../world/grass.js';
import { applyElement } from '../world/elemental.js';
import { damageEnemy, enemies } from '../combat/enemies.js';

const cur = { ...WX.clear, kind: 'clear', windDir: 0.6 }; // smoothed params at the hero
let forced = null; // a kind set by tests or the debug hook
let region = '苍垣原野'; // ui/ui.js keeps S.region
const BOX = 36;
const STORM_FOG = new THREE.Color(0x8c96a4);

// ---------- precipitation: rain streaks (lines) and snow / sand (points) that wrap around the camera ----------
const precipU = { uT: { value: 0 }, uWind: { value: new THREE.Vector2() }, uCam: { value: new THREE.Vector3() }, uAlpha: { value: 0 } };
const wrapGLSL = `uniform float uT, uSpd, uBox; uniform vec2 uWind; uniform vec3 uCam;
  vec3 wrapPos(vec3 base){ vec3 q=base+vec3(uWind.x,-uSpd,uWind.y)*uT; return uCam+mod(q-uCam,uBox)-uBox*.5; }`;
let rainMesh = null, flakeMesh = null;
function makeRain() {
  const n = 1400, pos = new Float32Array(n * 6), tail = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const x = Math.random() * BOX, y = Math.random() * BOX, z = Math.random() * BOX; pos.set([x, y, z, x, y, z], i * 6); tail[i * 2 + 1] = 1; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('tail', new THREE.BufferAttribute(tail, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...precipU, uSpd: { value: 26 }, uBox: { value: BOX }, uLen: { value: 1.1 } }, transparent: true, depthWrite: false,
    vertexShader: `${wrapGLSL} uniform float uLen; attribute float tail; varying float vA;
      void main(){ vec3 w=wrapPos(position); vec3 dir=normalize(vec3(uWind.x,-uSpd,uWind.y)); w-=dir*uLen*tail;
        vA=mix(.5,.05,tail)*(1.-smoothstep(BOXH*.55,BOXH,length(w-uCam))); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`.replace(/BOXH/g, (BOX / 2).toFixed(1)),
    fragmentShader: 'uniform float uAlpha; varying float vA; void main(){ gl_FragColor=vec4(.78,.84,.92,vA*uAlpha); }',
  });
  rainMesh = new THREE.LineSegments(g, m); rainMesh.frustumCulled = false; rainMesh.renderOrder = 2; rainMesh.name = 'rain'; scene.add(rainMesh);
}
function makeFlakes() {
  const n = 1100, pos = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) pos[i] = Math.random() * BOX;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.ShaderMaterial({
    uniforms: { ...precipU, uSpd: { value: 2.2 }, uBox: { value: BOX }, uSize: { value: 26 }, uCol: { value: new THREE.Color(1, 1, 1) } }, transparent: true, depthWrite: false,
    vertexShader: `${wrapGLSL} uniform float uSize; varying float vA;
      void main(){ vec3 w=wrapPos(position); w.x+=sin(uT*1.3+position.z*.7)*.6; w.z+=cos(uT*1.1+position.x*.6)*.6;
        vec4 mv=viewMatrix*vec4(w,1.); vA=1.-smoothstep(BOXH*.5,BOXH,length(w-uCam)); gl_PointSize=clamp(uSize/-mv.z,1.,9.); gl_Position=projectionMatrix*mv; }`.replace(/BOXH/g, (BOX / 2).toFixed(1)),
    fragmentShader: 'uniform float uAlpha; uniform vec3 uCol; varying float vA; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(uCol,(1.-d*d)*vA*uAlpha); }',
  });
  flakeMesh = new THREE.Points(g, m); flakeMesh.frustumCulled = false; flakeMesh.renderOrder = 2; flakeMesh.name = 'snow'; scene.add(flakeMesh);
}

// ---------- lightning ----------
let boltT = Infinity, warn = null, boltMesh = null, boltLife = 0, flash = 0;
function makeBolt() {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
  boltMesh = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xeef4ff, fog: false })); boltMesh.frustumCulled = false; boltMesh.visible = false; boltMesh.name = 'bolt'; scene.add(boltMesh);
}
function strike(x, z) {
  const y = terrainH(x, z); if (!boltMesh) makeBolt();
  const a = boltMesh.geometry.attributes.position; let px = x, pz = z;
  for (let i = 0; i < 24; i++) { const k = 1 - i / 23; a.setXYZ(i, px, y + k * 140, pz); px = x + (Math.random() - 0.5) * 9 * k; pz = z + (Math.random() - 0.5) * 9 * k; }
  a.setXYZ(23, x, y, z); a.needsUpdate = true; boltMesh.visible = true; boltLife = 0.22; flash = 1;
  audio.sfx('thunder');
  const p = new THREE.Vector3(x, y + 0.5, z);
  emit(p, 24, 0xdfe8ff, 6, 0.6, 0.5, -2, 1.5);
  applyElement(p, EL.FIRE, 2.5, { bolt: true }); // lightning lights grass and wood even in the rain
  applyElement(p, EL.SHOCK, BOLT.r);
  for (const e of enemies) if (e.alive && !e.shrine && e.pos.distanceTo(p) < BOLT.r + (e.d.r || 1)) damageEnemy(e, BOLT.foeDmg, p, 8, 'bolt');
  if (P.state !== 'dead' && Math.hypot(P.pos.x - x, P.pos.z - z) < BOLT.r && Math.abs(P.pos.y - y) < 6 && fn.hurt) { fn.hurt(BOLT.dmg, p, true); toast('被雷击中了！'); }
  S.wxStat.bolts++;
}
function updateBolt(dt, storm) {
  flash = Math.max(0, flash - dt * 5); skyU.flash.value = flash * 0.9;
  if (boltLife > 0) { boltLife -= dt; if (boltLife <= 0) boltMesh.visible = false; }
  if (!storm) { boltT = Infinity; warn = null; return; }
  if (boltT === Infinity) boltT = nextBolt(Math.random(), 1);
  if (warn) { // a crackle on the ground first, so a strike near the hero can be dodged
    warn.t -= dt; if (Math.random() < dt * 20) emit(new THREE.Vector3(warn.x, terrainH(warn.x, warn.z) + 0.3, warn.z), 2, 0xbcd4ff, 3, 0.4, 0.3, -1, 1.2);
    if (warn.t <= 0) { strike(warn.x, warn.z); warn = null; }
    return;
  }
  boltT -= dt;
  if (boltT <= 0) { const s = boltSpot(Math.random(), Math.random(), Math.random()); warn = { x: P.pos.x + s.dx, z: P.pos.z + s.dz, t: s.near ? BOLT.warn : 0.15 }; if (s.near) audio.sfx('crackle'); boltT = nextBolt(Math.random(), 1); }
}

// ---------- per frame ----------
let hudT = 0, ambT = 0, lastKind = 'clear';
function updateWeather(dt) {
  region = S.region || region;
  if (!Q.wx.seed) Q.wx.seed = 1 + (Math.random() * 1e6 | 0); // a new game picks its own skies
  stepFront(Q.wx, dt);
  const dark = !!S.inShrine?.dark, indoors = !!S.inShrine && !dark;
  const clim = climateAt(P.pos.x, P.pos.z, P.pos.y, dark);
  const now = weatherNow(Q.wx, clim);
  const kind = forced || (indoors ? 'clear' : now.kind), tgt = forced ? WX[forced] : now.p;
  const k = Math.min(1, dt * (forced ? 4 : 0.6));
  for (const key in now.p) cur[key] = lerp(cur[key], tgt[key], k); // the numeric params only
  cur.kind = kind; cur.windDir = now.windDir;
  const out = !S.inShrine;
  S.wx = { kind, rain: out ? cur.rain : 0, snow: cur.snow > 0.5, dust: cur.dust > 0.5, wind: out ? cur.wind : 0, windDir: cur.windDir, cover: cur.cover, fog: cur.fog };
  S.wet = out && !S.wx.dust ? cur.rain * (S.wx.snow ? 0.3 : 1) : 0;
  if (kind !== lastKind && out && !forced) { lastKind = kind; if (kind !== 'clear') toast(`天气转为${WX[kind].name}`); }
  // sky, light and fog
  skyU.cover.value = cur.cover; skyU.grey.value = Math.max(0, (cur.cover - 0.6) / 0.4) * 0.75 * (1 - dayNight.night * 0.5);
  skyU.cWind.value.set(Math.sin(cur.windDir), Math.cos(cur.windDir)).multiplyScalar(0.004 + cur.wind * 0.012); skyU.cTime.value += dt;
  skyU.oct.value = S.quality === 'low' ? 3 : 5;
  if (out) {
    const L = cur.light;
    sun.intensity *= L * (1 - skyU.grey.value * 0.4); hemi.intensity *= lerp(1, L, 0.6) + skyU.flash.value * 0.8;
    waterU.light.value *= L; grassU.light.value *= L;
    const far0 = S.quality === 'low' ? 700 : 900; scene.fog.far = far0 / Math.pow(cur.fog, 0.85); scene.fog.near = 120 / cur.fog;
    scene.fog.color.lerp(STORM_FOG, skyU.grey.value * 0.6);
  }
  updateBolt(dt, out && (forced ? forced === 'storm' : cur.bolt > 0.5 && clim === 'temperate'));
  // precipitation
  const show = out && cur.rain > 0.03 && S.wxFx !== false;
  precipU.uT.value += dt; precipU.uCam.value.copy(camera.position);
  precipU.uWind.value.set(Math.sin(cur.windDir), Math.cos(cur.windDir)).multiplyScalar(cur.wind * (S.wx.dust ? 14 : 6));
  const flakes = S.wx.snow || S.wx.dust, lowQ = S.quality === 'low' ? 0.5 : 1;
  if (show && !flakes) { if (!rainMesh) makeRain(); rainMesh.visible = true; precipU.uAlpha.value = Math.min(1, cur.rain * 1.3); rainMesh.geometry.setDrawRange(0, Math.round(2800 * cur.rain * lowQ) & ~1); }
  else if (rainMesh) rainMesh.visible = false;
  if (show && flakes) { if (!flakeMesh) makeFlakes(); flakeMesh.visible = true; precipU.uAlpha.value = Math.min(1, cur.rain * 1.6);
    const m = flakeMesh.material.uniforms; m.uSpd.value = S.wx.dust ? 0.6 : 2.2; m.uCol.value.set(S.wx.dust ? 0xd8b98a : 0xffffff); m.uSize.value = S.wx.dust ? 18 : 26; flakeMesh.geometry.setDrawRange(0, Math.round(1100 * cur.rain * lowQ)); }
  else if (flakeMesh) flakeMesh.visible = false;
  // sound: the piece for this place and moment (main.js checks for foes on the hero every 5 s), and the rain / wind beds
  audio.piece = pickPiece({ region, night: dayNight.night, wx: kind, combat: audio.combat ? 1 : 0, boss: audio.mood === 'boss', shrine: audio.mood === 'shrine', dark, alt: P.pos.y });
  ambT -= dt; if (ambT <= 0) { ambT = 0.25; audio.amb({ rain: S.wet, wind: Math.max(cur.wind * (out ? 0.6 : 0), P.state === 'glide' ? 0.7 : 0), night: out ? dayNight.night : 0, calm: out && !dark && cur.rain < 0.05 ? 1 - cur.cover * 0.5 : 0, dark }); }
  // HUD: clock and weather
  hudT -= dt; if (hudT <= 0) { hudT = 0.5; const el = $('#wxclock'); if (el) { const t = `${out ? WX[kind].icon + ' ' + WX[kind].name : dark ? '地脉' : '试炼'} · ${clockText(dayNight.t)}`; if (el.textContent !== t) el.textContent = t; } }
}

// the map tab's forecast line (ui/ui.js reads it through fn)
function wxInfo() {
  const clim = climateAt(P.pos.x, P.pos.z, P.pos.y, !!S.inShrine?.dark);
  const f = forecast(Q.wx, clim, 2).map((s) => `${Math.max(1, Math.round(s.inSec / 60))} 分钟后 ${WX[s.kind].icon} ${WX[s.kind].name}`);
  return `现在 ${WX[cur.kind].icon} ${WX[cur.kind].name} · ${clockText(dayNight.t)}　|　${f.join('　')}`;
}
S.wxStat = { bolts: 0 };
Object.assign(fn, { wxInfo });
const weather = { cur, update: (dt) => updateWeather(dt), piece: () => audio.piece, audio, sky: () => skyU, force: (k) => { forced = k && WX[k] ? k : null; if (!forced) { boltT = Infinity; warn = null; } }, strike, mesh: () => ({ rain: rainMesh, flakes: flakeMesh, bolt: boltMesh }), wxInfo };

export { updateWeather, weather };
