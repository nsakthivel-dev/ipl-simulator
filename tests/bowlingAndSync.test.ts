import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RETAINED_SQUADS_DATASET } from '../server/data/rosterData.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { validateBowlerEligibility } from '../server/engine/bowlingEligibility.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import {
  createInitialMatchState,
  simulateFullMatch,
  simulateInnings,
  simulateNextBall,
  simulateOver,
} from '../server/engine/matchEngine.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { ensureSeeded } from '../server/db/seed.js';
import { createLeague } from '../server/services/leagueService.js';
import { stepMatch, updateLiveTactics } from '../server/services/matchService.js';
import { fixtures, users } from '../server/db/schema.js';
import { eq } from 'drizzle-orm';
import { reconcileDeliveries } from '../shared/deliveryFeed.js';
import { DEFAULT_COMPETITION_RULES, type DeliveryRecord, type PlayerSummary } from '../shared/types.js';

function toSummaryList(franchiseCode: string): { franchiseId: string; squad: PlayerSummary[] } {
  const f = RETAINED_SQUADS_DATASET.franchises.find((x) => x.franchiseCode === franchiseCode)!;
  return {
    franchiseId: f.franchiseId,
    squad: f.players.map((p) => ({
      ...p,
      franchiseId: f.franchiseId,
      fitness: 90,
      form: 75,
      confidence: 75,
    })),
  };
}

describe('Central Bowling Rules, Two-End Assignment & Delivery Feed Synchronization', () => {
  it('10.1: enforces 4.0-over max (24 legal balls), allows 3.5 to finish 4th over, and blocks consecutive overs', () => {
    const che = toSummaryList('CHE');
    const mum = toSummaryList('MUM');
    const cond = generateDeterministicConditions(che.franchiseId, 'bowl-rules');
    const cheXI = selectAIPlayingXI(che.squad, 'balanced', cond, 1);
    const mumXI = selectAIPlayingXI(mum.squad, 'balanced', cond, 1);

    const state = createInitialMatchState({
      matchId: 'm_rules',
      leagueId: 'l_rules',
      fixtureId: 'f_rules',
      seed: 'rules-seed',
      conditions: cond,
      homeSetup: {
        franchiseId: che.franchiseId,
        xiPlayers: cheXI.playerIds.map((id) => che.squad.find((p) => p.id === id)!),
        battingOrder: cheXI.battingOrder,
        captainId: cheXI.captainId,
        viceCaptainId: cheXI.viceCaptainId,
        wicketkeeperId: cheXI.wicketkeeperId,
        tactics: cheXI.tactics,
        isAI: true,
      },
      awaySetup: {
        franchiseId: mum.franchiseId,
        xiPlayers: mumXI.playerIds.map((id) => mum.squad.find((p) => p.id === id)!),
        battingOrder: mumXI.battingOrder,
        captainId: mumXI.captainId,
        viceCaptainId: mumXI.viceCaptainId,
        wicketkeeperId: mumXI.wicketkeeperId,
        tactics: mumXI.tactics,
        isAI: false,
      },
    });

    const inn = state.innings1;
    const b0 = inn.bowlingCard[0];
    const b1 = inn.bowlingCard[1];

    // 3.5 overs (23 legal balls) mid-over: can finish current over
    inn.legalBalls = 23;
    inn.currentBowlerId = b0.playerId;
    b0.ballsBowled = 23;
    const at35 = validateBowlerEligibility(state, inn, b0.playerId, 3);
    expect(at35.eligible).toBe(true);
    expect(at35.canFinishCurrentOver).toBe(true);
    expect(at35.remainingBalls).toBe(1);

    // 4.0 overs (24 legal balls): cannot start 5th over
    inn.legalBalls = 24;
    b0.ballsBowled = 24;
    const at40 = validateBowlerEligibility(state, inn, b0.playerId, 4);
    expect(at40.eligible).toBe(false);
    expect(at40.canStartAnotherOver).toBe(false);

    // Consecutive over check
    inn.lastBowlerId = b1.playerId;
    const consec = validateBowlerEligibility(state, inn, b1.playerId, 4);
    expect(consec.eligible).toBe(false);
    expect(consec.reason).toContain('consecutive');
  });

  it('10.2 & 10.5: full T20 matches across all 10 franchises never exceed 4.0 overs, alternate ends, and match delivery totals', () => {
    const pairs: Array<[string, string]> = [
      ['CHE', 'MUM'],
      ['BLR', 'KOL'],
      ['HYD', 'RAJ'],
      ['DEL', 'PUN'],
      ['GUJ', 'LKO'],
    ];

    for (const [hCode, aCode] of pairs) {
      const home = toSummaryList(hCode);
      const away = toSummaryList(aCode);
      const cond = generateDeterministicConditions(home.franchiseId, `full-${hCode}-${aCode}`);
      const homeXI = selectAIPlayingXI(home.squad, 'balanced', cond, 1);
      const awayXI = selectAIPlayingXI(away.squad, 'aggressive', cond, 1);

      const playersById = new Map<string, PlayerSummary>();
      for (const p of [...home.squad, ...away.squad]) playersById.set(p.id, p);

      const homeSetup = {
        franchiseId: home.franchiseId,
        xiPlayers: homeXI.playerIds.map((id) => playersById.get(id)!),
        battingOrder: homeXI.battingOrder,
        captainId: homeXI.captainId,
        viceCaptainId: homeXI.viceCaptainId,
        wicketkeeperId: homeXI.wicketkeeperId,
        tactics: homeXI.tactics,
        isAI: true,
      };
      const awaySetup = {
        franchiseId: away.franchiseId,
        xiPlayers: awayXI.playerIds.map((id) => playersById.get(id)!),
        battingOrder: awayXI.battingOrder,
        captainId: awayXI.captainId,
        viceCaptainId: awayXI.viceCaptainId,
        wicketkeeperId: awayXI.wicketkeeperId,
        tactics: awayXI.tactics,
        isAI: true,
      };

      const init = createInitialMatchState({
        matchId: `m_${hCode}_${aCode}`,
        leagueId: 'l_full',
        fixtureId: `f_${hCode}_${aCode}`,
        seed: `seed_${hCode}_${aCode}`,
        conditions: cond,
        homeSetup,
        awaySetup,
      });

      // Verify two-end initialization
      expect(init.innings1.activeBowlingEnd).toBe(1);
      expect(init.innings1.end1BowlerId).toBeTruthy();
      expect(init.innings1.end2BowlerId).toBeTruthy();
      expect(init.innings1.end1BowlerId).not.toBe(init.innings1.end2BowlerId);

      // Simulate over 1 and verify end flips to 2 with End 2's bowler
      const over1 = simulateOver(init, { playersById, homeSetup, awaySetup, rules: DEFAULT_COMPETITION_RULES });
      if (!over1.state.innings1.completed) {
        expect(over1.state.innings1.activeBowlingEnd).toBe(2);
        expect(over1.state.innings1.currentBowlerId).toBe(over1.state.innings1.end2BowlerId);
      }

      // Simulate full match
      const full = simulateFullMatch(init, { playersById, homeSetup, awaySetup, rules: DEFAULT_COMPETITION_RULES });
      expect(full.state.status).toBe('completed');

      // Verify no bowler exceeded 24 legal balls (4.0 overs) and no consecutive overs occurred
      for (const inn of [full.state.innings1, full.state.innings2].filter(Boolean)) {
        for (const bw of inn!.bowlingCard) {
          expect(bw.ballsBowled).toBeLessThanOrEqual(24);
        }
        const innDeliveries = full.deliveries.filter((d) => d.inningsNumber === inn!.inningsNumber);
        const legalCount = innDeliveries.filter((d) => d.isLegal).length;
        expect(legalCount).toBe(inn!.legalBalls);

        const bowlerByOver = new Map<number, string>();
        for (const d of innDeliveries) {
          if (!bowlerByOver.has(d.over)) bowlerByOver.set(d.over, d.bowlerId);
        }
        for (let ov = 1; ov < 20; ov++) {
          if (bowlerByOver.has(ov) && bowlerByOver.has(ov - 1)) {
            expect(bowlerByOver.get(ov)).not.toBe(bowlerByOver.get(ov - 1));
          }
        }
      }
    }
  });

  it('10.4: reconcileDeliveries deduplicates API + socket broadcasts while preserving distinct equal-run balls', () => {
    const baseDelivery = (seq: number, runs: number): DeliveryRecord => ({
      id: `del_m1_1_${seq}`,
      sequence: seq,
      inningsNumber: 1,
      over: 0,
      ballInOver: seq,
      legalBallNumber: seq,
      bowlerId: 'b1',
      bowlerName: 'Bowler 1',
      strikerId: 's1',
      strikerName: 'Striker 1',
      nonStrikerId: 's2',
      runsBatter: runs,
      runsExtras: 0,
      extraType: null,
      isLegal: true,
      isFour: runs === 4,
      isSix: runs === 6,
      isWicket: false,
      dismissalType: null,
      dismissedPlayerId: null,
      fielderId: null,
      commentary: `Ball ${seq}`,
      totalRunsAfter: runs,
      wicketsAfter: 0,
      oversAfter: `0.${seq}`,
    });

    const d1 = baseDelivery(1, 1);
    const d2 = baseDelivery(2, 1); // same runs as d1, different sequence/id
    const d3 = baseDelivery(3, 4);

    // Simulate HTTP response applying [d1, d2, d3]
    let feed = reconcileDeliveries([], [d1, d2, d3], 'merge', 'm1');
    expect(feed).toHaveLength(3);

    // Simulate Socket.IO broadcast delivering the exact same [d1, d2, d3] again
    feed = reconcileDeliveries(feed, [d1, d2, d3], 'merge', 'm1');
    expect(feed).toHaveLength(3);
    expect(feed.map((d) => d.sequence)).toEqual([1, 2, 3]);
  });

  describe('10.2, 10.3 & 10.4: DB-backed Skip Over idempotency and independent two-end API', () => {
    let prevDir: string | undefined;

    beforeAll(async () => {
      prevDir = process.env.PGLITE_DATA_DIR;
      process.env.PGLITE_DATA_DIR = 'memory://';
      resetDbInstanceForTests();
      await ensureSeeded();
    });

    afterAll(async () => {
      await closeDb();
      process.env.PGLITE_DATA_DIR = prevDir;
    });

    it('enforces Skip Over operationId idempotency and independent End 1 / End 2 bowler updates', async () => {
      const db = await getDb();
      await db.insert(users).values({
        id: 'u_bowl_sync',
        email: 'bowl_sync@test.local',
        username: 'bowl_sync',
        displayName: 'Bowl Sync',
        passwordHash: 'hash',
      });
      const { leagueId } = await createLeague({
        name: 'Bowling Sync Test League',
        mode: 'single_player',
        franchiseId: 'franchise-che',
        userId: 'u_bowl_sync',
        displayName: 'Bowl Sync',
      });

      const fxList = await db.select().from(fixtures).where(eq(fixtures.leagueId, leagueId));
      const fx = fxList[0];

      // Step over 1 with operationId -> repeated call with same operationId must return exact same deliveries
      const op1 = 'op_skip_over_1';
      const first = await stepMatch(fx.id, 'over', op1);
      const second = await stepMatch(fx.id, 'over', op1);
      expect(second.newDeliveries.length).toBe(first.newDeliveries.length);
      expect(second.state.innings1.legalBalls).toBe(first.state.innings1.legalBalls);

      // Update inactive End 1 while End 2 is active (or vice versa) without affecting the other end
      const inn = first.state.currentInnings === 1 ? first.state.innings1 : first.state.innings2!;
      const bowlFranchise = inn.bowlingFranchiseId;
      // Only test user endAssignment if bowlFranchise is valid
      const validSpare = inn.bowlingCard.find(
        (b) => b.playerId !== inn.end1BowlerId && b.playerId !== inn.end2BowlerId && b.playerId !== inn.currentBowlerId
      );
      if (validSpare) {
        const targetEnd: 1 | 2 = (inn.activeBowlingEnd ?? 1) === 1 ? 2 : 1;
        const otherEndBowlerBefore = targetEnd === 1 ? inn.end2BowlerId : inn.end1BowlerId;
        const updated = await updateLiveTactics({
          fixtureId: fx.id,
          franchiseId: bowlFranchise,
          tactics: {},
          endAssignment: { end: targetEnd, bowlerId: validSpare.playerId },
        });
        const updInn = updated.currentInnings === 1 ? updated.innings1 : updated.innings2!;
        expect(targetEnd === 1 ? updInn.end1BowlerId : updInn.end2BowlerId).toBe(validSpare.playerId);
        expect(targetEnd === 1 ? updInn.end2BowlerId : updInn.end1BowlerId).toBe(otherEndBowlerBefore);
      }

      // Complete innings and verify <= 4.0 overs per bowler
      const rest = await stepMatch(fx.id, 'full', 'op_finish_match');
      expect(rest.state.status).toBe('completed');
      for (const iState of [rest.state.innings1, rest.state.innings2].filter(Boolean)) {
        for (const bw of iState!.bowlingCard) {
          expect(bw.ballsBowled).toBeLessThanOrEqual(24);
        }
      }
    });
  });
});
