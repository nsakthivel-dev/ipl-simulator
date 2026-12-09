import { getPlayerIntelligence } from './playerIntelligence.js';
import type { PlayerRole } from './types.js';

export type FormStatusLabel = 'Excellent' | 'Good' | 'Average' | 'Poor' | 'Very Poor';
export type FormTrend = 'rising' | 'stable' | 'declining';
export type TrainingCategory = 'batting' | 'bowling';

export interface FormPerformanceEntry {
  fixtureId: string;
  runs: number;
  balls: number;
  wickets: number;
  economy: number;
  formDelta: number;
  formAfter: number;
}

export interface PlayerTrainingFocus {
  fixtureId: string;
  category: TrainingCategory;
  programme: string;
  programmeLabel: string;
  bonusSkill: string;
  effectiveness: number;
}

export interface TrainingProgrammeDef {
  id: string;
  category: TrainingCategory;
  label: string;
  description: string;
  bonusSkill: string;
  synergyTraits: string[];
  targetWeakness?: string;
}

export const BATTING_PROGRAMMES: TrainingProgrammeDef[] = [
  {
    id: 'power_hitting',
    category: 'batting',
    label: 'Power Hitting',
    description: 'Improves boundary-hitting power and six-hitting execution.',
    bonusSkill: 'power',
    synergyTraits: ['Power Hitter', 'Six-Hitting Specialist', 'Explosive Opener', '360-Degree Shot-Maker'],
  },
  {
    id: 'batting_technique',
    category: 'batting',
    label: 'Batting Technique',
    description: 'Sharpens shot execution, timing, and defensive solidity.',
    bonusSkill: 'battingTechnique',
    synergyTraits: ['Innings Builder', 'Middle-Order Stabilizer', 'Consistent Run Scorer'],
  },
  {
    id: 'strike_rotation',
    category: 'batting',
    label: 'Strike Rotation',
    description: 'Boosts singles, doubles, and middle-overs innings building.',
    bonusSkill: 'runningBetweenWickets',
    synergyTraits: ['Strike Rotator', 'Innings Builder', 'Chase Specialist'],
  },
  {
    id: 'spin_practice',
    category: 'batting',
    label: 'Spin Practice',
    description: 'Prepares batters for wrist spin, off-spin, and turning tracks.',
    bonusSkill: 'againstSpin',
    synergyTraits: ['Spin-Dominant Batter', 'Sweep Specialist', 'Left-Hand Matchup Batter'],
    targetWeakness: 'Spin',
  },
  {
    id: 'pace_practice',
    category: 'batting',
    label: 'Pace Practice',
    description: 'Improves reaction against express pace, bounce, and seam.',
    bonusSkill: 'againstPace',
    synergyTraits: ['Pace-Dominant Batter', 'Pull-Shot Specialist', 'Counterattacking Batter'],
    targetWeakness: 'Short',
  },
  {
    id: 'finishing_practice',
    category: 'batting',
    label: 'Finishing Practice',
    description: 'Focuses on death-over batting and high-pressure run chases.',
    bonusSkill: 'finishingAbility',
    synergyTraits: ['Death-Over Finisher', 'Chase Specialist', 'Death-Over Finishing Keeper'],
    targetWeakness: 'Yorker',
  },
];

export const BOWLING_PROGRAMMES: TrainingProgrammeDef[] = [
  {
    id: 'yorker_practice',
    category: 'bowling',
    label: 'Yorker Practice',
    description: 'Sharpens blockhole yorker execution under pressure.',
    bonusSkill: 'yorkerSkill',
    synergyTraits: ['Death-Over Yorker Specialist', 'Death-Over Specialist'],
  },
  {
    id: 'line_length',
    category: 'bowling',
    label: 'Line & Length',
    description: 'Improves accuracy, control, and dot-ball consistency.',
    bonusSkill: 'accuracy',
    synergyTraits: ['Middle-Over Controller', 'Economical Bowler', 'Economical Finger Spinner'],
  },
  {
    id: 'variation_training',
    category: 'bowling',
    label: 'Variation Training',
    description: 'Refines slower balls, cutters, and disguised deliveries.',
    bonusSkill: 'variations',
    synergyTraits: ['Slower-Ball Deceiver', 'Mystery Spinner'],
  },
  {
    id: 'death_bowling',
    category: 'bowling',
    label: 'Death Bowling',
    description: 'Prepares bowlers for overs 16–20 execution and composure.',
    bonusSkill: 'deathOverSkill',
    synergyTraits: ['Death-Over Yorker Specialist', 'Slower-Ball Deceiver'],
    targetWeakness: 'Death',
  },
  {
    id: 'powerplay_bowling',
    category: 'bowling',
    label: 'Powerplay Bowling',
    description: 'Enhances new-ball swing, seam movement, and early wickets.',
    bonusSkill: 'swing',
    synergyTraits: ['Powerplay Swing Bowler', 'New-Ball Strike Bowler', 'Seam Movement Specialist'],
  },
  {
    id: 'spin_control',
    category: 'bowling',
    label: 'Spin Control',
    description: 'Improves turn, flight, and middle-over spin execution.',
    bonusSkill: 'spin',
    synergyTraits: ['Wicket-Taking Leg Spinner', 'Attacking Wrist Spinner', 'Mystery Spinner'],
  },
];

export const ALL_TRAINING_PROGRAMMES: TrainingProgrammeDef[] = [
  ...BATTING_PROGRAMMES,
  ...BOWLING_PROGRAMMES,
];

export const MAX_TRAINING_BATTERS = 4;
export const MAX_TRAINING_BOWLERS = 4;

export function getFormStatus(form: number): FormStatusLabel {
  const f = Math.max(0, Math.min(100, Math.round(form)));
  if (f >= 85) return 'Excellent';
  if (f >= 70) return 'Good';
  if (f >= 45) return 'Average';
  if (f >= 25) return 'Poor';
  return 'Very Poor';
}

export function getFormSkillMultiplier(form: number): number {
  const f = Math.max(0, Math.min(100, form));
  if (f >= 85) return 1.06;
  if (f >= 70) return 1.025;
  if (f >= 45) return 1.0;
  if (f >= 25) return 0.965;
  return 0.93;
}

export function getPrimaryTrainingCategory(
  role: PlayerRole | string,
  battingRating = 65,
  bowlingRating = 50
): TrainingCategory {
  if (role === 'Fast Bowler' || role === 'Spin Bowler') return 'bowling';
  if (role === 'All-rounder') return bowlingRating > battingRating + 4 ? 'bowling' : 'batting';
  return 'batting';
}

export function computeTrainingOutcome(params: {
  playerId: string;
  externalPlayerId?: string | null;
  currentForm: number;
  currentWorkload: number;
  category: TrainingCategory;
  programmeId: string;
}): {
  formDelta: number;
  newForm: number;
  workloadDelta: number;
  newWorkload: number;
  effectiveness: number;
  programme: TrainingProgrammeDef;
} {
  const programme =
    ALL_TRAINING_PROGRAMMES.find(
      (p) => p.id === params.programmeId && p.category === params.category
    ) ||
    (params.category === 'batting' ? BATTING_PROGRAMMES[0] : BOWLING_PROGRAMMES[0]);

  const intel =
    getPlayerIntelligence(params.externalPlayerId) || getPlayerIntelligence(params.playerId);

  let effectiveness = 1.0;
  if (intel) {
    const traits = [intel.primaryTrait, intel.secondaryTrait].filter(Boolean);
    if (traits.some((t) => programme.synergyTraits.includes(t))) {
      effectiveness += 0.35;
    }
    if (
      programme.targetWeakness &&
      intel.weakness &&
      intel.weakness.toLowerCase().includes(programme.targetWeakness.toLowerCase())
    ) {
      effectiveness += 0.25;
    }
  }

  // Workload & diminishing returns
  const wl = Math.max(0, Math.min(100, params.currentWorkload));
  let formDelta: number;
  if (wl >= 85) {
    // Excessive workload impairs recovery
    formDelta = -2;
    effectiveness = Math.max(0.45, effectiveness - 0.35);
  } else if (wl >= 65) {
    formDelta = 1;
    effectiveness = Math.max(0.7, effectiveness - 0.15);
  } else {
    formDelta = Math.round(2 * effectiveness + (wl < 25 ? 1 : 0));
  }

  const newForm = Math.max(0, Math.min(100, Math.round(params.currentForm + formDelta)));
  const workloadDelta = 18;
  const newWorkload = Math.min(100, wl + workloadDelta);

  return {
    formDelta: newForm - Math.round(params.currentForm),
    newForm,
    workloadDelta,
    newWorkload,
    effectiveness: Number(effectiveness.toFixed(2)),
    programme,
  };
}

export function computePostMatchFormDelta(params: {
  role: PlayerRole | string;
  currentForm: number;
  batting?: {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    isOut: boolean;
    teamRuns: number;
  };
  bowling?: {
    ballsBowled: number;
    wickets: number;
    runsConceded: number;
    economy: number;
    matchRunRate: number;
  };
}): {
  formDelta: number;
  newForm: number;
  trend: FormTrend;
} {
  let batDelta = 0;
  let hasBat = false;
  if (params.batting && (params.batting.balls > 0 || params.batting.runs > 0)) {
    hasBat = true;
    const { runs, balls, isOut, teamRuns } = params.batting;
    const sr = balls > 0 ? (runs * 100) / balls : 0;
    const share = runs / Math.max(1, teamRuns);
    if (runs >= 65 || (runs >= 45 && sr >= 145)) batDelta += 7;
    else if (runs >= 35 || share >= 0.22) batDelta += 4;
    else if (runs >= 20 && sr >= 120) batDelta += 2;
    else if (isOut && runs <= 8 && balls <= 10) batDelta -= 4;
    else if (isOut && runs < 15 && sr < 100) batDelta -= 3;
  }

  let bowlDelta = 0;
  let hasBowl = false;
  if (params.bowling && params.bowling.ballsBowled >= 6) {
    hasBowl = true;
    const { wickets, economy, matchRunRate } = params.bowling;
    const econDiff = matchRunRate - economy;
    if (wickets >= 4 || (wickets >= 3 && econDiff >= 0.8)) bowlDelta += 7;
    else if (wickets >= 2 || (wickets >= 1 && econDiff >= 1.2)) bowlDelta += 4;
    else if (wickets >= 1 && economy <= matchRunRate + 0.5) bowlDelta += 2;
    else if (wickets === 0 && econDiff <= -2.5) bowlDelta -= 4;
    else if (wickets === 0 && econDiff <= -1.2) bowlDelta -= 2;
  }

  let rawDelta = 0;
  if (params.role === 'All-rounder' && hasBat && hasBowl) {
    rawDelta = Math.round(batDelta * 0.55 + bowlDelta * 0.55);
  } else if (hasBat && hasBowl) {
    rawDelta = Math.round((batDelta + bowlDelta) * 0.55);
  } else if (hasBat) {
    rawDelta = batDelta;
  } else if (hasBowl) {
    rawDelta = bowlDelta;
  }

  // Slight natural mean reversion when idle or extreme
  if (!hasBat && !hasBowl) {
    if (params.currentForm > 78) rawDelta = -1;
    else if (params.currentForm < 60) rawDelta = 1;
  }

  const clampedDelta = Math.max(-8, Math.min(9, rawDelta));
  const newForm = Math.max(0, Math.min(100, Math.round(params.currentForm + clampedDelta)));
  const actualDelta = newForm - Math.round(params.currentForm);
  const trend: FormTrend =
    actualDelta >= 2 ? 'rising' : actualDelta <= -2 ? 'declining' : 'stable';

  return { formDelta: actualDelta, newForm, trend };
}
