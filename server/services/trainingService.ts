import crypto from 'crypto';
import { eq, and, asc, desc } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  squads,
  squadPlayers,
  players,
  playerAttributes,
  trainingSessions,
  playerTrainingLogs,
  leagues,
  matchConditions,
  leagueParticipants,
  fixtures,
} from '../db/schema.js';

function resolveInstanceAttrMap(
  sp: { instanceAttributes?: Record<string, number> | null },
  attr: Record<string, unknown> | null | undefined
): Record<string, number> {
  const base: Record<string, number> = {};
  if (attr) {
    for (const [k, v] of Object.entries(attr)) {
      if (k !== 'playerId' && typeof v === 'number') {
        base[k] = v;
      }
    }
  }
  if (sp.instanceAttributes) {
    for (const [k, v] of Object.entries(sp.instanceAttributes)) {
      if (typeof v === 'number') {
        base[k] = v;
      }
    }
  }
  return base;
}
import {
  ALL_TRAINING_PROGRAMMES,
  BATTING_PROGRAMMES,
  BOWLING_PROGRAMMES,
  FIELDING_PROGRAMMES,
  FITNESS_MENTAL_PROGRAMMES,
  TRAINING_METHODS,
  TRAINING_DIFFICULTIES,
  MAX_TRAINING_BATTERS,
  MAX_TRAINING_BOWLERS,
  computeTrainingOutcome,
  rollRealisticTrainingOutcome,
  getPrimaryTrainingCategory,
  classifyPlayerTrainingProfile,
  getEligibleProgrammesForPlayer,
  type TrainingCategory,
  type TrainingDifficulty,
  type TrainingIntensity,
  type TrainingMethod,
  type TrainingOutcomeTier,
  type TrainingHistoryEntry,
} from '../../shared/formAndTraining.js';
import { getPlayerIntelligence } from '../../shared/playerIntelligence.js';
import { enrichFixturesWithWaitingInfo, normalizeStatus } from './fixtureEligibility.js';
import { getSquadPlayersForFranchise } from './leagueService.js';

export interface TrainingSelectionInput {
  playerId: string;
  category: TrainingCategory;
  programme: string;
  intensity?: TrainingIntensity;
  difficulty?: TrainingDifficulty;
  method?: TrainingMethod;
}

function validateSelections(selections: TrainingSelectionInput[]) {
  const seenPlayers = new Set<string>();
  let batCount = 0;
  let bowlCount = 0;
  let fieldCount = 0;
  let fitCount = 0;

  for (const sel of selections) {
    if (seenPlayers.has(sel.playerId)) {
      throw new Error('Duplicate player selection is not allowed in a training session.');
    }
    seenPlayers.add(sel.playerId);
    if (sel.category === 'batting') batCount++;
    else if (sel.category === 'bowling') bowlCount++;
    else if (sel.category === 'fielding') fieldCount++;
    else if (sel.category === 'fitness') fitCount++;
    else throw new Error(`Invalid training category: ${sel.category}`);

    const validProg = ALL_TRAINING_PROGRAMMES.some(
      (p) => p.id === sel.programme && p.category === sel.category
    );
    if (!validProg) {
      throw new Error(`Invalid training programme ${sel.programme} for ${sel.category}`);
    }
    if (sel.method && !TRAINING_METHODS.includes(sel.method)) {
      throw new Error(`Invalid training method: ${sel.method}`);
    }
  }

  if (batCount > MAX_TRAINING_BATTERS) {
    throw new Error(`You can select at most ${MAX_TRAINING_BATTERS} batters for training.`);
  }
  if (bowlCount > MAX_TRAINING_BOWLERS) {
    throw new Error(`You can select at most ${MAX_TRAINING_BOWLERS} bowlers for training.`);
  }
  if (fieldCount > 4) {
    throw new Error('You can select at most 4 players for fielding training.');
  }
  if (fitCount > 4) {
    throw new Error('You can select at most 4 players for fitness & mental training.');
  }
}

function getOutcomeResultLabel(outcome: TrainingOutcomeTier): string {
  if (outcome === 'excellent') return 'Excellent Success';
  if (outcome === 'improvement') return 'Improved';
  if (outcome === 'setback') return 'Minor Setback';
  return 'No Change';
}

export async function getTrainingSessionForFixture(params: {
  leagueId: string;
  fixtureId: string;
  franchiseId: string;
}) {
  const db = await getDb();
  const existing = await db
    .select()
    .from(trainingSessions)
    .where(
      and(
        eq(trainingSessions.fixtureId, params.fixtureId),
        eq(trainingSessions.franchiseId, params.franchiseId)
      )
    );
  return existing[0] || null;
}

export async function getTrainingCentreOverview(params: { leagueId: string; userId: string }) {
  const db = await getDb();
  const myParts = await db
    .select()
    .from(leagueParticipants)
    .where(
      and(eq(leagueParticipants.leagueId, params.leagueId), eq(leagueParticipants.userId, params.userId))
    );
  const myFranchiseId = myParts[0]?.franchiseId;
  if (!myFranchiseId) {
    const err = new Error('Not a manager in this league');
    (err as any).status = 403;
    throw err;
  }

  const allFixtures = await enrichFixturesWithWaitingInfo(params.leagueId);
  const nextFixture = allFixtures.find((f) => f.isNextFixture) || null;
  const { players: squad } = await getSquadPlayersForFranchise(params.leagueId, myFranchiseId);

  const currentSession = nextFixture
    ? await getTrainingSessionForFixture({
        leagueId: params.leagueId,
        fixtureId: nextFixture.id,
        franchiseId: myFranchiseId,
      })
    : null;

  const appliedSessions = await db
    .select()
    .from(trainingSessions)
    .where(
      and(
        eq(trainingSessions.leagueId, params.leagueId),
        eq(trainingSessions.franchiseId, myFranchiseId),
        eq(trainingSessions.status, 'APPLIED')
      )
    )
    .orderBy(desc(trainingSessions.completedAt));

  let available = false;
  let reason = 'Season Completed — No Upcoming Fixtures';
  if (nextFixture) {
    if (nextFixture.isAiOnly) {
      available = true;
      reason = 'AI Matchday — Training Available';
    } else {
      available = false;
      reason = 'Match Day — Training Unavailable';
    }
  }

  return {
    available,
    reason,
    myFranchiseId,
    nextFixture,
    currentSession,
    lastCompletedSession: appliedSessions[0] || null,
    squad,
    maxBatters: MAX_TRAINING_BATTERS,
    maxBowlers: MAX_TRAINING_BOWLERS,
    battingProgrammes: BATTING_PROGRAMMES,
    bowlingProgrammes: BOWLING_PROGRAMMES,
    fieldingProgrammes: FIELDING_PROGRAMMES,
    fitnessProgrammes: FITNESS_MENTAL_PROGRAMMES,
    trainingMethods: TRAINING_METHODS,
    trainingDifficulties: TRAINING_DIFFICULTIES,
  };
}

/**
 * Step 3 of AI-matchday training workflow:
 * Validates and confirms the human franchise's training selections for the upcoming AI matchday
 * WITHOUT applying form/skill effects yet. Effects are committed once the AI match simulates.
 */
export async function confirmHumanTrainingSession(params: {
  leagueId: string;
  fixtureId: string;
  franchiseId: string;
  selections: TrainingSelectionInput[];
}) {
  validateSelections(params.selections);
  const allFixtures = await enrichFixturesWithWaitingInfo(params.leagueId);
  const fx = allFixtures.find((f) => f.id === params.fixtureId);
  if (!fx) {
    const err = new Error('Fixture not found in this league');
    (err as any).status = 404;
    throw err;
  }
  if (!fx.isNextFixture) {
    const err = new Error('Training is only available for the current active matchday.');
    (err as any).status = 409;
    throw err;
  }
  if (!fx.isAiOnly) {
    const err = new Error('Match Day — Training Unavailable. Training is only permitted on AI-only matchdays.');
    (err as any).status = 403;
    throw err;
  }

  const db = await getDb();
  return db.transaction(async (tx) => {
    const [fxRow] = await tx
      .select({ id: fixtures.id })
      .from(fixtures)
      .where(and(eq(fixtures.id, params.fixtureId), eq(fixtures.leagueId, params.leagueId)));
    if (!fxRow) {
      throw new Error('Fixture does not belong to this league');
    }

    const existing = await tx
      .select()
      .from(trainingSessions)
      .where(
        and(
          eq(trainingSessions.fixtureId, params.fixtureId),
          eq(trainingSessions.franchiseId, params.franchiseId)
        )
      );
    if (existing[0]) {
      return { ok: true, idempotent: true, session: existing[0] };
    }

    const [sq] = await tx
      .select()
      .from(squads)
      .where(and(eq(squads.leagueId, params.leagueId), eq(squads.franchiseId, params.franchiseId)));
    if (!sq) throw new Error('Squad not found for franchise');

    const rows = await tx
      .select({ sp: squadPlayers, p: players, attr: playerAttributes })
      .from(squadPlayers)
      .innerJoin(players, eq(squadPlayers.playerId, players.id))
      .leftJoin(playerAttributes, eq(playerAttributes.playerId, players.id))
      .where(eq(squadPlayers.squadId, sq.id));
    const byPlayerId = new Map(rows.map((r) => [r.p.id, r]));

    const pendingSelections = params.selections.map((sel) => {
      const row = byPlayerId.get(sel.playerId);
      if (!row) throw new Error(`Player ${sel.playerId} does not belong to this franchise squad.`);
      const intensity: TrainingIntensity = sel.intensity ?? 'standard';
      const progDef = ALL_TRAINING_PROGRAMMES.find((p) => p.id === sel.programme && p.category === sel.category);
      if (!progDef) throw new Error(`Invalid training programme ${sel.programme}`);
      const eligible = getEligibleProgrammesForPlayer({
        role: row.p.role,
        bowlingStyle: row.p.bowlingStyle,
        battingRating: row.sp.battingRating ?? row.p.battingRating,
        bowlingRating: row.sp.bowlingRating ?? row.p.bowlingRating,
      });
      const canCategory = eligible.some((e) => e.category === sel.category);
      if (!canCategory || (progDef.wicketkeeperOnly && !eligible.some((e) => e.id === progDef.id))) {
        throw new Error(`${row.p.name} is not eligible for ${progDef.label}.`);
      }
      const instAttrs = resolveInstanceAttrMap(row.sp, row.attr as Record<string, unknown> | null);
      const currentSkill = Number(instAttrs[progDef.bonusSkill] ?? 70);
      const beforeValues: Record<string, number> = {};
      for (const k of progDef.targetAttributes) {
        beforeValues[k] = Number(instAttrs[k] ?? currentSkill);
      }
      const preview = computeTrainingOutcome({
        playerId: row.p.id,
        externalPlayerId: row.p.externalPlayerId,
        currentForm: row.sp.form,
        currentWorkload: row.sp.workload ?? 0,
        category: sel.category,
        programmeId: sel.programme,
      });
      return {
        playerId: row.p.id,
        playerName: row.p.name,
        category: sel.category,
        programme: progDef.id,
        programmeLabel: progDef.label,
        method: sel.method ?? progDef.defaultMethod,
        difficulty: sel.difficulty ?? 'intermediate',
        bonusSkill: progDef.bonusSkill,
        targetAttributes: [...progDef.targetAttributes],
        beforeValues,
        afterValues: { ...beforeValues },
        intensity,
        outcome: 'no_change' as TrainingOutcomeTier,
        previousValue: currentSkill,
        newValue: currentSkill,
        attributeDelta: 0,
        previousForm: row.sp.form,
        updatedForm: row.sp.form,
        formDelta: 0,
        workloadBefore: row.sp.workload ?? 0,
        workloadAfter: preview.newWorkload,
        fitnessAfter: row.sp.fitness,
        effectiveness: preview.effectiveness,
        resultLabel: 'Pending Simulation',
        message: 'Confirmed for AI matchday — realistic outcome will resolve when the match simulates.',
      };
    });

    const sessionId = `trn_${crypto.randomUUID()}`;
    const [inserted] = await tx
      .insert(trainingSessions)
      .values({
        id: sessionId,
        leagueId: params.leagueId,
        fixtureId: params.fixtureId,
        franchiseId: params.franchiseId,
        selections: pendingSelections,
        status: 'CONFIRMED',
      })
      .returning();

    return { ok: true, idempotent: false, session: inserted };
  });
}

/**
 * Step 5 of AI-matchday training workflow:
 * Called strictly after the AI match simulation succeeds, atomically applying confirmed
 * training effects to the user's squad and marking the session APPLIED.
 */
export async function commitPendingHumanTrainingSessions(
  leagueId: string,
  completedAiFixtureId: string
) {
  const db = await getDb();
  const pending = await db
    .select()
    .from(trainingSessions)
    .where(
      and(
        eq(trainingSessions.leagueId, leagueId),
        eq(trainingSessions.fixtureId, completedAiFixtureId),
        eq(trainingSessions.status, 'CONFIRMED')
      )
    );
  if (pending.length === 0) return [];

  const allFx = await db
    .select()
    .from(fixtures)
    .where(eq(fixtures.leagueId, leagueId))
    .orderBy(asc(fixtures.matchNumber));

  const appliedResults: any[] = [];

  for (const sess of pending) {
    const nextMatchForTeam = allFx.find(
      (f) =>
        normalizeStatus(f.status) !== 'COMPLETED' &&
        (f.homeFranchiseId === sess.franchiseId || f.awayFranchiseId === sess.franchiseId)
    );
    const targetFixtureId = nextMatchForTeam?.id || completedAiFixtureId;

    const updatedSession = await db.transaction(async (tx) => {
      const [fresh] = await tx
        .select()
        .from(trainingSessions)
        .where(eq(trainingSessions.id, sess.id));
      if (!fresh || fresh.status === 'APPLIED') return fresh || null;

      const [sq] = await tx
        .select()
        .from(squads)
        .where(and(eq(squads.leagueId, leagueId), eq(squads.franchiseId, sess.franchiseId)));
      if (!sq) return null;

      const rows = await tx
        .select({ sp: squadPlayers, p: players, attr: playerAttributes })
        .from(squadPlayers)
        .innerJoin(players, eq(squadPlayers.playerId, players.id))
        .leftJoin(playerAttributes, eq(playerAttributes.playerId, players.id))
        .where(eq(squadPlayers.squadId, sq.id));

      const [leagueRow] = await tx.select({ seasonName: leagues.seasonName }).from(leagues).where(eq(leagues.id, leagueId));
      const seasonName = leagueRow?.seasonName ?? 'Season 1';

      const selectionMap = new Map(fresh.selections.map((s) => [s.playerId, s]));
      const finalSelections: typeof fresh.selections = [];

    for (const { sp, p, attr } of rows) {
        const sel = selectionMap.get(p.id);
        if (sel) {
          const progDef = ALL_TRAINING_PROGRAMMES.find((pr) => pr.id === sel.programme && pr.category === sel.category);
          const bonusSkillKey = progDef?.bonusSkill ?? sel.bonusSkill ?? 'battingTechnique';
          const instAttrs = resolveInstanceAttrMap(sp, attr as Record<string, unknown> | null);
          const currentSkill = Number(instAttrs[bonusSkillKey] ?? 70);
          const outcome = rollRealisticTrainingOutcome({
            playerId: p.id,
            externalPlayerId: p.externalPlayerId,
            age: p.age,
            currentSkill,
            currentAttributes: instAttrs,
            currentForm: sp.form,
            currentWorkload: sp.workload ?? 0,
            fitness: sp.fitness,
            category: sel.category,
            programmeId: sel.programme,
            intensity: sel.intensity ?? 'standard',
            difficulty: sel.difficulty as TrainingDifficulty | undefined,
            method: sel.method as TrainingMethod | undefined,
            randomFn: () => crypto.randomInt(0, 10000) / 10000,
          });

          const nextInstanceAttrs: Record<string, number> = {
            ...instAttrs,
            ...outcome.afterValues,
            fitness: outcome.afterValues.fitness ?? outcome.newFitness,
          };
          const updatedFormVal = outcome.afterValues.form ?? sp.form;
          const updatedConfVal = outcome.afterValues.confidence ?? sp.confidence;
          const updatedFitVal = outcome.afterValues.fitness ?? outcome.newFitness;

          const historyEntry: TrainingHistoryEntry = {
            sessionId: fresh.id,
            fixtureId: completedAiFixtureId,
            timestamp: new Date().toISOString(),
            category: sel.category,
            programme: outcome.programme.id,
            programmeLabel: outcome.programme.label,
            method: outcome.method,
            difficulty: outcome.difficulty,
            bonusSkill: outcome.programme.bonusSkill,
            targetAttributes: [...outcome.programme.targetAttributes],
            beforeValues: outcome.beforeValues,
            afterValues: outcome.afterValues,
            intensity: outcome.intensity,
            outcome: outcome.outcome,
            previousValue: outcome.previousValue,
            newValue: outcome.newValue,
            delta: outcome.delta,
            workloadAfter: outcome.newWorkload,
            fitnessAfter: updatedFitVal,
            message: outcome.message,
          };
          const nextHistory = [historyEntry, ...((sp.trainingHistory as TrainingHistoryEntry[] | null) ?? [])].slice(0, 20);

          await tx
            .update(squadPlayers)
            .set({
              leagueId,
              seasonName,
              instanceAttributes: nextInstanceAttrs,
              workload: outcome.newWorkload,
              fitness: updatedFitVal,
              form: updatedFormVal,
              confidence: updatedConfVal,
              trainingHistory: nextHistory,
              trainingFocus: {
                fixtureId: targetFixtureId,
                category: sel.category,
                programme: outcome.programme.id,
                programmeLabel: outcome.programme.label,
                bonusSkill: outcome.programme.bonusSkill,
                effectiveness: outcome.effectiveness,
              },
            })
            .where(and(eq(squadPlayers.id, sp.id), eq(squadPlayers.squadId, sq.id)));

          await tx.insert(playerTrainingLogs).values({
            id: `ptl_${crypto.randomUUID()}`,
            trainingSessionId: fresh.id,
            playerInstanceId: sp.id,
            leagueId,
            seasonName,
            franchiseId: sess.franchiseId,
            playerId: p.id,
            trainingType: sel.category,
            programme: outcome.programme.id,
            attributesAffected: [...outcome.programme.targetAttributes],
            previousValues: { ...outcome.beforeValues, fitness: sp.fitness },
            newValues: { ...outcome.afterValues, fitness: updatedFitVal },
            trainingOutcome: outcome.outcome,
            success: outcome.delta > 0,
            progressionAmount: outcome.delta,
          });

          finalSelections.push({
            playerId: p.id,
            playerName: p.name,
            category: sel.category,
            programme: outcome.programme.id,
            programmeLabel: outcome.programme.label,
            method: outcome.method,
            difficulty: outcome.difficulty,
            bonusSkill: outcome.programme.bonusSkill,
            targetAttributes: [...outcome.programme.targetAttributes],
            beforeValues: outcome.beforeValues,
            afterValues: outcome.afterValues,
            intensity: outcome.intensity,
            outcome: outcome.outcome,
            previousValue: outcome.previousValue,
            newValue: outcome.newValue,
            attributeDelta: outcome.delta,
            previousForm: sp.form,
            updatedForm: updatedFormVal,
            formDelta: updatedFormVal - sp.form,
            workloadBefore: sp.workload ?? 0,
            workloadAfter: outcome.newWorkload,
            fitnessAfter: updatedFitVal,
            effectiveness: outcome.effectiveness,
            resultLabel: getOutcomeResultLabel(outcome.outcome),
            message: outcome.message,
          });
        } else {
          const recoveredWorkload = Math.max(0, (sp.workload ?? 0) - 12);
          if (recoveredWorkload !== (sp.workload ?? 0)) {
            await tx
              .update(squadPlayers)
              .set({ workload: recoveredWorkload })
              .where(eq(squadPlayers.id, sp.id));
          }
        }
      }

      const [saved] = await tx
        .update(trainingSessions)
        .set({
          selections: finalSelections,
          status: 'APPLIED',
          completedAt: new Date(),
        })
        .where(eq(trainingSessions.id, fresh.id))
        .returning();

      return saved;
    });

    if (updatedSession) appliedResults.push(updatedSession);
  }

  return appliedResults;
}

export async function applyTrainingSession(params: {
  leagueId: string;
  fixtureId: string;
  franchiseId: string;
  selections: TrainingSelectionInput[];
}) {
  validateSelections(params.selections);
  const db = await getDb();

  return db.transaction(async (tx) => {
    const [fxRow] = await tx
      .select({ id: fixtures.id })
      .from(fixtures)
      .where(and(eq(fixtures.id, params.fixtureId), eq(fixtures.leagueId, params.leagueId)));
    if (!fxRow) {
      throw new Error('Fixture does not belong to this league');
    }

    const existing = await tx
      .select()
      .from(trainingSessions)
      .where(
        and(
          eq(trainingSessions.fixtureId, params.fixtureId),
          eq(trainingSessions.franchiseId, params.franchiseId)
        )
      );

    if (existing[0]) {
      return { ok: true, idempotent: true, session: existing[0] };
    }

    const [sq] = await tx
      .select()
      .from(squads)
      .where(and(eq(squads.leagueId, params.leagueId), eq(squads.franchiseId, params.franchiseId)));
    if (!sq) throw new Error('Squad not found for franchise in this league');

    const rows = await tx
      .select({ sp: squadPlayers, p: players, attr: playerAttributes })
      .from(squadPlayers)
      .innerJoin(players, eq(squadPlayers.playerId, players.id))
      .leftJoin(playerAttributes, eq(playerAttributes.playerId, players.id))
      .where(eq(squadPlayers.squadId, sq.id));

    const byPlayerId = new Map(rows.map((r) => [r.p.id, r]));
    for (const sel of params.selections) {
      if (!byPlayerId.has(sel.playerId)) {
        throw new Error(`Player ${sel.playerId} does not belong to this franchise squad.`);
      }
    }

    const selectionMap = new Map(params.selections.map((s) => [s.playerId, s]));
    const recordedSelections: Array<{
      playerId: string;
      playerName: string;
      category: TrainingCategory;
      programme: string;
      programmeLabel: string;
      method?: string;
      difficulty?: string;
      bonusSkill: string;
      targetAttributes?: string[];
      beforeValues?: Record<string, number>;
      afterValues?: Record<string, number>;
      intensity?: TrainingIntensity;
      outcome?: TrainingOutcomeTier;
      previousValue?: number;
      newValue?: number;
      attributeDelta?: number;
      previousForm: number;
      updatedForm: number;
      formDelta: number;
      workloadBefore: number;
      workloadAfter: number;
      fitnessAfter?: number;
      effectiveness: number;
      resultLabel: string;
      message?: string;
    }> = [];

    const [leagueRow] = await tx.select({ seasonName: leagues.seasonName }).from(leagues).where(eq(leagues.id, params.leagueId));
    const seasonName = leagueRow?.seasonName ?? 'Season 1';

    const sessionId = `trn_${crypto.randomUUID()}`;
    const pendingLogs: Array<typeof playerTrainingLogs.$inferInsert> = [];
    for (const { sp, p, attr } of rows) {
      const sel = selectionMap.get(p.id);
      if (sel) {
        const progDef = ALL_TRAINING_PROGRAMMES.find((pr) => pr.id === sel.programme && pr.category === sel.category);
        if (!progDef) throw new Error(`Invalid training programme ${sel.programme}`);
        const eligible = getEligibleProgrammesForPlayer({
          role: p.role,
          bowlingStyle: p.bowlingStyle,
          battingRating: sp.battingRating ?? p.battingRating,
          bowlingRating: sp.bowlingRating ?? p.bowlingRating,
        });
        const canCategory = eligible.some((e) => e.category === sel.category);
        if (!canCategory || (progDef.wicketkeeperOnly && !eligible.some((e) => e.id === progDef.id))) {
          throw new Error(`${p.name} is not eligible for ${progDef.label}.`);
        }
        const instAttrs = resolveInstanceAttrMap(sp, attr as Record<string, unknown> | null);
        const currentSkill = Number(instAttrs[progDef.bonusSkill] ?? 70);
        const outcome = rollRealisticTrainingOutcome({
          playerId: p.id,
          externalPlayerId: p.externalPlayerId,
          age: p.age,
          currentSkill,
          currentAttributes: instAttrs,
          currentForm: sp.form,
          currentWorkload: sp.workload ?? 0,
          fitness: sp.fitness,
          category: sel.category,
          programmeId: sel.programme,
          intensity: sel.intensity ?? 'standard',
          difficulty: sel.difficulty,
          method: sel.method,
          randomFn: () => crypto.randomInt(0, 10000) / 10000,
        });

        const nextInstanceAttrs: Record<string, number> = {
          ...instAttrs,
          ...outcome.afterValues,
          fitness: outcome.afterValues.fitness ?? outcome.newFitness,
        };
        const updatedFormVal = outcome.afterValues.form ?? sp.form;
        const updatedConfVal = outcome.afterValues.confidence ?? sp.confidence;
        const updatedFitVal = outcome.afterValues.fitness ?? outcome.newFitness;

        const historyEntry: TrainingHistoryEntry = {
          sessionId,
          fixtureId: params.fixtureId,
          timestamp: new Date().toISOString(),
          category: sel.category,
          programme: outcome.programme.id,
          programmeLabel: outcome.programme.label,
          method: outcome.method,
          difficulty: outcome.difficulty,
          bonusSkill: outcome.programme.bonusSkill,
          targetAttributes: [...outcome.programme.targetAttributes],
          beforeValues: outcome.beforeValues,
          afterValues: outcome.afterValues,
          intensity: outcome.intensity,
          outcome: outcome.outcome,
          previousValue: outcome.previousValue,
          newValue: outcome.newValue,
          delta: outcome.delta,
          workloadAfter: outcome.newWorkload,
          fitnessAfter: updatedFitVal,
          message: outcome.message,
        };
        const nextHistory = [historyEntry, ...((sp.trainingHistory as TrainingHistoryEntry[] | null) ?? [])].slice(0, 20);

        await tx
          .update(squadPlayers)
          .set({
            leagueId: params.leagueId,
            seasonName,
            instanceAttributes: nextInstanceAttrs,
            workload: outcome.newWorkload,
            fitness: updatedFitVal,
            form: updatedFormVal,
            confidence: updatedConfVal,
            trainingHistory: nextHistory,
            trainingFocus: {
              fixtureId: params.fixtureId,
              category: sel.category,
              programme: outcome.programme.id,
              programmeLabel: outcome.programme.label,
              bonusSkill: outcome.programme.bonusSkill,
              effectiveness: outcome.effectiveness,
            },
          })
          .where(and(eq(squadPlayers.id, sp.id), eq(squadPlayers.squadId, sq.id)));

        pendingLogs.push({
          id: `ptl_${crypto.randomUUID()}`,
          trainingSessionId: sessionId,
          playerInstanceId: sp.id,
          leagueId: params.leagueId,
          seasonName,
          franchiseId: params.franchiseId,
          playerId: p.id,
          trainingType: sel.category,
          programme: outcome.programme.id,
          attributesAffected: [...outcome.programme.targetAttributes],
          previousValues: { ...outcome.beforeValues, fitness: sp.fitness },
          newValues: { ...outcome.afterValues, fitness: updatedFitVal },
          trainingOutcome: outcome.outcome,
          success: outcome.delta > 0,
          progressionAmount: outcome.delta,
        });

        recordedSelections.push({
          playerId: p.id,
          playerName: p.name,
          category: sel.category,
          programme: outcome.programme.id,
          programmeLabel: outcome.programme.label,
          method: outcome.method,
          difficulty: outcome.difficulty,
          bonusSkill: outcome.programme.bonusSkill,
          targetAttributes: [...outcome.programme.targetAttributes],
          beforeValues: outcome.beforeValues,
          afterValues: outcome.afterValues,
          intensity: outcome.intensity,
          outcome: outcome.outcome,
          previousValue: outcome.previousValue,
          newValue: outcome.newValue,
          attributeDelta: outcome.delta,
          previousForm: sp.form,
          updatedForm: updatedFormVal,
          formDelta: updatedFormVal - sp.form,
          workloadBefore: sp.workload ?? 0,
          workloadAfter: outcome.newWorkload,
          fitnessAfter: updatedFitVal,
          effectiveness: outcome.effectiveness,
          resultLabel: getOutcomeResultLabel(outcome.outcome),
          message: outcome.message,
        });
      } else {
        const recoveredWorkload = Math.max(0, (sp.workload ?? 0) - 12);
        if (recoveredWorkload !== (sp.workload ?? 0) || sp.trainingFocus) {
          await tx
            .update(squadPlayers)
            .set({
              workload: recoveredWorkload,
              trainingFocus: null,
            })
            .where(eq(squadPlayers.id, sp.id));
        }
      }
    }

    const [inserted] = await tx
      .insert(trainingSessions)
      .values({
        id: sessionId,
        leagueId: params.leagueId,
        fixtureId: params.fixtureId,
        franchiseId: params.franchiseId,
        selections: recordedSelections,
        status: 'APPLIED',
        completedAt: new Date(),
      })
      .returning();

    if (pendingLogs.length > 0) {
      await tx.insert(playerTrainingLogs).values(pendingLogs);
    }

    return { ok: true, idempotent: false, session: inserted };
  });
}

/**
 * Selects up to 4 batters + 4 bowlers for an AI-controlled franchise before its match,
 * respecting the exact same workload, eligibility, and 4/4 limits as human managers.
 */
export async function runAITrainingForFixture(
  leagueId: string,
  fixtureId: string,
  franchiseId: string
) {
  const existing = await getTrainingSessionForFixture({ leagueId, fixtureId, franchiseId });
  if (existing) return existing;

  const db = await getDb();
  const [sq] = await db
    .select()
    .from(squads)
    .where(and(eq(squads.leagueId, leagueId), eq(squads.franchiseId, franchiseId)));
  if (!sq) return null;

  const rows = await db
    .select({ sp: squadPlayers, p: players })
    .from(squadPlayers)
    .innerJoin(players, eq(squadPlayers.playerId, players.id))
    .where(eq(squadPlayers.squadId, sq.id))
    .orderBy(asc(squadPlayers.battingOrder));

  const [cond] = await db
    .select()
    .from(matchConditions)
    .where(eq(matchConditions.fixtureId, fixtureId));
  const pitch = cond?.pitchType || 'balanced';

  const batters = rows
    .filter((r) => {
      const prof = classifyPlayerTrainingProfile({
        role: r.p.role,
        bowlingStyle: r.p.bowlingStyle,
        battingRating: r.sp.battingRating ?? r.p.battingRating,
        bowlingRating: r.sp.bowlingRating ?? r.p.bowlingRating,
      });
      return prof.canBatTraining && getPrimaryTrainingCategory(r.p.role, r.p.battingRating, r.p.bowlingRating, r.p.bowlingStyle) === 'batting';
    })
    .filter((r) => (r.sp.workload ?? 0) < 75)
    .sort((a, b) => (a.sp.workload ?? 0) - (b.sp.workload ?? 0) || b.p.overallRating - a.p.overallRating)
    .slice(0, MAX_TRAINING_BATTERS);

  const bowlers = rows
    .filter((r) => {
      const prof = classifyPlayerTrainingProfile({
        role: r.p.role,
        bowlingStyle: r.p.bowlingStyle,
        battingRating: r.sp.battingRating ?? r.p.battingRating,
        bowlingRating: r.sp.bowlingRating ?? r.p.bowlingRating,
      });
      return (prof.canPaceTraining || prof.canSpinTraining) && getPrimaryTrainingCategory(r.p.role, r.p.battingRating, r.p.bowlingRating, r.p.bowlingStyle) === 'bowling';
    })
    .filter((r) => (r.sp.workload ?? 0) < 75)
    .sort((a, b) => (a.sp.workload ?? 0) - (b.sp.workload ?? 0) || b.p.overallRating - a.p.overallRating)
    .slice(0, MAX_TRAINING_BOWLERS);

  const selections: TrainingSelectionInput[] = [];

  for (const { sp, p } of batters) {
    const intel = getPlayerIntelligence(p.externalPlayerId) || getPlayerIntelligence(p.id);
    const eligibleBat = getEligibleProgrammesForPlayer({
      role: p.role,
      bowlingStyle: p.bowlingStyle,
      battingRating: sp.battingRating ?? p.battingRating,
      bowlingRating: sp.bowlingRating ?? p.bowlingRating,
    }).filter((pr) => pr.category === 'batting');
    let prog = pitch === 'spin-friendly' ? 'spin_practice' : pitch === 'pace-friendly' ? 'pace_practice' : 'batting_technique';
    if (intel && eligibleBat.length > 0) {
      const matched = eligibleBat.find(
        (pr) =>
          pr.synergyTraits.includes(intel.primaryTrait) ||
          (pr.targetWeakness && intel.weakness.toLowerCase().includes(pr.targetWeakness.toLowerCase()))
      );
      if (matched) prog = matched.id;
    }
    selections.push({ playerId: p.id, category: 'batting', programme: prog });
  }

  for (const { sp, p } of bowlers) {
    const intel = getPlayerIntelligence(p.externalPlayerId) || getPlayerIntelligence(p.id);
    const eligibleBowl = getEligibleProgrammesForPlayer({
      role: p.role,
      bowlingStyle: p.bowlingStyle,
      battingRating: sp.battingRating ?? p.battingRating,
      bowlingRating: sp.bowlingRating ?? p.bowlingRating,
    }).filter((pr) => pr.category === 'bowling');
    if (eligibleBowl.length === 0) continue;
    let prog = p.role === 'Spin Bowler' ? 'spin_control' : 'line_length';
    if (!eligibleBowl.some((e) => e.id === prog)) {
      prog = eligibleBowl[0].id;
    }
    if (intel) {
      const matched = eligibleBowl.find(
        (pr) =>
          pr.synergyTraits.includes(intel.primaryTrait) ||
          (pr.targetWeakness && intel.weakness.toLowerCase().includes(pr.targetWeakness.toLowerCase()))
      );
      if (matched) prog = matched.id;
    }
    selections.push({ playerId: p.id, category: 'bowling', programme: prog });
  }

  const res = await applyTrainingSession({ leagueId, fixtureId, franchiseId, selections });
  return res.session;
}
