import type { AIPersonality } from '../../shared/franchises.js';
import type {
  CompetitionRules,
  MatchConditions,
  MatchTacticsPlan,
  PlayerSummary,
} from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';
import { buildBattingOrder } from './battingOrderEngine.js';
import { FIELD_PRESETS, validateFieldPlacement } from './fielding.js';
import { validatePlayingXI } from './lineupValidator.js';
import { classifyPlayerRole } from './playerRoleClassifier.js';
import { selectBalancedPlayingXI } from './playingXISelector.js';
import { buildDefaultTactics } from './tactics.js';

/**
 * Selects an AI franchise's Playing XI, role-based batting order, leadership,
 * wicketkeeper, and phase-based bowling & fielding tactics using three separated
 * decision engines:
 *   A. Playing XI selection (`selectBalancedPlayingXI`)
 *   B. Batting order selection (`buildBattingOrder`)
 *   C. Bowling & tactical plan (`buildDefaultTactics` -> `buildBowlingPlan`)
 */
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
  // Decision A: Select balanced 11-player squad
  const selected = selectBalancedPlayingXI(
    squad,
    personality,
    conditions,
    currentMatchNumber,
    rules
  );

  // Decision B: Arrange into role-based T20 batting order (never sorted by OVR)
  const battingOrder = buildBattingOrder(selected, conditions);
  const playerMap = new Map(selected.map((p) => [p.id, p]));
  const ordered = battingOrder.map((id) => playerMap.get(id)!).filter(Boolean);
  const playerIds = ordered.map((p) => p.id);

  // Designate specialist wicketkeeper
  const wkCandidates = ordered
    .filter((p) => classifyPlayerRole(p).isWicketkeeper)
    .sort((a, b) => b.overallRating - a.overallRating);
  const wicketkeeperId = wkCandidates[0]?.id || ordered[3]?.id || ordered[0].id;

  // Captain & Vice-Captain: leadership quality (composure + overallRating + experience)
  const captainCandidates = [...ordered].sort((a, b) => {
    const scoreA = a.overallRating * 0.7 + a.attributes.composure * 0.2 + Math.min(a.age, 34) * 0.3;
    const scoreB = b.overallRating * 0.7 + b.attributes.composure * 0.2 + Math.min(b.age, 34) * 0.3;
    return scoreB - scoreA;
  });
  const captainId = captainCandidates[0].id;
  const viceCaptainId = captainCandidates[1]?.id || ordered[1].id;

  // Decision C: Independent bowling & tactical plan
  const tactics = buildDefaultTactics(ordered, battingOrder, conditions);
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

  // Self-verify against competition rules
  const squadMap = new Map(squad.map((p) => [p.id, p]));
  const check = validatePlayingXI(
    { playerIds, battingOrder, captainId, viceCaptainId, wicketkeeperId, currentMatchNumber },
    squadMap,
    rules
  );
  if (!check.valid) {
    throw new Error(`AI lineup invalid: ${check.errors.join('; ')}`);
  }

  return {
    playerIds,
    battingOrder,
    captainId,
    viceCaptainId,
    wicketkeeperId,
    tactics,
  };
}
