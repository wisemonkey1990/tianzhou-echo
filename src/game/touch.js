// 天轴回响 — original open-world adventure. All content original.
import { $, S } from '../core/util.js';
import { VW, toUI, toggleLandscape } from '../core/renderer.js';
import { T, dlg, isTouch, canTouch, setTouchMode } from '../core/state.js';
import { canvas } from '../core/renderer.js';
import { audio } from '../core/audio.js';
import { act } from '../player/input.js';
import { wishDir } from '../player/locomotion.js';
import { dlgAdvance } from './npc.js';
import { openMenu } from '../ui/ui.js';
import { owlHint } from './flow.js';

// ---------- touch controls ----------
S.touchBtns = null;
if (canTouch) {
  const mouseHint = $('#hint').textContent;
  const css = document.createElement('style');
  css.textContent = `#tc{position:fixed;inset:0;z-index:3;touch-action:none}
  .tb{position:absolute;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;border-radius:50%;color:#f8f3e6;
    background:radial-gradient(circle at 34% 26%,rgba(92,132,142,.46),rgba(10,24,30,.62) 62%,rgba(4,10,14,.76));
    border:1.5px solid rgba(242,198,109,.55);box-shadow:0 4px 14px rgba(0,0,0,.35),inset 0 1px 2px rgba(255,255,255,.22),inset 0 -4px 10px rgba(0,0,0,.35);
    font:700 17px var(--serif);text-shadow:0 1px 2px rgba(0,0,0,.7);touch-action:none;-webkit-tap-highlight-color:transparent;
    transition:transform .08s,opacity .3s,box-shadow .15s,background .15s,border-color .15s}
  .tb svg{width:24px;height:24px;pointer-events:none;filter:drop-shadow(0 1px 2px rgba(0,0,0,.55))}
  .tb span{font-size:12px;line-height:1;letter-spacing:.05em;pointer-events:none}
  .tb.on{transform:scale(.91);background:radial-gradient(circle at 34% 26%,rgba(255,236,190,.9),rgba(242,198,109,.5) 58%,rgba(150,100,30,.55));
    border-color:#fff0cc;box-shadow:0 0 20px rgba(242,198,109,.75),inset 0 0 12px rgba(255,255,255,.35);opacity:1}
  .tb.s{width:48px;height:48px;font-size:14px}
  .tb.act{opacity:.9} .tb.idle{opacity:.42}
  .tb.xl{width:88px;height:88px;font-size:14px;border-width:2px;border-color:rgba(242,198,109,.78)}
  .tb.xl svg{width:36px;height:36px} .tb.xl span{font-size:14px}
  .tb.m{width:60px;height:60px;font-size:16px} .tb.m span{font-size:12px}
  .tb.xs{width:52px;height:52px;font-size:13px} .tb.xs svg{width:21px;height:21px} .tb.xs span{font-size:10px}
  .tb.top{width:42px;height:42px;border-color:rgba(242,198,109,.45);background:radial-gradient(circle at 34% 26%,rgba(80,115,124,.42),rgba(8,18,24,.66) 64%,rgba(4,10,14,.78))}
  .tb.top svg{width:19px;height:19px} .tb.top span{display:none}
  .tb.ctx{background:radial-gradient(circle at 34% 26%,rgba(255,236,190,.8),rgba(242,198,109,.4) 60%,rgba(120,80,25,.5));border-color:#ffe4a8;animation:ctxp 1.2s ease-in-out infinite}
  @keyframes ctxp{50%{box-shadow:0 0 20px rgba(242,198,109,.8),inset 0 0 10px rgba(255,255,255,.3)}}
  #tc .fan{transition:transform .2s cubic-bezier(.2,.9,.3,1.2),opacity .18s} #tc .fan.shut{opacity:0;pointer-events:none;transform:scale(.65)}
  #joy.run{border-color:rgba(255,225,160,.9);box-shadow:0 0 22px rgba(242,198,109,.55),inset 0 0 0 10px rgba(242,198,109,.12)} #joy.run i{background:radial-gradient(circle at 35% 30%,#fff3d0,#ffe4a8 40%,#e2b356 75%,#a97b2c)}
  #joy{position:absolute;width:136px;height:136px;border-radius:50%;border:2px solid rgba(242,198,109,.42);background:radial-gradient(circle,rgba(10,24,30,.14) 38%,rgba(10,24,30,.42));box-shadow:0 0 24px rgba(0,0,0,.25),inset 0 0 0 10px rgba(255,255,255,.04);display:none;pointer-events:none}
  #joy i{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#ffefc4,var(--gold) 60%,#b8893a);border:1px solid rgba(255,255,255,.55);box-shadow:0 4px 14px rgba(0,0,0,.45),inset 0 -3px 6px rgba(120,80,20,.45)}
  #joyrest{position:absolute;left:calc(34px + env(safe-area-inset-left));bottom:calc(40px + env(safe-area-inset-bottom));width:128px;height:128px;border-radius:50%;border:2px solid rgba(242,198,109,.28);background:radial-gradient(circle,rgba(10,24,30,.08) 34%,rgba(10,24,30,.34));box-shadow:inset 0 0 0 12px rgba(255,255,255,.03);display:grid;place-items:center;pointer-events:none;transition:opacity .2s}
  #joyrest svg{width:106px;height:106px;opacity:.5}
  #joyrest b{position:absolute;font:600 11px var(--sans);color:rgba(255,240,215,.6);letter-spacing:.15em;text-shadow:0 1px 2px rgba(0,0,0,.6)}
  #tc.drag #joyrest{opacity:0}
  body.touch #hud{z-index:4}
  body.touch #ability{top:calc(150px + env(safe-area-inset-top));left:calc(14px + env(safe-area-inset-left));right:auto;bottom:auto;transform:scale(.82);transform-origin:top left;gap:6px}
  body.touch #ability .ab{pointer-events:auto} body.touch #ability .ab kbd{display:none}
  body.touch #weapon{top:calc(58px + env(safe-area-inset-top));left:calc(14px + env(safe-area-inset-left));bottom:auto;font-size:11px;padding:6px 10px;max-width:196px;line-height:1.4}
  body.touch #weapon b{font-size:13px} body.touch #weapon .wrow span{font-size:10px;padding:1px 5px}
  body.touch #hearts{left:calc(14px + env(safe-area-inset-left));top:calc(10px + env(safe-area-inset-top))} body.touch #hearts svg{width:22px;height:22px}
  body.touch #energy{left:calc(16px + env(safe-area-inset-left));top:calc(40px + env(safe-area-inset-top));width:118px;height:7px}
  body.touch #quest{top:calc(116px + env(safe-area-inset-top));right:calc(12px + env(safe-area-inset-right));max-width:190px;font-size:11px;line-height:1.5;padding:7px 10px 8px 11px}
  body.touch #quest b{font-size:13px}
  body.touch #compass{top:calc(6px + env(safe-area-inset-top));left:50%;width:min(40vw,340px)} body.touch #wxclock{top:calc(40px + env(safe-area-inset-top));font-size:11px}
  body.touch #prompt{top:auto;bottom:calc(232px + env(safe-area-inset-bottom));font-size:13px;padding:6px 14px 6px 8px}
  body.touch #bossbar{top:calc(72px + env(safe-area-inset-top));bottom:auto;width:min(52vw,420px);font-size:13px}
  body.touch #dialog{bottom:calc(2% + env(safe-area-inset-bottom));font-size:14px;padding:20px 16px 16px;border-radius:16px}
  body.touch #dialog .nm{top:-14px;left:14px;font-size:13px;padding:6px 14px}
  body.touch #dialog .nx{font-size:10px;right:14px;bottom:7px}
  body.touch #hint{display:none}
  body.touch #toasts{top:calc(76px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);align-items:center;width:max-content;max-width:70vw}
  body.touch #toasts div{font-size:11px;padding:5px 12px 5px 10px}
  body.touch #region b{font-size:30px} body.touch #region small{font-size:12px}
  body.touch .panel{padding-top:calc(8px + env(safe-area-inset-top));padding-bottom:calc(8px + env(safe-area-inset-bottom))}`;
  document.head.appendChild(css);
  // switch between touch and mouse controls by whichever input was used last
  const applyMode = (on) => { setTouchMode(on); document.body.classList.toggle('touch', on); $('#hint').textContent = on ? '左侧拖动移动 · 右侧滑动转视角' : mouseHint; const nx = $('#dialog .nx'); if (nx) nx.textContent = on ? '点击 继续' : 'E / 点击 继续'; const sk = $('#story small'); if (sk) sk.textContent = on ? '点击屏幕继续' : '点击或按任意键继续'; };
  applyMode(isTouch);
  addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch' && !isTouch) { applyMode(true); if (document.pointerLockElement) document.exitPointerLock(); }
    else if (e.pointerType === 'mouse' && isTouch && tc.contains(e.target)) {
      // a mouse click on the touch layer: hand control back to the mouse and lock the pointer for camera look
      e.stopPropagation(); e.preventDefault(); applyMode(false);
      try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (_) {}
    }
  }, true);
  const tc = document.createElement('div'); tc.id = 'tc'; tc.className = 'hide'; document.body.appendChild(tc);
  const joyrest = document.createElement('div'); joyrest.id = 'joyrest';
  joyrest.innerHTML = '<svg viewBox="0 0 100 100" fill="none" stroke="rgba(242,198,109,.8)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M50 8 L44 17 M50 8 L56 17"/><path d="M50 92 L44 83 M50 92 L56 83"/><path d="M8 50 L17 44 M8 50 L17 56"/><path d="M92 50 L83 44 M92 50 L83 56"/></svg><b>移动</b>'; tc.appendChild(joyrest);
  const joy = document.createElement('div'); joy.id = 'joy'; joy.innerHTML = '<i></i>'; tc.appendChild(joy);
  const ICONS = {
    attack: '<polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/>',
    jump: '<path d="M12 19 V6"/><path d="M6.5 11.5 L12 6 L17.5 11.5"/><path d="M6 21.5 H18"/>',
    aim: '<path d="M7 4 C17 5 20 11 20 20"/><path d="M7 4 V20"/><path d="M4 12 H19"/><path d="M19 12 L15.5 9.5 M19 12 L15.5 14.5"/><circle cx="7" cy="12" r="1.2" fill="currentColor"/>',
    abil: '<path d="M12 3 L19 7 V13 C19 17 16 20 12 21 C8 20 5 17 5 13 V7 Z"/><path d="M12 8 L13.6 11.4 L17 12 L14.5 14.4 L15.1 18 L12 16.2 L8.9 18 L9.5 14.4 L7 12 L10.4 11.4 Z"/>',
    use: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12.2 L11 14.7 L15.7 9.5"/>',
    comp: '<path d="M12 3 L14.5 9.5 L21 12 L14.5 14.5 L12 21 L9.5 14.5 L3 12 L9.5 9.5 Z"/>',
    more: '<path d="M4 7 H20 M4 12 H20 M4 17 H20"/>',
    menu: '<path d="M6 8 H18 L17 20 H7 Z"/><path d="M9 8 V6.5 C9 4.7 10.3 3.5 12 3.5 C13.7 3.5 15 4.7 15 6.5 V8"/>',
    map: '<path d="M3.5 6.5 L9 4.5 L15 6.5 L20.5 4.5 V17.5 L15 19.5 L9 17.5 L3.5 19.5 Z"/><path d="M9 4.5 V17.5 M15 6.5 V19.5"/>',
    hint: '<path d="M4 13 C4 8 7.5 5 12 5 C16.5 5 20 8 20 13 C20 16 17.5 18.5 14.5 18.5 H9.5 C6.5 18.5 4 16 4 13 Z"/><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><path d="M10.5 16 L12 18 L13.5 16"/>',
    rot: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M3 10 C2 13 2 15 4 18"/><path d="M4 8.5 V11 H6.5"/>',
    pause: '<path d="M8.5 5 V19 M15.5 5 V19"/>',
  };
  const pos = (r, b) => `right:calc(${r}px + env(safe-area-inset-right));bottom:calc(${b}px + env(safe-area-inset-bottom))`;
  const R = pos;
  // compact cluster: one big attack key, the rest on a small arc around it (all within right-thumb reach).
  // Above the attack key, the right edge strip (about 60px) is left free: Android puts its own floating buttons there
  // (the rotate suggestion when auto-rotate is off, vendor quick balls), and they covered the 弓 key.
  const TOP = (r) => `right:calc(${r}px + env(safe-area-inset-right));top:calc(10px + env(safe-area-inset-top))`;
  const defs = [['attack', '攻', R(18, 18), '', 'xl act'], ['jump', '跳', R(120, 22), '', 'm act'], ['abil', '能', R(140, 100), '', 'xs act'], ['aim', '弓', R(78, 126), 'toggle', 'xs act'], ['use', '交', R(204, 88), '', 'm ctx'], ['comp', '灵', R(214, 156), '', 'xs act'],
    ['more', '☰', TOP(10), '', 'top'], ['menu', '包', TOP(56), '', 'top fan shut'], ['map', '图', TOP(102), '', 'top fan shut'], ['hint', '萤', TOP(148), '', 'top fan shut'], ['rot', '横', TOP(194), '', 'top fan shut'], ['pause', '停', TOP(240), '', 'top fan shut']];
  S.touchBtns = {}; let fanOpen = false;
  for (const [k, label, pos, mode, size] of defs) {
    const b = document.createElement('div'); b.className = 'tb ' + (size || ''); b.setAttribute('role', 'button'); b.setAttribute('aria-label', label);
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ''}</svg><span>${label}</span>`;
    b.style.cssText = pos; tc.appendChild(b); S.touchBtns[k] = b;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); audio.init(); b.classList.add('on');
      if (dlg.open) { if (k !== 'menu' && k !== 'map' && k !== 'pause') { const cb = $('#dialog .ch .btn.sel'); if (dlg.cur?.c && dlg.typing >= dlg.full.length && cb) cb.click(); else dlgAdvance(); } return; }
      if (k === 'jump') { T.jump = true; T.jumpHeld = true; }
      else if (k === 'attack') T.attack = true; else if (k === 'roll') T.roll = true; else if (k === 'use') T.use = true;
      else if (k === 'sprint') T.sprint = true; else if (k === 'abil') T.abil = true; else if (k === 'comp') T.comp = true;
      else if (k === 'aim') { T.aim = !T.aim; }
      else if (k === 'more') { fanOpen = !fanOpen; for (const f of tc.querySelectorAll('.fan')) f.classList.toggle('shut', !fanOpen); b.querySelector('span').textContent = fanOpen ? '✕' : '☰'; }
      else if (k === 'menu') openMenu('inv'); else if (k === 'map') openMenu('map'); else if (k === 'pause') openMenu('sys'); else if (k === 'hint') owlHint(); else if (k === 'rot') toggleLandscape();
    });
    if (['menu', 'map', 'hint', 'rot', 'pause'].includes(k)) b.addEventListener('pointerup', () => { fanOpen = false; for (const f of tc.querySelectorAll('.fan')) f.classList.add('shut'); S.touchBtns.more.querySelector('span').textContent = '☰'; });
    const up = () => { if (k !== 'aim') b.classList.remove('on'); if (k === 'jump') T.jumpHeld = false; if (k === 'sprint') T.sprint = false; if (k === 'abil') T.abil = false; };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  }
  S.touchBtns.use.classList.add('hide'); S.touchBtns.comp.classList.add('hide'); // shown while a companion follows (game/quests.js)
  let joyId = null, joyO = null, lookId = null, lookP = null, joyRun = false, lastTap = 0, tapP = null, tapT = 0;
  tc.addEventListener('pointerdown', (e) => {
    audio.init();
    if (dlg.open) { dlgAdvance(); return; }
    const [ux, uy] = toUI(e.clientX, e.clientY);
    if (ux < VW() * 0.45 && joyId === null) { joyId = e.pointerId; joyO = [ux, uy]; joy.style.display = 'block'; joy.style.left = (ux - 68) + 'px'; joy.style.top = (uy - 68) + 'px'; tc.classList.add('drag'); joy.firstChild.style.transform = ''; }
    else {
      const now = performance.now();
      if (now - lastTap < 350 && tapP && Math.hypot(ux - tapP[0], uy - tapP[1]) < 70) { T.roll = true; lastTap = 0; } else { lastTap = now; }
      tapP = [ux, uy]; tapT = now;
      if (lookId === null) { lookId = e.pointerId; lookP = [ux, uy]; }
    }
  });
  tc.addEventListener('pointermove', (e) => {
    const [ux, uy] = toUI(e.clientX, e.clientY);
    if (e.pointerId === joyId) { let dx = ux - joyO[0], dy = uy - joyO[1]; const l = Math.hypot(dx, dy), m = 50; if (l > m) { dx *= m / l; dy *= m / l; } T.lx = dx / m; T.ly = dy / m; joy.firstChild.style.transform = `translate(${dx}px,${dy}px)`; const run = l > 78; if (run !== joyRun) { joyRun = run; joy.classList.toggle('run', run); } }
    else if (e.pointerId === lookId) { S.mouseDX += (ux - lookP[0]) * 1.7; S.mouseDY += (uy - lookP[1]) * 1.7; lookP = [ux, uy]; }
  });
  const end = (e) => { if (e.pointerId === joyId) { joyId = null; T.lx = T.ly = 0; joy.style.display = 'none'; joyRun = false; joy.classList.remove('run'); tc.classList.remove('drag'); }
    if (e.pointerId === lookId && tapP) { const [ux, uy] = toUI(e.clientX, e.clientY); if (performance.now() - tapT > 250 || Math.hypot(ux - tapP[0], uy - tapP[1]) > 25) lastTap = 0; } if (e.pointerId === lookId) lookId = null; };
  tc.addEventListener('pointerup', end); tc.addEventListener('pointercancel', end);
  // patch actions
  const o = { ...act };
  act.jump = () => o.jump() || T.jump; act.jumpHeld = () => o.jumpHeld() || T.jumpHeld; act.sprint = () => o.sprint() || T.sprint || joyRun;
  act.attack = () => (o.attack() || T.attack) && !T.aim; act.shoot = () => o.shoot() || (T.attack && T.aim);
  act.interact = () => o.interact() || T.use; act.aim = () => o.aim() || T.aim; act.roll = () => o.roll() || T.roll; act.comp = () => o.comp() || T.comp; act.abilHeld = () => o.abilHeld() || T.abil;
  const ow = wishDir;
}
function clearTouchTaps() { T.jump = T.attack = T.roll = T.use = T.comp = false; }

export { clearTouchTaps };
