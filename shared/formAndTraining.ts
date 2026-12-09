import { getPlayerIntelligence } from './playerIntelligence.js';
import type { PlayerRole } from './types.js';

export type FormStatusLabel = 'Excellent' | 'Good' | 'Average' | 'Poor' | 'Very Poor';
export type FormTrend = 'rising' | 'stable' | 'declining';
export type TrainingCategory = 'batting' | 'bowling';
export type TrainingIntensity = 'light' | 'standard' | 'intensive';
export type TrainingOutcomeTier = 'excellent' | 'improvement' | 'no_change' | 'setback';

export interface TrainingHistoryEntry {
  sessionId: string;
  fixtureId: string;
  timestamp: string;
  category: TrainingCategory;
  programme: string;
  programmeLabel: string;
  intensity: TrainingIntensity;
  outcome: TrainingOutcomeTier;
  bonusSkill: string;
  previousValue: number;
  newValue: number;
  delta: number;
  workloadAfter: number;
  fitnessAfter: number;
  message: string;
}

export const DEFAULT_TRAINING_PROBABILITIES: Record<TrainingOutcomeTier, number> = {
  excellent: 0.1,
  improvement: 0.35,
  no_change: 0.4,
  setback: 0.15,
};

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

export function computeAdjustedTrainingProbabilities(params: {
  age: number;
  currentSkill: number;
  currentForm: number;
  currentWorkload: number;
  fitness: number;
  intensity: TrainingIntensity;
  hasSynergy: boolean;
  targetsWeakness: boolean;
}): Record<TrainingOutcomeTier, number> {
  let pExc = DEFAULT_TRAINING_PROBABILITIES.excellent;
  let pImp = DEFAULT_TRAINING_PROBABILITIES.improvement;
  let pNo = DEFAULT_TRAINING_PROBABILITIES.no_change;
  let pSet = DEFAULT_TRAINING_PROBABILITIES.setback;

  // Intensity adjustments
  if (params.intensity === 'light') {
    pExc -= 0.04;
    pImp -= 0.03;
    pNo += 0.12;
    pSet -= 0.05;
  } else if (params.intensity === 'intensive') {
    pExc += 0.05;
    pImp += 0.04;
    pNo -= 0.14;
    pSet += 0.05;
  }

  // Age & potential curve
  if (params.age <= 24) {
    pExc += 0.02;
    pImp += 0.05;
    pNo -= 0.05;
    pSet -= 0.02;
  } else if (params.age >= 33) {
    pExc -= 0.02;
    pImp -= 0.04;
    pNo += 0.03;
    pSet += 0.03;
  }

  // Diminishing returns near skill ceiling (90+)
  if (params.currentSkill >= 88) {
    pExc -= 0.04;
    pImp -= 0.08;
    pNo += 0.12;
  } else if (params.currentSkill <= 68) {
    pImp += 0.06;
    pNo -= 0.06;
  }

  // Trait & weakness compatibility
  if (params.hasSynergy) {
    pExc += 0.03;
    pImp += 0.06;
    pNo -= 0.07;
    pSet -= 0.02;
  }
  if (params.targetsWeakness) {
    pImp += 0.05;
    pNo -= 0.05;
  }

  // Fatigue, workload & fitness
  if (params.currentWorkload >= 80) {
    pExc -= 0.05;
    pImp -= 0.14;
    pNo += 0.05;
    pSet += 0.14;
  } else if (params.currentWorkload >= 60) {
    pImp -= 0.06;
    pSet += 0.06;
  }

  if (params.fitness < 80) {
    pImp -= 0.05;
    pSet += 0.05;
  }

  // Form focus factor
  if (params.currentForm >= 80) {
    pExc += 0.01;
    pImp += 0.02;
    pNo -= 0.03;
  } else if (params.currentForm < 45) {
    pImp -= 0.04;
    pSet += 0.04;
  }

  const raw = {
    excellent: Math.max(0.02, pExc),
    improvement: Math.max(0.08, pImp),
    no_change: Math.max(0.15, pNo),
    setback: Math.max(0.04, pSet),
  };
  const sum = raw.excellent + raw.improvement + raw.no_change + raw.setback;
  return {
    excellent: raw.excellent / sum,
    improvement: raw.improvement / sum,
    no_change: raw.no_change / sum,
    setback: raw.setback / sum,
  };
}

export function rollRealisticTrainingOutcome(params: {
  playerId: string;
  externalPlayerId?: string | null;
  age?: number;
  currentSkill: number;
  currentForm: number;
  currentWorkload: number;
  fitness?: number;
  category: TrainingCategory;
  programmeId: string;
  intensity?: TrainingIntensity;
  randomFn?: () => number;
}): {
  outcome: TrainingOutcomeTier;
  previousValue: number;
  newValue: number;
  delta: number;
  workloadDelta: number;
  newWorkload: number;
  fitnessDelta: number;
  newFitness: number;
  effectiveness: number;
  programme: TrainingProgrammeDef;
  intensity: TrainingIntensity;
  message: string;
  probabilities: Record<TrainingOutcomeTier, number>;
} {
  const programme =
    ALL_TRAINING_PROGRAMMES.find(
      (p) => p.id === params.programmeId && p.category === params.category
    ) ||
    (params.category === 'batting' ? BATTING_PROGRAMMES[0] : BOWLING_PROGRAMMES[0]);

  const intensity: TrainingIntensity = params.intensity || 'standard';
  const intel =
    getPlayerIntelligence(params.externalPlayerId) || getPlayerIntelligence(params.playerId);

  const traits = intel ? [intel.primaryTrait, intel.secondaryTrait].filter(Boolean) : [];
  const hasSynergy = traits.some((t) => programme.synergyTraits.includes(t));
  const targetsWeakness = Boolean(
    programme.targetWeakness &&
      intel?.weakness &&
      intel.weakness.toLowerCase().includes(programme.targetWeakness.toLowerCase())
  );

  const probabilities = computeAdjustedTrainingProbabilities({
    age: params.age ?? 26,
    currentSkill: params.currentSkill,
    currentForm: params.currentForm,
    currentWorkload: params.currentWorkload,
    fitness: params.fitness ?? 95,
    intensity,
    hasSynergy,
    targetsWeakness,
  });

  const r = Math.max(0, Math.min(0.999999, (params.randomFn || Math.random)()));
  let outcome: TrainingOutcomeTier = 'no_change';
  if (r < probabilities.excellent) {
    outcome = 'excellent';
  } else if (r < probabilities.excellent + probabilities.improvement) {
    outcome = 'improvement';
  } else if (r < probabilities.excellent + probabilities.improvement + probabilities.no_change) {
    outcome = 'no_change';
  } else {
    outcome = 'setback';
  }

  const prevSkill = Math.max(30, Math.min(99, Math.round(params.currentSkill)));
  let delta = 0;
  let effectiveness = 1.0;
  let extraWorkload = 0;
  let fitnessDelta = 0;

  if (outcome === 'excellent') {
    delta = intensity === 'intensive' ? 3 : 2;
    effectiveness = 1.35;
  } else if (outcome === 'improvement') {
    delta = 1;
    effectiveness = 1.15;
  } else if (outcome === 'no_change') {
    delta = 0;
    effectiveness = 1.0;
  } else {
    delta = -1;
    effectiveness = 0.85;
    extraWorkload = 6;
    fitnessDelta = intensity === 'intensive' ? -2 : -1;
  }

  const newValue = Math.max(30, Math.min(99, prevSkill + delta));
  const actualDelta = newValue - prevSkill;

  const baseWorkload = intensity === 'light' ? 10 : intensity === 'intensive' ? 24 : 16;
  const workloadDelta = baseWorkload + extraWorkload;
  const newWorkload = Math.min(100, Math.max(0, Math.round(params.currentWorkload + workloadDelta)));
  const newFitness = Math.max(60, Math.min(100, Math.round((params.fitness ?? 95) + fitnessDelta)));

  const skillLabel = programme.label;
  let message = '';
  if (outcome === 'excellent') {
    message = `Outstanding session! ${skillLabel} improved from ${prevSkill} to ${newValue}.`;
  } else if (outcome === 'improvement') {
    message = `Good progress! ${skillLabel} improved from ${prevSkill} to ${newValue}.`;
  } else if (outcome === 'no_change') {
    message = `Completed ${skillLabel}, but no measurable improvement was recorded.`;
  } else {
    message = `An inconsistent session. ${skillLabel} decreased slightly from ${prevSkill} to ${newValue}.`;
  }

  return {
    outcome,
    previousValue: prevSkill,
    newValue,
    delta: actualDelta,
    workloadDelta,
    newWorkload,
    fitnessDelta,
    newFitness,
    effectiveness,
    programme,
    intensity,
    message,
    probabilities,
  };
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
