import { describe, expect, it } from 'vitest';
import { RETAINED_SQUADS_DATASET } from '../server/data/rosterData.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import {
  buildBattingOrder,
  selectNextBatterForSituation,
  selectOpeningPair,
} from '../server/engine/battingOrderEngine.js';
import { buildBowlingPlan, chooseNextBowlerForPhase } from '../server/engine/bowlingPlanEngine.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { validatePlayingXI } from '../server/engine/lineupValidator.js';
import { createInitialMatchState, simulateNextBall } from '../server/engine/matchEngine.js';
import { classifyPlayerRole } from '../server/engine/playerRoleClassifier.js';
import { buildDefaultTactics } from '../server/engine/tactics.js';
import {
  DEFAULT_COMPETITION_RULES,
  type BattingHand,
  type BowlingStyle,
  type PlayerAttributes,
  type PlayerRole,
  type PlayerSummary,
} from '../shared/types.js';

function makePlayer(
  overrides: Partial<Omit<PlayerSummary, 'attributes'>> & {
    id: string;
    name: string;
    attributes?: Partial<PlayerAttributes>;
  }
): PlayerSummary {
  const defaultAttrs: PlayerAttributes = {
    battingTechnique: 68,
    power: 68,
    timing: 68,
    againstPace: 68,
    againstSpin: 68,
    runningBetweenWickets: 68,
    boundaryAbility: 68,
    finishingAbility: 65,
    composure: 70,
    pace: 40,
    swing: 40,
    seam: 40,
    spin: 40,
    control: 65,
    accuracy: 65,
    variations: 60,
    yorkerSkill: 55,
    slowerBallSkill: 55,
    deathOverSkill: 55,
    catching: 70,
    groundFielding: 70,
    throwing: 70,
    reflexes: 70,
    fitness: 90,
    stamina: 85,
    confidence: 75,
    form: 75,
    pressureHandling: 72,
  };

  return {
    nationality: 'India',
    isOverseas: false,
    age: 26,
    role: 'Batter',
    battingHand: 'Right',
    bowlingStyle: 'None',
    battingRating: 75,
    bowlingRating: 30,
    fieldingRating: 72,
    overallRating: 75,
    portraitUrl: '',
    franchiseId: 'test',
    fitness: 90,
    form: 75,
    confidence: 75,
    ...overrides,
    attributes: {
      ...defaultAttrs,
      ...(overrides.attributes || {}),
    },
  };
}

function makeSyntheticSquad(): PlayerSummary[] {
  return [
    // Low-OVR specialist openers (should still open!)
    makePlayer({
      id: 'op1',
      name: 'Low OVR Opener A',
      role: 'Opening Batter',
      battingHand: 'Right',
      battingRating: 72,
      overallRating: 68,
      attributes: { battingTechnique: 76, timing: 76, boundaryAbility: 75, againstPace: 76 },
    }),
    makePlayer({
      id: 'op2',
      name: 'Low OVR Opener B',
      role: 'Opening Batter',
      battingHand: 'Left',
      battingRating: 71,
      overallRating: 67,
      attributes: { battingTechnique: 74, timing: 75, boundaryAbility: 78, againstPace: 74 },
    }),
    // High-OVR top-order No.3
    makePlayer({
      id: 'top3',
      name: 'Elite No3 Batter',
      role: 'Top-order Batter',
      battingRating: 92,
      overallRating: 91,
      attributes: { battingTechnique: 92, timing: 90, composure: 92 },
    }),
    // High-OVR middle-order batter (must NOT jump openers!)
    makePlayer({
      id: 'mid4',
      name: 'High OVR Middle Batter',
      role: 'Middle-order Batter',
      battingRating: 94,
      overallRating: 95,
      attributes: { againstSpin: 94, composure: 92, timing: 92, runningBetweenWickets: 90 },
    }),
    // Wicketkeeper who bats in middle order
    makePlayer({
      id: 'wk5',
      name: 'Middle WK',
      role: 'Wicketkeeper Batter',
      battingRating: 78,
      overallRating: 79,
      attributes: { againstSpin: 80, composure: 78, finishingAbility: 76 },
    }),
    // Batting All-Rounder
    makePlayer({
      id: 'bat_ar',
      name: 'Batting All-Rounder',
      role: 'Batting All-rounder',
      bowlingStyle: 'Right-arm Medium',
      battingRating: 82,
      bowlingRating: 68,
      overallRating: 80,
      attributes: { power: 84, boundaryAbility: 82, seam: 68, control: 68 },
    }),
    // Finisher
    makePlayer({
      id: 'fin6',
      name: 'Specialist Finisher',
      role: 'Finisher',
      battingHand: 'Left',
      battingRating: 80,
      overallRating: 78,
      attributes: { finishingAbility: 93, power: 92, boundaryAbility: 90 },
    }),
    // Bowling All-Rounder (high OVR, must NOT bat top-order)
    makePlayer({
      id: 'bowl_ar',
      name: 'Bowling All-Rounder',
      role: 'Bowling All-rounder',
      bowlingStyle: 'Left-arm Orthodox',
      battingRating: 66,
      bowlingRating: 85,
      overallRating: 84,
      attributes: { spin: 86, control: 84, accuracy: 84, power: 72 },
    }),
    // High-OVR specialist bowlers (must NOT bat top-order!)
    makePlayer({
      id: 'bowl_pace1',
      name: 'High OVR Fast Bowler',
      role: 'Fast Bowler',
      bowlingStyle: 'Right-arm Fast',
      battingRating: 42,
      bowlingRating: 95,
      overallRating: 94,
      attributes: { pace: 94, swing: 88, seam: 90, deathOverSkill: 94, yorkerSkill: 95 },
    }),
    makePlayer({
      id: 'bowl_pace2',
      name: 'Swing Pacer',
      role: 'Fast Bowler',
      bowlingStyle: 'Left-arm Fast',
      battingRating: 38,
      bowlingRating: 86,
      overallRating: 85,
      attributes: { pace: 86, swing: 92, seam: 86, power: 35 },
    }),
    makePlayer({
      id: 'bowl_spin1',
      name: 'Leg Spinner',
      role: 'Spin Bowler',
      bowlingStyle: 'Right-arm Legbreak',
      battingRating: 40,
      bowlingRating: 88,
      overallRating: 87,
      attributes: { spin: 90, variations: 90, control: 84 },
    }),
    // Extra bench players
    makePlayer({
      id: 'bench_os1',
      name: 'Overseas Bench Batter',
      isOverseas: true,
      role: 'Middle-order Batter',
      battingRating: 74,
      overallRating: 74,
    }),
    makePlayer({
      id: 'bench_injured',
      name: 'Injured Star',
      role: 'Opening Batter',
      battingRating: 96,
      overallRating: 96,
      injuredUntilMatch: 5,
    }),
  ];
}

describe('Role-Based AI XI Selection, Batting Order & Bowling Engine', () => {
  const conditions = generateDeterministicConditions('test', 'seed-1');

  it('1-4 & 10: prefers two specialist openers over high-OVR middle-order batters and never promotes specialist bowlers by OVR', () => {
    const squad = makeSyntheticSquad();
    const xi11 = squad.slice(0, 11);
    const order = buildBattingOrder(xi11, conditions);

    // Openers should be op1 and op2 (despite lowest batter OVR 67-68!)
    expect(new Set(order.slice(0, 2))).toEqual(new Set(['op1', 'op2']));
    // High-OVR middle-order batter (OVR 95) does NOT open
    expect(order.slice(0, 2)).not.toContain('mid4');
    // No. 3 should be the Top-order batter
    expect(order[2]).toBe('top3');
    // High-OVR specialist bowler (OVR 94) must be in tail (9-11), NEVER top order
    expect(order.indexOf('bowl_pace1')).toBeGreaterThanOrEqual(8);
    expect(order.indexOf('bowl_spin1')).toBeGreaterThanOrEqual(8);
    // Verify order is NOT sorted by OVR descending
    const ovrs = order.map((id) => xi11.find((p) => p.id === id)!.overallRating);
    const isSortedByOvr = ovrs.every((v, idx) => idx === 0 || ovrs[idx - 1] >= v);
    expect(isSortedByOvr).toBe(false);
  });

  it('5-8: places finishers at 5-7, batting AR above bowling AR, and positions WK by batting role', () => {
    const squad = makeSyntheticSquad();
    const xi11 = squad.slice(0, 11);
    const order = buildBattingOrder(xi11, conditions);

    const finIdx = order.indexOf('fin6');
    const batArIdx = order.indexOf('bat_ar');
    const bowlArIdx = order.indexOf('bowl_ar');
    const wkIdx = order.indexOf('wk5');

    expect(finIdx).toBeGreaterThanOrEqual(4);
    expect(finIdx).toBeLessThanOrEqual(6);
    expect(batArIdx).toBeLessThan(bowlArIdx);
    expect(bowlArIdx).toBeGreaterThanOrEqual(6);
    expect(bowlArIdx).toBeLessThanOrEqual(8);
    // WK who is a middle-order keeper should not be forced to No. 1
    expect(wkIdx).toBeGreaterThanOrEqual(2);
  });

  it('9: respects squad restrictions (11 players, <=4 overseas, >=1 WK, >=5 bowlers, excludes injured)', () => {
    const squad = makeSyntheticSquad();
    const aiPick = selectAIPlayingXI(squad, 'balanced', conditions, 2, DEFAULT_COMPETITION_RULES);
    const squadMap = new Map(squad.map((p) => [p.id, p]));
    const validation = validatePlayingXI(
      {
        playerIds: aiPick.playerIds,
        battingOrder: aiPick.battingOrder,
        captainId: aiPick.captainId,
        viceCaptainId: aiPick.viceCaptainId,
        wicketkeeperId: aiPick.wicketkeeperId,
        currentMatchNumber: 2,
      },
      squadMap,
      DEFAULT_COMPETITION_RULES
    );

    expect(validation.valid).toBe(true);
    expect(aiPick.playerIds).toHaveLength(11);
    expect(aiPick.playerIds).not.toContain('bench_injured');
    expect(aiPick.wicketkeeperId).toBe('wk5');
  });

  it('11: bowling selection uses bowling skills and phase suitability, enforces 4-over cap, and excludes non-bowlers', () => {
    const squad = makeSyntheticSquad();
    const xi11 = squad.slice(0, 11);
    const plan = buildBowlingPlan(xi11, conditions);

    // Opening bowlers should be pacers/swing bowlers, never batters
    expect(['bowl_pace1', 'bowl_pace2']).toContain(plan.openingBowlers[0]);
    expect(['bowl_pace1', 'bowl_pace2']).toContain(plan.openingBowlers[1]);
    // Death bowlers should include high-death-skill pacer
    expect(plan.deathBowlers).toContain('bowl_pace1');
    // Middle bowlers should include leg spinner & orthodox spinner
    expect(plan.middleBowlers).toContain('bowl_spin1');

    // Check chooseNextBowlerForPhase respects maxOversPerBowler=4 and excludes non-bowlers
    const tactics = buildDefaultTactics(xi11, buildBattingOrder(xi11), conditions);
    const bowlingCard = xi11
      .filter((p) => p.bowlingStyle !== 'None')
      .map((p) => ({
        playerId: p.id,
        name: p.name,
        bowlingStyle: p.bowlingStyle as BowlingStyle,
        overs: p.id === 'bowl_pace1' ? '4.0' : '0.0',
        ballsBowled: p.id === 'bowl_pace1' ? 24 : 0,
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        economy: 0,
        dots: 0,
        wides: 0,
        noBalls: 0,
      }));

    const nextDeath = chooseNextBowlerForPhase({
      bowlingCard,
      xiPlayers: xi11,
      tactics,
      over: 18,
      phase: 'death',
      lastBowlerId: 'bowl_pace2',
      rules: DEFAULT_COMPETITION_RULES,
    });
    expect(nextDeath).not.toBe('bowl_pace1'); // maxed out at 4 overs
    expect(nextDeath).not.toBe('bowl_pace2'); // bowled previous over
  });

  it('12: dynamic batting promotion promotes finisher at death and stabilizer on collapse without mutating battingCard', () => {
    const squad = makeSyntheticSquad();
    const xi11 = squad.slice(0, 11);
    const playersById = new Map(xi11.map((p) => [p.id, p]));
    const battingCard = ['op1', 'op2', 'top3', 'mid4', 'wk5', 'fin6', 'bat_ar', 'bowl_ar', 'bowl_pace1', 'bowl_pace2', 'bowl_spin1'].map(
      (id, idx) => {
        const p = playersById.get(id)!;
        return {
          playerId: id,
          name: p.name,
          role: p.role as PlayerRole,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: idx === 0 || idx === 2 || idx === 3, // op1, top3, mid4 out
          dismissalText: idx === 0 || idx === 2 || idx === 3 ? 'b Bowler' : 'yet to bat',
          battingOrder: idx + 1,
        };
      }
    );

    // At over 16, wk5 is scheduled next, fin6 is 1 slot below -> fin6 should be promoted
    const promotedDeath = selectNextBatterForSituation({
      battingCard,
      strikerId: 'mid4',
      nonStrikerId: 'op2',
      playersById,
      over: 16,
      wickets: 3,
      runs: 140,
      target: null,
      oversPerInnings: 20,
    });
    expect(promotedDeath?.playerId).toBe('fin6');
    // Original battingCard order must remain intact
    expect(battingCard[4].playerId).toBe('wk5');
    expect(battingCard[5].playerId).toBe('fin6');

    // Early collapse (over 2, 2 wickets down): if fin6 is next, stabilizer mid4 below should be promoted
    const collapseCard = ['op1', 'op2', 'fin6', 'mid4', 'top3', 'wk5', 'bat_ar', 'bowl_ar', 'bowl_pace1', 'bowl_pace2', 'bowl_spin1'].map(
      (id, idx) => {
        const p = playersById.get(id)!;
        return {
          playerId: id,
          name: p.name,
          role: p.role as PlayerRole,
          runs: 0,
          balls: 0,
          fours: 0,
          sixes: 0,
          strikeRate: 0,
          isOut: idx === 0 || idx === 1,
          dismissalText: idx === 0 || idx === 1 ? 'b Bowler' : 'yet to bat',
          battingOrder: idx + 1,
        };
      }
    );
    const promotedStabilizer = selectNextBatterForSituation({
      battingCard: collapseCard,
      strikerId: 'op1',
      nonStrikerId: 'op2',
      playersById,
      over: 2,
      wickets: 2,
      runs: 12,
      target: null,
      oversPerInnings: 20,
    });
    expect(promotedStabilizer?.playerId).toBe('mid4');
  });

  it('13 & 14: preserves manual batting order across match initialization, simulation, and snapshot restoration', () => {
    const squad = makeSyntheticSquad();
    const xi11 = squad.slice(0, 11);
    const manualOrder = ['wk5', 'op2', 'mid4', 'top3', 'op1', 'fin6', 'bat_ar', 'bowl_ar', 'bowl_pace1', 'bowl_pace2', 'bowl_spin1'];
    const tactics = buildDefaultTactics(xi11, manualOrder, conditions);

    const awaySetup = {
      franchiseId: 'away',
      xiPlayers: xi11,
      battingOrder: buildBattingOrder(xi11, conditions),
      captainId: 'top3',
      viceCaptainId: 'mid4',
      wicketkeeperId: 'wk5',
      tactics,
      isAI: true,
    };

    const homeSetup = {
      franchiseId: 'home',
      xiPlayers: xi11,
      battingOrder: manualOrder,
      captainId: 'top3',
      viceCaptainId: 'mid4',
      wicketkeeperId: 'wk5',
      tactics,
      isAI: false,
    };

    const state = createInitialMatchState({
      matchId: 'm1',
      leagueId: 'l1',
      fixtureId: 'f1',
      seed: 'manual-order-test',
      conditions,
      homeSetup,
      awaySetup,
      tossOverride: { winnerFranchiseId: 'home', decision: 'bat' },
    });

    expect(state.innings1.battingCard.map((r) => r.playerId)).toEqual(manualOrder);
    expect(state.innings1.strikerId).toBe('wk5');
    expect(state.innings1.nonStrikerId).toBe('op2');

    // Simulate a few balls, serialize and restore snapshot
    const playersById = new Map(xi11.map((p) => [p.id, p]));
    let cur = state;
    cur = { ...cur, pendingDecision: 'NONE' };
    for (let i = 0; i < 6; i++) {
      cur = simulateNextBall(cur, { playersById, homeSetup, awaySetup, rules: DEFAULT_COMPETITION_RULES }).state;
    }
    const restored = JSON.parse(JSON.stringify(cur));
    expect(restored.innings1.battingCard.map((r: { playerId: string }) => r.playerId)).toEqual(manualOrder);
  });

  it('15: all ten IPL franchises generate valid Playing XIs, role-based batting orders, and balanced bowling plans', () => {
    expect(RETAINED_SQUADS_DATASET.franchises).toHaveLength(10);

    for (const f of RETAINED_SQUADS_DATASET.franchises) {
      const squad: PlayerSummary[] = f.players.map((p) => ({
        ...p,
        franchiseId: f.franchiseId,
        fitness: 90,
        form: 75,
        confidence: 75,
      }));
      const cond = generateDeterministicConditions(f.franchiseId, `franchise-check:${f.franchiseCode}`);
      const res = selectAIPlayingXI(squad, 'balanced', cond, 1, DEFAULT_COMPETITION_RULES);

      const squadMap = new Map(squad.map((p) => [p.id, p]));
      const check = validatePlayingXI(
        {
          playerIds: res.playerIds,
          battingOrder: res.battingOrder,
          captainId: res.captainId,
          viceCaptainId: res.viceCaptainId,
          wicketkeeperId: res.wicketkeeperId,
          currentMatchNumber: 1,
        },
        squadMap,
        DEFAULT_COMPETITION_RULES
      );

      expect(check.valid, `${f.franchiseCode} failed validation: ${check.errors.join(', ')}`).toBe(true);
      expect(res.battingOrder).toHaveLength(11);

      // No specialist bowler in top 6
      for (let i = 0; i < 6; i++) {
        const p = squadMap.get(res.battingOrder[i])!;
        const prof = classifyPlayerRole(p);
        expect(
          prof.primaryTier,
          `${f.franchiseCode} placed specialist bowler ${p.name} at #${i + 1}`
        ).not.toBe('specialist_bowler');
      }

      // Opening bowlers must be capable bowlers
      for (const obId of res.tactics.openingBowlers) {
        const ob = squadMap.get(obId)!;
        expect(classifyPlayerRole(ob).isCapableBowler).toBe(true);
      }
    }
  });
});
