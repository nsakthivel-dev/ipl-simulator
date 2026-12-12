import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getPlayerIntelligence } from '../shared/playerIntelligence.js';
import {
  getPrimaryTraitSpec,
  getSecondaryTraitSpec,
  resolveWeaknessSpec,
} from '../server/engine/traits/traitRegistry.js';
import { resolveBatterBowlerMatchup } from '../server/engine/matchup/matchupResolver.js';
import { executeBatterShot, selectBatterShot, SHOT_REGISTRY } from '../server/engine/batting/shotRegistry.js';
import { DELIVERY_REGISTRY, type ExecutedDelivery } from '../server/engine/bowling/deliveryRegistry.js';
import { SeededRNG } from '../server/engine/rng.js';
import {
  DEFAULT_COMPETITION_RULES,
  type BowlingStyle,
  type DeliveryRecord,
  type PlayerSummary,
} from '../shared/types.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { FRANCHISES } from '../shared/franchises.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import {
  createInitialMatchState,
  simulateFullMatch,
  type MatchEngineContext,
  type TeamMatchSetup,
} from '../server/engine/matchEngine.js';

function makeDhoni(form = 85): PlayerSummary {
  const intel = getPlayerIntelligence('legend-ms-dhoni')!;
  const bp = intel.battingProfile!;
  return {
    id: 'legend-ms-dhoni',
    name: 'MS Dhoni',
    nationality: 'India',
    isOverseas: false,
    age: 45,
    role: 'Wicketkeeper Batter',
    battingHand: 'Right',
    bowlingStyle: 'None',
    franchiseId: 'che',
    portraitUrl: '/assets/players/placeholder.svg',
    battingRating: 94,
    bowlingRating: 16,
    fieldingRating: 92,
    overallRating: 94,
    fitness: 95,
    form,
    confidence: 90,
    injuredUntilMatch: 0,
    attributes: {
      battingTechnique: bp.defensiveTechnique,
      power: bp.battingPower,
      timing: bp.timing,
      againstPace: bp.paceHandling,
      againstSpin: bp.spinHandling,
      runningBetweenWickets: bp.strikeRotation,
      boundaryAbility: bp.boundaryFrequency,
      finishingAbility: bp.deathOverPerformance,
      composure: bp.pressureHandling,
      pace: 16,
      swing: 15,
      seam: 16,
      spin: 15,
      control: 16,
      accuracy: 15,
      variations: 16,
      yorkerSkill: 15,
      slowerBallSkill: 16,
      deathOverSkill: 15,
      catching: 92,
      groundFielding: 88,
      throwing: 90,
      reflexes: 92,
      fitness: 95,
      stamina: 90,
      confidence: 90,
      pressureHandling: bp.pressureHandling,
      form,
    },
  };
}

function makeBowler(id: string, name: string, bowlingStyle: BowlingStyle, ovr: number, spinAttr: number): PlayerSummary {
  const isFast = bowlingStyle.includes('Fast');
  return {
    id,
    name,
    nationality: 'India',
    isOverseas: false,
    age: 28,
    role: isFast ? 'Fast Bowler' : 'Spin Bowler',
    battingHand: 'Right',
    bowlingStyle,
    franchiseId: 'mi',
    portraitUrl: '/assets/players/placeholder.svg',
    battingRating: 45,
    bowlingRating: ovr,
    fieldingRating: 75,
    overallRating: ovr,
    fitness: 95,
    form: 75,
    confidence: 80,
    injuredUntilMatch: 0,
    attributes: {
      battingTechnique: 45,
      power: 45,
      timing: 45,
      againstPace: 45,
      againstSpin: 45,
      runningBetweenWickets: 50,
      boundaryAbility: 40,
      finishingAbility: 45,
      composure: 78,
      pace: isFast ? 88 : 55,
      swing: isFast ? 82 : 20,
      seam: isFast ? 82 : 20,
      spin: spinAttr,
      control: 82,
      accuracy: 82,
      variations: 80,
      yorkerSkill: 82,
      slowerBallSkill: 78,
      deathOverSkill: 80,
      catching: 75,
      groundFielding: 75,
      throwing: 75,
      reflexes: 75,
      fitness: 95,
      stamina: 90,
      confidence: 80,
      pressureHandling: 78,
      form: 75,
    },
  };
}

describe('MS Dhoni Player Data & Phase-Aware Batting AI', () => {
  it('verifies updated 53-column CSV and intelligence records for legend-ms-dhoni', () => {
    const csvPath = path.resolve(process.cwd(), '..', 'Auction', 'data', 'IPL_Mega_Auction_Master_Player_Database.csv');
    const lines = fs.readFileSync(csvPath, 'utf-8').split(/\r?\n/).filter((l) => l.trim().length > 0);
    const headerCols = lines[0].split(',');
    expect(headerCols.length).toBe(53);

    const dhoniLines = lines.filter((l) => l.includes(',legend-ms-dhoni,'));
    expect(dhoniLines.length).toBe(1);
    const cols = dhoniLines[0].split(',');
    expect(cols.length).toBe(53);
    expect(cols[11]).toBe('94');
    expect(cols[12]).toBe('Death-Over Finisher');
    expect(cols[13]).toBe('Middle-Over Controller');
    expect(cols[14]).toBe('Slow Starter Against Quality Spin Early');

    const intel = getPlayerIntelligence('legend-ms-dhoni')!;
    expect(intel.ovr).toBe(94);
    expect(intel.primaryTrait).toBe('Death-Over Finisher');
    expect(intel.secondaryTrait).toBe('Middle-Over Controller');
    expect(intel.weakness).toBe('Slow Starter Against Quality Spin Early');
    expect(getPrimaryTraitSpec(intel.primaryTrait)).not.toBeNull();
    expect(getSecondaryTraitSpec(intel.secondaryTrait)).not.toBeNull();
    expect(resolveWeaknessSpec(intel.weakness)).not.toBeNull();
  });

  it('Test A: cautious early against quality spin, fading once settled and not penalizing death overs', () => {
    const dhoni = makeDhoni(85);
    const qualitySpinner = makeBowler('q-spin', 'Quality Spinner', 'Right-arm Offbreak', 86, 88);
    const spinSpec = DELIVERY_REGISTRY.find((d) => d.family === 'spin_stock')!;
    const spinExec: ExecutedDelivery = {
      spec: { ...spinSpec, line: 'off_stump' },
      line: 'off_side',
      length: 'good',
      position: 'over_the_wicket',
      bowlingArm: 'Right Arm',
      executionQuality: 0.92,
      repetitionPenalty: 0,
      isFullToss: false,
      boundaryRiskMod: 1,
      wicketThreatMod: 1,
      dotMod: 1,
      extraRiskMod: 1,
      bowledLbwBias: 1,
    };
    const drive = { shot: SHOT_REGISTRY.find((s) => s.id === 'cover_drive')!, timingQuality: 0.95, decisionQuality: 0.95 };

    // Early (0 balls faced, powerplay)
    const early = resolveBatterBowlerMatchup({
      striker: dhoni,
      bowler: qualitySpinner,
      phase: 'powerplay',
      executedDelivery: spinExec,
      executedShot: drive,
      recentDeliveries: [],
      inningsNumber: 1,
    });

    // Settled (14 balls faced)
    const settledBalls: DeliveryRecord[] = Array.from({ length: 14 }, (_, i) => ({
      sequence: i + 1,
      inningsNumber: 1,
      over: i < 6 ? 0 : 1,
      ballInOver: (i % 6) + 1,
      legalBallNumber: i + 1,
      bowlerId: qualitySpinner.id,
      bowlerName: qualitySpinner.name,
      strikerId: dhoni.id,
      strikerName: dhoni.name,
      nonStrikerId: 'other',
      runsBatter: 1,
      runsExtras: 0,
      extraType: null,
      isLegal: true,
      isFour: false,
      isSix: false,
      isWicket: false,
      dismissalType: null,
      dismissedPlayerId: null,
      fielderId: null,
      commentary: '',
      shotAngleDeg: 90,
      shotDistance: 0.4,
      totalRunsAfter: i + 1,
      wicketsAfter: 1,
      oversAfter: `${i < 6 ? 0 : 1}.${(i % 6) + 1}`,
    }));

    const settled = resolveBatterBowlerMatchup({
      striker: dhoni,
      bowler: qualitySpinner,
      phase: 'middle',
      executedDelivery: spinExec,
      executedShot: drive,
      recentDeliveries: settledBalls,
      inningsNumber: 1,
    });

    // Death overs vs same quality spinner
    const death = resolveBatterBowlerMatchup({
      striker: dhoni,
      bowler: qualitySpinner,
      phase: 'death',
      executedDelivery: spinExec,
      executedShot: { shot: SHOT_REGISTRY.find((s) => s.id === 'lofted_drive')!, timingQuality: 1.0, decisionQuality: 1.0 },
      recentDeliveries: settledBalls,
      inningsNumber: 1,
    });

    expect(early.dotMod).toBeGreaterThan(settled.dotMod);
    expect(death.boundaryMod).toBeGreaterThan(early.boundaryMod);
    expect(death.activatedNotes).toContain('Death-Over Finisher');
  });

  it('Tests B & C: Middle-Over Controller reduces high-risk aerial shots and dot balls in middle overs', () => {
    const dhoni = makeDhoni(85);
    const pacer = makeBowler('m-pace', 'Middle Pacer', 'Right-arm Fast', 82, 16);
    const paceSpec = DELIVERY_REGISTRY.find((d) => d.family === 'seam')!;
    const rng = new SeededRNG('dhoni-mid-control');

    let aerialRiskCount = 0;
    let controlledCount = 0;
    for (let i = 0; i < 200; i++) {
      const s = selectBatterShot({
        striker: dhoni,
        delivery: paceSpec,
        isFullToss: false,
        phase: 'middle',
        teamApproach: 'Balanced',
        batterApproach: 'Balanced',
        requiredRunRate: 8.5,
        wickets: 3,
        ballsFacedByStriker: 15,
        rng,
      });
      if (s.risk >= 0.50) aerialRiskCount++;
      if (s.risk >= 0.18 && s.risk <= 0.38) controlledCount++;
    }
    expect(controlledCount).toBeGreaterThan(aerialRiskCount * 2);

    const paceExec: ExecutedDelivery = {
      spec: { ...paceSpec, line: 'off_stump' },
      line: 'off_side',
      length: 'good',
      position: 'over_the_wicket',
      bowlingArm: 'Right Arm',
      executionQuality: 0.9,
      repetitionPenalty: 0,
      isFullToss: false,
      boundaryRiskMod: 1,
      wicketThreatMod: 1,
      dotMod: 1,
      extraRiskMod: 1,
      bowledLbwBias: 1,
    };
    const midMatchup = resolveBatterBowlerMatchup({
      striker: dhoni,
      bowler: pacer,
      phase: 'middle',
      executedDelivery: paceExec,
      executedShot: { shot: SHOT_REGISTRY.find((s) => s.id === 'flick')!, timingQuality: 0.95, decisionQuality: 0.95 },
      recentDeliveries: [],
      inningsNumber: 1,
    });
    expect(midMatchup.dotMod).toBeLessThan(1.0);
    expect(midMatchup.wicketRiskMod).toBeLessThan(1.0);
  });

  it('Tests D & E: Death-Over Finisher dominates both spin and pace (including yorkers) in overs 16-20', () => {
    const dhoni = makeDhoni(88);
    const deathPacer = makeBowler('d-pace', 'Death Pacer', 'Right-arm Fast', 86, 16);
    const yorkerSpec = DELIVERY_REGISTRY.find((d) => d.family === 'yorker')!;
    const yorkerExec: ExecutedDelivery = {
      spec: { ...yorkerSpec, line: 'stumps' },
      line: 'stumps',
      length: 'yorker',
      position: 'over_the_wicket',
      bowlingArm: 'Right Arm',
      executionQuality: 0.95,
      repetitionPenalty: 0,
      isFullToss: false,
      boundaryRiskMod: 1,
      wicketThreatMod: 1,
      dotMod: 1,
      extraRiskMod: 1,
      bowledLbwBias: 1,
    };
    const lofted = { shot: SHOT_REGISTRY.find((s) => s.id === 'lofted_drive')!, timingQuality: 1.05, decisionQuality: 1.0 };

    const deathVsYorker = resolveBatterBowlerMatchup({
      striker: dhoni,
      bowler: deathPacer,
      phase: 'death',
      executedDelivery: yorkerExec,
      executedShot: lofted,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    expect(deathVsYorker.activatedNotes).toContain('Death-Over Finisher');
    expect(deathVsYorker.boundaryMod).toBeGreaterThan(1.25);
  });

  it('Test F: good form meaningfully improves shot timing and execution quality', () => {
    const goodFormDhoni = makeDhoni(95);
    const poorFormDhoni = makeDhoni(45);
    const shot = SHOT_REGISTRY.find((s) => s.id === 'cover_drive')!;

    let goodTimingSum = 0;
    let poorTimingSum = 0;
    for (let i = 0; i < 100; i++) {
      goodTimingSum += executeBatterShot({ striker: goodFormDhoni, shot, deliveryExec: 0.9, rng: new SeededRNG(`fg-${i}`) }).timingQuality;
      poorTimingSum += executeBatterShot({ striker: poorFormDhoni, shot, deliveryExec: 0.9, rng: new SeededRNG(`fp-${i}`) }).timingQuality;
    }
    expect(goodTimingSum / 100).toBeGreaterThan(poorTimingSum / 100 + 0.10);
  });

  it('runs multi-seed full matches confirming Dhoni death-over SR exceeds middle-over SR', () => {
    const dhoni = makeDhoni(88);
    const f0 = FRANCHISES[0];
    const f1 = FRANCHISES[1];
    const makeSq = (f: typeof f0): PlayerSummary[] =>
      SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id).map((p) => ({
        ...p,
        franchiseId: f.id,
        fitness: p.attributes.fitness,
        form: p.attributes.form,
        confidence: p.attributes.confidence,
        injuredUntilMatch: 0,
      }));
    const sq0 = makeSq(f0);
    const sq1 = makeSq(f1);
    const ai0 = selectAIPlayingXI(sq0, f0.aiPersonality, generateDeterministicConditions(f0.id, 'd0'), 1, DEFAULT_COMPETITION_RULES);
    const ai1 = selectAIPlayingXI(sq1, f1.aiPersonality, generateDeterministicConditions(f1.id, 'd1'), 1, DEFAULT_COMPETITION_RULES);
    const m0 = new Map(sq0.map((p) => [p.id, p]));
    const m1 = new Map(sq1.map((p) => [p.id, p]));
    const xi0 = ai0.playerIds.map((id) => m0.get(id)!);
    const ord0 = [...ai0.battingOrder];
    const repId = xi0[3].id;
    xi0[3] = dhoni;
    ord0[ord0.indexOf(repId)] = dhoni.id;
    const home: TeamMatchSetup = { franchiseId: f0.id, xiPlayers: xi0, battingOrder: ord0, captainId: dhoni.id, viceCaptainId: ai0.viceCaptainId, wicketkeeperId: dhoni.id, tactics: ai0.tactics, isAI: true };
    const away: TeamMatchSetup = { franchiseId: f1.id, xiPlayers: ai1.playerIds.map((id) => m1.get(id)!), battingOrder: ai1.battingOrder, captainId: ai1.captainId, viceCaptainId: ai1.viceCaptainId, wicketkeeperId: ai1.wicketkeeperId, tactics: ai1.tactics, isAI: true };
    const playersById = new Map([...xi0, ...away.xiPlayers].map((p) => [p.id, p]));
    const ctx: MatchEngineContext = { playersById, homeSetup: home, awaySetup: away, rules: DEFAULT_COMPETITION_RULES };

    let midBalls = 0, midRuns = 0, deathBalls = 0, deathRuns = 0;
    for (let i = 0; i < 25; i++) {
      const init = createInitialMatchState({ matchId: `dm-${i}`, leagueId: 'lg', fixtureId: `dfx-${i}`, seed: `dhoni-seed-${i}`, conditions: generateDeterministicConditions(f0.id, `dc-${i}`), homeSetup: home, awaySetup: away });
      const res = simulateFullMatch(init, ctx);
      for (const d of res.deliveries) {
        if (d.strikerId !== dhoni.id || !d.isLegal) continue;
        if (d.over >= 6 && d.over < 15) { midBalls++; midRuns += d.runsBatter; }
        if (d.over >= 15) { deathBalls++; deathRuns += d.runsBatter; }
      }
    }
    const midSR = (midRuns / Math.max(1, midBalls)) * 100;
    const deathSR = (deathRuns / Math.max(1, deathBalls)) * 100;
    expect(deathSR).toBeGreaterThan(midSR);
    expect(deathSR).toBeGreaterThan(155);
  });
});
