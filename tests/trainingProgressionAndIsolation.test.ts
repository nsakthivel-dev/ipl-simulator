import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq, and } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import {
  fixtures,
  playerAttributes,
  players,
  playerTrainingLogs,
  squadPlayers,
} from '../server/db/schema.js';
import { getSquadPlayersForFranchise } from '../server/services/leagueService.js';
import { applyTrainingSession } from '../server/services/trainingService.js';
import {
  classifyPlayerTrainingProfile,
  getEligibleProgrammesForPlayer,
  getPlayerTrainingRecommendations,
  TRAINING_METHODS,
} from '../shared/formAndTraining.js';
import type { PlayerSummary } from '../shared/types.js';

function makeRolePlayer(overrides: Partial<PlayerSummary>): PlayerSummary {
  return {
    id: 'p-test',
    name: 'Test Player',
    nationality: 'India',
    isOverseas: false,
    age: 26,
    role: 'Batter',
    battingHand: 'Right',
    bowlingStyle: 'None',
    battingRating: 80,
    bowlingRating: 25,
    fieldingRating: 75,
    overallRating: 80,
    portraitUrl: '/assets/players/placeholder.svg',
    franchiseId: 'franchise-che',
    fitness: 95,
    form: 75,
    confidence: 80,
    attributes: {
      battingTechnique: 80,
      power: 80,
      timing: 80,
      againstPace: 80,
      againstSpin: 80,
      runningBetweenWickets: 78,
      boundaryAbility: 80,
      finishingAbility: 75,
      composure: 80,
      pace: 20,
      swing: 20,
      seam: 20,
      spin: 20,
      control: 20,
      accuracy: 20,
      variations: 20,
      yorkerSkill: 20,
      slowerBallSkill: 20,
      deathOverSkill: 20,
      catching: 76,
      groundFielding: 76,
      throwing: 75,
      reflexes: 76,
      fitness: 95,
      stamina: 90,
      confidence: 80,
      pressureHandling: 80,
      form: 75,
    },
    ...overrides,
  };
}

describe('Role-Specific Training, Recommendations & Cross-League Isolation', () => {
  let app: any;
  let userToken = '';

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const r = await request(app).post('/api/auth/register').send({
      email: 'train-iso@ipl.test',
      username: 'trainiso',
      displayName: 'Training Manager',
      password: 'Password123!',
    });
    userToken = r.body.token;
  });

  afterAll(async () => {
    await closeDb();
  });

  it('classifies all 9 player roles and enforces strict drill & bowling-capability eligibility', () => {
    const roles = [
      makeRolePlayer({ role: 'Batter', bowlingStyle: 'None' }),
      makeRolePlayer({ role: 'Wicketkeeper Batter', bowlingStyle: 'None' }),
      makeRolePlayer({ role: 'Fast Bowler', bowlingStyle: 'Right-arm Fast', battingRating: 35, bowlingRating: 88 }),
      makeRolePlayer({ role: 'Spin Bowler', bowlingStyle: 'Right-arm Offbreak', battingRating: 35, bowlingRating: 85 }),
      makeRolePlayer({ role: 'Spin Bowler', bowlingStyle: 'Right-arm Legbreak', battingRating: 35, bowlingRating: 85 }),
      makeRolePlayer({ role: 'Spin Bowler', bowlingStyle: 'Left-arm Orthodox', battingRating: 35, bowlingRating: 85 }),
      makeRolePlayer({ role: 'Spin Bowler', bowlingStyle: 'Left-arm Wrist-spin', battingRating: 35, bowlingRating: 85 }),
      makeRolePlayer({ role: 'All-rounder', bowlingStyle: 'Right-arm Medium', battingRating: 82, bowlingRating: 75 }),
      makeRolePlayer({ role: 'All-rounder', bowlingStyle: 'Left-arm Orthodox', battingRating: 65, bowlingRating: 84 }),
    ];

    const classifications = roles.map((p) => classifyPlayerTrainingProfile(p).trainingRole);
    expect(classifications).toEqual([
      'Specialist Batter',
      'Wicketkeeper Batter',
      'Fast Bowler',
      'Off-spinner',
      'Leg-spinner',
      'Left-arm Orthodox Spinner',
      'Left-arm Wrist Spinner',
      'Batting All-rounder',
      'Bowling All-rounder',
    ]);

    // Generic 'Bowler' role from auction import (e.g. Jasprit Bumrah)
    const genericFast = makeRolePlayer({ role: 'Bowler' as any, bowlingStyle: 'Right-arm Fast', battingRating: 25, bowlingRating: 95 });
    expect(classifyPlayerTrainingProfile(genericFast).trainingRole).toBe('Fast Bowler');
    expect(classifyPlayerTrainingProfile(genericFast).canBatTraining).toBe(false);
    expect(classifyPlayerTrainingProfile(genericFast).canPaceTraining).toBe(true);

    // Wicketkeeper gets keeper drills; batter does not
    const wkProgs = getEligibleProgrammesForPlayer(roles[1]).map((p) => p.id);
    const batProgs = getEligibleProgrammesForPlayer(roles[0]).map((p) => p.id);
    expect(wkProgs).toContain('wicketkeeping_drills');
    expect(batProgs).not.toContain('wicketkeeping_drills');
    expect(batProgs).not.toContain('express_pace');

    // Fast bowler gets pace drills, never spin drills; spinner gets spin drills, never pace drills
    const paceProgs = getEligibleProgrammesForPlayer(roles[2]).map((p) => p.id);
    const spinProgs = getEligibleProgrammesForPlayer(roles[3]).map((p) => p.id);
    expect(paceProgs).toContain('yorker_practice');
    expect(paceProgs).not.toContain('spin_control_nets');
    expect(spinProgs).toContain('spin_control_nets');
    expect(spinProgs).not.toContain('express_pace');

    // All-rounder without valid bowling capability must NOT receive bowling training
    const fakeAr = makeRolePlayer({ role: 'All-rounder', bowlingStyle: 'None', battingRating: 80, bowlingRating: 40 });
    const fakeArProgs = getEligibleProgrammesForPlayer(fakeAr);
    expect(fakeArProgs.some((p) => p.category === 'bowling')).toBe(false);
  });

  it('generates attribute-aware recommendations (avoids recommending already-maxed Pace/Power/Spin)', () => {
    const fastBowler = makeRolePlayer({
      role: 'Fast Bowler',
      bowlingStyle: 'Right-arm Fast',
      attributes: {
        ...makeRolePlayer({}).attributes,
        pace: 94,
        swing: 72,
        seam: 85,
        control: 66,
        accuracy: 71,
        yorkerSkill: 55,
        deathOverSkill: 60,
      },
    });
    const fastRecs = getPlayerTrainingRecommendations(fastBowler);
    expect(fastRecs[0]!.programme.id).not.toBe('express_pace');
    expect(fastRecs.slice(0, 3).map((r) => r.programme.id)).toContain('yorker_practice');

    const batter = makeRolePlayer({
      role: 'Batter',
      attributes: {
        ...makeRolePlayer({}).attributes,
        battingTechnique: 93,
        power: 99,
        timing: 93,
        againstPace: 89,
        againstSpin: 89,
        boundaryAbility: 98,
        finishingAbility: 72,
        composure: 97,
      },
    });
    const batRecs = getPlayerTrainingRecommendations(batter);
    expect(batRecs[0]!.programme.id).not.toBe('power_hitting');
    expect(batRecs.slice(0, 2).map((r) => r.programme.id)).toContain('finishing_practice');

    const spinner = makeRolePlayer({
      role: 'Spin Bowler',
      bowlingStyle: 'Right-arm Offbreak',
      attributes: {
        ...makeRolePlayer({}).attributes,
        spin: 95,
        control: 61,
        accuracy: 68,
        deathOverSkill: 70,
      },
    });
    const spinRecs = getPlayerTrainingRecommendations(spinner);
    expect(spinRecs[0]!.programme.id).not.toBe('spin_control');
    expect(spinRecs.slice(0, 3).map((r) => r.programme.id)).toContain('spin_control_nets');
  });

  it('enforces cross-league isolation, preserves global DB, and starts new leagues with original attributes', async () => {
    const db = await getDb();

    const resA = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Training League A', seasonName: 'Season 1', mode: 'single_player', franchiseId: 'franchise-che' });
    expect(resA.status).toBe(201);
    const leagueA = resA.body.leagueId;

    const resB = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Training League B', seasonName: 'Season 1', mode: 'single_player', franchiseId: 'franchise-che' });
    expect(resB.status).toBe(201);
    const leagueB = resB.body.leagueId;

    const sqA = await getSquadPlayersForFranchise(leagueA, 'franchise-che');
    const sqB = await getSquadPlayersForFranchise(leagueB, 'franchise-che');
    const batterA = sqA.players.find((p) => p.role === 'Batter' || p.role === 'Wicketkeeper Batter')!;
    const bowlerA = sqA.players.find((p) => p.role === 'Fast Bowler')!;
    const fielderA = sqA.players.find((p) => p.id !== batterA.id && p.id !== bowlerA.id)!;

    const [globalBatBefore] = await db.select().from(playerAttributes).where(eq(playerAttributes.playerId, batterA.id));
    const [globalBowlBefore] = await db.select().from(playerAttributes).where(eq(playerAttributes.playerId, bowlerA.id));
    const [globalFieldBefore] = await db.select().from(playerAttributes).where(eq(playerAttributes.playerId, fielderA.id));

    const fxA = await db.select().from(fixtures).where(eq(fixtures.leagueId, leagueA));
    const resTrain = await applyTrainingSession({
      leagueId: leagueA,
      fixtureId: fxA[0]!.id,
      franchiseId: 'franchise-che',
      selections: [
        {
          playerId: batterA.id,
          category: 'batting',
          programme: 'finishing_practice',
          method: TRAINING_METHODS[4],
          difficulty: 'advanced',
        },
        {
          playerId: bowlerA.id,
          category: 'bowling',
          programme: 'yorker_practice',
          method: 'Target Challenge',
          difficulty: 'elite',
        },
        {
          playerId: fielderA.id,
          category: 'fielding',
          programme: 'high_catching',
          method: 'Skill Challenge',
          difficulty: 'intermediate',
        },
      ],
    });
    expect(resTrain.ok).toBe(true);
    expect(resTrain.idempotent).toBe(false);

    // Idempotent duplicate submission returns same session without double-applying
    const dupTrain = await applyTrainingSession({
      leagueId: leagueA,
      fixtureId: fxA[0]!.id,
      franchiseId: 'franchise-che',
      selections: [
        { playerId: batterA.id, category: 'batting', programme: 'finishing_practice' },
      ],
    });
    expect(dupTrain.idempotent).toBe(true);

    // League B remains completely untouched
    const sqBAfter = await getSquadPlayersForFranchise(leagueB, 'franchise-che');
    const batterB = sqBAfter.players.find((p) => p.id === batterA.id)!;
    const bowlerB = sqBAfter.players.find((p) => p.id === bowlerA.id)!;
    const fielderB = sqBAfter.players.find((p) => p.id === fielderA.id)!;
    expect(batterB.attributes.finishingAbility).toBe(globalBatBefore!.finishingAbility);
    expect(bowlerB.attributes.yorkerSkill).toBe(globalBowlBefore!.yorkerSkill);
    expect(fielderB.attributes.catching).toBe(globalFieldBefore!.catching);
    expect(batterB.trainingHistory?.length ?? 0).toBe(0);

    // Global player_attributes unchanged
    const [globalBatAfter] = await db.select().from(playerAttributes).where(eq(playerAttributes.playerId, batterA.id));
    expect(globalBatAfter!.finishingAbility).toBe(globalBatBefore!.finishingAbility);
    const [globalPlayerAfter] = await db.select().from(players).where(eq(players.id, batterA.id));
    expect(globalPlayerAfter!.overallRating).toBe(batterB.overallRating);

    // League A training logs are isolated to League A
    const logsA = await db.select().from(playerTrainingLogs).where(eq(playerTrainingLogs.leagueId, leagueA));
    const logsB = await db.select().from(playerTrainingLogs).where(eq(playerTrainingLogs.leagueId, leagueB));
    expect(logsA.length).toBe(3);
    expect(logsB.length).toBe(0);

    // Newly created League C starts from original attributes
    const resC = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${userToken}`)
      .send({ name: 'Fresh League C', seasonName: 'Season 1', mode: 'single_player', franchiseId: 'franchise-che' });
    expect(resC.status).toBe(201);
    const sqC = await getSquadPlayersForFranchise(resC.body.leagueId, 'franchise-che');
    const batterC = sqC.players.find((p) => p.id === batterA.id)!;
    expect(batterC.attributes.finishingAbility).toBe(globalBatBefore!.finishingAbility);
    expect(batterC.trainingHistory?.length ?? 0).toBe(0);

    // originalAttributes snapshot stored on League A squad_players matches global original
    const [spA] = await db
      .select()
      .from(squadPlayers)
      .where(and(eq(squadPlayers.leagueId, leagueA), eq(squadPlayers.playerId, batterA.id)));
    expect(spA?.originalAttributes?.finishingAbility).toBe(globalBatBefore!.finishingAbility);
  });
});
