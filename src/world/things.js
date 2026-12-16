// 天轴回响 — original open-world adventure. All content original.
// ---------- things: one registry for every physical object in the world ----------
// Crates, clay pots, barrels and 星砂 blocks all register here with the same shape, so systems that
// act on "an object" (elements now; grabbing and building in stage 1) work on any of them:
//   kind    'crate' | 'pot' | 'barrel' | 'block' | ...
//   mat     material key from sim/elements.js MATS (wood, clay, stone, metal, light, ...)
//   obj     the Object3D that shows it;  pos: its live position (base or centre, see yOff)
//   yOff    height of its centre above pos;  r: radius used for picking and contact
//   body    Rapier rigid body for physics-driven things, else null (static things)
//   pr      the physics prop record (S.phys.addBox) when it has a body
//   col     its collider in the spatial hash (colliders.js), if any
//   gone()  true while it is broken / not in the world (it may come back, e.g. pots regrow)
//   destroy(cause)  break it for good or until it respawns; cause: 'burn', 'hit', ...
//   el      element state (sim/elements.js), owned by world/elemental.js
import * as THREE from 'three';
import { S } from '../core/util.js';
import { newElem } from '../sim/elements.js';

const things = []; S.things = things;
let nextId = 1;
function addThing(t) {
  const th = { id: nextId++, yOff: 0, r: 0.5, body: null, pr: null, col: null, gone: () => false, destroy: () => {}, ...t, el: newElem() };
  things.push(th); return th;
}
function removeThing(t) { const i = things.indexOf(t); if (i >= 0) things.splice(i, 1); t.removed = true; }
const _c = new THREE.Vector3();
function thingCenter(t, out = _c) { return out.set(t.pos.x, t.pos.y + t.yOff, t.pos.z); }
// things whose centre is within r (plus their own radius) of a point
function nearThings(p, r, out = []) {
  out.length = 0;
  for (const t of things) {
    if (t.gone()) continue;
    const dx = t.pos.x - p.x, dz = t.pos.z - p.z, rr = r + t.r; if (dx * dx + dz * dz > rr * rr) continue;
    const dy = t.pos.y + t.yOff - p.y; if (Math.abs(dy) > r + t.r + 0.5) continue;
    out.push(t);
  }
  return out;
}
// first thing a ray hits (sphere test on each thing's centre and radius); for grabbing in stage 1
function pickThing(o, dir, maxD = 30, filter = null) {
  let best = null, bd = maxD;
  for (const t of things) {
    if (t.gone() || (filter && !filter(t))) continue;
    thingCenter(t); const lx = _c.x - o.x, ly = _c.y - o.y, lz = _c.z - o.z;
    const tc = lx * dir.x + ly * dir.y + lz * dir.z; if (tc < 0) continue;
    const d2 = lx * lx + ly * ly + lz * lz - tc * tc, r2 = t.r * t.r; if (d2 > r2) continue;
    const th = tc - Math.sqrt(r2 - d2); if (th < bd) { bd = th; best = t; }
  }
  return best ? { thing: best, dist: bd } : null;
}

export { things, addThing, removeThing, nearThings, pickThing, thingCenter };
