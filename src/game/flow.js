// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { $, S, fn } from '../core/util.js';
import { goLandscape } from '../core/renderer.js';
import { P, Q, dlg, isTouch } from '../core/state.js';
import { closePanels, fadeTo, toast, uiOpen, unlockPointer } from '../core/hud.js';
import { audio } from '../core/audio.js';
import { campfires } from '../world/poi.js';
import { mainDone } from '../world/shrines.js';
import { cam } from '../player/camera.js';
import { boss } from '../combat/boss.js';
import { say } from './npc.js';
import { openMenu } from '../ui/ui.js';
import { SAVE_KEY, hasSave, loadGame } from './save.js';

// ---------- flow: title, story, death ----------
Object.assign(fn, { story, onAnyKey, die }); // called from earlier modules
let storyCb = null, storyQ = []; S.gameOn = false;
function story(lines, cb) { storyQ = lines.slice(); storyCb = cb; $('#story').classList.remove('hide'); unlockPointer(); storyNext(); }
function storyNext() { const l = storyQ.shift(); if (l === undefined) { $('#story').classList.add('hide'); const c = storyCb; storyCb = null; c && c(); return; } const p = $('#story p'); p.style.animation = 'none'; p.offsetHeight; p.style.animation = ''; p.innerText = l; }
$('#story').addEventListener('click', storyNext);
function onAnyKey(e) {
  if (!$('#story').classList.contains('hide')) { storyNext(); return; }
  if (!S.gameOn) return;
  if (e.code === 'Escape') { if (!$('#menu').classList.contains('hide') || !$('#cook').classList.contains('hide')) closePanels(); return; }
  if (dlg.open) return;
  if (e.code === 'Tab' || e.code === 'KeyI') { if ($('#menu').classList.contains('hide')) openMenu('inv'); else closePanels(); }
  if (e.code === 'KeyM') { if ($('#menu').classList.contains('hide')) openMenu('map'); else closePanels(); }
  if (e.code === 'KeyH' && !uiOpen()) owlHint();
}
function owlHint() {
  const n = mainDone();
  const tips = Q.main === 0 ? ['先去钟楼下找墨衡爷爷吧，就在村子正中间。'] : Q.main === 1 ? [
    !P.abil[0] ? '最近的试炼在村子南边，指南针上的 ★ 就是方向。' : !P.abil[1] ? '西边的苔语林深处有「构筑之试」。树林里还长着很多林菌。' : !P.abil[2] ? '「风铃之试」在北边的霜脊山上。山很陡，带上金叶草料理再出发！' : '最后一处是东南赤砂原的「战之试」。多准备些能回血的料理。',
    '想上浮岛？林间风塔和东原风塔能把你吹上高空，然后展开叶翼滑过去。',
    `精力不够爬到山顶的话，可以先爬一段，找个凸起处歇一会儿。现在已完成 ${n}/4 处试炼。`,
  ] : Q.main === 2 ? ['天风之柱在天轴遗址正中，走进去就会被托上天空。然后朝天轴之冠滑翔！'] : ['我们做到了！去浮岛上找找还没开的宝箱吧。'];
  say([{ n: '萤', t: tips[(Math.random() * tips.length) | 0] }]);
}
function die() {
  P.state = 'dead'; audio.sfx('hurt'); unlockPointer();
  setTimeout(() => $('#dead').classList.remove('hide'), 900);
}
$('#brevive').onclick = () => {
  $('#dead').classList.add('hide');
  fadeTo(() => {
    P.hp = P.maxHp; P.st = P.maxSt; P.ex = false; P.state = 'ground'; P.vel.set(0, 0, 0);
    if (S.inShrine) P.pos.copy(S.inShrine.start);
    else { const cf = campfires[Q.lastFire ?? 0] || campfires[0]; P.pos.set(cf.x + 2, cf.y, cf.z + 2); if (boss.active) { boss.active = false; boss.g.visible = false; $('#bossbar').classList.add('hide'); audio.mood = null; } }
  });
};
function startGame(fresh) {
  audio.init();
  if (isTouch && innerWidth < innerHeight) goLandscape();
  $('#title').classList.add('hide');
  const go = () => { S.gameOn = true; $('#hud').classList.remove('hide'); cam.yaw = P.yaw; cam.cur.copy(P.pos).add(new THREE.Vector3(0, 4, 8)); toast(isTouch ? '左侧拖动移动（拖出圈外冲刺）· 右侧滑动看四周 · 双击右侧翻滚' : '点击画面锁定鼠标 · WASD 移动'); if (Q.main === 0) setTimeout(() => say([{ n: '萤', t: '咕——你醒啦！我是萤。墨衡爷爷在钟楼下等你，我们去找他吧。' }]), 900); };
  if (fresh) { try { localStorage.removeItem(SAVE_KEY); } catch (_) {} story([
    '很久以前，先民以「天轴」贯通天地。\n浮岛因之悬于云端，风与光在苍垣大地上流转。',
    '直到那一夜——天轴崩裂，碎片坠向四方。\n裂隙中涌出灰紫色的「雾蚀」，草木枯萎，野兽化作游荡的雾傀。',
    '你是晨钟村的守钟学徒「岚」。\n在钟声停止的第七天，你从昏迷中醒来。\n左臂上缠着一只陌生的手甲，正微微发着光。',
  ], go); }
  else { loadGame(); go(); }
}
$('#bnew').onclick = () => startGame(true);
$('#bcont').onclick = () => startGame(false);
$('#bkeys').onclick = () => { const t = $('#title .menu'); if ($('#tkeys')) { $('#tkeys').remove(); return; } const d = document.createElement('div'); d.id = 'tkeys'; d.style.cssText = 'margin-top:18px;max-width:640px;background:rgba(0,0,0,.5);padding:16px;border-radius:12px;text-align:left'; d.innerHTML = $('#keyhelp').innerHTML; t.after(d); };
if (hasSave()) $('#bcont').classList.remove('hide');

export { startGame, owlHint };
