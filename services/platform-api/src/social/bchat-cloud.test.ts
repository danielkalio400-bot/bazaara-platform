import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createServer, type Server } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Row = Record<string, any>;
const uploads = new Map<string, Row>(), objects = new Map<string, Row>();
const account = { id: 'cloud-account', userId: 'owner', tier: 'FREE', quotaBytes: 1_000_000n, usedBytes: 0n, reservedBytes: 0n };
let transaction = Promise.resolve();
const database: any = {
  $executeRaw: async (strings: TemplateStringsArray, ...values: any[]) => {
    if (strings.join('').startsWith('UPDATE')) {
      const bytes = values[0] as bigint;
      if (account.usedBytes + account.reservedBytes + bytes > account.quotaBytes) return 0;
      account.reservedBytes += bytes;
    }
    return 1;
  },
  $transaction: async (fn: (db: any) => Promise<any>) => {
    const previous = transaction; let release!: () => void;
    transaction = new Promise(done => { release = done; });
    await previous;
    try { return await fn(database); } finally { release(); }
  },
  bCloudAccount: {
    upsert: async () => ({ ...account }),
    update: async ({ data }: Row) => {
      for (const field of ['usedBytes', 'reservedBytes'] as const) {
        account[field] += BigInt(data[field]?.increment ?? 0) - BigInt(data[field]?.decrement ?? 0);
      }
      return { ...account };
    },
  },
  bCloudUpload: {
    findUnique: async ({ where }: Row) => uploads.get(where.id) ?? null,
    upsert: async ({ where, create, update }: Row) => {
      const row = uploads.has(where.id) ? { ...uploads.get(where.id), ...update } : create;
      uploads.set(where.id, row); return row;
    },
    updateMany: async ({ where, data }: Row) => {
      const row = uploads.get(where.id);
      if (!row || row.status !== where.status || where.expiresAt && row.expiresAt <= where.expiresAt.gt) return { count: 0 };
      Object.assign(row, data); return { count: 1 };
    },
  },
  bCloudObject: {
    findUnique: async ({ where }: Row) => objects.get(where.id) ?? null,
    findFirst: async ({ where }: Row) => {
      const row = objects.get(where.id);
      return row && where.account.userId === account.userId && row.category === where.category ? row : null;
    },
    create: async ({ data }: Row) => { assert(!objects.has(data.id)); objects.set(data.id, data); return data; },
    deleteMany: async ({ where }: Row) => ({ count: objects.delete(where.id) ? 1 : 0 }),
  },
};

let server: Server, directory: string, assetId: string, puts = 0, rejectUploads = false;
const remote = new Map<string, { bytes: Buffer; sha256: string }>();
const ciphertext = randomBytes(2048), sha256 = createHash('sha256').update(ciphertext).digest('hex');
let cloud: typeof import('./bchat-cloud.js');
before(async () => {
  (globalThis as any).__bazaaraPrisma = database;
  directory = await mkdtemp(join(tmpdir(), 'bchat-cloud-test-'));
  assetId = 'bcfile_' + randomUUID();
  await writeFile(join(directory, assetId), ciphertext);
  process.env.BCHAT_UPLOAD_DIR = directory;
  process.env.BCLOUD_S3_BUCKET = 'test-vault';
  process.env.BCLOUD_S3_ACCESS_KEY_ID = 'test-key';
  process.env.BCLOUD_S3_SECRET_ACCESS_KEY = 'test-secret';
  process.env.BCLOUD_S3_REGION = 'test-region';
  process.env.BCLOUD_S3_FORCE_PATH_STYLE = 'true';
  server = createServer(async (request, response) => {
    const key = new URL(request.url!, 'http://localhost').pathname;
    if (request.method === 'PUT') {
      puts++;
      if (rejectUploads) { response.writeHead(400); response.end(); return; }
      const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      remote.set(key, { bytes, sha256: String(request.headers['x-amz-meta-sha256']) });
      response.writeHead(200, { etag: '"test-etag"' }); response.end(); return;
    }
    if (request.method === 'DELETE') { remote.delete(key); response.writeHead(204); response.end(); return; }
    const value = remote.get(key);
    if (!value) { response.writeHead(404); response.end(); return; }
    response.writeHead(200, { 'content-length': String(value.bytes.length), 'x-amz-meta-sha256': value.sha256 });
    response.end(request.method === 'HEAD' ? undefined : value.bytes);
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  process.env.BCLOUD_S3_ENDPOINT = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  cloud = await import('./bchat-cloud.js');
});
after(async () => {
  await new Promise<void>(done => server.close(() => done()));
  await unlink(join(directory, assetId)); await rmdir(directory);
});
const input = (exportId: string) => ({ userId: 'owner', exportId, assetId, bytes: ciphertext.length, sha256 });
let objectId = '';
test('ciphertext reaches BCloud and consumes quota exactly once across a retry', async () => {
  objectId = await cloud.saveCloudRecovery(input('export-one'));
  assert.equal(await cloud.saveCloudRecovery(input('export-one')), objectId);
  assert.equal(puts, 1);
  assert.equal(account.usedBytes, BigInt(ciphertext.length));
  assert.equal(account.reservedBytes, 0n);
  await cloud.verifyCloudRecovery('owner', objectId, ciphertext.length, sha256);
  const result = await cloud.openCloudRecovery('owner', objectId);
  const chunks: Buffer[] = []; for await (const chunk of result.body as AsyncIterable<Buffer>) chunks.push(chunk);
  assert.deepEqual(Buffer.concat(chunks), ciphertext);
});
test('another account cannot read or delete the owner recovery point', async () => {
  await assert.rejects(cloud.openCloudRecovery('someone-else', objectId), /unavailable/);
  await cloud.deleteCloudRecovery('someone-else', objectId);
  assert.equal(account.usedBytes, BigInt(ciphertext.length));
});
test('quota is checked before uploading ciphertext', async () => {
  const quota = account.quotaBytes; account.quotaBytes = account.usedBytes;
  await assert.rejects(cloud.saveCloudRecovery(input('export-quota')), /Not enough BCloud storage/);
  account.quotaBytes = quota; assert.equal(puts, 1);
});
test('a failed upload releases its reservation and can be retried', async () => {
  rejectUploads = true;
  await assert.rejects(cloud.saveCloudRecovery(input('export-failed')));
  rejectUploads = false;
  assert.equal(account.reservedBytes, 0n);
  const id = await cloud.saveCloudRecovery(input('export-failed'));
  await cloud.deleteCloudRecovery('owner', id);
  assert.equal(account.usedBytes, BigInt(ciphertext.length));
});
test('deleting a cloud point releases quota once', async () => {
  await cloud.deleteCloudRecovery('owner', objectId);
  await cloud.deleteCloudRecovery('owner', objectId);
  assert.equal(account.usedBytes, 0n); assert.equal(account.reservedBytes, 0n);
});

