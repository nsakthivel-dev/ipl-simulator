import { FRANCHISE_BY_ID, type PitchType } from '../../shared/franchises.js';

export type PitchConfigurationSource =
  | 'home_user'
  | 'home_ai'
  | 'tournament_neutral';

export interface PitchPermissionResult {
  canEditPitch: boolean;
  isHomeMatch: boolean;
  isAwayMatch: boolean;
  isNeutralVenue: boolean;
  hostFranchiseId: string | null;
  hostStadium: string;
  defaultPitch: PitchType;
  pitchConfigurationSource: PitchConfigurationSource;
  reason: string;
}

export interface PitchPermissionInput {
  homeFranchiseId: string | null;
  awayFranchiseId: string | null;
  stage?: string | null;
  venue?: string | null;
  userFranchiseId: string | null;
  isHomeAI?: boolean;
  matchStatus?: string | null;
  tossCompleted?: boolean;
}

/**
 * Authoritative central pitch-permission validator.
 * - Only the home franchise manager can edit pitch conditions, and only before
 *   the toss/match begins.
 * - Away teams can never edit or override the host franchise's pitch.
 * - Neutral / playoff venues use tournament-defined pitch rules.
 */
export function evaluatePitchPermission(input: PitchPermissionInput): PitchPermissionResult {
  const homeId = input.homeFranchiseId;
  const hostFranchise = homeId ? FRANCHISE_BY_ID[homeId] : undefined;
  const hostStadium = hostFranchise?.homeStadium || input.venue || 'Neutral Cricket Ground';
  const defaultPitch: PitchType = hostFranchise?.defaultPitch || 'balanced';

  const isNeutralVenue =
    !homeId ||
    (input.stage !== undefined &&
      input.stage !== null &&
      input.stage !== 'league' &&
      (input.stage === 'final' || input.stage === 'eliminator' || input.stage === 'qualifier2'));

  const isHomeMatch = Boolean(homeId && input.userFranchiseId && homeId === input.userFranchiseId);
  const isAwayMatch = Boolean(
    input.awayFranchiseId && input.userFranchiseId && input.awayFranchiseId === input.userFranchiseId
  );

  const matchLocked =
    Boolean(input.tossCompleted) ||
    input.matchStatus === 'in_progress' ||
    input.matchStatus === 'completed';

  if (isNeutralVenue) {
    return {
      canEditPitch: false,
      isHomeMatch,
      isAwayMatch,
      isNeutralVenue: true,
      hostFranchiseId: homeId,
      hostStadium: input.venue || hostStadium,
      defaultPitch,
      pitchConfigurationSource: 'tournament_neutral',
      reason: 'Neutral playoff venue — pitch conditions are governed by tournament rules.',
    };
  }

  if (isAwayMatch && !isHomeMatch) {
    return {
      canEditPitch: false,
      isHomeMatch: false,
      isAwayMatch: true,
      isNeutralVenue: false,
      hostFranchiseId: homeId,
      hostStadium,
      defaultPitch,
      pitchConfigurationSource: input.isHomeAI ? 'home_ai' : 'home_user',
      reason: 'Away venue. Pitch selection is controlled by the home franchise.',
    };
  }

  if (!isHomeMatch) {
    return {
      canEditPitch: false,
      isHomeMatch: false,
      isAwayMatch: false,
      isNeutralVenue: false,
      hostFranchiseId: homeId,
      hostStadium,
      defaultPitch,
      pitchConfigurationSource: input.isHomeAI ? 'home_ai' : 'home_user',
      reason: 'Unauthorized: only the home franchise can configure pitch conditions.',
    };
  }

  if (matchLocked) {
    return {
      canEditPitch: false,
      isHomeMatch: true,
      isAwayMatch: false,
      isNeutralVenue: false,
      hostFranchiseId: homeId,
      hostStadium,
      defaultPitch,
      pitchConfigurationSource: 'home_user',
      reason: 'Pitch conditions are locked once the toss or match has started.',
    };
  }

  return {
    canEditPitch: true,
    isHomeMatch: true,
    isAwayMatch: false,
    isNeutralVenue: false,
    hostFranchiseId: homeId,
    hostStadium,
    defaultPitch,
    pitchConfigurationSource: 'home_user',
    reason: 'Home match — you control the pitch conditions for your ground.',
  };
}
