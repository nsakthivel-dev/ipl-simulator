import crypto from 'crypto';
import { eq, and, asc } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { squads, squadPlayers, players, trainingSessions, matchConditions } from '../db/schema.js';
import {
  ALL_TRAINING_PROGRAMMES,
  BATTING_PROGRAMMES,
  BOWLING_PROGRAMMES,
  MAX_TRAINING_BATTERS,
  MAX_TRAINING_BOWLERS,
  computeTrainingOutcome,
  getPrimaryTrainingCategory,
  type TrainingCategory,
} from '../../shared/formAndTraining.js';
import { getPlayerIntelligence } from '../../shared/playerIntelligence.js';

export interface TrainingSelectionInput {
  playerId: string;
  category: TrainingCategory;
  programme: string;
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

export async function applyTrainingSession(params: {
  leagueId: string;
  fixtureId: string;
  franchiseId: string;
  selections: TrainingSelectionInput[];
}) {
  const db = await getDb();

  // 1. Validate unique players & 4/4 category limits
  const seenPlayers = new Set<string>();
  let batCount = 0;
  let bowlCount = 0;

  for (const sel of params.selections) {
    if (seenPlayers.has(sel.playerId)) {
      throw new Error('Duplicate player selection is not allowed in a training session.');
    }
    seenPlayers.add(sel.playerId);
    if (sel.category === 'batting') batCount++;
    else if (sel.category === 'bowling') bowlCount++;
    else throw new Error(`Invalid training category: ${sel.category}`);

    const validProg = ALL_TRAINING_PROGRAMMES.some(
      (p) => p.id === sel.programme && p.category === sel.category
    );
    if (!validProg) {
      throw new Error(`Invalid training programme ${sel.programme} for ${sel.category}`);
    }
  }

  if (batCount > MAX_TRAINING_BATTERS) {
    throw new Error(`You can select at most ${MAX_TRAINING_BATTERS} batters for training.`);
  }
  if (bowlCount > MAX_TRAINING_BOWLERS) {
    throw new Error(`You can select at most ${MAX_TRAINING_BOWLERS} bowlers for training.`);
  }

  return db.transaction(async (tx) => {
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
      .select({ sp: squadPlayers, p: players })
      .from(squadPlayers)
      .innerJoin(players, eq(squadPlayers.playerId, players.id))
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
      category: TrainingCategory;
      programme: string;
      formDelta: number;
      workloadAfter: number;
      effectiveness: number;
    }> = [];

    for (const { sp, p } of rows) {
      const sel = selectionMap.get(p.id);
      if (sel) {
        const outcome = computeTrainingOutcome({
          playerId: p.id,
          externalPlayerId: p.externalPlayerId,
          currentForm: sp.form,
          currentWorkload: sp.workload ?? 0,
          category: sel.category,
          programmeId: sel.programme,
        });

        const trend =
          outcome.formDelta >= 2 ? 'rising' : outcome.formDelta <= -2 ? 'declining' : 'stable';

        await tx
          .update(squadPlayers)
          .set({
            previousForm: sp.form,
            form: outcome.newForm,
            formTrend: trend,
            workload: outcome.newWorkload,
            trainingFocus: {
              fixtureId: params.fixtureId,
              category: sel.category,
              programme: outcome.programme.id,
              programmeLabel: outcome.programme.label,
              bonusSkill: outcome.programme.bonusSkill,
              effectiveness: outcome.effectiveness,
            },
          })
          .where(eq(squadPlayers.id, sp.id));

        recordedSelections.push({
          playerId: p.id,
          category: sel.category,
          programme: outcome.programme.id,
          formDelta: outcome.formDelta,
          workloadAfter: outcome.newWorkload,
          effectiveness: outcome.effectiveness,
        });
      } else {
        // Natural workload recovery for unselected players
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

    const sessionId = `trn_${crypto.randomUUID()}`;
    const [inserted] = await tx
      .insert(trainingSessions)
      .values({
        id: sessionId,
        leagueId: params.leagueId,
        fixtureId: params.fixtureId,
        franchiseId: params.franchiseId,
        selections: recordedSelections,
      })
      .returning();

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
    .filter((r) => getPrimaryTrainingCategory(r.p.role, r.p.battingRating, r.p.bowlingRating) === 'batting')
    .filter((r) => (r.sp.workload ?? 0) < 75)
    .sort((a, b) => (a.sp.workload ?? 0) - (b.sp.workload ?? 0) || b.p.overallRating - a.p.overallRating)
    .slice(0, MAX_TRAINING_BATTERS);

  const bowlers = rows
    .filter((r) => getPrimaryTrainingCategory(r.p.role, r.p.battingRating, r.p.bowlingRating) === 'bowling')
    .filter((r) => (r.sp.workload ?? 0) < 75)
    .sort((a, b) => (a.sp.workload ?? 0) - (b.sp.workload ?? 0) || b.p.overallRating - a.p.overallRating)
    .slice(0, MAX_TRAINING_BOWLERS);

  const selections: TrainingSelectionInput[] = [];

  for (const { p } of batters) {
    const intel = getPlayerIntelligence(p.externalPlayerId) || getPlayerIntelligence(p.id);
    let prog = pitch === 'spin-friendly' ? 'spin_practice' : pitch === 'pace-friendly' ? 'pace_practice' : 'batting_technique';
    if (intel) {
      const matched = BATTING_PROGRAMMES.find(
        (pr) =>
          pr.synergyTraits.includes(intel.primaryTrait) ||
          (pr.targetWeakness && intel.weakness.toLowerCase().includes(pr.targetWeakness.toLowerCase()))
      );
      if (matched) prog = matched.id;
    }
    selections.push({ playerId: p.id, category: 'batting', programme: prog });
  }

  for (const { p } of bowlers) {
    const intel = getPlayerIntelligence(p.externalPlayerId) || getPlayerIntelligence(p.id);
    let prog = p.role === 'Spin Bowler' ? 'spin_control' : 'line_length';
    if (intel) {
      const matched = BOWLING_PROGRAMMES.find(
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
