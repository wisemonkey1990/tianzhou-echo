// npm test: unit tests, static lint, desktop smoke test, touch test, main-story playthrough. Arguments (--dist, --update) are passed on.
import { spawnSync } from 'node:child_process';
const args = process.argv.slice(2);
for (const [file, pass] of [['tests/unit.mjs', []], ['tests/lint.mjs', []], ['tests/smoke.mjs', args], ['tests/touch.mjs', args.filter((a) => a === '--dist')], ['tests/story.mjs', args.filter((a) => a === '--dist')]]) {
  console.log(`\n▶ ${file}`);
  const r = spawnSync(process.execPath, [file, ...pass], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
