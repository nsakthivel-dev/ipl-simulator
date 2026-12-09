import { describe, it, expect } from 'vitest';
import { evaluatePlayerOfTheMatch } from '../shared/playerOfTheMatch.js';
import type {
  BattingScorecardRow,
  BowlingScorecardRow,
  DeliveryRecord,
  InningsState,
} from '../shared/types.js';

function makeBatter(overrides: Partial<BattingScorecardRow> & { playerId: string; name: string }): BattingScorecardRow {
  return {
    role: 'Batter',
    battingOrder: 1,
    runs: 0,
    balls: 0,
    fours: 0,
    sixes: 0,
    strikeRate: 0,
    isOut: false,
    dismissalText: 'not out',
    ...overrides,
  };
}

function makeBowler(overrides: Partial<BowlingScorecardRow> & { playerId: string; name: string }): BowlingScorecardRow {
  return {
    bowlingStyle: 'Right-arm Fast',
    overs: '4.0',
    ballsBowled: 24,
    maidens: 0,
    runsConceded: 24,
    wickets: 0,
    economy: 6.0,
    dots: 8,
    wides: 0,
    noBalls: 0,
    ...overrides,
  };
}

function makeInnings(overrides: Partial<InningsState>): InningsState {
  return {
    inningsNumber: 1,
    battingFranchiseId: 'franchise-raj',
    bowlingFranchiseId: 'franchise-che',
    runs: 180,
    wickets: 5,
    legalBalls: 120,
    oversText: '20.0',
    target: null,
    completed: true,
    extras: { wides: 2, noBalls: 0, byes: 0, legByes: 2, total: 4 },
    strikerId: null,
    nonStrikerId: null,
    currentBowlerId: null,
    lastBowlerId: null,
    battingCard: [],
    bowlingCard: [],
    fallOfWickets: [],
    partnerships: [],
    ...overrides,
  };
}

describe('Player of the Match Evaluation Engine', () => {
  it('selects a match-winning batter in a high-scoring match', () => {
    const i1 = makeInnings({
      inningsNumber: 1,
      battingFranchiseId: 'franchise-raj',
      bowlingFranchiseId: 'franchise-che',
      runs: 198,
      battingCard: [
        makeBatter({
          playerId: 'dhruv-jurel',
          name: 'Dhruv Jurel',
          role: 'Wicketkeeper Batter',
          runs: 93,
          balls: 50,
          fours: 6,
          sixes: 6,
          strikeRate: 186,
        }),
        makeBatter({
          playerId: 'yashasvi-jaiswal',
          name: 'Yashasvi Jaiswal',
          battingOrder: 2,
          runs: 42,
          balls: 28,
          fours: 5,
          sixes: 1,
          strikeRate: 150,
          isOut: true,
          dismissalText: 'b Boult',
        }),
      ],
      bowlingCard: [
        makeBowler({
          playerId: 'trent-boult',
          name: 'Trent Boult',
          bowlingStyle: 'Left-arm Fast',
          runsConceded: 32,
          wickets: 2,
          economy: 8.0,
          dots: 9,
          wides: 1,
        }),
      ],
    });
    const i2 = makeInnings({
      inningsNumber: 2,
      battingFranchiseId: 'franchise-che',
      bowlingFranchiseId: 'franchise-raj',
      runs: 175,
      battingCard: [
        makeBatter({
          playerId: 'ruturaj-gaikwad',
          name: 'Ruturaj Gaikwad',
          runs: 68,
          balls: 44,
          fours: 7,
          sixes: 2,
          strikeRate: 154.5,
          isOut: true,
          dismissalText: 'c Jurel b Archer',
        }),
      ],
    });

    const potm = evaluatePlayerOfTheMatch({
      innings1: i1,
      innings2: i2,
      winnerFranchiseId: 'franchise-raj',
    });
    expect(potm?.playerId).toBe('dhruv-jurel');
    expect(potm?.summary).toContain('93 runs off 50 balls');
  });

  it('selects a dominant bowler in a low-scoring match', () => {
    const i1 = makeInnings({
      inningsNumber: 1,
      battingFranchiseId: 'franchise-mum',
      bowlingFranchiseId: 'franchise-che',
      runs: 118,
      wickets: 9,
      battingCard: [
        makeBatter({
          playerId: 'suryakumar-yadav',
          name: 'Suryakumar Yadav',
          runs: 34,
          balls: 26,
          fours: 4,
          sixes: 1,
          strikeRate: 130.7,
          isOut: true,
          dismissalText: 'b Pathirana',
        }),
      ],
      bowlingCard: [
        makeBowler({
          playerId: 'matheesha-pathirana',
          name: 'Matheesha Pathirana',
          runsConceded: 16,
          wickets: 4,
          economy: 4.0,
          dots: 14,
        }),
      ],
    });
    const i2 = makeInnings({
      inningsNumber: 2,
      battingFranchiseId: 'franchise-che',
      bowlingFranchiseId: 'franchise-mum',
      runs: 119,
      wickets: 3,
      battingCard: [
        makeBatter({
          playerId: 'shivam-dube',
          name: 'Shivam Dube',
          runs: 38,
          balls: 31,
          fours: 3,
          sixes: 2,
          strikeRate: 122.5,
        }),
      ],
    });

    const potm = evaluatePlayerOfTheMatch({
      innings1: i1,
      innings2: i2,
      winnerFranchiseId: 'franchise-che',
    });
    expect(potm?.playerId).toBe('matheesha-pathirana');
    expect(potm?.summary).toContain('4 wickets for 16 runs');
  });

  it('rewards all-rounders for combined batting and bowling match impact', () => {
    const i1 = makeInnings({
      inningsNumber: 1,
      battingFranchiseId: 'franchise-guj',
      bowlingFranchiseId: 'franchise-del',
      runs: 168,
      battingCard: [
        makeBatter({
          playerId: 'shubman-gill',
          name: 'Shubman Gill',
          runs: 55,
          balls: 41,
          fours: 6,
          sixes: 1,
          strikeRate: 134.1,
          isOut: true,
          dismissalText: 'b Kuldeep',
        }),
        makeBatter({
          playerId: 'rashid-khan',
          name: 'Rashid Khan',
          role: 'All-rounder',
          battingOrder: 6,
          runs: 38,
          balls: 17,
          fours: 3,
          sixes: 3,
          strikeRate: 223.5,
        }),
      ],
    });
    const i2 = makeInnings({
      inningsNumber: 2,
      battingFranchiseId: 'franchise-del',
      bowlingFranchiseId: 'franchise-guj',
      runs: 152,
      bowlingCard: [
        makeBowler({
          playerId: 'rashid-khan',
          name: 'Rashid Khan',
          bowlingStyle: 'Right-arm Legbreak',
          runsConceded: 21,
          wickets: 3,
          economy: 5.25,
          dots: 11,
        }),
      ],
    });

    const potm = evaluatePlayerOfTheMatch({
      innings1: i1,
      innings2: i2,
      winnerFranchiseId: 'franchise-guj',
    });
    expect(potm?.playerId).toBe('rashid-khan');
    expect(potm?.summary).toContain('38 runs');
    expect(potm?.summary).toContain('3/21');
  });

  it('credits fielding contributions (catches & run-outs) and preserves forcedPlayerId', () => {
    const i1 = makeInnings({
      inningsNumber: 1,
      battingFranchiseId: 'franchise-blr',
      bowlingFranchiseId: 'franchise-kol',
      runs: 95,
      legalBalls: 90,
      battingCard: [
        makeBatter({
          playerId: 'virat-kohli',
          name: 'Virat Kohli',
          runs: 22,
          balls: 21,
          fours: 2,
          sixes: 0,
          strikeRate: 104.7,
          isOut: true,
          dismissalText: 'c Rinku b Narine',
        }),
      ],
      bowlingCard: [
        makeBowler({
          playerId: 'sunil-narine',
          name: 'Sunil Narine',
          bowlingStyle: 'Right-arm Offbreak',
          runsConceded: 24,
          wickets: 1,
          economy: 6.0,
          dots: 8,
        }),
      ],
    });

    const deliveries = [
      { inningsNumber: 1, isWicket: true, bowlerId: 'sunil-narine', fielderId: 'rinku-singh', dismissalType: 'caught' },
      { inningsNumber: 1, isWicket: true, bowlerId: 'varun-chakravarthy', fielderId: 'rinku-singh', dismissalType: 'caught' },
      { inningsNumber: 1, isWicket: true, bowlerId: 'harshit-rana', fielderId: 'rinku-singh', dismissalType: 'run out' },
      { inningsNumber: 1, isWicket: true, bowlerId: 'harshit-rana', fielderId: 'rinku-singh', dismissalType: 'run out' },
    ] as unknown as DeliveryRecord[];

    const potm = evaluatePlayerOfTheMatch(
      { innings1: i1, innings2: null, winnerFranchiseId: 'franchise-kol' },
      deliveries,
      { playerMeta: { 'rinku-singh': { name: 'Rinku Singh', role: 'Batter' } } }
    );
    expect(potm?.playerId).toBe('rinku-singh');
    expect(potm?.summary).toContain('2 catches + 2 run-outs');

    const preserved = evaluatePlayerOfTheMatch(
      { innings1: i1, innings2: null, winnerFranchiseId: 'franchise-kol' },
      deliveries,
      { forcedPlayerId: 'sunil-narine' }
    );
    expect(preserved?.playerId).toBe('sunil-narine');
  });
});
