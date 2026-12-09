import { describe, it, expect } from 'vitest';
import { computeDynamicYAxis, computeOverProgression } from '../shared/overProgression.js';
import type { DeliveryRecord } from '../shared/types.js';

function makeBall(overrides: Partial<DeliveryRecord>): DeliveryRecord {
  return {
    inningsNumber: 1,
    sequence: 1,
    over: 0,
    ballInOver: 1,
    legalBallNumber: 1,
    bowlerId: 'b1',
    bowlerName: 'Bowler',
    strikerId: 's1',
    strikerName: 'Striker',
    nonStrikerId: 's2',
    runsBatter: 0,
    runsExtras: 0,
    extraType: null,
    isLegal: true,
    isFour: false,
    isSix: false,
    isWicket: false,
    dismissalType: null,
    dismissedPlayerId: null,
    fielderId: null,
    commentary: '',
    totalRunsAfter: 0,
    wicketsAfter: 0,
    oversAfter: '0.1',
    ...overrides,
  };
}

describe('Scorecard Over-by-Over Progression & Dynamic Y-Axis', () => {
  it('computes readable dynamic Y-axis ticks for low and high scoring overs', () => {
    const low = computeDynamicYAxis(8);
    expect(low.yMax).toBe(8);
    expect(low.yTicks).toEqual([0, 2, 4, 6, 8]);

    const high = computeDynamicYAxis(26);
    expect(high.yMax).toBe(30);
    expect(high.yTicks).toEqual([0, 5, 10, 15, 20, 25, 30]);
  });

  it('aggregates runs including wides/no-balls, multi-wicket overs, and partial overs accurately', () => {
    const deliveries: DeliveryRecord[] = [
      // Over 1 (Powerplay): 6 legal balls + 1 wide = 9 runs, 0 wickets
      makeBall({ over: 0, runsBatter: 4, isFour: true }),
      makeBall({ over: 0, runsExtras: 1, extraType: 'Wide', isLegal: false }),
      makeBall({ over: 0, runsBatter: 1 }),
      makeBall({ over: 0, runsBatter: 0 }),
      makeBall({ over: 0, runsBatter: 2 }),
      makeBall({ over: 0, runsBatter: 1 }),
      makeBall({ over: 0, runsBatter: 0 }),
      // Over 7 (Middle): 2 wickets in same over + 3 runs
      makeBall({ over: 6, runsBatter: 0, isWicket: true, dismissalType: 'Bowled' }),
      makeBall({ over: 6, runsBatter: 2 }),
      makeBall({ over: 6, runsBatter: 0, isWicket: true, dismissalType: 'Caught' }),
      makeBall({ over: 6, runsBatter: 1 }),
      makeBall({ over: 6, runsBatter: 0 }),
      makeBall({ over: 6, runsBatter: 0 }),
      // Over 16 (Death, partial): 2 legal balls, 10 runs (including a 6 + noball)
      makeBall({ over: 15, runsBatter: 6, isSix: true }),
      makeBall({ over: 15, runsBatter: 3, runsExtras: 1, extraType: 'No-ball', isLegal: false }),
      makeBall({ over: 15, runsBatter: 0 }),
    ];

    const res = computeOverProgression(deliveries, 1);
    expect(res).not.toBeNull();
    expect(res!.overs).toHaveLength(3);

    expect(res!.overs[0]).toMatchObject({ over: 1, runs: 9, wickets: 0, legalBalls: 6, extras: 1, isPartial: false });
    expect(res!.overs[1]).toMatchObject({ over: 7, runs: 3, wickets: 2, legalBalls: 6, isPartial: false });
    expect(res!.overs[2]).toMatchObject({ over: 16, runs: 10, wickets: 0, legalBalls: 2, extras: 1, isPartial: true });

    expect(res!.totalRuns).toBe(22);
    expect(res!.totalWickets).toBe(2);
    expect(res!.phases).toEqual([
      { label: 'Powerplay (1-6)', runs: 9, wickets: 0 },
      { label: 'Middle (7-15)', runs: 3, wickets: 2 },
      { label: 'Death (16-20)', runs: 10, wickets: 0 },
    ]);
  });
});
