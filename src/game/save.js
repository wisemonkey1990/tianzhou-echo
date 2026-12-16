// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, fn } from '../core/util.js';
import { P, Q, dayNight } from '../core/state.js';
import { pillarGlow } from '../world/poi.js';
import { chests } from '../world/islands.js';
import { SHRINES } from '../world/shrines.js';
import { boss } from '../combat/boss.js';
import { activateAxle, savedOutside } from './shrine-flow.js';

// ---------- save / load ----------
Object.assign(fn, { saveGame }); // called from earlier modules
const SAVE_KEY = 'tianzhou_echo_save_v1';
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify({ p: { pos: (S.inShrine ? savedOutside : P.pos).toArray(), hp: P.hp, maxHp: P.maxHp, maxSt: P.maxSt, inv: P.inv, foods: P.foods, arrows: P.arrows, weapons: P.weapons, weapon: P.weapon, abil: P.abil, sel: P.sel }, q: Q, t: dayNight.t })); } catch (_) {}
}
function loadGame() {
  let d; try { d = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch (_) { return false; }
  if (!d) return false;
  Object.assign(P, d.p, { pos: new THREE.Vector3().fromArray(d.p.pos) }); P.lastSafe.copy(P.pos); P.st = P.maxSt;
  Object.assign(Q, d.q); dayNight.t = d.t ?? 0.3;
  Q.opened.forEach((id) => { if (chests[id]) chests[id].open = true; });
  SHRINES.forEach((s) => { if (Q.shrines[s.id]) { s.gem.material.color.set(0xffd36b); s.portal.material.color.set(0xffd36b); s.beam.visible = !s.mini; if (pillarGlow[s.id]) pillarGlow[s.id].material.color.set(0xffd36b); } });
  if (Q.main >= 2) activateAxle(); if (Q.main >= 3) boss.alive = false;
  return true;
}
function hasSave() { try { return !!localStorage.getItem(SAVE_KEY); } catch (_) { return false; } }

export { SAVE_KEY, loadGame, hasSave, saveGame };
