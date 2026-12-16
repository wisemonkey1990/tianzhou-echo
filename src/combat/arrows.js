// 天轴回响 — original open-world adventure. All content original.
import * as THREE from 'three';
import { toon } from '../render/models.js';
import { S, fn } from '../core/util.js';
import { camera, scene } from '../core/renderer.js';
import { P, camFwd } from '../core/state.js';
import { toast } from '../core/hud.js';
import { emit } from '../core/particles.js';
import { audio } from '../core/audio.js';
import { pointSolid, raycast } from '../world/colliders.js';
import { hitBreakables } from '../world/breakables.js';
import { cam } from '../player/camera.js';
import { damageEnemy, enemies } from './enemies.js';
import { applyElement, isInFire } from '../world/elemental.js';
import { ARROW_FUSE, FUSE } from '../sim/gear.js';

// ---------- arrows ----------
Object.assign(fn, { shootArrow, cycleArrowFuse }); // called from earlier modules
const TRAIL = { fire: [0xff7a2a, 0xffc040], ice: [0xbfe8ff, 0xffffff], shock: [0xfff27a, 0xb48cff], wind: [0xbaffd8, 0xffffff] };
// next arrow material you carry (普通箭 between the last and the first)
function cycleArrowFuse() {
  const opts = [null, ...ARROW_FUSE.filter((k) => P.inv[k] > 0)], i = opts.indexOf(P.arrowFuse);
  P.arrowFuse = opts[(i + 1) % opts.length]; audio.sfx('tick');
  toast(P.arrowFuse ? `${FUSE[P.arrowFuse].name}箭（剩 ${P.inv[P.arrowFuse]}）` : '普通箭');
}
const arrows = [];
const arrowGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 4).rotateX(Math.PI / 2), arrowMat = toon(0xe8d8b0);
function shootArrow() {
  P.arrows--; audio.sfx('bow');
  const o = P.pos.clone(); o.y += 1.45; o.x += Math.cos(cam.yaw) * 0.4; o.z -= Math.sin(cam.yaw) * 0.4;
  const hit = raycast(camera.position.clone().addScaledVector(camFwd, cam.dist), camFwd, 140, 0.6);
  const tgt = hit ? hit.point : camera.position.clone().addScaledVector(camFwd, 150);
  const dir = tgt.sub(o).normalize();
  const m = new THREE.Mesh(arrowGeo, arrowMat); m.position.copy(o); scene.add(m);
  // a fused arrow uses up one of its material and carries its element
  let el = null, bonus = 0; const af = P.arrowFuse;
  if (af) { if (P.inv[af] > 0) { P.inv[af]--; el = FUSE[af].el || null; bonus = FUSE[af].dmg * 2; if (!P.inv[af]) { P.arrowFuse = null; toast(`${FUSE[af].name}用完了，换回普通箭`); } } else P.arrowFuse = null; }
  arrows.push({ m, pos: m.position, vel: dir.multiplyScalar(62), life: 8, stuck: false, el, dmg: 14 + bonus });
}
function updateArrows(dt) {
  for (let i = arrows.length - 1; i >= 0; i--) {
    const a = arrows[i]; a.life -= dt;
    if (a.life <= 0) { scene.remove(a.m); arrows.splice(i, 1); continue; }
    if (a.stuck) continue;
    const steps = 3;
    for (let k = 0; k < steps; k++) {
      a.vel.y -= 9 * dt / steps; a.pos.addScaledVector(a.vel, dt / steps);
      // an arrow shot through a flame comes out burning
      if (!a.el && !S.inShrine && isInFire(a.pos)) { a.el = 'fire'; audio.sfx('ignite'); }
      let hit = false;
      for (const e of enemies) {
        if (!e.alive || !e.m.visible) continue;
        if (e.onArrow?.(e, a.pos, a.dmg ?? 14)) { hit = true; break; } // a boss's weak point
        if (a.pos.distanceTo(e.pos.clone().setY(e.pos.y + (e.d.hy ?? (e.type === 'brute' ? 1.6 : 0.9)))) < e.d.r + 0.4) { damageEnemy(e, a.dmg ?? 14, a.pos.clone().sub(a.vel), 6, 'arrow'); hit = true; break; }
      }
      if (!hit && S.boss.active && S.boss.alive) {
        if (a.pos.distanceTo(S.boss.eyeWorld) < 1.6 && S.boss.eyeOpen > 0.5) { S.boss.stunHit(); hit = true; }
        else if (a.pos.distanceTo(S.boss.core.position) < 4) { fn.damageBoss(4); emit(a.pos, 8, 0xffffff, 3, 0.3, 0.3); hit = true; }
      }
      if (!hit && hitBreakables(a.pos, 0.15, null, 2, a.pos.clone().sub(a.vel))) hit = true;
      if (hit) { if (a.el) applyElement(a.pos, a.el, 1.3); scene.remove(a.m); arrows.splice(i, 1); break; }
      if (S.inShrine && S.inShrine.targets) { const tg = S.inShrine.targets.find((t) => !t.lit && t.m.position.distanceTo(a.pos) < 1.1); if (tg) { tg.lit = true; tg.m.material.color.set(0xffd36b); audio.sfx('chest'); emit(a.pos, 16, 0xffd36b, 3, 0.5, 0.3); toast(`靶心命中（${S.inShrine.targets.filter((t) => t.lit).length}/${S.inShrine.targets.length}）`); scene.remove(a.m); arrows.splice(i, 1); break; } }
      if (pointSolid(a.pos.x, a.pos.y, a.pos.z)) { a.stuck = true; a.life = 6; audio.sfx('thunk'); if (a.el) { applyElement(a.pos, a.el, 1.3); a.el = null; } break; }
    }
    if (a.el && TRAIL[a.el] && Math.random() < 0.7) emit(a.pos, 1, TRAIL[a.el][Math.random() < 0.5 ? 0 : 1], 0.6, 0.35, 0.3, a.el === 'fire' ? -2 : 0);
    if (!a.stuck) a.m.lookAt(a.pos.clone().add(a.vel));
  }
}

export { arrows, shootArrow, updateArrows };
