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
  .tb{position:absolute;width:64px;height:64px;border-radius:50%;background:rgba(10,22,28,.5);border:1.5px solid rgba(242,198,109,.6);color:#fff;font:700 18px "Noto Serif SC",serif;display:grid;place-items:center;touch-action:none;-webkit-tap-highlight-color:transparent}
  .tb.on{background:rgba(242,198,109,.45);opacity:1} .tb.s{width:48px;height:48px;font-size:14px}
  .tb.act{opacity:.78;transition:opacity .4s} .tb.idle{opacity:.38}
  .tb.xl{width:78px;height:78px;font-size:24px;border-width:2px} .tb.m{width:58px;height:58px;font-size:18px} .tb.xs{width:44px;height:44px;font-size:14px}
  .tb.ctx{background:rgba(242,198,109,.38);border-color:#f2c66d;animation:ctxp 1.2s ease-in-out infinite} @keyframes ctxp{50%{box-shadow:0 0 14px rgba(242,198,109,.7)}}
  .tb.top{width:40px;height:40px;font-size:13px;opacity:.8} #tc .fan{transition:transform .2s,opacity .2s} #tc .fan.shut{opacity:0;pointer-events:none;transform:scale(.6)}
  #joy.run{border-color:#f2c66d;box-shadow:0 0 16px rgba(242,198,109,.55)} #joy.run i{background:#f2c66d}
  #joy{position:absolute;width:120px;height:120px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(0,0,0,.18);display:none;pointer-events:none}
  #joy i{position:absolute;left:50%;top:50%;width:52px;height:52px;margin:-26px;border-radius:50%;background:rgba(242,198,109,.6)}
  body.touch #ability{bottom:auto;top:58px;right:12px;transform:scale(.8);transform-origin:top right} body.touch #weapon{bottom:auto;top:66px;left:20px;font-size:12px} body.touch #weapon b{font-size:14px}
  body.touch #quest{top:150px;font-size:12px} body.touch #compass{top:6px} body.touch #prompt{top:auto;bottom:230px}
  body.touch #dialog{bottom:2%;font-size:15px} body.touch #hint{display:none} body.touch #toasts{top:130px;left:12px} body.touch #toasts div{font-size:12px} body.touch #compass{width:38vw;left:38%} body.touch #region b{font-size:28px}`;
  document.head.appendChild(css);
  // switch between touch and mouse controls by whichever input was used last
  const applyMode = (on) => { setTouchMode(on); document.body.classList.toggle('touch', on); $('#hint').textContent = on ? '左侧拖动移动 · 右侧滑动转视角' : mouseHint; };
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
  const joy = document.createElement('div'); joy.id = 'joy'; joy.innerHTML = '<i></i>'; tc.appendChild(joy);
  const R = (r, b) => `right:calc(${r}px + env(safe-area-inset-right));bottom:calc(${b}px + env(safe-area-inset-bottom))`;
  // compact cluster: one big attack key, the rest on a small arc around it (all within right-thumb reach).
  // Above the attack key, the right edge strip (about 60px) is left free: Android puts its own floating buttons there
  // (the rotate suggestion when auto-rotate is off, vendor quick balls), and they covered the 弓 key.
  const TOP = (r) => `right:calc(${r}px + env(safe-area-inset-right));top:calc(10px + env(safe-area-inset-top))`;
  const defs = [['attack', '攻', R(20, 22), '', 'xl act'], ['jump', '跳', R(112, 18), '', 'm act'], ['abil', '能', R(124, 92), '', 'xs act'], ['aim', '弓', R(68, 112), 'toggle', 'xs act'], ['use', '交', R(182, 82), '', 'm ctx'], ['comp', '灵', R(190, 150), '', 'xs act'],
    ['more', '☰', TOP(10), '', 'top'], ['menu', '包', TOP(56), '', 'top fan shut'], ['map', '图', TOP(100), '', 'top fan shut'], ['hint', '萤', TOP(144), '', 'top fan shut'], ['rot', '横', TOP(188), '', 'top fan shut'], ['pause', '停', TOP(232), '', 'top fan shut']];
  S.touchBtns = {}; let fanOpen = false;
  for (const [k, label, pos, mode, size] of defs) {
    const b = document.createElement('div'); b.className = 'tb ' + (size || ''); b.textContent = label; b.style.cssText = pos; tc.appendChild(b); S.touchBtns[k] = b;
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); e.stopPropagation(); audio.init(); b.classList.add('on');
      if (dlg.open) { if (k !== 'menu' && k !== 'map' && k !== 'pause') { const cb = $('#dialog .ch .btn.sel'); if (dlg.cur?.c && dlg.typing >= dlg.full.length && cb) cb.click(); else dlgAdvance(); } return; }
      if (k === 'jump') { T.jump = true; T.jumpHeld = true; }
      else if (k === 'attack') T.attack = true; else if (k === 'roll') T.roll = true; else if (k === 'use') T.use = true;
      else if (k === 'sprint') T.sprint = true; else if (k === 'abil') T.abil = true; else if (k === 'comp') T.comp = true;
      else if (k === 'aim') { T.aim = !T.aim; }
      else if (k === 'more') { fanOpen = !fanOpen; for (const f of tc.querySelectorAll('.fan')) f.classList.toggle('shut', !fanOpen); b.textContent = fanOpen ? '✕' : '☰'; }
      else if (k === 'menu') openMenu('inv'); else if (k === 'map') openMenu('map'); else if (k === 'pause') openMenu('sys'); else if (k === 'hint') owlHint(); else if (k === 'rot') toggleLandscape();
    });
    if (['menu', 'map', 'hint', 'rot', 'pause'].includes(k)) b.addEventListener('pointerup', () => { fanOpen = false; for (const f of tc.querySelectorAll('.fan')) f.classList.add('shut'); S.touchBtns.more.textContent = '☰'; });
    const up = () => { if (k !== 'aim') b.classList.remove('on'); if (k === 'jump') T.jumpHeld = false; if (k === 'sprint') T.sprint = false; if (k === 'abil') T.abil = false; };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
  }
  S.touchBtns.use.classList.add('hide'); S.touchBtns.comp.classList.add('hide'); // shown while a companion follows (game/quests.js)
  let joyId = null, joyO = null, lookId = null, lookP = null, joyRun = false, lastTap = 0, tapP = null, tapT = 0;
  tc.addEventListener('pointerdown', (e) => {
    audio.init();
    if (dlg.open) { dlgAdvance(); return; }
    const [ux, uy] = toUI(e.clientX, e.clientY);
    if (ux < VW() * 0.45 && joyId === null) { joyId = e.pointerId; joyO = [ux, uy]; joy.style.display = 'block'; joy.style.left = (ux - 60) + 'px'; joy.style.top = (uy - 60) + 'px'; joy.firstChild.style.transform = ''; }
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
  const end = (e) => { if (e.pointerId === joyId) { joyId = null; T.lx = T.ly = 0; joy.style.display = 'none'; joyRun = false; joy.classList.remove('run'); }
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
