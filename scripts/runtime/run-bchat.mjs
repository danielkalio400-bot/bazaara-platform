// BCHAT_PRODUCTION_START_FIX
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { spawn, spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const app = resolve(root, 'apps/bchat-web'), apiDirectory = resolve(root, 'services/platform-api');
const appRequire = createRequire(resolve(app, 'package.json'));
const apiRequire = createRequire(resolve(apiDirectory, 'package.json'));
const children = new Set();
let stopping = false;
const pause = milliseconds => new Promise(done => setTimeout(done, milliseconds));

function close(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    if (process.platform === 'win32' && child.pid) spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  }
  process.exitCode = code;
}
process.on('SIGINT', () => close());
process.on('SIGTERM', () => close());
function launch(entry, args, cwd, environment) {
  const child = spawn(process.execPath, [entry, ...args], { cwd, env: environment, stdio: 'inherit', windowsHide: false });
  children.add(child);
  child.once('error', error => { console.error(error.message); close(1); });
  child.once('exit', code => { children.delete(child); if (!stopping) close(code ?? 1); });
  return child;
}
async function available(port) {
  return new Promise(done => {
    const socket = createServer();
    socket.once('error', () => done(false));
    socket.listen(port, () => socket.close(() => done(true)));
  });
}
async function health(base) {
  try {
    const response = await fetch(base + '/v1/bchat/v2/health', { cache: 'no-store', signal: AbortSignal.timeout(2000) });
    const value = await response.json();
    return response.ok && value.service === 'bchat' && value.release === '0.8.2';
  } catch { return false; }
}

try {
  if (existsSync(resolve(root, '.env'))) loadEnvFile(resolve(root, '.env'));
  const base = new URL(process.env.BCHAT_API_BASE_URL?.trim() || 'http://127.0.0.1:4000');
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) throw Error('BCHAT_API_BASE_URL must be an HTTP(S) API base URL without credentials or query parameters.');
  const apiBase = base.href.replace(/\/$/, '');
  if (Number(base.port) === 3013 && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw Error('The platform API must use a different port from BChat web. Set BCHAT_API_BASE_URL to http://127.0.0.1:4000.');
  if (!await available(3013)) throw Error('Port 3013 is already occupied. Stop the existing BChat terminal, then run npm run dev:bchat again.');
  if (!await health(apiBase)) {
    const port = Number(base.port || (base.protocol === 'https:' ? 443 : 80));
    if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) throw Error('The configured BChat API is unavailable or needs release 0.8.2. Update that server first.');
    if (!await available(port)) throw Error(`Port ${port} is serving an older or different API. Stop its platform-api terminal, then run npm run dev:bchat. The other process was left running.`);
    console.log('Starting the platform API for BChat…');
    launch(apiRequire.resolve('tsx/cli'), ['watch', resolve(apiDirectory, 'src/server.ts')], apiDirectory, { ...process.env, PORT: String(port) });
    const deadline = Date.now() + 60_000;
    while (!stopping && Date.now() < deadline && !await health(apiBase)) await pause(500);
    if (stopping) throw Error('The platform API exited before BChat was ready. See its startup error above.');
    if (!await health(apiBase)) throw Error('The platform API did not become ready within 60 seconds. See its startup error above.');
  }
  const ready = await fetch(apiBase + '/v1/bchat/v2/ready', { cache: 'no-store', signal: AbortSignal.timeout(15_000) });
  if (!ready.ok) throw Error('BChat API 0.8.2 is running, but its database is not ready. Start the configured database and apply the existing migrations with npm run db:migrate:deploy.');
  console.log('BChat API 0.8.2 and database connected. Opening the web app on http://localhost:3013');
  launch(appRequire.resolve('next/dist/bin/next'), (process.argv.includes('--production') ? ['start', '-p', '3013'] : ['dev', '--webpack', '-p', '3013']), app, { ...process.env, BCHAT_API_BASE_URL: apiBase });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  close(1);
}

