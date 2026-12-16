// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mesh, outline, toon } from '../render/models.js';
import { S, fn, rr } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { addCol, groundAt, nearCols, remCol } from './colliders.js';
import { addThing, removeThing } from './things.js';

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
  breakables.push(b);
  b.thing = addThing({ kind: 'pot', mat: 'clay', obj: g, pos: g.position, yOff: h / 2, r: r + 0.05, col: b.col, gone: () => !!b.broken, destroy: () => breakObj(b, null) });
  return b;
}
function addBarrel(x, y, z) {
  const g = new THREE.Group();
  const prof = [[0, 0], [0.3, 0], [0.36, 0.25], [0.38, 0.45], [0.36, 0.65], [0.3, 0.9], [0, 0.9]].map(([a, b]) => new THREE.Vector2(a, b));
  const m = mesh(new THREE.LatheGeometry(prof, 18), toon(0x8a5a36, { rim: 0.2 })); outline(m, 0.01); g.add(m);
  for (const yy of [0.12, 0.45, 0.78]) { const hoop = mesh(new THREE.TorusGeometry(yy === 0.45 ? 0.385 : 0.345, 0.02, 6, 24), toon(0x4a4a50), false); hoop.rotation.x = Math.PI / 2; hoop.position.y = yy; g.add(hoop); }
  g.position.set(x, y, z); scene.add(g);
  const b = { kind: 'barrel', g, pos: g.position, r: 0.38, h: 0.9, hp: 2, col: addCol({ t: 'cyl', x, z, r: 0.38, y0: y, y1: y + 0.9, climb: true }), color: 0x8a5a36 };
  breakables.push(b);
  b.thing = addThing({ kind: 'barrel', mat: 'wood', obj: g, pos: g.position, yOff: 0.45, r: 0.42, col: b.col, gone: () => !!b.broken, destroy: () => breakObj(b, null) });
  return b;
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
  if (c.broken) return;
  if (c.thing) removeThing(c.thing);
  c.broken = true; scene.remove(c.mesh); remCol(c.col); S.phys.remove(c);
  breakObj({ kind: 'crate', g: new THREE.Group(), pos: c.mesh.position.clone().setY(c.mesh.position.y - 0.5), r: 0.6, h: 1, color: 0xa07a4a }, P.pos);
  S.crates.splice(S.crates.indexOf(c), 1);
}
function nearTrees(x, z, r) { const out = []; for (const c of nearCols(x, z, r)) if (c.tree && Math.hypot(c.x - x, c.z - z) < r + c.r) out.push(c.tree); return out; }

export { addPot, addBarrel, hitBreakables, breakCrate, nearTrees, breakables, updateBreakables };
