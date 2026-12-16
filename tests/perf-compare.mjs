// Compares render cost and bundle size of a pull request (head) against its base branch.
// Usage: node tests/perf-compare.mjs <base-perf.json> <head-perf.json> <base-dist> <head-dist>
// The perf files are the output of `node tests/perf.mjs --dist --swiftshader`.
// Fails on a clear regression in the deterministic numbers (GL calls per frame, draw calls,
// shader programs, gzipped JS). Frame times under SwiftShader are noisy, so they are only reported.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const [baseF, headF, baseDist, headDist] = process.argv.slice(2);
const json = (f) => { const s = readFileSync(f, 'utf8'); return JSON.parse(s.slice(s.indexOf('{'))); };
const jsSize = (dir) => {
  let raw = 0, gz = 0;
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) { const b = readFileSync(p); raw += b.length; gz += gzipSync(b).length; } } };
  walk(dir); return { raw, gz };
};
const A = json(baseF), B = json(headF), sa = jsSize(baseDist), sb = jsSize(headDist);
const rows = [
  // name, base, head, allowed head value (null: report only)
  ['GL calls per frame', A.glCallsPerFrame, B.glCallsPerFrame, Math.round(A.glCallsPerFrame * 1.03 + 10)],
  ['draw calls (one render)', A.callsTotal, B.callsTotal, Math.round(A.callsTotal * 1.03 + 4)],
  ['shader programs', A.programs, B.programs, A.programs + 2],
  ['JS gzip KB', +(sa.gz / 1024).toFixed(1), +(sb.gz / 1024).toFixed(1), +((sa.gz * 1.05 + 8192) / 1024).toFixed(1)],
  ['JS raw KB', +(sa.raw / 1024).toFixed(1), +(sb.raw / 1024).toFixed(1), null],
  ['frame CPU median ms', A.frameCpuMs?.median, B.frameCpuMs?.median, null],
  ['sim ms', +A.simMs, +B.simMs, null],
];
let fail = 0;
console.log('| | base | this PR | limit |\n|---|---|---|---|');
for (const [n, a, b, lim] of rows) {
  const bad = lim !== null && b > lim; if (bad) fail++;
  console.log(`| ${n} | ${a} | ${b} | ${lim ?? '—'}${bad ? ' ✗' : ''} |`);
}
console.log(fail ? `\n${fail} regression(s) over the limit` : '\nno regression over the limits');
process.exit(fail ? 1 : 0);
