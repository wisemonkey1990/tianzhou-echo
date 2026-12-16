// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { mesh, outline, toon } from '../render/models.js';
import { $, S, angDiff, fn, lerp, rand, rr } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P, Q } from '../core/state.js';
import { showDmg, toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { CROWN } from '../world/islands.js';
import { cam } from '../player/camera.js';
import { hurt } from '../player/locomotion.js';
import { enemyShoot, killEnemy, spawnEnemy } from './enemies.js';

// ---------- boss 蚀心 ----------
Object.assign(fn, { damageBoss }); // called from earlier modules
const boss = (() => {
  const g = new THREE.Group(); scene.add(g); g.visible = false;
  const core = new THREE.Group(); g.add(core);
  const shellM = toon(0x2a2036);
  const shell = outline(mesh(new THREE.IcosahedronGeometry(3.2, 1), shellM), 1.04); core.add(shell);
  const cracks = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(3.25, 1)), new THREE.LineBasicMaterial({ color: 0xc47bff })); core.add(cracks);
  const eyeM = new THREE.MeshBasicMaterial({ color: 0xffb030 });
  const eye = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), eyeM); eye.position.z = -2.75; core.add(eye);
  const lidT = mesh(new THREE.SphereGeometry(1.35, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), shellM), lidB = mesh(new THREE.SphereGeometry(1.35, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellM);
  lidT.position.z = lidB.position.z = -2.65; core.add(lidT, lidB);
  const spikes = new THREE.Group(); g.add(spikes);
  for (let i = 0; i < 8; i++) { const s = outline(mesh(new THREE.ConeGeometry(0.6, 3, 5), toon(0x3d2c55))); const a = i / 8 * Math.PI * 2; s.position.set(Math.cos(a) * 6, 0, Math.sin(a) * 6); s.rotation.z = Math.PI / 2; s.rotation.y = -a; spikes.add(s); }
  const B = { g, core, eye, eyeM, lidT, lidB, spikes, active: false, alive: true, hp: 320, maxHp: 320, t: 0, phase: 'float', eyeOpen: 0, stun: 0, atk: 0, eyeWorld: new THREE.Vector3(), minions: [] };
  B.home = new THREE.Vector3(CROWN.x, CROWN.y + 9, CROWN.z);
  core.position.copy(B.home);
  B.stunHit = () => { B.stun = 6; B.eyeOpen = 0; audio.sfx('stun'); emit(B.eyeWorld, 30, 0xffd36b, 6, 0.8, 0.5); toast('蚀心失去平衡坠落了——快攻击！'); };
  return B;
})(); S.boss = boss; // read by earlier modules
function damageBoss(d) {
  boss.hp -= d; showDmg(boss.core.position.clone().setY(boss.core.position.y + 4), Math.round(d)); audio.sfx('hit');
  if (boss.hp <= 0 && boss.alive) { boss.alive = false; bossDefeated(); }
}
function updateBoss(dt) {
  const near = !S.inShrine && Q.main >= 2 && boss.alive && P.pos.distanceTo(boss.home) < 70 && P.pos.y > CROWN.y - 6;
  if (near && !boss.active) { boss.active = true; boss.g.visible = true; boss.hp = boss.maxHp; $('#bossbar').firstChild.nodeValue = '蚀心 · 天轴之蚀'; $('#bossbar').classList.remove('hide'); audio.mood = 'boss'; toast('蚀心苏醒了！'); if (!Q.bossIntro) { Q.bossIntro = 1; fn.say([{ n: '萤', t: '那就是蚀心……它的眼睛睁开时，用箭射它！它坠落后就用剑狠狠攻击！' }]); } }
  if (boss.active && (!near && boss.alive)) { if (P.pos.distanceTo(boss.home) > 110 || P.pos.y < CROWN.y - 30) { boss.active = false; boss.g.visible = false; $('#bossbar').classList.add('hide'); audio.mood = null; boss.minions.forEach((m) => { m.alive = false; m.m.visible = false; }); } }
  if (!boss.active) return;
  const B = boss; B.t += dt;
  B.spikes.rotation.y += dt * (B.hp < B.maxHp / 2 ? 1.4 : 0.8); B.spikes.position.copy(B.core.position);
  const pp = P.pos.clone().setY(P.pos.y + 1);
  if (B.stun > 0) {
    B.stun -= dt; const gy = CROWN.y + 3.2; B.core.position.y = lerp(B.core.position.y, gy, dt * 5); B.core.rotation.z = Math.sin(B.t * 6) * 0.15;
    B.eyeM.color.setHex(0xff6060); if (B.stun <= 0) B.atk = 1.5;
  } else {
    B.eyeM.color.setHex(0xffb030);
    const a = B.t * 0.35; const tgt = new THREE.Vector3(B.home.x + Math.cos(a) * 14, B.home.y + Math.sin(B.t * 1.3) * 1.5 + 3, B.home.z + Math.sin(a) * 14);
    B.core.position.lerp(tgt, dt * 1.2);
    const look = Math.atan2(-(pp.x - B.core.position.x), -(pp.z - B.core.position.z)); B.core.rotation.y += angDiff(B.core.rotation.y, look) * dt * 3; B.core.rotation.z *= 0.9;
    B.atk -= dt;
    const cycle = B.t % 9; B.eyeOpen = lerp(B.eyeOpen, cycle > 5.5 && cycle < 8.5 ? 1 : 0, dt * 6);
    if (B.atk <= 0) {
      const r = rand(); const rage = B.hp < B.maxHp / 2;
      if (r < 0.55) { const n = rage ? 5 : 3; for (let i = 0; i < n; i++) setTimeout(() => B.active && enemyShoot(B.core.position.clone(), P.pos.clone().add(new THREE.Vector3(rr(-2, 2), 1, rr(-2, 2))), 22, 4, true), i * 260); B.atk = rage ? 2.2 : 3; audio.sfx('boom'); }
      else if (r < 0.8 && B.minions.filter((m) => m.alive).length < 3) { for (let i = 0; i < 2; i++) { const a2 = rand() * 6.28; const e = spawnEnemy('mist', CROWN.x + Math.cos(a2) * 20, CROWN.z + Math.sin(a2) * 20, CROWN.y); e.state = 'chase'; e.home = new THREE.Vector3(CROWN.x, CROWN.y, CROWN.z); B.minions.push(e); emit(e.pos, 30, 0x9a6ad0, 5, 1, 0.6, -2, 1.5); } B.atk = 4; toast('蚀心召唤了雾傀'); }
      else { B.slam = 1.2; B.atk = 3.5; }
    }
    if (B.slam > 0) { B.slam -= dt; B.core.position.lerp(new THREE.Vector3(pp.x, pp.y + 9, pp.z), dt * 2); if (B.slam <= 0) { B.core.position.y = CROWN.y + 3.5; cam.shake = 0.5; emit(B.core.position.clone().setY(CROWN.y + 0.3), 50, 0xa060ff, 10, 0.8, 0.7, 4, 3); audio.sfx('slam'); if (B.core.position.distanceTo(pp) < 6.5) hurt(8, B.core.position); } }
  }
  B.lidT.rotation.x = -B.eyeOpen * 1.3; B.lidB.rotation.x = B.eyeOpen * 1.3;
  B.eye.getWorldPosition(B.eyeWorld);
  if (B.core.position.distanceTo(pp) < 4.2) hurt(4, B.core.position);
  $('#bossbar i').style.width = (Math.max(0, B.hp) / B.maxHp * 100) + '%';
}
function bossDefeated() {
  boss.g.visible = false; $('#bossbar').classList.add('hide'); audio.mood = null; boss.active = false;
  for (const m of boss.minions) if (m.alive) killEnemy(m);
  for (let i = 0; i < 6; i++) setTimeout(() => emit(boss.core.position, 60, [0xffd36b, 0xc47bff, 0xffffff][i % 3], 12, 1.5, 0.8, 1, 3), i * 300);
  Q.main = 3; fn.saveGame(); audio.sfx('fanfare');
  setTimeout(() => fn.story([
    '蚀心碎裂的瞬间，一道金色的光从天轴之冠直贯云霄。',
    '断裂的天轴开始自行生长，一节一节地，重新连起了大地与天空。灰紫色的雾在晨光里退散。',
    '晨钟村的钟，时隔许久再次响起。墨衡站在钟楼下，抬头望着你从天空落下的方向。',
    '苍垣的旅途并未结束——浮岛上还有未开的宝箱，大地上还有未尝的料理。\n\n—— 感谢游玩《天轴回响》 ——',
  ], () => toast('你可以继续自由探索这个世界')), 2200);
}

export { boss, updateBoss };
