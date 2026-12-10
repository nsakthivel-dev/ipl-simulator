import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Flame,
  Gavel,
  History,
  MapPin,
  Shield,
  Trophy,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { PlayerAvatar, TeamLogo } from '../components/AssetImages';
import { FRANCHISES, FRANCHISE_BY_ID } from '@shared/franchises';
import { apiFetch } from '../lib/api';
import { getFranchiseTheme } from '../lib/franchiseThemes';

export function FranchiseSelectPage() {
  return (
    <Layout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-white">The 10 Original Franchises</h1>
          <p className="text-sm text-slate-400">
            Every franchise features original branding, home ground dimensions, mascot, jersey, and tactical identity.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {FRANCHISES.map((f) => (
            <div key={f.id} className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="p-4 flex items-center justify-between border-b border-slate-800/80" style={{ backgroundColor: f.secondaryColor }}>
                <TeamLogo franchiseId={f.id} src={f.assets.logo} alt={f.name} className="w-12 h-12 object-contain" />
                <img src={f.assets.jersey} alt={`${f.code} jersey`} className="w-11 h-12" />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="text-xs font-bold uppercase" style={{ color: f.primaryColor }}>
                    {f.code} • {f.city}
                  </div>
                  <h2 className="text-base font-bold text-white">{f.name}</h2>
                  <p className="text-xs text-slate-400 italic mt-0.5">"{f.motto}"</p>
                </div>
                <div className="text-xs text-slate-300 space-y-1 pt-2 border-t border-slate-800/80">
                  <div>Venue: <span className="text-white">{f.homeStadium}</span></div>
                  <div>Mascot: <span className="text-white">{f.mascotName}</span></div>
                  <div className="capitalize">Pitch: <span className="text-amber-400">{f.defaultPitch}</span></div>
                  <div>Boundaries: {f.boundaryDimensions.straight}m / {f.boundaryDimensions.square}m</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}

function formatLakhPrice(lakhs: number): string {
  if (lakhs >= 100) {
    return `₹${(lakhs / 100).toFixed(2)} Cr`;
  }
  return `₹${lakhs} L`;
}

export function MyFranchisePage() {
  const { leagueId } = useParams();
  const [searchParams] = useSearchParams();
  const isImportedBanner = searchParams.get('imported') === '1';
  const [overview, setOverview] = useState<any | null>(null);
  const [squad, setSquad] = useState<any | null>(null);
  const [hof, setHof] = useState<any | null>(null);
  const [scope, setScope] = useState<'all_time' | 'current_season'>('current_season');
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>('');
  const [showAllSignings, setShowAllSignings] = useState(false);
  const [showAllBatters, setShowAllBatters] = useState(false);
  const [showAllBowlers, setShowAllBowlers] = useState(false);

  useEffect(() => {
    setScope('current_season');
    setSelectedSeasonId('');
  }, [leagueId]);

  useEffect(() => {
    if (!leagueId) return;
    (async () => {
      const ov = await apiFetch<any>(`/api/leagues/${leagueId}`);
      setOverview(ov);
      if (ov.myFranchiseId) {
        const [sq, hofData] = await Promise.all([
          apiFetch(`/api/leagues/${leagueId}/squad/${ov.myFranchiseId}`),
          apiFetch(
            `/api/leagues/${leagueId}/franchise/${ov.myFranchiseId}/hall-of-fame?scope=${scope}${
              selectedSeasonId ? `&seasonLeagueId=${encodeURIComponent(selectedSeasonId)}` : ''
            }`
          ),
        ]);
        setSquad(sq);
        setHof(hofData);
      }
    })();
  }, [leagueId, scope, selectedSeasonId]);

  if (!overview || !squad) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading franchise headquarters...</div>
      </Layout>
    );
  }

  const f = FRANCHISE_BY_ID[overview.myFranchiseId];
  const theme = getFranchiseTheme(f.id);
  const nextFx = (overview.fixtures || []).find((fx: any) => fx.isNextFixture);
  const myNextMatch = (overview.fixtures || []).find(
    (fx: any) =>
      String(fx.status).toUpperCase() !== 'COMPLETED' &&
      (fx.homeFranchiseId === f.id || fx.awayFranchiseId === f.id)
  );

  const expensiveList = showAllSignings
    ? hof?.allExpensiveSignings || []
    : hof?.topExpensiveSignings || [];
  const battingList = showAllBatters
    ? hof?.fullBattingLeaderboard || []
    : hof?.topBattingLegends || [];
  const bowlingList = showAllBowlers
    ? hof?.fullBowlingLeaderboard || []
    : hof?.topBowlingLegends || [];

  return (
    <Layout leagueId={leagueId} franchiseId={f.id}>
      <div className="space-y-6">
        {(isImportedBanner || overview.auctionIntegration) && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                  AUCTION IMPORTED SUCCESSFULLY — YOUR IPL LEAGUE IS READY.
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  All 10 auction squads, retained players, and winning prices are active across this league.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/league/${leagueId}/squad`}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
              >
                View Squad
              </Link>
              <Link
                to={`/league/${leagueId}/fixtures`}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
              >
                Open Fixtures
              </Link>
            </div>
          </div>
        )}

        {/* 1. FRANCHISE IDENTITY HERO */}
        <section
          className="relative overflow-hidden rounded-2xl border bg-[#0E131F] shadow-xl"
          style={{
            borderColor: theme.borderStrong,
            backgroundImage: `linear-gradient(125deg, ${theme.surfaceTint} 0%, rgba(14, 19, 31, 0.96) 55%, ${theme.surfaceTint} 100%)`,
          }}
        >
          <div className="relative p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl p-3 flex items-center justify-center border shrink-0 shadow-lg"
                style={{
                  backgroundColor: f.secondaryColor,
                  borderColor: theme.borderStrong,
                }}
              >
                <TeamLogo
                  franchiseId={f.id}
                  src={f.assets.logo}
                  alt={f.code}
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className="px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-widest border"
                    style={{
                      backgroundColor: theme.badgeBg,
                      borderColor: theme.borderStrong,
                      color: theme.badgeText,
                    }}
                  >
                    {f.code} • {f.city}
                  </span>
                  <span className="text-xs font-semibold text-slate-300">
                    {hof?.seasonName || overview.league?.seasonName}
                  </span>
                  {hof?.currentStanding && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-700 text-[11px] font-bold text-white tabular-nums">
                      Rank #{hof.currentStanding.position} • {hof.currentStanding.points} pts (NRR {hof.currentStanding.nrr >= 0 ? '+' : ''}{hof.currentStanding.nrr})
                    </span>
                  )}
                </div>

                <h1 className="text-3xl sm:text-4xl font-black tracking-tight text-white">
                  {f.name}
                </h1>
                <p className="text-sm italic text-slate-300">
                  &ldquo;{f.motto}&rdquo; — Official Franchise Identity, Hall of Fame &amp; Record Book
                </p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400 pt-1">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" style={{ color: theme.textOnDark }} />
                    <span>{f.homeStadium}</span>
                  </span>
                  <span className="capitalize">Pitch: {f.defaultPitch}</span>
                  <span>
                    Squad: {squad.players.length}/25 • OS {squad.players.filter((p: any) => p.isOverseas).length}/8
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-3 shrink-0">
              <div className="flex items-center gap-3 bg-slate-900/80 border border-slate-800 rounded-xl px-3.5 py-2">
                <img src={f.assets.mascot} alt={f.mascotName} className="w-10 h-10 object-contain" />
                <img src={f.assets.jersey} alt={`${f.code} kit`} className="w-9 h-10 object-contain" />
                <div className="text-[11px] text-slate-300">
                  <div className="font-bold text-white">{f.mascotName}</div>
                  <div className="text-slate-400">Official Identity</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Link
                  to={`/league/${leagueId}/squad`}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700"
                >
                  Squad
                </Link>
                <Link
                  to={`/league/${leagueId}/xi`}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700"
                >
                  Playing XI
                </Link>
                {nextFx?.isAiOnly ? (
                  <Link
                    to={`/league/${leagueId}/training`}
                    className="px-3.5 py-2 rounded-lg text-xs font-extrabold text-slate-950"
                    style={{ backgroundColor: theme.primary }}
                  >
                    Training Centre
                  </Link>
                ) : myNextMatch?.isNextFixture ? (
                  <Link
                    to={`/league/${leagueId}/match/${myNextMatch.id}/prep`}
                    className="px-3.5 py-2 rounded-lg text-xs font-extrabold text-slate-950"
                    style={{ backgroundColor: theme.primary }}
                  >
                    Next Match Prep
                  </Link>
                ) : (
                  <Link
                    to={`/league/${leagueId}/fixtures`}
                    className="px-3.5 py-2 rounded-lg text-xs font-extrabold text-slate-950"
                    style={{ backgroundColor: theme.primary }}
                  >
                    Fixtures
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* SCOPE & SEASON FILTER BAR */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#111622] border border-slate-800 rounded-xl px-4 py-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
            <Shield className="w-4 h-4" style={{ color: theme.textOnDark }} />
            <span>Franchise Record Scope:</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setScope('all_time');
                setSelectedSeasonId('');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                scope === 'all_time' && !selectedSeasonId
                  ? 'text-slate-950 border-transparent'
                  : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
              style={
                scope === 'all_time' && !selectedSeasonId
                  ? { backgroundColor: theme.primary }
                  : undefined
              }
            >
              All-Time
            </button>
            <button
              type="button"
              onClick={() => {
                setScope('current_season');
                setSelectedSeasonId('');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                scope === 'current_season' && !selectedSeasonId
                  ? 'text-slate-950 border-transparent'
                  : 'bg-slate-900 text-slate-300 border-slate-700'
              }`}
              style={
                scope === 'current_season' && !selectedSeasonId
                  ? { backgroundColor: theme.primary }
                  : undefined
              }
            >
              Current Season
            </button>

            {(hof?.achievements?.seasonTimeline?.length || 0) > 1 && (
              <select
                value={selectedSeasonId}
                onChange={(e) => {
                  setSelectedSeasonId(e.target.value);
                  if (e.target.value) setScope('current_season');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
              >
                <option value="">Filter by Season...</option>
                {hof.achievements.seasonTimeline.map((s: any) => (
                  <option key={s.leagueId} value={s.leagueId}>
                    {s.seasonName} ({s.leagueName})
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* 2. MOST EXPENSIVE SIGNINGS — ALL TIME (Auction Gold Treatment) */}
        <section className="rounded-2xl border border-amber-500/35 bg-[#12141B] overflow-hidden shadow-lg">
          <div className="px-5 py-4 border-b border-amber-500/20 bg-amber-500/[0.06] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Gavel className="w-5 h-5 text-amber-400" />
              <div>
                <h2 className="text-base font-black uppercase tracking-wider text-white">
                  Most Expensive Signings — {scope === 'all_time' ? 'All Time' : 'This Season'}
                </h2>
                <p className="text-[11px] text-amber-200/80">
                  Verified auction acquisitions ranked by winning bid price (retained players excluded)
                </p>
              </div>
            </div>
            {(hof?.allExpensiveSignings?.length || 0) > 5 && (
              <button
                type="button"
                onClick={() => setShowAllSignings((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-bold text-amber-300 hover:text-amber-200"
              >
                <span>{showAllSignings ? 'Show Top 5' : `View All (${hof.allExpensiveSignings.length})`}</span>
                {showAllSignings ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {expensiveList.length === 0 ? (
            <div className="p-5 text-xs text-slate-400">
              No auction-purchased player records exist for this franchise in the selected scope.
            </div>
          ) : (
            <div className="p-5 grid md:grid-cols-12 gap-4 items-stretch">
              {/* Record #1 Spotlight */}
              {expensiveList[0] && (
                <Link
                  to={`/league/${leagueId}/player/${expensiveList[0].playerId}`}
                  className="md:col-span-5 rounded-xl border border-amber-500/40 bg-gradient-to-br from-amber-500/15 via-slate-900 to-slate-950 p-4 flex flex-col justify-between gap-3 hover:border-amber-400 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black uppercase">
                      <Crown className="w-3 h-3" /> #1 Record Signing
                    </span>
                    <span className="text-[11px] text-amber-300 font-semibold">
                      {expensiveList[0].seasonName}
                    </span>
                  </div>
                  <div className="flex items-center gap-3.5">
                    <PlayerAvatar
                      src={expensiveList[0].portraitUrl}
                      playerId={expensiveList[0].playerId}
                      alt={expensiveList[0].name}
                      className="w-16 h-16 rounded-xl object-cover object-top bg-slate-800 border border-amber-500/40 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-lg font-black text-white truncate">{expensiveList[0].name}</div>
                      <div className="text-xs text-slate-300">
                        {expensiveList[0].role} • {expensiveList[0].nationality}
                      </div>
                      <div className="text-xl font-black text-amber-400 mt-1 tabular-nums">
                        {formatLakhPrice(expensiveList[0].purchasePriceLakh)}
                      </div>
                    </div>
                  </div>
                </Link>
              )}

              {/* Signings #2–#5+ */}
              <div className="md:col-span-7 divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-slate-950/60">
                {expensiveList.slice(1).map((sig: any, idx: number) => (
                  <Link
                    key={`${sig.playerId}-${sig.leagueId}`}
                    to={`/league/${leagueId}/player/${sig.playerId}`}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-white/[0.03] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="text-xs font-black text-amber-400/80 w-5 tabular-nums">
                        #{idx + 2}
                      </span>
                      <PlayerAvatar
                        src={sig.portraitUrl}
                        playerId={sig.playerId}
                        alt={sig.name}
                        className="w-9 h-9 rounded-full object-cover object-top bg-slate-800 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{sig.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {sig.role} • {sig.nationality} • {sig.seasonName}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-black text-amber-400 tabular-nums">
                        {formatLakhPrice(sig.purchasePriceLakh)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {sig.inCurrentSquad ? 'Active Squad' : 'Historical'}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* 3. BATTING LEGENDS & BOWLING LEGENDS */}
        <div className="grid xl:grid-cols-12 gap-5 items-start">
          {/* BATTING LEGENDS (Franchise-Themed Editorial) */}
          <section
            className="xl:col-span-6 bg-[#111622] rounded-2xl border overflow-hidden shadow-lg"
            style={{ borderColor: theme.borderSubtle }}
          >
            <div
              className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-2"
              style={{
                backgroundColor: theme.surfaceTint,
                borderColor: theme.borderSubtle,
              }}
            >
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4" style={{ color: theme.textOnDark }} />
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-white">
                    Batting Legends — {scope === 'all_time' ? 'All Time' : 'This Season'}
                  </h2>
                  <p className="text-[10px] text-slate-400">
                    Ranked by Batting Average ({hof?.qualificationRules?.batting || 'Min 1 innings'})
                  </p>
                </div>
              </div>
              {(hof?.fullBattingLeaderboard?.length || 0) > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllBatters((v) => !v)}
                  className="text-xs font-bold hover:underline"
                  style={{ color: theme.textOnDark }}
                >
                  {showAllBatters ? 'Top 5' : `Full Leaderboard (${hof.fullBattingLeaderboard.length})`}
                </button>
              )}
            </div>

            {battingList.length === 0 ? (
              <div className="p-5 text-xs text-slate-400">
                No qualified batting innings recorded yet for this scope.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-[10px] uppercase tracking-wider text-slate-400 bg-slate-900/60 border-b border-slate-800 text-left">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2">#</th>
                      <th className="py-2.5 px-2">Player</th>
                      <th className="py-2.5 px-2 text-right">M</th>
                      <th className="py-2.5 px-2 text-right">I</th>
                      <th className="py-2.5 px-2 text-right">Runs</th>
                      <th className="py-2.5 px-2 text-right">Avg</th>
                      <th className="py-2.5 px-2 text-right">SR</th>
                      <th className="py-2.5 pl-2 pr-4 text-right">HS</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {battingList.map((b: any, idx: number) => (
                      <tr key={b.playerId} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pl-4 pr-2 font-black tabular-nums" style={{ color: idx === 0 ? theme.textOnDark : '#94A3B8' }}>
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-2">
                          <Link to={`/league/${leagueId}/player/${b.playerId}`} className="flex items-center gap-2 hover:underline">
                            <PlayerAvatar
                              src={b.portraitUrl}
                              playerId={b.playerId}
                              alt={b.name}
                              className="w-7 h-7 rounded-full object-cover object-top bg-slate-800 shrink-0"
                            />
                            <span className="font-bold text-white truncate max-w-[130px]">{b.name}</span>
                          </Link>
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">{b.matches}</td>
                        <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">{b.innings}</td>
                        <td className="py-2.5 px-2 text-right font-bold text-white tabular-nums">{b.runs}</td>
                        <td className="py-2.5 px-2 text-right font-black tabular-nums" style={{ color: theme.textOnDark }}>
                          {b.average}
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-300 tabular-nums">{b.strikeRate}</td>
                        <td className="py-2.5 pl-2 pr-4 text-right text-slate-300 tabular-nums">{b.highestScore}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* BOWLING LEGENDS (Contrasting Bowling Treatment) */}
          <section className="xl:col-span-6 bg-[#111622] rounded-2xl border border-sky-500/25 overflow-hidden shadow-lg">
            <div className="px-5 py-3.5 border-b border-sky-500/20 bg-sky-500/[0.06] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-sky-400" />
                <div>
                  <h2 className="text-sm font-black uppercase tracking-wider text-white">
                    Bowling Legends — {scope === 'all_time' ? 'All Time' : 'This Season'}
                  </h2>
                  <p className="text-[10px] text-slate-400">
                    Ranked by Economy Rate ({hof?.qualificationRules?.bowling || 'Min 1.0 overs'})
                  </p>
                </div>
              </div>
              {(hof?.fullBowlingLeaderboard?.length || 0) > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllBowlers((v) => !v)}
                  className="text-xs font-bold text-sky-400 hover:underline"
                >
                  {showAllBowlers ? 'Top 5' : `Full Leaderboard (${hof.fullBowlingLeaderboard.length})`}
                </button>
              )}
            </div>

            {bowlingList.length === 0 ? (
              <div className="p-5 text-xs text-slate-400">
                No qualified bowling spells recorded yet for this scope.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-[10px] uppercase tracking-wider text-slate-400 bg-slate-900/60 border-b border-slate-800 text-left">
                    <tr>
                      <th className="py-2.5 pl-4 pr-2">#</th>
                      <th className="py-2.5 px-2">Player</th>
                      <th className="py-2.5 px-2 text-right">M</th>
                      <th className="py-2.5 px-2 text-right">O</th>
                      <th className="py-2.5 px-2 text-right">W</th>
                      <th className="py-2.5 px-2 text-right">R</th>
                      <th className="py-2.5 px-2 text-right">Econ</th>
                      <th className="py-2.5 pl-2 pr-4 text-right">Best</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {bowlingList.map((bw: any, idx: number) => (
                      <tr key={bw.playerId} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pl-4 pr-2 font-black tabular-nums text-sky-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-2">
                          <Link to={`/league/${leagueId}/player/${bw.playerId}`} className="flex items-center gap-2 hover:underline">
                            <PlayerAvatar
                              src={bw.portraitUrl}
                              playerId={bw.playerId}
                              alt={bw.name}
                              className="w-7 h-7 rounded-full object-cover object-top bg-slate-800 shrink-0"
                            />
                            <span className="font-bold text-white truncate max-w-[130px]">{bw.name}</span>
                          </Link>
                        </td>
                        <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">{bw.matches}</td>
                        <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">{bw.overs}</td>
                        <td className="py-2.5 px-2 text-right font-bold text-white tabular-nums">{bw.wickets}</td>
                        <td className="py-2.5 px-2 text-right text-slate-300 tabular-nums">{bw.runsConceded}</td>
                        <td className="py-2.5 px-2 text-right font-black text-sky-400 tabular-nums">
                          {bw.economy}
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right text-slate-300 tabular-nums">
                          {bw.bestFigures || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        {/* 4. FRANCHISE RECORD BOOK & PLAYER MILESTONES */}
        <section className="bg-[#111622] border border-slate-800 rounded-2xl p-5 space-y-5">
          <div className="flex items-center gap-2 border-b border-slate-800 pb-3">
            <BookOpen className="w-4 h-4" style={{ color: theme.textOnDark }} />
            <h2 className="text-sm font-black uppercase tracking-wider text-white">
              Franchise Record Book &amp; Player Milestones
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-5">
            {/* Team Records */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Team Match Records
              </div>
              <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-slate-950/60 text-xs">
                {[
                  ['Highest Team Total', hof?.teamRecords?.highestTotal ? `${hof.teamRecords.highestTotal.score} vs ${hof.teamRecords.highestTotal.vs}` : 'Unavailable'],
                  ['Lowest Team Total', hof?.teamRecords?.lowestTotal ? `${hof.teamRecords.lowestTotal.score} vs ${hof.teamRecords.lowestTotal.vs}` : 'Unavailable'],
                  ['Highest Successful Chase', hof?.teamRecords?.highestChase ? `${hof.teamRecords.highestChase.score} vs ${hof.teamRecords.highestChase.vs}` : 'Unavailable'],
                  ['Biggest Victory (Runs)', hof?.teamRecords?.biggestWinRuns ? `${hof.teamRecords.biggestWinRuns.text} vs ${hof.teamRecords.biggestWinRuns.vs}` : 'Unavailable'],
                  ['Biggest Victory (Wickets)', hof?.teamRecords?.biggestWinWickets ? `${hof.teamRecords.biggestWinWickets.text} vs ${hof.teamRecords.biggestWinWickets.vs}` : 'Unavailable'],
                  ['Longest Winning Streak', `${hof?.teamRecords?.longestWinningStreak ?? 0} matches`],
                  ['Overall Wins / Played', `${hof?.teamRecords?.totalWins ?? 0} / ${hof?.teamRecords?.matchesPlayed ?? 0}`],
                ].map(([label, val]) => (
                  <div key={label} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-400">{label}</span>
                    <span className="font-bold text-white tabular-nums">{val}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Player Milestones */}
            <div className="space-y-2.5">
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                Franchise Player Milestones
              </div>
              <div className="divide-y divide-slate-800/70 rounded-xl border border-slate-800 bg-slate-950/60 text-xs">
                {[
                  ['Most Runs', hof?.playerMilestones?.mostRuns, 'runs'],
                  ['Most Wickets', hof?.playerMilestones?.mostWickets, 'wkts'],
                  ['Most Sixes', hof?.playerMilestones?.mostSixes, '6s'],
                  ['Most Fours', hof?.playerMilestones?.mostFours, '4s'],
                  ['Most POTM Awards', hof?.playerMilestones?.mostPotm, 'awards'],
                  ['Most Catches', hof?.playerMilestones?.mostCatches, 'catches'],
                  ['Best Batting Score', hof?.playerMilestones?.bestBatting, 'runs'],
                  ['Best Bowling Figures', hof?.playerMilestones?.bestBowling, ''],
                ].map(([label, item, suffix]: any) => (
                  <div key={label} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <span className="text-slate-400">{label}</span>
                    {item ? (
                      <Link
                        to={`/league/${leagueId}/player/${item.playerId}`}
                        className="font-bold text-white hover:underline tabular-nums"
                      >
                        {item.name} — <span style={{ color: theme.textOnDark }}>{item.value}{suffix ? ` ${suffix}` : ''}</span>
                      </Link>
                    ) : (
                      <span className="text-slate-500">Unavailable</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* 5. IN-GAME FRANCHISE HISTORY & TROPHY CABINET */}
        <section className="bg-[#111622] border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-amber-400" />
              <h2 className="text-sm font-black uppercase tracking-wider text-white">
                In-Game Franchise History &amp; Trophy Cabinet
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs font-bold">
              <span className="inline-flex items-center gap-1 text-amber-400">
                <Trophy className="w-3.5 h-3.5" />
                Titles: {hof?.achievements?.inGameTitles ?? 0}
              </span>
              <span className="text-slate-400">
                Runner-ups: {hof?.achievements?.runnerUpFinishes ?? 0}
              </span>
              <span className="text-slate-400">
                Seasons: {hof?.achievements?.seasonsPlayed ?? 1}
              </span>
            </div>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1">
            {(hof?.achievements?.seasonTimeline || []).map((s: any) => (
              <div
                key={s.leagueId}
                className="min-w-[220px] rounded-xl p-4 bg-slate-950/70 border border-slate-800 space-y-1.5 shrink-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white truncate">{s.seasonName}</span>
                  {s.isChampion ? (
                    <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-black">
                      CHAMPION
                    </span>
                  ) : s.isRunnerUp ? (
                    <span className="px-2 py-0.5 rounded bg-slate-700 text-white text-[10px] font-bold">
                      RUNNER-UP
                    </span>
                  ) : null}
                </div>
                <div className="text-[11px] text-slate-400 truncate">{s.leagueName}</div>
                <div className="text-xs font-bold text-slate-200 tabular-nums pt-1">
                  P {s.played} • W {s.won} • L {s.lost} • {s.points} pts
                </div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  NRR {s.nrr >= 0 ? '+' : ''}{s.nrr}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </Layout>
  );
}
