import type {
  BowlingOverAssignment,
  CompetitionRules,
  PlayerSummary,
  PreMatchBowlingPlan,
} from './types.js';
import { DEFAULT_COMPETITION_RULES } from './types.js';

export interface BowlingPlanValidationResult {
  valid: boolean;
  errors: string[];
  perOverErrors: Record<number, string>;
  bowlerCounts: Record<string, number>;
}

export function getEligiblePlanBowlers(xiPlayers: PlayerSummary[]): PlayerSummary[] {
  const realBowlers = xiPlayers.filter((p) => p.bowlingStyle !== 'None');
  // In standard IPL rules, at least 5 bowlers are in the XI; fallback only if unusual squad
  return realBowlers.length >= 5 ? realBowlers : xiPlayers;
}

export function validatePreMatchBowlingPlan(
  plan: PreMatchBowlingPlan | undefined | null,
  xiPlayers: PlayerSummary[],
  rules: CompetitionRules = DEFAULT_COMPETITION_RULES
): BowlingPlanValidationResult {
  const totalOvers = rules.oversPerInnings || 20;
  const maxPerBowler = rules.maxOversPerBowler || 4;
  const errors: string[] = [];
  const perOverErrors: Record<number, string> = {};
  const bowlerCounts: Record<string, number> = {};

  if (!plan || !Array.isArray(plan.assignments)) {
    return {
      valid: false,
      errors: [`20-over bowling plan is incomplete (0/${totalOvers} overs assigned).`],
      perOverErrors,
      bowlerCounts,
    };
  }

  const eligible = getEligiblePlanBowlers(xiPlayers);
  const eligibleSet = new Set(eligible.map((p) => p.id));
  const playerById = new Map(xiPlayers.map((p) => [p.id, p]));

  const byOver = new Map<number, BowlingOverAssignment>();
  for (const a of plan.assignments) {
    if (a && typeof a.overNumber === 'number') {
      byOver.set(a.overNumber, a);
    }
  }

  let prevBowlerId: string | null = null;
  let assignedCount = 0;

  for (let over = 1; over <= totalOvers; over++) {
    const a = byOver.get(over);
    if (!a || !a.bowlerId) {
      perOverErrors[over] = `Over ${over}: no bowler assigned.`;
      prevBowlerId = null;
      continue;
    }

    assignedCount++;
    const player = playerById.get(a.bowlerId);
    if (!player) {
      perOverErrors[over] = `Over ${over}: assigned bowler is not in the selected Playing XI.`;
      prevBowlerId = a.bowlerId;
      continue;
    }

    if (!eligibleSet.has(a.bowlerId)) {
      perOverErrors[over] = `Over ${over}: ${player.name} is not an eligible bowler.`;
    }

    if (prevBowlerId && prevBowlerId === a.bowlerId) {
      perOverErrors[over] = `Over ${over}: ${player.name} cannot bowl consecutive overs.`;
    }

    bowlerCounts[a.bowlerId] = (bowlerCounts[a.bowlerId] || 0) + 1;
    if (bowlerCounts[a.bowlerId] > maxPerBowler) {
      perOverErrors[over] = `Over ${over}: ${player.name} exceeds max ${maxPerBowler} overs (${bowlerCounts[a.bowlerId]}).`;
    }

    prevBowlerId = a.bowlerId;
  }

  if (assignedCount < totalOvers) {
    errors.push(`All ${totalOvers} overs must be assigned (${assignedCount}/${totalOvers} assigned).`);
  }

  for (const [pid, count] of Object.entries(bowlerCounts)) {
    if (count > maxPerBowler) {
      const name = playerById.get(pid)?.name || pid;
      errors.push(`${name} is assigned ${count} overs (max ${maxPerBowler}).`);
    }
  }

  const consecutiveOvers = Object.entries(perOverErrors)
    .filter(([, msg]) => msg.includes('consecutive'))
    .map(([ov]) => `Over ${ov}`);
  if (consecutiveOvers.length > 0) {
    errors.push(`Consecutive overs by same bowler at: ${consecutiveOvers.join(', ')}.`);
  }

  const ineligibleOvers = Object.entries(perOverErrors)
    .filter(([, msg]) => msg.includes('not in the selected') || msg.includes('not an eligible'))
    .map(([, msg]) => msg);
  if (ineligibleOvers.length > 0) {
    errors.push(...ineligibleOvers.slice(0, 3));
  }

  return {
    valid: errors.length === 0 && Object.keys(perOverErrors).length === 0 && assignedCount === totalOvers,
    errors,
    perOverErrors,
    bowlerCounts,
  };
}
