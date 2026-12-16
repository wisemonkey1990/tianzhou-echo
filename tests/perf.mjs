// Render statistics: shader programs by kind, draw calls by object, CPU time of a frame.
// Usage: node tests/perf.mjs [--dist] [--breakdown] [--keys] [--quality=high|low] [--swiftshader]
import { chromium } from 'playwright';
import { createServer, preview } from 'vite';

const useDist = process.argv.includes('--dist');
const server = useDist ? await preview({ preview: { port: 0 }, logLevel: 'error' }) : await createServer({ server: { port: 0 }, logLevel: 'error' });
if (!useDist) await server.listen();
// real GPU by default (D3D11 via ANGLE on Windows); --swiftshader for the software renderer
const gpuArgs = process.argv.includes('--swiftshader') ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'default'), '--enable-gpu'];
const launch = (channel) => chromium.launch({ channel, args: [...gpuArgs, '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const browser = await launch(process.env.PW_CHANNEL || 'chrome').catch(() => launch('msedge'));
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(server.resolvedUrls.local[0] + 'index.html');
await page.waitForFunction(() => document.querySelector('#loading')?.textContent === '世界已生成', null, { timeout: 180000 });
await page.evaluate(() => localStorage.clear());
await page.click('#bnew');
for (let i = 0; i < 30 && !(await page.$eval('#story', (e) => e.classList.contains('hide'))); i++) { await page.mouse.click(640, 360); await page.waitForTimeout(300); }
{ const q = process.argv.find((a) => a.startsWith('--quality=')); if (q) await page.evaluate((v) => (window.__quality = v), q.slice(10)); }
if (process.argv.includes('--breakdown')) await page.evaluate(() => (window.__breakdown = true));
if (process.argv.includes('--keys')) await page.evaluate(() => (window.__dumpKeys = true));
const r = await page.evaluate(async () => {
  const g = window.__game, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  while (g.dlg.open) { g.dlg.q = []; document.querySelector('#dialog').click(); await wait(50); }
  g.perf.userSet = true; g.setQuality(window.__quality || 'high'); await wait(2000);
  const R = g.renderer, scene = g.scene, out = {};
  // programs
  const progs = {}; for (const p of R.info.programs) progs[p.name] = (progs[p.name] || 0) + 1;
  out.programs = R.info.programs.length; out.programsByName = progs;
  // programs by the material that uses them (type and the nearest named object), so a new program can be traced
  { const owner = new Map();
    scene.traverse((o) => { for (const m of [].concat(o.material || [])) { const ps = R.properties.get(m).programs; if (!ps) continue; let p = o, lab = ''; while (p && !lab) { lab = p.name || ''; p = p.parent; }
      for (const pr of ps.values()) if (!owner.has(pr)) owner.set(pr, m.type + (lab ? ' ' + lab : '')); } });
    // a program with no owner in the scene is named by its kind and the start of its main()
    const gl = R.getContext(), anon = (pr) => { const fs = (pr.fragmentShader && gl.getShaderSource(pr.fragmentShader)) || '', i = fs.lastIndexOf('void main');
      return 'other: ' + ((h) => (/^\d+$/.test(h) ? 'shader' : h.slice(0, 16)))(String(pr.cacheKey).split(',')[0]) + ' | ' + fs.slice(i + 9, i + 90).replace(/\s+/g, ' '); };
    const by = {}; for (const pr of R.info.programs) { const k = owner.get(pr) || anon(pr); by[k] = (by[k] || 0) + 1; } out.programsByOwner = by; }
  if (window.__dumpKeys) { const ks = R.info.programs.map((p) => p.cacheKey); const parts = ks.map((k) => k.split(',')); const n = Math.max(...parts.map((p) => p.length));
    const varying = []; for (let i = 0; i < n; i++) { const vals = new Set(parts.map((p) => p[i])); if (vals.size > 1) varying.push([i, vals.size, [...vals].slice(0, 6).map((v) => String(v).slice(0, 40))]); }
    out.keyFields = n; out.varying = varying; out.heads = Object.entries(ks.reduce((m, k) => { const h = k.split(',')[0].slice(0, 30); m[h] = (m[h] || 0) + 1; return m; }, {})); }
  // draw calls by object: hook renderBufferDirect for one plain render of the scene
  const calls = {}; const orig = R.renderBufferDirect.bind(R);
  R.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) {
    let o = obj, label = '';
    while (o && !label) { label = o.name || ''; o = o.parent; }
    const k = (obj.userData.isOutline ? 'outline:' : '') + (obj.isInstancedMesh ? 'instanced:' : '') + mat.type + (label ? ' ' + label : '');
    calls[k] = (calls[k] || 0) + 1; return orig(cam, sc, geo, mat, obj, grp);
  };
  R.info.autoReset = false; R.info.reset(); R.render(g.scene, g.camera); R.info.autoReset = true;
  R.renderBufferDirect = orig;
  out.callsTotal = Object.values(calls).reduce((a, b) => a + b, 0);
  out.callsTop = Object.entries(calls).sort((a, b) => b[1] - a[1]).slice(0, 25);
  // scene census
  let meshes = 0, outlines = 0, materials = new Set(); scene.traverse((o) => { if (o.isMesh) { meshes++; if (o.userData.isOutline) outlines++; materials.add(o.material); } });
  out.meshes = meshes; out.outlineMeshes = outlines; out.materials = materials.size;
  { const gl = R.getContext(), e = gl.getExtension('WEBGL_debug_renderer_info'); out.gpu = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : '?'; }
  // draws per pass over two frames (reflection runs every other frame)
  { const orig = R.renderBufferDirect.bind(R), passes = {};
    R.renderBufferDirect = function (cam, sc, geo, mat, obj, grp) {
      const pass = mat.isMeshDepthMaterial || mat.isMeshDistanceMaterial ? 'shadow' : cam === g.camera ? 'main' : 'other(reflection)';
      const kind = obj.userData.isOutline ? 'outline' : obj.isInstancedMesh ? 'instanced' : obj.isSkinnedMesh ? 'skinned' : 'mesh';
      const p = (passes[pass] ||= { total: 0 }); p.total++; p[kind] = (p[kind] || 0) + 1; return orig(cam, sc, geo, mat, obj, grp); };
    await new Promise((r) => requestAnimationFrame(() => { for (const k in passes) delete passes[k]; requestAnimationFrame(() => requestAnimationFrame(r)); }));
    R.renderBufferDirect = orig; out.drawsPer2Frames = passes; }
  // WebGL calls in one frame: deterministic, and CPU-side driver cost scales with it
  { const gl = R.getContext(), cnt = {}, saved = {};
    for (const k in gl) if (typeof gl[k] === 'function' && k !== 'getError') { saved[k] = gl[k]; gl[k] = function (...a) { cnt[k] = (cnt[k] || 0) + 1; return saved[k].apply(gl, a); }; }
    await new Promise((r) => requestAnimationFrame(() => { for (const k in cnt) delete cnt[k]; requestAnimationFrame(() => requestAnimationFrame(r)); }));
    // two frames counted (reflection renders every other frame)
    for (const k in saved) gl[k] = saved[k];
    const tot = Object.values(cnt).reduce((a, b) => a + b, 0);
    out.glCallsPerFrame = Math.round(tot / 2); out.glTop = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + ':' + Math.round(v / 2)).join(' '); }
  // CPU time of the game's frame callback (JS + GL command submission), median and p90 over ~4s
  { const raf = window.requestAnimationFrame, ms = []; window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); cb(t); ms.push(performance.now() - a); });
    await wait(4000); window.requestAnimationFrame = raf; ms.sort((a, b) => a - b);
    out.frameCpuMs = { median: +ms[ms.length >> 1].toFixed(2), p90: +ms[Math.floor(ms.length * 0.9)].toFixed(2), n: ms.length }; }
  // real frame rate of the game loop (vsync off)
  { const f0 = R.info.render.frame, t0 = performance.now(); let n = 0, on = true; const tick = () => { n++; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick); await wait(5000); on = false; out.fps = +(n / ((performance.now() - t0) / 1000)).toFixed(1); }
  // CPU cost of one frame's update (sim) and render
  const t0 = performance.now(); for (let i = 0; i < 20; i++) g.sim(1, 1 / 60); out.simMs = ((performance.now() - t0) / 20).toFixed(2);
  // GPU-side cost breakdown (SwiftShader runs on the CPU, so wall time tracks GPU work)
  if (window.__breakdown) {
    const gl = R.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const time = (f, n = 20) => { f(); sync(); const t = performance.now(); for (let i = 0; i < n; i++) f(); sync(); return +((performance.now() - t) / n).toFixed(1); };
    const post = g.post(), scn = g.scene, cam = g.camera;
    const vis = (pred, v) => { const l = []; scn.traverse((o) => { if (pred(o) && o.visible !== v) { l.push(o); o.visible = v; } }); return () => l.forEach((o) => (o.visible = !v)); };
    const b = {};
    const cpu = (f, n = 20) => { f(); sync(); let t = 0; for (let i = 0; i < n; i++) { const a = performance.now(); f(); t += performance.now() - a; sync(); } return +(t / n).toFixed(1); };
    const calls = (f) => { R.info.autoReset = false; R.info.reset(); f(); const c = R.info.render.calls; R.info.autoReset = true; return c; };
    b.cpuScene = cpu(() => R.render(scn, cam)); b.callsScene = calls(() => R.render(scn, cam));
    R.shadowMap.needsUpdate = true; b.callsSceneWithShadow = calls(() => { R.shadowMap.needsUpdate = true; R.render(scn, cam); });
    b.cpuReflection = cpu(() => { g.updateReflection(); g.updateReflection(); }); b.callsReflection = calls(() => { g.updateReflection(); g.updateReflection(); });
    if (g.post()) b.cpuPost = cpu(() => g.post().render(8, 0, 1 / 60));
    b.sceneOnly = time(() => R.render(scn, cam));
    R.shadowMap.autoUpdate = false; b.sceneNoShadowUpdate = time(() => R.render(scn, cam)); R.shadowMap.autoUpdate = true;
    { const undo = vis((o) => o.userData.isOutline, false); b.sceneNoOutlines = time(() => R.render(scn, cam)); undo(); }
    { const gr = []; scn.traverse((o) => { if (o.isMesh && o.geometry?.isInstancedBufferGeometry && o.visible) { gr.push(o); o.visible = false; } }); b.sceneNoGrass = time(() => R.render(scn, cam)); gr.forEach((o) => (o.visible = true)); }
    b.reflection = time(() => { g.updateReflection(); g.updateReflection(); });
    if (post) { b.postFull = time(() => post.render(8, 0, 1 / 60)); }
    out.breakdownMs = b;
  }
  return out;
});
console.log(JSON.stringify(r, null, 1));
await browser.close(); await (server.close?.() ?? server.httpServer?.close());
