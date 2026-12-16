// Mobile performance: plays the game as a phone (Pixel 7 in landscape, touch, slowed CPU) and reports
// where a frame's time goes: frame times, draw calls, triangles, texture memory, GL calls, CPU profile.
// Usage: node tests/mobile-perf.mjs [--dist] [--cpu=4] [--profile] [--gpu]
//   --cpu=N     slow the page's CPU down N times (Chrome DevTools throttling; default 4, a mid-range phone)
//   --profile   add a 5 s CPU profile (function names are only readable without --dist)
//   --gpu       real GPU instead of SwiftShader (SwiftShader, the default, runs on the CPU: its frame
//               times stand in for GPU cost and scale with pixels shaded, which is what a phone GPU pays)
// Prints one JSON object. Software GL makes absolute frame times slow; compare runs on the same machine.
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith(`--${k}=`)); return a ? a.slice(k.length + 3) : d; };
const useDist = process.argv.includes('--dist'), wantProfile = process.argv.includes('--profile'), cpuRate = +arg('cpu', 4);
const server = useDist ? await preview({ preview: { port: 0 }, logLevel: 'error' }) : await createServer({ server: { port: 0 }, logLevel: 'error' });
if (!useDist) await server.listen();
const gl = process.argv.includes('--gpu') ? ['--use-angle=default', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
const launch = (channel) => chromium.launch({ channel, args: [...gl, '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const browser = await launch(process.env.PW_CHANNEL || 'chrome').catch(() => launch('msedge')).catch(() => launch(undefined));
// Pixel 7 held sideways: 915×412 CSS px, DPR 2.625 (the user's Android phone is 2400×1080)
const ctx = await browser.newContext({
  viewport: { width: 915, height: 412 }, screen: { width: 915, height: 412 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
});
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const out = { cpuThrottle: cpuRate, gl: gl[0] };
const T0 = Date.now(), log = (m) => console.error(`[mobile-perf ${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);

// ---- download size of what a phone fetches (production build only)
if (useDist) {
  const size = (dir, test) => { let raw = 0, gz = 0, files = 0; const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (test(p)) { const b = readFileSync(p); raw += b.length; gz += gzipSync(b, { level: 6 }).length; files++; } } }; walk(dir); return { files, rawKB: Math.round(raw / 1024), gzipKB: Math.round(gz / 1024) }; };
  out.download = { js: size('dist', (p) => p.endsWith('.js')), models: size('dist/assets', (p) => p.endsWith('.json')), html: size('dist', (p) => p.endsWith('.html')) };
}

const t0 = Date.now();
await page.goto(server.resolvedUrls.local[0] + 'index.html');
await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 240000 });
out.loadToTitleS = +((Date.now() - t0) / 1000).toFixed(1); log('title');
await page.evaluate(() => localStorage.clear());
await page.tap('#bnew');
await page.evaluate(() => { window.__game.perf.userSet = true; }); // hold the automatic resolution steps still: every run measures the same pixels
for (let i = 0; i < 40 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.touchscreen.tap(457, 206); await page.waitForTimeout(300); }
await page.evaluate(async () => { const g = window.__game; for (let i = 0; g.dlg.open && i < 100; i++) { g.dlg.q = []; document.querySelector('#dialog').click(); await new Promise((r) => setTimeout(r, 50)); } });
// warm-up: first gameplay frames wait for shader compiles; also hold the automatic quality steps still
// so every run measures the same resolution (a phone would start here, at the touch default)
await page.waitForFunction(() => { const g = window.__game; g._f0 ??= g.renderer.info.render.frame; return g.renderer.info.render.frame - g._f0 >= 5; }, null, { timeout: 120000 });
log('in game');
const cdp = await ctx.newCDPSession(page);
if (cpuRate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpuRate });
await page.waitForTimeout(1500);

log('measuring');
page.on('console', (m) => { if (m.text().startsWith('[mp]')) log(m.text()); });
Object.assign(out, await page.evaluate(async () => {
  const g = window.__game, R = g.renderer, scene = g.scene, o = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const c = R.getContext(); o.drawingBuffer = `${c.drawingBufferWidth}x${c.drawingBufferHeight}`; o.pixelRatio = +R.getPixelRatio().toFixed(3);
  o.touchMode = document.body.classList.contains('touch'); o.shadows = R.shadowMap.enabled && scene.children.some((x) => x.isDirectionalLight && x.castShadow); o.post = !!(g.post() && g.post().enabled);
  o.msaa = c.getContextAttributes().antialias ? c.getParameter(c.SAMPLES) : 0;
  // ---- one frame's draw calls and triangles (low quality draws once per frame, straight to the screen)
  { const calls = {}, tris = {}, orig = R.renderBufferDirect.bind(R);
    R.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) {
      let n = obj, label = ''; while (n && !label) { label = n.name || ''; n = n.parent; }
      const k = (obj.userData.isOutline ? 'outline:' : '') + (obj.isInstancedMesh ? 'instanced:' : '') + mat.type + ' ' + (label || geo.type.replace('Geometry', '') + '#' + geo.attributes.position.count);
      calls[k] = (calls[k] || 0) + 1;
      const idx = geo.index ? geo.index.count : geo.attributes.position.count, inst = obj.isInstancedMesh ? obj.count : geo.isInstancedBufferGeometry ? geo.instanceCount : 1;
      tris[k] = (tris[k] || 0) + Math.round(Math.min(idx, grp ? grp.count : Infinity, geo.drawRange.count) / 3) * inst;
      return orig(cam, sc, geo, mat, obj, grp); };
    await new Promise((r) => requestAnimationFrame(() => { for (const k in calls) { delete calls[k]; delete tris[k]; } requestAnimationFrame(() => requestAnimationFrame(r)); }));
    R.renderBufferDirect = orig;
    const half = (m) => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, Math.round(v / 2)]));
    const C = half(calls), Tr = half(tris);
    o.drawCalls = Object.values(C).reduce((a, b) => a + b, 0); o.triangles = Object.values(Tr).reduce((a, b) => a + b, 0);
    o.trianglesTop = Object.entries(Tr).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}: ${v} tris / ${C[k]} draws`);
    o.drawsTop = Object.entries(C).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => `${k}: ${v}`);
  }
  o.programs = R.info.programs.length; o.geometries = R.info.memory.geometries; o.textures = R.info.memory.textures;
  console.log('[mp] texture memory');
  // ---- texture memory: every texture a material in the scene can sample, plus render targets
  { const seen = new Set(), list = [];
    const bpp = (t) => { const ch = { 1023: 4, 1022: 3, 1028: 1, 1030: 2, 1024: 1, 1025: 1, 1026: 1, 1027: 1 }[t.format] ?? 4; const b = { 1009: 1, 1010: 1, 1015: 4, 1016: 2, 1013: 4, 1014: 4, 1012: 2, 1011: 2 }[t.type] ?? 1; return ch * b; };
    const add = (t, from) => { if (!t || !t.isTexture || seen.has(t)) return; seen.add(t); const im = t.image || {}; const w = im.width || 0, h = im.height || 0, d = im.depth || 1; const mip = t.generateMipmaps && t.minFilter !== 1003 && t.minFilter !== 1006 ? 4 / 3 : 1; list.push({ from, w, h, bytes: Math.round(w * h * d * bpp(t) * mip) }); };
    scene.traverse((n) => { const ms = n.material ? (Array.isArray(n.material) ? n.material : [n.material]) : []; for (const m of ms) { for (const k in m) if (m[k]?.isTexture) add(m[k], (n.name || m.type) + '.' + k); if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v?.isTexture) add(v, (n.name || m.type) + '.' + k); if (Array.isArray(v)) v.forEach((x) => x?.isTexture && add(x, k)); } } });
    const tot = list.reduce((a, b) => a + b.bytes, 0);
    o.textureMB = +(tot / 1048576).toFixed(1); o.texturesTop = list.sort((a, b) => b.bytes - a.bytes).slice(0, 8).map((t) => `${t.from} ${t.w}x${t.h} ${(t.bytes / 1048576).toFixed(2)}MB`);
    const db = c.drawingBufferWidth * c.drawingBufferHeight; o.framebufferMB = +((db * 4 * (1 + Math.max(1, o.msaa)) + db * 4 * Math.max(1, o.msaa)) / 1048576).toFixed(1); }
  console.log('[mp] scene census');
  // ---- scene census
  { let objs = 0, meshes = 0, visMeshes = 0, inst = 0; scene.traverse((n) => { objs++; if (n.isMesh) { meshes++; if (n.isInstancedMesh) inst++; let v = true; for (let p = n; p; p = p.parent) if (!p.visible) { v = false; break; } if (v) visMeshes++; } }); Object.assign(o, { sceneObjects: objs, meshes, visibleMeshes: visMeshes, instancedMeshes: inst }); }
  console.log('[mp] WebGL calls per frame');
  // ---- WebGL calls per frame
  { const cnt = {}, saved = {};
    for (const k in c) if (typeof c[k] === 'function' && k !== 'getError') { saved[k] = c[k]; c[k] = function (...a) { cnt[k] = (cnt[k] || 0) + 1; return saved[k].apply(c, a); }; }
    await new Promise((r) => requestAnimationFrame(() => { for (const k in cnt) delete cnt[k]; requestAnimationFrame(() => requestAnimationFrame(r)); }));
    for (const k in saved) c[k] = saved[k];
    o.glCallsPerFrame = Math.round(Object.values(cnt).reduce((a, b) => a + b, 0) / 2); o.glTop = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => k + ':' + Math.round(v / 2)).join(' '); }
  console.log('[mp] frame timing');
  // ---- where a frame's CPU time goes: whole callback, render() submission, world-matrix update
  { const raf = window.requestAnimationFrame, fr = [], rd = [], mw = [], gaps = []; let prev = 0;
    const origRender = R.render.bind(R), origMW = scene.updateMatrixWorld.bind(scene); let rAcc = 0, mAcc = 0;
    R.render = (...a) => { const t = performance.now(); origRender(...a); rAcc += performance.now() - t; };
    scene.updateMatrixWorld = (...a) => { const t = performance.now(); origMW(...a); mAcc += performance.now() - t; };
    window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); if (prev) gaps.push(a - prev); prev = a; rAcc = 0; mAcc = 0; cb(t); fr.push(performance.now() - a); rd.push(rAcc); mw.push(mAcc); });
    await wait(6000);
    window.requestAnimationFrame = raf; R.render = origRender; scene.updateMatrixWorld = origMW;
    const st = (a) => { const s = [...a].sort((x, y) => x - y); return { median: +s[s.length >> 1].toFixed(2), p90: +s[Math.floor(s.length * 0.9)].toFixed(2) }; };
    o.frames = fr.length; o.fps = +(1000 / st(gaps).median).toFixed(1); o.frameIntervalMs = st(gaps); o.frameCpuMs = st(fr); o.renderCpuMs = st(rd); o.matrixWorldMs = st(mw);
    o.updateCpuMs = +(o.frameCpuMs.median - o.renderCpuMs.median - o.matrixWorldMs.median).toFixed(2); }
  console.log('[mp] GPU cost of one scene ');
  // ---- GPU cost of one scene render (wall time with a pixel read-back so the GPU must finish)
  { const px = new Uint8Array(4), sync = () => c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px);
    const time = (f, n = 4) => { f(); sync(); const t = performance.now(); for (let i = 0; i < n; i++) f(); sync(); return +((performance.now() - t) / n).toFixed(1); };
    const vis = (pred) => { const l = []; scene.traverse((n) => { if (n.visible && pred(n)) { l.push(n); n.visible = false; } }); return () => l.forEach((n) => (n.visible = true)); };
    const b = {}; b.scene = time(() => R.render(scene, g.camera));
    // same frame at half resolution: what's left is vertex work, the difference is pixel shading
    { const pr = R.getPixelRatio(); R.setPixelRatio(pr / 2); b.sceneHalfRes = time(() => R.render(scene, g.camera)); R.setPixelRatio(pr); }
    const parts = { characters: (n) => n.isSkinnedMesh, outlines: (n) => n.isMesh && n.userData.isOutline, grass: (n) => n.isMesh && n.geometry?.isInstancedBufferGeometry, water: (n) => n.isMesh && n.material?.uniforms?.tRefl, instanced: (n) => n.isInstancedMesh, terrain: (n) => n.isMesh && !n.isInstancedMesh && n.material?.type === 'MeshToonMaterial' && [321 * 321, 41 * 41].includes(n.geometry?.attributes?.position?.count), sky: (n) => n.isMesh && n.renderOrder === -1 };
    for (const [k, p] of Object.entries(parts)) { const undo = vis(p); b['without_' + k] = time(() => R.render(scene, g.camera)); undo(); }
    o.gpuMs = b; }
  o.jsHeapMB = performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(0) : null;
  return o;
}));

log('measured');
if (wantProfile) {
  await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  await cdp.send('Profiler.start'); await page.waitForTimeout(5000);
  const { profile } = await cdp.send('Profiler.stop');
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), dt = {};
  for (let i = 0; i < profile.samples.length; i++) dt[profile.samples[i]] = (dt[profile.samples[i]] || 0) + (profile.timeDeltas[i] || 0);
  const key = (n) => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}`;
  const self = {}, incl = {}; let total = 0;
  const walk = (n, stack) => { let t = (dt[n.id] || 0) / 1000; const k = key(n); self[k] = (self[k] || 0) + t; const fresh = !stack.has(k); if (fresh) stack.add(k); for (const ch of n.children || []) t += walk(byId.get(ch), stack); if (fresh) { stack.delete(k); incl[k] = (incl[k] || 0) + t; } return t; };
  total = walk(profile.nodes[0], new Set());
  const busy = total - (self['(idle) :0'] || 0) - (self['(program) :0'] || 0);
  out.profile = { totalMs: Math.round(total), busyMs: Math.round(busy),
    self: Object.entries(self).filter(([k]) => !/^\((idle|program|root)\)/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / busy * 100).toFixed(1)}% ${k}`),
    inclusive: Object.entries(incl).filter(([k]) => /\/src\/|\.js:/.test(k) && !/three\.module|^\((root|program|idle)\)|^frame |^\(anon\) index/.test(k)).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${(v / busy * 100).toFixed(1)}% ${k}`) };
}
out.errors = errors.slice(0, 5);
console.log(JSON.stringify(out, null, 1));
await browser.close(); await (server.close?.() ?? server.httpServer?.close());
