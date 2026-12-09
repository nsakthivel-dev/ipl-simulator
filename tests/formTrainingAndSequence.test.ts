import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, resetDbInstanceForTests } from '../server/db/index.js';
import {
  computePostMatchFormDelta,
  computeTrainingOutcome,
  getFormSkillMultiplier,
  getFormStatus,
} from '../shared/formAndTraining.js';

describe('Sequential Fixtures, Player Form & Training System', () => {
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

  it('computes form status tiers, skill multipliers, and role-aware post-match form deltas', () => {
    expect(getFormStatus(90)).toBe('Excellent');
    expect(getFormStatus(75)).toBe('Good');
    expect(getFormStatus(55)).toBe('Average');
    expect(getFormStatus(32)).toBe('Poor');
    expect(getFormStatus(15)).toBe('Very Poor');

    expect(getFormSkillMultiplier(90)).toBeGreaterThan(getFormSkillMultiplier(55));
    expect(getFormSkillMultiplier(55)).toBeGreaterThan(getFormSkillMultiplier(20));

    const batRise = computePostMatchFormDelta({
      role: 'Batter',
      currentForm: 70,
      batting: { runs: 72, balls: 40, fours: 6, sixes: 4, isOut: false, teamRuns: 185 },
    });
    expect(batRise.formDelta).toBeGreaterThan(0);
    expect(batRise.trend).toBe('rising');

    const bowlDrop = computePostMatchFormDelta({
      role: 'Fast Bowler',
      currentForm: 70,
      bowling: { ballsBowled: 24, wickets: 0, runsConceded: 48, economy: 12.0, matchRunRate: 8.5 },
    });
    expect(bowlDrop.formDelta).toBeLessThan(0);
    expect(bowlDrop.trend).toBe('declining');

    const wlPenalty = computeTrainingOutcome({
      playerId: 'p1',
      currentForm: 75,
      currentWorkload: 90,
      category: 'batting',
      programmeId: 'power_hitting',
    });
    expect(wlPenalty.formDelta).toBeLessThan(0);
  });

  it('enforces strict sequential fixture unlocking, 4/4 training limits, idempotency, and OVR preservation', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      email: 'seq_mgr@test.local',
      username: 'seq_mgr',
      displayName: 'Sequential Mgr',
      password: 'Password123!',
    });
    const token = reg.body.token;

    // Pick a franchise (e.g. franchise-lko) so earlier matches are likely AI vs AI or sequenced
    const lgRes = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Sequential Test League',
        seasonName: 'IPL 2027',
        mode: 'single_player',
        franchiseId: 'franchise-lko',
        displayName: 'Sequential Mgr',
      });
    expect(lgRes.status).toBe(201);
    const leagueId = lgRes.body.leagueId;

    const ov1 = await request(app)
      .get(`/api/leagues/${leagueId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(ov1.status).toBe(200);

    const unlocked = ov1.body.fixtures.filter((f: any) => f.isNextFixture);
    const locked = ov1.body.fixtures.filter((f: any) => f.isLocked);
    expect(unlocked).toHaveLength(1);
    expect(locked.length).toBeGreaterThan(10);

    // Attempting to simulate a locked future AI fixture must fail with 409
    const lockedAi = locked.find((f: any) => f.isAiOnly);
    if (lockedAi) {
      const lockedRes = await request(app)
        .post(`/api/leagues/${leagueId}/fixtures/${lockedAi.id}/simulate`)
        .set('Authorization', `Bearer ${token}`)
        .send({});
      expect(lockedRes.status).toBe(409);
    }

    // If the first unlocked match is AI vs AI, simulate it and verify Match 2 unlocks
    const firstFx = unlocked[0];
    if (firstFx.canSimulateNow) {
      const simRes = await request(app)
        .post(`/api/leagues/${leagueId}/fixtures/${firstFx.id}/simulate`)
        .set('Authorization', `Bearer ${token}`)
        .send({ idempotencyKey: `sim-${firstFx.id}` });
      expect(simRes.status).toBe(200);

      const ov2 = await request(app)
        .get(`/api/leagues/${leagueId}`)
        .set('Authorization', `Bearer ${token}`);
      const nextUnlocked = ov2.body.fixtures.filter((f: any) => f.isNextFixture);
      expect(nextUnlocked).toHaveLength(1);
      expect(nextUnlocked[0].matchNumber).toBe(firstFx.matchNumber + 1);
    }

    // Test Training Centre 4-batter + 4-bowler validation and OVR preservation
    const sqRes = await request(app)
      .get(`/api/leagues/${leagueId}/squad/franchise-lko`)
      .set('Authorization', `Bearer ${token}`);
    const squad: any[] = sqRes.body.players;
    const myFx = ov1.body.fixtures.find(
      (f: any) => f.homeFranchiseId === 'franchise-lko' || f.awayFranchiseId === 'franchise-lko'
    );

    const batters = squad.filter((p) => p.role.includes('Batter')).slice(0, 5);
    const bowlers = squad.filter((p) => p.role.includes('Bowler')).slice(0, 4);

    // >4 batters must be rejected
    if (batters.length === 5) {
      const tooManyRes = await request(app)
        .post(`/api/leagues/${leagueId}/fixtures/${myFx.id}/training`)
        .set('Authorization', `Bearer ${token}`)
        .send({
          selections: batters.map((b) => ({
            playerId: b.id,
            category: 'batting',
            programme: 'power_hitting',
          })),
        });
      expect(tooManyRes.status).toBe(400);
    }

    // Duplicate player selection must be rejected
    const dupRes = await request(app)
      .post(`/api/leagues/${leagueId}/fixtures/${myFx.id}/training`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        selections: [
          { playerId: batters[0].id, category: 'batting', programme: 'power_hitting' },
          { playerId: batters[0].id, category: 'bowling', programme: 'yorker_practice' },
        ],
      });
    expect(dupRes.status).toBe(400);

    // Valid <=4 batters + <=4 bowlers succeeds, is idempotent, and never modifies OVR
    const validSelections = [
      ...batters.slice(0, 3).map((b) => ({
        playerId: b.id,
        category: 'batting' as const,
        programme: 'power_hitting',
      })),
      ...bowlers.slice(0, 3).map((bw) => ({
        playerId: bw.id,
        category: 'bowling' as const,
        programme: 'yorker_practice',
      })),
    ];

    const prevOvrs = new Map(squad.map((p) => [p.id, p.overallRating]));

    const tr1 = await request(app)
      .post(`/api/leagues/${leagueId}/fixtures/${myFx.id}/training`)
      .set('Authorization', `Bearer ${token}`)
      .send({ selections: validSelections });
    expect(tr1.status).toBe(200);
    expect(tr1.body.idempotent).toBe(false);

    const tr2 = await request(app)
      .post(`/api/leagues/${leagueId}/fixtures/${myFx.id}/training`)
      .set('Authorization', `Bearer ${token}`)
      .send({ selections: validSelections });
    expect(tr2.status).toBe(200);
    expect(tr2.body.idempotent).toBe(true);

    const sqAfter = await request(app)
      .get(`/api/leagues/${leagueId}/squad/franchise-lko`)
      .set('Authorization', `Bearer ${token}`);
    for (const p of sqAfter.body.players) {
      expect(p.overallRating).toBe(prevOvrs.get(p.id));
    }
  });
});
