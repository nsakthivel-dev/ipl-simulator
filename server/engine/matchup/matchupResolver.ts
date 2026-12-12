import type { DeliveryRecord, PlayerSummary } from '../../../shared/types.js';
import type { MatchPhase } from '../fielding.js';
import type { ExecutedDelivery } from '../bowling/deliveryRegistry.js';
import type { ExecutedShot } from '../batting/shotRegistry.js';
import { getPlayerIntelligence } from '../../../shared/playerIntelligence.js';
import {
  getPrimaryTraitSpec,
  getSecondaryTraitSpec,
  resolveWeaknessSpec,
  type TraitEffectSpec,
} from '../traits/traitRegistry.js';

export interface MatchupResolution {
  boundaryMod: number;
  dotMod: number;
  wicketRiskMod: number;
  adaptationBonus: number;
  activatedNotes: string[];
}

function doesTraitActivate(
  spec: TraitEffectSpec | null,
  phase: MatchPhase,
  delivery: ExecutedDelivery
): boolean {
  if (!spec) return false;
  if (spec.phases && !spec.phases.includes(phase)) return false;
  if (spec.triggerBowlerTypes && !spec.triggerBowlerTypes.includes(delivery.spec.category)) return false;
  if (spec.triggerDeliveryFamilies && !spec.triggerDeliveryFamilies.includes(delivery.spec.family)) return false;
  return true;
}

/**
 * Two-way adaptation:
 * Tracks how many balls the striker has faced from this bowler in this innings,
 * plus whether the bowler is repeating the same delivery family.
 */
export function computeBatterAdaptation(
  recentDeliveries: DeliveryRecord[],
  inningsNumber: 1 | 2,
  strikerId: string,
  bowlerId: string,
  repetitionPenalty: number
): number {
  let faced = 0;
  for (const d of recentDeliveries) {
    if (d.inningsNumber === inningsNumber && d.strikerId === strikerId && d.bowlerId === bowlerId) {
      faced++;
    }
  }
  const familiarity = Math.min(0.08, faced * 0.008);
  const patternRead = repetitionPenalty * 0.45;
  return Math.min(0.18, familiarity + patternRead);
}

export function resolveBatterBowlerMatchup(params: {
  striker: PlayerSummary;
  bowler: PlayerSummary;
  phase: MatchPhase;
  executedDelivery: ExecutedDelivery;
  executedShot: ExecutedShot;
  recentDeliveries: DeliveryRecord[];
  inningsNumber: 1 | 2;
}): MatchupResolution {
  const { striker, bowler, phase, executedDelivery, executedShot, recentDeliveries, inningsNumber } = params;

  const batIntel = getPlayerIntelligence(striker.id);
  const bowlIntel = getPlayerIntelligence(bowler.id);
  const batProf = batIntel?.battingProfile;
  const bowlProf = bowlIntel?.bowlingProfile;

  let boundaryDelta = 0;
  let dotDelta = 0;
  let wicketDelta = 0;
  const activatedNotes: string[] = [];

  // Batter traits (primary weighted > secondary, capped to avoid unlimited stacking)
  const batPri = getPrimaryTraitSpec(batIntel?.primaryTrait);
  const batSec = getSecondaryTraitSpec(batIntel?.secondaryTrait);
  const batWeak = resolveWeaknessSpec(batIntel?.weakness);

  if (doesTraitActivate(batPri, phase, executedDelivery)) {
    boundaryDelta += batPri!.boundaryMod ?? 0;
    dotDelta += batPri!.dotMod ?? 0;
    wicketDelta += batPri!.wicketRiskMod ?? 0;
    activatedNotes.push(batPri!.name);
  }
  if (doesTraitActivate(batSec, phase, executedDelivery)) {
    boundaryDelta += (batSec!.boundaryMod ?? 0) * 0.75;
    dotDelta += (batSec!.dotMod ?? 0) * 0.75;
    wicketDelta += (batSec!.wicketRiskMod ?? 0) * 0.75;
  }
  if (doesTraitActivate(batWeak, phase, executedDelivery)) {
    let applyWeakness = true;
    let weaknessScale = 1.0;
    if (batWeak!.name === 'Quality Finger Spin') {
      const bs = (bowler.bowlingStyle || '').toLowerCase();
      const isFingerSpin = bs.includes('offbreak') || bs.includes('off break') || bs.includes('orthodox');
      const spinQuality = bowlProf?.spin ?? bowler.attributes.spin ?? 50;
      applyWeakness = isFingerSpin && (spinQuality >= 75 || (bowler.overallRating ?? 70) >= 78);
    } else if (batWeak!.name === 'Moving Ball Outside Off') {
      const lineControl = bowlProf?.lineControl ?? bowler.attributes.control ?? 50;
      applyWeakness = executedDelivery.spec.line === 'outside_off' && lineControl >= 72;
    } else if (batWeak!.name.toLowerCase().includes('slow starter') && batWeak!.triggerBowlerTypes?.includes('spin')) {
      const ballsFacedByStriker = recentDeliveries.filter(
        (d) => d.inningsNumber === inningsNumber && d.strikerId === striker.id
      ).length;
      const spinQuality = bowlProf?.spin ?? bowler.attributes.spin ?? 50;
      const isQualitySpinner = spinQuality >= 75 || (bowler.overallRating ?? 70) >= 78;
      applyWeakness = phase !== 'death' && isQualitySpinner && ballsFacedByStriker < 12;
      weaknessScale = Math.max(0.2, (12 - ballsFacedByStriker) / 12);
    }
    if (applyWeakness) {
      boundaryDelta += (batWeak!.boundaryMod ?? 0) * weaknessScale;
      dotDelta += (batWeak!.dotMod ?? 0) * weaknessScale;
      wicketDelta += (batWeak!.wicketRiskMod ?? 0) * weaknessScale;
    }
  }

  // Situational trait interactions
  if (
    phase === 'death' &&
    (batPri?.name === 'Death-Over Finisher' || batPri?.name === 'Death-Over Finishing Keeper')
  ) {
    if (executedShot.shot.powerScale >= 0.95) {
      boundaryDelta += 0.08;
    }
    if (executedDelivery.spec.family === 'yorker') {
      boundaryDelta += 0.06;
      wicketDelta -= 0.05;
    }
  }

  // Situational trait interactions
  if (
    batPri?.name === 'Pull Shot Dominator' &&
    (executedDelivery.spec.length === 'short' || executedDelivery.spec.length === 'back_of_length') &&
    (executedShot.shot.id === 'pull' || executedShot.shot.id === 'lofted_pull' || executedShot.shot.id === 'hook')
  ) {
    boundaryDelta += 0.06;
    wicketDelta -= 0.05;
  }

  if (batSec?.name === 'Pressure Performer') {
    const recentInInnings = recentDeliveries.filter((d) => d.inningsNumber === inningsNumber);
    const last3 = recentInInnings.slice(-3);
    const recentDots = last3.filter((d) => d.runsBatter === 0 && d.runsExtras === 0 && !d.isWicket).length;
    const recentWicket = recentInInnings.slice(-12).some((d) => d.isWicket);
    if (recentDots >= 2 || recentWicket) {
      boundaryDelta += 0.05;
      dotDelta -= 0.04;
      wicketDelta -= 0.03;
    }
  }

  if (batPri?.name === 'Powerplay Enforcer') {
    const ballsFacedByStriker = recentDeliveries.filter(
      (d) => d.inningsNumber === inningsNumber && d.strikerId === striker.id
    ).length;
    if (ballsFacedByStriker >= 12) {
      boundaryDelta += 0.06;
      dotDelta -= 0.04;
    }
    if (
      (executedDelivery.spec.length === 'full' || executedDelivery.spec.length === 'good') &&
      (executedDelivery.spec.line === 'stumps' || executedDelivery.spec.line === 'leg_stump')
    ) {
      boundaryDelta += 0.04;
    }
  }

  // Bowler traits
  const bowlPri = getPrimaryTraitSpec(bowlIntel?.primaryTrait);
  const bowlSec = getSecondaryTraitSpec(bowlIntel?.secondaryTrait);
  const bowlWeak = resolveWeaknessSpec(bowlIntel?.weakness);

  if (doesTraitActivate(bowlPri, phase, executedDelivery)) {
    boundaryDelta += bowlPri!.boundaryMod ?? 0;
    dotDelta += bowlPri!.dotMod ?? 0;
    wicketDelta += bowlPri!.wicketRiskMod ?? 0;
    activatedNotes.push(bowlPri!.name);
  }
  if (doesTraitActivate(bowlSec, phase, executedDelivery)) {
    boundaryDelta += (bowlSec!.boundaryMod ?? 0) * 0.75;
    dotDelta += (bowlSec!.dotMod ?? 0) * 0.75;
    wicketDelta += (bowlSec!.wicketRiskMod ?? 0) * 0.75;
  }
  if (doesTraitActivate(bowlWeak, phase, executedDelivery)) {
    boundaryDelta += bowlWeak!.boundaryMod ?? 0;
    dotDelta += bowlWeak!.dotMod ?? 0;
    wicketDelta += bowlWeak!.wicketRiskMod ?? 0;
  }

  // Multidimensional attribute matchups (context-aware, never unconditional OVR)
  if (batProf) {
    // Attacking shots leverage sixHittingAbility & boundaryFrequency
    if (executedShot.shot.powerScale >= 1.15) {
      boundaryDelta += ((batProf.sixHittingAbility - 70) / 100) * 0.14;
    } else if (executedShot.shot.risk <= 0.25) {
      // Strike rotation & placement reduce dot balls on low-risk shots
      dotDelta -= ((batProf.strikeRotation - 70) / 100) * 0.12;
    }

    // Pace vs Spin handling
    if (executedDelivery.spec.category === 'pace') {
      boundaryDelta += ((batProf.paceHandling - 70) / 100) * 0.08;
      wicketDelta -= ((batProf.paceHandling - 70) / 100) * 0.06;
    } else {
      boundaryDelta += ((batProf.spinHandling - 70) / 100) * 0.08;
      wicketDelta -= ((batProf.spinHandling - 70) / 100) * 0.06;
    }

    // Yorker & death matchups
    if (executedDelivery.spec.family === 'yorker') {
      const yorkerDiff = batProf.yorkerHandling - (bowlProf?.yorkerExecution ?? bowler.attributes.yorkerSkill);
      boundaryDelta += (yorkerDiff / 100) * 0.12;
      wicketDelta -= (yorkerDiff / 100) * 0.1;
    }
  }
  if (bowlProf) {
    if (phase === 'death') {
      boundaryDelta -= ((bowlProf.deathOverEffectiveness - 70) / 100) * 0.1;
      wicketDelta += ((bowlProf.deathOverEffectiveness - 70) / 100) * 0.06;
    } else if (phase === 'powerplay') {
      wicketDelta += ((bowlProf.powerplayEffectiveness - 70) / 100) * 0.06;
    } else {
      dotDelta += ((bowlProf.economyControl - 70) / 100) * 0.08;
    }
  }

  // Handedness matchup (e.g. left-arm orthodox vs right-hander, or leg-spin vs left-hander)
  if (striker.battingHand === 'Left' && bowler.bowlingStyle === 'Right-arm Offbreak') {
    wicketDelta += 0.04;
  } else if (striker.battingHand === 'Right' && bowler.bowlingStyle === 'Left-arm Orthodox') {
    wicketDelta += 0.03;
  }

  // Execution & shot balance
  const execDiff = executedShot.timingQuality - executedDelivery.executionQuality;
  const adaptationBonus = computeBatterAdaptation(
    recentDeliveries,
    inningsNumber,
    striker.id,
    bowler.id,
    executedDelivery.repetitionPenalty
  );

  if (executedDelivery.isFullToss) {
    boundaryDelta += 0.14;
    wicketDelta -= 0.06;
  }

  boundaryDelta += execDiff * 0.22 + adaptationBonus + (executedShot.shot.powerScale - 0.9) * 0.12 + (executedDelivery.boundaryRiskMod - 1);
  wicketDelta += (executedShot.shot.risk - 0.35) * 0.14 - execDiff * 0.18 - adaptationBonus * 0.35 + (executedDelivery.wicketThreatMod - 1);
  dotDelta -= execDiff * 0.15 + adaptationBonus * 0.4 - (executedDelivery.dotMod - 1);

  // Bounded modifiers so no single matchup guarantees an outcome
  const boundaryMod = Math.max(0.68, Math.min(1.42, 1 + boundaryDelta));
  const dotMod = Math.max(0.70, Math.min(1.35, 1 + dotDelta));
  const wicketRiskMod = Math.max(0.65, Math.min(1.48, 1 + wicketDelta));

  return {
    boundaryMod,
    dotMod,
    wicketRiskMod,
    adaptationBonus,
    activatedNotes,
  };
}
