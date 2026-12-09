import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { generateRandomCoinResult, resolveFairCoinToss } from '../server/engine/toss.js';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, resetDbInstanceForTests } from '../server/db/index.js';

describe('Toss Fairness & Independent Coin Generation', () => {
  it('determines winner strictly by comparing userCall and independent coinResult across all 4 combinations', () => {
    const c1 = resolveFairCoinToss({
      userCall: 'Heads',
      callerFranchiseId: 'franchise-che',
      opponentFranchiseId: 'franchise-mum',
      coinFlip: () => 'Heads',
    });
    expect(c1).toEqual({
      userCall: 'Heads',
      coinResult: 'Heads',
      callerWon: true,
      winnerFranchiseId: 'franchise-che',
    });

    const c2 = resolveFairCoinToss({
      userCall: 'Heads',
      callerFranchiseId: 'franchise-che',
      opponentFranchiseId: 'franchise-mum',
      coinFlip: () => 'Tails',
    });
    expect(c2).toEqual({
      userCall: 'Heads',
      coinResult: 'Tails',
      callerWon: false,
      winnerFranchiseId: 'franchise-mum',
    });

    const c3 = resolveFairCoinToss({
      userCall: 'Tails',
      callerFranchiseId: 'franchise-che',
      opponentFranchiseId: 'franchise-mum',
      coinFlip: () => 'Heads',
    });
    expect(c3).toEqual({
      userCall: 'Tails',
      coinResult: 'Heads',
      callerWon: false,
      winnerFranchiseId: 'franchise-mum',
    });

    const c4 = resolveFairCoinToss({
      userCall: 'Tails',
      callerFranchiseId: 'franchise-che',
      opponentFranchiseId: 'franchise-mum',
      coinFlip: () => 'Tails',
    });
    expect(c4).toEqual({
      userCall: 'Tails',
      coinResult: 'Tails',
      callerWon: true,
      winnerFranchiseId: 'franchise-che',
    });
  });

  it('produces ~50/50 Heads and Tails independently of user call across 2000 trials', () => {
    let headsCount = 0;
    let tailsCount = 0;
    for (let i = 0; i < 2000; i++) {
      const r = generateRandomCoinResult();
      if (r === 'Heads') headsCount++;
      else tailsCount++;
    }
    expect(headsCount).toBeGreaterThan(880);
    expect(headsCount).toBeLessThan(1120);
    expect(tailsCount).toBeGreaterThan(880);
    expect(tailsCount).toBeLessThan(1120);

    // Neither Heads nor Tails guarantees a win or loss
    let headsWins = 0;
    let tailsWins = 0;
    for (let i = 0; i < 200; i++) {
      if (
        resolveFairCoinToss({
          userCall: 'Heads',
          callerFranchiseId: 'A',
          opponentFranchiseId: 'B',
        }).callerWon
      ) {
        headsWins++;
      }
      if (
        resolveFairCoinToss({
          userCall: 'Tails',
          callerFranchiseId: 'A',
          opponentFranchiseId: 'B',
        }).callerWon
      ) {
        tailsWins++;
      }
    }
    expect(headsWins).toBeGreaterThan(0);
    expect(headsWins).toBeLessThan(200);
    expect(tailsWins).toBeGreaterThan(0);
    expect(tailsWins).toBeLessThan(200);
  });

  describe('API Idempotency & Authority', () => {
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

    it('prevents duplicate toss execution on repeated or concurrent calls', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        email: 'toss_tester@test.local',
        username: 'toss_tester',
        displayName: 'Toss Tester',
        password: 'Password123!',
      });
      const token = reg.body.token;
      const lgRes = await request(app)
        .post('/api/leagues')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Toss Test League',
          seasonName: 'IPL 2027',
          mode: 'single_player',
          franchiseId: 'franchise-che',
          displayName: 'Toss Tester',
        });
      const leagueId = lgRes.body.leagueId;
      const ov = await request(app)
        .get(`/api/leagues/${leagueId}`)
        .set('Authorization', `Bearer ${token}`);
      const fx = ov.body.fixtures.find(
        (f: any) => f.homeFranchiseId === 'franchise-che' || f.awayFranchiseId === 'franchise-che'
      );

      const [r1, r2] = await Promise.all([
        request(app)
          .post(`/api/matches/${fx.id}/toss`)
          .set('Authorization', `Bearer ${token}`)
          .send({ call: 'Heads' }),
        request(app)
          .post(`/api/matches/${fx.id}/toss`)
          .set('Authorization', `Bearer ${token}`)
          .send({ call: 'Tails' }),
      ]);
      expect(r1.status).toBe(200);
      expect(r2.status).toBe(200);
      expect(r1.body.tossState.coinResult).toBe(r2.body.tossState.coinResult);
      expect(r1.body.tossState.winnerFranchiseId).toBe(r2.body.tossState.winnerFranchiseId);
      expect(r1.body.idempotent || r2.body.idempotent).toBe(true);
    });
  });
});
