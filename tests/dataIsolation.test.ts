import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import {
  fixtures,
  leagues,
  playerAttributes,
  players,
  playerTrainingLogs,
  seasonHistory,
  squadPlayers,
} from '../server/db/schema.js';
import { getSquadPlayersForFranchise } from '../server/services/leagueService.js';
import { applyTrainingSession } from '../server/services/trainingService.js';
import { BATTING_PROGRAMMES } from '../shared/formAndTraining.js';

describe('Database Data Isolation — Account, League, Season & Player Progression', () => {
  let app: any;
  let user1Token = '';
  let user2Token = '';

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const r1 = await request(app).post('/api/auth/register').send({
      email: 'iso1@ipl.test',
      username: 'iso1',
      displayName: 'Manager One',
      password: 'Password123!',
    });
    user1Token = r1.body.token;

    const r2 = await request(app).post('/api/auth/register').send({
      email: 'iso2@ipl.test',
      username: 'iso2',
      displayName: 'Manager Two',
      password: 'Password123!',
    });
    user2Token = r2.body.token;
  });

  afterAll(async () => {
    await closeDb();
  });

  it('Tests 1, 2 & 6: isolates leagues, trains League A player without mutating League B or Global Master', async () => {
    const db = await getDb();

    // Create League A (franchise-che) and League B (franchise-che) under the same account
    const resA = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ name: 'League A', seasonName: 'Season 1', mode: 'single_player', franchiseId: 'franchise-che' });
    expect(resA.status).toBe(201);
    const leagueA = resA.body.leagueId;

    const resB = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ name: 'League B', seasonName: 'Season 1', mode: 'single_player', franchiseId: 'franchise-che' });
    expect(resB.status).toBe(201);
    const leagueB = resB.body.leagueId;

    const sqA = await getSquadPlayersForFranchise(leagueA, 'franchise-che');
    const sqB = await getSquadPlayersForFranchise(leagueB, 'franchise-che');
    expect(sqA.squadId).not.toBe(sqB.squadId);

    const targetBatter = sqA.players.find((p) => p.role.includes('Batter'))!;
    expect(targetBatter).toBeDefined();

    // Snapshot Global Master attributes before training
    const [globalBefore] = await db
      .select()
      .from(playerAttributes)
      .where(eq(playerAttributes.playerId, targetBatter.id));
    const [masterPlayerBefore] = await db
      .select()
      .from(players)
      .where(eq(players.id, targetBatter.id));

    // Train targetBatter in League A across multiple sessions
    const fxA = await db.select().from(fixtures).where(eq(fixtures.leagueId, leagueA));
    const batProg = BATTING_PROGRAMMES[0];
    let expectedSkillVal = globalBefore[batProg.bonusSkill as keyof typeof globalBefore] as number;
    for (let i = 0; i < 6; i++) {
      const fx = fxA[i];
      const trainRes = await applyTrainingSession({
        leagueId: leagueA,
        fixtureId: fx.id,
        franchiseId: 'franchise-che',
        selections: [
          {
            playerId: targetBatter.id,
            category: 'batting',
            programme: batProg.id,
            intensity: 'intensive',
          },
        ],
      });
      const sel = trainRes.session.selections[0];
      if (typeof sel.newValue === 'number') expectedSkillVal = sel.newValue;
    }

    const sqAAfter = await getSquadPlayersForFranchise(leagueA, 'franchise-che');
    const sqBAfter = await getSquadPlayersForFranchise(leagueB, 'franchise-che');
    const pA = sqAAfter.players.find((p) => p.id === targetBatter.id)!;
    const pB = sqBAfter.players.find((p) => p.id === targetBatter.id)!;

    // Verify Global Master is 100% untouched
    const [globalAfter] = await db
      .select()
      .from(playerAttributes)
      .where(eq(playerAttributes.playerId, targetBatter.id));
    const [masterPlayerAfter] = await db
      .select()
      .from(players)
      .where(eq(players.id, targetBatter.id));

    expect(globalAfter).toEqual(globalBefore);
    expect(masterPlayerAfter).toEqual(masterPlayerBefore);

    // Verify League B is 100% untouched
    const skillKey = batProg.bonusSkill as keyof typeof pB.attributes;
    expect(pB.attributes[skillKey]).toBe(globalBefore[skillKey]);
    expect((pB.trainingHistory ?? []).length).toBe(0);

    // Verify League A recorded training logs and isolated progression
    const logsA = await db
      .select()
      .from(playerTrainingLogs)
      .where(eq(playerTrainingLogs.leagueId, leagueA));
    expect(logsA.length).toBe(6);
    expect(pA.attributes[skillKey]).toBe(expectedSkillVal);
    expect((pA.trainingHistory ?? []).length).toBe(6);

    // Verify fixtures and points tables are separate
    const fxB = await db.select().from(fixtures).where(eq(fixtures.leagueId, leagueB));
    expect(fxA.every((f) => f.leagueId === leagueA)).toBe(true);
    expect(fxB.every((f) => f.leagueId === leagueB)).toBe(true);
    expect(fxA[0].id).not.toBe(fxB[0].id);
  });

  it('Tests 3 & 4: aggregates account-wide Dashboard without duplicates and isolates Season History & ownership', async () => {
    const db = await getDb();

    // User 2 creates a private league and completes a season
    const u2Res = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'User2 Private League', seasonName: 'U2 Season 1', mode: 'single_player', franchiseId: 'franchise-mum' });
    expect(u2Res.status).toBe(201);
    const u2LeagueId = u2Res.body.leagueId;

    await db.insert(seasonHistory).values({
      id: 'sh_u2_priv',
      leagueId: u2LeagueId,
      seasonName: 'U2 Season 1',
      championFranchiseId: 'franchise-mum',
      runnerUpFranchiseId: 'franchise-che',
      summary: { finalResult: 'MI won' },
    });

    // User 1 must NOT be able to access User 2's private league or season history
    const forbiddenLeague = await request(app)
      .get(`/api/leagues/${u2LeagueId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(forbiddenLeague.status).toBe(403);

    const u1History = await request(app)
      .get('/api/leagues/history/all')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(u1History.status).toBe(200);
    expect(u1History.body.history.some((h: any) => h.leagueId === u2LeagueId)).toBe(false);

    // User 1 checks Dashboard aggregation
    const dashRes = await request(app)
      .get('/api/leagues/dashboard')
      .set('Authorization', `Bearer ${user1Token}`);
    expect(dashRes.status).toBe(200);
    expect(dashRes.body.totalLeaguesParticipated).toBeGreaterThanOrEqual(2);
    expect(dashRes.body.playerDevelopment.totalTrainingLogs).toBe(6);
    expect(dashRes.body.historicalSummaries.some((h: any) => h.leagueId === u2LeagueId)).toBe(false);
  });

  it('Test 5: isolates two independent multiplayer leagues while allowing authorized participants', async () => {
    const mp1 = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${user1Token}`)
      .send({ name: 'MP League 1', seasonName: 'MP S1', mode: 'multiplayer_async', franchiseId: 'franchise-blr' });
    expect(mp1.status).toBe(201);

    const mp2 = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ name: 'MP League 2', seasonName: 'MP S1', mode: 'multiplayer_async', franchiseId: 'franchise-blr' });
    expect(mp2.status).toBe(201);

    // User 2 joins MP League 1 as 'franchise-mum'
    const joinRes = await request(app)
      .post('/api/leagues/join')
      .set('Authorization', `Bearer ${user2Token}`)
      .send({ roomCode: mp1.body.roomCode, franchiseId: 'franchise-mum', displayName: 'Manager Two' });
    expect(joinRes.status).toBe(200);

    // User 2 CAN access MP League 1 (authorized participant)
    const mp1View = await request(app)
      .get(`/api/leagues/${mp1.body.leagueId}`)
      .set('Authorization', `Bearer ${user2Token}`);
    expect(mp1View.status).toBe(200);

    // User 1 CANNOT access MP League 2 (not a participant)
    const mp2ViewByU1 = await request(app)
      .get(`/api/leagues/${mp2.body.leagueId}`)
      .set('Authorization', `Bearer ${user1Token}`);
    expect(mp2ViewByU1.status).toBe(403);
  });
});
