// 天轴回响 — entry point. Imports every module in the order the world is built, then runs the main loop.
import * as THREE from 'three';
import { tuneScene } from './render/tune.js';
import { worldRot } from './render/skinned.js';
import './core/util.js';
import './core/renderer.js';
import './core/state.js';
import './core/hud.js';
import './core/particles.js';
import './core/audio.js';
import './world/terrain.js';
import './world/sky.js';
import './world/water.js';
import './world/grass.js';
import './world/colliders.js';
import './world/things.js';
import './world/shadows.js';
import './world/vegetation.js';
import './world/structures.js';
import './world/breakables.js';
import './world/life.js';
import './world/poi.js';
import './world/updrafts.js';
import './world/islands.js';
import './world/shrines.js';
import './world/pickups.js';
import './world/shrine-interiors.js';
import './world/props.js';
import './world/elemental.js';
import './world/timber.js';
import './player/player.js';
import './player/input.js';
import './player/camera.js';
import './player/locomotion.js';
import './combat/enemies.js';
import './combat/arrows.js';
import './combat/abilities.js';
import './combat/boss.js';
import './game/npc.js';
import './game/items.js';
import './game/shrine-flow.js';
import './world/zones.js';
import './world/frontier.js';
import './world/darklayer.js';
import './ui/ui.js';
import './game/daynight.js';
import './game/save.js';
import './game/flow.js';
import './game/quality.js';
import './game/touch.js';
import './player/animation.js';
import { $, S, fn, angDiff, clamp, lerp, rr } from './core/util.js';
import { camera, renderer, scene } from './core/renderer.js';
import { P, Q, T, dayNight, dlg, isTouch, canTouch, perf } from './core/state.js';
import { closePanels, toast, uiOpen } from './core/hud.js';
import { emit, updateParticles } from './core/particles.js';
import { audio } from './core/audio.js';
import { terrainH } from './world/terrain.js';
import { clouds, skyU } from './world/sky.js';
import { waterU } from './world/water.js';
import { grassU } from './world/grass.js';
import { nearCols } from './world/colliders.js';
import { updateBlobs } from './world/shadows.js';
import { windU } from './world/vegetation.js';
import { houses, updateHouses, updateLamps } from './world/structures.js';
import { breakables, updateBreakables } from './world/breakables.js';
import { life, updateReflection } from './world/life.js';
import { campfires, interactables } from './world/poi.js';
import { AXLE_DRAFT, updrafts, windMat } from './world/updrafts.js';
import { CROWN, chests } from './world/islands.js';
import { SHRINES } from './world/shrines.js';
import { updatePuzzles } from './world/shrine-interiors.js';
import { crates, updateProps } from './world/props.js';
import { things } from './world/things.js';
import { applyElement, grassFires, igniteGrass, isInFire, updateElements } from './world/elemental.js';
import { parts, updateTimber } from './world/timber.js';
import { owl, pm } from './player/player.js';
import { act, keys, pbt, pollPad, pressed } from './player/input.js';
import { cam, updateCamera } from './player/camera.js';
import { updatePlayer } from './player/locomotion.js';
import { damageEnemy, enemies, killEnemy, respawnEnemies, squads, updateEnemies } from './combat/enemies.js';
import { arrows, shootArrow, updateArrows } from './combat/arrows.js';
import { blocks, bonds, takeHold, release, updateAbility, useAbility } from './combat/abilities.js';
import { boss, updateBoss } from './combat/boss.js';
import { dlgAdvance, npcs, say, updateDialog } from './game/npc.js';
import { openCook } from './game/items.js';
import { completeShrine, enterShrine, exitShrine } from './game/shrine-flow.js';
import { zones } from './world/zones.js';
import { live as frontierLive, updateFrontier } from './world/frontier.js';
import { DARK, updateDark } from './world/darklayer.js';
import { CHASMS, FORTS, NEW_SHRINES, SEEDS } from './sim/atlas.js';
import { openMenu, renderHUD, renderStam, updateDmg, updateInteract, updatePickups, updateRegion } from './ui/ui.js';
import { updateDay } from './game/daynight.js';
import { hasSave, loadGame, saveGame } from './game/save.js';
import { startGame } from './game/flow.js';
import { setQuality } from './game/quality.js';
import { clearTouchTaps } from './game/touch.js';
import { bossOf, comp, people, setCompanion, shards, updateQuests, wakeBoss } from './game/quests.js';
import { BOSSES } from './sim/story.js';
import { updateWeather, weather } from './game/weather.js';
import { UP, animatePlayer } from './player/animation.js';

// ---------- main loop ----------
let tuneT = 0;
let last = performance.now(), slowT = 0, saveT = 0, titleT = 0, hudT = 0;
function adaptQuality(rawDt) {
  if (perf.userSet) return;
  perf.t += rawDt; perf.n++;
  if (perf.t < 2) return;
  const fps = perf.n / perf.t; perf.t = 0; perf.n = 0;
  if (fps < 40 && S.quality === 'high') { setQuality('low'); toast('已自动切换为流畅画质'); }
  else if (fps < 28 && S.quality === 'low' && S.renderScale > 0.6) { S.renderScale = Math.max(0.6, S.renderScale - 0.15); setQuality('low'); }
}
let frameErrors = 0;
function reportFrameError(e) { if (frameErrors++ < 3) console.error('frame update failed', e); }
function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = (now - last) / 1000; let dt = Math.min(0.05, rawDt); last = now;
  if (S.gameOn && !uiOpen()) adaptQuality(rawDt);
  pollPad();
  const wdt = dt;
  try {
  if (S.gameOn) {
    if (!uiOpen()) {
      if (pbt(9)) openMenu('sys'); if (pbt(8)) openMenu('map');
      updateDialog(dt);
      if (!dlg.open && P.state !== 'dead') {
        if (S.hitstop > 0) { S.hitstop -= dt; dt *= 0.15; }
        updatePlayer(dt); updateAbility(dt); updateInteract();
      }
      if (!dlg.open) { updateEnemies(dt); updateBoss(dt); }
      updateArrows(dt); updatePickups(dt); updatePuzzles(dt, now / 1000); updateProps(dt); updateTimber(dt); updateFrontier(dt, now / 1000); updateDark(); updateQuests(dt); updateElements(dt); updateHouses(dt); updateLamps(dt); updateBreakables(dt); life.update(dt, now / 1000);
      updateCamera(wdt); updateDay(dt); updateRegion(); updateWeather(dt);
      slowT += dt; if (slowT > 5) { slowT = 0; respawnEnemies(); audio.combat = enemies.some((e) => e.alive && e.m.visible && (e.state === 'chase' || e.state === 'windup' || e.state === 'attack') && e.pos.distanceTo(P.pos) < 35); }
      saveT += dt; if (saveT > 30) { saveT = 0; if (P.state === 'ground') saveGame(); }
    } else if (pbt(1) || pbt(9)) { if (!$('#menu').classList.contains('hide') || !$('#cook').classList.contains('hide')) closePanels(); }
    animatePlayer(dt);
    hudT += dt; if (hudT > 0.1) { hudT = 0; renderHUD(); } else renderStam(); updateDmg(dt);
  } else {
    // title backdrop
    titleT += dt * 0.05; const cx = -60 + Math.cos(titleT) * 70, cz = 100 + Math.sin(titleT) * 70;
    camera.position.set(cx, terrainH(cx, cz) + 30, cz); camera.lookAt(-30, 40, 60); updateDay(0.002 / 1);
    pm.root.position.copy(P.pos); owl.position.set(P.pos.x + 1, P.pos.y + 2.5, P.pos.z);
  }
  } catch (e) { reportFrameError(e); } // keep drawing so one failing update can't freeze or blank the screen
  // world anim
  const tt = now / 1000;
  waterU.time.value = tt; grassU.time.value = tt; windU.value = tt; windMat.uniforms.time.value = tt;
  grassU.center.value.set(camera.position.x, camera.position.z); grassU.push.value.copy(P.pos);
  for (const c of clouds.children) { c.position.x += c.userData.v * dt; if (c.position.x > 750) c.position.x = -750; }
  for (const f of campfires) { f.fl.scale.set(1, 0.8 + Math.sin(tt * 13 + f.x) * 0.2 + Math.random() * 0.1, 1); f.pl.intensity = 7 + Math.sin(tt * 20 + f.z) * 1.5; }
  for (const s of SHRINES) { s.gem.rotation.y = tt; s.gem.position.y = 10.2 + Math.sin(tt * 1.5 + s.id) * 0.3; if (s.orb) s.orb.rotation.y = tt; }
  for (const c of chests) c.lid.rotation.x = lerp(c.lid.rotation.x, c.open ? -1.9 : 0, 0.1);
  for (const n of npcs) {
    const d = n.pos.distanceTo(P.pos); if (d > 70) continue;
    const talking = dlg.open && dlg.cur && dlg.cur.n === n.name;
    n.blend.apply(talking ? { Idle_Talking_Loop: { w: 1, t: (tt + n.ph) % 2.9 } } : { Idle_Loop: { w: 1, t: (tt * 0.9 + n.ph) % 2.5 } }, dt, 4);
    let look = Math.sin(tt * 0.5 + n.pos.z) * 0.3;
    if (d < 7) { const want = Math.atan2(-(P.pos.x - n.pos.x), -(P.pos.z - n.pos.z)); const diff = angDiff(n.g.rotation.y, want);
      if (Math.abs(diff) > 0.9) n.g.rotation.y += diff * Math.min(1, dt * 2.5); look = clamp(angDiff(n.g.rotation.y, want), -0.9, 0.9); }
    n.look = lerp(n.look || 0, look, Math.min(1, dt * 4)); worldRot(n.h.bones.head, UP, n.look * 0.8);
  }
  if (AXLE_DRAFT.active && Math.random() < 0.5) emit(new THREE.Vector3(AXLE_DRAFT.x + rr(-3, 3), AXLE_DRAFT.y0 + rr(0, 60), AXLE_DRAFT.z + rr(-3, 3)), 1, 0xbaffd8, 2, 1.5, 0.6, -12);
  if (!S.inShrine && dayNight.night > 0.5 && !(S.wet > 0.2) && Math.random() < 0.3) emit(P.pos.clone().add(new THREE.Vector3(rr(-15, 15), rr(0.5, 3), rr(-15, 15))), 1, 0xd8ff80, 0.4, 3, 0.25, 0);
  if (S.gameOn) updateBlobs();
  updateParticles(dt);
  audio.tick();
  // world matrices once per frame; the shadow, reflection and main renders below all reuse them
  scene.updateMatrixWorld();
  tuneT -= dt; if (tuneT <= 0) { tuneT = 2; tuneScene(scene); } // new objects (spawns, built blocks) get tuned too
  updateReflection();
  if (S.post && S.post.enabled) S.post.fx({ sunDir: skyU.sunDir.value, fogCol: skyU.hor.value, sunCol: skyU.sunCol.value, fogDen: S.inShrine ? 0 : 0.0009 * (S.wx?.fog || 1), fogFall: 0.016, rayK: S.inShrine ? 0 : 1 });
  if (S.post && S.post.enabled) S.post.render(camera.position.distanceTo(P.pos), S.inShrine ? 0.3 : dayNight.night, dt); else renderer.render(scene, camera);
  pressed.clear(); S.mbLp = false; clearTouchTaps();
}
// show touch layer when game starts
const _go = startGame;
if (canTouch) { const obs = new MutationObserver(() => { const tc = $('#tc'); if (tc) tc.classList.toggle('hide', !isTouch || !$('#hud') || $('#hud').classList.contains('hide') || uiOpen()); }); obs.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] }); }
// compile shaders while the title is up so the first gameplay frames don't stall
$('#loading').textContent = '正在准备画面……';
(renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve()).catch(() => {}).finally(() => { $('#loading').textContent = '世界已生成'; });
requestAnimationFrame(frame);
window.__game = { camera, scene, updateReflection, T, dayNight, breakables, nearCols, houses, pm, crates, phys: S.phys, perf, post: () => S.post, updatePuzzles, interactables, arrowsL: arrows, shootArrow, renderer, setQuality, animatePlayer, sim: (n, dt) => { for (let i = 0; i < n; i++) { updatePlayer(dt); updateAbility(dt); pressed.clear(); } },  exitShrine, blocks, updraftsL: updrafts, P, Q, keys, pressed, cam, act, useAbility, openMenu, openCook, campfires, say, dlg,  enemies, SHRINES, enterShrine, completeShrine, boss, CROWN, axleDraft: AXLE_DRAFT, startGame, terrainH, things, applyElement, igniteGrass, isInFire, grassFires, updateElements, save: { loadGame, saveGame, hasSave }, fn, bond: { parts, bonds, hold: takeHold, release, updateTimber }, world2: { zones, live: frontierLive, NEW_SHRINES, CHASMS, FORTS, SEEDS, DARK, squads, updateFrontier, updateDark, damageEnemy, killEnemy, inShrine: () => S.inShrine }, story3: { people, bossOf, comp, shards, setCompanion, wakeBoss, updateQuests, dlgAdvance, BOSSES }, wx: weather };
