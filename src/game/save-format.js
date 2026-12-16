// 天轴回响 — save format. Pure logic (no three.js, no DOM) so tests/unit.mjs can check it in plain Node.
//
// v1 (key tianzhou_echo_save_v1): { p: {pos:[x,y,z], hp, maxHp, maxSt, inv, foods, arrows, weapons, weapon, abil, sel}, q: Q, t }
// v2 (key tianzhou_echo_save_v2): { v: 2, p, q, t, w: {}, meta: { savedAt, from } }
//   p also holds gear ({ kind: { dur, fuse } }) and arrowFuse since stage 1; older v2 saves get them filled in.
//   p and q as in v1. w is world state that later stages persist (built objects, burnt areas, ...).
//   Every load runs the data through migrate(): older versions are upgraded step by step, then
//   normalize() fills in anything missing from the defaults, so fields added in a later version never
//   load as undefined (in v1 a new inventory item read as undefined and counted as NaN).

import { ARROW_FUSE, syncGear } from '../sim/gear.js';

export const SAVE_KEY = 'tianzhou_echo_save_v2';
export const SAVE_KEY_V1 = 'tianzhou_echo_save_v1';
export const SAVE_VERSION = 2;
export const PIN_MAX = 24, PIN_COLORS = 5; // map pins (stage 4)

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const num = (v, d, lo = -Infinity, hi = Infinity) => (isNum(v) ? Math.min(hi, Math.max(lo, v)) : d);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const clone = (v) => JSON.parse(JSON.stringify(v));

// which version a parsed save is (0 = not a save)
export function versionOf(d) {
  if (!isObj(d)) return 0;
  if (isNum(d.v)) return d.v;
  return isObj(d.p) ? 1 : 0;
}

// one step per version; each takes the previous version's data and returns the next
const STEPS = {
  1: (d) => ({ v: 2, p: d.p, q: d.q, t: d.t, w: {}, meta: { from: 1 } }),
};

// defaults: { p, q, t } of a fresh game, with p.pos as an array. weaponIds / itemIds: known ids.
export function normalize(d, defaults, known = {}) {
  const D = defaults, p = isObj(d.p) ? d.p : {}, q = isObj(d.q) ? d.q : {};
  const out = { v: SAVE_VERSION, p: clone(D.p), q: clone(D.q), t: num(d.t, D.t, 0, 1), w: isObj(d.w) ? clone(d.w) : {}, meta: isObj(d.meta) ? clone(d.meta) : {} };
  const P = out.p;
  if (Array.isArray(p.pos) && p.pos.length === 3 && p.pos.every(isNum)) P.pos = p.pos.slice();
  P.maxHp = num(p.maxHp, D.p.maxHp, 4, 120); P.hp = num(p.hp, P.maxHp, 1, P.maxHp); // never load dead
  P.maxSt = num(p.maxSt, D.p.maxSt, 50, 1000);
  P.arrows = Math.round(num(p.arrows, D.p.arrows, 0, 999));
  if (isObj(p.inv)) for (const [k, v] of Object.entries(p.inv)) if (!known.items || known.items.includes(k)) P.inv[k] = Math.round(num(v, 0, 0, 9999));
  if (Array.isArray(p.foods)) P.foods = p.foods.filter((f) => isObj(f) && typeof f.name === 'string').map((f) => ({ ...f, heal: num(f.heal, 0, 0, 120), stam: num(f.stam, 0, 0, 1000), atk: num(f.atk, 0, 0, 600) }));
  if (Array.isArray(p.weapons)) { const w = p.weapons.filter((k) => typeof k === 'string' && (!known.weapons || known.weapons.includes(k))); P.weapons = [...new Set([...D.p.weapons, ...w])]; }
  P.weapon = P.weapons.includes(p.weapon) ? p.weapon : P.weapons[0];
  // each owned blade's wear and fused material; a blade missing from gear (older saves) starts as new
  P.gear = syncGear(P.weapons, isObj(p.gear) ? p.gear : {});
  P.arrowFuse = ARROW_FUSE.includes(p.arrowFuse) ? p.arrowFuse : null;
  // abilities added in a later build keep their default when an older save has no entry for them
  if (Array.isArray(p.abil)) P.abil = D.p.abil.map((v, i) => (typeof p.abil[i] === 'boolean' ? p.abil[i] : v));
  P.sel = P.abil[p.sel] ? p.sel : Math.max(0, P.abil.indexOf(true));
  // quest state: keep known keys with the default's type, plus anything a newer build added
  for (const [k, v] of Object.entries(q)) {
    const dv = D.q[k];
    if (dv === undefined) { if (isNum(v) || typeof v === 'boolean' || typeof v === 'string') out.q[k] = v; else if (Array.isArray(v) || isObj(v)) out.q[k] = clone(v); }
    else if (Array.isArray(dv)) { if (Array.isArray(v)) out.q[k] = dv.length && typeof dv[0] === 'boolean' ? Array.from({ length: Math.max(dv.length, v.length) }, (_, i) => v[i] === true) : clone(v); }
    else if (isObj(dv)) { if (isObj(v)) out.q[k] = clone(v); }
    else if (typeof dv === typeof v && (typeof v !== 'number' || isNum(v))) out.q[k] = v;
  }
  // stage 4: map pins and the weather clock hold numbers only
  if (Array.isArray(out.q.pins)) out.q.pins = out.q.pins.filter((m) => isObj(m) && isNum(m.x) && isNum(m.z)).slice(0, PIN_MAX).map((m) => ({ x: m.x, z: m.z, c: Math.round(num(m.c, 0, 0, PIN_COLORS - 1)) }));
  if (isObj(D.q.wx)) { const w = isObj(out.q.wx) ? out.q.wx : {}; out.q.wx = { seed: Math.round(num(w.seed, 0, 0, 1e9)), seg: Math.round(num(w.seg, 0, 0, 1e9)), t: num(w.t, 0, 0, 1e4) }; }
  return out;
}

// raw: parsed JSON of any version. Returns a v2 save, or null when raw is not a save.
export function migrate(raw, defaults, known) {
  let v = versionOf(raw); if (!v || v > SAVE_VERSION) return null;
  let d = clone(raw);
  while (v < SAVE_VERSION) { d = STEPS[v](d); v = versionOf(d); }
  return normalize(d, defaults, known);
}

// Pick the save to load from storage contents. get(key) returns the stored string or null.
// Prefers v2; falls back to the v1 key (first load after the update, or a damaged v2).
export function readSave(get, defaults, known) {
  for (const key of [SAVE_KEY, SAVE_KEY_V1]) {
    let raw = null; try { raw = JSON.parse(get(key)); } catch (_) { raw = null; }
    const d = raw && migrate(raw, defaults, known);
    if (d) return { data: d, key, migrated: versionOf(raw) < SAVE_VERSION };
  }
  return null;
}

export function packSave(p, q, t, w = {}) { return { v: SAVE_VERSION, p, q, t, w, meta: { savedAt: Date.now() } }; }
