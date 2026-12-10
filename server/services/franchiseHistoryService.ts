import { eq, and, desc, asc, or, inArray } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  auctionGameIntegrations,
  auctionSquadImports,
  fixtures,
  leagueParticipants,
  leagues,
  matches,
  players,
  playerSeasonStats,
  pointsTables,
  seasonHistory,
  squadPlayers,
  squads,
} from '../db/schema.js';
import { FRANCHISE_BY_ID } from '../../shared/franchises.js';
import type { LiveMatchState } from '../../shared/types.js';

export type HallOfFameScope = 'all_time' | 'current_season';

const franchiseHistoryCache = new Map<string, { data: any; expiresAt: number }>();
const CACHE_TTL_MS = 60_000;

export function invalidateFranchiseHistoryCache(leagueId?: string) {
  if (!leagueId) {
    franchiseHistoryCache.clear();
    return;
  }
  for (const key of franchiseHistoryCache.keys()) {
    if (key.includes(`:${leagueId}:`) || key.includes(':all_time:')) {
      franchiseHistoryCache.delete(key);
    }
  }
}

export async function getFranchiseHallOfFame(params: {
  leagueId: string;
  franchiseId: string;
  scope?: HallOfFameScope;
  seasonLeagueId?: string;
  userId?: string;
}) {
  const db = await getDb();
  const scope: HallOfFameScope = params.scope === 'all_time' ? 'all_time' : 'current_season';
  const targetLeagueId = params.seasonLeagueId || (scope === 'current_season' ? params.leagueId : null);
  const effectiveStandingLeagueId = targetLeagueId || params.leagueId;

  // 1. Current league standing & season metadata
  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.id, effectiveStandingLeagueId));
  const seasonKey = leagueRow?.seasonName || effectiveStandingLeagueId;
  const cacheKey = `my-franchise:${effectiveStandingLeagueId}:${seasonKey}:${params.franchiseId}:${scope}:${params.userId ?? 'anon'}`;
  const cached = franchiseHistoryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let allowedLeagueIds: string[] | null = null;
  if (params.userId) {
    const userParts = await db
      .select({ leagueId: leagueParticipants.leagueId })
      .from(leagueParticipants)
      .where(eq(leagueParticipants.userId, params.userId));
    allowedLeagueIds = Array.from(new Set(userParts.map((p) => p.leagueId)));
    if (targetLeagueId && !allowedLeagueIds.includes(targetLeagueId)) {
      allowedLeagueIds = [];
    }
  }

  const ptRows = await db
    .select()
    .from(pointsTables)
    .where(eq(pointsTables.leagueId, effectiveStandingLeagueId));
  const sortedStandings = [...ptRows].sort((a, b) => b.points - a.points || b.nrr - a.nrr);
  const myStandingIdx = sortedStandings.findIndex((r) => r.franchiseId === params.franchiseId);
  const currentStanding =
    myStandingIdx >= 0
      ? {
          position: myStandingIdx + 1,
          played: sortedStandings[myStandingIdx].played,
          won: sortedStandings[myStandingIdx].won,
          lost: sortedStandings[myStandingIdx].lost,
          points: sortedStandings[myStandingIdx].points,
          nrr: sortedStandings[myStandingIdx].nrr,
        }
      : null;

  // 2. Most Expensive Auction Acquisitions (strictly PURCHASED with actual price > 0)
  const importQuery = await db
    .select({
      imp: auctionSquadImports,
      integ: auctionGameIntegrations,
      lg: leagues,
      pl: players,
    })
    .from(auctionSquadImports)
    .innerJoin(
      auctionGameIntegrations,
      eq(auctionSquadImports.integrationId, auctionGameIntegrations.id)
    )
    .innerJoin(leagues, eq(auctionGameIntegrations.cricketLeagueId, leagues.id))
    .leftJoin(players, eq(auctionSquadImports.playerId, players.id))
    .where(
      targetLeagueId
        ? and(
            eq(auctionSquadImports.franchiseId, params.franchiseId),
            eq(leagues.id, targetLeagueId)
          )
        : allowedLeagueIds && allowedLeagueIds.length > 0
        ? and(
            eq(auctionSquadImports.franchiseId, params.franchiseId),
            inArray(leagues.id, allowedLeagueIds)
          )
        : allowedLeagueIds
        ? and(eq(auctionSquadImports.franchiseId, params.franchiseId), eq(leagues.id, '__none__'))
        : eq(auctionSquadImports.franchiseId, params.franchiseId)
    );

  const [currentSq] = await db
    .select()
    .from(squads)
    .where(and(eq(squads.leagueId, params.leagueId), eq(squads.franchiseId, params.franchiseId)));
  const currentSquadRows = currentSq
    ? await db.select().from(squadPlayers).where(eq(squadPlayers.squadId, currentSq.id))
    : [];
  const currentSquadSet = new Set(currentSquadRows.map((r) => r.playerId));

  const expensiveMap = new Map<
    string,
    {
      playerId: string;
      name: string;
      role: string;
      nationality: string;
      portraitUrl: string | null;
      purchasePriceLakh: number;
      seasonName: string;
      leagueId: string;
      inCurrentSquad: boolean;
    }
  >();

  for (const row of importQuery) {
    if (row.imp.purchaseType !== 'PURCHASED' || row.imp.purchasePriceLakh <= 0) continue;
    const key = `${row.imp.playerId}:${row.lg.id}`;
    const existing = expensiveMap.get(key);
    if (!existing || row.imp.purchasePriceLakh > existing.purchasePriceLakh) {
      expensiveMap.set(key, {
        playerId: row.imp.playerId,
        name: row.pl?.name || row.imp.playerName,
        role: row.pl?.role || row.imp.playerRole,
        nationality: row.pl?.nationality || row.imp.nationality,
        portraitUrl: row.pl?.portraitUrl || null,
        purchasePriceLakh: row.imp.purchasePriceLakh,
        seasonName: row.lg.seasonName || row.lg.name,
        leagueId: row.lg.id,
        inCurrentSquad: currentSquadSet.has(row.imp.playerId),
      });
    }
  }

  const allExpensiveSignings = Array.from(expensiveMap.values()).sort(
    (a, b) => b.purchasePriceLakh - a.purchasePriceLakh || a.name.localeCompare(b.name)
  );

  // 3. Player Batting & Bowling Legends (aggregated from playerSeasonStats)
  const statRows = await db
    .select({ st: playerSeasonStats, pl: players })
    .from(playerSeasonStats)
    .innerJoin(players, eq(playerSeasonStats.playerId, players.id))
    .where(
      targetLeagueId
        ? and(
            eq(playerSeasonStats.franchiseId, params.franchiseId),
            eq(playerSeasonStats.leagueId, targetLeagueId)
          )
        : allowedLeagueIds && allowedLeagueIds.length > 0
        ? and(
            eq(playerSeasonStats.franchiseId, params.franchiseId),
            inArray(playerSeasonStats.leagueId, allowedLeagueIds)
          )
        : allowedLeagueIds
        ? and(eq(playerSeasonStats.franchiseId, params.franchiseId), eq(playerSeasonStats.leagueId, '__none__'))
        : eq(playerSeasonStats.franchiseId, params.franchiseId)
    );

  const aggByPlayer = new Map<
    string,
    {
      playerId: string;
      name: string;
      role: string;
      portraitUrl: string | null;
      matches: number;
      inningsBatted: number;
      runs: number;
      ballsFaced: number;
      notOuts: number;
      highestScore: number;
      fours: number;
      sixes: number;
      fifties: number;
      hundreds: number;
      ballsBowled: number;
      maidens: number;
      runsConceded: number;
      wickets: number;
      bestBowlingWickets: number;
      bestBowlingRuns: number;
      potmAwards: number;
      catches: number;
    }
  >();

  for (const { st, pl } of statRows) {
    const prev = aggByPlayer.get(pl.id) || {
      playerId: pl.id,
      name: pl.name,
      role: pl.role,
      portraitUrl: pl.portraitUrl,
      matches: 0,
      inningsBatted: 0,
      runs: 0,
      ballsFaced: 0,
      notOuts: 0,
      highestScore: 0,
      fours: 0,
      sixes: 0,
      fifties: 0,
      hundreds: 0,
      ballsBowled: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      bestBowlingWickets: 0,
      bestBowlingRuns: 0,
      potmAwards: 0,
      catches: 0,
    };

    prev.matches += st.matches;
    prev.inningsBatted += st.inningsBatted;
    prev.runs += st.runs;
    prev.ballsFaced += st.ballsFaced;
    prev.notOuts += st.notOuts;
    prev.highestScore = Math.max(prev.highestScore, st.highestScore);
    prev.fours += st.fours;
    prev.sixes += st.sixes;
    prev.fifties += st.fifties;
    prev.hundreds += st.hundreds;
    prev.ballsBowled += st.ballsBowled;
    prev.maidens += st.maidens;
    prev.runsConceded += st.runsConceded;
    prev.wickets += st.wickets;
    if (
      st.bestBowlingWickets > prev.bestBowlingWickets ||
      (st.bestBowlingWickets === prev.bestBowlingWickets &&
        st.bestBowlingWickets > 0 &&
        (prev.bestBowlingRuns === 0 || st.bestBowlingRuns < prev.bestBowlingRuns))
    ) {
      prev.bestBowlingWickets = st.bestBowlingWickets;
      prev.bestBowlingRuns = st.bestBowlingRuns;
    }
    prev.potmAwards += st.potmAwards;
    prev.catches += st.catches;
    aggByPlayer.set(pl.id, prev);
  }

  const allAgg = Array.from(aggByPlayer.values());
  const maxInnings = Math.max(0, ...allAgg.map((p) => p.inningsBatted));
  const minInningsQual = maxInnings >= 5 ? 3 : 1;

  const fullBattingLeaderboard = allAgg
    .filter((p) => p.inningsBatted >= minInningsQual && p.ballsFaced > 0)
    .map((p) => {
      const dismissals = Math.max(0, p.inningsBatted - p.notOuts);
      const average = dismissals > 0 ? Number((p.runs / dismissals).toFixed(2)) : p.runs;
      const strikeRate = p.ballsFaced > 0 ? Number(((p.runs * 100) / p.ballsFaced).toFixed(2)) : 0;
      return {
        playerId: p.playerId,
        name: p.name,
        role: p.role,
        portraitUrl: p.portraitUrl,
        matches: p.matches,
        innings: p.inningsBatted,
        runs: p.runs,
        average,
        strikeRate,
        highestScore: p.highestScore,
        notOuts: p.notOuts,
      };
    })
    .sort((a, b) => b.average - a.average || b.runs - a.runs || b.strikeRate - a.strikeRate);

  const maxBallsBowled = Math.max(0, ...allAgg.map((p) => p.ballsBowled));
  const minBallsQual = maxBallsBowled >= 36 ? 24 : 6;

  const fullBowlingLeaderboard = allAgg
    .filter((p) => p.ballsBowled >= minBallsQual)
    .map((p) => {
      const economy = Number(((p.runsConceded * 6) / p.ballsBowled).toFixed(2));
      const overs = `${Math.floor(p.ballsBowled / 6)}.${p.ballsBowled % 6}`;
      const bestFigures =
        p.bestBowlingWickets > 0 ? `${p.bestBowlingWickets}/${p.bestBowlingRuns}` : null;
      return {
        playerId: p.playerId,
        name: p.name,
        role: p.role,
        portraitUrl: p.portraitUrl,
        matches: p.matches,
        overs,
        ballsBowled: p.ballsBowled,
        wickets: p.wickets,
        runsConceded: p.runsConceded,
        economy,
        bestFigures,
      };
    })
    .sort((a, b) => a.economy - b.economy || b.wickets - a.wickets || b.ballsBowled - a.ballsBowled);

  // 4. Player Milestones
  const pickTop = <T extends { [k: string]: any }>(arr: T[], field: keyof T, min = 1) => {
    const valid = arr.filter((x) => Number(x[field]) >= min);
    if (valid.length === 0) return null;
    const best = [...valid].sort((a, b) => Number(b[field]) - Number(a[field]))[0];
    return {
      playerId: best.playerId as string,
      name: best.name as string,
      portraitUrl: best.portraitUrl as string | null,
      value: Number(best[field]),
    };
  };

  const playerMilestones = {
    mostRuns: pickTop(allAgg, 'runs'),
    mostWickets: pickTop(allAgg, 'wickets'),
    mostSixes: pickTop(allAgg, 'sixes'),
    mostFours: pickTop(allAgg, 'fours'),
    mostPotm: pickTop(allAgg, 'potmAwards'),
    mostCatches: pickTop(allAgg, 'catches'),
    bestBatting: pickTop(allAgg, 'highestScore'),
    bestBowling: (() => {
      const valid = allAgg.filter((x) => x.bestBowlingWickets > 0);
      if (valid.length === 0) return null;
      const best = [...valid].sort(
        (a, b) => b.bestBowlingWickets - a.bestBowlingWickets || a.bestBowlingRuns - b.bestBowlingRuns
      )[0];
      return {
        playerId: best.playerId,
        name: best.name,
        portraitUrl: best.portraitUrl,
        value: `${best.bestBowlingWickets}/${best.bestBowlingRuns}`,
      };
    })(),
  };

  // 5. Team Records from completed matches
  const completedFixtures = await db
    .select({ fx: fixtures, mt: matches })
    .from(fixtures)
    .innerJoin(matches, eq(fixtures.id, matches.fixtureId))
    .where(
      and(
        or(
          eq(fixtures.homeFranchiseId, params.franchiseId),
          eq(fixtures.awayFranchiseId, params.franchiseId)
        ),
        eq(matches.status, 'completed'),
        ...(targetLeagueId ? [eq(fixtures.leagueId, targetLeagueId)] : [])
      )
    )
    .orderBy(asc(fixtures.matchNumber));

  let highestTotal: { score: string; runs: number; vs: string } | null = null;
  let lowestTotal: { score: string; runs: number; vs: string } | null = null;
  let highestChase: { score: string; runs: number; vs: string } | null = null;
  let biggestWinRuns: { margin: number; text: string; vs: string } | null = null;
  let biggestWinWickets: { margin: number; text: string; vs: string } | null = null;
  let totalWins = 0;
  let currentStreak = 0;
  let longestStreak = 0;

  for (const { fx, mt } of completedFixtures) {
    const snap = mt.stateSnapshot as unknown as LiveMatchState | undefined;
    if (!snap) continue;
    const oppId =
      fx.homeFranchiseId === params.franchiseId ? fx.awayFranchiseId : fx.homeFranchiseId;
    const oppCode = oppId ? FRANCHISE_BY_ID[oppId]?.code || oppId : 'OPP';

    const myInnings = [snap.innings1, snap.innings2].find(
      (i) => i && i.battingFranchiseId === params.franchiseId
    );
    if (myInnings) {
      if (!highestTotal || myInnings.runs > highestTotal.runs) {
        highestTotal = {
          runs: myInnings.runs,
          score: `${myInnings.runs}/${myInnings.wickets}`,
          vs: oppCode,
        };
      }
      if (
        (myInnings.completed || myInnings.wickets === 10 || myInnings.legalBalls >= 120) &&
        (!lowestTotal || myInnings.runs < lowestTotal.runs)
      ) {
        lowestTotal = {
          runs: myInnings.runs,
          score: `${myInnings.runs}/${myInnings.wickets}`,
          vs: oppCode,
        };
      }
    }

    const won = mt.winnerFranchiseId === params.franchiseId;
    if (won) {
      totalWins += 1;
      currentStreak += 1;
      longestStreak = Math.max(longestStreak, currentStreak);

      if (snap.innings2 && snap.innings2.battingFranchiseId === params.franchiseId) {
        if (!highestChase || snap.innings2.runs > highestChase.runs) {
          highestChase = {
            runs: snap.innings2.runs,
            score: `${snap.innings2.runs}/${snap.innings2.wickets}`,
            vs: oppCode,
          };
        }
      }

      const mText = mt.marginText || '';
      const runMatch = mText.match(/by\s+(\d+)\s+run/i);
      if (runMatch) {
        const margin = Number(runMatch[1]);
        if (!biggestWinRuns || margin > biggestWinRuns.margin) {
          biggestWinRuns = { margin, text: `${margin} runs`, vs: oppCode };
        }
      }
      const wktMatch = mText.match(/by\s+(\d+)\s+wicket/i);
      if (wktMatch) {
        const margin = Number(wktMatch[1]);
        if (!biggestWinWickets || margin > biggestWinWickets.margin) {
          biggestWinWickets = { margin, text: `${margin} wickets`, vs: oppCode };
        }
      }
    } else {
      currentStreak = 0;
    }
  }

  // 6. Season-by-Season In-Game History & Trophy Cabinet
  const allTeamPoints = await db
    .select({ pt: pointsTables, lg: leagues })
    .from(pointsTables)
    .innerJoin(leagues, eq(pointsTables.leagueId, leagues.id))
    .where(
      allowedLeagueIds && allowedLeagueIds.length > 0
        ? and(eq(pointsTables.franchiseId, params.franchiseId), inArray(pointsTables.leagueId, allowedLeagueIds))
        : allowedLeagueIds
        ? and(eq(pointsTables.franchiseId, params.franchiseId), eq(pointsTables.leagueId, '__none__'))
        : eq(pointsTables.franchiseId, params.franchiseId)
    );

  const leagueIdsForTeam = allTeamPoints.map((r) => r.lg.id);
  const seasonHistRows =
    leagueIdsForTeam.length > 0
      ? await db
          .select()
          .from(seasonHistory)
          .where(inArray(seasonHistory.leagueId, leagueIdsForTeam))
      : [];
  const histByLeague = new Map(seasonHistRows.map((h) => [h.leagueId, h]));

  const seasonTimeline = allTeamPoints.map(({ pt, lg }) => {
    const sh = histByLeague.get(lg.id);
    const isChampion = sh?.championFranchiseId === params.franchiseId;
    const isRunnerUp = sh?.runnerUpFranchiseId === params.franchiseId;
    return {
      leagueId: lg.id,
      seasonName: lg.seasonName || lg.name,
      leagueName: lg.name,
      played: pt.played,
      won: pt.won,
      lost: pt.lost,
      points: pt.points,
      nrr: pt.nrr,
      isChampion,
      isRunnerUp,
      status: lg.status,
    };
  });

  const resultPayload = {
    franchiseId: params.franchiseId,
    scope,
    cacheKey,
    leagueName: leagueRow?.name || 'IPL Season',
    seasonName: leagueRow?.seasonName || 'TATA IPL',
    currentStanding,
    qualificationRules: {
      batting: `Min ${minInningsQual} ${minInningsQual === 1 ? 'innings' : 'innings'}`,
      bowling: `Min ${Math.floor(minBallsQual / 6)}.${minBallsQual % 6} overs`,
    },
    topExpensiveSignings: allExpensiveSignings.slice(0, 5),
    allExpensiveSignings,
    topBattingLegends: fullBattingLeaderboard.slice(0, 5),
    fullBattingLeaderboard,
    topBowlingLegends: fullBowlingLeaderboard.slice(0, 5),
    fullBowlingLeaderboard,
    teamRecords: {
      matchesPlayed: completedFixtures.length,
      totalWins,
      longestWinningStreak: longestStreak,
      highestTotal,
      lowestTotal,
      highestChase,
      biggestWinRuns,
      biggestWinWickets,
    },
    playerMilestones,
    achievements: {
      inGameTitles: seasonTimeline.filter((s) => s.isChampion).length,
      runnerUpFinishes: seasonTimeline.filter((s) => s.isRunnerUp).length,
      seasonsPlayed: seasonTimeline.length,
      seasonTimeline,
    },
  };
  franchiseHistoryCache.set(cacheKey, {
    data: resultPayload,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return resultPayload;
}
