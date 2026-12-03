import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';

export const runtime = 'nodejs';
const requirePackage = process.getBuiltinModule('module').createRequire(resolve(process.cwd(), 'package.json'));
const packageRoot = dirname(requirePackage.resolve('pdfjs-dist/package.json'));
export async function GET(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const parts = (await context.params).path;
  if (!parts?.length || parts.length > 4 || parts.some(part => !/^[a-zA-Z0-9_.-]+$/.test(part) || part === '.' || part === '..')) return new Response('Not found', { status: 404 });
  const key = parts.join('/');
  if (key !== 'build/pdf.worker.min.mjs' && !/^(cmaps|standard_fonts|wasm|iccs)\/[a-zA-Z0-9_.-]+$/.test(key)) return new Response('Not found', { status: 404 });
  try {
    const base = await realpath(packageRoot), target = await realpath(resolve(base, ...parts));
    const inside = relative(base, target);
    if (inside === '..' || inside.startsWith('..' + sep) || isAbsolute(inside)) return new Response('Not found', { status: 404 });
    const info = await stat(target);
    if (!info.isFile()) return new Response('Not found', { status: 404 });
    const headers = new Headers({
      'Content-Type': target.endsWith('.mjs') || target.endsWith('.js') ? 'text/javascript; charset=utf-8' : target.endsWith('.wasm') ? 'application/wasm' : 'application/octet-stream',
      'Content-Length': String(info.size), 'Cache-Control': 'public, max-age=3600, must-revalidate',
      'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
    });
    return new Response(Readable.toWeb(createReadStream(target, { signal: request.signal })) as ReadableStream, { headers });
  } catch { return new Response('Not found', { status: 404 }); }
}

