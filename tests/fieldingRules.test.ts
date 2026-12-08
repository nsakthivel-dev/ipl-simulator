import { describe, expect, it } from 'vitest';
import {
  countOutsideCircle,
  FIELD_PRESETS,
  getMatchPhase,
  selectIntelligentAIField,
  validateFieldPlacement,
} from '../server/engine/fielding.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { createInitialMatchState, simulateNextBall, type MatchEngineContext, type TeamMatchSetup } from '../server/engine/matchEngine.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { FRANCHISES } from '../shared/franchises.js';
import { DEFAULT_COMPETITION_RULES, type FielderPosition, type PlayerSummary } from '../shared/types.js';

function makeTeamSetup(franchiseIdx: number, isAI = true): TeamMatchSetup {
  const f = FRANCHISES[franchiseIdx];
  const squad: PlayerSummary[] = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id).map((p) => ({
    ...p,
    franchiseId: f.id,
    fitness: p.attributes.fitness,
    form: p.attributes.form,
    confidence: p.attributes.confidence,
    injuredUntilMatch: 0,
  }));
  const aiPick = selectAIPlayingXI(
    squad,
    f.aiPersonality,
    generateDeterministicConditions(f.id, 'field-test'),
    1,
    DEFAULT_COMPETITION_RULES
  );
  const map = new Map(squad.map((p) => [p.id, p]));
  return {
    franchiseId: f.id,
    xiPlayers: aiPick.playerIds.map((id) => map.get(id)!),
    battingOrder: aiPick.battingOrder,
    captainId: aiPick.captainId,
    viceCaptainId: aiPick.viceCaptainId,
    wicketkeeperId: aiPick.wicketkeeperId,
    tactics: aiPick.tactics,
    isAI,
  };
}

function makeFieldWithOutsideCount(n: number): FielderPosition[] {
  const base = FIELD_PRESETS.Powerplay.map((p) => ({ ...p }));
  let placed = 0;
  return base.map((p) => {
    if (p.isWicketkeeper || p.isBowler) return p;
    if (placed < n) {
      placed++;
      return { ...p, distance: 0.9 };
    }
    return { ...p, distance: 0.45 };
  });
}

describe('IPL Powerplay & T20 Fielding Rules Enforcement', () => {
  it('detects zero-based match phases accurately (0-5 PP, 6-14 Middle, 15-19 Death)', () => {
    for (let o = 0; o <= 5; o++) expect(getMatchPhase(o)).toBe('powerplay');
    for (let o = 6; o <= 14; o++) expect(getMatchPhase(o)).toBe('middle');
    for (let o = 15; o <= 19; o++) expect(getMatchPhase(o)).toBe('death');
  });

  it('accepts 2 outside fielders in Powerplay and auto-corrects 3, 4, or 5 outside fielders', () => {
    const valid2 = validateFieldPlacement(makeFieldWithOutsideCount(2), 0, { autoCorrect: true });
    expect(valid2.valid).toBe(true);
    expect(valid2.corrected).toBe(false);
    expect(valid2.outsideCount).toBe(2);

    for (const illegalCount of [3, 4, 5]) {
      const corrected = validateFieldPlacement(makeFieldWithOutsideCount(illegalCount), 2, { autoCorrect: true });
      expect(corrected.valid).toBe(true);
      expect(corrected.corrected).toBe(true);
      expect(corrected.outsideCount).toBeLessThanOrEqual(2);
      expect(countOutsideCircle(corrected.positions)).toBeLessThanOrEqual(2);
    }
  });

  it('rejects human 5-outside Powerplay placement when autoCorrect is false', () => {
    const res = validateFieldPlacement(FIELD_PRESETS.Balanced, 0, { autoCorrect: false });
    expect(res.valid).toBe(false);
    expect(res.outsideCount).toBe(5);
    expect(res.maxAllowed).toBe(2);
    expect(res.reason).toContain('Powerplay restriction');
  });

  it('accepts 5 outside fielders in Middle and Death overs, and rejects/corrects 6', () => {
    const mid5 = validateFieldPlacement(makeFieldWithOutsideCount(5), 6, { autoCorrect: false });
    expect(mid5.valid).toBe(true);
    expect(mid5.outsideCount).toBe(5);

    const death5 = validateFieldPlacement(makeFieldWithOutsideCount(5), 18, { autoCorrect: false });
    expect(death5.valid).toBe(true);

    const mid6Reject = validateFieldPlacement(makeFieldWithOutsideCount(6), 8, { autoCorrect: false });
    expect(mid6Reject.valid).toBe(false);
    expect(mid6Reject.maxAllowed).toBe(5);

    const death6Correct = validateFieldPlacement(makeFieldWithOutsideCount(6), 17, { autoCorrect: true });
    expect(death6Correct.valid).toBe(true);
    expect(death6Correct.corrected).toBe(true);
    expect(death6Correct.outsideCount).toBe(5);
  });

  it('never counts bowler, wicketkeeper, or duplicate fielder IDs toward outside limit', () => {
    const withDupAndHighDist: FielderPosition[] = [
      { id: 'wk', label: 'WK', angleDeg: 180, distance: 0.9, isWicketkeeper: true },
      { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.9, isBowler: true },
      { id: 'f1', label: 'Third Man', angleDeg: 135, distance: 0.88 },
      { id: 'f1', label: 'Third Man Dup', angleDeg: 135, distance: 0.88 },
      { id: 'f2', label: 'Fine Leg', angleDeg: 215, distance: 0.88 },
      { id: 'f3', label: 'Point', angleDeg: 95, distance: 0.45 },
    ];
    expect(countOutsideCircle(withDupAndHighDist)).toBe(2);
  });

  it('AI defensive team (LKO) never violates Powerplay 2-fielder cap at over 0.1 or across full 20-over innings', () => {
    // FRANCHISES[9] is LKO (defensive personality), FRANCHISES[0] is CHE
    const homeSetup = makeTeamSetup(0, true);
    const awaySetup = makeTeamSetup(9, true);
    const playersById = new Map<string, PlayerSummary>();
    for (const p of homeSetup.xiPlayers) playersById.set(p.id, p);
    for (const p of awaySetup.xiPlayers) playersById.set(p.id, p);

    const ctx: MatchEngineContext = {
      playersById,
      homeSetup,
      awaySetup,
      rules: DEFAULT_COMPETITION_RULES,
    };

    let powerplayBalls = 0;
    let illegalPowerplayDeliveries = 0;
    let middleOversSeen = 0;
    let deathOversSeen = 0;

    for (const s of ['pp-seed-1', 'pp-seed-2', 'pp-seed-3']) {
      let mState = createInitialMatchState({
        matchId: `mt_${s}`,
        leagueId: 'lg_pp_test',
        fixtureId: `fx_${s}`,
        seed: s,
        conditions: generateDeterministicConditions('franchise-che', s),
        homeSetup,
        awaySetup,
      });

      // Simulate someone injecting an illegal 5-fielder formation into both teams before ball 1
      mState.homeTactics.fieldPositions = FIELD_PRESETS.Balanced.map((p) => ({ ...p }));
      mState.awayTactics.fieldPositions = FIELD_PRESETS.Balanced.map((p) => ({ ...p }));

      let guard = 0;
      while (mState.status !== 'completed' && guard < 320) {
        guard++;
        const res = simulateNextBall(mState, ctx);
        mState = res.state;
        const d = res.delivery;
        const inn = d.inningsNumber === 1 ? mState.innings1 : mState.innings2!;
        const bowlTactics =
          inn.bowlingFranchiseId === mState.homeFranchiseId
            ? mState.homeTactics
            : mState.awayTactics;
        const outside = countOutsideCircle(bowlTactics.fieldPositions);

        if (d.over < 6) {
          powerplayBalls++;
          if (outside > 2) illegalPowerplayDeliveries++;
          expect(outside).toBeLessThanOrEqual(2);
        } else if (d.over < 15) {
          middleOversSeen++;
          expect(outside).toBeLessThanOrEqual(5);
        } else {
          deathOversSeen++;
          expect(outside).toBeLessThanOrEqual(5);
        }
      }
    }

    expect(powerplayBalls).toBeGreaterThanOrEqual(108);
    expect(illegalPowerplayDeliveries).toBe(0);
    expect(middleOversSeen).toBeGreaterThan(0);
    expect(deathOversSeen).toBeGreaterThan(0);
  });

  it('selectIntelligentAIField always obeys phase limits across all personalities and styles', () => {
    const personalities = ['aggressive', 'defensive', 'balanced', 'spin-focused', 'pace-focused', 'youth-focused'] as const;
    const styles = ['Right-arm Fast', 'Left-arm Orthodox', 'Right-arm Legbreak'] as const;
    for (const personality of personalities) {
      for (const bowlingStyle of styles) {
        for (const over of [0, 3, 5, 6, 10, 14, 15, 19]) {
          const res = selectIntelligentAIField({
            over,
            personality,
            bowlingStyle,
            wickets: 2,
            runs: 85,
            target: 180,
          });
          const outside = countOutsideCircle(res.positions);
          expect(outside).toBeLessThanOrEqual(over < 6 ? 2 : 5);
        }
      }
    }
  });
});
