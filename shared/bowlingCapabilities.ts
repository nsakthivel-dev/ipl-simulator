import type {
  BowlingArm,
  BowlingLine,
  BowlingStyle,
  DeliveryLength,
  DeliveryStrategy,
  LiveBowlingTactics,
  PlayerSummary,
} from './types.js';
import { getPlayerIntelligence, type PlayerIntelligenceRecord } from './playerIntelligence.js';

export type DeliveryFamily =
  | 'yorker'
  | 'bouncer'
  | 'slower'
  | 'swing'
  | 'seam'
  | 'spin_variation'
  | 'spin_stock'
  | 'pace_stock';

export type BowlingSubStyle =
  | 'leg_spin'
  | 'off_spin'
  | 'left_arm_orthodox'
  | 'left_arm_wrist'
  | 'fast'
  | 'medium'
  | 'none';

export interface BowlingVariationSpec {
  id: string;
  name: string;
  family: DeliveryFamily;
  category: 'pace' | 'spin';
  allowedSubStyles: BowlingSubStyle[];
  defaultLine: BowlingLine;
  defaultLength: DeliveryLength;
  difficulty: number;
  movement: number;
  paceScale: number;
  flight: number;
  bounce: number;
  deception: number;
  scoringRisk: number;
  boundaryRisk: number;
  wicketThreat: number;
}

export const ALL_BOWLING_VARIATIONS: BowlingVariationSpec[] = [
  // === LEG SPINNER (Right-arm Legbreak) ===
  {
    id: 'leg_break',
    name: 'Leg Break',
    family: 'spin_stock',
    category: 'spin',
    allowedSubStyles: ['leg_spin'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.18,
    movement: 0.78,
    paceScale: 0.72,
    flight: 0.78,
    bounce: 0.56,
    deception: 0.55,
    scoringRisk: 0.96,
    boundaryRisk: 0.98,
    wicketThreat: 1.14,
  },
  {
    id: 'stock_leg_spin',
    name: 'Stock Leg Spin',
    family: 'spin_stock',
    category: 'spin',
    allowedSubStyles: ['leg_spin'],
    defaultLine: 'stumps',
    defaultLength: 'good',
    difficulty: 0.14,
    movement: 0.65,
    paceScale: 0.75,
    flight: 0.70,
    bounce: 0.52,
    deception: 0.42,
    scoringRisk: 0.90,
    boundaryRisk: 0.92,
    wicketThreat: 1.05,
  },
  {
    id: 'googly',
    name: 'Googly',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['leg_spin'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.31,
    movement: 0.80,
    paceScale: 0.76,
    flight: 0.72,
    bounce: 0.54,
    deception: 0.88,
    scoringRisk: 0.94,
    boundaryRisk: 0.96,
    wicketThreat: 1.24,
  },
  {
    id: 'flipper',
    name: 'Flipper',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['leg_spin', 'left_arm_wrist'],
    defaultLine: 'stumps',
    defaultLength: 'full',
    difficulty: 0.29,
    movement: 0.35,
    paceScale: 0.84,
    flight: 0.42,
    bounce: 0.30,
    deception: 0.78,
    scoringRisk: 0.88,
    boundaryRisk: 0.86,
    wicketThreat: 1.16,
  },
  {
    id: 'top_spinner',
    name: 'Top Spinner',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['leg_spin', 'off_spin', 'left_arm_orthodox', 'left_arm_wrist'],
    defaultLine: 'stumps',
    defaultLength: 'full',
    difficulty: 0.24,
    movement: 0.30,
    paceScale: 0.78,
    flight: 0.74,
    bounce: 0.76,
    deception: 0.66,
    scoringRisk: 0.93,
    boundaryRisk: 0.94,
    wicketThreat: 1.12,
  },
  {
    id: 'slider',
    name: 'Slider',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['leg_spin', 'left_arm_orthodox', 'left_arm_wrist'],
    defaultLine: 'stumps',
    defaultLength: 'good',
    difficulty: 0.23,
    movement: 0.32,
    paceScale: 0.85,
    flight: 0.45,
    bounce: 0.42,
    deception: 0.70,
    scoringRisk: 0.87,
    boundaryRisk: 0.88,
    wicketThreat: 1.10,
  },

  // === OFF SPINNER (Right-arm Offbreak) ===
  {
    id: 'off_break',
    name: 'Off Break',
    family: 'spin_stock',
    category: 'spin',
    allowedSubStyles: ['off_spin'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.14,
    movement: 0.72,
    paceScale: 0.74,
    flight: 0.68,
    bounce: 0.54,
    deception: 0.48,
    scoringRisk: 0.88,
    boundaryRisk: 0.90,
    wicketThreat: 1.06,
  },
  {
    id: 'stock_off_spin',
    name: 'Stock Off Spin',
    family: 'spin_stock',
    category: 'spin',
    allowedSubStyles: ['off_spin'],
    defaultLine: 'stumps',
    defaultLength: 'good',
    difficulty: 0.12,
    movement: 0.60,
    paceScale: 0.76,
    flight: 0.62,
    bounce: 0.50,
    deception: 0.38,
    scoringRisk: 0.85,
    boundaryRisk: 0.88,
    wicketThreat: 1.00,
  },
  {
    id: 'arm_ball',
    name: 'Arm Ball',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['off_spin', 'left_arm_orthodox'],
    defaultLine: 'stumps',
    defaultLength: 'good',
    difficulty: 0.22,
    movement: 0.36,
    paceScale: 0.84,
    flight: 0.48,
    bounce: 0.46,
    deception: 0.72,
    scoringRisk: 0.86,
    boundaryRisk: 0.88,
    wicketThreat: 1.14,
  },
  {
    id: 'doosra',
    name: 'Doosra',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['off_spin'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.35,
    movement: 0.74,
    paceScale: 0.78,
    flight: 0.64,
    bounce: 0.54,
    deception: 0.90,
    scoringRisk: 0.92,
    boundaryRisk: 0.94,
    wicketThreat: 1.22,
  },
  {
    id: 'carrom_ball',
    name: 'Carrom Ball',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['off_spin'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.33,
    movement: 0.72,
    paceScale: 0.80,
    flight: 0.60,
    bounce: 0.56,
    deception: 0.88,
    scoringRisk: 0.90,
    boundaryRisk: 0.92,
    wicketThreat: 1.20,
  },

  // === LEFT-ARM ORTHODOX ===
  {
    id: 'orthodox_spin',
    name: 'Orthodox Spin',
    family: 'spin_stock',
    category: 'spin',
    allowedSubStyles: ['left_arm_orthodox'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.13,
    movement: 0.70,
    paceScale: 0.75,
    flight: 0.68,
    bounce: 0.52,
    deception: 0.46,
    scoringRisk: 0.87,
    boundaryRisk: 0.89,
    wicketThreat: 1.06,
  },
  {
    id: 'flighted_delivery',
    name: 'Flighted Delivery',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['left_arm_orthodox'],
    defaultLine: 'off_side',
    defaultLength: 'full',
    difficulty: 0.21,
    movement: 0.76,
    paceScale: 0.68,
    flight: 0.90,
    bounce: 0.55,
    deception: 0.70,
    scoringRisk: 0.98,
    boundaryRisk: 1.02,
    wicketThreat: 1.16,
  },
  {
    id: 'quicker_delivery',
    name: 'Quicker Delivery',
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['left_arm_orthodox'],
    defaultLine: 'stumps',
    defaultLength: 'good',
    difficulty: 0.20,
    movement: 0.26,
    paceScale: 0.88,
    flight: 0.35,
    bounce: 0.45,
    deception: 0.66,
    scoringRisk: 0.84,
    boundaryRisk: 0.85,
    wicketThreat: 1.08,
  },

  // === LEFT-ARM WRIST SPINNER / CHINAMAN ===
  {
    id: 'wrist_spin',
    name: 'Wrist Spin',
    family: 'spin_stock',
    category: 'spin',
    allowedSubStyles: ['left_arm_wrist'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.19,
    movement: 0.80,
    paceScale: 0.73,
    flight: 0.76,
    bounce: 0.58,
    deception: 0.60,
    scoringRisk: 0.94,
    boundaryRisk: 0.96,
    wicketThreat: 1.15,
  },
  {
    id: 'wrong_un',
    name: "Wrong'un",
    family: 'spin_variation',
    category: 'spin',
    allowedSubStyles: ['left_arm_wrist'],
    defaultLine: 'stumps',
    defaultLength: 'good',
    difficulty: 0.32,
    movement: 0.82,
    paceScale: 0.76,
    flight: 0.72,
    bounce: 0.54,
    deception: 0.90,
    scoringRisk: 0.94,
    boundaryRisk: 0.95,
    wicketThreat: 1.24,
  },

  // === FAST & MEDIUM PACE BOWLERS ===
  {
    id: 'stock_seam',
    name: 'Stock Seam Delivery',
    family: 'pace_stock',
    category: 'pace',
    allowedSubStyles: ['fast', 'medium'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.12,
    movement: 0.45,
    paceScale: 1.00,
    flight: 0.15,
    bounce: 0.65,
    deception: 0.25,
    scoringRisk: 0.92,
    boundaryRisk: 0.92,
    wicketThreat: 1.00,
  },
  {
    id: 'good_length_seam',
    name: 'Good-Length Seam Delivery',
    family: 'seam',
    category: 'pace',
    allowedSubStyles: ['medium', 'fast'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.16,
    movement: 0.58,
    paceScale: 0.96,
    flight: 0.18,
    bounce: 0.68,
    deception: 0.38,
    scoringRisk: 0.88,
    boundaryRisk: 0.89,
    wicketThreat: 1.10,
  },
  {
    id: 'inswinger',
    name: 'Inswinger',
    family: 'swing',
    category: 'pace',
    allowedSubStyles: ['medium', 'fast'],
    defaultLine: 'stumps',
    defaultLength: 'full',
    difficulty: 0.23,
    movement: 0.78,
    paceScale: 0.96,
    flight: 0.25,
    bounce: 0.48,
    deception: 0.64,
    scoringRisk: 0.94,
    boundaryRisk: 0.95,
    wicketThreat: 1.18,
  },
  {
    id: 'outswinger',
    name: 'Outswinger',
    family: 'swing',
    category: 'pace',
    allowedSubStyles: ['medium', 'fast'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.23,
    movement: 0.78,
    paceScale: 0.96,
    flight: 0.25,
    bounce: 0.52,
    deception: 0.64,
    scoringRisk: 0.91,
    boundaryRisk: 0.93,
    wicketThreat: 1.16,
  },
  {
    id: 'yorker',
    name: 'Yorker',
    family: 'yorker',
    category: 'pace',
    allowedSubStyles: ['fast', 'medium'],
    defaultLine: 'stumps',
    defaultLength: 'yorker',
    difficulty: 0.35,
    movement: 0.30,
    paceScale: 1.04,
    flight: 0.10,
    bounce: 0.18,
    deception: 0.52,
    scoringRisk: 0.78,
    boundaryRisk: 0.72,
    wicketThreat: 1.16,
  },
  {
    id: 'wide_yorker',
    name: 'Wide Yorker',
    family: 'yorker',
    category: 'pace',
    allowedSubStyles: ['fast'],
    defaultLine: 'off_side',
    defaultLength: 'yorker',
    difficulty: 0.39,
    movement: 0.25,
    paceScale: 1.02,
    flight: 0.10,
    bounce: 0.18,
    deception: 0.54,
    scoringRisk: 0.76,
    boundaryRisk: 0.68,
    wicketThreat: 0.96,
  },
  {
    id: 'bouncer',
    name: 'Bouncer',
    family: 'bouncer',
    category: 'pace',
    allowedSubStyles: ['fast'],
    defaultLine: 'stumps',
    defaultLength: 'short',
    difficulty: 0.27,
    movement: 0.20,
    paceScale: 1.08,
    flight: 0.10,
    bounce: 0.95,
    deception: 0.45,
    scoringRisk: 1.02,
    boundaryRisk: 1.08,
    wicketThreat: 1.12,
  },
  {
    id: 'slower_ball',
    name: 'Slower Ball',
    family: 'slower',
    category: 'pace',
    allowedSubStyles: ['fast', 'medium'],
    defaultLine: 'off_side',
    defaultLength: 'back_of_length',
    difficulty: 0.26,
    movement: 0.30,
    paceScale: 0.76,
    flight: 0.35,
    bounce: 0.58,
    deception: 0.80,
    scoringRisk: 0.84,
    boundaryRisk: 0.84,
    wicketThreat: 1.12,
  },
  {
    id: 'cutter',
    name: 'Cutter',
    family: 'slower',
    category: 'pace',
    allowedSubStyles: ['fast', 'medium'],
    defaultLine: 'off_side',
    defaultLength: 'good',
    difficulty: 0.25,
    movement: 0.58,
    paceScale: 0.80,
    flight: 0.25,
    bounce: 0.60,
    deception: 0.76,
    scoringRisk: 0.83,
    boundaryRisk: 0.83,
    wicketThreat: 1.10,
  },
  {
    id: 'knuckle_ball',
    name: 'Knuckle Ball',
    family: 'slower',
    category: 'pace',
    allowedSubStyles: ['fast'],
    defaultLine: 'stumps',
    defaultLength: 'back_of_length',
    difficulty: 0.34,
    movement: 0.35,
    paceScale: 0.74,
    flight: 0.40,
    bounce: 0.54,
    deception: 0.88,
    scoringRisk: 0.84,
    boundaryRisk: 0.84,
    wicketThreat: 1.14,
  },
];

export const VARIATION_BY_ID = new Map<string, BowlingVariationSpec>(
  ALL_BOWLING_VARIATIONS.map((v) => [v.id, v])
);

export function getBowlingArm(style: BowlingStyle): BowlingArm | null {
  if (style === 'None') return null;
  if (style.startsWith('Left-arm')) return 'Left Arm';
  return 'Right Arm';
}

export function getBowlingSubStyle(style: BowlingStyle): BowlingSubStyle {
  switch (style) {
    case 'Right-arm Legbreak':
      return 'leg_spin';
    case 'Right-arm Offbreak':
      return 'off_spin';
    case 'Left-arm Orthodox':
      return 'left_arm_orthodox';
    case 'Left-arm Wrist-spin':
      return 'left_arm_wrist';
    case 'Right-arm Fast':
    case 'Left-arm Fast':
      return 'fast';
    case 'Right-arm Medium':
    case 'Left-arm Medium':
      return 'medium';
    default:
      return 'none';
  }
}

export function getSupportedVariationsForBowler(
  player: Pick<PlayerSummary, 'id' | 'bowlingStyle' | 'attributes' | 'overallRating'> & {
    intel?: PlayerIntelligenceRecord | null;
  }
): BowlingVariationSpec[] {
  const subStyle = getBowlingSubStyle(player.bowlingStyle);
  if (subStyle === 'none') return [];

  const intel = player.intel ?? getPlayerIntelligence(player.id);
  const pri = (intel?.primaryTrait ?? '').toLowerCase();
  const sec = (intel?.secondaryTrait ?? '').toLowerCase();
  const varSkill = player.attributes?.variations ?? 60;
  const slowerSkill = player.attributes?.slowerBallSkill ?? 60;
  const yorkerSkill = player.attributes?.yorkerSkill ?? 60;
  const swingSkill = player.attributes?.swing ?? 60;

  return ALL_BOWLING_VARIATIONS.filter((v) => {
    if (!v.allowedSubStyles.includes(subStyle)) return false;

    // Capability gating for specialist variations
    if (v.id === 'googly') {
      return (
        pri.includes('mystery') ||
        pri.includes('leg spinner') ||
        pri.includes('wrist spinner') ||
        sec.includes('googly') ||
        varSkill >= 62
      );
    }
    if (v.id === 'flipper') {
      return pri.includes('mystery') || pri.includes('wrist') || varSkill >= 68 || player.overallRating >= 78;
    }
    if (v.id === 'doosra') {
      return pri.includes('mystery') || sec.includes('doosra') || varSkill >= 72;
    }
    if (v.id === 'carrom_ball') {
      return pri.includes('mystery') || sec.includes('carrom') || varSkill >= 70;
    }
    if (v.id === 'wrong_un') {
      return pri.includes('mystery') || pri.includes('wrist') || varSkill >= 60;
    }
    if (v.id === 'knuckle_ball') {
      return pri.includes('slower-ball') || sec.includes('slower') || slowerSkill >= 68 || varSkill >= 68;
    }
    if (v.id === 'wide_yorker') {
      return pri.includes('yorker') || sec.includes('yorker') || yorkerSkill >= 65;
    }
    if (v.id === 'inswinger' || v.id === 'outswinger') {
      if (subStyle === 'medium') return true;
      return pri.includes('swing') || sec.includes('swing') || swingSkill >= 64;
    }
    if (v.id === 'yorker' && subStyle === 'medium') {
      return yorkerSkill >= 55 || pri.includes('yorker');
    }

    return true;
  });
}

export function getSupportedLengthsForBowler(style: BowlingStyle): DeliveryLength[] {
  const subStyle = getBowlingSubStyle(style);
  if (subStyle === 'fast' || subStyle === 'medium') {
    return ['yorker', 'full', 'good', 'back_of_length', 'short'];
  }
  if (subStyle === 'none') {
    return ['good'];
  }
  // Spinners can bowl yorker (darted in), full, good, back of a length; not genuine bouncer short
  return ['yorker', 'full', 'good', 'back_of_length'];
}

export const DELIVERY_LENGTH_LABELS: Record<DeliveryLength, string> = {
  yorker: 'Yorker',
  full: 'Full',
  good: 'Good Length',
  back_of_length: 'Back of a Length',
  short: 'Short',
};

export const BOWLING_LINE_LABELS: Record<BowlingLine, string> = {
  leg_side: 'Leg-Side',
  stumps: 'Stumps',
  off_side: 'Off-Side',
};

export const BOWLING_POSITION_LABELS: Record<'over_the_wicket' | 'around_the_wicket', string> = {
  over_the_wicket: 'Over the Wicket',
  around_the_wicket: 'Around the Wicket',
};

export function getDefaultLiveBowlingTactics(
  player: Pick<PlayerSummary, 'id' | 'bowlingStyle' | 'attributes' | 'overallRating'>
): LiveBowlingTactics {
  const variations = getSupportedVariationsForBowler(player);
  const first = variations[0];
  return {
    line: first?.defaultLine ?? 'off_side',
    length: first?.defaultLength ?? 'good',
    variationId: first?.id ?? (getBowlingSubStyle(player.bowlingStyle) === 'none' ? 'stock_seam' : 'good_length_seam'),
    position: 'over_the_wicket',
  };
}

export function validateLiveBowlingTactics(
  player: Pick<PlayerSummary, 'id' | 'bowlingStyle' | 'attributes' | 'overallRating'>,
  tactics?: Partial<LiveBowlingTactics> | null
): LiveBowlingTactics {
  const variations = getSupportedVariationsForBowler(player);
  const lengths = getSupportedLengthsForBowler(player.bowlingStyle);
  const defaults = getDefaultLiveBowlingTactics(player);

  const line: BowlingLine =
    tactics?.line === 'leg_side' || tactics?.line === 'off_side' || tactics?.line === 'stumps'
      ? tactics.line
      : defaults.line;

  const length: DeliveryLength =
    tactics?.length && lengths.includes(tactics.length) ? tactics.length : defaults.length;

  const variationId =
    tactics?.variationId && variations.some((v) => v.id === tactics.variationId)
      ? tactics.variationId
      : defaults.variationId;

  const position =
    tactics?.position === 'around_the_wicket' || tactics?.position === 'over_the_wicket'
      ? tactics.position
      : 'over_the_wicket';

  return { line, length, variationId, position };
}

export function mapVariationToLegacyStrategy(variationId: string): DeliveryStrategy {
  const v = VARIATION_BY_ID.get(variationId);
  if (!v) return 'Good length';
  switch (v.family) {
    case 'yorker':
      return 'Yorker';
    case 'bouncer':
      return 'Bouncer';
    case 'slower':
      return 'Slower ball';
    case 'swing':
      return 'Swing';
    case 'spin_variation':
      return 'Spin variation';
    default:
      return 'Good length';
  }
}
