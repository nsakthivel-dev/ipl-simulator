import { execRawSql } from './index.js';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  avatar_url TEXT NOT NULL DEFAULT '/assets/icons/avatar-default.svg',
  preferences JSONB NOT NULL DEFAULT '{"soundEnabled":true,"sfxVolume":0.7,"ambienceVolume":0.35,"autoSave":true,"fastSimSpeed":"normal"}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS franchises (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  city TEXT NOT NULL,
  motto TEXT NOT NULL,
  mascot_name TEXT NOT NULL,
  home_stadium TEXT NOT NULL,
  default_pitch TEXT NOT NULL,
  boundary_straight INTEGER NOT NULL,
  boundary_square INTEGER NOT NULL,
  ai_personality TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS franchise_branding (
  franchise_id TEXT PRIMARY KEY REFERENCES franchises(id) ON DELETE CASCADE,
  primary_color TEXT NOT NULL,
  secondary_color TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  logo_url TEXT NOT NULL,
  mascot_url TEXT NOT NULL,
  jersey_url TEXT NOT NULL,
  banner_url TEXT NOT NULL,
  background_url TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  external_player_id TEXT UNIQUE,
  name TEXT NOT NULL,
  nationality TEXT NOT NULL,
  is_overseas BOOLEAN NOT NULL DEFAULT FALSE,
  age INTEGER NOT NULL,
  role TEXT NOT NULL,
  batting_hand TEXT NOT NULL,
  bowling_style TEXT NOT NULL,
  default_franchise_id TEXT NOT NULL REFERENCES franchises(id),
  portrait_url TEXT NOT NULL,
  batting_rating INTEGER NOT NULL,
  bowling_rating INTEGER NOT NULL,
  fielding_rating INTEGER NOT NULL,
  overall_rating INTEGER NOT NULL,
  base_price INTEGER NOT NULL DEFAULT 200
);

CREATE TABLE IF NOT EXISTS player_attributes (
  player_id TEXT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
  batting_technique INTEGER NOT NULL,
  power INTEGER NOT NULL,
  timing INTEGER NOT NULL,
  against_pace INTEGER NOT NULL,
  against_spin INTEGER NOT NULL,
  running_between_wickets INTEGER NOT NULL,
  boundary_ability INTEGER NOT NULL,
  finishing_ability INTEGER NOT NULL,
  composure INTEGER NOT NULL,
  pace INTEGER NOT NULL,
  swing INTEGER NOT NULL,
  seam INTEGER NOT NULL,
  spin INTEGER NOT NULL,
  control INTEGER NOT NULL,
  accuracy INTEGER NOT NULL,
  variations INTEGER NOT NULL,
  yorker_skill INTEGER NOT NULL,
  slower_ball_skill INTEGER NOT NULL,
  death_over_skill INTEGER NOT NULL,
  catching INTEGER NOT NULL,
  ground_fielding INTEGER NOT NULL,
  throwing INTEGER NOT NULL,
  reflexes INTEGER NOT NULL,
  fitness INTEGER NOT NULL,
  stamina INTEGER NOT NULL,
  confidence INTEGER NOT NULL,
  form INTEGER NOT NULL,
  pressure_handling INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leagues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  season_name TEXT NOT NULL DEFAULT 'Season 1',
  mode TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'lobby',
  host_user_id TEXT NOT NULL REFERENCES users(id),
  room_code TEXT NOT NULL UNIQUE,
  rules JSONB NOT NULL,
  champion_franchise_id TEXT REFERENCES franchises(id),
  runner_up_franchise_id TEXT REFERENCES franchises(id),
  current_match_number INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS league_participants (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  display_name TEXT NOT NULL,
  is_ai BOOLEAN NOT NULL DEFAULT FALSE,
  ai_personality TEXT NOT NULL DEFAULT 'balanced',
  is_ready BOOLEAN NOT NULL DEFAULT FALSE,
  is_connected BOOLEAN NOT NULL DEFAULT FALSE,
  joined_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_league_franchise ON league_participants(league_id, franchise_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_league_user ON league_participants(league_id, user_id);

CREATE TABLE IF NOT EXISTS league_invitations (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  token TEXT NOT NULL UNIQUE,
  created_by_user_id TEXT NOT NULL REFERENCES users(id),
  max_uses INTEGER NOT NULL DEFAULT 10,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS squads (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  captain_id TEXT REFERENCES players(id),
  vice_captain_id TEXT REFERENCES players(id),
  wicketkeeper_id TEXT REFERENCES players(id),
  impact_player_id TEXT REFERENCES players(id),
  default_tactics JSONB
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_squad_league_franchise ON squads(league_id, franchise_id);

CREATE TABLE IF NOT EXISTS squad_players (
  id TEXT PRIMARY KEY,
  squad_id TEXT NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id),
  purchase_price INTEGER NOT NULL DEFAULT 200,
  in_playing_xi BOOLEAN NOT NULL DEFAULT FALSE,
  batting_order INTEGER NOT NULL DEFAULT 99,
  bowling_priority INTEGER NOT NULL DEFAULT 99,
  is_substitute BOOLEAN NOT NULL DEFAULT FALSE,
  fitness INTEGER NOT NULL DEFAULT 95,
  form INTEGER NOT NULL DEFAULT 70,
  confidence INTEGER NOT NULL DEFAULT 75,
  injured_until_match INTEGER NOT NULL DEFAULT 0,
  injury_description TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_squad_player ON squad_players(squad_id, player_id);

ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS previous_form INTEGER NOT NULL DEFAULT 70;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS form_trend TEXT NOT NULL DEFAULT 'stable';
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS workload INTEGER NOT NULL DEFAULT 0;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS recent_performances JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS training_history JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS training_focus JSONB;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS league_id TEXT REFERENCES leagues(id) ON DELETE CASCADE;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS season_name TEXT NOT NULL DEFAULT 'Season 1';
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS current_ovr INTEGER;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS batting_rating INTEGER;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS bowling_rating INTEGER;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS fielding_rating INTEGER;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS morale INTEGER NOT NULL DEFAULT 75;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS original_attributes JSONB;
ALTER TABLE squad_players ADD COLUMN IF NOT EXISTS instance_attributes JSONB;
CREATE INDEX IF NOT EXISTS idx_squad_players_league_player ON squad_players(league_id, player_id);

CREATE TABLE IF NOT EXISTS fixtures (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  match_number INTEGER NOT NULL,
  round_number INTEGER NOT NULL DEFAULT 1,
  stage TEXT NOT NULL DEFAULT 'league',
  home_franchise_id TEXT REFERENCES franchises(id),
  away_franchise_id TEXT REFERENCES franchises(id),
  home_control_type TEXT NOT NULL DEFAULT 'AI',
  away_control_type TEXT NOT NULL DEFAULT 'AI',
  home_manager_user_id TEXT REFERENCES users(id),
  away_manager_user_id TEXT REFERENCES users(id),
  venue TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SCHEDULED',
  match_id TEXT,
  simulation_status TEXT NOT NULL DEFAULT 'PENDING',
  result_status TEXT NOT NULL DEFAULT 'NONE',
  winner_franchise_id TEXT REFERENCES franchises(id),
  result_text TEXT,
  scheduled_label TEXT NOT NULL,
  completed_at TIMESTAMP
);
CREATE TABLE IF NOT EXISTS training_sessions (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  fixture_id TEXT NOT NULL REFERENCES fixtures(id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  selections JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'CONFIRMED',
  completed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW() NOT NULL
);
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'CONFIRMED';
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP;
CREATE UNIQUE INDEX IF NOT EXISTS uq_training_session_fixture_franchise ON training_sessions(fixture_id, franchise_id);
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS round_number INTEGER NOT NULL DEFAULT 1;
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS home_control_type TEXT NOT NULL DEFAULT 'AI';
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS away_control_type TEXT NOT NULL DEFAULT 'AI';
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS home_manager_user_id TEXT;
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS away_manager_user_id TEXT;
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS match_id TEXT;
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS simulation_status TEXT NOT NULL DEFAULT 'PENDING';
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS result_status TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE fixtures ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP;

CREATE TABLE IF NOT EXISTS match_conditions (
  fixture_id TEXT PRIMARY KEY REFERENCES fixtures(id) ON DELETE CASCADE,
  pitch_type TEXT NOT NULL,
  weather TEXT NOT NULL,
  dew_factor DOUBLE PRECISION NOT NULL,
  day_night BOOLEAN NOT NULL DEFAULT TRUE,
  boundary_straight INTEGER NOT NULL,
  boundary_square INTEGER NOT NULL,
  pitch_wear DOUBLE PRECISION NOT NULL DEFAULT 0.15,
  venue TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS playing_xis (
  id TEXT PRIMARY KEY,
  fixture_id TEXT NOT NULL REFERENCES fixtures(id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  player_ids JSONB NOT NULL,
  batting_order JSONB NOT NULL,
  captain_id TEXT NOT NULL,
  vice_captain_id TEXT NOT NULL,
  wicketkeeper_id TEXT NOT NULL,
  substitute_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  confirmed BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_xi_fixture_franchise ON playing_xis(fixture_id, franchise_id);

CREATE TABLE IF NOT EXISTS match_tactics (
  id TEXT PRIMARY KEY,
  fixture_id TEXT NOT NULL REFERENCES fixtures(id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  tactics JSONB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_tactics_fixture_franchise ON match_tactics(fixture_id, franchise_id);

CREATE TABLE IF NOT EXISTS field_placements (
  id TEXT PRIMARY KEY,
  fixture_id TEXT NOT NULL REFERENCES fixtures(id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  preset TEXT NOT NULL,
  positions JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  fixture_id TEXT NOT NULL UNIQUE REFERENCES fixtures(id) ON DELETE CASCADE,
  seed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'in_progress',
  toss_winner_id TEXT NOT NULL REFERENCES franchises(id),
  toss_decision TEXT NOT NULL,
  current_innings INTEGER NOT NULL DEFAULT 1,
  winner_franchise_id TEXT REFERENCES franchises(id),
  margin_text TEXT,
  player_of_the_match_id TEXT REFERENCES players(id),
  state_snapshot JSONB NOT NULL,
  started_at TIMESTAMP NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS innings (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  batting_franchise_id TEXT NOT NULL REFERENCES franchises(id),
  bowling_franchise_id TEXT NOT NULL REFERENCES franchises(id),
  runs INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  legal_balls INTEGER NOT NULL DEFAULT 0,
  extras_total INTEGER NOT NULL DEFAULT 0,
  completed BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_match_innings_num ON innings(match_id, innings_number);

CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  sequence INTEGER NOT NULL,
  over INTEGER NOT NULL,
  ball_in_over INTEGER NOT NULL,
  legal_ball_number INTEGER NOT NULL,
  bowler_id TEXT NOT NULL,
  striker_id TEXT NOT NULL,
  non_striker_id TEXT NOT NULL,
  runs_batter INTEGER NOT NULL,
  runs_extras INTEGER NOT NULL,
  extra_type TEXT,
  is_legal BOOLEAN NOT NULL,
  is_four BOOLEAN NOT NULL,
  is_six BOOLEAN NOT NULL,
  is_wicket BOOLEAN NOT NULL,
  dismissal_type TEXT,
  dismissed_player_id TEXT,
  fielder_id TEXT,
  commentary TEXT NOT NULL,
  total_runs_after INTEGER NOT NULL,
  wickets_after INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_match_delivery_seq ON deliveries(match_id, sequence);
CREATE INDEX IF NOT EXISTS idx_deliveries_match ON deliveries(match_id);

CREATE TABLE IF NOT EXISTS batting_scorecards (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id),
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  batting_order INTEGER NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  balls INTEGER NOT NULL DEFAULT 0,
  fours INTEGER NOT NULL DEFAULT 0,
  sixes INTEGER NOT NULL DEFAULT 0,
  is_out BOOLEAN NOT NULL DEFAULT FALSE,
  dismissal_text TEXT NOT NULL DEFAULT 'not out'
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_bat_card ON batting_scorecards(match_id, innings_number, player_id);

CREATE TABLE IF NOT EXISTS bowling_scorecards (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id),
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  balls_bowled INTEGER NOT NULL DEFAULT 0,
  maidens INTEGER NOT NULL DEFAULT 0,
  runs_conceded INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  dots INTEGER NOT NULL DEFAULT 0,
  wides INTEGER NOT NULL DEFAULT 0,
  no_balls INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_bowl_card ON bowling_scorecards(match_id, innings_number, player_id);

CREATE TABLE IF NOT EXISTS partnerships (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  wicket_number INTEGER NOT NULL,
  batter1_id TEXT NOT NULL,
  batter2_id TEXT NOT NULL,
  runs INTEGER NOT NULL DEFAULT 0,
  balls INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS points_tables (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  played INTEGER NOT NULL DEFAULT 0,
  won INTEGER NOT NULL DEFAULT 0,
  lost INTEGER NOT NULL DEFAULT 0,
  tied INTEGER NOT NULL DEFAULT 0,
  no_result INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL DEFAULT 0,
  runs_for INTEGER NOT NULL DEFAULT 0,
  balls_faced INTEGER NOT NULL DEFAULT 0,
  runs_against INTEGER NOT NULL DEFAULT 0,
  balls_bowled INTEGER NOT NULL DEFAULT 0,
  nrr DOUBLE PRECISION NOT NULL DEFAULT 0,
  recent_form JSONB NOT NULL DEFAULT '[]'::jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_points_league_franchise ON points_tables(league_id, franchise_id);

CREATE TABLE IF NOT EXISTS player_season_stats (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  player_id TEXT NOT NULL REFERENCES players(id),
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  matches INTEGER NOT NULL DEFAULT 0,
  innings_batted INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  balls_faced INTEGER NOT NULL DEFAULT 0,
  not_outs INTEGER NOT NULL DEFAULT 0,
  highest_score INTEGER NOT NULL DEFAULT 0,
  fours INTEGER NOT NULL DEFAULT 0,
  sixes INTEGER NOT NULL DEFAULT 0,
  fifties INTEGER NOT NULL DEFAULT 0,
  hundreds INTEGER NOT NULL DEFAULT 0,
  balls_bowled INTEGER NOT NULL DEFAULT 0,
  maidens INTEGER NOT NULL DEFAULT 0,
  runs_conceded INTEGER NOT NULL DEFAULT 0,
  wickets INTEGER NOT NULL DEFAULT 0,
  best_bowling_wickets INTEGER NOT NULL DEFAULT 0,
  best_bowling_runs INTEGER NOT NULL DEFAULT 0,
  four_wickets INTEGER NOT NULL DEFAULT 0,
  five_wickets INTEGER NOT NULL DEFAULT 0,
  catches INTEGER NOT NULL DEFAULT 0,
  caught_and_bowled INTEGER NOT NULL DEFAULT 0,
  stumpings INTEGER NOT NULL DEFAULT 0,
  run_outs INTEGER NOT NULL DEFAULT 0,
  direct_hit_run_outs INTEGER NOT NULL DEFAULT 0,
  ducks INTEGER NOT NULL DEFAULT 0,
  dot_balls INTEGER NOT NULL DEFAULT 0,
  fours_conceded INTEGER NOT NULL DEFAULT 0,
  sixes_conceded INTEGER NOT NULL DEFAULT 0,
  potm_awards INTEGER NOT NULL DEFAULT 0,
  mvp_points DOUBLE PRECISION NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_season_player ON player_season_stats(league_id, player_id);

CREATE TABLE IF NOT EXISTS fielding_events (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  innings_number INTEGER NOT NULL,
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  fielder_player_id TEXT NOT NULL REFERENCES players(id),
  dismissed_player_id TEXT NOT NULL REFERENCES players(id),
  bowler_player_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  over_number INTEGER NOT NULL,
  ball_number INTEGER NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_fielding_delivery ON fielding_events(match_id, delivery_id);
CREATE INDEX IF NOT EXISTS idx_fielding_league ON fielding_events(league_id);
CREATE INDEX IF NOT EXISTS idx_fielding_fielder ON fielding_events(fielder_player_id);

CREATE TABLE IF NOT EXISTS awards (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  award_type TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(id),
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  metric_label TEXT NOT NULL,
  awarded_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS season_history (
  id TEXT PRIMARY KEY,
  league_id TEXT NOT NULL UNIQUE REFERENCES leagues(id) ON DELETE CASCADE,
  season_name TEXT NOT NULL,
  champion_franchise_id TEXT NOT NULL REFERENCES franchises(id),
  runner_up_franchise_id TEXT NOT NULL REFERENCES franchises(id),
  orange_cap_player_id TEXT REFERENCES players(id),
  purple_cap_player_id TEXT REFERENCES players(id),
  mvp_player_id TEXT REFERENCES players(id),
  summary JSONB NOT NULL,
  completed_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  league_id TEXT,
  match_id TEXT,
  user_id TEXT,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auction_imports (
  id TEXT PRIMARY KEY,
  auction_id TEXT NOT NULL UNIQUE,
  season_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  raw_payload JSONB NOT NULL,
  validation_report JSONB NOT NULL,
  target_league_id TEXT REFERENCES leagues(id),
  created_by_user_id TEXT REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS pending_auction_imports (
  id TEXT PRIMARY KEY,
  pending_token TEXT NOT NULL UNIQUE,
  auction_room_id TEXT NOT NULL UNIQUE,
  auction_type TEXT NOT NULL DEFAULT 'normal',
  auction_mode TEXT NOT NULL DEFAULT 'multiplayer',
  host_auction_user_id TEXT NOT NULL,
  raw_payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_league_id TEXT REFERENCES leagues(id) ON DELETE SET NULL,
  created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auction_game_integrations (
  id TEXT PRIMARY KEY,
  auction_room_id TEXT NOT NULL UNIQUE,
  auction_result_id TEXT NOT NULL,
  cricket_league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  auction_type TEXT NOT NULL DEFAULT 'normal',
  auction_mode TEXT NOT NULL DEFAULT 'multiplayer',
  league_name TEXT,
  host_auction_user_id TEXT NOT NULL,
  host_cricket_user_id TEXT REFERENCES users(id),
  import_status TEXT NOT NULL DEFAULT 'COMPLETED',
  data_version TEXT NOT NULL DEFAULT '1.0',
  missing_player_report JSONB NOT NULL DEFAULT '[]'::jsonb,
  error_message TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE auction_game_integrations ADD COLUMN IF NOT EXISTS auction_type TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE auction_game_integrations ADD COLUMN IF NOT EXISTS auction_mode TEXT NOT NULL DEFAULT 'multiplayer';
ALTER TABLE auction_game_integrations ADD COLUMN IF NOT EXISTS league_name TEXT;

CREATE TABLE IF NOT EXISTS auction_participant_mappings (
  id TEXT PRIMARY KEY,
  integration_id TEXT NOT NULL REFERENCES auction_game_integrations(id) ON DELETE CASCADE,
  auction_room_id TEXT NOT NULL,
  auction_user_id TEXT NOT NULL,
  display_name TEXT NOT NULL,
  cricket_user_id TEXT REFERENCES users(id),
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  is_host BOOLEAN NOT NULL DEFAULT FALSE,
  invite_token TEXT NOT NULL UNIQUE,
  invitation_status TEXT NOT NULL DEFAULT 'PENDING',
  expires_at TIMESTAMP NOT NULL,
  joined_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_auc_part_room_user ON auction_participant_mappings(auction_room_id, auction_user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_auc_part_room_franchise ON auction_participant_mappings(auction_room_id, franchise_id);

CREATE TABLE IF NOT EXISTS auction_squad_imports (
  id TEXT PRIMARY KEY,
  integration_id TEXT NOT NULL REFERENCES auction_game_integrations(id) ON DELETE CASCADE,
  auction_result_id TEXT NOT NULL,
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  player_id TEXT NOT NULL REFERENCES players(id),
  external_player_id TEXT NOT NULL,
  player_name TEXT NOT NULL,
  player_role TEXT NOT NULL,
  nationality TEXT NOT NULL,
  purchase_type TEXT NOT NULL,
  purchase_price_lakh INTEGER NOT NULL,
  original_source_data JSONB NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_auc_sq_imp_player ON auction_squad_imports(integration_id, franchise_id, player_id);

CREATE TABLE IF NOT EXISTS app_assets (
  path TEXT PRIMARY KEY,
  content_type TEXT NOT NULL,
  data BYTEA NOT NULL,
  byte_size INTEGER NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS player_training_logs (
  id TEXT PRIMARY KEY,
  training_session_id TEXT NOT NULL REFERENCES training_sessions(id) ON DELETE CASCADE,
  player_instance_id TEXT NOT NULL REFERENCES squad_players(id) ON DELETE CASCADE,
  league_id TEXT NOT NULL REFERENCES leagues(id) ON DELETE CASCADE,
  season_name TEXT NOT NULL DEFAULT 'Season 1',
  franchise_id TEXT NOT NULL REFERENCES franchises(id),
  player_id TEXT NOT NULL REFERENCES players(id),
  training_type TEXT NOT NULL,
  programme TEXT NOT NULL,
  attributes_affected JSONB NOT NULL,
  previous_values JSONB NOT NULL,
  new_values JSONB NOT NULL,
  training_outcome TEXT NOT NULL,
  success BOOLEAN NOT NULL,
  progression_amount INTEGER NOT NULL,
  training_date TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ptl_league_player ON player_training_logs(league_id, player_id);
CREATE INDEX IF NOT EXISTS idx_ptl_instance ON player_training_logs(player_instance_id);
`;

const MIGRATION_BACKFILL_SQL = `
UPDATE squad_players sp
SET
  league_id = s.league_id,
  season_name = COALESCE(l.season_name, 'Season 1')
FROM squads s
JOIN leagues l ON l.id = s.league_id
WHERE sp.squad_id = s.id
  AND (sp.league_id IS NULL OR sp.league_id <> s.league_id);

UPDATE squad_players sp
SET
  current_ovr = COALESCE(sp.current_ovr, p.overall_rating),
  batting_rating = COALESCE(sp.batting_rating, p.batting_rating),
  bowling_rating = COALESCE(sp.bowling_rating, p.bowling_rating),
  fielding_rating = COALESCE(sp.fielding_rating, p.fielding_rating)
FROM players p
WHERE sp.player_id = p.id
  AND (sp.current_ovr IS NULL OR sp.batting_rating IS NULL OR sp.bowling_rating IS NULL OR sp.fielding_rating IS NULL);

UPDATE squad_players sp
SET instance_attributes = jsonb_build_object(
  'battingTechnique', pa.batting_technique,
  'power', pa.power,
  'timing', pa.timing,
  'againstPace', pa.against_pace,
  'againstSpin', pa.against_spin,
  'runningBetweenWickets', pa.running_between_wickets,
  'boundaryAbility', pa.boundary_ability,
  'finishingAbility', pa.finishing_ability,
  'composure', pa.composure,
  'pace', pa.pace,
  'swing', pa.swing,
  'seam', pa.seam,
  'spin', pa.spin,
  'control', pa.control,
  'accuracy', pa.accuracy,
  'variations', pa.variations,
  'yorkerSkill', pa.yorker_skill,
  'slowerBallSkill', pa.slower_ball_skill,
  'deathOverSkill', pa.death_over_skill,
  'catching', pa.catching,
  'groundFielding', pa.ground_fielding,
  'throwing', pa.throwing,
  'reflexes', pa.reflexes,
  'fitness', COALESCE(sp.fitness, pa.fitness),
  'stamina', pa.stamina,
  'confidence', COALESCE(sp.confidence, pa.confidence),
  'form', COALESCE(sp.form, pa.form),
  'pressureHandling', pa.pressure_handling
)
FROM player_attributes pa
WHERE sp.player_id = pa.player_id
  AND sp.instance_attributes IS NULL;

UPDATE squad_players sp
SET original_attributes = COALESCE(sp.original_attributes, sp.instance_attributes)
WHERE sp.original_attributes IS NULL AND sp.instance_attributes IS NOT NULL;

ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS caught_and_bowled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS stumpings INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS run_outs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS direct_hit_run_outs INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS ducks INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS dot_balls INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS fours_conceded INTEGER NOT NULL DEFAULT 0;
ALTER TABLE player_season_stats ADD COLUMN IF NOT EXISTS sixes_conceded INTEGER NOT NULL DEFAULT 0;

INSERT INTO fielding_events (
  id,
  league_id,
  match_id,
  innings_number,
  delivery_id,
  fielder_player_id,
  dismissed_player_id,
  bowler_player_id,
  event_type,
  over_number,
  ball_number
)
SELECT
  'fe_' || d.id,
  m.league_id,
  d.match_id,
  d.innings_number,
  d.id,
  d.fielder_id,
  d.dismissed_player_id,
  d.bowler_id,
  CASE
    WHEN d.dismissal_type = 'Caught & Bowled' THEN 'CAUGHT_AND_BOWLED'
    WHEN d.dismissal_type = 'Caught' AND d.fielder_id = d.bowler_id THEN 'CAUGHT_AND_BOWLED'
    WHEN d.dismissal_type = 'Caught' THEN 'CATCH'
    WHEN d.dismissal_type = 'Stumped' THEN 'STUMPING'
    ELSE 'RUN_OUT'
  END,
  d.over,
  d.ball_in_over
FROM deliveries d
JOIN matches m ON m.id = d.match_id
WHERE d.is_wicket = TRUE
  AND d.fielder_id IS NOT NULL
  AND d.dismissed_player_id IS NOT NULL
  AND d.fielder_id <> d.dismissed_player_id
  AND d.dismissal_type IN ('Caught', 'Caught & Bowled', 'Stumped', 'Run out')
  AND EXISTS (SELECT 1 FROM players p WHERE p.id = d.fielder_id)
  AND EXISTS (SELECT 1 FROM players p WHERE p.id = d.dismissed_player_id)
ON CONFLICT (match_id, delivery_id) DO NOTHING;

UPDATE player_season_stats pss
SET
  catches = COALESCE(agg.catches_cnt, 0),
  caught_and_bowled = COALESCE(agg.cnb_cnt, 0),
  stumpings = COALESCE(agg.stump_cnt, 0),
  run_outs = COALESCE(agg.ro_cnt, 0)
FROM (
  SELECT
    fe.league_id,
    fe.fielder_player_id,
    COUNT(*) FILTER (WHERE fe.event_type IN ('CATCH', 'CAUGHT_AND_BOWLED'))::INTEGER AS catches_cnt,
    COUNT(*) FILTER (WHERE fe.event_type = 'CAUGHT_AND_BOWLED')::INTEGER AS cnb_cnt,
    COUNT(*) FILTER (WHERE fe.event_type = 'STUMPING')::INTEGER AS stump_cnt,
    COUNT(*) FILTER (WHERE fe.event_type IN ('RUN_OUT', 'DIRECT_HIT_RUN_OUT'))::INTEGER AS ro_cnt
  FROM fielding_events fe
  GROUP BY fe.league_id, fe.fielder_player_id
) agg
WHERE pss.league_id = agg.league_id
  AND pss.player_id = agg.fielder_player_id
  AND (
    pss.catches <> agg.catches_cnt OR
    pss.caught_and_bowled <> agg.cnb_cnt OR
    pss.stumpings <> agg.stump_cnt OR
    pss.run_outs <> agg.ro_cnt
  );
`;

export async function initializeDatabase(): Promise<void> {
  await execRawSql(SCHEMA_SQL);
  await execRawSql(MIGRATION_BACKFILL_SQL);
}
