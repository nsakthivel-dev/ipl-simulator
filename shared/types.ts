import type { AIPersonality, PitchType } from './franchises.js';

export type PlayerRole =
  | 'Batter'
  | 'Opening Batter'
  | 'Top-order Batter'
  | 'Middle-order Batter'
  | 'Finisher'
  | 'Wicketkeeper Batter'
  | 'All-rounder'
  | 'Batting All-rounder'
  | 'Bowling All-rounder'
  | 'Fast Bowler'
  | 'Medium Pacer'
  | 'Death Bowler'
  | 'Spin Bowler';

export type BattingHand = 'Right' | 'Left';
export type BowlingStyle =
  | 'Right-arm Fast'
  | 'Left-arm Fast'
  | 'Right-arm Medium'
  | 'Left-arm Medium'
  | 'Right-arm Offbreak'
  | 'Right-arm Legbreak'
  | 'Left-arm Orthodox'
  | 'Left-arm Wrist-spin'
  | 'None';

export interface PlayerAttributes {
  // Batting (1-100)
  battingTechnique: number;
  power: number;
  timing: number;
  againstPace: number;
  againstSpin: number;
  runningBetweenWickets: number;
  boundaryAbility: number;
  finishingAbility: number;
  composure: number;
  // Bowling (1-100)
  pace: number;
  swing: number;
  seam: number;
  spin: number;
  control: number;
  accuracy: number;
  variations: number;
  yorkerSkill: number;
  slowerBallSkill: number;
  deathOverSkill: number;
  // Fielding (1-100)
  catching: number;
  groundFielding: number;
  throwing: number;
  reflexes: number;
  // Mental & Physical (1-100)
  fitness: number;
  stamina: number;
  confidence: number;
  form: number;
  pressureHandling: number;
}

export interface PlayerSummary {
  id: string;
  name: string;
  nationality: string;
  isOverseas: boolean;
  age: number;
  role: PlayerRole;
  battingHand: BattingHand;
  bowlingStyle: BowlingStyle;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  overallRating: number;
  portraitUrl: string;
  franchiseId: string;
  purchasePrice?: number;
  attributes: PlayerAttributes;
  fitness: number;
  form: number;
  previousForm?: number;
  formTrend?: 'rising' | 'stable' | 'declining';
  workload?: number;
  recentPerformances?: import('./formAndTraining.js').FormPerformanceEntry[];
  trainingHistory?: import('./formAndTraining.js').TrainingHistoryEntry[];
  trainingFocus?: import('./formAndTraining.js').PlayerTrainingFocus | null;
  confidence: number;
  injuredUntilMatch?: number;
  injuryDescription?: string | null;
}

export interface CompetitionRules {
  maxSquadSize: number;
  maxOverseasInSquad: number;
  playingXISize: number;
  maxOverseasInXI: number;
  minWicketkeepers: number;
  minBowlingOptions: number;
  oversPerInnings: number;
  maxOversPerBowler: number;
  powerplayOvers: number;
  impactPlayerEnabled: boolean;
  superOverEnabled: boolean;
}

export const DEFAULT_COMPETITION_RULES: CompetitionRules = {
  maxSquadSize: 25,
  maxOverseasInSquad: 8,
  playingXISize: 11,
  maxOverseasInXI: 4,
  minWicketkeepers: 1,
  minBowlingOptions: 5,
  oversPerInnings: 20,
  maxOversPerBowler: 4,
  powerplayOvers: 6,
  impactPlayerEnabled: true,
  superOverEnabled: true,
};

export type WeatherType = 'Clear' | 'Cloudy' | 'Humid' | 'Rain-affected';

export interface MatchConditions {
  pitchType: PitchType;
  weather: WeatherType;
  dewFactor: number; // 0 to 1
  dayNight: boolean;
  boundaryStraight: number;
  boundarySquare: number;
  pitchWear: number; // 0 to 1
  venue: string;
}

export type TeamBattingApproach = 'Defensive' | 'Balanced' | 'Aggressive' | 'Very Aggressive';
export type BatterApproach =
  | 'Anchor'
  | 'Rotate Strike'
  | 'Balanced'
  | 'Boundary Attacker'
  | 'Aggressive Finisher';

export type BowlingPlan =
  | 'Attacking'
  | 'Defensive'
  | 'Containment'
  | 'Wicket-taking'
  | 'Boundary protection';

export type DeliveryStrategy =
  | 'Good length'
  | 'Yorker'
  | 'Slower ball'
  | 'Bouncer'
  | 'Swing'
  | 'Spin variation';

export type FieldPreset =
  | 'Attacking'
  | 'Balanced'
  | 'Defensive'
  | 'Powerplay'
  | 'Death Boundary';

export interface FielderPosition {
  id: string;
  label: string;
  angleDeg: number; // 0 = straight down the ground (bowler's end), 180 = behind wicketkeeper
  distance: number; // 0.15 (close) to 0.95 (boundary)
  isWicketkeeper?: boolean;
  isBowler?: boolean;
}

export interface MatchTacticsPlan {
  battingApproach: {
    powerplay: TeamBattingApproach;
    middle: TeamBattingApproach;
    death: TeamBattingApproach;
  };
  batterApproaches: Record<string, BatterApproach>;
  bowlingPlan: {
    powerplay: BowlingPlan;
    middle: BowlingPlan;
    death: BowlingPlan;
  };
  deliveryStrategy: DeliveryStrategy;
  openingBowlers: [string, string];
  powerplayBowlers: string[];
  middleBowlers: string[];
  deathBowlers: string[];
  fieldPreset: FieldPreset;
  fieldPositions: FielderPosition[];
  powerplayField?: FielderPosition[];
  middleOversField?: FielderPosition[];
  deathOversField?: FielderPosition[];
  fieldPresetsByPhase?: {
    powerplay: FieldPreset;
    middle: FieldPreset;
    death: FieldPreset;
  };
  bowlingPreferences?: {
    paceOrSpinBias: 'balanced' | 'pace' | 'spin';
    yorkerUsage: 'low' | 'balanced' | 'high';
    slowerBallUsage: 'low' | 'balanced' | 'high';
    bouncerUsage: 'low' | 'balanced' | 'high';
  };
  preparationCompleted?: boolean;
}

export interface TossState {
  callerFranchiseId: string;
  call: 'Heads' | 'Tails';
  coinResult: 'Heads' | 'Tails';
  winnerFranchiseId: string;
  decision: 'bat' | 'bowl' | null;
  confirmed: boolean;
}

export type DismissalType =
  | 'Bowled'
  | 'Caught'
  | 'LBW'
  | 'Run out'
  | 'Stumped'
  | 'Hit wicket';

export type ExtraType = 'Wide' | 'No-ball' | 'Bye' | 'Leg bye';

export interface DeliveryRecord {
  id?: string;
  sequence: number;
  inningsNumber: 1 | 2;
  over: number;
  ballInOver: number;
  legalBallNumber: number;
  bowlerId: string;
  bowlerName: string;
  strikerId: string;
  strikerName: string;
  nonStrikerId: string;
  runsBatter: number;
  runsExtras: number;
  extraType: ExtraType | null;
  isLegal: boolean;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  dismissalType: DismissalType | null;
  dismissedPlayerId: string | null;
  fielderId: string | null;
  commentary: string;
  totalRunsAfter: number;
  wicketsAfter: number;
  oversAfter: string;
  shotAngleDeg?: number;
  shotDistance?: number;
}

export interface BattingScorecardRow {
  playerId: string;
  name: string;
  role: PlayerRole;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  isOut: boolean;
  dismissalText: string;
  battingOrder: number;
}

export interface BowlingScorecardRow {
  playerId: string;
  name: string;
  bowlingStyle: BowlingStyle;
  overs: string;
  ballsBowled: number;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  dots: number;
  wides: number;
  noBalls: number;
}

export interface PartnershipRecord {
  wicketNumber: number;
  batter1Id: string;
  batter1Name: string;
  batter2Id: string;
  batter2Name: string;
  runs: number;
  balls: number;
}

export interface InningsState {
  inningsNumber: 1 | 2;
  battingFranchiseId: string;
  bowlingFranchiseId: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversText: string;
  extras: {
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
    total: number;
  };
  strikerId: string | null;
  nonStrikerId: string | null;
  currentBowlerId: string | null;
  lastBowlerId: string | null;
  end1BowlerId?: string | null;
  end2BowlerId?: string | null;
  activeBowlingEnd?: 1 | 2;
  bowlerReplacementRequired?: boolean;
  battingCard: BattingScorecardRow[];
  bowlingCard: BowlingScorecardRow[];
  fallOfWickets: Array<{ wicket: number; score: number; over: string; playerName: string }>;
  partnerships: PartnershipRecord[];
  completed: boolean;
  target: number | null;
}

export type MatchDecisionReason =
  | 'PRE_INNINGS'
  | 'START_OF_OVER'
  | 'SELECT_BOWLER'
  | 'WICKET_FALLEN'
  | 'STRATEGIC_TIMEOUT'
  | 'INNINGS_BREAK'
  | 'MATCH_COMPLETE'
  | 'NONE';

export interface LiveMatchState {
  matchId: string;
  leagueId: string;
  fixtureId: string;
  seed: string;
  status: 'scheduled' | 'in_progress' | 'paused' | 'completed';
  homeFranchiseId: string;
  awayFranchiseId: string;
  tossWinnerId: string;
  tossDecision: 'bat' | 'bowl';
  tossState?: TossState;
  conditions: MatchConditions;
  currentInnings: 1 | 2;
  innings1: InningsState;
  innings2: InningsState | null;
  recentDeliveries: DeliveryRecord[];
  pendingDecision: MatchDecisionReason;
  winnerFranchiseId: string | null;
  marginText: string | null;
  playerOfTheMatchId: string | null;
  playerOfTheMatch?: import('./playerOfTheMatch.js').PlayerOfTheMatchSummary | null;
  homeTactics: MatchTacticsPlan;
  awayTactics: MatchTacticsPlan;
}

export interface AuctionImportPayload {
  auctionId: string;
  seasonName: string;
  exportedAt: string;
  squads: Array<{
    franchiseCode: string;
    players: Array<{
      externalPlayerId: string;
      name: string;
      nationality: string;
      age: number;
      role: PlayerRole;
      battingHand: BattingHand;
      bowlingStyle: BowlingStyle;
      purchasePrice: number;
      portraitUrl?: string;
      attributes?: Partial<PlayerAttributes>;
    }>;
  }>;
}
