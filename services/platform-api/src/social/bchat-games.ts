import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { Prisma } from '@bazaara/db';
import { requireSocialAuth } from './common.js';
import { db, bad, json, membership, info, checkPair, state, messageAccess } from './bchat-store.js';
import { messageRequest } from './bchat-safety.js';
import { changeGame, newRound, gameName, type GameSession } from '../../../../packages/bchat-core/src/games.js';

const base = '/v1/bchat/v2/conversations/:conversationId/games';
const params = z.object({ conversationId: z.string().min(5).max(100) });
const gameParams = params.extend({ gameId: z.string().uuid() });
const input = z.object({ type: z.enum(['tic-tac-toe', 'connect-four']), opponentId: z.string().min(5).max(100), clientNonce: z.string().uuid() }).strict();
const action = z.object({ action: z.enum(['accept', 'decline', 'cancel', 'move']), expectedVersion: z.number().int().min(1), index: z.number().int().min(0).max(8).optional() }).strict();
const publicGame = (row: { id: string; data: unknown; version: number }) => ({ ...(row.data as GameSession), id: row.id.slice(5), version: row.version });

async function accessible(conversationId: string, gameId: string, userId: string) {
  await membership(conversationId, userId);
  const row = await db.bChatRecord.findUnique({ where: { id: 'game:' + gameId } });
  if (!row || row.kind !== 'GAME' || row.scopeId !== conversationId) throw bad('Game not found', 404);
  const game = publicGame(row);
  const { message } = await messageAccess(conversationId, game.messageId, userId);
  const own = await state(userId), prefs = own.chats[conversationId] ?? {};
  if (message.deletedAt || prefs.hiddenMessages?.includes(message.id) || prefs.clearedBefore && message.createdAt.toISOString() <= prefs.clearedBefore) throw bad('Game invitation is unavailable', 404);
  await checkPair(game.hostId, game.guestId);
  return { row, game };
}

export async function bchatGamesRoutes(app: FastifyInstance) {
  app.get(base, async req => {
    const { userId } = await requireSocialAuth(req), { conversationId } = params.parse(req.params);
    await membership(conversationId, userId);
    const query = z.object({ ids: z.string().max(2000).optional() }).parse(req.query);
    const ids = query.ids?.split(',').filter(Boolean);
    if (ids && (ids.length > 50 || ids.some(id => !z.string().uuid().safeParse(id).success))) throw bad('Choose up to 50 game invitations');
    const rows = await db.bChatRecord.findMany({ where: { kind: 'GAME', scopeId: conversationId, ...(ids ? { id: { in: ids.map(id => 'game:' + id) } } : {}) }, orderBy: { updatedAt: 'desc' }, take: 50 });
    const games: GameSession[] = [];
    for (const row of rows) {
      try { games.push((await accessible(conversationId, row.id.slice(5), userId)).game); }
      catch (error) { if (!(error && typeof error === 'object' && 'statusCode' in error && [403, 404].includes(Number(error.statusCode)))) throw error; }
    }
    return { games };
  });
  app.get(base + '/:gameId', async req => {
    const { userId } = await requireSocialAuth(req), p = gameParams.parse(req.params);
    return { game: (await accessible(p.conversationId, p.gameId, userId)).game };
  });
  app.post(base, { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } }, async (req, reply) => {
    const { userId } = await requireSocialAuth(req), { conversationId } = params.parse(req.params), p = input.parse(req.body);
    await membership(conversationId, userId);
    if (p.opponentId === userId) throw bad('Choose another player');
    await membership(conversationId, p.opponentId); await checkPair(userId, p.opponentId);
    if ((await messageRequest(userId, conversationId))?.pending || (await messageRequest(p.opponentId, conversationId))?.pending) throw bad('Accept the message request before sending a game invitation', 403);
    const group = await info(conversationId), own = await state(userId);
    if (group && group.type !== 'direct' && group.sendMessages === 'admins' && !group.admins.includes(userId)) throw bad('Only admins can send invitations in this group', 403);
    const previous = await db.chatMessage.findUnique({ where: { senderUserId_clientNonce: { senderUserId: userId, clientNonce: p.clientNonce } } });
    if (previous) {
      const record = await db.bChatRecord.findFirst({ where: { kind: 'GAME', scopeId: conversationId, ownerUserId: userId, data: { path: ['messageId'], equals: previous.id } } });
      if (previous.conversationId !== conversationId || !record) throw bad('This request identifier was already used', 409);
      const original = publicGame(record);
      if (original.round.type !== p.type || original.guestId !== p.opponentId) throw bad('This request identifier belongs to a different invitation', 409);
      return { game: publicGame(record) };
    }
    const gameId = crypto.randomUUID(), messageId = crypto.randomUUID(), now = new Date().toISOString();
    const game: GameSession = { id: gameId, conversationId, messageId, hostId: userId, guestId: p.opponentId, status: 'invited', round: newRound(p.type), version: 1, createdAt: now, updatedAt: now };
    const seconds = group?.disappearing ?? own.prefs.defaultTimer;
    const expiresAt = seconds ? new Date(Date.now() + seconds * 1000) : undefined;
    try {
      await db.$transaction(async tx => {
        await tx.chatMessage.create({ data: { id: messageId, conversationId, senderUserId: userId, clientNonce: p.clientNonce, body: 'Let’s play ' + gameName(p.type) } });
        await tx.bChatRecord.create({ data: { id: 'message:' + messageId, kind: 'MESSAGE', ownerUserId: userId, scopeId: conversationId, data: json({ game: { id: gameId, type: p.type }, ...(expiresAt ? { expiresAt: expiresAt.toISOString() } : {}) }), expiresAt } });
        await tx.bChatRecord.create({ data: { id: 'game:' + gameId, kind: 'GAME', ownerUserId: userId, scopeId: conversationId, memberIds: [userId, p.opponentId], data: json(game), version: 1, expiresAt } });
        await tx.chatConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')) throw error;
      const message = await db.chatMessage.findUnique({ where: { senderUserId_clientNonce: { senderUserId: userId, clientNonce: p.clientNonce } } });
      const record = message?.conversationId === conversationId ? await db.bChatRecord.findFirst({ where: { kind: 'GAME', scopeId: conversationId, ownerUserId: userId, data: { path: ['messageId'], equals: message.id } } }) : null;
      if (!record) throw bad('This request identifier was already used', 409);
      const original = publicGame(record);
      if (original.round.type !== p.type || original.guestId !== p.opponentId) throw bad('This request identifier belongs to a different invitation', 409);
      return { game: publicGame(record) };
    }
    return reply.code(201).send({ game });
  });
  app.post(base + '/:gameId/action', { config: { rateLimit: { max: 90, timeWindow: '1 minute' } } }, async req => {
    const { userId } = await requireSocialAuth(req), p = gameParams.parse(req.params), move = action.parse(req.body);
    const { row, game } = await accessible(p.conversationId, p.gameId, userId);
    await membership(p.conversationId, game.hostId); await membership(p.conversationId, game.guestId);
    if (userId !== game.hostId && userId !== game.guestId) throw bad('Only the two invited players can play', 403);
    let next: GameSession;
    try { next = changeGame(game, userId, move); } catch (error) { throw bad(error instanceof Error ? error.message : 'Invalid move', 409); }
    const result = await db.bChatRecord.updateMany({ where: { id: row.id, version: row.version }, data: { data: json(next), version: { increment: 1 } } });
    if (result.count !== 1) throw bad('The other device changed this game. Refresh and try again.', 409);
    return { game: next };
  });
}
