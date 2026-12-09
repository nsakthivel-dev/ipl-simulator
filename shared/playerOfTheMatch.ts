import type { DeliveryRecord, InningsState, LiveMatchState } from './types.js';

export const POTM_WEIGHTS = {
  battingRunBase: 1.15,
  battingFourBonus: 0.8,
  battingSixBonus: 1.4,
  battingFiftyMilestone: 8,
  battingCenturyMilestone: 16,
  battingNotOutAnchor: 6,
  bowlingWicketBase: 24,
  bowlingThreeWicketBonus: 10,
  bowlingFourWicketBonus: 16,
  bowlingFiveWicketBonus: 24,
  bowlingDotBall: 0.7,
  bowlingMaiden: 6,
  allRoundSynergyBonus: 14,
  fieldingCatch: 8,
  fieldingRunOut: 10,
  fieldingStumping: 9,
  winnerMultiplier: 1.12,
  loserMultiplier: 0.92,
} as const;

export interface PlayerOfTheMatchSummary {
  playerId: string;
  name: string;
  franchiseId: string;
  role?: string;
  portraitUrl?: string | null;
  impactScore: number;
  summary: string;
  chips: string[];
  batting?: {
    runs: number;
    balls: number;
    fours: number;
    sixes: number;
    strikeRate: number;
    isOut: boolean;
  };
  bowling?: {
    overs: string;
    wickets: number;
    runsConceded: number;
    economy: number;
    dots: number;
    maidens: number;
  };
  fielding?: {
    catches: number;
    runOuts: number;
    stumpings: number;
  };
}

interface CandidateStats {
  playerId: string;
  name: string;
  franchiseId: string;
  battingScore: number;
  bowlingScore: number;
  fieldingScore: number;
  batting?: PlayerOfTheMatchSummary['batting'];
  bowling?: PlayerOfTheMatchSummary['bowling'];
  fielding: { catches: number; runOuts: number; stumpings: number };
}

function getOrInitCandidate(
  map: Map<string, CandidateStats>,
  playerId: string,
  name: string,
  franchiseId: string
): CandidateStats {
  const existing = map.get(playerId);
  if (existing) return existing;
  const created: CandidateStats = {
    playerId,
    name,
    franchiseId,
    battingScore: 0,
    bowlingScore: 0,
    fieldingScore: 0,
    fielding: { catches: 0, runOuts: 0, stumpings: 0 },
  };
  map.set(playerId, created);
  return created;
}

export function evaluatePlayerOfTheMatch(
  state: Pick<LiveMatchState, 'innings1' | 'innings2' | 'winnerFranchiseId'>,
  deliveries: DeliveryRecord[] = [],
  options: {
    forcedPlayerId?: string | null;
    playerMeta?: Record<string, { role?: string; portraitUrl?: string | null; name?: string; franchiseId?: string }>;
  } = {}
): PlayerOfTheMatchSummary | null {
  const inningsList = [state.innings1, state.innings2].filter((i): i is InningsState => Boolean(i));
  if (inningsList.length === 0) return null;

  const totalRuns = inningsList.reduce((s, i) => s + i.runs, 0);
  const totalBalls = inningsList.reduce((s, i) => s + Math.max(1, i.legalBalls), 0);
  const avgInningsRuns = totalRuns / inningsList.length;
  const matchRunRate = (totalRuns * 6) / Math.max(1, totalBalls);

  // Low-scoring pitch makes each run worth slightly more; high-scoring 200+ normalizes slightly
  const parFactor =
    avgInningsRuns > 0 && avgInningsRuns < 140
      ? Math.min(1.3, 150 / Math.max(85, avgInningsRuns))
      : avgInningsRuns > 195
        ? 0.92
        : 1.0;

  const candidates = new Map<string, CandidateStats>();

  for (const inn of inningsList) {
    const teamTotal = Math.max(1, inn.runs);

    for (const b of inn.battingCard) {
      const c = getOrInitCandidate(candidates, b.playerId, b.name, inn.battingFranchiseId);
      if (b.balls === 0 && b.runs === 0 && !b.isOut) continue;

      const baseRuns = b.runs * POTM_WEIGHTS.battingRunBase * parFactor;
      const boundaries = b.fours * POTM_WEIGHTS.battingFourBonus + b.sixes * POTM_WEIGHTS.battingSixBonus;
      const shareBonus = b.runs >= 20 ? (b.runs / teamTotal) * 18 : 0;
      const srDelta =
        b.balls >= 10 ? Math.max(-8, Math.min(18, (b.strikeRate - matchRunRate * (100 / 6)) * 0.2)) : 0;
      const milestone =
        b.runs >= 100
          ? POTM_WEIGHTS.battingCenturyMilestone
          : b.runs >= 50
            ? POTM_WEIGHTS.battingFiftyMilestone
            : 0;
      const anchor = !b.isOut && b.runs >= 25 ? POTM_WEIGHTS.battingNotOutAnchor : 0;

      c.battingScore += Math.max(0, baseRuns + boundaries + shareBonus + srDelta + milestone + anchor);
      c.batting = {
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        isOut: b.isOut,
      };
    }

    for (const bw of inn.bowlingCard) {
      if (bw.ballsBowled <= 0) continue;
      const c = getOrInitCandidate(candidates, bw.playerId, bw.name, inn.bowlingFranchiseId);
      const oversFloat = bw.ballsBowled / 6;

      const wicketScore = bw.wickets * POTM_WEIGHTS.bowlingWicketBase;
      const haulBonus =
        bw.wickets >= 5
          ? POTM_WEIGHTS.bowlingFiveWicketBonus
          : bw.wickets >= 4
            ? POTM_WEIGHTS.bowlingFourWicketBonus
            : bw.wickets >= 3
              ? POTM_WEIGHTS.bowlingThreeWicketBonus
              : 0;
      const econImpact =
        bw.ballsBowled >= 12
          ? Math.max(-10, Math.min(20, (matchRunRate - bw.economy) * oversFloat * 1.4))
          : 0;
      const dotScore = bw.dots * POTM_WEIGHTS.bowlingDotBall;
      const maidenScore = bw.maidens * POTM_WEIGHTS.bowlingMaiden;

      c.bowlingScore += Math.max(0, wicketScore + haulBonus + econImpact + dotScore + maidenScore);
      c.bowling = {
        overs: bw.overs,
        wickets: bw.wickets,
        runsConceded: bw.runsConceded,
        economy: bw.economy,
        dots: bw.dots,
        maidens: bw.maidens,
      };
    }
  }

  // Extract fielding contributions from deliveries without double-counting bowler wicket credit
  for (const d of deliveries) {
    if (!d.isWicket || !d.fielderId) continue;
    const inn = d.inningsNumber === 2 && state.innings2 ? state.innings2 : state.innings1;
    const fieldingFranchiseId = inn.bowlingFranchiseId;
    const metaName = options.playerMeta?.[d.fielderId]?.name;
    const cardMatch =
      inn.bowlingCard.find((x) => x.playerId === d.fielderId)?.name ||
      state.innings1.battingCard.find((x) => x.playerId === d.fielderId)?.name ||
      state.innings2?.battingCard.find((x) => x.playerId === d.fielderId)?.name;

    const resolvedName = metaName || cardMatch;
    if (!resolvedName) continue;

    const c = getOrInitCandidate(candidates, d.fielderId, resolvedName, fieldingFranchiseId);
    const dt = (d.dismissalType || '').toLowerCase();
    if (dt.includes('run out')) {
      c.fielding.runOuts += 1;
      c.fieldingScore += POTM_WEIGHTS.fieldingRunOut;
    } else if (dt.includes('stump')) {
      c.fielding.stumpings += 1;
      c.fieldingScore += POTM_WEIGHTS.fieldingStumping;
    } else if (dt.includes('caught') && d.fielderId !== d.bowlerId) {
      c.fielding.catches += 1;
      c.fieldingScore += POTM_WEIGHTS.fieldingCatch;
    }
  }

  if (candidates.size === 0) return null;

  const scoreCandidate = (c: CandidateStats): number => {
    const hasMeaningfulBat = (c.batting?.runs ?? 0) >= (avgInningsRuns < 140 ? 15 : 20);
    const hasMeaningfulBowl =
      (c.bowling?.wickets ?? 0) >= 2 ||
      ((c.bowling?.wickets ?? 0) >= 1 && (c.bowling?.economy ?? 99) <= 7.5);
    const allRoundBonus = hasMeaningfulBat && hasMeaningfulBowl ? POTM_WEIGHTS.allRoundSynergyBonus : 0;

    const raw = c.battingScore + c.bowlingScore + c.fieldingScore + allRoundBonus;
    const mult = !state.winnerFranchiseId
      ? 1.0
      : c.franchiseId === state.winnerFranchiseId
        ? POTM_WEIGHTS.winnerMultiplier
        : POTM_WEIGHTS.loserMultiplier;

    return Math.round(raw * mult * 100) / 100;
  };

  let winner: CandidateStats | null = null;
  let winnerScore = -1;

  if (options.forcedPlayerId && candidates.has(options.forcedPlayerId)) {
    winner = candidates.get(options.forcedPlayerId)!;
    winnerScore = scoreCandidate(winner);
  } else {
    for (const c of candidates.values()) {
      const sc = scoreCandidate(c);
      if (sc > winnerScore) {
        winnerScore = sc;
        winner = c;
      } else if (sc === winnerScore && winner) {
        const cIsWinnerTeam = c.franchiseId === state.winnerFranchiseId ? 1 : 0;
        const wIsWinnerTeam = winner.franchiseId === state.winnerFranchiseId ? 1 : 0;
        if (cIsWinnerTeam !== wIsWinnerTeam) {
          if (cIsWinnerTeam > wIsWinnerTeam) winner = c;
        } else {
          const cImpact = (c.bowling?.wickets ?? 0) * 20 + (c.batting?.runs ?? 0);
          const wImpact = (winner.bowling?.wickets ?? 0) * 20 + (winner.batting?.runs ?? 0);
          if (cImpact > wImpact || (cImpact === wImpact && c.playerId < winner.playerId)) {
            winner = c;
          }
        }
      }
    }
  }

  if (!winner || winnerScore <= 0) return null;

  const chips: string[] = [];
  let summary = '';

  const bat = winner.batting;
  const bowl = winner.bowling;
  const fld = winner.fielding;
  const hasFielding = fld.catches > 0 || fld.runOuts > 0 || fld.stumpings > 0;

  if (bat && (bat.runs > 0 || bat.balls > 0)) {
    chips.push(`${bat.runs} Runs`, `${bat.balls} Balls`, `${bat.fours} Fours`, `${bat.sixes} Sixes`);
  }
  if (bowl && (bowl.wickets > 0 || winner.bowlingScore >= winner.battingScore)) {
    chips.push(`${bowl.wickets}/${bowl.runsConceded} (${bowl.overs} ov)`, `Econ ${bowl.economy}`);
  }
  if (fld.catches > 0) chips.push(`${fld.catches} ${fld.catches === 1 ? 'Catch' : 'Catches'}`);
  if (fld.runOuts > 0) chips.push(`${fld.runOuts} ${fld.runOuts === 1 ? 'Run-out' : 'Run-outs'}`);
  if (fld.stumpings > 0) chips.push(`${fld.stumpings} ${fld.stumpings === 1 ? 'Stumping' : 'Stumpings'}`);

  const meaningfulBat = bat && bat.runs >= 15;
  const meaningfulBowl = bowl && bowl.wickets >= 1;

  if (meaningfulBat && meaningfulBowl && winner.battingScore >= 18 && winner.bowlingScore >= 18) {
    summary = `${bat.runs} runs (${bat.balls}b) & ${bowl.wickets}/${bowl.runsConceded} (${bowl.overs} ov)`;
  } else if (winner.fieldingScore > winner.battingScore && winner.fieldingScore > winner.bowlingScore && hasFielding) {
    const parts: string[] = [];
    if (fld.catches > 0) parts.push(`${fld.catches} ${fld.catches === 1 ? 'catch' : 'catches'}`);
    if (fld.runOuts > 0) parts.push(`${fld.runOuts} ${fld.runOuts === 1 ? 'run-out' : 'run-outs'}`);
    if (fld.stumpings > 0) parts.push(`${fld.stumpings} ${fld.stumpings === 1 ? 'stumping' : 'stumpings'}`);
    summary = parts.join(' + ');
  } else if (winner.bowlingScore > winner.battingScore && bowl) {
    summary = `${bowl.wickets} ${bowl.wickets === 1 ? 'wicket' : 'wickets'} for ${bowl.runsConceded} runs (${bowl.overs} ov)`;
  } else if (bat) {
    summary = `${bat.runs} runs off ${bat.balls} balls`;
  }

  const meta = options.playerMeta?.[winner.playerId];

  return {
    playerId: winner.playerId,
    name: meta?.name || winner.name,
    franchiseId: meta?.franchiseId || winner.franchiseId,
    role: meta?.role,
    portraitUrl: meta?.portraitUrl ?? null,
    impactScore: winnerScore,
    summary,
    chips,
    batting: bat,
    bowling: bowl,
    fielding: hasFielding ? fld : undefined,
  };
}
