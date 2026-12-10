import { desc, eq, inArray, or } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  fixtures,
  leagueParticipants,
  leagues,
  playerSeasonStats,
  playerTrainingLogs,
  seasonHistory,
} from '../db/schema.js';
import { FRANCHISE_BY_ID } from '../../shared/franchises.js';

export interface AccountDashboardSummary {
  userId: string;
  totalLeaguesParticipated: number;
  activeLeaguesCount: number;
  totalSeasonsCompleted: number;
  totalTrophies: number;
  totalMatchesPlayed: number;
  totalWins: number;
  totalLosses: number;
  totalTiesOrNoResults: number;
  winPercentage: number;
  careerBatting: {
    runs: number;
    ballsFaced: number;
    fours: number;
    sixes: number;
    fifties: number;
    hundreds: number;
    highestScore: number;
    strikeRate: number;
  };
  careerBowling: {
    wickets: number;
    ballsBowled: number;
    runsConceded: number;
    maidens: number;
    economy: number;
  };
  playerDevelopment: {
    totalTrainingLogs: number;
    successfulSessions: number;
    totalAttributeProgression: number;
  };
  recentActivities: Array<{
    type: 'match' | 'training' | 'trophy';
    leagueId: string;
    leagueName: string;
    seasonName: string;
    franchiseId: string;
    summary: string;
    timestamp: string | null;
  }>;
  historicalSummaries: Array<{
    id: string;
    leagueId: string;
    seasonName: string;
    myFranchiseId: string;
    championFranchiseId: string;
    runnerUpFranchiseId: string;
    wonTrophy: boolean;
    completedAt: string;
    summary: Record<string, unknown>;
  }>;
}

export async function getAccountDashboardSummary(userId: string): Promise<AccountDashboardSummary> {
  const db = await getDb();

  // 1. Find all distinct leagues where this account is a participant
  const myParts = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.userId, userId));

  const franchiseByLeagueId = new Map<string, string>();
  for (const p of myParts) {
    if (!franchiseByLeagueId.has(p.leagueId)) {
      franchiseByLeagueId.set(p.leagueId, p.franchiseId);
    }
  }

  const leagueIds = Array.from(franchiseByLeagueId.keys());
  if (leagueIds.length === 0) {
    return {
      userId,
      totalLeaguesParticipated: 0,
      activeLeaguesCount: 0,
      totalSeasonsCompleted: 0,
      totalTrophies: 0,
      totalMatchesPlayed: 0,
      totalWins: 0,
      totalLosses: 0,
      totalTiesOrNoResults: 0,
      winPercentage: 0,
      careerBatting: {
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        fifties: 0,
        hundreds: 0,
        highestScore: 0,
        strikeRate: 0,
      },
      careerBowling: {
        wickets: 0,
        ballsBowled: 0,
        runsConceded: 0,
        maidens: 0,
        economy: 0,
      },
      playerDevelopment: {
        totalTrainingLogs: 0,
        successfulSessions: 0,
        totalAttributeProgression: 0,
      },
      recentActivities: [],
      historicalSummaries: [],
    };
  }

  const leagueRows = await db
    .select()
    .from(leagues)
    .where(inArray(leagues.id, leagueIds));
  const leagueById = new Map(leagueRows.map((l) => [l.id, l]));

  const historyRows = await db
    .select()
    .from(seasonHistory)
    .where(inArray(seasonHistory.leagueId, leagueIds))
    .orderBy(desc(seasonHistory.completedAt));

  const completedLeagueIds = new Set<string>(historyRows.map((h) => h.leagueId));
  for (const l of leagueRows) {
    if (l.status === 'completed') {
      completedLeagueIds.add(l.id);
    }
  }

  // Count trophies once per completed league
  const trophyLeagueIds = new Set<string>();
  for (const h of historyRows) {
    const myFr = franchiseByLeagueId.get(h.leagueId);
    if (myFr && h.championFranchiseId === myFr) {
      trophyLeagueIds.add(h.leagueId);
    }
  }
  for (const l of leagueRows) {
    const myFr = franchiseByLeagueId.get(l.id);
    if (l.status === 'completed' && myFr && l.championFranchiseId === myFr) {
      trophyLeagueIds.add(l.id);
    }
  }

  // 2. Match record across all account leagues (deduplicated by fixture.id)
  const allFixtures = await db
    .select()
    .from(fixtures)
    .where(inArray(fixtures.leagueId, leagueIds));

  const seenFixtureIds = new Set<string>();
  let totalMatchesPlayed = 0;
  let totalWins = 0;
  let totalLosses = 0;
  let totalTiesOrNoResults = 0;

  const recentMatchActivities: AccountDashboardSummary['recentActivities'] = [];

  for (const fx of allFixtures) {
    if (seenFixtureIds.has(fx.id)) continue;
    seenFixtureIds.add(fx.id);
    if (String(fx.status).toUpperCase() !== 'COMPLETED') continue;

    const myFr = franchiseByLeagueId.get(fx.leagueId);
    if (!myFr) continue;
    if (fx.homeFranchiseId !== myFr && fx.awayFranchiseId !== myFr) continue;

    totalMatchesPlayed++;
    if (fx.winnerFranchiseId === myFr) {
      totalWins++;
    } else if (fx.winnerFranchiseId && fx.winnerFranchiseId !== myFr) {
      totalLosses++;
    } else {
      totalTiesOrNoResults++;
    }

    const lg = leagueById.get(fx.leagueId);
    recentMatchActivities.push({
      type: 'match',
      leagueId: fx.leagueId,
      leagueName: lg?.name ?? 'League',
      seasonName: lg?.seasonName ?? 'Season 1',
      franchiseId: myFr,
      summary: fx.resultText || `${fx.homeFranchiseId} vs ${fx.awayFranchiseId}`,
      timestamp: fx.completedAt ? new Date(fx.completedAt).toISOString() : null,
    });
  }

  const winPercentage =
    totalMatchesPlayed > 0 ? Number(((totalWins / totalMatchesPlayed) * 100).toFixed(1)) : 0;

  // 3. Career Batting & Bowling stats across account's (leagueId, myFranchiseId)
  const statRows = await db
    .select()
    .from(playerSeasonStats)
    .where(inArray(playerSeasonStats.leagueId, leagueIds));

  const seenStatIds = new Set<string>();
  let batRuns = 0;
  let batBalls = 0;
  let batFours = 0;
  let batSixes = 0;
  let batFifties = 0;
  let batHundreds = 0;
  let batHighest = 0;

  let bowlWickets = 0;
  let bowlBalls = 0;
  let bowlRuns = 0;
  let bowlMaidens = 0;

  for (const st of statRows) {
    if (seenStatIds.has(st.id)) continue;
    seenStatIds.add(st.id);
    const myFr = franchiseByLeagueId.get(st.leagueId);
    if (!myFr || st.franchiseId !== myFr) continue;

    batRuns += st.runs;
    batBalls += st.ballsFaced;
    batFours += st.fours;
    batSixes += st.sixes;
    batFifties += st.fifties;
    batHundreds += st.hundreds;
    if (st.highestScore > batHighest) batHighest = st.highestScore;

    bowlWickets += st.wickets;
    bowlBalls += st.ballsBowled;
    bowlRuns += st.runsConceded;
    bowlMaidens += st.maidens;
  }

  // 4. Player development across account's (leagueId, myFranchiseId)
  const trainingLogs = await db
    .select()
    .from(playerTrainingLogs)
    .where(inArray(playerTrainingLogs.leagueId, leagueIds))
    .orderBy(desc(playerTrainingLogs.trainingDate));

  let totalTrainingLogs = 0;
  let successfulSessions = 0;
  let totalAttributeProgression = 0;
  const recentTrainingActivities: AccountDashboardSummary['recentActivities'] = [];

  for (const log of trainingLogs) {
    const myFr = franchiseByLeagueId.get(log.leagueId);
    if (!myFr || log.franchiseId !== myFr) continue;
    totalTrainingLogs++;
    if (log.success) successfulSessions++;
    totalAttributeProgression += log.progressionAmount;

    if (recentTrainingActivities.length < 5) {
      const lg = leagueById.get(log.leagueId);
      recentTrainingActivities.push({
        type: 'training',
        leagueId: log.leagueId,
        leagueName: lg?.name ?? 'League',
        seasonName: log.seasonName,
        franchiseId: myFr,
        summary: `Training (${log.programme}): ${log.progressionAmount >= 0 ? '+' : ''}${log.progressionAmount} (${log.trainingOutcome})`,
        timestamp: log.trainingDate ? new Date(log.trainingDate).toISOString() : null,
      });
    }
  }

  const historicalSummaries = historyRows.map((h) => {
    const myFr = franchiseByLeagueId.get(h.leagueId) || '';
    return {
      id: h.id,
      leagueId: h.leagueId,
      seasonName: h.seasonName,
      myFranchiseId: myFr,
      championFranchiseId: h.championFranchiseId,
      runnerUpFranchiseId: h.runnerUpFranchiseId,
      wonTrophy: Boolean(myFr && h.championFranchiseId === myFr),
      completedAt: new Date(h.completedAt).toISOString(),
      summary: (h.summary || {}) as Record<string, unknown>,
    };
  });

  const recentActivities = [...recentMatchActivities, ...recentTrainingActivities]
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''))
    .slice(0, 10);

  return {
    userId,
    totalLeaguesParticipated: leagueIds.length,
    activeLeaguesCount: leagueRows.filter((l) => l.status !== 'completed').length,
    totalSeasonsCompleted: completedLeagueIds.size,
    totalTrophies: trophyLeagueIds.size,
    totalMatchesPlayed,
    totalWins,
    totalLosses,
    totalTiesOrNoResults,
    winPercentage,
    careerBatting: {
      runs: batRuns,
      ballsFaced: batBalls,
      fours: batFours,
      sixes: batSixes,
      fifties: batFifties,
      hundreds: batHundreds,
      highestScore: batHighest,
      strikeRate: batBalls > 0 ? Number(((batRuns / batBalls) * 100).toFixed(1)) : 0,
    },
    careerBowling: {
      wickets: bowlWickets,
      ballsBowled: bowlBalls,
      runsConceded: bowlRuns,
      maidens: bowlMaidens,
      economy: bowlBalls > 0 ? Number(((bowlRuns / bowlBalls) * 6).toFixed(2)) : 0,
    },
    playerDevelopment: {
      totalTrainingLogs,
      successfulSessions,
      totalAttributeProgression,
    },
    recentActivities,
    historicalSummaries,
  };
}
