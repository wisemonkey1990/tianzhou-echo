// 天轴回响 — stage 3 story data: the 地脉之章 arc, side quests, companions and the two new bosses.
// Pure data and logic (no three.js, no DOM), unit tested. game/quests.js builds the world side of it.

// ---------- people ----------
// all three stand well away from the start, and are built only when the hero comes near (world/zones.js)
export const STORY_NPCS = [
  { id: 'yan', name: '砚秋', x: -326, z: 114, look: { coat: 0x4a6a5a, coat2: 0x3a5446, hair: 0x2a2018, hairStyle: 'long', accent: 0xa8e0c0, pack: true, height: 1.68, eye: 0x2a4a3a } },
  { id: 'ming', name: '鸣姨', x: -256, z: 236, look: { coat: 0x8a6a9a, coat2: 0x6a4e7a, dress: 0x5a4a7a, hair: 0xb8b0a8, hairStyle: 'long', accent: 0xe8d070, height: 1.55, eye: 0x4a3a5a, cane: true } },
  { id: 'tie', name: '铁弦', x: 8, z: 124, look: { coat: 0x6a5040, coat2: 0x4a382c, hair: 0x1a1410, hairStyle: 'short', beard: true, hat: 'cap', hatCol: 0x5a3a2a, accent: 0xc86040, pants: 0x3a3028, height: 1.86, eye: 0x3a2a1a } },
];

// ---------- 地脉之章 (the main arc of chapter two) ----------
// Q.arc: 0 not met · 1 wake three 萤根 · 2 go down to 渊瞳 · 3 渊瞳 beaten, go back to 砚秋 · 4 done
export const ARC = { roots: 3, name: '地脉之章' };
// what talking to 砚秋 moves the arc to
export function arcTalk(arc, lit) {
  if (arc === 0) return 1;
  if (arc === 1 && lit >= ARC.roots) return 2;
  if (arc === 3) return 4;
  return arc;
}

// ---------- bosses ----------
// x, z: 渊瞳's are dark-layer coordinates (DARK_OX is added in the world), 岩冠巨像's are on the surface
export const BOSSES = {
  abyss: { name: '渊瞳 · 地脉之蚀', x: -140, z: -40, wake: 34, leave: 90 },
  colossus: { name: '岩冠巨像 · 苔谷之王', x: -300, z: 180, wake: 36, leave: 95 },
};
// may a boss wake now? (its quest has reached it and it isn't beaten yet)
export function bossReady(id, Q) {
  if (Q.bossDown?.[id]) return false;
  if (id === 'abyss') return Q.arc === 2;
  if (id === 'colossus') return Q.side?.bounty === 2;
  return false;
}
// 渊瞳: its eye opens for a while every cycle; an arrow in the open eye drops it to the floor
export const ABYSS = { cycle: 8, openFrom: 4.5, openTo: 7.5, stun: 5, rage: 0.5 };
export const abyssEyeOpen = (t) => { const c = t % ABYSS.cycle; return c > ABYSS.openFrom && c < ABYSS.openTo; };
// 岩冠巨像: hard all over, but an arrow in the glowing crown makes it kneel, and then blows land in full
export const COLOSSUS = { kneel: 4.5, armour: 0.3, kneelMul: 1.6, crownR: 1.3 };
export const colossusMul = (kneeling) => (kneeling ? COLOSSUS.kneelMul : COLOSSUS.armour);
// which attack a boss picks next, from a 0..1 roll and how hurt it is
export function bossMove(id, roll, hpFrac) {
  const rage = hpFrac < 0.5;
  if (id === 'abyss') return roll < 0.5 ? 'volley' : roll < (rage ? 0.85 : 0.75) ? 'summon' : 'sweep';
  return roll < 0.4 ? 'stomp' : roll < (rage ? 0.8 : 0.7) ? 'boulder' : 'charge';
}

// ---------- side quests ----------
// Q.side.bounty: 0 · 1 take two camps · 2 the colossus is out · 3 beaten, go back · 4 done
export const BOUNTY = { camps: 2, reward: { weapon: 'crag', cryst: 10 } };
export function bountyTalk(st, camps) {
  if (st === 0) return 1;
  if (st === 1 && camps >= BOUNTY.camps) return 2;
  if (st === 3) return 4;
  return st;
}
// Q.side.bell: 0 · 1 find three bell shards on the sky islands · 2 all found · 3 done (翎 joins)
export const BELL_SHARDS = [{ id: 'b0', isle: 'i1', dx: 6, dz: -4 }, { id: 'b1', isle: 'i2', dx: -5, dz: 4 }, { id: 'b2', isle: 'i5', dx: 4, dz: 6 }];
export function bellTalk(st, found) {
  if (st === 0) return found >= BELL_SHARDS.length ? 2 : 1;
  if (st === 1 && found >= BELL_SHARDS.length) return 2;
  if (st === 2) return 3;
  return st;
}

// ---------- companions ----------
export const COMPANIONS = {
  li: { name: '砾', what: '石灵', hit: 6, every: 2.6, reach: 16, cd: 8, skill: '冲撞', desc: '会向附近的敌人掷石。G 键（触屏「灵」）让它向前冲撞，能撞碎苔石。' },
  ling: { name: '翎', what: '风灵', hit: 4, every: 1.8, reach: 18, cd: 10, skill: '扬风', desc: '会用风刃削敌。G 键（触屏「灵」）在你脚下托起一阵上升气流。' },
};
// the companion after cur among those you have (null when you have none)
export function nextCompanion(have, cur) {
  const ids = Object.keys(COMPANIONS).filter((k) => have[k]);
  if (!ids.length) return null;
  return ids[(ids.indexOf(cur) + 1) % ids.length];
}
// where a companion trots: a little behind and to the side of the hero, facing yaw
export function followPoint(hx, hz, yaw, side = 1) {
  const bx = Math.sin(yaw), bz = Math.cos(yaw); // behind
  return { x: hx + bx * 2.4 + bz * 1.6 * side, z: hz + bz * 2.4 - bx * 1.6 * side };
}
// nearest target within reach: foes as [x, z] pairs (null where it can't be hit); index or -1
export function pickTarget(x, z, foes, reach) {
  let best = -1, bd = reach;
  foes.forEach((f, i) => { if (!f) return; const d = Math.hypot(f[0] - x, f[1] - z); if (d < bd) { bd = d; best = i; } });
  return best;
}
