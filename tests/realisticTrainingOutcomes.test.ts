import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { players, playerAttributes, squadPlayers, squads } from '../server/db/schema.js';
import {
  DEFAULT_TRAINING_PROBABILITIES,
  computeAdjustedTrainingProbabilities,
  rollRealisticTrainingOutcome,
} from '../shared/formAndTraining.js';

describe('Realistic Training Outcomes — Probability Engine & Persistence', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await ensureSeeded();
    app = createApp();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('produces all four bounded outcome tiers deterministically across roll thresholds', () => {
    const base = {
      playerId: 'p-test',
      age: 26,
      currentSkill: 75,
      currentForm: 60,
      currentWorkload: 15,
      fitness: 90,
      category: 'batting' as const,
      programmeId: 'power_hitting',
      intensity: 'standard' as const,
    };

    const exc = rollRealisticTrainingOutcome({ ...base, randomFn: () => 0.01 });
    expect(exc.outcome).toBe('excellent');
    expect(exc.delta).toBeGreaterThanOrEqual(2);
    expect(exc.delta).toBeLessThanOrEqual(3);
    expect(exc.newValue).toBe(75 + exc.delta);

    const imp = rollRealisticTrainingOutcome({ ...base, randomFn: () => 0.25 });
    expect(imp.outcome).toBe('improvement');
    expect(imp.delta).toBe(1);
    expect(imp.newValue).toBe(76);

    const nc = rollRealisticTrainingOutcome({ ...base, randomFn: () => 0.65 });
    expect(nc.outcome).toBe('no_change');
    expect(nc.delta).toBe(0);
    expect(nc.newValue).toBe(75);

    const sb = rollRealisticTrainingOutcome({ ...base, randomFn: () => 0.99 });
    expect(sb.outcome).toBe('setback');
    expect(sb.delta).toBe(-1);
    expect(sb.newValue).toBe(74);
    expect(sb.newWorkload).toBeGreaterThan(nc.newWorkload);
    expect(sb.newFitness).toBeLessThan(90);

    // Clamped bounds [30..99]
    const lowClamp = rollRealisticTrainingOutcome({ ...base, currentSkill: 30, randomFn: () => 0.99 });
    expect(lowClamp.newValue).toBe(30);
    const highClamp = rollRealisticTrainingOutcome({ ...base, currentSkill: 99, randomFn: () => 0.01 });
    expect(highClamp.newValue).toBe(99);
  });

  it('adjusts probabilities for workload, age, and intensity and matches Monte Carlo frequencies', () => {
    const neutral = computeAdjustedTrainingProbabilities({
      age: 26,
      currentSkill: 74,
      currentForm: 60,
      currentWorkload: 15,
      fitness: 90,
      intensity: 'standard',
      hasSynergy: false,
      targetsWeakness: false,
    });
    expect(Math.abs(neutral.excellent - DEFAULT_TRAINING_PROBABILITIES.excellent)).toBeLessThan(0.05);
    expect(Math.abs(neutral.setback - DEFAULT_TRAINING_PROBABILITIES.setback)).toBeLessThan(0.05);

    const fatigued = computeAdjustedTrainingProbabilities({
      age: 37,
      currentSkill: 88,
      currentForm: 35,
      currentWorkload: 82,
      fitness: 68,
      intensity: 'intensive',
      hasSynergy: false,
      targetsWeakness: false,
    });
    expect(fatigued.setback).toBeGreaterThan(neutral.setback);
    expect(fatigued.improvement + fatigued.excellent).toBeLessThan(neutral.improvement + neutral.excellent);

    const youngLight = computeAdjustedTrainingProbabilities({
      age: 21,
      currentSkill: 62,
      currentForm: 82,
      currentWorkload: 10,
      fitness: 95,
      intensity: 'light',
      hasSynergy: true,
      targetsWeakness: true,
    });
    expect(youngLight.setback).toBeLessThan(fatigued.setback);
    expect(youngLight.improvement + youngLight.excellent).toBeGreaterThan(fatigued.improvement + fatigued.excellent);

    // 2000-trial Monte Carlo verification using deterministic LCG
    let seed = 1337;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const counts = { excellent: 0, improvement: 0, no_change: 0, setback: 0 };
    for (let i = 0; i < 2000; i++) {
      const res = rollRealisticTrainingOutcome({
        playerId: 'mc',
        age: 26,
        currentSkill: 74,
        currentForm: 60,
        currentWorkload: 15,
        fitness: 90,
        category: 'batting',
        programmeId: 'power_hitting',
        intensity: 'standard',
        randomFn: nextRand,
      });
      counts[res.outcome]++;
    }
    expect(counts.excellent / 2000).toBeGreaterThan(0.05);
    expect(counts.excellent / 2000).toBeLessThan(0.18);
    expect(counts.improvement / 2000).toBeGreaterThan(0.27);
    expect(counts.no_change / 2000).toBeGreaterThan(0.32);
    expect(counts.setback / 2000).toBeGreaterThan(0.08);
    expect(counts.setback / 2000).toBeLessThan(0.25);
  });

  it('persists attribute updates, trainingHistory, preserves OVR, and is idempotent on repeat', async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .send({
        email: 'train_tester@test.local',
        username: 'train_tester',
        displayName: 'Trainer',
        password: 'Password123!',
      })
      .expect(201);
    const token = regRes.body.token as string;

    const createRes = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Training Realism League',
        seasonName: 'IPL 2027',
        mode: 'single_player',
        franchiseId: 'franchise-lko',
        displayName: 'Trainer',
      })
      .expect(201);
    const leagueId = createRes.body.leagueId as string;

    const overviewBefore = await request(app)
      .get(`/api/leagues/${leagueId}/training`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    // Advance until an AI-only fixture is next
    let trainingOverview = overviewBefore.body;
    let safety = 0;
    while (!trainingOverview.available && trainingOverview.nextFixture && safety < 10) {
      await request(app)
        .post(`/api/leagues/${leagueId}/fixtures/${trainingOverview.nextFixture.id}/simulate`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      const r = await request(app)
        .get(`/api/leagues/${leagueId}/training`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      trainingOverview = r.body;
      safety++;
    }
    expect(trainingOverview.available).toBe(true);
    const fxId = trainingOverview.nextFixture.id as string;
    const mySquad = trainingOverview.squad as Array<{ id: string; role: string; overallRating: number }>;
    const batter = mySquad.find((p) => p.role === 'Batter') || mySquad[0];
    const initialOvr = batter.overallRating;

    await request(app)
      .post(`/api/leagues/${leagueId}/training/confirm`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        fixtureId: fxId,
        selections: [{ playerId: batter.id, category: 'batting', programme: 'power_hitting', intensity: 'intensive' }],
      })
      .expect(200);

    const simRes = await request(app)
      .post(`/api/leagues/${leagueId}/fixtures/${fxId}/simulate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ idempotencyKey: `realistic-${fxId}` })
      .expect(200);

    const applied = (simRes.body.appliedTraining || []).find((s: any) => s.franchiseId === 'franchise-lko');
    expect(applied).toBeTruthy();
    expect(applied.status).toBe('APPLIED');
    const sel = applied.selections[0];
    expect(['excellent', 'improvement', 'no_change', 'setback']).toContain(sel.outcome);
    expect(sel.bonusSkill).toBe('power');
    expect(sel.newValue).toBe(sel.previousValue + sel.attributeDelta);

    // Repeat simulate with same idempotencyKey must not re-roll or mutate again
    await request(app)
      .post(`/api/leagues/${leagueId}/fixtures/${fxId}/simulate`)
      .set('Authorization', `Bearer ${token}`)
      .send({ idempotencyKey: `realistic-${fxId}` })
      .expect(200);

    const db = await getDb();
    const [pRow] = await db.select().from(players).where(eq(players.id, batter.id));
    expect(pRow.overallRating).toBe(initialOvr);

    const [attrRow] = await db.select().from(playerAttributes).where(eq(playerAttributes.playerId, batter.id));
    expect(attrRow.power).toBe(sel.previousValue);

    const [sqRow] = await db.select().from(squads).where(eq(squads.leagueId, leagueId));
    const spRows = await db.select().from(squadPlayers).where(eq(squadPlayers.playerId, batter.id));
    const mySp = spRows.find((r) => r.squadId === sqRow.id) ?? spRows[0];
    expect(mySp.instanceAttributes?.power).toBe(sel.newValue);
    expect(Array.isArray(mySp.trainingHistory)).toBe(true);
    expect(mySp.trainingHistory.length).toBeGreaterThanOrEqual(1);
    expect(mySp.trainingHistory[0].outcome).toBe(sel.outcome);
  });
});
