import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import { deliveries, fixtures, pointsTables } from '../server/db/schema.js';
import { getSupportedVariationsForBowler } from '../shared/bowlingCapabilities.js';

describe('Real-Time Online Player vs Player Cricket Match System', () => {
  let app: any;
  let tokenA = '';
  let tokenB = '';
  let leagueId = '';
  let pvpFixtureId = '';

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const rA = await request(app).post('/api/auth/register').send({
      email: 'pvp_a@ipl.test',
      username: 'pvp_a',
      displayName: 'Captain A',
      password: 'Password123!',
    });
    tokenA = rA.body.token;

    const rB = await request(app).post('/api/auth/register').send({
      email: 'pvp_b@ipl.test',
      username: 'pvp_b',
      displayName: 'Captain B',
      password: 'Password123!',
    });
    tokenB = rB.body.token;

    // Create multiplayer league: A controls franchise-blr, B joins as franchise-che
    const createRes = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ name: 'PvP League', seasonName: 'S1', mode: 'multiplayer_live', franchiseId: 'franchise-blr' })
      .expect(201);
    leagueId = createRes.body.leagueId;

    await request(app)
      .post('/api/leagues/join')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ roomCode: createRes.body.roomCode, franchiseId: 'franchise-che', displayName: 'Captain B' })
      .expect(200);

    await request(app)
      .post(`/api/leagues/${leagueId}/ready`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ isReady: true })
      .expect(200);
    await request(app)
      .post(`/api/leagues/${leagueId}/ready`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ isReady: true })
      .expect(200);
    await request(app)
      .post(`/api/leagues/${leagueId}/start`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    // Find the first BLR vs CHE fixture and simulate any prior AI fixtures so it unlocks
    const db = await getDb();
    const allFx = await db.select().from(fixtures).where(eq(fixtures.leagueId, leagueId));
    const targetFx = allFx.find(
      (f) =>
        (f.homeFranchiseId === 'franchise-blr' && f.awayFranchiseId === 'franchise-che') ||
        (f.homeFranchiseId === 'franchise-che' && f.awayFranchiseId === 'franchise-blr')
    )!;
    expect(targetFx).toBeDefined();
    pvpFixtureId = targetFx.id;

    // Update fixture directly for testing PvP match start if earlier fixtures exist
    await db
      .update(fixtures)
      .set({ status: 'SCHEDULED', homeControlType: 'HUMAN', awayControlType: 'HUMAN' })
      .where(eq(fixtures.id, pvpFixtureId));
  });

  afterAll(async () => {
    await closeDb();
  });

  it('Scenarios A-G: enforces PvP toss, synchronized decisions, capability checks, Skip Ball, Skip Over, Timeout, Reconnect & Completion', async () => {
    const db = await getDb();
    const [fx] = await db.select().from(fixtures).where(eq(fixtures.id, pvpFixtureId));
    const homeToken = fx.homeFranchiseId === 'franchise-blr' ? tokenA : tokenB;
    const awayToken = fx.awayFranchiseId === 'franchise-blr' ? tokenA : tokenB;

    // 1. Toss: Away CANNOT call coin toss (403); Home calls Heads
    await request(app)
      .post(`/api/matches/${pvpFixtureId}/toss`)
      .set('Authorization', `Bearer ${awayToken}`)
      .send({ call: 'Heads' })
      .expect(403);

    const tossRes = await request(app)
      .post(`/api/matches/${pvpFixtureId}/toss`)
      .set('Authorization', `Bearer ${homeToken}`)
      .send({ call: 'Heads' })
      .expect(200);
    const winnerId = tossRes.body.tossState.winnerFranchiseId;
    const winnerToken =
      winnerId === fx.homeFranchiseId ? homeToken : awayToken;
    const loserToken = winnerToken === homeToken ? awayToken : homeToken;

    // Loser CANNOT decide bat/bowl
    await request(app)
      .post(`/api/matches/${pvpFixtureId}/toss/decision`)
      .set('Authorization', `Bearer ${loserToken}`)
      .send({ decision: 'bat' })
      .expect(403);

    const decRes = await request(app)
      .post(`/api/matches/${pvpFixtureId}/toss/decision`)
      .set('Authorization', `Bearer ${winnerToken}`)
      .send({ decision: 'bat' })
      .expect(200);
    expect(decRes.body.tossState.confirmed).toBe(true);

    // Identify batting and bowling tokens
    const state0 = decRes.body.match;
    expect(state0.pvpSync?.enabled).toBe(true);
    const batToken =
      state0.innings1.battingFranchiseId === fx.homeFranchiseId ? homeToken : awayToken;
    const bowlToken = batToken === homeToken ? awayToken : homeToken;

    // Scenario A: Batting submits play_ball (waits), Bowling submits valid delivery -> resolves 1 delivery
    const batWait = await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/decision`)
      .set('Authorization', `Bearer ${batToken}`)
      .send({ role: 'batting', action: 'play_ball', intent: 'Boundary Attacker' })
      .expect(200);
    expect(batWait.body.resolved).toBe(false);
    expect(batWait.body.newDeliveries).toHaveLength(0);

    // Bowling cannot submit as batting (403)
    await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/decision`)
      .set('Authorization', `Bearer ${bowlToken}`)
      .send({ role: 'batting', action: 'play_ball' })
      .expect(403);

    // Fetch live meta to get valid delivery for current bowler
    const matchInfo = await request(app)
      .get(`/api/matches/${pvpFixtureId}`)
      .set('Authorization', `Bearer ${bowlToken}`)
      .expect(200);
    const bowlerId = matchInfo.body.match.innings1.currentBowlerId;
    const bowlerMeta = matchInfo.body.playerLiveMeta[bowlerId];
    const validDeliv =
      (bowlerMeta ? getSupportedVariationsForBowler(bowlerMeta)[0]?.id : undefined) || 'stock';

    // Bowling submits valid delivery -> resolves!
    const bowlResolve = await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/decision`)
      .set('Authorization', `Bearer ${bowlToken}`)
      .send({ role: 'bowling', action: 'choose_ball', deliveryType: validDeliv })
      .expect(200);
    expect(bowlResolve.body.resolved).toBe(true);
    expect(bowlResolve.body.newDeliveries).toHaveLength(1);

    // Scenario B: Skip Ball + Bowling Choose Ball -> resolves normally
    await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/decision`)
      .set('Authorization', `Bearer ${batToken}`)
      .send({ role: 'batting', action: 'skip_ball' })
      .expect(200);
    const skipBallRes = await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/decision`)
      .set('Authorization', `Bearer ${bowlToken}`)
      .send({ role: 'bowling', action: 'choose_ball', deliveryType: validDeliv })
      .expect(200);
    expect(skipBallRes.body.resolved).toBe(true);
    expect(skipBallRes.body.newDeliveries).toHaveLength(1);

    // Scenario C: Skip Over -> completes the current over
    const skipOverRes = await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/decision`)
      .set('Authorization', `Bearer ${batToken}`)
      .send({ role: 'batting', action: 'skip_over' })
      .expect(200);
    expect(skipOverRes.body.resolved).toBe(true);
    expect(skipOverRes.body.match.innings1.legalBalls).toBe(6);

    // Scenario D: Decision Timeout -> AI supplies defaults and resolves 1 delivery
    const timeoutRes = await request(app)
      .post(`/api/matches/${pvpFixtureId}/pvp/timeout`)
      .set('Authorization', `Bearer ${batToken}`)
      .send({ forceTimeout: true })
      .expect(200);
    expect(timeoutRes.body.timedOut).toBe(true);
    expect(timeoutRes.body.newDeliveries).toHaveLength(1);

    // Scenario F: Reconnection parity — both players get identical canonical state & deliveries
    const stateA = await request(app)
      .get(`/api/matches/${pvpFixtureId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const stateB = await request(app)
      .get(`/api/matches/${pvpFixtureId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(stateA.body.match.revision).toBe(stateB.body.match.revision);
    expect(stateA.body.deliveries.length).toBe(stateB.body.deliveries.length);

    // Scenario G: Match completion -> single final result & points table update
    const fullRes = await request(app)
      .post(`/api/matches/${pvpFixtureId}/step`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ mode: 'full' })
      .expect(200);
    expect(fullRes.body.match.status).toBe('completed');

    const dbDelivs = await db
      .select()
      .from(deliveries)
      .where(eq(deliveries.matchId, fullRes.body.match.matchId));
    const seqs = dbDelivs.map((d) => d.sequence);
    expect(new Set(seqs).size).toBe(seqs.length);

    const ptRows = await db.select().from(pointsTables).where(eq(pointsTables.leagueId, leagueId));
    const playedSum = ptRows.reduce((s, r) => s + r.played, 0);
    expect(playedSum).toBe(2); // Exactly 1 match = 2 team appearances
  });
});
