// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { bake, mesh, outline, toon } from '../render/models.js';
import { buildKitFloor, buildKitHouse } from '../render/kit.js';
import { S, fn, lerp } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { HEIGHT, P, RAD, dayNight } from '../core/state.js';
import { audio } from '../core/audio.js';
import { terrainH } from './terrain.js';
import { grassHoles } from './grass.js';
import { addCol, boxCol, pushOut, remCol } from './colliders.js';

// ---------- structure helpers ----------
const STONE = toon(0xb9ad98), STONE2 = toon(0x8f8676), WOOD = toon(0x8a5a36), ROOF = toon(0xb5523b), ROOF2 = toon(0x3f6f8f), PLASTER = toon(0xf0e4c8);
const GLOW = new THREE.MeshBasicMaterial({ color: 0x7fe0ff }), GLOWG = new THREE.MeshBasicMaterial({ color: 0xffd36b });
function sbox(parent, x, y, z, w, h, d, mat, col = true, o = {}) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); parent.add(m);
  if (col) m.userData.col = boxCol(x, y, z, w, h, d, o);
  return m;
}
function scyl(parent, x, y, z, r, h, mat, col = true, seg = 10, o = {}) {
  const m = mesh(new THREE.CylinderGeometry(r, r, h, seg), mat); m.position.set(x, y + h / 2, z); parent.add(m);
  if (col) addCol({ t: 'cyl', x, z, r, y0: y, y1: y + h, ...o });
  return m;
}
// enterable houses: hollow walls, a hinged door, wooden floor, furniture and a warm interior light
const houses = [];
const FURN = { wood: toon(0x8a5a36, { rim: 0.2 }), dark: toon(0x5b3a24), cloth: toon(0xd8c8a8), red: toon(0xb04a3a), blue: toon(0x3f6f8f), clay: toon(0xc0784a, { rim: 0.2 }) };
function furnBox(parent, x, y, z, w, h, d, mat) { const m = mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y + h / 2, z); outline(m, 0.008); parent.add(m); return m; }
function house(x, z, rot, w, d, roofMat, opts = {}) {
  const nx = Math.max(2, Math.round(w / 2)), nz = Math.max(3, Math.round(d / 2));
  // floor must clear the terrain everywhere inside the footprint
  let y = -1e9; for (let i = -1; i <= 1; i += 0.25) for (let j = -1; j <= 1; j += 0.25) y = Math.max(y, terrainH(x + i * nx, z + j * nz));
  y -= 0.05;
  const k = buildKitHouse({ nx, nz, style: opts.brick ? 'brick' : 'plaster', roofTint: roofMat === ROOF2 ? 0x8fb4d8 : null, wallTint: opts.wall || null, seed: Math.abs(x * 7 + z) | 0, vines: (x + z) % 2 === 0 });
  const g = k.group; g.position.set(x, y, z); g.rotation.y = rot; scene.add(g);
  const W = k.w, D = k.d, H = k.h, FL = 0.12;
  const found = mesh(new THREE.BoxGeometry(W + 0.5, 2.4, D + 0.5), toon(0x9e958a)); found.position.y = FL - 1.2; g.add(found);
  const fl = buildKitFloor(nx, nz); fl.position.y = FL + 0.01; g.add(fl);
  // local -> world AABB collider
  const cR = Math.cos(rot), sR = Math.sin(rot);
  const wpt = (lx, lz) => [x + lx * cR + lz * sR, z - lx * sR + lz * cR];
  const lbox = (x0, x1, y0, y1, z0, z1, o = {}) => { const a = wpt(x0, z0), b2 = wpt(x1, z1); return addCol({ t: 'box', x0: Math.min(a[0], b2[0]), x1: Math.max(a[0], b2[0]), z0: Math.min(a[1], b2[1]), z1: Math.max(a[1], b2[1]), y0: y + y0, y1: y + y1, house: true, ...o }); };
  const T0 = -0.31, T1 = 0.09; // wall thickness around the wall line (outer, inner)
  // floor you can stand on
  lbox(-W / 2, W / 2, -1, FL, -D / 2, D / 2, { climb: false });
  // walls (front wall has a doorway)
  const dx = k.doorX;
  lbox(-W / 2, dx - 0.62, 0, H, -D / 2 + T0, -D / 2 + T1); lbox(dx + 0.62, W / 2, 0, H, -D / 2 + T0, -D / 2 + T1);
  lbox(dx - 0.62, dx + 0.62, 2.45, H, -D / 2 + T0, -D / 2 + T1);
  lbox(-W / 2, W / 2, 0, H, D / 2 - T1, D / 2 - T0);
  lbox(-W / 2 + T0, -W / 2 + T1, 0, H, -D / 2, D / 2); lbox(W / 2 - T1, W / 2 - T0, 0, H, -D / 2, D / 2);
  // roof: stand on it from outside, and a ceiling so the camera stays inside
  lbox(-W / 2 - 0.4, W / 2 + 0.4, H, H + 0.35, -D / 2 - 0.4, D / 2 + 0.4, { climb: false }); // ceiling: closes the gap between wall tops and roof
  lbox(-W * 0.3, W * 0.3, H, H + (k.roofTop - H) * 0.6, -D / 2, D / 2, { climb: false });
  // door
  const hingeW = new THREE.Vector3(); k.door.getWorldPosition(hingeW);
  const hx0 = dx - 0.55, hz0 = -D / 2 - 0.02;
  const doorCol = (ang = 0) => { // AABB of the door leaf at its current swing angle (house-local), 1.1 m wide
    const ex = hx0 + Math.cos(ang) * 1.1, ez = hz0 - Math.sin(ang) * 1.1;
    return lbox(Math.min(hx0, ex) - 0.07, Math.max(hx0, ex) + 0.07, 0, 2.4, Math.min(hz0, ez) - 0.07, Math.max(hz0, ez) + 0.07, { climb: false, noCam: true }); };
  const hs = { dx, g, x, y, z, rot, W, D, H, FL, door: k.door, open: 0, want: 0, doorCol: doorCol(), mkDoorCol: doorCol, wpt, inside: false };
  // furniture (original designs)
  const inr = new THREE.Group(); inr.position.y = FL; g.add(inr);
  const bx = W / 2 - 1.1, bz = D / 2 - 1.3;
  furnBox(inr, bx, 0, bz, 1.2, 0.45, 2.1, FURN.wood); furnBox(inr, bx, 0.45, bz + 0.1, 1.1, 0.14, 1.85, FURN.cloth); furnBox(inr, bx, 0.45, bz - 0.85, 0.8, 0.16, 0.35, FURN.blue); furnBox(inr, bx, 0, bz + 1.0, 1.2, 0.9, 0.1, FURN.dark);
  lbox(bx - 0.6, bx + 0.6, FL, FL + 0.55, bz - 1.05, bz + 1.05, { climb: false });
  const tx = -W / 2 + 1.6, tz = 0.4;
  furnBox(inr, tx, 0.72, tz, 1.3, 0.08, 0.9, FURN.wood); for (const [a, c] of [[-0.55, -0.35], [0.55, -0.35], [-0.55, 0.35], [0.55, 0.35]]) furnBox(inr, tx + a, 0, tz + c, 0.08, 0.72, 0.08, FURN.dark);
  lbox(tx - 0.65, tx + 0.65, FL, FL + 0.8, tz - 0.45, tz + 0.45, { climb: false });
  const chairs = [];
  for (const sd of [-1, 1]) { const cz = tz + sd * 0.85, c = new THREE.Group(); c.position.set(tx, 0, cz); inr.add(c);
    furnBox(c, 0, 0.42, 0, 0.45, 0.06, 0.45, FURN.wood); for (const [a, b3] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) furnBox(c, a, 0, b3, 0.05, 0.42, 0.05, FURN.dark); furnBox(c, 0, 0.42, sd * 0.2, 0.45, 0.5, 0.05, FURN.wood);
    lbox(tx - 0.24, tx + 0.24, FL, FL + 0.48, cz - 0.24, cz + 0.24, { climb: false, noCam: true });
    chairs.push({ lx: tx, lz: cz, face: sd > 0 ? 0 : Math.PI }); }
  // shelf with jars
  const sx = -W / 2 + 0.45, sz = D / 2 - 1.2;
  furnBox(inr, sx, 0, sz, 0.4, 1.6, 1.2, FURN.dark); for (let i = 0; i < 3; i++) furnBox(inr, sx + 0.05, 0.4 + i * 0.5, sz, 0.38, 0.05, 1.15, FURN.wood);
  lbox(sx - 0.2, sx + 0.25, FL, FL + 1.6, sz - 0.6, sz + 0.6, { climb: false });
  // rug
  const rug = mesh(new THREE.CircleGeometry(1.1, 24), FURN.red); rug.rotation.x = -Math.PI / 2; rug.scale.set(1.2, 0.8, 1); rug.position.set(0, 0.015, -0.6); inr.add(rug);
  // interactions
  const toW = (lx, lz, ly = 0) => { const [wx, wz] = wpt(lx, lz); return new THREE.Vector3(wx, y + FL + ly, wz); };
  const doorPos = toW(dx, -D / 2, 0);
  S.interactables.push({ pos: doorPos, r: 2.2, get label() { return hs.want ? '关门' : '开门'; }, act: () => { hs.want = hs.want ? 0 : 1; audio.sfx('door'); } });
  S.interactables.push({ pos: toW(bx, bz), r: 1.9, label: '睡觉（到第二天早晨）', act: () => fn.sleepInBed(toW(bx, bz, 0.55), rot) });
  for (const ch of chairs) S.interactables.push({ pos: toW(ch.lx, ch.lz), r: 1.3, label: '坐下', act: () => fn.sitOn(toW(ch.lx, ch.lz, 0), rot + ch.face) });
  bake(inr); hs.inr = inr;
  hs.lightPos = toW(0, 0, 2.5);
  hs.chimney = toW(W / 2 - 1.2, D / 2 - 1.5, H + 3.4 - FL);
  // breakables: pots on the floor and shelf, barrel + pots outside by the wall
  queueMicrotask(() => {
    const pp = (lx, lz, ly, big) => { const v = toW(lx, lz, ly); fn.addPot(v.x, v.y, v.z, big); };
    pp(sx + 0.6, sz + 0.2, 0, true); pp(sx + 0.55, sz - 0.5, 0, false); pp(sx + 0.02, sz - 0.3, 0.45, false); pp(sx + 0.02, sz + 0.3, 0.95, false);
    const out = (lx, lz) => { const [wx, wz] = wpt(lx, lz); return [wx, terrainH(wx, wz), wz]; };
    { const [a1, b1, c1] = out(-W / 2 + 0.6, -D / 2 - 0.8); fn.addBarrel(a1, b1, c1); }
    { const [a1, b1, c1] = out(-W / 2 + 1.4, -D / 2 - 0.7); fn.addPot(a1, b1, c1, true); }
    { const [a1, b1, c1] = out(W / 2 + 0.8, 0.5); fn.addPot(a1, b1, c1, false); fn.addBarrel(a1, b1, c1 + 0.9 * Math.cos(rot)); }
  });
  { const i = houses.length; if (i < 8) { const rx = Math.abs(Math.cos(rot)) > 0.5; grassHoles[i].set(x, z, (rx ? W : D) / 2 + 0.3, (rx ? D : W) / 2 + 0.3); } }
  houses.push(hs);
  return g;
}
const houseLight = new THREE.PointLight(0xffc888, 0, 10, 1.4); scene.add(houseLight);
// night lighting: a fixed pool of lights follows the nearest street lamps (fixed count = no shader recompiles)
const lamps = [];
const lampPool = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffc070, 0, 16, 1.5); scene.add(l); return l; });
function updateLamps(dt) {
  const n = dayNight.night;
  const sorted = lamps.slice().sort((a, b) => a.p.distanceToSquared(P.pos) - b.p.distanceToSquared(P.pos));
  lampPool.forEach((l, i) => { const lp = sorted[i]; if (!lp || S.inShrine) { l.intensity = 0; return; } l.position.copy(lp.p); l.intensity = lerp(l.intensity, n * 14 * (1 + Math.sin(S.animT * 7 + i) * 0.04), Math.min(1, dt * 3)); });
  for (const lp of lamps) lp.lan.material.color.setRGB(1, 0.83, 0.54).multiplyScalar(0.55 + n * 0.9);
}
function updateHouses(dt) {
  let near = null, nd = 1e9;
  for (const h of houses) {
    const d = Math.hypot(P.pos.x - h.x, P.pos.z - h.z);
    if (d < nd) { nd = d; near = h; }
    h.inr.visible = d < 45;
    // doors swing smoothly; collider only while (mostly) closed
    if (d < 40) {
      const prev = h.open; h.open = lerp(h.open, h.want, Math.min(1, dt * 5)); if (Math.abs(h.open - h.want) < 0.002) h.open = h.want;
      h.door.rotation.y = -h.open * 1.75;
      if (h.open !== prev || !h.doorCol) { // the leaf is solid at every angle; while swinging it nudges the player aside
        if (h.doorCol) remCol(h.doorCol); h.doorCol = h.mkDoorCol(-h.open * 1.75);
        pushOut(P.pos, RAD, HEIGHT);
      }
    }
  }
  if (near && nd < 14) { houseLight.position.copy(near.lightPos); houseLight.intensity = lerp(houseLight.intensity, 6 + dayNight.night * 10, Math.min(1, dt * 3)); }
  else houseLight.intensity = lerp(houseLight.intensity, 0, Math.min(1, dt * 3));
}

export { houses, STONE, STONE2, WOOD, ROOF, ROOF2, sbox, scyl, house, lamps, updateLamps, updateHouses };
