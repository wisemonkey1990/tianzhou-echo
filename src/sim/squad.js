// 天轴回响 — squads: foes from one camp fight together. Pure logic (no three.js, no DOM), unit tested.
// One foe spotting the hero wakes the rest (staggered, so they don't all turn at once); only a few may
// close in and swing at a time while the others circle at a distance, spread around the hero; when the
// leader falls the others waver for a moment.

export const SQUAD = { attackers: 2, ring: 5.5, waver: 2.2, call: 0.35 };
let nextId = 1;
export function makeSquad(members, leader = null) {
  const sq = { id: nextId++, members: members.slice(), leader, alerted: false, tokens: [] };
  for (const m of sq.members) m.squad = sq;
  if (leader) leader.leader = true;
  return sq;
}
// the delays after which each other member hears the call (leader: quicker)
export function callDelays(sq, from) {
  const out = []; let k = 0;
  for (const m of sq.members) { if (m === from) continue; k++; out.push([m, (from && from.leader ? 0.6 : 1) * SQUAD.call * k]); }
  return out;
}
// who may swing now: the attackers nearest the hero among the living melee members
// dists: [[member, distance]]; members holding a token keep it while they are still close
export function pickAttackers(dists, held = [], max = SQUAD.attackers) {
  const live = dists.filter(([m]) => m.alive !== false && m.type !== 'archer');
  const keep = held.filter((m) => live.some(([x, d]) => x === m && d < SQUAD.ring + 3)).slice(0, max);
  for (const [m] of live.slice().sort((a, b) => a[1] - b[1])) { if (keep.length >= max) break; if (!keep.includes(m)) keep.push(m); }
  return keep;
}
// where a waiting member stands: on a ring around the hero, members spread evenly
// i: its index among the waiting members, n: how many wait, base: angle from the hero to the squad
export function flankAngle(i, n, base) {
  if (n <= 1) return base;
  const spread = Math.min(Math.PI * 1.4, 0.9 * (n - 1));
  return base - spread / 2 + (spread * i) / (n - 1);
}
export function flankPoint(hx, hz, i, n, base, r = SQUAD.ring) { const a = flankAngle(i, n, base); return { x: hx + Math.cos(a) * r, z: hz + Math.sin(a) * r }; }
export function alive(sq) { return sq.members.filter((m) => m.alive !== false); }
