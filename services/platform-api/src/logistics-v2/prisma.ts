import { randomUUID } from 'node:crypto';
import { db, Prisma } from '@bazaara/db';
import { postJournal } from '@bazaara/ledger';
import { hasActiveTransportAssignment } from '../transport/workload.js';
import { check, money, type Doc, type Journal, type Store, type Tx } from './engine.js';
const json = (x: unknown) => JSON.parse(JSON.stringify(x)) as Prisma.InputJsonValue;
async function account(tx: Prisma.TransactionClient, key: string) {
  if (key.startsWith('user:')) {
    const wallet = await tx.wallet.upsert({
      where: { ownerKey_currency: { ownerKey: key, currency: 'NGN' } },
      create: { ownerKey: key, userId: key.slice(5), currency: 'NGN' },
      update: {},
    });
    check(wallet.status === 'ACTIVE', 'WALLET_UNAVAILABLE', 'Wallet is not active');
    await tx.$queryRawUnsafe('SELECT "id" FROM "Wallet" WHERE "id" = $1 FOR UPDATE', wallet.id);
    const code = 'wallet:' + wallet.id + ':NGN';
    return tx.ledgerAccount.upsert({
      where: { code },
      create: { code, walletId: wallet.id, currency: 'NGN', kind: 'WALLET_LIABILITY' },
      update: {},
    });
  }
  const code = key + ':NGN';
  return tx.ledgerAccount.upsert({
    where: { code },
    create: {
      code,
      currency: 'NGN',
      kind:
        key === 'l2:revenue'
          ? 'PLATFORM_FEE_REVENUE'
          : key === 'l2:delay-expense'
            ? 'LOGISTICS_DELAY_EXPENSE'
            : 'LOGISTICS_ESCROW_LIABILITY',
    },
    update: {},
  });
}
async function journal(tx: Prisma.TransactionClient, j: Journal) {
  const lines = [];
  for (const l of j.lines.filter((l) => l.amount > 0)) {
    money(l.amount);
    const a = await account(tx, l.account);
    if (l.direction === 'DEBIT' && l.account !== 'l2:delay-expense') {
      const rows = await tx.ledgerEntry.groupBy({
          by: ['direction'],
          where: { accountId: a.id },
          _sum: { amountMinor: true },
        }),
        balance = rows.reduce(
          (n, r) =>
            n +
            (r.direction === 'CREDIT' ? (r._sum.amountMinor ?? 0n) : -(r._sum.amountMinor ?? 0n)),
          0n,
        );
      check(
        balance >= BigInt(l.amount),
        'INSUFFICIENT_FUNDS',
        'Insufficient settled Wallet or escrow funds',
      );
    }
    lines.push({ accountId: a.id, direction: l.direction, amountMinor: BigInt(l.amount) });
  }
  await postJournal(tx, { reference: j.reference, kind: j.kind, currency: 'NGN', lines });
}
export class PrismaStore implements Store {
  async run<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    for (let retry = 0; ; retry++) {
      try {
        return await db.$transaction(
          async (p) => {
            // Initial internal-QA implementation serializes V2 commands. Per-order locks
            // and bounded read models require equivalent race tests before scale-out.
            await p.$queryRawUnsafe('SELECT pg_advisory_xact_lock(48291703)::text');
            const tx: Tx = {
              hasOtherTransportAssignment: (userId) => hasActiveTransportAssignment(p, userId, "LOGISTICS_V2"),
              get: async (kind, id) => {
                const row = await p.logisticsV2Record.findUnique({
                  where: { kind_id: { kind, id } },
                });
                return row ? (row.payload as unknown as Doc) : null;
              },
              list: async (kind) =>
                (await p.logisticsV2Record.findMany({ where: { kind } })).map(
                  (r) => r.payload as unknown as Doc,
                ),
              put: async (kind, doc) => {
                const payload = json(doc);
                await p.logisticsV2Record.upsert({
                  where: { kind_id: { kind, id: doc.id } },
                  create: { kind, id: doc.id, ownerId: doc.customerId ?? null, payload },
                  update: { ownerId: doc.customerId ?? null, payload, revision: { increment: 1 } },
                });
              },
              journal: async (j) => journal(p, j),
              audit: async (order, actor, type, data = {}) => {
                await p.logisticsV2Audit.create({
                  data: {
                    id: randomUUID(),
                    orderId: order,
                    actorId: actor,
                    type,
                    payload: json(data),
                  },
                });
              },
              events: async (id) =>
                (
                  await p.logisticsV2Audit.findMany({
                    where: { orderId: id },
                    orderBy: { createdAt: 'asc' },
                  })
                ).map((r) => ({
                  id: r.id,
                  type: r.type,
                  at: r.createdAt.toISOString(),
                  data: r.payload,
                })),
            };
            return fn(tx);
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 },
        );
      } catch (e) {
        if (
          retry < 3 &&
          e instanceof Prisma.PrismaClientKnownRequestError &&
          ['P2034', 'P2002'].includes(e.code)
        )
          continue;
        throw e;
      }
    }
  }
}
