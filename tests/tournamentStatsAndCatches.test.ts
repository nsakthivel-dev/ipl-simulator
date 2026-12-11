import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq, and } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import {
  battingScorecards,
  bowlingScorecards,
  deliveries,
  fieldingEvents,
  fixtures,
  innings,
  matches,
  playerSeasonStats,
} from '../server/db/schema.js';
import { stepMatch } from '../server/services/matchService.js';
import { FRANCHISES } from '../shared/franchises.js';

describe('Tournament Statistics, Catch Recording & Full Match Reconciliation', () => {
  let app: any;
  let cookie = '';
  let leagueId = '';

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const reg = await request(app).post('/api/auth/register').send({
      email: 'stats_tester@ipl.test',
      username: 'statstester',
      displayName: 'Stats Tester',
      password: 'Password123!',
    });
    const sc = reg.headers['set-cookie'];
    cookie = Array.isArray(sc) ? sc[0].split(';')[0] : '';

    const lgRes = await request(app)
      .post('/api/leagues')
      .set('Cookie', cookie)
      .send({
        name: 'Stats & Catch Verification League',
        mode: 'single_player',
        franchiseId: FRANCHISES[0].id,
      });
    if (lgRes.status !== 201) {
      throw new Error(`Create league failed (${lgRes.status}): ${JSON.stringify(lgRes.body)}`);
    }
    expect(lgRes.status).toBe(201);
    leagueId = lgRes.body.leagueId;
  });

  afterAll(async () => {
    await closeDb();
  });

  it('records catches, c&b, stumpings, run-outs, reconciles scorecards with deliveries, and survives restart', async () => {
    const db = await getDb();
    const fxRows = await db
      .select()
      .from(fixtures)
      .where(eq(fixtures.leagueId, leagueId));
    expect(fxRows.length).toBeGreaterThan(2);

    // Simulate Match 1 & Match 2 using the actual match engine
    const fx1 = fxRows.find((f) => f.matchNumber === 1)!;
    const fx2 = fxRows.find((f) => f.matchNumber === 2)!;

    const sim1 = await stepMatch(fx1.id, 'full');
    expect(sim1.state.status).toBe('completed');
    const sim2 = await stepMatch(fx2.id, 'full');
    expect(sim2.state.status).toBe('completed');

    // Reconcile deliveries, innings, fieldingEvents, and playerSeasonStats for Match 1 & Match 2
    const mRows = await db
      .select()
      .from(matches)
      .where(eq(matches.leagueId, leagueId));
    expect(mRows.filter((m) => m.status === 'completed')).toHaveLength(2);

    let expectedTotalCatches = 0;
    let expectedTotalStumpings = 0;
    let expectedTotalRunOuts = 0;
    let expectedTotalRuns = 0;
    let expectedTotalWickets = 0;

    for (const m of mRows) {
      const innList = await db.select().from(innings).where(eq(innings.matchId, m.id));
      const delList = await db.select().from(deliveries).where(eq(deliveries.matchId, m.id));
      const feList = await db.select().from(fieldingEvents).where(eq(fieldingEvents.matchId, m.id));

      for (const inn of innList) {
        const innDels = delList.filter((d) => d.inningsNumber === inn.inningsNumber);
        const delRuns = innDels.reduce((s, d) => s + d.runsBatter + d.runsExtras, 0);
        const delWkts = innDels.filter((d) => d.isWicket).length;
        expect(inn.runs).toBe(delRuns);
        expect(inn.wickets).toBe(delWkts);
        expectedTotalRuns += inn.runs;
        expectedTotalWickets += inn.wickets;

        const batCards = await db
          .select()
          .from(battingScorecards)
          .where(and(eq(battingScorecards.matchId, m.id), eq(battingScorecards.inningsNumber, inn.inningsNumber)));
        const cardRuns = batCards.reduce((s, b) => s + b.runs, 0);
        const delBatRuns = innDels.reduce((s, d) => s + d.runsBatter, 0);
        expect(cardRuns).toBe(delBatRuns);

        const bowlCards = await db
          .select()
          .from(bowlingScorecards)
          .where(and(eq(bowlingScorecards.matchId, m.id), eq(bowlingScorecards.inningsNumber, inn.inningsNumber)));
        const bowlWkts = bowlCards.reduce((s, bw) => s + bw.wickets, 0);
        const nonRunOutWkts = innDels.filter((d) => d.isWicket && d.dismissalType !== 'Run out').length;
        expect(bowlWkts).toBe(nonRunOutWkts);
      }

      // Every Caught / Caught & Bowled / Stumped / Run out delivery must have a matching fielding_event
      const caughtDels = delList.filter(
        (d) => d.isWicket && (d.dismissalType === 'Caught' || d.dismissalType === 'Caught & Bowled')
      );
      const stumpedDels = delList.filter((d) => d.isWicket && d.dismissalType === 'Stumped');
      const runOutDels = delList.filter((d) => d.isWicket && d.dismissalType === 'Run out');

      const catchFe = feList.filter((f) => f.eventType === 'CATCH' || f.eventType === 'CAUGHT_AND_BOWLED');
      const stumpFe = feList.filter((f) => f.eventType === 'STUMPING');
      const roFe = feList.filter((f) => f.eventType === 'RUN_OUT' || f.eventType === 'DIRECT_HIT_RUN_OUT');

      expect(catchFe.length).toBe(caughtDels.length);
      expect(stumpFe.length).toBe(stumpedDels.length);
      expect(roFe.length).toBe(runOutDels.length);

      // No dismissed batter credited as fielder
      for (const fe of feList) {
        expect(fe.fielderPlayerId).not.toBe(fe.dismissedPlayerId);
      }

      expectedTotalCatches += catchFe.length;
      expectedTotalStumpings += stumpFe.length;
      expectedTotalRunOuts += roFe.length;
    }

    // Verify playerSeasonStats sums match persisted fielding events
    const pssRows = await db
      .select()
      .from(playerSeasonStats)
      .where(eq(playerSeasonStats.leagueId, leagueId));
    const sumCatches = pssRows.reduce((s, p) => s + p.catches, 0);
    const sumStumpings = pssRows.reduce((s, p) => s + p.stumpings, 0);
    const sumRunOuts = pssRows.reduce((s, p) => s + p.runOuts, 0);

    expect(sumCatches).toBe(expectedTotalCatches);
    expect(sumStumpings).toBe(expectedTotalStumpings);
    expect(sumRunOuts).toBe(expectedTotalRunOuts);

    // Verify GET /api/leagues/:leagueId/tournament-stats returns exact persisted totals
    const apiRes = await request(app)
      .get(`/api/leagues/${leagueId}/tournament-stats`)
      .set('Cookie', cookie);
    expect(apiRes.status).toBe(200);
    expect(apiRes.body.hero.matchesCompleted).toBe(2);
    expect(apiRes.body.overview.totalRuns).toBe(expectedTotalRuns);
    expect(apiRes.body.overview.totalWickets).toBe(expectedTotalWickets);
    expect(apiRes.body.overview.totalCatches).toBe(expectedTotalCatches);
    expect(apiRes.body.fieldingRecords.totalCatches).toBe(expectedTotalCatches);
    expect(apiRes.body.fieldingRecords.totalStumpings).toBe(expectedTotalStumpings);
    expect(apiRes.body.fieldingRecords.totalRunOuts).toBe(expectedTotalRunOuts);

    // Verify GET /api/matches/:fixtureId works fast for AI vs AI completed matches (even when user's franchise isn't playing)
    const aiOnlyFx = fxRows.find(
      (f) =>
        (f.id === fx1.id || f.id === fx2.id) &&
        f.homeFranchiseId !== FRANCHISES[0].id &&
        f.awayFranchiseId !== FRANCHISES[0].id
    ) ?? fx2;
    const t0 = performance.now();
    const matchRes = await request(app)
      .get(`/api/matches/${aiOnlyFx.id}`)
      .set('Cookie', cookie);
    const elapsedMs = performance.now() - t0;
    expect(matchRes.status).toBe(200);
    expect(matchRes.body.match?.status).toBe('completed');
    expect(matchRes.body.deliveries?.length).toBeGreaterThan(0);
    expect(elapsedMs).toBeLessThan(1000);

    // Simulate backend restart / idempotent migration re-run -> stats must remain identical
    await initializeDatabase();
    const apiResAfterRestart = await request(app)
      .get(`/api/leagues/${leagueId}/tournament-stats`)
      .set('Cookie', cookie);
    expect(apiResAfterRestart.status).toBe(200);
    expect(apiResAfterRestart.body.overview.totalCatches).toBe(expectedTotalCatches);
    expect(apiResAfterRestart.body.overview.totalRuns).toBe(expectedTotalRuns);
  });
});
