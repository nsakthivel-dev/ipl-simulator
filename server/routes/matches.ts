import { Router } from 'express';
import { z } from 'zod';
import { eq, asc, and, inArray } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { matches, deliveries, leagueParticipants, fixtures, leagues, playingXis, players, playerAttributes, squads, squadPlayers } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import {
  confirmTossDecision,
  getActiveMatchForLeague,
  getTossStatus,
  pauseMatch,
  resolvePvpTimeout,
  resolveToss,
  saveMatchSnapshot,
  startOrGetMatch,
  stepMatch,
  submitPvpDecision,
  updateLiveTactics,
} from '../services/matchService.js';
import { getTacticalRecommendation } from '../engine/tactics.js';
import { evaluatePlayerOfTheMatch } from '../../shared/playerOfTheMatch.js';
import type { LiveMatchState } from '../../shared/types.js';

export const matchesRouter = Router();

async function verifyCanViewMatch(
  fixtureId: string,
  userId: string
): Promise<{ fx: typeof fixtures.$inferSelect; franchiseId: string | null }> {
  const db = await getDb();
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  const fx = fxRows[0];
  if (!fx) {
    const err = new Error('Fixture not found');
    (err as any).status = 404;
    throw err;
  }

  const parts = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, fx.leagueId), eq(leagueParticipants.userId, userId)));
  const myPart = parts[0];
  if (!myPart) {
    const err = new Error('Unauthorized: not a participant of this league');
    (err as any).status = 403;
    throw err;
  }

  // Any league member can view completed matches (including AI vs AI results)
  if (fx.status.toUpperCase() === 'COMPLETED') {
    return { fx, franchiseId: myPart.franchiseId };
  }

  const isParticipantInFixture =
    Boolean(myPart.franchiseId) &&
    (myPart.franchiseId === fx.homeFranchiseId || myPart.franchiseId === fx.awayFranchiseId);
  if (!isParticipantInFixture) {
    const err = new Error('This fixture does not belong to your franchise. You can access matches involving your own team.');
    (err as any).status = 403;
    throw err;
  }

  return { fx, franchiseId: myPart.franchiseId };
}

async function verifyCanControlMatch(fixtureId: string, userId: string): Promise<{ franchiseId: string | null }> {
  const db = await getDb();
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  const fx = fxRows[0];
  if (!fx) {
    const err = new Error('Fixture not found');
    (err as any).status = 404;
    throw err;
  }

  const parts = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, fx.leagueId), eq(leagueParticipants.userId, userId)));
  const myPart = parts[0];
  if (!myPart) {
    const err = new Error('Unauthorized: not a participant of this league');
    (err as any).status = 403;
    throw err;
  }

  const isParticipantInFixture =
    Boolean(myPart.franchiseId) &&
    (myPart.franchiseId === fx.homeFranchiseId || myPart.franchiseId === fx.awayFranchiseId);
  if (!isParticipantInFixture) {
    const err = new Error('This fixture does not belong to your franchise. You can access matches involving your own team.');
    (err as any).status = 403;
    throw err;
  }

  const allParts = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, fx.leagueId));
  const homeHuman = allParts.find((p) => p.franchiseId === fx.homeFranchiseId && !p.isAI);
  const awayHuman = allParts.find((p) => p.franchiseId === fx.awayFranchiseId && !p.isAI);

  if (homeHuman && awayHuman) {
    const ls = await db.select().from(leagues).where(eq(leagues.id, fx.leagueId));
    if (ls[0]?.mode === 'multiplayer_async') {
      const xis = await db.select().from(playingXis).where(eq(playingXis.fixtureId, fx.id));
      const homeConfirmed = xis.some((x) => x.franchiseId === fx.homeFranchiseId && x.confirmed);
      const awayConfirmed = xis.some((x) => x.franchiseId === fx.awayFranchiseId && x.confirmed);
      if (!homeConfirmed || !awayConfirmed) {
        const err = new Error('Waiting for both human managers to submit their Playing XI and tactics before starting');
        (err as any).status = 409;
        throw err;
      }
    }
  }

  return { franchiseId: myPart.franchiseId };
}

matchesRouter.get('/league/:leagueId/active', requireAuth, async (req, res) => {
  try {
    const activeMatch = await getActiveMatchForLeague(String(req.params.leagueId));
    res.json({ activeMatch });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to check active match' });
  }
});

matchesRouter.get('/:fixtureId/toss', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    await verifyCanControlMatch(fixtureId, req.user!.id);
    const status = await getTossStatus(fixtureId);
    res.json(status);
  } catch (err: any) {
    res.status(err.status || 404).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/toss', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    const { franchiseId } = await verifyCanControlMatch(fixtureId, req.user!.id);
    const call = req.body?.call === 'Tails' ? 'Tails' : 'Heads';
    const result = await resolveToss({ fixtureId, franchiseId, call });
    const io = req.app.get('io');
    if (io) io.to(`match:${fixtureId}`).emit('match:state', { state: result.match, newDeliveries: [] });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/toss/decision', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    const { franchiseId } = await verifyCanControlMatch(fixtureId, req.user!.id);
    const decision = req.body?.decision === 'bowl' ? 'bowl' : 'bat';
    const result = await confirmTossDecision({ fixtureId, franchiseId, decision });
    const io = req.app.get('io');
    if (io) io.to(`match:${fixtureId}`).emit('match:state', { state: result.match, newDeliveries: [] });
    res.json(result);
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.get('/:fixtureId', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    const { fx } = await verifyCanViewMatch(fixtureId, req.user!.id);
    const db = await getDb();

    // Fast-path for already-completed matches (skips heavy buildTeamSetup / tactics / attributes)
    if (fx.status.toUpperCase() === 'COMPLETED') {
      const [mRow] = await db.select().from(matches).where(eq(matches.fixtureId, fixtureId));
      if (mRow && mRow.status === 'completed' && mRow.stateSnapshot) {
        const state = mRow.stateSnapshot as unknown as LiveMatchState;
        const playerIdsSet = new Set<string>();
        for (const innItem of [state.innings1, state.innings2].filter(Boolean)) {
          for (const b of innItem!.battingCard) playerIdsSet.add(b.playerId);
          for (const bw of innItem!.bowlingCard) playerIdsSet.add(bw.playerId);
        }
        if (state.playerOfTheMatchId) playerIdsSet.add(state.playerOfTheMatchId);
        const idList = Array.from(playerIdsSet);

        const [allDeliveries, pRows] = await Promise.all([
          db
            .select()
            .from(deliveries)
            .where(eq(deliveries.matchId, state.matchId))
            .orderBy(asc(deliveries.sequence)),
          idList.length > 0
            ? db
                .select({
                  id: players.id,
                  name: players.name,
                  role: players.role,
                  portraitUrl: players.portraitUrl,
                })
                .from(players)
                .where(inArray(players.id, idList))
            : Promise.resolve([]),
        ]);

        const playerMeta: Record<string, { role?: string; portraitUrl?: string | null; name?: string }> = {};
        const playerPortraits: Record<string, string> = {};
        for (const pr of pRows) {
          playerMeta[pr.id] = { role: pr.role, portraitUrl: pr.portraitUrl, name: pr.name };
          if (pr.portraitUrl) playerPortraits[pr.id] = pr.portraitUrl;
        }

        res.json({
          match: state,
          deliveries: allDeliveries,
          recommendation: null,
          playerMeta,
          playerPortraits,
          playerLiveMeta: {},
        });
        return;
      }
    }

    await verifyCanControlMatch(fixtureId, req.user!.id);
    const { state } = await startOrGetMatch(fixtureId);
    const allDeliveries = await db
      .select()
      .from(deliveries)
      .where(eq(deliveries.matchId, state.matchId))
      .orderBy(asc(deliveries.sequence));

    const inn = state.currentInnings === 1 ? state.innings1 : state.innings2!;
    const over = Math.floor(inn.legalBalls / 6);
    const phase = over < 6 ? 'powerplay' : over < 15 ? 'middle' : 'death';
    const batTactics =
      inn.battingFranchiseId === state.homeFranchiseId ? state.homeTactics : state.awayTactics;
    const bowlTactics =
      inn.bowlingFranchiseId === state.homeFranchiseId ? state.homeTactics : state.awayTactics;

    const recommendation = getTacticalRecommendation({
      inningsNumber: inn.inningsNumber,
      over,
      wickets: inn.wickets,
      runs: inn.runs,
      target: inn.target,
      conditions: state.conditions,
      battingApproach: batTactics.battingApproach[phase],
      bowlingPlan: bowlTactics.bowlingPlan[phase],
    });

    const playerIdsSet = new Set<string>();
    for (const innItem of [state.innings1, state.innings2].filter(Boolean)) {
      for (const b of innItem!.battingCard) playerIdsSet.add(b.playerId);
      for (const bw of innItem!.bowlingCard) playerIdsSet.add(bw.playerId);
    }
    if (state.playerOfTheMatchId) playerIdsSet.add(state.playerOfTheMatchId);

    const playerMeta: Record<string, { role?: string; portraitUrl?: string | null; name?: string }> = {};
    const playerPortraits: Record<string, string> = {};
    const playerLiveMeta: Record<
      string,
      {
        id: string;
        externalPlayerId: string | null;
        name: string;
        role: string;
        ovr: number;
        bowlingStyle: string;
        attributes?: Record<string, number>;
        portraitUrl: string | null;
        form: number;
        formTrend: 'rising' | 'stable' | 'declining';
        recentPerformances: any[];
      }
    > = {};
    const idList = Array.from(playerIdsSet);
    if (idList.length > 0) {
      const pRows = await db
        .select({
          id: players.id,
          externalPlayerId: players.externalPlayerId,
          name: players.name,
          role: players.role,
          bowlingStyle: players.bowlingStyle,
          overallRating: players.overallRating,
          portraitUrl: players.portraitUrl,
        })
        .from(players)
        .where(inArray(players.id, idList));

      const attrRows = await db
        .select()
        .from(playerAttributes)
        .where(inArray(playerAttributes.playerId, idList));
      const attrByPid = new Map(attrRows.map((a) => [a.playerId, a]));

      const spRows = await db
        .select({
          playerId: squadPlayers.playerId,
          form: squadPlayers.form,
          formTrend: squadPlayers.formTrend,
          recentPerformances: squadPlayers.recentPerformances,
          currentOvr: squadPlayers.currentOvr,
          instanceAttributes: squadPlayers.instanceAttributes,
        })
        .from(squadPlayers)
        .innerJoin(squads, eq(squadPlayers.squadId, squads.id))
        .where(and(eq(squads.leagueId, state.leagueId), inArray(squadPlayers.playerId, idList)));

      const spByPid = new Map(spRows.map((r) => [r.playerId, r]));

      for (const pr of pRows) {
        playerMeta[pr.id] = { role: pr.role, portraitUrl: pr.portraitUrl, name: pr.name };
        if (pr.portraitUrl) playerPortraits[pr.id] = pr.portraitUrl;
        const sp = spByPid.get(pr.id);
        const attr = attrByPid.get(pr.id);
        const mergedAttrs = sp?.instanceAttributes
          ? { ...(attr ? (attr as unknown as Record<string, number>) : {}), ...sp.instanceAttributes }
          : attr
          ? (attr as unknown as Record<string, number>)
          : undefined;
        playerLiveMeta[pr.id] = {
          id: pr.id,
          externalPlayerId: pr.externalPlayerId,
          name: pr.name,
          role: pr.role,
          ovr: sp?.currentOvr ?? pr.overallRating,
          bowlingStyle: pr.bowlingStyle,
          attributes: mergedAttrs,
          portraitUrl: pr.portraitUrl,
          form: sp?.form ?? 70,
          formTrend: (sp?.formTrend as 'rising' | 'stable' | 'declining') ?? 'stable',
          recentPerformances: Array.isArray(sp?.recentPerformances) ? sp!.recentPerformances : [],
        };
      }
    }

    if (state.status === 'completed') {
      const evaluated = evaluatePlayerOfTheMatch(state, allDeliveries as any, {
        forcedPlayerId: state.playerOfTheMatchId || undefined,
        playerMeta,
      });
      if (evaluated) {
        if (!state.playerOfTheMatchId) {
          state.playerOfTheMatchId = evaluated.playerId;
          await db
            .update(matches)
            .set({
              playerOfTheMatchId: evaluated.playerId,
              stateSnapshot: { ...state, playerOfTheMatch: evaluated } as unknown as Record<string, unknown>,
            })
            .where(eq(matches.id, state.matchId));
        }
        state.playerOfTheMatch = evaluated;
      }
    }

    res.json({
      match: state,
      deliveries: allDeliveries,
      playerPortraits,
      playerLiveMeta,
      recommendation,
    });
  } catch (err: any) {
    res.status(err.status || 404).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/step', requireAuth, async (req, res) => {
  const schema = z.object({
    mode: z.enum(['ball', 'over', 'innings', 'full']),
    operationId: z.string().min(4).max(128).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid simulation mode' });
    return;
  }

  try {
    const fixtureId = String(req.params.fixtureId);
    await verifyCanControlMatch(fixtureId, req.user!.id);
    const operationId =
      parsed.data.operationId ||
      (typeof req.headers['x-idempotency-key'] === 'string' ? req.headers['x-idempotency-key'] : undefined);
    const { state, newDeliveries } = await stepMatch(fixtureId, parsed.data.mode, operationId);
    const io = req.app.get('io');
    if (io) {
      io.to(`match:${fixtureId}`).emit('match:state', { state, newDeliveries });
    }
    res.json({ match: state, newDeliveries });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/pvp/decision', requireAuth, async (req, res) => {
  const schema = z.object({
    role: z.enum(['batting', 'bowling']),
    action: z.enum(['play_ball', 'skip_ball', 'skip_over', 'choose_ball', 'choose_over']),
    intent: z.enum(['Anchor', 'Rotate Strike', 'Balanced', 'Boundary Attacker', 'Aggressive Finisher']).optional(),
    deliveryType: z.string().min(1).max(60).optional(),
    overStrategy: z
      .enum(['attacking', 'defensive', 'pace_variation', 'spin_control', 'wicket_taking', 'economy'])
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid PvP decision payload' });
    return;
  }

  try {
    const fixtureId = String(req.params.fixtureId);
    const { franchiseId } = await verifyCanControlMatch(fixtureId, req.user!.id);
    if (!franchiseId) {
      res.status(403).json({ error: 'No franchise controlled' });
      return;
    }
    const result = await submitPvpDecision({
      fixtureId,
      userId: req.user!.id,
      franchiseId,
      role: parsed.data.role,
      action: parsed.data.action,
      intent: parsed.data.intent,
      deliveryType: parsed.data.deliveryType,
      overStrategy: parsed.data.overStrategy,
    });
    const io = req.app.get('io');
    if (io) {
      io.to(`match:${fixtureId}`).emit('match:state', {
        state: result.state,
        newDeliveries: result.newDeliveries,
      });
    }
    res.json({ match: result.state, newDeliveries: result.newDeliveries, resolved: result.resolved });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/pvp/timeout', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    await verifyCanControlMatch(fixtureId, req.user!.id);
    const result = await resolvePvpTimeout({
      fixtureId,
      forceTimeout: Boolean(req.body?.forceTimeout),
    });
    const io = req.app.get('io');
    if (io && result.timedOut) {
      io.to(`match:${fixtureId}`).emit('match:state', {
        state: result.state,
        newDeliveries: result.newDeliveries,
      });
    }
    res.json({ match: result.state, newDeliveries: result.newDeliveries, timedOut: result.timedOut });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/tactics', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    const { franchiseId } = await verifyCanControlMatch(fixtureId, req.user!.id);
    if (!franchiseId) {
      res.status(403).json({ error: 'No franchise controlled' });
      return;
    }
    const nextState = await updateLiveTactics({
      fixtureId,
      franchiseId,
      tactics: req.body.tactics || {},
      newBowlerId: req.body.newBowlerId,
      endAssignment: req.body.endAssignment,
    });
    const io = req.app.get('io');
    if (io) {
      io.to(`match:${fixtureId}`).emit('match:state', { state: nextState, newDeliveries: [] });
    }
    res.json({ match: nextState });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/pause', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    await verifyCanControlMatch(fixtureId, req.user!.id);
    const state = await pauseMatch(fixtureId, Boolean(req.body?.paused));
    const io = req.app.get('io');
    if (io) {
      io.to(`match:${fixtureId}`).emit('match:state', { state, newDeliveries: [] });
    }
    res.json({ match: state });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message });
  }
});

matchesRouter.post('/:fixtureId/save', requireAuth, async (req, res) => {
  try {
    const fixtureId = String(req.params.fixtureId);
    await verifyCanControlMatch(fixtureId, req.user!.id);
    const result = await saveMatchSnapshot(fixtureId, {
      pause: Boolean(req.body?.pause),
    });
    const io = req.app.get('io');
    if (io && req.body?.pause) {
      io.to(`match:${fixtureId}`).emit('match:state', { state: result.match, newDeliveries: [] });
    }
    res.json({ ok: true, ...result });
  } catch (err: any) {
    res.status(err.status || 400).json({ error: err.message || 'Failed to save match state' });
  }
});
