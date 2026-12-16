// 天轴回响 — original open-world adventure. All content original.
import { buildKitProp } from '../render/kit.js';
import { makePhysics } from './physics.js';
import { S, fn } from '../core/util.js';
import { addBlob, scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { terrainH } from './terrain.js';
import { CS, boxCol, cgrid, remCol } from './colliders.js';
import { addThing } from './things.js';
import { breakCrate } from './breakables.js';

// ---------- rigid-body props (Rapier) ----------
S.phys = undefined;
try { S.phys = await makePhysics({ terrainH }); }
catch (e) { // physics engine unavailable (e.g. WebAssembly blocked): props stay put, game still runs
  console.warn('physics disabled', e);
  S.phys = { props: [], addStatic() {}, remStatic() {}, addBox(mesh) { const pr = { mesh, body: { isSleeping: () => true, wakeUp() {} } }; return pr; }, step() {}, push() {}, impulse() {}, remove() {} };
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
    pr.thing = addThing({ kind: 'crate', mat: 'wood', obj: m, pos: m.position, r: 0.62, body: pr.body, pr, col: pr.col, gone: () => !!pr.broken, destroy: () => breakCrate(pr) });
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

export { crates, updateProps };
