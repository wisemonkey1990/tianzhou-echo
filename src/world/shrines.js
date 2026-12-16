// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mesh, toon } from '../render/models.js';
import { fn } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { Q } from '../core/state.js';
import { addCol, boxCol, groundAt } from './colliders.js';
import { STONE2 } from './structures.js';
import { interactables, markers } from './poi.js';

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

export { SHRINES, mainDone, MAIN_SHRINES };
