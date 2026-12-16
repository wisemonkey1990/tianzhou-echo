// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, fn } from '../core/util.js';
import { P, Q, dayNight } from '../core/state.js';
import { pillarGlow } from '../world/poi.js';
import { chests } from '../world/islands.js';
import { SHRINES } from '../world/shrines.js';
import { ITEMS } from '../world/pickups.js';
import { WEAPONS } from '../player/player.js';
import { boss } from '../combat/boss.js';
import { activateAxle, savedOutside } from './shrine-flow.js';
import { SAVE_KEY, SAVE_KEY_V1, packSave, readSave } from './save-format.js';

// ---------- save / load (format and migration: save-format.js) ----------
Object.assign(fn, { saveGame }); // called from earlier modules
const savedP = () => ({ pos: (S.inShrine ? savedOutside : P.pos).toArray(), hp: P.hp, maxHp: P.maxHp, maxSt: P.maxSt, inv: P.inv, foods: P.foods, arrows: P.arrows, weapons: P.weapons, weapon: P.weapon, gear: P.gear, arrowFuse: P.arrowFuse, abil: P.abil, sel: P.sel });
// a fresh game's state, captured before anything is loaded: the defaults every load is filled from
const FRESH = JSON.parse(JSON.stringify({ p: savedP(), q: Q, t: dayNight.t }));
const KNOWN = { items: Object.keys(ITEMS), weapons: Object.keys(WEAPONS) };
const getKey = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
function saveGame() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(packSave(savedP(), Q, dayNight.t))); } catch (_) {}
}
function loadGame() {
  const r = readSave(getKey, FRESH, KNOWN);
  if (!r) return false;
  const d = r.data;
  Object.assign(P, d.p, { pos: new THREE.Vector3().fromArray(d.p.pos) }); P.lastSafe.copy(P.pos); P.st = P.maxSt;
  if (P.abil[0] && !P.abil[3]) P.abil[3] = true; // saves from before 缀合: it comes with the first trial
  Object.assign(Q, d.q); dayNight.t = d.t;
  Q.opened.forEach((id) => { if (chests[id]) chests[id].open = true; });
  SHRINES.forEach((s) => { if (Q.shrines[s.id]) { s.gem.material.color.set(0xffd36b); s.portal.material.color.set(0xffd36b); s.beam.visible = !s.mini; if (pillarGlow[s.id]) pillarGlow[s.id].material.color.set(0xffd36b); } });
  if (Q.main >= 2) activateAxle(); if (Q.main >= 3) boss.alive = false;
  // first load after the update: write the v2 save now. The v1 save stays in place as a backup.
  if (r.migrated) saveGame();
  return true;
}
function hasSave() { return !!(getKey(SAVE_KEY) || getKey(SAVE_KEY_V1)); }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(SAVE_KEY_V1); } catch (_) {} }

export { SAVE_KEY, clearSave, loadGame, hasSave, saveGame };
