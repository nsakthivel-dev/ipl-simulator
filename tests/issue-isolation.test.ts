import { describe, expect, it, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import * as schema from '../server/db/schema.js';
import {
  getFranchiseHallOfFame,
  invalidateFranchiseHistoryCache,
} from '../server/services/franchiseHistoryService.js';

let app: ReturnType<typeof createApp>;
const LEAGUE_S1 = 'league-isolation-s1';
const LEAGUE_S2 = 'league-isolation-s2';
const FX_CSK_RCB = 'fx-csk-vs-rcb';

async function registerAndLogin(username: string, email: string, displayName: string): Promise<string> {
  const res = await request(app).post('/api/auth/register').send({
    username,
    email,
    displayName,
    password: 'Password123!',
  });
  return res.body.token as string;
}

describe('Multiplayer Match Access Isolation & My Franchise Season Isolation', () => {
  let tokenA = '';
  let tokenB = '';

  beforeAll(async () => {
    process.env.USE_PGLITE = 'true';
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    tokenA = await registerAndLogin('csk_mgr_iso', 'csk_iso@example.com', 'CSK Manager');
    tokenB = await registerAndLogin('mi_mgr_iso', 'mi_iso@example.com', 'MI Manager');

    const db = await getDb();
    const [userA] = await db.select().from(schema.users).where(eq(schema.users.email, 'csk_iso@example.com'));
    const [userB] = await db.select().from(schema.users).where(eq(schema.users.email, 'mi_iso@example.com'));
    const uidA = userA.id;
    const uidB = userB.id;

    const allPlayers = await db.select().from(schema.players).limit(2);
    const p1 = allPlayers[0];
    const p2 = allPlayers[1];

    await db.insert(schema.leagues).values([
      {
        id: LEAGUE_S1,
        name: 'Test Isolation League',
        mode: 'multiplayer',
        hostUserId: uidA,
        roomCode: 'ISO-S1',
        seasonName: 'Season 1',
        status: 'COMPLETED',
        rules: {} as any,
      },
      {
        id: LEAGUE_S2,
        name: 'Test Isolation League',
        mode: 'multiplayer',
        hostUserId: uidA,
        roomCode: 'ISO-S2',
        seasonName: 'Season 2',
        status: 'ACTIVE',
        rules: {} as any,
      },
    ]);

    const seededFranchises = await db.select().from(schema.franchises).limit(3);
    const fCsk = seededFranchises[0].id;
    const fMi = seededFranchises[1].id;
    const fRcb = seededFranchises[2].id;
    (globalThis as any).__isoFc = fCsk;

    await db.insert(schema.leagueParticipants).values([
      { id: 'lp-iso-s1-a', leagueId: LEAGUE_S1, userId: uidA, franchiseId: fCsk, isAI: false, displayName: 'CSK Mgr' },
      { id: 'lp-iso-s2-a', leagueId: LEAGUE_S2, userId: uidA, franchiseId: fCsk, isAI: false, displayName: 'CSK Mgr' },
      { id: 'lp-iso-s2-b', leagueId: LEAGUE_S2, userId: uidB, franchiseId: fMi, isAI: false, displayName: 'MI Mgr' },
      { id: 'lp-iso-s2-rcb', leagueId: LEAGUE_S2, userId: null, franchiseId: fRcb, isAI: true, displayName: 'RCB AI' },
    ]);

    await db.insert(schema.fixtures).values({
      id: FX_CSK_RCB,
      leagueId: LEAGUE_S2,
      matchNumber: 1,
      homeFranchiseId: fCsk,
      awayFranchiseId: fRcb,
      venue: 'Chepauk',
      scheduledLabel: 'Match 1',
      status: 'SCHEDULED',
    });

    await db.insert(schema.squads).values([
      { id: 'sq-iso-s2-csk', leagueId: LEAGUE_S2, franchiseId: fCsk },
      { id: 'sq-iso-s2-rcb', leagueId: LEAGUE_S2, franchiseId: fRcb },
    ]);

    await db.insert(schema.pointsTables).values([
      { id: 'pt-iso-s1-csk', leagueId: LEAGUE_S1, franchiseId: fCsk, played: 14, won: 10, lost: 4, points: 20, nrr: 0.85 },
      { id: 'pt-iso-s2-csk', leagueId: LEAGUE_S2, franchiseId: fCsk, played: 2, won: 1, lost: 1, points: 2, nrr: 0.12 },
    ]);

    await db.insert(schema.playerSeasonStats).values([
      { id: 'pss-iso-s1-1', leagueId: LEAGUE_S1, playerId: p1.id, franchiseId: fCsk, matches: 14, inningsBatted: 14, runs: 620, ballsFaced: 430, notOuts: 2, highestScore: 108 },
      { id: 'pss-iso-s2-1', leagueId: LEAGUE_S2, playerId: p2.id, franchiseId: fCsk, matches: 2, inningsBatted: 2, runs: 85, ballsFaced: 60, notOuts: 0, highestScore: 52 },
    ]);

    await db.insert(schema.auctionGameIntegrations).values([
      {
        id: 'int-iso-s1',
        auctionResultId: 'ar-iso-1',
        auctionRoomId: 'rm-iso-1',
        auctionMode: 'multiplayer',
        hostAuctionUserId: uidA,
        cricketLeagueId: LEAGUE_S1,
        importStatus: 'completed',
      },
      {
        id: 'int-iso-s2',
        auctionResultId: 'ar-iso-2',
        auctionRoomId: 'rm-iso-2',
        auctionMode: 'multiplayer',
        hostAuctionUserId: uidA,
        cricketLeagueId: LEAGUE_S2,
        importStatus: 'completed',
      },
    ]);

    await db.insert(schema.auctionSquadImports).values([
      {
        id: 'imp-iso-s1-1',
        integrationId: 'int-iso-s1',
        auctionResultId: 'ar-iso-1',
        franchiseId: fCsk,
        playerId: p1.id,
        externalPlayerId: p1.externalPlayerId || p1.id,
        playerName: p1.name,
        playerRole: p1.role,
        nationality: p1.nationality,
        purchaseType: 'PURCHASED',
        purchasePriceLakh: 2400,
        originalSourceData: {} as any,
      },
      {
        id: 'imp-iso-s2-1',
        integrationId: 'int-iso-s2',
        auctionResultId: 'ar-iso-2',
        franchiseId: fCsk,
        playerId: p2.id,
        externalPlayerId: p2.externalPlayerId || p2.id,
        playerName: p2.name,
        playerRole: p2.role,
        nationality: p2.nationality,
        purchaseType: 'PURCHASED',
        purchasePriceLakh: 1600,
        originalSourceData: {} as any,
      },
    ]);
  });

  afterAll(async () => {
    await closeDb();
  });

  it('Issue 1: allows CSK (Human) into CSK vs RCB prep & match, denies MI (Human) in same league', async () => {
    const cskPrep = await request(app)
      .get(`/api/leagues/${LEAGUE_S2}/fixtures/${FX_CSK_RCB}/prep`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(cskPrep.status).toBe(200);
    expect(cskPrep.body.fixture.id).toBe(FX_CSK_RCB);

    const miPrep = await request(app)
      .get(`/api/leagues/${LEAGUE_S2}/fixtures/${FX_CSK_RCB}/prep`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(miPrep.status).toBe(403);
    expect(miPrep.body.error).toContain('does not belong to your franchise');

    const miPitch = await request(app)
      .post(`/api/leagues/${LEAGUE_S2}/fixtures/${FX_CSK_RCB}/prep/pitch`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ pitchType: 'balanced' });
    expect(miPitch.status).toBe(403);

    const miMatchGet = await request(app)
      .get(`/api/matches/${FX_CSK_RCB}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(miMatchGet.status).toBe(403);

    const miTossGet = await request(app)
      .get(`/api/matches/${FX_CSK_RCB}/toss`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(miTossGet.status).toBe(403);

    const miTossPost = await request(app)
      .post(`/api/matches/${FX_CSK_RCB}/toss`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ call: 'Heads' });
    expect(miTossPost.status).toBe(403);

    // MI can still access its own league overview
    const miOverview = await request(app)
      .get(`/api/leagues/${LEAGUE_S2}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(miOverview.status).toBe(200);
  });

  it('Issue 2: isolates My Franchise statistics strictly to the active season and cache key', async () => {
    invalidateFranchiseHistoryCache();
    const fCsk = (globalThis as any).__isoFc as string;
    const s2 = await getFranchiseHallOfFame({
      leagueId: LEAGUE_S2,
      franchiseId: fCsk,
      scope: 'current_season',
    });
    expect(s2.scope).toBe('current_season');
    expect(s2.currentStanding?.played).toBe(2);
    expect(s2.currentStanding?.won).toBe(1);
    expect(s2.topExpensiveSignings.length).toBe(1);
    expect(s2.topExpensiveSignings[0]?.purchasePriceLakh).toBe(1600);
    expect(s2.topBattingLegends[0]?.runs).toBe(85);
    expect(s2.cacheKey).toContain(`my-franchise:${LEAGUE_S2}:`);
    expect(s2.cacheKey).toContain(`${fCsk}:current_season`);

    // Season 1 query has its own isolated cache & stats
    const s1 = await getFranchiseHallOfFame({
      leagueId: LEAGUE_S2,
      franchiseId: fCsk,
      scope: 'current_season',
      seasonLeagueId: LEAGUE_S1,
    });
    expect(s1.currentStanding?.played).toBe(14);
    expect(s1.topExpensiveSignings.length).toBe(1);
    expect(s1.topExpensiveSignings[0]?.purchasePriceLakh).toBe(2400);
    expect(s1.topBattingLegends[0]?.runs).toBe(620);
    expect(s1.cacheKey).toContain(`my-franchise:${LEAGUE_S1}:`);
    expect(s1.cacheKey).toContain(`${fCsk}:current_season`);
  });
});
