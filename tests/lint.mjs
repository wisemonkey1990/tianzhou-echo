// Static check: no local binding may shadow a module import that the same scope also uses as the import.
// (The module split turned shared globals into S.x / fn.x; a local `const S` silently captured them once.)
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parse } from '@babel/parser';
import _traverse from '@babel/traverse';
const traverse = _traverse.default?.default || _traverse.default || _traverse;
const root = new URL('../src', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const files = []; (function walk(d) { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } })(root);
const bad = [];
for (const f of files) {
  const ast = parse(readFileSync(f, 'utf8'), { sourceType: 'module' });
  const imports = new Set(); for (const s of ast.program.body) if (s.type === 'ImportDeclaration') for (const sp of s.specifiers) imports.add(sp.local.name);
  traverse(ast, { Scope(p) { for (const [name, b] of Object.entries(p.scope.bindings)) if (imports.has(name) && b.kind !== 'module') bad.push(`${relative(root, f)}:${b.identifier.loc.start.line} local '${name}' shadows an import`); } });
}
if (bad.length) { console.log('✗ shadowed imports\n  ' + bad.join('\n  ')); process.exit(1); }
console.log(`✓ no shadowed imports (${files.length} files)`);
