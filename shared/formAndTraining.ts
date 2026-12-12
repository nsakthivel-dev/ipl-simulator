import { getPlayerIntelligence } from './playerIntelligence.js';
import type { BowlingStyle, PlayerAttributes, PlayerRole, PlayerSummary } from './types.js';

export type FormStatusLabel = 'Excellent' | 'Good' | 'Average' | 'Poor' | 'Very Poor';
export type FormTrend = 'rising' | 'stable' | 'declining';
export type TrainingCategory = 'batting' | 'bowling' | 'fielding' | 'fitness';
export type TrainingIntensity = 'light' | 'standard' | 'intensive';
export type TrainingDifficulty = 'basic' | 'intermediate' | 'advanced' | 'elite';
export type TrainingMethod =
  | 'Practice Nets'
  | 'Bowling Machine'
  | 'Target Challenge'
  | 'Skill Challenge'
  | 'Match Simulation'
  | 'Pressure Simulation'
  | 'Fitness Session'
  | 'Video & Tactical Analysis';
export type TrainingOutcomeTier = 'excellent' | 'improvement' | 'no_change' | 'setback';

export type TrainingRoleClassification =
  | 'Specialist Batter'
  | 'Wicketkeeper Batter'
  | 'Fast Bowler'
  | 'Off-spinner'
  | 'Leg-spinner'
  | 'Left-arm Orthodox Spinner'
  | 'Left-arm Wrist Spinner'
  | 'Batting All-rounder'
  | 'Bowling All-rounder';

export type SpinSubtype = 'off_spin' | 'leg_spin' | 'left_arm_orthodox' | 'left_arm_wrist';

export const TRAINING_METHODS: TrainingMethod[] = [
  'Practice Nets',
  'Bowling Machine',
  'Target Challenge',
  'Skill Challenge',
  'Match Simulation',
  'Pressure Simulation',
  'Fitness Session',
  'Video & Tactical Analysis',
];

export const TRAINING_DIFFICULTIES: Array<{ id: TrainingDifficulty; label: string; description: string }> = [
  { id: 'basic', label: 'Basic', description: 'Low fatigue, steady fundamentals, +1 typical gain.' },
  { id: 'intermediate', label: 'Intermediate', description: 'Balanced intensity, +1 to +2 potential gain.' },
  { id: 'advanced', label: 'Advanced', description: 'High-tempo drills, +1 to +3 gain with higher workload.' },
  { id: 'elite', label: 'Elite', description: 'Peak match-intensity simulation, highest ceiling (+2 to +3) and setback risk if fatigued.' },
];

export interface TrainingHistoryEntry {
  sessionId: string;
  fixtureId: string;
  timestamp: string;
  category: TrainingCategory;
  programme: string;
  programmeLabel: string;
  method?: TrainingMethod;
  difficulty?: TrainingDifficulty;
  intensity: TrainingIntensity;
  outcome: TrainingOutcomeTier;
  bonusSkill: string;
  targetAttributes?: string[];
  beforeValues?: Record<string, number>;
  afterValues?: Record<string, number>;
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
  bonusSkill: keyof PlayerAttributes;
  targetAttributes: Array<keyof PlayerAttributes>;
  synergyTraits: string[];
  targetWeakness?: string;
  bowlingSubtype?: 'pace' | 'spin';
  spinSubtypes?: SpinSubtype[];
  wicketkeeperOnly?: boolean;
  defaultMethod: TrainingMethod;
  allowedMethods: TrainingMethod[];
}

export const BATTING_PROGRAMMES: TrainingProgrammeDef[] = [
  {
    id: 'batting_technique',
    category: 'batting',
    label: 'Technical Nets',
    description: 'Sharpens shot execution, timing, and defensive solidity.',
    bonusSkill: 'battingTechnique',
    targetAttributes: ['battingTechnique'],
    synergyTraits: ['Innings Builder', 'Middle-Order Stabilizer', 'Consistent Run Scorer', 'Middle-Over Controller'],
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Bowling Machine', 'Video & Tactical Analysis'],
  },
  {
    id: 'power_hitting',
    category: 'batting',
    label: 'Power Hitting Session',
    description: 'Improves boundary-hitting power and six-hitting execution.',
    bonusSkill: 'power',
    targetAttributes: ['power'],
    synergyTraits: ['Power Hitter', 'Six-Hitting Specialist', 'Explosive Opener', '360-Degree Shot-Maker', 'Powerplay Enforcer'],
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Target Challenge', 'Skill Challenge'],
  },
  {
    id: 'timing_placement',
    category: 'batting',
    label: 'Timing & Placement',
    description: 'Refines bat-speed control and gap-piercing placement.',
    bonusSkill: 'timing',
    targetAttributes: ['timing'],
    synergyTraits: ['Elegant Stroke Maker', 'Cover-Drive Specialist', 'Middle-Over Controller'],
    defaultMethod: 'Bowling Machine',
    allowedMethods: ['Bowling Machine', 'Practice Nets', 'Skill Challenge'],
  },
  {
    id: 'pace_practice',
    category: 'batting',
    label: 'Pace Bowling Simulation',
    description: 'Improves reaction against express pace, bounce, and seam.',
    bonusSkill: 'againstPace',
    targetAttributes: ['againstPace'],
    synergyTraits: ['Pace-Dominant Batter', 'Pull-Shot Specialist', 'Pull Shot Dominator', 'Counterattacking Batter'],
    targetWeakness: 'Short',
    defaultMethod: 'Bowling Machine',
    allowedMethods: ['Bowling Machine', 'Match Simulation', 'Pressure Simulation'],
  },
  {
    id: 'spin_practice',
    category: 'batting',
    label: 'Spin Bowling Simulation',
    description: 'Prepares batters for wrist spin, off-spin, and turning tracks.',
    bonusSkill: 'againstSpin',
    targetAttributes: ['againstSpin'],
    synergyTraits: ['Spin-Dominant Batter', 'Sweep Specialist', 'Spin-Sweeper', 'Left-Hand Matchup Batter'],
    targetWeakness: 'Spin',
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Match Simulation', 'Video & Tactical Analysis'],
  },
  {
    id: 'boundary_target',
    category: 'batting',
    label: 'Boundary Target Practice',
    description: 'Develops boundary-finding consistency across all phases.',
    bonusSkill: 'boundaryAbility',
    targetAttributes: ['boundaryAbility'],
    synergyTraits: ['Four-Hitting Specialist', 'Powerplay Aggressor', '360-Degree Shot-Maker'],
    defaultMethod: 'Target Challenge',
    allowedMethods: ['Target Challenge', 'Skill Challenge', 'Practice Nets'],
  },
  {
    id: 'finishing_practice',
    category: 'batting',
    label: 'Death Overs Finishing',
    description: 'Focuses on death-over batting, yorker conversion, and boundary finishing.',
    bonusSkill: 'finishingAbility',
    targetAttributes: ['finishingAbility', 'boundaryAbility'],
    synergyTraits: ['Death-Over Finisher', 'Chase Specialist', 'Death-Over Finishing Keeper'],
    targetWeakness: 'Yorker',
    defaultMethod: 'Match Simulation',
    allowedMethods: ['Match Simulation', 'Pressure Simulation', 'Target Challenge'],
  },
  {
    id: 'pressure_innings',
    category: 'batting',
    label: 'Pressure Innings Simulation',
    description: 'Builds calm decision-making under steep chase and wicket pressure.',
    bonusSkill: 'composure',
    targetAttributes: ['composure'],
    synergyTraits: ['Pressure Performer', 'Chase Specialist', 'Middle-Over Stabilizer'],
    defaultMethod: 'Pressure Simulation',
    allowedMethods: ['Pressure Simulation', 'Match Simulation', 'Video & Tactical Analysis'],
  },
  {
    id: 'strike_rotation',
    category: 'batting',
    label: 'Strike Rotation',
    description: 'Boosts singles, doubles, and middle-overs innings building.',
    bonusSkill: 'runningBetweenWickets',
    targetAttributes: ['runningBetweenWickets'],
    synergyTraits: ['Strike Rotator', 'Innings Builder', 'Middle-Over Controller'],
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Match Simulation', 'Practice Nets'],
  },
];

export const BOWLING_PROGRAMMES: TrainingProgrammeDef[] = [
  // Fast bowling
  {
    id: 'express_pace',
    category: 'bowling',
    label: 'Express Pace Development',
    description: 'Builds bowling velocity and heavy-ball impact.',
    bonusSkill: 'pace',
    targetAttributes: ['pace'],
    synergyTraits: ['Express Pace Bowler', 'Express Pace'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Fitness Session', 'Skill Challenge'],
  },
  {
    id: 'powerplay_bowling',
    category: 'bowling',
    label: 'Swing Bowling Practice',
    description: 'Enhances new-ball lateral air swing and early breakthroughs.',
    bonusSkill: 'swing',
    targetAttributes: ['swing'],
    synergyTraits: ['Powerplay Swing Bowler', 'Swing Specialist', 'New-Ball Strike Bowler'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Target Challenge', 'Video & Tactical Analysis'],
  },
  {
    id: 'seam_position',
    category: 'bowling',
    label: 'Seam Position Training',
    description: 'Refines upright seam release and pitch movement.',
    bonusSkill: 'seam',
    targetAttributes: ['seam'],
    synergyTraits: ['Seam Movement Specialist', 'Left-Arm Angle Seamer'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Practice Nets', 'Video & Tactical Analysis'],
  },
  {
    id: 'bowling_control',
    category: 'bowling',
    label: 'Bowling Control Nets',
    description: 'Sharpens channel discipline and reduces loose deliveries.',
    bonusSkill: 'control',
    targetAttributes: ['control'],
    synergyTraits: ['Middle-Over Controller', 'Stump-to-Stump Accuracy'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Target Challenge', 'Match Simulation'],
  },
  {
    id: 'line_length',
    category: 'bowling',
    label: 'Line & Length Targets',
    description: 'Improves accuracy, control, and dot-ball consistency.',
    bonusSkill: 'accuracy',
    targetAttributes: ['accuracy'],
    synergyTraits: ['Middle-Over Controller', 'Economical Bowler', 'Stump-to-Stump Accuracy'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Target Challenge',
    allowedMethods: ['Target Challenge', 'Practice Nets', 'Skill Challenge'],
  },
  {
    id: 'yorker_practice',
    category: 'bowling',
    label: 'Yorker Masterclass',
    description: 'Sharpens blockhole yorker execution under pressure.',
    bonusSkill: 'yorkerSkill',
    targetAttributes: ['yorkerSkill'],
    synergyTraits: ['Death-Over Yorker Specialist', 'Yorker Specialist', 'Death-Over Specialist'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Target Challenge',
    allowedMethods: ['Target Challenge', 'Pressure Simulation', 'Skill Challenge'],
  },
  {
    id: 'death_bowling',
    category: 'bowling',
    label: 'Death Bowling Simulation',
    description: 'Prepares pace bowlers for overs 16–20 execution and composure.',
    bonusSkill: 'deathOverSkill',
    targetAttributes: ['deathOverSkill'],
    synergyTraits: ['Death-Over Yorker Specialist', 'Slower-Ball Deceiver'],
    targetWeakness: 'Death',
    bowlingSubtype: 'pace',
    defaultMethod: 'Match Simulation',
    allowedMethods: ['Match Simulation', 'Pressure Simulation', 'Target Challenge'],
  },
  {
    id: 'variation_training',
    category: 'bowling',
    label: 'Variation Training',
    description: 'Refines slower balls, cutters, and disguised pace-off deliveries.',
    bonusSkill: 'variations',
    targetAttributes: ['variations'],
    synergyTraits: ['Slower-Ball Deceiver', 'Variations Specialist'],
    bowlingSubtype: 'pace',
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Practice Nets', 'Video & Tactical Analysis'],
  },
  // Spin bowling
  {
    id: 'spin_control',
    category: 'bowling',
    label: 'Spin Generation',
    description: 'Improves revolutions, drift, and sharp turn off the surface.',
    bonusSkill: 'spin',
    targetAttributes: ['spin'],
    synergyTraits: ['Wicket-Taking Leg Spinner', 'Attacking Wrist Spinner', 'Mystery Spinner'],
    bowlingSubtype: 'spin',
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Skill Challenge', 'Match Simulation'],
  },
  {
    id: 'spin_control_nets',
    category: 'bowling',
    label: 'Spin Control Nets',
    description: 'Builds tight length discipline and pace variation control.',
    bonusSkill: 'control',
    targetAttributes: ['control'],
    synergyTraits: ['Economical Finger Spinner', 'Defensive Off Spinner', 'Middle-Over Controller'],
    bowlingSubtype: 'spin',
    defaultMethod: 'Practice Nets',
    allowedMethods: ['Practice Nets', 'Target Challenge', 'Video & Tactical Analysis'],
  },
  {
    id: 'spin_accuracy',
    category: 'bowling',
    label: 'Spin Accuracy Challenge',
    description: 'Targets stump-to-stump and tight off-stump spin lines.',
    bonusSkill: 'accuracy',
    targetAttributes: ['accuracy'],
    synergyTraits: ['Economical Finger Spinner', 'Economy Control'],
    bowlingSubtype: 'spin',
    defaultMethod: 'Target Challenge',
    allowedMethods: ['Target Challenge', 'Skill Challenge', 'Practice Nets'],
  },
  {
    id: 'flight_variation',
    category: 'bowling',
    label: 'Flight & Variation Practice',
    description: 'Develops style-authentic flight, arm balls, googlies, or carrom variations.',
    bonusSkill: 'control',
    targetAttributes: ['control', 'spin'],
    synergyTraits: ['Variations Specialist', 'Mystery Spinner', 'Wicket-Taking Leg Spinner'],
    bowlingSubtype: 'spin',
    spinSubtypes: ['off_spin', 'leg_spin', 'left_arm_orthodox', 'left_arm_wrist'],
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Practice Nets', 'Video & Tactical Analysis'],
  },
  {
    id: 'middle_overs_spin',
    category: 'bowling',
    label: 'Middle Overs Simulation',
    description: 'Simulates overs 7–15 containment and wicket-taking spin spells.',
    bonusSkill: 'control',
    targetAttributes: ['control', 'accuracy'],
    synergyTraits: ['Middle-Over Controller', 'Economical Finger Spinner', 'Middle-Over Enforcer'],
    bowlingSubtype: 'spin',
    defaultMethod: 'Match Simulation',
    allowedMethods: ['Match Simulation', 'Pressure Simulation', 'Video & Tactical Analysis'],
  },
  {
    id: 'death_spin',
    category: 'bowling',
    label: 'Death Overs Spin Challenge',
    description: 'Trains defensive and yorker-length spin execution in late overs.',
    bonusSkill: 'deathOverSkill',
    targetAttributes: ['deathOverSkill'],
    synergyTraits: ['Mystery Spinner', 'Variations Specialist'],
    targetWeakness: 'Death',
    bowlingSubtype: 'spin',
    defaultMethod: 'Pressure Simulation',
    allowedMethods: ['Pressure Simulation', 'Match Simulation', 'Target Challenge'],
  },
];

export const FIELDING_PROGRAMMES: TrainingProgrammeDef[] = [
  {
    id: 'high_catching',
    category: 'fielding',
    label: 'High Catching Practice',
    description: 'Improves outfield high-ball judgement and safe catching hands.',
    bonusSkill: 'catching',
    targetAttributes: ['catching'],
    synergyTraits: ['Excellent Catching', 'Safe Hands Specialist', 'Safe Glovework'],
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Practice Nets', 'Target Challenge'],
  },
  {
    id: 'ground_fielding',
    category: 'fielding',
    label: 'Ground Fielding Drills',
    description: 'Sharpens boundary saves, slides, and clean pickups.',
    bonusSkill: 'groundFielding',
    targetAttributes: ['groundFielding'],
    synergyTraits: ['Athletic Boundary Fielder', 'Athletic Ground Fielding', 'Athletic Fielder'],
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Fitness Session', 'Match Simulation'],
  },
  {
    id: 'throwing_accuracy',
    category: 'fielding',
    label: 'Throwing Accuracy Challenge',
    description: 'Develops direct-hit precision and fast relay throws.',
    bonusSkill: 'throwing',
    targetAttributes: ['throwing'],
    synergyTraits: ['Athletic Boundary Fielder', 'Athletic Fielder'],
    defaultMethod: 'Target Challenge',
    allowedMethods: ['Target Challenge', 'Skill Challenge', 'Practice Nets'],
  },
  {
    id: 'reflex_training',
    category: 'fielding',
    label: 'Reflex Training',
    description: 'Speeds up close-in reactions and sharp slip/circle catches.',
    bonusSkill: 'reflexes',
    targetAttributes: ['reflexes'],
    synergyTraits: ['Safe Glovework', 'Safe Hands Specialist', 'Excellent Catching'],
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Bowling Machine', 'Target Challenge'],
  },
  {
    id: 'wicketkeeping_drills',
    category: 'fielding',
    label: 'Wicketkeeping Glovework Drills',
    description: 'Specialist standing-up and diving keeper reaction drills.',
    bonusSkill: 'catching',
    targetAttributes: ['catching', 'reflexes'],
    synergyTraits: ['Safe Glovework', 'Safe Hands Specialist', 'Explosive Opening Keeper'],
    wicketkeeperOnly: true,
    defaultMethod: 'Skill Challenge',
    allowedMethods: ['Skill Challenge', 'Bowling Machine', 'Match Simulation'],
  },
];

export const FITNESS_MENTAL_PROGRAMMES: TrainingProgrammeDef[] = [
  {
    id: 'athletic_conditioning',
    category: 'fitness',
    label: 'Athletic Conditioning',
    description: 'Boosts match endurance, sprint recovery, and injury resilience.',
    bonusSkill: 'fitness',
    targetAttributes: ['fitness'],
    synergyTraits: ['Athletic Boundary Fielder'],
    defaultMethod: 'Fitness Session',
    allowedMethods: ['Fitness Session', 'Skill Challenge'],
  },
  {
    id: 'match_form_prep',
    category: 'fitness',
    label: 'Match Form Preparation',
    description: 'Sharpens match rhythm and current tournament form.',
    bonusSkill: 'form',
    targetAttributes: ['form'],
    synergyTraits: [],
    defaultMethod: 'Match Simulation',
    allowedMethods: ['Match Simulation', 'Practice Nets', 'Video & Tactical Analysis'],
  },
  {
    id: 'confidence_building',
    category: 'fitness',
    label: 'Confidence Building',
    description: 'Reinforces self-belief and positive execution under scrutiny.',
    bonusSkill: 'confidence',
    targetAttributes: ['confidence'],
    synergyTraits: ['Pressure Performer', 'Counterattacking Batter'],
    defaultMethod: 'Video & Tactical Analysis',
    allowedMethods: ['Video & Tactical Analysis', 'Practice Nets', 'Pressure Simulation'],
  },
  {
    id: 'pressure_management',
    category: 'fitness',
    label: 'Pressure Management',
    description: 'Trains composure and execution during crunch overs.',
    bonusSkill: 'pressureHandling',
    targetAttributes: ['pressureHandling'],
    synergyTraits: ['Pressure Performer', 'Pressure Handling', 'Death-Over Finisher', 'Death-Over Yorker Specialist'],
    defaultMethod: 'Pressure Simulation',
    allowedMethods: ['Pressure Simulation', 'Match Simulation', 'Video & Tactical Analysis'],
  },
];

export const ALL_TRAINING_PROGRAMMES: TrainingProgrammeDef[] = [
  ...BATTING_PROGRAMMES,
  ...BOWLING_PROGRAMMES,
  ...FIELDING_PROGRAMMES,
  ...FITNESS_MENTAL_PROGRAMMES,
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
  bowlingRating = 50,
  bowlingStyle?: BowlingStyle | string | null
): TrainingCategory {
  const prof = classifyPlayerTrainingProfile({ role, bowlingStyle, battingRating, bowlingRating });
  if (!prof.canBatTraining && (prof.canPaceTraining || prof.canSpinTraining)) return 'bowling';
  if (prof.trainingRole === 'Bowling All-rounder') return 'bowling';
  return 'batting';
}

export function getSpinSubtypeFromStyle(bowlingStyle?: BowlingStyle | string | null): SpinSubtype | null {
  const s = (bowlingStyle || '').toLowerCase();
  if (!s || s === 'none') return null;
  if (s.includes('offbreak') || s.includes('off break') || s.includes('off spin')) return 'off_spin';
  if (s.includes('legbreak') || s.includes('leg break') || s.includes('leg spin')) return 'leg_spin';
  if (s.includes('orthodox')) return 'left_arm_orthodox';
  if (s.includes('wrist') || s.includes('chinaman') || s.includes('unorthodox')) return 'left_arm_wrist';
  return null;
}

export function isPaceStyle(bowlingStyle?: BowlingStyle | string | null): boolean {
  const s = (bowlingStyle || '').toLowerCase();
  return s.includes('fast') || s.includes('medium');
}

export function classifyPlayerTrainingProfile(player: {
  role: PlayerRole | string;
  bowlingStyle?: BowlingStyle | string | null;
  battingRating?: number;
  bowlingRating?: number;
}): {
  trainingRole: TrainingRoleClassification;
  canBatTraining: boolean;
  canPaceTraining: boolean;
  canSpinTraining: boolean;
  spinSubtype: SpinSubtype | null;
  canFieldingTraining: boolean;
  canWicketkeepingTraining: boolean;
  canFitnessMentalTraining: boolean;
} {
  const role = player.role;
  const rLower = (role || '').toLowerCase();
  const spinSubtype = getSpinSubtypeFromStyle(player.bowlingStyle);
  const hasPace = isPaceStyle(player.bowlingStyle);
  const hasValidBowling = Boolean(
    player.bowlingStyle && player.bowlingStyle !== 'None' && (hasPace || spinSubtype !== null)
  );
  const isKeeper = rLower.includes('wicketkeeper') || rLower.includes('keeper') || rLower === 'wk';
  const isAllRounder = rLower.includes('all-rounder') || rLower.includes('allrounder') || rLower.includes('all rounder');
  const isGenericBowler = !isAllRounder && rLower.includes('bowl');
  const isFastRole = rLower.includes('fast') || (isGenericBowler && (hasPace || spinSubtype === null));
  const isSpinRole = rLower.includes('spin') || (isGenericBowler && spinSubtype !== null);
  const isBatterRole = !isAllRounder && !isKeeper && !isFastRole && !isSpinRole && (rLower.includes('batter') || rLower.includes('batsman') || rLower.includes('opener') || rLower.includes('finisher'));

  let trainingRole: TrainingRoleClassification = 'Specialist Batter';
  if (isKeeper) {
    trainingRole = 'Wicketkeeper Batter';
  } else if (isFastRole) {
    trainingRole = 'Fast Bowler';
  } else if (isSpinRole) {
    if (spinSubtype === 'off_spin') trainingRole = 'Off-spinner';
    else if (spinSubtype === 'leg_spin') trainingRole = 'Leg-spinner';
    else if (spinSubtype === 'left_arm_orthodox') trainingRole = 'Left-arm Orthodox Spinner';
    else if (spinSubtype === 'left_arm_wrist') trainingRole = 'Left-arm Wrist Spinner';
    else trainingRole = 'Off-spinner';
  } else if (isAllRounder) {
    if (rLower.includes('bowling')) trainingRole = 'Bowling All-rounder';
    else if (rLower.includes('batting')) trainingRole = 'Batting All-rounder';
    else {
      const batR = player.battingRating ?? 65;
      const bowlR = player.bowlingRating ?? 65;
      trainingRole = bowlR > batR + 4 ? 'Bowling All-rounder' : 'Batting All-rounder';
    }
  }

  const canBatTraining = isBatterRole || isKeeper || isAllRounder;
  const canPaceTraining = isFastRole || (isAllRounder && hasValidBowling && hasPace);
  const canSpinTraining = isSpinRole || (isAllRounder && hasValidBowling && spinSubtype !== null);

  return {
    trainingRole,
    canBatTraining,
    canPaceTraining,
    canSpinTraining,
    spinSubtype,
    canFieldingTraining: true,
    canWicketkeepingTraining: isKeeper,
    canFitnessMentalTraining: true,
  };
}

export function getEligibleProgrammesForPlayer(player: {
  role: PlayerRole | string;
  bowlingStyle?: BowlingStyle | string | null;
  battingRating?: number;
  bowlingRating?: number;
}): TrainingProgrammeDef[] {
  const prof = classifyPlayerTrainingProfile(player);
  return ALL_TRAINING_PROGRAMMES.filter((prog) => {
    if (prog.category === 'batting') return prof.canBatTraining;
    if (prog.category === 'bowling') {
      if (prog.bowlingSubtype === 'pace') return prof.canPaceTraining;
      if (prog.bowlingSubtype === 'spin') {
        if (!prof.canSpinTraining) return false;
        if (prog.spinSubtypes && prof.spinSubtype && !prog.spinSubtypes.includes(prof.spinSubtype)) {
          return false;
        }
        return true;
      }
      return prof.canPaceTraining || prof.canSpinTraining;
    }
    if (prog.category === 'fielding') {
      if (prog.wicketkeeperOnly) return prof.canWicketkeepingTraining;
      return prof.canFieldingTraining;
    }
    return prof.canFitnessMentalTraining;
  });
}

export function mapDifficultyToIntensity(difficulty?: TrainingDifficulty | null): TrainingIntensity {
  if (difficulty === 'basic') return 'light';
  if (difficulty === 'advanced' || difficulty === 'elite') return 'intensive';
  return 'standard';
}

export function mapIntensityToDifficulty(intensity?: TrainingIntensity | null): TrainingDifficulty {
  if (intensity === 'light') return 'basic';
  if (intensity === 'intensive') return 'advanced';
  return 'intermediate';
}

export interface TrainingRecommendation {
  programme: TrainingProgrammeDef;
  score: number;
  reason: string;
  targetAttributes: Array<keyof PlayerAttributes>;
  currentValues: Record<string, number>;
  expectedRange: string;
  recommendedMethod: TrainingMethod;
  recommendedDifficulty: TrainingDifficulty;
}

export function getPlayerTrainingRecommendations(
  player: Pick<
    PlayerSummary,
    'id' | 'role' | 'bowlingStyle' | 'battingRating' | 'bowlingRating' | 'attributes' | 'form' | 'fitness' | 'workload' | 'trainingHistory'
  > & { externalPlayerId?: string | null }
): TrainingRecommendation[] {
  const eligible = getEligibleProgrammesForPlayer(player);
  const intel =
    getPlayerIntelligence(player.externalPlayerId) || getPlayerIntelligence(player.id);
  const recentProgs = new Set((player.trainingHistory ?? []).slice(0, 2).map((h) => h.programme));
  const traits = intel ? [intel.primaryTrait, intel.secondaryTrait].filter(Boolean) : [];
  const weaknessLower = (intel?.weakness || '').toLowerCase();

  const scored = eligible.map((prog) => {
    const attrs = prog.targetAttributes;
    const currentValues: Record<string, number> = {};
    for (const k of attrs) {
      currentValues[k] = Number(player.attributes[k] ?? 70);
    }
    const avgVal =
      attrs.reduce((sum, k) => sum + Number(player.attributes[k] ?? 70), 0) / Math.max(1, attrs.length);
    const minVal = Math.min(...attrs.map((k) => Number(player.attributes[k] ?? 70)));

    // Room to grow is the strongest driver (low/mid attributes prioritized, 92+ deprioritized)
    let score = (95 - minVal) * 1.4 + (95 - avgVal) * 0.6;
    if (minVal >= 92) score -= 35;
    if (minVal >= 96) score -= 30;

    const reasons: string[] = [];
    if (minVal <= 70) {
      reasons.push(`Low current rating (${minVal}) leaves strong development upside`);
    } else if (minVal <= 84) {
      reasons.push(`Key skill (${minVal}) has clear room for progression`);
    }

    if (prog.targetWeakness && weaknessLower.includes(prog.targetWeakness.toLowerCase())) {
      score += 18;
      reasons.push(`Directly addresses weakness (${intel!.weakness})`);
    }
    if (traits.some((t) => prog.synergyTraits.includes(t)) && minVal < 92) {
      score += 10;
      reasons.push(`Complements player trait (${traits[0]})`);
    }
    if (prog.category === 'fielding' || prog.category === 'fitness') {
      // Primary role drills take slight priority over general drills unless fitness/form is low
      if ((prog.bonusSkill === 'fitness' && player.fitness < 82) || (prog.bonusSkill === 'form' && player.form < 60)) {
        score += 22;
        reasons.push('Needed to restore match readiness');
      } else {
        score -= 12;
      }
    }
    if (recentProgs.has(prog.id)) {
      score -= 14;
    }

    const recommendedDifficulty: TrainingDifficulty =
      (player.workload ?? 0) >= 65
        ? 'basic'
        : minVal < 75
          ? 'advanced'
          : 'intermediate';
    const expectedRange =
      (recommendedDifficulty as TrainingDifficulty) === 'elite'
        ? '+2 to +3'
        : recommendedDifficulty === 'advanced'
          ? '+1 to +3'
          : recommendedDifficulty === 'intermediate'
            ? '+1 to +2'
            : '+0 to +1';

    return {
      programme: prog,
      score,
      reason: reasons[0] || `Targeted ${prog.category} skill development`,
      targetAttributes: attrs,
      currentValues,
      expectedRange,
      recommendedMethod: prog.defaultMethod,
      recommendedDifficulty,
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, 5);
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
  currentAttributes?: Record<string, number>;
  currentForm: number;
  currentWorkload: number;
  fitness?: number;
  category: TrainingCategory;
  programmeId: string;
  intensity?: TrainingIntensity;
  difficulty?: TrainingDifficulty;
  method?: TrainingMethod;
  randomFn?: () => number;
}): {
  outcome: TrainingOutcomeTier;
  previousValue: number;
  newValue: number;
  delta: number;
  beforeValues: Record<string, number>;
  afterValues: Record<string, number>;
  workloadDelta: number;
  newWorkload: number;
  fitnessDelta: number;
  newFitness: number;
  effectiveness: number;
  programme: TrainingProgrammeDef;
  intensity: TrainingIntensity;
  difficulty: TrainingDifficulty;
  method: TrainingMethod;
  message: string;
  probabilities: Record<TrainingOutcomeTier, number>;
} {
  const programme =
    ALL_TRAINING_PROGRAMMES.find(
      (p) => p.id === params.programmeId && p.category === params.category
    ) ||
    ALL_TRAINING_PROGRAMMES.find((p) => p.category === params.category) ||
    BATTING_PROGRAMMES[0];

  const difficulty: TrainingDifficulty =
    params.difficulty || mapIntensityToDifficulty(params.intensity);
  const intensity: TrainingIntensity =
    params.intensity || mapDifficultyToIntensity(difficulty);
  const method: TrainingMethod = params.method || programme.defaultMethod;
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
    delta = difficulty === 'elite' || intensity === 'intensive' ? 3 : 2;
    effectiveness = 1.35;
  } else if (outcome === 'improvement') {
    delta = difficulty === 'elite' ? 2 : 1;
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

  const beforeValues: Record<string, number> = {};
  const afterValues: Record<string, number> = {};
  const targetKeys = programme.targetAttributes.length > 0 ? programme.targetAttributes : [programme.bonusSkill];
  targetKeys.forEach((attrKey, idx) => {
    const baseVal =
      idx === 0
        ? prevSkill
        : Math.max(30, Math.min(99, Math.round(params.currentAttributes?.[attrKey] ?? prevSkill)));
    const attrDelta = idx === 0 ? actualDelta : actualDelta > 1 ? 1 : actualDelta > 0 ? 1 : actualDelta;
    const nextVal = Math.max(30, Math.min(99, baseVal + attrDelta));
    beforeValues[attrKey] = baseVal;
    afterValues[attrKey] = nextVal;
  });

  const baseWorkload = intensity === 'light' ? 10 : intensity === 'intensive' ? 24 : 16;
  const workloadDelta = baseWorkload + extraWorkload;
  const newWorkload = Math.min(100, Math.max(0, Math.round(params.currentWorkload + workloadDelta)));
  const newFitness = Math.max(60, Math.min(100, Math.round((params.fitness ?? 95) + fitnessDelta)));

  const skillLabel = programme.label;
  let message = '';
  if (outcome === 'excellent') {
    message = `Outstanding ${method} (${difficulty})! ${skillLabel} improved from ${prevSkill} to ${newValue}.`;
  } else if (outcome === 'improvement') {
    message = `Good progress in ${method}! ${skillLabel} improved from ${prevSkill} to ${newValue}.`;
  } else if (outcome === 'no_change') {
    message = `Completed ${skillLabel} via ${method}, but no measurable improvement was recorded.`;
  } else {
    message = `An inconsistent ${method} session. ${skillLabel} decreased slightly from ${prevSkill} to ${newValue}.`;
  }

  return {
    outcome,
    previousValue: prevSkill,
    newValue,
    delta: actualDelta,
    beforeValues,
    afterValues,
    workloadDelta,
    newWorkload,
    fitnessDelta,
    newFitness,
    effectiveness,
    programme,
    intensity,
    difficulty,
    method,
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
