import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import { PlayerAvatar } from './AssetImages';

interface Props {
  leagueId: string;
  data: any;
}

type BattingTab = 'runs' | 'high' | 'avg' | 'sr' | 'fours' | 'sixes' | 'milestones' | 'fastest';
type BowlingTab = 'wkts' | 'best' | 'avg' | 'econ' | 'sr' | 'dots' | 'hauls';
type MvpFilter = 'overall' | 'batting' | 'bowling' | 'fielding';
type SortKey =
  | 'matches'
  | 'runs'
  | 'battingAverage'
  | 'strikeRate'
  | 'sixes'
  | 'wickets'
  | 'economy'
  | 'catches'
  | 'mvpPoints';

export function TournamentStatsCentre({ leagueId, data }: Props) {
  const [batTab, setBatTab] = useState<BattingTab>('runs');
  const [bowlTab, setBowlTab] = useState<BowlingTab>('wkts');
  const [mvpMode, setMvpMode] = useState<MvpFilter>('overall');
  const [mvpFranchise, setMvpFranchise] = useState<string>('ALL');

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [franchiseFilter, setFranchiseFilter] = useState('ALL');
  const [sortKey, setSortKey] = useState<SortKey>('mvpPoints');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [selectedPlayer, setSelectedPlayer] = useState<any | null>(null);
  const pageSize = 20;

  const {
    hero,
    overview,
    leaders,
    battingRecords,
    bowlingRecords,
    fieldingRecords,
    mvpRankings,
    franchisePerformance,
    tournamentRecords,
    matchHighlights,
    recentForm,
    allPlayers,
  } = data;

  const fCode = (id: string | null | undefined) =>
    id ? FRANCHISE_BY_ID[id]?.code || id : '-';

  const fColor = (id: string | null | undefined) =>
    id ? FRANCHISE_BY_ID[id]?.primaryColor || '#38bdf8' : '#38bdf8';

  const filteredMvp = useMemo(() => {
    const base = (mvpRankings || []).filter(
      (p: any) => mvpFranchise === 'ALL' || p.franchiseId === mvpFranchise
    );
    return [...base].sort((a: any, b: any) => {
      if (mvpMode === 'batting') return b.battingPoints - a.battingPoints;
      if (mvpMode === 'bowling') return b.bowlingPoints - a.bowlingPoints;
      if (mvpMode === 'fielding') return b.fieldingPoints - a.fieldingPoints;
      return b.mvpPoints - a.mvpPoints;
    });
  }, [mvpRankings, mvpMode, mvpFranchise]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (allPlayers || []).filter((p: any) => {
      if (q && !p.name.toLowerCase().includes(q)) return false;
      if (franchiseFilter !== 'ALL' && p.franchiseId !== franchiseFilter) return false;
      if (roleFilter !== 'ALL' && p.role !== roleFilter) return false;
      return true;
    });
    return [...list].sort((a: any, b: any) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === null && bv === null) return 0;
      if (av === null) return 1;
      if (bv === null) return -1;
      return sortDir === 'desc' ? bv - av : av - bv;
    });
  }, [allPlayers, search, franchiseFilter, roleFilter, sortKey, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredPlayers.length / pageSize));
  const pagedPlayers = filteredPlayers.slice((page - 1) * pageSize, page * pageSize);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'economy' ? 'asc' : 'desc');
    }
    setPage(1);
  };

  const maxFranchiseRuns = Math.max(
    1,
    ...(franchisePerformance || []).map((f: any) => f.runsScored || 0)
  );
  const maxFranchiseWkts = Math.max(
    1,
    ...(franchisePerformance || []).map((f: any) => f.wicketsTaken || 0)
  );
  const maxFranchiseCatches = Math.max(
    1,
    ...(franchisePerformance || []).map((f: any) => f.totalCatches || 0)
  );

  return (
    <div className="space-y-6 pb-10">
      {/* SECTION 1: TOURNAMENT HERO */}
      <section className="bg-[#0e131f] border border-slate-800 rounded-xl p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-amber-400">
              <span>IPL Broadcast Statistics Centre</span>
              <span className="text-slate-600">•</span>
              <span className="text-slate-300">{hero.seasonName}</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 text-[10px]">
                {hero.status}
              </span>
            </div>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-white">
              {hero.leagueName}
            </h1>
            {hero.championFranchiseId && (
              <div className="text-xs font-semibold text-amber-300">
                Champions: {FRANCHISE_BY_ID[hero.championFranchiseId]?.name || hero.championFranchiseId}
                {hero.runnerUpFranchiseId &&
                  ` • Runners-Up: ${FRANCHISE_BY_ID[hero.runnerUpFranchiseId]?.code || hero.runnerUpFranchiseId}`}
              </div>
            )}
          </div>

          <div className="grid grid-cols-4 gap-3 text-center">
            <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] uppercase text-slate-400">Teams</div>
              <div className="text-xl font-black text-white">{hero.totalTeams}</div>
            </div>
            <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] uppercase text-slate-400">Matches</div>
              <div className="text-xl font-black text-white">{hero.totalMatches}</div>
            </div>
            <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] uppercase text-slate-400">Completed</div>
              <div className="text-xl font-black text-emerald-400">{hero.matchesCompleted}</div>
            </div>
            <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] uppercase text-slate-400">Remaining</div>
              <div className="text-xl font-black text-sky-400">{hero.matchesRemaining}</div>
            </div>
          </div>
        </div>

        <div className="mt-4">
          <div className="flex justify-between text-[11px] text-slate-400 mb-1">
            <span>Season Progress</span>
            <span className="font-bold text-slate-200">{hero.progressPercent}%</span>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-amber-400 transition-all"
              style={{ width: `${hero.progressPercent}%` }}
            />
          </div>
        </div>

        {hero.incompleteHistoricalCatches > 0 && (
          <div className="mt-3 text-[11px] text-amber-300 bg-amber-950/30 border border-amber-800/50 rounded px-3 py-1.5">
            Note: {hero.incompleteHistoricalCatches} legacy caught dismissal(s) from older matches lack a recorded fielder ID and are excluded rather than fabricated.
          </div>
        )}
      </section>

      {/* SECTION 2: TOURNAMENT OVERVIEW */}
      <section className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="col-span-2 md:col-span-2 bg-[#111622] border border-slate-800 rounded-xl p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Total Runs Scored</div>
            <div className="text-4xl font-black text-white mt-1">{overview.totalRuns.toLocaleString()}</div>
            <div className="text-xs text-slate-400 mt-1">
              Across {overview.matchesPlayed} completed matches • {overview.totalWickets} wickets
            </div>
          </div>
          <div className="text-right space-y-1 text-xs">
            <div className="text-amber-400 font-bold">{overview.totalSixes} Sixes</div>
            <div className="text-sky-400 font-bold">{overview.totalFours} Fours</div>
            <div className="text-emerald-400 font-bold">{overview.totalCatches} Catches</div>
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Milestones</div>
          <div className="text-2xl font-black text-amber-400 mt-1">
            {overview.totalCenturies} <span className="text-xs font-semibold text-slate-400">100s</span>
          </div>
          <div className="text-lg font-bold text-slate-200">
            {overview.totalHalfCenturies} <span className="text-xs font-semibold text-slate-400">50s</span>
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Highest Total</div>
          {overview.highestTeamScore ? (
            <>
              <div className="text-2xl font-black text-white mt-1">
                {overview.highestTeamScore.runs}/{overview.highestTeamScore.wickets}
              </div>
              <div className="text-xs text-slate-400">
                {fCode(overview.highestTeamScore.franchiseId)} ({overview.highestTeamScore.overs} ov)
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500 mt-2">No matches yet</div>
          )}
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">Highest Chase</div>
          {overview.highestSuccessfulChase ? (
            <>
              <div className="text-2xl font-black text-emerald-400 mt-1">
                {overview.highestSuccessfulChase.runs}/{overview.highestSuccessfulChase.wickets}
              </div>
              <div className="text-xs text-slate-400">
                {fCode(overview.highestSuccessfulChase.franchiseId)} vs {fCode(overview.highestSuccessfulChase.opponentFranchiseId)}
              </div>
            </>
          ) : (
            <div className="text-sm text-slate-500 mt-2">No chases yet</div>
          )}
        </div>
      </section>

      {/* SECTION 3: CHAMPIONSHIP LEADERS */}
      <section className="space-y-3">
        <h2 className="text-sm font-black uppercase tracking-wider text-slate-300">Championship Leaders</h2>
        <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              title: 'Orange Cap',
              subtitle: 'Most Runs',
              accent: 'border-orange-500/60',
              badge: 'text-orange-400',
              list: leaders.orangeCap,
              mainStat: (p: any) => `${p.runs} Runs`,
              subStat: (p: any) => `${p.inningsBatted} Inn • Avg ${p.battingAverage ?? '-'} • SR ${p.strikeRate ?? '-'}`,
            },
            {
              title: 'Purple Cap',
              subtitle: 'Most Wickets',
              accent: 'border-purple-500/60',
              badge: 'text-purple-400',
              list: leaders.purpleCap,
              mainStat: (p: any) => `${p.wickets} Wkts`,
              subStat: (p: any) => `${p.overs} Ov • Econ ${p.economy ?? '-'} • Avg ${p.bowlingAverage ?? '-'}`,
            },
            {
              title: 'MVP Leader',
              subtitle: 'Most Valuable Player',
              accent: 'border-amber-500/60',
              badge: 'text-amber-400',
              list: leaders.mvp,
              mainStat: (p: any) => `${p.mvpPoints} Pts`,
              subStat: (p: any) => `Bat ${p.battingPoints} • Bowl ${p.bowlingPoints} • Field ${p.fieldingPoints}`,
            },
            {
              title: 'Most Sixes',
              subtitle: 'Maximums Hit',
              accent: 'border-sky-500/60',
              badge: 'text-sky-400',
              list: leaders.mostSixes,
              mainStat: (p: any) => `${p.sixes} Sixes`,
              subStat: (p: any) => `${p.runs} Runs • SR ${p.strikeRate ?? '-'}`,
            },
          ].map((card) => {
            const top = card.list?.[0];
            const challengers = (card.list || []).slice(1, 4);
            return (
              <div key={card.title} className={`bg-[#111622] border ${card.accent} rounded-xl p-4 space-y-3`}>
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <div>
                    <div className={`text-xs font-black uppercase tracking-wider ${card.badge}`}>
                      {card.title}
                    </div>
                    <div className="text-[11px] text-slate-400">{card.subtitle}</div>
                  </div>
                </div>

                {top ? (
                  <>
                    <div className="flex items-center gap-3">
                      <PlayerAvatar
                        src={top.portraitUrl}
                        playerId={top.playerId}
                        alt={top.name}
                        className="w-12 h-12 rounded-lg object-cover border border-slate-700"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-white text-sm truncate">{top.name}</div>
                        <div className="text-[11px] font-semibold text-slate-400">
                          {top.franchiseCode}
                        </div>
                        <div className={`text-lg font-black ${card.badge}`}>{card.mainStat(top)}</div>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-400">{card.subStat(top)}</div>

                    {challengers.length > 0 && (
                      <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                        {challengers.map((c: any, idx: number) => (
                          <div key={c.playerId} className="flex items-center justify-between text-xs">
                            <span className="text-slate-300 truncate">
                              {idx + 2}. {c.name} <span className="text-slate-500">({c.franchiseCode})</span>
                            </span>
                            <span className="font-bold text-slate-200">{card.mainStat(c)}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-xs text-slate-500 py-4">No completed match data yet.</div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4 & 5: BATTING & BOWLING RECORDS */}
      <section className="grid lg:grid-cols-2 gap-5">
        {/* SECTION 4: BATTING RECORDS */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-orange-400">Batting Records</h2>
              <div className="text-[11px] text-slate-400">
                Min {battingRecords.qualification?.minInnsForBatAvg} inn for Avg • Min {battingRecords.qualification?.minBallsForBatSR} balls for SR
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['runs', 'Runs'],
                  ['high', 'HS'],
                  ['avg', 'Avg'],
                  ['sr', 'SR'],
                  ['fours', '4s'],
                  ['sixes', '6s'],
                  ['milestones', '100/50'],
                  ['fastest', 'Fastest'],
                ] as Array<[BattingTab, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setBatTab(k)}
                  className={`px-2 py-1 text-[11px] font-bold rounded ${
                    batTab === k ? 'bg-orange-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 text-left">#</th>
                  <th className="py-2 text-left">Batter</th>
                  <th className="py-2 text-left">Team</th>
                  <th className="py-2 text-right">Stat</th>
                  <th className="py-2 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {batTab === 'runs' &&
                  battingRecords.mostRuns.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-orange-400">{p.runs}</td>
                      <td className="py-2 text-right text-slate-400">{p.inningsBatted} inn • SR {p.strikeRate ?? '-'}</td>
                    </tr>
                  ))}
                {batTab === 'high' &&
                  battingRecords.highestIndividualScores.map((p: any, i: number) => (
                    <tr key={`${p.matchId}-${p.playerId}`}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{fCode(p.franchiseId)}</td>
                      <td className="py-2 text-right font-black text-orange-400">
                        {p.runs}{p.isOut ? '' : '*'}
                      </td>
                      <td className="py-2 text-right text-slate-400">
                        {p.balls}b vs {fCode(p.opponentFranchiseId)}
                      </td>
                    </tr>
                  ))}
                {batTab === 'avg' &&
                  battingRecords.bestAverage.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-orange-400">{p.battingAverage}</td>
                      <td className="py-2 text-right text-slate-400">{p.runs}R ({p.inningsBatted} inn)</td>
                    </tr>
                  ))}
                {batTab === 'sr' &&
                  battingRecords.bestStrikeRate.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-orange-400">{p.strikeRate}</td>
                      <td className="py-2 text-right text-slate-400">{p.runs}R ({p.ballsFaced}b)</td>
                    </tr>
                  ))}
                {batTab === 'fours' &&
                  battingRecords.mostFours.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-orange-400">{p.fours}</td>
                      <td className="py-2 text-right text-slate-400">{p.runs}R</td>
                    </tr>
                  ))}
                {batTab === 'sixes' &&
                  battingRecords.mostSixes.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-orange-400">{p.sixes}</td>
                      <td className="py-2 text-right text-slate-400">{p.runs}R</td>
                    </tr>
                  ))}
                {batTab === 'milestones' &&
                  [...battingRecords.mostHundreds, ...battingRecords.mostFifties]
                    .slice(0, 10)
                    .map((p: any, i: number) => (
                      <tr key={`${p.playerId}-${i}`}>
                        <td className="py-2 text-slate-500">{i + 1}</td>
                        <td className="py-2 font-semibold text-white">{p.name}</td>
                        <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                        <td className="py-2 text-right font-black text-orange-400">
                          {p.hundreds}×100 / {p.fifties}×50
                        </td>
                        <td className="py-2 text-right text-slate-400">{p.runs}R</td>
                      </tr>
                    ))}
                {batTab === 'fastest' &&
                  [...(battingRecords.fastestCenturies || []), ...(battingRecords.fastestFifties || [])]
                    .slice(0, 10)
                    .map((p: any, i: number) => (
                      <tr key={`${p.matchId}-${p.playerId}-${i}`}>
                        <td className="py-2 text-slate-500">{i + 1}</td>
                        <td className="py-2 font-semibold text-white">{p.name}</td>
                        <td className="py-2 text-slate-400">{fCode(p.franchiseId)}</td>
                        <td className="py-2 text-right font-black text-orange-400">{p.balls} balls</td>
                        <td className="py-2 text-right text-slate-400">Final {p.runs}R</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* SECTION 5: BOWLING RECORDS */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider text-purple-400">Bowling Records</h2>
              <div className="text-[11px] text-slate-400">
                Min {bowlingRecords.qualification?.minWktsForBowlRate} wkt for Avg/SR • Min {bowlingRecords.qualification?.minBallsForEcon} balls for Econ
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ['wkts', 'Wkts'],
                  ['best', 'Best'],
                  ['avg', 'Avg'],
                  ['econ', 'Econ'],
                  ['sr', 'SR'],
                  ['dots', 'Dots/Mdn'],
                  ['hauls', '4W/5W'],
                ] as Array<[BowlingTab, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setBowlTab(k)}
                  className={`px-2 py-1 text-[11px] font-bold rounded ${
                    bowlTab === k ? 'bg-purple-500 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 text-left">#</th>
                  <th className="py-2 text-left">Bowler</th>
                  <th className="py-2 text-left">Team</th>
                  <th className="py-2 text-right">Stat</th>
                  <th className="py-2 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {bowlTab === 'wkts' &&
                  bowlingRecords.mostWickets.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-purple-400">{p.wickets}</td>
                      <td className="py-2 text-right text-slate-400">{p.overs} ov • Econ {p.economy ?? '-'}</td>
                    </tr>
                  ))}
                {bowlTab === 'best' &&
                  bowlingRecords.bestBowlingFigures.map((p: any, i: number) => (
                    <tr key={`${p.matchId}-${p.playerId}`}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{fCode(p.franchiseId)}</td>
                      <td className="py-2 text-right font-black text-purple-400">
                        {p.wickets}/{p.runsConceded}
                      </td>
                      <td className="py-2 text-right text-slate-400">
                        {p.overs} ov vs {fCode(p.opponentFranchiseId)}
                      </td>
                    </tr>
                  ))}
                {bowlTab === 'avg' &&
                  bowlingRecords.bestAverage.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-purple-400">{p.bowlingAverage}</td>
                      <td className="py-2 text-right text-slate-400">{p.wickets}W ({p.runsConceded}R)</td>
                    </tr>
                  ))}
                {bowlTab === 'econ' &&
                  bowlingRecords.bestEconomy.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-purple-400">{p.economy}</td>
                      <td className="py-2 text-right text-slate-400">{p.overs} ov ({p.runsConceded}R)</td>
                    </tr>
                  ))}
                {bowlTab === 'sr' &&
                  bowlingRecords.bestStrikeRate.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-purple-400">{p.bowlingStrikeRate}</td>
                      <td className="py-2 text-right text-slate-400">{p.wickets}W ({p.ballsBowled}b)</td>
                    </tr>
                  ))}
                {bowlTab === 'dots' &&
                  bowlingRecords.mostDotBalls.map((p: any, i: number) => (
                    <tr key={p.playerId}>
                      <td className="py-2 text-slate-500">{i + 1}</td>
                      <td className="py-2 font-semibold text-white">{p.name}</td>
                      <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                      <td className="py-2 text-right font-black text-purple-400">{p.dotBalls} dots</td>
                      <td className="py-2 text-right text-slate-400">{p.maidens} mdn</td>
                    </tr>
                  ))}
                {bowlTab === 'hauls' &&
                  [...bowlingRecords.mostFiveWickets, ...bowlingRecords.mostFourWickets]
                    .slice(0, 10)
                    .map((p: any, i: number) => (
                      <tr key={`${p.playerId}-${i}`}>
                        <td className="py-2 text-slate-500">{i + 1}</td>
                        <td className="py-2 font-semibold text-white">{p.name}</td>
                        <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                        <td className="py-2 text-right font-black text-purple-400">
                          {p.fiveWickets}×5W / {p.fourWickets}×4W
                        </td>
                        <td className="py-2 text-right text-slate-400">{p.bestBowlingText}</td>
                      </tr>
                    ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* SECTION 6: FIELDING AND CATCHING RECORDS */}
      <section className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-emerald-400">
              Fielding & Catching Records
            </h2>
            <p className="text-[11px] text-slate-400">
              Persisted ball-by-ball fielding events (Catches include Caught & Bowled; Stumpings & Run-outs tracked separately)
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="font-bold text-emerald-400">{fieldingRecords.totalCatches} Catches</span>
            <span className="font-bold text-sky-400">{fieldingRecords.totalStumpings} Stumpings</span>
            <span className="font-bold text-amber-400">{fieldingRecords.totalRunOuts} Run-Outs</span>
          </div>
        </div>

        <div className="grid md:grid-cols-4 gap-4">
          {[
            { title: 'Most Catches', list: fieldingRecords.mostCatches, val: (p: any) => `${p.catches} C`, sub: (p: any) => p.caughtAndBowled > 0 ? `(${p.caughtAndBowled} c&b)` : '' },
            { title: 'Most Stumpings', list: fieldingRecords.mostStumpings, val: (p: any) => `${p.stumpings} St`, sub: () => '' },
            { title: 'Most Run-Outs', list: fieldingRecords.mostRunOuts, val: (p: any) => `${p.runOuts} RO`, sub: () => '' },
            { title: 'Best Fielding Impact', list: fieldingRecords.bestFieldingContribution, val: (p: any) => `${p.totalFieldingDismissals} Dis`, sub: (p: any) => `${p.catches}C ${p.stumpings}St ${p.runOuts}RO` },
          ].map((box) => (
            <div key={box.title} className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="text-xs font-bold text-slate-200">{box.title}</div>
              {box.list?.length > 0 ? (
                <div className="space-y-1.5">
                  {box.list.slice(0, 5).map((p: any, idx: number) => (
                    <div key={p.playerId} className="flex items-center justify-between text-xs">
                      <span className="text-slate-300 truncate">
                        {idx + 1}. {p.name} <span className="text-slate-500">({p.franchiseCode})</span>
                      </span>
                      <span className="font-bold text-emerald-400 shrink-0">
                        {box.val(p)} <span className="text-[10px] text-slate-400">{box.sub(p)}</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-xs text-slate-500">No events recorded yet.</div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 7: MVP PLAYER RANKINGS */}
      <section className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-amber-400">MVP Player Rankings</h2>
            <div className="text-[11px] text-slate-400">
              Formula: 0.5/run + 1/four + 2/six + 18/wicket + 4/catch + 5/stumping + 5/run-out
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {(['overall', 'batting', 'bowling', 'fielding'] as MvpFilter[]).map((m) => (
              <button
                key={m}
                onClick={() => setMvpMode(m)}
                className={`px-2.5 py-1 text-[11px] font-bold uppercase rounded ${
                  mvpMode === m ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                }`}
              >
                {m}
              </button>
            ))}
            <select
              value={mvpFranchise}
              onChange={(e) => setMvpFranchise(e.target.value)}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
            >
              <option value="ALL">All Franchises</option>
              {(franchisePerformance || []).map((f: any) => (
                <option key={f.franchiseId} value={f.franchiseId}>
                  {f.code}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 text-left">Rank</th>
                <th className="py-2 text-left">Player</th>
                <th className="py-2 text-left">Franchise</th>
                <th className="py-2 text-right">M</th>
                <th className="py-2 text-right">Runs</th>
                <th className="py-2 text-right">Wkts</th>
                <th className="py-2 text-right">Catches</th>
                <th className="py-2 text-right">MVP Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredMvp.slice(0, 15).map((p: any, i: number) => (
                <tr key={p.playerId} className="hover:bg-slate-900/40 cursor-pointer" onClick={() => setSelectedPlayer(p)}>
                  <td className="py-2 font-bold text-slate-500">{i + 1}</td>
                  <td className="py-2 font-semibold text-white">{p.name}</td>
                  <td className="py-2 text-slate-400">{p.franchiseCode}</td>
                  <td className="py-2 text-right">{p.matches}</td>
                  <td className="py-2 text-right text-orange-300">{p.runs}</td>
                  <td className="py-2 text-right text-purple-300">{p.wickets}</td>
                  <td className="py-2 text-right text-emerald-300">{p.catches}</td>
                  <td className="py-2 text-right font-black text-amber-400">
                    {mvpMode === 'batting'
                      ? p.battingPoints
                      : mvpMode === 'bowling'
                        ? p.bowlingPoints
                        : mvpMode === 'fielding'
                          ? p.fieldingPoints
                          : p.mvpPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 8: FRANCHISE PERFORMANCE CENTRE */}
      <section className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-4">
        <h2 className="text-sm font-black uppercase tracking-wider text-slate-200">
          Franchise Performance Centre
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2 text-left">Franchise</th>
                <th className="py-2 text-right">M</th>
                <th className="py-2 text-right">W-L</th>
                <th className="py-2 text-right">Pts</th>
                <th className="py-2 text-right">Win%</th>
                <th className="py-2 text-right">Runs</th>
                <th className="py-2 text-right">Wkts</th>
                <th className="py-2 text-right">RR</th>
                <th className="py-2 text-right">NRR</th>
                <th className="py-2 text-right">HS</th>
                <th className="py-2 text-right">Catches</th>
                <th className="py-2 text-left pl-3">Top Performers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(franchisePerformance || []).map((f: any) => (
                <tr key={f.franchiseId}>
                  <td className="py-2 font-bold text-white flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: f.primaryColor }} />
                    {f.code}
                  </td>
                  <td className="py-2 text-right">{f.matches}</td>
                  <td className="py-2 text-right">{f.won}-{f.lost}</td>
                  <td className="py-2 text-right font-black text-amber-400">{f.points}</td>
                  <td className="py-2 text-right">{f.winPct}%</td>
                  <td className="py-2 text-right">{f.runsScored}</td>
                  <td className="py-2 text-right">{f.wicketsTaken}</td>
                  <td className="py-2 text-right">{f.avgRunRate}</td>
                  <td className="py-2 text-right">{f.nrr >= 0 ? `+${f.nrr}` : f.nrr}</td>
                  <td className="py-2 text-right">{f.highestScore}</td>
                  <td className="py-2 text-right text-emerald-400 font-bold">{f.totalCatches}</td>
                  <td className="py-2 pl-3 text-[11px] text-slate-400">
                    {f.bestBatter ? `${f.bestBatter.name} (${f.bestBatter.runs}R)` : '-'}
                    {f.bestBowler ? ` • ${f.bestBowler.name} (${f.bestBowler.wickets}W)` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Visual Department Comparisons */}
        <div className="grid md:grid-cols-3 gap-4 pt-2">
          {[
            { label: 'Batting Runs', key: 'runsScored', max: maxFranchiseRuns, bar: 'bg-orange-500' },
            { label: 'Bowling Wickets', key: 'wicketsTaken', max: maxFranchiseWkts, bar: 'bg-purple-500' },
            { label: 'Fielding Catches', key: 'totalCatches', max: maxFranchiseCatches, bar: 'bg-emerald-500' },
          ].map((comp) => (
            <div key={comp.label} className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-2">
              <div className="text-xs font-bold text-slate-200">{comp.label}</div>
              {(franchisePerformance || []).slice(0, 6).map((f: any) => (
                <div key={f.franchiseId} className="space-y-0.5">
                  <div className="flex justify-between text-[11px] text-slate-400">
                    <span>{f.code}</span>
                    <span className="font-bold text-slate-200">{f[comp.key]}</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded overflow-hidden">
                    <div
                      className={`h-full ${comp.bar}`}
                      style={{ width: `${Math.round(((f[comp.key] || 0) / comp.max) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 9 & 10: TOURNAMENT RECORDS & MATCH HIGHLIGHTS */}
      <section className="grid lg:grid-cols-2 gap-5">
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-200">Tournament Records</h2>
          <div className="grid sm:grid-cols-2 gap-3 text-xs">
            {[
              {
                label: 'Highest Team Total',
                val: tournamentRecords.highestTeamTotal
                  ? `${fCode(tournamentRecords.highestTeamTotal.franchiseId)} ${tournamentRecords.highestTeamTotal.runs}/${tournamentRecords.highestTeamTotal.wickets}`
                  : '-',
                fixtureId: tournamentRecords.highestTeamTotal?.fixtureId,
              },
              {
                label: 'Lowest Team Total',
                val: tournamentRecords.lowestTeamTotal
                  ? `${fCode(tournamentRecords.lowestTeamTotal.franchiseId)} ${tournamentRecords.lowestTeamTotal.runs}/${tournamentRecords.lowestTeamTotal.wickets}`
                  : '-',
                fixtureId: tournamentRecords.lowestTeamTotal?.fixtureId,
              },
              {
                label: 'Biggest Win (Runs)',
                val: tournamentRecords.biggestVictoryByRuns
                  ? `${fCode(tournamentRecords.biggestVictoryByRuns.winnerFranchiseId)} by ${tournamentRecords.biggestVictoryByRuns.winByRunsMargin} runs`
                  : '-',
                fixtureId: tournamentRecords.biggestVictoryByRuns?.fixtureId,
              },
              {
                label: 'Biggest Win (Wickets)',
                val: tournamentRecords.biggestVictoryByWickets
                  ? `${fCode(tournamentRecords.biggestVictoryByWickets.winnerFranchiseId)} by ${tournamentRecords.biggestVictoryByWickets.winByWicketsMargin} wkts`
                  : '-',
                fixtureId: tournamentRecords.biggestVictoryByWickets?.fixtureId,
              },
              {
                label: 'Highest Individual Score',
                val: tournamentRecords.highestIndividualScore
                  ? `${tournamentRecords.highestIndividualScore.name} ${tournamentRecords.highestIndividualScore.runs}${tournamentRecords.highestIndividualScore.isOut ? '' : '*'}`
                  : '-',
                fixtureId: tournamentRecords.highestIndividualScore?.fixtureId,
              },
              {
                label: 'Best Bowling Figures',
                val: tournamentRecords.bestBowlingFigures
                  ? `${tournamentRecords.bestBowlingFigures.name} ${tournamentRecords.bestBowlingFigures.wickets}/${tournamentRecords.bestBowlingFigures.runsConceded}`
                  : '-',
                fixtureId: tournamentRecords.bestBowlingFigures?.fixtureId,
              },
              {
                label: 'Highest Partnership',
                val: tournamentRecords.highestPartnership
                  ? `${tournamentRecords.highestPartnership.runs} (${tournamentRecords.highestPartnership.batter1Name} & ${tournamentRecords.highestPartnership.batter2Name})`
                  : '-',
                fixtureId: tournamentRecords.highestPartnership?.fixtureId,
              },
              {
                label: 'Most Sixes in Innings',
                val: tournamentRecords.mostSixesInInnings
                  ? `${tournamentRecords.mostSixesInInnings.name} (${tournamentRecords.mostSixesInInnings.sixes} sixes)`
                  : '-',
                fixtureId: tournamentRecords.mostSixesInInnings?.fixtureId,
              },
            ].map((rec) => (
              <div key={rec.label} className="bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                <div className="text-[10px] uppercase text-slate-400 font-bold">{rec.label}</div>
                <div className="font-bold text-white mt-1">{rec.val}</div>
                {rec.fixtureId && (
                  <Link to={`/league/${leagueId}/match/${rec.fixtureId}`} className="text-[10px] text-sky-400 hover:underline mt-1 inline-block">
                    View Scorecard →
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* SECTION 10: MATCH HIGHLIGHTS */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-200">Match Highlights</h2>
          <div className="space-y-2 text-xs">
            {[
              {
                label: 'Highest-Scoring Match',
                item: matchHighlights.highestScoringMatch,
                desc: (m: any) =>
                  `M${m.matchNumber}: ${fCode(m.homeFranchiseId)} vs ${fCode(m.awayFranchiseId)} • ${m.totalRuns} total runs`,
              },
              {
                label: 'Closest Finish',
                item: matchHighlights.closestFinish,
                desc: (m: any) =>
                  `M${m.matchNumber}: ${fCode(m.homeFranchiseId)} vs ${fCode(m.awayFranchiseId)} • ${m.marginText || 'Thriller'}`,
              },
              {
                label: 'Best Successful Chase',
                item: matchHighlights.bestSuccessfulChase,
                desc: (c: any) =>
                  `${fCode(c.franchiseId)} chased ${c.target} (${c.runs}/${c.wickets} in ${c.overs} ov)`,
              },
              {
                label: 'Most Dominant Victory',
                item: matchHighlights.mostDominantVictory,
                desc: (m: any) =>
                  `M${m.matchNumber}: ${fCode(m.winnerFranchiseId)} won by ${m.winByRunsMargin} runs`,
              },
            ].map((hl) => (
              <div key={hl.label} className="flex items-center justify-between bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                <div>
                  <div className="text-[10px] uppercase text-amber-400 font-bold">{hl.label}</div>
                  <div className="text-slate-200 font-semibold mt-0.5">
                    {hl.item ? hl.desc(hl.item) : 'No completed matches yet'}
                  </div>
                </div>
                {hl.item?.fixtureId && (
                  <Link to={`/league/${leagueId}/match/${hl.item.fixtureId}`} className="text-xs font-bold text-sky-400 hover:underline shrink-0 ml-2">
                    Scorecard →
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 11: RECENT FORM */}
      <section className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-black uppercase tracking-wider text-slate-200">
          Recent Form (Last 5 Completed Matches)
        </h2>
        <div className="grid md:grid-cols-3 gap-4 text-xs">
          <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-orange-400">Recent Batting</div>
            {recentForm.batting?.length > 0 ? (
              recentForm.batting.map((b: any, i: number) => (
                <div key={`${b.fixtureId}-${b.playerId}-${i}`} className="flex justify-between">
                  <span className="text-slate-200">{b.name} ({fCode(b.franchiseId)})</span>
                  <span className="font-bold text-white">{b.runs} ({b.balls}b)</span>
                </div>
              ))
            ) : (
              <div className="text-slate-500">No recent 30+ scores</div>
            )}
          </div>
          <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-purple-400">Recent Bowling</div>
            {recentForm.bowling?.length > 0 ? (
              recentForm.bowling.map((b: any, i: number) => (
                <div key={`${b.fixtureId}-${b.playerId}-${i}`} className="flex justify-between">
                  <span className="text-slate-200">{b.name} ({fCode(b.franchiseId)})</span>
                  <span className="font-bold text-white">{b.wickets}/{b.runsConceded} ({b.overs})</span>
                </div>
              ))
            ) : (
              <div className="text-slate-500">No recent 2+ wicket hauls</div>
            )}
          </div>
          <div className="bg-slate-900/60 border border-slate-800 rounded-lg p-3 space-y-1.5">
            <div className="font-bold text-emerald-400">Recent Fielding</div>
            {recentForm.fielding?.length > 0 ? (
              recentForm.fielding.map((f: any) => (
                <div key={f.playerId} className="flex justify-between">
                  <span className="text-slate-200">{f.name} ({fCode(f.franchiseId)})</span>
                  <span className="font-bold text-white">{f.catches}C ({f.dismissals} total)</span>
                </div>
              ))
            ) : (
              <div className="text-slate-500">No recent fielding dismissals</div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 12: COMPLETE PLAYER STATISTICS */}
      <section className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-black uppercase tracking-wider text-slate-200">
            Complete Player Statistics ({filteredPlayers.length})
          </h2>
          <div className="flex flex-wrap gap-2 text-xs">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search player..."
              className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1 text-slate-200"
            />
            <select
              value={franchiseFilter}
              onChange={(e) => {
                setFranchiseFilter(e.target.value);
                setPage(1);
              }}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
            >
              <option value="ALL">All Franchises</option>
              {(franchisePerformance || []).map((f: any) => (
                <option key={f.franchiseId} value={f.franchiseId}>
                  {f.code}
                </option>
              ))}
            </select>
            <select
              value={roleFilter}
              onChange={(e) => {
                setRoleFilter(e.target.value);
                setPage(1);
              }}
              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-200"
            >
              <option value="ALL">All Roles</option>
              <option value="Batter">Batter</option>
              <option value="Wicketkeeper Batter">Wicketkeeper Batter</option>
              <option value="All-rounder">All-rounder</option>
              <option value="Fast Bowler">Fast Bowler</option>
              <option value="Spin Bowler">Spin Bowler</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-400 border-b border-slate-800 bg-slate-900/50">
              <tr>
                <th className="p-2 text-left">Player</th>
                <th className="p-2 text-left">Team</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('matches')}>M</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('runs')}>Runs</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('battingAverage')}>Avg</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('strikeRate')}>SR</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('sixes')}>6s</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('wickets')}>Wkts</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('economy')}>Econ</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('catches')}>Catches</th>
                <th className="p-2 text-right cursor-pointer" onClick={() => toggleSort('mvpPoints')}>MVP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {pagedPlayers.map((p: any) => (
                <tr
                  key={p.playerId}
                  onClick={() => setSelectedPlayer(p)}
                  className="hover:bg-slate-900/50 cursor-pointer"
                >
                  <td className="p-2 font-bold text-white">{p.name}</td>
                  <td className="p-2 text-slate-400">{p.franchiseCode}</td>
                  <td className="p-2 text-right">{p.matches}</td>
                  <td className="p-2 text-right font-bold text-orange-400">{p.runs}</td>
                  <td className="p-2 text-right">{p.battingAverage ?? '-'}</td>
                  <td className="p-2 text-right">{p.strikeRate ?? '-'}</td>
                  <td className="p-2 text-right">{p.sixes}</td>
                  <td className="p-2 text-right font-bold text-purple-400">{p.wickets}</td>
                  <td className="p-2 text-right">{p.economy ?? '-'}</td>
                  <td className="p-2 text-right font-bold text-emerald-400">{p.catches}</td>
                  <td className="p-2 text-right font-bold text-amber-400">{p.mvpPoints}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
          <span>
            Page {page} of {totalPages}
          </span>
          <div className="flex gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded bg-slate-800 text-slate-200 disabled:opacity-40"
            >
              Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1 rounded bg-slate-800 text-slate-200 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Player Quick Profile Modal */}
      {selectedPlayer && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setSelectedPlayer(null)}
        >
          <div
            className="bg-[#111622] border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3">
              <PlayerAvatar
                src={selectedPlayer.portraitUrl}
                playerId={selectedPlayer.playerId}
                alt={selectedPlayer.name}
                className="w-14 h-14 rounded-lg object-cover border border-slate-700"
              />
              <div>
                <h3 className="text-lg font-black text-white">{selectedPlayer.name}</h3>
                <div className="text-xs text-slate-400">
                  {selectedPlayer.franchiseCode} • {selectedPlayer.role}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="bg-slate-900 p-2.5 rounded">
                <div className="text-slate-400">Runs</div>
                <div className="font-black text-orange-400 text-base">{selectedPlayer.runs}</div>
                <div className="text-[10px] text-slate-500">HS {selectedPlayer.highestScore} • SR {selectedPlayer.strikeRate ?? '-'}</div>
              </div>
              <div className="bg-slate-900 p-2.5 rounded">
                <div className="text-slate-400">Wickets</div>
                <div className="font-black text-purple-400 text-base">{selectedPlayer.wickets}</div>
                <div className="text-[10px] text-slate-500">Best {selectedPlayer.bestBowlingText} • Econ {selectedPlayer.economy ?? '-'}</div>
              </div>
              <div className="bg-slate-900 p-2.5 rounded">
                <div className="text-slate-400">Fielding</div>
                <div className="font-black text-emerald-400 text-base">{selectedPlayer.catches} C</div>
                <div className="text-[10px] text-slate-500">{selectedPlayer.stumpings} St • {selectedPlayer.runOuts} RO</div>
              </div>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setSelectedPlayer(null)}
                className="px-4 py-1.5 rounded bg-slate-800 text-slate-200 text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
