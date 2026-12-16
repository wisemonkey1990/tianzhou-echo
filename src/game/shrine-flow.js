// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { S, fn } from '../core/util.js';
import { scene } from '../core/renderer.js';
import { P, Q, isTouch } from '../core/state.js';
import { fadeTo, toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { clouds, sky } from '../world/sky.js';
import { water } from '../world/water.js';
import { grass } from '../world/grass.js';
import { addCol, remCol } from '../world/colliders.js';
import { markers, pillarGlow } from '../world/poi.js';
import { AXLE_DRAFT } from '../world/updrafts.js';
import { mainDone } from '../world/shrines.js';
import { buildShrine } from '../world/shrine-interiors.js';
import { cam } from '../player/camera.js';
import { enemies, spawnEnemy } from '../combat/enemies.js';
import { ABIL, blocks, removeBlock } from '../combat/abilities.js';
import { say } from './npc.js';

// ---------- shrine flow ----------
Object.assign(fn, { enterShrine, openGate, closeGate, checkCombatShrine, completeShrine }); // called from earlier modules
let savedOutside = null;
// s: a trial, or the dark layer (world/darklayer.js: s.dark). o.at: where to stand inside (default s.start),
// o.back: where walking out leads (default just outside the trial's doorway)
function enterShrine(s, o = {}) {
  if (!s.int) buildShrine(s); // trials 9..20 build their rooms the first time
  fadeTo(() => {
    savedOutside = o.back ? o.back.clone() : new THREE.Vector3(s.x, s.y + 0.6, s.z + 6.5);
    S.inShrine = s; s.int.visible = true; P.pos.copy(o.at || s.start); P.vel.set(0, 0, 0); P.state = 'ground'; P.yaw = o.yaw ?? 0; cam.yaw = P.yaw; cam.pitch = 0.25;
    const bg = s.dark ? 0x05040a : 0x0b1218;
    sky.visible = clouds.visible = water.visible = grass.visible = false; scene.background = new THREE.Color(bg); scene.fog.near = s.dark ? 3 : 30; scene.fog.far = s.dark ? 40 : 140; scene.fog.color.set(bg);
    audio.mood = 'shrine';
    if (s.ability >= 0 && !P.abil[s.ability]) {
      P.abil[s.ability] = true; P.sel = s.ability;
      const lines = [{ n: '回响', t: `「${s.name}」……织光手甲记起了「${ABIL[s.ability].name}」的力量。` }, { n: '萤', t: ABIL[s.ability].desc + (isTouch ? ' 按住「能」键瞄准，松开释放。' : ' 按住 Q 瞄准，松开释放。') }];
      // the first trial also wakes 缀合 (ability 3): grab loose timber and crates and bond them
      if (s.ability === 0 && !P.abil[3]) { P.abil[3] = true; lines.push({ n: '萤', t: `咕！手甲还亮起了「${ABIL[3].name}」：${ABIL[3].desc}${isTouch ? '' : '（按 4 切换，抓着时滚轮调远近、R 转向）'}村子南边就堆着一些木料。` }); }
      say(lines);
    } else if (s.ability === -1 && !Q.shrines[3]) {
      say([{ n: '回响', t: '「战之试」——以你的剑证明你的意志。击败所有对手。' }]);
      enemies.filter((e) => e.shrine === s).forEach((e) => { scene.remove(e.m); e.alive = false; });
      for (const [t, x, z] of [['brute', 0, -18], ['mist', -8, -12], ['mist', 8, -12], ['archer', 0, -24]]) { const e = spawnEnemy(t, s.ox + x, z, 0); e.shrine = s; e.home = new THREE.Vector3(s.ox, 0, -10); e.state = 'alert'; }
    }
    if (s.mini) {
      const tips = { prism: '让光束抵达远处的接收环。靠近棱晶按交互键可以转动它的朝向。', mover: '踩着移动的浮台跳到对岸。掉下去会回到起点。', race: `踩下橙色机关后晶门只开 ${s.raceTime || 9} 秒，冲刺跑过去！`, target: '用弓箭射中所有靶心，晶门就会打开。', fan: '从高台跳下展开叶翼，借风扇的上升气流飞到对面。',
        plate: P.abil[1] ? '用「构筑」在橙色机关上放一块星砂，晶门就会一直开着。' : '橙色机关要压着东西才能开门……等你学会「构筑」再来吧。',
        burn: s.latch ? '高处那根木闩锁着晶门。木头会烧——瞄准时按 X 换上赤焰椒，射一支火箭。' : '木栅挡住了去路。木头会烧——瞄准时按 X 换上赤焰椒，射一支火箭，带火的剑也行。',
        duel: '击败场上所有的对手，回响之核就会出现。' };
      if (s.gate && !Q.shrines[s.id]) { s.passed = false; if (s.gateOpen) { s.gateOpen = false; const c = s.gate.userData.col; c.dead = false; addCol(c); s.gate.visible = true; } }
      if (s.targets) { s.targets.forEach((t) => { t.lit = Q.shrines[s.id]; t.m.material.color.set(t.lit ? 0xffd36b : 0xff7a5c); }); if (P.arrows < 6) { P.arrows = 6; toast('试炼为你准备了箭'); } }
      if (s.mini === 'burn' && (P.inv.pepper || 0) < 3) { P.inv.pepper = 3; if (P.arrows < 5) P.arrows = 5; toast('试炼为你准备了赤焰椒'); }
      if (s.mini === 'duel' && !Q.shrines[s.id] && !enemies.some((e) => e.shrine === s && e.alive)) {
        s.orb.visible = false;
        for (const [t, x, z] of s.foes) { const e = spawnEnemy(t, s.ox + x, z, 0); e.shrine = s; e.home = new THREE.Vector3(s.ox, 0, -10); e.state = 'alert'; }
      }
      say([{ n: '回响', t: `「${s.name}」—— ${tips[s.mini]}` }]);
    }
    if (s.latch?.gone && s.gate && !s.gateOpen) openGate(s, true);
    if (Q.shrines[s.id] && s.orb) s.orb.visible = true;
    if (s.gate && Q.shrines[s.id]) openGate(s);
    s.onEnter?.();
  });
}
// to: where to come out (default where the hero went in)
function exitShrine(to) {
  if (!S.inShrine) return; const s = S.inShrine;
  fadeTo(() => {
    s.int.visible = false; S.inShrine = null; P.pos.copy(to || savedOutside); P.vel.set(0, 0, 0); P.state = 'ground'; cam.yaw = 0; s.onExit?.();
    sky.visible = clouds.visible = water.visible = grass.visible = true; scene.background = null; scene.fog.near = 120; scene.fog.far = 900;
    blocks.slice().forEach(removeBlock); audio.mood = null;
  });
}
function openGate(s, quiet) { if (s.gateOpen) return; s.gateOpen = true; remCol(s.gate.userData.col); s.gate.visible = false; if (s.plateMesh) s.plateMesh.material.color.set(0x7fe0c4); audio.sfx('gate'); if (!quiet) toast('晶门开启了'); }
function closeGate(s) { if (!s.gateOpen) return; s.gateOpen = false; const c = s.gate.userData.col; c.dead = false; addCol(c); s.gate.visible = true; if (s.plateMesh) s.plateMesh.material.color.set(0xffb347); audio.sfx('thunk'); toast('晶门关闭了'); }
function checkCombatShrine(s) { if (enemies.filter((e) => e.shrine === s && e.alive).length === 0) { s.orb.visible = true; toast('回响之核出现了'); audio.sfx('gate'); } }
function completeShrine(s) {
  const first = !Q.shrines[s.id];
  Q.shrines[s.id] = true; audio.sfx('fanfare'); emit(s.orbPos.clone().setY(s.orbPos.y + 1.6), 60, 0xffd36b, 6, 1.2, 0.5, -1);
  s.gem.material.color.set(0xffd36b); s.portal.material.color.set(0xffd36b); s.beam.visible = !s.mini;
  if (pillarGlow[s.id]) pillarGlow[s.id].material.color.set(0xffd36b);
  if (first && s.mini) {
    Q.seals = (Q.seals || 0) + 1;
    const ch = [['获得一颗新的心（生命上限 +1）', () => { P.maxHp += 4; P.hp = P.maxHp; toast('生命上限提升！'); fn.saveGame(); setTimeout(exitShrine, 600); }], ['获得天风羽（精力上限 +20）', () => { P.maxSt += 20; P.st = P.maxSt; toast('精力上限提升！'); fn.saveGame(); setTimeout(exitShrine, 600); }]];
    if (Q.seals % 4 === 0) say([{ n: '回响', t: `「${s.name}」已完成。四枚回响之印在手甲上共鸣……`, c: ch }]);
    else { say([{ n: '回响', t: `「${s.name}」已完成。获得回响之印（${Q.seals % 4} / 4）。` }], () => { fn.saveGame(); setTimeout(exitShrine, 400); }); }
  } else if (first) {
    say([{ n: '回响', t: `「${s.name}」已完成。远方的灯标亮起了。`, c: [['获得一颗新的心（生命上限 +1）', () => { P.maxHp += 4; P.hp = P.maxHp; toast('生命上限提升！'); after(); }], ['获得天风羽（精力上限 +20）', () => { P.maxSt += 20; P.st = P.maxSt; toast('精力上限提升！'); after(); }]] }]);
  } else exitShrine();
  function after() {
    const n = mainDone();
    if (n === 4 && Q.main < 2) { Q.main = 2; activateAxle(); setTimeout(() => say([{ n: '萤', t: '四处灯标全部亮起了！快看天轴遗址——天风之柱升起来了！' }]), 1400); }
    else toast(`已完成试炼 ${n} / 4`);
    fn.saveGame(); setTimeout(exitShrine, 600);
  }
}
function activateAxle() { AXLE_DRAFT.active = true; AXLE_DRAFT.mesh.visible = true; markers.find((m) => m.type === 'axle').label = '天风之柱'; }

export { savedOutside, exitShrine, activateAxle, enterShrine, completeShrine };
