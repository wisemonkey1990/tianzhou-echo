// Story test: plays the main story from a new game to the ending in headless Chromium.
//   stage 1  talk to 墨衡 in the village                        Q.main 0 → 1
//   stage 2  clear the four main trials (光索 构筑 风铃 战)      Q.main 1 → 2
//            halfway through, reload the page and continue from the save
//   stage 3  ride the 天风之柱 updraft and glide onto 天轴之冠
//   stage 4  defeat 蚀心 and click through the ending            Q.main 2 → 3
//   then reload once more and check the finished save loads.
// Drawing is switched off (the smoke test covers it) so the game loop runs at full speed.
// The test moves the player between places directly, presses E to interact, swings the sword
// through the normal input path, and keeps the player's hearts full during fights: it checks that
// the story can be completed in order, not how hard the fights are.
// Usage: node tests/story.mjs            (starts a Vite dev server)
//        node tests/story.mjs --dist     (serves the production build in dist/)
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';

const useDist = process.argv.includes('--dist');
const server = useDist ? await preview({ preview: { port: 0 }, logLevel: 'error' }) : await createServer({ server: { port: 0 }, logLevel: 'error' });
if (!useDist) await server.listen();
const url = server.resolvedUrls.local[0] + 'index.html';

const launch = (channel) => chromium.launch({ channel, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const browser = await launch(process.env.PW_CHANNEL || 'chrome').catch(() => launch('msedge')).catch(() => launch(undefined));
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('console: ' + m.text()); });
page.on('response', (r) => { if (r.status() >= 400 && !r.url().endsWith('/favicon.ico')) errors.push(`HTTP ${r.status()} ${r.url()}`); });

// helpers that run inside the page; re-installed on every load
await page.addInitScript(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (s) => document.querySelector(s);
  let god = 0;
  window.__story = {
    wait,
    // stand on an interactable (NPC, shrine door, orb) whose prompt contains `label`
    goTo(label) {
      const g = window.__game, it = g.interactables.find((i) => i.label.includes(label) && (!i.cond || i.cond()));
      if (!it) throw new Error('nothing to interact with: ' + label);
      g.P.pos.copy(it.pos); g.P.pos.y += 0.7; g.P.vel.set(0, 0, 0); g.P.state = 'air'; g.P.lastSafe.copy(it.pos);
      g.sim(40, 1 / 60); // drop onto whatever is underfoot
      return g.P.state === 'ground';
    },
    closeMenus() { for (const id of ['#menu', '#cook']) if (!$(id).classList.contains('hide')) $(id + ' [data-close]').click(); },
    // click through the open dialogue, picking choice `pick` whenever a line offers choices
    async clearDialog(pick = 0) {
      const g = window.__game, lines = []; let last = null;
      for (let i = 0; i < 400 && g.dlg.open; i++) {
        if (g.dlg.cur !== last) { last = g.dlg.cur; lines.push(last.t); }
        const bs = document.querySelectorAll('#dialog .ch .btn');
        if (bs.length) bs[Math.min(pick, bs.length - 1)].click(); else $('#dialog').click();
        await wait(25);
      }
      return lines;
    },
    // click through a full-screen story card sequence
    async clearStory() {
      const lines = [];
      for (let i = 0; i < 40 && !$('#story').classList.contains('hide'); i++) { lines.push($('#story p').innerText); $('#story').click(); await wait(60); }
      return lines;
    },
    toasts: () => [...document.querySelectorAll('#toasts > div')].map((d) => d.textContent),
    // keep hearts full during fights; the test checks story progress, not difficulty
    god(on) { clearInterval(god); if (on) god = setInterval(() => { const P = window.__game?.P; if (P && P.state !== 'dead') P.hp = P.maxHp; }, 50); },
    // one sword swing through the real input path (mouse button on the canvas), simulated at 60 fps
    swing() {
      const g = window.__game, cv = g.renderer.domElement;
      cv.dispatchEvent(new MouseEvent('mousedown', { button: 0, bubbles: true }));
      g.sim(2, 1 / 60); dispatchEvent(new MouseEvent('mouseup', { button: 0 })); g.sim(28, 1 / 60);
    },
    // the current save (format v2, see src/game/save-format.js); p and q keep the v1 shape
    save() { try { const d = JSON.parse(localStorage.getItem('tianzhou_echo_save_v2')); return d?.v === 2 ? d : null; } catch (_) { return null; } },
  };
});

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; return ok; };
const must = (name, ok, extra) => { if (!check(name, ok, extra)) throw new Error('stopped after: ' + name); };
const ev = (f, a) => page.evaluate(f, a);
const until = (f, a, ms, what) => page.waitForFunction(f, a, { timeout: ms, polling: 100 }).catch(() => { throw new Error('timed out: ' + what); });
const Q = () => ev(() => JSON.parse(JSON.stringify(window.__game.Q)));

async function boot() {
  await until(() => document.querySelector('#loading')?.textContent === '世界已生成', null, 180000, 'world generation');
  // Software rendering in CI draws well under one frame a second, and the game updates once per frame.
  // Drawing is covered by the smoke test, so skip it here and let the game loop run at full speed.
  await ev(() => { const g = window.__game; g.renderer.render = () => {}; g.perf.userSet = true; });
}
// walk up to something and press E; `done` says when the interaction took effect
async function interact(label, done, what) {
  for (let i = 0; i < 5; i++) {
    await ev(() => window.__story.closeMenus());
    const ok = await ev((l) => window.__story.goTo(l), label);
    if (ok === false && i === 4) throw new Error('could not stand next to: ' + label);
    await page.waitForTimeout(150);
    await page.keyboard.press('KeyE');
    try { await until(done, null, 6000, what); return; } catch (_) { /* the frame may have missed the key; try again */ }
  }
  throw new Error('interaction had no effect: ' + what);
}
async function playShrine(id) {
  const s = await ev((i) => ({ name: window.__game.SHRINES[i].name, ox: window.__game.SHRINES[i].ox }), id);
  await interact('进入回响试炼 · ' + s.name, () => window.__game.dlg.open, `enter ${s.name}`);
  const intro = await ev(() => window.__story.clearDialog());
  await until((ox) => window.__game.P.pos.x > ox - 50, s.ox, 5000, `inside ${s.name}`);
  if (id < 3) check(`${s.name}: ability granted on entry`, await ev((i) => window.__game.P.abil[i], id), intro[0] || '');
  else check(`${s.name}: foes appear`, await ev(() => window.__game.enemies.filter((e) => e.shrine === window.__game.SHRINES[3] && e.alive).length === 4), intro[0] || '');
  if (id === 3) { // 战之试: defeat every foe, then the core appears
    const left = await ev(async () => {
      const g = window.__game, st = window.__story, s = g.SHRINES[3];
      const foes = () => g.enemies.filter((e) => e.shrine === s && e.alive);
      for (let i = 0; i < 150 && foes().length; i++) {
        st.closeMenus();
        const e = foes()[0], P = g.P;
        e.pos.set(P.pos.x - Math.sin(P.yaw) * 1.6, P.pos.y, P.pos.z - Math.cos(P.yaw) * 1.6); e.vel.set(0, 0, 0);
        st.swing(); await st.wait(20);
      }
      return foes().length;
    });
    must('战之试: every foe defeated', left === 0, `${left} left`);
    await until(() => window.__game.SHRINES[3].orb.visible, null, 3000, 'core appears');
  }
  await interact('触碰回响之核', () => window.__game.dlg.open, `touch the core in ${s.name}`);
  const reward = await ev(() => window.__story.clearDialog(0)); // first choice: a new heart
  await until((ox) => window.__game.P.pos.x < ox - 500, s.ox, 8000, `back outside after ${s.name}`);
  const q = await Q();
  must(`${s.name}: completed`, q.shrines[id] === true, reward.join(' / '));
}
async function continueFromSave() {
  await page.reload(); await boot();
  must('continue button shown', await ev(() => !document.querySelector('#bcont').classList.contains('hide')));
  await page.click('#bcont');
  await until(() => window.__game && !document.querySelector('#hud').classList.contains('hide'), null, 10000, 'HUD after continue');
  await page.waitForTimeout(500);
}

const t0 = Date.now();
try {
  await page.goto(url); await boot();
  await ev(() => localStorage.clear());
  await page.click('#bnew');
  const intro = await ev(async () => { await window.__story.wait(200); return window.__story.clearStory(); });
  await until(() => !document.querySelector('#hud').classList.contains('hide'), null, 10000, 'HUD after the opening');
  check('opening story shown', intro.length >= 3, `${intro.length} cards`);
  await until(() => window.__game.dlg.open, null, 5000, '萤 greets the player').catch(() => {});
  await ev(() => window.__story.clearDialog());
  must('new game starts at stage 1', (await Q()).main === 0);
  await ev(() => window.__game.wx?.force('clear')); // no lightning or rain in the way of the playthrough

  // stage 1: 墨衡 explains the trials
  await interact('与墨衡交谈', () => window.__game.dlg.open, 'talk to 墨衡');
  const mo = await ev(() => window.__story.clearDialog());
  must('stage 1: 墨衡 sends the player to the trials', (await Q()).main === 1, `${mo.length} lines`);
  check('stage 1: progress saved', (await ev(() => window.__story.save()?.q.main)) === 1);

  // stage 2: the four trials, with a reload halfway
  await ev(() => window.__story.god(true));
  await playShrine(0); await playShrine(1);
  const mid = await ev(() => ({ save: window.__story.save(), maxHp: window.__game.P.maxHp }));
  // 缀合 (ability 3) comes with the first trial
  check('halfway: save holds two trials', mid.save?.q.shrines.slice(0, 4).join() === 'true,true,false,false' && mid.save.p.abil.join() === 'true,true,false,true');
  await continueFromSave();
  const loaded = await ev(() => { const g = window.__game, s1 = g.SHRINES[1]; return { q: g.Q, abil: g.P.abil, maxHp: g.P.maxHp, near: Math.hypot(g.P.pos.x - s1.x, g.P.pos.z - s1.z) }; });
  must('halfway: continue restores the story', loaded.q.main === 1 && loaded.q.shrines.slice(0, 4).join() === 'true,true,false,false' && loaded.abil.join() === 'true,true,false,true',
    JSON.stringify({ main: loaded.q.main, shrines: loaded.q.shrines, abil: loaded.abil }));
  check('halfway: rewards and position restored', loaded.maxHp === mid.maxHp && loaded.near < 20, `maxHp ${loaded.maxHp}/${mid.maxHp}, ${loaded.near.toFixed(1)} m from 构筑之试`);
  await ev(() => window.__story.god(true));
  await playShrine(2); await playShrine(3);
  await until(() => window.__game.dlg.open, null, 5000, '萤 sees the pillar').catch(() => {});
  await ev(() => window.__story.clearDialog());
  const q2 = await Q();
  must('stage 2: all four trials done, 天风之柱 rises', q2.main === 2 && (await ev(() => window.__game.axleDraft.active)), `main ${q2.main}`);

  // stage 3: ride the updraft to the top, then glide onto 天轴之冠
  const flight = await ev(() => {
    const g = window.__game, P = g.P, D = g.axleDraft, C = g.CROWN, out = {};
    P.pos.set(D.x, D.y0 + 1, D.z); P.vel.set(0, 0, 0); P.state = 'air'; g.cam.yaw = 0; P.st = P.maxSt; P.ex = false;
    let f = 0;
    for (; f < 1500 && P.pos.y < D.top - 8; f++) g.sim(1, 1 / 60);
    out.top = +P.pos.y.toFixed(1); out.rise = f;
    g.pressed.add('Space'); g.sim(1, 1 / 60); out.glide = P.state;
    for (f = 0; f < 3000 && P.state !== 'ground'; f++) {
      g.keys.delete('KeyW'); g.keys.delete('KeyS');
      if (P.pos.z > C.z + 8) g.keys.add('KeyW'); else if (P.pos.z < C.z - 8) g.keys.add('KeyS');
      g.sim(1, 1 / 60);
    }
    g.keys.delete('KeyW'); g.keys.delete('KeyS');
    out.landed = P.state; out.pos = P.pos.toArray().map((v) => +v.toFixed(1)); out.onCrown = Math.hypot(P.pos.x - C.x, P.pos.z - C.z) < C.r && P.pos.y > C.y - 0.5;
    return out;
  });
  check('stage 3: updraft lifts the player', flight.top > 250, `y ${flight.top} after ${flight.rise} frames`);
  must('stage 3: glide lands on 天轴之冠', flight.onCrown && flight.landed === 'ground', JSON.stringify(flight));

  // stage 4: 蚀心 wakes when the player arrives; stun it (as an arrow to the open eye does) and strike while it is down
  await until(() => window.__game.boss.active, null, 15000, '蚀心 wakes');
  await until(() => window.__game.dlg.open, null, 3000, '萤 warns about 蚀心').catch(() => {});
  await ev(() => window.__story.clearDialog());
  const fight = await ev(async () => {
    const g = window.__game, st = window.__story, B = g.boss, P = g.P, C = g.CROWN; let rounds = 0;
    const ground = P.pos.y;
    for (; rounds < 25 && B.alive; rounds++) {
      st.closeMenus(); await st.clearDialog();
      B.stunHit(); // it sinks to the ground while stunned
      for (let t = 0; t < 60 && B.core.position.y > C.y + 5.5; t++) await st.wait(100);
      const c = B.core.position;
      P.pos.set(c.x, ground, c.z + 2.5); P.vel.set(0, 0, 0); P.state = 'ground'; P.yaw = 0;
      for (let i = 0; i < 12 && B.alive && B.stun > 0; i++) st.swing();
      await st.wait(50);
    }
    return { rounds, hp: B.hp, alive: B.alive };
  });
  must('stage 4: 蚀心 defeated', !fight.alive, `${fight.rounds} rounds, hp ${Math.round(fight.hp)}`);
  await ev(() => window.__story.god(false));
  await until(() => !document.querySelector('#story').classList.contains('hide'), null, 10000, 'ending story');
  const ending = await ev(() => window.__story.clearStory());
  const q3 = await Q();
  must('stage 4: ending reached', q3.main === 3 && ending.some((l) => l.includes('感谢游玩')), `${ending.length} cards`);
  await page.waitForTimeout(300);
  check('free play after the ending', (await ev(() => window.__story.toasts())).some((t) => t.includes('继续自由探索')));

  // the finished save loads
  await continueFromSave();
  const fin = await ev(() => { const g = window.__game; return { main: g.Q.main, boss: g.boss.alive, axle: g.axleDraft.active, shrines: g.Q.shrines.slice(0, 4).join(), maxHp: g.P.maxHp }; });
  check('finished save loads', fin.main === 3 && !fin.boss && fin.axle && fin.shrines === 'true,true,true,true', JSON.stringify(fin));
} catch (e) {
  check('run', false, e.stack || e.message);
} finally {
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close(); await (server.close?.() ?? server.httpServer?.close());
}
console.log(`\n${failed ? failed + ' check(s) failed' : 'story playthrough passed'} in ${((Date.now() - t0) / 1000).toFixed(0)}s`);
process.exit(failed ? 1 : 0);
