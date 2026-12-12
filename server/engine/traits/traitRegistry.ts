import type { MatchPhase } from '../fielding.js';

export type TraitCategory = 'primary' | 'secondary' | 'weakness';

export interface TraitEffectSpec {
  id: string;
  name: string;
  category: TraitCategory;
  phases?: MatchPhase[];
  triggerDeliveryFamilies?: Array<'yorker' | 'bouncer' | 'slower' | 'swing' | 'seam' | 'spin_variation' | 'spin_stock' | 'pace_stock'>;
  triggerBowlerTypes?: Array<'pace' | 'spin'>;
  boundaryMod?: number;   // bounded multiplier delta, e.g. +0.08
  dotMod?: number;        // e.g. -0.06
  wicketRiskMod?: number; // e.g. +0.07 or -0.05
  execMod?: number;       // execution quality delta, e.g. +0.06
  yorkerTolerance?: number; // 0, 1, or 2
}

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

const PRIMARY_SPECS: Omit<TraitEffectSpec, 'id' | 'category'>[] = [
  { name: 'Explosive Opener', phases: ['powerplay'], boundaryMod: 0.12, dotMod: -0.06, wicketRiskMod: 0.05, execMod: 0.04 },
  { name: 'Powerplay Batter', phases: ['powerplay'], boundaryMod: 0.09, dotMod: -0.04, wicketRiskMod: 0.03, execMod: 0.03 },
  { name: 'Aggressive Top-Order Batter', phases: ['powerplay', 'middle'], boundaryMod: 0.08, dotMod: -0.04, execMod: 0.03 },
  { name: 'Innings Builder', phases: ['powerplay', 'middle'], dotMod: -0.05, wicketRiskMod: -0.08, execMod: 0.05 },
  { name: 'Middle-Order Stabilizer', phases: ['middle'], dotMod: -0.06, wicketRiskMod: -0.09, execMod: 0.05 },
  { name: 'Death-Over Finisher', phases: ['death'], boundaryMod: 0.14, dotMod: -0.08, execMod: 0.06 },
  { name: 'Chase Specialist', phases: ['middle', 'death'], boundaryMod: 0.08, dotMod: -0.06, wicketRiskMod: -0.06, execMod: 0.05 },
  { name: 'Power Hitter', boundaryMod: 0.11, wicketRiskMod: 0.05, execMod: 0.03 },
  { name: 'Strike Rotator', dotMod: -0.10, wicketRiskMod: -0.04, execMod: 0.03 },
  { name: 'Spin-Dominant Batter', triggerBowlerTypes: ['spin'], boundaryMod: 0.11, dotMod: -0.07, wicketRiskMod: -0.05, execMod: 0.06 },
  { name: 'Pace-Dominant Batter', triggerBowlerTypes: ['pace'], boundaryMod: 0.10, dotMod: -0.05, execMod: 0.05 },
  { name: '360-Degree Shot-Maker', phases: ['middle', 'death'], boundaryMod: 0.11, dotMod: -0.07, execMod: 0.06 },
  { name: 'Left-Hand Matchup Batter', triggerBowlerTypes: ['spin'], boundaryMod: 0.07, dotMod: -0.04, execMod: 0.03 },
  { name: 'Counterattacking Batter', boundaryMod: 0.10, wicketRiskMod: 0.04, execMod: 0.04 },
  { name: 'Pull Shot Dominator', triggerBowlerTypes: ['pace'], triggerDeliveryFamilies: ['bouncer', 'pace_stock', 'seam'], boundaryMod: 0.10, dotMod: -0.05, wicketRiskMod: -0.03, execMod: 0.05 },
  { name: 'Powerplay Enforcer', phases: ['powerplay'], boundaryMod: 0.13, dotMod: -0.06, wicketRiskMod: 0.02, execMod: 0.05 },
  { name: 'Explosive Opening Keeper', phases: ['powerplay'], boundaryMod: 0.11, wicketRiskMod: 0.04, execMod: 0.04 },
  { name: 'Powerplay Keeper-Batter', phases: ['powerplay'], boundaryMod: 0.08, execMod: 0.03 },
  { name: 'Middle-Order Keeper-Batter', phases: ['middle'], dotMod: -0.05, wicketRiskMod: -0.05, execMod: 0.04 },
  { name: 'Death-Over Finishing Keeper', phases: ['death'], boundaryMod: 0.12, execMod: 0.05 },
  { name: 'Safe Hands Specialist', execMod: 0.03, wicketRiskMod: -0.03 },
  { name: 'Wicket-Taking Leg Spinner', phases: ['middle'], triggerBowlerTypes: ['spin'], wicketRiskMod: 0.10, boundaryMod: 0.03, execMod: 0.05 },
  { name: 'Mystery Spinner', phases: ['powerplay', 'middle', 'death'], triggerBowlerTypes: ['spin'], wicketRiskMod: 0.09, boundaryMod: -0.08, execMod: 0.06 },
  { name: 'Powerplay Swing Bowler', phases: ['powerplay'], triggerDeliveryFamilies: ['swing'], wicketRiskMod: 0.09, boundaryMod: -0.07, execMod: 0.06 },
  { name: 'Death-Over Yorker Specialist', phases: ['death'], triggerDeliveryFamilies: ['yorker'], wicketRiskMod: 0.08, boundaryMod: -0.11, execMod: 0.08, yorkerTolerance: 2 },
  { name: 'Middle-Over Controller', phases: ['middle'], boundaryMod: -0.09, dotMod: 0.07, execMod: 0.05 },
  { name: 'Seam Movement Specialist', triggerDeliveryFamilies: ['seam', 'pace_stock'], wicketRiskMod: 0.07, boundaryMod: -0.05, execMod: 0.05 },
  { name: 'Left-Arm Angle Seamer', triggerBowlerTypes: ['pace'], wicketRiskMod: 0.06, boundaryMod: -0.04, execMod: 0.04 },
  { name: 'Express Pace Bowler', triggerBowlerTypes: ['pace'], wicketRiskMod: 0.08, execMod: 0.04 },
  { name: 'Slower-Ball Deceiver', phases: ['middle', 'death'], triggerDeliveryFamilies: ['slower'], wicketRiskMod: 0.08, boundaryMod: -0.08, execMod: 0.06 },
  { name: 'Economical Finger Spinner', phases: ['powerplay', 'middle'], triggerBowlerTypes: ['spin'], boundaryMod: -0.09, dotMod: 0.07, execMod: 0.05 },
  { name: 'Attacking Wrist Spinner', phases: ['middle'], triggerBowlerTypes: ['spin'], wicketRiskMod: 0.09, execMod: 0.05 },
  { name: 'New-Ball Strike Bowler', phases: ['powerplay'], wicketRiskMod: 0.10, execMod: 0.05 },
  { name: 'All-Round Match Winner', boundaryMod: 0.06, wicketRiskMod: 0.05, execMod: 0.05 },
  { name: 'Power-Hitting Seam All-Rounder', phases: ['middle', 'death'], boundaryMod: 0.08, execMod: 0.04 },
  { name: 'Spin-Bowling All-Rounder', phases: ['middle'], boundaryMod: -0.04, dotMod: 0.03, execMod: 0.04 },
  { name: 'Bowling-First Seam All-Rounder', execMod: 0.04, boundaryMod: -0.04 },
  { name: 'Batting-First All-Rounder', boundaryMod: 0.05, dotMod: -0.03, execMod: 0.04 },
  { name: 'Finishing All-Rounder', phases: ['death'], boundaryMod: 0.09, execMod: 0.04 },
  { name: 'Economical Spin All-Rounder', phases: ['middle'], boundaryMod: -0.07, dotMod: 0.05, execMod: 0.04 },
  { name: 'Middle-Order Utility All-Rounder', dotMod: -0.03, execMod: 0.03 },
  { name: 'Athletic Boundary Fielder', boundaryMod: -0.04, wicketRiskMod: 0.03, execMod: 0.03 },
];

const SECONDARY_SPECS: Omit<TraitEffectSpec, 'id' | 'category'>[] = [
  { name: 'Strong Leg-Side Hitting', boundaryMod: 0.05, execMod: 0.02 },
  { name: 'Cover-Drive Specialist', boundaryMod: 0.05, execMod: 0.03 },
  { name: 'Strong Off-Side Hitting', boundaryMod: 0.05, execMod: 0.02 },
  { name: 'Pull-Shot Specialist', triggerDeliveryFamilies: ['bouncer'], boundaryMod: 0.06, execMod: 0.03 },
  { name: 'Excellent Against Spin', triggerBowlerTypes: ['spin'], boundaryMod: 0.06, dotMod: -0.04, execMod: 0.04 },
  { name: 'Excellent Against Fast Bowling', triggerBowlerTypes: ['pace'], boundaryMod: 0.06, execMod: 0.04 },
  { name: 'Yorker Hitter', triggerDeliveryFamilies: ['yorker'], boundaryMod: 0.07, wicketRiskMod: -0.04, execMod: 0.04 },
  { name: 'Short-Ball Attacker', triggerDeliveryFamilies: ['bouncer'], boundaryMod: 0.06, execMod: 0.03 },
  { name: 'Late-Innings Acceleration', phases: ['death'], boundaryMod: 0.07, dotMod: -0.03 },
  { name: 'Consistent Strike Rotation', dotMod: -0.06, wicketRiskMod: -0.02 },
  { name: 'Strong Back-Foot Play', triggerDeliveryFamilies: ['bouncer', 'seam'], execMod: 0.03, wicketRiskMod: -0.03 },
  { name: 'Swing Bowling', triggerDeliveryFamilies: ['swing'], execMod: 0.04, wicketRiskMod: 0.04 },
  { name: 'Accurate Yorker Execution', triggerDeliveryFamilies: ['yorker'], execMod: 0.05, boundaryMod: -0.05, yorkerTolerance: 1 },
  { name: 'Effective Slower Balls', triggerDeliveryFamilies: ['slower'], execMod: 0.04, boundaryMod: -0.05, wicketRiskMod: 0.03 },
  { name: 'Leg-Break Variation', triggerDeliveryFamilies: ['spin_variation'], execMod: 0.04, wicketRiskMod: 0.04 },
  { name: 'Googly Specialist', triggerDeliveryFamilies: ['spin_variation'], execMod: 0.05, wicketRiskMod: 0.05 },
  { name: 'Excellent Catching', wicketRiskMod: 0.03 },
  { name: 'Athletic Ground Fielding', boundaryMod: -0.03 },
  { name: 'Lower-Order Pinch Hitting', phases: ['death'], boundaryMod: 0.06 },
  { name: 'Powerplay Containment', phases: ['powerplay'], boundaryMod: -0.05, dotMod: 0.04 },
  { name: 'Powerplay Pinch Hitting', phases: ['powerplay'], boundaryMod: 0.06 },
  { name: 'Left-Arm Angle Variation', triggerBowlerTypes: ['pace'], execMod: 0.03, wicketRiskMod: 0.03 },
  { name: 'Stump-to-Stump Accuracy', dotMod: 0.05, wicketRiskMod: 0.03, execMod: 0.03 },
  { name: 'Middle-Over Controller', phases: ['middle'], dotMod: -0.09, wicketRiskMod: -0.08, execMod: 0.05 },
  { name: 'Pressure Performer', boundaryMod: 0.05, dotMod: -0.04, wicketRiskMod: -0.04, execMod: 0.04 },
  { name: 'Spin-Sweeper', triggerBowlerTypes: ['spin'], boundaryMod: 0.07, dotMod: -0.05, execMod: 0.04 },
];

export const PRIMARY_TRAIT_REGISTRY: Map<string, TraitEffectSpec> = new Map(
  PRIMARY_SPECS.map((s) => [s.name, { ...s, id: `pri_${slug(s.name)}`, category: 'primary' }])
);

export const SECONDARY_TRAIT_REGISTRY: Map<string, TraitEffectSpec> = new Map(
  SECONDARY_SPECS.map((s) => [s.name, { ...s, id: `sec_${slug(s.name)}`, category: 'secondary' }])
);

export function resolveWeaknessSpec(weaknessName?: string | null): TraitEffectSpec | null {
  if (!weaknessName || weaknessName === 'No Clearly Established Weakness') {
    return null;
  }
  const w = weaknessName.toLowerCase();
  const id = `wk_${slug(weaknessName)}`;

  if (w.includes('yorker')) {
    return { id, name: weaknessName, category: 'weakness', triggerDeliveryFamilies: ['yorker'], boundaryMod: -0.08, wicketRiskMod: 0.08, execMod: -0.05 };
  }
  if (w.includes('short ball')) {
    return { id, name: weaknessName, category: 'weakness', triggerDeliveryFamilies: ['bouncer'], boundaryMod: -0.06, wicketRiskMod: 0.08, execMod: -0.05 };
  }
  if (w.includes('swing') || w.includes('seam') || w.includes('moving ball')) {
    return { id, name: weaknessName, category: 'weakness', triggerDeliveryFamilies: ['swing', 'seam'], wicketRiskMod: 0.07, boundaryMod: -0.04, execMod: -0.05 };
  }
  if (w.includes('finger spin')) {
    return { id, name: weaknessName, category: 'weakness', triggerBowlerTypes: ['spin'], boundaryMod: -0.05, dotMod: 0.05, wicketRiskMod: 0.06, execMod: -0.04 };
  }
  if (w.includes('spin') || w.includes('googly')) {
    return { id, name: weaknessName, category: 'weakness', triggerBowlerTypes: ['spin'], boundaryMod: -0.06, dotMod: 0.05, wicketRiskMod: 0.06, execMod: -0.04 };
  }
  if (w.includes('death') || w.includes('flat') || w.includes('small') || w.includes('dew') || w.includes('wet')) {
    return { id, name: weaknessName, category: 'weakness', phases: ['death', 'middle'], boundaryMod: 0.07, execMod: -0.04 };
  }
  if (w.includes('slow starter') && w.includes('spin')) {
    return { id, name: weaknessName, category: 'weakness', phases: ['powerplay', 'middle'], triggerBowlerTypes: ['spin'], dotMod: 0.08, boundaryMod: -0.06, wicketRiskMod: 0.04, execMod: -0.04 };
  }
  if (w.includes('slow starter') || w.includes('early') || w.includes('cautious') || w.includes('dot-ball')) {
    return { id, name: weaknessName, category: 'weakness', phases: ['powerplay', 'middle'], dotMod: 0.06, boundaryMod: -0.04 };
  }
  if (w.includes('shot selection') || w.includes('inconsistent') || w.includes('control') || w.includes('full-toss')) {
    return { id, name: weaknessName, category: 'weakness', wicketRiskMod: 0.05, execMod: -0.04 };
  }
  return { id, name: weaknessName, category: 'weakness', execMod: -0.03 };
}

export function getPrimaryTraitSpec(name?: string | null): TraitEffectSpec | null {
  if (!name) return null;
  return PRIMARY_TRAIT_REGISTRY.get(name) ?? null;
}

export function getSecondaryTraitSpec(name?: string | null): TraitEffectSpec | null {
  if (!name) return null;
  return SECONDARY_TRAIT_REGISTRY.get(name) ?? null;
}
