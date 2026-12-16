// Unit tests for the pure game logic (no browser, no dependencies): element rules and the save format.
// Usage: node tests/unit.mjs
import { EL, IGNITE_DELAY, MATS, clearElem, conducts, elemActive, fireReach, hitElem, newElem, stepElem } from '../src/sim/elements.js';
import { ARROW_FUSE, FUSE, WEAPONS, WEAPON_DROPS, fuse, gainWeapon, loseWeapon, maxDur, newGear, syncGear, unbreakable, wear, weaponDmg, weaponEl } from '../src/sim/gear.js';
import { CHASMS, DARK_CELL, DARK_R, FORTS, NEW_SHRINES, ROOTS, ROOT_LIGHT, SEEDS, SHRINE_TOTAL, SKY_ISLES, SKY_TOWER, darkCellsNear, darkSight, glideDrop, nearestRoot, seedReward, zoneWant } from '../src/sim/atlas.js';
import { SQUAD, alive, callDelays, flankAngle, flankPoint, makeSquad, pickAttackers } from '../src/sim/squad.js';
import { ABYSS, ARC, BELL_SHARDS, BOSSES, BOUNTY, COLOSSUS, COMPANIONS, STORY_NPCS, abyssEyeOpen, arcTalk, bellTalk, bossMove, bossReady, bountyTalk, colossusMul, followPoint, nextCompanion, pickTarget } from '../src/sim/story.js';
import { BOLT, CLIMATES, PIECES, WX, blendParams, boltSpot, climateAt, climbCost, clockText, forecast, front, grassCatches, hash01, kindFor, nextBolt, pickPiece, stepFront, weatherNow } from '../src/sim/weather.js';
import { PIN_COLORS, PIN_MAX, SAVE_KEY, SAVE_KEY_V1, SAVE_VERSION, migrate, normalize, packSave, readSave, versionOf } from '../src/game/save-format.js';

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

// ---------- the wider world (stage 2) ----------
{
  const OLD = [[0, -130, 215], [1, -285, -40], [2, 70, -275], [3, 285, 295], [4, 60, 110], [5, -200, -150], [6, 175, -20], [7, -70, -110], [8, 300, 40]];
  const all = [...OLD, ...NEW_SHRINES.map((s) => [s.id, s.x, s.z])];
  eq('21 trials with ids 0..20', all.map((a) => a[0]), Array.from({ length: 21 }, (_, i) => i));
  eq('SHRINE_TOTAL counts them', SHRINE_TOTAL, 21);
  check('trial interiors do not overlap', NEW_SHRINES.every((s, i) => s.ox >= 4800 && (!i || s.ox - NEW_SHRINES[i - 1].ox >= 300)));
  let near = 1e9; for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) near = Math.min(near, Math.hypot(all[i][1] - all[j][1], all[i][2] - all[j][2]));
  check('trials stand at least 40 m apart', near >= 40, `closest ${near.toFixed(1)}`);
  const pts = [...all.map((a) => [a[1], a[2]]), ...SEEDS.filter((s) => s.x !== undefined && s.kind !== 'ring' && s.kind !== 'dark').map((s) => [s.x, s.z]), ...FORTS.map((f) => [f.x, f.z]), ...CHASMS.map((c) => [c.x, c.z]), [SKY_TOWER.x, SKY_TOWER.z]];
  check('everything stays inside the world edge (490)', pts.every(([x, z]) => Math.hypot(x, z) < 470));
  check('nothing new builds at the start (-60, 128)', [...NEW_SHRINES.map((s) => [s.x, s.z, 110]), ...FORTS.map((f) => [f.x, f.z, 140]), ...CHASMS.map((c) => [c.x, c.z, 120]), [SKY_TOWER.x, SKY_TOWER.z, 200], ...SKY_ISLES.map((i) => [i.x, i.z, 240]), ...SEEDS.filter((s) => s.kind === 'stack' || s.kind === 'rock').map((s) => [s.x, s.z, 50])].every(([x, z, r]) => Math.hypot(x + 60, z - 128) > r));
  const I = Object.fromEntries(SKY_ISLES.map((i) => [i.id, i]));
  const land = (from, top, to) => top - glideDrop(from, to) - to.y;
  check('the tower reaches 云阙 i1 by glider', land({ ...SKY_TOWER, r: 0 }, SKY_TOWER.top, I.i1) > 5);
  for (const [a, b] of [['i1', 'i2'], ['i1', 'i4'], ['i2', 'i3'], ['i3', 'i5']]) check(`glide ${a} → ${b}`, land(I[a], I[a].vent || I[a].y, I[b]) > 5);
  check('the sky trial stands on i3', NEW_SHRINES.some((s) => s.sky === 'i3' && I.i3.x === s.x && I.i3.z === s.z));
  for (const r of SEEDS.filter((s) => s.kind === 'ring')) {
    const a = I[r.from], b = I[r.to], off = Math.abs((b.x - a.x) * (a.z - r.z) - (a.x - r.x) * (b.z - a.z)) / Math.hypot(b.x - a.x, b.z - a.z);
    const at = Math.hypot(r.x - a.x, r.z - a.z) - a.r, hi = (a.vent || a.y) - glideDrop({ x: a.x, z: a.z }, { x: r.x, z: r.z }) + (a.r / 10) * 2.6, lo = a.y - (at / 10) * 2.6;
    check(`ring ${r.id} lies on the glide from ${r.from} to ${r.to}`, off < 2 && r.y <= hi + 1 && r.y >= lo - 1, `y ${r.y}, glide ${lo.toFixed(0)}..${hi.toFixed(0)}`);
  }
  eq('30 星籽 with unique ids', [SEEDS.length, new Set(SEEDS.map((s) => s.id)).size], [30, 30]);
  eq('no reward for most seeds', [seedReward(0), seedReward(3)], [null, null]);
  check('every 5th seed: stamina', seedReward(5).maxSt === 10 && !seedReward(5).maxHp);
  check('every 10th seed: a heart', seedReward(10).maxHp === 4 && seedReward(30).maxHp === 4);
  eq('zones build inside r', [zoneWant(99, false, 100), zoneWant(101, false, 100)], [true, false]);
  eq('built zones stay until 1.3 r', [zoneWant(120, true, 100), zoneWant(131, true, 100)], [true, false]);
  check('the dark is short-sighted', darkSight(0, 0, []) === 34);
  check('a lit root pushes the dark back', darkSight(ROOTS[0].x, ROOTS[0].z, [true]) > 200 && darkSight(ROOTS[0].x + ROOT_LIGHT + 1, ROOTS[0].z, [true]) === 34);
  check('a root only helps when lit', darkSight(ROOTS[1].x, ROOTS[1].z, [true]) === 34);
  check('every chasm lands by a root', CHASMS.every((c) => { const r = nearestRoot(c.x, c.z); return Math.hypot(r.x - c.x, r.z - c.z) < 1; }));
  check('roots lie inside the cavern', ROOTS.every((r) => Math.hypot(r.x, r.z) < DARK_R - 10));
  const cells = darkCellsNear(0, 0);
  check('floor cells around the hero', cells.includes('0,0') && cells.includes('-1,-1') && cells.length >= 9 && cells.length <= 25);
  check('no floor cells past the cavern edge', darkCellsNear(DARK_R + 400, 0).length === 0);
  check('cells are DARK_CELL wide', darkCellsNear(DARK_CELL * 0.5, DARK_CELL * 0.5, 10).length === 1);
  check('forts carry a squad, a tower guard and loot', FORTS.every((f) => f.squad.length >= 3 && f.tower && f.loot));
}
{
  const ms = [1, 2, 3, 4].map((i) => ({ i, type: 'mist', alive: true }));
  const sq = makeSquad(ms, ms[0]);
  check('squad members know their squad', ms.every((m) => m.squad === sq) && ms[0].leader);
  const cd = callDelays(sq, ms[1]);
  check('the call reaches the others, one after another', cd.length === 3 && cd.every(([m], i) => m !== ms[1] && (i === 0 || cd[i][1] > cd[i - 1][1])));
  check('the leader calls quicker', callDelays(sq, ms[0])[0][1] < callDelays(sq, ms[1])[0][1]);
  const d = ms.map((m, i) => [m, 10 - i]);
  eq('the nearest two may swing', pickAttackers(d).map((m) => m.i), [4, 3]);
  const d2 = [[ms[0], 4], [ms[1], 3], [ms[2], 8], [ms[3], 2]];
  eq('without holders the nearest swing', pickAttackers(d2).map((m) => m.i).sort(), [2, 4]);
  eq('holders keep their turn while close', pickAttackers(d2, [ms[2]]).map((m) => m.i).sort(), [3, 4]);
  check('archers never take a melee turn', !pickAttackers([[{ type: 'archer' }, 1], ...d]).some((m) => m.type === 'archer'));
  check('one waiting member faces the hero head on', flankAngle(0, 1, 0.5) === 0.5);
  const a = [0, 1, 2].map((i) => flankAngle(i, 3, 0));
  check('waiting members spread around the hero', a[0] < a[1] && a[1] < a[2] && Math.abs(a[1]) < 1e-9);
  const p = flankPoint(5, 5, 0, 1, 0);
  check('flank point sits on the ring', Math.abs(Math.hypot(p.x - 5, p.z - 5) - SQUAD.ring) < 1e-9);
  ms[2].alive = false; eq('alive() skips the fallen', alive(sq).length, 3);
}

// ---------- stage 3: story, side quests, companions, bosses ----------
{
  // the arc moves only when its condition holds
  eq('arc: meeting 砚秋 starts it', arcTalk(0, 0), 1);
  eq('arc: too few roots keeps it', arcTalk(1, ARC.roots - 1), 1);
  eq('arc: enough roots sends you to 渊瞳', arcTalk(1, ARC.roots), 2);
  eq('arc: talking does not beat the boss', arcTalk(2, 8), 2);
  eq('arc: reporting back ends it', arcTalk(3, 8), 4);
  eq('arc: done stays done', arcTalk(4, 8), 4);
  eq('bounty: take it', bountyTalk(0, 0), 1);
  eq('bounty: one camp is not enough', bountyTalk(1, BOUNTY.camps - 1), 1);
  eq('bounty: enough camps wake the colossus', bountyTalk(1, BOUNTY.camps), 2);
  eq('bounty: report back', bountyTalk(3, 4), 4);
  eq('bell: taking it with no shards', bellTalk(0, 0), 1);
  eq('bell: shards found before asking count', bellTalk(0, BELL_SHARDS.length), 2);
  eq('bell: all shards', bellTalk(1, BELL_SHARDS.length), 2);
  eq('bell: hand them in', bellTalk(2, BELL_SHARDS.length), 3);
  check('the bounty reward is a real weapon', !!WEAPONS[BOUNTY.reward.weapon]);
  check('the arc reward weapon exists', !!WEAPONS.rootlight);
  check('three bell shards on three islands', new Set(BELL_SHARDS.map((b) => b.isle)).size === 3 && BELL_SHARDS.every((b) => SKY_ISLES.some((i) => i.id === b.isle && Math.hypot(b.dx, b.dz) < i.r - 2)));
  // bosses wake only when their quest reaches them, never after they fall
  const q = (o) => ({ arc: 0, side: { bounty: 0, bell: 0 }, bossDown: {}, ...o });
  check('渊瞳 sleeps before the arc', !bossReady('abyss', q({ arc: 1 })));
  check('渊瞳 wakes on step 2', bossReady('abyss', q({ arc: 2 })));
  check('渊瞳 stays down', !bossReady('abyss', q({ arc: 2, bossDown: { abyss: true } })));
  check('巨像 wakes on bounty step 2', bossReady('colossus', q({ side: { bounty: 2 } })) && !bossReady('colossus', q({ side: { bounty: 1 } })));
  check('older saves without side quests', !bossReady('colossus', { arc: 0, roots: [] }));
  check('渊瞳 eye: shut at first, opens later in the cycle', !abyssEyeOpen(0.5) && abyssEyeOpen((ABYSS.openFrom + ABYSS.openTo) / 2) && !abyssEyeOpen(ABYSS.cycle - 0.1));
  check('渊瞳 eye opens every cycle', abyssEyeOpen(ABYSS.cycle * 3 + ABYSS.openFrom + 0.5));
  check('巨像: armour cuts blows, kneeling lets them in', colossusMul(false) < 0.5 && colossusMul(true) > 1 && COLOSSUS.kneel > 2);
  const mv = (id, f) => new Set(Array.from({ length: 20 }, (_, i) => bossMove(id, i / 20, f)));
  check('巨像 uses all three moves', mv('colossus', 1).size === 3 && ['stomp', 'boulder', 'charge'].every((m) => mv('colossus', 1).has(m)));
  check('渊瞳 uses all three moves', ['volley', 'summon', 'sweep'].every((m) => mv('abyss', 1).has(m)));
  check('渊瞳 hall is open floor (no root or chasm in it)', ROOTS.every((r) => Math.hypot(r.x - BOSSES.abyss.x, r.z - BOSSES.abyss.z) > 40) && CHASMS.every((c) => Math.hypot(c.x - BOSSES.abyss.x, c.z - BOSSES.abyss.z) > 40) && Math.hypot(BOSSES.abyss.x, BOSSES.abyss.z) < DARK_R - 40);
  check('a boss lets go further out than it wakes', Object.values(BOSSES).every((b) => b.leave > b.wake + 30));
  // new people stand well away from the start (the start view and its cost stay as they were)
  check('new people are far from the start', STORY_NPCS.every((n) => Math.hypot(n.x + 60, n.z - 128) > 66));
  check('new people have names and looks', STORY_NPCS.every((n) => n.name && n.look && n.look.height));
  // companions
  eq('no companion yet', nextCompanion({}, ''), null);
  eq('one companion', nextCompanion({ li: true }, ''), 'li');
  eq('switching between two', nextCompanion({ li: true, ling: true }, 'li'), 'ling');
  eq('and back', nextCompanion({ li: true, ling: true }, 'ling'), 'li');
  check('both companions have a skill with a cooldown', Object.values(COMPANIONS).every((c) => c.skill && c.cd > 0 && c.hit > 0 && c.every > 0));
  const fp = followPoint(0, 0, 0); // facing -z: behind is +z
  check('a companion trails behind the hero', fp.z > 1.5 && Math.abs(fp.x) > 0.5 && Math.hypot(fp.x, fp.z) < 4);
  const fp2 = followPoint(10, 10, Math.PI / 2); // facing -x: behind is +x
  check('…whichever way the hero faces', fp2.x > 11.5);
  eq('nearest foe in reach', pickTarget(0, 0, [[10, 0], null, [3, 4], [1, 30]], 16), 2);
  eq('nothing in reach', pickTarget(0, 0, [[20, 0], null], 16), -1);
}

// ---------- stage 4: weather, music, pins ----------
{
  check('every climate starts with clear (a roll of 0 is calm everywhere)', Object.values(CLIMATES).every((w) => w[0][0] === 'clear'));
  check('every kind in a climate is a known weather', Object.values(CLIMATES).every((w) => w.every(([k]) => WX[k])));
  eq('roll 0 → clear', kindFor('temperate', 0), 'clear');
  eq('roll near 1 → the last kind', kindFor('temperate', 0.999), 'mist');
  check('a rainy roll snows on the mountain and blows sand in the desert', (() => { const r = 0.8; return kindFor('temperate', r) === 'storm' || kindFor('temperate', r) === 'rain' ? kindFor('cold', r) === 'snow' && kindFor('arid', r) === 'dust' && kindFor('sky', r) !== 'rain' : false; })());
  check('it never rains above the clouds', Array.from({ length: 50 }, (_, i) => kindFor('sky', i / 50)).every((k) => !WX[k].rain));
  eq('climates', [climateAt(-60, 128, 5), climateAt(0, -320), climateAt(260, 280), climateAt(0, 0, 200), climateAt(0, 0, -40, true)], ['temperate', 'cold', 'arid', 'sky', 'dark']);
  check('hash is in [0,1) and deterministic', Array.from({ length: 200 }, (_, i) => hash01(7, i)).every((v) => v >= 0 && v < 1) && hash01(7, 3) === hash01(7, 3) && hash01(7, 3) !== hash01(8, 3));
  const rolls = Array.from({ length: 400 }, (_, i) => front(12345, i + 1).roll); const mean = rolls.reduce((a, b) => a + b, 0) / rolls.length;
  check('front rolls spread over [0,1)', mean > 0.4 && mean < 0.6 && Math.min(...rolls) < 0.05 && Math.max(...rolls) > 0.95);
  check('a new game starts calm for four minutes', front(99, 0).roll === 0 && front(99, 0).len >= 240);
  check('segments last 2.5 to 5 minutes', Array.from({ length: 100 }, (_, i) => front(5, i + 1).len).every((l) => l >= 150 && l <= 300));
  const w = { seed: 42, seg: 0, t: 0 }; check('the clock steps into the next segment', !stepFront(w, 100) && stepFront(w, 200) && w.seg === 1 && Math.abs(w.t - 60) < 1e-6);
  const w2 = { seed: 42, seg: 0, t: 0 }; stepFront(w2, 2000); check('a long step crosses many segments', w2.seg > 5 && w2.t < front(42, w2.seg).len);
  const b = blendParams(WX.clear, WX.storm, 0.5); check('blend halfway', Math.abs(b.rain - 0.5) < 1e-9 && Math.abs(b.light - 0.75) < 1e-9);
  const ws = { seed: 1, seg: 3, t: 0 }; const n0 = weatherNow(ws, 'temperate'); check('a new segment fades in from the last one', n0.k === 0 && JSON.stringify(n0.p) === JSON.stringify(blendParams(WX[n0.prev], WX[n0.prev], 0)));
  ws.t = 100; check('…and is all there after the fade', weatherNow(ws, 'temperate').k === 1);
  const fc = forecast({ seed: 3, seg: 0, t: 40 }, 'temperate', 2); check('forecast: the next two, with when', fc.length === 2 && fc[0].inSec === 200 && fc[1].inSec > 200 && WX[fc[0].kind]);
  // rain and fire
  check('rain stops dry grass catching, lightning still lights it', grassCatches(0) && grassCatches(0.2) && !grassCatches(0.7) && grassCatches(1, true));
  { const dry = newElem(), wet = newElem(); hitElem(dry, 'wood', EL.FIRE); hitElem(wet, 'wood', EL.FIRE); run(dry, 'wood', 3); run(wet, 'wood', 3, { rain: 1 }); check('a fire in the rain burns down faster', wet.fire === 0 && dry.fire > 3); }
  { const a = newElem(), r = newElem(); run(a, 'wood', IGNITE_DELAY + 0.1, { nearFire: true }); run(r, 'wood', IGNITE_DELAY + 0.1, { nearFire: true, rain: 1 }); check('wood near a fire catches more slowly in rain', a.fire > 0 && r.fire === 0); }
  check('wet rock costs more to climb, snow does not', climbCost(0) === 1 && climbCost(1) > 1.3 && climbCost(1, true) === 1);
  // lightning
  check('no lightning outside a storm', nextBolt(0.5, 0) === Infinity && nextBolt(0, 1) === BOLT.gapMin && nextBolt(1, 1) === BOLT.gapMax);
  const near = boltSpot(0.01, 0.5, 0.25), far = boltSpot(0.9, 0.5, 0.25);
  check('a near strike lands 6 to 10 m away and warns', near.near && Math.hypot(near.dx, near.dz) >= 6 && Math.hypot(near.dx, near.dz) <= 10);
  check('most strikes are far off', !far.near && Math.hypot(far.dx, far.dz) > 20 && BOLT.near < 0.25);
  check('the hero can outrun the warning', BOLT.warn > 0.8 && BOLT.r < 6);
  eq('clock', [clockText(0), clockText(0.25), clockText(0.5 + 1 / 1440 * 7), clockText(1.32)], ['00:00', '06:00', '12:07', '07:40']);
  // music
  eq('boss music first', pickPiece({ boss: true, combat: 3, region: '晨钟村' }), 'boss');
  eq('combat over weather', pickPiece({ combat: 1, wx: 'storm' }), 'combat');
  eq('storm', pickPiece({ wx: 'storm', region: '镜湖' }), 'storm');
  eq('snow on the mountain keeps its own piece', pickPiece({ wx: 'snow', region: '霜脊山' }), 'frost');
  eq('the village by day', pickPiece({ region: '晨钟村', night: 0 }), 'village');
  eq('night anywhere on the ground', pickPiece({ region: '赤砂原', night: 0.9 }), 'night');
  eq('up in the sky', pickPiece({ region: '云上浮岛', alt: 200 }), 'sky');
  eq('under the ground', pickPiece({ dark: true, region: '苍垣原野' }), 'dark');
  check('every piece has a tempo, a scale and layers', Object.values(PIECES).every((p) => p.bpm > 30 && p.scale.length >= 6 && p.layers.length));
  // map pins in the save
  const pins = normalize({ q: { pins: [{ x: 10, z: -20, c: 2 }, { x: 'a', z: 1 }, null, { x: 1, z: 2, c: 99 }] } }, { ...DEF, q: { ...DEF.q, pins: [], wx: { seed: 0, seg: 0, t: 0 } } }, KNOWN).q;
  eq('pins: bad ones dropped, colours clamped', pins.pins, [{ x: 10, z: -20, c: 2 }, { x: 1, z: 2, c: PIN_COLORS - 1 }]);
  check('pins: at most PIN_MAX', normalize({ q: { pins: Array.from({ length: 60 }, (_, i) => ({ x: i, z: i, c: 0 })) } }, { ...DEF, q: { ...DEF.q, pins: [] } }, KNOWN).q.pins.length === PIN_MAX);
  eq('weather clock survives a save', normalize({ q: { wx: { seed: 77, seg: 4, t: 12.5 } } }, { ...DEF, q: { ...DEF.q, wx: { seed: 0, seg: 0, t: 0 } } }, KNOWN).q.wx, { seed: 77, seg: 4, t: 12.5 });
  eq('a broken weather clock resets', normalize({ q: { wx: { seed: 'x', seg: -3 } } }, { ...DEF, q: { ...DEF.q, wx: { seed: 0, seg: 0, t: 0 } } }, KNOWN).q.wx, { seed: 0, seg: 0, t: 0 });
}

console.log(failed ? `✗ ${failed} of ${n} unit checks failed` : `✓ ${n} unit checks passed`);
process.exit(failed ? 1 : 0);
