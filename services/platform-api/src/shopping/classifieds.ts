import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db, Prisma } from '@bazaara/db';
import { z } from 'zod';
import { requireAuth } from '../auth.js';
import { AppError } from '../errors.js';

const country = z.enum(['NG', 'GH']);
const listingId = z.string().regex(/^[a-f0-9]{64}$/);
const newListing = z.object({
  country,
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(10).max(1500),
  priceMinor: z.number().int().positive().max(2_000_000_000),
  contactEmail: z.string().trim().email().max(160).transform(value => value.toLowerCase()),
  publishContact: z.literal(true),
}).strict();

type Listing = {
  id: string;
  country: 'NG' | 'GH';
  title: string;
  description: string;
  priceMinor: number;
  contactEmail: string;
  createdAt: Date;
  archivedAt: Date | null;
};

const publicFields = Prisma.sql`"id", "country", "title", "description", "priceMinor", "contactEmail", "createdAt", "archivedAt"`;
const listingTransaction = { maxWait: 10_000, timeout: 15_000 };

// Keep the route available while the additive migration is being reviewed.
async function classifiedStorage<T>(work: () => Promise<T>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2010') {
      const adapter = error.meta?.driverAdapterError as {cause?: {kind?: string}} | undefined;
      if (error.meta?.code === '42P01' || adapter?.cause?.kind === 'TableDoesNotExist') {
        throw new AppError('PROVIDER_UNAVAILABLE', 'Classified listings storage is unavailable.', 503);
      }
    }
    throw error;
  }
}

export async function shoppingClassifiedRoutes(app: FastifyInstance) {
  const path = '/v1/shopping/classifieds';
  app.get(path, async (request, reply) => {
    const query = z.object({ country, page: z.coerce.number().int().min(1).max(200).default(1) }).parse(request.query);
    const rows = await classifiedStorage(() => db.$queryRaw<Listing[]>`
      SELECT ${publicFields} FROM "ShoppingClassifiedListing"
      WHERE "country" = ${query.country} AND "archivedAt" IS NULL
      ORDER BY "createdAt" DESC, "id" DESC LIMIT 25 OFFSET ${(query.page - 1) * 24}
    `);
    reply.header('Cache-Control', 'no-store');
    return { country: query.country, page: query.page, listings: rows.slice(0, 24), hasNext: query.page < 200 && rows.length > 24 };
  });

  app.get(path + '/mine', async (request, reply) => {
    const auth = await requireAuth(request);
    const rows = await classifiedStorage(() => db.$queryRaw<Listing[]>`
      SELECT ${publicFields} FROM "ShoppingClassifiedListing" WHERE "sellerUserId" = ${auth.userId}
      ORDER BY "archivedAt" ASC NULLS FIRST, "createdAt" DESC LIMIT 100
    `);
    reply.header('Cache-Control', 'private, no-store');
    return { listings: rows };
  });

  app.post(path, { bodyLimit: 8192, config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (request, reply) => {
    const auth = await requireAuth(request);
    const input = newListing.parse(request.body);
    const id = createHash('sha256').update(JSON.stringify([auth.userId, input.country, input.title, input.description, input.priceMinor, input.contactEmail])).digest('hex');
    const listing = await classifiedStorage(() => db.$transaction(async tx => {
      const inserted = await tx.$queryRaw<Listing[]>`
        INSERT INTO "ShoppingClassifiedListing" ("id", "sellerUserId", "country", "title", "description", "priceMinor", "contactEmail")
        VALUES (${id}, ${auth.userId}, ${input.country}, ${input.title}, ${input.description}, ${input.priceMinor}, ${input.contactEmail})
        ON CONFLICT ("id") DO NOTHING RETURNING ${publicFields}
      `;
      if (inserted[0]) {
        await tx.auditLog.create({ data: {
          actorUserId: auth.userId, action: 'shopping.classified.published', resourceType: 'ShoppingClassifiedListing',
          resourceId: id, requestId: request.id, metadata: { country: input.country },
        } });
        return inserted[0];
      }
      const [existing] = await tx.$queryRaw<Listing[]>`
        SELECT ${publicFields} FROM "ShoppingClassifiedListing" WHERE "id" = ${id} AND "sellerUserId" = ${auth.userId}
      `;
      if (!existing || existing.archivedAt) throw new AppError('CONFLICT', 'This listing was archived. Update the details before publishing a new listing.', 409);
      return existing;
    }, listingTransaction));
    reply.header('Cache-Control', 'private, no-store');
    return { listing };
  });

  app.delete(path + '/:id', async (request, reply) => {
    const auth = await requireAuth(request);
    const { id } = z.object({ id: listingId }).parse(request.params);
    await classifiedStorage(() => db.$transaction(async tx => {
      const changed = await tx.$executeRaw`
        UPDATE "ShoppingClassifiedListing" SET "archivedAt" = CURRENT_TIMESTAMP
        WHERE "id" = ${id} AND "sellerUserId" = ${auth.userId} AND "archivedAt" IS NULL
      `;
      if (changed) {
        await tx.auditLog.create({ data: {
          actorUserId: auth.userId, action: 'shopping.classified.archived', resourceType: 'ShoppingClassifiedListing',
          resourceId: id, requestId: request.id,
        } });
        return;
      }
      const [existing] = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "ShoppingClassifiedListing" WHERE "id" = ${id} AND "sellerUserId" = ${auth.userId}
      `;
      if (!existing) throw new AppError('NOT_FOUND', 'Listing unavailable.', 404);
    }, listingTransaction));
    reply.header('Cache-Control', 'private, no-store');
    return { archived: true };
  });
}
