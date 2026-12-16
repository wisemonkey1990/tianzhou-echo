// 天轴回响 — original open-world adventure. All content original.
import { ClipBlend, buildSkinned } from '../render/skinned.js';
import * as THREE from 'three';
import { bake, buildBow, buildGlider, buildOwl, buildSword, mesh, outline, toon } from '../render/models.js';
import { addBlob, scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { VIL } from '../world/poi.js';

// ---------- player ----------
P.pos.y = P.lastSafe.y = VIL.h; // P itself lives in shared state
const WEAPONS = { travel: { name: '旅者短剑', dmg: 9, spd: 1 }, gale: { name: '青岚刃', dmg: 15, spd: 1.1 }, frost: { name: '霜脊大剑', dmg: 24, spd: 0.75, el: 'ice' } };

// player model: skeletal-animated rig (CC0 motion library) dressed in 岚's original outfit
const pm = (() => {
  const h = buildSkinned({ gauntlet: true, hairStyle: 'tail', height: 1.72 });
  scene.add(h.root);
  const B = h.bones;
  const sword = bake(buildSword('travel'));
  const bow = buildBow(); B.spine003.add(bow); bow.position.set(0.05, 0.0, -0.17); bow.rotation.set(0, Math.PI / 2, 0.6);
  const quiver = mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.5, 12), toon(0x7a4a2a, { rim: 0.3 })); outline(quiver, 0.008); quiver.position.set(-0.1, 0.0, -0.17); quiver.rotation.z = -0.5; B.spine003.add(quiver);
  for (let i = 0; i < 4; i++) { const f = mesh(new THREE.ConeGeometry(0.02, 0.08, 6), toon(0xf2f2f2), false); f.position.set(Math.cos(i * 1.6) * 0.03, 0.27, Math.sin(i * 1.6) * 0.03); quiver.add(f); }
  const wing = buildGlider(); wing.position.y = 2.2; h.root.add(wing); wing.visible = false;
  const anim = new ClipBlend(h);
  return { ...h, B, sword, bow, wing, tailS: h.scarfTail, anim, swords: {}, hips: B.spine003, handR: B.handR };
})();
function swordToBack(s) { pm.B.spine003.add(s); s.position.set(0.12, 0.05, -0.2); s.rotation.set(0, 0, 2.6); }
function swordToHand(s) { pm.B.handR.add(s); s.position.set(0, 0.08, 0.02); s.rotation.set(0, Math.PI / 2, 0); }
swordToBack(pm.sword);
function setSwordModel(kind) {
  if (pm.curSword === kind) return; pm.curSword = kind;
  const old = pm.sword; const inHand = old.parent === pm.B.handR; old.parent.remove(old);
  const s = bake(buildSword(kind)); pm.sword = s; inHand ? swordToHand(s) : swordToBack(s);
}

addBlob(() => P.pos, 0.42, () => P.state !== 'swim' && P.state !== 'climb');
// owl companion 萤
const owl = (() => { const g = buildOwl(); scene.add(g); return g; })();

export { WEAPONS, pm, swordToBack, swordToHand, setSwordModel, owl };
