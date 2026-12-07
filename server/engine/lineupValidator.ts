import type { CompetitionRules, PlayerSummary } from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';

export interface LineupValidationInput {
  playerIds: string[];
  battingOrder: string[];
  captainId: string;
  viceCaptainId: string;
  wicketkeeperId: string;
  substituteIds?: string[];
  currentMatchNumber?: number;
}

export interface LineupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateSquadComposition(
  squadPlayers: PlayerSummary[],
  rules: CompetitionRules = DEFAULT_COMPETITION_RULES
): LineupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (squadPlayers.length > rules.maxSquadSize) {
    errors.push(`Squad has ${squadPlayers.length} players; maximum allowed is ${rules.maxSquadSize}.`);
  }
  const overseasCount = squadPlayers.filter((p) => p.isOverseas).length;
  if (overseasCount > rules.maxOverseasInSquad) {
    errors.push(`Squad has ${overseasCount} overseas players; maximum allowed is ${rules.maxOverseasInSquad}.`);
  }
  if (squadPlayers.length < rules.playingXISize) {
    errors.push(`Squad only has ${squadPlayers.length} players; need at least ${rules.playingXISize}.`);
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function validatePlayingXI(
  input: LineupValidationInput,
  squadMap: Map<string, PlayerSummary>,
  rules: CompetitionRules = DEFAULT_COMPETITION_RULES
): LineupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  const uniqueIds = Array.from(new Set(input.playerIds));
  if (uniqueIds.length !== input.playerIds.length) {
    errors.push('Playing XI contains duplicate players.');
  }

  if (uniqueIds.length !== rules.playingXISize) {
    errors.push(`Playing XI must have exactly ${rules.playingXISize} players (currently ${uniqueIds.length}).`);
  }

  const xiPlayers: PlayerSummary[] = [];
  for (const id of uniqueIds) {
    const p = squadMap.get(id);
    if (!p) {
      errors.push(`Player ${id} does not belong to this franchise squad.`);
    } else {
      xiPlayers.push(p);
    }
  }

  const matchNum = input.currentMatchNumber ?? 1;
  const injured = xiPlayers.filter((p) => (p.injuredUntilMatch ?? 0) >= matchNum);
  if (injured.length > 0) {
    errors.push(`Injured/unavailable players in XI: ${injured.map((p) => p.name).join(', ')}.`);
  }

  const overseasCount = xiPlayers.filter((p) => p.isOverseas).length;
  if (overseasCount > rules.maxOverseasInXI) {
    errors.push(`Playing XI has ${overseasCount} overseas players; maximum allowed is ${rules.maxOverseasInXI}.`);
  }

  const wkCapable = xiPlayers.filter((p) => p.role === 'Wicketkeeper Batter');
  if (wkCapable.length < rules.minWicketkeepers) {
    errors.push(`Playing XI requires at least ${rules.minWicketkeepers} specialist Wicketkeeper Batter.`);
  }

  const bowlingOptions = xiPlayers.filter((p) => p.bowlingStyle !== 'None');
  if (bowlingOptions.length < rules.minBowlingOptions) {
    errors.push(
      `Playing XI requires at least ${rules.minBowlingOptions} bowling options (currently ${bowlingOptions.length}).`
    );
  }

  const xiSet = new Set(uniqueIds);
  if (!xiSet.has(input.captainId)) {
    errors.push('Captain must be in the Playing XI.');
  }
  if (!xiSet.has(input.viceCaptainId)) {
    errors.push('Vice-Captain must be in the Playing XI.');
  }
  if (input.captainId && input.captainId === input.viceCaptainId) {
    errors.push('Captain and Vice-Captain must be different players.');
  }
  if (!xiSet.has(input.wicketkeeperId)) {
    errors.push('Designated Wicketkeeper must be in the Playing XI.');
  } else {
    const wk = squadMap.get(input.wicketkeeperId);
    if (wk && wk.role !== 'Wicketkeeper Batter') {
      warnings.push(`${wk.name} is not a specialist wicketkeeper; keeping efficiency may be reduced.`);
    }
  }

  const uniqueOrder = Array.from(new Set(input.battingOrder));
  if (uniqueOrder.length !== uniqueIds.length || uniqueOrder.some((id) => !xiSet.has(id))) {
    errors.push('Batting order must list all 11 Playing XI players exactly once.');
  }

  const lowFitness = xiPlayers.filter((p) => p.fitness < 65);
  if (lowFitness.length > 0) {
    warnings.push(`Low fitness alert: ${lowFitness.map((p) => `${p.name} (${p.fitness}%)`).join(', ')}.`);
  }

  return { valid: errors.length === 0, errors, warnings };
}
