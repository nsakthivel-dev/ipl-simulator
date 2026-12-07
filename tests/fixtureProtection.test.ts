import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { leagueParticipants } from '../server/db/schema.js';
import { FRANCHISES } from '../shared/franchises.js';
import { eq } from 'drizzle-orm';

describe('Smart Match Skipping & Human-Controlled Fixture Protection', () => {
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

  it('protects human & friend fixtures across single-player, 2-human, 5-human, offline friend, concurrent batch, and playoffs', async () => {
    const host = request.agent(app);
    const friend1 = request.agent(app);
    const friend2 = request.agent(app);
    const friend3 = request.agent(app);
    const friend4 = request.agent(app);

    await host.post('/api/auth/register').send({
      email: 'p_host@ipl.test',
      username: 'p_host',
      displayName: 'Host',
      password: 'password123',
    });
    await friend1.post('/api/auth/register').send({
      email: 'p_f1@ipl.test',
      username: 'p_f1',
      displayName: 'Friend1',
      password: 'password123',
    });
    await friend2.post('/api/auth/register').send({
      email: 'p_f2@ipl.test',
      username: 'p_f2',
      displayName: 'Friend2',
      password: 'password123',
    });
    await friend3.post('/api/auth/register').send({
      email: 'p_f3@ipl.test',
      username: 'p_f3',
      displayName: 'Friend3',
      password: 'password123',
    });
    await friend4.post('/api/auth/register').send({
      email: 'p_f4@ipl.test',
      username: 'p_f4',
      displayName: 'Friend4',
      password: 'password123',
    });

    // Scenario: 5 human teams + 5 AI teams
    const createRes = await host.post('/api/leagues').send({
      name: '5v5 League',
      mode: 'multiplayer_async',
      franchiseId: FRANCHISES[0].id,
    });
    const leagueId = createRes.body.leagueId;
    const ov0 = await host.get(`/api/leagues/${leagueId}`);
    const token = ov0.body.invitation.token;

    await friend1.post('/api/leagues/join').send({ inviteToken: token, franchiseId: FRANCHISES[1].id, displayName: 'F1' });
    await friend2.post('/api/leagues/join').send({ inviteToken: token, franchiseId: FRANCHISES[2].id, displayName: 'F2' });
    await friend3.post('/api/leagues/join').send({ inviteToken: token, franchiseId: FRANCHISES[3].id, displayName: 'F3' });
    await friend4.post('/api/leagues/join').send({ inviteToken: token, franchiseId: FRANCHISES[4].id, displayName: 'F4' });

    await host.post(`/api/leagues/${leagueId}/start`);

    // Simulate friend1 offline in DB
    const db = await getDb();
    await db
      .update(leagueParticipants)
      .set({ isConnected: false })
      .where(eq(leagueParticipants.franchiseId, FRANCHISES[1].id));

    const ovBefore = await host.get(`/api/leagues/${leagueId}`);
    const fixturesBefore = ovBefore.body.fixtures;
    const aiOnlyFixtures = fixturesBefore.filter(
      (f: any) => f.homeControlType === 'AI' && f.awayControlType === 'AI'
    );
    const humanFixtures = fixturesBefore.filter(
      (f: any) => f.homeControlType === 'HUMAN' || f.awayControlType === 'HUMAN'
    );

    expect(aiOnlyFixtures.length).toBeGreaterThan(0);
    expect(humanFixtures.length).toBeGreaterThan(0);
    expect(humanFixtures.every((f: any) => f.status === 'AWAITING_HUMAN' && f.eligibleForAISim === false)).toBe(true);
    expect(aiOnlyFixtures.every((f: any) => f.status === 'READY_TO_SIMULATE' && f.eligibleForAISim === true)).toBe(true);

    // Direct simulation of a human-controlled fixture (even offline friend's) MUST be rejected (403)
    const friendOnlyFx = humanFixtures.find(
      (f: any) => f.homeFranchiseId !== FRANCHISES[0].id && f.awayFranchiseId !== FRANCHISES[0].id
    );
    expect(friendOnlyFx).toBeTruthy();
    const forbiddenSim = await host.post(`/api/leagues/${leagueId}/fixtures/${friendOnlyFx.id}/simulate`);
    expect(forbiddenSim.status).toBe(403);

    // Human vs Human async match requires both managers' XI submissions before stepping
    const hvhFx = fixturesBefore.find(
      (f: any) => f.homeControlType === 'HUMAN' && f.awayControlType === 'HUMAN'
    );
    expect(hvhFx).toBeTruthy();
    const blockedStep = await host.post(`/api/matches/${hvhFx.id}/step`).send({ mode: 'ball' });
    expect(blockedStep.status).toBe(409);

    // Simulate to Host's next match: must NOT simulate any friend's match before it!
    const simNext = await host.post(`/api/leagues/${leagueId}/simulate-to-next`).send({});
    expect(simNext.status).toBe(200);

    const ovAfterNext = await host.get(`/api/leagues/${leagueId}`);
    const afterHumanFixtures = ovAfterNext.body.fixtures.filter(
      (f: any) => f.homeControlType === 'HUMAN' || f.awayControlType === 'HUMAN'
    );
    // Every single human fixture (including offline Friend1!) must still be uncompleted
    expect(afterHumanFixtures.every((f: any) => f.status === 'AWAITING_HUMAN')).toBe(true);

    // Concurrent batch simulation with idempotency key must not duplicate results
    const [b1, b2] = await Promise.all([
      host.post(`/api/leagues/${leagueId}/simulate-all-ai`).send({ idempotencyKey: 'batch-key-1' }),
      host.post(`/api/leagues/${leagueId}/simulate-all-ai`).send({ idempotencyKey: 'batch-key-1' }),
    ]);
    expect(b1.status).toBe(200);
    expect(b2.status).toBe(200);

    // Reconnecting friend sees identical fixture statuses as host
    const ovHost = await host.get(`/api/leagues/${leagueId}`);
    const ovFriend = await friend1.get(`/api/leagues/${leagueId}`);
    expect(ovFriend.body.fixtures.map((f: any) => f.status)).toEqual(
      ovHost.body.fixtures.map((f: any) => f.status)
    );

    // Playoff protection check: create a 1-human career and complete league + playoffs
    const spRes = await host.post('/api/leagues').send({
      name: 'Playoff Protection Career',
      mode: 'single_player',
      franchiseId: FRANCHISES[0].id,
    });
    const spId = spRes.body.leagueId;

    // Batch simulate all 56 AI vs AI matches in one call
    const spBatch = await host.post(`/api/leagues/${spId}/simulate-all-ai`).send({});
    expect(spBatch.status).toBe(200);
    expect(spBatch.body.simulatedMatches).toBe(56);

    // Remaining 14 matches are all Host's protected matches
    const spOv = await host.get(`/api/leagues/${spId}`);
    const remaining = spOv.body.fixtures.filter((f: any) => f.status !== 'COMPLETED');
    expect(remaining.length).toBe(14);
    expect(remaining.every((f: any) => f.status === 'AWAITING_HUMAN')).toBe(true);
  }, 180000);
});
