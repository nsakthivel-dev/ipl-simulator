import type {
  BowlingScorecardRow,
  CompetitionRules,
  MatchConditions,
  MatchTacticsPlan,
  PlayerSummary,
} from '../../shared/types.js';
import { classifyPlayerRole, type PlayerRoleProfile } from './playerRoleClassifier.js';

export interface BowlingPlanSelection {
  openingBowlers: [string, string];
  powerplayBowlers: string[];
  middleBowlers: string[];
  deathBowlers: string[];
}

function getCapableBowlers(xiPlayers: PlayerSummary[]): Array<{ player: PlayerSummary; profile: PlayerRoleProfile }> {
  const withProfiles = xiPlayers.map((player) => ({ player, profile: classifyPlayerRole(player) }));
  const capable = withProfiles.filter((x) => x.profile.isCapableBowler);
  if (capable.length >= 5) return capable;

  // Fallback only if fewer than 5 genuine bowlers are in the XI
  const fallback = withProfiles.filter((x) => x.player.bowlingStyle !== 'None');
  return fallback.length > 0 ? fallback : withProfiles;
}

export function scorePowerplayBowler(
  p: PlayerSummary,
  prof: PlayerRoleProfile,
  conditions?: MatchConditions
): number {
  const a = p.attributes;
  const p1 = prof.intel?.primaryTrait ?? '';
  const p2 = prof.intel?.secondaryTrait ?? '';

  let score =
    p.bowlingRating * 0.45 +
    a.swing * 0.22 +
    a.seam * 0.15 +
    a.control * 0.1 +
    a.accuracy * 0.08;

  if (prof.isPaceBowler) score += 10;
  if (prof.bowlingRoles.includes('powerplay_specialist')) score += 12;
  if (prof.bowlingRoles.includes('swing_bowler')) score += 8;
  if (p1 === 'Powerplay Swing Bowler' || p1 === 'New-Ball Strike Bowler') score += 10;
  if (p1 === 'Economical Finger Spinner' || p2 === 'Powerplay Containment') score += 7;
  if (p1 === 'Left-Arm Angle Seamer' || p1 === 'Seam Movement Specialist') score += 6;

  if (conditions) {
    if ((conditions.pitchType === 'green' || conditions.pitchType === 'pace-friendly') && prof.isPaceBowler) {
      score += 6;
    }
    if (conditions.weather === 'Cloudy' && prof.isPaceBowler) {
      score += 4;
    }
    if (conditions.pitchType === 'spin-friendly' && prof.isSpinBowler) {
      score += 4;
    }
  }
  return score;
}

export function scoreMiddleBowler(
  p: PlayerSummary,
  prof: PlayerRoleProfile,
  conditions?: MatchConditions
): number {
  const a = p.attributes;
  const p1 = prof.intel?.primaryTrait ?? '';
  const p2 = prof.intel?.secondaryTrait ?? '';

  let score =
    p.bowlingRating * 0.45 +
    a.control * 0.18 +
    a.accuracy * 0.15 +
    a.variations * 0.12 +
    (prof.isSpinBowler ? a.spin * 0.18 : a.seam * 0.1);

  if (prof.isSpinBowler) score += 12;
  if (p1 === 'Wicket-Taking Leg Spinner' || p1 === 'Attacking Wrist Spinner' || p1 === 'Mystery Spinner') {
    score += 12;
  }
  if (p1 === 'Middle-Over Controller' || p1 === 'Economical Finger Spinner' || p1 === 'Economical Spin All-Rounder' || p1 === 'Spin-Bowling All-Rounder') {
    score += 9;
  }
  if (p2 === 'Googly Specialist' || p2 === 'Leg-Break Variation' || p2 === 'Stump-to-Stump Accuracy') {
    score += 5;
  }

  if (conditions) {
    if ((conditions.pitchType === 'spin-friendly' || conditions.pitchWear > 0.5) && prof.isSpinBowler) {
      score += 8;
    }
  }
  return score;
}

export function scoreDeathBowler(
  p: PlayerSummary,
  prof: PlayerRoleProfile,
  conditions?: MatchConditions
): number {
  const a = p.attributes;
  const p1 = prof.intel?.primaryTrait ?? '';
  const p2 = prof.intel?.secondaryTrait ?? '';

  let score =
    p.bowlingRating * 0.3 +
    a.deathOverSkill * 0.3 +
    a.yorkerSkill * 0.2 +
    a.slowerBallSkill * 0.12 +
    a.pressureHandling * 0.08;

  if (prof.isPaceBowler) score += 8;
  if (prof.bowlingRoles.includes('death_over_specialist')) score += 14;
  if (p1 === 'Death-Over Yorker Specialist' || p1 === 'Slower-Ball Deceiver') score += 12;
  if (p2 === 'Accurate Yorker Execution' || p2 === 'Effective Slower Balls') score += 7;
  if (p1 === 'Express Pace Bowler' || p1 === 'Mystery Spinner') score += 6;

  if (conditions && conditions.dewFactor > 0.45 && prof.isSpinBowler) {
    // Dew makes gripping spin harder at the death
    score -= 6;
  }
  return score;
}

/**
 * Builds an independent phase-by-phase bowling plan using bowling skills,
 * roles, and traits—never batting OVR.
 */
export function buildBowlingPlan(
  xiPlayers: PlayerSummary[],
  conditions?: MatchConditions
): BowlingPlanSelection {
  const pool = getCapableBowlers(xiPlayers);
  if (pool.length === 0) {
    const fallbackId = xiPlayers[0]?.id ?? '';
    return {
      openingBowlers: [fallbackId, xiPlayers[1]?.id ?? fallbackId],
      powerplayBowlers: [fallbackId],
      middleBowlers: [fallbackId],
      deathBowlers: [fallbackId],
    };
  }

  const ppSorted = [...pool].sort(
    (a, b) => scorePowerplayBowler(b.player, b.profile, conditions) - scorePowerplayBowler(a.player, a.profile, conditions)
  );
  const midSorted = [...pool].sort(
    (a, b) => scoreMiddleBowler(b.player, b.profile, conditions) - scoreMiddleBowler(a.player, a.profile, conditions)
  );
  const deathSorted = [...pool].sort(
    (a, b) => scoreDeathBowler(b.player, b.profile, conditions) - scoreDeathBowler(a.player, a.profile, conditions)
  );

  const opening1 = ppSorted[0].player.id;
  const opening2 = (ppSorted[1] ?? ppSorted[0]).player.id;

  return {
    openingBowlers: [opening1, opening2],
    powerplayBowlers: ppSorted.slice(0, Math.min(4, ppSorted.length)).map((x) => x.player.id),
    middleBowlers: midSorted.slice(0, Math.min(4, midSorted.length)).map((x) => x.player.id),
    deathBowlers: deathSorted.slice(0, Math.min(3, deathSorted.length)).map((x) => x.player.id),
  };
}

/**
 * Chooses the next bowler for the current over, enforcing max overs per bowler,
 * avoiding consecutive overs, excluding non-bowlers when capable bowlers remain,
 * and applying phase + batter-matchup evaluation.
 */
export function chooseNextBowlerForPhase(params: {
  bowlingCard: BowlingScorecardRow[];
  xiPlayers: PlayerSummary[];
  tactics: MatchTacticsPlan;
  over: number;
  phase: 'powerplay' | 'middle' | 'death';
  lastBowlerId: string | null;
  rules: CompetitionRules;
  striker?: PlayerSummary | null;
  conditions?: MatchConditions;
}): string {
  const playerMap = new Map(params.xiPlayers.map((p) => [p.id, p]));
  const profileMap = new Map(params.xiPlayers.map((p) => [p.id, classifyPlayerRole(p)]));

  const maxLegalBalls = params.rules.maxOversPerBowler * 6;
  const rawEligible = params.bowlingCard.filter((b) => {
    const oversBowled = Math.floor(b.ballsBowled / 6);
    return (
      b.ballsBowled < maxLegalBalls &&
      oversBowled < params.rules.maxOversPerBowler &&
      b.playerId !== params.lastBowlerId
    );
  });

  if (rawEligible.length === 0) {
    throw new Error(
      `No eligible bowler available for over ${params.over + 1} (max ${params.rules.maxOversPerBowler} overs per bowler, no consecutive overs).`
    );
  }

  // Prefer capable bowlers over part-timers/non-bowlers whenever available
  const capableEligible = rawEligible.filter((b) => profileMap.get(b.playerId)?.isCapableBowler);
  const eligible = capableEligible.length > 0 ? capableEligible : rawEligible;
  const eligibleIds = eligible.map((b) => b.playerId);

  // Over 2 (index 1): second opening bowler if eligible
  if (params.over === 1 && params.tactics.openingBowlers[1] && eligibleIds.includes(params.tactics.openingBowlers[1])) {
    return params.tactics.openingBowlers[1];
  }

  const preferredPool =
    params.phase === 'powerplay'
      ? params.tactics.powerplayBowlers
      : params.phase === 'middle'
        ? params.tactics.middleBowlers
        : params.tactics.deathBowlers;

  // Score eligible bowlers in the preferred phase pool with matchup & workload balance
  const strikerIntel = params.striker ? profileMap.get(params.striker.id)?.intel : null;
  const strikerWeakness = strikerIntel?.weakness?.toLowerCase() ?? '';

  const scoreCandidate = (pid: string, inPreferred: boolean): number => {
    const p = playerMap.get(pid);
    const prof = profileMap.get(pid);
    const cardRow = eligible.find((r) => r.playerId === pid);
    const ballsBowled = cardRow?.ballsBowled ?? 0;
    if (!p || !prof) return -100;

    let score =
      params.phase === 'powerplay'
        ? scorePowerplayBowler(p, prof, params.conditions)
        : params.phase === 'middle'
          ? scoreMiddleBowler(p, prof, params.conditions)
          : scoreDeathBowler(p, prof, params.conditions);

    if (inPreferred) score += 15;
    // Workload spread + preserve death specialists during powerplay
    score -= (ballsBowled / 6) * 4;
    if (params.phase === 'powerplay' && prof.bowlingRoles.includes('death_over_specialist') && ballsBowled >= 12) {
      score -= 18;
    }

    // Matchup awareness against striker weakness
    if (strikerWeakness) {
      if ((strikerWeakness.includes('spin') || strikerWeakness.includes('googly')) && prof.isSpinBowler) {
        score += 6;
      }
      if ((strikerWeakness.includes('swing') || strikerWeakness.includes('seam') || strikerWeakness.includes('short')) && prof.isPaceBowler) {
        score += 6;
      }
    }
    return score;
  };

  let bestId = eligibleIds[0];
  let bestScore = -Infinity;
  const prefSet = new Set(preferredPool);

  for (const pid of eligibleIds) {
    const val = scoreCandidate(pid, prefSet.has(pid));
    if (val > bestScore) {
      bestScore = val;
      bestId = pid;
    }
  }

  return bestId;
}
