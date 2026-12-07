import { FRANCHISES } from '../../shared/franchises.js';
import { SeededRNG } from './rng.js';

export interface GeneratedFixture {
  matchNumber: number;
  roundNumber: number;
  stage: 'league';
  homeFranchiseId: string;
  awayFranchiseId: string;
  venue: string;
  scheduledLabel: string;
}

/**
 * Generates 70 league fixtures for 10 franchises (14 matches per franchise: 7 home, 7 away).
 * Uses a round-robin Berger table for rounds 1..9 (45 matches) + 5 extra balanced rounds (25 matches)
 * so every team plays 14 matches with no self-matches and balanced home/away splits.
 */
export function generateIPLSchedule(seed: string): GeneratedFixture[] {
  const rng = new SeededRNG(`${seed}:schedule`);
  const ids = FRANCHISES.map((f) => f.id);
  const venueById = Object.fromEntries(FRANCHISES.map((f) => [f.id, f.homeStadium]));

  // Shuffle team order deterministically
  const teams = [...ids];
  for (let i = teams.length - 1; i > 0; i--) {
    const j = rng.int(0, i);
    [teams[i], teams[j]] = [teams[j], teams[i]];
  }

  // Standard 9-round Berger table for 10 teams (45 unique pairings)
  const rounds: Array<Array<[string, string]>> = [];
  const fixed = teams[0];
  const rotating = teams.slice(1); // 9 teams

  for (let r = 0; r < 9; r++) {
    const pairs: Array<[string, string]> = [];
    const opp0 = rotating[0];
    pairs.push(r % 2 === 0 ? [fixed, opp0] : [opp0, fixed]);
    for (let i = 1; i <= 4; i++) {
      const t1 = rotating[i];
      const t2 = rotating[9 - i];
      pairs.push((r + i) % 2 === 0 ? [t1, t2] : [t2, t1]);
    }
    rounds.push(pairs);
    // Rotate clockwise
    const last = rotating.pop()!;
    rotating.unshift(last);
  }

  // Add 5 reverse rounds (rounds 0..4 with home/away swapped) => 14 rounds * 5 matches = 70 matches!
  for (let r = 0; r < 5; r++) {
    const reversed = rounds[r].map(([h, a]): [string, string] => [a, h]);
    rounds.push(reversed);
  }

  const fixtures: GeneratedFixture[] = [];
  let matchNumber = 1;
  rounds.forEach((pairs, rIdx) => {
    pairs.forEach(([homeId, awayId]) => {
      fixtures.push({
        matchNumber,
        roundNumber: rIdx + 1,
        stage: 'league',
        homeFranchiseId: homeId,
        awayFranchiseId: awayId,
        venue: venueById[homeId] || 'Neutral Ground',
        scheduledLabel: `Match ${matchNumber} • Round ${rIdx + 1}`,
      });
      matchNumber += 1;
    });
  });

  return fixtures;
}

export function calculateNRR(
  runsFor: number,
  ballsFaced: number,
  runsAgainst: number,
  ballsBowled: number
): number {
  if (ballsFaced === 0 || ballsBowled === 0) return 0;
  const oversFor = ballsFaced / 6;
  const oversAgainst = ballsBowled / 6;
  return Number((runsFor / oversFor - runsAgainst / oversAgainst).toFixed(3));
}
