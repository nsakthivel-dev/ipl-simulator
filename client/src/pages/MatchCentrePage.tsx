import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Play, FastForward, Pause, SkipForward, Trophy, X, RotateCw } from 'lucide-react';
import { Layout } from '../components/Layout';
import { PlayerAvatar, TeamLogo } from '../components/AssetImages';
import { CricketField2D } from '../components/CricketField2D';
import { BroadcastScorecard } from '../components/scorecard/BroadcastScorecard';
import { FormBadge } from '../components/TrainingCentrePanel';
import { getFranchiseTheme } from '../lib/franchiseThemes';
import { apiFetch } from '../lib/api';
import { soundEngine } from '../lib/sound';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import { getPlayerIntelligence } from '@shared/playerIntelligence';
import { computeOverProgression } from '@shared/overProgression';
import type {
  BatterApproach,
  BowlingLine,
  BowlingPlan,
  BowlingPosition,
  BowlingStyle,
  DeliveryLength,
  DeliveryRecord,
  FieldPreset,
  FielderPosition,
  LiveMatchState,
  TeamBattingApproach,
} from '@shared/types';
import {
  BOWLING_LINE_LABELS,
  BOWLING_POSITION_LABELS,
  DELIVERY_LENGTH_LABELS,
  getBowlingArm,
  getSupportedLengthsForBowler,
  getSupportedVariationsForBowler,
  mapVariationToLegacyStrategy,
  validateLiveBowlingTactics,
} from '@shared/bowlingCapabilities';
import { getStableDeliveryKey, reconcileDeliveries } from '@shared/deliveryFeed';

export function MatchCentrePage() {
  const { leagueId, fixtureId } = useParams();
  const navigate = useNavigate();
  const [match, setMatch] = useState<LiveMatchState | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [recommendation, setRecommendation] = useState<any>(null);
  const [myFranchiseId, setMyFranchiseId] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [editingField, setEditingField] = useState(false);
  const [draftField, setDraftField] = useState<FielderPosition[] | null>(null);
  const [editingEnd, setEditingEnd] = useState<1 | 2 | null>(null);
  const [tacticError, setTacticError] = useState('');
  const [playerLiveMeta, setPlayerLiveMeta] = useState<Record<string, any>>({});
  const [inspectedPlayerId, setInspectedPlayerId] = useState<string | null>(null);
  const [cardFlipped, setCardFlipped] = useState(false);
  const [confirmFastSim, setConfirmFastSim] = useState(false);

  const loadMatch = async () => {
    if (!fixtureId || !leagueId) return;
    const tossStatus = await apiFetch<any>(`/api/matches/${fixtureId}/toss`);
    if (!tossStatus.matchStatus && !tossStatus.preparationCompleted) {
      navigate(`/league/${leagueId}/match/${fixtureId}/prep`, { replace: true });
      return;
    }
    if (
      tossStatus.matchStatus === 'scheduled' ||
      (!tossStatus.matchStatus && (!tossStatus.tossState || !tossStatus.tossState.confirmed))
    ) {
      navigate(`/league/${leagueId}/match/${fixtureId}/toss`, { replace: true });
      return;
    }
    const [ov, data] = await Promise.all([
      apiFetch(`/api/leagues/${leagueId}`),
      apiFetch(`/api/matches/${fixtureId}`),
    ]);
    setMyFranchiseId(ov.myFranchiseId || '');
    setMatch(data.match);
    setDeliveries(reconcileDeliveries([], data.deliveries || [], 'replace', data.match?.matchId));
    setRecommendation(data.recommendation);
    if (data.playerLiveMeta) setPlayerLiveMeta(data.playerLiveMeta);
  };

  useEffect(() => {
    loadMatch();
    if (!fixtureId) return;
    const socket = io();
    socket.emit('match:join', { fixtureId });
    const onMatchState = ({ state, newDeliveries }: { state: LiveMatchState; newDeliveries: DeliveryRecord[] }) => {
      if (!state || state.fixtureId !== fixtureId) return;
      setMatch(state);
      if (newDeliveries?.length) {
        setDeliveries((prev) => reconcileDeliveries(prev, newDeliveries, 'merge', state.matchId));
      }
    };
    socket.on('match:state', onMatchState);
    return () => {
      socket.off('match:state', onMatchState);
      socket.disconnect();
    };
  }, [fixtureId]);

  const handleStep = async (mode: 'ball' | 'over' | 'innings' | 'full') => {
    if (!fixtureId || busy) return;
    setBusy(true);
    const operationId = `op_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const res = await apiFetch<{ match: LiveMatchState; newDeliveries: DeliveryRecord[] }>(
        `/api/matches/${fixtureId}/step`,
        { method: 'POST', body: JSON.stringify({ mode, operationId }) }
      );
      setMatch(res.match);
      if (res.newDeliveries?.length) {
        setDeliveries((prev) => reconcileDeliveries(prev, res.newDeliveries, 'merge', res.match.matchId));
        const last = res.newDeliveries.at(-1);
        if (last) {
          if (last.isWicket) soundEngine.playWicket();
          else if (last.isSix) soundEngine.playSix();
          else if (last.isFour) soundEngine.playBoundary();
          else soundEngine.playBatHit();
        }
      }
      if (res.match.status === 'completed') soundEngine.playVictory();
    } finally {
      setBusy(false);
    }
  };

  const handlePauseToggle = async () => {
    if (!fixtureId || !match) return;
    const res = await apiFetch<{ match: LiveMatchState }>(`/api/matches/${fixtureId}/pause`, {
      method: 'POST',
      body: JSON.stringify({ paused: match.status !== 'paused' }),
    });
    setMatch(res.match);
  };

  const updateTactic = async (
    patch: any,
    newBowlerId?: string,
    endAssignment?: { end: 1 | 2; bowlerId: string }
  ) => {
    if (!fixtureId) return;
    setTacticError('');
    try {
      const res = await apiFetch<{ match: LiveMatchState }>(`/api/matches/${fixtureId}/tactics`, {
        method: 'POST',
        body: JSON.stringify({ tactics: patch, newBowlerId, endAssignment }),
      });
      setMatch(res.match);
      return true;
    } catch (err: any) {
      setTacticError(err.message || 'Failed to update tactics');
      return false;
    }
  };

  if (!match) {
    return (
      <Layout leagueId={leagueId} franchiseId={myFranchiseId}>
        <div className="p-6 text-slate-400 text-sm">Loading Match Centre...</div>
      </Layout>
    );
  }

  const inn = match.currentInnings === 1 ? match.innings1 : match.innings2!;
  const batTeam = FRANCHISE_BY_ID[inn.battingFranchiseId];
  const bowlTeam = FRANCHISE_BY_ID[inn.bowlingFranchiseId];
  const batTheme = getFranchiseTheme(batTeam?.id);
  const bowlTheme = getFranchiseTheme(bowlTeam?.id);
  const currentOver = Math.floor(inn.legalBalls / 6);
  const phase = currentOver < 6 ? 'powerplay' : currentOver < 15 ? 'middle' : 'death';
  const phaseLabel = phase === 'powerplay' ? 'Powerplay (1-6)' : phase === 'middle' ? 'Middle Overs (7-15)' : 'Death Overs (16-20)';

  const crr = inn.legalBalls > 0 ? ((inn.runs / inn.legalBalls) * 6).toFixed(2) : '0.00';
  const ballsLeft = 120 - inn.legalBalls;
  const projectedScore = inn.legalBalls >= 6 ? Math.round((inn.runs / inn.legalBalls) * 120) : null;
  const runsNeeded = inn.target ? Math.max(0, inn.target - inn.runs) : null;
  const rrr =
    runsNeeded !== null && ballsLeft > 0 ? ((runsNeeded / ballsLeft) * 6).toFixed(2) : null;
  const wicketsLeft = Math.max(0, 10 - inn.wickets);

  const striker = inn.battingCard.find((b) => b.playerId === inn.strikerId);
  const nonStriker = inn.battingCard.find((b) => b.playerId === inn.nonStrikerId);
  const currentBowler = inn.bowlingCard.find((b) => b.playerId === inn.currentBowlerId);
  const activePartnership = inn.partnerships.at(-1);

  const bowlTactics =
    inn.bowlingFranchiseId === match.homeFranchiseId ? match.homeTactics : match.awayTactics;
  const batTactics =
    inn.battingFranchiseId === match.homeFranchiseId ? match.homeTactics : match.awayTactics;

  const myTactics = myFranchiseId === match.homeFranchiseId ? match.homeTactics : match.awayTactics;
  const userIsBatting = myFranchiseId === inn.battingFranchiseId;
  const userIsBowling = myFranchiseId === inn.bowlingFranchiseId;
  const lastBall = deliveries.at(-1) || match.recentDeliveries.at(-1) || null;
  const currentOverDeliveries = deliveries.filter(
    (d) => d.inningsNumber === inn.inningsNumber && d.over === currentOver
  );
  const overProg = computeOverProgression(deliveries, inn.inningsNumber);
  const recentOvers = overProg ? overProg.overs.slice(-6) : [];
  const nextUpBatter = inn.battingCard.find(
    (b) => !b.isOut && b.playerId !== inn.strikerId && b.playerId !== inn.nonStrikerId && b.balls === 0
  );

  const getPlayerIntel = (pid?: string | null) => {
    if (!pid) return null;
    const meta = playerLiveMeta[pid];
    return getPlayerIntelligence(meta?.externalPlayerId || pid) || getPlayerIntelligence(pid);
  };

  return (
    <Layout leagueId={leagueId} franchiseId={myFranchiseId}>
      <div className="space-y-3">
        {/* TOP BROADCAST SCOREBOARD HEADER */}
        <div
          className="relative overflow-hidden rounded-2xl border bg-[#0E131F] p-3 sm:px-4 sm:py-3 shadow-lg motion-safe:transition-colors"
          style={{
            borderColor: batTheme.borderStrong,
            backgroundImage: `linear-gradient(110deg, ${batTheme.surfaceTint} 0%, rgba(14, 19, 31, 0.96) 58%, ${bowlTheme.surfaceTint} 100%)`,
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl p-1 flex items-center justify-center border shrink-0"
                style={{ backgroundColor: batTeam?.secondaryColor, borderColor: batTheme.borderStrong }}
              >
                <TeamLogo franchiseId={batTeam?.id} src={batTeam?.assets.logo} alt={batTeam?.code || ''} className="w-full h-full object-contain" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span
                    className="px-2 py-0.5 rounded-full border font-bold uppercase tracking-wide text-[10px]"
                    style={{ backgroundColor: batTheme.badgeBg, borderColor: batTheme.borderStrong, color: batTheme.badgeText }}
                  >
                    {match.status === 'completed' ? 'Final' : match.status === 'paused' ? 'Paused' : 'Live'} • Inn {inn.inningsNumber}
                  </span>
                  <span className="text-slate-200 font-semibold truncate">{batTeam?.name} vs {bowlTeam?.code}</span>
                  <span className="text-slate-400">• {phaseLabel}</span>
                </div>
                <div className="text-xl sm:text-2xl font-black text-white tracking-tight tabular-nums mt-0.5 leading-tight">
                  <span style={{ color: batTheme.textOnDark }}>{batTeam?.code}</span> {inn.runs}/{inn.wickets}{' '}
                  <span className="text-sm font-semibold text-slate-300">({inn.oversText} ov)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="px-2.5 py-1 rounded-lg bg-slate-900/85 border border-slate-800">
                <div className="text-[10px] text-slate-400 leading-none">CRR</div>
                <div className="font-black text-white text-xs sm:text-sm tabular-nums mt-0.5">{crr}</div>
              </div>
              {inn.target ? (
                <>
                  <div className="px-2.5 py-1 rounded-lg bg-slate-900/85 border border-slate-800">
                    <div className="text-[10px] text-slate-400 leading-none">Target</div>
                    <div className="font-black text-amber-400 text-xs sm:text-sm tabular-nums mt-0.5">{inn.target}</div>
                  </div>
                  <div className="px-2.5 py-1 rounded-lg bg-slate-900/85 border border-slate-800">
                    <div className="text-[10px] text-slate-400 leading-none">Equation</div>
                    <div className="font-bold text-sky-400 text-xs tabular-nums mt-0.5">
                      Need {runsNeeded} off {ballsLeft}b (RRR {rrr ?? '—'}) • {wicketsLeft} wkts
                    </div>
                  </div>
                </>
              ) : (
                projectedScore !== null && (
                  <div className="px-2.5 py-1 rounded-lg bg-slate-900/85 border border-slate-800">
                    <div className="text-[10px] text-slate-400 leading-none">Projected</div>
                    <div className="font-black text-amber-300 text-xs sm:text-sm tabular-nums mt-0.5">~{projectedScore}</div>
                  </div>
                )
              )}
              <div className="flex items-center gap-1.5">
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold" style={{ borderColor: bowlTheme.borderSubtle, backgroundColor: bowlTheme.surfaceTint, color: bowlTheme.textOnDark }}>
                  <TeamLogo franchiseId={bowlTeam?.id} src={bowlTeam?.assets.logo} alt={bowlTeam?.code || ''} className="w-3.5 h-3.5 object-contain" />
                  <span>Bowl: {bowlTeam?.code}</span>
                </div>
                <Link
                  to={`/league/${leagueId}/match/${fixtureId}/scorecard`}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold text-white border border-slate-700 text-[11px]"
                >
                  Scorecard
                </Link>
                <Link
                  to={`/league/${leagueId}/match/${fixtureId}/commentary`}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold text-white border border-slate-700 text-[11px]"
                >
                  Commentary
                </Link>
              </div>
            </div>
          </div>
        </div>

        {match.status === 'completed' && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Trophy className="w-5 h-5 text-amber-400 shrink-0" />
              <div>
                <div className="text-[11px] font-semibold uppercase text-emerald-300">Match Completed</div>
                <div className="text-sm font-extrabold text-white">{match.marginText}</div>
              </div>
            </div>
            <Link
              to={`/league/${leagueId}/match/${fixtureId}/result`}
              className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
            >
              View Match Result &amp; Poster
            </Link>
          </div>
        )}

        {/* 3-COLUMN MATCH CENTRE */}
        <div className="grid lg:grid-cols-12 gap-3 items-start">
          {/* LEFT: Batting & Player Information (Batting Team Theme) */}
          <div
            className="lg:col-span-4 bg-[#111622] border rounded-2xl p-3 flex flex-col gap-2 min-w-0"
            style={{ borderColor: batTheme.borderSubtle }}
          >
            <div className="flex items-center justify-between shrink-0 pb-1.5 border-b" style={{ borderColor: batTheme.borderSubtle }}>
              <div className="flex items-center gap-2 min-w-0">
                <TeamLogo franchiseId={batTeam?.id} src={batTeam?.assets.logo} alt={batTeam?.code || ''} className="w-4 h-4 object-contain shrink-0" />
                <h2 className="text-xs font-extrabold tracking-wide truncate" style={{ color: batTheme.textOnDark }}>
                  Crease &amp; Batting • {batTeam?.code}
                </h2>
              </div>
              {activePartnership && (
                <span className="text-[11px] font-semibold text-sky-400 tabular-nums shrink-0">
                  P&apos;ship: {activePartnership.runs} ({activePartnership.balls})
                </span>
              )}
            </div>

            <div className="space-y-1.5 shrink-0">
              {[striker, nonStriker].filter(Boolean).map((b: any, i) => {
                const isStriker = i === 0;
                const meta = playerLiveMeta[b.playerId];
                const intel = getPlayerIntel(b.playerId);
                return (
                  <div
                    key={b.playerId}
                    onClick={() => {
                      setCardFlipped(false);
                      setInspectedPlayerId(b.playerId);
                    }}
                    className="p-2 rounded-xl border cursor-pointer motion-safe:transition-colors hover:bg-white/[0.03]"
                    style={{
                      backgroundColor: isStriker ? batTheme.surfaceTint : 'rgba(15, 23, 42, 0.75)',
                      borderColor: isStriker ? batTheme.borderStrong : 'rgba(51, 65, 85, 0.7)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <PlayerAvatar
                          src={meta?.portraitUrl}
                          playerId={b.playerId}
                          alt={b.name}
                          className="w-9 h-9 rounded-full object-cover object-top bg-slate-800 border border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-xs text-white truncate">{b.name}</span>
                            {isStriker && (
                              <span
                                className="px-1.5 py-0.2 rounded text-[9px] font-black uppercase shrink-0"
                                style={{ backgroundColor: batTheme.badgeBg, color: batTheme.badgeText }}
                              >
                                Striker *
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400 tabular-nums">
                            SR {b.strikeRate} • 4s:{b.fours} 6s:{b.sixes} {meta?.ovr ? `• OVR ${meta.ovr}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="text-base font-black shrink-0 tabular-nums" style={{ color: isStriker ? batTheme.textOnDark : '#FFFFFF' }}>
                        {b.runs} <span className="text-xs font-normal text-slate-400">({b.balls})</span>
                      </div>
                    </div>

                    <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                      {meta ? (
                        <FormBadge form={meta.form} trend={meta.formTrend} />
                      ) : (
                        <span className="text-slate-500">Form: New</span>
                      )}
                      {intel && (
                        <span className="text-slate-400 truncate max-w-[185px]">
                          {intel.primaryTrait} • {intel.secondaryTrait}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-1.5 border-t border-slate-800 max-h-[360px] overflow-y-auto pr-1">
              <table className="w-full text-xs">
                <thead className="sticky top-0 z-10 bg-[#111622] text-slate-500 text-left text-[11px]">
                  <tr>
                    <th className="py-1 font-semibold">Batter</th>
                    <th className="text-right py-1 font-semibold">R</th>
                    <th className="text-right py-1 font-semibold">B</th>
                    <th className="text-right py-1 font-semibold">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {inn.battingCard.map((row) => {
                    const meta = playerLiveMeta[row.playerId];
                    const isActive = row.playerId === inn.strikerId || row.playerId === inn.nonStrikerId;
                    const isNextUp = nextUpBatter?.playerId === row.playerId;
                    return (
                      <tr
                        key={row.playerId}
                        onClick={() => {
                          setCardFlipped(false);
                          setInspectedPlayerId(row.playerId);
                        }}
                        className={`cursor-pointer hover:bg-white/[0.03] ${row.isOut ? 'text-slate-500' : 'text-slate-200'}`}
                      >
                        <td className="py-1 pr-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <PlayerAvatar
                              src={meta?.portraitUrl}
                              playerId={row.playerId}
                              alt={row.name}
                              className="w-5 h-5 rounded-full object-cover object-top bg-slate-800 shrink-0"
                            />
                            <div className="min-w-0 leading-tight">
                              <div className="truncate max-w-[140px] font-semibold text-[11px]">
                                {row.name}
                                {isActive && <span className="ml-1 text-[9px] text-amber-400 font-bold">*</span>}
                                {isNextUp && <span className="ml-1 text-[9px] text-sky-400 font-bold">(Next)</span>}
                              </div>
                              <div className="text-[9px] text-slate-500 truncate max-w-[150px]">
                                {row.isOut ? row.dismissalText : meta ? `Form ${meta.form}` : 'Yet to bat'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="text-right font-bold tabular-nums">{row.runs}</td>
                        <td className="text-right tabular-nums">{row.balls}</td>
                        <td className="text-right tabular-nums">{row.strikeRate}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* CENTRE: 2D Ground + Controls */}
          <div className="lg:col-span-4 bg-[#111622] border border-slate-800 rounded-2xl p-3 flex flex-col items-center space-y-2.5 min-w-0">
            <div className="w-full flex items-center justify-between text-xs">
              <span className="text-slate-400">Phase: <strong className="text-white uppercase">{phase}</strong></span>
              {lastBall && (
                <span
                  key={lastBall.sequence}
                  className={`animate-ball-flash px-2.5 py-0.5 rounded font-black text-xs ${
                    lastBall.isWicket
                      ? 'bg-rose-500 text-white'
                      : lastBall.isSix
                        ? 'bg-purple-500 text-white'
                        : lastBall.isFour
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {lastBall.isWicket
                    ? 'WICKET!'
                    : lastBall.isSix
                      ? 'SIX!'
                      : lastBall.isFour
                        ? 'FOUR!'
                        : `${lastBall.runsBatter + lastBall.runsExtras} RUNS`}
                </span>
              )}
            </div>

            <CricketField2D
              positions={editingField && draftField ? draftField : bowlTactics.fieldPositions}
              editable={editingField && !busy}
              onChange={(next) => setDraftField(next)}
              currentOver={currentOver}
              lastShot={
                lastBall
                  ? {
                      angleDeg: lastBall.shotAngleDeg,
                      distance: lastBall.shotDistance,
                      isFour: lastBall.isFour,
                      isSix: lastBall.isSix,
                      isWicket: lastBall.isWicket,
                    }
                  : null
              }
            />

            {userIsBowling && match.status !== 'completed' && (
              <div className="w-full space-y-2 pt-1">
                {tacticError && (
                  <div className="p-2 rounded bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">
                    {tacticError}
                  </div>
                )}
                {!editingField ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setTacticError('');
                      setDraftField(bowlTactics.fieldPositions.map((p) => ({ ...p })));
                      setEditingField(true);
                    }}
                    className="w-full py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-xs font-semibold text-amber-300"
                  >
                    Manage Field Placement
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy || !draftField}
                      onClick={async () => {
                        if (!draftField) return;
                        const ok = await updateTactic({ fieldPositions: draftField });
                        if (ok) {
                          setEditingField(false);
                          setDraftField(null);
                        }
                      }}
                      className="flex-1 py-1.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-slate-950 font-bold text-xs"
                    >
                      Save Field
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingField(false);
                        setDraftField(null);
                        setTacticError('');
                      }}
                      className="py-1.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Current Over Balls & Recent Overs Timeline */}
            <div className="w-full space-y-2 pt-1 border-t border-slate-800/80">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold uppercase tracking-wider text-slate-400">
                  This Over ({currentOver + 1})
                </span>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {currentOverDeliveries.length === 0 ? (
                    <span className="text-slate-500 text-[10px]">Ready</span>
                  ) : (
                    currentOverDeliveries.map((d) => (
                      <span
                        key={getStableDeliveryKey(d, match.matchId)}
                        className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black shrink-0 ${
                          d.isWicket
                            ? 'bg-rose-500 text-white'
                            : d.isSix
                              ? 'bg-purple-500 text-white'
                              : d.isFour
                                ? 'bg-sky-500 text-slate-950'
                                : 'bg-slate-800 text-slate-200'
                        }`}
                      >
                        {d.isWicket ? 'W' : d.extraType === 'Wide' ? 'Wd' : d.extraType === 'No-ball' ? 'Nb' : d.runsBatter + d.runsExtras}
                      </span>
                    ))
                  )}
                </div>
              </div>

              {recentOvers.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {recentOvers.map((ov) => (
                    <div
                      key={ov.over}
                      className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-[10px] tabular-nums shrink-0"
                    >
                      <span className="text-slate-400">Ov{ov.over}:</span>{' '}
                      <span className="font-bold text-white">{ov.runs}</span>
                      {ov.wickets > 0 && <span className="text-rose-400 font-black ml-0.5">{ov.wickets}W</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {match.status !== 'completed' && (
              <div className="w-full space-y-2 pt-1">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    onClick={() => handleStep('ball')}
                    disabled={busy || match.status === 'paused'}
                    className="py-2 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5" /> Next Ball
                  </button>
                  <button
                    onClick={() => handleStep('over')}
                    disabled={busy || match.status === 'paused'}
                    className="py-2 px-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <SkipForward className="w-3.5 h-3.5" /> Play Over
                  </button>
                  <button
                    onClick={() => handleStep('innings')}
                    disabled={busy || match.status === 'paused'}
                    className="py-2 px-2 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-xs"
                  >
                    Auto Innings
                  </button>
                  <button
                    onClick={() => setConfirmFastSim(true)}
                    disabled={busy || match.status === 'paused'}
                    className="py-2 px-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-bold text-xs flex items-center justify-center gap-1"
                  >
                    <FastForward className="w-3.5 h-3.5" /> Fast Sim
                  </button>
                  <button
                    onClick={handlePauseToggle}
                    className="col-span-2 sm:col-span-2 py-2 px-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-1"
                  >
                    <Pause className="w-3.5 h-3.5" /> {match.status === 'paused' ? 'Resume Match' : 'Pause'}
                  </button>
                </div>

                {confirmFastSim && (
                  <div className="p-2.5 rounded-lg bg-slate-950 border border-emerald-500/40 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-200">Simulate remaining match to completion?</span>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmFastSim(false);
                          handleStep('full');
                        }}
                        className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 font-bold"
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmFastSim(false)}
                        className="px-2.5 py-1 rounded bg-slate-800 text-slate-300"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* RIGHT: Bowling & Live Tactics (Bowling Team Theme) */}
          <div
            className="lg:col-span-4 bg-[#111622] border rounded-2xl p-3 space-y-2.5 min-w-0"
            style={{ borderColor: bowlTheme.borderSubtle }}
          >
            <div className="flex items-center justify-between pb-1.5 border-b" style={{ borderColor: bowlTheme.borderSubtle }}>
              <div className="flex items-center gap-2">
                <TeamLogo franchiseId={bowlTeam?.id} src={bowlTeam?.assets.logo} alt={bowlTeam?.code || ''} className="w-4 h-4 object-contain" />
                <h2 className="text-xs font-extrabold tracking-wide" style={{ color: bowlTheme.textOnDark }}>
                  Bowling &amp; Tactics • {bowlTeam?.code}
                </h2>
              </div>
            </div>

            {currentBowler && (() => {
              const bMeta = playerLiveMeta[currentBowler.playerId];
              const bIntel = getPlayerIntel(currentBowler.playerId);
              return (
                <div
                  onClick={() => {
                    setCardFlipped(false);
                    setInspectedPlayerId(currentBowler.playerId);
                  }}
                  className="p-2 rounded-xl border cursor-pointer motion-safe:transition-colors hover:bg-white/[0.03]"
                  style={{ backgroundColor: bowlTheme.surfaceTint, borderColor: bowlTheme.borderStrong }}
                >
                  <div className="flex justify-between items-center gap-2 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar
                        src={bMeta?.portraitUrl}
                        playerId={currentBowler.playerId}
                        alt={currentBowler.name}
                        className="w-9 h-9 rounded-full object-cover object-top bg-slate-800 border border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">{currentBowler.name}</div>
                        <div className="text-[10px] text-slate-400">
                          {currentBowler.bowlingStyle} {bMeta?.ovr ? `• OVR ${bMeta.ovr}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="text-base font-black" style={{ color: bowlTheme.textOnDark }}>
                        {currentBowler.wickets}-{currentBowler.runsConceded}{' '}
                        <span className="text-xs text-slate-400 font-normal">({currentBowler.overs})</span>
                      </div>
                      <div className="text-[10px] text-slate-400">Econ {currentBowler.economy.toFixed(2)}</div>
                    </div>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px]">
                    {bMeta ? (
                      <FormBadge form={bMeta.form} trend={bMeta.formTrend} />
                    ) : (
                      <span className="text-slate-500">Form: New</span>
                    )}
                    {bIntel && (
                      <span className="text-slate-400 truncate max-w-[185px]">
                        {bIntel.primaryTrait} • Weak: {bIntel.weakness}
                      </span>
                    )}
                  </div>
                </div>
              );
            })()}

            {match.status !== 'completed' && (userIsBatting || userIsBowling) && (
              <div className="space-y-2 pt-1.5 border-t border-slate-800 text-xs">
                {userIsBatting && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Team Batting ({phase})</span>
                      <select
                        value={batTactics.battingApproach[phase]}
                        onChange={(e) =>
                          updateTactic({
                            battingApproach: {
                              ...myTactics.battingApproach,
                              [phase]: e.target.value as TeamBattingApproach,
                            },
                          })
                        }
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                      >
                        <option>Defensive</option>
                        <option>Balanced</option>
                        <option>Aggressive</option>
                        <option>Very Aggressive</option>
                      </select>
                    </div>
                    {striker && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-300 truncate">{striker.name} Plan</span>
                        <select
                          value={batTactics.batterApproaches[striker.playerId] || 'Balanced'}
                          onChange={(e) =>
                            updateTactic({
                              batterApproaches: {
                                ...myTactics.batterApproaches,
                                [striker.playerId]: e.target.value as BatterApproach,
                              },
                            })
                          }
                          className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                        >
                          <option>Anchor</option>
                          <option>Rotate Strike</option>
                          <option>Balanced</option>
                          <option>Boundary Attacker</option>
                          <option>Aggressive Finisher</option>
                        </select>
                      </div>
                    )}
                  </>
                )}

                {userIsBowling && (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">Bowling Plan ({phase})</span>
                      <select
                        value={bowlTactics.bowlingPlan[phase]}
                        onChange={(e) =>
                          updateTactic({
                            bowlingPlan: {
                              ...myTactics.bowlingPlan,
                              [phase]: e.target.value as BowlingPlan,
                            },
                          })
                        }
                        className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                      >
                        <option>Attacking</option>
                        <option>Wicket-taking</option>
                        <option>Containment</option>
                        <option>Boundary protection</option>
                        <option>Defensive</option>
                      </select>
                    </div>
                    {/* Two-End Bowler Assignments (permanently visible) */}
                    {(() => {
                      const activeEnd: 1 | 2 = inn.activeBowlingEnd ?? (currentOver % 2 === 0 ? 1 : 2);
                      const end1Bowler =
                        inn.bowlingCard.find((b) => b.playerId === inn.end1BowlerId) ||
                        (activeEnd === 1 ? currentBowler : undefined) ||
                        inn.bowlingCard[0];
                      const end2Bowler =
                        inn.bowlingCard.find((b) => b.playerId === inn.end2BowlerId) ||
                        (activeEnd === 2 ? currentBowler : undefined) ||
                        inn.bowlingCard.find((b) => b.playerId !== end1Bowler?.playerId) ||
                        inn.bowlingCard[0];
                      const isMidOver = inn.legalBalls % 6 !== 0;

                      const renderEndCard = (endNum: 1 | 2, endName: string, bRow: typeof end1Bowler) => {
                        const isActive = activeEnd === endNum;
                        const oversDone = bRow ? Math.floor(bRow.ballsBowled / 6) : 0;
                        const maxed = oversDone >= 4;
                        const needsReplacement = isActive && (inn.bowlerReplacementRequired || maxed || !bRow);
                        const canChange = userIsBowling && !busy && (!isActive || !isMidOver);
                        return (
                          <div
                            key={endNum}
                            className={`p-2 rounded-lg border space-y-1 ${
                              needsReplacement
                                ? 'bg-rose-950/30 border-rose-500/50'
                                : isActive
                                  ? 'bg-slate-900/90 border-amber-500/40'
                                  : 'bg-slate-900/60 border-slate-800'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                                  END {endNum} • {endName}
                                </span>
                                {isActive && (
                                  <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                    Bowling
                                  </span>
                                )}
                              </div>
                              <span
                                className={`text-[10px] font-semibold ${
                                  needsReplacement
                                    ? 'text-rose-400'
                                    : maxed
                                      ? 'text-amber-400'
                                      : 'text-emerald-400'
                                }`}
                              >
                                {needsReplacement ? 'Replacement Needed' : maxed ? 'Maxed (4.0)' : 'Eligible'}
                              </span>
                            </div>

                            {bRow ? (
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-white truncate">{bRow.name}</div>
                                  <div className="text-[10px] text-slate-400">{bRow.bowlingStyle}</div>
                                  <div className="text-[10px] font-mono text-slate-300 mt-0.5">
                                    Overs: {bRow.overs} | Wkts: {bRow.wickets} | Econ: {bRow.economy.toFixed(2)}
                                  </div>
                                </div>
                                {userIsBowling && (
                                  <button
                                    type="button"
                                    disabled={!canChange}
                                    onClick={() => setEditingEnd(editingEnd === endNum ? null : endNum)}
                                    className="shrink-0 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold text-amber-300 border border-slate-700"
                                  >
                                    {editingEnd === endNum ? 'Close' : 'Change Bowler'}
                                  </button>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs text-rose-300">No bowler assigned</span>
                                {userIsBowling && (
                                  <button
                                    type="button"
                                    onClick={() => setEditingEnd(endNum)}
                                    className="px-2.5 py-1 rounded bg-rose-500 text-white text-[11px] font-bold"
                                  >
                                    Assign Bowler
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      };

                      return (
                        <div className="space-y-2">
                          {renderEndCard(1, 'Pavilion End', end1Bowler)}
                          {renderEndCard(2, 'Stadium End', end2Bowler)}

                          {userIsBowling && editingEnd !== null && (
                            <div className="p-2.5 rounded-lg bg-slate-950 border border-amber-500/40 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                                  Select Eligible Bowler for End {editingEnd}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setEditingEnd(null)}
                                  className="text-[10px] text-slate-400 hover:text-white"
                                >
                                  Cancel
                                </button>
                              </div>
                              <div className="space-y-1 max-h-40 overflow-y-auto">
                                {inn.bowlingCard.map((b) => {
                                  const oversDone = Math.floor(b.ballsBowled / 6);
                                  const remOvers = Math.max(0, 4 - oversDone);
                                  const maxed = b.ballsBowled >= 24 || oversDone >= 4;
                                  const isConsecutive =
                                    editingEnd === activeEnd
                                      ? inn.lastBowlerId === b.playerId
                                      : isMidOver && inn.currentBowlerId === b.playerId;
                                  const assignedHere =
                                    (editingEnd === 1 ? inn.end1BowlerId : inn.end2BowlerId) === b.playerId;
                                  const disabled = busy || maxed || isConsecutive;
                                  return (
                                    <button
                                      key={b.playerId}
                                      type="button"
                                      disabled={disabled}
                                      onClick={async () => {
                                        const ok = await updateTactic({}, undefined, {
                                          end: editingEnd,
                                          bowlerId: b.playerId,
                                        });
                                        if (ok) setEditingEnd(null);
                                      }}
                                      className={`w-full flex items-center justify-between px-2 py-1.5 rounded text-left text-xs border transition ${
                                        assignedHere
                                          ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                                          : disabled
                                            ? 'bg-slate-900/40 border-slate-800/50 text-slate-500 cursor-not-allowed'
                                            : 'bg-slate-900 border-slate-800 hover:border-slate-600 text-slate-200'
                                      }`}
                                    >
                                      <span className="truncate pr-2">
                                        <span className="font-semibold">{b.name}</span>{' '}
                                        <span className="text-[10px] text-slate-400">({b.bowlingStyle})</span>
                                      </span>
                                      <span className="shrink-0 text-[10px] font-mono">
                                        {b.overs}-{b.runsConceded}-{b.wickets} ({b.economy.toFixed(1)}) •{' '}
                                        {maxed ? '0 ov left' : isConsecutive ? 'Prev' : `${remOvers} ov left`}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                    {currentBowler && (() => {
                      const bMeta = playerLiveMeta[currentBowler.playerId];
                      const bowlerSummary = {
                        id: currentBowler.playerId,
                        bowlingStyle: (bMeta?.bowlingStyle || currentBowler.bowlingStyle) as BowlingStyle,
                        overallRating: bMeta?.ovr ?? 75,
                        attributes: (bMeta?.attributes || {
                          control: 70,
                          accuracy: 70,
                          variations: 70,
                          yorkerSkill: 70,
                          slowerBallSkill: 70,
                          swing: 70,
                          seam: 70,
                          spin: 70,
                        }) as any,
                      };
                      const bowlingArm = getBowlingArm(bowlerSummary.bowlingStyle);
                      const supportedVariations = getSupportedVariationsForBowler(bowlerSummary);
                      const supportedLengths = getSupportedLengthsForBowler(bowlerSummary.bowlingStyle);
                      const activeLiveTactics = validateLiveBowlingTactics(
                        bowlerSummary,
                        bowlTactics.liveBowlingTactics
                      );

                      const updateLiveBowling = (patch: Partial<typeof activeLiveTactics>) => {
                        const next = validateLiveBowlingTactics(bowlerSummary, {
                          ...activeLiveTactics,
                          ...patch,
                        });
                        updateTactic({
                          liveBowlingTactics: next,
                          deliveryStrategy: mapVariationToLegacyStrategy(next.variationId),
                        });
                      };

                      return (
                        <div className="space-y-2.5 pt-1.5 border-t border-slate-800/80">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-slate-400 font-semibold">Bowling Arm</span>
                            <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-bold">
                              {bowlingArm || 'N/A'}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[11px] text-slate-400 font-semibold">Bowling Position</div>
                            <div className="grid grid-cols-2 gap-1.5">
                              {(['over_the_wicket', 'around_the_wicket'] as BowlingPosition[]).map((pos) => (
                                <button
                                  key={pos}
                                  type="button"
                                  onClick={() => updateLiveBowling({ position: pos })}
                                  className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                                    activeLiveTactics.position === pos
                                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                                  }`}
                                >
                                  {BOWLING_POSITION_LABELS[pos]}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <div className="text-[11px] text-slate-400 font-semibold">Bowling Line</div>
                            <div className="grid grid-cols-3 gap-1.5">
                              {(['leg_side', 'stumps', 'off_side'] as BowlingLine[]).map((line) => (
                                <button
                                  key={line}
                                  type="button"
                                  onClick={() => updateLiveBowling({ line })}
                                  className={`px-2 py-1 rounded text-[11px] font-semibold border transition ${
                                    activeLiveTactics.line === line
                                      ? 'bg-sky-500/20 border-sky-500 text-sky-300'
                                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                                  }`}
                                >
                                  {BOWLING_LINE_LABELS[line]}
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400 font-semibold">Delivery Length</span>
                            <select
                              value={activeLiveTactics.length}
                              onChange={(e) =>
                                updateLiveBowling({ length: e.target.value as DeliveryLength })
                              }
                              aria-label="Delivery Length"
                              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                            >
                              {supportedLengths.map((len) => (
                                <option key={len} value={len}>
                                  {DELIVERY_LENGTH_LABELS[len]}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] text-slate-400 font-semibold">Delivery Variation</span>
                            <select
                              value={activeLiveTactics.variationId}
                              onChange={(e) => {
                                const nextVar = supportedVariations.find((v) => v.id === e.target.value);
                                updateLiveBowling({
                                  variationId: e.target.value,
                                  ...(nextVar
                                    ? { line: nextVar.defaultLine, length: nextVar.defaultLength }
                                    : {}),
                                });
                              }}
                              aria-label="Delivery Variation"
                              className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                            >
                              {supportedVariations.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })()}
                  </>
                )}
              </div>
            )}

            {recommendation && (
              <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 leading-snug">
                <strong>Advisory:</strong> {recommendation.advisory}
              </div>
            )}

            <div className="pt-1.5 border-t border-slate-800 max-h-36 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-[#111622] text-slate-500 text-left text-[11px]">
                  <tr>
                    <th className="py-1 font-semibold">Bowler</th>
                    <th className="text-right font-semibold">O</th>
                    <th className="text-right font-semibold">R</th>
                    <th className="text-right font-semibold">W</th>
                    <th className="text-right font-semibold">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {inn.bowlingCard.map((row) => (
                    <tr
                      key={row.playerId}
                      onClick={() => {
                        setCardFlipped(false);
                        setInspectedPlayerId(row.playerId);
                      }}
                      className="cursor-pointer hover:bg-white/[0.03]"
                    >
                      <td className="py-1 pr-2 truncate max-w-[120px]">{row.name}</td>
                      <td className="text-right tabular-nums">{row.overs}</td>
                      <td className="text-right tabular-nums">{row.runsConceded}</td>
                      <td className="text-right font-bold text-amber-400 tabular-nums">{row.wickets}</td>
                      <td className="text-right tabular-nums">{row.economy.toFixed(2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* BOTTOM: Recent Deliveries & Commentary */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold tracking-wide text-slate-300">Ball-by-Ball Feed</h2>
            <div className="flex gap-1 overflow-x-auto">
              {deliveries.slice(-12).map((d) => (
                <span
                  key={getStableDeliveryKey(d, match.matchId)}
                  className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0 ${
                    d.isWicket
                      ? 'bg-rose-500 text-white'
                      : d.isSix
                        ? 'bg-purple-500 text-white'
                        : d.isFour
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {d.isWicket ? 'W' : d.extraType === 'Wide' ? 'Wd' : d.extraType === 'No-ball' ? 'Nb' : d.runsBatter + d.runsExtras}
                </span>
              ))}
            </div>
          </div>
          <div className="space-y-1 max-h-44 overflow-y-auto">
            {[...deliveries].reverse().slice(0, 15).map((d) => (
              <div key={getStableDeliveryKey(d, match.matchId)} className="text-xs py-1 border-b border-slate-800/60 flex gap-2.5">
                <span className="font-mono text-amber-400 shrink-0 tabular-nums">
                  {d.over}.{d.ballInOver}
                </span>
                <span className="text-slate-200 leading-snug">{d.commentary}</span>
              </div>
            ))}
            {deliveries.length === 0 && (
              <div className="text-xs text-slate-500">Press &quot;Next Ball&quot; or &quot;Play Over&quot; to begin the match.</div>
            )}
          </div>
        </div>
      </div>

      {/* IN-PAGE 3D FLOATING PLAYER QUICK PROFILE MODAL */}
      {inspectedPlayerId && (() => {
        const meta = playerLiveMeta[inspectedPlayerId];
        const intel = getPlayerIntel(inspectedPlayerId);
        const batStat = inn.battingCard.find((x) => x.playerId === inspectedPlayerId);
        const bowlStat = inn.bowlingCard.find((x) => x.playerId === inspectedPlayerId);
        const teamForPlayer = batStat ? batTeam : bowlTeam;
        const themeForPlayer = batStat ? batTheme : bowlTheme;
        const playerName = meta?.name || batStat?.name || bowlStat?.name || 'Player';
        const playerRole = meta?.role || batStat?.role || 'Squad Player';
        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
            onClick={() => {
              setCardFlipped(false);
              setInspectedPlayerId(null);
            }}
          >
            <div className="w-full max-w-sm card-3d-scene" onClick={(e) => e.stopPropagation()}>
              <div className={`card-3d-inner ${cardFlipped ? 'is-flipped' : ''}`}>
                {/* FRONT FACE: Photo, Name, Team, Role, OVR, Live Stats & Form */}
                <div
                  className="card-3d-face bg-[#111622] border rounded-2xl p-4 space-y-3 shadow-2xl"
                  style={{ borderColor: themeForPlayer.borderStrong }}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        src={meta?.portraitUrl}
                        playerId={inspectedPlayerId}
                        alt={playerName}
                        className="w-14 h-14 rounded-xl object-cover object-top bg-slate-800 border border-slate-700 shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide" style={{ color: themeForPlayer.textOnDark }}>
                          <span>{teamForPlayer?.code}</span>
                          {meta?.ovr && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                              OVR {meta.ovr}
                            </span>
                          )}
                        </div>
                        <h3 className="text-base font-black text-white truncate mt-0.5">{playerName}</h3>
                        <div className="text-xs text-slate-400 truncate">{playerRole}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCardFlipped(false);
                        setInspectedPlayerId(null);
                      }}
                      className="p-1 text-slate-400 hover:text-white shrink-0"
                      aria-label="Close profile"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-900/80 border border-slate-800 rounded-xl px-3 py-2">
                    {meta ? (
                      <FormBadge form={meta.form} trend={meta.formTrend} />
                    ) : (
                      <span className="text-slate-400">Form: Insufficient Data</span>
                    )}
                    {batStat && (
                      <span className="font-bold text-white tabular-nums">
                        Bat: {batStat.runs}({batStat.balls}) • SR {batStat.strikeRate}
                      </span>
                    )}
                    {!batStat && bowlStat && (
                      <span className="font-bold text-white tabular-nums">
                        Bowl: {bowlStat.wickets}-{bowlStat.runsConceded} ({bowlStat.overs})
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setCardFlipped(true)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-amber-300 flex items-center justify-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Flip for Traits &amp; Scouting
                  </button>
                </div>

                {/* BACK FACE: Primary Trait, Secondary Trait, Weakness & Recent Form */}
                <div
                  className="card-3d-face card-3d-back bg-[#111622] border rounded-2xl p-4 space-y-3 shadow-2xl"
                  style={{ borderColor: themeForPlayer.borderStrong }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] font-bold uppercase tracking-wide" style={{ color: themeForPlayer.textOnDark }}>
                        {teamForPlayer?.code} • Scouting Profile
                      </div>
                      <h3 className="text-sm font-black text-white truncate">{playerName}</h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCardFlipped(false);
                        setInspectedPlayerId(null);
                      }}
                      className="p-1 text-slate-400 hover:text-white shrink-0"
                      aria-label="Close profile"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {intel ? (
                    <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Primary Trait</span>
                        <strong className="text-emerald-300 text-right">{intel.primaryTrait}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Secondary Trait</span>
                        <strong className="text-sky-300 text-right">{intel.secondaryTrait}</strong>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Weakness</span>
                        <strong className="text-rose-300 text-right">{intel.weakness}</strong>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-xs text-slate-400">
                      No scouting trait profile recorded.
                    </div>
                  )}

                  {meta?.recentPerformances?.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Recent Match Form
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {meta.recentPerformances.slice(-5).map((rp: any, idx: number) => (
                          <span key={idx} className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-[10px] text-slate-200 tabular-nums">
                            {rp.runs}({rp.balls}) • {rp.wickets}W ({rp.formDelta >= 0 ? `+${rp.formDelta}` : rp.formDelta})
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => setCardFlipped(false)}
                    className="w-full py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 flex items-center justify-center gap-1.5"
                  >
                    <RotateCw className="w-3.5 h-3.5" /> Flip to Player Overview
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </Layout>
  );
}

export function LiveScorecardPage() {
  const { leagueId, fixtureId } = useParams();
  const [match, setMatch] = useState<LiveMatchState | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [playerPortraits, setPlayerPortraits] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!fixtureId) return;
    let cancelled = false;
    apiFetch<{
      match: LiveMatchState;
      deliveries?: DeliveryRecord[];
      playerPortraits?: Record<string, string>;
    }>(`/api/matches/${fixtureId}`).then((d) => {
      if (cancelled) return;
      setMatch(d.match);
      setDeliveries(d.deliveries || []);
      if (d.playerPortraits) {
        setPlayerPortraits(d.playerPortraits);
      } else if (leagueId && d.match) {
        Promise.all([
          apiFetch<{ players?: Array<{ id: string; portraitUrl?: string }> }>(
            `/api/leagues/${leagueId}/squad/${d.match.homeFranchiseId}`
          ).catch(() => ({ players: [] })),
          apiFetch<{ players?: Array<{ id: string; portraitUrl?: string }> }>(
            `/api/leagues/${leagueId}/squad/${d.match.awayFranchiseId}`
          ).catch(() => ({ players: [] })),
        ]).then(([homeSq, awaySq]) => {
          if (cancelled) return;
          const map: Record<string, string> = {};
          for (const p of [...(homeSq.players || []), ...(awaySq.players || [])]) {
            if (p.id && p.portraitUrl) map[p.id] = p.portraitUrl;
          }
          setPlayerPortraits(map);
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [leagueId, fixtureId]);

  if (!match) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading scorecard...</div>
      </Layout>
    );
  }

  return (
    <Layout leagueId={leagueId}>
      <BroadcastScorecard
        match={match}
        deliveries={deliveries}
        playerPortraits={playerPortraits}
        leagueId={leagueId}
        fixtureId={fixtureId}
        showBackToMatchCentre
      />
    </Layout>
  );
}

export function CommentaryPage() {
  const { leagueId, fixtureId } = useParams();
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [filter, setFilter] = useState<'ALL' | 'WICKETS' | 'BOUNDARIES'>('ALL');

  useEffect(() => {
    if (!fixtureId) return;
    apiFetch(`/api/matches/${fixtureId}`).then((d) => setDeliveries(d.deliveries || []));
  }, [fixtureId]);

  const filtered = [...deliveries].reverse().filter((d) => {
    if (filter === 'WICKETS') return d.isWicket;
    if (filter === 'BOUNDARIES') return d.isFour || d.isSix;
    return true;
  });

  return (
    <Layout leagueId={leagueId}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-extrabold text-white">Ball-by-Ball Commentary</h1>
          <div className="flex gap-2">
            {(['ALL', 'BOUNDARIES', 'WICKETS'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                  filter === f
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-slate-900 text-slate-300 border-slate-800'
                }`}
              >
                {f}
              </button>
            ))}
            <Link
              to={`/league/${leagueId}/match/${fixtureId}`}
              className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs font-semibold"
            >
              Match Centre
            </Link>
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl divide-y divide-slate-800/70">
          {filtered.map((d) => (
            <div key={d.sequence} className="p-3.5 flex items-start gap-3 text-xs">
              <span className="font-mono font-bold text-amber-400 w-12 shrink-0">
                I{d.inningsNumber} {d.over}.{d.ballInOver}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-bold shrink-0 ${
                  d.isWicket
                    ? 'bg-rose-500 text-white'
                    : d.isSix
                      ? 'bg-purple-500 text-white'
                      : d.isFour
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                }`}
              >
                {d.isWicket ? 'W' : d.runsBatter + d.runsExtras}
              </span>
              <span className="text-slate-200 leading-relaxed">{d.commentary}</span>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}
