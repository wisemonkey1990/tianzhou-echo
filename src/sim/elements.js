// 天轴回响 — element rules. Pure logic: no three.js, no DOM, so tests/unit.mjs can run it in plain Node.
// Every physical object (a "thing", see world/things.js) and every enemy carries an element state.
// The world runtime (world/elemental.js) feeds hits and surroundings in and turns the events into effects.

export const EL = { FIRE: 'fire', ICE: 'ice', SHOCK: 'shock', WIND: 'wind', WATER: 'water' };

// burn: seconds a fire lasts on it; consumed: it is destroyed when the fire burns out
// spread: how far its fire reaches neighbours; freeze: seconds an ice hit holds it
// conductive: carries a shock on to touching conductive things; floats: rises in water (stage 2 rafts)
export const MATS = {
  wood: { burn: 7, consumed: true, spread: 1.7, freeze: 10, conductive: false, floats: true },
  grass: { burn: 4, consumed: true, spread: 2.2, freeze: 6, conductive: false, floats: true },
  flesh: { burn: 4, consumed: false, spread: 1.2, freeze: 4, conductive: true, floats: false },
  clay: { burn: 0, consumed: false, spread: 0, freeze: 8, conductive: false, floats: false },
  stone: { burn: 0, consumed: false, spread: 0, freeze: 8, conductive: false, floats: false },
  metal: { burn: 0, consumed: false, spread: 0, freeze: 8, conductive: true, floats: false },
  light: { burn: 0, consumed: false, spread: 0, freeze: 0, conductive: false, floats: true }, // 星砂: takes no element
};
const NONE = MATS.stone;
export const mat = (k) => MATS[k] || NONE;

export const IGNITE_DELAY = 0.8; // seconds next to a fire before something catches
export const SHOCK_TIME = 1.6;
export const WET_TIME = 10;
export const RAIN_BURN = 2; // a fire in full rain burns down three times as fast

export function newElem() { return { fire: 0, frozen: 0, shock: 0, wet: 0, heat: 0 }; }
export function elemActive(s) { return s.fire > 0 || s.frozen > 0 || s.shock > 0 || s.wet > 0 || s.heat > 0; }
export function clearElem(s) { s.fire = s.frozen = s.shock = s.wet = s.heat = 0; return s; }

// One element hit. Returns the event it caused, or null when it had no effect.
// Events: ignite, extinguish, thaw, freeze, shock, soak, dry, gust
export function hitElem(s, matKey, el, power = 1) {
  const m = mat(matKey);
  switch (el) {
    case EL.FIRE:
      if (s.frozen > 0) { s.frozen = 0; return 'thaw'; }
      if (s.wet > 0) { s.wet = Math.max(0, s.wet - WET_TIME * power); return 'dry'; }
      if (!m.burn) return null;
      if (s.fire > 0) return null;
      s.fire = m.burn; s.heat = 0; return 'ignite';
    case EL.ICE:
      if (s.fire > 0) { s.fire = 0; s.heat = 0; return 'extinguish'; }
      if (!m.freeze) return null;
      s.frozen = Math.max(s.frozen, m.freeze * (s.wet > 0 ? 1.5 : 1) * power); s.heat = 0; return 'freeze';
    case EL.SHOCK:
      if (!m.conductive && !(s.wet > 0)) return null;
      s.shock = Math.max(s.shock, SHOCK_TIME * power); return 'shock';
    case EL.WATER: {
      const was = s.fire > 0; s.fire = 0; s.heat = 0;
      if (m === MATS.light) return was ? 'extinguish' : null;
      s.wet = WET_TIME; return was ? 'extinguish' : 'soak';
    }
    case EL.WIND:
      return 'gust';
    default: return null;
  }
}

// Advance one state by dt. env: { nearFire: bool, inWater: bool, rain: 0..1 (stage 4 weather) }.
// Returns the events of this step, in order (often none): ignite, burnout, thaw, extinguish
export function stepElem(s, matKey, dt, env = {}) {
  const m = mat(matKey), ev = [];
  if (env.inWater) { if (s.fire > 0) { s.fire = 0; ev.push('extinguish'); } if (m !== MATS.light) s.wet = WET_TIME; s.heat = 0; }
  if (s.fire > 0) {
    s.fire -= dt * (1 + (env.rain || 0) * RAIN_BURN); // rain puts fires out sooner
    if (s.fire <= 0) { s.fire = 0; if (m.consumed) ev.push('burnout'); else ev.push('extinguish'); }
  } else if (env.nearFire && m.burn && !(s.frozen > 0)) {
    if (s.wet > 0) s.wet = Math.max(0, s.wet - dt * 4); // a fire dries it out first
    else { s.heat += dt * (1 - (env.rain || 0) * 0.6); if (s.heat >= IGNITE_DELAY) { s.heat = 0; s.fire = m.burn; ev.push('ignite'); } }
  } else s.heat = Math.max(0, s.heat - dt);
  if (s.frozen > 0) { s.frozen -= dt * (env.nearFire ? 4 : 1); if (s.frozen <= 0) { s.frozen = 0; ev.push('thaw'); } }
  if (s.shock > 0) s.shock = Math.max(0, s.shock - dt);
  if (s.wet > 0 && !env.inWater) s.wet = Math.max(0, s.wet - dt);
  return ev;
}

// How far this thing's fire reaches its neighbours right now (0 when not burning).
export function fireReach(s, matKey, fanned = false) { return s.fire > 0 ? mat(matKey).spread * (fanned ? 1.6 : 1) : 0; }
// Does a shock on this thing pass on to a touching thing?
export function conducts(s, matKey) { return mat(matKey).conductive || s.wet > 0; }

// Damage an element deals per second to a living thing that has the state (enemies, the hero).
export function elemDps(s) { return s.fire > 0 ? 2 : 0; }
// Melee on a frozen target shatters the ice for bonus damage.
export const SHATTER_MULT = 2;
