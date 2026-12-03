import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

const require = createRequire(import.meta.url), compiled = new Map();
function moduleUrl(file) {
  if (compiled.has(file.href)) return compiled.get(file.href);
  const code = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText.replace(/from\s+["']([^"']+)["']/g, (_, name) => {
    const url = name.startsWith('.') ? moduleUrl(new URL(name + '.ts', file)) : name.startsWith('node:') ? name : pathToFileURL(require.resolve(name)).href;
    return `from ${JSON.stringify(url)}`;
  });
  const url = 'data:text/javascript;base64,' + Buffer.from(code).toString('base64');
  compiled.set(file.href, url);
  return url;
}
export const loadRoute = file => import(moduleUrl(file));
