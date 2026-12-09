import type {
  CompetitionRules,
  InningsState,
  LiveMatchState,
  PlayerSummary,
} from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';

export interface BowlerEligibilityResult {
  eligible: boolean;
  reason: string | null;
  completedOvers: number;
  legalBallsInCurrentOver: number;
  remainingBalls: number;
  remainingOvers: number;
  canFinishCurrentOver: boolean;
  canStartAnotherOver: boolean;
}

/**
 * Central authoritative bowling eligibility validator.
 * Enforces:
 *  - Bowler belongs to the current fielding XI.
 *  - Bowler is in the innings bowlingCard (eligible to bowl).
 *  - Hard maximum overs per bowler (4.0 overs = 24 legal deliveries in T20).
 *  - No consecutive overs by the same bowler.
 *  - A bowler at 3.1..3.5 can finish the current over, but cannot start a 5th over.
 */
export function validateBowlerEligibility(
  _matchState: Pick<LiveMatchState, 'matchId' | 'status'> | null,
  innings: InningsState,
  bowlerId: string | null | undefined,
  nextOver: number,
  options?: {
    fieldingXI?: PlayerSummary[];
    rules?: CompetitionRules;
  }
): BowlerEligibilityResult {
  const rules = options?.rules ?? DEFAULT_COMPETITION_RULES;
  const maxLegalBalls = rules.maxOversPerBowler * 6;

  if (!bowlerId) {
    return {
      eligible: false,
      reason: 'No bowler assigned.',
      completedOvers: 0,
      legalBallsInCurrentOver: 0,
      remainingBalls: 0,
      remainingOvers: 0,
      canFinishCurrentOver: false,
      canStartAnotherOver: false,
    };
  }

  if (options?.fieldingXI && !options.fieldingXI.some((p) => p.id === bowlerId)) {
    return {
      eligible: false,
      reason: 'Player does not belong to the current fielding XI.',
      completedOvers: 0,
      legalBallsInCurrentOver: 0,
      remainingBalls: 0,
      remainingOvers: 0,
      canFinishCurrentOver: false,
      canStartAnotherOver: false,
    };
  }

  const card = innings.bowlingCard.find((b) => b.playerId === bowlerId);
  if (!card) {
    return {
      eligible: false,
      reason: 'Player is not an eligible bowler in this innings.',
      completedOvers: 0,
      legalBallsInCurrentOver: 0,
      remainingBalls: 0,
      remainingOvers: 0,
      canFinishCurrentOver: false,
      canStartAnotherOver: false,
    };
  }

  const ballsBowled = card.ballsBowled;
  const completedOvers = Math.floor(ballsBowled / 6);
  const legalBallsInCurrentOver = ballsBowled % 6;
  const remainingBalls = Math.max(0, maxLegalBalls - ballsBowled);
  const remainingOvers = Math.max(0, rules.maxOversPerBowler - completedOvers);

  const isMidOver = innings.legalBalls % 6 !== 0;
  const canFinishCurrentOver =
    isMidOver && innings.currentBowlerId === bowlerId && remainingBalls > 0;
  const canStartAnotherOver = completedOvers < rules.maxOversPerBowler;

  // Hard 4.0-over limit
  if (ballsBowled >= maxLegalBalls || completedOvers >= rules.maxOversPerBowler) {
    return {
      eligible: false,
      reason: `Bowler has already completed the maximum ${rules.maxOversPerBowler} overs.`,
      completedOvers,
      legalBallsInCurrentOver,
      remainingBalls: 0,
      remainingOvers: 0,
      canFinishCurrentOver: false,
      canStartAnotherOver: false,
    };
  }

  // Consecutive over check (only applies when starting a new over)
  if (!isMidOver && innings.lastBowlerId === bowlerId) {
    return {
      eligible: false,
      reason: 'The same bowler cannot bowl consecutive overs.',
      completedOvers,
      legalBallsInCurrentOver,
      remainingBalls,
      remainingOvers,
      canFinishCurrentOver: false,
      canStartAnotherOver: false,
    };
  }

  if (nextOver >= rules.oversPerInnings) {
    return {
      eligible: false,
      reason: 'Innings overs are already complete.',
      completedOvers,
      legalBallsInCurrentOver,
      remainingBalls,
      remainingOvers,
      canFinishCurrentOver: false,
      canStartAnotherOver: false,
    };
  }

  return {
    eligible: true,
    reason: null,
    completedOvers,
    legalBallsInCurrentOver,
    remainingBalls,
    remainingOvers,
    canFinishCurrentOver,
    canStartAnotherOver,
  };
}
