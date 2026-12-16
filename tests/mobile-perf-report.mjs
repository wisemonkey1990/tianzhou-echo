// Markdown table from tests/mobile-perf.mjs runs. Each side may list several runs (comma-separated);
// timings take the lowest median of the runs (noise only ever adds), counts come from the first run.
// Usage: node tests/mobile-perf-report.mjs <head.json[,more]> [base.json[,more]]
import { readFileSync } from 'node:fs';
// A run that timed out leaves an empty file: skip it instead of failing the whole report.
const read = (f) => { try { const s = readFileSync(f, 'utf8'); return JSON.parse(s.slice(s.indexOf('{'))); } catch { return null; } };
const load = (l) => { const rs = l.split(',').map(read).filter(Boolean); return rs.length ? rs : null; };
const [H, B] = process.argv.slice(2).map((l) => (l ? load(l) : null));
if (!H) { console.log('No finished run on this branch (each run is capped at 15 minutes).'); process.exit(0); }
const low = (rs, f) => Math.min(...rs.map(f).filter((v) => v != null && !Number.isNaN(v)));
const rows = [
  // No fps row: with vsync off Chrome runs rAF ahead of what the GPU finishes, so the GPU row (a render
  // timed with a pixel read-back) is the one that shows GPU cost, and GPU cost is what limits phones.
  ['frame interval median ms', (r) => r.frameIntervalMs?.median],
  ['frame interval p90 ms', (r) => r.frameIntervalMs?.p90],
  ['frame callback CPU median ms', (r) => r.frameCpuMs?.median],
  ['  render() submission ms', (r) => r.renderCpuMs?.median],
  ['  world matrices ms', (r) => r.matrixWorldMs?.median],
  ['  game update ms', (r) => r.updateCpuMs],
  ['GPU time of one frame ms (SwiftShader)', (r) => r.gpuMs?.scene],
  ['  same at half resolution ms', (r) => r.gpuMs?.sceneHalfRes],
  ['draw calls per frame', (r) => r.drawCalls, 'first'],
  ['triangles per frame', (r) => r.triangles, 'first'],
  ['WebGL calls per frame', (r) => r.glCallsPerFrame, 'first'],
  ['shader programs', (r) => r.programs, 'first'],
  ['texture memory MB', (r) => r.textureMB, 'first'],
  ['drawing buffer', (r) => r.drawingBuffer, 'first'],
  ['JS heap MB', (r) => r.jsHeapMB, 'first'],
  ['JS download gzip KB', (r) => r.download?.js.gzipKB, 'first'],
  ['models download gzip KB', (r) => r.download?.models.gzipKB, 'first'],
  ['load to title s (unthrottled)', (r) => r.loadToTitleS],
];
const val = (rs, f, how) => { if (!rs) return ''; if (how === 'first') return f(rs[0]) ?? ''; if (how === 'max') return Math.max(...rs.map(f)); const v = low(rs, f); return Number.isFinite(v) ? +v.toFixed(2) : ''; };
console.log(B ? '| | main | this branch |\n|---|---|---|' : '| | this commit |\n|---|---|');
for (const [n, f, how] of rows) console.log(B ? `| ${n} | ${val(B, f, how)} | ${val(H, f, how)} |` : `| ${n} | ${val(H, f, how)} |`);
