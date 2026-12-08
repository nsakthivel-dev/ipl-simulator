import type { AIPersonality } from '../../shared/franchises.js';
import type {
  CompetitionRules,
  MatchConditions,
  MatchTacticsPlan,
  PlayerSummary,
} from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';
import { FIELD_PRESETS, validateFieldPlacement } from './fielding.js';
import { buildDefaultTactics, isPaceBowler, isSpinBowler } from './tactics.js';
import { validatePlayingXI } from './lineupValidator.js';

function scorePlayerForAI(
  p: PlayerSummary,
  personality: AIPersonality,
  conditions: MatchConditions
): number {
  let score = p.overallRating + (p.form - 70) * 0.25 + (p.fitness - 80) * 0.2;

  if (personality === 'aggressive') {
    score += (p.attributes.power - 70) * 0.2 + (p.attributes.boundaryAbility - 70) * 0.2;
  } else if (personality === 'defensive') {
    score += (p.attributes.battingTechnique - 70) * 0.2 + (p.attributes.control - 70) * 0.2;
  } else if (personality === 'spin-focused' && isSpinBowler(p.bowlingStyle)) {
    score += 8;
  } else if (personality === 'pace-focused' && isPaceBowler(p.bowlingStyle)) {
    score += 8;
  } else if (personality === 'youth-focused' && p.age <= 24) {
    score += 7;
  }

  if (conditions.pitchType === 'spin-friendly' && isSpinBowler(p.bowlingStyle)) score += 6;
  if ((conditions.pitchType === 'pace-friendly' || conditions.pitchType === 'green') && isPaceBowler(p.bowlingStyle)) score += 6;

  return score;
}

export function selectAIPlayingXI(
  squad: PlayerSummary[],
  personality: AIPersonality,
  conditions: MatchConditions,
  currentMatchNumber: number,
  rules: CompetitionRules = DEFAULT_COMPETITION_RULES
): {
  playerIds: string[];
  battingOrder: string[];
  captainId: string;
  viceCaptainId: string;
  wicketkeeperId: string;
  tactics: MatchTacticsPlan;
} {
  const available = squad
    .filter((p) => (p.injuredUntilMatch ?? 0) < currentMatchNumber)
    .sort((a, b) => scorePlayerForAI(b, personality, conditions) - scorePlayerForAI(a, personality, conditions));

  const selected: PlayerSummary[] = [];
  let overseasUsed = 0;

  const tryAdd = (p: PlayerSummary | undefined) => {
    if (!p) return false;
    if (selected.some((s) => s.id === p.id)) return false;
    if (p.isOverseas && overseasUsed >= rules.maxOverseasInXI) return false;
    selected.push(p);
    if (p.isOverseas) overseasUsed += 1;
    return true;
  };

  // 1. Ensure at least 1 Wicketkeeper
  tryAdd(available.find((p) => p.role === 'Wicketkeeper Batter'));

  // 2. Ensure at least 5 bowling options
  const bowlers = available.filter((p) => p.bowlingStyle !== 'None');
  for (const b of bowlers) {
    if (selected.filter((s) => s.bowlingStyle !== 'None').length >= rules.minBowlingOptions) break;
    tryAdd(b);
  }

  // 3. Fill remaining slots up to 11 with highest-scored players
  for (const p of available) {
    if (selected.length >= rules.playingXISize) break;
    tryAdd(p);
  }

  // Sort into logical T20 batting order
  const roleOrder = (p: PlayerSummary): number => {
    if (p.role === 'Opening Batter') return 1;
    if (p.role === 'Top-order Batter') return 2;
    if (p.role === 'Wicketkeeper Batter') return 3;
    if (p.role === 'Middle-order Batter') return 4;
    if (p.role === 'Batting All-rounder') return 5;
    if (p.role === 'Finisher') return 6;
    if (p.role === 'All-rounder') return 7;
    if (p.role === 'Bowling All-rounder') return 8;
    return 9;
  };

  const ordered = [...selected].sort((a, b) => {
    const rDiff = roleOrder(a) - roleOrder(b);
    if (rDiff !== 0) return rDiff;
    return b.battingRating - a.battingRating;
  });

  const playerIds = ordered.map((p) => p.id);
  const wicketkeeperId =
    ordered.find((p) => p.role === 'Wicketkeeper Batter')?.id || ordered[3]?.id || ordered[0].id;
  const captainCandidates = [...ordered].sort((a, b) => b.overallRating - a.overallRating);
  const captainId = captainCandidates[0].id;
  const viceCaptainId = captainCandidates[1]?.id || ordered[1].id;

  const tactics = buildDefaultTactics(ordered, playerIds);
  if (personality === 'aggressive') {
    tactics.battingApproach = { powerplay: 'Very Aggressive', middle: 'Aggressive', death: 'Very Aggressive' };
    tactics.bowlingPlan = { powerplay: 'Attacking', middle: 'Wicket-taking', death: 'Boundary protection' };
    tactics.fieldPreset = 'Attacking';
    tactics.powerplayField = validateFieldPlacement(FIELD_PRESETS.Attacking, 0, { autoCorrect: true }).positions;
    tactics.middleOversField = validateFieldPlacement(FIELD_PRESETS.Balanced, 6, { autoCorrect: true }).positions;
    tactics.deathOversField = validateFieldPlacement(FIELD_PRESETS['Death Boundary'], 15, { autoCorrect: true }).positions;
    tactics.fieldPositions = tactics.powerplayField.map((fp) => ({ ...fp }));
    tactics.fieldPresetsByPhase = { powerplay: 'Attacking', middle: 'Balanced', death: 'Death Boundary' };
  } else if (personality === 'defensive') {
    tactics.battingApproach = { powerplay: 'Balanced', middle: 'Balanced', death: 'Aggressive' };
    tactics.bowlingPlan = { powerplay: 'Containment', middle: 'Defensive', death: 'Boundary protection' };
    tactics.fieldPreset = 'Powerplay';
    tactics.powerplayField = validateFieldPlacement(FIELD_PRESETS.Powerplay, 0, { autoCorrect: true }).positions;
    tactics.middleOversField = validateFieldPlacement(FIELD_PRESETS.Defensive, 6, { autoCorrect: true }).positions;
    tactics.deathOversField = validateFieldPlacement(FIELD_PRESETS['Death Boundary'], 15, { autoCorrect: true }).positions;
    tactics.fieldPositions = tactics.powerplayField.map((fp) => ({ ...fp }));
    tactics.fieldPresetsByPhase = { powerplay: 'Powerplay', middle: 'Defensive', death: 'Death Boundary' };
  }

  // Self-verify against rules
  const squadMap = new Map(squad.map((p) => [p.id, p]));
  const check = validatePlayingXI(
    { playerIds, battingOrder: playerIds, captainId, viceCaptainId, wicketkeeperId, currentMatchNumber },
    squadMap,
    rules
  );
  if (!check.valid) {
    // Fallback shouldn't happen with 25-player roster, but ensures safety
    throw new Error(`AI lineup invalid: ${check.errors.join('; ')}`);
  }

  return {
    playerIds,
    battingOrder: playerIds,
    captainId,
    viceCaptainId,
    wicketkeeperId,
    tactics,
  };
}
