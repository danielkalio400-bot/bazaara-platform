import {bchatModernRoutes} from './bchat-modern.js';
import type { FastifyInstance } from 'fastify';
import { storageIsConfigured } from '../bcloud/object-store.js';
import { bchatAutomationRoutes, startBChatAutomationWorker } from './bchat-automation.js';
import { bchatBackupRoutes, startBChatBackupWorker } from './bchat-backup.js';
import { bchatExtrasRoutes } from './bchat-extras.js';
import { bchatIntelligenceRoutes } from './bchat-intelligence.js';
import { bchatInteractiveRoutes } from './bchat-interactive.js';
import { bchatMediaRoutes } from './bchat-media.js';
import { bchatMessagingRoutes } from './bchat-messaging.js';
import { bchatGamesRoutes } from './bchat-games.js';
import { bchatNovaRoutes } from './bchat-nova.js';
import { bchatPushRoutes } from './bchat-push.js';
import { bchatReportRoutes } from './bchat-reports.js';
import { bchatSafetyRoutes } from './bchat-safety.js';
import { bchatSyncRoutes } from './bchat-sync.js';
import { bchatWorkspaceRoutes } from './bchat-workspace.js';
import { db } from './bchat-store.js';

export const BCHAT_RELEASE = '0.8.2';

export async function bchatRoutes(app: FastifyInstance) {
  app.get('/v1/bchat/v2/health', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
    return {
      service: 'bchat', release: BCHAT_RELEASE, apiVersion: 2,
      storage: { provider: 'bcloud', configured: storageIsConfigured() },
    };
  });
  app.get('/v1/bchat/v2/ready', async (_request, reply) => {
    reply.header('cache-control', 'no-store');
    try {
      await Promise.all([
        db.bChatRecord.findFirst({ select: { id: true } }),
        db.chatConversation.findFirst({ select: { id: true } }),
      ]);
      return { service: 'bchat', release: BCHAT_RELEASE, database: true };
    } catch {
      return reply.code(503).send({ error: { code: 'DATABASE_NOT_READY', message: 'BChat database is not ready. Check the database connection and apply the existing migrations.' } });
    }
  });

  await app.register(bchatModernRoutes);
  app.addHook('onRequest',async(req,reply)=>{
    if(req.url.split('?')[0]==='/v1/bchat/v2/people/phone'){
      return reply.code(410).send({
        error:{
          code:'USERNAME_DISCOVERY',
          message:'Use a username and contact code to add someone.'
        }
      });
    }
  });
  // Each module has one registration site. Workspace does not register extras.
  for (const routes of [
    bchatMessagingRoutes, bchatWorkspaceRoutes, bchatExtrasRoutes,
    bchatMediaRoutes, bchatInteractiveRoutes, bchatSafetyRoutes,
    bchatSyncRoutes, bchatNovaRoutes, bchatGamesRoutes, bchatBackupRoutes,
    bchatIntelligenceRoutes, bchatAutomationRoutes, bchatPushRoutes, bchatReportRoutes,
  ]) await app.register(routes);

  const stop: Array<() => void> = [];
  app.addHook('onReady', async () => {
    if (process.env.NODE_ENV === 'test') return;
    stop.push(startBChatAutomationWorker({ log: app.log }));
    stop.push(startBChatBackupWorker({ log: app.log }));
  });
  app.addHook('onClose', async () => { for (const close of stop.splice(0)) close(); });
}

