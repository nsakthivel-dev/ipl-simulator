import { describe, it, expect } from 'vitest';
import { FRANCHISES } from '../shared/franchises.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import {
  createInitialMatchState,
  simulateNextBall,
  type MatchEngineContext,
} from '../server/engine/matchEngine.js';
import { DEFAULT_COMPETITION_RULES, type PlayerSummary } from '../shared/types.js';

function toSummary(fId: string): PlayerSummary[] {
  return SEED_ROSTER.filter((p) => p.defaultFranchiseId === fId).map((p) => ({
    ...p,
    franchiseId: fId,
    fitness: p.attributes.fitness,
    form: p.attributes.form,
    confidence: p.attributes.confidence,
    injuredUntilMatch: 0,
  }));
}

function buildContextAndState() {
  const homeFranchise = FRANCHISES[0].id;
  const awayFranchise = FRANCHISES[1].id;
  const homeSquad = toSummary(homeFranchise);
  const awaySquad = toSummary(awayFranchise);
  const conditions = generateDeterministicConditions(homeFranchise, 'recovery-seed');

  const homePick = selectAIPlayingXI(homeSquad, 'balanced', conditions, 1);
  const awayPick = selectAIPlayingXI(awaySquad, 'balanced', conditions, 1);

  const homeMap = new Map(homeSquad.map((p) => [p.id, p]));
  const awayMap = new Map(awaySquad.map((p) => [p.id, p]));

  const homeXi = homePick.playerIds.map((id) => homeMap.get(id)!).filter(Boolean);
  const awayXi = awayPick.playerIds.map((id) => awayMap.get(id)!).filter(Boolean);

  const playersById = new Map<string, PlayerSummary>();
  for (const p of [...homeXi, ...awayXi]) playersById.set(p.id, p);

  const ctx: MatchEngineContext = {
    playersById,
    homeSetup: {
      franchiseId: homeFranchise,
      xiPlayers: homeXi,
      battingOrder: homePick.battingOrder,
      captainId: homePick.captainId,
      viceCaptainId: homePick.viceCaptainId,
      wicketkeeperId: homePick.wicketkeeperId,
      tactics: homePick.tactics,
      isAI: false,
    },
    awaySetup: {
      franchiseId: awayFranchise,
      xiPlayers: awayXi,
      battingOrder: awayPick.battingOrder,
      captainId: awayPick.captainId,
      viceCaptainId: awayPick.viceCaptainId,
      wicketkeeperId: awayPick.wicketkeeperId,
      tactics: awayPick.tactics,
      isAI: true,
    },
    rules: DEFAULT_COMPETITION_RULES,
  };

  const state = createInitialMatchState({
    matchId: 'mt_test_recovery',
    leagueId: 'lg_test_recovery',
    fixtureId: 'fx_test_recovery',
    seed: 'recovery-seed',
    conditions,
    homeSetup: ctx.homeSetup,
    awaySetup: ctx.awaySetup,
    tossOverride: { winnerFranchiseId: homeFranchise, decision: 'bat' },
  });
  state.status = 'in_progress';

  return { ctx, state };
}

describe('Match Engine Undefined-ID Regression Guards', () => {
  it('recovers striker from battingCard instead of crashing on undefined.id when strikerId is missing from playersById', () => {
    const { ctx, state } = buildContextAndState();
    const inn = state.innings1!;
    inn.strikerId = 'nonexistent-player-id';

    const res = simulateNextBall(state, ctx);
    expect(res.delivery).toBeDefined();
    expect(res.state.innings1!.strikerId).not.toBe('nonexistent-player-id');
  });

  it('throws a descriptive error instead of TypeError: Cannot read properties of undefined (reading "id") when bowler cannot be resolved', () => {
    const { ctx, state } = buildContextAndState();
    const inn = state.innings1!;
    // Remove all bowlers from playersById so none can be resolved
    for (const bw of inn.bowlingCard) {
      ctx.playersById.delete(bw.playerId);
    }

    expect(() => simulateNextBall(state, ctx)).toThrowError(/could not be resolved in match context/);
  });
});
