import { createHash } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { db, Prisma } from '@bazaara/db';
import { z } from 'zod';
import { rackPool, playPoolShot, POOL_PRIZES_MINOR, POOL_RULES, type PoolState } from '@bazaara/contracts';
import { requireAuth, requireNativeScope } from '../auth.js';
import { requirePermission } from '../authorization.js';
import { env } from '../config.js';
import { AppError } from '../errors.js';
import { driveCommand } from './finance.js';
import { transferWallet } from './wallet-ledger.js';
import { poolConfig, poolBoards, poolBudget, poolReason, type PoolConfig } from './pool-policy.js';
const base = '/v1/drive/pool', admin = '/v1/admin/drive/pool', id = z.string().min(1).max(120), key = (req: {
    headers: Record<string, unknown>;
}) => z.string().uuid().parse(req.headers['idempotency-key']);
function fail(message: string): never { throw new AppError('CONFLICT', message, 409); }
async function audit(tx: Prisma.TransactionClient, actor: string, action: string, resourceId: string, metadata: Prisma.InputJsonValue) { await tx.auditLog.create({ data: { actorUserId: actor, action: 'drive.pool.' + action, resourceType: 'DrivePoolCompetition', resourceId, metadata } }); }
async function safety(tx: Prisma.TransactionClient, userId: string) { const [profile, ride] = await Promise.all([tx.driveDriverProfile.findUnique({ where: { userId }, select: { availability: true } }), tx.driveRide.findFirst({ where: { OR: [{ riderUserId: userId }, { driverUserId: userId }], status: { notIn: ['COMPLETED', 'CANCELLED', 'CUSTOMER_CANCELLED', 'DRIVER_CANCELLED', 'CUSTOMER_NO_SHOW', 'DRIVER_NO_SHOW', 'EXPIRED'] } }, select: { id: true } })]); return !ride && (!profile || profile.availability === 'OFFLINE'); }
async function participant(req: Parameters<typeof requireAuth>[0], role?: string) { const actor = await requireAuth(req); if (actor.channel === 'NATIVE') {
    if (role)
        requireNativeScope(actor, role === 'DRIVER' ? 'drive.driver' : 'drive.rider');
    else if (!actor.scopes?.some(s => s === 'drive.driver' || s === 'drive.rider'))
        throw new AppError('FORBIDDEN', 'Drive scope required.', 403);
} const user = await db.user.findUnique({ where: { id: actor.userId } }); if (env.REGION !== 'NG' || !user || user.region !== 'NG' || user.status !== 'ACTIVE' || !['IDENTITY_VERIFIED', 'FINANCIAL_VERIFIED', 'BUSINESS_VERIFIED'].includes(user.verificationLevel))
    throw new AppError('FORBIDDEN', 'Celebration Pool requires a verified eligible Nigerian account.', 403); return actor; }
async function open(tx: Prisma.TransactionClient, competitionId: string) { const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } }); if (!c || c.state !== 'APPROVED')
    fail('This competition is unavailable.'); const config = poolConfig.parse(c.config); if (Date.now() < Date.parse(config.opensAt) || Date.now() >= Date.parse(config.closesAt))
    fail('This competition is outside its published playing window.'); return { c, config }; }
export async function poolStandings(tx: Prisma.TransactionClient, competitionId: string) { const entries = await tx.drivePoolEntry.findMany({ where: { competitionId, state: 'ELIGIBLE' }, orderBy: { createdAt: 'asc' } }), matches = await tx.drivePoolMatch.findMany({ where: { competitionId, state: 'COMPLETED' } }); return entries.map(e => ({ entryId: e.id, userId: e.userId, alias: e.alias, board: e.board, wins: matches.filter(m => m.winnerUserId === e.userId).length, played: matches.filter(m => m.playerA === e.userId || m.playerB === e.userId).length })).sort((a, b) => b.wins - a.wins || a.entryId.localeCompare(b.entryId)); }
export async function drivePoolRoutes(app: FastifyInstance) {
    app.get(base, async (req, reply) => { await participant(req); reply.header('Cache-Control', 'private, no-store'); const competitions = await db.drivePoolCompetition.findMany({ where: { state: { in: ['APPROVED', 'RESULTS_PROPOSED', 'FINAL', 'PAID', 'CLOSED', 'WITHDRAWN'] } }, orderBy: { localDate: 'desc' }, take: 24, select: { id: true, localDate: true, event: true, state: true, version: true, config: true } }); return { competitions: competitions.map(c => { const { reason, ...config } = poolConfig.parse(c.config); return { ...c, config }; }), prizesMinor: POOL_PRIZES_MINOR, rules: POOL_RULES, freeEntry: true }; });
    app.get(base + '/:id', async (req, reply) => { const actor = await participant(req); reply.header('Cache-Control', 'private, no-store'); const { id: competitionId } = z.object({ id }).parse(req.params), c = await db.drivePoolCompetition.findUnique({ where: { id: competitionId } }); if (!c || c.state === 'DRAFT')
        throw new AppError('NOT_FOUND', 'Competition not found.', 404); const config = poolConfig.parse(c.config), entry = await db.drivePoolEntry.findUnique({ where: { competitionId_userId: { competitionId, userId: actor.userId } } }); if (actor.channel === 'NATIVE' && entry)
        requireNativeScope(actor, entry.role === 'DRIVER' ? 'drive.driver' : 'drive.rider'); const safe = await safety(db, actor.userId), match = entry?.activeMatchId ? await db.drivePoolMatch.findFirst({ where: { id: entry.activeMatchId, OR: [{ playerA: actor.userId }, { playerB: actor.userId }] } }) : null, standings = await poolStandings(db, competitionId), awards = await db.drivePoolAward.findMany({ where: { competitionId }, orderBy: [{ board: 'asc' }, { rank: 'asc' }], select: { id: true, board: true, rank: true, amountMinor: true, status: true, userId: true, ledgerReference: true } }); const { reason, ...publicConfig } = config; return { competition: { id: c.id, state: c.state, version: c.version, config: publicConfig }, entry: entry ? { id: entry.id, role: entry.role, state: entry.state, alias: entry.alias, version: entry.version, queued: !!entry.queuedAt } : null, safeToPlay: safe, match: safe && match ? { id: match.id, version: match.version, state: match.state, table: match.table, seat: match.playerA === actor.userId ? 0 : 1, deadline: match.deadline, winner: match.winnerUserId === actor.userId ? 'YOU' : match.winnerUserId ? 'OPPONENT' : null, endReason: match.endReason } : null, standings: standings.map(({ userId, ...s }) => ({ ...s, you: userId === actor.userId, qualified: s.played >= config.minMatches, provisional: !['FINAL', 'PAID', 'CLOSED'].includes(c.state) })), awards: awards.map(({ userId, ledgerReference, ...a }) => ({ ...a, you: userId === actor.userId, ...(userId === actor.userId ? { ledgerReference } : {}) })), appeals: await db.drivePoolAppeal.findMany({ where: { competitionId, userId: actor.userId }, select: { id: true, text: true, state: true, resolution: true } }), rules: POOL_RULES }; });
    app.post(base + '/:id/enter', async (req) => { const input = z.object({ role: z.enum(['RIDER', 'DRIVER']), termsAccepted: z.literal(true), parked: z.literal(true) }).strict().parse(req.body), actor = await participant(req, input.role), { id: competitionId } = z.object({ id }).parse(req.params); return driveCommand({ actorId: actor.userId, scope: 'pool.enter:' + competitionId, key: key(req), payload: input, execute: async (tx) => { const { config } = await open(tx, competitionId); if (!await safety(tx, actor.userId))
            fail('Go offline and finish any active trip. Play only while safely parked.'); if (input.role === 'DRIVER' && !await tx.driveDriverProfile.findFirst({ where: { userId: actor.userId, approvalStatus: 'APPROVED' } }))
            fail('Approved driver eligibility is required.'); if (await tx.drivePoolEntry.count({ where: { competitionId } }) >= config.maxEntrants)
            fail('Entry capacity is full.'); if (await tx.drivePoolEntry.findUnique({ where: { competitionId_userId: { competitionId, userId: actor.userId } } }))
            fail('One person/account may enter once; use your existing entry.'); const entry = await tx.drivePoolEntry.create({ data: { competitionId, userId: actor.userId, role: input.role, board: config.boardMode === 'SHARED' ? 'ALL' : input.role, alias: 'Player ' + createHash('sha256').update(competitionId + actor.userId).digest('hex').slice(0, 8) } }); await audit(tx, actor.userId, 'entered', competitionId, { entryId: entry.id, termsVersion: 1, parkedAttestation: true, noCharge: true }); return { id: entry.id, state: entry.state }; } }); });
    app.post(base + '/:id/queue', async (req) => { const actor = await participant(req), { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ parked: z.literal(true), cancel: z.boolean().default(false) }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.queue:' + competitionId, key: key(req), payload: input, execute: async (tx) => { const { config } = await open(tx, competitionId), e = await tx.drivePoolEntry.findUnique({ where: { competitionId_userId: { competitionId, userId: actor.userId } } }); if (!e || e.state !== 'ELIGIBLE')
            fail('Your identity and age eligibility must be reviewed first.'); if (actor.channel === 'NATIVE')
            requireNativeScope(actor, e.role === 'DRIVER' ? 'drive.driver' : 'drive.rider'); if (input.cancel) {
            await tx.drivePoolEntry.update({ where: { id: e.id }, data: { queuedAt: null } });
            return { queued: false };
        } if (!await safety(tx, actor.userId))
            fail('Go offline and remain safely parked outside trips.'); if (e.activeMatchId) {
            const m = await tx.drivePoolMatch.findUnique({ where: { id: e.activeMatchId } });
            if (m?.state === 'PLAYING')
                return { matchId: m.id };
        } const prior = await tx.drivePoolMatch.findMany({ where: { competitionId, OR: [{ playerA: e.userId }, { playerB: e.userId }] } }); if (prior.filter(m => m.state === 'COMPLETED').length >= config.maxMatches)
            fail('You reached the published match limit.'); const opponents = new Set(prior.flatMap(m => [m.playerA, m.playerB])); const waiting = await tx.drivePoolEntry.findMany({ where: { competitionId, board: e.board, state: 'ELIGIBLE', queuedAt: { not: null }, userId: { not: e.userId } }, orderBy: { queuedAt: 'asc' }, take: 200 }); let opponent: typeof e | null = null; for (const other of waiting) {
            if (opponents.has(other.userId) || !await safety(tx, other.userId))
                continue;
            const played = await tx.drivePoolMatch.count({ where: { competitionId, OR: [{ playerA: other.userId }, { playerB: other.userId }], state: { in: ['PLAYING', 'COMPLETED'] } } });
            if (played < config.maxMatches) {
                opponent = other;
                break;
            }
        } if (!opponent) {
            await tx.drivePoolEntry.update({ where: { id: e.id }, data: { queuedAt: e.queuedAt ?? new Date(), activeMatchId: null } });
            return { queued: true };
        } const match = await tx.drivePoolMatch.create({ data: { competitionId, board: e.board, playerA: opponent.userId, playerB: e.userId, table: rackPool(), deadline: new Date(Date.now() + config.turnSeconds * 1000) } }); await tx.drivePoolEntry.updateMany({ where: { id: { in: [e.id, opponent.id] } }, data: { queuedAt: null, activeMatchId: match.id } }); await audit(tx, actor.userId, 'match.created', competitionId, { matchId: match.id, originalServerEngine: true }); return { matchId: match.id }; } }); });
    app.post(base + '/matches/:id/action', async (req) => {
        const actor = await participant(req), { id: matchId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), action: z.enum(['SHOT', 'TIMEOUT', 'FORFEIT', 'SAFETY_STOP']), parked: z.literal(true), shot: z.object({ angle: z.number().finite().min(-Math.PI).max(Math.PI), power: z.number().finite().min(.03).max(1), cue: z.object({ x: z.number().finite(), y: z.number().finite() }).strict().optional(), pocket: z.number().int().min(0).max(5).optional() }).strict().optional() }).strict().parse(req.body);
        return driveCommand({ actorId: actor.userId, scope: 'pool.match:' + matchId, key: key(req), payload: input, execute: async (tx) => {
                const m = await tx.drivePoolMatch.findUnique({ where: { id: matchId } });
                if (!m || ![m.playerA, m.playerB].includes(actor.userId))
                    throw new AppError('NOT_FOUND', 'Owned match not found.', 404);
                const own = await tx.drivePoolEntry.findUniqueOrThrow({ where: { competitionId_userId: { competitionId: m.competitionId, userId: actor.userId } } });
                if (actor.channel === 'NATIVE')
                    requireNativeScope(actor, own.role === 'DRIVER' ? 'drive.driver' : 'drive.rider');
                const c = await tx.drivePoolCompetition.findUniqueOrThrow({ where: { id: m.competitionId } }), config = poolConfig.parse(c.config);
                if (m.state !== 'PLAYING' || m.version !== input.version)
                    fail('Refresh the current match turn.');
                let state = m.table as unknown as PoolState, winner: string | null = null, end: string | null = null, matchState = 'PLAYING';
                const safe = await safety(tx, m.playerA) && await safety(tx, m.playerB);
                if (state.shot >= 500 || !safe || input.action === 'SAFETY_STOP' || c.state !== 'APPROVED' || Date.now() >= Date.parse(config.closesAt)) {
                    matchState = 'VOID';
                    end = 'Safety stop, transport activity, unavailable competition or closing time; no cheating finding.';
                }
                else if (input.action === 'FORFEIT') {
                    winner = actor.userId === m.playerA ? m.playerB : m.playerA;
                    matchState = 'COMPLETED';
                    end = 'Voluntary forfeit';
                }
                else if (input.action === 'TIMEOUT') {
                    if (Date.now() < m.deadline.getTime())
                        fail('The published turn deadline has not expired.');
                    if (config.timeout === 'VOID') {
                        matchState = 'VOID';
                        end = 'Published timeout/disconnection void policy';
                    }
                    else {
                        winner = state.turn === 0 ? m.playerB : m.playerA;
                        matchState = 'COMPLETED';
                        end = 'Published timeout/forfeit policy; appeal available';
                    }
                }
                else {
                    if (Date.now() >= m.deadline.getTime())
                        fail('Turn expired. Apply the published timeout rule.');
                    if ((state.turn === 0 ? m.playerA : m.playerB) !== actor.userId || !input.shot)
                        fail('Only the current player can submit a bounded shot.');
                    let outcome;
                    try {
                        outcome = playPoolShot(state, input.shot);
                    }
                    catch (e) {
                        fail(e instanceof Error ? e.message : 'Invalid pool shot.');
                    }
                    state = outcome.state;
                    await tx.drivePoolShot.create({ data: { matchId, actorId: actor.userId, version: m.version, input: input.shot, outcome: outcome.outcome, stateHash: createHash('sha256').update(JSON.stringify(state)).digest('hex') } });
                    if (state.winner !== null) {
                        winner = state.winner === 0 ? m.playerA : m.playerB;
                        matchState = 'COMPLETED';
                        end = state.last;
                    }
                }
                const changed = await tx.drivePoolMatch.update({ where: { id: matchId }, data: { version: { increment: 1 }, state: matchState, table: state, winnerUserId: winner, endReason: end, deadline: new Date(Date.now() + config.turnSeconds * 1000) } });
                if (matchState !== 'PLAYING')
                    await tx.drivePoolEntry.updateMany({ where: { competitionId: m.competitionId, activeMatchId: matchId }, data: { queuedAt: null } });
                await audit(tx, actor.userId, 'match.action', m.competitionId, { matchId, action: input.action, version: changed.version, state: matchState, noPayout: true });
                return { id: matchId, version: changed.version, state: matchState };
            } });
    });
    app.post(base + '/:id/appeals', async (req) => { const actor = await participant(req), { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ text: poolReason }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.appeal:' + competitionId, key: key(req), payload: input, execute: async (tx) => { const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } }); if (!c || ['PAID', 'CLOSED'].includes(c.state) || Date.now() > Date.parse(poolConfig.parse(c.config).appealDeadline) || !await tx.drivePoolEntry.findUnique({ where: { competitionId_userId: { competitionId, userId: actor.userId } } }))
            fail('Only entrants may appeal before the published deadline.'); if (await tx.drivePoolAppeal.count({ where: { competitionId, userId: actor.userId } }) >= 5)
            fail('Your five case limit is reached; use published support to add evidence.'); return tx.drivePoolAppeal.create({ data: { competitionId, userId: actor.userId, text: input.text } }); } }); });
    app.post(base + '/awards/:id/accept', async (req) => { const actor = await participant(req), { id: awardId } = z.object({ id }).parse(req.params), input = z.object({ accept: z.literal(true) }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.award.accept:' + awardId, key: key(req), payload: input, execute: async (tx) => { const a = await tx.drivePoolAward.findUnique({ where: { id: awardId }, include: { competition: true } }); if (!a || a.userId !== actor.userId || a.status !== 'APPROVED' || a.competition.state !== 'FINAL' || Date.now() > Date.parse(poolConfig.parse(a.competition.config).prizeAcceptanceDeadline))
            fail('Only your current unclaimed award can be accepted before the published deadline.'); await tx.drivePoolAward.update({ where: { id: awardId }, data: { status: 'ACCEPTED' } }); await audit(tx, actor.userId, 'award.accepted', a.competitionId, { awardId, noDebit: true }); return { id: awardId, status: 'ACCEPTED' }; } }); });
    // Privileged publication and result workflows share the existing session, role and ledger controls.
    app.get(admin, async (req, reply) => { await requirePermission(req, 'operations.mobility.manage'); reply.header('Cache-Control', 'private, no-store'); return { competitions: await db.drivePoolCompetition.findMany({ orderBy: { localDate: 'desc' }, take: 50 }), prizesMinor: POOL_PRIZES_MINOR, rules: POOL_RULES }; });
    app.get(admin + '/:id', async (req, reply) => { await requirePermission(req, 'operations.mobility.manage'); reply.header('Cache-Control', 'private, no-store'); const { id: competitionId } = z.object({ id }).parse(req.params); return { competition: await db.drivePoolCompetition.findUnique({ where: { id: competitionId } }), entries: await db.drivePoolEntry.findMany({ where: { competitionId }, take: 200 }), standings: await poolStandings(db, competitionId), matches: await db.drivePoolMatch.findMany({ where: { competitionId }, select: { id: true, state: true, board: true, playerA: true, playerB: true, winnerUserId: true, endReason: true, version: true, reviewRequestedBy: true, reviewReason: true, reviewApprovedBy: true, createdAt: true }, take: 2000 }), appeals: await db.drivePoolAppeal.findMany({ where: { competitionId }, take: 1000 }).then(rows => rows.map(a => ({ ...a, text: a.text.slice(0, 300), truncated: a.text.length > 300 }))), awards: await db.drivePoolAward.findMany({ where: { competitionId } }) }; });
    app.get(admin + '/matches/:id', async (req, reply) => { const actor = await requirePermission(req, 'operations.mobility.manage'); reply.header('Cache-Control', 'private, no-store'); const { id: matchId } = z.object({ id }).parse(req.params); await audit(db, actor.userId, 'shots.viewed', matchId, { matchId }); return { match: await db.drivePoolMatch.findUnique({ where: { id: matchId }, include: { shots: { orderBy: { version: 'asc' }, take: 500 } } }) }; });
    app.post(admin, async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'), config = poolConfig.parse(req.body); if (env.REGION !== 'NG')
        fail('Nigeria-only programme.'); return driveCommand({ actorId: actor.userId, scope: 'pool.propose', key: key(req), payload: config, execute: async (tx) => { const c = await tx.drivePoolCompetition.create({ data: { localDate: config.localDate, event: config.event, config, authoredBy: actor.userId } }); await audit(tx, actor.userId, 'proposed', c.id, { budgetMinor: poolBudget(config).toString(), reason: config.reason }); return { id: c.id, version: 1 }; } }); });
    app.post(admin + '/:id/decision', async (req) => {
        const actor = await requirePermission(req, 'operations.mobility.manage');
        await requirePermission(req, 'admin.feature_flags');
        await requirePermission(req, 'payout.manage');
        const { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), action: z.enum(['APPROVE', 'WITHDRAW']), authorizeBudget: z.boolean(), rulesReviewed: z.boolean(), reason: poolReason }).strict().parse(req.body);
        return driveCommand({ actorId: actor.userId, scope: 'pool.decision:' + competitionId, key: key(req), payload: input, execute: async (tx) => {
                const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } });
                if (!c || c.version !== input.version || env.REGION !== 'NG')
                    fail('Refresh the current Nigerian competition.');
                const config = poolConfig.parse(c.config);
                if (input.action === 'APPROVE') {
                    if (c.state !== 'DRAFT' || actor.userId === c.authoredBy || !input.authorizeBudget || !input.rulesReviewed || Date.now() >= Date.parse(config.opensAt))
                        fail('Separate Admin/Finance approval, explicit budget and complete rule review are required before opening.');
                    await transferWallet(tx, { reference: 'pool-fund:' + c.id, kind: 'DRIVE_POOL_FUNDING', amountMinor: poolBudget(config), currency: 'NGN', sourceOwner: 'system:drive-pool-funding', destinationOwner: 'drive-pool-escrow:' + c.id, description: 'Authorized competition budget, no entrant charge' });
                }
                else {
                    if (!['APPROVED', 'RESULTS_PROPOSED', 'FINAL'].includes(c.state) || await tx.drivePoolAward.count({ where: { competitionId, status: 'PAID' } }))
                        fail('A paid competition cannot be withdrawn.');
                    await transferWallet(tx, { reference: 'pool-release:' + c.id, kind: 'DRIVE_POOL_FUNDING_RELEASE', amountMinor: poolBudget(config), currency: 'NGN', sourceOwner: 'drive-pool-escrow:' + c.id, destinationOwner: 'system:drive-pool-funding', description: 'Release withdrawn competition budget' });
                    await tx.drivePoolMatch.updateMany({ where: { competitionId, state: 'PLAYING' }, data: { state: 'VOID', endReason: 'Competition withdrawn', version: { increment: 1 } } });
                    await tx.drivePoolEntry.updateMany({ where: { competitionId }, data: { queuedAt: null } });
                    await tx.drivePoolAward.deleteMany({ where: { competitionId } });
                }
                const changed = await tx.drivePoolCompetition.update({ where: { id: competitionId }, data: { state: input.action === 'APPROVE' ? 'APPROVED' : 'WITHDRAWN', version: { increment: 1 }, approvedBy: actor.userId } });
                await audit(tx, actor.userId, 'decision', competitionId, { action: input.action, reason: input.reason, budgetMinor: poolBudget(config).toString() });
                return { id: competitionId, state: changed.state, version: changed.version };
            } });
    });
    app.post(admin + '/entries/:id/review', async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'), { id: entryId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), eligible: z.boolean(), identityAndAgeChecked: z.boolean(), dedupeReference: z.string().trim().min(10).max(500), evidenceReference: poolReason, reason: poolReason }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.entry.review:' + entryId, key: key(req), payload: input, execute: async (tx) => { const e = await tx.drivePoolEntry.findUnique({ where: { id: entryId } }); if (!e || e.version !== input.version || e.userId === actor.userId || !['PENDING', 'REJECTED'].includes(e.state))
            fail('A separate staff member must review the current pending entrant.'); await open(tx, e.competitionId); if (e.state === 'REJECTED' && !await tx.drivePoolAppeal.findFirst({ where: { competitionId: e.competitionId, userId: e.userId, state: 'RESOLVED' } }))
            fail('Resolve the entrant appeal before reconsidering rejected eligibility.'); if (input.eligible && !input.identityAndAgeChecked)
            fail('Verify one-person identity, published age and eligibility using approved evidence first.'); const user = await tx.user.findUnique({ where: { id: e.userId } }); if (!user || user.status !== 'ACTIVE' || user.region !== 'NG')
            fail('Regional eligibility changed.'); const competition = await tx.drivePoolCompetition.findUniqueOrThrow({ where: { id: e.competitionId } }), config = poolConfig.parse(competition.config); if (input.eligible && user.birthDate) {
            const cutoff = new Date();
            cutoff.setUTCFullYear(cutoff.getUTCFullYear() - config.minAge);
            if (user.birthDate > cutoff)
                fail('The recorded birth date is below the published age limit.');
        } const personHash = createHash('sha256').update(e.competitionId + '|' + input.dedupeReference).digest('hex'); const other = await tx.drivePoolEntry.findFirst({ where: { competitionId: e.competitionId, personHash, id: { not: e.id } } }); if (other)
            fail('This verified person already has an entry. Resolve duplicate identity through support.'); const row = await tx.drivePoolEntry.update({ where: { id: entryId }, data: { state: input.eligible ? 'ELIGIBLE' : 'REJECTED', version: { increment: 1 }, reviewedBy: actor.userId, evidenceReference: input.evidenceReference, personHash } }); await audit(tx, actor.userId, 'eligibility', e.competitionId, { entryId, state: row.state, reason: input.reason }); return { id: entryId, state: row.state, version: row.version }; } }); });
    app.get(admin + '/appeals/:id', async (req, reply) => { const actor = await requirePermission(req, 'operations.mobility.manage'); reply.header('Cache-Control', 'private, no-store'); const { id: appealId } = z.object({ id }).parse(req.params); const appeal = await db.drivePoolAppeal.findUnique({ where: { id: appealId } }); if (!appeal)
        throw new AppError('NOT_FOUND', 'Appeal not found.', 404); await audit(db, actor.userId, 'appeal.viewed', appeal.competitionId, { appealId }); return { appeal }; });
    app.post(admin + '/appeals/:id/resolve', async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'), { id: appealId } = z.object({ id }).parse(req.params), input = z.object({ resolution: poolReason }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.appeal.resolve:' + appealId, key: key(req), payload: input, execute: async (tx) => { const a = await tx.drivePoolAppeal.findUnique({ where: { id: appealId } }); if (!a || a.state !== 'OPEN' || a.userId === actor.userId)
            fail('A separate reviewer must resolve this open appeal.'); await tx.drivePoolAppeal.update({ where: { id: appealId }, data: { state: 'RESOLVED', resolvedBy: actor.userId, resolution: input.resolution } }); await audit(tx, actor.userId, 'appeal.resolved', a.competitionId, { appealId, resolution: input.resolution }); return { id: appealId, state: 'RESOLVED' }; } }); });
    app.post(admin + '/matches/:id/review', async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'), { id: matchId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), action: z.enum(['REQUEST_VOID', 'APPROVE_VOID', 'REJECT_VOID']), reason: poolReason }).strict().parse(req.body); if (input.action !== 'REQUEST_VOID')
        await requirePermission(req, 'admin.feature_flags'); return driveCommand({ actorId: actor.userId, scope: 'pool.match.review:' + matchId, key: key(req), payload: input, execute: async (tx) => { const m = await tx.drivePoolMatch.findUnique({ where: { id: matchId }, include: { competition: true } }); if (!m || m.version !== input.version || m.state !== 'COMPLETED' || ![m.competition.state].some(s => ['APPROVED', 'RESULTS_PROPOSED'].includes(s)) || [m.playerA, m.playerB].includes(actor.userId))
            fail('Review only current completed matches before final awards; participants cannot moderate themselves.'); if (Date.now() > Date.parse(poolConfig.parse(m.competition.config).appealDeadline))
            fail('Match corrections must allow the published appeal window. Withdraw the unpaid competition for later evidence instead of silently changing closed results.'); if (input.action === 'REQUEST_VOID') {
            if (m.reviewRequestedBy)
                fail('A review request is already pending.');
            await tx.drivePoolMatch.update({ where: { id: matchId }, data: { version: { increment: 1 }, reviewRequestedBy: actor.userId, reviewReason: input.reason } });
        }
        else {
            if (!m.reviewRequestedBy || m.reviewRequestedBy === actor.userId)
                fail('A different authorized reviewer must decide the evidenced request.');
            await tx.drivePoolMatch.update({ where: { id: matchId }, data: { version: { increment: 1 }, reviewRequestedBy: null, reviewApprovedBy: actor.userId, ...(input.action === 'APPROVE_VOID' ? { state: 'VOID', winnerUserId: null, endReason: 'Independent evidenced match review; appeal remains available' } : {}) } });
            if (input.action === 'APPROVE_VOID')
                await tx.drivePoolCompetition.update({ where: { id: m.competitionId }, data: { version: { increment: 1 }, state: 'APPROVED', results: Prisma.JsonNull, resultAuthor: null, resultApprover: null } });
        } await audit(tx, actor.userId, 'match.review', m.competitionId, { matchId, action: input.action, reason: input.reason, priorWinner: m.winnerUserId }); return { id: matchId, reviewRecorded: true }; } }); });
    app.post(admin + '/:id/results', async (req) => {
        const actor = await requirePermission(req, 'operations.mobility.manage'), { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), boards: z.array(z.object({ board: z.enum(['ALL', 'RIDER', 'DRIVER']), entryIds: z.array(id).length(5) }).strict()).min(1).max(2), matchRecordsReviewed: z.literal(true), tieResolutionReference: poolReason, reason: poolReason }).strict().parse(req.body);
        return driveCommand({ actorId: actor.userId, scope: 'pool.results:' + competitionId, key: key(req), payload: input, execute: async (tx) => {
                const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } });
                if (!c || !['APPROVED', 'RESULTS_PROPOSED'].includes(c.state) || c.version !== input.version)
                    fail('Refresh this open results revision.');
                const config = poolConfig.parse(c.config);
                if (Date.now() < Date.parse(config.appealDeadline) || await tx.drivePoolAppeal.count({ where: { competitionId, state: 'OPEN' } }) || await tx.drivePoolMatch.count({ where: { competitionId, reviewRequestedBy: { not: null } } }))
                    fail('Close play, wait for appeals and resolve all open cases first.');
                const boards = poolBoards(config);
                if (input.boards.length !== boards.length || new Set(input.boards.map(b => b.board)).size !== boards.length || input.boards.some(b => !boards.includes(b.board)))
                    fail('Use exactly the approved shared/separate boards.');
                const standings = await poolStandings(tx, competitionId);
                for (const board of input.boards) {
                    const qualified = standings.filter(e => e.board === board.board && e.played >= config.minMatches);
                    if (new Set(board.entryIds).size !== 5 || board.entryIds.some(entry => !qualified.some(q => q.entryId === entry)))
                        fail('Choose five distinct eligible qualified entrants.');
                    const selected = board.entryIds.map(entry => qualified.find(q => q.entryId === entry)!);
                    if (selected.some((e, i) => i > 0 && e.wins > selected[i - 1]!.wins) || qualified.some(q => !board.entryIds.includes(q.entryId) && q.wins > selected[4]!.wins))
                        fail('Ranking must respect authoritative match wins; apply the published reviewed rule only within tied wins.');
                    if (selected.some(e => e.userId === actor.userId))
                        fail('An entrant cannot propose their own winning results.');
                }
                await tx.drivePoolMatch.updateMany({ where: { competitionId, state: 'PLAYING' }, data: { state: 'VOID', version: { increment: 1 }, endReason: 'Unfinished at published close; no cheating finding' } });
                const results = { boards: input.boards, standings, tieResolutionReference: input.tieResolutionReference, reason: input.reason, matchRecordsReviewed: true };
                const row = await tx.drivePoolCompetition.update({ where: { id: competitionId }, data: { state: 'RESULTS_PROPOSED', version: { increment: 1 }, resultAuthor: actor.userId, resultApprover: null, results } });
                await audit(tx, actor.userId, 'results.proposed', competitionId, { version: row.version, reason: input.reason });
                return { id: competitionId, version: row.version, state: row.state };
            } });
    });
    app.post(admin + '/:id/finalize', async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'); await requirePermission(req, 'admin.feature_flags'); const { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), resultsAndAppealsChecked: z.literal(true), reason: poolReason }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.finalize:' + competitionId, key: key(req), payload: input, execute: async (tx) => { const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } }); if (!c || c.state !== 'RESULTS_PROPOSED' || c.version !== input.version || c.resultAuthor === actor.userId || !c.results || await tx.drivePoolAppeal.count({ where: { competitionId, state: 'OPEN' } }) || await tx.drivePoolMatch.count({ where: { competitionId, reviewRequestedBy: { not: null } } }))
            fail('A separate reviewer must approve current results after all appeals.'); const results = c.results as {
            boards: {
                board: string;
                entryIds: string[];
            }[];
        }; for (const board of results.boards)
            for (const [rank, entryId] of board.entryIds.entries()) {
                const e = await tx.drivePoolEntry.findUniqueOrThrow({ where: { id: entryId } });
                if (e.userId === actor.userId || e.state !== 'ELIGIBLE')
                    fail('Reviewers cannot award themselves or ineligible entrants.');
                await tx.drivePoolAward.create({ data: { competitionId, userId: e.userId, board: board.board, rank: rank + 1, amountMinor: POOL_PRIZES_MINOR[rank]! } });
            } const row = await tx.drivePoolCompetition.update({ where: { id: competitionId }, data: { state: 'FINAL', resultApprover: actor.userId, version: { increment: 1 } } }); await audit(tx, actor.userId, 'results.final', competitionId, { reason: input.reason }); return { id: competitionId, state: row.state, version: row.version }; } }); });
    app.post(admin + '/:id/payout', async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'); await requirePermission(req, 'payout.manage'); const { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), authorizeExactBudget: z.literal(true), acceptanceAndWalletsChecked: z.literal(true), reason: poolReason }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.payout:' + competitionId, key: key(req), payload: input, execute: async (tx) => { const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } }); if (!c || c.state !== 'FINAL' || c.version !== input.version || [c.resultAuthor, c.resultApprover].includes(actor.userId) || await tx.drivePoolAppeal.count({ where: { competitionId, state: 'OPEN' } }))
            fail('A separate Finance reviewer must authorize the finalized funded award list.'); const config = poolConfig.parse(c.config), awards = await tx.drivePoolAward.findMany({ where: { competitionId } }); if (awards.length !== poolBoards(config).length * 5 || awards.reduce((s, a) => s + BigInt(a.amountMinor), 0n) !== poolBudget(config))
            fail('Award totals do not match the approved budget.'); const payable = awards.filter(a => a.status === 'ACCEPTED'); if (!payable.length)
            fail('No accepted unpaid awards are available.'); for (const a of payable) {
            const user = await tx.user.findUnique({ where: { id: a.userId } });
            if (a.userId === actor.userId || !user || user.region !== 'NG' || user.status !== 'ACTIVE')
                fail('Review winner eligibility before paying.');
            const wallet = await tx.wallet.findUnique({ where: { ownerKey_currency: { ownerKey: 'user:' + a.userId, currency: 'NGN' } } });
            if (!wallet || wallet.status !== 'ACTIVE')
                fail('Each winner must have an existing active NGN Wallet; resolve unclaimed awards using published terms.');
            const reference = 'pool-prize:' + a.id;
            await transferWallet(tx, { reference, kind: 'DRIVE_POOL_PRIZE', amountMinor: BigInt(a.amountMinor), currency: 'NGN', sourceOwner: 'drive-pool-escrow:' + competitionId, destinationOwner: wallet.ownerKey, destinationUserId: a.userId, description: 'Approved Celebration Pool rank ' + a.rank });
            await tx.drivePoolAward.update({ where: { id: a.id }, data: { status: 'PAID', ledgerReference: reference } });
        } const row = await tx.drivePoolCompetition.update({ where: { id: competitionId }, data: { state: awards.every(a => a.status === 'PAID' || a.status === 'ACCEPTED' || a.status === 'UNCLAIMED_RELEASED') ? (awards.some(a => a.status === 'UNCLAIMED_RELEASED') ? 'CLOSED' : 'PAID') : 'FINAL', version: { increment: 1 } } }); await audit(tx, actor.userId, 'paid', competitionId, { reason: input.reason, budgetMinor: poolBudget(config).toString(), noDriverTripMoney: true }); return { id: competitionId, state: row.state, version: row.version }; } }); });
    app.post(admin + '/:id/unclaimed', async (req) => { const actor = await requirePermission(req, 'operations.mobility.manage'); await requirePermission(req, 'admin.feature_flags'); await requirePermission(req, 'payout.manage'); const { id: competitionId } = z.object({ id }).parse(req.params), input = z.object({ version: z.number().int().positive(), publishedUnclaimedTermsChecked: z.literal(true), authorizeRelease: z.literal(true), reason: poolReason }).strict().parse(req.body); return driveCommand({ actorId: actor.userId, scope: 'pool.unclaimed:' + competitionId, key: key(req), payload: input, execute: async (tx) => { const c = await tx.drivePoolCompetition.findUnique({ where: { id: competitionId } }); if (!c || c.state !== 'FINAL' || c.version !== input.version || [c.resultAuthor, c.resultApprover].includes(actor.userId) || await tx.drivePoolAppeal.count({ where: { competitionId, state: 'OPEN' } }))
            fail('A separate authorized Finance/Admin reviewer must resolve finalized unclaimed awards.'); const config = poolConfig.parse(c.config); if (Date.now() <= Date.parse(config.prizeAcceptanceDeadline))
            fail('The published award acceptance deadline has not expired.'); const awards = await tx.drivePoolAward.findMany({ where: { competitionId } }), unclaimed = awards.filter(a => a.status === 'APPROVED'); if (!unclaimed.length)
            fail('No expired unaccepted awards remain.'); const amount = unclaimed.reduce((sum, a) => sum + BigInt(a.amountMinor), 0n); await transferWallet(tx, { reference: 'pool-unclaimed:' + competitionId, kind: 'DRIVE_POOL_UNCLAIMED_RELEASE', currency: 'NGN', amountMinor: amount, sourceOwner: 'drive-pool-escrow:' + competitionId, destinationOwner: 'system:drive-pool-funding', description: 'Explicitly reviewed expired unaccepted pool prizes' }); await tx.drivePoolAward.updateMany({ where: { id: { in: unclaimed.map(a => a.id) } }, data: { status: 'UNCLAIMED_RELEASED' } }); const changed = await tx.drivePoolCompetition.update({ where: { id: competitionId }, data: { version: { increment: 1 }, state: awards.every(a => ['PAID', 'UNCLAIMED_RELEASED', 'APPROVED'].includes(a.status)) ? 'CLOSED' : 'FINAL' } }); await audit(tx, actor.userId, 'unclaimed.released', competitionId, { amountMinor: amount.toString(), awardIds: unclaimed.map(a => a.id), reason: input.reason, noEntrantDebit: true }); return { id: competitionId, state: changed.state, version: changed.version }; } }); });
}
