import { describe, it, expect } from 'vitest';
import { FRANCHISES } from '../shared/franchises.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { validatePlayingXI, validateSquadComposition } from '../server/engine/lineupValidator.js';
import { FIELD_PRESETS, validateFieldRestrictions } from '../server/engine/fielding.js';
import { validateDeliveryStrategyForBowler } from '../server/engine/tactics.js';
import { generateIPLSchedule, calculateNRR } from '../server/engine/seasonEngine.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import {
  createInitialMatchState,
  simulateFullMatch,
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

describe('Cricket Rules, Lineup Validation & Simulation Engine', () => {
  it('validates 25-player squad composition and overseas cap', () => {
    const squad = toSummary(FRANCHISES[0].id);
    const res = validateSquadComposition(squad);
    expect(res.valid).toBe(true);
    expect(squad.length).toBeGreaterThanOrEqual(15);
    expect(squad.length).toBeLessThanOrEqual(25);
    expect(squad.filter((p) => p.isOverseas).length).toBeLessThanOrEqual(8);
  });

  it('accepts a valid Playing XI and rejects invalid lineups', () => {
    const squad = toSummary(FRANCHISES[0].id);
    const squadMap = new Map(squad.map((p) => [p.id, p]));
    const cond = generateDeterministicConditions(FRANCHISES[0].id, 'test-seed');
    const aiPick = selectAIPlayingXI(squad, 'balanced', cond, 1);

    const validRes = validatePlayingXI(
      {
        playerIds: aiPick.playerIds,
        battingOrder: aiPick.battingOrder,
        captainId: aiPick.captainId,
        viceCaptainId: aiPick.viceCaptainId,
        wicketkeeperId: aiPick.wicketkeeperId,
        currentMatchNumber: 1,
      },
      squadMap
    );
    expect(validRes.valid).toBe(true);

    // Reject >4 overseas
    const allOverseas = squad.filter((p) => p.isOverseas).slice(0, 5);
    const domestic = squad.filter((p) => !p.isOverseas).slice(0, 6);
    const badIds = [...allOverseas, ...domestic].map((p) => p.id);
    const invalidRes = validatePlayingXI(
      {
        playerIds: badIds,
        battingOrder: badIds,
        captainId: badIds[0],
        viceCaptainId: badIds[1],
        wicketkeeperId: badIds[0],
      },
      squadMap
    );
    expect(invalidRes.valid).toBe(false);
    expect(invalidRes.errors.some((e) => e.includes('overseas'))).toBe(true);

    // Reject duplicate captain/vice-captain & missing WK
    const noWkIds = squad.filter((p) => p.role !== 'Wicketkeeper Batter').slice(0, 11).map((p) => p.id);
    const noWkRes = validatePlayingXI(
      {
        playerIds: noWkIds,
        battingOrder: noWkIds,
        captainId: noWkIds[0],
        viceCaptainId: noWkIds[0],
        wicketkeeperId: noWkIds[1],
      },
      squadMap
    );
    expect(noWkRes.valid).toBe(false);
  });

  it('enforces T20 fielding restrictions and valid delivery strategies', () => {
    const ppCheck = validateFieldRestrictions(FIELD_PRESETS.Powerplay, 2, 6);
    expect(ppCheck.valid).toBe(true);
    const invalidPP = validateFieldRestrictions(FIELD_PRESETS['Death Boundary'], 2, 6);
    expect(invalidPP.valid).toBe(false);

    expect(validateDeliveryStrategyForBowler('Bouncer', 'Right-arm Offbreak')).toBe('Good length');
    expect(validateDeliveryStrategyForBowler('Spin variation', 'Right-arm Fast')).toBe('Good length');
    expect(validateDeliveryStrategyForBowler('Yorker', 'Right-arm Fast')).toBe('Yorker');
  });

  it('generates a valid 70-match IPL schedule with 14 matches per team', () => {
    const schedule = generateIPLSchedule('season-test-1');
    expect(schedule.length).toBe(70);
    const counts = new Map<string, number>();
    for (const fx of schedule) {
      expect(fx.homeFranchiseId).not.toBe(fx.awayFranchiseId);
      counts.set(fx.homeFranchiseId, (counts.get(fx.homeFranchiseId) ?? 0) + 1);
      counts.set(fx.awayFranchiseId, (counts.get(fx.awayFranchiseId) ?? 0) + 1);
    }
    for (const f of FRANCHISES) {
      expect(counts.get(f.id)).toBe(14);
    }
  });

  it('calculates Net Run Rate accurately', () => {
    const nrr = calculateNRR(180, 120, 160, 120);
    expect(nrr).toBe(1.0);
  });

  it('simulates a deterministic T20 match identically for the same seed', () => {
    const home = toSummary(FRANCHISES[0].id);
    const away = toSummary(FRANCHISES[1].id);
    const cond = generateDeterministicConditions(FRANCHISES[0].id, 'deterministic-match');

    const homePick = selectAIPlayingXI(home, 'aggressive', cond, 1);
    const awayPick = selectAIPlayingXI(away, 'defensive', cond, 1);

    const playersById = new Map<string, PlayerSummary>();
    home.forEach((p) => playersById.set(p.id, p));
    away.forEach((p) => playersById.set(p.id, p));

    const ctx: MatchEngineContext = {
      playersById,
      rules: DEFAULT_COMPETITION_RULES,
      homeSetup: {
        franchiseId: FRANCHISES[0].id,
        xiPlayers: homePick.playerIds.map((id) => playersById.get(id)!),
        ...homePick,
      },
      awaySetup: {
        franchiseId: FRANCHISES[1].id,
        xiPlayers: awayPick.playerIds.map((id) => playersById.get(id)!),
        ...awayPick,
      },
    };

    const s1 = createInitialMatchState({
      matchId: 'm1',
      leagueId: 'l1',
      fixtureId: 'f1',
      seed: 'fixed-seed-2026',
      conditions: cond,
      homeSetup: ctx.homeSetup,
      awaySetup: ctx.awaySetup,
    });
    const s2 = createInitialMatchState({
      matchId: 'm1',
      leagueId: 'l1',
      fixtureId: 'f1',
      seed: 'fixed-seed-2026',
      conditions: cond,
      homeSetup: ctx.homeSetup,
      awaySetup: ctx.awaySetup,
    });

    const ball1 = simulateNextBall(s1, ctx);
    const ball2 = simulateNextBall(s2, ctx);
    expect(ball1.delivery.commentary).toBe(ball2.delivery.commentary);

    const full1 = simulateFullMatch(s1, ctx);
    const full2 = simulateFullMatch(s2, ctx);
    expect(full1.state.status).toBe('completed');
    expect(full1.state.innings1.runs).toBe(full2.state.innings1.runs);
    expect(full1.state.innings2?.runs).toBe(full2.state.innings2?.runs);
    expect(full1.state.winnerFranchiseId).toBe(full2.state.winnerFranchiseId);
    expect(full1.state.marginText).toBeTruthy();
  });
});
