// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { $, S, angDiff, clamp, fn, lerp } from '../core/util.js';
import { VH, VW, camera, toggleLandscape } from '../core/renderer.js';
import { P, Q, T, dlg, isTouch, perf } from '../core/state.js';
import { closePanels, dmgEls, toast, unlockPointer } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { HT, NP, SEA, WH, terrain } from '../world/terrain.js';
import { interactables, markers } from '../world/poi.js';
import { CROWN, chests, islands } from '../world/islands.js';
import { MAIN_SHRINES, SHRINES, mainDone } from '../world/shrines.js';
import { FORTS, NEW_SHRINES, ROOTS, SEEDS } from '../sim/atlas.js';
import { ITEMS, pickups, setPickupVisible } from '../world/pickups.js';
import { WEAPONS } from '../player/player.js';
import { ARROW_FUSE, FUSE, fuse, maxDur, unbreakable, weaponDmg } from '../sim/gear.js';
import { act } from '../player/input.js';
import { cam } from '../player/camera.js';
import { ABIL, selAbil } from '../combat/abilities.js';
import { addItem, eatFood, eatRaw } from '../game/items.js';
import { exitShrine, savedOutside } from '../game/shrine-flow.js';
import { PIN_MAX } from '../game/save-format.js';
const MINIS = () => [...SHRINES.filter((s) => s.mini), ...NEW_SHRINES];

// ---------- UI ----------
Object.assign(fn, { openMenu, renderMenu }); // called from earlier modules
const heartSVG = (f) => `<svg viewBox="0 0 24 24"><defs><clipPath id="hc${f}"><rect x="0" y="${24 - 24 * f}" width="24" height="24"/></clipPath></defs><path d="M12 2 L21 11 L12 22 L3 11Z" fill="rgba(0,0,0,.45)" stroke="#f2c66d" stroke-width="1.5"/><path d="M12 2 L21 11 L12 22 L3 11Z" fill="#ff6b5a" clip-path="url(#hc${f})"/><path d="M12 5 L17 11 L12 9Z" fill="rgba(255,255,255,.5)" clip-path="url(#hc${f})"/></svg>`;
let lastHud = '';
function renderHUD() { renderHUD1(); renderHUD2(); }
function renderHUD1() {
  const key = P.hp + '/' + P.maxHp;
  if (key !== lastHud) { lastHud = key; let h = ''; for (let i = 0; i < P.maxHp / 4; i++) h += heartSVG(clamp((P.hp - i * 4) / 4, 0, 1)); $('#hearts').innerHTML = h; }
  $('#energy i').style.width = P.en + '%';
  renderStam();
}
function renderStam() {
  const sp = P.pos.clone().setY(P.pos.y + 2.3).project(camera); const st = $('#stam');
  st.style.left = ((sp.x + 1) / 2 * VW()) + 'px'; st.style.top = ((1 - sp.y) / 2 * VH()) + 'px';
  st.style.opacity = P.st < P.maxSt - 0.5 ? 1 : 0; st.style.width = (64 * P.maxSt / 100) + 'px'; st.style.marginLeft = (-32 * P.maxSt / 100) + 'px';
  st.firstChild.style.width = (P.st / P.maxSt * 100) + '%'; st.classList.toggle('ex', P.ex);
}
function renderHUD2() {
  $('#cross').classList.toggle('hide', !(P.aim || S.abilAiming));
  const wp = WEAPONS[P.weapon], g = P.gear[P.weapon], af = P.arrowFuse;
  const wh = `${P.weapon}|${g?.dur}|${g?.fuse}|${P.atkBuff > 0}|${P.arrows}|${P.inv.cryst}|${af}|${af ? P.inv[af] : 0}`;
  if ($('#weapon')._h !== wh) { $('#weapon')._h = wh;
    const low = !unbreakable(P.weapon) && g && g.dur <= maxDur(P.weapon, g) * 0.2;
    $('#weapon').innerHTML = `<div class="wname"><b>${wp.name}${g?.fuse ? ` + ${FUSE[g.fuse].name}` : ''}</b></div><div class="wrow"><span>攻击 ${weaponDmg(P.weapon, g)}</span>${unbreakable(P.weapon) ? '<span>耐久 ∞</span>' : `<span class="${low ? 'low' : ''}">耐久 ${g?.dur ?? 0}/${maxDur(P.weapon, g)}</span>`}${P.atkBuff > 0 ? '<span class="buff">▲ 火椒之力</span>' : ''}</div><div class="wrow"><span>箭 × ${P.arrows}${af ? `（${FUSE[af].name}箭 ×${P.inv[af] || 0}）` : ''}</span><span>雾晶 × ${P.inv.cryst}</span></div>`; }
  // abilities
  const icons = ['<svg viewBox="0 0 24 24" fill="none" stroke="#9ff0ff" stroke-width="2"><path d="M4 20 L18 6"/><circle cx="19" cy="5" r="2.5"/><path d="M4 20 l3-1 -2-2z" fill="#9ff0ff"/></svg>', '<svg viewBox="0 0 24 24" fill="none" stroke="#9ff0ff" stroke-width="2"><path d="M3 15 L12 19 L21 15 L12 11Z"/><path d="M3 15 v-4 L12 7 L21 11 v4"/></svg>', '<svg viewBox="0 0 24 24" fill="none" stroke="#baffd8" stroke-width="2"><path d="M6 20 C4 14 10 12 8 6"/><path d="M12 21 C10 15 16 12 14 4"/><path d="M18 20 C16 14 20 12 19 8"/></svg>', '<svg viewBox="0 0 24 24" fill="none" stroke="#baffd8" stroke-width="2"><rect x="3" y="13" width="10" height="5" rx="1"/><rect x="11" y="6" width="10" height="5" rx="1"/><circle cx="12" cy="12" r="1.6" fill="#baffd8"/></svg>'];
  const ak = P.abil.map((a) => +a).join('') + P.sel;
  if ($('#ability').dataset.k !== ak) { $('#ability').dataset.k = ak; $('#ability').innerHTML = ABIL.map((a, i) => `<div class="ab ${P.sel === i ? 'on' : ''} ${P.abil[i] ? '' : 'lock'}" data-i="${i}"><kbd>${i + 1}</kbd>${icons[i]}<small>${a.name}</small></div>`).join(''); $('#ability').querySelectorAll('.ab').forEach((d) => d.addEventListener('pointerdown', (e) => { e.stopPropagation(); selAbil(+d.dataset.i); })); }
  // compass
  const items = [['北', 0], ['东', Math.PI / 2], ['南', Math.PI], ['西', -Math.PI / 2]].map(([t, a]) => ({ t, a, c: 'dir' }));
  const qt = questTarget();
  for (const m of markers) { if (m.type === 'fire' || m.type === 'town' || m.type === 'npc' || m.type === 'boss') continue; const d = Math.hypot(m.x - P.pos.x, m.z - P.pos.z); if (d > 260 || d < 4) continue; items.push({ t: m.type === 'shrine' ? (Q.shrines[m.s.id] ? '◆' : '◇') : '▲', a: Math.atan2(m.x - P.pos.x, -(m.z - P.pos.z)), c: 'mk' }); }
  if (qt) items.push({ t: '★', a: Math.atan2(qt.x - P.pos.x, -(qt.z - P.pos.z)), c: 'mk q' });
  if (!S.inShrine) for (const m of Q.pins) { const d = Math.hypot(m.x - P.pos.x, m.z - P.pos.z); if (d > 600 || d < 3) continue; items.push({ t: '●', a: Math.atan2(m.x - P.pos.x, -(m.z - P.pos.z)), c: 'mk', col: PIN_COL[m.c] }); }
  const heading = Math.atan2(-Math.sin(cam.yaw), Math.cos(cam.yaw)) ; // facing angle measured from north (−z) clockwise
  const hd = heading;
  const cEl = $('#compass'), W = cEl.clientWidth;
  const cHtml = items.map((it) => { const d = angDiff(hd, it.a); if (Math.abs(d) > 1.4) return ''; return `<span class="${it.c}" style="left:${Math.round(W / 2 + d / 1.4 * W / 2)}px${it.col ? ';color:' + it.col : ''}">${it.t}</span>`; }).join('');
  if (cEl._h !== cHtml) { cEl._h = cHtml; cEl.innerHTML = cHtml; }
  // quest
  const qh = questText(); if ($('#quest')._h !== qh) { $('#quest')._h = qh; $('#quest').innerHTML = qh; }
}
function questTarget() {
  if (Q.main === 0) return { x: -56, z: 147 };
  if (Q.main === 1) { let best = null, bd = 1e9; for (const s of MAIN_SHRINES) if (!Q.shrines[s.id]) { const d = Math.hypot(s.x - P.pos.x, s.z - P.pos.z); if (d < bd) { bd = d; best = s; } } return best; }
  if (Q.main === 2) return P.pos.y > 200 ? { x: CROWN.x, z: CROWN.z } : { x: 0, z: 18 };
  return fn.sideTarget?.() || null; // after the main quest: the next step of a stage-3 quest (game/quests.js)
}
function questText() {
  if (S.inShrine?.dark) return `<b>地脉暗层</b>唤醒萤根，驱散黑暗（${Q.roots.filter(Boolean).length}/${S.inShrine.roots}）<br><span style="opacity:.7">（在亮着的萤根旁可以回到地面）</span>` + (fn.sideText?.() || '');
  if (S.inShrine) return `<b>回响试炼 · ${S.inShrine.name}</b>找到并触碰回响之核<br><span style="opacity:.7">（暂停菜单中可离开试炼）</span>`;
  const n = mainDone();
  const m = ['<b>醒来</b>和钟楼下的墨衡谈谈', `<b>回响试炼</b>点亮四处灯标（${n}/4）`, '<b>登临天轴</b>乘天风之柱登上天轴之冠，击败蚀心', '<b>天轴回响</b>自由探索苍垣'][Q.main];
  return m + (Q.shroom === 1 ? `<br><br><b>汐的菌菇汤</b>采集林菌（${Math.min(P.inv.mush, 5)}/5）` : '') + (fn.sideText?.() || '');
}
function updateDmg(dt) { for (let i = dmgEls.length - 1; i >= 0; i--) { const e = dmgEls[i]; e.t -= dt; e.p.y += dt * 1.5; const s = e.p.clone().project(camera); e.d.style.left = ((s.x + 1) / 2 * VW()) + 'px'; e.d.style.top = ((1 - s.y) / 2 * VH()) + 'px'; e.d.style.opacity = e.t * 2; if (e.t <= 0 || s.z > 1) { e.d.remove(); dmgEls.splice(i, 1); } } }
let regionName = '';
const REGIONS = [[-60, 140, 60, '晨钟村', '钟声停歇的村落'], [0, 0, 40, '天轴遗址', '天与地曾经相连之处'], [170, 115, 95, '镜湖', '倒映天空的湖'], [260, 280, 170, '赤砂原', '风与沙的旷野'], [-280, 0, 160, '苔语林', '古木低语的森林'], [0, -320, 190, '霜脊山', '终年积雪的山脊']];
function updateRegion() {
  if (S.inShrine) return;
  let name = null, sub = '';
  if (P.pos.y > 120) { name = P.pos.y > 230 ? '天轴之冠' : '云上浮岛'; sub = '风之上的遗迹'; }
  else for (const [x, z, r, n, s] of REGIONS) if (Math.hypot(P.pos.x - x, P.pos.z - z) < r) { name = n; sub = s; break; }
  if (!name) name = '苍垣原野', sub = '辽阔的大地';
  S.region = name;
  if (name !== regionName) { regionName = name; const R = $('#region'); R.querySelector('b').textContent = name; R.querySelector('small').textContent = sub; R.classList.add('show'); clearTimeout(R._t); R._t = setTimeout(() => R.classList.remove('show'), 3200); if (!Q.visited[name]) { Q.visited[name] = 1; if (S.gameOn) audio.sfx('discover'); } }
}
let promptTarget = null;
function updateInteract() {
  promptTarget = null; let bd = 1e9;
  for (const it of interactables) { if (it.cond && !it.cond()) continue; const d = it.pos.distanceTo(P.pos); if (d < it.r && d < bd) { bd = d; promptTarget = it; } }
  // pickups
  let pk = null;
  if (!S.inShrine) for (const p of pickups) { if (p.taken) continue; const d = Math.abs(p.x - P.pos.x) + Math.abs(p.z - P.pos.z); if (d < 2.2 && Math.abs(p.y - P.pos.y) < 2 && d < bd) { bd = d; pk = p; } }
  const pr = $('#prompt');
  if ((promptTarget || pk) && P.state !== 'dead') { pr.classList.remove('hide'); pr.innerHTML = `<kbd>${isTouch ? '交' : 'E'}</kbd>` + (pk ? '采集 ' + ITEMS[pk.type].name : promptTarget.label); } else pr.classList.add('hide');
  if (S.touchBtns) {
    S.touchBtns.use.classList.toggle('hide', !(promptTarget || pk));
    S.touchBtns.abil.classList.toggle('hide', !P.abil.some(Boolean));
    S.touchBtns.aim.classList.toggle('idle', P.arrows <= 0 && !T.aim);
    const busy = P.state === 'climb' || P.state === 'glide' || P.state === 'swim';
    S.touchBtns.attack.classList.toggle('idle', busy && !T.aim);
    S.touchBtns.jump.textContent = P.state === 'climb' ? '蹬' : (P.state === 'air' || P.state === 'glide') ? '翔' : P.state === 'swim' ? '游' : '跳';
  }
  if (act.interact() && !dlg.open && (P.state === 'ground' || P.state === 'swim')) {
    if (pk) { P.crouchT = 0.45; P.lookAt = new THREE.Vector3(pk.x, pk.y, pk.z); pk.taken = true; pk.t = 300; setPickupVisible(pk, false); addItem(pk.type, 1); emit(new THREE.Vector3(pk.x, pk.y + 0.3, pk.z), 8, 0xffffff, 2, 0.5, 0.3, -1); }
    else if (promptTarget) promptTarget.act();
  }
}
function updatePickups(dt) { for (const p of pickups) if (p.taken) { p.t -= dt; if (p.t <= 0) { p.taken = false; setPickupVisible(p, true); } } }

// settings that outlive a save: music and effect volume, weather effects (stage 4)
const SETTINGS_KEY = 'tianzhou_echo_settings';
function saveSettings() { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ music: audio.music, fx: audio.fx, wxFx: S.wxFx !== false })); } catch (_) {} }
try { const o = JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); if (o) { if (typeof o.music === 'number') audio.setMusic(clamp(o.music, 0, 1)); if (typeof o.fx === 'number') audio.setFx(clamp(o.fx, 0, 1)); if (o.wxFx === false) S.wxFx = false; } } catch (_) {}

// menus
let menuTab = 'inv';
document.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closePanels));
function openMenu(tab) { menuTab = tab; $('#menu').classList.remove('hide'); unlockPointer(); renderMenu(); }
function renderMenu() {
  const tabs = [['inv', '背包'], ['map', '地图'], ['quest', '任务'], ['sys', '系统']];
  $('#mtabs').innerHTML = tabs.map(([k, t]) => `<button class="${k === menuTab ? 'on' : ''}" data-t="${k}">${t}</button>`).join('');
  $('#mtabs').querySelectorAll('button').forEach((b) => (b.onclick = () => { menuTab = b.dataset.t; renderMenu(); }));
  const B = $('#mbody');
  if (menuTab === 'inv') {
    const IC = { apple: '果', mush: '菌', gold: '草', pepper: '椒', lotus: '莲', cryst: '晶', horn: '角' };
    B.innerHTML = `<h2>料理</h2><div class="grid" id="fl">${P.foods.length ? P.foods.map((f, i) => `<button class="item" data-i="${i}" data-ic="膳"><b>${f.name}</b><small>${f.desc}</small></button>`).join('') : '<div class="empty">还没有料理。在篝火旁按 E 烹饪。</div>'}</div>
    <h2>食材与素材</h2><div class="grid" id="il">${Object.keys(P.inv).filter((k) => P.inv[k] > 0).map((k) => `<button class="item" data-k="${k}" data-ic="${IC[k] || '材'}"><b>${ITEMS[k].name} ×${P.inv[k]}</b><small>${ITEMS[k].desc}${ITEMS[k].food ? '（点击生吃）' : ''}</small></button>`).join('') || '<div class="empty">空空如也</div>'}</div>
    <h2>武器</h2><div class="grid" id="wl">${P.weapons.map((w) => { const g = P.gear[w]; return `<button class="item ${w === P.weapon ? 'sel' : ''}" data-w="${w}" data-ic="剑"><b>${WEAPONS[w].name}${g?.fuse ? ` + ${FUSE[g.fuse].name}` : ''}</b><small>攻击 ${weaponDmg(w, g)} · ${WEAPONS[w].spd < 1 ? '沉重' : WEAPONS[w].spd > 1 ? '轻快' : '均衡'} · ${unbreakable(w) ? '不会损坏' : `耐久 ${g?.dur ?? 0}/${maxDur(w, g)}`}${w === P.weapon ? ' · 已装备' : ''}<br>${WEAPONS[w].desc}</small></button>`; }).join('')}</div>
    <h2>熔铸：把素材装到 ${WEAPONS[P.weapon].name} 上</h2><div class="grid" id="fz">${P.gear[P.weapon]?.fuse ? `<button class="item" data-un="1" data-ic="拆"><b>拆下 ${FUSE[P.gear[P.weapon].fuse].name}</b><small>素材会损坏，换别的素材前要先拆下</small></button>` : Object.keys(FUSE).filter((k) => P.inv[k] > 0).map((k) => `<button class="item" data-f="${k}" data-ic="${IC[k] || '材'}"><b>${FUSE[k].name} ×${P.inv[k]}</b><small>攻击 +${FUSE[k].dmg}${FUSE[k].dur && !unbreakable(P.weapon) ? ` · 耐久 +${FUSE[k].dur}` : ''} · ${FUSE[k].tip}</small></button>`).join('') || '<div class="empty">没有能熔铸的素材。雾傀角、雾晶、赤焰椒、霜莲、金叶草都可以。</div>'}</div>
    <h2>箭头素材（瞄准时按 X 切换）</h2><div class="grid" id="af">${[null, ...ARROW_FUSE].map((k) => `<button class="item ${P.arrowFuse === k ? 'sel' : ''}" data-a="${k || ''}" data-ic="箭"><b>${k ? `${FUSE[k].name}箭 ×${P.inv[k] || 0}` : '普通箭'}</b><small>${k ? `每支箭用掉一个${FUSE[k].name}，${FUSE[k].tip}` : '不用素材'}</small></button>`).join('')}</div>
    <div style="margin-top:14px;opacity:.75;font-size:13px">生命 ${P.hp / 4} / ${P.maxHp / 4} 心 · 精力上限 ${P.maxSt}</div>`;
    B.querySelectorAll('#fl .item').forEach((b) => (b.onclick = () => { eatFood(+b.dataset.i); renderMenu(); }));
    B.querySelectorAll('#il .item').forEach((b) => (b.onclick = () => { eatRaw(b.dataset.k); renderMenu(); }));
    B.querySelectorAll('#wl .item').forEach((b) => (b.onclick = () => { P.weapon = b.dataset.w; audio.sfx('tick'); renderMenu(); }));
    B.querySelectorAll('#fz .item').forEach((b) => (b.onclick = () => {
      const w = P.weapon, g = P.gear[w];
      if (b.dataset.un) { g.fuse = null; g.dur = Math.min(g.dur, maxDur(w, g)); audio.sfx('tick'); }
      else { const k = b.dataset.f, out = fuse(w, g, k); if (!out || !(P.inv[k] > 0)) return; P.inv[k]--; P.gear[w] = out; audio.sfx('chest'); toast(`${FUSE[k].name}熔铸到了${WEAPONS[w].name}上`); }
      renderMenu();
    }));
    B.querySelectorAll('#af .item').forEach((b) => (b.onclick = () => { P.arrowFuse = b.dataset.a || null; audio.sfx('tick'); renderMenu(); }));
  } else if (menuTab === 'map') {
    B.innerHTML = `<div class="mapwrap"><div class="mapside"><div class="maptools">${PIN_COL.map((c, i) => `<button class="pc ${pinCol === i ? 'on' : ''}" data-pc="${i}" style="color:${c}" aria-label="标记颜色 ${i + 1}">●</button>`).join('')}<span>点地图放标记，点标记移除（${Q.pins.length}/${PIN_MAX}）</span><button class="btn" id="mzoom">${mapZoom > 1 ? '全图' : '放大'}</button>${Q.pins.length ? '<button class="btn" id="mclr">清除标记</button>' : ''}</div>
    <div class="wxline">${fn.wxInfo?.() || ''}</div><div class="legend">◇ 未完成的试炼　◆ 已完成<br>▲ 风塔 / 遗迹　⚑ 营寨　● 地裂<br>◎ 人物　✸ 首领　🔥 篝火　★ 当前目标<br><span style="color:${PIN_COL[pinCol]}">●</span> 你的标记</div></div><canvas id="mapc" width="720" height="720"></canvas></div>`;
    drawMap($('#mapc'));
    B.querySelectorAll('[data-pc]').forEach((b) => (b.onclick = () => { pinCol = +b.dataset.pc; audio.sfx('tick'); renderMenu(); }));
    $('#mzoom').onclick = () => { mapZoom = mapZoom > 1 ? 1 : 3; audio.sfx('tick'); renderMenu(); };
    if ($('#mclr')) $('#mclr').onclick = () => { Q.pins.length = 0; audio.sfx('tick'); renderMenu(); };
    $('#mapc').onclick = (e) => { const r = e.target.getBoundingClientRect(); mapTap((e.clientX - r.left) / r.width * 720, (e.clientY - r.top) / r.height * 720); };
  } else if (menuTab === 'quest') {
    const n = mainDone();
    B.innerHTML = `<div class="qlist">
    <div class="${Q.main > 0 ? 'done' : ''}"><b>醒来</b><br>和晨钟村钟楼下的墨衡谈谈。</div>
    <div class="${Q.main > 1 ? 'done' : ''}"><b>回响试炼（${n}/4）</b><br>${MAIN_SHRINES.map((s) => (Q.shrines[s.id] ? '◆ ' : '◇ ') + s.name).join('　')}</div>
    <div><b>回响小试（${MINIS().filter((s) => Q.shrines[s.id]).length}/${MINIS().length}）</b><br>${MINIS().map((s) => (Q.shrines[s.id] ? '◆ ' : '◇ ') + s.name).join('　')}<br>回响之印 ${Q.seals || 0} 枚（每 4 枚可换一次属性提升）</div>
    <div class="${Q.main > 2 ? 'done' : ''}"><b>登临天轴</b><br>四处灯标亮起后，乘天轴遗址的天风之柱登上天轴之冠，击败蚀心。</div>
    ${Q.shroom ? `<div class="${Q.shroom > 1 ? 'done' : ''}"><b>汐的菌菇汤</b><br>为镜湖边的汐采集 5 个林菌。</div>` : ''}
    <div><b>浮岛宝藏</b><br>乘风塔登上浮岛，寻找先民的宝箱（已开启 ${Q.opened.filter((id) => typeof id === 'number').length} / ${chests.length}）。</div>
    <div><b>云阙列岛</b><br>西南海岸的云阙风塔能把你送上更高的岛链，岛间有星籽之环。</div>
    <div><b>星籽</b><br>藏在石堆顶上、苔石里、云间和暗处（${Object.keys(Q.seedGot).length} / ${SEEDS.length}）。每 5 颗提升精力，每 10 颗增加一颗心。</div>
    <div><b>营寨</b><br>攻下营寨就能打开营中的宝箱（${FORTS.filter((f) => Q.camps[f.id]).length} / ${FORTS.length}）。</div>
    <div><b>地脉暗层</b><br>从地裂跃入地下，唤醒萤根驱散黑暗（${Q.roots.filter(Boolean).length} / ${ROOTS.length}）。</div>${fn.sideLog?.() || ''}</div>`;
    fn.sideBind?.(B);
  } else {
    B.innerHTML = `<div class="sgrid">
      <div class="scard"><h3>暂停</h3><div class="act"><button class="btn" id="mres">继续游戏</button><button class="btn" id="msave">保存游戏</button>${S.inShrine ? `<button class="btn" id="mexit">${S.inShrine.dark ? '回到地面' : '离开试炼'}</button>` : ''}<button class="btn" id="mstuck">回到上一个安全点</button>${isTouch ? '<button class="btn" id="mrot">切换横屏</button>' : ''}<button class="btn danger wide" id="mquit">保存并回到标题</button></div></div>
      <div class="scard"><h3>控制与声音</h3>
        <div class="srow"><label>视角灵敏度</label><input type="range" id="sens" min="0.0008" max="0.006" step="0.0002" value="${cam.sens}"></div>
        <div class="srow"><label>音量</label><input type="range" id="vol" min="0" max="1" step="0.05" value="${audio.vol}"></div>
        <div class="srow"><label>音乐</label><input type="range" id="mvol" min="0" max="1" step="0.05" value="${audio.music}"></div>
        <div class="srow"><label>音效</label><input type="range" id="fvol" min="0" max="1" step="0.05" value="${audio.fx}"></div>
      </div>
      <div class="scard"><h3>显示</h3>
        <div class="srow"><label>天气效果</label><div class="seg"><button class="btn ${S.wxFx !== false ? 'sel' : ''}" data-wf="1">显示雨雪</button><button class="btn ${S.wxFx === false ? 'sel' : ''}" data-wf="0">只留声音</button></div></div>
        <div class="srow"><label>画质</label><div class="seg"><button class="btn ${S.quality === 'low' ? 'sel' : ''}" data-q="low">流畅</button><button class="btn ${S.quality === 'high' ? 'sel' : ''}" data-q="high">精美</button></div></div>
      </div>
      <div class="scard" style="grid-column:1/-1"><h3>操作</h3><details class="keys-wrap"><summary>查看键位与${isTouch ? '触屏' : '手柄'}说明</summary>${$('#keyhelp').innerHTML}${isTouch ? '<p class="touchnote">触屏：左侧拖动移动，摇杆拖出圈外即冲刺；右侧滑动转视角，双击右侧翻滚；右下大键攻击，周围小键为跳跃、能力、弓，靠近可交互物体时出现「交」键；左上图标可切换能力；右上 ☰ 展开背包、地图等。</p>' : ''}</details></div>
    </div>`;
    $('#mres').onclick = closePanels; $('#msave').onclick = () => { fn.saveGame(); toast('已保存'); };
    if ($('#mexit')) $('#mexit').onclick = () => { closePanels(); exitShrine(); };
    if ($('#mrot')) $('#mrot').onclick = () => { toggleLandscape(); closePanels(); };
    $('#mquit').onclick = () => { fn.saveGame(); try { if (document.fullscreenElement) document.exitFullscreen(); } catch (_) {} location.reload(); }; // title screen offers 继续游戏
    $('#mstuck').onclick = () => { closePanels(); if (S.inShrine) P.pos.copy(S.inShrine.start); else P.pos.copy(P.lastSafe); P.state = 'ground'; P.vel.set(0, 0, 0); };
    $('#sens').oninput = (e) => (cam.sens = +e.target.value); $('#vol').oninput = (e) => audio.setVol(+e.target.value);
    $('#mvol').oninput = (e) => { audio.setMusic(+e.target.value); saveSettings(); }; $('#fvol').oninput = (e) => { audio.setFx(+e.target.value); saveSettings(); };
    B.querySelectorAll('[data-wf]').forEach((b) => (b.onclick = () => { S.wxFx = b.dataset.wf === '1'; saveSettings(); renderMenu(); }));
    B.querySelectorAll('[data-q]').forEach((b) => (b.onclick = () => { perf.userSet = true; S.renderScale = 1; fn.setQuality(b.dataset.q); renderMenu(); }));
  }
}
// map view and pins (stage 4): zoom 1 shows the whole land, zoom 3 a part centred on the hero
const PIN_COL = ['#ff5a4a', '#ffb347', '#7ee07e', '#5ab4ff', '#c98bff'];
let pinCol = 0, mapZoom = 1;
function mapView() {
  if (mapZoom <= 1) return { cx: 0, cz: 0, z: 1 };
  const pp = S.inShrine ? savedOutside : P.pos, h = WH / mapZoom; // keep the view inside the land
  return { cx: clamp(pp.x, -WH + h, WH - h), cz: clamp(pp.z, -WH + h, WH - h), z: mapZoom };
}
// a tap at canvas pixel (cx, cy): remove the pin under it, or put a new one there
function mapTap(cx, cy) {
  const v = mapView(), wx = ((cx / 720 - 0.5) / v.z) * WH * 2 + v.cx, wz = ((cy / 720 - 0.5) / v.z) * WH * 2 + v.cz;
  const near = 14 / 720 * WH * 2 / v.z, i = Q.pins.findIndex((m) => Math.hypot(m.x - wx, m.z - wz) < near);
  if (i >= 0) Q.pins.splice(i, 1);
  else if (Q.pins.length >= PIN_MAX) { toast(`最多放 ${PIN_MAX} 个标记`); return; }
  else Q.pins.push({ x: Math.round(wx), z: Math.round(wz), c: pinCol });
  audio.sfx('pin'); renderMenu();
}
let mapImg = null;
function drawMap(cv) {
  const x = cv.getContext('2d'), SZ = cv.width;
  if (!mapImg) {
    mapImg = document.createElement('canvas'); mapImg.width = mapImg.height = NP; const c = mapImg.getContext('2d'); const id = c.createImageData(NP, NP); const col = terrain.geometry.attributes.color.array;
    const lin = (v) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
    for (let k = 0; k < NP * NP; k++) { const h = HT[k]; const sh = k % NP > 0 ? clamp(1 + (HT[k] - HT[k - 1]) * 0.08, 0.7, 1.3) : 1; let r = lin(col[k * 3]) * sh, g = lin(col[k * 3 + 1]) * sh, b = lin(col[k * 3 + 2]) * sh; if (h < SEA) { const d = clamp(-h / 20, 0, 1); r = lerp(110, 30, d); g = lerp(190, 100, d); b = lerp(200, 140, d); } id.data.set([r, g, b, 255], k * 4); }
    c.putImageData(id, 0, 0);
  }
  const v = mapView(), tp = (wx, wz) => [((wx - v.cx) / (WH * 2) * v.z + 0.5) * SZ, ((wz - v.cz) / (WH * 2) * v.z + 0.5) * SZ];
  { const sw = NP / v.z, sx = ((v.cx + WH) / (WH * 2)) * NP - sw / 2, sy = ((v.cz + WH) / (WH * 2)) * NP - sw / 2;
    x.imageSmoothingEnabled = true; x.fillStyle = '#1e5a78'; x.fillRect(0, 0, SZ, SZ); x.drawImage(mapImg, sx, sy, sw, sw, 0, 0, SZ, SZ); }
  x.font = '600 16px "Noto Sans SC",sans-serif'; x.textAlign = 'center';
  for (const m of markers) {
    const [px, py] = tp(m.x, m.z);
    const sym = m.type === 'shrine' ? (Q.shrines[m.s.id] ? '◆' : '◇') : m.type === 'fire' ? '🔥' : m.type === 'town' ? '⌂' : m.type === 'camp' ? (Q.camps[m.id] ? '⚐' : '⚑') : m.type === 'chasm' ? '●' : m.type === 'npc' ? '◎' : m.type === 'boss' ? (Q.bossDown?.[m.id] ? '✧' : '✸') : '▲';
    x.fillStyle = m.type === 'shrine' ? (Q.shrines[m.s.id] ? '#ffd36b' : '#7fe0ff') : '#fff'; x.strokeStyle = 'rgba(0,0,0,.7)'; x.lineWidth = 3;
    x.strokeText(sym, px, py + 6); x.fillText(sym, px, py + 6);
    if (m.type !== 'fire') { x.font = '13px "Noto Sans SC",sans-serif'; x.strokeText(m.label, px, py + 24); x.fillText(m.label, px, py + 24); x.font = '600 16px "Noto Sans SC",sans-serif'; }
  }
  for (const i of islands) { const [px, py] = tp(i.x, i.z); x.strokeStyle = 'rgba(255,255,255,.6)'; x.setLineDash([4, 4]); x.beginPath(); x.arc(px, py, i.r / (WH * 2) * SZ, 0, 7); x.stroke(); x.setLineDash([]); }
  for (const m of Q.pins) { const [px, py] = tp(m.x, m.z); x.beginPath(); x.arc(px, py, 9, 0, 7); x.fillStyle = PIN_COL[m.c]; x.fill(); x.lineWidth = 3; x.strokeStyle = '#fff'; x.stroke(); x.beginPath(); x.arc(px, py, 3, 0, 7); x.fillStyle = '#fff'; x.fill(); }
  const qt = questTarget(); if (qt) { const [px, py] = tp(qt.x, qt.z); x.fillStyle = '#ffd36b'; x.font = '700 22px sans-serif'; x.strokeText('★', px, py - 10); x.fillText('★', px, py - 10); }
  const pp = S.inShrine ? savedOutside : P.pos; const [px, py] = tp(pp.x, pp.z);
  x.save(); x.translate(px, py); x.rotate(-P.yaw); x.fillStyle = '#ff5a4a'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -11); x.lineTo(7, 8); x.lineTo(0, 4); x.lineTo(-7, 8); x.closePath(); x.fill(); x.stroke(); x.restore();
}

export { openMenu, promptTarget, renderHUD, renderStam, updateDmg, updateRegion, updateInteract, updatePickups };
