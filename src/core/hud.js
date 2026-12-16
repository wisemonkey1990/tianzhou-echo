// 天轴回响 — original open-world adventure. All content original.
import { $ } from './util.js';

// ---------- hud helpers ----------
function toast(t) { const d = document.createElement('div'); d.textContent = t; $('#toasts').appendChild(d); setTimeout(() => d.remove(), 3800); while ($('#toasts').children.length > 5) $('#toasts').firstChild.remove(); }
const dmgEls = [];
function showDmg(p, n) { const d = document.createElement('div'); d.textContent = n; d.style.cssText = 'position:absolute;font:700 18px sans-serif;color:#fff2c0;pointer-events:none;transition:opacity .6s'; $('#hud').appendChild(d); dmgEls.push({ d, p: p.clone(), t: 0.8 }); }
function flashHud() { $('#hud').style.boxShadow = 'inset 0 0 120px rgba(255,40,40,.55)'; setTimeout(() => ($('#hud').style.boxShadow = ''), 180); }
const uiOpen = () => !$('#menu').classList.contains('hide') || !$('#cook').classList.contains('hide') || !$('#title').classList.contains('hide') || !$('#story').classList.contains('hide') || !$('#dead').classList.contains('hide');
function unlockPointer() { if (document.pointerLockElement) document.exitPointerLock(); }
function closePanels() { $('#menu').classList.add('hide'); $('#cook').classList.add('hide'); }
function fadeTo(mid) { const f = $('#fade'); f.style.opacity = 1; setTimeout(() => { mid(); setTimeout(() => (f.style.opacity = 0), 150); }, 650); }

export { toast, fadeTo, flashHud, showDmg, unlockPointer, closePanels, dmgEls, uiOpen };
