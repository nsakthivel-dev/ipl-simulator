import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Play, FastForward, Pause, SkipForward, Trophy } from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { CricketField2D } from '../components/CricketField2D';
import { apiFetch } from '../lib/api';
import { soundEngine } from '../lib/sound';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import type {
  BatterApproach,
  BowlingPlan,
  DeliveryRecord,
  DeliveryStrategy,
  FieldPreset,
  FielderPosition,
  LiveMatchState,
  TeamBattingApproach,
} from '@shared/types';
import { getStableDeliveryKey, reconcileDeliveries } from '@shared/deliveryFeed';

function allowedDeliveries(style: string): DeliveryStrategy[] {
  if (style.includes('Fast') || style.includes('Medium')) {
    return ['Good length', 'Yorker', 'Slower ball', 'Bouncer', 'Swing'];
  }
  if (style === 'None') return ['Good length'];
  return ['Good length', 'Spin variation', 'Slower ball'];
}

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
  const currentOver = Math.floor(inn.legalBalls / 6);
  const phase = currentOver < 6 ? 'powerplay' : currentOver < 15 ? 'middle' : 'death';

  const crr = inn.legalBalls > 0 ? ((inn.runs / inn.legalBalls) * 6).toFixed(2) : '0.00';
  const ballsLeft = 120 - inn.legalBalls;
  const runsNeeded = inn.target ? Math.max(0, inn.target - inn.runs) : null;
  const rrr =
    runsNeeded !== null && ballsLeft > 0 ? ((runsNeeded / ballsLeft) * 6).toFixed(2) : null;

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

  return (
    <Layout leagueId={leagueId} franchiseId={myFranchiseId}>
      <div className="space-y-4">
        {/* TOP SCOREBOARD BAR */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <TeamLogo franchiseId={batTeam?.id} src={batTeam?.assets.logo} alt={batTeam?.code || ''} className="w-11 h-11 object-contain" />
            <div>
              <div className="text-xs text-slate-400">
                {batTeam?.name} vs {bowlTeam?.code} • Innings {inn.inningsNumber}
              </div>
              <div className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {batTeam?.code} {inn.runs}/{inn.wickets}{' '}
                <span className="text-base font-semibold text-slate-400">({inn.oversText} ov)</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs">
            <div>
              <div className="text-slate-400">CRR</div>
              <div className="font-bold text-white text-sm">{crr}</div>
            </div>
            {inn.target && (
              <>
                <div>
                  <div className="text-slate-400">Target</div>
                  <div className="font-bold text-amber-400 text-sm">{inn.target}</div>
                </div>
                <div>
                  <div className="text-slate-400">Need</div>
                  <div className="font-bold text-sky-400 text-sm">
                    {runsNeeded} off {ballsLeft}b (RRR {rrr})
                  </div>
                </div>
              </>
            )}
            <div className="flex gap-2">
              <Link
                to={`/league/${leagueId}/match/${fixtureId}/scorecard`}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold text-white"
              >
                Scorecard
              </Link>
              <Link
                to={`/league/${leagueId}/match/${fixtureId}/commentary`}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold text-white"
              >
                Commentary
              </Link>
            </div>
          </div>
        </div>

        {match.status === 'completed' && (
          <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Trophy className="w-6 h-6 text-amber-400" />
              <div>
                <div className="text-xs font-semibold uppercase text-emerald-300">Match Completed</div>
                <div className="text-base font-extrabold text-white">{match.marginText}</div>
              </div>
            </div>
            <Link
              to={`/league/${leagueId}/match/${fixtureId}/result`}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
            >
              View Match Result &amp; Poster
            </Link>
          </div>
        )}

        {/* 3-COLUMN MATCH CENTRE */}
        <div className="grid lg:grid-cols-12 gap-4 items-stretch">
          {/* LEFT: Batting */}
          <div className="lg:col-span-4 bg-[#111622] border border-slate-800 rounded-xl p-3.5 flex flex-col gap-2.5 min-h-0 lg:max-h-[760px]">
            <div className="flex items-center justify-between shrink-0">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Crease &amp; Batting</h2>
              {activePartnership && (
                <span className="text-[11px] text-sky-400">
                  P&apos;ship: {activePartnership.runs} ({activePartnership.balls})
                </span>
              )}
            </div>

            <div className="space-y-1.5 shrink-0">
              {[striker, nonStriker].filter(Boolean).map((b: any, i) => (
                <div key={b.playerId} className="p-2 rounded-lg bg-slate-900 border border-slate-800 flex justify-between items-center text-xs">
                  <div className="min-w-0 pr-2">
                    <div className="font-bold text-white truncate">
                      {b.name} {i === 0 ? '*' : ''}
                    </div>
                    <div className="text-[11px] text-slate-400">SR {b.strikeRate} • 4s:{b.fours} 6s:{b.sixes}</div>
                  </div>
                  <div className="text-base font-black text-amber-400 shrink-0 tabular-nums">
                    {b.runs} <span className="text-xs font-normal text-slate-400">({b.balls})</span>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-800 flex-1 min-h-0 overflow-y-auto pr-1">
              <table className="w-full text-xs">
                <thead className="sticky top-0 z-10 bg-[#111622] text-slate-500 text-left">
                  <tr>
                    <th className="py-1">Batter</th>
                    <th className="text-right py-1">R</th>
                    <th className="text-right py-1">B</th>
                    <th className="text-right py-1">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {inn.battingCard.map((row) => (
                    <tr key={row.playerId} className={row.isOut ? 'text-slate-500' : 'text-slate-200'}>
                      <td className="py-1.5 pr-2 truncate max-w-[155px]">{row.name}</td>
                      <td className="text-right font-bold tabular-nums">{row.runs}</td>
                      <td className="text-right tabular-nums">{row.balls}</td>
                      <td className="text-right tabular-nums">{row.strikeRate}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* CENTRE: 2D Ground + Controls */}
          <div className="lg:col-span-4 bg-[#111622] border border-slate-800 rounded-xl p-4 flex flex-col items-center justify-between space-y-3">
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

            {match.status !== 'completed' && (
              <div className="w-full grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2">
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
                  onClick={() => handleStep('full')}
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
            )}
          </div>

          {/* RIGHT: Bowling & Live Tactics */}
          <div className="lg:col-span-4 bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Bowling &amp; Tactics</h2>

            {currentBowler && (
              <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 flex justify-between items-center text-xs">
                <div>
                  <div className="font-bold text-white">{currentBowler.name}</div>
                  <div className="text-[11px] text-slate-400">{currentBowler.bowlingStyle}</div>
                </div>
                <div className="font-black text-sky-400">
                  {currentBowler.wickets}-{currentBowler.runsConceded}{' '}
                  <span className="text-slate-400 font-normal">({currentBowler.overs})</span>
                </div>
              </div>
            )}

            {match.status !== 'completed' && (userIsBatting || userIsBowling) && (
              <div className="space-y-2.5 pt-2 border-t border-slate-800 text-xs">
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
                            className={`p-2.5 rounded-lg border space-y-1.5 ${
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
                    {currentBowler && (
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-300">Delivery Strategy</span>
                        <select
                          value={bowlTactics.deliveryStrategy}
                          onChange={(e) =>
                            updateTactic({ deliveryStrategy: e.target.value as DeliveryStrategy })
                          }
                          className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                        >
                          {allowedDeliveries(currentBowler.bowlingStyle).map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {recommendation && (
              <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                <strong>Tactical Advisory:</strong> {recommendation.advisory}
              </div>
            )}

            <div className="pt-2 border-t border-slate-800 max-h-40 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="text-slate-500 text-left">
                  <tr>
                    <th className="py-1">Bowler</th>
                    <th className="text-right">O</th>
                    <th className="text-right">R</th>
                    <th className="text-right">W</th>
                    <th className="text-right">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {inn.bowlingCard.map((row) => (
                    <tr key={row.playerId}>
                      <td className="py-1 pr-2 truncate max-w-[120px]">{row.name}</td>
                      <td className="text-right">{row.overs}</td>
                      <td className="text-right">{row.runsConceded}</td>
                      <td className="text-right font-bold text-amber-400">{row.wickets}</td>
                      <td className="text-right">{row.economy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* BOTTOM: Recent Deliveries & Commentary */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Ball-by-Ball Feed</h2>
            <div className="flex gap-1.5 overflow-x-auto">
              {deliveries.slice(-12).map((d) => (
                <span
                  key={getStableDeliveryKey(d, match.matchId)}
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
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
          <div className="space-y-1.5 max-h-48 overflow-y-auto">
            {[...deliveries].reverse().slice(0, 15).map((d) => (
              <div key={getStableDeliveryKey(d, match.matchId)} className="text-xs py-1.5 border-b border-slate-800/60 flex gap-3">
                <span className="font-mono text-amber-400 shrink-0">
                  {d.over}.{d.ballInOver}
                </span>
                <span className="text-slate-200">{d.commentary}</span>
              </div>
            ))}
            {deliveries.length === 0 && (
              <div className="text-xs text-slate-500">Press &quot;Next Ball&quot; or &quot;Play Over&quot; to begin the match.</div>
            )}
          </div>
        </div>
      </div>
    </Layout>
  );
}

export function LiveScorecardPage() {
  const { leagueId, fixtureId } = useParams();
  const [match, setMatch] = useState<LiveMatchState | null>(null);

  useEffect(() => {
    if (!fixtureId) return;
    apiFetch(`/api/matches/${fixtureId}`).then((d) => setMatch(d.match));
  }, [fixtureId]);

  if (!match) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading scorecard...</div>
      </Layout>
    );
  }

  return (
    <Layout leagueId={leagueId}>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-extrabold text-white">Full Match Scorecard</h1>
          <Link
            to={`/league/${leagueId}/match/${fixtureId}`}
            className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs"
          >
            Back to Match Centre
          </Link>
        </div>

        {[match.innings1, match.innings2].filter(Boolean).map((inn: any) => {
          const team = FRANCHISE_BY_ID[inn.battingFranchiseId];
          return (
            <div key={inn.inningsNumber} className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <TeamLogo franchiseId={team?.id} src={team?.assets.logo} alt={team?.code || ''} className="w-8 h-8 object-contain" />
                  <h2 className="text-lg font-bold text-white">{team?.name}</h2>
                </div>
                <div className="text-xl font-black text-amber-400">
                  {inn.runs}/{inn.wickets} ({inn.oversText} ov)
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="text-slate-400 border-b border-slate-800 text-left">
                    <tr>
                      <th className="py-2">Batter</th>
                      <th className="py-2">Dismissal</th>
                      <th className="text-right">R</th>
                      <th className="text-right">B</th>
                      <th className="text-right">4s</th>
                      <th className="text-right">6s</th>
                      <th className="text-right">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {inn.battingCard.map((b: any) => (
                      <tr key={b.playerId}>
                        <td className="py-2 font-semibold text-white">{b.name}</td>
                        <td className="py-2 text-slate-400">{b.dismissalText}</td>
                        <td className="text-right font-bold text-white">{b.runs}</td>
                        <td className="text-right">{b.balls}</td>
                        <td className="text-right">{b.fours}</td>
                        <td className="text-right">{b.sixes}</td>
                        <td className="text-right">{b.strikeRate}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="text-xs text-slate-400">
                Extras: {inn.extras.total} (Wd {inn.extras.wides}, Nb {inn.extras.noBalls}, B {inn.extras.byes}, Lb {inn.extras.legByes})
              </div>

              <div className="overflow-x-auto pt-2 border-t border-slate-800">
                <table className="w-full text-xs">
                  <thead className="text-slate-400 border-b border-slate-800 text-left">
                    <tr>
                      <th className="py-2">Bowler</th>
                      <th className="text-right">O</th>
                      <th className="text-right">R</th>
                      <th className="text-right">W</th>
                      <th className="text-right">Econ</th>
                      <th className="text-right">Dots</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {inn.bowlingCard.filter((bw: any) => bw.ballsBowled > 0).map((bw: any) => (
                      <tr key={bw.playerId}>
                        <td className="py-2 font-semibold text-white">{bw.name}</td>
                        <td className="text-right">{bw.overs}</td>
                        <td className="text-right">{bw.runsConceded}</td>
                        <td className="text-right font-bold text-amber-400">{bw.wickets}</td>
                        <td className="text-right">{bw.economy}</td>
                        <td className="text-right">{bw.dots}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>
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
