import type { BattingScorecardRow, MatchConditions, PlayerSummary } from '../../shared/types.js';
import { classifyPlayerRole, type PlayerRoleProfile } from './playerRoleClassifier.js';

export interface OpeningPairResult {
  opener1: PlayerSummary;
  opener2: PlayerSummary;
}

function isPureBowlerOrTail(profile: PlayerRoleProfile): boolean {
  return profile.primaryTier === 'specialist_bowler';
}

function isPureFinisher(profile: PlayerRoleProfile): boolean {
  return profile.primaryTier === 'finisher';
}

/**
 * Selects the optimal opening pair from the Playing XI based on opening
 * role, powerplay traits, technique, left-right combination, and style
 * complementarity. Never sorts by overallRating.
 */
export function selectOpeningPair(
  xiPlayers: PlayerSummary[],
  profileMap: Map<string, PlayerRoleProfile> = new Map(xiPlayers.map((p) => [p.id, classifyPlayerRole(p)]))
): OpeningPairResult {
  if (xiPlayers.length < 2) {
    return { opener1: xiPlayers[0], opener2: xiPlayers[0] };
  }

  // Candidate pool: prefer batters/top-order/keepers; only fall back to others if < 2 exist
  const nonTail = xiPlayers.filter((p) => {
    const prof = profileMap.get(p.id)!;
    return !isPureBowlerOrTail(prof) && prof.primaryTier !== 'bowling_all_rounder';
  });
  const pool = nonTail.length >= 2 ? nonTail : xiPlayers;

  let bestScore = -Infinity;
  let bestPair: [PlayerSummary, PlayerSummary] = [pool[0], pool[1]];

  for (let i = 0; i < pool.length; i++) {
    for (let j = i + 1; j < pool.length; j++) {
      const a = pool[i];
      const b = pool[j];
      const pa = profileMap.get(a.id)!;
      const pb = profileMap.get(b.id)!;

      let pairScore = pa.slotAffinities.opener + pb.slotAffinities.opener;

      // Left-right opening combination bonus
      if (a.battingHand !== b.battingHand) {
        pairScore += 7;
      }

      // Complementary styles: aggressive opener + technical/innings-builder opener
      const aAgg = pa.battingRoles.includes('aggressive_opener');
      const bAgg = pb.battingRoles.includes('aggressive_opener');
      const aTech = pa.battingRoles.includes('technical_opener') || pa.intel?.primaryTrait === 'Innings Builder';
      const bTech = pb.battingRoles.includes('technical_opener') || pb.intel?.primaryTrait === 'Innings Builder';
      if ((aAgg && bTech) || (bAgg && aTech)) {
        pairScore += 6;
      }

      // Discourage pairing pure finishers as openers when specialist openers/top-order exist
      if (isPureFinisher(pa)) pairScore -= 12;
      if (isPureFinisher(pb)) pairScore -= 12;

      if (pairScore > bestScore) {
        bestScore = pairScore;
        bestPair = [a, b];
      }
    }
  }

  // Order opener1 (takes first ball) as the higher opener-affinity / more aggressive batter
  const [first, second] = bestPair;
  const pFirst = profileMap.get(first.id)!;
  const pSecond = profileMap.get(second.id)!;
  if (pSecond.slotAffinities.opener > pFirst.slotAffinities.opener) {
    return { opener1: second, opener2: first };
  }
  return { opener1: first, opener2: second };
}

/**
 * Constructs a role-based T20 batting order (1–11) for a given Playing XI.
 * OVR is never used to order the lineup.
 */
export function buildBattingOrder(
  xiPlayers: PlayerSummary[],
  _conditions?: MatchConditions
): string[] {
  if (xiPlayers.length <= 2) {
    return xiPlayers.map((p) => p.id);
  }

  const profileMap = new Map<string, PlayerRoleProfile>(
    xiPlayers.map((p) => [p.id, classifyPlayerRole(p)])
  );

  const placedIds = new Set<string>();
  const order: string[] = [];

  const place = (p: PlayerSummary) => {
    if (!placedIds.has(p.id)) {
      placedIds.add(p.id);
      order.push(p.id);
    }
  };

  // 1 & 2: Opening pair
  const { opener1, opener2 } = selectOpeningPair(xiPlayers, profileMap);
  place(opener1);
  place(opener2);

  const pickBestForSlot = (
    slotKey: keyof PlayerRoleProfile['slotAffinities'],
    extraScore?: (p: PlayerSummary, prof: PlayerRoleProfile) => number
  ): PlayerSummary | undefined => {
    const remaining = xiPlayers.filter((p) => !placedIds.has(p.id));
    if (remaining.length === 0) return undefined;

    let best = remaining[0];
    let bestVal = -Infinity;
    for (const p of remaining) {
      const prof = profileMap.get(p.id)!;
      let val = prof.slotAffinities[slotKey];
      if (extraScore) val += extraScore(p, prof);
      if (val > bestVal) {
        bestVal = val;
        best = p;
      }
    }
    return best;
  };

  // 3: Top-order / No. 3 batter
  const no3 = pickBestForSlot('no3', (p, prof) => {
    let bonus = 0;
    if (prof.primaryTier === 'top_order') bonus += 16;
    if (prof.primaryTier === 'opener') bonus += 8;
    if (prof.primaryTier === 'specialist_bowler' || prof.primaryTier === 'bowling_all_rounder') bonus -= 60;
    if (prof.primaryTier === 'finisher') bonus -= 20;
    return bonus + p.battingRating * 0.25;
  });
  if (no3) place(no3);

  // 4: Versatile middle-order batter
  const no4 = pickBestForSlot('no4', (p, prof) => {
    let bonus = 0;
    if (prof.primaryTier === 'middle_order') bonus += 14;
    if (prof.primaryTier === 'top_order') bonus += 8;
    if (prof.primaryTier === 'specialist_bowler' || prof.primaryTier === 'bowling_all_rounder') bonus -= 55;
    return bonus + p.battingRating * 0.3;
  });
  if (no4) place(no4);

  // 5: Middle-order batter / batting all-rounder
  const no5 = pickBestForSlot('no5', (p, prof) => {
    let bonus = 0;
    if (prof.primaryTier === 'middle_order' || prof.primaryTier === 'batting_all_rounder') bonus += 10;
    if (prof.primaryTier === 'finisher') bonus += 6;
    if (prof.primaryTier === 'specialist_bowler') bonus -= 60;
    if (prof.primaryTier === 'bowling_all_rounder') bonus -= 25;
    return bonus + p.battingRating * 0.35;
  });
  if (no5) place(no5);

  // 6: Finisher / power hitter
  const no6 = pickBestForSlot('no6', (_p, prof) => {
    let bonus = 0;
    if (prof.primaryTier === 'finisher') bonus += 18;
    if (prof.primaryTier === 'batting_all_rounder') bonus += 10;
    if (prof.primaryTier === 'specialist_bowler') bonus -= 60;
    return bonus;
  });
  if (no6) place(no6);

  // 7: Secondary finisher / all-rounder
  const no7 = pickBestForSlot('no7', (_p, prof) => {
    let bonus = 0;
    if (prof.primaryTier === 'finisher' || prof.primaryTier === 'bowling_all_rounder' || prof.primaryTier === 'batting_all_rounder') {
      bonus += 12;
    }
    if (prof.primaryTier === 'specialist_bowler') bonus -= 45;
    return bonus;
  });
  if (no7) place(no7);

  // 8: Remaining genuine batter (never push below bowling all-rounders) or best bowling all-rounder
  const no8 = pickBestForSlot('no8', (p, prof) => {
    let bonus = 0;
    if (prof.primaryTier !== 'specialist_bowler' && prof.primaryTier !== 'bowling_all_rounder') {
      bonus += 150;
    } else if (prof.primaryTier === 'bowling_all_rounder') {
      bonus += 20;
    }
    return bonus + p.battingRating * 0.2;
  });
  if (no8) place(no8);

  // 9-11: Remaining specialist bowlers ordered by batting capability
  const remaining = xiPlayers
    .filter((p) => !placedIds.has(p.id))
    .sort((a, b) => {
      const pa = profileMap.get(a.id)!;
      const pb = profileMap.get(b.id)!;
      const aPinch = pa.intel?.secondaryTrait === 'Lower-Order Pinch Hitting' ? 6 : 0;
      const bPinch = pb.intel?.secondaryTrait === 'Lower-Order Pinch Hitting' ? 6 : 0;
      return (b.battingRating + bPinch) - (a.battingRating + aPinch);
    });
  for (const p of remaining) place(p);

  return order;
}

/**
 * Selects the next batter when a wicket falls during a live match.
 * Preserves the planned batting order by default and applies bounded,
 * situation-aware tactical promotions without mutating the original order.
 */
export function selectNextBatterForSituation(params: {
  battingCard: BattingScorecardRow[];
  strikerId: string | null;
  nonStrikerId: string | null;
  playersById: Map<string, PlayerSummary>;
  over: number;
  wickets: number;
  runs: number;
  target: number | null;
  oversPerInnings: number;
}): BattingScorecardRow | undefined {
  const remaining = params.battingCard.filter(
    (r) => !r.isOut && r.playerId !== params.strikerId && r.playerId !== params.nonStrikerId
  );
  if (remaining.length <= 1) return remaining[0];

  const scheduled = remaining[0];
  const scheduledPlayer = params.playersById.get(scheduled.playerId);
  if (!scheduledPlayer) return scheduled;

  const scheduledProf = classifyPlayerRole(scheduledPlayer);
  const lookahead = remaining.slice(1, 3); // only consider next 1-2 slots for promotion

  const ballsLeft = Math.max(1, params.oversPerInnings * 6 - params.over * 6);
  const requiredRunRate =
    params.target !== null ? ((params.target - params.runs) / ballsLeft) * 6 : null;

  // 1. Early collapse: protect finishers by promoting a stabilizer if wickets fall early
  if (params.over < 6 && params.wickets >= 2 && isPureFinisher(scheduledProf)) {
    for (const candRow of lookahead) {
      const candPlayer = params.playersById.get(candRow.playerId);
      if (!candPlayer) continue;
      const candProf = classifyPlayerRole(candPlayer);
      if (
        candProf.primaryTier === 'top_order' ||
        candProf.primaryTier === 'middle_order' ||
        candProf.intel?.primaryTrait === 'Innings Builder' ||
        candProf.intel?.primaryTrait === 'Middle-Order Stabilizer'
      ) {
        return candRow;
      }
    }
  }

  // 2. Death overs or steep chase: promote a specialist finisher / power hitter
  const highRateNeeded =
    params.over >= 14 || (requiredRunRate !== null && requiredRunRate >= 11 && params.over >= 10);
  if (
    highRateNeeded &&
    !isPureFinisher(scheduledProf) &&
    !scheduledProf.battingRoles.includes('power_hitter')
  ) {
    for (const candRow of lookahead) {
      const candPlayer = params.playersById.get(candRow.playerId);
      if (!candPlayer) continue;
      const candProf = classifyPlayerRole(candPlayer);
      if (
        candProf.primaryTier === 'finisher' ||
        candProf.battingRoles.includes('finisher') ||
        candProf.battingRoles.includes('power_hitter')
      ) {
        return candRow;
      }
    }
  }

  // 3. Left-right middle-overs tactical matchup between adjacent similar-tier batters
  if (params.over >= 6 && params.over < 15 && params.nonStrikerId) {
    const nonStriker = params.playersById.get(params.nonStrikerId);
    const nextRow = remaining[1];
    const nextPlayer = nextRow ? params.playersById.get(nextRow.playerId) : undefined;
    if (nonStriker && nextPlayer && nextPlayer.battingHand !== nonStriker.battingHand && scheduledPlayer.battingHand === nonStriker.battingHand) {
      const nextProf = classifyPlayerRole(nextPlayer);
      const sameMiddleBand =
        (scheduledProf.primaryTier === 'middle_order' || scheduledProf.primaryTier === 'batting_all_rounder') &&
        (nextProf.primaryTier === 'middle_order' || nextProf.primaryTier === 'batting_all_rounder');
      if (sameMiddleBand && Math.abs(nextProf.slotAffinities.no4 - scheduledProf.slotAffinities.no4) <= 8) {
        return nextRow;
      }
    }
  }

  return scheduled;
}
