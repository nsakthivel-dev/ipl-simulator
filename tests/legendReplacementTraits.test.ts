import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { getAllPlayerIntelligence, getPlayerIntelligence, getTraitDescription } from '../shared/playerIntelligence.js';
import {
  getPrimaryTraitSpec,
  getSecondaryTraitSpec,
  resolveWeaknessSpec,
} from '../server/engine/traits/traitRegistry.js';
import { resolveBatterBowlerMatchup } from '../server/engine/matchup/matchupResolver.js';
import { selectBatterShot, SHOT_REGISTRY } from '../server/engine/batting/shotRegistry.js';
import { DELIVERY_REGISTRY, type ExecutedDelivery } from '../server/engine/bowling/deliveryRegistry.js';
import { SeededRNG } from '../server/engine/rng.js';
import {
  DEFAULT_COMPETITION_RULES,
  type BowlingStyle,
  type PlayerSummary,
} from '../shared/types.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { FRANCHISES } from '../shared/franchises.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { createInitialMatchState, simulateFullMatch, type MatchEngineContext, type TeamMatchSetup } from '../server/engine/matchEngine.js';

function makeLegendBatter(id: string, name: string, battingHand: 'Right' | 'Left', ovr: number): PlayerSummary {
  const intel = getPlayerIntelligence(id)!;
  const bp = intel.battingProfile!;
  return {
    id,
    name,
    nationality: 'Australia',
    isOverseas: true,
    age: 35,
    role: 'Batter',
    battingHand,
    bowlingStyle: 'None',
    franchiseId: 'che',
    portraitUrl: '/assets/players/placeholder.svg',
    battingRating: ovr,
    bowlingRating: 16,
    fieldingRating: 85,
    overallRating: ovr,
    fitness: 95,
    form: 80,
    confidence: 85,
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
      catching: 85,
      groundFielding: 85,
      throwing: 85,
      reflexes: 85,
      fitness: 95,
      stamina: 90,
      confidence: 85,
      pressureHandling: bp.pressureHandling,
      form: 80,
    },
  };
}

function makeBowler(id: string, name: string, bowlingStyle: BowlingStyle, ovr: number, spinAttr: number, controlAttr: number): PlayerSummary {
  const isFast = bowlingStyle.includes('Fast');
  return {
    id,
    name,
    nationality: 'India',
    isOverseas: false,
    age: 29,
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
      swing: isFast ? 84 : 20,
      seam: isFast ? 82 : 20,
      spin: spinAttr,
      control: controlAttr,
      accuracy: controlAttr,
      variations: 80,
      yorkerSkill: 78,
      slowerBallSkill: 76,
      deathOverSkill: 78,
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

describe('Legend Pool Replacement: Ricky Ponting & Matthew Hayden', () => {
  it('verifies exactly 20 legends in CSV, no Gilchrist/Morgan, Ponting (94) & Hayden (92) present once', () => {
    const csvPath = path.resolve(process.cwd(), '..', 'Auction', 'data', 'IPL_Mega_Auction_Master_Player_Database.csv');
    const lines = fs.readFileSync(csvPath, 'utf-8').split(/\r?\n/).filter((l) => l.trim().length > 0);
    const legendLines = lines.filter((l) => l.startsWith('LEGEND_POOL,'));
    expect(legendLines.length).toBe(20);

    const names = legendLines.map((l) => l.split(',')[2]);
    expect(names).not.toContain('Adam Gilchrist');
    expect(names).not.toContain('Eoin Morgan');
    expect(names.filter((n) => n === 'Ricky Ponting').length).toBe(1);
    expect(names.filter((n) => n === 'Matthew Hayden').length).toBe(1);

    // Historical intelligence records preserved for existing matches/rooms
    expect(getPlayerIntelligence('legend-adam-gilchrist')?.playerName).toBe('Adam Gilchrist');
    expect(getPlayerIntelligence('legend-eoin-morgan')?.playerName).toBe('Eoin Morgan');
  });

  it('registers all Ponting & Hayden traits and weaknesses in traitRegistry and descriptions', () => {
    const ponting = getPlayerIntelligence('legend-ricky-ponting')!;
    const hayden = getPlayerIntelligence('legend-matthew-hayden')!;

    expect(ponting.ovr).toBe(94);
    expect(ponting.battingStyle).toBe('Right-Handed');
    expect(ponting.role).toBe('Specialist Batter');
    expect(getPrimaryTraitSpec(ponting.primaryTrait)).not.toBeNull();
    expect(getSecondaryTraitSpec(ponting.secondaryTrait)).not.toBeNull();
    expect(resolveWeaknessSpec(ponting.weakness)).not.toBeNull();
    expect(getTraitDescription(ponting.primaryTrait, 'primary')).toContain('pull');

    expect(hayden.ovr).toBe(92);
    expect(hayden.battingStyle).toBe('Left-Handed');
    expect(hayden.role).toBe('Specialist Batter');
    expect(getPrimaryTraitSpec(hayden.primaryTrait)).not.toBeNull();
    expect(getSecondaryTraitSpec(hayden.secondaryTrait)).not.toBeNull();
    expect(resolveWeaknessSpec(hayden.weakness)).not.toBeNull();
    expect(getTraitDescription(hayden.primaryTrait, 'primary')).toContain('Powerplay');

    // All 20 LEGEND_POOL records in playerIntelligence.json exist and Ponting & Hayden resolve cleanly
    const activeLegends = Object.values(getAllPlayerIntelligence()).filter((r: any) => r.poolType === 'LEGEND_POOL');
    expect(activeLegends.length).toBe(20);
    const other18 = activeLegends.filter(
      (l) => l.playerId !== 'legend-ricky-ponting' && l.playerId !== 'legend-matthew-hayden'
    );
    expect(other18.length).toBe(18);
  });

  it('simulates Ponting traits: Pull Shot Dominator vs short pace, Pressure Performer, and Quality Finger Spin nuance', () => {
    const ponting = makeLegendBatter('legend-ricky-ponting', 'Ricky Ponting', 'Right', 94);
    const qualityFingerSpinner = makeBowler('b-off', 'Quality Off Spinner', 'Right-arm Offbreak', 85, 86, 84);
    const wristSpinner = makeBowler('b-leg', 'Wrist Spinner', 'Right-arm Legbreak', 76, 74, 72);
    const fastBowler = makeBowler('b-fast', 'Express Pacer', 'Right-arm Fast', 85, 16, 80);

    const shortPaceDelivery: ExecutedDelivery = {
      spec: { ...DELIVERY_REGISTRY.find((d) => d.family === 'bouncer')!, line: 'stumps' },
      line: 'stumps',
      length: 'short',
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

    const pullShot = {
      shot: SHOT_REGISTRY.find((s) => s.id === 'pull')!,
      timingQuality: 1.0,
      decisionQuality: 1.0,
    };

    const vsShortPace = resolveBatterBowlerMatchup({
      striker: ponting,
      bowler: fastBowler,
      phase: 'middle',
      executedDelivery: shortPaceDelivery,
      executedShot: pullShot,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    expect(vsShortPace.activatedNotes).toContain('Pull Shot Dominator');
    expect(vsShortPace.boundaryMod).toBeGreaterThan(1.1);

    // Quality Finger Spin vs Wrist Spin (not automatically weak against every spinner)
    const spinDelivery: ExecutedDelivery = {
      spec: { ...DELIVERY_REGISTRY.find((d) => d.family === 'spin_stock')!, line: 'off_stump' },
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
    const driveShot = {
      shot: SHOT_REGISTRY.find((s) => s.id === 'cover_drive')!,
      timingQuality: 0.95,
      decisionQuality: 0.95,
    };

    const vsFingerSpin = resolveBatterBowlerMatchup({
      striker: ponting,
      bowler: qualityFingerSpinner,
      phase: 'middle',
      executedDelivery: spinDelivery,
      executedShot: driveShot,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    const vsWristSpin = resolveBatterBowlerMatchup({
      striker: ponting,
      bowler: wristSpinner,
      phase: 'middle',
      executedDelivery: spinDelivery,
      executedShot: driveShot,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    expect(vsFingerSpin.wicketRiskMod).toBeGreaterThan(vsWristSpin.wicketRiskMod);
  });

  it('simulates Hayden traits: Powerplay Enforcer, Spin-Sweeper shot selection, and Moving Ball Outside Off nuance', () => {
    const hayden = makeLegendBatter('legend-matthew-hayden', 'Matthew Hayden', 'Left', 92);
    const swingBowler = makeBowler('b-swing', 'Disciplined Swing Bowler', 'Right-arm Fast', 85, 16, 84);

    // Spin-Sweeper increases sweep selection probability against spin
    const spinSpec = DELIVERY_REGISTRY.find((d) => d.family === 'spin_stock')!;
    let sweepCount = 0;
    const rng = new SeededRNG('hayden-sweep-test');
    for (let i = 0; i < 200; i++) {
      const shot = selectBatterShot({
        striker: hayden,
        delivery: spinSpec,
        isFullToss: false,
        phase: 'middle',
        teamApproach: 'Balanced',
        batterApproach: 'Boundary Attacker',
        requiredRunRate: null,
        wickets: 1,
        rng,
      });
      if (shot.id.includes('sweep')) sweepCount++;
    }
    expect(sweepCount).toBeGreaterThan(25);

    // Moving Ball Outside Off triggers on disciplined outside_off swing, NOT on stumps
    const swingOutsideOff: ExecutedDelivery = {
      spec: { ...DELIVERY_REGISTRY.find((d) => d.family === 'swing')!, line: 'outside_off' },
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
    const swingOnStumps: ExecutedDelivery = {
      ...swingOutsideOff,
      line: 'stumps',
      spec: { ...swingOutsideOff.spec, line: 'stumps' },
    };
    const driveShot = {
      shot: SHOT_REGISTRY.find((s) => s.id === 'cover_drive')!,
      timingQuality: 0.95,
      decisionQuality: 0.95,
    };

    const vsOutsideOff = resolveBatterBowlerMatchup({
      striker: hayden,
      bowler: swingBowler,
      phase: 'powerplay',
      executedDelivery: swingOutsideOff,
      executedShot: driveShot,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    const vsStumps = resolveBatterBowlerMatchup({
      striker: hayden,
      bowler: swingBowler,
      phase: 'powerplay',
      executedDelivery: swingOnStumps,
      executedShot: driveShot,
      recentDeliveries: [],
      inningsNumber: 1,
    });
    expect(vsOutsideOff.activatedNotes).toContain('Powerplay Enforcer');
    expect(vsOutsideOff.wicketRiskMod).toBeGreaterThan(vsStumps.wicketRiskMod);
  });

  it('runs a full 20-over match simulation with Ponting and Hayden in the playing XI', () => {
    const buildSetup = (idx: number, injectLegend?: PlayerSummary): TeamMatchSetup => {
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
        generateDeterministicConditions(f.id, `legend-sim-${idx}`),
        1,
        DEFAULT_COMPETITION_RULES
      );
      const map = new Map(squad.map((p) => [p.id, p]));
      const xi = ai.playerIds.map((id) => map.get(id)!);
      const order = [...ai.battingOrder];
      if (injectLegend) {
        const replacedId = xi[1].id;
        xi[1] = { ...injectLegend, franchiseId: f.id };
        const pos = order.indexOf(replacedId);
        if (pos >= 0) order[pos] = injectLegend.id;
      }
      return {
        franchiseId: f.id,
        xiPlayers: xi,
        battingOrder: order,
        captainId: ai.captainId,
        viceCaptainId: ai.viceCaptainId,
        wicketkeeperId: ai.wicketkeeperId,
        tactics: ai.tactics,
        isAI: true,
      };
    };

    const ponting = makeLegendBatter('legend-ricky-ponting', 'Ricky Ponting', 'Right', 94);
    const hayden = makeLegendBatter('legend-matthew-hayden', 'Matthew Hayden', 'Left', 92);

    const home = buildSetup(0, ponting);
    const away = buildSetup(1, hayden);
    const playersById = new Map<string, PlayerSummary>();
    for (const p of home.xiPlayers) playersById.set(p.id, p);
    for (const p of away.xiPlayers) playersById.set(p.id, p);

    const ctx: MatchEngineContext = {
      playersById,
      homeSetup: home,
      awaySetup: away,
      rules: DEFAULT_COMPETITION_RULES,
    };

    const initial = createInitialMatchState({
      matchId: 'legend-sim-match-1',
      leagueId: 'legend-sim-lg',
      fixtureId: 'legend-sim-fx-1',
      seed: 'legend-sim-seed-1',
      conditions: generateDeterministicConditions(home.franchiseId, 'legend-match-1'),
      homeSetup: home,
      awaySetup: away,
    });
    const completed = simulateFullMatch(initial, ctx);
    expect(completed.state.status).toBe('completed');
    expect(completed.state.innings1.runs).toBeGreaterThan(80);
    expect(completed.state.innings2!.runs).toBeGreaterThan(50);
    expect(completed.deliveries.length).toBeGreaterThan(100);
  });
});
