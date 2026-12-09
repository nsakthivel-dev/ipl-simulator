import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Award, BarChart3, Flame, Shield, Sparkles, Trophy } from 'lucide-react';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import { computeOverProgression } from '@shared/overProgression';
import { evaluatePlayerOfTheMatch } from '@shared/playerOfTheMatch';
import type { DeliveryRecord, InningsState, LiveMatchState } from '@shared/types';
import { PlayerAvatar, TeamLogo } from '../AssetImages';
import { getFranchiseTheme } from '../../lib/franchiseThemes';

interface BroadcastScorecardProps {
  match: LiveMatchState;
  deliveries?: DeliveryRecord[];
  playerPortraits?: Record<string, string>;
  leagueId?: string;
  fixtureId?: string;
  showBackToMatchCentre?: boolean;
  showHeader?: boolean;
}

function calcRunRate(runs: number, legalBalls: number): string {
  if (legalBalls <= 0) return '0.00';
  return ((runs * 6) / legalBalls).toFixed(2);
}

export function BroadcastScorecard({
  match,
  deliveries = [],
  playerPortraits = {},
  leagueId,
  fixtureId,
  showBackToMatchCentre = true,
  showHeader = true,
}: BroadcastScorecardProps) {
  const inningsList = useMemo(
    () => [match.innings1, match.innings2].filter((i): i is InningsState => Boolean(i)),
    [match.innings1, match.innings2]
  );

  const [selectedInnings, setSelectedInnings] = useState<1 | 2>(() =>
    match.innings2 ? 2 : 1
  );

  const activeInnings =
    selectedInnings === 2 && match.innings2 ? match.innings2 : match.innings1;

  const t1 = FRANCHISE_BY_ID[match.innings1.battingFranchiseId];
  const t2 = match.innings2
    ? FRANCHISE_BY_ID[match.innings2.battingFranchiseId]
    : FRANCHISE_BY_ID[match.innings1.bowlingFranchiseId];

  const theme1 = getFranchiseTheme(t1?.id);
  const theme2 = getFranchiseTheme(t2?.id);

  const batTeam = FRANCHISE_BY_ID[activeInnings.battingFranchiseId];
  const bowlTeam = FRANCHISE_BY_ID[activeInnings.bowlingFranchiseId];
  const batTheme = getFranchiseTheme(batTeam?.id);
  const bowlTheme = getFranchiseTheme(bowlTeam?.id);

  const winner = match.winnerFranchiseId ? FRANCHISE_BY_ID[match.winnerFranchiseId] : null;
  const winnerTheme = winner ? getFranchiseTheme(winner.id) : null;

  const isChasingLive =
    match.status !== 'completed' &&
    activeInnings.inningsNumber === 2 &&
    match.innings1;
  const target = isChasingLive ? match.innings1.runs + 1 : null;
  const ballsRemaining = Math.max(0, 120 - activeInnings.legalBalls);
  const runsNeeded = target !== null ? Math.max(0, target - activeInnings.runs) : null;
  const reqRunRate =
    runsNeeded !== null && ballsRemaining > 0
      ? ((runsNeeded * 6) / ballsRemaining).toFixed(2)
      : null;

  // Separate batted vs yet-to-bat
  const battedRows = useMemo(
    () =>
      activeInnings.battingCard.filter(
        (b) =>
          b.balls > 0 ||
          b.runs > 0 ||
          b.isOut ||
          b.playerId === activeInnings.strikerId ||
          b.playerId === activeInnings.nonStrikerId
      ),
    [activeInnings]
  );
  const yetToBatRows = useMemo(
    () =>
      activeInnings.battingCard.filter(
        (b) =>
          b.balls === 0 &&
          b.runs === 0 &&
          !b.isOut &&
          b.playerId !== activeInnings.strikerId &&
          b.playerId !== activeInnings.nonStrikerId
      ),
    [activeInnings]
  );

  const topScorerId = useMemo(() => {
    let bestId: string | null = null;
    let bestRuns = -1;
    let bestBalls = 999;
    for (const b of battedRows) {
      if (b.runs > bestRuns || (b.runs === bestRuns && b.balls < bestBalls)) {
        bestRuns = b.runs;
        bestBalls = b.balls;
        bestId = b.playerId;
      }
    }
    return bestRuns > 0 ? bestId : null;
  }, [battedRows]);

  const activeBowlers = useMemo(
    () => activeInnings.bowlingCard.filter((bw) => bw.ballsBowled > 0),
    [activeInnings.bowlingCard]
  );

  const bestBowlerId = useMemo(() => {
    let bestId: string | null = null;
    let bestWickets = 0;
    let bestRuns = 9999;
    for (const bw of activeBowlers) {
      if (
        bw.wickets > bestWickets ||
        (bw.wickets === bestWickets && bw.wickets > 0 && bw.runsConceded < bestRuns)
      ) {
        bestWickets = bw.wickets;
        bestRuns = bw.runsConceded;
        bestId = bw.playerId;
      }
    }
    return bestId;
  }, [activeBowlers]);

  const topBatter = battedRows.find((b) => b.playerId === topScorerId) || null;
  const bestBowler = activeBowlers.find((bw) => bw.playerId === bestBowlerId) || null;

  // Compute over-by-over & phase analytics strictly from real deliveries
  const overAnalytics = useMemo(
    () => computeOverProgression(deliveries, activeInnings.inningsNumber),
    [deliveries, activeInnings.inningsNumber]
  );

  const partnerships = activeInnings.partnerships || [];
  const fowList = activeInnings.fallOfWickets || [];

  const potm = useMemo(() => {
    if (match.status !== 'completed') return null;
    if (match.playerOfTheMatch) return match.playerOfTheMatch;
    return evaluatePlayerOfTheMatch(match, deliveries, {
      forcedPlayerId: match.playerOfTheMatchId || undefined,
    });
  }, [match, deliveries]);

  const potmFranchise = potm ? FRANCHISE_BY_ID[potm.franchiseId] : null;
  const potmTheme = potmFranchise ? getFranchiseTheme(potmFranchise.id) : null;
  const potmPortrait = potm
    ? potm.portraitUrl || playerPortraits[potm.playerId] || null
    : null;

  return (
    <div className="space-y-5 motion-safe:transition-opacity motion-safe:duration-200">
      {/* 1. PREMIUM MATCH HEADER */}
      {showHeader && (
      <div
        className="relative overflow-hidden rounded-2xl border bg-[#0E131F] p-5 sm:p-6 shadow-xl"
        style={{
          borderColor: winnerTheme ? winnerTheme.borderStrong : theme1.borderSubtle,
          backgroundImage: `linear-gradient(110deg, ${theme1.surfaceTint} 0%, rgba(14, 19, 31, 0.96) 46%, rgba(14, 19, 31, 0.96) 54%, ${theme2.surfaceTint} 100%)`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider">
            <span
              className="px-2.5 py-0.5 rounded-full border"
              style={{
                backgroundColor: match.status === 'completed' ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.16)',
                borderColor: match.status === 'completed' ? 'rgba(16, 185, 129, 0.4)' : 'rgba(245, 158, 11, 0.4)',
                color: match.status === 'completed' ? '#6EE7B7' : '#FCD34D',
              }}
            >
              {match.status === 'completed' ? 'Final Result' : 'Live Match Scorecard'}
            </span>
            {match.conditions?.venue && (
              <span className="text-slate-400">• {match.conditions.venue}</span>
            )}
            {match.conditions?.pitchType && (
              <span className="text-slate-500 capitalize">• {match.conditions.pitchType}</span>
            )}
          </div>

          {showBackToMatchCentre && leagueId && fixtureId && (
            <Link
              to={`/league/${leagueId}/match/${fixtureId}`}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 motion-safe:transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Match Centre</span>
            </Link>
          )}
        </div>

        {/* VS Scoreboard */}
        <div className="grid md:grid-cols-11 items-center gap-4 pt-5">
          {/* Team 1 */}
          <div
            className="md:col-span-5 flex items-center justify-between gap-3 rounded-xl p-3.5 border"
            style={{
              backgroundColor: theme1.surfaceTint,
              borderColor: theme1.borderSubtle,
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo
                franchiseId={t1?.id}
                src={t1?.assets.logo}
                alt={t1?.code || ''}
                className="w-11 h-11 sm:w-12 sm:h-12 object-contain shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: theme1.textOnDark }}>
                  {t1?.code} • 1st Innings
                </div>
                <div className="text-sm sm:text-base font-extrabold text-white truncate">{t1?.name}</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                {match.innings1.runs}/{match.innings1.wickets}
              </div>
              <div className="text-[11px] text-slate-400 tabular-nums">
                {match.innings1.oversText} ov • RR {calcRunRate(match.innings1.runs, match.innings1.legalBalls)}
              </div>
            </div>
          </div>

          {/* VS Badge */}
          <div className="md:col-span-1 flex items-center justify-center">
            <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-[11px] font-black tracking-widest text-slate-400">
              VS
            </span>
          </div>

          {/* Team 2 */}
          <div
            className="md:col-span-5 flex items-center justify-between gap-3 rounded-xl p-3.5 border"
            style={{
              backgroundColor: theme2.surfaceTint,
              borderColor: theme2.borderSubtle,
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo
                franchiseId={t2?.id}
                src={t2?.assets.logo}
                alt={t2?.code || ''}
                className="w-11 h-11 sm:w-12 sm:h-12 object-contain shrink-0"
              />
              <div className="min-w-0">
                <div className="text-[11px] font-extrabold uppercase tracking-wider" style={{ color: theme2.textOnDark }}>
                  {t2?.code} • 2nd Innings
                </div>
                <div className="text-sm sm:text-base font-extrabold text-white truncate">{t2?.name}</div>
              </div>
            </div>
            <div className="text-right shrink-0">
              {match.innings2 ? (
                <>
                  <div className="text-2xl sm:text-3xl font-black text-white tabular-nums">
                    {match.innings2.runs}/{match.innings2.wickets}
                  </div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {match.innings2.oversText} ov • RR {calcRunRate(match.innings2.runs, match.innings2.legalBalls)}
                  </div>
                </>
              ) : (
                <div className="text-xs font-semibold text-slate-500">Yet to bat</div>
              )}
            </div>
          </div>
        </div>

        {/* Result or Live Chase Strip */}
        {(match.marginText || reqRunRate) && (
          <div className="mt-4 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
            {match.marginText ? (
              <div className="flex items-center gap-2 font-extrabold" style={{ color: winnerTheme?.textOnDark || '#FCD34D' }}>
                <Trophy className="w-4 h-4 shrink-0" />
                <span>{match.marginText}</span>
              </div>
            ) : (
              <div className="text-slate-300 font-semibold">
                Target {target} • Need <span className="text-white font-bold">{runsNeeded}</span> off{' '}
                <span className="text-white font-bold">{ballsRemaining}</span> balls
                {reqRunRate && <span className="text-amber-300 ml-2">(RRR {reqRunRate})</span>}
              </div>
            )}
            <div className="text-[11px] text-slate-400">
              Toss: {FRANCHISE_BY_ID[match.tossWinnerId]?.code} elected to {match.tossDecision}
            </div>
          </div>
        )}
      </div>
      )}

      {/* 1B. PLAYER OF THE MATCH SPOTLIGHT */}
      {match.status === 'completed' && potm && potmTheme && (
        <div
          className="relative overflow-hidden rounded-2xl border p-5 sm:p-6 shadow-xl motion-safe:transition-all"
          style={{
            borderColor: potmTheme.borderStrong,
            backgroundImage: `linear-gradient(120deg, ${potmTheme.surfaceTint} 0%, rgba(14, 19, 31, 0.97) 58%, ${potmTheme.surfaceTint} 100%)`,
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 sm:gap-5">
              <div
                className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 bg-slate-900 shrink-0 shadow-lg"
                style={{ borderColor: potmTheme.primary }}
              >
                <PlayerAvatar
                  src={potmPortrait}
                  alt={potm.name}
                  className="w-full h-full object-cover object-top"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase tracking-widest"
                  style={{
                    backgroundColor: potmTheme.badgeBg,
                    borderColor: potmTheme.borderStrong,
                    color: potmTheme.badgeText,
                  }}
                >
                  <Trophy className="w-3 h-3 shrink-0" />
                  <span>PLAYER OF THE MATCH</span>
                </div>

                <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-white truncate">
                  {potm.name}
                </h2>

                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                  {potmFranchise && (
                    <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: potmTheme.textOnDark }}>
                      <TeamLogo
                        franchiseId={potmFranchise.id}
                        src={potmFranchise.assets.logo}
                        alt={potmFranchise.code}
                        className="w-4 h-4 object-contain"
                      />
                      <span>{potmFranchise.name}</span>
                    </span>
                  )}
                  {potm.role && <span className="text-slate-400">• {potm.role}</span>}
                </div>

                {potm.summary && (
                  <div className="text-sm font-extrabold text-white pt-0.5">
                    {potm.summary}
                  </div>
                )}
              </div>
            </div>

            {potm.chips.length > 0 && (
              <div className="flex flex-wrap sm:justify-end gap-2 max-w-md">
                {potm.chips.map((chip) => (
                  <span
                    key={chip}
                    className="px-3 py-1.5 rounded-lg bg-slate-900/90 border text-xs font-bold text-slate-100 tabular-nums"
                    style={{ borderColor: potmTheme.borderSubtle }}
                  >
                    {chip}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. INNINGS NAVIGATION */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap gap-2 bg-[#0E131F] p-1.5 rounded-xl border border-slate-800">
          {inningsList.map((inn) => {
            const tm = FRANCHISE_BY_ID[inn.battingFranchiseId];
            const th = getFranchiseTheme(tm?.id);
            const isSelected = inn.inningsNumber === activeInnings.inningsNumber;
            return (
              <button
                key={inn.inningsNumber}
                type="button"
                onClick={() => setSelectedInnings(inn.inningsNumber)}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-extrabold motion-safe:transition-all border"
                style={{
                  backgroundColor: isSelected ? th.badgeBg : 'transparent',
                  borderColor: isSelected ? th.borderStrong : 'transparent',
                  color: isSelected ? '#FFFFFF' : '#94A3B8',
                }}
              >
                <TeamLogo franchiseId={tm?.id} src={tm?.assets.logo} alt={tm?.code || ''} className="w-4 h-4 object-contain" />
                <span>
                  {inn.inningsNumber === 1 ? '1st Innings' : '2nd Innings'} — {tm?.name}
                </span>
                <span className="tabular-nums opacity-85">
                  {inn.runs}/{inn.wickets}
                </span>
              </button>
            );
          })}
        </div>

        {/* Top Performers Pills */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {topBatter && (
            <div
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-[#111622]"
              style={{ borderColor: batTheme.borderSubtle }}
            >
              <Flame className="w-3.5 h-3.5 shrink-0" style={{ color: batTheme.textOnDark }} />
              <span className="text-slate-400">Top Batter:</span>
              <span className="font-bold text-white">{topBatter.name}</span>
              <span className="font-black tabular-nums" style={{ color: batTheme.textOnDark }}>
                {topBatter.runs} ({topBatter.balls})
              </span>
            </div>
          )}
          {bestBowler && bestBowler.wickets > 0 && (
            <div
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-[#111622]"
              style={{ borderColor: bowlTheme.borderSubtle }}
            >
              <Award className="w-3.5 h-3.5 shrink-0" style={{ color: bowlTheme.textOnDark }} />
              <span className="text-slate-400">Best Bowler:</span>
              <span className="font-bold text-white">{bestBowler.name}</span>
              <span className="font-black tabular-nums" style={{ color: bowlTheme.textOnDark }}>
                {bestBowler.wickets}/{bestBowler.runsConceded} ({bestBowler.overs})
              </span>
            </div>
          )}
        </div>
      </div>

      {/* 3. BATTING & BOWLING SCORECARDS */}
      <div className="grid xl:grid-cols-12 gap-5 items-start">
        {/* BATTING SCORECARD (Batting Team Theme) */}
        <div
          className="xl:col-span-7 bg-[#111622] rounded-2xl border overflow-hidden shadow-lg"
          style={{ borderColor: batTheme.borderSubtle }}
        >
          <div
            className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 border-b"
            style={{
              backgroundColor: batTheme.surfaceTint,
              borderColor: batTheme.borderSubtle,
            }}
          >
            <div className="flex items-center gap-3">
              <TeamLogo franchiseId={batTeam?.id} src={batTeam?.assets.logo} alt={batTeam?.code || ''} className="w-8 h-8 object-contain" />
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: batTheme.textOnDark }}>
                  Batting Card • {batTeam?.code}
                </div>
                <h2 className="text-base font-extrabold text-white">{batTeam?.name}</h2>
              </div>
            </div>
            <div className="text-right">
              <span className="text-xl font-black text-white tabular-nums">
                {activeInnings.runs}/{activeInnings.wickets}
              </span>
              <span className="text-xs text-slate-400 ml-2 tabular-nums">
                ({activeInnings.oversText} ov • CRR {calcRunRate(activeInnings.runs, activeInnings.legalBalls)})
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-[11px] uppercase tracking-wider text-slate-400 bg-slate-900/60 border-b border-slate-800/80 text-left">
                <tr>
                  <th className="py-2.5 pl-5 pr-2">Batter</th>
                  <th className="py-2.5 px-2">Dismissal</th>
                  <th className="py-2.5 px-2 text-right">R</th>
                  <th className="py-2.5 px-2 text-right">B</th>
                  <th className="py-2.5 px-2 text-right">4s</th>
                  <th className="py-2.5 px-2 text-right">6s</th>
                  <th className="py-2.5 pl-2 pr-5 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {battedRows.map((b) => {
                  const isTop = b.playerId === topScorerId;
                  const isCrease =
                    !b.isOut &&
                    (b.playerId === activeInnings.strikerId ||
                      b.playerId === activeInnings.nonStrikerId);
                  return (
                    <tr
                      key={b.playerId}
                      className="motion-safe:transition-colors hover:bg-white/[0.03]"
                      style={isTop ? { backgroundColor: batTheme.surfaceTint } : undefined}
                    >
                      <td className="py-2.5 pl-5 pr-2">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar
                            src={playerPortraits[b.playerId]}
                            alt={b.name}
                            className="w-7 h-7 rounded-full object-cover bg-slate-800 border border-slate-700 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`font-bold truncate ${b.isOut ? 'text-slate-200' : 'text-white'}`}>
                                {b.name}
                              </span>
                              {!b.isOut && (
                                <span
                                  className="px-1.5 py-0.2 rounded text-[9px] font-extrabold uppercase tracking-wider"
                                  style={{ backgroundColor: batTheme.badgeBg, color: batTheme.badgeText }}
                                >
                                  {isCrease ? 'Crease*' : 'Not Out'}
                                </span>
                              )}
                              {isTop && (
                                <Sparkles className="w-3 h-3 shrink-0" style={{ color: batTheme.textOnDark }} />
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-[11px] text-slate-400">
                        {b.isOut ? b.dismissalText : 'not out'}
                      </td>
                      <td
                        className="py-2.5 px-2 text-right font-black tabular-nums text-sm"
                        style={{ color: isTop ? batTheme.textOnDark : '#FFFFFF' }}
                      >
                        {b.runs}
                      </td>
                      <td className="py-2.5 px-2 text-right text-slate-300 tabular-nums">{b.balls}</td>
                      <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">{b.fours}</td>
                      <td className="py-2.5 px-2 text-right text-slate-400 tabular-nums">{b.sixes}</td>
                      <td className="py-2.5 pl-2 pr-5 text-right text-slate-300 tabular-nums">
                        {Number(b.strikeRate).toFixed(1)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Extras + Yet To Bat Footer */}
          <div className="px-5 py-3 bg-slate-900/50 border-t border-slate-800/80 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-400 font-semibold">Extras</span>
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                <span className="font-bold text-white">{activeInnings.extras.total}</span>
                <span className="text-slate-400">
                  (wd {activeInnings.extras.wides}, nb {activeInnings.extras.noBalls}, b {activeInnings.extras.byes}, lb {activeInnings.extras.legByes})
                </span>
              </div>
            </div>
            {yetToBatRows.length > 0 && (
              <div className="pt-1.5 border-t border-slate-800/70 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-300 mr-1.5">
                  {match.status === 'completed' ? 'Did not bat:' : 'Yet to bat:'}
                </span>
                {yetToBatRows.map((p) => p.name).join(', ')}
              </div>
            )}
          </div>
        </div>

        {/* BOWLING SCORECARD (Bowling Team Theme) */}
        <div
          className="xl:col-span-5 bg-[#111622] rounded-2xl border overflow-hidden shadow-lg"
          style={{ borderColor: bowlTheme.borderSubtle }}
        >
          <div
            className="px-5 py-3.5 flex items-center justify-between gap-3 border-b"
            style={{
              backgroundColor: bowlTheme.surfaceTint,
              borderColor: bowlTheme.borderSubtle,
            }}
          >
            <div className="flex items-center gap-3">
              <TeamLogo franchiseId={bowlTeam?.id} src={bowlTeam?.assets.logo} alt={bowlTeam?.code || ''} className="w-8 h-8 object-contain" />
              <div>
                <div className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: bowlTheme.textOnDark }}>
                  Bowling Analysis • {bowlTeam?.code}
                </div>
                <h2 className="text-base font-extrabold text-white">{bowlTeam?.name}</h2>
              </div>
            </div>
            <Shield className="w-5 h-5 shrink-0" style={{ color: bowlTheme.textOnDark }} />
          </div>

          <div className="divide-y divide-slate-800/60">
            {activeBowlers.length === 0 ? (
              <div className="p-5 text-xs text-slate-500">No deliveries bowled yet in this innings.</div>
            ) : (
              activeBowlers.map((bw) => {
                const isBest = bw.playerId === bestBowlerId && bw.wickets > 0;
                return (
                  <div
                    key={bw.playerId}
                    className="px-5 py-3 flex items-center justify-between gap-3 motion-safe:transition-colors hover:bg-white/[0.03]"
                    style={isBest ? { backgroundColor: bowlTheme.surfaceTint } : undefined}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayerAvatar
                        src={playerPortraits[bw.playerId]}
                        alt={bw.name}
                        className="w-8 h-8 rounded-full object-cover bg-slate-800 border border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">{bw.name}</span>
                          {isBest && (
                            <span
                              className="px-1.5 py-0.2 rounded text-[9px] font-extrabold uppercase"
                              style={{ backgroundColor: bowlTheme.badgeBg, color: bowlTheme.badgeText }}
                            >
                              Best
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {bw.overs} ov • M:{bw.maidens} • Dots:{bw.dots}
                          {(bw.wides > 0 || bw.noBalls > 0) && ` • Wd:${bw.wides} Nb:${bw.noBalls}`}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                      <div className="text-right">
                        <div className="text-xs font-semibold text-slate-300">Econ {bw.economy}</div>
                        <div className="text-[11px] text-slate-500">{bw.runsConceded} runs</div>
                      </div>
                      <div
                        className="min-w-[44px] text-center px-2 py-1 rounded-lg border font-black text-sm"
                        style={{
                          backgroundColor: bw.wickets > 0 ? bowlTheme.badgeBg : 'rgba(15, 23, 42, 0.8)',
                          borderColor: bw.wickets > 0 ? bowlTheme.borderStrong : 'rgba(51, 65, 85, 0.6)',
                          color: bw.wickets > 0 ? bowlTheme.badgeText : '#94A3B8',
                        }}
                      >
                        {bw.wickets}W
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* 4. MATCH ANALYTICS (Phases, Over Progression, Fall of Wickets, Partnerships) */}
      {(overAnalytics || fowList.length > 0 || partnerships.length > 0) && (
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Phase Breakdown + Over Progression */}
          {overAnalytics && (
            <div className="lg:col-span-7 bg-[#111622] border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-300">
                  <BarChart3 className="w-4 h-4" style={{ color: batTheme.textOnDark }} />
                  <span>Phase &amp; Over Progression ({batTeam?.code})</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {overAnalytics.phases.map((ph) => (
                  <div
                    key={ph.label}
                    className="rounded-xl p-3 bg-slate-900/80 border border-slate-800"
                  >
                    <div className="text-[10px] font-semibold uppercase text-slate-400">{ph.label}</div>
                    <div className="text-base font-black text-white mt-0.5 tabular-nums">
                      {ph.runs}/{ph.wickets}
                    </div>
                  </div>
                ))}
              </div>

              <div className="pt-2 overflow-x-auto">
                <div className="min-w-[440px]">
                  <div className="flex items-stretch gap-2">
                    {/* Y-Axis Label + Ticks */}
                    <div className="flex items-center gap-1.5 shrink-0 pb-6 pt-6">
                      <span className="text-[9px] font-extrabold uppercase tracking-widest text-slate-500 [writing-mode:vertical-rl] rotate-180">
                        RUNS
                      </span>
                      <div className="h-36 flex flex-col justify-between items-end text-[10px] font-semibold text-slate-400 tabular-nums w-6">
                        {[...overAnalytics.yTicks].reverse().map((tick) => (
                          <span key={tick} className="leading-none">
                            {tick}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Plot Area + Gridlines + Bars */}
                    <div className="flex-1 flex flex-col">
                      <div className="relative h-48 pt-6 pb-0 border-l border-b border-slate-700/80">
                        {/* Horizontal Gridlines aligned to h-36 plot area (bottom 144px) */}
                        <div className="absolute inset-x-0 bottom-0 h-36 pointer-events-none flex flex-col justify-between">
                          {[...overAnalytics.yTicks].reverse().map((tick) => (
                            <div
                              key={tick}
                              className="w-full border-t border-dashed border-slate-800/80"
                            />
                          ))}
                        </div>

                        {/* Over Bars */}
                        <div className="relative z-10 h-full flex items-end gap-1.5 px-2">
                          {overAnalytics.overs.map((o) => {
                            const barHeightPx =
                              o.runs === 0
                                ? 2
                                : Math.max(6, Math.round((o.runs / overAnalytics.yMax) * 144));
                            const tooltipText = `Over ${o.over}${o.isPartial ? ' (in progress)' : ''}: ${o.runs} runs, ${o.wickets} ${
                              o.wickets === 1 ? 'wicket' : 'wickets'
                            } (${o.legalBalls} legal balls${o.extras > 0 ? `, ${o.extras} extras` : ''})`;

                            return (
                              <div
                                key={o.over}
                                title={tooltipText}
                                className="flex-1 flex flex-col items-center justify-end h-full min-w-[16px] group"
                              >
                                {/* Wicket badge (kept strictly above run label) */}
                                <div className="h-4 flex items-center justify-center mb-0.5">
                                  {o.wickets > 0 && (
                                    <span className="px-1 py-0.2 rounded bg-rose-500/20 border border-rose-500/50 text-[9px] font-black text-rose-300 leading-none tabular-nums">
                                      {o.wickets}W
                                    </span>
                                  )}
                                </div>

                                {/* Exact Run Value Above Every Bar */}
                                <span className="text-[10px] font-extrabold text-slate-200 leading-none mb-1 tabular-nums">
                                  {o.runs}
                                </span>

                                {/* Bar */}
                                <div
                                  className="w-full max-w-[26px] rounded-t motion-safe:transition-all group-hover:brightness-110"
                                  style={{
                                    height: `${barHeightPx}px`,
                                    background:
                                      o.wickets > 0
                                        ? `linear-gradient(180deg, #F43F5E 0%, ${batTheme.barFill} 100%)`
                                        : batTheme.barFill,
                                    opacity: o.isPartial ? 0.72 : 0.92,
                                  }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* X-Axis Over Numbers */}
                      <div className="flex items-center gap-1.5 px-2 pt-1.5">
                        {overAnalytics.overs.map((o) => (
                          <div
                            key={o.over}
                            className="flex-1 text-center min-w-[16px] text-[10px] font-semibold text-slate-400 tabular-nums"
                          >
                            {o.over}
                          </div>
                        ))}
                      </div>
                      <div className="text-center text-[9px] font-extrabold uppercase tracking-widest text-slate-500 pt-1">
                        OVERS
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Fall of Wickets & Partnerships */}
          {(fowList.length > 0 || partnerships.length > 0) && (
            <div
              className={`${
                overAnalytics ? 'lg:col-span-5' : 'lg:col-span-12'
              } bg-[#111622] border border-slate-800 rounded-2xl p-5 space-y-4`}
            >
              {fowList.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Fall of Wickets
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {fowList.map((fow) => (
                      <div
                        key={fow.wicket}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] tabular-nums"
                      >
                        <span className="font-bold text-white">
                          {fow.wicket}-{fow.score}
                        </span>{' '}
                        <span className="text-slate-400">
                          ({fow.playerName}, {fow.over})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {partnerships.length > 0 && (
                <div className="space-y-2 pt-2 border-t border-slate-800/80">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                    Partnerships
                  </div>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {partnerships.map((p, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-lg bg-slate-900/80 border border-slate-800 flex items-center justify-between text-xs gap-2"
                      >
                        <span className="text-slate-300 truncate">
                          {p.batter1Name} &amp; {p.batter2Name}
                        </span>
                        <span className="font-bold text-white shrink-0 tabular-nums">
                          {p.runs} ({p.balls})
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
