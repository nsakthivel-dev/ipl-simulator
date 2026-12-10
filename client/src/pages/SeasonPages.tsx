import React, { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { FastForward, Trophy, Award, Play, ShieldAlert, Cpu, Clock, Lock, CheckCircle2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { PlayerAvatar, TeamLogo } from '../components/AssetImages';
import { apiFetch } from '../lib/api';
import { FRANCHISE_BY_ID } from '@shared/franchises';

export function FixturesPage() {
  const { leagueId } = useParams();
  const location = useLocation();
  const savedBannerState = (location.state as any) || null;
  const [overview, setOverview] = useState<any>(null);
  const [activeMatch, setActiveMatch] = useState<any>(null);
  const [simmingMode, setSimmingMode] = useState<'none' | 'next' | 'all' | string>('none');
  const [simFeedback, setSimFeedback] = useState<{
    message: string;
    summary?: Array<{ fixtureId: string; scheduledLabel: string; resultText: string | null }>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const load = async () => {
    if (!leagueId) return;
    const [ov, activeRes] = await Promise.all([
      apiFetch(`/api/leagues/${leagueId}`),
      apiFetch<{ activeMatch: any }>(`/api/matches/league/${leagueId}/active`).catch(() => ({ activeMatch: null })),
    ]);
    setOverview(ov);
    setActiveMatch(activeRes?.activeMatch || null);
  };

  useEffect(() => {
    load();
    if (!leagueId) return;
    const socket = io();
    socket.emit('league:join', { leagueId });
    socket.on('league:updated', () => {
      load();
    });
    return () => {
      socket.disconnect();
    };
  }, [leagueId]);

  const handleSimToNext = async () => {
    if (!leagueId || simmingMode !== 'none') return;
    setSimmingMode('next');
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/leagues/${leagueId}/simulate-to-next`, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: `sim-next-${leagueId}-${Date.now()}` }),
      });
      await load();
      setSimFeedback({
        message: `Simulated ${res.simulatedMatches} AI match${res.simulatedMatches === 1 ? '' : 'es'}${
          res.protectedHumanMatchesSkipped > 0
            ? ` (${res.protectedHumanMatchesSkipped} human-controlled match${res.protectedHumanMatchesSkipped === 1 ? '' : 'es'} protected)`
            : ''
        }.`,
        summary: res.summary,
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Simulation failed');
    } finally {
      setSimmingMode('none');
    }
  };

  const handleSimAllAI = async () => {
    if (!leagueId || simmingMode !== 'none') return;
    setSimmingMode('all');
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/leagues/${leagueId}/simulate-all-ai`, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: `sim-all-${leagueId}-${Date.now()}` }),
      });
      await load();
      setSimFeedback({
        message: `Batch complete: simulated ${res.simulatedMatches} eligible AI vs AI match${
          res.simulatedMatches === 1 ? '' : 'es'
        }.`,
        summary: res.summary,
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Batch simulation failed');
    } finally {
      setSimmingMode('none');
    }
  };

  const handleSimSingleAI = async (fixtureId: string) => {
    if (!leagueId || simmingMode !== 'none') return;
    setSimmingMode(fixtureId);
    setErrorMsg('');
    try {
      const res = await apiFetch(`/api/leagues/${leagueId}/fixtures/${fixtureId}/simulate`, {
        method: 'POST',
        body: JSON.stringify({ idempotencyKey: `sim-one-${fixtureId}-${Date.now()}` }),
      });
      await load();
      setSimFeedback({
        message: res.match?.marginText || 'AI match simulated.',
      });
    } catch (err: any) {
      setErrorMsg(err.message || 'Could not simulate fixture');
    } finally {
      setSimmingMode('none');
    }
  };

  if (!overview) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading fixtures...</div>
      </Layout>
    );
  }

  const allFixtures = overview.fixtures || [];
  const eligibleAICount = allFixtures.filter((fx: any) => fx.canSimulateNow || fx.eligibleForAISim).length;
  const myNextFixture = allFixtures.find(
    (fx: any) =>
      String(fx.status).toUpperCase() !== 'COMPLETED' &&
      (fx.homeFranchiseId === overview.myFranchiseId || fx.awayFranchiseId === overview.myFranchiseId)
  );

  return (
    <Layout leagueId={leagueId} franchiseId={overview.myFranchiseId}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white">Season Fixtures &amp; Playoffs</h1>
            <p className="text-xs text-slate-400">
              70 league matches + Qualifier 1, Eliminator, Qualifier 2 &amp; Final • {eligibleAICount} AI vs AI match
              {eligibleAICount === 1 ? '' : 'es'} ready to simulate
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleSimAllAI}
              disabled={simmingMode !== 'none' || eligibleAICount === 0 || overview.league.status === 'completed'}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white border border-slate-700 font-semibold text-xs"
            >
              <Cpu className="w-4 h-4 text-sky-400" />
              <span>
                {simmingMode === 'all'
                  ? 'Simulating AI Matches...'
                  : `Simulate All Available AI Matches (${eligibleAICount})`}
              </span>
            </button>
            <button
              onClick={handleSimToNext}
              disabled={simmingMode !== 'none' || overview.league.status === 'completed'}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs"
            >
              <FastForward className="w-4 h-4" />
              <span>{simmingMode === 'next' ? 'Simulating AI Matches...' : 'Simulate to My Next Match'}</span>
            </button>
          </div>
        </div>

        {savedBannerState?.matchSaved && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Match Saved:</strong>{' '}
                {savedBannerState.savedSummary || 'Progress persisted safely.'} You can resume anytime from the exact ball.
              </span>
            </div>
            {savedBannerState.savedFixtureId && (
              <Link
                to={`/league/${leagueId}/match/${savedBannerState.savedFixtureId}`}
                className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold"
              >
                Continue Match
              </Link>
            )}
          </div>
        )}

        {activeMatch && (
          <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/35 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <Play className="w-4 h-4 text-sky-400 shrink-0" />
              <div>
                <div className="font-bold text-sky-300 uppercase tracking-wider text-[10px]">
                  Unfinished Match ({activeMatch.status === 'paused' ? 'Paused' : 'In Progress'})
                </div>
                <div className="text-white font-semibold mt-0.5 tabular-nums">
                  {FRANCHISE_BY_ID[activeMatch.homeFranchiseId]?.code} vs {FRANCHISE_BY_ID[activeMatch.awayFranchiseId]?.code} •{' '}
                  {FRANCHISE_BY_ID[activeMatch.battingFranchiseId]?.code} {activeMatch.runs}/{activeMatch.wickets} ({activeMatch.oversText} ov)
                  {activeMatch.target ? ` • Target ${activeMatch.target}` : ''}
                </div>
              </div>
            </div>
            <Link
              to={`/league/${leagueId}/match/${activeMatch.fixtureId}`}
              className="px-3.5 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold"
            >
              Continue Match
            </Link>
          </div>
        )}

        {myNextFixture && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong className="text-amber-300">Your Next Match:</strong>{' '}
                <span className="text-white font-semibold">
                  {myNextFixture.scheduledLabel} ({FRANCHISE_BY_ID[myNextFixture.homeFranchiseId]?.code} vs{' '}
                  {FRANCHISE_BY_ID[myNextFixture.awayFranchiseId]?.code})
                </span>{' '}
                — Protected from auto-skip
              </span>
            </div>
            <div className="flex gap-2">
              {myNextFixture.isNextFixture ? (
                <>
                  <Link
                    to={`/league/${leagueId}/match/${myNextFixture.id}/prep`}
                    className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-semibold"
                  >
                    Prep
                  </Link>
                  <Link
                    to={`/league/${leagueId}/match/${myNextFixture.id}`}
                    className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                  >
                    Play Match
                  </Link>
                </>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800/80 text-slate-300 font-semibold">
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Locked until earlier fixtures complete</span>
                </span>
              )}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
            {errorMsg}
          </div>
        )}

        {simFeedback && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs space-y-1.5">
            <div className="font-bold text-emerald-300">{simFeedback.message}</div>
            {simFeedback.summary && simFeedback.summary.length > 0 && (
              <div className="text-slate-300 space-y-0.5 max-h-28 overflow-y-auto">
                {simFeedback.summary.slice(0, 6).map((s) => (
                  <div key={s.fixtureId}>
                    • {s.scheduledLabel}: {s.resultText}
                  </div>
                ))}
                {simFeedback.summary.length > 6 && (
                  <div className="text-slate-400">...and {simFeedback.summary.length - 6} more matches</div>
                )}
              </div>
            )}
          </div>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {allFixtures.map((fx: any) => {
            const h = FRANCHISE_BY_ID[fx.homeFranchiseId];
            const a = FRANCHISE_BY_ID[fx.awayFranchiseId];
            const isMine =
              fx.homeFranchiseId === overview.myFranchiseId ||
              fx.awayFranchiseId === overview.myFranchiseId;
            const statusUpper = String(fx.status).toUpperCase();
            const isCompleted = statusUpper === 'COMPLETED';

            return (
              <div
                key={fx.id}
                className={`p-4 rounded-xl border ${
                  isMine
                    ? 'bg-amber-500/5 border-amber-500/40'
                    : fx.involvesHuman
                      ? 'bg-sky-500/5 border-sky-500/30'
                      : 'bg-[#111622] border-slate-800'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-2 gap-2">
                  <span className="font-semibold text-amber-400 truncate">{fx.scheduledLabel}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase shrink-0 ${
                      isCompleted
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : fx.isLocked
                          ? 'bg-slate-800/90 text-slate-400'
                          : fx.involvesHuman
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-sky-500/15 text-sky-300'
                    }`}
                  >
                    {isCompleted
                      ? 'COMPLETED'
                      : fx.isLocked
                        ? 'LOCKED'
                        : fx.isAiOnly
                          ? 'AVAILABLE (AI)'
                          : 'AVAILABLE'}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2 my-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamLogo franchiseId={h?.id} src={h?.assets.logo} alt={h?.code || ''} className="w-7 h-7 shrink-0 object-contain" />
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-white">{h?.code}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {fx.homeControlType === 'HUMAN' ? `Human (${fx.homeManagerName})` : 'AI'}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">vs</span>
                  <div className="flex items-center gap-2 min-w-0 text-right">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-white">{a?.code}</div>
                      <div className="text-[10px] text-slate-400 truncate">
                        {fx.awayControlType === 'HUMAN' ? `Human (${fx.awayManagerName})` : 'AI'}
                      </div>
                    </div>
                    <TeamLogo franchiseId={a?.id} src={a?.assets.logo} alt={a?.code || ''} className="w-7 h-7 shrink-0 object-contain" />
                  </div>
                </div>

                <div className="text-[11px] text-slate-400 truncate mb-2">{fx.venue}</div>

                {!isCompleted && fx.involvesHuman && fx.waitingForManagers?.length > 0 && (
                  <div className="mb-2.5 text-[11px] text-amber-300 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Waiting for: {fx.waitingForManagers.join(', ')}</span>
                  </div>
                )}

                {isCompleted ? (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-emerald-400">{fx.resultText}</div>
                    <Link
                      to={`/league/${leagueId}/match/${fx.id}/result`}
                      className="inline-block text-xs text-sky-400 hover:underline font-medium"
                    >
                      View Result &amp; Scorecard
                    </Link>
                  </div>
                ) : fx.isLocked ? (
                  <div className="flex items-center gap-1.5 py-1.5 px-2.5 rounded bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400">
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Locked — Complete earlier scheduled match first</span>
                  </div>
                ) : fx.canSimulateNow ? (
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleSimSingleAI(fx.id)}
                      disabled={simmingMode !== 'none'}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 text-xs font-bold text-emerald-300 border border-emerald-500/30"
                    >
                      <Play className="w-3 h-3" />
                      <span>{simmingMode === fx.id ? 'Simulating...' : 'Simulate Match'}</span>
                    </button>
                  </div>
                ) : !isMine ? (
                  <div className="flex items-center gap-1.5 py-1.5 px-2.5 rounded bg-slate-900/80 border border-slate-800 text-[11px] text-slate-400">
                    <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Other franchise fixture</span>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    {fx.status === 'SCHEDULED' || fx.status === 'AWAITING_HUMAN' ? (
                      <Link
                        to={`/league/${leagueId}/match/${fx.id}/prep`}
                        className="flex-1 text-center py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
                      >
                        Start Match Prep
                      </Link>
                    ) : (
                      <Link
                        to={`/league/${leagueId}/match/${fx.id}`}
                        className="flex-1 text-center py-1.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-xs font-semibold text-sky-300"
                      >
                        Resume Match
                      </Link>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </Layout>
  );
}

export function PointsTablePage() {
  const { leagueId } = useParams();
  const [overview, setOverview] = useState<any>(null);

  useEffect(() => {
    if (!leagueId) return;
    apiFetch(`/api/leagues/${leagueId}`).then(setOverview);
  }, [leagueId]);

  if (!overview) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading points table...</div>
      </Layout>
    );
  }

  return (
    <Layout leagueId={leagueId} franchiseId={overview.myFranchiseId}>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Points Table</h1>
          <p className="text-xs text-slate-400">Top 4 franchises qualify for the IPL Playoffs</p>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs text-slate-400 border-b border-slate-800 bg-slate-900/50 text-left">
              <tr>
                <th className="p-3">#</th>
                <th className="p-3">Franchise</th>
                <th className="p-3 text-right">P</th>
                <th className="p-3 text-right">W</th>
                <th className="p-3 text-right">L</th>
                <th className="p-3 text-right">NRR</th>
                <th className="p-3 text-right">Pts</th>
                <th className="p-3 text-right">Form</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {overview.standings.map((row: any, idx: number) => {
                const f = FRANCHISE_BY_ID[row.franchiseId];
                const isMine = row.franchiseId === overview.myFranchiseId;
                return (
                  <tr
                    key={row.id}
                    className={`${isMine ? 'bg-amber-500/10' : ''} ${
                      idx === 3 ? 'border-b-2 border-emerald-500/50' : ''
                    }`}
                  >
                    <td className="p-3 font-bold text-slate-400">
                      {idx + 1} {idx < 4 ? <span className="text-[10px] text-emerald-400">Q</span> : ''}
                    </td>
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        <TeamLogo franchiseId={f?.id} src={f?.assets.logo} alt={f?.code || ''} className="w-7 h-7 object-contain" />
                        <span className="font-bold text-white">{f?.name}</span>
                      </div>
                    </td>
                    <td className="p-3 text-right">{row.played}</td>
                    <td className="p-3 text-right text-emerald-400 font-semibold">{row.won}</td>
                    <td className="p-3 text-right text-rose-400">{row.lost}</td>
                    <td className="p-3 text-right font-mono">{Number(row.nrr).toFixed(3)}</td>
                    <td className="p-3 text-right font-black text-amber-400">{row.points}</td>
                    <td className="p-3 text-right">
                      <div className="inline-flex gap-1">
                        {(row.recentForm || []).map((r: string, i: number) => (
                          <span
                            key={i}
                            className={`w-5 h-5 rounded text-[10px] font-bold flex items-center justify-center ${
                              r === 'W' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                            }`}
                          >
                            {r}
                          </span>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}

export function TournamentStatsPage() {
  const { leagueId } = useParams();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!leagueId) return;
    apiFetch(`/api/leagues/${leagueId}/stats`).then(setData);
  }, [leagueId]);

  if (!data) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading tournament statistics...</div>
      </Layout>
    );
  }

  const orange = [...data.playerStats].sort((a, b) => b.runs - a.runs).slice(0, 5);
  const purple = [...data.playerStats].sort((a, b) => b.wickets - a.wickets).slice(0, 5);
  const mvp = [...data.playerStats].sort((a, b) => b.mvpPoints - a.mvpPoints).slice(0, 5);

  return (
    <Layout leagueId={leagueId}>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold text-white">Tournament Leaderboards</h1>
          <Link to={`/league/${leagueId}/player-stats`} className="text-xs font-bold text-sky-400 hover:underline">
            Full Player Stats Table →
          </Link>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          {[
            { title: 'Orange Cap (Runs)', img: '/assets/trophies/orange-cap.svg', list: orange, val: (s: any) => `${s.runs} R` },
            { title: 'Purple Cap (Wickets)', img: '/assets/trophies/purple-cap.svg', list: purple, val: (s: any) => `${s.wickets} W` },
            { title: 'MVP Race', img: '/assets/trophies/mvp-award.svg', list: mvp, val: (s: any) => `${s.mvpPoints} pts` },
          ].map((board) => (
            <div key={board.title} className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                <img src={board.img} alt="" className="w-10 h-10" />
                <h2 className="font-bold text-white text-sm">{board.title}</h2>
              </div>
              <div className="space-y-2">
                {board.list.map((s: any, i: number) => (
                  <div key={s.id} className="flex items-center justify-between text-xs p-2 rounded bg-slate-900/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-slate-500 font-bold">{i + 1}.</span>
                      <PlayerAvatar src={s.player.portraitUrl} playerId={s.player.id} alt={s.player.name} className="w-7 h-7 rounded object-cover" />
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{s.player.name}</div>
                        <div className="text-[10px] text-slate-400">{FRANCHISE_BY_ID[s.franchiseId]?.code}</div>
                      </div>
                    </div>
                    <span className="font-black text-amber-400">{board.val(s)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}

export function PlayerStatsPage() {
  const { leagueId } = useParams();
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!leagueId) return;
    apiFetch(`/api/leagues/${leagueId}/stats`).then(setData);
  }, [leagueId]);

  if (!data) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading player statistics...</div>
      </Layout>
    );
  }

  const active = data.playerStats.filter((s: any) => s.matches > 0).sort((a: any, b: any) => b.runs - a.runs);

  return (
    <Layout leagueId={leagueId}>
      <div className="space-y-4">
        <h1 className="text-2xl font-extrabold text-white">All Player Statistics</h1>
        <div className="bg-[#111622] border border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-slate-400 border-b border-slate-800 text-left bg-slate-900/60">
              <tr>
                <th className="p-3">Player</th>
                <th className="p-3">Team</th>
                <th className="p-3 text-right">M</th>
                <th className="p-3 text-right">Runs</th>
                <th className="p-3 text-right">HS</th>
                <th className="p-3 text-right">4s/6s</th>
                <th className="p-3 text-right">Wkts</th>
                <th className="p-3 text-right">MVP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {active.map((s: any) => (
                <tr key={s.id}>
                  <td className="p-3 font-bold text-white">{s.player.name}</td>
                  <td className="p-3 text-slate-400">{FRANCHISE_BY_ID[s.franchiseId]?.code}</td>
                  <td className="p-3 text-right">{s.matches}</td>
                  <td className="p-3 text-right font-bold text-amber-400">{s.runs}</td>
                  <td className="p-3 text-right">{s.highestScore}</td>
                  <td className="p-3 text-right">{s.fours}/{s.sixes}</td>
                  <td className="p-3 text-right font-bold text-purple-400">{s.wickets}</td>
                  <td className="p-3 text-right">{s.mvpPoints}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Layout>
  );
}

export function TrophyRoomPage() {
  const { leagueId } = useParams();
  const [data, setData] = useState<any>(null);
  const [overview, setOverview] = useState<any>(null);

  useEffect(() => {
    if (!leagueId) return;
    Promise.all([
      apiFetch(`/api/leagues/${leagueId}`),
      apiFetch(`/api/leagues/${leagueId}/stats`),
    ]).then(([ov, st]) => {
      setOverview(ov);
      setData(st);
    });
  }, [leagueId]);

  if (!overview || !data) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading trophy room...</div>
      </Layout>
    );
  }

  const champ = overview.league.championFranchiseId
    ? FRANCHISE_BY_ID[overview.league.championFranchiseId]
    : null;

  return (
    <Layout leagueId={leagueId} franchiseId={overview.myFranchiseId}>
      <div className="space-y-6">
        <h1 className="text-2xl font-extrabold text-white">Trophy Room &amp; Season Awards</h1>
        {champ ? (
          <div className="bg-[#111622] border border-amber-500/40 rounded-2xl p-6 flex flex-wrap items-center gap-5">
            <img src="/assets/trophies/championship-trophy.svg" alt="Champion" className="w-20 h-20" />
            <div>
              <div className="text-xs font-bold uppercase text-amber-400">{overview.league.seasonName} Champion</div>
              <div className="text-2xl font-black text-white">{champ.name}</div>
            </div>
          </div>
        ) : (
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-6 text-sm text-slate-400 flex items-center gap-3">
            <Trophy className="w-6 h-6 text-amber-400" />
            <span>Complete the league and playoffs to crown the IPL Champion and unlock season awards.</span>
          </div>
        )}

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {data.awards.map((aw: any) => (
            <div key={aw.id} className="bg-[#111622] border border-slate-800 rounded-xl p-4 flex items-center gap-3">
              <Award className="w-8 h-8 text-amber-400 shrink-0" />
              <div>
                <div className="text-xs uppercase text-slate-400">{aw.awardType.replace('_', ' ')}</div>
                <div className="font-bold text-white text-sm">{aw.metricLabel}</div>
                <div className="text-xs text-sky-400">{FRANCHISE_BY_ID[aw.franchiseId]?.name}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}

export function SeasonHistoryPage() {
  const [history, setHistory] = useState<any[]>([]);

  useEffect(() => {
    apiFetch('/api/leagues/history/all').then((d) => setHistory(d.history || []));
  }, []);

  return (
    <Layout>
      <div className="space-y-5">
        <h1 className="text-2xl font-extrabold text-white">Season History</h1>
        {history.length === 0 ? (
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-6 text-sm text-slate-400">
            No completed seasons recorded yet. Finish a tournament to enshrine your champion here!
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {history.map((h) => {
              const champ = FRANCHISE_BY_ID[h.championFranchiseId];
              const runner = FRANCHISE_BY_ID[h.runnerUpFranchiseId];
              return (
                <div key={h.id} className="bg-[#111622] border border-slate-800 rounded-xl p-5 flex items-center gap-4">
                  <TeamLogo franchiseId={champ?.id} src={champ?.assets.logo} alt={champ?.code || ''} className="w-14 h-14 object-contain" />
                  <div>
                    <div className="text-xs text-amber-400 font-semibold">{h.seasonName}</div>
                    <div className="text-lg font-extrabold text-white">Champion: {champ?.name}</div>
                    <div className="text-xs text-slate-400">Runner-up: {runner?.name}</div>
                    <div className="text-xs text-slate-300 mt-1">{h.summary?.finalResult}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Layout>
  );
}
