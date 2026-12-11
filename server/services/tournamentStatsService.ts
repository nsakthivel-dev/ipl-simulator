import { eq, and, asc, desc, inArray } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  battingScorecards,
  bowlingScorecards,
  deliveries,
  fieldingEvents,
  fixtures,
  leagues,
  matches,
  partnerships,
  players,
  playerSeasonStats,
  pointsTables,
  seasonHistory,
  innings as inningsTable,
} from '../db/schema.js';
import { FRANCHISE_BY_ID } from '../../shared/franchises.js';

function formatOversFromBalls(balls: number): string {
  const ov = Math.floor(balls / 6);
  const rem = balls % 6;
  return `${ov}.${rem}`;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export async function getTournamentStatisticsCentre(leagueId: string) {
  const db = await getDb();

  const [league] = await db.select().from(leagues).where(eq(leagues.id, leagueId));
  if (!league) return null;

  const [historyRow] = await db
    .select()
    .from(seasonHistory)
    .where(eq(seasonHistory.leagueId, leagueId));

  const fixtureRows = await db
    .select()
    .from(fixtures)
    .where(eq(fixtures.leagueId, leagueId))
    .orderBy(asc(fixtures.matchNumber));

  const completedFixtures = fixtureRows.filter((f) => f.status.toUpperCase() === 'COMPLETED');
  const completedMatchIds = completedFixtures
    .map((f) => f.matchId)
    .filter((id): id is string => Boolean(id));

  const statRows = await db
    .select({
      stat: playerSeasonStats,
      player: players,
    })
    .from(playerSeasonStats)
    .innerJoin(players, eq(playerSeasonStats.playerId, players.id))
    .where(eq(playerSeasonStats.leagueId, leagueId));

  const pointsRows = await db
    .select()
    .from(pointsTables)
    .where(eq(pointsTables.leagueId, leagueId));

  const matchRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(matches)
          .where(inArray(matches.id, completedMatchIds))
          .orderBy(desc(matches.completedAt))
      : [];

  const inningsRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(inningsTable)
          .where(inArray(inningsTable.matchId, completedMatchIds))
      : [];

  const batCardRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(battingScorecards)
          .where(inArray(battingScorecards.matchId, completedMatchIds))
      : [];

  const bowlCardRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(bowlingScorecards)
          .where(inArray(bowlingScorecards.matchId, completedMatchIds))
      : [];

  const partnershipRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(partnerships)
          .where(inArray(partnerships.matchId, completedMatchIds))
      : [];

  const fieldingRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(fieldingEvents)
          .where(inArray(fieldingEvents.matchId, completedMatchIds))
      : [];

  const deliveryRows =
    completedMatchIds.length > 0
      ? await db
          .select()
          .from(deliveries)
          .where(inArray(deliveries.matchId, completedMatchIds))
          .orderBy(asc(deliveries.matchId), asc(deliveries.inningsNumber), asc(deliveries.sequence))
      : [];

  const playerMap = new Map(statRows.map((r) => [r.player.id, r.player]));
  const franchiseByPlayerId = new Map(statRows.map((r) => [r.player.id, r.stat.franchiseId]));
  const fixtureByMatchId = new Map(
    completedFixtures.filter((f) => f.matchId).map((f) => [f.matchId!, f])
  );
  const matchById = new Map(matchRows.map((m) => [m.id, m]));

  // Count any historical caught wickets where fielderId was missing (honest accounting, never fabricated)
  const incompleteHistoricalCatches = deliveryRows.filter(
    (d) =>
      d.isWicket &&
      (d.dismissalType === 'Caught' || d.dismissalType === 'Caught & Bowled') &&
      !d.fielderId
  ).length;

  // Compute authoritative per-player enriched stats
  const allPlayers = statRows.map(({ stat, player }) => {
    const dismissals = Math.max(0, stat.inningsBatted - stat.notOuts);
    const battingAverage =
      dismissals > 0 ? round2(stat.runs / dismissals) : stat.runs > 0 ? null : null;
    const strikeRate =
      stat.ballsFaced > 0 ? round2((stat.runs / stat.ballsFaced) * 100) : null;
    const bowlingAverage =
      stat.wickets > 0 ? round2(stat.runsConceded / stat.wickets) : null;
    const economy =
      stat.ballsBowled > 0 ? round2((stat.runsConceded / stat.ballsBowled) * 6) : null;
    const bowlingStrikeRate =
      stat.wickets > 0 ? round2(stat.ballsBowled / stat.wickets) : null;

    const battingPoints = round2(stat.runs * 0.5 + stat.fours * 1 + stat.sixes * 2);
    const bowlingPoints = round2(stat.wickets * 18);
    const fieldingPoints = round2(
      stat.catches * 4 + stat.stumpings * 5 + stat.runOuts * 5
    );
    const computedMvp = round2(battingPoints + bowlingPoints + fieldingPoints);
    const mvpPoints = stat.mvpPoints > 0 ? stat.mvpPoints : computedMvp;
    const totalFieldingDismissals = stat.catches + stat.stumpings + stat.runOuts;

    return {
      playerId: player.id,
      name: player.name,
      role: player.role,
      nationality: player.nationality,
      isOverseas: player.isOverseas,
      portraitUrl: player.portraitUrl,
      franchiseId: stat.franchiseId,
      franchiseCode: FRANCHISE_BY_ID[stat.franchiseId]?.code || stat.franchiseId,
      matches: stat.matches,
      inningsBatted: stat.inningsBatted,
      runs: stat.runs,
      ballsFaced: stat.ballsFaced,
      notOuts: stat.notOuts,
      highestScore: stat.highestScore,
      battingAverage,
      strikeRate,
      fours: stat.fours,
      sixes: stat.sixes,
      fifties: stat.fifties,
      hundreds: stat.hundreds,
      ducks: stat.ducks,
      ballsBowled: stat.ballsBowled,
      overs: formatOversFromBalls(stat.ballsBowled),
      maidens: stat.maidens,
      runsConceded: stat.runsConceded,
      wickets: stat.wickets,
      dotBalls: stat.dotBalls,
      foursConceded: stat.foursConceded,
      sixesConceded: stat.sixesConceded,
      economy,
      bowlingAverage,
      bowlingStrikeRate,
      bestBowlingWickets: stat.bestBowlingWickets,
      bestBowlingRuns: stat.bestBowlingRuns,
      bestBowlingText:
        stat.bestBowlingWickets > 0
          ? `${stat.bestBowlingWickets}/${stat.bestBowlingRuns}`
          : '-',
      fourWickets: stat.fourWickets,
      fiveWickets: stat.fiveWickets,
      catches: stat.catches,
      caughtAndBowled: stat.caughtAndBowled,
      stumpings: stat.stumpings,
      runOuts: stat.runOuts,
      directHitRunOuts: stat.directHitRunOuts,
      totalFieldingDismissals,
      potmAwards: stat.potmAwards,
      battingPoints,
      bowlingPoints,
      fieldingPoints,
      mvpPoints,
    };
  });

  // Overview aggregates from persisted match/innings/fielding records
  const totalRuns = inningsRows.reduce((s, i) => s + i.runs, 0);
  const totalWickets = inningsRows.reduce((s, i) => s + i.wickets, 0);
  const totalFours = batCardRows.reduce((s, b) => s + b.fours, 0);
  const totalSixes = batCardRows.reduce((s, b) => s + b.sixes, 0);
  const totalCatches = fieldingRows.filter(
    (f) => f.eventType === 'CATCH' || f.eventType === 'CAUGHT_AND_BOWLED'
  ).length;
  const totalStumpings = fieldingRows.filter((f) => f.eventType === 'STUMPING').length;
  const totalRunOuts = fieldingRows.filter(
    (f) => f.eventType === 'RUN_OUT' || f.eventType === 'DIRECT_HIT_RUN_OUT'
  ).length;
  const totalCenturies = batCardRows.filter((b) => b.runs >= 100).length;
  const totalHalfCenturies = batCardRows.filter((b) => b.runs >= 50 && b.runs < 100).length;

  // Team innings records
  const sortedTeamHigh = [...inningsRows].sort((a, b) => b.runs - a.runs || a.wickets - b.wickets);
  const sortedTeamLow = [...inningsRows]
    .filter((i) => i.completed && (i.wickets >= 10 || i.legalBalls >= 120))
    .sort((a, b) => a.runs - b.runs);

  const inningsByMatch = new Map<string, typeof inningsRows>();
  for (const inn of inningsRows) {
    const arr = inningsByMatch.get(inn.matchId) ?? [];
    arr.push(inn);
    inningsByMatch.set(inn.matchId, arr);
  }

  // Successful chases & match highlights
  const successfulChases: Array<{
    matchId: string;
    fixtureId: string;
    franchiseId: string;
    opponentFranchiseId: string;
    runs: number;
    wickets: number;
    target: number;
    overs: string;
  }> = [];

  const matchSummaries: Array<{
    matchId: string;
    fixtureId: string;
    matchNumber: number;
    homeFranchiseId: string;
    awayFranchiseId: string;
    winnerFranchiseId: string | null;
    marginText: string | null;
    totalRuns: number;
    inn1Runs: number;
    inn1Wickets: number;
    inn2Runs: number;
    inn2Wickets: number;
    winByRunsMargin: number | null;
    winByWicketsMargin: number | null;
  }> = [];

  for (const [mId, inns] of inningsByMatch.entries()) {
    const i1 = inns.find((i) => i.inningsNumber === 1);
    const i2 = inns.find((i) => i.inningsNumber === 2);
    const m = matchById.get(mId);
    const fx = fixtureByMatchId.get(mId);
    if (!i1 || !i2 || !m || !fx) continue;

    if (m.winnerFranchiseId === i2.battingFranchiseId && i2.runs > i1.runs) {
      successfulChases.push({
        matchId: mId,
        fixtureId: fx.id,
        franchiseId: i2.battingFranchiseId,
        opponentFranchiseId: i1.battingFranchiseId,
        runs: i2.runs,
        wickets: i2.wickets,
        target: i1.runs + 1,
        overs: formatOversFromBalls(i2.legalBalls),
      });
    }

    const winByRunsMargin =
      m.winnerFranchiseId === i1.battingFranchiseId ? Math.max(0, i1.runs - i2.runs) : null;
    const winByWicketsMargin =
      m.winnerFranchiseId === i2.battingFranchiseId ? Math.max(1, 10 - i2.wickets) : null;

    matchSummaries.push({
      matchId: mId,
      fixtureId: fx.id,
      matchNumber: fx.matchNumber,
      homeFranchiseId: fx.homeFranchiseId || '',
      awayFranchiseId: fx.awayFranchiseId || '',
      winnerFranchiseId: m.winnerFranchiseId,
      marginText: m.marginText,
      totalRuns: i1.runs + i2.runs,
      inn1Runs: i1.runs,
      inn1Wickets: i1.wickets,
      inn2Runs: i2.runs,
      inn2Wickets: i2.wickets,
      winByRunsMargin,
      winByWicketsMargin,
    });
  }

  successfulChases.sort((a, b) => b.runs - a.runs);
  const highestTeamScoreInn = sortedTeamHigh[0] || null;
  const lowestTeamScoreInn = sortedTeamLow[0] || null;
  const highestChase = successfulChases[0] || null;

  // Fastest fifties & fastest centuries from ball-by-ball deliveries
  const fastestFifties: Array<{
    playerId: string;
    name: string;
    franchiseId: string;
    balls: number;
    runs: number;
    matchId: string;
    fixtureId: string;
  }> = [];
  const fastestCenturies: typeof fastestFifties = [];

  const batterDeliveries = new Map<string, { runs: number; balls: number; hit50: number | null; hit100: number | null; matchId: string; playerId: string }>();
  for (const d of deliveryRows) {
    const key = `${d.matchId}:${d.inningsNumber}:${d.strikerId}`;
    const st = batterDeliveries.get(key) ?? {
      runs: 0,
      balls: 0,
      hit50: null,
      hit100: null,
      matchId: d.matchId,
      playerId: d.strikerId,
    };
    const countsBall = d.extraType !== 'Wide';
    if (countsBall) st.balls += 1;
    st.runs += d.runsBatter;
    if (st.hit50 === null && st.runs >= 50) st.hit50 = st.balls;
    if (st.hit100 === null && st.runs >= 100) st.hit100 = st.balls;
    batterDeliveries.set(key, st);
  }
  for (const st of batterDeliveries.values()) {
    const pl = playerMap.get(st.playerId);
    const fx = fixtureByMatchId.get(st.matchId);
    const fId = franchiseByPlayerId.get(st.playerId) || '';
    if (!pl || !fx) continue;
    if (st.hit50 !== null) {
      fastestFifties.push({
        playerId: st.playerId,
        name: pl.name,
        franchiseId: fId,
        balls: st.hit50,
        runs: st.runs,
        matchId: st.matchId,
        fixtureId: fx.id,
      });
    }
    if (st.hit100 !== null) {
      fastestCenturies.push({
        playerId: st.playerId,
        name: pl.name,
        franchiseId: fId,
        balls: st.hit100,
        runs: st.runs,
        matchId: st.matchId,
        fixtureId: fx.id,
      });
    }
  }
  fastestFifties.sort((a, b) => a.balls - b.balls || b.runs - a.runs);
  fastestCenturies.sort((a, b) => a.balls - b.balls || b.runs - a.runs);

  // Qualification thresholds scale fairly with completed match count
  const minInnsForBatAvg = completedMatchIds.length >= 10 ? 3 : completedMatchIds.length >= 3 ? 2 : 1;
  const minBallsForBatSR = completedMatchIds.length >= 10 ? 30 : completedMatchIds.length >= 3 ? 15 : 6;
  const minWktsForBowlRate = completedMatchIds.length >= 10 ? 3 : 1;
  const minBallsForEcon = completedMatchIds.length >= 10 ? 36 : completedMatchIds.length >= 3 ? 18 : 6;

  // Individual innings records
  const highestIndividualScores = [...batCardRows]
    .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
    .slice(0, 10)
    .map((b) => {
      const pl = playerMap.get(b.playerId);
      const fx = fixtureByMatchId.get(b.matchId);
      const opponent = fx
        ? fx.homeFranchiseId === b.franchiseId
          ? fx.awayFranchiseId
          : fx.homeFranchiseId
        : '';
      return {
        playerId: b.playerId,
        name: pl?.name || b.playerId,
        portraitUrl: pl?.portraitUrl || '',
        franchiseId: b.franchiseId,
        opponentFranchiseId: opponent,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        isOut: b.isOut,
        strikeRate: b.balls > 0 ? round2((b.runs / b.balls) * 100) : 0,
        matchId: b.matchId,
        fixtureId: fx?.id || '',
      };
    });

  const bestBowlingFiguresList = [...bowlCardRows]
    .filter((b) => b.ballsBowled > 0)
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
    .slice(0, 10)
    .map((b) => {
      const pl = playerMap.get(b.playerId);
      const fx = fixtureByMatchId.get(b.matchId);
      const opponent = fx
        ? fx.homeFranchiseId === b.franchiseId
          ? fx.awayFranchiseId
          : fx.homeFranchiseId
        : '';
      return {
        playerId: b.playerId,
        name: pl?.name || b.playerId,
        portraitUrl: pl?.portraitUrl || '',
        franchiseId: b.franchiseId,
        opponentFranchiseId: opponent,
        wickets: b.wickets,
        runsConceded: b.runsConceded,
        overs: formatOversFromBalls(b.ballsBowled),
        maidens: b.maidens,
        economy: round2((b.runsConceded / Math.max(1, b.ballsBowled)) * 6),
        matchId: b.matchId,
        fixtureId: fx?.id || '',
      };
    });

  const highestPartnerships = [...partnershipRows]
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 5)
    .map((p) => ({
      matchId: p.matchId,
      fixtureId: fixtureByMatchId.get(p.matchId)?.id || '',
      wicketNumber: p.wicketNumber,
      batter1Name: playerMap.get(p.batter1Id)?.name || p.batter1Id,
      batter2Name: playerMap.get(p.batter2Id)?.name || p.batter2Id,
      runs: p.runs,
      balls: p.balls,
    }));

  // Franchise Performance Centre
  const catchesByFranchise = new Map<string, number>();
  for (const fe of fieldingRows) {
    if (fe.eventType !== 'CATCH' && fe.eventType !== 'CAUGHT_AND_BOWLED') continue;
    const fid = franchiseByPlayerId.get(fe.fielderPlayerId);
    if (fid) catchesByFranchise.set(fid, (catchesByFranchise.get(fid) ?? 0) + 1);
  }

  const franchisePerformance = pointsRows
    .map((pt) => {
      const fr = FRANCHISE_BY_ID[pt.franchiseId];
      const fBatInns = inningsRows.filter((i) => i.battingFranchiseId === pt.franchiseId);
      const fBowlInns = inningsRows.filter((i) => i.bowlingFranchiseId === pt.franchiseId);
      const runsScored = fBatInns.reduce((s, i) => s + i.runs, 0);
      const ballsFaced = fBatInns.reduce((s, i) => s + i.legalBalls, 0);
      const wicketsTaken = fBowlInns.reduce((s, i) => s + i.wickets, 0);
      const highestScore = fBatInns.reduce((m, i) => Math.max(m, i.runs), 0);
      const completedBat = fBatInns.filter((i) => i.completed);
      const lowestScore =
        completedBat.length > 0
          ? completedBat.reduce((m, i) => Math.min(m, i.runs), Infinity)
          : 0;
      const fPlayers = allPlayers.filter((p) => p.franchiseId === pt.franchiseId);
      const bestBatter = [...fPlayers].sort((a, b) => b.runs - a.runs)[0] || null;
      const bestBowler = [...fPlayers].sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99))[0] || null;

      return {
        franchiseId: pt.franchiseId,
        code: fr?.code || pt.franchiseId,
        name: fr?.name || pt.franchiseId,
        primaryColor: fr?.primaryColor || '#38bdf8',
        matches: pt.played,
        won: pt.won,
        lost: pt.lost,
        tied: pt.tied,
        noResult: pt.noResult,
        points: pt.points,
        winPct: pt.played > 0 ? round2((pt.won / pt.played) * 100) : 0,
        runsScored,
        wicketsTaken,
        avgRunRate: ballsFaced > 0 ? round2((runsScored / ballsFaced) * 6) : 0,
        nrr: round2(pt.nrr),
        highestScore,
        lowestScore: lowestScore === Infinity ? 0 : lowestScore,
        totalCatches: catchesByFranchise.get(pt.franchiseId) ?? 0,
        bestBatter: bestBatter && bestBatter.runs > 0 ? { playerId: bestBatter.playerId, name: bestBatter.name, runs: bestBatter.runs } : null,
        bestBowler: bestBowler && bestBowler.wickets > 0 ? { playerId: bestBowler.playerId, name: bestBowler.name, wickets: bestBowler.wickets } : null,
      };
    })
    .sort((a, b) => b.points - a.points || b.nrr - a.nrr);

  // Recent form from last 5 completed matches
  const recentMatchIds = matchRows.slice(0, 5).map((m) => m.id);
  const recentBatTop = batCardRows
    .filter((b) => recentMatchIds.includes(b.matchId) && b.runs >= 30)
    .sort((a, b) => b.runs - a.runs)
    .slice(0, 5)
    .map((b) => ({
      playerId: b.playerId,
      name: playerMap.get(b.playerId)?.name || b.playerId,
      franchiseId: b.franchiseId,
      runs: b.runs,
      balls: b.balls,
      fixtureId: fixtureByMatchId.get(b.matchId)?.id || '',
    }));

  const recentBowlTop = bowlCardRows
    .filter((b) => recentMatchIds.includes(b.matchId) && b.wickets >= 2)
    .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
    .slice(0, 5)
    .map((b) => ({
      playerId: b.playerId,
      name: playerMap.get(b.playerId)?.name || b.playerId,
      franchiseId: b.franchiseId,
      wickets: b.wickets,
      runsConceded: b.runsConceded,
      overs: formatOversFromBalls(b.ballsBowled),
      fixtureId: fixtureByMatchId.get(b.matchId)?.id || '',
    }));

  const recentFieldTop = Array.from(
    fieldingRows
      .filter((f) => recentMatchIds.includes(f.matchId))
      .reduce((acc, f) => {
        const cur = acc.get(f.fielderPlayerId) ?? { catches: 0, dismissals: 0, fixtureId: fixtureByMatchId.get(f.matchId)?.id || '' };
        if (f.eventType === 'CATCH' || f.eventType === 'CAUGHT_AND_BOWLED') cur.catches += 1;
        cur.dismissals += 1;
        acc.set(f.fielderPlayerId, cur);
        return acc;
      }, new Map<string, { catches: number; dismissals: number; fixtureId: string }>())
      .entries()
  )
    .sort((a, b) => b[1].dismissals - a[1].dismissals || b[1].catches - a[1].catches)
    .slice(0, 5)
    .map(([pid, info]) => ({
      playerId: pid,
      name: playerMap.get(pid)?.name || pid,
      franchiseId: franchiseByPlayerId.get(pid) || '',
      catches: info.catches,
      dismissals: info.dismissals,
      fixtureId: info.fixtureId,
    }));

  const sortedByMvp = [...allPlayers].filter((p) => p.matches > 0).sort((a, b) => b.mvpPoints - a.mvpPoints);
  const sortedByRuns = [...allPlayers].filter((p) => p.runs > 0).sort((a, b) => b.runs - a.runs);
  const sortedByWkts = [...allPlayers].filter((p) => p.wickets > 0).sort((a, b) => b.wickets - a.wickets || (a.economy ?? 99) - (b.economy ?? 99));
  const sortedBySixes = [...allPlayers].filter((p) => p.sixes > 0).sort((a, b) => b.sixes - a.sixes || b.runs - a.runs);

  return {
    hero: {
      leagueId: league.id,
      leagueName: league.name,
      seasonName: league.seasonName,
      status: league.status,
      mode: league.mode,
      totalTeams: pointsRows.length || 10,
      totalMatches: fixtureRows.length,
      matchesCompleted: completedFixtures.length,
      matchesRemaining: Math.max(0, fixtureRows.length - completedFixtures.length),
      progressPercent:
        fixtureRows.length > 0
          ? Math.round((completedFixtures.length / fixtureRows.length) * 100)
          : 0,
      championFranchiseId: historyRow?.championFranchiseId || null,
      runnerUpFranchiseId: historyRow?.runnerUpFranchiseId || null,
      incompleteHistoricalCatches,
    },
    overview: {
      matchesPlayed: completedFixtures.length,
      totalRuns,
      totalWickets,
      totalSixes,
      totalFours,
      totalCatches,
      totalStumpings,
      totalRunOuts,
      totalCenturies,
      totalHalfCenturies,
      highestTeamScore: highestTeamScoreInn
        ? {
            franchiseId: highestTeamScoreInn.battingFranchiseId,
            runs: highestTeamScoreInn.runs,
            wickets: highestTeamScoreInn.wickets,
            overs: formatOversFromBalls(highestTeamScoreInn.legalBalls),
            fixtureId: fixtureByMatchId.get(highestTeamScoreInn.matchId)?.id || '',
          }
        : null,
      highestSuccessfulChase: highestChase,
    },
    leaders: {
      orangeCap: sortedByRuns.slice(0, 5),
      purpleCap: sortedByWkts.slice(0, 5),
      mvp: sortedByMvp.slice(0, 5),
      mostSixes: sortedBySixes.slice(0, 5),
    },
    battingRecords: {
      mostRuns: sortedByRuns.slice(0, 10),
      highestIndividualScores,
      bestAverage: [...allPlayers]
        .filter((p) => p.inningsBatted >= minInnsForBatAvg && p.battingAverage !== null)
        .sort((a, b) => (b.battingAverage ?? 0) - (a.battingAverage ?? 0))
        .slice(0, 10),
      bestStrikeRate: [...allPlayers]
        .filter((p) => p.ballsFaced >= minBallsForBatSR && p.strikeRate !== null)
        .sort((a, b) => (b.strikeRate ?? 0) - (a.strikeRate ?? 0))
        .slice(0, 10),
      mostFours: [...allPlayers].filter((p) => p.fours > 0).sort((a, b) => b.fours - a.fours).slice(0, 10),
      mostSixes: sortedBySixes.slice(0, 10),
      mostHundreds: [...allPlayers].filter((p) => p.hundreds > 0).sort((a, b) => b.hundreds - a.hundreds).slice(0, 10),
      mostFifties: [...allPlayers].filter((p) => p.fifties > 0).sort((a, b) => b.fifties - a.fifties).slice(0, 10),
      fastestFifties: fastestFifties.slice(0, 10),
      fastestCenturies: fastestCenturies.slice(0, 10),
      qualification: { minInnsForBatAvg, minBallsForBatSR },
    },
    bowlingRecords: {
      mostWickets: sortedByWkts.slice(0, 10),
      bestBowlingFigures: bestBowlingFiguresList,
      bestAverage: [...allPlayers]
        .filter((p) => p.wickets >= minWktsForBowlRate && p.bowlingAverage !== null)
        .sort((a, b) => (a.bowlingAverage ?? 999) - (b.bowlingAverage ?? 999))
        .slice(0, 10),
      bestEconomy: [...allPlayers]
        .filter((p) => p.ballsBowled >= minBallsForEcon && p.economy !== null)
        .sort((a, b) => (a.economy ?? 999) - (b.economy ?? 999))
        .slice(0, 10),
      bestStrikeRate: [...allPlayers]
        .filter((p) => p.wickets >= minWktsForBowlRate && p.bowlingStrikeRate !== null)
        .sort((a, b) => (a.bowlingStrikeRate ?? 999) - (b.bowlingStrikeRate ?? 999))
        .slice(0, 10),
      mostDotBalls: [...allPlayers].filter((p) => p.dotBalls > 0).sort((a, b) => b.dotBalls - a.dotBalls).slice(0, 10),
      mostMaidens: [...allPlayers].filter((p) => p.maidens > 0).sort((a, b) => b.maidens - a.maidens).slice(0, 10),
      mostFourWickets: [...allPlayers].filter((p) => p.fourWickets > 0).sort((a, b) => b.fourWickets - a.fourWickets).slice(0, 10),
      mostFiveWickets: [...allPlayers].filter((p) => p.fiveWickets > 0).sort((a, b) => b.fiveWickets - a.fiveWickets).slice(0, 10),
      qualification: { minWktsForBowlRate, minBallsForEcon },
    },
    fieldingRecords: {
      totalCatches,
      totalStumpings,
      totalRunOuts,
      mostCatches: [...allPlayers]
        .filter((p) => p.catches > 0)
        .sort((a, b) => b.catches - a.catches || b.caughtAndBowled - a.caughtAndBowled)
        .slice(0, 10),
      mostStumpings: [...allPlayers]
        .filter((p) => p.stumpings > 0)
        .sort((a, b) => b.stumpings - a.stumpings)
        .slice(0, 10),
      mostRunOuts: [...allPlayers]
        .filter((p) => p.runOuts > 0)
        .sort((a, b) => b.runOuts - a.runOuts)
        .slice(0, 10),
      mostDirectHitRunOuts: [...allPlayers]
        .filter((p) => p.directHitRunOuts > 0)
        .sort((a, b) => b.directHitRunOuts - a.directHitRunOuts)
        .slice(0, 10),
      bestFieldingContribution: [...allPlayers]
        .filter((p) => p.totalFieldingDismissals > 0)
        .sort((a, b) => b.totalFieldingDismissals - a.totalFieldingDismissals)
        .slice(0, 10),
      franchiseCatches: Array.from(catchesByFranchise.entries())
        .map(([franchiseId, catches]) => ({
          franchiseId,
          code: FRANCHISE_BY_ID[franchiseId]?.code || franchiseId,
          catches,
        }))
        .sort((a, b) => b.catches - a.catches),
    },
    mvpRankings: sortedByMvp.slice(0, 25),
    franchisePerformance,
    tournamentRecords: {
      highestTeamTotal: highestTeamScoreInn
        ? {
            franchiseId: highestTeamScoreInn.battingFranchiseId,
            runs: highestTeamScoreInn.runs,
            wickets: highestTeamScoreInn.wickets,
            overs: formatOversFromBalls(highestTeamScoreInn.legalBalls),
            fixtureId: fixtureByMatchId.get(highestTeamScoreInn.matchId)?.id || '',
          }
        : null,
      lowestTeamTotal: lowestTeamScoreInn
        ? {
            franchiseId: lowestTeamScoreInn.battingFranchiseId,
            runs: lowestTeamScoreInn.runs,
            wickets: lowestTeamScoreInn.wickets,
            overs: formatOversFromBalls(lowestTeamScoreInn.legalBalls),
            fixtureId: fixtureByMatchId.get(lowestTeamScoreInn.matchId)?.id || '',
          }
        : null,
      highestSuccessfulChase: highestChase,
      biggestVictoryByRuns:
        [...matchSummaries]
          .filter((m) => m.winByRunsMargin !== null)
          .sort((a, b) => (b.winByRunsMargin ?? 0) - (a.winByRunsMargin ?? 0))[0] || null,
      biggestVictoryByWickets:
        [...matchSummaries]
          .filter((m) => m.winByWicketsMargin !== null)
          .sort((a, b) => (b.winByWicketsMargin ?? 0) - (a.winByWicketsMargin ?? 0))[0] || null,
      highestInningsRunRate:
        [...inningsRows]
          .filter((i) => i.legalBalls >= 30)
          .sort((a, b) => b.runs / Math.max(1, b.legalBalls) - a.runs / Math.max(1, a.legalBalls))[0] || null,
      highestIndividualScore: highestIndividualScores[0] || null,
      bestBowlingFigures: bestBowlingFiguresList[0] || null,
      highestPartnership: highestPartnerships[0] || null,
      mostSixesInInnings:
        [...batCardRows].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0]
          ? (() => {
              const b = [...batCardRows].sort((a, b) => b.sixes - a.sixes || b.runs - a.runs)[0];
              return {
                playerId: b.playerId,
                name: playerMap.get(b.playerId)?.name || b.playerId,
                franchiseId: b.franchiseId,
                sixes: b.sixes,
                runs: b.runs,
                fixtureId: fixtureByMatchId.get(b.matchId)?.id || '',
              };
            })()
          : null,
    },
    matchHighlights: {
      highestScoringMatch: [...matchSummaries].sort((a, b) => b.totalRuns - a.totalRuns)[0] || null,
      closestFinish:
        [...matchSummaries]
          .filter((m) => m.winByRunsMargin !== null || m.winByWicketsMargin !== null)
          .sort((a, b) => {
            const scoreA = a.winByRunsMargin !== null ? a.winByRunsMargin : (a.winByWicketsMargin ?? 99) * 10;
            const scoreB = b.winByRunsMargin !== null ? b.winByRunsMargin : (b.winByWicketsMargin ?? 99) * 10;
            return scoreA - scoreB;
          })[0] || null,
      bestSuccessfulChase: highestChase,
      mostDominantVictory:
        [...matchSummaries]
          .filter((m) => m.winByRunsMargin !== null)
          .sort((a, b) => (b.winByRunsMargin ?? 0) - (a.winByRunsMargin ?? 0))[0] || null,
      highestIndividualInnings: highestIndividualScores[0] || null,
      bestBowlingPerformance: bestBowlingFiguresList[0] || null,
    },
    recentForm: {
      batting: recentBatTop,
      bowling: recentBowlTop,
      fielding: recentFieldTop,
    },
    allPlayers,
  };
}
