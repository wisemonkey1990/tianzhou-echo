// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { bake, buildArcher, buildBrute, buildMistling } from '../render/models.js';
import { S, angDiff, fn, lerp, rand } from '../core/util.js';
import { addBlob, scene } from '../core/renderer.js';
import { P, RAD, dayNight } from '../core/state.js';
import { showDmg } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { SEA } from '../world/terrain.js';
import { groundAt, pointSolid, pushOut } from '../world/colliders.js';
import { breakCrate, hitBreakables, nearTrees } from '../world/breakables.js';
import { crates } from '../world/props.js';
import { cam } from '../player/camera.js';
import { G, hurt } from '../player/locomotion.js';
import { WEAPON_DROPS, weaponEl } from '../sim/gear.js';
import { EL, SHATTER_MULT, clearElem, elemDps, hitElem, newElem, stepElem } from '../sim/elements.js';
import { applyElement, iceShell } from '../world/elemental.js';
import { SQUAD, alive, callDelays, flankPoint, makeSquad, pickAttackers } from '../sim/squad.js';

// ---------- enemies ----------
Object.assign(fn, { meleeHit }); // called from earlier modules
const enemies = [];
const EDEF = {
  mist: { name: '雾傀', hp: 28, r: 0.8, spd: 4.6, dmg: 4, range: 1.9, sight: 24, drops: [['cryst', 0.7], ['horn', 0.5]] },
  archer: { name: '雾射手', hp: 20, r: 0.7, spd: 3.2, dmg: 3, range: 22, sight: 32, drops: [['cryst', 1], ['horn', 0.3]] },
  brute: { name: '岩甲兽', hp: 110, r: 1.5, spd: 3.4, dmg: 8, range: 3.2, sight: 26, drops: [['cryst', 1], ['cryst', 1], ['horn', 1]] },
  // stage 3 bosses: they run their own AI (game/quests.js sets e.ai); hy is where arrows hit the body
  colossus: { name: '岩冠巨像', hp: 520, r: 2.6, spd: 3.2, dmg: 10, range: 5, sight: 40, hy: 3.4, boss: true, drops: [['cryst', 1], ['cryst', 1], ['cryst', 1], ['horn', 1]] },
  abyss: { name: '渊瞳', hp: 420, r: 2.6, spd: 3, dmg: 6, range: 4, sight: 40, hy: 0, boss: true, drops: [['cryst', 1], ['cryst', 1], ['cryst', 1]] },
};
function makeEnemyMesh(type) {
  const b = fn.bossMesh?.(type); if (b) { scene.add(b); return b; }
  const g = type === 'brute' ? buildBrute() : type === 'archer' ? buildArcher() : buildMistling();
  bake(g, [g.userData.eye]); scene.add(g); return g;
}
function spawnEnemy(type, x, z, y, home = null) {
  const d = EDEF[type]; const m = makeEnemyMesh(type);
  const yy = y ?? groundAt(x, z, 999).h;
  const e = { type, d, hp: d.hp, maxHp: d.hp, pos: new THREE.Vector3(x, yy, z), vel: new THREE.Vector3(), home: home || new THREE.Vector3(x, yy, z), state: 'idle', t: rand() * 3, atkT: 0, yaw: rand() * 6, m, hitT: 0, alive: true, wander: null, shrine: null, el: newElem(), burnT: 0 };
  addBlob(() => e.pos, d.r * 0.9, () => e.alive && e.m.visible);
  enemies.push(e); return e;
}
const CAMPS = [[-20, 60, ['mist', 'mist']], [60, 180, ['mist', 'mist', 'archer']], [-190, 230, ['mist', 'mist']], [-300, 10, ['mist', 'archer', 'mist']], [-220, -120, ['brute']], [120, -60, ['mist', 'mist', 'archer']],
  [40, -150, ['mist', 'archer']], [-60, -250, ['brute', 'mist']], [200, 30, ['mist', 'mist']], [300, 140, ['archer', 'mist', 'mist']], [200, 330, ['mist', 'brute']], [330, 250, ['archer', 'archer']], [-120, -40, ['mist', 'mist']], [150, 260, ['mist', 'archer']]];
// a camp of two or more fights as a squad (sim/squad.js); a 岩甲兽 among them leads
const squads = [];
function addSquad(members, leader = null) { const sq = makeSquad(members, leader); squads.push(sq); return sq; }
for (const [x, z, list] of CAMPS) { const ms = list.map((t, i) => spawnEnemy(t, x + Math.cos(i * 2.1) * 4, z + Math.sin(i * 2.1) * 4)); if (ms.length > 1) addSquad(ms, ms.find((e) => e.type === 'brute') || null); }
// one member spotting the hero wakes the rest, one after another
function squadCall(e) {
  const sq = e.squad; if (sq.alerted) return; sq.alerted = true;
  if (e.leader) audio.sfx('alert');
  for (const [m, t] of callDelays(sq, e)) if (m.alive && (m.state === 'idle' || m.state === 'wander') && m.callT === undefined) m.callT = t;
}
// per frame: which members may swing, and where the others wait
function updateSquads() {
  for (const sq of squads) {
    const ch = sq.members.filter((m) => m.alive && m.m.visible && (m.state === 'chase' || m.state === 'windup' || m.state === 'attack'));
    if (!ch.length) { sq.tokens.length = 0; continue; }
    sq.tokens = pickAttackers(ch.map((m) => [m, Math.hypot(m.pos.x - P.pos.x, m.pos.z - P.pos.z)]), sq.tokens);
    let cx = 0, cz = 0; for (const m of ch) { cx += m.pos.x; cz += m.pos.z; }
    sq.base = Math.atan2(cz / ch.length - P.pos.z, cx / ch.length - P.pos.x);
    const wait = ch.filter((m) => m.type !== 'archer' && !sq.tokens.includes(m));
    for (const m of sq.members) m.slot = -1;
    wait.forEach((m, i) => { m.slot = i; }); sq.nWait = wait.length;
  }
}
// sky island guards
spawnEnemy('mist', -205, 26, 150); spawnEnemy('archer', 225, -180, 160); spawnEnemy('mist', 150, -250, 185);

const enemyShots = []; // {pos, vel, m, dmg}
const orbGeo = new THREE.SphereGeometry(0.3, 8, 8), orbMat = new THREE.MeshBasicMaterial({ color: 0xc47bff });
function enemyShoot(from, to, spd = 18, dmg = 3, big = false) {
  const m = new THREE.Mesh(orbGeo, orbMat); m.scale.setScalar(big ? 2.2 : 1); m.position.copy(from); scene.add(m);
  const d = to.clone().sub(from); const t = d.length() / spd; const vel = d.divideScalar(t); vel.y += 0.5 * 6 * t;
  enemyShots.push({ pos: m.position, vel, m, dmg, life: 5, big });
}
function damageEnemy(e, dmg, from, kb = 6, src = 'melee') {
  if (!e.alive) return;
  if (e.dmgMul) dmg *= e.dmgMul(e, src); // bosses: armour, weak points
  if (e.el.frozen > 0) { // a blow on a frozen foe shatters the ice for extra damage
    dmg *= SHATTER_MULT; e.el.frozen = 0; iceShell(e, false);
    emit(e.pos.clone().setY(e.pos.y + 1), 18, 0xd8f4ff, 5, 0.6, 0.3, 6, e.d.r); audio.sfx('shatter');
  }
  e.hp -= dmg; e.hitT = 0.25; e.state = 'chase'; audio.sfx('hit'); if (e.squad) squadCall(e);
  emit(e.pos.clone().setY(e.pos.y + 1), 10, 0xffe0a0, 6, 0.4, 0.3);
  if (from && !e.d.boss) { const d = e.pos.clone().sub(from); d.y = 0; d.normalize(); e.vel.x = d.x * kb * (e.type === 'brute' ? 0.3 : 1); e.vel.z = d.z * kb * (e.type === 'brute' ? 0.3 : 1); }
  showDmg(e.pos.clone().setY(e.pos.y + 2), Math.round(dmg));
  if (e.hp <= 0) killEnemy(e);
}
// damage from a burning status: no knockback, no stagger
function elemHurt(e, n) {
  e.hp -= n; showDmg(e.pos.clone().setY(e.pos.y + 2), n);
  if (e.hp <= 0) killEnemy(e);
}
// element hits on creatures near a point (world/elemental.js calls this for every element source)
function elemActors(p, el, r, opts = {}) {
  let n = 0;
  for (const e of enemies) {
    if (!e.alive || !e.m.visible) continue;
    const cy = e.pos.y + e.d.r, dx = e.pos.x - p.x, dz = e.pos.z - p.z, rr = r + e.d.r * 0.8;
    if (dx * dx + dz * dz > rr * rr || Math.abs(cy - p.y) > rr + 1) continue;
    if (opts.ambient && el === EL.FIRE && e.el.fire > 0) continue;
    // big foes shrug elements off faster
    const ev = hitElem(e.el, 'flesh', el, (opts.power ?? 1) * (e.type === 'brute' ? 0.5 : e.d.boss ? 0.3 : 1));
    if (!ev) continue; n++;
    const c = e.pos.clone().setY(cy);
    if (ev === 'ignite') { audio.sfx('ignite'); emit(c, 10, 0xff8a30, 3, 0.5, 0.4, -3, e.d.r); if (!opts.ambient && e.state !== 'chase') e.state = 'chase'; }
    else if (ev === 'freeze' && e.d.boss) { e.el.frozen = 0; audio.sfx('freeze'); emit(c, 14, 0xd8f4ff, 3, 0.5, 0.3, 1, e.d.r); } // too big to freeze
    else if (ev === 'freeze') { audio.sfx('freeze'); emit(c, 14, 0xd8f4ff, 3, 0.5, 0.3, 1, e.d.r); e.vel.set(0, 0, 0); }
    else if (ev === 'shock') { audio.sfx('zap'); emit(c, 12, 0xfff27a, 6, 0.25, 0.25, 0, e.d.r); }
    else if (ev === 'thaw' || ev === 'extinguish' || ev === 'dry') emit(c, 8, 0x9aa0a8, 1.5, 0.6, 0.4, -2, e.d.r);
    else if (ev === 'gust' && !e.d.boss) { const d = Math.hypot(dx, dz) || 1, k = e.type === 'brute' ? 3 : 9; e.vel.x += (dx / d) * k; e.vel.z += (dz / d) * k; }
  }
  return n;
}
fn.elemActors = elemActors;
function killEnemy(e) {
  clearElem(e.el); iceShell(e, false);
  e.alive = false; e.m.visible = false; e.deadT = 0;
  emit(e.pos.clone().setY(e.pos.y + 0.8), 40, 0x9a6ad0, 5, 1.1, 0.6, -1, 1.2);
  audio.sfx('poof');
  for (const [it, p] of e.d.drops) if (rand() < p) fn.addItem(it, 1);
  // at most one blade per foe; Math.random keeps the seeded world stream untouched
  if (!e.shrine || e.shrine.dark) for (const [k, p] of WEAPON_DROPS[e.type] || []) if (Math.random() < p) { fn.giveWeapon(k, `${e.d.name}掉落了它。`); break; }
  if (e.shrine && !e.shrine.dark) fn.checkCombatShrine(e.shrine);
  // a fallen leader leaves the rest wavering for a moment
  if (e.leader && e.squad) for (const m of alive(e.squad)) { m.waver = SQUAD.waver; emit(m.pos.clone().setY(m.pos.y + 2.4), 6, 0x9ab0ff, 2, 0.5, 0.4, 0); }
  if (e.squad && !alive(e.squad).length) fn.onSquadCleared?.(e.squad);
  e.onDeath?.(e);
}
function meleeHit(dmg) {
  const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw); let hit = false, worn = false;
  for (const e of enemies) {
    if (!e.alive) continue;
    const dx = e.pos.x - P.pos.x, dz = e.pos.z - P.pos.z, dy = e.pos.y - P.pos.y, d = Math.hypot(dx, dz);
    if (d < 2.6 + e.d.r && Math.abs(dy) < 2.5 && (dx * fx + dz * fz) / (d || 1) > -0.1) { damageEnemy(e, dmg, P.pos); hit = worn = true; }
  }
  if (S.boss.active && S.boss.alive) { const d = S.boss.core.position.distanceTo(P.pos.clone().setY(P.pos.y + 1)); if (d < 4.5 + (S.boss.stun > 0 ? 1.5 : 0)) { fn.damageBoss(dmg * (S.boss.stun > 0 ? 1.4 : 0.35)); hit = worn = true; } }
  if (hitBreakables(P.pos.clone().setY(P.pos.y + 0.8), 2.2, { x: fx, z: fz }, 1, P.pos)) hit = worn = true;
  if (fn.hitRocks?.(P.pos, fx, fz, dmg)) hit = worn = true; // 星籽 rocks and dark crystals (world/frontier.js)
  // an element blade's third swing lets its element out in front of you
  const wel = weaponEl(P.weapon, P.gear[P.weapon]);
  if (wel && P.combo === 2) applyElement(new THREE.Vector3(P.pos.x + fx * 1.8, P.pos.y + 0.9, P.pos.z + fz * 1.8), wel, 1.6);
  for (const c of crates) { const m = c.mesh.position; const dx = m.x - P.pos.x, dz = m.z - P.pos.z, d = Math.hypot(dx, dz);
    if (!c.broken && d < 2.4 && Math.abs(m.y - P.pos.y - 0.6) < 1.8 && (dx * fx + dz * fz) / (d || 1) > 0.2) { c.hp = (c.hp ?? 3) - (P.combo === 2 ? 2 : 1);
      if (c.hp <= 0) breakCrate(c); else { S.phys.impulse(c, fx * dmg * 4, 6 + dmg * 0.6, fz * dmg * 4, { x: m.x, y: m.y + 0.3, z: m.z }); audio.sfx('hit'); emit(m.clone(), 6, 0xc8a070, 3, 0.4, 0.3); } hit = worn = true; } }
  // shake trees: leaves fall, broadleaf trees may drop fruit
  for (const t of nearTrees(P.pos.x, P.pos.z, 2.6)) {
    const dx = t.x - P.pos.x, dz = t.z - P.pos.z, d = Math.hypot(dx, dz); if ((dx * fx + dz * fz) / (d || 1) < 0.2) continue;
    hit = true; audio.sfx('thunk'); emit(new THREE.Vector3(t.x, t.y + 3.5 * t.s, t.z), 18, t.type === 'pine' ? 0x4a7a52 : t.type === 'dry' ? 0xc8b860 : 0x7ab04a, 2.5, 1.6, 0.35, 1.2, 2.5);
    if (t.type === 'round' && !(t.fruitT > S.animT) && Math.random() < 0.45) { t.fruitT = S.animT + 60; fn.addItem('apple', 1); }
    break;
  }
  if (hit) { cam.shake = 0.12; S.hitstop = 0.05; }
  if (worn) fn.wearWeapon();
}
S.hitstop = 0;
function updateEnemies(dt) {
  updateSquads();
  for (const e of enemies) {
    if (!e.alive) { e.deadT += dt; continue; }
    if (S.inShrine && e.shrine !== S.inShrine) continue;
    if (!S.inShrine && e.shrine) continue;
    const dp = P.pos.clone().sub(e.pos); const dist = Math.hypot(dp.x, dp.z);
    if (dist > 85) { e.m.visible = false; if (e.el.frozen > 0) { e.el.frozen = 0; iceShell(e, false); } continue; } e.m.visible = true;
    if (e.ai) { bossElem(e, dt); if (e.alive) e.ai(e, dt, dp, dist); continue; } // bosses move themselves
    // element states: burning hurts and makes it flail about, ice holds it still, a shock stuns it
    const es = e.el;
    if (es.fire || es.frozen || es.shock || es.wet) {
      for (const ev of stepElem(es, 'flesh', dt, { inWater: e.pos.y < SEA - 0.8 })) if (ev === 'thaw' || ev === 'extinguish') emit(e.pos.clone().setY(e.pos.y + 1), 8, 0x9aa0a8, 1.5, 0.6, 0.4, -2, e.d.r);
      if (es.fire > 0) {
        e.burnT += dt; if (e.burnT >= 1) { e.burnT -= 1; elemHurt(e, elemDps(es) * (e.type === 'brute' ? 2 : 1)); if (!e.alive) continue; }
        if (Math.random() < 0.6) emit(e.pos.clone().setY(e.pos.y + e.d.r * 1.2), 1, Math.random() < 0.5 ? 0xff7a2a : 0xffc040, 1.2, 0.5, 0.45, -4, e.d.r);
        if (e.type !== 'brute' && e.state !== 'windup') { if (!e.panic || e.panic.t <= 0) { const a = Math.random() * 6.283; e.panic = { x: Math.cos(a), z: Math.sin(a), t: 0.6 }; } e.panic.t -= dt; e.vel.x = lerp(e.vel.x, e.panic.x * d0(e) * 1.2, dt * 5); e.vel.z = lerp(e.vel.z, e.panic.z * d0(e) * 1.2, dt * 5); }
      }
      iceShell(e, es.frozen > 0, e.pos, e.d.r * 1.15, e.d.r * 1.1);
      if (es.frozen > 0 || es.shock > 0) {
        if (es.shock > 0 && Math.random() < 0.5) emit(e.pos.clone().setY(e.pos.y + e.d.r), 1, 0xfff27a, 4, 0.2, 0.25, 0, e.d.r);
        e.vel.x *= 0.8; e.vel.z *= 0.8; e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt; pushOut(e.pos, e.d.r * 0.7, 1.5);
        e.pos.y = groundAt(e.pos.x, e.pos.z, e.pos.y + 0.5).h; e.m.position.copy(e.pos);
        e.m.position.x += es.shock > 0 ? (Math.random() - 0.5) * 0.12 : 0;
        e.atkT = Math.max(e.atkT, 0.6); if (e.state === 'windup' || e.state === 'attack') { e.state = 'chase'; e.lunge = 0; }
        continue;
      }
    }
    e.t += dt; e.hitT -= dt; e.atkT -= dt;
    const d = e.d; const night = dayNight.night > 0.6;
    const sight = d.sight * (night ? 0.7 : 1) * (P.sprinting ? 1.2 : 1);
    if (e.state === 'idle' || e.state === 'wander') {
      if (e.callT !== undefined) { e.callT -= dt; if (e.callT <= 0 && P.state !== 'dead') { e.callT = undefined; e.state = 'alert'; e.t = 0; emit(e.pos.clone().setY(e.pos.y + 2.4), 6, 0xff6040, 2, 0.5, 0.4, 0); continue; } }
      if (dist < sight && Math.abs(dp.y) < 12 && P.state !== 'dead') { e.state = 'alert'; e.t = 0; audio.sfx('alert'); emit(e.pos.clone().setY(e.pos.y + 2.4), 6, 0xff6040, 2, 0.5, 0.4, 0); if (e.squad) squadCall(e); }
      else if (e.post) { e.vel.x *= 0.8; e.vel.z *= 0.8; e.yaw += dt * 0.3; } // a lookout stays on its tower
      else {
        if (!e.wander || e.t > 5) { e.t = 0; const a = rand() * 6.28; e.wander = e.home.clone().add(new THREE.Vector3(Math.cos(a) * 6, 0, Math.sin(a) * 6)); }
        const wd = e.wander.clone().sub(e.pos); wd.y = 0; if (wd.length() > 0.6) { wd.normalize(); e.vel.x = lerp(e.vel.x, wd.x * 1.4, dt * 3); e.vel.z = lerp(e.vel.z, wd.z * 1.4, dt * 3); e.yaw += angDiff(e.yaw, Math.atan2(-wd.x, -wd.z)) * dt * 4; } else { e.vel.x *= 0.9; e.vel.z *= 0.9; }
      }
    } else if (e.state === 'alert') {
      e.yaw += angDiff(e.yaw, Math.atan2(-dp.x, -dp.z)) * dt * 8; e.vel.x *= 0.8; e.vel.z *= 0.8;
      if (e.t > 0.6) e.state = 'chase';
    } else if (e.state === 'chase') {
      const toHome = e.pos.distanceTo(e.home);
      if (dist > sight * 1.8 || toHome > 60 || P.state === 'dead') { e.state = 'wander'; e.wander = e.home.clone(); if (e.squad) e.squad.alerted = false; }
      e.yaw += angDiff(e.yaw, Math.atan2(-dp.x, -dp.z)) * dt * 6;
      const want = e.post ? 0 : e.type === 'archer' ? (dist < 9 ? -1 : dist > 20 ? 1 : 0) : 1;
      const dn = new THREE.Vector3(dp.x, 0, dp.z).normalize();
      if (e.waver > 0) { // the leader fell: back off, no swings
        e.waver -= dt; e.vel.x = lerp(e.vel.x, -dn.x * d.spd * 0.5, dt * 4); e.vel.z = lerp(e.vel.z, -dn.z * d.spd * 0.5, dt * 4);
      } else if (e.squad && e.slot >= 0 && dist < SQUAD.ring + 6) { // waiting for a turn: circle on the ring, spread around the hero
        const fp = flankPoint(P.pos.x, P.pos.z, e.slot, e.squad.nWait, e.squad.base), fx = fp.x - e.pos.x, fz = fp.z - e.pos.z, fl = Math.hypot(fx, fz);
        const k = fl > 0.8 ? d.spd * 0.75 / fl : 0; e.vel.x = lerp(e.vel.x, fx * k, dt * 4); e.vel.z = lerp(e.vel.z, fz * k, dt * 4);
      } else {
        if (dist > d.range * 0.8 || e.type === 'archer') { e.vel.x = lerp(e.vel.x, dn.x * d.spd * want, dt * 4); e.vel.z = lerp(e.vel.z, dn.z * d.spd * want, dt * 4); } else { e.vel.x *= 0.85; e.vel.z *= 0.85; }
        if (dist < d.range && e.atkT <= 0 && Math.abs(dp.y) < 4) { e.state = 'windup'; e.t = 0; e.eyeFlash = 1; }
      }
    } else if (e.state === 'windup') {
      e.vel.x *= 0.85; e.vel.z *= 0.85; e.yaw += angDiff(e.yaw, Math.atan2(-dp.x, -dp.z)) * dt * 3;
      const wt = e.type === 'brute' ? 0.9 : e.type === 'archer' ? 0.7 : 0.55;
      if (e.t > wt) {
        e.state = 'attack'; e.t = 0; e.atkT = e.type === 'brute' ? 2.6 : e.type === 'archer' ? 2.2 : 1.4;
        if (e.type === 'archer') enemyShoot(e.pos.clone().setY(e.pos.y + 1.9), P.pos.clone().setY(P.pos.y + 1), 20, d.dmg);
        else if (e.type === 'brute') { emit(e.pos.clone().setY(e.pos.y + 0.3), 30, 0xc0a080, 8, 0.6, 0.5, 6, 2); cam.shake = Math.max(cam.shake, dist < 10 ? 0.3 : 0); if (dist < d.range + 1.2 && Math.abs(dp.y) < 2.5) hurt(d.dmg, e.pos); audio.sfx('slam'); }
        else { e.vel.x = -Math.sin(e.yaw) * 11; e.vel.z = -Math.cos(e.yaw) * 11; e.lunge = 0.25; }
      }
    } else if (e.state === 'attack') {
      if (e.lunge > 0) { e.lunge -= dt; if (dist < d.range && Math.abs(dp.y) < 2) { hurt(d.dmg, e.pos); e.lunge = 0; } }
      else { e.vel.x *= 0.85; e.vel.z *= 0.85; }
      if (e.t > 0.6) e.state = 'chase';
    }
    // physics
    e.pos.x += e.vel.x * dt; e.pos.z += e.vel.z * dt;
    pushOut(e.pos, d.r * 0.7, 1.5);
    const g = groundAt(e.pos.x, e.pos.z, e.pos.y + 0.5);
    if (g.h < e.pos.y - 0.3) { e.vy = (e.vy || 0) - G * dt; e.pos.y += e.vy * dt; if (e.pos.y < g.h) { e.pos.y = g.h; e.vy = 0; } }
    else { e.pos.y = g.h; e.vy = 0; }
    if (e.pos.y < SEA - 1.5 && !e.shrine) { e.pos.y = SEA - 1.5; } // wade
    if (e.pos.y < -40) { e.hp = 0; killEnemy(e); continue; }
    // separation from player
    if (dist < d.r + RAD) { const k = (d.r + RAD - dist); e.pos.x -= (dp.x / (dist || 1)) * k; e.pos.z -= (dp.z / (dist || 1)) * k; }
    // visuals
    e.m.position.copy(e.pos); e.m.rotation.y = e.yaw;
    const b = e.m.children[0]; const bob = Math.sin(e.t * (e.state === 'chase' ? 12 : 4));
    b.position.y = e.type === 'archer' ? 0.4 + bob * 0.15 : Math.abs(bob) * 0.12;
    b.scale.set(1 + (e.state === 'windup' ? 0.12 : 0), 1 - (e.state === 'windup' ? 0.12 : 0) + (e.hitT > 0 ? -0.15 : 0), 1);
    for (const sgn of [-1, 1]) { const arm = b.getObjectByName('arm' + sgn); if (arm) arm.rotation.x = e.state === 'windup' ? -1.2 : e.state === 'attack' ? 0.9 : Math.sin(e.t * 6 + sgn) * 0.25; }
    e.m.userData.eye.color.setHex(e.state === 'windup' ? (Math.sin(e.t * 40) > 0 ? 0xffffff : 0xff3020) : e.state === 'chase' || e.state === 'attack' ? 0xff4020 : 0xffa030);
  }
  // shots
  for (let i = enemyShots.length - 1; i >= 0; i--) {
    const s = enemyShots[i]; s.life -= dt; s.vel.y -= 6 * dt; s.pos.addScaledVector(s.vel, dt);
    if (Math.random() < 0.5) emit(s.pos, 1, 0xa060ff, 0.5, 0.4, s.big ? 0.8 : 0.4, 0);
    const pc = P.pos.clone().setY(P.pos.y + 1);
    let gone = s.life <= 0 || pointSolid(s.pos.x, s.pos.y, s.pos.z);
    if (s.pos.distanceTo(pc) < (s.big ? 1.6 : 0.9)) { hurt(s.dmg, s.pos); gone = true; }
    if (gone) { emit(s.pos, 12, 0xa060ff, 4, 0.4, 0.4); scene.remove(s.m); enemyShots.splice(i, 1); }
  }
}
const d0 = (e) => e.d.spd;
// a boss burns and gets shocked like anyone, but never freezes solid or panics
function bossElem(e, dt) {
  const es = e.el; if (!(es.fire || es.shock || es.wet)) return;
  stepElem(es, 'flesh', dt, {}); es.frozen = 0;
  if (es.fire > 0) { e.burnT += dt; if (e.burnT >= 1) { e.burnT -= 1; elemHurt(e, elemDps(es)); } if (Math.random() < 0.6) emit(e.pos.clone().setY(e.pos.y + e.d.r), 1, 0xff7a2a, 1.6, 0.5, 0.5, -4, e.d.r); }
}
function respawnEnemies() {
  for (const e of enemies) if (!e.alive && !e.shrine && !e.noRespawn && e.deadT > 30 && e.home.distanceTo(P.pos) > 60) { clearElem(e.el); e.alive = true; e.hp = e.maxHp; e.pos.copy(e.home); e.state = 'idle'; e.m.visible = true; }
}

export { enemies, elemActors, damageEnemy, spawnEnemy, enemyShoot, killEnemy, respawnEnemies, updateEnemies, squads, addSquad };
