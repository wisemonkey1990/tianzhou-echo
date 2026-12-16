// 天轴回响 — original open-world adventure. All content original.
// ---------- element runtime: turns the rules in sim/elements.js into things happening in the world ----------
// Sources of an element call applyElement(point, el, radius). This module then
//   - hits every thing (world/things.js) in range; burning things spread fire to their neighbours,
//     burn out and break; frozen things wear an ice shell; shocks run through conductive things
//   - hits creatures through fn.elemActors (registered by combat/enemies.js)
//   - sets dry grass alight: the fire rings outwards, leaves a burnt patch (world/grass.js) and its
//     heat rises as an updraft you can glide on
//   - a gust (wind) shoves physics things and fans fires
// Campfires are permanent fire sources: wood pushed into one catches, an arrow shot through one burns.
import * as THREE from 'three';
import { S, fn } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { EL, clearElem, conducts, elemActive, fireReach, hitElem, stepElem } from '../sim/elements.js';
import { grassCatches } from '../sim/weather.js';
import { SEA, grassAt, terrainH } from './terrain.js';
import { grassBurns, grassU } from './grass.js';
import { nearThings, thingCenter, things } from './things.js';
import { campfires } from './poi.js';
import { updraft, windMat } from './updrafts.js';

const FAR = 140; // things further than this from the hero are left asleep
const _p = new THREE.Vector3(), _q = new THREE.Vector3(), near = [];
let sfxT = 0;
function sfx(name) { if (sfxT <= 0) { audio.sfx(name); sfxT = 0.15; } }

// ---------- ice shells ----------
const iceGeo = new THREE.IcosahedronGeometry(1, 1), iceMat = new THREE.MeshBasicMaterial({ color: 0xbfeaff, transparent: true, opacity: 0.45, depthWrite: false });
const shells = new Map(); // owner -> { m, pos, yOff }
function iceShell(owner, on, pos, r = 0.7, yOff = 0) {
  let s = shells.get(owner);
  if (!on) { if (s) { scene.remove(s.m); shells.delete(owner); } return; }
  if (!s) { const m = new THREE.Mesh(iceGeo, iceMat); m.scale.set(r * 1.15, r * 1.3, r * 1.15); m.renderOrder = 2; scene.add(m); s = { m, pos, yOff }; shells.set(owner, s); }
  s.m.position.set(pos.x, pos.y + yOff, pos.z);
}

// rain on the hero's surroundings, set by game/weather.js (0 indoors, in trials and under the ground)
const outdoorRain = () => (S.inShrine ? 0 : S.wet || 0);

// ---------- grass fires ----------
const grassFires = []; // { x, z, y, r, maxR, t, grow, burnOut, slot, draft }
const patchT = [0, 0, 0, 0]; // seconds until each burnt patch regrows
const REGROW = 120;
const HEAT_COL = new THREE.Color(0xffc890);
let draftHint = false;
function grassBurnable(x, z, y) { return !S.inShrine && grassAt(x, z) > 0.35 && terrainH(x, z) > SEA + 0.8 && (y === undefined || y - terrainH(x, z) < 1.6); }
function inBurnt(x, z) { for (const b of grassBurns) if (b.z > 0 && Math.hypot(x - b.x, z - b.y) < b.z * 0.8) return true; return false; }
function igniteGrass(x, z, bolt = false) {
  if (!grassCatches(outdoorRain(), bolt)) return null; // a downpour keeps grass from catching (stage 4)
  if (!grassBurnable(x, z) || inBurnt(x, z) || grassFires.some((g) => Math.hypot(x - g.x, z - g.z) < g.maxR)) return null;
  let slot = grassBurns.findIndex((b) => b.z === 0);
  if (slot < 0) { slot = patchT.indexOf(Math.min(...patchT)); grassFires.splice(0, grassFires.length, ...grassFires.filter((g) => g.slot !== slot)); }
  const y = terrainH(x, z);
  const g = { x, z, y, r: 0.4, maxR: 5.5, t: 0, grow: 3.2, burnOut: 5, slot, draft: null };
  grassBurns[slot].set(x, z, 0.01, 0); patchT[slot] = REGROW;
  // the heat rises: a short-lived updraft over the fire (decayed and removed by updateAbility like the 风铃 one)
  const u = updraft(x, z, 3.4, y + 26, true, y - 0.5); u.life = g.grow + g.burnOut + 1;
  u.mesh.material = windMat.clone(); u.mesh.material.transparent = true; u.mesh.material.uniforms = { time: windMat.uniforms.time, col: { value: HEAT_COL } }; u.heat = true;
  g.draft = u; grassFires.push(g); sfx('ignite');
  if (!draftHint && Math.hypot(P.pos.x - x, P.pos.z - z) < 40) { draftHint = true; toast('草地烧起来了，热气流可以把你托上天空'); }
  return g;
}
function grassFireAt(x, z, y) { for (const g of grassFires) if (g.t < g.grow + g.burnOut && Math.hypot(x - g.x, z - g.z) < g.r && Math.abs(y - g.y) < 2) return g; return null; }

// ---------- fire sources ----------
function isInFire(p) {
  for (const cf of campfires) if (Math.abs(p.x - cf.x) < 0.8 && Math.abs(p.z - cf.z) < 0.8 && p.y > cf.y - 0.2 && p.y < cf.y + 1.8) return true;
  for (const t of things) if (t.el.fire > 0 && !t.gone() && thingCenter(t, _q).distanceTo(p) < t.r + 0.3) return true;
  return !!grassFireAt(p.x, p.z, p.y) && p.y - terrainH(p.x, p.z) < 1.4;
}

// ---------- hits ----------
function onEvent(t, ev) {
  if (!ev) return;
  const c = thingCenter(t, _p);
  if (ev === 'ignite') { sfx('ignite'); emit(c, 8, 0xff8a30, 2, 0.5, 0.4, -3, t.r); }
  else if (ev === 'freeze') { sfx('freeze'); emit(c, 10, 0xd8f4ff, 2, 0.5, 0.3, 1, t.r); }
  else if (ev === 'thaw') emit(c, 8, 0x9fd8ff, 1.5, 0.5, 0.25, 4, t.r);
  else if (ev === 'extinguish' || ev === 'dry') { sfx('steam'); emit(c, 10, 0x9aa0a8, 1.5, 0.8, 0.5, -2, t.r); }
  else if (ev === 'shock') { sfx('zap'); emit(c, 10, 0xfff27a, 5, 0.25, 0.25, 0, t.r); }
  else if (ev === 'burnout') { t.destroy('burn'); clearElem(t.el); }
}
// power: strength of the hit (1 = an arrow); from: where it came from (gust direction)
function applyElement(p, el, r = 1.2, opts = {}) {
  const power = opts.power ?? 1; let n = 0;
  for (const t of nearThings(p, r, near).slice()) {
    if (t.gone()) continue;
    const ev = hitElem(t.el, t.mat, el, power);
    if (el === EL.WIND) {
      if (t.el.fire > 0) t.fanT = 4;
      if (t.pr && S.phys) { thingCenter(t, _q); const d = _q.clone().sub(opts.from || p); const L = Math.hypot(d.x, d.z) || 1; const k = 6 * power * (1 - Math.min(1, L / (r + 1)) * 0.6);
        S.phys.impulse(t.pr, (d.x / L) * k * 6, 4 * k, (d.z / L) * k * 6); }
      n++; continue;
    }
    if (ev) { n++; onEvent(t, ev); }
  }
  if (el === EL.WIND) for (const g of grassFires) if (Math.hypot(g.x - p.x, g.z - p.z) < r + g.maxR && g.t < g.grow) g.maxR = Math.min(8.5, g.maxR * 1.35);
  if (fn.elemActors) n += fn.elemActors(p, el, r, opts) || 0;
  if (el === EL.FIRE && grassBurnable(p.x, p.z, p.y) && igniteGrass(p.x, p.z, !!opts.bolt)) n++;
  return n;
}

// ---------- per frame ----------
const fires = []; // fire spots this frame: { x, y, z, r }
let actorT = 0, heroBurnT = 0;
function updateElements(dt) {
  sfxT -= dt;
  for (let i = 0; i < 4; i++) if (patchT[i] > 0) { patchT[i] -= dt; if (patchT[i] <= 0) grassBurns[i].set(0, 0, 0, 0); }
  grassU.burnN.value = grassBurns.reduce((n, b) => n + (b.z > 0 ? 1 : 0), 0); // the grass shader skips burn tests when 0
  const px = P.pos.x, pz = P.pos.z;
  // fire spots: campfires near the hero, burning things, spreading grass fires
  fires.length = 0;
  for (const cf of campfires) if (Math.abs(cf.x - px) + Math.abs(cf.z - pz) < FAR) fires.push({ x: cf.x, y: cf.y + 0.4, z: cf.z, r: 0.9, camp: true });
  for (const t of things) if (t.el.fire > 0 && !t.gone()) { thingCenter(t, _q); fires.push({ x: _q.x, y: _q.y, z: _q.z, r: t.r + fireReach(t.el, t.mat, t.fanT > 0), thing: t }); }
  for (let i = grassFires.length - 1; i >= 0; i--) {
    const g = grassFires[i]; g.t += dt;
    if (g.t < g.grow && !grassCatches(outdoorRain())) g.maxR = Math.max(g.r, g.maxR - dt * 1.5); // rain holds a spreading fire back
    if (g.t < g.grow) { g.r = Math.min(g.maxR, 0.4 + (g.maxR - 0.4) * (g.t / g.grow)); grassBurns[g.slot].set(g.x, g.z, g.r, 0); }
    if (g.t > g.grow + g.burnOut) { grassFires.splice(i, 1); continue; }
    fires.push({ x: g.x, y: g.y, z: g.z, r: g.r, grass: g });
    // flames: a ring at the front while it spreads, embers inside after
    if (Math.abs(g.x - px) + Math.abs(g.z - pz) < 90) {
      const front = g.t < g.grow, k = front ? 5 : 2;
      for (let j = 0; j < k; j++) { const a = Math.random() * 6.283, rr = front ? g.r * (0.85 + Math.random() * 0.2) : g.r * Math.sqrt(Math.random());
        const x = g.x + Math.cos(a) * rr, z = g.z + Math.sin(a) * rr; _p.set(x, terrainH(x, z) + 0.2, z);
        emit(_p, 1, front ? (Math.random() < 0.5 ? 0xff7a2a : 0xffc040) : 0xff5a20, 1.2, front ? 0.7 : 0.4, front ? 0.55 : 0.3, -4, 0.3); }
    }
  }
  // things: step their state, with "next to a fire" and "in water" worked out here
  for (let i = things.length - 1; i >= 0; i--) { // backwards: a thing that burns out leaves the list
    const t = things[i];
    if (t.gone()) { if (elemActive(t.el)) { clearElem(t.el); iceShell(t, false); } continue; }
    if (Math.abs(t.pos.x - px) + Math.abs(t.pos.z - pz) > FAR && !elemActive(t.el)) continue;
    thingCenter(t, _p);
    let nearFire = false;
    for (const f of fires) { if (f.thing === t) continue; const dx = f.x - _p.x, dz = f.z - _p.z, rr = f.r + t.r * 0.5; if (dx * dx + dz * dz < rr * rr && Math.abs(f.y - _p.y) < rr + 0.8) { nearFire = true; break; } }
    if (!nearFire && !elemActive(t.el)) continue;
    const inWater = _p.y < SEA - 0.2 && terrainH(_p.x, _p.z) < SEA;
    for (const ev of stepElem(t.el, t.mat, dt, { nearFire, inWater, rain: outdoorRain() })) onEvent(t, ev);
    if (t.gone() || t.removed) continue;
    if (t.fanT > 0) t.fanT -= dt;
    iceShell(t, t.el.frozen > 0, t.pos, t.r, t.yOff);
    if (t.el.fire > 0 && Math.abs(_p.x - px) + Math.abs(_p.z - pz) < 80) emit(_p, t.fanT > 0 ? 3 : 2, Math.random() < 0.5 ? 0xff7a2a : 0xffc040, 1.2, 0.6, 0.5, -4, t.r * 1.2);
    // a shock runs on through touching conductive things
    if (t.el.shock > 1 && conducts(t.el, t.mat)) for (const o of nearThings(_p, t.r + 0.6, near)) if (o !== t && o.el.shock <= 0 && conducts(o.el, o.mat)) onEvent(o, hitElem(o.el, o.mat, EL.SHOCK, 0.8));
  }
  // creatures standing in fire catch it (a few times a second is enough)
  actorT -= dt;
  if (actorT <= 0) { actorT = 0.25; if (fn.elemActors) for (const f of fires) { _q.set(f.x, f.y, f.z); fn.elemActors(_q, EL.FIRE, f.camp ? 0.6 : f.r, { ambient: true }); } }
  // the hero standing in fire gets burnt
  heroBurnT -= dt;
  if (heroBurnT <= 0 && !S.inShrine && P.state !== 'dead' && P.state !== 'glide' && P.state !== 'zip') {
    _p.set(P.pos.x, P.pos.y + 0.3, P.pos.z);
    let hot = false;
    for (const f of fires) { if (f.grass && f.grass.t > f.grass.grow) continue; const rr = f.camp ? 0.7 : f.grass ? f.r * 0.9 : f.r * 0.6; if ((f.x - _p.x) ** 2 + (f.z - _p.z) ** 2 < rr * rr && Math.abs(f.y - _p.y) < 1.6) { hot = true; break; } }
    if (hot && fn.hurt) { heroBurnT = 1; fn.hurt(1, null, true); emit(_p, 10, 0xff8a30, 2, 0.5, 0.35, -3, 0.6); toast('好烫！'); }
  }
  for (const [owner, s] of shells) s.m.position.set(s.pos.x, s.pos.y + s.yOff, s.pos.z);
}

export { applyElement, updateElements, igniteGrass, isInFire, iceShell, grassFires, grassBurnable, fires };
