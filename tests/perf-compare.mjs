// Compares render cost and bundle size of a pull request (head) against its base branch.
// Usage: node tests/perf-compare.mjs <base-perf.json[,more]> <head-perf.json[,more]> <base-dist> <head-dist>
// With several runs per side, each number is the lowest of its runs (noise only ever adds).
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
const runs = (list) => list.split(',').map(json);
const best = (rs) => { const o = { ...rs[0] }; for (const k of ['glCallsPerFrame', 'callsTotal', 'programs']) o[k] = Math.min(...rs.map((r) => r[k])); o.frameCpuMs = { median: Math.min(...rs.map((r) => r.frameCpuMs?.median ?? Infinity)) }; o.simMs = Math.min(...rs.map((r) => +r.simMs)); o.medians = rs.map((r) => r.frameCpuMs?.median).join(' / '); return o; };
const A = best(runs(baseF)), B = best(runs(headF)), sa = jsSize(baseDist), sb = jsSize(headDist);
const rows = [
  // name, base, head, allowed head value (null: report only)
  ['GL calls per frame', A.glCallsPerFrame, B.glCallsPerFrame, Math.round(A.glCallsPerFrame * 1.03 + 10)],
  ['draw calls (one render)', A.callsTotal, B.callsTotal, Math.round(A.callsTotal * 1.03 + 4)],
  ['shader programs', A.programs, B.programs, A.programs + 2],
  ['JS gzip KB', +(sa.gz / 1024).toFixed(1), +(sb.gz / 1024).toFixed(1), +((sa.gz * 1.05 + 8192) / 1024).toFixed(1)],
  ['JS raw KB', +(sa.raw / 1024).toFixed(1), +(sb.raw / 1024).toFixed(1), null],
  ['frame CPU median ms', A.frameCpuMs.median, B.frameCpuMs.median, null],
  ['  (each run)', A.medians, B.medians, null],
  ['sim ms', +A.simMs, +B.simMs, null],
];
let fail = 0;
console.log('| | base | this PR | limit |\n|---|---|---|---|');
for (const [n, a, b, lim] of rows) {
  const bad = lim !== null && b > lim; if (bad) fail++;
  console.log(`| ${n} | ${a} | ${b} | ${lim ?? '—'}${bad ? ' ✗' : ''} |`);
}
// what changed, so a regression can be traced without re-running anything
const diff = (x = {}, y = {}) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((k) => (x[k] || 0) !== (y[k] || 0)).map((k) => `${k}: ${x[k] || 0} → ${y[k] || 0}`);
const pd = diff(A.programsByName, B.programsByName); if (pd.length) console.log('\nshader programs by name:\n- ' + pd.join('\n- '));
const od = diff(A.programsByOwner, B.programsByOwner); if (od.length && A.programsByOwner && B.programsByOwner) console.log('\nshader programs by owner:\n- ' + od.join('\n- '));
const cd = diff(Object.fromEntries(A.callsTop || []), Object.fromEntries(B.callsTop || [])); if (cd.length) console.log('\ndraw calls by object (top 25):\n- ' + cd.join('\n- '));
console.log(fail ? `\n${fail} regression(s) over the limit` : '\nno regression over the limits');
process.exit(fail ? 1 : 0);
