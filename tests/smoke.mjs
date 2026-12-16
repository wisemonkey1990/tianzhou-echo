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
    out.ability = !!g.P.abil[0];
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
  check('shrine grants ability', r.ability);
  check('menus open', r.menu);
  check('cooking panel opens', r.cook);
  check('frames render', r.frames > 0 && r.calls > 0, `${r.frames} frames/5s, ${r.calls} calls, ${r.tris} tris`);
} catch (e) {
  check('run', false, e.stack || e.message);
} finally {
  check('no page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
  await browser.close(); await (server.close?.() ?? server.httpServer?.close());
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
