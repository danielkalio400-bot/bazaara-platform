import {resolveDriveSeason} from './seasonal-engine.js';
import {seasonalProgrammeRoutes} from './seasonal-programme-routes.js';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '@bazaara/db';
import { activeDriveSeasonalRelease, DRIVE_CELEBRATIONS, driveCelebrationDate, driveSeasonalLocalDate, type DriveSeasonalRelease } from '@bazaara/contracts';
import { requirePermission } from '../authorization.js';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { driveTransaction } from './transactions.js';
import { driveCommand } from './finance.js';

const marketSchema = z.enum(['NG', 'GH']);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const approval = z.object({
  market: marketSchema, event: z.enum(DRIVE_CELEBRATIONS), localDate: date,
  priority: z.number().int().min(0).max(100), reason: z.string().trim().min(10).max(500),
  version: z.number().int().nonnegative(),
  reviewed: z.object({ mothersDay: date.optional(), easterSunday: date.optional(), christmasDay: date.optional() }).strict().optional(),
}).strict();
const state = z.enum(['APPROVED', 'WITHDRAWN']);
const publicRelease = z.object({
  id: z.string(), version: z.number().int().positive(), state,
  market: marketSchema, event: z.enum(DRIVE_CELEBRATIONS), localDate: date, priority: z.number().int().min(0).max(100),
});
const path = '/v1/admin/drive/seasonal';

export async function driveSeasonalRoutes(app: FastifyInstance) {
  await seasonalProgrammeRoutes(app);
  app.get('/v1/drive/seasonal', async (_req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const market = marketSchema.safeParse(env.REGION);
    const now = new Date();
    if (!market.success || process.env.DRIVE_SEASONAL_SUSPENDED === 'true') return { release: null };
    try {
    return {release:await resolveDriveSeason(market.data,now)};
    }catch(error){app.log.warn({err:error},'Seasonal presentation unavailable; returning standard Drive branding.');return {release:null};}
  });

  app.get(path+'/control',async(req,reply)=>{
    await requirePermission(req,'operations.mobility.manage');reply.header('Cache-Control','private, no-store');
    const {market}=z.object({market:marketSchema}).parse(req.query);
    return {control:await db.driveSeasonalControl.findUnique({where:{market}})??{market,suspended:false,version:0}};
  });
  app.post(path+'/control',async req=>{
    const actor=await requirePermission(req,'operations.mobility.manage');await requirePermission(req,'admin.feature_flags');
    const input=z.object({market:marketSchema,suspended:z.boolean(),version:z.number().int().nonnegative(),reason:z.string().trim().min(10).max(500)}).strict().parse(req.body);
    return driveCommand({actorId:actor.userId,scope:'drive.seasonal.control:'+input.market,key:z.string().uuid().parse(req.headers['idempotency-key']),payload:input,execute:async tx=>{
      const previous=await tx.driveSeasonalControl.findUnique({where:{market:input.market}});
      if((previous?.version??0)!==input.version)throw new AppError('CONFLICT','Refresh the regional seasonal control before deciding.',409);
      const control=await tx.driveSeasonalControl.upsert({where:{market:input.market},create:{market:input.market,suspended:input.suspended,version:1,changedBy:actor.userId},update:{suspended:input.suspended,version:{increment:1},changedBy:actor.userId}});
      await tx.auditLog.create({data:{actorUserId:actor.userId,action:input.suspended?'drive.seasonal.rollback':'drive.seasonal.resume',resourceType:'DriveSeasonalControl',resourceId:input.market,requestId:req.id,metadata:{reason:input.reason,before:previous?.version??0,after:control.version,suspended:input.suspended}}});return {control};
    }});
  });

  app.get(path, async req => {
    await requirePermission(req, 'operations.mobility.manage');
    const { market, localDate } = z.object({ market: marketSchema, localDate: date }).parse(req.query);
    return { revisions: await db.driveSeasonalSchedule.findMany({
      where: { market, localDate }, orderBy: [{ event: 'asc' }, { version: 'desc' }], take: 200,
    }) };
  });

  for (const decision of state.options) {
    app.post(path + (decision === 'APPROVED' ? '/approve' : '/withdraw'), async req => {
      const actor = await requirePermission(req, 'operations.mobility.manage');
      await requirePermission(req, 'admin.feature_flags');
      const input = approval.parse(req.body);
      const { market, event, localDate, priority, version, reason } = input;
      const id = [market, localDate, event].join(':');
      return driveTransaction(async tx => {
        const previous = await tx.driveSeasonalSchedule.findFirst({ where: { id }, orderBy: { version: 'desc' } });
        if (previous?.version === version + 1 && previous.state === decision && previous.priority === priority) {
          const duplicate = await tx.auditLog.findFirst({ where: {
            actorUserId: actor.userId, resourceId: id, action: 'drive.seasonal.' + decision.toLowerCase(),
            AND: [{ metadata: { path: ['after'], equals: previous.version } }, { metadata: { path: ['reason'], equals: reason } }],
          }, select: { id: true } });
          if (duplicate) return previous;
        }
        if ((previous?.version ?? 0) !== version) throw new AppError('CONFLICT', 'Refresh the seasonal schedule before retrying.', 409);
        if (decision === 'WITHDRAWN' && previous?.state !== 'APPROVED') throw new AppError('CONFLICT', 'Choose an approved release to withdraw.', 409);
        if (decision === 'APPROVED' && driveCelebrationDate(event, market, Number(localDate.slice(0, 4)), input.reviewed) !== localDate) {
          throw new AppError('BAD_REQUEST', 'Select the date defined by the event or supply its reviewed regional date.', 400);
        }
        const row = await tx.driveSeasonalSchedule.create({ data: {
          id, version: version + 1, market, localDate, event, priority, state: decision,
        } });
        await tx.auditLog.create({ data: {
          actorUserId: actor.userId, action: 'drive.seasonal.' + decision.toLowerCase(), resourceType: 'DriveSeasonalSchedule',
          resourceId: id, requestId: req.id,
          metadata: { market, event, localDate, reason, before: previous?.version ?? null, after: row.version, priority },
        } });
        return row;
      });
    });
  }
}
