#!/usr/bin/env bash
# A/B frame-time comparison: stashed working-tree changes (B) vs HEAD (A), interleaved runs.
# Usage: bash tests/ab.sh [runs=3] [files...]   (files default: all modified tracked files under src/)
runs=${1:-3}; shift; files=${@:-$(git diff --name-only -- src)}
[ -z "$files" ] && { echo "no changes under src/"; exit 1; }
for i in $(seq "$runs"); do
  git stash push -q -- $files; echo -n "A(HEAD) "; node tests/perf.mjs | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const d=JSON.parse(s);console.log('gl/frame',d.glCallsPerFrame,JSON.stringify(d.frameCpuMs),'fps',d.fps)})"
  git stash pop -q;           echo -n "B(new)  "; node tests/perf.mjs | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const d=JSON.parse(s);console.log('gl/frame',d.glCallsPerFrame,JSON.stringify(d.frameCpuMs),'fps',d.fps)})"
done
