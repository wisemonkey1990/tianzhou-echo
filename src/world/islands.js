// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mesh, outline, toon } from '../render/models.js';
import { fn, rand, rr, vnoise } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { addCol, boxCol } from './colliders.js';
import { STONE, WOOD } from './structures.js';
import { interactables, markers } from './poi.js';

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
island(-205, 150, 30, 22, { chest: { arrows: 10, cryst: 3, weapon: 'reed' }, cx: 4 });
island(-255, 138, 105, 16, { chest: { weapon: 'frost' }, cx: -3 });
island(-150, 168, 150, 15, { chest: { seed: 1, weapon: 'dawn' } });
island(-90, 158, 60, 12, { chest: { food: 'goldsoup', cryst: 5 } });
island(230, 160, -185, 24, { chest: { arrows: 15, weapon: 'thunder' }, cz: 5 });
island(295, 175, -95, 15, { chest: { seed: 1, weapon: 'tide' } });
island(150, 185, -255, 18, { chest: { cryst: 8, arrows: 5, weapon: 'aster' } });
island(90, 172, -150, 11, {});
const CROWN = island(0, 252, -64, 42, { grass: 0x9bd36a });
{
  // crown ruins: ring of pillars & altar
  const g = CROWN.g;
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; const p = mesh(new THREE.CylinderGeometry(1, 1.2, 9, 8), STONE); p.position.set(Math.cos(a) * 34, 4.5, Math.sin(a) * 34); g.add(p); addCol({ t: 'cyl', x: CROWN.x + Math.cos(a) * 34, z: CROWN.z + Math.sin(a) * 34, r: 1.1, y0: CROWN.y, y1: CROWN.y + 9 }); }
  markers.push({ x: 0, z: -64, label: '天轴之冠', type: 'crown' });
}

export { CROWN, islands, chests };
