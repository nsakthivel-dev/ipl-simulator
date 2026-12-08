import { describe, expect, it } from 'vitest';
import { getAllPlayerIntelligence, getPlayerIntelligence, getTraitDescription } from '../shared/playerIntelligence.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { FRANCHISES } from '../shared/franchises.js';
import { DEFAULT_COMPETITION_RULES, type PlayerSummary } from '../shared/types.js';
import {
  getPrimaryTraitSpec,
  getSecondaryTraitSpec,
  resolveWeaknessSpec,
} from '../server/engine/traits/traitRegistry.js';
import {
  DELIVERY_REGISTRY,
  executeBowlerDelivery,
  getRepetitionPenalty,
  selectBowlerDelivery,
} from '../server/engine/bowling/deliveryRegistry.js';
import { executeBatterShot, selectBatterShot, SHOT_REGISTRY } from '../server/engine/batting/shotRegistry.js';
import { resolveBatterBowlerMatchup } from '../server/engine/matchup/matchupResolver.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { createInitialMatchState, simulateFullMatch, type MatchEngineContext, type TeamMatchSetup } from '../server/engine/matchEngine.js';
import { SeededRNG } from '../server/engine/rng.js';

function makeSetup(idx: number): TeamMatchSetup {
  const f = FRANCHISES[idx];
  const squad: PlayerSummary[] = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id).map((p) => ({
    ...p,
    franchiseId: f.id,
    fitness: p.attributes.fitness,
    form: p.attributes.form,
    confidence: p.attributes.confidence,
    injuredUntilMatch: 0,
  }));
  const ai = selectAIPlayingXI(
    squad,
    f.aiPersonality,
    generateDeterministicConditions(f.id, `sim-${idx}`),
    1,
    DEFAULT_COMPETITION_RULES
  );
  const map = new Map(squad.map((p) => [p.id, p]));
  return {
    franchiseId: f.id,
    xiPlayers: ai.playerIds.map((id) => map.get(id)!),
    battingOrder: ai.battingOrder,
    captainId: ai.captainId,
    viceCaptainId: ai.viceCaptainId,
    wicketkeeperId: ai.wicketkeeperId,
    tactics: ai.tactics,
    isAI: true,
  };
}

describe('Complete Cricket Intelligence & Simulation Engine', () => {
  it('loads all 498 intelligence records and matches all 184 retained squad players', () => {
    const all = getAllPlayerIntelligence();
    expect(Object.keys(all).length).toBe(498);

    for (const p of SEED_ROSTER) {
      const intel = getPlayerIntelligence(p.id);
      expect(intel).not.toBeNull();
      expect(intel!.ovr).toBeGreaterThanOrEqual(1);
      expect(intel!.ovr).toBeLessThanOrEqual(100);
      expect(intel!.primaryTrait.length).toBeGreaterThan(2);
      expect(intel!.secondaryTrait.length).toBeGreaterThan(2);
      expect(intel!.primaryTrait).not.toBe(intel!.secondaryTrait);
      expect(intel!.weakness.length).toBeGreaterThan(2);
      expect(getTraitDescription(intel!.primaryTrait, 'primary').length).toBeGreaterThan(10);
    }
  });

  it('resolves registered primary traits, secondary traits, weaknesses, and safe unknown fallbacks', () => {
    const all = Object.values(getAllPlayerIntelligence());
    for (const rec of all) {
      expect(getPrimaryTraitSpec(rec.primaryTrait)).not.toBeNull();
      expect(getSecondaryTraitSpec(rec.secondaryTrait)).not.toBeNull();
      if (rec.weakness !== 'No Clearly Established Weakness') {
        expect(resolveWeaknessSpec(rec.weakness)).not.toBeNull();
      } else {
        expect(resolveWeaknessSpec(rec.weakness)).toBeNull();
      }
    }
    expect(getPrimaryTraitSpec('NonExistentTrait')).toBeNull();
    expect(getSecondaryTraitSpec('NonExistentSecondary')).toBeNull();
    expect(resolveWeaknessSpec('No Clearly Established Weakness')).toBeNull();
  });

  it('enforces the exact yorker repetition balance table and specialist tolerance', () => {
    // Normal bowler (tolerance = 0)
    expect(getRepetitionPenalty(1, 0)).toBe(0);
    expect(getRepetitionPenalty(2, 0)).toBe(0);
    expect(getRepetitionPenalty(3, 0)).toBeGreaterThan(0);
    expect(getRepetitionPenalty(4, 0)).toBeGreaterThan(getRepetitionPenalty(3, 0));
    expect(getRepetitionPenalty(5, 0)).toBeGreaterThan(getRepetitionPenalty(4, 0));
    expect(getRepetitionPenalty(6, 0)).toBeGreaterThan(getRepetitionPenalty(5, 0));

    // Secondary yorker trait (tolerance = 1)
    expect(getRepetitionPenalty(3, 1)).toBe(0);
    expect(getRepetitionPenalty(4, 1)).toBeGreaterThan(0);

    // Primary yorker specialist (tolerance = 2)
    expect(getRepetitionPenalty(4, 2)).toBe(0);
    expect(getRepetitionPenalty(5, 2)).toBeGreaterThan(0);
  });

  it('resolves shot selection, delivery execution, and bounded batter-vs-bowler matchups', () => {
    const home = makeSetup(0);
    const away = makeSetup(1);
    const striker = home.xiPlayers[0];
    const bowler = away.xiPlayers.find((p) => p.bowlingStyle !== 'None')!;
    const rng = new SeededRNG('unit-matchup-seed');

    const del = selectBowlerDelivery({
      bowler,
      striker,
      phase: 'powerplay',
      strategy: 'Good length',
      recentDeliveries: [],
      inningsNumber: 1,
      over: 0,
      rng,
    });
    expect(DELIVERY_REGISTRY.some((d) => d.id === del.id)).toBe(true);

    const execDel = executeBowlerDelivery({
      bowler,
      spec: del,
      fatigue: 1.0,
      recentDeliveries: [],
      inningsNumber: 1,
      over: 0,
      rng,
    });
    expect(execDel.executionQuality).toBeGreaterThanOrEqual(0.5);
    expect(execDel.executionQuality).toBeLessThanOrEqual(1.25);

    const shot = selectBatterShot({
      striker,
      delivery: del,
      isFullToss: execDel.isFullToss,
      phase: 'powerplay',
      teamApproach: 'Aggressive',
      batterApproach: 'Boundary Attacker',
      requiredRunRate: null,
      wickets: 0,
      rng,
    });
    expect(SHOT_REGISTRY.some((s) => s.id === shot.id)).toBe(true);

    const execShot = executeBatterShot({
      striker,
      shot,
      deliveryExec: execDel.executionQuality,
      rng,
    });
    expect(execShot.timingQuality).toBeGreaterThanOrEqual(0.4);

    const matchup = resolveBatterBowlerMatchup({
      striker,
      bowler,
      phase: 'powerplay',
      executedDelivery: execDel,
      executedShot: execShot,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    expect(matchup.boundaryMod).toBeGreaterThanOrEqual(0.68);
    expect(matchup.boundaryMod).toBeLessThanOrEqual(1.42);
    expect(matchup.wicketRiskMod).toBeGreaterThanOrEqual(0.65);
    expect(matchup.wicketRiskMod).toBeLessThanOrEqual(1.48);
  });

  it('runs a 10-match balancing simulation batch with realistic T20 metrics and valid scorecards', () => {
    let totalRuns = 0;
    let totalBalls = 0;
    let totalWickets = 0;
    let totalBoundaries = 0;

    for (let i = 0; i < 10; i++) {
      const home = makeSetup(i % 10);
      const away = makeSetup((i + 3) % 10);
      const playersById = new Map<string, PlayerSummary>();
      for (const p of home.xiPlayers) playersById.set(p.id, p);
      for (const p of away.xiPlayers) playersById.set(p.id, p);

      const ctx: MatchEngineContext = {
        playersById,
        homeSetup: home,
        awaySetup: away,
        rules: DEFAULT_COMPETITION_RULES,
      };
      const init = createInitialMatchState({
        matchId: `sim_m_${i}`,
        leagueId: 'sim_lg',
        fixtureId: `sim_fx_${i}`,
        seed: `balance-sim-${i}`,
        conditions: generateDeterministicConditions(home.franchiseId, `cond-${i}`),
        homeSetup: home,
        awaySetup: away,
      });

      const res = simulateFullMatch(init, ctx);
      expect(res.state.status).toBe('completed');
      expect(res.state.winnerFranchiseId).toBeTruthy();

      for (const inn of [res.state.innings1, res.state.innings2!]) {
        totalRuns += inn.runs;
        totalBalls += inn.legalBalls;
        totalWickets += inn.wickets;
        totalBoundaries += inn.battingCard.reduce((s, r) => s + r.fours + r.sixes, 0);
        const sumCardRuns = inn.battingCard.reduce((s, r) => s + r.runs, 0) + inn.extras.total;
        expect(sumCardRuns).toBe(inn.runs);
      }
    }

    const avgRunRate = (totalRuns / Math.max(1, totalBalls)) * 6;
    const avgWicketsPerInn = totalWickets / 20;
    const boundaryPct = (totalBoundaries / Math.max(1, totalBalls)) * 100;

    // Realistic T20 bounds
    expect(avgRunRate).toBeGreaterThan(6.0);
    expect(avgRunRate).toBeLessThan(12.5);
    expect(avgWicketsPerInn).toBeGreaterThan(2.5);
    expect(avgWicketsPerInn).toBeLessThan(9.8);
    expect(boundaryPct).toBeGreaterThan(8.0);
    expect(boundaryPct).toBeLessThan(35.0);
  });
});
