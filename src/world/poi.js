// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { buildFence, buildLamp, mesh, outline, rockGeo, toon } from '../render/models.js';
import { S, fn } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { FLATS, terrainH } from './terrain.js';
import { addCol, groundAt } from './colliders.js';
import { ROOF, ROOF2, STONE, STONE2, WOOD, house, lamps, sbox, scyl } from './structures.js';
import { addBarrel, addPot } from './breakables.js';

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

export { markers, AXLE, interactables, VIL, campfires, pillarGlow };
