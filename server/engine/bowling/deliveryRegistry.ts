import type {
  BowlingArm,
  BowlingLine,
  BowlingPosition,
  DeliveryLength,
  DeliveryRecord,
  DeliveryStrategy,
  FielderPosition,
  MatchConditions,
  PlayerSummary,
} from '../../../shared/types.js';
import type { MatchPhase } from '../fielding.js';
import { getPlayerIntelligence } from '../../../shared/playerIntelligence.js';
import { getPrimaryTraitSpec, getSecondaryTraitSpec } from '../traits/traitRegistry.js';
import { isSpinBowler } from '../tactics.js';
import type { SeededRNG } from '../rng.js';
import {
  ALL_BOWLING_VARIATIONS,
  getBowlingArm,
  getSupportedLengthsForBowler,
  getSupportedVariationsForBowler,
  VARIATION_BY_ID,
  type BowlingVariationSpec,
  type DeliveryFamily,
} from '../../../shared/bowlingCapabilities.js';

export type { DeliveryFamily, DeliveryLength };
export type DeliveryLine = 'off_stump' | 'outside_off' | 'stumps' | 'leg_stump';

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
  variation?: BowlingVariationSpec;
}

function mapBowlingLineToLegacy(line: BowlingLine): DeliveryLine {
  if (line === 'off_side') return 'outside_off';
  if (line === 'leg_side') return 'leg_stump';
  return 'stumps';
}

export function variationToDeliverySpec(v: BowlingVariationSpec): DeliverySpec {
  return {
    id: v.id,
    name: v.name,
    family: v.family,
    category: v.category,
    line: mapBowlingLineToLegacy(v.defaultLine),
    length: v.defaultLength,
    difficulty: v.difficulty,
    wicketThreat: v.wicketThreat,
    boundaryRisk: v.boundaryRisk,
    variation: v,
  };
}

export const DELIVERY_REGISTRY: DeliverySpec[] = ALL_BOWLING_VARIATIONS.map(variationToDeliverySpec);

export function getOverRepetitionCount(
  recentDeliveries: DeliveryRecord[],
  inningsNumber: 1 | 2,
  currentOver: number,
  bowlerId: string,
  family: DeliveryFamily,
  variationId?: string
): number {
  let count = 0;
  for (const d of recentDeliveries) {
    if (d.inningsNumber !== inningsNumber || d.over !== currentOver || d.bowlerId !== bowlerId) continue;
    if (variationId && d.deliveryVariation) {
      if (d.deliveryVariation === variationId) {
        count++;
        continue;
      }
      const dVar = VARIATION_BY_ID.get(d.deliveryVariation);
      if (dVar && dVar.family === family && family !== 'pace_stock' && family !== 'spin_stock') {
        count++;
        continue;
      }
    }
    const c = (d.commentary || '').toLowerCase();
    if (family === 'yorker' && c.includes('yorker')) count++;
    else if (family === 'bouncer' && (c.includes('bouncer') || c.includes('short'))) count++;
    else if (family === 'slower' && (c.includes('slower') || c.includes('cutter') || c.includes('knuckle'))) count++;
    else if (
      family === 'spin_variation' &&
      (c.includes('googly') ||
        c.includes('arm ball') ||
        c.includes('slider') ||
        c.includes('doosra') ||
        c.includes('carrom') ||
        c.includes('flipper') ||
        c.includes("wrong'un") ||
        c.includes('top spinner'))
    ) {
      count++;
    } else if (family === 'swing' && c.includes('swing')) count++;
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

export interface SelectedAIDeliveryTactics {
  spec: DeliverySpec;
  variation: BowlingVariationSpec;
  line: BowlingLine;
  length: DeliveryLength;
  position: BowlingPosition;
  bowlingArm: BowlingArm;
}

function getLastDeliveryByBowlerInOver(
  recentDeliveries: DeliveryRecord[],
  inningsNumber: 1 | 2,
  over: number,
  bowlerId: string
): DeliveryRecord | undefined {
  for (let i = recentDeliveries.length - 1; i >= 0; i--) {
    const d = recentDeliveries[i];
    if (d.inningsNumber === inningsNumber && d.over === over && d.bowlerId === bowlerId) {
      return d;
    }
  }
  return undefined;
}

export function selectAIDeliveryTactics(params: {
  bowler: PlayerSummary;
  striker: PlayerSummary;
  phase: MatchPhase;
  strategy?: DeliveryStrategy;
  recentDeliveries: DeliveryRecord[];
  inningsNumber: 1 | 2;
  over: number;
  conditions?: MatchConditions;
  fieldPositions?: FielderPosition[];
  requiredRunRate?: number | null;
  wickets?: number;
  rng: SeededRNG;
}): SelectedAIDeliveryTactics {
  const {
    bowler,
    striker,
    phase,
    strategy,
    recentDeliveries,
    inningsNumber,
    over,
    conditions,
    fieldPositions,
    requiredRunRate,
    rng,
  } = params;

  const supported = getSupportedVariationsForBowler(bowler);
  const pool = supported.length > 0 ? supported : [DELIVERY_REGISTRY[0].variation!];
  const strikerIntel = getPlayerIntelligence(striker.id);
  const strikerWeak = (strikerIntel?.weakness || '').toLowerCase();
  const strikerPri = (strikerIntel?.primaryTrait || '').toLowerCase();
  const strikerSec = (strikerIntel?.secondaryTrait || '').toLowerCase();

  const bowlerIntel = getPlayerIntelligence(bowler.id);
  const bowlerPri = (bowlerIntel?.primaryTrait || '').toLowerCase();
  const bowlerSec = (bowlerIntel?.secondaryTrait || '').toLowerCase();

  const lastBall = getLastDeliveryByBowlerInOver(recentDeliveries, inningsNumber, over, bowler.id);
  const isSpin = isSpinBowler(bowler.bowlingStyle);
  const bowlingArm: BowlingArm = getBowlingArm(bowler.bowlingStyle) ?? 'Right Arm';

  // 1. Score and pick variation
  const varWeights = pool.map((v) => {
    let w = 1.0;
    if (phase === 'powerplay') {
      if (v.family === 'swing' || v.family === 'seam' || v.family === 'pace_stock') w *= 1.85;
      if (v.family === 'spin_stock') w *= 1.35;
      if (v.family === 'yorker') w *= 0.45;
      if (v.id === 'flighted_delivery') w *= 0.65;
    } else if (phase === 'middle') {
      if (v.family === 'spin_stock' || v.family === 'spin_variation' || v.family === 'seam' || v.family === 'slower') {
        w *= 1.65;
      }
      if (v.family === 'yorker') w *= 0.7;
    } else {
      // Death overs: mix yorkers, slower balls, cutters, wide yorkers, and occasional bouncers — never only yorkers
      if (v.family === 'yorker') w *= 2.0;
      if (v.family === 'slower') w *= 1.95;
      if (v.id === 'wide_yorker') w *= 1.65;
      if (v.family === 'bouncer') w *= 1.15;
      if (v.family === 'swing') w *= 0.5;
    }

    if (strategy === 'Yorker' && v.family === 'yorker') w *= 2.0;
    if (strategy === 'Slower ball' && v.family === 'slower') w *= 1.9;
    if (strategy === 'Bouncer' && v.family === 'bouncer') w *= 1.9;
    if (strategy === 'Swing' && v.family === 'swing') w *= 1.9;
    if (strategy === 'Spin variation' && v.family === 'spin_variation') w *= 1.9;

    // Bowler trait & skill affinity
    if ((bowlerPri.includes('yorker') || bowlerSec.includes('yorker')) && v.family === 'yorker') w *= 1.45;
    if ((bowlerPri.includes('swing') || bowlerSec.includes('swing')) && v.family === 'swing') w *= 1.45;
    if ((bowlerPri.includes('slower') || bowlerSec.includes('slower')) && v.family === 'slower') w *= 1.45;
    if ((bowlerPri.includes('mystery') || bowlerSec.includes('googly')) && v.family === 'spin_variation') w *= 1.5;

    // Conditions
    if (conditions?.pitchType === 'spin-friendly' && v.category === 'spin') w *= 1.25;
    if ((conditions?.pitchType === 'pace-friendly' || conditions?.pitchType === 'green') && (v.family === 'seam' || v.family === 'swing')) {
      w *= 1.25;
    }
    if (conditions?.dewFactor && conditions.dewFactor > 0.45 && v.id === 'knuckle_ball') w *= 0.8;

    // Batter weakness & matchup
    if (strikerWeak.includes('yorker') && v.family === 'yorker') w *= 1.55;
    if (strikerWeak.includes('short ball') && v.family === 'bouncer') w *= 1.55;
    if ((strikerWeak.includes('swing') || strikerWeak.includes('moving ball')) && (v.family === 'swing' || v.family === 'seam')) w *= 1.45;
    if ((strikerWeak.includes('googly') || strikerWeak.includes('spin')) && (v.id === 'googly' || v.id === 'wrong_un' || v.id === 'doosra' || v.id === 'carrom_ball')) {
      w *= 1.6;
    }
    if (strikerSec.includes('yorker hitter') && v.family === 'yorker') w *= 0.72;
    if ((strikerPri.includes('pull shot') || strikerSec.includes('pull-shot') || strikerSec.includes('short-ball')) && v.family === 'bouncer') w *= 0.65;

    // Pressure adaptation
    if (requiredRunRate && requiredRunRate > 10.5 && (v.family === 'slower' || v.family === 'yorker' || v.family === 'spin_variation')) {
      w *= 1.25;
    }

    // Anti-repetition: strongly discourage repeating same exact variation back-to-back or >2 times in an over
    if (lastBall?.deliveryVariation === v.id) {
      w *= 0.28;
    }
    const prevSame = getOverRepetitionCount(recentDeliveries, inningsNumber, over, bowler.id, v.family, v.id);
    if (prevSame === 1) w *= 0.65;
    else if (prevSame >= 2) w *= 0.25;

    return Math.max(0.05, w);
  });

  const totalVarW = varWeights.reduce((a, b) => a + b, 0);
  let rVar = rng.next() * totalVarW;
  let chosenVar = pool[0];
  for (let i = 0; i < pool.length; i++) {
    rVar -= varWeights[i];
    if (rVar <= 0) {
      chosenVar = pool[i];
      break;
    }
  }

  // 2. Choose bowling line intelligently (leg_side, stumps, off_side)
  let legFielders = 0;
  let offFielders = 0;
  for (const fp of fieldPositions || []) {
    if (fp.isBowler || fp.isWicketkeeper) continue;
    if (fp.angleDeg >= 190 && fp.angleDeg <= 350) legFielders++;
    else if (fp.angleDeg >= 10 && fp.angleDeg <= 170) offFielders++;
  }

  const lineWeights: Record<BowlingLine, number> = {
    off_side: chosenVar.defaultLine === 'off_side' ? 1.5 : 1.0,
    stumps: chosenVar.defaultLine === 'stumps' ? 1.5 : 1.0,
    leg_side: chosenVar.defaultLine === 'leg_side' ? 1.3 : 0.65,
  };

  if (offFielders >= legFielders + 2) lineWeights.off_side *= 1.45;
  if (legFielders >= offFielders + 2) lineWeights.leg_side *= 1.45;
  if (strikerSec.includes('cover-drive') || strikerSec.includes('off-side')) {
    lineWeights.off_side *= 0.75;
    lineWeights.stumps *= 1.25;
  }
  if (strikerSec.includes('leg-side') || strikerSec.includes('pull-shot')) {
    lineWeights.leg_side *= 0.6;
    lineWeights.off_side *= 1.3;
  }
  if (bowlerSec.includes('stump-to-stump')) lineWeights.stumps *= 1.4;
  if (chosenVar.id === 'wide_yorker') {
    lineWeights.off_side *= 2.4;
    lineWeights.leg_side *= 0.2;
  }
  if (lastBall?.bowlingLine) {
    lineWeights[lastBall.bowlingLine] *= 0.65;
  }

  const lines: BowlingLine[] = ['off_side', 'stumps', 'leg_side'];
  const totalLineW = lines.reduce((s, l) => s + lineWeights[l], 0);
  let rLine = rng.next() * totalLineW;
  let chosenLine: BowlingLine = chosenVar.defaultLine;
  for (const l of lines) {
    rLine -= lineWeights[l];
    if (rLine <= 0) {
      chosenLine = l;
      break;
    }
  }

  // 3. Choose delivery length from supported lengths
  const supportedLengths = getSupportedLengthsForBowler(bowler.bowlingStyle);
  let chosenLength: DeliveryLength = chosenVar.defaultLength;
  if (!supportedLengths.includes(chosenLength)) {
    chosenLength = 'good';
  } else if (chosenVar.family !== 'yorker' && chosenVar.family !== 'bouncer') {
    // Allow subtle tactical length variation around the variation's natural length
    const lengthChoices = supportedLengths.filter((len) => len !== 'yorker' && (len !== 'short' || !isSpin));
    if (lengthChoices.length > 0 && rng.next() < 0.35) {
      chosenLength = rng.pick(lengthChoices);
    }
  }

  // 4. Choose bowling position (over_the_wicket vs around_the_wicket)
  let overProb = 0.72;
  if (bowlingArm === 'Left Arm' && striker.battingHand === 'Right') {
    overProb = isSpin ? 0.78 : 0.75; // natural angle across RHB
  } else if (bowlingArm === 'Right Arm' && striker.battingHand === 'Left') {
    overProb = isSpin ? 0.42 : 0.55; // off-spinner & right-arm seamer often go around the wicket to LHB
  } else if (bowlingArm === 'Left Arm' && striker.battingHand === 'Left') {
    overProb = 0.70;
  }
  const chosenPosition: BowlingPosition = rng.next() < overProb ? 'over_the_wicket' : 'around_the_wicket';

  return {
    spec: variationToDeliverySpec(chosenVar),
    variation: chosenVar,
    line: chosenLine,
    length: chosenLength,
    position: chosenPosition,
    bowlingArm,
  };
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
  return selectAIDeliveryTactics(params).spec;
}

export interface ExecutedDelivery {
  spec: DeliverySpec;
  line: BowlingLine;
  length: DeliveryLength;
  position: BowlingPosition;
  bowlingArm: BowlingArm;
  executionQuality: number; // 0.5 to 1.25
  isFullToss: boolean;
  repetitionPenalty: number;
  boundaryRiskMod: number;
  wicketThreatMod: number;
  dotMod: number;
  extraRiskMod: number;
  bowledLbwBias: number;
}

export function executeBowlerDelivery(params: {
  bowler: PlayerSummary;
  striker?: PlayerSummary;
  spec: DeliverySpec;
  line?: BowlingLine;
  length?: DeliveryLength;
  position?: BowlingPosition;
  bowlingArm?: BowlingArm | null;
  fatigue: number;
  recentDeliveries: DeliveryRecord[];
  inningsNumber: 1 | 2;
  over: number;
  conditions?: MatchConditions;
  fieldPositions?: FielderPosition[];
  rng: SeededRNG;
}): ExecutedDelivery {
  const {
    bowler,
    striker,
    spec,
    fatigue,
    recentDeliveries,
    inningsNumber,
    over,
    conditions,
    fieldPositions,
    rng,
  } = params;

  const variation = spec.variation ?? VARIATION_BY_ID.get(spec.id);
  const line: BowlingLine = params.line ?? variation?.defaultLine ?? 'off_side';
  const length: DeliveryLength = params.length ?? variation?.defaultLength ?? spec.length;
  const position: BowlingPosition = params.position ?? 'over_the_wicket';
  const bowlingArm: BowlingArm = params.bowlingArm ?? getBowlingArm(bowler.bowlingStyle) ?? 'Right Arm';

  const attempts =
    getOverRepetitionCount(recentDeliveries, inningsNumber, over, bowler.id, spec.family, spec.id) + 1;
  const tol = spec.family === 'yorker' ? getBowlerYorkerTolerance(bowler) : 0;
  const repPenalty = getRepetitionPenalty(attempts, tol);

  let relevantSkill = bowler.attributes.control;
  if (spec.family === 'yorker') relevantSkill = bowler.attributes.yorkerSkill;
  else if (spec.family === 'slower') relevantSkill = bowler.attributes.slowerBallSkill;
  else if (spec.family === 'swing') relevantSkill = bowler.attributes.swing;
  else if (spec.family === 'seam') relevantSkill = bowler.attributes.seam;
  else if (spec.family === 'spin_variation') relevantSkill = (bowler.attributes.spin + bowler.attributes.variations) / 2;
  else if (spec.family === 'spin_stock') relevantSkill = bowler.attributes.spin;

  // Factor in OVR, form, primary/secondary traits, and weakness
  const bowlerIntel = getPlayerIntelligence(bowler.id);
  const priSpec = getPrimaryTraitSpec(bowlerIntel?.primaryTrait);
  const secSpec = getSecondaryTraitSpec(bowlerIntel?.secondaryTrait);
  const traitExecBonus = (priSpec?.execMod ?? 0) + (secSpec?.execMod ?? 0) * 0.6;
  const formBonus = ((bowler.form ?? 70) - 70) / 250; // -0.12 to +0.12
  const ovrBonus = ((bowler.overallRating ?? 75) - 75) / 300; // subtle baseline

  // Position familiarity/effectiveness
  let positionPenalty = 0;
  if (position === 'around_the_wicket') {
    const varAttr = bowler.attributes.variations ?? 60;
    if (varAttr < 62 && bowler.attributes.control < 68) {
      positionPenalty = 0.04;
    }
  }

  const baseExec =
    (relevantSkill / 78) * fatigue +
    formBonus +
    ovrBonus +
    traitExecBonus -
    spec.difficulty * 0.25 -
    repPenalty -
    positionPenalty +
    (rng.next() - 0.5) * 0.26;
  const executionQuality = Math.max(0.5, Math.min(1.25, baseExec));

  // Poorly executed yorker can turn into a full toss!
  const isFullToss = (spec.family === 'yorker' || length === 'yorker') && executionQuality < 0.72;

  // Tactical modifiers from Line, Length, Position, Bowling Arm & Batter Stance
  let boundaryRiskMod = variation?.boundaryRisk ?? spec.boundaryRisk;
  let wicketThreatMod = variation?.wicketThreat ?? spec.wicketThreat;
  let dotMod = 1.0;
  let extraRiskMod = 1.0;
  let bowledLbwBias = 1.0;

  // 1. Line effects
  const strikerIntel = striker ? getPlayerIntelligence(striker.id) : null;
  const strikerSec = (strikerIntel?.secondaryTrait || '').toLowerCase();
  const defTech = strikerIntel?.battingProfile?.defensiveTechnique ?? striker?.attributes.battingTechnique ?? 70;

  let legFieldCount = 0;
  let offFieldCount = 0;
  for (const fp of fieldPositions || []) {
    if (fp.isBowler || fp.isWicketkeeper) continue;
    if (fp.angleDeg >= 190 && fp.angleDeg <= 350) legFieldCount++;
    else if (fp.angleDeg >= 10 && fp.angleDeg <= 170) offFieldCount++;
  }

  if (line === 'leg_side') {
    // Targets leg-side channel: higher wide risk, rewards leg-side field packing, vulnerable to leg-side hitters
    extraRiskMod *= 1.18;
    if (legFieldCount >= 4) {
      boundaryRiskMod *= 0.90;
      dotMod *= 1.05;
    } else if (legFieldCount <= 2) {
      boundaryRiskMod *= 1.12;
    }
    if (strikerSec.includes('leg-side') || strikerSec.includes('pull-shot')) {
      boundaryRiskMod *= 1.12;
    }
  } else if (line === 'off_side') {
    // Outside off-stump channel: rewards off-side field, good containment when accurate
    if (offFieldCount >= 5) {
      boundaryRiskMod *= 0.89;
      dotMod *= 1.07;
    }
    if (strikerSec.includes('cover-drive') || strikerSec.includes('off-side')) {
      boundaryRiskMod *= 1.08;
    }
    if (executionQuality >= 0.92) {
      wicketThreatMod *= 1.06;
    }
  } else if (line === 'stumps') {
    // Stump-to-stump: creates Bowled and LBW opportunities, tests defensive technique
    bowledLbwBias *= 1.38;
    wicketThreatMod *= 1.08;
    dotMod *= 1.06;
    if (defTech >= 82) {
      wicketThreatMod *= 0.92;
    } else if (defTech <= 65) {
      wicketThreatMod *= 1.10;
    }
  }

  // 2. Length effects
  if (length === 'yorker') {
    boundaryRiskMod *= isFullToss ? 1.24 : 0.82;
    wicketThreatMod *= isFullToss ? 0.85 : 1.12;
    bowledLbwBias *= 1.35;
    extraRiskMod *= 1.10;
  } else if (length === 'full') {
    boundaryRiskMod *= 1.06;
    wicketThreatMod *= 1.08;
    if (conditions?.weather === 'Cloudy' || spec.family === 'swing') {
      wicketThreatMod *= 1.07;
    }
  } else if (length === 'good') {
    dotMod *= 1.06;
    boundaryRiskMod *= 0.93;
  } else if (length === 'back_of_length') {
    dotMod *= 1.02;
    if (strikerSec.includes('back-foot') || strikerSec.includes('pull-shot')) {
      boundaryRiskMod *= 1.07;
    } else {
      wicketThreatMod *= 1.05;
    }
  } else if (length === 'short') {
    boundaryRiskMod *= 1.12;
    wicketThreatMod *= 1.08;
    extraRiskMod *= 1.22;
  }

  // 3. Bowling Arm + Position + Batter Stance angle matchup
  if (striker) {
    const isSameHand =
      (bowlingArm === 'Right Arm' && striker.battingHand === 'Right') ||
      (bowlingArm === 'Left Arm' && striker.battingHand === 'Left');

    if (position === 'over_the_wicket') {
      if (!isSameHand) {
        // Opposite hand over the wicket (e.g. Left-arm over to RHB): natural angle across
        wicketThreatMod *= 1.06;
        if (line === 'off_side') dotMod *= 1.04;
      }
    } else {
      // Around the wicket
      if (!isSameHand) {
        // Angle into stumps/pads (e.g. Right-arm around to LHB)
        if (line === 'stumps') {
          bowledLbwBias *= 1.15;
          wicketThreatMod *= 1.06;
        }
      } else {
        // Same-hand around the wicket: cramps batter or opens off-side
        if (line === 'leg_side') boundaryRiskMod *= 0.94;
      }
    }
  }

  return {
    spec,
    line,
    length,
    position,
    bowlingArm,
    executionQuality,
    isFullToss,
    repetitionPenalty: repPenalty,
    boundaryRiskMod: Math.max(0.65, Math.min(1.38, boundaryRiskMod)),
    wicketThreatMod: Math.max(0.75, Math.min(1.40, wicketThreatMod)),
    dotMod: Math.max(0.80, Math.min(1.25, dotMod)),
    extraRiskMod: Math.max(0.80, Math.min(1.40, extraRiskMod)),
    bowledLbwBias,
  };
}
