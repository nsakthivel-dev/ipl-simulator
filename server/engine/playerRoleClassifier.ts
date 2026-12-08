import { getPlayerIntelligence, type PlayerIntelligenceRecord } from '../../shared/playerIntelligence.js';
import type { PlayerSummary } from '../../shared/types.js';
import { isPaceBowler, isSpinBowler } from './tactics.js';

export type BattingRoleTag =
  | 'opening_batter'
  | 'aggressive_opener'
  | 'technical_opener'
  | 'top_order_batter'
  | 'no3_batter'
  | 'middle_order_batter'
  | 'batting_all_rounder'
  | 'finisher'
  | 'power_hitter'
  | 'wicketkeeper_batter'
  | 'bowling_all_rounder'
  | 'specialist_bowler';

export type BowlingRoleTag =
  | 'fast_bowler'
  | 'fast_medium_bowler'
  | 'swing_bowler'
  | 'death_over_specialist'
  | 'powerplay_specialist'
  | 'leg_spinner'
  | 'off_spinner'
  | 'wrist_spinner'
  | 'left_arm_spinner'
  | 'bowling_all_rounder'
  | 'part_time_bowler'
  | 'non_bowler';

export type PrimaryTacticalTier =
  | 'opener'
  | 'top_order'
  | 'middle_order'
  | 'finisher'
  | 'batting_all_rounder'
  | 'bowling_all_rounder'
  | 'specialist_bowler';

export interface PlayerRoleProfile {
  playerId: string;
  playerName: string;
  primaryTier: PrimaryTacticalTier;
  battingRoles: BattingRoleTag[];
  bowlingRoles: BowlingRoleTag[];
  isWicketkeeper: boolean;
  isCapableBowler: boolean;
  isPaceBowler: boolean;
  isSpinBowler: boolean;
  /** Natural batting slot affinities (higher = more suitable, independent of overall OVR). */
  slotAffinities: {
    opener: number;
    no3: number;
    no4: number;
    no5: number;
    no6: number;
    no7: number;
    no8: number;
    tail: number;
  };
  intel: PlayerIntelligenceRecord | null;
}

const OPENER_PRIMARY_TRAITS = new Set([
  'Explosive Opener',
  'Explosive Opening Keeper',
  'Powerplay Batter',
  'Powerplay Keeper-Batter',
]);

const TOP_ORDER_PRIMARY_TRAITS = new Set([
  'Aggressive Top-Order Batter',
  'Innings Builder',
  'Pace-Dominant Batter',
]);

const MIDDLE_ORDER_PRIMARY_TRAITS = new Set([
  'Middle-Order Stabilizer',
  'Middle-Order Keeper-Batter',
  'Middle-Order Utility All-Rounder',
  'Strike Rotator',
  'Spin-Dominant Batter',
  '360-Degree Shot-Maker',
  'Chase Specialist',
  'Counterattacking Batter',
  'Left-Hand Matchup Batter',
]);

const FINISHER_PRIMARY_TRAITS = new Set([
  'Death-Over Finisher',
  'Death-Over Finishing Keeper',
  'Finishing All-Rounder',
  'Power Hitter',
  'Power-Hitting Seam All-Rounder',
]);

const BOWLING_ALL_ROUNDER_TRAITS = new Set([
  'Bowling-First Seam All-Rounder',
  'Spin-Bowling All-Rounder',
  'Economical Spin All-Rounder',
]);

const BATTING_ALL_ROUNDER_TRAITS = new Set([
  'Batting-First All-Rounder',
  'All-Round Match Winner',
]);

const SPECIALIST_BOWLER_ROLES = new Set([
  'Fast Bowler',
  'Medium Pacer',
  'Death Bowler',
  'Spin Bowler',
]);

const ALL_ROUNDER_ROLES = new Set([
  'All-rounder',
  'Batting All-rounder',
  'Bowling All-rounder',
]);

/**
 * Classifies a player into multi-capability batting and bowling roles using
 * authoritative player role data, player intelligence traits, and skill
 * attributes. Never infers batting position from overallRating.
 */
export function classifyPlayerRole(p: PlayerSummary): PlayerRoleProfile {
  const intel = getPlayerIntelligence(p.id);
  const p1 = intel?.primaryTrait ?? '';
  const p2 = intel?.secondaryTrait ?? '';
  const attrs = p.attributes;

  const isWicketkeeper = p.role === 'Wicketkeeper Batter' || intel?.role === 'Wicketkeeper';
  const pace = isPaceBowler(p.bowlingStyle);
  const spin = isSpinBowler(p.bowlingStyle);

  // Determine whether the player is a genuine bowling option vs nominal/part-time
  const hasBowlingRole =
    SPECIALIST_BOWLER_ROLES.has(p.role) ||
    ALL_ROUNDER_ROLES.has(p.role) ||
    intel?.role === 'Bowler' ||
    intel?.role === 'All-Rounder';
  const isCapableBowler =
    p.bowlingStyle !== 'None' &&
    (hasBowlingRole || p.bowlingRating >= 58);

  // Build bowling role tags
  const bowlingRoles: BowlingRoleTag[] = [];
  if (p.bowlingStyle === 'None') {
    bowlingRoles.push('non_bowler');
  } else if (!isCapableBowler) {
    bowlingRoles.push('part_time_bowler');
  } else {
    if (p.bowlingStyle === 'Right-arm Fast' || p.bowlingStyle === 'Left-arm Fast') {
      bowlingRoles.push('fast_bowler');
    } else if (p.bowlingStyle === 'Right-arm Medium' || p.bowlingStyle === 'Left-arm Medium') {
      bowlingRoles.push('fast_medium_bowler');
    } else if (p.bowlingStyle === 'Right-arm Legbreak') {
      bowlingRoles.push('leg_spinner', 'wrist_spinner');
    } else if (p.bowlingStyle === 'Right-arm Offbreak') {
      bowlingRoles.push('off_spinner');
    } else if (p.bowlingStyle === 'Left-arm Orthodox') {
      bowlingRoles.push('left_arm_spinner');
    } else if (p.bowlingStyle === 'Left-arm Wrist-spin') {
      bowlingRoles.push('left_arm_spinner', 'wrist_spinner');
    }

    if (
      attrs.swing >= 70 ||
      p1 === 'Powerplay Swing Bowler' ||
      p2 === 'Swing Bowling'
    ) {
      bowlingRoles.push('swing_bowler');
    }
    if (
      (pace && (attrs.swing >= 68 || attrs.seam >= 70)) ||
      p1 === 'Powerplay Swing Bowler' ||
      p1 === 'New-Ball Strike Bowler' ||
      p2 === 'Powerplay Containment'
    ) {
      bowlingRoles.push('powerplay_specialist');
    }
    if (
      p.role === 'Death Bowler' ||
      attrs.deathOverSkill >= 72 ||
      attrs.yorkerSkill >= 72 ||
      p1 === 'Death-Over Yorker Specialist' ||
      p1 === 'Slower-Ball Deceiver' ||
      p2 === 'Accurate Yorker Execution'
    ) {
      bowlingRoles.push('death_over_specialist');
    }
    if (
      p.role === 'Bowling All-rounder' ||
      (ALL_ROUNDER_ROLES.has(p.role) && p.bowlingRating >= p.battingRating - 5) ||
      BOWLING_ALL_ROUNDER_TRAITS.has(p1)
    ) {
      bowlingRoles.push('bowling_all_rounder');
    }
  }

  // Build batting role tags and primary tactical tier
  const battingRoles: BattingRoleTag[] = [];
  if (isWicketkeeper) {
    battingRoles.push('wicketkeeper_batter');
  }

  const isSpecialistBowler =
    (SPECIALIST_BOWLER_ROLES.has(p.role) || intel?.role === 'Bowler') &&
    !ALL_ROUNDER_ROLES.has(p.role) &&
    (intel?.role === 'Bowler' || p.battingRating < 64);

  const isAllRounder =
    ALL_ROUNDER_ROLES.has(p.role) || intel?.role === 'All-Rounder';

  const isBowlingAllRounder =
    !isSpecialistBowler &&
    (p.role === 'Bowling All-rounder' ||
      BOWLING_ALL_ROUNDER_TRAITS.has(p1) ||
      (isAllRounder && p.bowlingRating >= p.battingRating + 4 && p.battingRating < 74));

  const isBattingAllRounder =
    !isSpecialistBowler &&
    !isBowlingAllRounder &&
    (p.role === 'Batting All-rounder' ||
      BATTING_ALL_ROUNDER_TRAITS.has(p1) ||
      (isAllRounder && p.battingRating >= p.bowlingRating - 3));

  // Determine opener / top-order / middle-order / finisher indicators
  const explicitOpener =
    p.role === 'Opening Batter' ||
    OPENER_PRIMARY_TRAITS.has(p1) ||
    p2 === 'Powerplay Pinch Hitting';

  const explicitTopOrder =
    p.role === 'Top-order Batter' ||
    TOP_ORDER_PRIMARY_TRAITS.has(p1);

  const explicitFinisher =
    p.role === 'Finisher' ||
    FINISHER_PRIMARY_TRAITS.has(p1) ||
    (!explicitOpener &&
      !explicitTopOrder &&
      !MIDDLE_ORDER_PRIMARY_TRAITS.has(p1) &&
      (p2 === 'Late-Innings Acceleration' || p2 === 'Lower-Order Pinch Hitting'));

  const explicitMiddleOrder =
    p.role === 'Middle-order Batter' ||
    MIDDLE_ORDER_PRIMARY_TRAITS.has(p1);

  if (isSpecialistBowler) {
    battingRoles.push('specialist_bowler');
  } else if (isBowlingAllRounder) {
    battingRoles.push('bowling_all_rounder');
    if (attrs.power >= 74 || attrs.finishingAbility >= 72 || p2 === 'Lower-Order Pinch Hitting') {
      battingRoles.push('power_hitter');
    }
  } else {
    if (explicitOpener) {
      battingRoles.push('opening_batter');
      if (
        p1 === 'Explosive Opener' ||
        p1 === 'Explosive Opening Keeper' ||
        attrs.power >= 78 ||
        attrs.boundaryAbility >= 78
      ) {
        battingRoles.push('aggressive_opener');
      } else {
        battingRoles.push('technical_opener');
      }
    }
    if (explicitTopOrder) {
      battingRoles.push('top_order_batter', 'no3_batter');
      // Technical top-order batters (e.g. Innings Builders with strong technique) can also open
      if (!explicitOpener && p1 === 'Innings Builder' && attrs.battingTechnique >= 75) {
        battingRoles.push('technical_opener');
      }
    }
    if (explicitMiddleOrder || p.role === 'Batter' || isWicketkeeper) {
      if (!explicitOpener && !explicitTopOrder && !explicitFinisher) {
        battingRoles.push('middle_order_batter');
      } else if (explicitMiddleOrder) {
        battingRoles.push('middle_order_batter');
      }
    }
    if (isBattingAllRounder) {
      battingRoles.push('batting_all_rounder');
    }
    if (explicitFinisher) {
      battingRoles.push('finisher');
      if (attrs.power >= 76 || p1 === 'Power Hitter' || p1 === 'Power-Hitting Seam All-Rounder') {
        battingRoles.push('power_hitter');
      }
    }
  }

  // Determine primary tactical tier (never from overallRating)
  let primaryTier: PrimaryTacticalTier;
  if (isSpecialistBowler) {
    primaryTier = 'specialist_bowler';
  } else if (isBowlingAllRounder) {
    primaryTier = 'bowling_all_rounder';
  } else if (explicitOpener) {
    primaryTier = 'opener';
  } else if (explicitFinisher && (p.role === 'Finisher' || p1 === 'Death-Over Finisher' || p1 === 'Death-Over Finishing Keeper' || p1 === 'Finishing All-Rounder')) {
    primaryTier = 'finisher';
  } else if (explicitTopOrder) {
    primaryTier = 'top_order';
  } else if (isBattingAllRounder) {
    primaryTier = explicitFinisher ? 'finisher' : 'batting_all_rounder';
  } else if (explicitFinisher) {
    primaryTier = 'finisher';
  } else {
    primaryTier = 'middle_order';
  }

  // Compute slot affinities (0..100+ scale based on role, traits, and batting skills — NOT overallRating)
  const batSkill = p.battingRating;
  const techScore = (attrs.battingTechnique * 0.45 + attrs.timing * 0.35 + attrs.composure * 0.2);
  const powerplayBatScore = (attrs.boundaryAbility * 0.35 + attrs.againstPace * 0.3 + attrs.timing * 0.2 + attrs.battingTechnique * 0.15);
  const middleBatScore = (attrs.againstSpin * 0.35 + attrs.runningBetweenWickets * 0.25 + attrs.composure * 0.2 + attrs.timing * 0.2);
  const finishScore = (attrs.finishingAbility * 0.45 + attrs.power * 0.35 + attrs.boundaryAbility * 0.2);

  const slotAffinities = {
    opener: 20,
    no3: 20,
    no4: 20,
    no5: 20,
    no6: 20,
    no7: 20,
    no8: 15,
    tail: 5,
  };

  if (primaryTier === 'specialist_bowler') {
    slotAffinities.opener = 0;
    slotAffinities.no3 = 0;
    slotAffinities.no4 = 2;
    slotAffinities.no5 = 5;
    slotAffinities.no6 = 10;
    slotAffinities.no7 = 18;
    slotAffinities.no8 = 45 + batSkill * 0.4;
    slotAffinities.tail = 85 + (100 - batSkill) * 0.15;
  } else if (primaryTier === 'bowling_all_rounder') {
    slotAffinities.opener = 5;
    slotAffinities.no3 = 10;
    slotAffinities.no4 = 18;
    slotAffinities.no5 = 30;
    slotAffinities.no6 = 48 + finishScore * 0.2;
    slotAffinities.no7 = 78 + batSkill * 0.2;
    slotAffinities.no8 = 88 + batSkill * 0.15;
    slotAffinities.tail = 35;
  } else {
    // Genuine batters, keepers, and batting all-rounders
    slotAffinities.opener =
      (explicitOpener ? 75 : 22) +
      (p1 === 'Innings Builder' ? 28 : 0) +
      (p1 === 'Aggressive Top-Order Batter' ? 24 : 0) +
      (explicitFinisher ? -22 : 0) +
      (isBattingAllRounder ? -18 : 0) +
      (p1 === 'Safe Hands Specialist' ? -25 : 0) +
      powerplayBatScore * 0.28 +
      batSkill * 0.18;

    slotAffinities.no3 =
      (explicitTopOrder ? 74 : 38) +
      (explicitOpener ? 18 : 0) +
      (p1 === 'Innings Builder' ? 22 : 0) +
      (p1 === 'Aggressive Top-Order Batter' ? 20 : 0) +
      (explicitFinisher ? -18 : 0) +
      (isBattingAllRounder ? -10 : 0) +
      techScore * 0.28 +
      batSkill * 0.2;

    slotAffinities.no4 =
      (explicitMiddleOrder ? 70 : 45) +
      (p1 === 'Middle-Order Stabilizer' || p1 === 'Middle-Order Keeper-Batter' ? 22 : 0) +
      (p1 === 'Spin-Dominant Batter' || p1 === '360-Degree Shot-Maker' || p1 === 'Chase Specialist' ? 18 : 0) +
      (p1 === 'Strike Rotator' ? 14 : 0) +
      (explicitOpener ? -12 : 0) +
      middleBatScore * 0.26 +
      batSkill * 0.2;

    slotAffinities.no5 =
      (explicitMiddleOrder ? 66 : 45) +
      (isBattingAllRounder ? 24 : 0) +
      (p1 === 'Spin-Dominant Batter' || p1 === 'Power Hitter' || p1 === 'Counterattacking Batter' ? 16 : 0) +
      (explicitFinisher ? 12 : 0) +
      (explicitOpener ? -20 : 0) +
      (middleBatScore * 0.15 + finishScore * 0.15) +
      batSkill * 0.18;

    slotAffinities.no6 =
      (explicitFinisher ? 78 : 38) +
      (isBattingAllRounder ? 22 : 0) +
      (p1 === 'Power Hitter' || p1 === 'Power-Hitting Seam All-Rounder' ? 20 : 0) +
      (p1 === 'Death-Over Finisher' || p1 === 'Death-Over Finishing Keeper' || p1 === 'Finishing All-Rounder' ? 25 : 0) +
      (p1 === 'Safe Hands Specialist' ? 15 : 0) +
      (explicitOpener || explicitTopOrder ? -24 : 0) +
      finishScore * 0.3 +
      batSkill * 0.12;

    slotAffinities.no7 =
      (explicitFinisher ? 68 : 30) +
      (isBattingAllRounder ? 18 : 0) +
      (p1 === 'Safe Hands Specialist' ? 26 : 0) +
      (explicitOpener || explicitTopOrder ? -30 : 0) +
      finishScore * 0.26 +
      batSkill * 0.1;

    slotAffinities.no8 = 18;
    slotAffinities.tail = 5;
  }

  return {
    playerId: p.id,
    playerName: p.name,
    primaryTier,
    battingRoles,
    bowlingRoles,
    isWicketkeeper,
    isCapableBowler,
    isPaceBowler: isCapableBowler && pace,
    isSpinBowler: isCapableBowler && spin,
    slotAffinities,
    intel,
  };
}
