import type {
  BatterApproach,
  BattingScorecardRow,
  BowlingPlan,
  BowlingScorecardRow,
  CompetitionRules,
  DeliveryRecord,
  DeliveryStrategy,
  DismissalType,
  ExtraType,
  InningsState,
  LiveMatchState,
  MatchConditions,
  MatchDecisionReason,
  MatchTacticsPlan,
  PlayerSummary,
  TeamBattingApproach,
  TossState,
} from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';
import { FRANCHISE_BY_ID } from '../../shared/franchises.js';
import { getFormSkillMultiplier } from '../../shared/formAndTraining.js';
import { getPlayerIntelligence } from '../../shared/playerIntelligence.js';
import { evaluatePlayerOfTheMatch } from '../../shared/playerOfTheMatch.js';
import { SeededRNG } from './rng.js';
import { evaluateConditionMultipliers } from './conditions.js';
import {
  computeFieldImpact,
  FIELD_PRESETS,
  getMatchPhase,
  selectIntelligentAIField,
  validateFieldPlacement,
} from './fielding.js';
import { isPaceBowler, isSpinBowler, validateDeliveryStrategyForBowler } from './tactics.js';
import { selectNextBatterForSituation } from './battingOrderEngine.js';
import { validateBowlerEligibility } from './bowlingEligibility.js';
import { chooseNextBowlerForPhase } from './bowlingPlanEngine.js';
import {
  executeBowlerDelivery,
  selectAIDeliveryTactics,
  variationToDeliverySpec,
  type DeliverySpec,
} from './bowling/deliveryRegistry.js';
import {
  BOWLING_LINE_LABELS,
  getBowlingArm,
  validateLiveBowlingTactics,
  VARIATION_BY_ID,
} from '../../shared/bowlingCapabilities.js';
import {
  executeBatterShot,
  selectBatterShot,
} from './batting/shotRegistry.js';
import { resolveBatterBowlerMatchup } from './matchup/matchupResolver.js';

export interface TeamMatchSetup {
  franchiseId: string;
  xiPlayers: PlayerSummary[];
  battingOrder: string[];
  captainId: string;
  viceCaptainId: string;
  wicketkeeperId: string;
  tactics: MatchTacticsPlan;
  isAI?: boolean;
}

export interface MatchEngineContext {
  playersById: Map<string, PlayerSummary>;
  homeSetup: TeamMatchSetup;
  awaySetup: TeamMatchSetup;
  rules: CompetitionRules;
}

export function formatOvers(legalBalls: number): string {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

export function createInningsState(
  inningsNumber: 1 | 2,
  battingSetup: TeamMatchSetup,
  bowlingSetup: TeamMatchSetup,
  target: number | null
): InningsState {
  const playerMap = new Map(battingSetup.xiPlayers.map((p) => [p.id, p]));
  const battingCard: BattingScorecardRow[] = battingSetup.battingOrder.map((pid, idx) => {
    const p = playerMap.get(pid)!;
    return {
      playerId: p.id,
      name: p.name,
      role: p.role,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      strikeRate: 0,
      isOut: false,
      dismissalText: idx < 2 ? 'batting' : 'yet to bat',
      battingOrder: idx + 1,
    };
  });

  const bowlers = bowlingSetup.xiPlayers.filter((p) => p.bowlingStyle !== 'None');
  const bowlingCard: BowlingScorecardRow[] = bowlers.map((b) => ({
    playerId: b.id,
    name: b.name,
    bowlingStyle: b.bowlingStyle,
    overs: '0.0',
    ballsBowled: 0,
    maidens: 0,
    runsConceded: 0,
    wickets: 0,
    economy: 0,
    dots: 0,
    wides: 0,
    noBalls: 0,
  }));

  const opener1 = battingSetup.battingOrder[0];
  const opener2 = battingSetup.battingOrder[1];
  const plannedOver1 = bowlingSetup.tactics.preMatchBowlingPlan?.assignments?.find((a) => a.overNumber === 1)?.bowlerId;
  const plannedOver2 = bowlingSetup.tactics.preMatchBowlingPlan?.assignments?.find((a) => a.overNumber === 2)?.bowlerId;
  const validOpeningBowler =
    (plannedOver1 && bowlers.some((b) => b.id === plannedOver1) ? plannedOver1 : undefined) ||
    bowlingSetup.tactics.openingBowlers.find((id) => bowlers.some((b) => b.id === id));
  const openingBowler =
    validOpeningBowler || bowlers[0]?.id || bowlingSetup.xiPlayers[0].id;
  const secondOpeningBowler =
    (plannedOver2 && plannedOver2 !== openingBowler && bowlers.some((b) => b.id === plannedOver2)
      ? plannedOver2
      : undefined) ||
    bowlingSetup.tactics.openingBowlers.find((id) => id !== openingBowler && bowlers.some((b) => b.id === id)) ||
    bowlers.find((b) => b.id !== openingBowler)?.id ||
    openingBowler;

  const p1 = playerMap.get(opener1)!;
  const p2 = playerMap.get(opener2)!;

  return {
    inningsNumber,
    battingFranchiseId: battingSetup.franchiseId,
    bowlingFranchiseId: bowlingSetup.franchiseId,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    oversText: '0.0',
    extras: { wides: 0, noBalls: 0, byes: 0, legByes: 0, total: 0 },
    strikerId: opener1,
    nonStrikerId: opener2,
    currentBowlerId: openingBowler,
    lastBowlerId: null,
    end1BowlerId: openingBowler,
    end2BowlerId: secondOpeningBowler,
    activeBowlingEnd: 1,
    bowlerReplacementRequired: false,
    battingCard,
    bowlingCard,
    fallOfWickets: [],
    partnerships: [
      {
        wicketNumber: 1,
        batter1Id: opener1,
        batter1Name: p1.name,
        batter2Id: opener2,
        batter2Name: p2.name,
        runs: 0,
        balls: 0,
      },
    ],
    completed: false,
    target,
  };
}

export function createInitialMatchState(params: {
  matchId: string;
  leagueId: string;
  fixtureId: string;
  seed: string;
  conditions: MatchConditions;
  homeSetup: TeamMatchSetup;
  awaySetup: TeamMatchSetup;
  tossOverride?: {
    winnerFranchiseId: string;
    decision: 'bat' | 'bowl';
    tossState?: TossState;
  };
}): LiveMatchState {
  const rng = new SeededRNG(`${params.seed}:toss`);
  const tossWinnerId =
    params.tossOverride?.winnerFranchiseId ||
    (rng.next() < 0.5 ? params.homeSetup.franchiseId : params.awaySetup.franchiseId);
  // Dew favors chasing in night matches
  const chaseBias = params.conditions.dewFactor > 0.35 ? 0.72 : 0.55;
  const tossDecision: 'bat' | 'bowl' =
    params.tossOverride?.decision || (rng.next() < chaseBias ? 'bowl' : 'bat');

  const batFirstIsHome =
    (tossWinnerId === params.homeSetup.franchiseId && tossDecision === 'bat') ||
    (tossWinnerId === params.awaySetup.franchiseId && tossDecision === 'bowl');

  const firstBat = batFirstIsHome ? params.homeSetup : params.awaySetup;
  const firstBowl = batFirstIsHome ? params.awaySetup : params.homeSetup;

  return {
    matchId: params.matchId,
    leagueId: params.leagueId,
    fixtureId: params.fixtureId,
    seed: params.seed,
    status: 'in_progress',
    homeFranchiseId: params.homeSetup.franchiseId,
    awayFranchiseId: params.awaySetup.franchiseId,
    tossWinnerId,
    tossDecision,
    ...(params.tossOverride?.tossState ? { tossState: params.tossOverride.tossState } : {}),
    conditions: params.conditions,
    currentInnings: 1,
    innings1: createInningsState(1, firstBat, firstBowl, null),
    innings2: null,
    recentDeliveries: [],
    pendingDecision: 'PRE_INNINGS',
    winnerFranchiseId: null,
    marginText: null,
    playerOfTheMatchId: null,
    homeTactics: {
      ...params.homeSetup.tactics,
      fieldPositions: validateFieldPlacement(params.homeSetup.tactics.fieldPositions, 0, { autoCorrect: true }).positions,
    },
    awayTactics: {
      ...params.awaySetup.tactics,
      fieldPositions: validateFieldPlacement(params.awaySetup.tactics.fieldPositions, 0, { autoCorrect: true }).positions,
    },
  };
}

function getPhase(over: number, powerplayOvers = 6, oversPerInnings = 20): 'powerplay' | 'middle' | 'death' {
  return getMatchPhase(over, powerplayOvers, oversPerInnings);
}

export function selectNextBowler(
  innings: InningsState,
  bowlingSetup: TeamMatchSetup,
  tactics: MatchTacticsPlan,
  rules: CompetitionRules,
  striker?: PlayerSummary | null,
  conditions?: MatchConditions,
  recentDeliveries?: DeliveryRecord[]
): string {
  const over = Math.floor(innings.legalBalls / 6);
  const phase = getPhase(over, rules.powerplayOvers);
  return chooseNextBowlerForPhase({
    bowlingCard: innings.bowlingCard,
    xiPlayers: bowlingSetup.xiPlayers,
    tactics,
    over,
    phase,
    lastBowlerId: innings.lastBowlerId,
    rules,
    striker,
    conditions,
    recentDeliveries,
    inningsNumber: innings.inningsNumber,
    target: innings.target,
    runs: innings.runs,
    isAI: bowlingSetup.isAI,
  });
}

function getApproachModifiers(teamApp: TeamBattingApproach, batterApp: BatterApproach) {
  let runMod = 1.0;
  let boundaryMod = 1.0;
  let wicketMod = 1.0;

  if (teamApp === 'Defensive') {
    runMod *= 0.84;
    boundaryMod *= 0.72;
    wicketMod *= 0.78;
  } else if (teamApp === 'Aggressive') {
    runMod *= 1.12;
    boundaryMod *= 1.18;
    wicketMod *= 1.16;
  } else if (teamApp === 'Very Aggressive') {
    runMod *= 1.24;
    boundaryMod *= 1.36;
    wicketMod *= 1.34;
  }

  if (batterApp === 'Anchor') {
    runMod *= 0.92;
    boundaryMod *= 0.82;
    wicketMod *= 0.82;
  } else if (batterApp === 'Rotate Strike') {
    runMod *= 1.0;
    boundaryMod *= 0.88;
    wicketMod *= 0.88;
  } else if (batterApp === 'Boundary Attacker') {
    runMod *= 1.08;
    boundaryMod *= 1.2;
    wicketMod *= 1.14;
  } else if (batterApp === 'Aggressive Finisher') {
    runMod *= 1.15;
    boundaryMod *= 1.28;
    wicketMod *= 1.22;
  }

  return { runMod, boundaryMod, wicketMod };
}

function getBowlingPlanModifiers(plan: BowlingPlan, strategy: DeliveryStrategy, bowler: PlayerSummary) {
  let wicketMod = 1.0;
  let boundaryMod = 1.0;
  let extraMod = 1.0;

  if (plan === 'Attacking' || plan === 'Wicket-taking') {
    wicketMod *= 1.16;
    boundaryMod *= 1.08;
  } else if (plan === 'Defensive' || plan === 'Boundary protection') {
    wicketMod *= 0.88;
    boundaryMod *= 0.84;
  } else if (plan === 'Containment') {
    wicketMod *= 0.95;
    boundaryMod *= 0.9;
  }

  const validStrat = validateDeliveryStrategyForBowler(strategy, bowler.bowlingStyle);
  if (validStrat === 'Yorker') {
    const exec = bowler.attributes.yorkerSkill / 75;
    boundaryMod *= 0.82 / Math.max(0.7, exec);
    wicketMod *= 1.1 * exec;
    extraMod *= 1.15;
  } else if (validStrat === 'Slower ball') {
    const exec = bowler.attributes.slowerBallSkill / 75;
    wicketMod *= 1.08 * exec;
    boundaryMod *= 0.92;
  } else if (validStrat === 'Bouncer') {
    wicketMod *= 1.1;
    boundaryMod *= 1.12;
    extraMod *= 1.25;
  } else if (validStrat === 'Swing') {
    const exec = bowler.attributes.swing / 75;
    wicketMod *= 1.14 * exec;
  } else if (validStrat === 'Spin variation') {
    const exec = bowler.attributes.variations / 75;
    wicketMod *= 1.12 * exec;
  }

  return { wicketMod, boundaryMod, extraMod };
}

export function simulateNextBall(
  state: LiveMatchState,
  ctx: MatchEngineContext
): { state: LiveMatchState; delivery: DeliveryRecord } {
  if (state.status === 'completed') {
    throw new Error('Match is already completed');
  }

  const nextState: LiveMatchState = structuredClone(state);
  const innings = nextState.currentInnings === 1 ? nextState.innings1 : nextState.innings2!;
  const rules = ctx.rules || DEFAULT_COMPETITION_RULES;

  const battingSetup =
    innings.battingFranchiseId === ctx.homeSetup.franchiseId ? ctx.homeSetup : ctx.awaySetup;
  const bowlingSetup =
    innings.bowlingFranchiseId === ctx.homeSetup.franchiseId ? ctx.homeSetup : ctx.awaySetup;

  const batTactics =
    innings.battingFranchiseId === nextState.homeFranchiseId
      ? nextState.homeTactics
      : nextState.awayTactics;
  const bowlTactics =
    innings.bowlingFranchiseId === nextState.homeFranchiseId
      ? nextState.homeTactics
      : nextState.awayTactics;

  const over = Math.floor(innings.legalBalls / 6);
  const ballInOver = (innings.legalBalls % 6) + 1;
  const phase = getPhase(over, rules.powerplayOvers, rules.oversPerInnings);

  let striker = innings.strikerId ? ctx.playersById.get(innings.strikerId) : undefined;
  if (!striker) {
    const fallbackStrikerRow = innings.battingCard.find(
      (r) => !r.isOut && r.playerId !== innings.nonStrikerId && ctx.playersById.has(r.playerId)
    );
    if (fallbackStrikerRow) {
      innings.strikerId = fallbackStrikerRow.playerId;
      striker = ctx.playersById.get(fallbackStrikerRow.playerId);
    }
  }
  if (!striker) {
    throw new Error(`Active striker (${innings.strikerId ?? 'none'}) could not be resolved in match context.`);
  }

  let nonStriker = innings.nonStrikerId ? ctx.playersById.get(innings.nonStrikerId) : undefined;
  if (!nonStriker) {
    const fallbackNonStrikerRow = innings.battingCard.find(
      (r) => !r.isOut && r.playerId !== striker!.id && ctx.playersById.has(r.playerId)
    );
    if (fallbackNonStrikerRow) {
      innings.nonStrikerId = fallbackNonStrikerRow.playerId;
      nonStriker = ctx.playersById.get(fallbackNonStrikerRow.playerId);
    }
  }
  if (!nonStriker) {
    throw new Error(`Active non-striker (${innings.nonStrikerId ?? 'none'}) could not be resolved in match context.`);
  }

  // Ensure active bowling end & currentBowlerId always pass the central eligibility validator
  const activeEnd: 1 | 2 = innings.activeBowlingEnd ?? (over % 2 === 0 ? 1 : 2);
  innings.activeBowlingEnd = activeEnd;
  if (!innings.end1BowlerId || !innings.end2BowlerId) {
    const fallbackSecond =
      innings.bowlingCard.find((b) => b.playerId !== innings.currentBowlerId)?.playerId ??
      innings.currentBowlerId;
    if (!innings.end1BowlerId) innings.end1BowlerId = innings.currentBowlerId;
    if (!innings.end2BowlerId) innings.end2BowlerId = fallbackSecond;
  }

  let candidateBowlerId = innings.currentBowlerId;
  let preCheck = validateBowlerEligibility(nextState, innings, candidateBowlerId, over, {
    fieldingXI: bowlingSetup.xiPlayers,
    rules,
  });

  if (!preCheck.eligible) {
    if (innings.legalBalls % 6 === 0) {
      candidateBowlerId = selectNextBowler(
        innings,
        bowlingSetup,
        bowlTactics,
        rules,
        striker,
        nextState.conditions,
        nextState.recentDeliveries
      );
      preCheck = validateBowlerEligibility(nextState, innings, candidateBowlerId, over, {
        fieldingXI: bowlingSetup.xiPlayers,
        rules,
      });
      if (!preCheck.eligible) {
        throw new Error(preCheck.reason || `No eligible bowler available for over ${over + 1}.`);
      }
      innings.currentBowlerId = candidateBowlerId;
      if (activeEnd === 1) innings.end1BowlerId = candidateBowlerId;
      else innings.end2BowlerId = candidateBowlerId;
      innings.bowlerReplacementRequired = false;
    } else {
      throw new Error(preCheck.reason || 'Current bowler is ineligible to continue.');
    }
  }

  const bowler = innings.currentBowlerId ? ctx.playersById.get(innings.currentBowlerId) : undefined;
  if (!bowler) {
    throw new Error(`Active bowler (${innings.currentBowlerId ?? 'none'}) could not be resolved in match context.`);
  }

  const sequence = (nextState.recentDeliveries.at(-1)?.sequence ?? 0) + 1;
  const rng = new SeededRNG(`${nextState.seed}:seq:${sequence}`);

  // Apply phase-specific or AI-intelligent field placement at start of over / phase transitions
  if (bowlingSetup.isAI) {
    if (ballInOver === 1 || !bowlTactics.fieldPositions?.length) {
      const personality = FRANCHISE_BY_ID[bowlingSetup.franchiseId]?.aiPersonality || 'balanced';
      const aiField = selectIntelligentAIField({
        over,
        powerplayOvers: rules.powerplayOvers,
        oversPerInnings: rules.oversPerInnings,
        personality,
        bowlingStyle: bowler.bowlingStyle,
        striker,
        wickets: innings.wickets,
        runs: innings.runs,
        target: innings.target,
      });
      bowlTactics.fieldPreset = aiField.preset;
      bowlTactics.fieldPositions = aiField.positions;
    }
  } else if (ballInOver === 1) {
    if (phase === 'powerplay' && bowlTactics.powerplayField?.length) {
      bowlTactics.fieldPositions = bowlTactics.powerplayField.map((fp) => ({ ...fp }));
    } else if (phase === 'middle' && bowlTactics.middleOversField?.length) {
      bowlTactics.fieldPositions = bowlTactics.middleOversField.map((fp) => ({ ...fp }));
    } else if (phase === 'death' && bowlTactics.deathOversField?.length) {
      bowlTactics.fieldPositions = bowlTactics.deathOversField.map((fp) => ({ ...fp }));
    }
  }

  // Authoritative final pre-delivery fielding rules gate (hard constraint)
  const fieldValidation = validateFieldPlacement(bowlTactics.fieldPositions, over, {
    powerplayOvers: rules.powerplayOvers,
    oversPerInnings: rules.oversPerInnings,
    autoCorrect: true,
  });
  if (!fieldValidation.valid || fieldValidation.outsideCount > fieldValidation.maxAllowed) {
    throw new Error(fieldValidation.reason || 'Illegal field placement blocked before delivery.');
  }
  bowlTactics.fieldPositions = fieldValidation.positions;

  const condMods = evaluateConditionMultipliers(nextState.conditions, innings.inningsNumber);
  const fieldImpact = computeFieldImpact(fieldValidation.positions);

  const teamBatApp = batTactics.battingApproach[phase];
  const batterApp = batTactics.batterApproaches[striker.id] || 'Balanced';
  const baseBatMods = getApproachModifiers(teamBatApp, batterApp);
  const strikerIntel = getPlayerIntelligence(striker.id);
  const strikerPri = (strikerIntel?.primaryTrait || '').toLowerCase();
  const strikerSec = (strikerIntel?.secondaryTrait || '').toLowerCase();
  const batMods = { ...baseBatMods };
  if (phase === 'middle' && (strikerPri.includes('middle-over controller') || strikerSec.includes('middle-over controller'))) {
    batMods.wicketMod = Math.min(batMods.wicketMod, 1.0);
    batMods.boundaryMod = Math.min(batMods.boundaryMod, 1.05);
    batMods.runMod = Math.max(batMods.runMod, 1.06);
  } else if (phase === 'death' && (strikerPri.includes('death-over finisher') || strikerPri.includes('death-over finishing')) && teamBatApp !== 'Defensive') {
    batMods.boundaryMod = Math.max(batMods.boundaryMod, 1.24);
  }

  const bowlPlan = bowlTactics.bowlingPlan[phase];
  const bowlMods = getBowlingPlanModifiers(bowlPlan, bowlTactics.deliveryStrategy, bowler);

  // Matchup & Fatigue
  const isPace = isPaceBowler(bowler.bowlingStyle);
  const isSpin = isSpinBowler(bowler.bowlingStyle);
  const batterVsType = isPace
    ? striker.attributes.againstPace
    : isSpin
      ? striker.attributes.againstSpin
      : striker.battingRating;

  const batterFormMod = getFormSkillMultiplier(striker.form);
  const batterFitMod = 0.9 + (striker.fitness / 100) * 0.14;
  const bowlerRow = innings.bowlingCard.find((b) => b.playerId === bowler.id)!;
  const bowlerFatigue = Math.max(0.84, 1 - (bowlerRow.ballsBowled / 24) * 0.08 * (100 / Math.max(50, bowler.attributes.stamina)));
  const bowlerFormMod = getFormSkillMultiplier(bowler.form);

  const overIndex = Math.floor(innings.legalBalls / 6);
  let batterTrainMod = 1.0;
  if (striker.trainingFocus && striker.trainingFocus.fixtureId === state.fixtureId && striker.trainingFocus.category === 'batting') {
    const prog = striker.trainingFocus.programme;
    const contextMatch =
      (prog === 'spin_practice' && isSpin) ||
      (prog === 'pace_practice' && isPace) ||
      (prog === 'finishing_practice' && overIndex >= 15) ||
      prog === 'power_hitting' ||
      prog === 'batting_technique' ||
      prog === 'strike_rotation';
    batterTrainMod = contextMatch ? 1 + 0.04 * Math.min(1.5, striker.trainingFocus.effectiveness) : 1.02;
  }

  let bowlerTrainMod = 1.0;
  if (bowler.trainingFocus && bowler.trainingFocus.fixtureId === state.fixtureId && bowler.trainingFocus.category === 'bowling') {
    const prog = bowler.trainingFocus.programme;
    const contextMatch =
      (prog === 'powerplay_bowling' && overIndex < 6) ||
      (prog === 'death_bowling' && overIndex >= 15) ||
      (prog === 'spin_control' && isSpin) ||
      prog === 'yorker_practice' ||
      prog === 'line_length' ||
      prog === 'variation_training';
    bowlerTrainMod = contextMatch ? 1 + 0.04 * Math.min(1.5, bowler.trainingFocus.effectiveness) : 1.02;
  }

  const batEffective =
    ((striker.battingRating * 0.6 + batterVsType * 0.4) / 75) *
    batterFormMod *
    batterTrainMod *
    batterFitMod *
    condMods.battingEase;
  const pitchBowlAssist = isPace
    ? condMods.paceAssistance * 0.7 + condMods.swingAssistance * 0.3
    : isSpin
      ? condMods.spinAssistance
      : 1.0;
  const bowlEffective = ((bowler.bowlingRating / 75) * bowlerFormMod * bowlerTrainMod * bowlerFatigue) * pitchBowlAssist;

  // Chase pressure
  let pressureWicketMod = 1.0;
  let rrrVal: number | null = null;
  if (innings.inningsNumber === 2 && innings.target !== null) {
    const ballsRemaining = Math.max(1, rules.oversPerInnings * 6 - innings.legalBalls);
    const runsNeeded = Math.max(0, innings.target - innings.runs);
    rrrVal = (runsNeeded / ballsRemaining) * 6;
    if (rrrVal > 12) pressureWicketMod = 1.22;
    else if (rrrVal > 9.5) pressureWicketMod = 1.1;
  }

  // Trait-driven delivery selection, shot selection, execution, repetition & matchup resolution
  const bowlingArm = getBowlingArm(bowler.bowlingStyle) ?? 'Right Arm';
  let deliverySpec: DeliverySpec;
  let chosenLine = validateLiveBowlingTactics(bowler, bowlTactics.liveBowlingTactics).line;
  let chosenLength = validateLiveBowlingTactics(bowler, bowlTactics.liveBowlingTactics).length;
  let chosenPosition = validateLiveBowlingTactics(bowler, bowlTactics.liveBowlingTactics).position;

  if (bowlingSetup.isAI) {
    const aiDelivery = selectAIDeliveryTactics({
      bowler,
      striker,
      phase,
      strategy: bowlTactics.deliveryStrategy,
      recentDeliveries: nextState.recentDeliveries,
      inningsNumber: innings.inningsNumber,
      over,
      conditions: nextState.conditions,
      fieldPositions: fieldValidation.positions,
      requiredRunRate: rrrVal,
      wickets: innings.wickets,
      rng,
    });
    deliverySpec = aiDelivery.spec;
    chosenLine = aiDelivery.line;
    chosenLength = aiDelivery.length;
    chosenPosition = aiDelivery.position;
    bowlTactics.liveBowlingTactics = {
      line: chosenLine,
      length: chosenLength,
      variationId: aiDelivery.variation.id,
      position: chosenPosition,
    };
  } else {
    const validLive = validateLiveBowlingTactics(bowler, bowlTactics.liveBowlingTactics);
    chosenLine = validLive.line;
    chosenLength = validLive.length;
    chosenPosition = validLive.position;
    const varSpec = VARIATION_BY_ID.get(validLive.variationId);
    deliverySpec = varSpec
      ? variationToDeliverySpec(varSpec)
      : selectAIDeliveryTactics({
          bowler,
          striker,
          phase,
          strategy: bowlTactics.deliveryStrategy,
          recentDeliveries: nextState.recentDeliveries,
          inningsNumber: innings.inningsNumber,
          over,
          conditions: nextState.conditions,
          fieldPositions: fieldValidation.positions,
          requiredRunRate: rrrVal,
          wickets: innings.wickets,
          rng,
        }).spec;
  }

  const executedDelivery = executeBowlerDelivery({
    bowler,
    striker,
    spec: deliverySpec,
    line: chosenLine,
    length: chosenLength,
    position: chosenPosition,
    bowlingArm,
    fatigue: bowlerFatigue,
    recentDeliveries: nextState.recentDeliveries,
    inningsNumber: innings.inningsNumber,
    over,
    conditions: nextState.conditions,
    fieldPositions: fieldValidation.positions,
    rng,
  });
  const ballsFacedByStriker = nextState.recentDeliveries.filter(
    (d) => d.inningsNumber === innings.inningsNumber && d.strikerId === striker.id
  ).length;
  const shotSpec = selectBatterShot({
    striker,
    delivery: deliverySpec,
    isFullToss: executedDelivery.isFullToss,
    phase,
    teamApproach: teamBatApp,
    batterApproach: batterApp,
    requiredRunRate: rrrVal,
    wickets: innings.wickets,
    ballsFacedByStriker,
    rng,
  });
  const executedShot = executeBatterShot({
    striker,
    shot: shotSpec,
    deliveryExec: executedDelivery.executionQuality,
    rng,
  });
  const matchup = resolveBatterBowlerMatchup({
    striker,
    bowler,
    phase,
    executedDelivery,
    executedShot,
    recentDeliveries: nextState.recentDeliveries,
    inningsNumber: innings.inningsNumber,
  });

  const ratio = batEffective / Math.max(0.45, bowlEffective);

  // Transparent probability weights
  const pWide = Math.min(
    0.07,
    0.026 * bowlMods.extraMod * executedDelivery.extraRiskMod * (1.15 - bowler.attributes.control / 150)
  );
  const pNoBall = Math.min(
    0.028,
    0.008 * bowlMods.extraMod * executedDelivery.extraRiskMod * (1.15 - bowler.attributes.accuracy / 150)
  );

  const baseWicket = 0.044 / Math.pow(ratio, 0.72);
  const pWicket = Math.max(
    0.014,
    Math.min(
      0.14,
      baseWicket *
        batMods.wicketMod *
        bowlMods.wicketMod *
        pressureWicketMod *
        matchup.wicketRiskMod *
        (1 + fieldImpact.catchBonus)
    )
  );

  const pSix = Math.max(
    0.015,
    Math.min(
      0.16,
      0.045 *
        Math.pow(ratio, 0.8) *
        (striker.attributes.power / 75) *
        batMods.boundaryMod *
        bowlMods.boundaryMod *
        matchup.boundaryMod *
        condMods.boundaryRateMod *
        fieldImpact.boundarySuppression
    )
  );
  const pFour = Math.max(
    0.035,
    Math.min(
      0.24,
      0.105 *
        Math.pow(ratio, 0.7) *
        (striker.attributes.boundaryAbility / 75) *
        batMods.boundaryMod *
        bowlMods.boundaryMod *
        matchup.boundaryMod *
        condMods.boundaryRateMod *
        fieldImpact.boundarySuppression
    )
  );
  const dotStrikeScale = Math.max(0.75, Math.min(1.30, 2 - matchup.dotMod));
  const pThree = 0.009 * (striker.attributes.runningBetweenWickets / 75);
  const pTwo = 0.075 * fieldImpact.singleGapFactor * (striker.attributes.runningBetweenWickets / 75) * dotStrikeScale;
  const pOne = Math.min(0.46, 0.34 * batMods.runMod * fieldImpact.singleGapFactor * dotStrikeScale);
  const pLegBye = 0.016;
  const pBye = 0.006;

  // Normalize legal delivery probabilities
  const roll = rng.next();
  let runsBatter = 0;
  let runsExtras = 0;
  let extraType: ExtraType | null = null;
  let isLegal = true;
  let isFour = false;
  let isSix = false;
  let isWicket = false;
  let dismissalType: DismissalType | null = null;
  let dismissedPlayerId: string | null = null;
  let fielderId: string | null = null;
  let commentary = '';

  const shotAngleDeg = rng.int(0, 359);
  let shotDistance = 0.35;

  if (roll < pWide) {
    isLegal = false;
    extraType = 'Wide';
    runsExtras = 1;
    innings.extras.wides += 1;
    innings.extras.total += 1;
    bowlerRow.wides += 1;
    bowlerRow.runsConceded += 1;
    commentary = `${bowler.name} strays down the leg side, called a wide.`;
  } else if (roll < pWide + pNoBall) {
    isLegal = false;
    extraType = 'No-ball';
    runsExtras = 1;
    innings.extras.noBalls += 1;
    innings.extras.total += 1;
    bowlerRow.noBalls += 1;
    bowlerRow.runsConceded += 1;
    // Batter can score on a no-ball too
    if (rng.next() < 0.35) {
      runsBatter = rng.next() < 0.3 ? 4 : 1;
      isFour = runsBatter === 4;
      shotDistance = isFour ? 0.98 : 0.45;
      bowlerRow.runsConceded += runsBatter;
    }
    commentary = `No-ball! ${bowler.name} oversteps.${runsBatter > 0 ? ` ${striker.name} cashes in for ${runsBatter}!` : ''}`;
  } else {
    // Legal delivery outcome
    const legalTotal = pWicket + pSix + pFour + pThree + pTwo + pOne + pLegBye + pBye;
    const dotWeight = Math.max(0.18, 1 - legalTotal);
    const totalWeight = legalTotal + dotWeight;
    const r2 = rng.next() * totalWeight;

    let acc = pWicket;
    if (r2 < acc) {
      isWicket = true;
      dismissedPlayerId = striker.id;
      const wkRoll = rng.next();
      const caughtCutoff = Math.max(0.36, 0.56 / Math.sqrt(executedDelivery.bowledLbwBias));
      const bowledCutoff = caughtCutoff + (0.78 - 0.56) * Math.min(1.25, executedDelivery.bowledLbwBias);
      const lbwCutoff = Math.min(0.92, bowledCutoff + (0.91 - 0.78) * Math.min(1.25, executedDelivery.bowledLbwBias));
      if (wkRoll < caughtCutoff) {
        if (rng.next() < 0.1) {
          dismissalType = 'Caught & Bowled';
          fielderId = bowler.id;
          shotDistance = 0.25;
          commentary = `CAUGHT & BOWLED! ${bowler.name} reacts quickly and grabs a sharp return catch off ${striker.name}!`;
        } else {
          dismissalType = 'Caught';
          const catchers = bowlingSetup.xiPlayers.filter((p) => p.id !== bowler.id);
          const catcher = rng.pick(catchers.length > 0 ? catchers : bowlingSetup.xiPlayers);
          fielderId = catcher?.id ?? bowler.id;
          shotDistance = 0.65;
          commentary = `WICKET! ${striker.name} skies a ${deliverySpec.name.toLowerCase()} and ${catcher?.name ?? bowler.name} takes a sharp catch off ${bowler.name}!`;
        }
      } else if (wkRoll < bowledCutoff) {
        dismissalType = 'Bowled';
        shotDistance = 0.08;
        commentary = `BOWLED HIM! ${bowler.name} crashes through ${striker.name}'s defense with a ${deliverySpec.name.toLowerCase()}!`;
      } else if (wkRoll < lbwCutoff) {
        dismissalType = 'LBW';
        shotDistance = 0.08;
        commentary = `OUT LBW! ${bowler.name} traps ${striker.name} plumb in front with a ${deliverySpec.name.toLowerCase()}!`;
      } else if (wkRoll < 0.96 && isSpin) {
        dismissalType = 'Stumped';
        fielderId = bowlingSetup.wicketkeeperId;
        commentary = `STUMPED! ${striker.name} dances down and misses, clean work behind the stumps!`;
      } else if (wkRoll < 0.99) {
        dismissalType = 'Run out';
        const f = rng.pick(bowlingSetup.xiPlayers);
        fielderId = f?.id ?? bowler.id;
        commentary = `RUN OUT! Direct hit from ${f?.name ?? bowler.name} sends ${striker.name} packing!`;
      } else {
        dismissalType = 'Hit wicket';
        commentary = `HIT WICKET! Unfortunate end for ${striker.name}, clips the stumps!`;
      }
    } else if (r2 < (acc += pSix)) {
      runsBatter = 6;
      isSix = true;
      shotDistance = 1.05;
      commentary = `SIX! ${striker.name} launches ${bowler.name} cleanly over the ropes!`;
    } else if (r2 < (acc += pFour)) {
      runsBatter = 4;
      isFour = true;
      shotDistance = 0.98;
      commentary = `FOUR! Crisp timing from ${striker.name}, races across the turf to the boundary!`;
    } else if (r2 < (acc += pThree)) {
      runsBatter = 3;
      shotDistance = 0.78;
      commentary = `Great placement by ${striker.name}, they push hard for three runs.`;
    } else if (r2 < (acc += pTwo)) {
      runsBatter = 2;
      shotDistance = 0.62;
      commentary = `${striker.name} works it into the gap and comes back for two.`;
    } else if (r2 < (acc += pOne)) {
      runsBatter = 1;
      shotDistance = 0.44;
      commentary = `${striker.name} rotates strike with a single.`;
    } else if (r2 < (acc += pLegBye)) {
      runsExtras = 1;
      extraType = 'Leg bye';
      innings.extras.legByes += 1;
      innings.extras.total += 1;
      shotDistance = 0.35;
      commentary = `Off the pads, they sneak a leg bye.`;
    } else if (r2 < (acc += pBye)) {
      runsExtras = 1;
      extraType = 'Bye';
      innings.extras.byes += 1;
      innings.extras.total += 1;
      shotDistance = 0.35;
      commentary = `Beats the bat and the keeper, a bye taken.`;
    } else {
      shotDistance = 0.18;
      bowlerRow.dots += 1;
      commentary = `Dot ball. ${deliverySpec.name} (${BOWLING_LINE_LABELS[chosenLine]}) from ${bowler.name}, ${striker.name} defends.`;
    }
  }

  // Apply runs & balls to scorecards
  const totalRunsOnBall = runsBatter + runsExtras;
  innings.runs += totalRunsOnBall;

  const strikerRow = innings.battingCard.find((r) => r.playerId === striker.id)!;
  if (isLegal) {
    innings.legalBalls += 1;
    strikerRow.balls += 1;
    bowlerRow.ballsBowled += 1;
  }

  if (runsBatter > 0) {
    strikerRow.runs += runsBatter;
    if (isFour) strikerRow.fours += 1;
    if (isSix) strikerRow.sixes += 1;
    if (extraType !== 'No-ball') {
      bowlerRow.runsConceded += runsBatter;
    }
  }

  strikerRow.strikeRate =
    strikerRow.balls > 0 ? Number(((strikerRow.runs / strikerRow.balls) * 100).toFixed(1)) : 0;
  bowlerRow.overs = formatOvers(bowlerRow.ballsBowled);
  bowlerRow.economy =
    bowlerRow.ballsBowled > 0
      ? Number(((bowlerRow.runsConceded / bowlerRow.ballsBowled) * 6).toFixed(2))
      : 0;

  // Update active partnership
  const activePartnership = innings.partnerships.at(-1);
  if (activePartnership) {
    activePartnership.runs += totalRunsOnBall;
    if (isLegal) activePartnership.balls += 1;
  }

  // Handle wicket
  if (isWicket && dismissedPlayerId) {
    innings.wickets += 1;
    if (dismissalType !== 'Run out') {
      bowlerRow.wickets += 1;
    }
    strikerRow.isOut = true;
    const fielderName = fielderId ? ctx.playersById.get(fielderId)?.name : '';
    strikerRow.dismissalText =
      dismissalType === 'Caught & Bowled'
        ? `c & b ${bowler.name}`
        : dismissalType === 'Caught'
          ? `c ${fielderName} b ${bowler.name}`
        : dismissalType === 'Bowled'
          ? `b ${bowler.name}`
          : dismissalType === 'LBW'
            ? `lbw b ${bowler.name}`
            : dismissalType === 'Stumped'
              ? `st ${fielderName} b ${bowler.name}`
              : dismissalType === 'Run out'
                ? `run out (${fielderName})`
                : `hit wicket b ${bowler.name}`;

    innings.fallOfWickets.push({
      wicket: innings.wickets,
      score: innings.runs,
      over: formatOvers(innings.legalBalls),
      playerName: striker.name,
    });

    const nextBatterRow = selectNextBatterForSituation({
      battingCard: innings.battingCard,
      strikerId: innings.strikerId,
      nonStrikerId: innings.nonStrikerId,
      playersById: ctx.playersById,
      over: Math.floor(innings.legalBalls / 6),
      wickets: innings.wickets,
      runs: innings.runs,
      target: innings.target,
      oversPerInnings: rules.oversPerInnings,
    });
    if (nextBatterRow) {
      nextBatterRow.dismissalText = 'batting';
      innings.strikerId = nextBatterRow.playerId;
      innings.partnerships.push({
        wicketNumber: innings.wickets + 1,
        batter1Id: nextBatterRow.playerId,
        batter1Name: nextBatterRow.name,
        batter2Id: nonStriker?.id ?? innings.nonStrikerId ?? '',
        batter2Name: nonStriker?.name ?? '',
        runs: 0,
        balls: 0,
      });
    } else {
      innings.strikerId = null;
    }
  } else {
    // Rotate strike on odd runs
    const runsForStrike = runsBatter + (extraType === 'Bye' || extraType === 'Leg bye' ? runsExtras : 0);
    if (runsForStrike % 2 === 1) {
      const tmp = innings.strikerId;
      innings.strikerId = innings.nonStrikerId;
      innings.nonStrikerId = tmp;
    }
  }

  innings.oversText = formatOvers(innings.legalBalls);

  // Check end-of-over
  const overCompleted = isLegal && innings.legalBalls % 6 === 0;
  if (overCompleted && innings.wickets < 10) {
    const tmp = innings.strikerId;
    innings.strikerId = innings.nonStrikerId;
    innings.nonStrikerId = tmp;
    innings.lastBowlerId = innings.currentBowlerId;
  }

  const maxBalls = rules.oversPerInnings * 6;
  const targetChased =
    innings.inningsNumber === 2 && innings.target !== null && innings.runs >= innings.target;
  const allOut = innings.wickets >= 10;
  const oversFinished = innings.legalBalls >= maxBalls;

  let pendingDecision: MatchDecisionReason = 'NONE';
  if (targetChased || allOut || oversFinished) {
    innings.completed = true;
    if (nextState.currentInnings === 1) {
      // Prepare innings 2
      const secondBat =
        innings.battingFranchiseId === ctx.homeSetup.franchiseId ? ctx.awaySetup : ctx.homeSetup;
      const secondBowl =
        innings.bowlingFranchiseId === ctx.homeSetup.franchiseId ? ctx.awaySetup : ctx.homeSetup;
      nextState.currentInnings = 2;
      nextState.innings2 = createInningsState(2, secondBat, secondBowl, innings.runs + 1);
      pendingDecision = 'INNINGS_BREAK';
    } else {
      // Match complete!
      finalizeMatchOutcome(nextState, ctx);
      pendingDecision = 'MATCH_COMPLETE';
    }
  } else {
    if (overCompleted) {
      const nextEnd: 1 | 2 = (innings.activeBowlingEnd ?? 1) === 1 ? 2 : 1;
      innings.activeBowlingEnd = nextEnd;
      const nextOverIdx = Math.floor(innings.legalBalls / 6);
      const plannedNext = bowlTactics.preMatchBowlingPlan?.assignments?.find(
        (a) => a.overNumber === nextOverIdx + 1
      );
      const plannedCheck = plannedNext?.bowlerId
        ? validateBowlerEligibility(nextState, innings, plannedNext.bowlerId, nextOverIdx, {
            fieldingXI: bowlingSetup.xiPlayers,
            rules,
          })
        : { eligible: false };

      if (plannedNext?.bowlerId && plannedCheck.eligible && (!bowlingSetup.isAI || plannedNext.source === 'manual')) {
        innings.currentBowlerId = plannedNext.bowlerId;
        if (nextEnd === 1) innings.end1BowlerId = plannedNext.bowlerId;
        else innings.end2BowlerId = plannedNext.bowlerId;
        innings.bowlerReplacementRequired = false;
      } else {
        const assignedEndBowlerId = nextEnd === 1 ? innings.end1BowlerId : innings.end2BowlerId;
        const endCheck = validateBowlerEligibility(nextState, innings, assignedEndBowlerId, nextOverIdx, {
          fieldingXI: bowlingSetup.xiPlayers,
          rules,
        });

        if (bowlingSetup.isAI) {
          const nextStriker = innings.strikerId ? ctx.playersById.get(innings.strikerId) : null;
          const aiReplacement = selectNextBowler(
            innings,
            bowlingSetup,
            bowlTactics,
            rules,
            nextStriker,
            nextState.conditions,
            nextState.recentDeliveries
          );
          innings.currentBowlerId = aiReplacement;
          if (nextEnd === 1) innings.end1BowlerId = aiReplacement;
          else innings.end2BowlerId = aiReplacement;
          innings.bowlerReplacementRequired = false;
        } else if (endCheck.eligible && assignedEndBowlerId) {
          innings.currentBowlerId = assignedEndBowlerId;
          innings.bowlerReplacementRequired = false;
        } else {
          innings.currentBowlerId = null;
          innings.bowlerReplacementRequired = true;
        }
      }

      const completedOverNum = nextOverIdx;
      if (isWicket) {
        pendingDecision = 'WICKET_FALLEN';
      } else if (innings.bowlerReplacementRequired) {
        pendingDecision = 'SELECT_BOWLER';
      } else if (completedOverNum === 8 || completedOverNum === 15) {
        pendingDecision = 'STRATEGIC_TIMEOUT';
      } else {
        pendingDecision = 'START_OF_OVER';
      }
    } else if (isWicket) {
      pendingDecision = 'WICKET_FALLEN';
    }
  }

  nextState.pendingDecision = pendingDecision;

  const delivery: DeliveryRecord = {
    id: `del_${nextState.matchId}_${innings.inningsNumber}_${sequence}`,
    sequence,
    inningsNumber: innings.inningsNumber,
    over,
    ballInOver,
    legalBallNumber: innings.legalBalls,
    bowlerId: bowler.id,
    bowlerName: bowler.name,
    strikerId: striker.id,
    strikerName: striker.name,
    nonStrikerId: nonStriker.id,
    runsBatter,
    runsExtras,
    extraType,
    isLegal,
    isFour,
    isSix,
    isWicket,
    dismissalType,
    dismissedPlayerId,
    fielderId,
    commentary,
    totalRunsAfter: innings.runs,
    wicketsAfter: innings.wickets,
    oversAfter: innings.oversText,
    shotAngleDeg,
    shotDistance,
    bowlingArm,
    bowlingPosition: chosenPosition,
    bowlingLine: chosenLine,
    deliveryLength: chosenLength,
    deliveryVariation: deliverySpec.id,
    deliveryVariationName: deliverySpec.name,
    executionQuality: Number(executedDelivery.executionQuality.toFixed(3)),
  };

  nextState.recentDeliveries = [...nextState.recentDeliveries.slice(-119), delivery];

  return { state: nextState, delivery };
}

function finalizeMatchOutcome(state: LiveMatchState, ctx: MatchEngineContext) {
  const i1 = state.innings1;
  const i2 = state.innings2!;
  const team1Name = FRANCHISE_BY_ID[i1.battingFranchiseId]?.name ?? i1.battingFranchiseId;
  const team2Name = FRANCHISE_BY_ID[i2.battingFranchiseId]?.name ?? i2.battingFranchiseId;

  if (i2.runs > i1.runs) {
    const wicketsLeft = 10 - i2.wickets;
    state.winnerFranchiseId = i2.battingFranchiseId;
    state.marginText = `${team2Name} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? '' : 's'}`;
  } else if (i1.runs > i2.runs) {
    const runDiff = i1.runs - i2.runs;
    state.winnerFranchiseId = i1.battingFranchiseId;
    state.marginText = `${team1Name} won by ${runDiff} run${runDiff === 1 ? '' : 's'}`;
  } else {
    // Super Over tiebreaker using seeded RNG
    const rng = new SeededRNG(`${state.seed}:superover`);
    const team1Power = ctx.homeSetup.xiPlayers.reduce((s, p) => s + p.overallRating, 0);
    const team2Power = ctx.awaySetup.xiPlayers.reduce((s, p) => s + p.overallRating, 0);
    const t1WinProb = team1Power / (team1Power + team2Power);
    const homeWinsSO = rng.next() < t1WinProb;
    state.winnerFranchiseId = homeWinsSO ? ctx.homeSetup.franchiseId : ctx.awaySetup.franchiseId;
    const winName = FRANCHISE_BY_ID[state.winnerFranchiseId]?.name ?? state.winnerFranchiseId;
    state.marginText = `${winName} won via Super Over (Match Tied at ${i1.runs})`;
  }

  // Calculate Player of the Match using balanced bat/bowl/field/all-round evaluation
  const potm = evaluatePlayerOfTheMatch(state, state.recentDeliveries || []);
  state.playerOfTheMatchId = potm?.playerId ?? null;
  state.playerOfTheMatch = potm ?? null;
  state.status = 'completed';
}

export function simulateOver(
  state: LiveMatchState,
  ctx: MatchEngineContext
): { state: LiveMatchState; deliveries: DeliveryRecord[] } {
  let curr = state;
  const deliveries: DeliveryRecord[] = [];
  const startInnings = curr.currentInnings;
  const startBalls =
    (startInnings === 1 ? curr.innings1 : curr.innings2!).legalBalls;
  const targetOverEnd = Math.floor(startBalls / 6) * 6 + 6;

  while (curr.status !== 'completed' && curr.currentInnings === startInnings) {
    const activeInn = curr.currentInnings === 1 ? curr.innings1 : curr.innings2!;
    if (activeInn.legalBalls >= targetOverEnd) break;
    const res = simulateNextBall(curr, ctx);
    curr = res.state;
    deliveries.push(res.delivery);
  }
  return { state: curr, deliveries };
}

export function simulateInnings(
  state: LiveMatchState,
  ctx: MatchEngineContext
): { state: LiveMatchState; deliveries: DeliveryRecord[] } {
  let curr = state;
  const deliveries: DeliveryRecord[] = [];
  const startInnings = curr.currentInnings;

  while (curr.status !== 'completed' && curr.currentInnings === startInnings) {
    const res = simulateNextBall(curr, ctx);
    curr = res.state;
    deliveries.push(res.delivery);
  }
  return { state: curr, deliveries };
}

export function simulateFullMatch(
  state: LiveMatchState,
  ctx: MatchEngineContext
): { state: LiveMatchState; deliveries: DeliveryRecord[] } {
  let curr = state;
  const deliveries: DeliveryRecord[] = [];
  while (curr.status !== 'completed') {
    const res = simulateNextBall(curr, ctx);
    curr = res.state;
    deliveries.push(res.delivery);
  }
  return { state: curr, deliveries };
}
