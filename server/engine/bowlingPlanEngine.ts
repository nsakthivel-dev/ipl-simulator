import type {
  BowlingOverAssignment,
  BowlingScorecardRow,
  CompetitionRules,
  DeliveryRecord,
  MatchConditions,
  MatchTacticsPlan,
  PlayerSummary,
  PreMatchBowlingPlan,
} from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';
import { getSupportedVariationsForBowler } from '../../shared/bowlingCapabilities.js';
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
    p.bowlingRating * 0.42 +
    (p.overallRating ?? 75) * 0.08 +
    ((p.form ?? 70) - 70) * 0.18 +
    a.swing * 0.20 +
    a.seam * 0.14 +
    a.control * 0.10 +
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
  const variationCount = getSupportedVariationsForBowler(p).length;

  let score =
    p.bowlingRating * 0.42 +
    (p.overallRating ?? 75) * 0.08 +
    ((p.form ?? 70) - 70) * 0.18 +
    a.control * 0.17 +
    a.accuracy * 0.14 +
    a.variations * 0.12 +
    (prof.isSpinBowler ? a.spin * 0.18 : a.seam * 0.10) +
    Math.min(6, variationCount * 0.8);

  if (prof.isSpinBowler) score += 12;
  if (p1 === 'Wicket-Taking Leg Spinner' || p1 === 'Attacking Wrist Spinner' || p1 === 'Mystery Spinner') {
    score += 12;
  }
  if (
    p1 === 'Middle-Over Controller' ||
    p1 === 'Economical Finger Spinner' ||
    p1 === 'Economical Spin All-Rounder' ||
    p1 === 'Spin-Bowling All-Rounder'
  ) {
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
  const supportedVars = getSupportedVariationsForBowler(p);
  const hasYorker = supportedVars.some((v) => v.family === 'yorker');
  const hasSlower = supportedVars.some((v) => v.family === 'slower');

  let score =
    p.bowlingRating * 0.28 +
    (p.overallRating ?? 75) * 0.07 +
    ((p.form ?? 70) - 70) * 0.18 +
    a.deathOverSkill * 0.28 +
    a.yorkerSkill * 0.20 +
    a.slowerBallSkill * 0.12 +
    a.pressureHandling * 0.08;

  if (prof.isPaceBowler) score += 8;
  if (hasYorker) score += 4;
  if (hasSlower) score += 3;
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
 * Generates a complete, valid 20-over pre-match bowling plan (1..oversPerInnings)
 * using phase intelligence, quota preservation for death specialists, and balanced rotation.
 */
export function generateIntelligentBowlingPlan(
  xiPlayers: PlayerSummary[],
  conditions?: MatchConditions,
  rules: CompetitionRules = DEFAULT_COMPETITION_RULES
): PreMatchBowlingPlan {
  const totalOvers = rules.oversPerInnings || 20;
  const maxPerBowler = rules.maxOversPerBowler || 4;
  const ppOvers = rules.powerplayOvers || 6;
  const deathStart = Math.max(ppOvers + 1, totalOvers - 4); // Overs 16..20 (1-indexed)

  const pool = getCapableBowlers(xiPlayers);
  if (pool.length === 0) {
    return { assignments: [], isAutoGenerated: true };
  }

  const deathRanked = [...pool].sort(
    (a, b) => scoreDeathBowler(b.player, b.profile, conditions) - scoreDeathBowler(a.player, a.profile, conditions)
  );
  const topDeathIds = new Set(deathRanked.slice(0, Math.min(2, deathRanked.length)).map((x) => x.player.id));

  const counts = new Map<string, number>();
  for (const item of pool) counts.set(item.player.id, 0);

  const assignments: BowlingOverAssignment[] = [];
  const recentBowlers: string[] = [];

  for (let overNum = 1; overNum <= totalOvers; overNum++) {
    const phase: 'powerplay' | 'middle' | 'death' =
      overNum <= ppOvers ? 'powerplay' : overNum < deathStart ? 'middle' : 'death';
    const prevBowlerId = overNum > 1 ? assignments[overNum - 2].bowlerId : null;

    const candidates = pool.filter((item) => {
      const pid = item.player.id;
      const used = counts.get(pid) ?? 0;
      return pid !== prevBowlerId && used < maxPerBowler;
    });

    const usable = candidates.length > 0 ? candidates : pool.filter((item) => item.player.id !== prevBowlerId);
    let bestId = usable[0]?.player.id ?? pool[0].player.id;
    let bestScore = -Infinity;

    for (const item of usable) {
      const pid = item.player.id;
      const used = counts.get(pid) ?? 0;
      let s =
        phase === 'powerplay'
          ? scorePowerplayBowler(item.player, item.profile, conditions)
          : phase === 'middle'
            ? scoreMiddleBowler(item.player, item.profile, conditions)
            : scoreDeathBowler(item.player, item.profile, conditions);

      // Preserve top death specialists' overs for death phase (at least 2 overs left entering over 16)
      if (phase !== 'death' && topDeathIds.has(pid)) {
        const remaining = maxPerBowler - used;
        if (remaining <= 2) {
          s -= 26;
        } else if (phase === 'middle' && remaining <= 3) {
          s -= 10;
        }
      }

      // Encourage balanced distribution & avoid 2 bowlers alternating 4 times in a row
      s -= used * 5.5;
      const last4 = recentBowlers.slice(-4);
      const appearancesInLast4 = last4.filter((id) => id === pid).length;
      if (appearancesInLast4 >= 2) {
        s -= 18;
      }

      // Opening over bonus for best new-ball bowler
      if (overNum === 1 || overNum === 2) {
        s += scorePowerplayBowler(item.player, item.profile, conditions) * 0.25;
      }

      if (s > bestScore) {
        bestScore = s;
        bestId = pid;
      }
    }

    counts.set(bestId, (counts.get(bestId) ?? 0) + 1);
    recentBowlers.push(bestId);
    assignments.push({
      overNumber: overNum,
      bowlerId: bestId,
      source: 'auto',
    });
  }

  return {
    assignments,
    isAutoGenerated: true,
  };
}

/**
 * Chooses the next bowler for the current over:
 * 1. Respects the authoritative preMatchBowlingPlan if an eligible bowler is assigned.
 * 2. Otherwise evaluates 18-factor AI bowling rotation intelligence (phase, matchups,
 *    bowler OVR/form/traits/style, recent spell economy, workload & death preservation).
 */
export function chooseNextBowlerForPhase(params: {
  bowlingCard: BowlingScorecardRow[];
  xiPlayers: PlayerSummary[];
  tactics: MatchTacticsPlan;
  over: number; // 0-indexed
  phase: 'powerplay' | 'middle' | 'death';
  lastBowlerId: string | null;
  rules: CompetitionRules;
  striker?: PlayerSummary | null;
  conditions?: MatchConditions;
  recentDeliveries?: DeliveryRecord[];
  inningsNumber?: 1 | 2;
  target?: number | null;
  runs?: number;
  isAI?: boolean;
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
  const eligibleSet = new Set(eligibleIds);

  // 1. Check authoritative pre-match 20-over bowling plan for this over (overNumber is 1-indexed)
  const plannedAssignment = params.tactics.preMatchBowlingPlan?.assignments?.find(
    (a) => a.overNumber === params.over + 1
  );
  if (plannedAssignment && eligibleSet.has(plannedAssignment.bowlerId)) {
    // Human manual plans or explicit manual assignments are always authoritative
    if (!params.isAI || plannedAssignment.source === 'manual') {
      return plannedAssignment.bowlerId;
    }
    // For AI auto-generated plans, follow the plan unless the bowler is getting heavily punished in this match
    const cardRow = eligible.find((r) => r.playerId === plannedAssignment.bowlerId);
    const oversBowled = (cardRow?.ballsBowled ?? 0) / 6;
    const isStrugglingBadly = oversBowled >= 2 && (cardRow?.economy ?? 0) >= 12.5 && (cardRow?.wickets ?? 0) === 0;
    if (!isStrugglingBadly) {
      return plannedAssignment.bowlerId;
    }
  }

  // Over 2 (index 1): second opening bowler if eligible
  if (params.over === 1 && params.tactics.openingBowlers[1] && eligibleSet.has(params.tactics.openingBowlers[1])) {
    return params.tactics.openingBowlers[1];
  }

  const preferredPool =
    params.phase === 'powerplay'
      ? params.tactics.powerplayBowlers
      : params.phase === 'middle'
        ? params.tactics.middleBowlers
        : params.tactics.deathBowlers;

  const strikerIntel = params.striker ? profileMap.get(params.striker.id)?.intel : null;
  const strikerWeakness = strikerIntel?.weakness?.toLowerCase() ?? '';
  const strikerPri = strikerIntel?.primaryTrait?.toLowerCase() ?? '';
  const strikerForm = params.striker?.form ?? 70;

  // Identify recent bowlers from recentDeliveries to prevent 2-bowler 8-over loops
  const recentOverBowlers: string[] = [];
  if (params.recentDeliveries && params.inningsNumber) {
    const seenOvers = new Set<number>();
    for (let i = params.recentDeliveries.length - 1; i >= 0; i--) {
      const d = params.recentDeliveries[i];
      if (d.inningsNumber !== params.inningsNumber) continue;
      if (!seenOvers.has(d.over)) {
        seenOvers.add(d.over);
        recentOverBowlers.push(d.bowlerId);
        if (seenOvers.size >= 4) break;
      }
    }
  }

  // Compute required run rate if chasing
  let requiredRunRate: number | null = null;
  if (params.inningsNumber === 2 && params.target != null && params.runs != null) {
    const oversLeft = Math.max(1, (params.rules.oversPerInnings || 20) - params.over);
    requiredRunRate = Math.max(0, params.target - params.runs) / oversLeft;
  }

  // Identify top death specialists in XI to preserve for overs 16-20
  const deathSpecialistIds = new Set(
    eligibleIds.filter((pid) => {
      const prof = profileMap.get(pid);
      const p = playerMap.get(pid);
      return Boolean(
        prof?.bowlingRoles.includes('death_over_specialist') ||
          (p && p.attributes.deathOverSkill >= 80)
      );
    })
  );

  const scoreCandidate = (pid: string, inPreferred: boolean): number => {
    const p = playerMap.get(pid);
    const prof = profileMap.get(pid);
    const cardRow = eligible.find((r) => r.playerId === pid);
    const ballsBowled = cardRow?.ballsBowled ?? 0;
    const oversBowled = ballsBowled / 6;
    if (!p || !prof) return -100;

    let score =
      params.phase === 'powerplay'
        ? scorePowerplayBowler(p, prof, params.conditions)
        : params.phase === 'middle'
          ? scoreMiddleBowler(p, prof, params.conditions)
          : scoreDeathBowler(p, prof, params.conditions);

    if (inPreferred) score += 12;

    // Workload & spell rotation: avoid 2 bowlers bowling 8 straight overs
    score -= oversBowled * 5.0;
    const recentAppearances = recentOverBowlers.filter((id) => id === pid).length;
    if (recentAppearances >= 2 && params.phase !== 'death') {
      score -= 16; // Rotate to a fresh bowler instead of repeating same 2-bowler pair
    } else if (recentAppearances === 0 && oversBowled < 2 && params.over >= 4) {
      score += 6; // Fresh bowler bonus
    }

    // Preserve death specialists during powerplay & middle overs
    if (params.phase !== 'death' && deathSpecialistIds.has(pid)) {
      const remainingOvers = params.rules.maxOversPerBowler - oversBowled;
      if (remainingOvers <= 2) {
        score -= 24;
      } else if (params.phase === 'middle' && remainingOvers <= 3) {
        score -= 10;
      }
    }

    // Current spell performance: reward wicket-taking/economy, penalize struggling bowlers
    if (oversBowled >= 1 && cardRow) {
      if (cardRow.wickets >= 2 && cardRow.economy < 8.5) score += 6;
      if (cardRow.economy > 11.0 && cardRow.wickets === 0) score -= 12;
      else if (cardRow.economy > 9.5 && cardRow.wickets === 0) score -= 5;
    }

    // Match pressure & RRR
    if (requiredRunRate !== null && requiredRunRate > 10.5) {
      score += (p.attributes.pressureHandling - 70) * 0.2 + (p.attributes.control - 70) * 0.15;
    }

    // Batter matchup: weaknesses, traits, handedness, form
    if (strikerWeakness) {
      if ((strikerWeakness.includes('spin') || strikerWeakness.includes('googly')) && prof.isSpinBowler) {
        score += 7;
      }
      if (
        (strikerWeakness.includes('swing') || strikerWeakness.includes('seam') || strikerWeakness.includes('short')) &&
        prof.isPaceBowler
      ) {
        score += 7;
      }
    }
    if (strikerPri.includes('spin-dominant') && prof.isSpinBowler) score -= 5;
    if (strikerPri.includes('pace-dominant') && prof.isPaceBowler) score -= 4;
    if (params.striker?.battingHand === 'Left' && p.bowlingStyle === 'Right-arm Offbreak') score += 4;
    if (params.striker?.battingHand === 'Right' && p.bowlingStyle === 'Left-arm Orthodox') score += 3;
    if (strikerForm >= 82) {
      // Against an in-form batter, favor higher control/variations
      score += (p.attributes.variations - 70) * 0.15;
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
