// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { $, fn } from '../core/util.js';
import { P, Q, dayNight } from '../core/state.js';
import { closePanels, fadeTo, toast, unlockPointer } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { campfires } from '../world/poi.js';
import { ITEMS } from '../world/pickups.js';
import { respawnEnemies } from '../combat/enemies.js';

// ---------- items / cooking ----------
Object.assign(fn, { addItem, openCook, openChest }); // called from earlier modules
function addItem(k, n) { P.inv[k] = (P.inv[k] || 0) + n; toast(`获得 ${ITEMS[k].name} ×${n}`); audio.sfx('pickup'); }
const FOODS = { goldsoup: { name: '金叶养神汤', heal: 4, stam: 100 } };
function cookResult(sel) {
  if (!sel.length) return null;
  const cnt = {}; sel.forEach((k) => (cnt[k] = (cnt[k] || 0) + 1));
  const foodIng = sel.filter((k) => ITEMS[k].food);
  if (!foodIng.length) return { name: '可疑的黑块', heal: 1, desc: '……还是别多想它是什么做的了。' };
  let heal = foodIng.reduce((s, k) => s + ITEMS[k].heal * 2, 0), stam = foodIng.reduce((s, k) => s + (ITEMS[k].stam || 0), 0), atk = foodIng.some((k) => k === 'pepper');
  const kinds = Object.keys(cnt).filter((k) => ITEMS[k].food);
  let name;
  if (kinds.length >= 3) name = '山野什锦饭';
  else if (cnt.pepper) name = kinds.length > 1 ? '火椒烩菜' : '烈焰炒椒';
  else if (cnt.gold) name = '金叶养神汤';
  else if (cnt.lotus) name = '霜莲甜羹';
  else if (cnt.mush && cnt.apple) name = '果香菌菇煲';
  else if (cnt.mush) name = '香煎林菌';
  else name = '烤红果';
  if (sel.some((k) => !ITEMS[k].food)) heal = Math.max(1, heal - 2);
  const r = { name, heal: Math.min(heal, 40), stam: Math.min(stam * 1.5, 100), atk: atk ? 60 * cnt.pepper : 0 };
  r.desc = foodDesc(r); return r;
}
function foodDesc(f) { const a = []; if (f.heal) a.push(`恢复 ${f.heal / 4} 颗心`); if (f.stam) a.push(`恢复 ${Math.round(f.stam)} 精力`); if (f.atk) a.push(`攻击提升 ${f.atk} 秒`); return a.join('，'); }
function eatFood(i) {
  const f = P.foods[i]; if (!f) return; P.foods.splice(i, 1);
  P.hp = Math.min(P.maxHp, P.hp + f.heal); if (f.stam) { P.st = Math.min(P.maxSt, P.st + f.stam); P.ex = false; } if (f.atk) P.atkBuff = f.atk;
  audio.sfx('eat'); toast(`吃下了 ${f.name}`);
}
function eatRaw(k) { const it = ITEMS[k]; if (!it.food || !P.inv[k]) return; P.inv[k]--; P.hp = Math.min(P.maxHp, P.hp + it.heal); if (it.stam) P.st = Math.min(P.maxSt, P.st + it.stam * 0.5); if (it.atk) P.atkBuff = 20; audio.sfx('eat'); toast(`生吃了 ${it.name}`); }
let cookSel = [], curFire = null;
function openCook(cf) { curFire = cf; cookSel = []; $('#cook').classList.remove('hide'); unlockPointer(); renderCook(); P.lastSafe.set(cf.x + 2, cf.y, cf.z + 2); Q.lastFire = campfires.indexOf(cf); }
function renderCook() {
  $('#cookpot').innerHTML = cookSel.length ? cookSel.map((k) => `<span>${ITEMS[k].name}</span>`).join('') : '<span style="opacity:.5">锅里还是空的</span>';
  const avail = Object.keys(P.inv).filter((k) => P.inv[k] - cookSel.filter((s) => s === k).length > 0);
  const IC = { apple: '果', mush: '菌', gold: '草', pepper: '椒', lotus: '莲', cryst: '晶', horn: '角' };
  $('#cookinv').innerHTML = avail.length ? avail.map((k) => `<button class="item" data-k="${k}" data-ic="${IC[k] || '材'}"><b>${ITEMS[k].name} ×${P.inv[k] - cookSel.filter((s) => s === k).length}</b><small>${ITEMS[k].desc}</small></button>`).join('') : '<div class="empty">没有食材了。去野外采集红果、林菌、金叶草吧。</div>';
  $('#cookinv').querySelectorAll('.item').forEach((b) => (b.onclick = () => { if (cookSel.length < 5) { cookSel.push(b.dataset.k); audio.sfx('tick'); renderCook(); } }));
}
$('#cookgo').onclick = () => { const r = cookResult(cookSel); if (!r) return; cookSel.forEach((k) => P.inv[k]--); cookSel = []; P.foods.push(r); audio.sfx('cook'); toast(`做好了「${r.name}」：${r.desc}`); emit(new THREE.Vector3(curFire.x, curFire.y + 1, curFire.z), 30, 0xffd36b, 3, 1, 0.4, -2); renderCook(); };
$('#cookclr').onclick = () => { cookSel = []; renderCook(); };
$('#rest').onclick = () => { closePanels(); fadeTo(() => { dayNight.t = 0.27; P.hp = P.maxHp; respawnEnemies(); toast('在篝火旁休息了一夜，体力完全恢复'); fn.saveGame(); }); };
function openChest(c) {
  P.crouchT = 0.6; P.yaw = Math.atan2(-(c.x - P.pos.x), -(c.z - P.pos.z));
  c.open = true; Q.opened.push(c.id); audio.sfx('chest'); emit(new THREE.Vector3(c.x, c.y + 1, c.z), 30, 0xffd36b, 4, 0.8, 0.4, -1);
  const L = c.loot;
  if (L.arrows) { P.arrows += L.arrows; toast(`获得 箭 ×${L.arrows}`); }
  if (L.cryst) addItem('cryst', L.cryst);
  if (L.weapon) fn.giveWeapon(L.weapon);
  if (L.food) { P.foods.push({ ...FOODS[L.food], desc: foodDesc(FOODS[L.food]) }); toast(`获得 ${FOODS[L.food].name}`); }
  if (L.seed) { P.maxSt += 20; P.st = P.maxSt; toast('获得 天风羽：精力上限提升！'); }
  fn.saveGame();
}

export { addItem, eatFood, eatRaw, openCook };
