// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { gradTex } from '../render/models.js';
import { S, fn } from '../core/util.js';
import { camera, scene } from '../core/renderer.js';
import { P, RAD, camFwd } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { boxCol, groundAt, raycast, remCol } from '../world/colliders.js';
import { updraft, updrafts, windMat } from '../world/updrafts.js';
import { crates } from '../world/props.js';
import { addThing, pickThing, removeThing, thingCenter } from '../world/things.js';
import { applyElement } from '../world/elemental.js';
import { act, tap } from '../player/input.js';
import { cam } from '../player/camera.js';

// ---------- abilities (织光手甲) ----------
const ABIL = [
  { name: '光索', cost: 20, desc: '向准星处射出光索，将自己拉过去。可以拉上较高的平台边缘。' },
  { name: '星砂构筑', cost: 25, desc: '在准星处凝出一块星砂踏台；在空中对着天空使用则会出现在脚下。最多同时存在 3 块。' },
  { name: '风铃', cost: 35, desc: '在脚下唤起上升气流，把你托上高空，之后可以展开叶翼滑翔。' },
  { name: '缀合', cost: 10, desc: '用灵光抓起木板、木桩、木箱，移到别的物件上再按一次就把它们粘在一起，可以搭桥、搭台阶。' },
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
  if (S.wheel) { if (grab) grab.d = Math.max(2.5, Math.min(8, grab.d - S.wheel * 0.5)); else cycleAbil(S.wheel > 0 ? 1 : -1); S.wheel = 0; }
  if (tap('Digit1')) selAbil(0); if (tap('Digit2')) selAbil(1); if (tap('Digit3')) selAbil(2); if (tap('Digit4')) selAbil(3);
  if (act.abilCycle()) cycleAbil(1);
  const held = act.abilHeld() && P.abil[P.sel] && ['ground', 'air', 'glide', 'climb', 'swim'].includes(P.state);
  S.abilAiming = (held && P.sel !== 2) || !!grab;
  ghost.visible = ring.visible = false;
  if (held && P.sel === 3 && !grab) { const t = bondTarget(); if (t) { ring.visible = true; ring.position.copy(thingCenter(t)); ring.lookAt(camera.position); } }
  updateGrab(dt);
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
function removeBlock(b) { if (b.thing) removeThing(b.thing); scene.remove(b.m); remCol(b.col); S.phys.remStatic(b.col); for (const c of crates) c.body.wakeUp(); blocks.splice(blocks.indexOf(b), 1); emit(new THREE.Vector3(b.x, b.y + 0.6, b.z), 14, 0x8fe8ff, 3, 0.6, 0.4, -1, 2); }
function selAbil(i) { if (P.abil[i]) { if (grab && i !== 3) letGo(); P.sel = i; audio.sfx('tick'); } }
function cycleAbil(d) { const n = ABIL.length; for (let k = 1; k <= n; k++) { const i = (P.sel + d * k + n * 3) % n; if (P.abil[i]) { selAbil(i); return; } } }
function useAbility() {
  const A = ABIL[P.sel];
  if (P.sel === 3 && grab) { release(); return; }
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
    b.thing = addThing({ kind: 'block', mat: 'light', obj: m, pos: m.position, r: 1.6, col });
    if (Math.abs(P.pos.x - s.x) < 1.5 + RAD && Math.abs(P.pos.z - s.z) < 1.5 + RAD && P.pos.y < s.y + 1.2 && P.pos.y > s.y - 1.8) { P.pos.y = s.y + 1.2; if (P.state !== 'climb') { P.state = 'ground'; P.vel.y = 0; } }
    emit(m.position, 20, 0x8fe8ff, 4, 0.6, 0.4, 0, 2.5); audio.sfx('build');
  } else if (P.sel === 3) {
    if (!S.phys.world) { toast('缀合在这台设备上用不了'); return; }
    const t = bondTarget(); if (!t) { toast('准星对准木板、木桩或木箱'); return; }
    P.en -= A.cost; takeHold(t);
  } else {
    P.en -= A.cost;
    const u = updraft(P.pos.x, P.pos.z, 2.4, P.pos.y + 30, true, P.pos.y - 1.5); u.life = 4.5; u.mesh.material = windMat.clone(); u.mesh.material.transparent = true;
    u.mesh.material.uniforms = windMat.uniforms;
    if (P.state === 'ground' || P.state === 'climb' || P.state === 'swim') { P.state = 'air'; P.vel.y = 14; P.climb = null; }
    emit(P.pos, 30, 0xbaffd8, 6, 0.8, 0.4, -4, 2); audio.sfx('wind');
    // the gust also shoves loose things around you and fans nearby fires
    applyElement(P.pos.clone().setY(P.pos.y + 0.5), 'wind', 7, { from: P.pos });
  }
}

// ---------- 缀合: hold a loose piece in front of you and bond it to another ----------
// The held piece floats where you aim (scroll to move it nearer or farther, R turns it a quarter);
// using 缀合 again bonds it to whatever it touches, or sets it down. Bonded pieces move as one.
let grab = null;
const bonds = []; S.bonds = bonds; // { a, b, joint } between physics props
const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _v = new THREE.Vector3(), _yq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
const holdable = (t) => !!(t.pr && t.body && t.body.translation && !t.gone());
function bondTarget() {
  const o = camera.position.clone().addScaledVector(camFwd, Math.max(1, cam.dist - 0.5));
  const h = pickThing(o, camFwd, 30, holdable);
  return h && thingCenter(h.thing).distanceTo(P.pos) < 22 ? h.thing : null;
}
// all props bonded to pr, pr included
function group(pr) {
  const out = new Set([pr]); let grew = true;
  while (grew) { grew = false; for (const b of bonds) { if (out.has(b.a) && !out.has(b.b)) { out.add(b.b); grew = true; } if (out.has(b.b) && !out.has(b.a)) { out.add(b.a); grew = true; } } }
  return [...out];
}
function float(on, prs) { for (const pr of prs) { if (!S.phys.props.includes(pr)) continue; pr.held = on; pr.body.setGravityScale(on ? 0 : 1, true); pr.body.setLinearDamping(on ? 4 : 0.15); pr.body.setAngularDamping(on ? 6 : 0.4); pr.body.wakeUp(); } }
function takeHold(t) {
  const pr = t.pr, prs = group(pr); float(true, prs);
  _yq.setFromAxisAngle(UP, cam.yaw); const r = pr.body.rotation();
  grab = { pr, prs, thing: t, d: Math.max(3, Math.min(6, thingCenter(t).distanceTo(P.pos))), rot: _yq.clone().invert().multiply(_q.set(r.x, r.y, r.z, r.w)) };
  audio.sfx('zip'); emit(thingCenter(t).clone(), 12, 0xbaffd8, 2, 0.5, 0.3, 0, t.r);
}
function letGo() { if (!grab) return; float(false, grab.prs); grab = null; }
// another piece the held group is touching (their boxes overlap, with a little slack)
const _ba = new THREE.Box3(), _bb = new THREE.Box3();
function touching(prs) {
  let best = null, bd = 1e9;
  for (const t of S.things) {
    if (!holdable(t) || prs.includes(t.pr)) continue;
    const c = thingCenter(t); if (c.distanceTo(grab.pr.mesh.position) > 6) continue;
    _bb.setFromObject(t.obj).expandByScalar(0.12);
    for (const pr of prs) { if (!_ba.setFromObject(pr.mesh).intersectsBox(_bb)) continue; const d = c.distanceTo(pr.mesh.position); if (d < bd) { bd = d; best = { held: pr, other: t.pr }; } }
  }
  return best;
}
function release() {
  const hit = touching(grab.prs);
  if (hit) {
    const joint = S.phys.glue(hit.held, hit.other); bonds.push({ a: hit.held, b: hit.other, joint }); hit.held.bonded = hit.other.bonded = true;
    const at = hit.held.mesh.position.clone().lerp(hit.other.mesh.position, 0.5);
    emit(at, 24, 0xbaffd8, 3, 0.6, 0.35, 0, 0.6); audio.sfx('build'); toast('缀合！');
  } else audio.sfx('tick');
  letGo();
}
function updateGrab(dt) {
  // bonds whose pieces broke or burnt are gone
  for (let i = bonds.length - 1; i >= 0; i--) { const b = bonds[i]; if (!S.phys.props.includes(b.a) || !S.phys.props.includes(b.b)) bonds.splice(i, 1); }
  if (!grab) return;
  if (!S.phys.props.includes(grab.pr) || P.state === 'dead' || S.inShrine) { letGo(); return; }
  P.en = Math.max(0, P.en - 3 * dt); if (P.en <= 0) { toast('手甲灵能耗尽，物件掉下了'); letGo(); return; }
  if (tap('KeyR')) grab.rot.premultiply(_q2.setFromAxisAngle(UP, Math.PI / 2));
  // pull towards the point in front of you, turn to face the way you look
  _v.copy(P.pos).setY(P.pos.y + 1.3).addScaledVector(camFwd, grab.d);
  const p = grab.pr.body.translation(), k = 8;
  const vx = (_v.x - p.x) * k, vy = (_v.y - p.y) * k, vz = (_v.z - p.z) * k, vm = Math.hypot(vx, vy, vz), s = vm > 18 ? 18 / vm : 1;
  grab.pr.body.setLinvel({ x: vx * s, y: vy * s, z: vz * s }, true);
  const r = grab.pr.body.rotation(); _q.set(r.x, r.y, r.z, r.w);
  _q2.setFromAxisAngle(UP, cam.yaw).multiply(grab.rot).multiply(_q.invert()); if (_q2.w < 0) _q2.set(-_q2.x, -_q2.y, -_q2.z, -_q2.w);
  const ang = 2 * Math.acos(Math.min(1, _q2.w)), sn = Math.sqrt(Math.max(1e-9, 1 - _q2.w * _q2.w)), w = Math.min(ang * 6, 8) / sn;
  grab.pr.body.setAngvel(ang < 1e-3 ? { x: 0, y: 0, z: 0 } : { x: _q2.x * w, y: _q2.y * w, z: _q2.z * w }, true);
  // a far-off piece slips out of reach
  if (_v.set(p.x, p.y, p.z).distanceTo(P.pos) > 14) { toast('离得太远，物件掉下了'); letGo(); }
  if (Math.random() < 0.3) emit(_v.clone(), 1, 0xbaffd8, 0.4, 0.4, 0.25, 0, 0.3);
}
// a piece that burnt or was smashed: let go of it, drop its bonds
fn.onPartGone = (pr) => { if (grab && grab.prs.includes(pr)) letGo(); for (let i = bonds.length - 1; i >= 0; i--) if (bonds[i].a === pr || bonds[i].b === pr) bonds.splice(i, 1); };
const isHolding = () => !!grab;

export { ABIL, blocks, bonds, isHolding, letGo, takeHold, release, removeBlock, selAbil, updateAbility, useAbility };
