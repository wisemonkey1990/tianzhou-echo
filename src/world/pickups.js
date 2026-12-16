// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { toon } from '../render/models.js';
import { rand, rr } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { biome, terrainH } from './terrain.js';
import { trees } from './vegetation.js';

// ---------- pickups ----------
const ITEMS = {
  apple: { name: '红果', desc: '甜脆的野果。恢复半颗心。', heal: 2, food: true },
  mush: { name: '林菌', desc: '苔语林常见的菌子。恢复半颗心。', heal: 2, food: true },
  gold: { name: '金叶草', desc: '据说能让人精神百倍。', heal: 1, stam: 30, food: true },
  pepper: { name: '赤焰椒', desc: '辛辣的果实，吃了浑身是劲。', heal: 1, atk: 1, food: true },
  lotus: { name: '霜莲', desc: '高山上的清冷花朵。恢复一颗心。', heal: 4, food: true },
  cryst: { name: '雾晶', desc: '雾傀消散后残留的晶体，可以用来交易。' },
  horn: { name: '雾傀角', desc: '坚硬的角，商人愿意收购。' },
};
const pickupDefs = {
  apple: { geo: new THREE.SphereGeometry(0.22, 10, 8), mat: toon(0xd9352b), where: (b) => b === 'meadow' || b === 'forest', n: 120 },
  mush: { geo: new THREE.LatheGeometry([new THREE.Vector2(0.06, 0), new THREE.Vector2(0.07, 0.22), new THREE.Vector2(0.28, 0.24), new THREE.Vector2(0.22, 0.36), new THREE.Vector2(0.01, 0.42)], 10), mat: toon(0xe0753d), where: (b) => b === 'forest', n: 110 },
  gold: { geo: new THREE.ConeGeometry(0.18, 0.55, 5).translate(0, 0.27, 0), mat: toon(0xf2c94c, { emissive: 0x6a5010 }), where: (b) => b === 'meadow' || b === 'alpine', n: 70 },
  pepper: { geo: new THREE.CapsuleGeometry(0.1, 0.3, 3, 6).rotateZ(1.2).translate(0, 0.12, 0), mat: toon(0xff3b1f), where: (b) => b === 'desert', n: 60 },
  lotus: { geo: new THREE.ConeGeometry(0.3, 0.3, 6, 1, true).rotateX(Math.PI).translate(0, 0.25, 0), mat: toon(0xf6d6ee, { side: THREE.DoubleSide, emissive: 0x403040 }), where: (b) => b === 'snow' || b === 'alpine', n: 50 },
};
const pickups = []; // {type, x,y,z, im, idx, taken, t}
for (const [type, d] of Object.entries(pickupDefs)) {
  const list = [];
  for (let n = 0; n < 6000 && list.length < d.n; n++) {
    let x = rr(-440, 440), z = rr(-440, 440);
    if (type === 'apple' && trees.length && rand() < 0.8) { const t = trees[(rand() * trees.length) | 0]; if (t.type !== 'round') continue; x = t.x + rr(-2.5, 2.5); z = t.z + rr(-2.5, 2.5); }
    const h = terrainH(x, z); if (h < 2 || !d.where(biome(x, z, h))) continue;
    list.push({ x, y: h, z });
  }
  const im = new THREE.InstancedMesh(d.geo, d.mat, list.length); im.castShadow = false; scene.add(im); // fruit-sized: no visible shadow
  const m4 = new THREE.Matrix4();
  list.forEach((p, i) => { m4.makeRotationY(rand() * 6); m4.setPosition(p.x, p.y + 0.05, p.z); im.setMatrixAt(i, m4); pickups.push({ type, ...p, im, idx: i, taken: false, t: 0 }); });
}
function setPickupVisible(p, v) { const m4 = new THREE.Matrix4(); if (v) { m4.makeRotationY(p.idx); m4.setPosition(p.x, p.y + 0.05, p.z); } else m4.makeScale(0, 0, 0); p.im.setMatrixAt(p.idx, m4); p.im.instanceMatrix.needsUpdate = true; }

export { ITEMS, pickups, setPickupVisible };
