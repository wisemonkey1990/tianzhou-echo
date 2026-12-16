// temporary: where does a desktop high-quality frame go (SwiftShader)
import { chromium } from 'playwright';
import { preview } from 'vite';
const server = await preview({ preview: { port: 0 }, logLevel: 'error' });
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(server.resolvedUrls.local[0] + 'index.html');
await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 180000 });
await page.evaluate(() => localStorage.clear());
await page.click('#bnew');
for (let i = 0; i < 30 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.mouse.click(640, 360); await page.waitForTimeout(300); }
const r = await page.evaluate(async () => {
  const g = window.__game, R = g.renderer, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  while (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); await wait(50); }
  g.perf.userSet = true; g.setQuality('high'); await wait(3000);
  const zones = g.world2?.zones || [], b0 = zones.reduce((a, z) => a + z.builds, 0);
  const mem0 = { ...R.info.memory }, prog0 = R.info.programs.length;
  const renders = {}, rr = R.render.bind(R);
  R.render = function (s, c) { const t = performance.now(); rr(s, c); const k = c === g.camera ? 'main' : (c.isOrthographicCamera ? 'ortho' : 'other'); (renders[k] ||= []).push(performance.now() - t); };
  const raf = window.requestAnimationFrame, fr = [];
  window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); cb(t); fr.push(performance.now() - a); });
  const frame0 = R.info.render.frame, t0 = performance.now(); await wait(20000); const secs = (performance.now() - t0) / 1000;
  window.requestAnimationFrame = raf; R.render = rr;
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? +s[s.length >> 1].toFixed(1) : null; };
  const sum = (a) => +a.reduce((x, y) => x + y, 0).toFixed(0);
  return { secs: +secs.toFixed(1), frames: fr.length, frameMed: med(fr), frameSum: sum(fr), renders: Object.fromEntries(Object.entries(renders).map(([k, v]) => [k, { n: v.length, med: med(v), sum: sum(v) }])),
    zoneBuilds: zones.reduce((a, z) => a + z.builds, 0) - b0, zonesBuilt: zones.filter((z) => z.built).length,
    mem0, mem1: { ...R.info.memory }, prog0, prog1: R.info.programs.length, hero: [g.P?.pos?.x, g.P?.pos?.z].map((v) => v && +v.toFixed(1)) };
});
console.log(JSON.stringify(r));
await browser.close(); await server.close?.();
