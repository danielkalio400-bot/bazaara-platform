import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';
const root = fileURLToPath(new URL('../../', import.meta.url));
for (const port of [3007, 4008])
  await new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', () =>
      reject(
        new Error('Port ' + port + ' is in use. Close the existing app before starting Logistics.'),
      ),
    );
    s.listen(port, '127.0.0.1', () => s.close(resolve));
  });
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const p of children) {
    if (!p.pid || p.exitCode !== null || p.signalCode !== null) continue;
    if (process.platform === 'win32')
      spawn('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' });
    else p.kill('SIGTERM');
  }
  process.exitCode = code;
}
function start(args, extra = {}) {
  const p = spawn(process.execPath, args, {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, ...extra },
  });
  children.push(p);
  p.once('exit', (code) => {
    if (!stopping) stop(code ?? 1);
  });
  p.once('error', () => stop(1));
}
start(['--import', 'tsx', 'services/platform-api/src/logistics-v2/local-server.ts']);
start(
  [
    'node_modules/next/dist/bin/next',
    'dev',
    'apps/logistics-web',
    '--webpack',
    '--hostname',
    '127.0.0.1',
    '--port',
    '3007',
  ],
  { API_BASE_URL: 'http://127.0.0.1:4008' },
);
process.once('SIGINT', () => stop());
process.once('SIGTERM', () => stop());
console.log('Open http://127.0.0.1:3007/control · explicit sample accounts and funds.');
