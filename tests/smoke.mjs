// Smoke test: boots the game in headless Chromium, plays through the key flows and
// compares a fingerprint of the generated world against tests/fingerprint.json.
// Usage: npm test            (starts a Vite dev server)
//        npm test -- --dist  (serves the production build in dist/)
//        npm test -- --update (rewrite the stored fingerprint)
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const useDist = args.includes('--dist'), update = args.includes('--update');
const FP = new URL('./fingerprint.json', import.meta.url);

const server = useDist ? await preview({ preview: { port: 0 }, logLevel: 'error' }) : await createServer({ server: { port: 0 }, logLevel: 'error' });
if (!useDist) await server.listen();
const url = (server.resolvedUrls.local[0]) + 'index.html';

// use an installed Chrome/Edge so no browser download is needed; set PW_CHANNEL to override
const launch = (channel) => chromium.launch({ channel, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const browser = await launch(process.env.PW_CHANNEL || 'chrome').catch(() => launch('msedge')).catch(() => launch(undefined));
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`HTTP ${r.status()} ${r.url()}`); });
page.on('requestfailed', (r) => { if (!/fonts\.(googleapis|gstatic)\.com/.test(r.url())) errors.push(`request failed ${r.url()}`); });

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

try {
  const t0 = Date.now();
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 180000 });
  check('world generated', true, `${((Date.now() - t0) / 1000).toFixed(1)}s`);

  const fp = await page.evaluate(() => {
    const g = window.__game, s = g.renderer.info;
    let objects = 0, meshes = 0, verts = 0, lights = 0;
    g.pm.root.parent.traverse((o) => {
      objects++; if (o.isLight) lights++;
      if (o.isMesh || o.isLine || o.isPoints) { meshes++; const p = o.geometry?.attributes?.position; if (p) verts += p.count * (o.isInstancedMesh ? o.count : 1); }
    });
    // position hash: catches any change in the seeded random sequence used for world generation
    const m = new g.pm.root.position.constructor(), q = { x: 0, y: 0, z: 0, w: 0 }; let ph = 0;
    g.pm.root.parent.traverse((o) => { if (o.isInstancedMesh && o.instanceMatrix) { const a = o.instanceMatrix.array; for (let i = 0; i < o.count; i++) ph += a[i * 16 + 12] * 1.3 + a[i * 16 + 14] * 0.7; } });
    for (const e of g.enemies) ph += e.home.x * 1.1 + e.home.z * 0.9;
    for (const b of g.breakables) { const p = b.pos || b.p || b.m?.position || b.mesh?.position; if (p) ph += p.x * 0.5 + p.z * 0.3; }
    return { posHash: +ph.toFixed(2), objects, meshes, verts, lights, interactables: g.interactables.length, enemies: g.enemies.length, shrines: g.SHRINES.length, campfires: g.campfires.length, breakables: g.breakables.length, houses: g.houses.length, h0: +g.terrainH(0, 0).toFixed(4), h1: +g.terrainH(-123.4, 287.9).toFixed(4) };
  });
  if (update || !existsSync(FP)) { writeFileSync(FP, JSON.stringify(fp, null, 2) + '\n'); console.log('  fingerprint saved', fp); }
  else {
    const want = JSON.parse(readFileSync(FP, 'utf8'));
    const diff = Object.keys(want).filter((k) => want[k] !== fp[k]).map((k) => `${k}: ${want[k]} → ${fp[k]}`);
    check('world fingerprint unchanged', diff.length === 0, diff.join(', '));
  }

  // start a new game and skip the story
  await page.evaluate(() => localStorage.clear());
  await page.click('#bnew');
  for (let i = 0; i < 30 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.mouse.click(640, 360); await page.waitForTimeout(300); }
  await page.waitForTimeout(1500);
  check('HUD visible after story', await page.$eval('#hud', (e) => !e.classList.contains('hide')));
  await page.evaluate(() => window.__game.wx?.force('clear')); // calm skies for the checks below; stage 4 tests the weather itself

  const r = await page.evaluate(async () => {
    const g = window.__game, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
    while (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); await wait(50); }
    // walk forward
    const z0 = g.P.pos.z; g.keys.add('KeyW'); g.sim(60, 1 / 60); g.keys.delete('KeyW');
    out.moved = Number.isFinite(g.P.pos.x) && Number.isFinite(g.P.pos.z);
    // combat input through the real update path: attack combo, then bow aim + shoot
    const cv = g.renderer.domElement, md = (b) => cv.dispatchEvent(new MouseEvent('mousedown', { button: b, bubbles: true })), mu = (b) => dispatchEvent(new MouseEvent('mouseup', { button: b }));
    try {
      for (let i = 0; i < 3; i++) { md(0); g.sim(20, 1 / 60); mu(0); }
      md(2); g.sim(20, 1 / 60); out.aimed = g.P.aim; md(0); g.sim(5, 1 / 60); mu(0); mu(2); g.sim(20, 1 / 60);
      out.combat = Number.isFinite(g.P.pos.x);
    } catch (e) { out.combat = false; out.combatErr = e.message; }
    if (!document.querySelector('#menu').classList.contains('hide')) document.querySelector('#menu [data-close]').click();
    // shrine: gain ability 0, then leave
    g.enterShrine(g.SHRINES[0]); await wait(1500);
    out.ability = !!g.P.abil[0] && !!g.P.abil[3];
    g.dlg.q = []; g.dlg.open = false; document.querySelector('#dialog').classList.add('hide');
    g.exitShrine(); await wait(1500);
    // menus
    for (const t of ['inv', 'map', 'quest', 'sys']) { g.openMenu(t); await wait(150); }
    out.menu = !document.querySelector('#menu').classList.contains('hide');
    document.querySelector('#menu [data-close]').click(); await wait(100);
    g.openCook(g.campfires[0]); await wait(150); out.cook = !document.querySelector('#cook').classList.contains('hide');
    document.querySelector('#cook [data-close]').click();
    // let the world run for a while
    const f0 = g.renderer.info.render.frame; await wait(5000); out.frames = g.renderer.info.render.frame - f0;
    out.calls = g.renderer.info.render.calls; out.tris = g.renderer.info.render.triangles;
    return out;
  });
  check('player simulation stays finite', r.moved);
  check('attack and bow input', r.combat && r.aimed, r.combatErr || (r.aimed ? '' : 'bow did not aim'));
  check('first trial grants its ability and 缀合', r.ability);
  check('menus open', r.menu);
  check('cooking panel opens', r.cook);
  check('frames render', r.frames > 0 && r.calls > 0, `${r.frames} frames/5s, ${r.calls} calls, ${r.tris} tris`);

  // elements: fire spreads to wood, grass fire lifts an updraft, ice holds an enemy, an arrow catches fire
  const el = await page.evaluate(() => {
    const g = window.__game, out = {}, V = g.P.pos.constructor, step = (n, dt = 0.1) => { for (let i = 0; i < n; i++) g.updateElements(dt); };
    const cf = g.campfires[0];
    out.campfireHot = g.isInFire(new V(cf.x, cf.y + 0.6, cf.z)) && !g.isInFire(new V(cf.x + 5, cf.y + 0.6, cf.z));
    const crate = g.things.find((t) => t.kind === 'crate' && !t.gone()), n0 = g.crates.length;
    g.applyElement(new V(crate.pos.x, crate.pos.y, crate.pos.z), 'fire', 0.3);
    out.crateLit = crate.el.fire > 0;
    step(90); out.crateBurnt = crate.gone() && g.crates.length < n0;
    const pot = g.things.find((t) => t.kind === 'pot' && !t.gone());
    g.applyElement(new V(pot.pos.x, pot.pos.y + 0.3, pot.pos.z), 'fire', 0.2); out.potFireproof = pot.el.fire === 0 && !pot.gone();
    // grass: find a grassy spot near the start and set it alight
    const d0 = g.updraftsL.length; let fire = null;
    for (let r = 4; r < 120 && !fire; r += 4) for (let a = 0; a < 6.28 && !fire; a += 0.5) fire = g.igniteGrass(-52 + Math.cos(a) * r, 120 + Math.sin(a) * r);
    out.grassLit = !!fire;
    if (fire) { out.heatDraft = g.updraftsL.length === d0 + 1; step(35); out.grassSpread = fire.r > 4; }
    // ice on an enemy (made visible here so it counts as in play)
    const e = g.enemies.find((x) => x.alive && !x.shrine); const vis = e.m.visible; e.m.visible = true;
    g.applyElement(new V(e.pos.x, e.pos.y + 1, e.pos.z), 'ice', 1); out.enemyFrozen = e.el.frozen > 0;
    e.m.visible = vis; e.el.frozen = 0;
    return out;
  });
  check('campfire is a fire source', el.campfireHot);
  check('fire lights a crate and burns it away', el.crateLit && el.crateBurnt, JSON.stringify(el));
  check('clay pots do not burn', el.potFireproof);
  check('grass fire spreads and lifts an updraft', el.grassLit && el.heatDraft && el.grassSpread, JSON.stringify(el));
  check('ice freezes an enemy', el.enemyFrozen);

  // stage 1: blades wear out and break, fused arrows carry an element, 缀合 bonds two planks
  const st1 = await page.evaluate(() => {
    const g = window.__game, P = g.P, out = {}, V = P.pos.constructor;
    // a fragile blade breaks on its last hit and the hero falls back to another
    g.fn.giveWeapon('glass'); P.weapon = 'glass'; P.gear.glass.dur = 1;
    out.gotGlass = P.weapons.includes('glass');
    out.wear = g.fn.wearWeapon();
    out.broke = !P.weapons.includes('glass') && !P.gear.glass && P.weapon !== 'glass' && P.weapons.includes(P.weapon);
    // fusing through the inventory menu: a horn on the starter blade
    P.inv.horn = 2; g.openMenu('inv');
    const fb = document.querySelector('#fz [data-f="horn"]'); if (fb) fb.click();
    out.fused = P.gear.travel.fuse === 'horn' && P.inv.horn === 1;
    document.querySelector('#menu [data-close]').click();
    // a frost-lotus arrow: one lotus used, the arrow carries ice
    P.inv.lotus = 1; P.arrowFuse = 'lotus'; P.arrows = 5; const n0 = g.arrowsL.length;
    g.shootArrow(); const a = g.arrowsL[g.arrowsL.length - 1];
    out.iceArrow = g.arrowsL.length === n0 + 1 && a.el === 'ice' && P.inv.lotus === 0 && P.arrowFuse === null;
    // timber: the pile appears near the village, two planks bond, fire breaks the bond
    P.pos.set(-62, g.terrainH(-62, 118) + 0.1, 118); g.bond.updateTimber(0.016);
    const planks = g.bond.parts.filter((p) => p.kind === 'plank');
    out.pile = g.bond.parts.length >= 6 && planks.length >= 2 && g.things.some((t) => t.kind === 'log');
    if (planks.length >= 2) {
      const [A, B] = [planks[3], planks[0]]; P.en = 100;
      g.bond.hold(A.thing); out.held = A.held === true;
      const b = B.body.translation(); A.body.setTranslation({ x: b.x, y: b.y + 0.15, z: b.z }, true); A.body.setRotation(B.body.rotation(), true);
      g.phys.step(1 / 60, P.pos);
      g.bond.release(); out.bonded = g.bond.bonds.length === 1 && !A.held;
      P.pos.set(-62, g.terrainH(-62, 150) + 0.1, 150); // step back from the fire
      g.applyElement(new V(A.mesh.position.x, A.mesh.position.y, A.mesh.position.z), 'fire', 0.4);
      for (let i = 0; i < 200 && !A.gone; i++) g.updateElements(0.1);
      out.burnt = !!A.gone && g.bond.bonds.length === 0;
    }
    return out;
  });
  check('a blade breaks and the hero falls back', st1.gotGlass && st1.wear === 'broke' && st1.broke, JSON.stringify(st1));
  check('fusing a material onto a blade', st1.fused, JSON.stringify(st1));
  check('a fused arrow carries its element', st1.iceArrow, JSON.stringify(st1));
  check('timber pile appears near the village', st1.pile, JSON.stringify(st1));
  check('缀合 holds a plank and bonds it to another', st1.held && st1.bonded, JSON.stringify(st1));
  check('a burnt plank drops its bond', st1.burnt, JSON.stringify(st1));

  // stage 2: new trials build when you come near, the dark layer, 星籽, camps that fight as a squad
  const st2 = await page.evaluate(async () => {
    const g = window.__game, P = g.P, W = g.world2, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const go = (x, z) => { P.pos.set(x, g.terrainH(x, z) + 0.2, z); P.vel.set(0, 0, 0); W.updateFrontier(1, 0); };
    const built = (id) => !!W.zones.find((z) => z.id === id)?.built;
    const clearDlg = () => { g.dlg.q = []; g.dlg.open = false; document.querySelector('#dialog').classList.add('hide'); };
    out.lazy = W.zones.length > 60 && !built('shrine15') && !W.zones.some((z) => z.layer === 'dark' && z.built);
    // a duel trial: its doorway builds nearby, inside the foes come out, beating them shows the core
    const duel = W.NEW_SHRINES.find((s) => s.id === 15);
    go(duel.x, duel.z + 9); out.door = built('shrine15') && g.interactables.some((i) => i.label.includes(duel.name));
    g.enterShrine(duel); await wait(1500); clearDlg();
    const foes = g.enemies.filter((e) => e.shrine === duel && e.alive);
    out.duelFoes = foes.length; for (const e of foes) W.killEnemy(e);
    out.duelOrb = !!duel.orb?.visible;
    g.exitShrine(); await wait(1500);
    go(300, -300); out.dropped = !built('shrine15') && !duel.gem.isMesh;
    // a burn trial gives fire peppers and has wooden barricades
    const burn = W.NEW_SHRINES.find((s) => s.id === 12);
    go(burn.x, burn.z + 9); g.P.inv.pepper = 0; g.enterShrine(burn); await wait(1500); clearDlg();
    out.burn = burn.walls?.length === 2 && g.P.inv.pepper >= 3 && W.inShrine() === burn;
    g.exitShrine(); await wait(1500);
    // the dark layer: jump into a chasm, the floor builds under you, wake a root and ride it back up
    const c = W.CHASMS[0]; go(c.x + 3, c.z + 3);
    out.chasm = built('chasm-' + c.id) && g.interactables.some((i) => i.label.includes(c.name));
    g.fn.enterDark(c); await wait(1500); clearDlg();
    out.inDark = W.inShrine() === W.DARK && W.zones.some((z) => z.layer === 'dark' && z.built);
    g.sim(60, 1 / 60); out.onFloor = P.pos.y > -2 && P.pos.y < 3;
    out.darkFoes = g.enemies.filter((e) => e.shrine === W.DARK).length;
    out.fogNear = g.scene.fog.far < 60;
    const wake = g.interactables.find((i) => i.label.startsWith('唤醒萤根') && Math.hypot(i.pos.x - P.pos.x, i.pos.z - P.pos.z) < 6);
    if (wake) wake.act(); out.root = g.Q.roots[0] === true;
    for (let i = 0; i < 120; i++) W.updateDark(); out.fogLifts = g.scene.fog.far > 60;
    const up = g.interactables.find((i) => i.label === '顺着萤根回到地面' && i.cond() && Math.hypot(i.pos.x - P.pos.x, i.pos.z - P.pos.z) < 6);
    if (up) up.act(); await wait(1500);
    out.back = !W.inShrine() && Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 12 && W.zones.every((z) => z.layer !== 'dark' || !z.built);
    // 星籽: one on a stone stack, one inside a rock that breaks after two swings
    const n0 = Object.keys(g.Q.seedGot).length, s0 = W.SEEDS.find((s) => s.id === 's0'), s1 = W.SEEDS.find((s) => s.id === 's1');
    go(s0.x + 4, s0.z); const o0 = W.live.seeds.find((o) => o.id === 's0');
    if (o0) { P.pos.set(o0.x, o0.y - 0.9, o0.z); W.updateFrontier(0.016, 0); }
    out.seedStack = !!g.Q.seedGot.s0;
    go(s1.x, s1.z + 3); const rock = W.live.rocks.find((r) => Math.hypot(r.x - s1.x, r.z - s1.z) < 1);
    P.yaw = 0; // facing -z, towards the rock
    out.rockHolds = !!rock && g.fn.hitRocks(P.pos, 0, -1) && rock.hp === 1;
    g.fn.hitRocks(P.pos, 0, -1); const o1 = W.live.seeds.find((o) => o.id === 's1');
    if (o1) { P.pos.set(o1.x, o1.y - 0.9, o1.z); W.updateFrontier(0.016, 0); }
    out.seedRock = rock?.hp === 0 && !!g.Q.seedGot.s1 && Object.keys(g.Q.seedGot).length === n0 + 2 && g.Q.seeds === n0 + 2;
    // a fortified camp: a squad with a tower archer; one waking calls the rest; clearing it unlocks the chest
    const f = W.FORTS.find((x) => x.id === 'f1'); go(f.x, f.z + 40);
    const sq = W.squads.find((q) => q.fort === f);
    out.fort = built('fort-f1') && !!sq && sq.members.length === f.squad.length + 1 && sq.members.some((m) => m.post) && !!sq.leader;
    if (sq) {
      W.damageEnemy(sq.members[1], 1, P.pos);
      out.called = sq.alerted && sq.members.filter((m) => m !== sq.members[1] && m.callT !== undefined).length >= 2;
      const ch = g.interactables.find((i) => i.label === '打开宝箱' && Math.hypot(i.pos.x - f.x, i.pos.z - f.z) < 1);
      out.chestLocked = !!ch && !ch.cond();
      for (const m of sq.members) if (m.alive) W.killEnemy(m);
      out.cleared = g.Q.camps.f1 === true && !!ch && ch.cond();
    }
    return out;
  });
  for (const [k, name] of [['lazy', 'nothing new is built at the start'], ['door', 'a new trial builds its doorway nearby'], ['duelFoes', 'a duel trial sends out its foes'], ['duelOrb', 'beating them shows the core'], ['dropped', 'the doorway goes again far away'], ['burn', 'a burn trial: barricades and peppers'], ['chasm', 'a chasm builds nearby'], ['inDark', 'jumping in reaches the dark layer'], ['onFloor', 'the dark floor holds the hero'], ['fogNear', 'the dark is dark'], ['root', 'a root wakes'], ['fogLifts', 'a lit root lifts the dark'], ['back', 'a lit root leads back up and the dark floor goes'], ['seedStack', '星籽 on a stone stack'], ['rockHolds', 'a seed rock takes two swings'], ['seedRock', '星籽 inside a rock'], ['fort', 'a camp builds with its squad and tower archer'], ['called', 'one foe waking calls the squad'], ['cleared', 'clearing the camp unlocks its chest']]) check(name, k === 'duelFoes' ? st2[k] === 3 : !!st2[k], JSON.stringify(st2));
  check('the dark layer has its foes', st2.darkFoes === 11, JSON.stringify(st2));

  // stage 3: 砚秋's arc with 渊瞳 and the companion 砾, 铁弦's bounty with 岩冠巨像, 鸣姨's bell shards and 翎
  const st3 = await page.evaluate(async () => {
    const g = window.__game, P = g.P, Q = g.Q, W = g.world2, T3 = g.story3, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const go = (x, z) => { P.pos.set(x, g.terrainH(x, z) + 0.2, z); P.vel.set(0, 0, 0); P.hp = P.maxHp; W.updateFrontier(1, 0); };
    const built = (id) => !!W.zones.find((z) => z.id === id)?.built;
    const clearDlg = () => { g.dlg.q = []; g.dlg.open = false; document.querySelector('#dialog').classList.add('hide'); };
    // talk to someone and go through the whole conversation, taking the first answer
    const talk = (name) => {
      const it = g.interactables.find((i) => i.label === '与' + name + '交谈'); if (!it) return false; it.act();
      for (let n = 0; n < 40 && g.dlg.open; n++) { const b = document.querySelector('#dialog .ch .btn'); if (g.dlg.cur?.c && b) b.click(); else { g.dlg.typing = g.dlg.full.length; T3.dlgAdvance(); } }
      return !g.dlg.open;
    };
    const bar = () => document.querySelector('#bossbar'), barOn = (nm) => !bar().classList.contains('hide') && bar().firstChild.nodeValue.includes(nm);
    const N = Object.fromEntries(Object.entries(T3.people).map(([k, n]) => [k, n]));
    out.lazy = !!N.yan && !built('npc-yan') && !built('npc-tie') && !built('npc-ming') && !T3.comp.g;
    // 砚秋: take the arc, come back with three roots lit, 砾 joins
    go(N.yan.pos.x, N.yan.pos.z + 3);
    out.yanBuilt = built('npc-yan') && g.interactables.some((i) => i.label === '与砚秋交谈');
    out.arc1 = talk('砚秋') && Q.arc === 1;
    for (let i = 0; i < 3; i++) Q.roots[i] = true;
    out.arc2 = talk('砚秋') && Q.arc === 2 && Q.comp.li && Q.compOn === 'li';
    T3.updateQuests(0.016); out.li = !!T3.comp.g?.visible;
    // 砾 throws stones at a foe nearby
    const foe = g.enemies.find((e) => e.type === 'mist' && !e.shrine && !e.squad);
    foe.alive = true; foe.m.visible = true; foe.hp = foe.maxHp; foe.pos.set(P.pos.x + 6, P.pos.y, P.pos.z); foe.state = 'idle';
    T3.comp.atk = 0; for (let i = 0; i < 30; i++) { foe.pos.set(P.pos.x + 6, P.pos.y, P.pos.z); P.hp = P.maxHp; T3.updateQuests(0.05); }
    out.liHits = foe.hp < foe.maxHp;
    T3.comp.cd = 0; out.liSkill = g.fn.compSkill() && T3.comp.dash > 0 && T3.comp.cd > 0;
    // 渊瞳 in the dark layer: wakes in its hall, an arrow in the open eye drops it, blows then land in full
    const c = W.CHASMS[0]; go(c.x + 3, c.z + 3); g.fn.enterDark(c); await wait(1500); clearDlg();
    const OX = W.DARK.start.x - c.x, AB = T3.BOSSES.abyss;
    P.pos.set(OX + AB.x, 0.3, AB.z + 12); P.vel.set(0, 0, 0); P.hp = P.maxHp; W.updateFrontier(1, 0); T3.updateQuests(0.016); clearDlg();
    const ab = T3.bossOf.abyss;
    out.abyss = !!ab?.alive && barOn('渊瞳') && built('abyss-hall');
    if (ab) {
      ab.t = 5.5; g.scene.updateMatrixWorld();
      const hp0 = ab.hp; W.damageEnemy(ab, 10, P.pos, 6, 'arrow'); out.abyssArmour = hp0 - ab.hp < 5;
      const eye = ab.m.userData.eye.getWorldPosition(ab.pos.clone());
      out.eyeStun = ab.onArrow(ab, eye, 14) === true && ab.stun > 0;
      const hp1 = ab.hp; W.damageEnemy(ab, 10, P.pos); out.stunHit = hp1 - ab.hp > 12;
      W.killEnemy(ab); out.abyssDown = Q.arc === 3 && Q.bossDown.abyss === true && bar().classList.contains('hide');
      T3.updateQuests(0.016); out.abyssStays = !ab.alive;
    }
    g.exitShrine(); await wait(1500);
    // back to 砚秋: the arc ends with a blade and a heart
    const hp = P.maxHp; go(N.yan.pos.x, N.yan.pos.z + 3);
    out.arcDone = talk('砚秋') && Q.arc === 4 && P.weapons.includes('rootlight') && P.maxHp === hp + 4;
    await wait(1600); for (let i = 0; i < 6 && !document.querySelector('#story').classList.contains('hide'); i++) document.querySelector('#story').click();
    // 铁弦: two camps, then 岩冠巨像 in its valley; armour holds until an arrow hits the crown
    go(N.tie.pos.x, N.tie.pos.z + 3);
    out.bounty1 = talk('铁弦') && Q.side.bounty === 1;
    Q.camps.f0 = true; Q.camps.f1 = true;
    out.bounty2 = talk('铁弦') && Q.side.bounty === 2;
    const CO = T3.BOSSES.colossus; go(CO.x, CO.z + 14); T3.updateQuests(0.016);
    const co = T3.bossOf.colossus;
    out.colossus = !!co?.alive && barOn('岩冠巨像') && built('colossus-ring');
    if (co) {
      const h0 = co.hp; W.damageEnemy(co, 10, P.pos); out.armour = h0 - co.hp < 5;
      g.scene.updateMatrixWorld(); const crown = co.m.userData.crown.getWorldPosition(co.pos.clone());
      out.kneel = co.onArrow(co, crown, 14) === true && co.kneel > 0;
      const h1 = co.hp; W.damageEnemy(co, 10, P.pos); out.kneelHit = h1 - co.hp > 12;
      W.killEnemy(co); out.colossusDown = Q.side.bounty === 3 && Q.bossDown.colossus === true;
    }
    go(N.tie.pos.x, N.tie.pos.z + 3);
    out.bountyDone = talk('铁弦') && Q.side.bounty === 4 && P.weapons.includes('crag');
    // 鸣姨: three bell shards on the sky islands, then 翎 joins
    go(N.ming.pos.x, N.ming.pos.z + 3);
    out.bell1 = talk('鸣姨') && Q.side.bell === 1;
    for (const id of ['b0', 'b1', 'b2']) {
      const z = W.zones.find((x) => x.id === 'bell-' + id); go(z.x, z.z);
      const s = T3.shards.find((x) => x.b.id === id); if (s) { P.pos.set(s.x, s.y - 0.9, s.z); T3.updateQuests(0.016); }
    }
    out.shards = ['b0', 'b1', 'b2'].every((id) => Q.bellGot[id]);
    go(N.ming.pos.x, N.ming.pos.z + 3);
    out.ling = talk('鸣姨') && Q.side.bell === 3 && Q.comp.ling && Q.compOn === 'ling';
    T3.updateQuests(0.016); T3.comp.cd = 0; const nu = g.updraftsL.length;
    out.gust = g.fn.compSkill() && g.updraftsL.length === nu + 1;
    // the quest tab lists the side quests and swaps companions
    g.openMenu('quest'); const txt = document.querySelector('#mbody').textContent;
    out.log = ['地脉之章', '营寨悬赏', '云阙钟片'].every((t) => txt.includes(t));
    document.querySelector('#mbody [data-comp="li"]')?.click(); out.swap = Q.compOn === 'li';
    document.querySelector('#menu [data-close]')?.click(); document.querySelector('#menu').classList.add('hide');
    for (let i = 0; i < 200; i++) T3.updateQuests(0.05); out.gustGone = g.updraftsL.length === nu;
    // it all survives a save and load
    g.save.saveGame(); g.save.loadGame();
    out.saved = Q.arc === 4 && Q.side.bounty === 4 && Q.side.bell === 3 && Q.compOn === 'li' && Q.bossDown.abyss === true;
    return out;
  });
  for (const [k, name] of [['lazy', 'the new people are not built at the start'], ['yanBuilt', '砚秋 is built nearby'], ['arc1', 'the arc starts'], ['arc2', 'three roots move the arc and 砾 joins'], ['li', '砾 follows the hero'], ['liHits', '砾 throws stones at a foe'], ['liSkill', '砾 charges on G'], ['abyss', '渊瞳 wakes in its hall with its bar'], ['abyssArmour', '渊瞳 shrugs off body hits'], ['eyeStun', 'an arrow in the open eye drops it'], ['stunHit', 'blows land in full while it is down'], ['abyssDown', 'beating it moves the arc'], ['abyssStays', 'it stays down'], ['arcDone', 'the arc ends with its rewards'], ['bounty1', 'the bounty starts'], ['bounty2', 'two camps wake 岩冠巨像'], ['colossus', '岩冠巨像 wakes in its valley'], ['armour', 'its armour holds'], ['kneel', 'an arrow in the crown makes it kneel'], ['kneelHit', 'blows land in full while it kneels'], ['colossusDown', 'beating it moves the bounty'], ['bountyDone', 'the bounty pays out'], ['bell1', 'the bell quest starts'], ['shards', 'three bell shards picked up on the islands'], ['ling', '翎 joins'], ['gust', '翎 raises a wind column on G'], ['log', 'the quest tab lists the side quests'], ['swap', 'companions swap from the quest tab'], ['gustGone', 'the wind column goes again'], ['saved', 'stage 3 progress survives save and load']]) check('stage 3: ' + name, !!st3[k], JSON.stringify(st3));

  // stage 4: weather (rain, storm, snow), lightning, music pieces, the clock, map pins and settings
  const st4 = await page.evaluate(async () => {
    const g = window.__game, P = g.P, Q = g.Q, X = g.wx, out = {};
    if (g.world2.inShrine()) g.exitShrine();
    document.querySelector('#menu').classList.add('hide');
    P.pos.set(-40, g.terrainH(-40, 150) + 0.2, 150); P.vel.set(0, 0, 0); P.state = 'ground'; P.hp = P.maxHp; g.dayNight.t = 0.4;
    const step = (n = 8, dt = 0.25) => { X.audio.combat = false; X.audio.mood = null; for (let i = 0; i < n; i++) X.update(dt); };
    step(4); out.clock = /\d\d:\d\d/.test(document.querySelector('#wxclock').textContent);
    // rain: the streaks show, the sky closes in, dry grass will not catch
    X.force('rain'); step();
    const m = X.mesh(); out.rain = !!m.rain && m.rain.visible && X.cur.rain > 0.5 && X.sky().cover.value > 0.7;
    out.rainHud = document.querySelector('#wxclock').textContent.includes('雨');
    const spots = []; for (let i = 0; i < 40; i++) { const a = i * 2.4, r = 8 + i; spots.push([P.pos.x + Math.cos(a) * r, P.pos.z + Math.sin(a) * r]); }
    out.noCatch = spots.every(([x, z]) => !g.igniteGrass(x, z));
    out.rainPiece = X.piece() === 'rain';
    // settings: weather effects off hides the streaks, on brings them back
    g.openMenu('sys'); document.querySelector('[data-wf="0"]').click(); step(1); out.fxOff = !X.mesh().rain.visible;
    document.querySelector('#menu [data-wf="1"]').click(); step(1); out.fxOn = X.mesh().rain.visible;
    out.sliders = !!document.querySelector('#mvol') && !!document.querySelector('#fvol');
    document.querySelector('#menu').classList.add('hide');
    // clear again: grass catches somewhere nearby
    X.force('clear'); step(12); out.clear = !X.mesh().rain.visible && X.cur.rain < 0.05;
    out.catches = spots.some(([x, z]) => !!g.igniteGrass(x, z));
    // storm: lightning hurts a foe and the hero where it lands
    X.force('storm'); step(); out.storm = X.piece() === 'storm' && X.sky().grey.value > 0.3;
    const foe = g.enemies.find((e) => e.type === 'mist' && !e.shrine && !e.squad && !e.d.boss);
    foe.alive = true; foe.m.visible = true; foe.hp = foe.maxHp; foe.pos.set(P.pos.x + 30, g.terrainH(P.pos.x + 30, P.pos.z) + 0.5, P.pos.z);
    X.strike(P.pos.x + 30, P.pos.z); out.boltFoe = foe.hp < foe.maxHp || !foe.alive;
    out.boltMesh = !!X.mesh().bolt?.visible && X.sky().flash.value >= 0;
    const hp = P.hp; P.hurtT = 0; X.strike(P.pos.x + 1, P.pos.z); out.boltHero = P.hp < hp; P.hp = P.maxHp;
    step(4); out.boltGone = !X.mesh().bolt.visible;
    // snow falls as flakes, not streaks
    X.force('snow'); step(); out.snow = !!X.mesh().flakes?.visible && !X.mesh().rain.visible;
    X.force(null); step(12);
    // map: a tap puts a pin, the zoom shows a part, a second tap removes it, the forecast is under the map
    Q.pins.length = 0; g.openMenu('map');
    const tap = (fx, fy) => { const c = document.querySelector('#mapc'), r = c.getBoundingClientRect(); c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * fx, clientY: r.top + r.height * fy })); };
    out.forecast = document.querySelector('.wxline').textContent.includes('分钟后');
    document.querySelector('[data-pc="3"]').click(); tap(0.3, 0.6); out.pin = Q.pins.length === 1 && Q.pins[0].c === 3;
    tap(0.3, 0.6); out.unpin = Q.pins.length === 0;
    document.querySelector('#mzoom').click(); out.zoom = document.querySelector('#mzoom').textContent === '全图';
    tap(0.5, 0.5); const pz = Q.pins[0]; out.zoomPin = Q.pins.length === 1 && Math.hypot(pz.x - P.pos.x, pz.z - P.pos.z) < 40; // the zoomed map is centred on the hero
    document.querySelector('#mzoom').click();
    Q.pins[0].x = Math.round(P.pos.x - Math.sin(g.cam.yaw) * 60); Q.pins[0].z = Math.round(P.pos.z - Math.cos(g.cam.yaw) * 60); // straight ahead on the compass
    document.querySelector('#menu').classList.add('hide');
    // the HUD redraws every 0.1 s of game time, which can take many slow frames in CI, so wait for it
    const pinShown = () => [...document.querySelectorAll('#compass span')].some((sp) => sp.textContent === '●' && sp.style.color);
    for (let i = 0; i < 40 && !pinShown(); i++) await new Promise((r) => setTimeout(r, 150));
    out.compass = pinShown();
    if (!out.compass) out.compassHtml = document.querySelector('#compass').innerHTML.slice(0, 300) + ` yaw=${g.cam.yaw} pin=${JSON.stringify(Q.pins[0])} hero=${P.pos.x.toFixed(1)},${P.pos.z.toFixed(1)}`;
    // pins and the weather clock survive a save
    const wx = JSON.stringify(Q.wx); g.save.saveGame(); Q.pins.length = 0; g.save.loadGame();
    out.saved = Q.pins.length === 1 && Q.pins[0].c === 3 && JSON.stringify(Q.wx) === wx;
    Q.pins.length = 0; X.force('clear');
    return out;
  });
  for (const [k, name] of [['clock', 'the HUD shows the time'], ['rain', 'rain falls and the sky closes in'], ['rainHud', 'the HUD names the weather'], ['noCatch', 'dry grass will not catch in rain'], ['rainPiece', 'the music turns to the rain piece'], ['fxOff', 'weather effects can be turned off'], ['fxOn', '…and on again'], ['sliders', 'music and effects volume sliders'], ['clear', 'the rain stops'], ['catches', 'grass catches again once it is dry'], ['storm', 'a storm darkens the sky and changes the music'], ['boltFoe', 'lightning hurts a foe where it lands'], ['boltMesh', 'the bolt shows'], ['boltHero', 'lightning hurts the hero next to it'], ['boltGone', 'the bolt goes again'], ['snow', 'snow falls as flakes'], ['forecast', 'the map shows the forecast'], ['pin', 'a tap on the map puts a pin'], ['unpin', 'a tap on a pin removes it'], ['zoom', 'the map zooms in'], ['zoomPin', 'the zoomed map is centred on the hero'], ['compass', 'pins show on the compass'], ['saved', 'pins and the weather clock survive save and load']]) check('stage 4: ' + name, !!st4[k], JSON.stringify(st4));

  // poses: knees bend forward when walking, and toward the rock (never backwards) when climbing a mountainside
  const kn = await page.evaluate(() => {
    const g = window.__game, P = g.P, B = g.pm.B, V = P.pos.constructor, out = { walk: [], climb: [] };
    const save = { pos: P.pos.clone(), yaw: P.yaw, state: P.state };
    // how far each knee sits off the hip-to-foot line, along dir: > 0 means the knee points that way
    const bend = (dir) => ['L', 'R'].map((L) => {
      const h = B['thigh' + L].getWorldPosition(new V()), k = B['shin' + L].getWorldPosition(new V()), f = B['foot' + L].getWorldPosition(new V());
      const ax = f.sub(h).normalize(), o = k.sub(h); o.addScaledVector(ax, -o.dot(ax)); return o.dot(dir);
    });
    const fwd = () => new V(0, 0, -1).applyQuaternion(g.pm.root.getWorldQuaternion(g.pm.root.quaternion.clone()));
    // walking on the spot at jog speed
    P.state = 'ground'; P.climb = null;
    for (let i = 0; i < 90; i++) { P.vel.set(-Math.sin(P.yaw) * 4, 0, -Math.cos(P.yaw) * 4); g.animatePlayer(1 / 60); g.pm.root.updateMatrixWorld(true); if (i >= 30) out.walk.push(...bend(fwd())); }
    // climbing: the steepest slope near the start
    const grad = (x, z) => [(g.terrainH(x + 0.3, z) - g.terrainH(x - 0.3, z)) / 0.6, (g.terrainH(x, z + 0.3) - g.terrainH(x, z - 0.3)) / 0.6];
    let best = null;
    for (let x = -300; x <= 300 && !(best && best.s > 2); x += 6) for (let z = -300; z <= 300; z += 6) { const [gx, gz] = grad(save.pos.x + x, save.pos.z + z), s = Math.hypot(gx, gz); if (s > 1.3 && (!best || s > best.s)) best = { x: save.pos.x + x, z: save.pos.z + z, s }; }
    out.found = !!best;
    if (best) {
      const [gx, gz] = grad(best.x, best.z), s = Math.hypot(gx, gz);
      P.pos.set(best.x, g.terrainH(best.x, best.z), best.z); P.vel.set(0, 0, 0);
      P.state = 'climb'; P.climb = { kind: 'terrain', nx: -gx / s, nz: -gz / s, c: null }; P.yaw = Math.atan2(-gx, -gz);
      for (let i = 0; i < 90; i++) {
        P.pos.x += (gx / s) * 0.012; P.pos.z += (gz / s) * 0.012; P.pos.y = g.terrainH(P.pos.x, P.pos.z); // creep uphill so the hands and feet take turns
        g.animatePlayer(1 / 60); g.pm.root.updateMatrixWorld(true);
        const [hx, hz] = grad(P.pos.x, P.pos.z), N = new V(-hx, 1, -hz).normalize(); // outward normal of the rock
        if (i >= 30) out.climb.push(...bend(N.negate()));
      }
    }
    P.state = save.state === 'climb' ? 'ground' : save.state; P.climb = null; P.pos.copy(save.pos); P.yaw = save.yaw; P.vel.set(0, 0, 0);
    const r = (a) => a.length ? [Math.min(...a), Math.max(...a)].map((v) => +v.toFixed(3)) : null;
    return { found: out.found, walk: r(out.walk), climb: r(out.climb) };
  });
  check('walking: knees bend forward', kn.walk && kn.walk[0] > -0.03 && kn.walk[1] > 0.03, JSON.stringify(kn));
  check('climbing a slope: knees bend toward the rock, not backwards', kn.found && kn.climb && kn.climb[0] > 0 && kn.climb[1] > 0.05, JSON.stringify(kn));

  // save format v2: an old v1 save loads, is rewritten as v2, and the v1 copy stays as a backup
  const sv = await page.evaluate(() => {
    const g = window.__game, P = g.P;
    const v1 = { p: { pos: [P.pos.x + 2, P.pos.y, P.pos.z], hp: 7, maxHp: 12, maxSt: 120, inv: { apple: 4 }, foods: [], arrows: 17, weapons: ['travel', 'gale'], weapon: 'gale', abil: [true, false, false], sel: 0 }, q: JSON.parse(JSON.stringify(g.Q)), t: 0.42 };
    v1.q.shrines = v1.q.shrines.map((x, i) => i === 0);
    localStorage.clear(); localStorage.setItem('tianzhou_echo_save_v1', JSON.stringify(v1));
    const ok = g.save.loadGame();
    let v2 = null; try { v2 = JSON.parse(localStorage.getItem('tianzhou_echo_save_v2')); } catch (_) {}
    return { ok, v2: !!v2 && v2.v === 2, kept: !!localStorage.getItem('tianzhou_echo_save_v1'), hp: P.hp, arrows: P.arrows, weapon: P.weapon, apple: P.inv.apple, shrine0: g.Q.shrines[0] };
  });
  check('v1 save migrates to v2', sv.ok && sv.v2 && sv.kept && sv.hp === 7 && sv.arrows === 17 && sv.weapon === 'gale' && sv.apple === 4 && sv.shrine0, JSON.stringify(sv));
} catch (e) {
  check('run', false, e.stack || e.message);
} finally {
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close(); await (server.close?.() ?? server.httpServer?.close());
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
