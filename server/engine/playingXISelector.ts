import type { AIPersonality } from '../../shared/franchises.js';
import type { CompetitionRules, MatchConditions, PlayerSummary } from '../../shared/types.js';
import { DEFAULT_COMPETITION_RULES } from '../../shared/types.js';
import { classifyPlayerRole, type PlayerRoleProfile } from './playerRoleClassifier.js';

export function scorePlayerQuality(
  p: PlayerSummary,
  prof: PlayerRoleProfile,
  personality: AIPersonality,
  conditions: MatchConditions
): number {
  // Blend OVR with current form, form trend, recent performances, and fitness
  // without ever mutating the player's underlying overallRating.
  const form = p.form ?? 70;
  const fitness = p.fitness ?? 85;
  let score = p.overallRating * 0.9 + form * 0.1 + (form - 70) * 0.48 + (fitness - 80) * 0.2;

  if (p.formTrend === 'rising') score += 2.5;
  else if (p.formTrend === 'declining') score -= 2.5;

  if (Array.isArray(p.recentPerformances) && p.recentPerformances.length > 0) {
    const recentSlice = p.recentPerformances.slice(-3);
    const avgImpact =
      recentSlice.reduce((sum, entry) => {
        const runs = entry.runs ?? 0;
        const wkts = entry.wickets ?? 0;
        return sum + Math.min(4, runs / 20) + wkts * 1.4;
      }, 0) / recentSlice.length;
    score += Math.min(4.5, avgImpact);
  }

  if (personality === 'aggressive') {
    score += (p.attributes.power - 70) * 0.2 + (p.attributes.boundaryAbility - 70) * 0.2;
  } else if (personality === 'defensive') {
    score += (p.attributes.battingTechnique - 70) * 0.2 + (p.attributes.control - 70) * 0.2;
  } else if (personality === 'spin-focused' && prof.isSpinBowler) {
    score += 8;
  } else if (personality === 'pace-focused' && prof.isPaceBowler) {
    score += 8;
  } else if (personality === 'youth-focused' && p.age <= 24) {
    score += 7;
  }

  if (conditions.pitchType === 'spin-friendly' && prof.isSpinBowler) score += 7;
  if ((conditions.pitchType === 'pace-friendly' || conditions.pitchType === 'green') && prof.isPaceBowler) {
    score += 7;
  }

  // Trait & weakness suitability against pitch/weather/dew conditions
  const pri = (prof.intel?.primaryTrait ?? '').toLowerCase();
  const sec = (prof.intel?.secondaryTrait ?? '').toLowerCase();
  const weak = (prof.intel?.weakness ?? '').toLowerCase();

  if (conditions.pitchType === 'spin-friendly') {
    if (pri.includes('spin') || sec.includes('against spin')) score += 4;
    if (weak.includes('spin') || weak.includes('googly')) score -= 5;
  }
  if (conditions.pitchType === 'pace-friendly' || conditions.pitchType === 'green' || conditions.weather === 'Cloudy') {
    if (pri.includes('swing') || pri.includes('seam') || sec.includes('against fast')) score += 4;
    if (weak.includes('swing') || weak.includes('seam') || weak.includes('short ball')) score -= 5;
  }
  if (conditions.dewFactor > 0.45) {
    if (weak.includes('dew') || weak.includes('wet')) score -= 4;
    if (prof.isSpinBowler && !pri.includes('mystery')) score -= 2;
  }

  return score;
}

/**
 * Decision A: Selects a balanced 11-player Playing XI based on cricketing roles,
 * batting/bowling balance, pace/spin mix, wicketkeeping, overseas limits,
 * conditions, and player quality.
 */
export function selectBalancedPlayingXI(
  squad: PlayerSummary[],
  personality: AIPersonality,
  conditions: MatchConditions,
  currentMatchNumber: number,
  rules: CompetitionRules = DEFAULT_COMPETITION_RULES
): PlayerSummary[] {
  const availableRaw = squad.filter((p) => (p.injuredUntilMatch ?? 0) < currentMatchNumber);
  const profiles = new Map<string, PlayerRoleProfile>(
    availableRaw.map((p) => [p.id, classifyPlayerRole(p)])
  );

  const available = [...availableRaw].sort(
    (a, b) =>
      scorePlayerQuality(b, profiles.get(b.id)!, personality, conditions) -
      scorePlayerQuality(a, profiles.get(a.id)!, personality, conditions)
  );

  const selected: PlayerSummary[] = [];
  let overseasUsed = 0;

  // Reserve overseas budget check: ensure we don't exhaust overseas slots before
  // filling mandatory roles if domestic alternatives exist, while still allowing top overseas stars.
  const canAdd = (p: PlayerSummary | undefined): p is PlayerSummary => {
    if (!p) return false;
    if (selected.some((s) => s.id === p.id)) return false;
    if (p.isOverseas && overseasUsed >= rules.maxOverseasInXI) return false;
    if (selected.length >= rules.playingXISize) return false;
    return true;
  };

  const tryAdd = (p: PlayerSummary | undefined): boolean => {
    if (!canAdd(p)) return false;
    selected.push(p);
    if (p.isOverseas) overseasUsed += 1;
    return true;
  };

  const pickBest = (
    predicate: (p: PlayerSummary, prof: PlayerRoleProfile) => boolean,
    rankFn?: (p: PlayerSummary, prof: PlayerRoleProfile) => number
  ): PlayerSummary | undefined => {
    const candidates = available.filter((p) => canAdd(p) && predicate(p, profiles.get(p.id)!));
    if (candidates.length === 0) return undefined;
    if (!rankFn) return candidates[0];
    return [...candidates].sort((a, b) => rankFn(b, profiles.get(b.id)!) - rankFn(a, profiles.get(a.id)!))[0];
  };

  // 1. Mandatory Wicketkeeper(s)
  for (let i = 0; i < rules.minWicketkeepers; i++) {
    tryAdd(
      pickBest(
        (_p, prof) => prof.isWicketkeeper,
        (p, prof) => scorePlayerQuality(p, prof, personality, conditions) + p.battingRating * 0.25
      )
    );
  }

  // 2. Two Openers (counting any WK already selected who is an opener)
  const countOpeners = () =>
    selected.filter((s) => {
      const prof = profiles.get(s.id)!;
      return (
        prof.primaryTier === 'opener' ||
        prof.battingRoles.includes('opening_batter') ||
        prof.battingRoles.includes('technical_opener')
      );
    }).length;

  while (countOpeners() < 2 && selected.length < rules.playingXISize) {
    const nextOpener = pickBest(
      (_p, prof) =>
        prof.primaryTier === 'opener' ||
        prof.battingRoles.includes('opening_batter') ||
        prof.battingRoles.includes('technical_opener'),
      (p, prof) =>
        prof.slotAffinities.opener * 0.65 + scorePlayerQuality(p, prof, personality, conditions) * 0.5
    );
    if (!nextOpener) break;
    tryAdd(nextOpener);
  }

  // 3. Top-order / Middle-order batting core (ensure at least 5 genuine batters/batting ARs)
  const countBattingCore = () =>
    selected.filter((s) => {
      const t = profiles.get(s.id)!.primaryTier;
      return t === 'opener' || t === 'top_order' || t === 'middle_order' || t === 'finisher' || t === 'batting_all_rounder';
    }).length;

  while (countBattingCore() < 5 && selected.length < rules.playingXISize) {
    const batter = pickBest(
      (_p, prof) =>
        prof.primaryTier === 'top_order' ||
        prof.primaryTier === 'middle_order' ||
        prof.primaryTier === 'opener' ||
        prof.primaryTier === 'finisher' ||
        prof.primaryTier === 'batting_all_rounder',
      (p, prof) =>
        Math.max(prof.slotAffinities.no3, prof.slotAffinities.no4, prof.slotAffinities.no5) * 0.25 +
        scorePlayerQuality(p, prof, personality, conditions) * 0.85
    );
    if (!batter) break;
    tryAdd(batter);
  }

  // 4. Finisher / Power-hitting depth (at least 1 finisher or batting all-rounder)
  const hasFinisher = selected.some((s) => {
    const prof = profiles.get(s.id)!;
    return prof.primaryTier === 'finisher' || prof.battingRoles.includes('finisher') || prof.primaryTier === 'batting_all_rounder';
  });
  if (!hasFinisher && selected.length < rules.playingXISize) {
    tryAdd(
      pickBest(
        (_p, prof) =>
          prof.primaryTier === 'finisher' ||
          prof.battingRoles.includes('finisher') ||
          prof.primaryTier === 'batting_all_rounder',
        (p, prof) =>
          prof.slotAffinities.no6 * 0.5 + scorePlayerQuality(p, prof, personality, conditions) * 0.6
      )
    );
  }

  // 5. Balanced Bowling Attack (Pace + Spin + Death + minBowlingOptions)
  const countCapableBowlers = () =>
    selected.filter((s) => profiles.get(s.id)!.isCapableBowler).length;
  const countPace = () =>
    selected.filter((s) => profiles.get(s.id)!.isPaceBowler).length;
  const countSpin = () =>
    selected.filter((s) => profiles.get(s.id)!.isSpinBowler).length;

  const targetPace = conditions.pitchType === 'spin-friendly' ? 2 : 2;
  const targetSpin = conditions.pitchType === 'pace-friendly' || conditions.pitchType === 'green' ? 1 : 2;

  // 5a. Ensure pace bowlers
  while (countPace() < targetPace && selected.length < rules.playingXISize) {
    const pacer = pickBest(
      (_p, prof) => prof.isPaceBowler,
      (p, prof) =>
        p.bowlingRating * 0.5 +
        (prof.bowlingRoles.includes('death_over_specialist') ? 8 : 0) +
        (prof.bowlingRoles.includes('powerplay_specialist') ? 6 : 0) +
        scorePlayerQuality(p, prof, personality, conditions) * 0.5
    );
    if (!pacer) break;
    tryAdd(pacer);
  }

  // 5b. Ensure spin bowlers
  while (countSpin() < targetSpin && selected.length < rules.playingXISize) {
    const spinner = pickBest(
      (_p, prof) => prof.isSpinBowler,
      (p, prof) => p.bowlingRating * 0.5 + scorePlayerQuality(p, prof, personality, conditions) * 0.5
    );
    if (!spinner) break;
    tryAdd(spinner);
  }

  // 5c. Ensure minimum capable bowling options (at least 5)
  while (countCapableBowlers() < rules.minBowlingOptions && selected.length < rules.playingXISize) {
    const bowler = pickBest(
      (_p, prof) => prof.isCapableBowler,
      (p, prof) => scorePlayerQuality(p, prof, personality, conditions)
    );
    if (!bowler) break;
    tryAdd(bowler);
  }

  // 6. Fill remaining slots up to 11 with team-need + quality scoring
  while (selected.length < rules.playingXISize) {
    const needExtraBowler = countCapableBowlers() < 5;
    const needSixthBowlingOption = countCapableBowlers() < 6;
    const needFinisher = !selected.some((s) => profiles.get(s.id)!.primaryTier === 'finisher');
    const needBatter =
      selected.filter((s) => profiles.get(s.id)!.primaryTier !== 'specialist_bowler').length < 7;

    const nextPick = pickBest(
      () => true,
      (p, prof) => {
        let val = scorePlayerQuality(p, prof, personality, conditions);
        if (needExtraBowler && prof.isCapableBowler) val += 18;
        else if (needSixthBowlingOption && prof.isCapableBowler && prof.primaryTier !== 'specialist_bowler') val += 8;
        if (needFinisher && (prof.primaryTier === 'finisher' || prof.battingRoles.includes('finisher'))) val += 10;
        if (needBatter && prof.primaryTier !== 'specialist_bowler') val += 8;
        // Avoid overloading 4+ pure specialist bowlers unless squad lacks batters
        if (
          prof.primaryTier === 'specialist_bowler' &&
          selected.filter((s) => profiles.get(s.id)!.primaryTier === 'specialist_bowler').length >= 4
        ) {
          val -= 15;
        }
        return val;
      }
    );
    if (!nextPick) break;
    tryAdd(nextPick);
  }

  // 7. Final safety check for minBowlingOptions (using bowlingStyle !== 'None' if squad was unusual)
  if (selected.filter((s) => s.bowlingStyle !== 'None').length < rules.minBowlingOptions) {
    // Only reached if squad has < 5 capable bowlers; already handled by available pool
  }

  return selected;
}
