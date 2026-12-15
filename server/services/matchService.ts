import crypto from 'crypto';
import { eq, and, asc, desc } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  leagues,
  leagueParticipants,
  fixtures,
  matchConditions,
  playingXis,
  matchTactics,
  matches,
  innings,
  deliveries,
  fieldingEvents,
  battingScorecards,
  bowlingScorecards,
  partnerships,
  pointsTables,
  playerSeasonStats,
  squads,
  squadPlayers,
  awards,
  seasonHistory,
  auditEvents,
} from '../db/schema.js';
import { FRANCHISE_BY_ID, type AIPersonality } from '../../shared/franchises.js';
import { invalidateFranchiseHistoryCache } from './franchiseHistoryService.js';
import type {
  BatterApproach,
  CompetitionRules,
  DeliveryRecord,
  LiveMatchState,
  MatchConditions,
  MatchTacticsPlan,
  PlayerSummary,
  PvpOverStrategy,
} from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';
import { getSquadPlayersForFranchise } from './leagueService.js';
import { selectAIPlayingXI } from '../engine/aiManager.js';
import { buildDefaultTactics } from '../engine/tactics.js';
import { getMatchPhase, validateFieldPlacement } from '../engine/fielding.js';
import { validateBowlerEligibility } from '../engine/bowlingEligibility.js';
import {
  getDefaultLiveBowlingTactics,
  getSupportedVariationsForBowler,
  mapVariationToLegacyStrategy,
  validateLiveBowlingTactics,
} from '../../shared/bowlingCapabilities.js';
import {
  createInitialMatchState,
  createInningsState,
  simulateFullMatch,
  simulateInnings,
  simulateNextBall,
  simulateOver,
  type MatchEngineContext,
  type TeamMatchSetup,
} from '../engine/matchEngine.js';
import { calculateNRR } from '../engine/seasonEngine.js';
import { generateDeterministicConditions } from '../engine/conditions.js';
import { SeededRNG } from '../engine/rng.js';
import { resolveFairCoinToss } from '../engine/toss.js';
import {
  buildControlMap,
  getNextUnlockableFixtureId,
  normalizeStatus,
  syncLeagueFixturesControl,
  withLeagueSimulationLock,
} from './fixtureEligibility.js';
import { computePostMatchFormDelta } from '../../shared/formAndTraining.js';
import {
  commitPendingHumanTrainingSessions,
  runAITrainingForFixture,
} from './trainingService.js';

async function buildTeamSetup(
  leagueId: string,
  fixtureId: string,
  franchiseId: string,
  conditions: MatchConditions,
  matchNumber: number,
  rules: CompetitionRules
): Promise<TeamMatchSetup> {
  const db = await getDb();
  const { squadMeta, players: squadList } = await getSquadPlayersForFranchise(leagueId, franchiseId);
  const playerMap = new Map(squadList.map((p) => [p.id, p]));

  const xiRows = await db
    .select()
    .from(playingXis)
    .where(and(eq(playingXis.fixtureId, fixtureId), eq(playingXis.franchiseId, franchiseId)));
  const tacRows = await db
    .select()
    .from(matchTactics)
    .where(and(eq(matchTactics.fixtureId, fixtureId), eq(matchTactics.franchiseId, franchiseId)));

  const partRows = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.franchiseId, franchiseId)));
  const part = partRows[0];

  let playerIds: string[] = [];
  let battingOrder: string[] = [];
  let captainId = squadMeta.captainId;
  let viceCaptainId = squadMeta.viceCaptainId;
  let wicketkeeperId = squadMeta.wicketkeeperId;
  let tactics: MatchTacticsPlan | undefined = tacRows[0]?.tactics as unknown as MatchTacticsPlan | undefined;

  if (xiRows[0]) {
    playerIds = xiRows[0].playerIds;
    battingOrder = xiRows[0].battingOrder;
    captainId = xiRows[0].captainId;
    viceCaptainId = xiRows[0].viceCaptainId;
    wicketkeeperId = xiRows[0].wicketkeeperId;
  } else if (part?.isAI) {
    const aiPick = selectAIPlayingXI(
      squadList,
      (part.aiPersonality as AIPersonality) || 'balanced',
      conditions,
      matchNumber,
      rules
    );
    playerIds = aiPick.playerIds;
    battingOrder = aiPick.battingOrder;
    captainId = aiPick.captainId;
    viceCaptainId = aiPick.viceCaptainId;
    wicketkeeperId = aiPick.wicketkeeperId;
    if (!tactics) tactics = aiPick.tactics;
  } else {
    // Use squad's saved default XI
    const spRows = await db
      .select()
      .from(squadPlayers)
      .where(and(eq(squadPlayers.squadId, squadMeta.id), eq(squadPlayers.inPlayingXI, true)))
      .orderBy(asc(squadPlayers.battingOrder));
    if (spRows.length === rules.playingXISize) {
      playerIds = spRows.map((r) => r.playerId);
      battingOrder = [...playerIds];
    } else {
      const aiFallback = selectAIPlayingXI(squadList, 'balanced', conditions, matchNumber, rules);
      playerIds = aiFallback.playerIds;
      battingOrder = aiFallback.battingOrder;
      captainId = aiFallback.captainId;
      viceCaptainId = aiFallback.viceCaptainId;
      wicketkeeperId = aiFallback.wicketkeeperId;
    }
  }

  const xiPlayers = playerIds.map((id) => playerMap.get(id)!).filter(Boolean);
  if (!tactics) {
    tactics = (squadMeta.defaultTactics as MatchTacticsPlan) || buildDefaultTactics(xiPlayers, battingOrder);
  }

  return {
    franchiseId,
    xiPlayers,
    battingOrder,
    captainId: captainId || xiPlayers[0]?.id || '',
    viceCaptainId: viceCaptainId || xiPlayers[1]?.id || xiPlayers[0]?.id || '',
    wicketkeeperId: wicketkeeperId || xiPlayers[0]?.id || '',
    tactics,
    isAI: Boolean(part?.isAI),
  };
}

export async function getTossStatus(fixtureId: string) {
  const db = await getDb();
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  const fx = fxRows[0];
  if (!fx) throw new Error('Fixture not found');

  const condRows = await db.select().from(matchConditions).where(eq(matchConditions.fixtureId, fixtureId));
  const xis = await db.select().from(playingXis).where(eq(playingXis.fixtureId, fixtureId));
  const mRows = await db.select().from(matches).where(eq(matches.fixtureId, fixtureId));
  const parts = await db.select().from(leagueParticipants).where(eq(leagueParticipants.leagueId, fx.leagueId));
  const snap = mRows[0]?.stateSnapshot as unknown as LiveMatchState | undefined;

  return {
    fixture: fx,
    conditions: condRows[0] || null,
    preparationCompleted: xis.some((x) => x.confirmed),
    matchStatus: mRows[0]?.status || null,
    tossState: snap?.tossState || null,
    participants: parts.map((p) => ({ franchiseId: p.franchiseId, isAI: p.isAI, userId: p.userId })),
  };
}

const tossLocks = new Map<string, Promise<unknown>>();

export async function resolveToss(params: {
  fixtureId: string;
  franchiseId: string | null;
  call?: 'Heads' | 'Tails';
}) {
  const prev = tossLocks.get(params.fixtureId) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  const chained = prev.then(() => gate);
  tossLocks.set(params.fixtureId, chained);
  await prev;

  try {
    const db = await getDb();
    const existingMatches = await db.select().from(matches).where(eq(matches.fixtureId, params.fixtureId));
    if (existingMatches[0]) {
      const snap = existingMatches[0].stateSnapshot as unknown as LiveMatchState;
      if (snap.tossState) {
        return { match: snap, tossState: snap.tossState, idempotent: true };
      }
    }

    const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, params.fixtureId));
    const fx = fxRows[0];
    if (!fx || !fx.homeFranchiseId || !fx.awayFranchiseId) {
      throw new Error('Fixture not found or teams not determined');
    }

    const parts = await db.select().from(leagueParticipants).where(eq(leagueParticipants.leagueId, fx.leagueId));
    const homePart = parts.find((p) => p.franchiseId === fx.homeFranchiseId);
    const awayPart = parts.find((p) => p.franchiseId === fx.awayFranchiseId);
    const isPvP = Boolean(homePart && !homePart.isAI && awayPart && !awayPart.isAI);
    if (isPvP && params.franchiseId !== fx.homeFranchiseId) {
      const err: any = new Error('Only the home captain can call Heads or Tails in an online PvP match');
      err.status = 403;
      throw err;
    }

    const callerFranchiseId = params.franchiseId || fx.awayFranchiseId;
    const call: 'Heads' | 'Tails' = params.call === 'Tails' ? 'Tails' : 'Heads';
    const matchId = existingMatches[0]?.id || `mt_${crypto.randomUUID()}`;
    const seed = existingMatches[0]?.seed || `${fx.leagueId}:${fx.id}:${crypto.randomBytes(4).toString('hex')}`;
    const otherFranchiseId =
      callerFranchiseId === fx.homeFranchiseId ? fx.awayFranchiseId : fx.homeFranchiseId;

    const { coinResult, winnerFranchiseId } = resolveFairCoinToss({
      userCall: call,
      callerFranchiseId,
      opponentFranchiseId: otherFranchiseId,
    });

    const winnerPart = parts.find((p) => p.franchiseId === winnerFranchiseId);
    const winnerIsAI = !winnerPart || winnerPart.isAI;

    const condRows = await db.select().from(matchConditions).where(eq(matchConditions.fixtureId, fx.id));
    const cond = condRows[0];
    const chaseBias = (cond?.dewFactor ?? 0.25) > 0.35 || cond?.pitchType === 'batting-friendly' ? 0.68 : 0.52;
    const rng = new SeededRNG(`${seed}:ai-decision`);
    const aiDecision: 'bat' | 'bowl' = rng.next() < chaseBias ? 'bowl' : 'bat';

    const tossState = {
      callerFranchiseId,
      call,
      coinResult,
      winnerFranchiseId,
      decision: winnerIsAI ? aiDecision : null,
      confirmed: winnerIsAI,
    };

    const { state } = await startOrGetMatch(params.fixtureId, {
      matchId,
      seed,
      tossOverride: {
        winnerFranchiseId,
        decision: aiDecision,
        tossState,
      },
      initialStatus: winnerIsAI ? 'in_progress' : 'scheduled',
    });

    return { match: state, tossState: state.tossState!, idempotent: false };
  } finally {
    release();
    if (tossLocks.get(params.fixtureId) === chained) {
      tossLocks.delete(params.fixtureId);
    }
  }
}

export async function confirmTossDecision(params: {
  fixtureId: string;
  franchiseId: string | null;
  decision: 'bat' | 'bowl';
}) {
  const db = await getDb();
  const mRows = await db.select().from(matches).where(eq(matches.fixtureId, params.fixtureId));
  const m = mRows[0];
  if (!m) throw new Error('Toss has not been resolved yet');
  const snap = m.stateSnapshot as unknown as LiveMatchState;
  if (!snap.tossState) throw new Error('Toss state missing');
  if (snap.tossState.confirmed && snap.tossState.decision) {
    return { match: snap, tossState: snap.tossState, idempotent: true };
  }
  if (params.franchiseId && snap.tossState.winnerFranchiseId !== params.franchiseId) {
    const err: any = new Error('Only the toss-winning captain can choose to bat or bowl');
    err.status = 403;
    throw err;
  }

  const { ctx } = await startOrGetMatch(params.fixtureId);
  const batFirstIsHome =
    (snap.tossState.winnerFranchiseId === snap.homeFranchiseId && params.decision === 'bat') ||
    (snap.tossState.winnerFranchiseId === snap.awayFranchiseId && params.decision === 'bowl');

  const firstBat = batFirstIsHome ? ctx.homeSetup : ctx.awaySetup;
  const firstBowl = batFirstIsHome ? ctx.awaySetup : ctx.homeSetup;

  snap.tossWinnerId = snap.tossState.winnerFranchiseId;
  snap.tossDecision = params.decision;
  snap.tossState = {
    ...snap.tossState,
    decision: params.decision,
    confirmed: true,
  };
  snap.status = 'in_progress';
  snap.innings1 = createInningsState(1, firstBat, firstBowl, null);

  await db
    .update(matches)
    .set({
      status: 'in_progress',
      tossWinnerId: snap.tossWinnerId,
      tossDecision: snap.tossDecision,
      stateSnapshot: snap as unknown as Record<string, unknown>,
    })
    .where(eq(matches.id, m.id));

  await db
    .update(fixtures)
    .set({ status: 'IN_PROGRESS', matchId: m.id })
    .where(eq(fixtures.id, params.fixtureId));

  return { match: snap, tossState: snap.tossState, idempotent: false };
}

export async function startOrGetMatch(
  fixtureId: string,
  initOptions?: {
    matchId?: string;
    seed?: string;
    tossOverride?: {
      winnerFranchiseId: string;
      decision: 'bat' | 'bowl';
      tossState?: NonNullable<LiveMatchState['tossState']>;
    };
    initialStatus?: 'scheduled' | 'in_progress';
  }
): Promise<{
  state: LiveMatchState;
  ctx: MatchEngineContext;
}> {
  const db = await getDb();
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
  const fx = fxRows[0];
  if (!fx || !fx.homeFranchiseId || !fx.awayFranchiseId) {
    throw new Error('Fixture not found or teams not yet determined');
  }

  const lsRows = await db.select().from(leagues).where(eq(leagues.id, fx.leagueId));
  const league = lsRows[0];
  const rules = (league?.rules as CompetitionRules) || DEFAULT_COMPETITION_RULES;

  const condRows = await db.select().from(matchConditions).where(eq(matchConditions.fixtureId, fixtureId));
  const condRow = condRows[0];
  const conditions: MatchConditions = condRow
    ? {
        pitchType: condRow.pitchType as MatchConditions['pitchType'],
        weather: condRow.weather as MatchConditions['weather'],
        dewFactor: condRow.dewFactor,
        dayNight: condRow.dayNight,
        boundaryStraight: condRow.boundaryStraight,
        boundarySquare: condRow.boundarySquare,
        pitchWear: condRow.pitchWear,
        venue: condRow.venue,
      }
    : {
        pitchType: 'balanced',
        weather: 'Clear',
        dewFactor: 0.2,
        dayNight: true,
        boundaryStraight: 72,
        boundarySquare: 68,
        pitchWear: 0.15,
        venue: fx.venue,
      };

  const homeSetup = await buildTeamSetup(
    fx.leagueId,
    fixtureId,
    fx.homeFranchiseId,
    conditions,
    fx.matchNumber,
    rules
  );
  const awaySetup = await buildTeamSetup(
    fx.leagueId,
    fixtureId,
    fx.awayFranchiseId,
    conditions,
    fx.matchNumber,
    rules
  );

  const playersById = new Map<string, PlayerSummary>();
  for (const p of homeSetup.xiPlayers) playersById.set(p.id, p);
  for (const p of awaySetup.xiPlayers) playersById.set(p.id, p);

  const ctx: MatchEngineContext = { playersById, homeSetup, awaySetup, rules };

  const existingMatches = await db.select().from(matches).where(eq(matches.fixtureId, fixtureId));
  if (existingMatches[0]) {
    const restored = existingMatches[0].stateSnapshot as unknown as LiveMatchState;

    // Ensure playersById and team setups contain every player referenced in the persisted match snapshot
    // (guards against AI XI re-selection or squad/XI edits after match start causing undefined.id crashes).
    const referencedIds = new Set<string>();
    const teamCardIds: Record<string, Set<string>> = {
      [homeSetup.franchiseId]: new Set<string>(),
      [awaySetup.franchiseId]: new Set<string>(),
    };
    for (const innItem of [restored.innings1, restored.innings2]) {
      if (!innItem) continue;
      for (const b of innItem.battingCard || []) {
        referencedIds.add(b.playerId);
        teamCardIds[innItem.battingFranchiseId]?.add(b.playerId);
      }
      for (const bw of innItem.bowlingCard || []) {
        referencedIds.add(bw.playerId);
        teamCardIds[innItem.bowlingFranchiseId]?.add(bw.playerId);
      }
      if (innItem.strikerId) {
        referencedIds.add(innItem.strikerId);
        teamCardIds[innItem.battingFranchiseId]?.add(innItem.strikerId);
      }
      if (innItem.nonStrikerId) {
        referencedIds.add(innItem.nonStrikerId);
        teamCardIds[innItem.battingFranchiseId]?.add(innItem.nonStrikerId);
      }
      if (innItem.currentBowlerId) {
        referencedIds.add(innItem.currentBowlerId);
        teamCardIds[innItem.bowlingFranchiseId]?.add(innItem.currentBowlerId);
      }
      if (innItem.end1BowlerId) {
        referencedIds.add(innItem.end1BowlerId);
        teamCardIds[innItem.bowlingFranchiseId]?.add(innItem.end1BowlerId);
      }
      if (innItem.end2BowlerId) {
        referencedIds.add(innItem.end2BowlerId);
        teamCardIds[innItem.bowlingFranchiseId]?.add(innItem.end2BowlerId);
      }
      if (innItem.lastBowlerId) {
        referencedIds.add(innItem.lastBowlerId);
        teamCardIds[innItem.bowlingFranchiseId]?.add(innItem.lastBowlerId);
      }
    }

    const missingAny = Array.from(referencedIds).some((id) => !playersById.has(id));
    if (missingAny) {
      const [homeSquad, awaySquad] = await Promise.all([
        getSquadPlayersForFranchise(fx.leagueId, fx.homeFranchiseId),
        getSquadPlayersForFranchise(fx.leagueId, fx.awayFranchiseId),
      ]);
      const homePool = new Map(homeSquad.players.map((p) => [p.id, p]));
      const awayPool = new Map(awaySquad.players.map((p) => [p.id, p]));

      for (const pid of teamCardIds[homeSetup.franchiseId] ?? []) {
        const p = playersById.get(pid) ?? homePool.get(pid);
        if (p) {
          playersById.set(p.id, p);
          if (!homeSetup.xiPlayers.some((x) => x.id === p.id)) {
            homeSetup.xiPlayers.push(p);
          }
          if (!homeSetup.battingOrder.includes(p.id)) {
            homeSetup.battingOrder.push(p.id);
          }
        }
      }
      for (const pid of teamCardIds[awaySetup.franchiseId] ?? []) {
        const p = playersById.get(pid) ?? awayPool.get(pid);
        if (p) {
          playersById.set(p.id, p);
          if (!awaySetup.xiPlayers.some((x) => x.id === p.id)) {
            awaySetup.xiPlayers.push(p);
          }
          if (!awaySetup.battingOrder.includes(p.id)) {
            awaySetup.battingOrder.push(p.id);
          }
        }
      }
    }

    const inn = restored.currentInnings === 1 ? restored.innings1 : restored.innings2;
    if (inn && restored.status !== 'completed') {
      const over = Math.floor(inn.legalBalls / 6);
      const isHomeBowling = inn.bowlingFranchiseId === restored.homeFranchiseId;
      const bowlTactics = isHomeBowling ? restored.homeTactics : restored.awayTactics;
      if (bowlTactics?.fieldPositions) {
        bowlTactics.fieldPositions = validateFieldPlacement(bowlTactics.fieldPositions, over, {
          powerplayOvers: rules.powerplayOvers,
          oversPerInnings: rules.oversPerInnings,
          autoCorrect: true,
        }).positions;
      }
    }
    return {
      state: restored,
      ctx,
    };
  }

  const matchId = initOptions?.matchId || `mt_${crypto.randomUUID()}`;
  const seed = initOptions?.seed || `${fx.leagueId}:${fx.id}:${crypto.randomBytes(4).toString('hex')}`;
  const state = createInitialMatchState({
    matchId,
    leagueId: fx.leagueId,
    fixtureId,
    seed,
    conditions,
    homeSetup,
    awaySetup,
    tossOverride: initOptions?.tossOverride,
  });
  const dbStatus = initOptions?.initialStatus || 'in_progress';
  state.status = dbStatus === 'scheduled' ? 'scheduled' : 'in_progress';

  if (!homeSetup.isAI && !awaySetup.isAI) {
    const parts = await db.select().from(leagueParticipants).where(eq(leagueParticipants.leagueId, fx.leagueId));
    const homePart = parts.find((p) => p.franchiseId === fx.homeFranchiseId);
    const awayPart = parts.find((p) => p.franchiseId === fx.awayFranchiseId);
    const timerSeconds = (rules as CompetitionRules & { decisionTimerSeconds?: number }).decisionTimerSeconds || 30;
    state.pvpSync = {
      enabled: true,
      homeUserId: homePart?.userId ?? null,
      awayUserId: awayPart?.userId ?? null,
      deliveryKey: '1:0',
      timerSeconds,
      deadlineAt: new Date(Date.now() + timerSeconds * 1000).toISOString(),
      battingDecision: null,
      bowlingDecision: null,
      activeOverStrategy: null,
      lastAutoNote: null,
    };
  }

  await db.insert(matches).values({
    id: matchId,
    leagueId: fx.leagueId,
    fixtureId,
    seed,
    status: dbStatus,
    tossWinnerId: state.tossWinnerId,
    tossDecision: state.tossDecision,
    currentInnings: 1,
    stateSnapshot: state as unknown as Record<string, unknown>,
  });

  if (dbStatus === 'in_progress') {
    await db.update(fixtures).set({ status: 'IN_PROGRESS', matchId }).where(eq(fixtures.id, fixtureId));
  } else {
    await db.update(fixtures).set({ matchId }).where(eq(fixtures.id, fixtureId));
  }

  return { state, ctx };
}

const fixtureStepLocks = new Map<string, Promise<unknown>>();
const stepOperationCache = new Map<string, { state: LiveMatchState; newDeliveries: DeliveryRecord[] }>();

async function withFixtureStepLock<T>(fixtureId: string, fn: () => Promise<T>): Promise<T> {
  const prev = fixtureStepLocks.get(fixtureId) || Promise.resolve();
  const next = prev.then(fn, fn);
  fixtureStepLocks.set(fixtureId, next);
  try {
    return await next;
  } finally {
    if (fixtureStepLocks.get(fixtureId) === next) {
      fixtureStepLocks.delete(fixtureId);
    }
  }
}

export async function updateLiveTactics(params: {
  fixtureId: string;
  franchiseId: string;
  tactics: Partial<MatchTacticsPlan>;
  newBowlerId?: string;
  endAssignment?: { end: 1 | 2; bowlerId: string };
}) {
  return withFixtureStepLock(params.fixtureId, async () => {
  const db = await getDb();
  const mRows = await db.select().from(matches).where(eq(matches.fixtureId, params.fixtureId));
  const m = mRows[0];
  if (!m) throw new Error('Match not started');
  const state = m.stateSnapshot as unknown as LiveMatchState;
  if (state.status === 'completed') throw new Error('Match already completed');

  const inn = state.currentInnings === 1 ? state.innings1 : state.innings2!;
  const currentOver = Math.floor(inn.legalBalls / 6);
  const lsRows = await db.select().from(leagues).where(eq(leagues.id, state.leagueId));
  const rules = (lsRows[0]?.rules as CompetitionRules) || DEFAULT_COMPETITION_RULES;
  const phase = getMatchPhase(currentOver, rules.powerplayOvers, rules.oversPerInnings);

  // Validate any incoming field configurations before applying
  if (params.tactics.fieldPositions) {
    const check = validateFieldPlacement(params.tactics.fieldPositions, currentOver, {
      powerplayOvers: rules.powerplayOvers,
      oversPerInnings: rules.oversPerInnings,
      autoCorrect: false,
    });
    if (!check.valid) {
      throw new Error(check.reason || 'Illegal field placement.');
    }
    params.tactics.fieldPositions = check.positions;
    if (phase === 'powerplay') params.tactics.powerplayField = check.positions;
    else if (phase === 'middle') params.tactics.middleOversField = check.positions;
    else params.tactics.deathOversField = check.positions;
  }
  if (params.tactics.powerplayField) {
    const ppCheck = validateFieldPlacement(params.tactics.powerplayField, 0, {
      powerplayOvers: rules.powerplayOvers,
      oversPerInnings: rules.oversPerInnings,
      autoCorrect: false,
    });
    if (!ppCheck.valid) throw new Error(ppCheck.reason || 'Illegal Powerplay field placement.');
  }
  if (params.tactics.middleOversField) {
    const midCheck = validateFieldPlacement(params.tactics.middleOversField, 6, {
      powerplayOvers: rules.powerplayOvers,
      oversPerInnings: rules.oversPerInnings,
      autoCorrect: false,
    });
    if (!midCheck.valid) throw new Error(midCheck.reason || 'Illegal Middle Overs field placement.');
  }
  if (params.tactics.deathOversField) {
    const deathCheck = validateFieldPlacement(params.tactics.deathOversField, 15, {
      powerplayOvers: rules.powerplayOvers,
      oversPerInnings: rules.oversPerInnings,
      autoCorrect: false,
    });
    if (!deathCheck.valid) throw new Error(deathCheck.reason || 'Illegal Death Overs field placement.');
  }

  if (params.franchiseId === state.homeFranchiseId) {
    state.homeTactics = { ...state.homeTactics, ...params.tactics };
  } else if (params.franchiseId === state.awayFranchiseId) {
    state.awayTactics = { ...state.awayTactics, ...params.tactics };
  } else {
    throw new Error('Franchise is not part of this match');
  }

  // Validate liveBowlingTactics against the active bowler if provided
  const activeBowlerId = params.newBowlerId || inn.currentBowlerId;
  if (params.tactics.liveBowlingTactics && activeBowlerId) {
    const { players: bowlSquad } = await getSquadPlayersForFranchise(state.leagueId, params.franchiseId);
    const activeBowler = bowlSquad.find((p) => p.id === activeBowlerId);
    if (activeBowler) {
      const validated = validateLiveBowlingTactics(activeBowler, params.tactics.liveBowlingTactics);
      const targetTactics = params.franchiseId === state.homeFranchiseId ? state.homeTactics : state.awayTactics;
      targetTactics.liveBowlingTactics = validated;
      targetTactics.deliveryStrategy = mapVariationToLegacyStrategy(validated.variationId);
    }
  }

  const activeEnd: 1 | 2 = inn.activeBowlingEnd ?? (currentOver % 2 === 0 ? 1 : 2);
  inn.activeBowlingEnd = activeEnd;

  if (params.endAssignment) {
    if (inn.bowlingFranchiseId !== params.franchiseId) {
      throw new Error('Only the bowling team can change end bowler assignments.');
    }
    const { end, bowlerId } = params.endAssignment;
    const isTargetingActiveEnd = end === activeEnd;
    if (isTargetingActiveEnd && inn.legalBalls % 6 !== 0) {
      throw new Error('Cannot change the active end bowler in the middle of an over.');
    }

    const check = validateBowlerEligibility(state, inn, bowlerId, currentOver, { rules });
    // If targeting the inactive end mid-over, consecutive-over check doesn't block next over's end
    const midOverInactiveCheck =
      !isTargetingActiveEnd && inn.legalBalls % 6 !== 0
        ? validateBowlerEligibility(
            state,
            { ...inn, lastBowlerId: inn.currentBowlerId },
            bowlerId,
            currentOver + 1,
            { rules }
          )
        : check;

    if (!midOverInactiveCheck.eligible) {
      throw new Error(midOverInactiveCheck.reason || 'Selected bowler is not eligible.');
    }

    if (end === 1) inn.end1BowlerId = bowlerId;
    else inn.end2BowlerId = bowlerId;

    if (isTargetingActiveEnd && inn.legalBalls % 6 === 0) {
      inn.currentBowlerId = bowlerId;
      inn.bowlerReplacementRequired = false;
    }
  } else if (params.newBowlerId) {
    if (inn.bowlingFranchiseId !== params.franchiseId) {
      throw new Error('Only the bowling team can change the bowler.');
    }
    if (inn.legalBalls % 6 !== 0) {
      throw new Error('Cannot change bowler in the middle of an over.');
    }
    const check = validateBowlerEligibility(state, inn, params.newBowlerId, currentOver, { rules });
    if (!check.eligible) {
      throw new Error(check.reason || 'Selected bowler is not eligible.');
    }
    inn.currentBowlerId = params.newBowlerId;
    if (activeEnd === 1) inn.end1BowlerId = params.newBowlerId;
    else inn.end2BowlerId = params.newBowlerId;
    inn.bowlerReplacementRequired = false;
  }

  state.revision = (state.revision || 0) + 1;
  state.lastSavedAt = new Date().toISOString();

  await db
    .update(matches)
    .set({ stateSnapshot: state as unknown as Record<string, unknown> })
    .where(eq(matches.id, m.id));

  return state;
  });
}

export async function stepMatch(
  fixtureId: string,
  mode: 'ball' | 'over' | 'innings' | 'full',
  operationId?: string
): Promise<{ state: LiveMatchState; newDeliveries: DeliveryRecord[] }> {
  return withFixtureStepLock(fixtureId, async () => {
    const opKey = operationId ? `${fixtureId}:${operationId}` : null;
    if (opKey && stepOperationCache.has(opKey)) {
      return stepOperationCache.get(opKey)!;
    }

    const { state, ctx } = await startOrGetMatch(fixtureId);
    if (state.status === 'completed') {
      return { state, newDeliveries: [] };
    }

    let nextState: LiveMatchState;
    let newDeliveries: DeliveryRecord[] = [];

    if (mode === 'ball') {
      const res = simulateNextBall(state, ctx);
      nextState = res.state;
      newDeliveries = [res.delivery];
    } else if (mode === 'over') {
      const res = simulateOver(state, ctx);
      nextState = res.state;
      newDeliveries = res.deliveries;
    } else if (mode === 'innings') {
      const res = simulateInnings(state, ctx);
      nextState = res.state;
      newDeliveries = res.deliveries;
    } else {
      const res = simulateFullMatch(state, ctx);
      nextState = res.state;
      newDeliveries = res.deliveries;
    }

    nextState.revision = (state.revision || 0) + 1;
    nextState.lastSavedAt = new Date().toISOString();

    const db = await getDb();
    // Persist deliveries idempotently in a single batch using stable delivery IDs
    if (newDeliveries.length > 0) {
      await db
        .insert(deliveries)
        .values(
          newDeliveries.map((d) => ({
            id: d.id || `del_${nextState.matchId}_${d.inningsNumber}_${d.sequence}`,
            matchId: nextState.matchId,
            inningsNumber: d.inningsNumber,
            sequence: d.sequence,
            over: d.over,
            ballInOver: d.ballInOver,
            legalBallNumber: d.legalBallNumber,
            bowlerId: d.bowlerId,
            strikerId: d.strikerId,
            nonStrikerId: d.nonStrikerId,
            runsBatter: d.runsBatter,
            runsExtras: d.runsExtras,
            extraType: d.extraType,
            isLegal: d.isLegal,
            isFour: d.isFour,
            isSix: d.isSix,
            isWicket: d.isWicket,
            dismissalType: d.dismissalType,
            dismissedPlayerId: d.dismissedPlayerId,
            fielderId: d.fielderId,
            commentary: d.commentary,
            totalRunsAfter: d.totalRunsAfter,
            wicketsAfter: d.wicketsAfter,
          }))
        )
        .onConflictDoNothing();
      await persistFieldingEventsForDeliveries(
        db,
        nextState.leagueId,
        nextState.matchId,
        newDeliveries
      );
    }

    await db
      .update(matches)
      .set({
        currentInnings: nextState.currentInnings,
        status: nextState.status,
        winnerFranchiseId: nextState.winnerFranchiseId,
        marginText: nextState.marginText,
        playerOfTheMatchId: nextState.playerOfTheMatchId,
        stateSnapshot: nextState as unknown as Record<string, unknown>,
        ...(nextState.status === 'completed' ? { completedAt: new Date() } : {}),
      })
      .where(eq(matches.id, nextState.matchId));

    if (nextState.status === 'completed') {
      await finalizeCompletedMatch(nextState, ctx);
    }

    const result = { state: nextState, newDeliveries };
    if (opKey) {
      stepOperationCache.set(opKey, result);
      if (stepOperationCache.size > 200) {
        const oldestKey = stepOperationCache.keys().next().value;
        if (oldestKey) stepOperationCache.delete(oldestKey);
      }
    }
    return result;
  });
}

function getDeliveryKeyForState(state: LiveMatchState): string {
  const inn = state.currentInnings === 1 ? state.innings1 : state.innings2;
  return `${state.currentInnings}:${inn?.legalBalls ?? 0}:${state.recentDeliveries.length}`;
}

function mapOverStrategyToVariationAndLength(
  strategy: PvpOverStrategy,
  bowler: Pick<PlayerSummary, 'id' | 'bowlingStyle' | 'attributes' | 'overallRating'>
): { variationId: string; length: 'yorker' | 'full' | 'good' | 'back_of_length' | 'short' } {
  const supported = getSupportedVariationsForBowler(bowler);
  const pickFirst = (preferred: string[]) =>
    preferred.find((id) => supported.some((s) => s.id === id)) || supported[0]?.id || 'stock';

  switch (strategy) {
    case 'attacking':
      return { variationId: pickFirst(['outswing', 'inswing', 'top_spinner', 'googly', 'stock']), length: 'full' };
    case 'defensive':
      return { variationId: pickFirst(['back_of_a_length_seam', 'arm_ball', 'off_cutter', 'stock']), length: 'good' };
    case 'pace_variation':
      return { variationId: pickFirst(['slower_ball', 'off_cutter', 'leg_cutter', 'knuckle_ball', 'stock']), length: 'back_of_length' };
    case 'spin_control':
      return { variationId: pickFirst(['arm_ball', 'slider', 'stock']), length: 'good' };
    case 'wicket_taking':
      return { variationId: pickFirst(['yorker', 'bouncer', 'googly', 'doosra', 'carrom_ball', 'stock']), length: 'full' };
    case 'economy':
      return { variationId: pickFirst(['yorker', 'off_cutter', 'arm_ball', 'stock']), length: 'good' };
  }
}

function applyPvpTacticsToState(
  state: LiveMatchState,
  ctx: MatchEngineContext,
  battingIntent?: BatterApproach,
  deliveryType?: string,
  overStrategy?: PvpOverStrategy
) {
  const inn = state.currentInnings === 1 ? state.innings1 : state.innings2;
  if (!inn) return;

  const isHomeBat = inn.battingFranchiseId === state.homeFranchiseId;
  const batTactics = isHomeBat ? state.homeTactics : state.awayTactics;
  const bowlTactics = isHomeBat ? state.awayTactics : state.homeTactics;

  if (battingIntent && inn.strikerId) {
    batTactics.batterApproaches = {
      ...(batTactics.batterApproaches || {}),
      [inn.strikerId]: battingIntent,
    };
  }

  const bowler = inn.currentBowlerId ? ctx.playersById.get(inn.currentBowlerId) : undefined;
  if (deliveryType && bowler) {
    const def = getDefaultLiveBowlingTactics(bowler);
    bowlTactics.liveBowlingTactics = {
      ...(bowlTactics.liveBowlingTactics || def),
      variationId: deliveryType,
    };
    bowlTactics.deliveryStrategy = mapVariationToLegacyStrategy(deliveryType);
  } else if (overStrategy && bowler) {
    const def = getDefaultLiveBowlingTactics(bowler);
    const mapped = mapOverStrategyToVariationAndLength(overStrategy, bowler);
    bowlTactics.liveBowlingTactics = {
      ...(bowlTactics.liveBowlingTactics || def),
      variationId: mapped.variationId,
      length: mapped.length,
    };
    bowlTactics.deliveryStrategy = mapVariationToLegacyStrategy(mapped.variationId);
  }
}

function mapDismissalToFieldingEventType(
  dismissalType: string | null | undefined,
  fielderId: string | null | undefined,
  bowlerId: string
): 'CATCH' | 'CAUGHT_AND_BOWLED' | 'STUMPING' | 'RUN_OUT' | null {
  if (!dismissalType || !fielderId) return null;
  if (dismissalType === 'Caught & Bowled') return 'CAUGHT_AND_BOWLED';
  if (dismissalType === 'Caught') {
    return fielderId === bowlerId ? 'CAUGHT_AND_BOWLED' : 'CATCH';
  }
  if (dismissalType === 'Stumped') return 'STUMPING';
  if (dismissalType === 'Run out') return 'RUN_OUT';
  return null;
}

async function persistFieldingEventsForDeliveries(
  db: Awaited<ReturnType<typeof getDb>>,
  leagueId: string,
  matchId: string,
  deliveryList: Array<{
    id?: string | null;
    inningsNumber: number;
    sequence: number;
    over: number;
    ballInOver: number;
    bowlerId: string;
    isWicket: boolean;
    dismissalType: string | null;
    dismissedPlayerId: string | null;
    fielderId: string | null;
  }>
) {
  const rows: Array<typeof fieldingEvents.$inferInsert> = [];
  for (const d of deliveryList) {
    if (!d.isWicket || !d.fielderId || !d.dismissedPlayerId) continue;
    if (d.fielderId === d.dismissedPlayerId) continue;
    const eventType = mapDismissalToFieldingEventType(d.dismissalType, d.fielderId, d.bowlerId);
    if (!eventType) continue;
    const deliveryId = d.id || `del_${matchId}_${d.inningsNumber}_${d.sequence}`;
    rows.push({
      id: `fe_${deliveryId}`,
      leagueId,
      matchId,
      inningsNumber: d.inningsNumber,
      deliveryId,
      fielderPlayerId: d.fielderId,
      dismissedPlayerId: d.dismissedPlayerId,
      bowlerPlayerId: d.bowlerId,
      eventType,
      overNumber: d.over,
      ballNumber: d.ballInOver,
    });
  }
  if (rows.length > 0) {
    await db.insert(fieldingEvents).values(rows).onConflictDoNothing();
  }
}

async function persistPvpCommit(
  state: LiveMatchState,
  newDeliveries: DeliveryRecord[],
  ctx: MatchEngineContext
) {
  state.revision = (state.revision || 0) + 1;
  state.lastSavedAt = new Date().toISOString();

  const db = await getDb();
  if (newDeliveries.length > 0) {
    await db
      .insert(deliveries)
      .values(
        newDeliveries.map((d) => ({
          id: d.id || `del_${state.matchId}_${d.inningsNumber}_${d.sequence}`,
          matchId: state.matchId,
          inningsNumber: d.inningsNumber,
          sequence: d.sequence,
          over: d.over,
          ballInOver: d.ballInOver,
          legalBallNumber: d.legalBallNumber,
          bowlerId: d.bowlerId,
          strikerId: d.strikerId,
          nonStrikerId: d.nonStrikerId,
          runsBatter: d.runsBatter,
          runsExtras: d.runsExtras,
          extraType: d.extraType,
          isLegal: d.isLegal,
          isFour: d.isFour,
          isSix: d.isSix,
          isWicket: d.isWicket,
          dismissalType: d.dismissalType,
          dismissedPlayerId: d.dismissedPlayerId,
          fielderId: d.fielderId,
          commentary: d.commentary,
          totalRunsAfter: d.totalRunsAfter,
          wicketsAfter: d.wicketsAfter,
        }))
      )
      .onConflictDoNothing();
    await persistFieldingEventsForDeliveries(db, state.leagueId, state.matchId, newDeliveries);
  }

  await db
    .update(matches)
    .set({
      currentInnings: state.currentInnings,
      status: state.status,
      winnerFranchiseId: state.winnerFranchiseId,
      marginText: state.marginText,
      playerOfTheMatchId: state.playerOfTheMatchId,
      stateSnapshot: state as unknown as Record<string, unknown>,
      ...(state.status === 'completed' ? { completedAt: new Date() } : {}),
    })
    .where(eq(matches.id, state.matchId));

  if (state.status === 'completed') {
    await finalizeCompletedMatch(state, ctx);
  }
}

export async function submitPvpDecision(params: {
  fixtureId: string;
  userId: string;
  franchiseId: string;
  role: 'batting' | 'bowling';
  action: 'play_ball' | 'skip_ball' | 'skip_over' | 'choose_ball' | 'choose_over';
  intent?: BatterApproach;
  deliveryType?: string;
  overStrategy?: PvpOverStrategy;
}): Promise<{ state: LiveMatchState; newDeliveries: DeliveryRecord[]; resolved: boolean }> {
  return withFixtureStepLock(params.fixtureId, async () => {
    const { state, ctx } = await startOrGetMatch(params.fixtureId);
    if (!state.pvpSync?.enabled) {
      const err: any = new Error('This match is not configured for online PvP synchronization');
      err.status = 400;
      throw err;
    }
    if (state.status === 'completed') {
      return { state, newDeliveries: [], resolved: false };
    }

    const inn = state.currentInnings === 1 ? state.innings1 : state.innings2!;
    const currentKey = getDeliveryKeyForState(state);
    if (state.pvpSync.deliveryKey !== currentKey) {
      state.pvpSync.deliveryKey = currentKey;
      state.pvpSync.battingDecision = null;
      state.pvpSync.bowlingDecision = null;
    }

    const nowIso = new Date().toISOString();
    const timerSec = state.pvpSync.timerSeconds || 30;

    if (params.role === 'batting') {
      if (params.franchiseId !== inn.battingFranchiseId) {
        const err: any = new Error('Only the batting franchise can submit batting decisions');
        err.status = 403;
        throw err;
      }

      if (params.action === 'skip_over') {
        const startInnings = state.currentInnings;
        const startOver = Math.floor(inn.legalBalls / 6);
        let running = state;
        const allNew: DeliveryRecord[] = [];
        let safety = 0;

        while (running.status !== 'completed' && running.currentInnings === startInnings && safety < 24) {
          safety++;
          const curInn = running.currentInnings === 1 ? running.innings1 : running.innings2!;
          if (Math.floor(curInn.legalBalls / 6) !== startOver) break;
          if (curInn.completed) break;

          const activeStrat =
            running.pvpSync?.activeOverStrategy &&
            running.pvpSync.activeOverStrategy.inningsNumber === startInnings &&
            running.pvpSync.activeOverStrategy.overNumber === startOver
              ? running.pvpSync.activeOverStrategy.strategy
              : undefined;

          applyPvpTacticsToState(running, ctx, 'Balanced', undefined, activeStrat);
          const stepRes = simulateNextBall(running, ctx);
          running = stepRes.state;
          allNew.push(stepRes.delivery);
        }

        running.pvpSync = {
          ...state.pvpSync,
          deliveryKey: getDeliveryKeyForState(running),
          deadlineAt:
            running.status === 'completed'
              ? null
              : new Date(Date.now() + timerSec * 1000).toISOString(),
          battingDecision: null,
          bowlingDecision: null,
          activeOverStrategy: null,
          lastAutoNote: 'Batting side skipped remainder of over (AI resolved deliveries).',
        };

        await persistPvpCommit(running, allNew, ctx);
        return { state: running, newDeliveries: allNew, resolved: true };
      }

      if (state.pvpSync.battingDecision) {
        return { state, newDeliveries: [], resolved: false };
      }

      const batAction = params.action === 'skip_ball' ? 'skip_ball' : 'play_ball';
      state.pvpSync.battingDecision = {
        action: batAction,
        intent: batAction === 'skip_ball' ? 'Balanced' : params.intent || 'Balanced',
        submittedByUserId: params.userId,
        isAutoDefault: batAction === 'skip_ball',
        submittedAt: nowIso,
      };
    } else {
      if (params.franchiseId !== inn.bowlingFranchiseId) {
        const err: any = new Error('Only the bowling franchise can submit bowling decisions');
        err.status = 403;
        throw err;
      }
      if (state.pvpSync.bowlingDecision) {
        return { state, newDeliveries: [], resolved: false };
      }

      const bowler = inn.currentBowlerId ? ctx.playersById.get(inn.currentBowlerId) : undefined;
      const currentOver = Math.floor(inn.legalBalls / 6);

      if (params.action === 'choose_over') {
        if (!params.overStrategy) {
          const err: any = new Error('overStrategy is required for choose_over');
          err.status = 400;
          throw err;
        }
        state.pvpSync.activeOverStrategy = {
          inningsNumber: state.currentInnings,
          overNumber: currentOver,
          strategy: params.overStrategy,
        };
        state.pvpSync.bowlingDecision = {
          action: 'choose_over',
          overStrategy: params.overStrategy,
          submittedByUserId: params.userId,
          isAutoDefault: false,
          submittedAt: nowIso,
        };
      } else {
        const deliveryType = params.deliveryType || 'stock';
        if (bowler) {
          const supported = getSupportedVariationsForBowler(bowler);
          if (supported.length > 0 && !supported.some((s) => s.id === deliveryType)) {
            const err: any = new Error(
              `Delivery '${deliveryType}' is not supported by ${bowler.name} (${bowler.bowlingStyle})`
            );
            err.status = 400;
            throw err;
          }
        }
        state.pvpSync.bowlingDecision = {
          action: 'choose_ball',
          deliveryType,
          submittedByUserId: params.userId,
          isAutoDefault: false,
          submittedAt: nowIso,
        };
      }
    }

    // Check if an active over strategy auto-supplies bowling decision when batting submits
    const curOver = Math.floor(inn.legalBalls / 6);
    if (
      !state.pvpSync.bowlingDecision &&
      state.pvpSync.activeOverStrategy &&
      state.pvpSync.activeOverStrategy.inningsNumber === state.currentInnings &&
      state.pvpSync.activeOverStrategy.overNumber === curOver
    ) {
      state.pvpSync.bowlingDecision = {
        action: 'choose_over',
        overStrategy: state.pvpSync.activeOverStrategy.strategy,
        submittedByUserId: state.pvpSync.homeUserId || params.userId,
        isAutoDefault: false,
        submittedAt: nowIso,
      };
    }

    // If both decisions are present, resolve the delivery atomically!
    if (state.pvpSync.battingDecision && state.pvpSync.bowlingDecision) {
      const batDec = state.pvpSync.battingDecision;
      const bowlDec = state.pvpSync.bowlingDecision;

      applyPvpTacticsToState(
        state,
        ctx,
        batDec.intent,
        bowlDec.deliveryType,
        bowlDec.overStrategy
      );

      const res = simulateNextBall(state, ctx);
      const nextState = res.state;
      const nextInn = nextState.currentInnings === 1 ? nextState.innings1 : nextState.innings2;
      const nextOver = nextInn ? Math.floor(nextInn.legalBalls / 6) : 0;
      const keepOverStrat =
        state.pvpSync.activeOverStrategy &&
        state.pvpSync.activeOverStrategy.inningsNumber === nextState.currentInnings &&
        state.pvpSync.activeOverStrategy.overNumber === nextOver
          ? state.pvpSync.activeOverStrategy
          : null;

      nextState.pvpSync = {
        ...state.pvpSync,
        deliveryKey: getDeliveryKeyForState(nextState),
        deadlineAt:
          nextState.status === 'completed'
            ? null
            : new Date(Date.now() + timerSec * 1000).toISOString(),
        battingDecision: null,
        bowlingDecision: null,
        activeOverStrategy: keepOverStrat,
        lastAutoNote:
          batDec.action === 'skip_ball'
            ? 'Batting player skipped ball — resolved with AI batting response.'
            : null,
      };

      await persistPvpCommit(nextState, [res.delivery], ctx);
      return { state: nextState, newDeliveries: [res.delivery], resolved: true };
    }

    await persistPvpCommit(state, [], ctx);
    return { state, newDeliveries: [], resolved: false };
  });
}

export async function resolvePvpTimeout(params: {
  fixtureId: string;
  forceTimeout?: boolean;
}): Promise<{ state: LiveMatchState; newDeliveries: DeliveryRecord[]; timedOut: boolean }> {
  return withFixtureStepLock(params.fixtureId, async () => {
    const { state, ctx } = await startOrGetMatch(params.fixtureId);
    if (!state.pvpSync?.enabled || state.status === 'completed') {
      return { state, newDeliveries: [], timedOut: false };
    }

    const deadlineMs = state.pvpSync.deadlineAt ? Date.parse(state.pvpSync.deadlineAt) : 0;
    if (!params.forceTimeout && deadlineMs > Date.now()) {
      return { state, newDeliveries: [], timedOut: false };
    }

    const inn = state.currentInnings === 1 ? state.innings1 : state.innings2!;
    const bowler = inn.currentBowlerId ? ctx.playersById.get(inn.currentBowlerId) : undefined;
    const nowIso = new Date().toISOString();
    const notes: string[] = [];

    if (!state.pvpSync.battingDecision) {
      state.pvpSync.battingDecision = {
        action: 'play_ball',
        intent: 'Balanced',
        submittedByUserId: 'AI_TIMEOUT',
        isAutoDefault: true,
        submittedAt: nowIso,
      };
      notes.push('Batting decision timed out (AI default applied)');
    }

    if (!state.pvpSync.bowlingDecision) {
      const def = bowler
        ? getDefaultLiveBowlingTactics(bowler)
        : { variationId: 'stock' };
      state.pvpSync.bowlingDecision = {
        action: 'choose_ball',
        deliveryType: def.variationId,
        submittedByUserId: 'AI_TIMEOUT',
        isAutoDefault: true,
        submittedAt: nowIso,
      };
      notes.push('Bowling decision timed out (AI default applied)');
    }

    applyPvpTacticsToState(
      state,
      ctx,
      state.pvpSync.battingDecision?.intent,
      state.pvpSync.bowlingDecision?.deliveryType,
      state.pvpSync.bowlingDecision?.overStrategy
    );

    const res = simulateNextBall(state, ctx);
    const nextState = res.state;
    const timerSec = state.pvpSync.timerSeconds || 30;
    nextState.pvpSync = {
      ...state.pvpSync,
      deliveryKey: getDeliveryKeyForState(nextState),
      deadlineAt:
        nextState.status === 'completed'
          ? null
          : new Date(Date.now() + timerSec * 1000).toISOString(),
      battingDecision: null,
      bowlingDecision: null,
      lastAutoNote: notes.join(' • '),
    };

    await persistPvpCommit(nextState, [res.delivery], ctx);
    return { state: nextState, newDeliveries: [res.delivery], timedOut: true };
  });
}

export async function pauseMatch(fixtureId: string, paused: boolean): Promise<LiveMatchState> {
  return withFixtureStepLock(fixtureId, async () => {
    const db = await getDb();
    const mRows = await db.select().from(matches).where(eq(matches.fixtureId, fixtureId));
    const m = mRows[0];
    if (!m) throw new Error('Match not found');
    const state = m.stateSnapshot as unknown as LiveMatchState;
    if (state.status === 'completed') {
      throw new Error('Match already completed');
    }
    const nextStatus = paused ? 'paused' : 'in_progress';
    state.status = nextStatus;
    state.revision = (state.revision || 0) + 1;
    state.lastSavedAt = new Date().toISOString();

    await db
      .update(matches)
      .set({ status: nextStatus, stateSnapshot: state as unknown as Record<string, unknown> })
      .where(eq(matches.id, m.id));
    await db
      .update(fixtures)
      .set({ status: paused ? 'PAUSED' : 'IN_PROGRESS' })
      .where(eq(fixtures.id, fixtureId));

    return state;
  });
}

export async function saveMatchSnapshot(
  fixtureId: string,
  options?: { pause?: boolean }
): Promise<{ match: LiveMatchState; savedAt: string; revision: number }> {
  return withFixtureStepLock(fixtureId, async () => {
    const db = await getDb();
    const mRows = await db.select().from(matches).where(eq(matches.fixtureId, fixtureId));
    const m = mRows[0];
    if (!m) throw new Error('Match not found');

    const state = m.stateSnapshot as unknown as LiveMatchState;
    if (options?.pause && state.status !== 'completed') {
      state.status = 'paused';
    }
    const savedAt = new Date().toISOString();
    state.revision = (state.revision || 0) + 1;
    state.lastSavedAt = savedAt;

    await db
      .update(matches)
      .set({
        status: state.status,
        currentInnings: state.currentInnings,
        stateSnapshot: state as unknown as Record<string, unknown>,
      })
      .where(eq(matches.id, m.id));

    if (options?.pause && state.status === 'paused') {
      await db
        .update(fixtures)
        .set({ status: 'PAUSED' })
        .where(eq(fixtures.id, fixtureId));
    }

    return { match: state, savedAt, revision: state.revision };
  });
}

export async function getActiveMatchForLeague(leagueId: string) {
  const db = await getDb();
  const mRows = await db
    .select()
    .from(matches)
    .where(eq(matches.leagueId, leagueId))
    .orderBy(desc(matches.startedAt));

  const active = mRows.find((m) => m.status === 'in_progress' || m.status === 'paused');
  if (!active) return null;

  const snap = active.stateSnapshot as unknown as LiveMatchState;
  const inn = snap.currentInnings === 1 ? snap.innings1 : snap.innings2;
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, active.fixtureId));
  const fx = fxRows[0] || null;

  return {
    matchId: active.id,
    fixtureId: active.fixtureId,
    leagueId: active.leagueId,
    status: active.status,
    homeFranchiseId: snap.homeFranchiseId,
    awayFranchiseId: snap.awayFranchiseId,
    currentInnings: snap.currentInnings,
    battingFranchiseId: inn?.battingFranchiseId || snap.homeFranchiseId,
    runs: inn?.runs ?? 0,
    wickets: inn?.wickets ?? 0,
    oversText: inn?.oversText ?? '0.0',
    target: inn?.target ?? null,
    lastSavedAt: snap.lastSavedAt || null,
    revision: snap.revision ?? 0,
    scheduledLabel: fx?.scheduledLabel || '',
    venue: fx?.venue || '',
  };
}

async function finalizeCompletedMatch(state: LiveMatchState, ctx: MatchEngineContext) {
  const db = await getDb();
  const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, state.fixtureId));
  const fx = fxRows[0];
  // Guard against duplicate finalization
  if (!fx || normalizeStatus(fx.status) === 'COMPLETED') return;

  await db
    .update(fixtures)
    .set({
      status: 'COMPLETED',
      simulationStatus: 'DONE',
      resultStatus: 'FINAL',
      matchId: state.matchId,
      winnerFranchiseId: state.winnerFranchiseId,
      resultText: state.marginText,
      completedAt: new Date(),
    })
    .where(eq(fixtures.id, fx.id));

  const inningsList = [state.innings1, ...(state.innings2 ? [state.innings2] : [])];
  for (const inn of inningsList) {
    await db
      .insert(innings)
      .values({
        id: `inn_${state.matchId}_${inn.inningsNumber}`,
        matchId: state.matchId,
        inningsNumber: inn.inningsNumber,
        battingFranchiseId: inn.battingFranchiseId,
        bowlingFranchiseId: inn.bowlingFranchiseId,
        runs: inn.runs,
        wickets: inn.wickets,
        legalBalls: inn.legalBalls,
        extrasTotal: inn.extras.total,
        completed: inn.completed,
      })
      .onConflictDoNothing();

    if (inn.battingCard.length > 0) {
      await db
        .insert(battingScorecards)
        .values(
          inn.battingCard.map((b) => ({
            id: `bat_${state.matchId}_${inn.inningsNumber}_${b.playerId}`,
            matchId: state.matchId,
            inningsNumber: inn.inningsNumber,
            playerId: b.playerId,
            franchiseId: inn.battingFranchiseId,
            battingOrder: b.battingOrder,
            runs: b.runs,
            balls: b.balls,
            fours: b.fours,
            sixes: b.sixes,
            isOut: b.isOut,
            dismissalText: b.dismissalText,
          }))
        )
        .onConflictDoNothing();
    }

    if (inn.bowlingCard.length > 0) {
      await db
        .insert(bowlingScorecards)
        .values(
          inn.bowlingCard.map((bw) => ({
            id: `bwl_${state.matchId}_${inn.inningsNumber}_${bw.playerId}`,
            matchId: state.matchId,
            inningsNumber: inn.inningsNumber,
            playerId: bw.playerId,
            franchiseId: inn.bowlingFranchiseId,
            ballsBowled: bw.ballsBowled,
            maidens: bw.maidens,
            runsConceded: bw.runsConceded,
            wickets: bw.wickets,
            dots: bw.dots,
            wides: bw.wides,
            noBalls: bw.noBalls,
          }))
        )
        .onConflictDoNothing();
    }

    if (inn.partnerships.length > 0) {
      await db.insert(partnerships).values(
        inn.partnerships.map((pt) => ({
          id: `ptn_${state.matchId}_${inn.inningsNumber}_${pt.wicketNumber}`,
          matchId: state.matchId,
          inningsNumber: inn.inningsNumber,
          wicketNumber: pt.wicketNumber,
          batter1Id: pt.batter1Id,
          batter2Id: pt.batter2Id,
          runs: pt.runs,
          balls: pt.balls,
        }))
      );
    }
  }

  // Update Points Table ONLY for league stage matches
  if (fx.stage === 'league' && state.innings2) {
    const maxBalls = (ctx.rules?.oversPerInnings ?? 20) * 6;
    const i1 = state.innings1;
    const i2 = state.innings2;
    const i1BallsForNRR = i1.wickets >= 10 ? maxBalls : i1.legalBalls;
    const i2BallsForNRR = i2.wickets >= 10 ? maxBalls : i2.legalBalls;

    const updateTeamPoints = async (
      franchiseId: string,
      won: boolean,
      runsFor: number,
      ballsFaced: number,
      runsAgainst: number,
      ballsBowled: number
    ) => {
      const ptRows = await db
        .select()
        .from(pointsTables)
        .where(and(eq(pointsTables.leagueId, fx.leagueId), eq(pointsTables.franchiseId, franchiseId)));
      const row = ptRows[0];
      if (!row) return;

      const newRunsFor = row.runsFor + runsFor;
      const newBallsFaced = row.ballsFaced + ballsFaced;
      const newRunsAgainst = row.runsAgainst + runsAgainst;
      const newBallsBowled = row.ballsBowled + ballsBowled;
      const nrr = calculateNRR(newRunsFor, newBallsFaced, newRunsAgainst, newBallsBowled);
      const form = [...(row.recentForm || []), won ? 'W' : 'L'].slice(-5);

      await db
        .update(pointsTables)
        .set({
          played: row.played + 1,
          won: row.won + (won ? 1 : 0),
          lost: row.lost + (won ? 0 : 1),
          points: row.points + (won ? 2 : 0),
          runsFor: newRunsFor,
          ballsFaced: newBallsFaced,
          runsAgainst: newRunsAgainst,
          ballsBowled: newBallsBowled,
          nrr,
          recentForm: form,
        })
        .where(eq(pointsTables.id, row.id));
    };

    await updateTeamPoints(
      i1.battingFranchiseId,
      state.winnerFranchiseId === i1.battingFranchiseId,
      i1.runs,
      i1BallsForNRR,
      i2.runs,
      i2BallsForNRR
    );
    await updateTeamPoints(
      i2.battingFranchiseId,
      state.winnerFranchiseId === i2.battingFranchiseId,
      i2.runs,
      i2BallsForNRR,
      i1.runs,
      i1BallsForNRR
    );
  }

  // Ensure all fielding events for this match are persisted from deliveries, then aggregate
  const matchDeliveries = await db
    .select()
    .from(deliveries)
    .where(eq(deliveries.matchId, state.matchId));
  await persistFieldingEventsForDeliveries(db, fx.leagueId, state.matchId, matchDeliveries);

  const matchFieldingRows = await db
    .select()
    .from(fieldingEvents)
    .where(eq(fieldingEvents.matchId, state.matchId));

  const fieldingByPlayer = new Map<
    string,
    { catches: number; caughtAndBowled: number; stumpings: number; runOuts: number; directHitRunOuts: number }
  >();
  for (const fe of matchFieldingRows) {
    const cur = fieldingByPlayer.get(fe.fielderPlayerId) ?? {
      catches: 0,
      caughtAndBowled: 0,
      stumpings: 0,
      runOuts: 0,
      directHitRunOuts: 0,
    };
    if (fe.eventType === 'CATCH') cur.catches += 1;
    else if (fe.eventType === 'CAUGHT_AND_BOWLED') {
      cur.catches += 1;
      cur.caughtAndBowled += 1;
    } else if (fe.eventType === 'STUMPING') cur.stumpings += 1;
    else if (fe.eventType === 'RUN_OUT') cur.runOuts += 1;
    else if (fe.eventType === 'DIRECT_HIT_RUN_OUT') {
      cur.runOuts += 1;
      cur.directHitRunOuts += 1;
    }
    fieldingByPlayer.set(fe.fielderPlayerId, cur);
  }

  const bowlerBoundaries = new Map<string, { fours: number; sixes: number }>();
  for (const del of matchDeliveries) {
    if (!del.isFour && !del.isSix) continue;
    const cur = bowlerBoundaries.get(del.bowlerId) ?? { fours: 0, sixes: 0 };
    if (del.isFour) cur.fours += 1;
    if (del.isSix) cur.sixes += 1;
    bowlerBoundaries.set(del.bowlerId, cur);
  }

  // Update Player Season Stats & Condition (Fitness/Form/Injuries)
  const playedIds = new Set<string>([
    ...ctx.homeSetup.xiPlayers.map((p) => p.id),
    ...ctx.awaySetup.xiPlayers.map((p) => p.id),
  ]);

  for (const pid of playedIds) {
    const sRows = await db
      .select()
      .from(playerSeasonStats)
      .where(and(eq(playerSeasonStats.leagueId, fx.leagueId), eq(playerSeasonStats.playerId, pid)));
    const st = sRows[0];
    if (!st) continue;

    let batRuns = 0;
    let batBalls = 0;
    let bat4 = 0;
    let bat6 = 0;
    let batted = false;
    let notOut = false;
    let ducks = 0;

    let bowlBalls = 0;
    let bowlMaidens = 0;
    let bowlRuns = 0;
    let bowlWkts = 0;
    let bowlDots = 0;

    for (const inn of inningsList) {
      const bRow = inn.battingCard.find((r) => r.playerId === pid);
      if (bRow && (bRow.balls > 0 || bRow.isOut)) {
        batted = true;
        batRuns += bRow.runs;
        batBalls += bRow.balls;
        bat4 += bRow.fours;
        bat6 += bRow.sixes;
        if (!bRow.isOut) notOut = true;
        if (bRow.isOut && bRow.runs === 0) ducks += 1;
      }
      const bwRow = inn.bowlingCard.find((r) => r.playerId === pid);
      if (bwRow && bwRow.ballsBowled > 0) {
        bowlBalls += bwRow.ballsBowled;
        bowlMaidens += bwRow.maidens;
        bowlRuns += bwRow.runsConceded;
        bowlWkts += bwRow.wickets;
        bowlDots += bwRow.dots;
      }
    }

    const fld = fieldingByPlayer.get(pid) ?? {
      catches: 0,
      caughtAndBowled: 0,
      stumpings: 0,
      runOuts: 0,
      directHitRunOuts: 0,
    };
    const bnd = bowlerBoundaries.get(pid) ?? { fours: 0, sixes: 0 };

    const isBest =
      bowlWkts > st.bestBowlingWickets ||
      (bowlWkts === st.bestBowlingWickets && bowlWkts > 0 && bowlRuns < st.bestBowlingRuns);

    const mvpGain =
      batRuns * 0.5 +
      bat4 * 1 +
      bat6 * 2 +
      bowlWkts * 18 +
      fld.catches * 4 +
      fld.stumpings * 5 +
      fld.runOuts * 5;

    await db
      .update(playerSeasonStats)
      .set({
        matches: st.matches + 1,
        inningsBatted: st.inningsBatted + (batted ? 1 : 0),
        runs: st.runs + batRuns,
        ballsFaced: st.ballsFaced + batBalls,
        notOuts: st.notOuts + (notOut ? 1 : 0),
        highestScore: Math.max(st.highestScore, batRuns),
        fours: st.fours + bat4,
        sixes: st.sixes + bat6,
        fifties: st.fifties + (batRuns >= 50 && batRuns < 100 ? 1 : 0),
        hundreds: st.hundreds + (batRuns >= 100 ? 1 : 0),
        ducks: st.ducks + ducks,
        ballsBowled: st.ballsBowled + bowlBalls,
        maidens: st.maidens + bowlMaidens,
        runsConceded: st.runsConceded + bowlRuns,
        wickets: st.wickets + bowlWkts,
        dotBalls: st.dotBalls + bowlDots,
        foursConceded: st.foursConceded + bnd.fours,
        sixesConceded: st.sixesConceded + bnd.sixes,
        bestBowlingWickets: isBest ? bowlWkts : st.bestBowlingWickets,
        bestBowlingRuns: isBest ? bowlRuns : st.bestBowlingRuns,
        fourWickets: st.fourWickets + (bowlWkts === 4 ? 1 : 0),
        fiveWickets: st.fiveWickets + (bowlWkts >= 5 ? 1 : 0),
        catches: st.catches + fld.catches,
        caughtAndBowled: st.caughtAndBowled + fld.caughtAndBowled,
        stumpings: st.stumpings + fld.stumpings,
        runOuts: st.runOuts + fld.runOuts,
        directHitRunOuts: st.directHitRunOuts + fld.directHitRunOuts,
        potmAwards: st.potmAwards + (state.playerOfTheMatchId === pid ? 1 : 0),
        mvpPoints: Number((st.mvpPoints + mvpGain).toFixed(1)),
      })
      .where(eq(playerSeasonStats.id, st.id));
  }
  invalidateFranchiseHistoryCache(fx.leagueId);

  const totalInnRuns = inningsList.reduce((s, i) => s + i.runs, 0);
  const totalInnBalls = inningsList.reduce((s, i) => s + Math.max(1, i.legalBalls), 0);
  const matchRunRate = (totalInnRuns * 6) / Math.max(1, totalInnBalls);

  const playerRoleMap = new Map<string, string>();
  for (const p of [...ctx.homeSetup.xiPlayers, ...ctx.awaySetup.xiPlayers]) {
    playerRoleMap.set(p.id, p.role);
  }

  const sqRowsForMatch = await db
    .select()
    .from(squads)
    .where(eq(squads.leagueId, fx.leagueId));
  const matchSquadIds = sqRowsForMatch
    .filter((s) => s.franchiseId === fx.homeFranchiseId || s.franchiseId === fx.awayFranchiseId)
    .map((s) => s.id);

  for (const sqId of matchSquadIds) {
    const spRows = await db
      .select()
      .from(squadPlayers)
      .where(eq(squadPlayers.squadId, sqId));

    for (const sp of spRows) {
      if (playedIds.has(sp.playerId)) {
        let batRuns = 0;
        let batBalls = 0;
        let bat4 = 0;
        let bat6 = 0;
        let batNotOut = false;
        let teamRuns = 160;
        let bowlBalls = 0;
        let bowlRuns = 0;
        let bowlWkts = 0;

        for (const inn of inningsList) {
          const bRow = inn.battingCard.find((r) => r.playerId === sp.playerId);
          if (bRow && (bRow.balls > 0 || bRow.isOut)) {
            batRuns += bRow.runs;
            batBalls += bRow.balls;
            bat4 += bRow.fours;
            bat6 += bRow.sixes;
            teamRuns = Math.max(1, inn.runs);
            if (!bRow.isOut) batNotOut = true;
          }
          const bwRow = inn.bowlingCard.find((r) => r.playerId === sp.playerId);
          if (bwRow && bwRow.ballsBowled > 0) {
            bowlBalls += bwRow.ballsBowled;
            bowlRuns += bwRow.runsConceded;
            bowlWkts += bwRow.wickets;
          }
        }

        const econ = bowlBalls > 0 ? Number(((bowlRuns * 6) / bowlBalls).toFixed(2)) : 0;
        const formUpdate = computePostMatchFormDelta({
          role: playerRoleMap.get(sp.playerId) || 'Batter',
          currentForm: sp.form,
          batting:
            batBalls > 0 || batRuns > 0
              ? { runs: batRuns, balls: batBalls, fours: bat4, sixes: bat6, isOut: !batNotOut, teamRuns }
              : undefined,
          bowling:
            bowlBalls > 0
              ? { ballsBowled: bowlBalls, wickets: bowlWkts, runsConceded: bowlRuns, economy: econ, matchRunRate }
              : undefined,
        });

        const history = Array.isArray(sp.recentPerformances) ? [...sp.recentPerformances] : [];
        history.push({
          fixtureId: fx.id,
          runs: batRuns,
          balls: batBalls,
          wickets: bowlWkts,
          economy: econ,
          formDelta: formUpdate.formDelta,
          formAfter: formUpdate.newForm,
        });

        await db
          .update(squadPlayers)
          .set({
            previousForm: sp.form,
            form: formUpdate.newForm,
            formTrend: formUpdate.trend,
            recentPerformances: history.slice(-8),
            trainingFocus:
              sp.trainingFocus && sp.trainingFocus.fixtureId === fx.id ? null : sp.trainingFocus,
          })
          .where(eq(squadPlayers.id, sp.id));
      } else {
        // Non-playing squad members recover workload naturally
        const nextWorkload = Math.max(0, (sp.workload ?? 0) - 10);
        const clearFocus = sp.trainingFocus && sp.trainingFocus.fixtureId === fx.id ? null : sp.trainingFocus;
        if (nextWorkload !== (sp.workload ?? 0) || clearFocus !== sp.trainingFocus) {
          await db
            .update(squadPlayers)
            .set({ workload: nextWorkload, trainingFocus: clearFocus })
            .where(eq(squadPlayers.id, sp.id));
        }
      }
    }
  }

  // Update League match counter & check playoffs / tournament completion
  await advanceTournamentProgression(fx.leagueId, {
    ...fx,
    status: 'completed',
    winnerFranchiseId: state.winnerFranchiseId,
    resultText: state.marginText,
  });

  await db.insert(auditEvents).values({
    id: `aud_${crypto.randomUUID()}`,
    leagueId: fx.leagueId,
    matchId: state.matchId,
    eventType: 'MATCH_COMPLETED',
    payload: {
      fixtureId: fx.id,
      winnerFranchiseId: state.winnerFranchiseId,
      marginText: state.marginText,
    },
  });
}

async function advanceTournamentProgression(leagueId: string, completedFixture: any) {
  const db = await getDb();
  const allFx = await db
    .select()
    .from(fixtures)
    .where(eq(fixtures.leagueId, leagueId))
    .orderBy(asc(fixtures.matchNumber));

  const nextScheduled = allFx.find((f) => normalizeStatus(f.status) !== 'COMPLETED');
  if (nextScheduled) {
    await db
      .update(leagues)
      .set({ currentMatchNumber: nextScheduled.matchNumber })
      .where(eq(leagues.id, leagueId));
  }

  const leagueMatchesDone = allFx
    .filter((f) => f.stage === 'league')
    .every((f) => normalizeStatus(f.status) === 'COMPLETED');
  const hasQ1 = allFx.some((f) => f.stage === 'qualifier1');

  if (leagueMatchesDone && !hasQ1) {
    const standings = await db
      .select()
      .from(pointsTables)
      .where(eq(pointsTables.leagueId, leagueId))
      .orderBy(desc(pointsTables.points), desc(pointsTables.nrr), desc(pointsTables.won));

    const top4 = standings.slice(0, 4).map((s) => s.franchiseId);
    if (top4.length === 4) {
      await db.update(leagues).set({ status: 'playoffs' }).where(eq(leagues.id, leagueId));
      const q1Id = `fx_${leagueId}_71`;
      const elimId = `fx_${leagueId}_72`;
      await db.insert(fixtures).values([
        {
          id: q1Id,
          leagueId,
          matchNumber: 71,
          roundNumber: 15,
          stage: 'qualifier1',
          homeFranchiseId: top4[0],
          awayFranchiseId: top4[1],
          venue: FRANCHISE_BY_ID[top4[0]]?.homeStadium ?? 'Playoff Stadium',
          status: 'SCHEDULED',
          scheduledLabel: 'Qualifier 1 (#1 vs #2)',
        },
        {
          id: elimId,
          leagueId,
          matchNumber: 72,
          roundNumber: 15,
          stage: 'eliminator',
          homeFranchiseId: top4[2],
          awayFranchiseId: top4[3],
          venue: FRANCHISE_BY_ID[top4[2]]?.homeStadium ?? 'Playoff Stadium',
          status: 'SCHEDULED',
          scheduledLabel: 'Eliminator (#3 vs #4)',
        },
      ]);
      for (const [id, fid] of [
        [q1Id, top4[0]],
        [elimId, top4[2]],
      ] as const) {
        const cond = generateDeterministicConditions(fid, `${leagueId}:${id}`);
        await db.insert(matchConditions).values({
          fixtureId: id,
          pitchType: cond.pitchType,
          weather: cond.weather,
          dewFactor: cond.dewFactor,
          dayNight: cond.dayNight,
          boundaryStraight: cond.boundaryStraight,
          boundarySquare: cond.boundarySquare,
          pitchWear: cond.pitchWear,
          venue: cond.venue,
        });
      }
      await syncLeagueFixturesControl(leagueId);
    }
    return;
  }

  const q1 = allFx.find((f) => f.stage === 'qualifier1');
  const elim = allFx.find((f) => f.stage === 'eliminator');
  const q2 = allFx.find((f) => f.stage === 'qualifier2');
  const finalFx = allFx.find((f) => f.stage === 'final');

  if (
    q1 &&
    elim &&
    normalizeStatus(q1.status) === 'COMPLETED' &&
    normalizeStatus(elim.status) === 'COMPLETED' &&
    !q2
  ) {
    const q1Loser =
      q1.winnerFranchiseId === q1.homeFranchiseId ? q1.awayFranchiseId! : q1.homeFranchiseId!;
    const elimWinner = elim.winnerFranchiseId!;
    const q2Id = `fx_${leagueId}_73`;
    await db.insert(fixtures).values({
      id: q2Id,
      leagueId,
      matchNumber: 73,
      roundNumber: 16,
      stage: 'qualifier2',
      homeFranchiseId: q1Loser,
      awayFranchiseId: elimWinner,
      venue: 'Narmada Motera Stadium',
      status: 'SCHEDULED',
      scheduledLabel: 'Qualifier 2',
    });
    const cond = generateDeterministicConditions('franchise-guj', `${leagueId}:73`);
    await db.insert(matchConditions).values({
      fixtureId: q2Id,
      pitchType: cond.pitchType,
      weather: cond.weather,
      dewFactor: cond.dewFactor,
      dayNight: true,
      boundaryStraight: cond.boundaryStraight,
      boundarySquare: cond.boundarySquare,
      pitchWear: cond.pitchWear,
      venue: 'Narmada Motera Stadium',
    });
    await syncLeagueFixturesControl(leagueId);
    return;
  }

  if (
    q1 &&
    q2 &&
    normalizeStatus(q1.status) === 'COMPLETED' &&
    normalizeStatus(q2.status) === 'COMPLETED' &&
    !finalFx
  ) {
    const fId = `fx_${leagueId}_74`;
    await db.insert(fixtures).values({
      id: fId,
      leagueId,
      matchNumber: 74,
      roundNumber: 17,
      stage: 'final',
      homeFranchiseId: q1.winnerFranchiseId!,
      awayFranchiseId: q2.winnerFranchiseId!,
      venue: 'Narmada Motera Stadium',
      status: 'SCHEDULED',
      scheduledLabel: 'Championship Final',
    });
    const cond = generateDeterministicConditions('franchise-guj', `${leagueId}:74`);
    await db.insert(matchConditions).values({
      fixtureId: fId,
      pitchType: cond.pitchType,
      weather: cond.weather,
      dewFactor: cond.dewFactor,
      dayNight: true,
      boundaryStraight: cond.boundaryStraight,
      boundarySquare: cond.boundarySquare,
      pitchWear: cond.pitchWear,
      venue: 'Narmada Motera Stadium',
    });
    await syncLeagueFixturesControl(leagueId);
    return;
  }

  if (completedFixture.stage === 'final' && completedFixture.winnerFranchiseId) {
    const championId = completedFixture.winnerFranchiseId;
    const runnerUpId =
      championId === completedFixture.homeFranchiseId
        ? completedFixture.awayFranchiseId!
        : completedFixture.homeFranchiseId!;

    await db
      .update(leagues)
      .set({
        status: 'completed',
        championFranchiseId: championId,
        runnerUpFranchiseId: runnerUpId,
        completedAt: new Date(),
      })
      .where(eq(leagues.id, leagueId));

    const stats = await db
      .select()
      .from(playerSeasonStats)
      .where(eq(playerSeasonStats.leagueId, leagueId));

    const orangeCap = [...stats].sort((a, b) => b.runs - a.runs)[0];
    const purpleCap = [...stats].sort((a, b) => b.wickets - a.wickets)[0];
    const mvp = [...stats].sort((a, b) => b.mvpPoints - a.mvpPoints)[0];
    const allRounder = [...stats].sort(
      (a, b) => b.runs * 0.6 + b.wickets * 18 - (a.runs * 0.6 + a.wickets * 18)
    )[0];

    const awardEntries = [
      orangeCap && { type: 'orange_cap', row: orangeCap, label: `${orangeCap.runs} Runs` },
      purpleCap && { type: 'purple_cap', row: purpleCap, label: `${purpleCap.wickets} Wickets` },
      mvp && { type: 'mvp', row: mvp, label: `${mvp.mvpPoints} MVP Pts` },
      orangeCap && { type: 'best_batter', row: orangeCap, label: `${orangeCap.runs} Runs` },
      purpleCap && { type: 'best_bowler', row: purpleCap, label: `${purpleCap.wickets} Wickets` },
      allRounder && {
        type: 'best_allrounder',
        row: allRounder,
        label: `${allRounder.runs}R & ${allRounder.wickets}W`,
      },
      mvp && { type: 'pott', row: mvp, label: 'Player of the Tournament' },
    ].filter(Boolean) as Array<{ type: string; row: typeof stats[0]; label: string }>;

    for (const aw of awardEntries) {
      await db.insert(awards).values({
        id: `aw_${crypto.randomUUID()}`,
        leagueId,
        awardType: aw.type,
        playerId: aw.row.playerId,
        franchiseId: aw.row.franchiseId,
        metricLabel: aw.label,
      });
    }

    const ls = await db.select().from(leagues).where(eq(leagues.id, leagueId));
    await db
      .insert(seasonHistory)
      .values({
        id: `sh_${crypto.randomUUID()}`,
        leagueId,
        seasonName: ls[0]?.seasonName || 'IPL Season',
        championFranchiseId: championId,
        runnerUpFranchiseId: runnerUpId,
        orangeCapPlayerId: orangeCap?.playerId ?? null,
        purpleCapPlayerId: purpleCap?.playerId ?? null,
        mvpPlayerId: mvp?.playerId ?? null,
        summary: {
          finalResult: completedFixture.resultText,
          orangeCapRuns: orangeCap?.runs ?? 0,
          purpleCapWickets: purpleCap?.wickets ?? 0,
        },
      })
      .onConflictDoNothing();
  }
}

export interface SimulationBatchResult {
  simulatedMatches: number;
  protectedHumanMatchesSkipped: number;
  nextUserFixtureId: string | null;
  summary: Array<{
    fixtureId: string;
    matchNumber: number;
    scheduledLabel: string;
    resultText: string | null;
  }>;
}

export async function simulateToUserNextMatch(
  leagueId: string,
  userId: string,
  idempotencyKey?: string
): Promise<SimulationBatchResult> {
  return withLeagueSimulationLock(leagueId, idempotencyKey, async () => {
    const db = await getDb();
    await syncLeagueFixturesControl(leagueId);

    const participants = await db
      .select()
      .from(leagueParticipants)
      .where(eq(leagueParticipants.leagueId, leagueId));
    const controlMap = buildControlMap(participants);
    const userPart = participants.find((p) => p.userId === userId);

    const allFx = await db
      .select()
      .from(fixtures)
      .where(eq(fixtures.leagueId, leagueId))
      .orderBy(asc(fixtures.matchNumber));

    const nextUserFx = userPart
      ? allFx.find(
          (f) =>
            normalizeStatus(f.status) !== 'COMPLETED' &&
            (f.homeFranchiseId === userPart.franchiseId || f.awayFranchiseId === userPart.franchiseId)
        )
      : undefined;

    const cutoffMatchNumber = nextUserFx ? nextUserFx.matchNumber : Number.MAX_SAFE_INTEGER;
    const summary: SimulationBatchResult['summary'] = [];
    let protectedHumanMatchesSkipped = 0;

    for (const fx of allFx) {
      if (fx.matchNumber >= cutoffMatchNumber) break;
      if (normalizeStatus(fx.status) === 'COMPLETED') continue;
      if (!fx.homeFranchiseId || !fx.awayFranchiseId) continue;

      const homeIsHuman = controlMap.get(fx.homeFranchiseId)?.controlType === 'HUMAN';
      const awayIsHuman = controlMap.get(fx.awayFranchiseId)?.controlType === 'HUMAN';

      // Protect ALL human-controlled fixtures (including friends' teams, even if offline)
      if (homeIsHuman || awayIsHuman) {
        protectedHumanMatchesSkipped += 1;
        continue;
      }

      await runAITrainingForFixture(leagueId, fx.id, fx.homeFranchiseId!);
      await runAITrainingForFixture(leagueId, fx.id, fx.awayFranchiseId!);
      const res = await stepMatch(fx.id, 'full');
      await commitPendingHumanTrainingSessions(leagueId, fx.id);
      summary.push({
        fixtureId: fx.id,
        matchNumber: fx.matchNumber,
        scheduledLabel: fx.scheduledLabel,
        resultText: res.state.marginText,
      });
    }

    return {
      simulatedMatches: summary.length,
      protectedHumanMatchesSkipped,
      nextUserFixtureId: nextUserFx?.id ?? null,
      summary,
    };
  });
}

export async function simulateAllAvailableAIMatches(
  leagueId: string,
  idempotencyKey?: string
): Promise<SimulationBatchResult> {
  return withLeagueSimulationLock(leagueId, idempotencyKey, async () => {
    const db = await getDb();
    const summary: SimulationBatchResult['summary'] = [];
    const simulatedIds = new Set<string>();

    await syncLeagueFixturesControl(leagueId);
    const participants = await db
      .select()
      .from(leagueParticipants)
      .where(eq(leagueParticipants.leagueId, leagueId));
    const controlMap = buildControlMap(participants);

    for (let pass = 0; pass < 80; pass++) {
      const allFx = await db
        .select()
        .from(fixtures)
        .where(eq(fixtures.leagueId, leagueId))
        .orderBy(asc(fixtures.matchNumber));

      const nextEligibleAI = allFx.find((fx) => {
        if (simulatedIds.has(fx.id)) return false;
        if (normalizeStatus(fx.status) === 'COMPLETED') return false;
        if (!fx.homeFranchiseId || !fx.awayFranchiseId) return false;
        const homeIsHuman = controlMap.get(fx.homeFranchiseId)?.controlType === 'HUMAN';
        const awayIsHuman = controlMap.get(fx.awayFranchiseId)?.controlType === 'HUMAN';
        return !homeIsHuman && !awayIsHuman;
      });

      if (!nextEligibleAI) break;

      simulatedIds.add(nextEligibleAI.id);
      await runAITrainingForFixture(leagueId, nextEligibleAI.id, nextEligibleAI.homeFranchiseId!);
      await runAITrainingForFixture(leagueId, nextEligibleAI.id, nextEligibleAI.awayFranchiseId!);
      const res = await stepMatch(nextEligibleAI.id, 'full');
      await commitPendingHumanTrainingSessions(leagueId, nextEligibleAI.id);
      summary.push({
        fixtureId: nextEligibleAI.id,
        matchNumber: nextEligibleAI.matchNumber,
        scheduledLabel: nextEligibleAI.scheduledLabel,
        resultText: res.state.marginText,
      });
    }

    return {
      simulatedMatches: summary.length,
      protectedHumanMatchesSkipped: 0,
      nextUserFixtureId: null,
      summary,
    };
  });
}

export async function simulateSingleAIFixture(
  leagueId: string,
  fixtureId: string,
  idempotencyKey?: string
) {
  return withLeagueSimulationLock(leagueId, idempotencyKey, async () => {
    const db = await getDb();
    await syncLeagueFixturesControl(leagueId);

    const fxRows = await db.select().from(fixtures).where(eq(fixtures.id, fixtureId));
    const fx = fxRows[0];
    if (!fx || fx.leagueId !== leagueId) {
      throw new Error('Fixture not found in this league');
    }
    if (normalizeStatus(fx.status) === 'COMPLETED') {
      throw new Error('Fixture is already completed');
    }
    if (!fx.homeFranchiseId || !fx.awayFranchiseId) {
      throw new Error('Fixture teams are not yet determined');
    }

    const participants = await db
      .select()
      .from(leagueParticipants)
      .where(eq(leagueParticipants.leagueId, leagueId));
    const controlMap = buildControlMap(participants);

    const homeIsHuman = controlMap.get(fx.homeFranchiseId)?.controlType === 'HUMAN';
    const awayIsHuman = controlMap.get(fx.awayFranchiseId)?.controlType === 'HUMAN';
    if (homeIsHuman || awayIsHuman) {
      const err = new Error('Protected human-controlled fixture cannot be auto-simulated');
      (err as any).status = 403;
      throw err;
    }

    const nextUnlockableId = await getNextUnlockableFixtureId(leagueId);
    if (nextUnlockableId && fx.id !== nextUnlockableId) {
      const err = new Error('Fixture is locked until earlier scheduled matches are completed');
      (err as any).status = 409;
      throw err;
    }

    await runAITrainingForFixture(leagueId, fx.id, fx.homeFranchiseId);
    await runAITrainingForFixture(leagueId, fx.id, fx.awayFranchiseId);
    const matchRes = await stepMatch(fixtureId, 'full');
    const appliedTraining = await commitPendingHumanTrainingSessions(leagueId, fx.id);
    return { ...matchRes, appliedTraining };
  });
}
