// 天轴回响 — original open-world adventure. All content original.
import { ClipBlend, buildSkinned } from '../render/skinned.js';
import * as THREE from 'three';
import { bake, buildBow, buildGlider, buildOwl, buildSword, mesh, outline, toon } from '../render/models.js';
import { addBlob, scene } from '../core/renderer.js';
import { P } from '../core/state.js';
import { VIL } from '../world/poi.js';
import { fn } from '../core/util.js';
import { toast } from '../core/hud.js';
import { audio } from '../core/audio.js';
import { emit } from '../core/particles.js';
import { WEAPONS, gainWeapon, loseWeapon, maxDur, wear } from '../sim/gear.js';

// ---------- player ----------
P.pos.y = P.lastSafe.y = VIL.h; // P itself lives in shared state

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
function setSwordModel(kind, fuse = null) {
  const key = fuse ? `${kind}+${fuse}` : kind; if (pm.curSword === key) return; pm.curSword = key;
  const old = pm.sword; const inHand = old.parent === pm.B.handR; old.parent.remove(old);
  const s = bake(buildSword(kind, fuse)); pm.sword = s; inHand ? swordToHand(s) : swordToBack(s);
}

addBlob(() => P.pos, 0.42, () => P.state !== 'swim' && P.state !== 'climb');
// owl companion 萤
const owl = (() => { const g = buildOwl(); scene.add(g); return g; })();

// ---------- weapon wear (rules in sim/gear.js) ----------
// a swing that landed on something: the blade wears, warns when it gets low and breaks at 0
function wearWeapon() {
  const k = P.weapon, g = P.gear[k], r = wear(k, g);
  if (r === 'low') toast(`${WEAPONS[k].name}快要坏了（${g.dur}/${maxDur(k, g)}）`);
  else if (r === 'broke') {
    const next = loseWeapon(P.weapons, P.gear, k); P.weapon = next;
    toast(`${WEAPONS[k].name}坏掉了！换上了${WEAPONS[next].name}`); audio.sfx('shatter');
    emit(P.pos.clone().setY(P.pos.y + 1.1), 16, 0xe8edf2, 4, 0.5, 0.25, 6, 0.4);
  }
  return r;
}
// a blade found in a chest or dropped by a foe; owning it already repairs it
function giveWeapon(k, from = '') {
  if (!WEAPONS[k]) return;
  const isNew = gainWeapon(P.weapons, P.gear, k);
  toast(isNew ? `获得 ${WEAPONS[k].name}！${from}在背包中可以装备` : `又得到一把${WEAPONS[k].name}，耐久恢复满了`); audio.sfx('pickup');
}
Object.assign(fn, { wearWeapon, giveWeapon }); // called from later modules too

export { WEAPONS, wearWeapon, giveWeapon, pm, swordToBack, swordToHand, setSwordModel, owl };
