import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { db, Prisma } from '@bazaara/db';
import { driveWebsiteDestination, driveWebsiteLegalSections, driveWebsiteSections, isDriveReleaseSection, type DriveWebsiteContent, type DriveWebsiteMarket, type DriveWebsiteSection } from '@bazaara/contracts';
import { z } from 'zod';
import { requirePermission } from '../authorization.js';
import { AppError } from '../errors.js';
import { driveCommand } from './finance.js';
import { canonicalStoreUrl, verifyDriveStoreListing } from './website-release.js';

const path = '/v1/admin/drive/website';
const market = z.enum(['NG', 'GH']);
const section = z.custom<DriveWebsiteSection>(value => typeof value === 'string' && Object.hasOwn(driveWebsiteSections, value));
const reason = z.string().trim().min(10).max(500);
const id = z.string().uuid();
const evidence = z.string().trim().max(500).url().refine(value => {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
});
const content = z.object({
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(12_000),
  links: z.array(z.object({
    label: z.string().trim().min(1).max(80),
    href: z.string().trim().max(500).refine(value => {
      if (/^\/(?![\/\\])[\w/.-]+(?:#[\w-]+)?$/.test(value)) return !/(?:^|\/)\.{1,2}(?=\/|#|$)/.test(value);
      try {
        const destination = driveWebsiteDestination(value, false);
        if (!destination) return false;
        const url = new URL(destination);
        return !['apps.apple.com', 'play.google.com'].includes(url.hostname.replace(/\.$/, '')) &&
          !/\.(apk|aab|ipa)(?:$|\/)/i.test(decodeURIComponent(url.pathname));
      } catch { return false; }
    }, 'Use a site path or an HTTPS link.'),
  }).strict()).max(8),
  release: z.object({
    version: z.string().trim().regex(/^\d+\.\d+(?:\.\d+){0,2}$/).max(24),
    releaseDate: z.string().date(),
    storeUrl: z.string().trim().url().max(500),
  }).strict().optional(),
  achievementDate: z.string().date().optional(),
  evidence: evidence.optional(),
}).strict();
const scope = z.object({ market, section }).strict();
const draft = scope.extend({ content, reason }).superRefine((input, ctx) => {
  const { content, section, market } = input;
  const reject = (field: string, message: string) => ctx.addIssue({ code: 'custom', path: ['content', field], message });
  const today = new Date().toISOString().slice(0, 10);
  if (isDriveReleaseSection(section)) {
    if (!content.release || content.release.releaseDate > today) reject('release', 'Enter the public release version and release date.');
    else try { canonicalStoreUrl(section, market, content.release.storeUrl); }
    catch { reject('release', 'Use the official listing for this app and platform.'); }
    if (!content.evidence) reject('evidence', 'Add a release evidence reference for the reviewer.');
  } else if (content.release) reject('release', 'Choose a release section for store metadata.');
  if (section === 'achievements' && (!content.achievementDate || content.achievementDate > today || !content.evidence))
    reject('evidence', 'Supply the achievement date and a reference the reviewer can verify.');
  if ((section === 'downloads' || isDriveReleaseSection(section)) && content.links.length)
    reject('links', 'Download buttons use verified store metadata. Remove editorial links from this section.');
  if (section === 'seo' && (content.body.length > 160 || content.links.length))
    reject('body', 'Use a description of at most 160 characters with no links.');
});
const decision = z.object({ reason, expectedCurrentId: id.nullable(), action: z.enum(['PUBLISH', 'RESTORE']) }).strict();
type Scope = z.infer<typeof scope>;
type Revision = Scope & {
  id: string;
  content: DriveWebsiteContent;
  reason: string;
  createdAt: Date;
  authoredBy: string;
  approvedBy: string | null;
  approvedAt: Date | null;
  activatedAt: Date | null;
  restoredFromId: string | null;
};

async function storage<T>(work: () => Promise<T>) {
  try { return await work(); }
  catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2010' && error.meta?.code === '42P01')
      throw new AppError('PROVIDER_UNAVAILABLE', 'Website content storage is unavailable.', 503);
    throw error;
  }
}

async function permits(request: FastifyRequest, permission: 'admin.feature_flags' | 'drive.website.legal.approve') {
  try { await requirePermission(request, permission); return true; }
  catch (error) { if (error instanceof AppError && error.statusCode === 403) return false; throw error; }
}

async function current(tx: Prisma.TransactionClient, { market, section }: Scope) {
  const [row] = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "DriveWebsiteRevision"
    WHERE "market" = ${market} AND "section" = ${section} AND "activatedAt" IS NOT NULL
    ORDER BY "activatedAt" DESC, "id" DESC LIMIT 1
  `;
  return row?.id ?? null;
}

export async function readPublishedDriveWebsite(market: DriveWebsiteMarket) {
  const rows = await storage(() => db.$queryRaw<Pick<Revision, 'id' | 'section' | 'content' | 'activatedAt'>[]>`
    SELECT DISTINCT ON ("section") "id", "section", "content", "activatedAt"
    FROM "DriveWebsiteRevision" WHERE "market" = ${market} AND "activatedAt" IS NOT NULL
    ORDER BY "section", "activatedAt" DESC, "id" DESC
  `);
  return {
    market,
    sections: Object.fromEntries(rows.map(({ section, content: { evidence: _evidence, ...content } }) => [section, content])),
    versions: Object.fromEntries(rows.map(row => [row.section, { id: row.id, publishedAt: row.activatedAt }])),
  };
}

export async function driveWebsiteRoutes(app: FastifyInstance) {
  app.get('/v1/drive/website-content', async (request, reply) => {
    const query = z.object({ market }).strict().parse(request.query);
    reply.header('Cache-Control', 'no-store');
    return readPublishedDriveWebsite(query.market);
  });

  app.get(path, async (request, reply) => {
    const actor = await requirePermission(request, 'operations.mobility.manage');
    const query = scope.parse(request.query);
    const [canPublish, legal, revisions, currentId] = await storage(() => Promise.all([
      permits(request, 'admin.feature_flags'), permits(request, 'drive.website.legal.approve'),
      db.$queryRaw<Revision[]>`SELECT * FROM "DriveWebsiteRevision"
        WHERE "market" = ${query.market} AND "section" = ${query.section} ORDER BY "createdAt" DESC LIMIT 50`,
      current(db, query),
    ]));
    reply.header('Cache-Control', 'private, no-store');
    return { currentId, canPublish: canPublish && (!driveWebsiteLegalSections.includes(query.section) || legal),
      revisions: revisions.map(({ authoredBy, approvedBy, ...row }) => ({ ...row, mine: authoredBy === actor.userId })) };
  });

  app.post(path, { bodyLimit: 32_768 }, async (request, reply) => {
    const actor = await requirePermission(request, 'operations.mobility.manage');
    const input = draft.parse(request.body);
    const result = await storage(() => driveCommand({ actorId: actor.userId, scope: 'drive-website-draft',
      key: String(request.headers['idempotency-key'] ?? ''), payload: input, execute: async tx => {
        const revision = randomUUID();
        await tx.$executeRaw`INSERT INTO "DriveWebsiteRevision" ("id", "market", "section", "content", "reason", "authoredBy")
          VALUES (${revision}, ${input.market}, ${input.section}, ${JSON.stringify(input.content)}::jsonb, ${input.reason}, ${actor.userId})`;
        await tx.auditLog.create({ data: { actorUserId: actor.userId, action: 'drive.website.drafted', resourceType: 'DriveWebsiteRevision',
          resourceId: revision, requestId: request.id, metadata: { market: input.market, section: input.section, reason: input.reason } } });
        return { id: revision };
      },
    }));
    reply.header('Cache-Control', 'private, no-store');
    return result;
  });

  app.get(path + '/:id/check', async (request, reply) => {
    await requirePermission(request, 'operations.mobility.manage');
    const params = z.object({ id }).parse(request.params);
    const [row] = await storage(() => db.$queryRaw<Revision[]>`SELECT * FROM "DriveWebsiteRevision" WHERE "id" = ${params.id}`);
    if (!row || !isDriveReleaseSection(row.section) || !row.content.release) throw new AppError('NOT_FOUND', 'Release revision unavailable.', 404);
    reply.header('Cache-Control', 'private, no-store');
    const release = await verifyDriveStoreListing(row.section, row.market, row.content.release);
    return { verifiedAt: release.verifiedAt };
  });

  app.post(path + '/:id/decision', async (request, reply) => {
    const actor = await requirePermission(request, 'operations.mobility.manage');
    await requirePermission(request, 'admin.feature_flags');
    const params = z.object({ id }).parse(request.params);
    const input = decision.parse(request.body);
    const find = (tx: Prisma.TransactionClient) => tx.$queryRaw<Revision[]>`
      SELECT * FROM "DriveWebsiteRevision" WHERE "id" = ${params.id}`;
    const [target] = await storage(() => find(db));
    if (!target) throw new AppError('NOT_FOUND', 'Website revision unavailable.', 404);
    if (driveWebsiteLegalSections.includes(target.section)) await requirePermission(request, 'drive.website.legal.approve');
    if (input.action === 'PUBLISH' && target.authoredBy === actor.userId)
      throw new AppError('FORBIDDEN', 'An independent reviewer must publish this draft.', 403);
    let verifiedRelease: DriveWebsiteContent['release'];
    if (isDriveReleaseSection(target.section) && (!target.approvedAt || input.action === 'RESTORE')) {
      if (!target.content.release || !target.content.evidence) throw new AppError('CONFLICT', 'Release metadata and evidence are required.', 409);
      verifiedRelease = await verifyDriveStoreListing(target.section, target.market, target.content.release);
    }
    const result = await storage(() => driveCommand({ actorId: actor.userId, scope: 'drive-website-decision:' + params.id,
      key: String(request.headers['idempotency-key'] ?? ''), payload: input, execute: async tx => {
        const [row] = await find(tx);
        if (!row) throw new AppError('NOT_FOUND', 'Website revision unavailable.', 404);
        const previous = await current(tx, row);
        if (input.expectedCurrentId !== previous) throw new AppError('CONFLICT', 'Published content changed. Refresh before deciding.', 409);
        const restoring = input.action === 'RESTORE';
        if (restoring ? !row.approvedAt || row.id === previous : row.approvedAt !== null)
          throw new AppError('CONFLICT', 'This revision is unavailable for that action.', 409);
        if (!restoring && row.authoredBy === actor.userId)
          throw new AppError('FORBIDDEN', 'An independent reviewer must publish this draft.', 403);
        let publishedId = row.id;
        const publishedContent = verifiedRelease ? { ...row.content, release: verifiedRelease } : row.content;
        if (restoring) {
          publishedId = randomUUID();
          await tx.$executeRaw`INSERT INTO "DriveWebsiteRevision"
            ("id", "market", "section", "content", "reason", "authoredBy", "approvedBy", "approvedAt", "activatedAt", "restoredFromId")
            VALUES (${publishedId}, ${row.market}, ${row.section}, ${JSON.stringify(publishedContent)}::jsonb, ${input.reason},
              ${row.authoredBy}, ${actor.userId}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ${row.id})`;
        } else {
          await tx.$executeRaw`UPDATE "DriveWebsiteRevision" SET "approvedBy" = ${actor.userId},
            "approvedAt" = CURRENT_TIMESTAMP, "activatedAt" = CURRENT_TIMESTAMP,
            "content" = ${JSON.stringify(publishedContent)}::jsonb WHERE "id" = ${row.id}`;
        }
        await tx.auditLog.create({ data: { actorUserId: actor.userId, action: restoring ? 'drive.website.restored' : 'drive.website.published',
          resourceType: 'DriveWebsiteRevision', resourceId: publishedId, requestId: request.id,
          metadata: { previous, source: row.id, market: row.market, section: row.section, reason: input.reason } } });
        return { id: publishedId };
      },
    }));
    reply.header('Cache-Control', 'private, no-store');
    return result;
  });
}
