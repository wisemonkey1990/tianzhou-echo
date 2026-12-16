// Unit tests for the pure game logic (no browser, no dependencies): element rules and the save format.
// Usage: node tests/unit.mjs
import { EL, IGNITE_DELAY, MATS, clearElem, conducts, elemActive, fireReach, hitElem, newElem, stepElem } from '../src/sim/elements.js';
import { ARROW_FUSE, FUSE, WEAPONS, WEAPON_DROPS, fuse, gainWeapon, loseWeapon, maxDur, newGear, syncGear, unbreakable, wear, weaponDmg, weaponEl } from '../src/sim/gear.js';
import { SAVE_KEY, SAVE_KEY_V1, SAVE_VERSION, migrate, normalize, packSave, readSave, versionOf } from '../src/game/save-format.js';

let failed = 0, n = 0;
const check = (name, ok, extra = '') => { n++; if (!ok) { failed++; console.log(`✗ ${name}${extra ? '  ' + extra : ''}`); } };
const eq = (name, a, b) => check(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)}, want ${JSON.stringify(b)}`);
const run = (s, m, secs, env = {}, dt = 1 / 30) => { const ev = []; for (let t = 0; t < secs; t += dt) ev.push(...stepElem(s, m, dt, env)); return ev; };

// ---------- elements ----------
{
  const s = newElem();
  eq('fire ignites wood', hitElem(s, 'wood', EL.FIRE), 'ignite');
  check('wood burns', s.fire > 0 && elemActive(s));
  eq('second fire hit changes nothing', hitElem(s, 'wood', EL.FIRE), null);
  check('burning wood reaches neighbours', fireReach(s, 'wood') > 1);
  check('wind fans the reach', fireReach(s, 'wood', true) > fireReach(s, 'wood'));
  const ev = run(s, 'wood', MATS.wood.burn + 0.5);
  check('wood burns out and is consumed', ev.includes('burnout'), JSON.stringify(ev));
  check('burnt-out state is idle', !elemActive(s));
}
{
  const s = newElem();
  eq('stone does not burn', hitElem(s, 'stone', EL.FIRE), null);
  eq('clay does not burn', hitElem(newElem(), 'clay', EL.FIRE), null);
  eq('星砂 takes no element', [hitElem(newElem(), 'light', EL.FIRE), hitElem(newElem(), 'light', EL.ICE), hitElem(newElem(), 'light', EL.SHOCK)], [null, null, null]);
}
{
  const s = newElem(); hitElem(s, 'flesh', EL.FIRE);
  const ev = run(s, 'flesh', MATS.flesh.burn + 0.5);
  check('a burning creature is not consumed', !ev.includes('burnout') && ev.includes('extinguish'), JSON.stringify(ev));
}
{
  const s = newElem();
  check('wood next to a fire waits before catching', run(s, 'wood', IGNITE_DELAY * 0.5, { nearFire: true }).length === 0);
  check('then catches', run(s, 'wood', IGNITE_DELAY, { nearFire: true }).includes('ignite'));
  const w = newElem(); hitElem(w, 'wood', EL.WATER);
  check('wet wood does not catch at once', !run(w, 'wood', IGNITE_DELAY * 1.5, { nearFire: true }).includes('ignite'));
  check('but a fire dries it out', run(w, 'wood', 6, { nearFire: true }).includes('ignite'));
}
{
  const s = newElem(); hitElem(s, 'wood', EL.FIRE);
  eq('ice puts a fire out', hitElem(s, 'wood', EL.ICE), 'extinguish');
  eq('ice then freezes', hitElem(s, 'wood', EL.ICE), 'freeze');
  check('frozen wood does not catch', !run(s, 'wood', 1, { nearFire: true }).includes('ignite'));
  eq('fire thaws ice first', hitElem(s, 'wood', EL.FIRE), 'thaw');
  eq('then ignites', hitElem(s, 'wood', EL.FIRE), 'ignite');
  const f = newElem(); hitElem(f, 'flesh', EL.ICE);
  check('frozen creature thaws by itself', run(f, 'flesh', MATS.flesh.freeze + 0.5).includes('thaw'));
  const g = newElem(); hitElem(g, 'flesh', EL.ICE);
  check('fire nearby thaws faster', run(g, 'flesh', MATS.flesh.freeze / 3, { nearFire: true }).includes('thaw'));
}
{
  eq('shock: metal conducts', hitElem(newElem(), 'metal', EL.SHOCK), 'shock');
  eq('shock: dry wood does not', hitElem(newElem(), 'wood', EL.SHOCK), null);
  const w = newElem(); hitElem(w, 'wood', EL.WATER);
  eq('shock: wet wood does', hitElem(w, 'wood', EL.SHOCK), 'shock');
  check('wet things conduct', conducts(w, 'wood') && conducts(newElem(), 'metal') && !conducts(newElem(), 'wood'));
}
{
  const s = newElem(); hitElem(s, 'wood', EL.FIRE);
  check('water puts the fire out', run(s, 'wood', 0.1, { inWater: true }).includes('extinguish') && s.fire === 0 && s.wet > 0);
  eq('wind is a gust', hitElem(newElem(), 'wood', EL.WIND), 'gust');
  const c = newElem(); hitElem(c, 'wood', EL.FIRE); clearElem(c); check('clearElem resets', !elemActive(c));
}

// ---------- save format ----------
const DEF = {
  p: { pos: [-60, 8, 128], hp: 12, maxHp: 12, maxSt: 100, inv: { apple: 3, mush: 0, gold: 0, pepper: 0, lotus: 0, cryst: 0, horn: 0 }, foods: [], arrows: 10, weapons: ['travel'], weapon: 'travel', gear: { travel: { dur: 0, fuse: null } }, arrowFuse: null, abil: [false, false, false, false], sel: 0 },
  q: { main: 0, shrines: [false, false, false, false], shroom: 0, opened: [], intro: 0, bossIntro: 0, seeds: 0, visited: {} },
  t: 0.32,
};
const KNOWN = { items: Object.keys(DEF.p.inv).concat('newthing'), weapons: Object.keys(WEAPONS) };
// a save as the v1 game wrote it
const V1 = {
  p: { pos: [12.5, 30.25, -88], hp: 9, maxHp: 16, maxSt: 120, inv: { apple: 5, mush: 2, gold: 1, pepper: 0, lotus: 0, cryst: 4, horn: 1 }, foods: [{ name: '烤红果', heal: 4, stam: 0, atk: 0, desc: '恢复 1 颗心' }], arrows: 7, weapons: ['travel', 'gale'], weapon: 'gale', abil: [true, true, false], sel: 1 },
  q: { main: 1, shrines: [true, true, false, false, false, true, false, false, false], shroom: 2, opened: [0, 3], intro: 1, bossIntro: 0, seeds: 0, visited: { 晨钟村: 1 }, lastFire: 2, seals: 1 },
  t: 0.61,
};
{
  eq('versionOf v1', versionOf(V1), 1);
  eq('versionOf v2', versionOf(packSave(DEF.p, DEF.q, 0.3)), 2);
  eq('versionOf junk', [versionOf(null), versionOf(42), versionOf([]), versionOf({ x: 1 })], [0, 0, 0, 0]);
  const m = migrate(V1, DEF, KNOWN);
  eq('v1 → v2 version', m.v, SAVE_VERSION);
  eq('v1 → v2 keeps position', m.p.pos, V1.p.pos);
  eq('v1 → v2 keeps hp / max', [m.p.hp, m.p.maxHp, m.p.maxSt], [9, 16, 120]);
  eq('v1 → v2 keeps inventory', m.p.inv.cryst, 4);
  eq('v1 → v2 adds no item the fresh game lacks', m.p.inv.newthing, undefined);
  eq('v1 → v2 keeps weapons and choice', [m.p.weapons, m.p.weapon], [['travel', 'gale'], 'gale']);
  eq('v1 → v2 keeps abilities, new ones default', [m.p.abil, m.p.sel], [[true, true, false, false], 1]);
  eq('v1 → v2 gives owned blades new gear', m.p.gear, { travel: { dur: 0, fuse: null }, gale: { dur: WEAPONS.gale.dur, fuse: null } });
  eq('v1 → v2 arrows start plain', m.p.arrowFuse, null);
  eq('v1 → v2 keeps foods', m.p.foods[0].name, '烤红果');
  eq('v1 → v2 keeps all shrine flags (more than the default 4)', m.q.shrines, V1.q.shrines);
  eq('v1 → v2 keeps quest extras', [m.q.main, m.q.lastFire, m.q.seals, m.q.opened, m.q.visited], [1, 2, 1, [0, 3], { 晨钟村: 1 }]);
  eq('v1 → v2 keeps time of day', m.t, 0.61);
  check('v1 → v2 has world section', m.w && typeof m.w === 'object');
  check('migration does not change the input', V1.v === undefined && Array.isArray(V1.p.weapons));
}
{
  // a v1 save that predates an inventory item: the item appears with the default count, not undefined
  const old = JSON.parse(JSON.stringify(V1)); delete old.p.inv.horn; delete old.p.inv.lotus;
  const m = migrate(old, DEF, KNOWN);
  eq('missing inventory items get defaults', [m.p.inv.horn, m.p.inv.lotus], [0, 0]);
}
{
  // damaged values never load as NaN, dead or out of range
  const bad = { p: { pos: [1, NaN, 2], hp: 0, maxHp: 'x', arrows: -5, inv: { apple: 'lots', mush: 2.6, bogus: 9 }, weapons: ['travel', 'nope', 7], weapon: 'nope', abil: [1, true], sel: 0 }, q: { main: 'two', shrines: 'yes', opened: [1] }, t: 7 };
  const m = migrate(bad, DEF, KNOWN);
  eq('bad pos falls back to default', m.p.pos, DEF.p.pos);
  eq('hp at least 1, maxHp default', [m.p.hp, m.p.maxHp], [1, 12]);
  eq('arrows clamped', m.p.arrows, 0);
  eq('inventory cleaned', [m.p.inv.apple, m.p.inv.mush, m.p.inv.bogus], [0, 3, undefined]);
  eq('unknown weapons dropped', [m.p.weapons, m.p.weapon], [['travel'], 'travel']);
  eq('gear only for owned blades', Object.keys(m.p.gear), ['travel']);
  eq('abilities only true when true', m.p.abil, [false, true, false, false]);
  eq('sel moves to an unlocked ability', m.p.sel, 1);
  eq('bad quest values fall back', [m.q.main, m.q.shrines, m.q.opened], [0, DEF.q.shrines, [1]]);
  eq('time clamped', m.t, 1);
}
{
  // round trip: what v2 writes, v2 reads back unchanged
  const m = migrate(V1, DEF, KNOWN), back = migrate(JSON.parse(JSON.stringify(packSave(m.p, m.q, m.t))), DEF, KNOWN);
  eq('v2 round trip: player', back.p, m.p);
  eq('v2 round trip: quest', back.q, m.q);
  eq('future version is refused', migrate({ v: SAVE_VERSION + 1, p: {} }, DEF, KNOWN), null);
  eq('normalize of an empty save is the fresh game', normalize({}, DEF, KNOWN).p, DEF.p);
}
{
  const mem = (o) => (k) => (k in o ? o[k] : null);
  const r1 = readSave(mem({ [SAVE_KEY_V1]: JSON.stringify(V1) }), DEF, KNOWN);
  check('readSave finds a v1 save and marks it migrated', r1 && r1.key === SAVE_KEY_V1 && r1.migrated && r1.data.p.arrows === 7);
  const v2 = packSave({ ...V1.p, arrows: 33 }, V1.q, 0.5);
  const r2 = readSave(mem({ [SAVE_KEY]: JSON.stringify(v2), [SAVE_KEY_V1]: JSON.stringify(V1) }), DEF, KNOWN);
  check('readSave prefers v2 over the v1 backup', r2 && r2.key === SAVE_KEY && !r2.migrated && r2.data.p.arrows === 33);
  const r3 = readSave(mem({ [SAVE_KEY]: '{broken', [SAVE_KEY_V1]: JSON.stringify(V1) }), DEF, KNOWN);
  check('readSave falls back to v1 when v2 is damaged', r3 && r3.key === SAVE_KEY_V1);
  eq('readSave with nothing stored', readSave(mem({}), DEF, KNOWN), null);
}

// ---------- weapons, wear, fusing ----------
{
  check('12+ weapons', Object.keys(WEAPONS).length >= 12, Object.keys(WEAPONS).length);
  check('every weapon has name, damage, speed, look', Object.values(WEAPONS).every((w) => w.name && w.dmg > 0 && w.spd > 0 && w.look && ['blade', 'club', 'hammer'].includes(w.look.shape)));
  check('only the starter blade never breaks', Object.keys(WEAPONS).filter(unbreakable).join() === 'travel');
  check('drops name real weapons', Object.values(WEAPON_DROPS).flat().every(([k]) => WEAPONS[k]));
  check('arrow materials carry an element', ARROW_FUSE.length >= 3 && ARROW_FUSE.every((k) => FUSE[k].el));
  const g = newGear('reed');
  eq('new gear is at full durability', g, { dur: WEAPONS.reed.dur, fuse: null });
  let r = 'ok', hits = 0, warned = false;
  while (r !== 'broke' && hits < 100) { r = wear('reed', g); hits++; if (r === 'low') warned = true; }
  eq('a blade breaks after its durability in hits', hits, WEAPONS.reed.dur);
  check('it warns once before breaking', warned);
  eq('the starter blade never wears', wear('travel', newGear('travel')), 'none');
  const f = fuse('reed', newGear('reed'), 'horn');
  eq('fusing adds damage', weaponDmg('reed', f), WEAPONS.reed.dmg + FUSE.horn.dmg);
  eq('fusing adds toughness', [f.dur, maxDur('reed', f)], [WEAPONS.reed.dur + FUSE.horn.dur, WEAPONS.reed.dur + FUSE.horn.dur]);
  eq('a blade takes one material', fuse('reed', f, 'cryst'), null);
  eq('unknown material refused', fuse('reed', newGear('reed'), 'apple'), null);
  eq('fused element wins over the blade\'s own', weaponEl('ember', fuse('ember', newGear('ember'), 'lotus')), 'ice');
  eq('blade keeps its own element', weaponEl('ember', newGear('ember')), 'fire');
  eq('a plain blade has no element', weaponEl('reed', newGear('reed')), null);
  const fz = fuse('travel', newGear('travel'), 'pepper');
  check('the starter blade can be fused and stays unbreakable', fz && fz.fuse === 'pepper' && wear('travel', fz) === 'none');
}
{
  const ws = ['travel'], gs = { travel: newGear('travel') };
  check('gaining a new kind adds it', gainWeapon(ws, gs, 'stone') && ws.includes('stone') && gs.stone.dur === WEAPONS.stone.dur);
  gs.stone.dur = 3;
  check('gaining it again repairs it', !gainWeapon(ws, gs, 'stone') && gs.stone.dur === WEAPONS.stone.dur && ws.filter((k) => k === 'stone').length === 1);
  gainWeapon(ws, gs, 'reed'); gainWeapon(ws, gs, 'glass');
  eq('a broken blade falls back to the best left', loseWeapon(ws, gs, 'stone'), 'glass');
  check('the broken blade is gone', !ws.includes('stone') && !gs.stone);
  eq('losing a blade weaker than the starter falls back to it', loseWeapon(ws, gs, 'glass'), 'travel');
  eq('syncGear fills missing, drops strays, clamps', syncGear(['travel', 'glass'], { glass: { dur: 999, fuse: 'bogus' }, stray: { dur: 1 } }), { travel: { dur: 0, fuse: null }, glass: { dur: WEAPONS.glass.dur, fuse: null } });
  eq('syncGear repairs a zero (broken) record', syncGear(['tide'], { tide: { dur: 0, fuse: 'cryst' } }).tide, { dur: WEAPONS.tide.dur + FUSE.cryst.dur, fuse: 'cryst' });
}
{
  const s = { ...DEF.p, weapons: ['travel', 'dawn'], weapon: 'dawn', gear: { travel: { dur: 0, fuse: 'horn' }, dawn: { dur: 7, fuse: 'gold' } }, arrowFuse: 'lotus' };
  const m = migrate(JSON.parse(JSON.stringify(packSave(s, DEF.q, 0.4))), DEF, KNOWN);
  eq('gear survives a save round trip', m.p.gear, s.gear);
  eq('arrow material survives a save round trip', m.p.arrowFuse, 'lotus');
  eq('a bad arrow material is dropped', normalize({ p: { arrowFuse: 'horn' } }, DEF, KNOWN).p.arrowFuse, null);
}

console.log(failed ? `✗ ${failed} of ${n} unit checks failed` : `✓ ${n} unit checks passed`);
process.exit(failed ? 1 : 0);
