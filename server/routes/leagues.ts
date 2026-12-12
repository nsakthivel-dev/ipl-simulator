import { Router } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { eq, and, asc, desc, inArray } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  leagues,
  leagueParticipants,
  leagueInvitations,
  fixtures,
  matchConditions,
  pointsTables,
  playerSeasonStats,
  players,
  awards,
  seasonHistory,
  playingXis,
  matchTactics,
  matches,
  squads,
  squadPlayers,
  auctionGameIntegrations,
  auctionParticipantMappings,
} from '../db/schema.js';
import { FRANCHISES, FRANCHISE_BY_ID } from '../../shared/franchises.js';
import { evaluatePitchPermission } from '../engine/pitchPermissions.js';
import { generateIntelligentBowlingPlan } from '../engine/bowlingPlanEngine.js';
import { DEFAULT_COMPETITION_RULES, type CompetitionRules, type MatchConditions } from '../../shared/types.js';
import { requireAuth } from '../middleware/auth.js';
import { getTournamentStatisticsCentre } from '../services/tournamentStatsService.js';
import {
  createLeague,
  getSquadPlayersForFranchise,
  joinLeague,
  savePlayingXIAndTactics,
  startMultiplayerLeague,
} from '../services/leagueService.js';
import {
  simulateAllAvailableAIMatches,
  simulateSingleAIFixture,
  simulateToUserNextMatch,
} from '../services/matchService.js';
import { enrichFixturesWithWaitingInfo } from '../services/fixtureEligibility.js';
import { getFranchiseHallOfFame } from '../services/franchiseHistoryService.js';
import { getAccountDashboardSummary } from '../services/dashboardService.js';

async function requireLeagueParticipant(leagueId: string, userId: string) {
  const db = await getDb();
  const [part] = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.userId, userId)));
  if (part) return part;

  const [lg] = await db.select().from(leagues).where(eq(leagues.id, leagueId));
  if (lg && lg.hostUserId === userId) {
    return { leagueId, userId, franchiseId: null as string | null };
  }
  return null;
}
import {
  applyTrainingSession,
  confirmHumanTrainingSession,
  getTrainingCentreOverview,
  getTrainingSessionForFixture,
} from '../services/trainingService.js';
import {
  BATTING_PROGRAMMES,
  BOWLING_PROGRAMMES,
  MAX_TRAINING_BATTERS,
  MAX_TRAINING_BOWLERS,
} from '../../shared/formAndTraining.js';

export const leaguesRouter = Router();

leaguesRouter.get('/franchises', (_req, res) => {
  res.json({ franchises: FRANCHISES });
});

leaguesRouter.get('/dashboard', requireAuth, async (req, res) => {
  try {
    const summary = await getAccountDashboardSummary(req.user!.id);
    res.json(summary);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to load account dashboard' });
  }
});

leaguesRouter.get('/history/all', requireAuth, async (req, res) => {
  const db = await getDb();
  const myParts = await db
    .select({ leagueId: leagueParticipants.leagueId })
    .from(leagueParticipants)
    .where(eq(leagueParticipants.userId, req.user!.id));
  const myLeagueIds = Array.from(new Set(myParts.map((p) => p.leagueId)));
  if (myLeagueIds.length === 0) {
    res.json({ history: [] });
    return;
  }
  const rows = await db
    .select()
    .from(seasonHistory)
    .where(inArray(seasonHistory.leagueId, myLeagueIds))
    .orderBy(desc(seasonHistory.completedAt));
  res.json({ history: rows });
});

leaguesRouter.get('/', requireAuth, async (req, res) => {
  const db = await getDb();
  const myParts = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.userId, req.user!.id));

  const results = [];
  for (const part of myParts) {
    const ls = await db.select().from(leagues).where(eq(leagues.id, part.leagueId));
    if (ls[0]) {
      results.push({
        ...ls[0],
        myFranchiseId: part.franchiseId,
        myDisplayName: part.displayName,
        isHost: ls[0].hostUserId === req.user!.id,
      });
    }
  }
  res.json({ leagues: results });
});

leaguesRouter.post('/', requireAuth, async (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(80),
    seasonName: z.string().min(2).max(60).optional(),
    mode: z.enum(['single_player', 'multiplayer_async', 'multiplayer_live']),
    franchiseId: z.string().min(1),
    displayName: z.string().min(2).max(50).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid league creation payload' });
    return;
  }

  try {
    const result = await createLeague({
      userId: req.user!.id,
      displayName: parsed.data.displayName || req.user!.displayName,
      name: parsed.data.name,
      seasonName: parsed.data.seasonName,
      mode: parsed.data.mode,
      franchiseId: parsed.data.franchiseId,
    });
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

leaguesRouter.post('/join', requireAuth, async (req, res) => {
  const schema = z.object({
    roomCode: z.string().optional(),
    inviteToken: z.string().optional(),
    franchiseId: z.string().min(1),
    displayName: z.string().min(2).max(50),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid join payload' });
    return;
  }
  try {
    const result = await joinLeague({
      userId: req.user!.id,
      displayName: parsed.data.displayName,
      franchiseId: parsed.data.franchiseId,
      roomCode: parsed.data.roomCode,
      inviteToken: parsed.data.inviteToken,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

leaguesRouter.get('/invite/:token', async (req, res) => {
  const db = await getDb();
  const invs = await db
    .select()
    .from(leagueInvitations)
    .where(eq(leagueInvitations.token, String(req.params.token)));
  const inv = invs[0];
  if (!inv || inv.expiresAt < new Date()) {
    res.status(404).json({ error: 'Invitation not found or expired' });
    return;
  }
  const ls = await db.select().from(leagues).where(eq(leagues.id, inv.leagueId));
  const parts = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, inv.leagueId));
  res.json({
    league: ls[0],
    takenFranchises: parts.map((p) => p.franchiseId),
    participants: parts,
  });
});

leaguesRouter.get('/:leagueId', requireAuth, async (req, res) => {
  const db = await getDb();
  const ls = await db.select().from(leagues).where(eq(leagues.id, String(req.params.leagueId)));
  const league = ls[0];
  if (!league) {
    res.status(404).json({ error: 'League not found' });
    return;
  }
  const participants = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, league.id));
  const myPart = participants.find((p) => p.userId === req.user!.id);
  if (!myPart && league.hostUserId !== req.user!.id) {
    res.status(403).json({ error: 'Not authorized to access this league' });
    return;
  }
  const invs = await db
    .select()
    .from(leagueInvitations)
    .where(eq(leagueInvitations.leagueId, league.id));
  const standings = await db
    .select()
    .from(pointsTables)
    .where(eq(pointsTables.leagueId, league.id))
    .orderBy(desc(pointsTables.points), desc(pointsTables.nrr), desc(pointsTables.won));

  const allFx = await enrichFixturesWithWaitingInfo(league.id);

  // Check if this league was imported from an Auction
  const integRows = await db
    .select()
    .from(auctionGameIntegrations)
    .where(eq(auctionGameIntegrations.cricketLeagueId, league.id));
  const auctionIntegration = integRows[0] || null;
  const isHost = league.hostUserId === req.user!.id;
  let pendingAuctionParticipants: Array<{
    id: string;
    displayName: string;
    franchiseId: string;
    isHost: boolean;
    invitationStatus: string;
  }> = [];
  let auctionInvitations: Array<{
    id: string;
    displayName: string;
    franchiseId: string;
    isHost: boolean;
    invitationStatus: string;
    squadCount: number;
    isOnline: boolean;
    inviteToken?: string;
    expiresAt: Date;
  }> = [];

  if (auctionIntegration) {
    const mappings = await db
      .select()
      .from(auctionParticipantMappings)
      .where(eq(auctionParticipantMappings.integrationId, auctionIntegration.id));
    const leagueSquads = await db.select().from(squads).where(eq(squads.leagueId, league.id));
    const sqIdByFr = new Map(leagueSquads.map((s) => [s.franchiseId, s.id]));
    const spAll = await db
      .select({ squadId: squadPlayers.squadId })
      .from(squadPlayers)
      .where(eq(squadPlayers.leagueId, league.id));
    const countBySq = new Map<string, number>();
    for (const r of spAll) {
      countBySq.set(r.squadId, (countBySq.get(r.squadId) || 0) + 1);
    }
    const partByFr = new Map(participants.map((p) => [p.franchiseId, p]));

    pendingAuctionParticipants = mappings
      .filter((m) => m.invitationStatus !== 'JOINED' && m.invitationStatus !== 'ACCEPTED')
      .map((m) => ({
        id: m.id,
        displayName: m.displayName,
        franchiseId: m.franchiseId,
        isHost: m.isHost,
        invitationStatus: m.invitationStatus,
      }));

    auctionInvitations = mappings.map((m) => {
      const sqId = sqIdByFr.get(m.franchiseId);
      const normalizedStatus =
        m.invitationStatus === 'JOINED'
          ? 'ACCEPTED'
          : m.expiresAt < new Date() && m.invitationStatus === 'PENDING'
          ? 'EXPIRED'
          : m.invitationStatus;
      return {
        id: m.id,
        displayName: m.displayName,
        franchiseId: m.franchiseId,
        isHost: m.isHost,
        invitationStatus: normalizedStatus,
        squadCount: sqId ? countBySq.get(sqId) || 0 : 0,
        isOnline: Boolean(partByFr.get(m.franchiseId)?.isConnected),
        inviteToken: isHost ? m.inviteToken : undefined,
        expiresAt: m.expiresAt,
      };
    });
  }

  res.json({
    league,
    participants,
    pendingAuctionParticipants,
    auctionInvitations,
    auctionIntegration: auctionIntegration
      ? {
          id: auctionIntegration.id,
          auctionRoomId: auctionIntegration.auctionRoomId,
          auctionType: auctionIntegration.auctionType,
          auctionMode: auctionIntegration.auctionMode,
          importStatus: auctionIntegration.importStatus,
          missingPlayerReport: auctionIntegration.missingPlayerReport,
        }
      : null,
    invitation: invs[0] || null,
    standings,
    fixtures: allFx,
    myFranchiseId: myPart?.franchiseId ?? null,
    isHost,
  });
});

leaguesRouter.get('/:leagueId/squads', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (!access) {
    res.status(403).json({ error: 'Not authorized to access this league' });
    return;
  }
  const allSquads = [];
  for (const f of FRANCHISES) {
    try {
      const sq = await getSquadPlayersForFranchise(leagueId, f.id);
      allSquads.push({
        franchise: f,
        squadId: sq.squadId,
        players: sq.players,
      });
    } catch {
      // Skip if not initialized
    }
  }
  res.json({ squads: allSquads });
});

leaguesRouter.post('/:leagueId/ready', requireAuth, async (req, res) => {
  const db = await getDb();
  const parts = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, String(req.params.leagueId)), eq(leagueParticipants.userId, req.user!.id)));
  const p = parts[0];
  if (!p) {
    res.status(403).json({ error: 'Not a participant' });
    return;
  }
  const nextReady = typeof req.body.isReady === 'boolean' ? req.body.isReady : !p.isReady;
  await db.update(leagueParticipants).set({ isReady: nextReady }).where(eq(leagueParticipants.id, p.id));
  res.json({ isReady: nextReady });
});

leaguesRouter.post('/:leagueId/start', requireAuth, async (req, res) => {
  try {
    const result = await startMultiplayerLeague(String(req.params.leagueId), req.user!.id);
    res.json(result);
  } catch (err: any) {
    res.status(403).json({ error: err.message });
  }
});

leaguesRouter.post('/:leagueId/invite', requireAuth, async (req, res) => {
  const db = await getDb();
  const token = crypto.randomBytes(12).toString('hex');
  await db.insert(leagueInvitations).values({
    id: `inv_${crypto.randomUUID()}`,
    leagueId: String(req.params.leagueId),
    token,
    createdByUserId: req.user!.id,
    maxUses: 10,
    usesCount: 0,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  });
  res.json({ token });
});

leaguesRouter.get('/:leagueId/squad/:franchiseId', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (!access) {
    res.status(403).json({ error: 'Not authorized to access this league' });
    return;
  }
  try {
    const data = await getSquadPlayersForFranchise(leagueId, String(req.params.franchiseId));
    res.json({
      franchise: FRANCHISE_BY_ID[String(req.params.franchiseId)],
      ...data,
    });
  } catch (err: any) {
    res.status(404).json({ error: err.message });
  }
});

leaguesRouter.get('/:leagueId/franchise/:franchiseId/hall-of-fame', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (!access) {
    res.status(403).json({ error: 'Not authorized to access this league' });
    return;
  }
  try {
    const scope = req.query.scope === 'all_time' ? 'all_time' : 'current_season';
    const seasonLeagueId =
      typeof req.query.seasonLeagueId === 'string' && req.query.seasonLeagueId
        ? req.query.seasonLeagueId
        : undefined;
    const hof = await getFranchiseHallOfFame({
      leagueId,
      franchiseId: String(req.params.franchiseId),
      scope,
      seasonLeagueId,
      userId: req.user!.id,
    });
    res.json(hof);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to load franchise records' });
  }
});

leaguesRouter.post('/:leagueId/squad/:franchiseId/xi', requireAuth, async (req, res) => {
  const schema = z.object({
    fixtureId: z.string().optional(),
    playerIds: z.array(z.string()).length(11),
    battingOrder: z.array(z.string()).length(11),
    captainId: z.string(),
    viceCaptainId: z.string(),
    wicketkeeperId: z.string(),
    tactics: z.any().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Playing XI must contain 11 players and valid roles' });
    return;
  }

  const leagueId = String(req.params.leagueId);
  const franchiseId = String(req.params.franchiseId);
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (!access || access.franchiseId !== franchiseId) {
    res.status(403).json({ error: 'You can only update Playing XI for your own franchise.' });
    return;
  }
  if (parsed.data.fixtureId) {
    const db = await getDb();
    const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, parsed.data.fixtureId));
    const fx = fxRows[0];
    if (!fx || fx.leagueId !== leagueId || (fx.homeFranchiseId !== franchiseId && fx.awayFranchiseId !== franchiseId)) {
      res.status(403).json({ error: 'This fixture does not belong to your franchise. You can access matches involving your own team.' });
      return;
    }
  }

  try {
    const result = await savePlayingXIAndTactics({
      leagueId,
      fixtureId: parsed.data.fixtureId,
      franchiseId,
      userId: req.user!.id,
      playerIds: parsed.data.playerIds,
      battingOrder: parsed.data.battingOrder,
      captainId: parsed.data.captainId,
      viceCaptainId: parsed.data.viceCaptainId,
      wicketkeeperId: parsed.data.wicketkeeperId,
      tactics: parsed.data.tactics,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message, validation: err.validation });
  }
});

leaguesRouter.get('/:leagueId/fixtures/:fixtureId/prep', requireAuth, async (req, res) => {
  const db = await getDb();
  const leagueId = String(req.params.leagueId);
  const fixtureId = String(req.params.fixtureId);
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  const fx = fxRows[0];
  if (!fx || fx.leagueId !== leagueId) {
    res.status(404).json({ error: 'Fixture not found' });
    return;
  }

  const parts = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, fx.leagueId));
  const myPart = parts.find((p) => p.userId === req.user!.id);
  if (
    !myPart ||
    !myPart.franchiseId ||
    (myPart.franchiseId !== fx.homeFranchiseId && myPart.franchiseId !== fx.awayFranchiseId)
  ) {
    res.status(403).json({
      error: 'This fixture does not belong to your franchise. You can access matches involving your own team.',
      code: 'FIXTURE_ACCESS_FORBIDDEN',
    });
    return;
  }

  const condRows = await db
    .select()
    .from(matchConditions)
    .where(eq(matchConditions.fixtureId, fx.id));
  const xis = await db.select().from(playingXis).where(eq(playingXis.fixtureId, fx.id));
  const tacs = await db.select().from(matchTactics).where(eq(matchTactics.fixtureId, fx.id));
  const mRows = await db.select().from(matches).where(eq(matches.fixtureId, fx.id));
  const existingSnap = mRows[0]?.stateSnapshot as any;

  const homePart = parts.find((p) => p.franchiseId === fx.homeFranchiseId);

  const pitchPermission = evaluatePitchPermission({
    homeFranchiseId: fx.homeFranchiseId,
    awayFranchiseId: fx.awayFranchiseId,
    stage: fx.stage,
    venue: fx.venue,
    userFranchiseId: myPart?.franchiseId ?? null,
    isHomeAI: Boolean(homePart?.isAI),
    matchStatus: mRows[0]?.status ?? null,
    tossCompleted: Boolean(existingSnap?.tossState?.tossResolved),
  });

  const homeSquad = fx.homeFranchiseId
    ? await getSquadPlayersForFranchise(fx.leagueId, fx.homeFranchiseId)
    : null;
  const awaySquad = fx.awayFranchiseId
    ? await getSquadPlayersForFranchise(fx.leagueId, fx.awayFranchiseId)
    : null;

  res.json({
    fixture: fx,
    conditions: condRows[0] || null,
    pitchPermission,
    playingXis: xis,
    tactics: tacs,
    homeSquad,
    awaySquad,
    tossState: existingSnap?.tossState || null,
    matchStatus: mRows[0]?.status || null,
  });
});

leaguesRouter.post('/:leagueId/fixtures/:fixtureId/prep/auto-bowling-plan', requireAuth, async (req, res) => {
  const schema = z.object({
    franchiseId: z.string().min(1),
    playerIds: z.array(z.string()).min(11).max(11),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid Playing XI for auto-generating bowling plan.' });
    return;
  }

  const db = await getDb();
  const leagueId = String(req.params.leagueId);
  const fixtureId = String(req.params.fixtureId);

  const fxCheck = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  const fxRow = fxCheck[0];
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (
    !fxRow ||
    fxRow.leagueId !== leagueId ||
    !access ||
    !access.franchiseId ||
    access.franchiseId !== parsed.data.franchiseId ||
    (access.franchiseId !== fxRow.homeFranchiseId && access.franchiseId !== fxRow.awayFranchiseId)
  ) {
    res.status(403).json({
      error: 'This fixture does not belong to your franchise. You can access matches involving your own team.',
    });
    return;
  }

  const ls = await db.select().from(leagues).where(eq(leagues.id, leagueId));
  const league = ls[0];
  if (!league) {
    res.status(404).json({ error: 'League not found' });
    return;
  }

  const condRows = await db.select().from(matchConditions).where(eq(matchConditions.fixtureId, fixtureId));
  const { players: squadList } = await getSquadPlayersForFranchise(leagueId, parsed.data.franchiseId);
  const squadMap = new Map(squadList.map((p) => [p.id, p]));
  const xiPlayers = parsed.data.playerIds.map((id) => squadMap.get(id)).filter(Boolean) as typeof squadList;

  if (xiPlayers.length !== 11) {
    res.status(400).json({ error: 'All 11 players must belong to the franchise squad.' });
    return;
  }

  const plan = generateIntelligentBowlingPlan(
    xiPlayers,
    condRows[0] as unknown as MatchConditions | undefined,
    (league.rules as CompetitionRules) || DEFAULT_COMPETITION_RULES
  );

  res.json({ plan });
});

leaguesRouter.post('/:leagueId/fixtures/:fixtureId/prep/pitch', requireAuth, async (req, res) => {
  const schema = z.object({
    pitchType: z.enum(['batting-friendly', 'balanced', 'spin-friendly', 'pace-friendly']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid pitch profile' });
    return;
  }
  const db = await getDb();
  const leagueId = String(req.params.leagueId);
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, String(req.params.fixtureId)));
  const fx = fxRows[0];
  if (!fx || fx.leagueId !== leagueId) {
    res.status(404).json({ error: 'Fixture not found' });
    return;
  }

  const parts = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, fx.leagueId));
  const myPart = parts.find((p) => p.userId === req.user!.id);
  if (
    !myPart ||
    !myPart.franchiseId ||
    (myPart.franchiseId !== fx.homeFranchiseId && myPart.franchiseId !== fx.awayFranchiseId)
  ) {
    res.status(403).json({
      error: 'This fixture does not belong to your franchise. You can access matches involving your own team.',
      code: 'FIXTURE_ACCESS_FORBIDDEN',
    });
    return;
  }
  const homePart = parts.find((p) => p.franchiseId === fx.homeFranchiseId);
  const mRows = await db.select().from(matches).where(eq(matches.fixtureId, fx.id));
  const existingSnap = mRows[0]?.stateSnapshot as any;

  const permission = evaluatePitchPermission({
    homeFranchiseId: fx.homeFranchiseId,
    awayFranchiseId: fx.awayFranchiseId,
    stage: fx.stage,
    venue: fx.venue,
    userFranchiseId: myPart?.franchiseId ?? null,
    isHomeAI: Boolean(homePart?.isAI),
    matchStatus: mRows[0]?.status ?? null,
    tossCompleted: Boolean(existingSnap?.tossState?.tossResolved),
  });

  if (!permission.canEditPitch) {
    res.status(403).json({
      error: permission.reason,
      code: 'PITCH_EDIT_FORBIDDEN',
      pitchPermission: permission,
    });
    return;
  }

  const hostFranchise = fx.homeFranchiseId ? FRANCHISE_BY_ID[fx.homeFranchiseId] : undefined;
  const authoritativeVenue = hostFranchise?.homeStadium || fx.venue;

  const condRows = await db.select().from(matchConditions).where(eq(matchConditions.fixtureId, fx.id));
  if (condRows[0]) {
    await db
      .update(matchConditions)
      .set({ pitchType: parsed.data.pitchType, venue: authoritativeVenue })
      .where(eq(matchConditions.fixtureId, fx.id));
  } else {
    await db.insert(matchConditions).values({
      fixtureId: fx.id,
      venue: authoritativeVenue,
      pitchType: parsed.data.pitchType,
      weather: 'Clear',
      dewFactor: 0.25,
      boundaryStraight: hostFranchise?.boundaryDimensions.straight ?? 72,
      boundarySquare: hostFranchise?.boundaryDimensions.square ?? 68,
      pitchWear: 0.15,
    });
  }
  const updated = await db.select().from(matchConditions).where(eq(matchConditions.fixtureId, fx.id));
  res.json({ conditions: updated[0], pitchPermission: permission });
});

leaguesRouter.get('/:leagueId/training', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  try {
    const overview = await getTrainingCentreOverview({
      leagueId,
      userId: req.user!.id,
    });
    res.json(overview);
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to load Training Centre' });
  }
});

leaguesRouter.post('/:leagueId/training/confirm', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const db = await getDb();
  const myParts = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.userId, req.user!.id)));
  const myFranchiseId = myParts[0]?.franchiseId;
  if (!myFranchiseId) {
    return res.status(403).json({ error: 'Not a manager in this league' });
  }

  const schema = z.object({
    fixtureId: z.string().min(1),
    selections: z.array(
      z.object({
        playerId: z.string().min(1),
        category: z.enum(['batting', 'bowling', 'fielding', 'fitness']),
        programme: z.string().min(1),
        intensity: z.enum(['light', 'standard', 'intensive']).optional(),
        difficulty: z.enum(['basic', 'intermediate', 'advanced', 'elite']).optional(),
        method: z
          .enum([
            'Practice Nets',
            'Bowling Machine',
            'Target Challenge',
            'Skill Challenge',
            'Match Simulation',
            'Pressure Simulation',
            'Fitness Session',
            'Video & Tactical Analysis',
          ])
          .optional(),
      })
    ),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid training confirmation payload' });
  }

  try {
    const result = await confirmHumanTrainingSession({
      leagueId,
      fixtureId: parsed.data.fixtureId,
      franchiseId: myFranchiseId,
      selections: parsed.data.selections,
    });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to confirm training session' });
  }
});

leaguesRouter.get('/:leagueId/fixtures/:fixtureId/training', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const fixtureId = String(req.params.fixtureId);
  const db = await getDb();
  const myParts = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.userId, req.user!.id)));
  const myFranchiseId = myParts[0]?.franchiseId;
  if (!myFranchiseId) {
    return res.status(403).json({ error: 'Not a manager in this league' });
  }
  const session = await getTrainingSessionForFixture({
    leagueId,
    fixtureId,
    franchiseId: myFranchiseId,
  });
  res.json({
    session,
    maxBatters: MAX_TRAINING_BATTERS,
    maxBowlers: MAX_TRAINING_BOWLERS,
    battingProgrammes: BATTING_PROGRAMMES,
    bowlingProgrammes: BOWLING_PROGRAMMES,
  });
});

leaguesRouter.post('/:leagueId/fixtures/:fixtureId/training', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const fixtureId = String(req.params.fixtureId);
  const db = await getDb();
  const myParts = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.userId, req.user!.id)));
  const myFranchiseId = myParts[0]?.franchiseId;
  if (!myFranchiseId) {
    return res.status(403).json({ error: 'Not a manager in this league' });
  }

  const schema = z.object({
    selections: z.array(
      z.object({
        playerId: z.string().min(1),
        category: z.enum(['batting', 'bowling', 'fielding', 'fitness']),
        programme: z.string().min(1),
        intensity: z.enum(['light', 'standard', 'intensive']).optional(),
        difficulty: z.enum(['basic', 'intermediate', 'advanced', 'elite']).optional(),
        method: z
          .enum([
            'Practice Nets',
            'Bowling Machine',
            'Target Challenge',
            'Skill Challenge',
            'Match Simulation',
            'Pressure Simulation',
            'Fitness Session',
            'Video & Tactical Analysis',
          ])
          .optional(),
      })
    ),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid training selection payload' });
  }

  try {
    const result = await applyTrainingSession({
      leagueId,
      fixtureId,
      franchiseId: myFranchiseId,
      selections: parsed.data.selections,
    });
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to apply training session' });
  }
});

leaguesRouter.post('/:leagueId/simulate-to-next', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const idempotencyKey = (req.headers['x-idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
  try {
    const result = await simulateToUserNextMatch(leagueId, req.user!.id, idempotencyKey);
    const io = req.app.get('io');
    if (io) io.to(`league:${leagueId}`).emit('league:updated', { leagueId });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

leaguesRouter.post('/:leagueId/simulate-all-ai', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const idempotencyKey = (req.headers['x-idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
  try {
    const result = await simulateAllAvailableAIMatches(leagueId, idempotencyKey);
    const io = req.app.get('io');
    if (io) io.to(`league:${leagueId}`).emit('league:updated', { leagueId });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 500).json({ error: err.message });
  }
});

leaguesRouter.post('/:leagueId/fixtures/:fixtureId/simulate', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const fixtureId = String(req.params.fixtureId);
  const idempotencyKey = (req.headers['x-idempotency-key'] as string | undefined) || req.body?.idempotencyKey;
  try {
    const resMatch = await simulateSingleAIFixture(leagueId, fixtureId, idempotencyKey);
    const io = req.app.get('io');
    if (io) io.to(`league:${leagueId}`).emit('league:updated', { leagueId });
    res.json({
      ok: true,
      match: resMatch.state,
      appliedTraining: (resMatch as any).appliedTraining || [],
    });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

leaguesRouter.get('/:leagueId/stats', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (!access) {
    res.status(403).json({ error: 'Not authorized to access this league' });
    return;
  }
  const db = await getDb();
  const rows = await db
    .select({
      stat: playerSeasonStats,
      player: players,
    })
    .from(playerSeasonStats)
    .innerJoin(players, eq(playerSeasonStats.playerId, players.id))
    .where(eq(playerSeasonStats.leagueId, leagueId));

  const awRows = await db.select().from(awards).where(eq(awards.leagueId, leagueId));
  const histRows = await db
    .select()
    .from(seasonHistory)
    .where(eq(seasonHistory.leagueId, leagueId));

  res.json({
    playerStats: rows.map((r) => ({ ...r.stat, player: r.player })),
    awards: awRows,
    seasonHistory: histRows[0] || null,
  });
});

leaguesRouter.get('/:leagueId/tournament-stats', requireAuth, async (req, res) => {
  const leagueId = String(req.params.leagueId);
  const access = await requireLeagueParticipant(leagueId, req.user!.id);
  if (!access) {
    res.status(403).json({ error: 'Not authorized to access this league' });
    return;
  }
  const centre = await getTournamentStatisticsCentre(leagueId);
  if (!centre) {
    res.status(404).json({ error: 'League not found' });
    return;
  }
  res.json(centre);
});
