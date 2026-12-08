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
import { FIELD_PRESETS, validateFieldPlacement } from './fielding.js';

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
  battingOrder: string[]
): MatchTacticsPlan {
  const playerMap = new Map(xiPlayers.map((p) => [p.id, p]));
  const bowlers = xiPlayers
    .filter((p) => p.bowlingStyle !== 'None')
    .sort((a, b) => b.bowlingRating - a.bowlingRating);

  const pacers = bowlers.filter((b) => isPaceBowler(b.bowlingStyle));
  const spinners = bowlers.filter((b) => isSpinBowler(b.bowlingStyle));

  const opening1 = pacers[0]?.id || bowlers[0]?.id || xiPlayers[0]?.id;
  const opening2 = pacers[1]?.id || bowlers[1]?.id || bowlers[0]?.id || xiPlayers[1]?.id;

  const deathSorted = [...bowlers].sort(
    (a, b) => b.attributes.deathOverSkill - a.attributes.deathOverSkill
  );

  const batterApproaches: Record<string, BatterApproach> = {};
  battingOrder.forEach((pid, idx) => {
    const p = playerMap.get(pid);
    if (!p) return;
    if (idx <= 1) batterApproaches[pid] = 'Boundary Attacker';
    else if (idx <= 3) batterApproaches[pid] = 'Anchor';
    else if (p.role === 'Finisher' || idx >= 5) batterApproaches[pid] = 'Aggressive Finisher';
    else batterApproaches[pid] = 'Balanced';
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
    openingBowlers: [opening1, opening2],
    powerplayBowlers: bowlers.slice(0, 3).map((b) => b.id),
    middleBowlers: (spinners.length >= 2 ? spinners : bowlers.slice(1, 5)).map((b) => b.id),
    deathBowlers: deathSorted.slice(0, 3).map((b) => b.id),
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
