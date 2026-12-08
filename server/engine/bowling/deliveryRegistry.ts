import type { BowlingStyle, DeliveryRecord, DeliveryStrategy, PlayerSummary } from '../../../shared/types.js';
import type { MatchPhase } from '../fielding.js';
import { getPlayerIntelligence } from '../../../shared/playerIntelligence.js';
import { getPrimaryTraitSpec, getSecondaryTraitSpec } from '../traits/traitRegistry.js';
import { isPaceBowler, isSpinBowler } from '../tactics.js';
import type { SeededRNG } from '../rng.js';

export type DeliveryFamily =
  | 'yorker'
  | 'bouncer'
  | 'slower'
  | 'swing'
  | 'seam'
  | 'spin_variation'
  | 'spin_stock'
  | 'pace_stock';

export type DeliveryLine = 'off_stump' | 'outside_off' | 'stumps' | 'leg_stump';
export type DeliveryLength = 'yorker' | 'full' | 'good' | 'back_of_length' | 'short';

export interface DeliverySpec {
  id: string;
  name: string;
  family: DeliveryFamily;
  category: 'pace' | 'spin';
  line: DeliveryLine;
  length: DeliveryLength;
  difficulty: number; // 0.1 to 0.5
  wicketThreat: number;
  boundaryRisk: number;
}

export const DELIVERY_REGISTRY: DeliverySpec[] = [
  { id: 'good_length', name: 'Good length', family: 'pace_stock', category: 'pace', line: 'off_stump', length: 'good', difficulty: 0.12, wicketThreat: 1.0, boundaryRisk: 0.92 },
  { id: 'full_straight', name: 'Full straight', family: 'pace_stock', category: 'pace', line: 'stumps', length: 'full', difficulty: 0.16, wicketThreat: 1.04, boundaryRisk: 1.02 },
  { id: 'back_of_length', name: 'Back of a length', family: 'seam', category: 'pace', line: 'outside_off', length: 'back_of_length', difficulty: 0.15, wicketThreat: 0.98, boundaryRisk: 0.95 },
  { id: 'yorker', name: 'Yorker', family: 'yorker', category: 'pace', line: 'stumps', length: 'yorker', difficulty: 0.36, wicketThreat: 1.15, boundaryRisk: 0.72 },
  { id: 'wide_yorker', name: 'Wide yorker', family: 'yorker', category: 'pace', line: 'outside_off', length: 'yorker', difficulty: 0.40, wicketThreat: 0.95, boundaryRisk: 0.68 },
  { id: 'inswing', name: 'Inswing', family: 'swing', category: 'pace', line: 'stumps', length: 'full', difficulty: 0.24, wicketThreat: 1.18, boundaryRisk: 0.96 },
  { id: 'outswing', name: 'Outswing', family: 'swing', category: 'pace', line: 'outside_off', length: 'good', difficulty: 0.24, wicketThreat: 1.16, boundaryRisk: 0.94 },
  { id: 'seam_movement', name: 'Seam movement', family: 'seam', category: 'pace', line: 'off_stump', length: 'good', difficulty: 0.20, wicketThreat: 1.12, boundaryRisk: 0.92 },
  { id: 'slower_ball', name: 'Slower ball', family: 'slower', category: 'pace', line: 'outside_off', length: 'back_of_length', difficulty: 0.28, wicketThreat: 1.10, boundaryRisk: 0.85 },
  { id: 'off_cutter', name: 'Off-cutter', family: 'slower', category: 'pace', line: 'off_stump', length: 'good', difficulty: 0.26, wicketThreat: 1.08, boundaryRisk: 0.84 },
  { id: 'bouncer', name: 'Bouncer', family: 'bouncer', category: 'pace', line: 'stumps', length: 'short', difficulty: 0.28, wicketThreat: 1.12, boundaryRisk: 1.10 },
  { id: 'off_spin', name: 'Off-spin', family: 'spin_stock', category: 'spin', line: 'off_stump', length: 'good', difficulty: 0.14, wicketThreat: 1.02, boundaryRisk: 0.92 },
  { id: 'leg_spin', name: 'Leg-spin', family: 'spin_stock', category: 'spin', line: 'outside_off', length: 'good', difficulty: 0.20, wicketThreat: 1.12, boundaryRisk: 1.00 },
  { id: 'arm_ball', name: 'Arm ball', family: 'spin_variation', category: 'spin', line: 'stumps', length: 'good', difficulty: 0.24, wicketThreat: 1.14, boundaryRisk: 0.90 },
  { id: 'googly', name: 'Googly', family: 'spin_variation', category: 'spin', line: 'off_stump', length: 'good', difficulty: 0.30, wicketThreat: 1.22, boundaryRisk: 0.98 },
  { id: 'top_spinner', name: 'Top-spinner', family: 'spin_variation', category: 'spin', line: 'stumps', length: 'full', difficulty: 0.25, wicketThreat: 1.10, boundaryRisk: 0.95 },
  { id: 'slider', name: 'Slider', family: 'spin_variation', category: 'spin', line: 'stumps', length: 'good', difficulty: 0.24, wicketThreat: 1.08, boundaryRisk: 0.90 },
];

export interface OverRepetitionCounts {
  yorker: number;
  bouncer: number;
  slower: number;
  spin_variation: number;
  swing: number;
  seam: number;
  pace_stock: number;
  spin_stock: number;
}

export function getOverRepetitionCount(
  recentDeliveries: DeliveryRecord[],
  inningsNumber: 1 | 2,
  currentOver: number,
  bowlerId: string,
  family: DeliveryFamily
): number {
  let count = 0;
  for (const d of recentDeliveries) {
    if (d.inningsNumber !== inningsNumber || d.over !== currentOver || d.bowlerId !== bowlerId) continue;
    const c = (d.commentary || '').toLowerCase();
    if (family === 'yorker' && c.includes('yorker')) count++;
    else if (family === 'bouncer' && (c.includes('bouncer') || c.includes('short'))) count++;
    else if (family === 'slower' && (c.includes('slower') || c.includes('cutter'))) count++;
    else if (family === 'spin_variation' && (c.includes('googly') || c.includes('arm ball') || c.includes('slider'))) count++;
    else if (family === 'swing' && c.includes('swing')) count++;
  }
  return count;
}

/**
 * Implements exact yorker & delivery-family repetition balance table:
 * 1-2: 0, 3: small, 4: medium, 5: high, 6: very high (shifted by specialist tolerance 1 or 2)
 */
export function getRepetitionPenalty(attemptInOver: number, specialistTolerance: number): number {
  const effectiveAttempt = Math.max(1, attemptInOver - specialistTolerance);
  if (effectiveAttempt <= 2) return 0;
  if (effectiveAttempt === 3) return 0.06;
  if (effectiveAttempt === 4) return 0.13;
  if (effectiveAttempt === 5) return 0.21;
  return 0.30;
}

export function getBowlerYorkerTolerance(bowler: PlayerSummary): number {
  const intel = getPlayerIntelligence(bowler.id);
  const pri = getPrimaryTraitSpec(intel?.primaryTrait);
  const sec = getSecondaryTraitSpec(intel?.secondaryTrait);
  return Math.max(pri?.yorkerTolerance ?? 0, sec?.yorkerTolerance ?? 0);
}

export function selectBowlerDelivery(params: {
  bowler: PlayerSummary;
  striker: PlayerSummary;
  phase: MatchPhase;
  strategy: DeliveryStrategy;
  recentDeliveries: DeliveryRecord[];
  inningsNumber: 1 | 2;
  over: number;
  rng: SeededRNG;
}): DeliverySpec {
  const { bowler, striker, phase, strategy, recentDeliveries, inningsNumber, over, rng } = params;
  const isSpin = isSpinBowler(bowler.bowlingStyle);
  const pool = DELIVERY_REGISTRY.filter((d) => d.category === (isSpin ? 'spin' : 'pace'));
  const strikerIntel = getPlayerIntelligence(striker.id);
  const strikerWeak = (strikerIntel?.weakness || '').toLowerCase();
  const bowlerIntel = getPlayerIntelligence(bowler.id);
  const bowlerPri = (bowlerIntel?.primaryTrait || '').toLowerCase();

  const weights = pool.map((d) => {
    let w = 1.0;
    if (phase === 'powerplay') {
      if (d.family === 'swing' || d.family === 'seam' || d.id === 'good_length') w *= 1.8;
      if (d.family === 'yorker') w *= 0.4;
    } else if (phase === 'middle') {
      if (d.family === 'seam' || d.family === 'slower' || d.family === 'spin_stock' || d.family === 'spin_variation') w *= 1.5;
    } else {
      if (d.family === 'yorker' || d.family === 'slower') w *= 2.0;
      if (d.family === 'swing') w *= 0.5;
    }

    if (strategy === 'Yorker' && d.family === 'yorker') w *= 2.4;
    if (strategy === 'Slower ball' && d.family === 'slower') w *= 2.2;
    if (strategy === 'Bouncer' && d.family === 'bouncer') w *= 2.2;
    if (strategy === 'Swing' && d.family === 'swing') w *= 2.2;
    if (strategy === 'Spin variation' && d.family === 'spin_variation') w *= 2.2;

    if (bowlerPri.includes('yorker') && d.family === 'yorker') w *= 1.5;
    if (bowlerPri.includes('swing') && d.family === 'swing') w *= 1.5;
    if (bowlerPri.includes('slower') && d.family === 'slower') w *= 1.4;
    if (bowlerPri.includes('mystery') && d.family === 'spin_variation') w *= 1.5;

    // Exploit batter weakness intelligently
    if (strikerWeak.includes('yorker') && d.family === 'yorker') w *= 1.5;
    if (strikerWeak.includes('short ball') && d.family === 'bouncer') w *= 1.5;
    if (strikerWeak.includes('swing') && d.family === 'swing') w *= 1.4;
    if (strikerWeak.includes('googly') && d.id === 'googly') w *= 1.6;

    // Discourage excessive immediate repetition
    const prevSame = getOverRepetitionCount(recentDeliveries, inningsNumber, over, bowler.id, d.family);
    if (prevSame >= 2) w *= 0.45;
    return w;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.next() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[0];
}

export interface ExecutedDelivery {
  spec: DeliverySpec;
  executionQuality: number; // 0.5 to 1.25
  isFullToss: boolean;
  repetitionPenalty: number;
}

export function executeBowlerDelivery(params: {
  bowler: PlayerSummary;
  spec: DeliverySpec;
  fatigue: number;
  recentDeliveries: DeliveryRecord[];
  inningsNumber: 1 | 2;
  over: number;
  rng: SeededRNG;
}): ExecutedDelivery {
  const { bowler, spec, fatigue, recentDeliveries, inningsNumber, over, rng } = params;
  const attempts = getOverRepetitionCount(recentDeliveries, inningsNumber, over, bowler.id, spec.family) + 1;
  const tol = spec.family === 'yorker' ? getBowlerYorkerTolerance(bowler) : 0;
  const repPenalty = getRepetitionPenalty(attempts, tol);

  let relevantSkill = bowler.attributes.control;
  if (spec.family === 'yorker') relevantSkill = bowler.attributes.yorkerSkill;
  else if (spec.family === 'slower') relevantSkill = bowler.attributes.slowerBallSkill;
  else if (spec.family === 'swing') relevantSkill = bowler.attributes.swing;
  else if (spec.family === 'seam') relevantSkill = bowler.attributes.seam;
  else if (spec.family === 'spin_variation') relevantSkill = (bowler.attributes.spin + bowler.attributes.variations) / 2;
  else if (spec.family === 'spin_stock') relevantSkill = bowler.attributes.spin;

  const baseExec = (relevantSkill / 78) * fatigue - spec.difficulty * 0.25 - repPenalty + (rng.next() - 0.5) * 0.28;
  const executionQuality = Math.max(0.5, Math.min(1.25, baseExec));

  // Poorly executed yorker can turn into a full toss!
  const isFullToss = spec.family === 'yorker' && executionQuality < 0.72;

  return {
    spec,
    executionQuality,
    isFullToss,
    repetitionPenalty: repPenalty,
  };
}
