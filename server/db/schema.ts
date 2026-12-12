import {
  pgTable,
  text,
  integer,
  boolean,
  doublePrecision,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from 'drizzle-orm/pg-core';

// 1. Users & Sessions
export const users = pgTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  username: text('username').notNull().unique(),
  displayName: text('display_name').notNull(),
  passwordHash: text('password_hash').notNull(),
  avatarUrl: text('avatar_url').notNull().default('/assets/icons/avatar-default.svg'),
  preferences: jsonb('preferences').$type<{
    soundEnabled: boolean;
    sfxVolume: number;
    ambienceVolume: number;
    autoSave: boolean;
    fastSimSpeed: 'normal' | 'fast';
  }>().notNull().default({
    soundEnabled: true,
    sfxVolume: 0.7,
    ambienceVolume: 0.35,
    autoSave: true,
    fastSimSpeed: 'normal',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Franchises & Branding
export const franchises = pgTable('franchises', {
  id: text('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  city: text('city').notNull(),
  motto: text('motto').notNull(),
  mascotName: text('mascot_name').notNull(),
  homeStadium: text('home_stadium').notNull(),
  defaultPitch: text('default_pitch').notNull(),
  boundaryStraight: integer('boundary_straight').notNull(),
  boundarySquare: integer('boundary_square').notNull(),
  aiPersonality: text('ai_personality').notNull(),
});

export const franchiseBranding = pgTable('franchise_branding', {
  franchiseId: text('franchise_id').primaryKey().references(() => franchises.id, { onDelete: 'cascade' }),
  primaryColor: text('primary_color').notNull(),
  secondaryColor: text('secondary_color').notNull(),
  accentColor: text('accent_color').notNull(),
  logoUrl: text('logo_url').notNull(),
  mascotUrl: text('mascot_url').notNull(),
  jerseyUrl: text('jersey_url').notNull(),
  bannerUrl: text('banner_url').notNull(),
  backgroundUrl: text('background_url').notNull(),
});

// 3. Players & Attributes (Master pool + league-scoped state)
export const players = pgTable('players', {
  id: text('id').primaryKey(),
  externalPlayerId: text('external_player_id').unique(),
  name: text('name').notNull(),
  nationality: text('nationality').notNull(),
  isOverseas: boolean('is_overseas').notNull().default(false),
  age: integer('age').notNull(),
  role: text('role').notNull(),
  battingHand: text('batting_hand').notNull(),
  bowlingStyle: text('bowling_style').notNull(),
  defaultFranchiseId: text('default_franchise_id').notNull().references(() => franchises.id),
  portraitUrl: text('portrait_url').notNull(),
  battingRating: integer('batting_rating').notNull(),
  bowlingRating: integer('bowling_rating').notNull(),
  fieldingRating: integer('fielding_rating').notNull(),
  overallRating: integer('overall_rating').notNull(),
  basePrice: integer('base_price').notNull().default(200),
});

export const playerAttributes = pgTable('player_attributes', {
  playerId: text('player_id').primaryKey().references(() => players.id, { onDelete: 'cascade' }),
  battingTechnique: integer('batting_technique').notNull(),
  power: integer('power').notNull(),
  timing: integer('timing').notNull(),
  againstPace: integer('against_pace').notNull(),
  againstSpin: integer('against_spin').notNull(),
  runningBetweenWickets: integer('running_between_wickets').notNull(),
  boundaryAbility: integer('boundary_ability').notNull(),
  finishingAbility: integer('finishing_ability').notNull(),
  composure: integer('composure').notNull(),
  pace: integer('pace').notNull(),
  swing: integer('swing').notNull(),
  seam: integer('seam').notNull(),
  spin: integer('spin').notNull(),
  control: integer('control').notNull(),
  accuracy: integer('accuracy').notNull(),
  variations: integer('variations').notNull(),
  yorkerSkill: integer('yorker_skill').notNull(),
  slowerBallSkill: integer('slower_ball_skill').notNull(),
  deathOverSkill: integer('death_over_skill').notNull(),
  catching: integer('catching').notNull(),
  groundFielding: integer('ground_fielding').notNull(),
  throwing: integer('throwing').notNull(),
  reflexes: integer('reflexes').notNull(),
  fitness: integer('fitness').notNull(),
  stamina: integer('stamina').notNull(),
  confidence: integer('confidence').notNull(),
  form: integer('form').notNull(),
  pressureHandling: integer('pressure_handling').notNull(),
});

// 4. Leagues, Participants, Invitations
export const leagues = pgTable('leagues', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  seasonName: text('season_name').notNull().default('Season 1'),
  mode: text('mode').notNull(), // 'single_player' | 'multiplayer_async' | 'multiplayer_live'
  status: text('status').notNull().default('lobby'), // 'lobby' | 'active' | 'playoffs' | 'completed'
  hostUserId: text('host_user_id').notNull().references(() => users.id),
  roomCode: text('room_code').notNull().unique(),
  rules: jsonb('rules').$type<{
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
    decisionTimerSeconds?: number;
  }>().notNull(),
  championFranchiseId: text('champion_franchise_id').references(() => franchises.id),
  runnerUpFranchiseId: text('runner_up_franchise_id').references(() => franchises.id),
  currentMatchNumber: integer('current_match_number').notNull().default(1),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const leagueParticipants = pgTable(
  'league_participants',
  {
    id: text('id').primaryKey(),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    displayName: text('display_name').notNull(),
    isAI: boolean('is_ai').notNull().default(false),
    aiPersonality: text('ai_personality').notNull().default('balanced'),
    isReady: boolean('is_ready').notNull().default(false),
    isConnected: boolean('is_connected').notNull().default(false),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_league_franchise').on(table.leagueId, table.franchiseId),
    uniqueIndex('uq_league_user').on(table.leagueId, table.userId),
  ]
);

export const leagueInvitations = pgTable('league_invitations', {
  id: text('id').primaryKey(),
  leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
  token: text('token').notNull().unique(),
  createdByUserId: text('created_by_user_id').notNull().references(() => users.id),
  maxUses: integer('max_uses').notNull().default(10),
  usesCount: integer('uses_count').notNull().default(0),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. League Squads & Squad Players
export const squads = pgTable(
  'squads',
  {
    id: text('id').primaryKey(),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    captainId: text('captain_id').references(() => players.id),
    viceCaptainId: text('vice_captain_id').references(() => players.id),
    wicketkeeperId: text('wicketkeeper_id').references(() => players.id),
    impactPlayerId: text('impact_player_id').references(() => players.id),
    defaultTactics: jsonb('default_tactics').$type<Record<string, unknown>>(),
  },
  (table) => [uniqueIndex('uq_squad_league_franchise').on(table.leagueId, table.franchiseId)]
);

export const squadPlayers = pgTable(
  'squad_players',
  {
    id: text('id').primaryKey(),
    squadId: text('squad_id').notNull().references(() => squads.id, { onDelete: 'cascade' }),
    leagueId: text('league_id').references(() => leagues.id, { onDelete: 'cascade' }),
    seasonName: text('season_name').notNull().default('Season 1'),
    playerId: text('player_id').notNull().references(() => players.id),
    purchasePrice: integer('purchase_price').notNull().default(200),
    currentOvr: integer('current_ovr'),
    battingRating: integer('batting_rating'),
    bowlingRating: integer('bowling_rating'),
    fieldingRating: integer('fielding_rating'),
    morale: integer('morale').notNull().default(75),
    originalAttributes: jsonb('original_attributes').$type<Record<string, number>>(),
    instanceAttributes: jsonb('instance_attributes').$type<Record<string, number>>(),
    inPlayingXI: boolean('in_playing_xi').notNull().default(false),
    battingOrder: integer('batting_order').notNull().default(99),
    bowlingPriority: integer('bowling_priority').notNull().default(99),
    isSubstitute: boolean('is_substitute').notNull().default(false),
    fitness: integer('fitness').notNull().default(95),
    form: integer('form').notNull().default(70),
    previousForm: integer('previous_form').notNull().default(70),
    formTrend: text('form_trend').notNull().default('stable'),
    workload: integer('workload').notNull().default(0),
    recentPerformances: jsonb('recent_performances')
      .$type<Array<{ fixtureId: string; runs: number; balls: number; wickets: number; economy: number; formDelta: number; formAfter: number }>>()
      .notNull()
      .default([]),
    trainingHistory: jsonb('training_history')
      .$type<Array<import('../../shared/formAndTraining.js').TrainingHistoryEntry>>()
      .notNull()
      .default([]),
    trainingFocus: jsonb('training_focus')
      .$type<{ fixtureId: string; category: 'batting' | 'bowling' | 'fielding' | 'fitness'; programme: string; programmeLabel: string; bonusSkill: string; effectiveness: number } | null>(),
    confidence: integer('confidence').notNull().default(75),
    injuredUntilMatch: integer('injured_until_match').notNull().default(0),
    injuryDescription: text('injury_description'),
  },
  (table) => [
    uniqueIndex('uq_squad_player').on(table.squadId, table.playerId),
    index('idx_squad_players_league_player').on(table.leagueId, table.playerId),
  ]
);

export const trainingSessions = pgTable(
  'training_sessions',
  {
    id: text('id').primaryKey(),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    fixtureId: text('fixture_id').notNull().references(() => fixtures.id, { onDelete: 'cascade' }),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    selections: jsonb('selections')
      .$type<
        Array<{
          playerId: string;
          playerName?: string;
          category: 'batting' | 'bowling' | 'fielding' | 'fitness';
          programme: string;
          programmeLabel?: string;
          method?: string;
          difficulty?: string;
          intensity?: 'light' | 'standard' | 'intensive';
          outcome?: 'excellent' | 'improvement' | 'no_change' | 'setback';
          bonusSkill?: string;
          targetAttributes?: string[];
          beforeValues?: Record<string, number>;
          afterValues?: Record<string, number>;
          previousValue?: number;
          newValue?: number;
          attributeDelta?: number;
          previousForm?: number;
          updatedForm?: number;
          formDelta: number;
          workloadBefore?: number;
          workloadAfter: number;
          fitnessAfter?: number;
          effectiveness: number;
          resultLabel?: string;
          message?: string;
        }>
      >()
      .notNull(),
    status: text('status').notNull().default('CONFIRMED'), // 'CONFIRMED' | 'APPLIED'
    completedAt: timestamp('completed_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_training_session_fixture_franchise').on(table.fixtureId, table.franchiseId)]
);

export const playerTrainingLogs = pgTable(
  'player_training_logs',
  {
    id: text('id').primaryKey(),
    trainingSessionId: text('training_session_id').notNull().references(() => trainingSessions.id, { onDelete: 'cascade' }),
    playerInstanceId: text('player_instance_id').notNull().references(() => squadPlayers.id, { onDelete: 'cascade' }),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    seasonName: text('season_name').notNull().default('Season 1'),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    playerId: text('player_id').notNull().references(() => players.id),
    trainingType: text('training_type').notNull(), // 'batting' | 'bowling' | 'fitness'
    programme: text('programme').notNull(),
    attributesAffected: jsonb('attributes_affected').$type<string[]>().notNull(),
    previousValues: jsonb('previous_values').$type<Record<string, number>>().notNull(),
    newValues: jsonb('new_values').$type<Record<string, number>>().notNull(),
    trainingOutcome: text('training_outcome').notNull(),
    success: boolean('success').notNull(),
    progressionAmount: integer('progression_amount').notNull(),
    trainingDate: timestamp('training_date').defaultNow().notNull(),
  },
  (table) => [
    index('idx_ptl_league_player').on(table.leagueId, table.playerId),
    index('idx_ptl_instance').on(table.playerInstanceId),
  ]
);

// 6. Fixtures & Match Conditions
export const fixtures = pgTable('fixtures', {
  id: text('id').primaryKey(),
  leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
  matchNumber: integer('match_number').notNull(),
  roundNumber: integer('round_number').notNull().default(1),
  stage: text('stage').notNull().default('league'), // 'league' | 'qualifier1' | 'eliminator' | 'qualifier2' | 'final'
  homeFranchiseId: text('home_franchise_id').references(() => franchises.id),
  awayFranchiseId: text('away_franchise_id').references(() => franchises.id),
  homeControlType: text('home_control_type').notNull().default('AI'), // 'HUMAN' | 'AI'
  awayControlType: text('away_control_type').notNull().default('AI'), // 'HUMAN' | 'AI'
  homeManagerUserId: text('home_manager_user_id').references(() => users.id),
  awayManagerUserId: text('away_manager_user_id').references(() => users.id),
  venue: text('venue').notNull(),
  status: text('status').notNull().default('SCHEDULED'), // 'SCHEDULED' | 'IN_PROGRESS' | 'AWAITING_HUMAN' | 'READY_TO_SIMULATE' | 'COMPLETED' | 'PAUSED'
  matchId: text('match_id'),
  simulationStatus: text('simulation_status').notNull().default('PENDING'), // 'PENDING' | 'ELIGIBLE' | 'PROTECTED' | 'RUNNING' | 'DONE'
  resultStatus: text('result_status').notNull().default('NONE'), // 'NONE' | 'FINAL'
  winnerFranchiseId: text('winner_franchise_id').references(() => franchises.id),
  resultText: text('result_text'),
  scheduledLabel: text('scheduled_label').notNull(),
  completedAt: timestamp('completed_at'),
});

export const matchConditions = pgTable('match_conditions', {
  fixtureId: text('fixture_id').primaryKey().references(() => fixtures.id, { onDelete: 'cascade' }),
  pitchType: text('pitch_type').notNull(),
  weather: text('weather').notNull(),
  dewFactor: doublePrecision('dew_factor').notNull(),
  dayNight: boolean('day_night').notNull().default(true),
  boundaryStraight: integer('boundary_straight').notNull(),
  boundarySquare: integer('boundary_square').notNull(),
  pitchWear: doublePrecision('pitch_wear').notNull().default(0.15),
  venue: text('venue').notNull(),
});

// 7. Playing XIs & Match Tactics
export const playingXis = pgTable(
  'playing_xis',
  {
    id: text('id').primaryKey(),
    fixtureId: text('fixture_id').notNull().references(() => fixtures.id, { onDelete: 'cascade' }),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    playerIds: jsonb('player_ids').$type<string[]>().notNull(),
    battingOrder: jsonb('batting_order').$type<string[]>().notNull(),
    captainId: text('captain_id').notNull(),
    viceCaptainId: text('vice_captain_id').notNull(),
    wicketkeeperId: text('wicketkeeper_id').notNull(),
    substituteIds: jsonb('substitute_ids').$type<string[]>().notNull().default([]),
    confirmed: boolean('confirmed').notNull().default(false),
  },
  (table) => [uniqueIndex('uq_xi_fixture_franchise').on(table.fixtureId, table.franchiseId)]
);

export const matchTactics = pgTable(
  'match_tactics',
  {
    id: text('id').primaryKey(),
    fixtureId: text('fixture_id').notNull().references(() => fixtures.id, { onDelete: 'cascade' }),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    tactics: jsonb('tactics').$type<Record<string, unknown>>().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_tactics_fixture_franchise').on(table.fixtureId, table.franchiseId)]
);

export const fieldPlacements = pgTable('field_placements', {
  id: text('id').primaryKey(),
  fixtureId: text('fixture_id').notNull().references(() => fixtures.id, { onDelete: 'cascade' }),
  franchiseId: text('franchise_id').notNull().references(() => franchises.id),
  preset: text('preset').notNull(),
  positions: jsonb('positions').$type<Array<{ id: string; label: string; angleDeg: number; distance: number }>>().notNull(),
});

// 8. Matches, Innings, Deliveries, Scorecards, Partnerships
export const matches = pgTable('matches', {
  id: text('id').primaryKey(),
  leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
  fixtureId: text('fixture_id').notNull().unique().references(() => fixtures.id, { onDelete: 'cascade' }),
  seed: text('seed').notNull(),
  status: text('status').notNull().default('in_progress'), // 'in_progress' | 'paused' | 'completed'
  tossWinnerId: text('toss_winner_id').notNull().references(() => franchises.id),
  tossDecision: text('toss_decision').notNull(), // 'bat' | 'bowl'
  currentInnings: integer('current_innings').notNull().default(1),
  winnerFranchiseId: text('winner_franchise_id').references(() => franchises.id),
  marginText: text('margin_text'),
  playerOfTheMatchId: text('player_of_the_match_id').references(() => players.id),
  stateSnapshot: jsonb('state_snapshot').$type<Record<string, unknown>>().notNull(),
  startedAt: timestamp('started_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});

export const innings = pgTable(
  'innings',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    battingFranchiseId: text('batting_franchise_id').notNull().references(() => franchises.id),
    bowlingFranchiseId: text('bowling_franchise_id').notNull().references(() => franchises.id),
    runs: integer('runs').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    legalBalls: integer('legal_balls').notNull().default(0),
    extrasTotal: integer('extras_total').notNull().default(0),
    completed: boolean('completed').notNull().default(false),
  },
  (table) => [uniqueIndex('uq_match_innings_num').on(table.matchId, table.inningsNumber)]
);

export const deliveries = pgTable(
  'deliveries',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    sequence: integer('sequence').notNull(),
    over: integer('over').notNull(),
    ballInOver: integer('ball_in_over').notNull(),
    legalBallNumber: integer('legal_ball_number').notNull(),
    bowlerId: text('bowler_id').notNull(),
    strikerId: text('striker_id').notNull(),
    nonStrikerId: text('non_striker_id').notNull(),
    runsBatter: integer('runs_batter').notNull(),
    runsExtras: integer('runs_extras').notNull(),
    extraType: text('extra_type'),
    isLegal: boolean('is_legal').notNull(),
    isFour: boolean('is_four').notNull(),
    isSix: boolean('is_six').notNull(),
    isWicket: boolean('is_wicket').notNull(),
    dismissalType: text('dismissal_type'),
    dismissedPlayerId: text('dismissed_player_id'),
    fielderId: text('fielder_id'),
    commentary: text('commentary').notNull(),
    totalRunsAfter: integer('total_runs_after').notNull(),
    wicketsAfter: integer('wickets_after').notNull(),
  },
  (table) => [
    uniqueIndex('uq_match_delivery_seq').on(table.matchId, table.sequence),
    index('idx_deliveries_match').on(table.matchId),
  ]
);

export const battingScorecards = pgTable(
  'batting_scorecards',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    playerId: text('player_id').notNull().references(() => players.id),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    battingOrder: integer('batting_order').notNull(),
    runs: integer('runs').notNull().default(0),
    balls: integer('balls').notNull().default(0),
    fours: integer('fours').notNull().default(0),
    sixes: integer('sixes').notNull().default(0),
    isOut: boolean('is_out').notNull().default(false),
    dismissalText: text('dismissal_text').notNull().default('not out'),
  },
  (table) => [uniqueIndex('uq_bat_card').on(table.matchId, table.inningsNumber, table.playerId)]
);

export const bowlingScorecards = pgTable(
  'bowling_scorecards',
  {
    id: text('id').primaryKey(),
    matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    playerId: text('player_id').notNull().references(() => players.id),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    ballsBowled: integer('balls_bowled').notNull().default(0),
    maidens: integer('maidens').notNull().default(0),
    runsConceded: integer('runs_conceded').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    dots: integer('dots').notNull().default(0),
    wides: integer('wides').notNull().default(0),
    noBalls: integer('no_balls').notNull().default(0),
  },
  (table) => [uniqueIndex('uq_bowl_card').on(table.matchId, table.inningsNumber, table.playerId)]
);

export const partnerships = pgTable('partnerships', {
  id: text('id').primaryKey(),
  matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
  inningsNumber: integer('innings_number').notNull(),
  wicketNumber: integer('wicket_number').notNull(),
  batter1Id: text('batter1_id').notNull(),
  batter2Id: text('batter2_id').notNull(),
  runs: integer('runs').notNull().default(0),
  balls: integer('balls').notNull().default(0),
});

// 9. Points Table, Player Season Stats, Awards, Season History
export const pointsTables = pgTable(
  'points_tables',
  {
    id: text('id').primaryKey(),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    played: integer('played').notNull().default(0),
    won: integer('won').notNull().default(0),
    lost: integer('lost').notNull().default(0),
    tied: integer('tied').notNull().default(0),
    noResult: integer('no_result').notNull().default(0),
    points: integer('points').notNull().default(0),
    runsFor: integer('runs_for').notNull().default(0),
    ballsFaced: integer('balls_faced').notNull().default(0),
    runsAgainst: integer('runs_against').notNull().default(0),
    ballsBowled: integer('balls_bowled').notNull().default(0),
    nrr: doublePrecision('nrr').notNull().default(0),
    recentForm: jsonb('recent_form').$type<string[]>().notNull().default([]),
  },
  (table) => [uniqueIndex('uq_points_league_franchise').on(table.leagueId, table.franchiseId)]
);

export const playerSeasonStats = pgTable(
  'player_season_stats',
  {
    id: text('id').primaryKey(),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    playerId: text('player_id').notNull().references(() => players.id),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    matches: integer('matches').notNull().default(0),
    inningsBatted: integer('innings_batted').notNull().default(0),
    runs: integer('runs').notNull().default(0),
    ballsFaced: integer('balls_faced').notNull().default(0),
    notOuts: integer('not_outs').notNull().default(0),
    highestScore: integer('highest_score').notNull().default(0),
    fours: integer('fours').notNull().default(0),
    sixes: integer('sixes').notNull().default(0),
    fifties: integer('fifties').notNull().default(0),
    hundreds: integer('hundreds').notNull().default(0),
    ballsBowled: integer('balls_bowled').notNull().default(0),
    maidens: integer('maidens').notNull().default(0),
    runsConceded: integer('runs_conceded').notNull().default(0),
    wickets: integer('wickets').notNull().default(0),
    bestBowlingWickets: integer('best_bowling_wickets').notNull().default(0),
    bestBowlingRuns: integer('best_bowling_runs').notNull().default(0),
    fourWickets: integer('four_wickets').notNull().default(0),
    fiveWickets: integer('five_wickets').notNull().default(0),
    catches: integer('catches').notNull().default(0),
    caughtAndBowled: integer('caught_and_bowled').notNull().default(0),
    stumpings: integer('stumpings').notNull().default(0),
    runOuts: integer('run_outs').notNull().default(0),
    directHitRunOuts: integer('direct_hit_run_outs').notNull().default(0),
    ducks: integer('ducks').notNull().default(0),
    dotBalls: integer('dot_balls').notNull().default(0),
    foursConceded: integer('fours_conceded').notNull().default(0),
    sixesConceded: integer('sixes_conceded').notNull().default(0),
    potmAwards: integer('potm_awards').notNull().default(0),
    mvpPoints: doublePrecision('mvp_points').notNull().default(0),
  },
  (table) => [uniqueIndex('uq_season_player').on(table.leagueId, table.playerId)]
);

export const fieldingEvents = pgTable(
  'fielding_events',
  {
    id: text('id').primaryKey(),
    leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
    matchId: text('match_id').notNull().references(() => matches.id, { onDelete: 'cascade' }),
    inningsNumber: integer('innings_number').notNull(),
    deliveryId: text('delivery_id').notNull().references(() => deliveries.id, { onDelete: 'cascade' }),
    fielderPlayerId: text('fielder_player_id').notNull().references(() => players.id),
    dismissedPlayerId: text('dismissed_player_id').notNull().references(() => players.id),
    bowlerPlayerId: text('bowler_player_id').notNull(),
    eventType: text('event_type').notNull(), // 'CATCH' | 'CAUGHT_AND_BOWLED' | 'STUMPING' | 'RUN_OUT' | 'DIRECT_HIT_RUN_OUT'
    overNumber: integer('over_number').notNull(),
    ballNumber: integer('ball_number').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_fielding_delivery').on(table.matchId, table.deliveryId),
    index('idx_fielding_league').on(table.leagueId),
    index('idx_fielding_fielder').on(table.fielderPlayerId),
  ]
);

export const awards = pgTable('awards', {
  id: text('id').primaryKey(),
  leagueId: text('league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
  awardType: text('award_type').notNull(), // 'orange_cap' | 'purple_cap' | 'mvp' | 'best_batter' | 'best_bowler' | 'best_allrounder' | 'emerging_player' | 'pott'
  playerId: text('player_id').notNull().references(() => players.id),
  franchiseId: text('franchise_id').notNull().references(() => franchises.id),
  metricLabel: text('metric_label').notNull(),
  awardedAt: timestamp('awarded_at').defaultNow().notNull(),
});

export const seasonHistory = pgTable('season_history', {
  id: text('id').primaryKey(),
  leagueId: text('league_id').notNull().unique().references(() => leagues.id, { onDelete: 'cascade' }),
  seasonName: text('season_name').notNull(),
  championFranchiseId: text('champion_franchise_id').notNull().references(() => franchises.id),
  runnerUpFranchiseId: text('runner_up_franchise_id').notNull().references(() => franchises.id),
  orangeCapPlayerId: text('orange_cap_player_id').references(() => players.id),
  purpleCapPlayerId: text('purple_cap_player_id').references(() => players.id),
  mvpPlayerId: text('mvp_player_id').references(() => players.id),
  summary: jsonb('summary').$type<Record<string, unknown>>().notNull(),
  completedAt: timestamp('completed_at').defaultNow().notNull(),
});

export const auditEvents = pgTable('audit_events', {
  id: text('id').primaryKey(),
  leagueId: text('league_id'),
  matchId: text('match_id'),
  userId: text('user_id'),
  eventType: text('event_type').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const auctionImports = pgTable('auction_imports', {
  id: text('id').primaryKey(),
  auctionId: text('auction_id').notNull().unique(),
  seasonName: text('season_name').notNull(),
  status: text('status').notNull().default('pending'), // 'pending' | 'confirmed'
  rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().notNull(),
  validationReport: jsonb('validation_report').$type<Record<string, unknown>>().notNull(),
  targetLeagueId: text('target_league_id').references(() => leagues.id),
  createdByUserId: text('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  confirmedAt: timestamp('confirmed_at'),
});

// 10. Auction-to-Cricket-Game Integration Mapping Tables
export const pendingAuctionImports = pgTable('pending_auction_imports', {
  id: text('id').primaryKey(),
  pendingToken: text('pending_token').notNull().unique(),
  auctionRoomId: text('auction_room_id').notNull().unique(),
  auctionType: text('auction_type').notNull().default('normal'), // 'normal' | 'mega'
  auctionMode: text('auction_mode').notNull().default('multiplayer'), // 'solo' | 'multiplayer'
  hostAuctionUserId: text('host_auction_user_id').notNull(),
  rawPayload: jsonb('raw_payload').$type<Record<string, unknown>>().notNull(),
  status: text('status').notNull().default('PENDING'), // 'PENDING' | 'CREATED' | 'EXPIRED'
  createdLeagueId: text('created_league_id').references(() => leagues.id, { onDelete: 'set null' }),
  createdByUserId: text('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auctionGameIntegrations = pgTable('auction_game_integrations', {
  id: text('id').primaryKey(),
  auctionRoomId: text('auction_room_id').notNull().unique(),
  auctionResultId: text('auction_result_id').notNull(),
  cricketLeagueId: text('cricket_league_id').notNull().references(() => leagues.id, { onDelete: 'cascade' }),
  auctionType: text('auction_type').notNull().default('normal'),
  auctionMode: text('auction_mode').notNull().default('multiplayer'),
  leagueName: text('league_name'),
  hostAuctionUserId: text('host_auction_user_id').notNull(),
  hostCricketUserId: text('host_cricket_user_id').references(() => users.id),
  importStatus: text('import_status').notNull().default('COMPLETED'), // 'PENDING' | 'COMPLETED' | 'FAILED'
  dataVersion: text('data_version').notNull().default('1.0'),
  missingPlayerReport: jsonb('missing_player_report').$type<Array<{
    externalPlayerId: string;
    name: string;
    franchiseCode: string;
    reason: string;
    resolution: string;
  }>>().notNull().default([]),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auctionParticipantMappings = pgTable(
  'auction_participant_mappings',
  {
    id: text('id').primaryKey(),
    integrationId: text('integration_id').notNull().references(() => auctionGameIntegrations.id, { onDelete: 'cascade' }),
    auctionRoomId: text('auction_room_id').notNull(),
    auctionUserId: text('auction_user_id').notNull(),
    displayName: text('display_name').notNull(),
    cricketUserId: text('cricket_user_id').references(() => users.id),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    isHost: boolean('is_host').notNull().default(false),
    inviteToken: text('invite_token').notNull().unique(),
    invitationStatus: text('invitation_status').notNull().default('PENDING'), // 'PENDING' | 'JOINED' | 'EXPIRED'
    expiresAt: timestamp('expires_at').notNull(),
    joinedAt: timestamp('joined_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_auc_part_room_user').on(table.auctionRoomId, table.auctionUserId),
    uniqueIndex('uq_auc_part_room_franchise').on(table.auctionRoomId, table.franchiseId),
  ]
);

export const auctionSquadImports = pgTable(
  'auction_squad_imports',
  {
    id: text('id').primaryKey(),
    integrationId: text('integration_id').notNull().references(() => auctionGameIntegrations.id, { onDelete: 'cascade' }),
    auctionResultId: text('auction_result_id').notNull(),
    franchiseId: text('franchise_id').notNull().references(() => franchises.id),
    playerId: text('player_id').notNull().references(() => players.id),
    externalPlayerId: text('external_player_id').notNull(),
    playerName: text('player_name').notNull(),
    playerRole: text('player_role').notNull(),
    nationality: text('nationality').notNull(),
    purchaseType: text('purchase_type').notNull(), // 'RETAINED' | 'PURCHASED'
    purchasePriceLakh: integer('purchase_price_lakh').notNull(),
    originalSourceData: jsonb('original_source_data').$type<Record<string, unknown>>().notNull(),
  },
  (table) => [
    uniqueIndex('uq_auc_sq_imp_player').on(table.integrationId, table.franchiseId, table.playerId),
  ]
);
