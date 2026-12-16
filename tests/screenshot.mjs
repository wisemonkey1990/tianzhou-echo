// Screenshot helper: starts a new game, runs forward for 6s and saves a screenshot.
// Usage: node tests/screenshot.mjs [out.png]
import { chromium } from 'playwright';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 0 }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(server.resolvedUrls.local[0] + 'index.html');
await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 180000 });
await page.click('#bnew');
for (let i = 0; i < 30 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.mouse.click(480, 270); await page.waitForTimeout(300); }
await page.evaluate(async () => { const g = window.__game; while (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); await new Promise((r) => setTimeout(r, 50)); } g.keys.add('KeyW'); g.keys.add('ShiftLeft'); });
await page.waitForTimeout(6000);
await page.screenshot({ path: process.argv[2] || 'test-results/run.png' });
await browser.close(); await server.close();
