// 天轴回响 — original open-world adventure. All content original.
import { ClipBlend, buildSkinned } from '../render/skinned.js';
import * as THREE from 'three';
import { mesh, toon } from '../render/models.js';
import { $, fn } from '../core/util.js';
import { addBlob, scene } from '../core/renderer.js';
import { P, Q, dlg } from '../core/state.js';
import { toast } from '../core/hud.js';
import { audio } from '../core/audio.js';
import { addCol, groundAt } from '../world/colliders.js';
import { ROOF2, WOOD, sbox } from '../world/structures.js';
import { interactables } from '../world/poi.js';
import { mainDone } from '../world/shrines.js';
import { pbt, tap } from '../player/input.js';

// ---------- NPCs & dialogue ----------
Object.assign(fn, { say }); // called from earlier modules
const npcs = [];
function makeNPC(name, x, z, look, talk) {
  const y = groundAt(x, z, 999).h; const h = buildSkinned({ scarf: !!look.accent, ...look }); const g = h.root; g.position.set(x, y, z); scene.add(g);
  if (look.cane) { const cn = mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.95, 8), toon(0x6b4a2e)); cn.position.set(0, -0.4, 0.04); h.bones.handR.add(cn); }
  const n = { name, g, h, pos: new THREE.Vector3(x, y, z), talk, blend: new ClipBlend(h), ph: Math.random() * 10 };
  addCol({ t: 'cyl', x, z, r: 0.38, y0: y, y1: y + 1.7, climb: false, noStand: true, noCam: true });
  addBlob(() => n.pos, 0.4);
  npcs.push(n);
  interactables.push({ pos: n.pos, r: 2.8, label: '与' + name + '交谈', act: () => { g.lookAt(P.pos.x, y, P.pos.z); g.rotateY(Math.PI); talk(); } });
  return n;
}
function say(lines, cb) { dlg.q = lines.slice(); dlg.cb = cb; dlg.open = true; $('#dialog').classList.remove('hide'); nextLine(); }
function nextLine() {
  const L = dlg.q.shift();
  if (!L) { dlg.open = false; $('#dialog').classList.add('hide'); const cb = dlg.cb; dlg.cb = null; cb && cb(); return; }
  $('#dialog .nm').textContent = L.n || ''; dlg.full = L.t; dlg.typing = 0; dlg.cur = L;
  const ch = $('#dialog .ch'); ch.innerHTML = '';
  if (L.c) L.c.forEach(([t, f], i) => { const b = document.createElement('button'); b.className = 'btn' + (i === 0 ? ' sel' : ''); b.textContent = t; b.onclick = (ev) => { ev.stopPropagation(); dlg.q = []; dlg.cb = null; $('#dialog').classList.add('hide'); dlg.open = false; f(); }; ch.appendChild(b); });
  $('#dialog .nx').style.display = L.c ? 'none' : '';
}
function dlgAdvance() {
  if (!dlg.open) return;
  if (dlg.typing < dlg.full.length) { dlg.typing = dlg.full.length; return; }
  if (dlg.cur && dlg.cur.c) return;
  nextLine();
}
$('#dialog').addEventListener('click', dlgAdvance);
function updateDialog(dt) {
  if (!dlg.open) return;
  dlg.typing = Math.min(dlg.full.length, dlg.typing + dt * 40);
  $('#dialog .tx').textContent = dlg.full.slice(0, Math.floor(dlg.typing));
  if (tap('KeyE') || tap('Space') || tap('Enter') || pbt(0) || pbt(3)) {
    if (dlg.cur && dlg.cur.c && dlg.typing >= dlg.full.length) { const b = $('#dialog .ch .btn.sel') || $('#dialog .ch .btn'); b && b.click(); }
    else dlgAdvance();
  }
  if (dlg.cur && dlg.cur.c && (tap('ArrowDown') || tap('ArrowUp') || tap('KeyW') || tap('KeyS') || pbt(12) || pbt(13))) {
    const bs = [...document.querySelectorAll('#dialog .ch .btn')]; let i = bs.findIndex((b) => b.classList.contains('sel')); bs[i]?.classList.remove('sel'); i = (i + ((tap('ArrowUp') || tap('KeyW') || pbt(12)) ? -1 : 1) + bs.length) % bs.length; bs[i].classList.add('sel');
  }
}

const MO = '墨衡', AP = '阿朴', XI = '汐';
makeNPC(MO, -56, 147, { coat: 0x5a4a7a, coat2: 0x463a60, hair: 0xd8d4cc, hairStyle: 'short', beard: true, hat: 'cap', hatCol: 0x3a2a4a, accent: 0xc9a24b, pants: 0x3a3440, cane: true, height: 1.6, eye: 0x4a3a2a }, () => {
  if (Q.main === 0) {
    say([
      { n: MO, t: '岚！你总算醒了。整整七天，钟声一次也没响过。' },
      { n: MO, t: '那一夜天轴崩裂，碎片坠向四方，雾蚀从裂隙里涌出来，把野兽都变成了雾傀。' },
      { n: MO, t: '你手上那只手甲……是先民的「织光手甲」。它是在你昏迷时自己缠上去的。看来它选中了你。' },
      { n: MO, t: '天轴的力量化作了四处「回响试炼」，分散在苍垣各地。每通过一处，手甲就会记起一种力量。' },
      { n: MO, t: '等四处试炼的灯标都亮起，广场中央的天风之柱就会重新升起，把你送上天轴之冠——蚀心就盘踞在那里。' },
      { n: MO, t: '先去村子南边的「光索之试」吧。路上饿了就用篝火做点吃的。还有，跟着那只发光的小猫头鹰走，它叫萤，会给你提示。' },
    ], () => { Q.main = 1; toast('新任务：完成四处回响试炼'); fn.saveGame(); });
  } else if (Q.main === 1) {
    const n = mainDone();
    say([{ n: MO, t: `已经亮了 ${n} 处灯标了。还剩 ${4 - n} 处。打开地图（M）可以看到试炼的位置。` }, { n: MO, t: '对了，攀爬会消耗精力，精力耗尽前记得找个落脚点。料理里的金叶草能帮你恢复精力。' }]);
  } else if (Q.main === 2) say([{ n: MO, t: '天风之柱已经升起了！从广场中央乘风而上，去天轴之冠吧。孩子，小心。' }]);
  else say([{ n: MO, t: '钟声又响了。……谢谢你，岚。' }]);
});
makeNPC(AP, -44, 134, { coat: 0xb5733b, coat2: 0x8a5228, hair: 0x2a2220, hairStyle: 'short', hat: 'wide', hatCol: 0x5a7a4a, accent: 0xe9d36b, pack: true, height: 1.82, eye: 0x3a2a1a }, () => {
  say([{ n: AP, t: '走过路过！旅途用品应有尽有——好吧，其实只有箭。', c: [
    ['买 10 支箭（3 雾晶）', () => { if (P.inv.cryst >= 3) { P.inv.cryst -= 3; P.arrows += 10; toast('获得 箭 ×10'); audio.sfx('coin'); } else say([{ n: AP, t: '雾晶不够哦。打倒雾傀就能拿到。' }]); }],
    ['卖出 雾傀角（每个换 1 雾晶）', () => { const n = P.inv.horn; if (n) { P.inv.horn = 0; P.inv.cryst += n; toast(`卖出 雾傀角 ×${n}`); audio.sfx('coin'); } else say([{ n: AP, t: '你身上没有雾傀角呢。' }]); }],
    ['随便看看', () => say([{ n: AP, t: '听说东边和林子里的风塔能把人送上浮岛，岛上有先民留下的宝箱。' }])],
  ] }]);
});
{ // lake hut
  const g = new THREE.Group(); scene.add(g); const y = groundAt(108, 72, 999).h - 0.3;
  sbox(g, 105, y, 70, 5, 3.4, 4.5, toon(0xc9b28a)); const r = mesh(new THREE.ConeGeometry(4.2, 2.2, 4), ROOF2); r.rotation.y = Math.PI / 4; r.position.set(105, y + 4.5, 70); g.add(r);
  for (let i = 0; i < 5; i++) sbox(g, 124 + i * 2, -1.2, 92 + i * 1.6, 2.2, 1.4, 1.4, WOOD);
}
makeNPC(XI, 114, 79, { coat: 0xf2efe6, coat2: 0xdcd6c6, dress: 0x3f8fb0, hair: 0x1f2a3a, hairStyle: 'long', accent: 0xff8a7a, height: 1.6, eye: 0x2a5a9a }, () => {
  if (Q.shroom === 0) say([{ n: XI, t: '你好呀，旅人。我在镜湖边等爷爷回来，想给他煮一锅菌菇汤……可是林子里到处都是雾傀。' }, { n: XI, t: '你能帮我采 5 个「林菌」吗？苔语林里很多。我会把爷爷的旧剑送给你！', c: [['好，交给我', () => { Q.shroom = 1; toast('新任务：为汐采集 5 个林菌'); }], ['下次吧', () => {}]] }]);
  else if (Q.shroom === 1) {
    if (P.inv.mush >= 5) say([{ n: XI, t: '哇，是新鲜的林菌！谢谢你！这把「青岚刃」是爷爷年轻时用的，比普通的剑锋利多了。' }], () => { P.inv.mush -= 5; Q.shroom = 2; if (!P.weapons.includes('gale')) P.weapons.push('gale'); P.weapon = 'gale'; toast('获得 青岚刃（已装备）'); audio.sfx('fanfare'); fn.saveGame(); });
    else say([{ n: XI, t: `还差 ${5 - P.inv.mush} 个林菌。苔语林在村子的西边。` }]);
  } else say([{ n: XI, t: '湖面又能映出天空了。你看，云在动呢。' }]);
});

export { say, npcs, updateDialog, dlgAdvance };
