// 天轴回响 — original open-world adventure. All content original.
// ---------- zones: content built when the hero comes near and dropped when far ----------
// Everything added in stage 2 (trials, sky islands, chasms, camps, seeds, the dark layer's floor) lives in
// zones. A zone is built the first time the hero is within its radius and dropped (meshes, colliders,
// prompts and wind columns taken out again) once the hero is well past it (sim/atlas.js zoneWant), so
// the world at load and its fingerprint stay as they were, and far-off content costs nothing.
// layer: 'surface' zones follow the hero on the surface, 'dark' zones in the dark layer. Inside a trial
// nothing changes, so the trial's doorway is still there when the hero walks back out.
import * as THREE from 'three';
import { bake, mesh } from '../render/models.js';
import { S } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { addCol, boxCol, remCol } from './colliders.js';
import { interactables } from './poi.js';
import { updraft, updrafts } from './updrafts.js';
import { zoneWant } from '../sim/atlas.js';

const zones = []; S.zones = zones;
// z: { id, x, z, r, layer, parent?, build(kit, zone), drop?(kit, zone), bake? }
function addZone(z) { const zz = { r: 120, layer: 'surface', built: null, builds: 0, ...z }; zones.push(zz); return zz; }

// a kit records everything a zone adds, so dropping it takes all of it out again
function makeKit(parent) {
  const g = new THREE.Group(); parent.add(g);
  const k = {
    g, cols: [], inters: [], drafts: [], mats: [], things: [],
    add(o, p = g) { p.add(o); return o; },
    mesh(geo, mat, x = 0, y = 0, z = 0, p = g, cast = true) { const m = mesh(geo, mat, cast); m.position.set(x, y, z); p.add(m); return m; },
    col(c) { addCol(c); k.cols.push(c); return c; },
    box(x, y, z, w, h, d, o = {}) { const c = boxCol(x, y, z, w, h, d, o); k.cols.push(c); return c; },
    cyl(x, z, r, y0, y1, o = {}) { return k.col({ t: 'cyl', x, z, r, y0, y1, ...o }); },
    inter(it) { interactables.push(it); k.inters.push(it); return it; },
    draft(x, z, r, top, baseY) { const u = updraft(x, z, r, top, true, baseY); k.drafts.push(u); return u; },
    mat(m) { k.mats.push(m); return m; },
  };
  return k;
}
function buildZone(z) {
  const k = makeKit(z.parent || scene); z.built = k; z.builds++;
  z.build(k, z);
  if (z.bake) { // baking merges meshes into new ones: free the geometries it left behind
    const before = []; k.g.traverse((o) => { if (o.geometry && !o.userData.shared) before.push(o.geometry); });
    bake(k.g, z.keep || []);
    const now = new Set(); k.g.traverse((o) => { if (o.geometry) now.add(o.geometry); });
    for (const g of new Set(before)) if (!now.has(g)) g.dispose();
  }
}
function dropZone(z) {
  const k = z.built; if (!k) return; z.built = null;
  z.drop?.(k, z);
  k.g.parent?.remove(k.g);
  k.g.traverse((o) => { if (o.geometry && !o.userData.shared) o.geometry.dispose(); });
  for (const m of k.mats) m.dispose();
  for (const c of k.cols) remCol(c);
  for (const it of k.inters) { const i = interactables.indexOf(it); if (i >= 0) interactables.splice(i, 1); }
  for (const u of k.drafts) { const i = updrafts.indexOf(u); if (i >= 0) updrafts.splice(i, 1); scene.remove(u.mesh); u.mesh.geometry.dispose(); }
}
// which layer the hero is on: 'surface', 'dark', or null inside a trial (zones stay as they are)
function heroLayer() { return S.inShrine ? (S.inShrine.dark ? 'dark' : null) : 'surface'; }
let zT = 0;
function updateZones(dt, force = false) {
  zT -= dt; if (zT > 0 && !force) return; zT = 0.3;
  const layer = heroLayer(); if (!layer) return;
  for (const z of zones) {
    if (z.layer !== layer) continue;
    const want = zoneWant(Math.hypot(z.x - P.pos.x, z.z - P.pos.z), !!z.built, z.r);
    if (want && !z.built) buildZone(z); else if (!want && z.built) dropZone(z);
  }
}

export { zones, addZone, buildZone, dropZone, updateZones, heroLayer };
