// CPU profile of 5s of gameplay on the real GPU: self time and inclusive time per function.
// Usage: node tests/profile.mjs
import { chromium } from 'playwright';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 0 }, logLevel: 'error' }); await server.listen();
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const page = await b.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(server.resolvedUrls.local[0] + 'index.html');
await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 180000 });
await page.click('#bnew');
for (let i = 0; i < 30 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.mouse.click(640, 360); await page.waitForTimeout(300); }
await page.evaluate(async () => { const g = window.__game; while (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); await new Promise((r) => setTimeout(r, 50)); } g.perf.userSet = true; g.setQuality('high'); });
await page.waitForTimeout(2000);
const cdp = await page.context().newCDPSession(page);
await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
await cdp.send('Profiler.start'); await page.waitForTimeout(5000);
const { profile } = await cdp.send('Profiler.stop');
const self = {}, byId = new Map(profile.nodes.map((n) => [n.id, n]));
const dt = {}; for (let i = 0; i < profile.samples.length; i++) dt[profile.samples[i]] = (dt[profile.samples[i]] || 0) + (profile.timeDeltas[i] || 0);
for (const n of profile.nodes) { const f = n.callFrame; const k = `${f.functionName || '(anon)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; self[k] = (self[k] || 0) + (dt[n.id] || 0) / 1000; }
// inclusive time for a few roots
const incl = {}; const total = (n) => { let t = (dt[n.id] || 0) / 1000; for (const c of n.children || []) t += total(byId.get(c)); const k = (n.callFrame.functionName || '(anon)') + ' ' + n.callFrame.url.split('/').pop() + ':' + (n.callFrame.lineNumber + 1); incl[k] = Math.max(incl[k] || 0, 0) + t; return t; };
total(profile.nodes[0]);
const tot = Object.values(self).reduce((a, b) => a + b, 0);
console.log('total ms', tot.toFixed(0));
console.log('--- self time top 30');
for (const [k, v] of Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(v.toFixed(0).padStart(6), k);
console.log('--- inclusive (game files) top 30');
for (const [k, v] of Object.entries(incl).filter(([k]) => !/three\.module|\(root\)|\(program\)|\(idle\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 30)) console.log(v.toFixed(0).padStart(6), k);
await b.close(); await server.close();
