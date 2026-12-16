// Touch test: a phone (touch buttons, rotation) and a touchscreen laptop (mouse <-> touch switching).
// Usage: node tests/touch.mjs [--dist] [--url=https://host/path/ (test a deployed copy)] [--gpu]
import { chromium, devices } from 'playwright';
import { createServer, preview } from 'vite';

const useDist = process.argv.includes('--dist'), remote = process.argv.find((a) => a.startsWith('--url='))?.slice(6);
const server = remote ? null : useDist ? await preview({ preview: { port: 0 }, logLevel: 'error' }) : await createServer({ server: { port: 0 }, logLevel: 'error' });
if (server && !useDist) await server.listen();
const url = remote || server.resolvedUrls.local[0] + 'index.html';
const gl = process.argv.includes('--gpu') ? ['--use-angle=d3d11', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const launch = (channel) => chromium.launch({ channel, args: [...gl, '--ignore-gpu-blocklist'] });
const browser = await launch(process.env.PW_CHANNEL || 'chrome').catch(() => launch('msedge')).catch(() => launch(undefined));

let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? '✓' : '✗'} ${name}${extra ? '  ' + extra : ''}`); if (!ok) failed++; };

async function open(ctxOpts) {
  const ctx = await browser.newContext(ctxOpts), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // the frame loop catches update errors and logs them (so the screen keeps drawing); count those too
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) errors.push('console: ' + m.text()); });
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 240000 });
  const vp = page.viewportSize();
  const tapOrClick = (x, y) => (ctxOpts.isMobile ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
  await (ctxOpts.isMobile ? page.tap('#bnew') : page.click('#bnew'));
  for (let i = 0; i < 40 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await tapOrClick(vp.width / 2, vp.height / 2); await page.waitForTimeout(300); }
  const closeDlg = () => page.evaluate(async () => { const g = window.__game; for (let i = 0; g.dlg.open && i < 100; i++) { g.dlg.q = []; document.querySelector('#dialog').click(); await new Promise((r) => setTimeout(r, 50)); } });
  await closeDlg();
  // warm-up: the first gameplay frames wait for shader compiles (slow on software GL)
  await page.waitForFunction(() => { const g = window.__game; g._f0 ??= g.renderer.info.render.frame; return g.renderer.info.render.frame - g._f0 >= 3; }, null, { timeout: 60000 });
  // the game is alive when frames keep coming (software GL in CI renders a few frames a second, and none while the first shaders compile) and no error was thrown since the last look
  const alive = async () => { const f = await page.evaluate(async () => { const g = window.__game, f0 = g.renderer.info.render.frame, t0 = performance.now(); while (g.renderer.info.render.frame - f0 < 2 && performance.now() - t0 < 10000) await new Promise((r) => setTimeout(r, 200)); return g.renderer.info.render.frame - f0; }); const e = errors.splice(0); return { ok: f > 0 && !e.length, info: `${f} frames${e.length ? ', error: ' + e[0] : ''}` }; };
  const btn = (label) => page.evaluate((label) => { const b = [...document.querySelectorAll('#tc .tb')].find((x) => x.textContent === label); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, label);
  const tapBtn = async (label) => { await closeDlg(); const p = await btn(label); // hint dialogs pop up now and then; a tap would only advance them
    if (!p) throw new Error('no touch button ' + label); await page.touchscreen.tap(p.x, p.y); await page.waitForTimeout(150); };
  // every touch button shown at once (hidden and folded ones included): no two may overlap, and above 攻 the
  // right edge strip stays free, since Android draws its own floating buttons there (e.g. the rotate suggestion)
  const layout = () => page.evaluate(() => {
    const st = document.createElement('style'); st.textContent = '#tc{display:block!important}#tc .tb,#tc .tb.hide{display:grid!important;transform:none!important}'; document.head.appendChild(st);
    const W = document.querySelector('#tc').getBoundingClientRect().right;
    const bs = [...document.querySelectorAll('#tc .tb')].map((b) => ({ k: b.textContent, r: b.getBoundingClientRect(), top: b.classList.contains('top') }));
    st.remove();
    const bad = [];
    for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) { const a = bs[i].r, b = bs[j].r; if (a.left < b.right + 2 && b.left < a.right + 2 && a.top < b.bottom + 2 && b.top < a.bottom + 2) bad.push(bs[i].k + '×' + bs[j].k); }
    for (const b of bs) if (!b.top && b.k !== '攻' && W - b.r.right < 60) bad.push(b.k + ' at the right edge');
    return bad;
  });
  const state = () => page.evaluate(() => ({ touchUI: document.body.classList.contains('touch'), tcShown: !document.querySelector('#tc')?.classList.contains('hide'), locked: !!document.pointerLockElement, yaw: window.__game.cam.yaw, aim: window.__game.P.aim }));
  return { ctx, page, vp, alive, tapBtn, state, layout };
}

try {
  // ---- phone ----
  {
    const { ctx, page, vp, alive, tapBtn, state, layout } = await open({ ...devices['Pixel 7'] });
    let a = await alive(); check('phone: game runs with touch controls', a.ok && (await state()).tcShown, a.info);
    let bad = await layout(); check('phone: touch buttons apart (portrait)', !bad.length, bad.join(', '));
    for (let i = 0; i < 3; i++) await tapBtn('攻');
    a = await alive(); check('phone: 攻 button', a.ok, a.info);
    await tapBtn('弓'); const aimed = await page.waitForFunction(() => window.__game.P.aim, null, { timeout: 8000 }).then(() => true, () => false); await tapBtn('攻'); a = await alive(); await tapBtn('弓');
    check('phone: 弓 button aims and shoots', a.ok && aimed, a.info + (aimed ? '' : ', not aiming'));
    await page.setViewportSize({ width: vp.height, height: vp.width }); a = await alive(); check('phone: rotate to landscape', a.ok, a.info);
    bad = await layout(); check('phone: touch buttons apart (landscape)', !bad.length, bad.join(', '));
    await page.setViewportSize(vp); a = await alive(); check('phone: rotate back', a.ok, a.info);
    await tapBtn('☰'); await tapBtn('横'); a = await alive(); check('phone: 横 button', a.ok, a.info);
    await ctx.close();
  }
  // ---- touchscreen laptop: fine pointer, but touch events exist ----
  {
    const { ctx, page, alive, state } = await open({ viewport: { width: 1280, height: 720 }, hasTouch: true });
    // Playwright's hasTouch also makes the pointer coarse, so the page starts in touch mode here; a mouse click must hand control back
    await page.mouse.click(900, 360); await page.waitForTimeout(300);
    let s = await state(); check('laptop: mouse click switches to mouse controls', !s.touchUI && !s.tcShown && s.locked, JSON.stringify(s));
    const y0 = s.yaw; for (let i = 0; i < 10; i++) { await page.mouse.move(900 + i * 25, 360); await page.waitForTimeout(30); }
    let a = await alive(); s = await state(); check('laptop: mouse turns the camera', a.ok && Math.abs(s.yaw - y0) > 0.05, a.info);
    await page.touchscreen.tap(900, 300); await page.waitForTimeout(300); s = await state();
    check('laptop: touch switches back to touch controls', s.touchUI && s.tcShown && !s.locked && !(await page.$eval('#menu', (m) => !m.classList.contains('hide'))), JSON.stringify(s));
    await page.mouse.click(900, 360); await page.waitForTimeout(300); s = await state(); a = await alive();
    check('laptop: and back to the mouse', a.ok && !s.touchUI && s.locked, a.info);
    await ctx.close();
  }
} catch (e) { check('touch test ran', false, e.message); }
await browser.close(); if (server) await server.close();
console.log(failed ? `\n${failed} check(s) failed` : '\nall touch checks passed');
process.exit(failed ? 1 : 0);
