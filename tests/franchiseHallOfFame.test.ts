import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { FRANCHISES } from '../shared/franchises.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { playerSeasonStats } from '../server/db/schema.js';
import { and, eq } from 'drizzle-orm';

describe('Franchise Identity, All-Time Records & Hall of Fame API', () => {
  let app: ReturnType<typeof createApp>;
  const apiKey = process.env.AUCTION_IMPORT_API_KEY || 'dev-auction-import-secret-key';

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await ensureSeeded();
    app = createApp();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('ranks top 5 expensive auction acquisitions (excluding retained), batting averages, and bowling economies accurately', async () => {
    const snapshotId = 'solo-hof-test-01';
    const franchisesPayload = FRANCHISES.map((f, fIdx) => {
      const fPlayers = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id).slice(0, 15);
      return {
        franchiseCode: f.code,
        name: f.name,
        purseTotalCr: 120,
        purseSpentCr: 95,
        purseRemainingCr: 25,
        squadSize: fPlayers.length,
        overseasCount: fPlayers.filter((p) => p.isOverseas).length,
        players: fPlayers.map((p, idx) => ({
          id: p.externalPlayerId,
          name: p.name,
          role: p.role,
          nationality: p.nationality,
          isOverseas: p.isOverseas,
          // Retained player at idx 0 has 18 Cr, must NOT appear in expensive auction purchases
          priceCr: fIdx === 0 && idx === 0 ? 18 : fIdx === 0 && idx <= 6 ? 16 - idx : 3.0,
          purchaseType: idx === 0 ? ('RETAINED' as const) : ('PURCHASED' as const),
          battingHand: p.battingHand,
          bowlingStyle: p.bowlingStyle,
          age: p.age,
          photoPath: p.portraitUrl,
        })),
      };
    });

    const launchRes = await request(app)
      .post('/api/auction/launch-league')
      .set('x-auction-api-key', apiKey)
      .send({
        auctionRoomId: snapshotId,
        auctionResultId: snapshotId,
        snapshotId,
        roomCode: 'HOF01',
        seasonName: 'TATA IPL 2027',
        auctionMode: 'solo',
        hostUserId: 'solo-user',
        participants: [
          { auctionUserId: 'solo-user', displayName: 'HOF Tester', franchiseCode: 'CHE', isHost: true },
        ],
        bots: FRANCHISES.filter((f) => f.code !== 'CHE').map((f) => ({ franchiseCode: f.code })),
        franchises: franchisesPayload,
      });
    expect(launchRes.status).toBe(201);
    const leagueId = launchRes.body.leagueId;

    const reg = await request(app).post('/api/auth/register').send({
      email: 'hof_tester@test.local',
      username: 'hof_tester',
      displayName: 'HOF Tester',
      password: 'Password123!',
    });
    const token = reg.body.token;
    await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${token}`)
      .send({ inviteToken: launchRes.body.participantInvites[0].inviteToken });

    // Seed realistic match stats for CHE players in playerSeasonStats to verify batting avg & bowling econ ranking
    const db = await getDb();
    const cheStats = await db
      .select()
      .from(playerSeasonStats)
      .where(and(eq(playerSeasonStats.leagueId, leagueId), eq(playerSeasonStats.franchiseId, 'franchise-che')));

    // Give player 1 (5 innings, 1 not out -> avg 62.5) and player 2 (1 innings -> excluded by min 3 innings threshold)
    await db
      .update(playerSeasonStats)
      .set({ matches: 5, inningsBatted: 5, notOuts: 1, runs: 250, ballsFaced: 170, highestScore: 88 })
      .where(eq(playerSeasonStats.id, cheStats[0].id));
    await db
      .update(playerSeasonStats)
      .set({ matches: 1, inningsBatted: 1, notOuts: 0, runs: 95, ballsFaced: 45, highestScore: 95 })
      .where(eq(playerSeasonStats.id, cheStats[1].id));
    await db
      .update(playerSeasonStats)
      .set({ matches: 5, inningsBatted: 5, notOuts: 0, runs: 190, ballsFaced: 140, highestScore: 71 })
      .where(eq(playerSeasonStats.id, cheStats[2].id));

    // Give bowler 1 (36 balls, 33 runs -> econ 5.5) and bowler 2 (6 balls, 2 runs -> excluded by min 4.0 ov threshold)
    await db
      .update(playerSeasonStats)
      .set({ matches: 5, ballsBowled: 36, runsConceded: 33, wickets: 6, bestBowlingWickets: 3, bestBowlingRuns: 18 })
      .where(eq(playerSeasonStats.id, cheStats[3].id));
    await db
      .update(playerSeasonStats)
      .set({ matches: 1, ballsBowled: 6, runsConceded: 2, wickets: 1, bestBowlingWickets: 1, bestBowlingRuns: 2 })
      .where(eq(playerSeasonStats.id, cheStats[4].id));

    const hofRes = await request(app)
      .get(`/api/leagues/${leagueId}/franchise/franchise-che/hall-of-fame?scope=all_time`)
      .set('Authorization', `Bearer ${token}`);
    expect(hofRes.status).toBe(200);

    // Top expensive signing must be 15 Cr (1500 L), NOT the 18 Cr retained player
    expect(hofRes.body.topExpensiveSignings).toHaveLength(5);
    expect(hofRes.body.topExpensiveSignings[0].purchasePriceLakh).toBe(1500);
    const retainedName = franchisesPayload[0].players[0].name;
    expect(hofRes.body.allExpensiveSignings.some((s: any) => s.name === retainedName)).toBe(false);

    // Batting leaderboard: cheStats[0] (avg 62.5) ranks #1, cheStats[1] (1 innings) excluded
    expect(hofRes.body.topBattingLegends[0].playerId).toBe(cheStats[0].playerId);
    expect(hofRes.body.topBattingLegends[0].average).toBe(62.5);
    expect(hofRes.body.fullBattingLeaderboard.some((b: any) => b.playerId === cheStats[1].playerId)).toBe(false);

    // Bowling leaderboard: cheStats[3] (econ 5.5) ranks #1, cheStats[4] (1.0 ov) excluded
    expect(hofRes.body.topBowlingLegends[0].playerId).toBe(cheStats[3].playerId);
    expect(hofRes.body.topBowlingLegends[0].economy).toBe(5.5);
    expect(hofRes.body.fullBowlingLeaderboard.some((b: any) => b.playerId === cheStats[4].playerId)).toBe(false);
  });
});
