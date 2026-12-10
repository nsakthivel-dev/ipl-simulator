import type {
  BatterApproach,
  BowlingPlan,
  BowlingStyle,
  DeliveryStrategy,
  MatchConditions,
  MatchTacticsPlan,
  PlayerSummary,
  TeamBattingApproach,
} from '../../shared/types.js';
import { buildBowlingPlan, generateIntelligentBowlingPlan } from './bowlingPlanEngine.js';
import { getDefaultLiveBowlingTactics } from '../../shared/bowlingCapabilities.js';
import { FIELD_PRESETS, validateFieldPlacement } from './fielding.js';
import { classifyPlayerRole } from './playerRoleClassifier.js';

export function isSpinBowler(style: BowlingStyle): boolean {
  return (
    style === 'Right-arm Offbreak' ||
    style === 'Right-arm Legbreak' ||
    style === 'Left-arm Orthodox' ||
    style === 'Left-arm Wrist-spin'
  );
}

export function isPaceBowler(style: BowlingStyle): boolean {
  return (
    style === 'Right-arm Fast' ||
    style === 'Left-arm Fast' ||
    style === 'Right-arm Medium' ||
    style === 'Left-arm Medium'
  );
}

export function getAllowedDeliveryStrategies(style: BowlingStyle): DeliveryStrategy[] {
  if (isSpinBowler(style)) {
    return ['Good length', 'Spin variation', 'Slower ball'];
  }
  if (isPaceBowler(style)) {
    return ['Good length', 'Yorker', 'Slower ball', 'Bouncer', 'Swing'];
  }
  return ['Good length'];
}

export function validateDeliveryStrategyForBowler(
  strategy: DeliveryStrategy,
  style: BowlingStyle
): DeliveryStrategy {
  const allowed = getAllowedDeliveryStrategies(style);
  return allowed.includes(strategy) ? strategy : 'Good length';
}

export function buildDefaultTactics(
  xiPlayers: PlayerSummary[],
  battingOrder: string[],
  conditions?: MatchConditions
): MatchTacticsPlan {
  const playerMap = new Map(xiPlayers.map((p) => [p.id, p]));
  const bowlingPlan = buildBowlingPlan(xiPlayers, conditions);
  const preMatchBowlingPlan = generateIntelligentBowlingPlan(xiPlayers, conditions);
  const openingBowler = playerMap.get(preMatchBowlingPlan.assignments[0]?.bowlerId || bowlingPlan.openingBowlers[0]);
  const liveBowlingTactics = openingBowler ? getDefaultLiveBowlingTactics(openingBowler) : undefined;

  const batterApproaches: Record<string, BatterApproach> = {};
  battingOrder.forEach((pid, idx) => {
    const p = playerMap.get(pid);
    if (!p) return;
    const prof = classifyPlayerRole(p);
    if (idx <= 1) {
      batterApproaches[pid] = prof.battingRoles.includes('aggressive_opener')
        ? 'Boundary Attacker'
        : prof.intel?.primaryTrait === 'Innings Builder'
          ? 'Balanced'
          : 'Boundary Attacker';
    } else if (idx === 2) {
      batterApproaches[pid] = prof.intel?.primaryTrait === 'Aggressive Top-Order Batter' ? 'Balanced' : 'Anchor';
    } else if (prof.primaryTier === 'finisher' || prof.battingRoles.includes('finisher') || idx >= 5) {
      batterApproaches[pid] = 'Aggressive Finisher';
    } else if (prof.intel?.primaryTrait === 'Middle-Order Stabilizer') {
      batterApproaches[pid] = 'Anchor';
    } else if (prof.intel?.primaryTrait === 'Strike Rotator') {
      batterApproaches[pid] = 'Rotate Strike';
    } else {
      batterApproaches[pid] = 'Balanced';
    }
  });

  return {
    battingApproach: {
      powerplay: 'Aggressive',
      middle: 'Balanced',
      death: 'Very Aggressive',
    },
    batterApproaches,
    bowlingPlan: {
      powerplay: 'Wicket-taking',
      middle: 'Containment',
      death: 'Boundary protection',
    },
    deliveryStrategy: 'Good length',
    openingBowlers: bowlingPlan.openingBowlers,
    powerplayBowlers: bowlingPlan.powerplayBowlers,
    middleBowlers: bowlingPlan.middleBowlers,
    deathBowlers: bowlingPlan.deathBowlers,
    preMatchBowlingPlan,
    ...(liveBowlingTactics ? { liveBowlingTactics } : {}),
    fieldPreset: 'Powerplay',
    fieldPositions: validateFieldPlacement(FIELD_PRESETS.Powerplay, 0, { autoCorrect: true }).positions,
    powerplayField: validateFieldPlacement(FIELD_PRESETS.Powerplay, 0, { autoCorrect: true }).positions,
    middleOversField: validateFieldPlacement(FIELD_PRESETS.Balanced, 6, { autoCorrect: true }).positions,
    deathOversField: validateFieldPlacement(FIELD_PRESETS['Death Boundary'], 15, { autoCorrect: true }).positions,
    fieldPresetsByPhase: {
      powerplay: 'Powerplay',
      middle: 'Balanced',
      death: 'Death Boundary',
    },
  };
}

export function getTacticalRecommendation(params: {
  inningsNumber: 1 | 2;
  over: number;
  wickets: number;
  runs: number;
  target: number | null;
  conditions: MatchConditions;
  battingApproach: TeamBattingApproach;
  bowlingPlan: BowlingPlan;
}): {
  recommendedBatting: TeamBattingApproach;
  recommendedBowling: BowlingPlan;
  advisory: string;
} {
  const { inningsNumber, over, wickets, runs, target, conditions } = params;
  const oversLeft = Math.max(1, 20 - over);

  if (inningsNumber === 2 && target !== null) {
    const runsNeeded = Math.max(0, target - runs);
    const rrr = runsNeeded / oversLeft;
    if (rrr > 11.5) {
      return {
        recommendedBatting: 'Very Aggressive',
        recommendedBowling: 'Boundary protection',
        advisory: `Required rate is ${rrr.toFixed(1)} RPO. Attack boundaries immediately while protecting against yorkers.`,
      };
    }
    if (rrr < 6.5 && wickets >= 6) {
      return {
        recommendedBatting: 'Balanced',
        recommendedBowling: 'Wicket-taking',
        advisory: `Chase is under control (${rrr.toFixed(1)} RPO). Rotate strike and avoid reckless wickets.`,
      };
    }
  }

  if (wickets >= 5 && over < 14) {
    return {
      recommendedBatting: 'Defensive',
      recommendedBowling: 'Attacking',
      advisory: `${wickets} wickets down early — consolidate the partnership before launching in the death overs.`,
    };
  }

  if (over >= 15 && wickets <= 5) {
    return {
      recommendedBatting: 'Very Aggressive',
      recommendedBowling: 'Boundary protection',
      advisory: `Death overs with ${10 - wickets} wickets in hand: prime platform for a late surge.`,
    };
  }

  if (conditions.pitchType === 'spin-friendly' && over >= 6 && over < 15) {
    return {
      recommendedBatting: 'Balanced',
      recommendedBowling: 'Containment',
      advisory: `Surface assists spin in the middle overs — work the gaps and target straight boundaries.`,
    };
  }

  return {
    recommendedBatting: over < 6 ? 'Aggressive' : 'Balanced',
    recommendedBowling: over < 6 ? 'Wicket-taking' : 'Containment',
    advisory: 'Balanced phase — play the ball on merit and watch bowler matchups.',
  };
}
