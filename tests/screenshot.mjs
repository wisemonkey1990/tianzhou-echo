// Screenshot helper: starts a new game, runs forward for 6s and saves a screenshot.
// Usage: node tests/screenshot.mjs [out.png] [--at=x,z,yaw] [--still]  (--at teleports the hero; --still: don't run)
import { chromium } from 'playwright';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 0 }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(server.resolvedUrls.local[0] + 'index.html');
await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 180000 });
{ const a = process.argv.find((x) => x.startsWith('--at=')); if (a) await page.evaluate((v) => (window.__at = v), a.slice(5).split(',').map(Number)); if (process.argv.includes('--still')) await page.evaluate(() => (window.__still = true)); }
await page.click('#bnew');
for (let i = 0; i < 30 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.mouse.click(480, 270); await page.waitForTimeout(300); }
await page.evaluate(async () => { const g = window.__game; while (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); await new Promise((r) => setTimeout(r, 50)); } const at = window.__at; if (at) { g.P.pos.set(at[0], g.terrainH(at[0], at[1]) + 0.2, at[1]); g.P.vel.set(0, 0, 0); g.P.yaw = at[2] || 0; g.cam.yaw = at[2] || 0; g.cam.pitch = 0.18; }
  if (!window.__still) { g.keys.add('KeyW'); g.keys.add('ShiftLeft'); } });
// keep dialogs closed (the intro can pop up a moment later) so the hero keeps updating
for (let i = 0; i < 30; i++) { await page.evaluate(() => { const g = window.__game; if (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); } }); await page.waitForTimeout(200); }
await page.screenshot({ path: (process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2] : 'test-results/run.png') });
await browser.close(); await server.close();
