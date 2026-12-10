import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Play, Users, Calendar, Trophy, Globe, Plus, Shield } from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { apiFetch } from '../lib/api';
import { FRANCHISE_BY_ID } from '@shared/franchises';

export function DashboardPage() {
  const [leagues, setLeagues] = useState<any[]>([]);
  const [accountSummary, setAccountSummary] = useState<any | null>(null);
  const [activeOverview, setActiveOverview] = useState<any | null>(null);
  const [activeMatch, setActiveMatch] = useState<any | null>(null);
  const [squadData, setSquadData] = useState<any | null>(null);
  const [statsData, setStatsData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const [res, dashRes] = await Promise.all([
          apiFetch<{ leagues: any[] }>('/api/leagues'),
          apiFetch<any>('/api/leagues/dashboard').catch(() => null),
        ]);
        if (!mounted) return;
        setLeagues(res.leagues);
        setAccountSummary(dashRes);
        const primary = res.leagues[0];
        if (primary) {
          const [ov, sq, st, activeRes] = await Promise.all([
            apiFetch(`/api/leagues/${primary.id}`),
            apiFetch(`/api/leagues/${primary.id}/squad/${primary.myFranchiseId}`),
            apiFetch(`/api/leagues/${primary.id}/stats`),
            apiFetch<{ activeMatch: any }>(`/api/matches/league/${primary.id}/active`).catch(() => ({ activeMatch: null })),
          ]);
          if (!mounted) return;
          setActiveOverview(ov);
          setActiveMatch(activeRes?.activeMatch || null);
          setSquadData(sq);
          setStatsData(st);
        }
      } catch (err) {
        console.error(err);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  if (loading) {
    return (
      <Layout>
        <div className="p-8 text-slate-400 text-sm">Loading command centre...</div>
      </Layout>
    );
  }

  if (!activeOverview) {
    return (
      <Layout>
        <div className="max-w-3xl mx-auto mt-10 bg-[#111622] border border-slate-800 rounded-2xl p-8 text-center">
          <img src="/assets/trophies/ipl-trophy.svg" alt="Trophy" className="w-16 h-16 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white">Welcome to IPL Captaincy</h1>
          <p className="mt-2 text-sm text-slate-400">
            Start a single-player IPL career against 9 tactical AI franchises, or create a private multiplayer league with friends.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              to="/career/new"
              className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              Start New Career
            </Link>
            <Link
              to="/multiplayer"
              className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm border border-slate-700"
            >
              Join Multiplayer League
            </Link>
          </div>
        </div>
      </Layout>
    );
  }

  const league = activeOverview.league;
  const myFranchiseId = activeOverview.myFranchiseId;
  const franchise = FRANCHISE_BY_ID[myFranchiseId];
  const standings = activeOverview.standings || [];
  const position = standings.findIndex((s: any) => s.franchiseId === myFranchiseId) + 1;
  const myStanding = standings.find((s: any) => s.franchiseId === myFranchiseId);
  const allFx = activeOverview.fixtures || [];

  const upcomingMatch = allFx.find(
    (f: any) =>
      String(f.status).toUpperCase() !== 'COMPLETED' &&
      (f.homeFranchiseId === myFranchiseId || f.awayFranchiseId === myFranchiseId)
  );
  const recentMatch = [...allFx]
    .reverse()
    .find(
      (f: any) =>
        String(f.status).toUpperCase() === 'COMPLETED' &&
        (f.homeFranchiseId === myFranchiseId || f.awayFranchiseId === myFranchiseId)
    );

  const completedCount = allFx.filter((f: any) => String(f.status).toUpperCase() === 'COMPLETED').length;
  const playersList = squadData?.players || [];
  const availableCount = playersList.filter((p: any) => (p.injuredUntilMatch || 0) < league.currentMatchNumber).length;
  const unavailableCount = playersList.length - availableCount;
  const avgOverall = playersList.length
    ? Math.round(playersList.reduce((s: number, p: any) => s + p.overallRating, 0) / playersList.length)
    : 0;

  const topBatter = [...(statsData?.playerStats || [])]
    .filter((s: any) => s.franchiseId === myFranchiseId)
    .sort((a: any, b: any) => b.runs - a.runs)[0];
  const topBowler = [...(statsData?.playerStats || [])]
    .filter((s: any) => s.franchiseId === myFranchiseId)
    .sort((a: any, b: any) => b.wickets - a.wickets)[0];

  return (
    <Layout leagueId={league.id} franchiseId={myFranchiseId}>
      <div className="space-y-5">
        {/* Franchise Banner */}
        <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#111622]">
          <img src={franchise.assets.banner} alt={franchise.name} className="w-full h-36 sm:h-44 object-cover" />
          <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80">
            <div className="flex items-center gap-3.5 min-w-0">
              <TeamLogo franchiseId={franchise.id} src={franchise.assets.logo} alt={franchise.code} className="w-12 h-12 shrink-0 object-contain" />
              <div className="min-w-0">
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-400">
                  {league.seasonName} • {league.name}
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-white truncate">{franchise.name}</h1>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {upcomingMatch && (
                <Link
                  to={`/league/${league.id}/match/${upcomingMatch.id}/prep`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
                >
                  <Play className="w-4 h-4" />
                  <span>Prepare for Match</span>
                </Link>
              )}
              <Link
                to={`/league/${league.id}/squad`}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm border border-slate-700"
              >
                <Users className="w-4 h-4" />
                <span>Manage Squad</span>
              </Link>
            </div>
          </div>
        </div>

        {/* Account-Wide Career Summary */}
        {accountSummary && (
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
              Account Career Overview (All Leagues &amp; Seasons)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
                <div className="text-slate-400">Leagues / Seasons</div>
                <div className="text-lg font-extrabold text-white mt-0.5">
                  {accountSummary.totalLeaguesParticipated} / {accountSummary.totalSeasonsCompleted}
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
                <div className="text-slate-400">Matches (W-L)</div>
                <div className="text-lg font-extrabold text-white mt-0.5">
                  {accountSummary.totalMatchesPlayed} ({accountSummary.totalWins}-{accountSummary.totalLosses})
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
                <div className="text-slate-400">Win Rate</div>
                <div className="text-lg font-extrabold text-emerald-400 mt-0.5">{accountSummary.winPercentage}%</div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
                <div className="text-slate-400">Trophies</div>
                <div className="text-lg font-extrabold text-amber-400 mt-0.5">{accountSummary.totalTrophies}</div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
                <div className="text-slate-400">Career Batting</div>
                <div className="text-lg font-extrabold text-sky-400 mt-0.5">
                  {accountSummary.careerBatting?.runs ?? 0}R
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded-lg p-3">
                <div className="text-slate-400">Career Bowling / Dev</div>
                <div className="text-lg font-extrabold text-purple-400 mt-0.5">
                  {accountSummary.careerBowling?.wickets ?? 0}W • +{accountSummary.playerDevelopment?.totalAttributeProgression ?? 0}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Key Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">League Position</div>
            <div className="mt-1 text-2xl font-black text-white">#{position || '-'}</div>
            <div className="text-xs text-slate-400 mt-1">
              {myStanding?.points ?? 0} pts • NRR {Number(myStanding?.nrr ?? 0).toFixed(3)}
            </div>
          </div>
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Squad Strength</div>
            <div className="mt-1 text-2xl font-black text-sky-400">{avgOverall} OVR</div>
            <div className="text-xs text-slate-400 mt-1">
              {availableCount} available • {unavailableCount} injured
            </div>
          </div>
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Season Progress</div>
            <div className="mt-1 text-2xl font-black text-emerald-400">
              {completedCount}/{allFx.length}
            </div>
            <div className="text-xs text-slate-400 mt-1 capitalize">Status: {league.status}</div>
          </div>
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
            <div className="text-xs text-slate-400">Top Performers</div>
            <div className="mt-1 text-sm font-bold text-white truncate">
              {topBatter ? `${topBatter.player.name} (${topBatter.runs}R)` : 'Season Starting'}
            </div>
            <div className="text-xs text-slate-400 mt-1 truncate">
              {topBowler ? `${topBowler.player.name} (${topBowler.wickets}W)` : 'No wickets yet'}
            </div>
          </div>
        </div>

        {/* Match Cards & Quick Actions */}
        <div className="grid lg:grid-cols-3 gap-4">
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-amber-400 mb-3">
              Upcoming Match
            </div>
            {upcomingMatch ? (
              <div className="space-y-3">
                <div className="text-xs text-slate-400">{upcomingMatch.scheduledLabel} • {upcomingMatch.venue}</div>
                <div className="flex items-center justify-between gap-2 bg-slate-900/90 p-3 rounded-lg border border-slate-800">
                  <div className="flex items-center gap-2">
                    <TeamLogo franchiseId={upcomingMatch.homeFranchiseId} src={FRANCHISE_BY_ID[upcomingMatch.homeFranchiseId]?.assets.logo} alt="" className="w-8 h-8 object-contain" />
                    <span className="font-bold text-sm">{FRANCHISE_BY_ID[upcomingMatch.homeFranchiseId]?.code}</span>
                  </div>
                  <span className="text-xs font-bold text-slate-500">VS</span>
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm">{FRANCHISE_BY_ID[upcomingMatch.awayFranchiseId]?.code}</span>
                    <TeamLogo franchiseId={upcomingMatch.awayFranchiseId} src={FRANCHISE_BY_ID[upcomingMatch.awayFranchiseId]?.assets.logo} alt="" className="w-8 h-8 object-contain" />
                  </div>
                </div>
                <div className="flex gap-2">
                  {upcomingMatch.status === 'SCHEDULED' ? (
                    <Link
                      to={`/league/${league.id}/match/${upcomingMatch.id}/prep`}
                      className="flex-1 text-center py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
                    >
                      Start Match Prep
                    </Link>
                  ) : (
                    <Link
                      to={`/league/${league.id}/match/${upcomingMatch.id}`}
                      className="flex-1 text-center py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-bold text-xs border border-sky-500/30"
                    >
                      Continue Match
                      {activeMatch && activeMatch.fixtureId === upcomingMatch.id
                        ? ` (${FRANCHISE_BY_ID[activeMatch.battingFranchiseId]?.code} ${activeMatch.runs}/${activeMatch.wickets} • ${activeMatch.oversText})`
                        : ''}
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <div className="text-sm text-slate-400">All your matches in this phase are complete. Check Fixtures for Playoffs!</div>
            )}
          </div>

          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Recent Match Result
            </div>
            {recentMatch ? (
              <div className="space-y-3">
                <div className="text-xs text-slate-400">{recentMatch.scheduledLabel}</div>
                <div className="text-sm font-bold text-white">{recentMatch.resultText}</div>
                <Link
                  to={`/league/${league.id}/match/${recentMatch.id}/result`}
                  className="inline-block px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white border border-slate-700"
                >
                  View Scorecard &amp; Poster
                </Link>
              </div>
            ) : (
              <div className="text-sm text-slate-400">No completed matches yet this season.</div>
            )}
          </div>

          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
              Quick Navigation
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Link to={`/league/${league.id}/fixtures`} className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-400" /> Fixtures
              </Link>
              <Link to={`/league/${league.id}/points`} className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium flex items-center gap-2">
                <Trophy className="w-4 h-4 text-sky-400" /> Points Table
              </Link>
              <Link to="/multiplayer" className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-400" /> Multiplayer
              </Link>
              <Link to="/career/new" className="p-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium flex items-center gap-2">
                <Plus className="w-4 h-4 text-purple-400" /> New Career
              </Link>
            </div>
            {leagues.length > 1 && (
              <div className="mt-3 pt-3 border-t border-slate-800">
                <label className="text-[11px] text-slate-400 block mb-1">Switch Active Career</label>
                <select
                  value={league.id}
                  onChange={async (e) => {
                    const id = e.target.value;
                    const chosen = leagues.find((l) => l.id === id);
                    if (!chosen) return;
                    const [ov, sq, st] = await Promise.all([
                      apiFetch(`/api/leagues/${id}`),
                      apiFetch(`/api/leagues/${id}/squad/${chosen.myFranchiseId}`),
                      apiFetch(`/api/leagues/${id}/stats`),
                    ]);
                    setActiveOverview(ov);
                    setSquadData(sq);
                    setStatsData(st);
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                >
                  {leagues.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({FRANCHISE_BY_ID[l.myFranchiseId]?.code})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}
