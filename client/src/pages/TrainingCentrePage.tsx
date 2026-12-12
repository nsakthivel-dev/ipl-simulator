import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Dumbbell,
  Lock,
  Play,
  ShieldAlert,
} from 'lucide-react';
import {
  ALL_TRAINING_PROGRAMMES,
  MAX_TRAINING_BATTERS,
  MAX_TRAINING_BOWLERS,
  TRAINING_DIFFICULTIES,
  TRAINING_METHODS,
  classifyPlayerTrainingProfile,
  getEligibleProgrammesForPlayer,
  getPlayerTrainingRecommendations,
  getPrimaryTrainingCategory,
  mapDifficultyToIntensity,
  type TrainingCategory,
  type TrainingDifficulty,
  type TrainingIntensity,
  type TrainingMethod,
  type TrainingOutcomeTier,
} from '@shared/formAndTraining';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import { getPlayerIntelligence } from '@shared/playerIntelligence';
import type { PlayerSummary } from '@shared/types';
import { Layout } from '../components/Layout';
import { PlayerAvatar, TeamLogo } from '../components/AssetImages';
import { FormBadge } from '../components/TrainingCentrePanel';
import { apiFetch } from '../lib/api';

type RoleFilter = 'ALL' | 'BATTERS' | 'BOWLERS' | 'ALL_ROUNDERS' | 'WICKETKEEPERS';

export function TrainingCentrePage() {
  const { leagueId } = useParams<{ leagueId: string }>();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('ALL');
  const [focusedPlayerId, setFocusedPlayerId] = useState<string | null>(null);
  const [selections, setSelections] = useState<
    Record<
      string,
      {
        category: TrainingCategory;
        programme: string;
        intensity: TrainingIntensity;
        difficulty: TrainingDifficulty;
        method: TrainingMethod;
      }
    >
  >({});
  const [confirming, setConfirming] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [completedSession, setCompletedSession] = useState<any | null>(null);
  const [simMatchResult, setSimMatchResult] = useState<string | null>(null);
  const [error, setError] = useState('');

  const loadOverview = async () => {
    if (!leagueId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<any>(`/api/leagues/${leagueId}/training`);
      setData(res);
    } catch (err: any) {
      setError(err.message || 'Failed to load Training Centre');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOverview();
  }, [leagueId]);

  const squad: PlayerSummary[] = data?.squad || [];

  const filteredSquad = useMemo(() => {
    return squad.filter((p) => {
      if (roleFilter === 'BATTERS') return p.role === 'Batter';
      if (roleFilter === 'BOWLERS') return p.role === 'Fast Bowler' || p.role === 'Spin Bowler';
      if (roleFilter === 'ALL_ROUNDERS') return p.role === 'All-rounder';
      if (roleFilter === 'WICKETKEEPERS') return p.role === 'Wicketkeeper Batter';
      return true;
    });
  }, [squad, roleFilter]);

  const selectedEntries = Object.entries(selections);
  const batCount = selectedEntries.filter(([, v]) => v.category === 'batting').length;
  const bowlCount = selectedEntries.filter(([, v]) => v.category === 'bowling').length;

  const currentSession = data?.currentSession || null;
  const isConfirmed = currentSession?.status === 'CONFIRMED';

  const togglePlayer = (p: PlayerSummary) => {
    setFocusedPlayerId(p.id);
    if (!data?.available || currentSession) return;
    setError('');
    const recs = getPlayerTrainingRecommendations(p);
    const topRec = recs[0];
    const eligible = getEligibleProgrammesForPlayer(p);
    const defaultProg = topRec?.programme || eligible[0];
    const category: TrainingCategory = defaultProg?.category || getPrimaryTrainingCategory(p.role, p.battingRating, p.bowlingRating);
    setSelections((prev) => {
      if (prev[p.id]) {
        const next = { ...prev };
        delete next[p.id];
        return next;
      }
      const count = Object.values(prev).filter((v) => v.category === category).length;
      const limit = category === 'batting' ? MAX_TRAINING_BATTERS : category === 'bowling' ? MAX_TRAINING_BOWLERS : 4;
      if (count >= limit) {
        setError(`Maximum ${limit} players allowed for ${category} training per session.`);
        return prev;
      }
      const diff = topRec?.recommendedDifficulty ?? 'intermediate';
      return {
        ...prev,
        [p.id]: {
          category,
          programme: defaultProg.id,
          intensity: mapDifficultyToIntensity(diff),
          difficulty: diff,
          method: topRec?.recommendedMethod ?? defaultProg.defaultMethod,
        },
      };
    });
  };

  const applyRecommendation = (
    p: PlayerSummary,
    rec: ReturnType<typeof getPlayerTrainingRecommendations>[number]
  ) => {
    if (!data?.available || currentSession) return;
    setError('');
    setFocusedPlayerId(p.id);
    setSelections((prev) => ({
      ...prev,
      [p.id]: {
        category: rec.programme.category,
        programme: rec.programme.id,
        intensity: mapDifficultyToIntensity(rec.recommendedDifficulty),
        difficulty: rec.recommendedDifficulty,
        method: rec.recommendedMethod,
      },
    }));
  };

  const changeCategory = (p: PlayerSummary, category: TrainingCategory) => {
    const eligible = getEligibleProgrammesForPlayer(p).filter((pr) => pr.category === category);
    if (eligible.length === 0) return;
    const first = eligible[0];
    setSelections((prev) => {
      const existing = prev[p.id];
      if (!existing) return prev;
      return {
        ...prev,
        [p.id]: {
          ...existing,
          category,
          programme: first.id,
          method: first.defaultMethod,
        },
      };
    });
  };

  const changeProgramme = (playerId: string, programme: string) => {
    const progDef = ALL_TRAINING_PROGRAMMES.find((pr) => pr.id === programme);
    setSelections((prev) => {
      const existing = prev[playerId];
      if (!existing) return prev;
      return {
        ...prev,
        [playerId]: {
          ...existing,
          programme,
          ...(progDef ? { method: progDef.defaultMethod } : {}),
        },
      };
    });
  };

  const changeDifficulty = (playerId: string, difficulty: TrainingDifficulty) => {
    setSelections((prev) => {
      const existing = prev[playerId];
      if (!existing) return prev;
      return {
        ...prev,
        [playerId]: {
          ...existing,
          difficulty,
          intensity: mapDifficultyToIntensity(difficulty),
        },
      };
    });
  };

  const changeMethod = (playerId: string, method: TrainingMethod) => {
    setSelections((prev) => {
      const existing = prev[playerId];
      if (!existing) return prev;
      return { ...prev, [playerId]: { ...existing, method } };
    });
  };

  const handleConfirmSession = async () => {
    if (!leagueId || !data?.nextFixture || confirming || currentSession) return;
    setError('');
    setConfirming(true);
    try {
      const payload = Object.entries(selections).map(([playerId, v]) => ({
        playerId,
        category: v.category,
        programme: v.programme,
        intensity: v.intensity,
        difficulty: v.difficulty,
        method: v.method,
      }));
      await apiFetch(`/api/leagues/${leagueId}/training/confirm`, {
        method: 'POST',
        body: JSON.stringify({
          fixtureId: data.nextFixture.id,
          selections: payload,
        }),
      });
      await loadOverview();
    } catch (err: any) {
      setError(err.message || 'Failed to confirm training session');
    } finally {
      setConfirming(false);
    }
  };

  const handleSimulateAiMatch = async () => {
    if (!leagueId || !data?.nextFixture || simulating) return;
    setError('');
    setSimulating(true);
    try {
      const res = await apiFetch<any>(
        `/api/leagues/${leagueId}/fixtures/${data.nextFixture.id}/simulate`,
        {
          method: 'POST',
          body: JSON.stringify({ idempotencyKey: `trn-sim-${data.nextFixture.id}-${Date.now()}` }),
        }
      );
      setSimMatchResult(res.state?.marginText || 'AI match simulated successfully.');
      const appliedForMyTeam = (res.appliedTraining || []).find(
        (s: any) => s.franchiseId === data.myFranchiseId
      );
      if (appliedForMyTeam) {
        setCompletedSession(appliedForMyTeam);
      }
      setSelections({});
      await loadOverview();
    } catch (err: any) {
      setError(err.message || 'Failed to simulate AI match');
    } finally {
      setSimulating(false);
    }
  };

  if (loading && !data) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading Training Centre...</div>
      </Layout>
    );
  }

  const myFranchise = data?.myFranchiseId ? FRANCHISE_BY_ID[data.myFranchiseId] : null;
  const nextFx = data?.nextFixture;
  const homeTeam = nextFx?.homeFranchiseId ? FRANCHISE_BY_ID[nextFx.homeFranchiseId] : null;
  const awayTeam = nextFx?.awayFranchiseId ? FRANCHISE_BY_ID[nextFx.awayFranchiseId] : null;
  const sessionToDisplay = completedSession || null;

  return (
    <Layout leagueId={leagueId} franchiseId={data?.myFranchiseId}>
      <div className="space-y-6">
        {/* TOP HEADER */}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {myFranchise && (
              <TeamLogo
                franchiseId={myFranchise.id}
                src={myFranchise.assets.logo}
                alt={myFranchise.code}
                className="w-12 h-12 object-contain shrink-0"
              />
            )}
            <div>
              <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-amber-400">
                <Dumbbell className="w-4 h-4" />
                <span>Training Centre • {myFranchise?.name}</span>
              </div>
              <h1 className="text-2xl font-black text-white">Squad Preparation &amp; Conditioning</h1>
              {nextFx ? (
                <p className="text-xs text-slate-400 mt-0.5">
                  Next Scheduled Fixture: <strong className="text-slate-200">{nextFx.scheduledLabel}</strong> ({homeTeam?.code} vs {awayTeam?.code} • {nextFx.venue})
                </p>
              ) : (
                <p className="text-xs text-slate-400 mt-0.5">All season fixtures completed.</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span
              className={`px-3 py-1.5 rounded-lg border ${
                data?.available
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              }`}
            >
              {data?.reason}
            </span>
            {data?.available && (
              <>
                <span className="px-3 py-1.5 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-300 tabular-nums">
                  Batters: {currentSession ? currentSession.selections.filter((s: any) => s.category === 'batting').length : batCount}/{MAX_TRAINING_BATTERS}
                </span>
                <span className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 tabular-nums">
                  Bowlers: {currentSession ? currentSession.selections.filter((s: any) => s.category === 'bowling').length : bowlCount}/{MAX_TRAINING_BOWLERS}
                </span>
              </>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
            {error}
          </div>
        )}

        {/* STEP 6: COMPLETED TRAINING SESSION REPORT */}
        {sessionToDisplay && (
          <div className="bg-[#111622] border border-emerald-500/40 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>TRAINING SESSION COMPLETED</span>
                </div>
                {simMatchResult && (
                  <p className="text-xs text-slate-300 mt-1">AI Match Result: {simMatchResult}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCompletedSession(null);
                  setSimMatchResult(null);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs"
              >
                <span>Continue to Next Fixture</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {(sessionToDisplay.selections || []).map((sel: any) => {
                const tier: TrainingOutcomeTier = sel.outcome || 'no_change';
                const badgeStyle =
                  tier === 'excellent'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : tier === 'improvement'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    : tier === 'setback'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700';
                const cardBorder =
                  tier === 'excellent'
                    ? 'border-emerald-500/40'
                    : tier === 'improvement'
                    ? 'border-sky-500/35'
                    : tier === 'setback'
                    ? 'border-rose-500/40'
                    : 'border-slate-800';
                const delta = Number(sel.attributeDelta ?? 0);
                const deltaLabel = delta > 0 ? `+${delta}` : String(delta);
                return (
                  <div
                    key={sel.playerId}
                    className={`rounded-xl bg-slate-950/80 border ${cardBorder} p-3.5 space-y-2`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-sm text-white truncate">
                          {sel.playerName || sel.playerId}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {sel.programmeLabel || sel.programme} •{' '}
                          <span className="capitalize">{sel.intensity || 'standard'}</span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border shrink-0 ${badgeStyle}`}
                      >
                        {sel.resultLabel}
                      </span>
                    </div>

                    <div className="bg-slate-900/90 rounded-lg px-2.5 py-1.5 space-y-1 tabular-nums text-xs">
                      {sel.beforeValues && sel.afterValues ? (
                        Object.keys(sel.beforeValues).map((attrKey) => {
                          const prevV = sel.beforeValues[attrKey];
                          const nextV = sel.afterValues[attrKey] ?? prevV;
                          const dVal = nextV - prevV;
                          return (
                            <div key={attrKey} className="flex items-center justify-between">
                              <span className="text-slate-400">{attrKey}</span>
                              <span className="font-black text-white">
                                {prevV} → {nextV}{' '}
                                <span className={dVal > 0 ? 'text-emerald-400' : dVal < 0 ? 'text-rose-400' : 'text-slate-400'}>
                                  ({dVal > 0 ? `+${dVal}` : dVal})
                                </span>
                              </span>
                            </div>
                          );
                        })
                      ) : (
                        <div className="flex items-center justify-between">
                          <span className="text-slate-400 capitalize">{sel.bonusSkill}</span>
                          <span className="font-black text-white">
                            {sel.previousValue ?? '—'} → {sel.newValue ?? '—'}{' '}
                            <span
                              className={
                                delta > 0
                                  ? 'text-emerald-400'
                                  : delta < 0
                                  ? 'text-rose-400'
                                  : 'text-slate-400'
                              }
                            >
                              ({deltaLabel})
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                      <span>WL {sel.workloadBefore ?? 0}% → {sel.workloadAfter}%</span>
                      {sel.fitnessAfter != null && <span>Fitness {sel.fitnessAfter}%</span>}
                    </div>

                    {sel.message && (
                      <p className="text-[11px] text-slate-300 leading-snug">{sel.message}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* SCENARIO A: USER'S MATCHDAY — TRAINING UNAVAILABLE */}
        {!data?.available && nextFx && (
          <div className="bg-[#111622] border border-amber-500/40 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <Lock className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-white">
                  Match Day — Training Unavailable
                </h2>
                <p className="text-xs text-slate-300 max-w-xl">
                  Your franchise plays in {nextFx.scheduledLabel} ({homeTeam?.code} vs {awayTeam?.code}). Pre-match training is only open on AI-only matchdays.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 shrink-0">
              <Link
                to={`/league/${leagueId}/match/${nextFx.id}/prep`}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs"
              >
                Open Match Preparation
              </Link>
              <Link
                to={`/league/${leagueId}/fixtures`}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs border border-slate-700"
              >
                View Fixtures
              </Link>
            </div>
          </div>
        )}

        {/* SCENARIO B: AI MATCHDAY — TRAINING AVAILABLE */}
        {data?.available && nextFx && (
          <>
            {/* Confirmed Session Banner + Simulate AI Match */}
            {isConfirmed ? (
              <div className="bg-[#111622] border border-sky-500/40 rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <ShieldAlert className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-sm font-extrabold text-white uppercase tracking-wider">
                        Training Session Confirmed — Ready for AI Matchday
                      </h2>
                      <p className="text-xs text-slate-300 mt-0.5">
                        Simulate {nextFx.scheduledLabel} ({homeTeam?.code} vs {awayTeam?.code}) to commit these training effects and unlock the next fixture.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleSimulateAiMatch}
                    disabled={simulating}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs"
                  >
                    <Play className="w-4 h-4" />
                    <span>{simulating ? 'Simulating AI Match...' : 'Simulate AI Match & Apply Training'}</span>
                  </button>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {(currentSession.selections || []).map((sel: any) => (
                    <div key={sel.playerId} className="p-3 rounded-xl bg-slate-900/90 border border-slate-800 text-xs">
                      <div className="font-bold text-white truncate">{sel.playerName || sel.playerId}</div>
                      <div className="text-[11px] text-slate-400 capitalize">
                        {sel.category} • {sel.programmeLabel || sel.programme}
                      </div>
                      <div className="text-[11px] text-sky-300 font-semibold mt-1 tabular-nums capitalize">
                        {sel.intensity || 'standard'} intensity • Target: {sel.bonusSkill} ({sel.previousValue ?? '—'}) • WL {sel.workloadAfter}%
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {/* Role Filter & Confirm Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['ALL', 'All Players'],
                        ['BATTERS', 'Batters'],
                        ['BOWLERS', 'Bowlers'],
                        ['ALL_ROUNDERS', 'All-rounders'],
                        ['WICKETKEEPERS', 'Wicketkeepers'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setRoleFilter(key)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                          roleFilter === key
                            ? 'bg-amber-500 text-slate-950 border-amber-500'
                            : 'bg-[#111622] text-slate-300 border-slate-800 hover:border-slate-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleConfirmSession}
                      disabled={confirming || selectedEntries.length === 0}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 font-extrabold text-xs"
                    >
                      {confirming
                        ? 'Confirming...'
                        : `Confirm Training Session (${selectedEntries.length} Selected)`}
                    </button>
                    <button
                      type="button"
                      onClick={handleSimulateAiMatch}
                      disabled={simulating}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs border border-slate-700"
                    >
                      <CalendarDays className="w-3.5 h-3.5 text-sky-400" />
                      <span>{simulating ? 'Simulating...' : 'Skip Training & Simulate AI Match'}</span>
                    </button>
                  </div>
                </div>

                {/* Focused Player Recommendations & League Training History */}
                {(() => {
                  const focusedPlayer =
                    squad.find((sp) => sp.id === focusedPlayerId) || filteredSquad[0] || squad[0];
                  if (!focusedPlayer) return null;
                  const profile = classifyPlayerTrainingProfile(focusedPlayer);
                  const recs = getPlayerTrainingRecommendations(focusedPlayer);
                  const history = focusedPlayer.trainingHistory || [];
                  return (
                    <div className="bg-[#111622] border border-slate-800 rounded-2xl p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
                        <div>
                          <div className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                            Player Training Intelligence • {focusedPlayer.name}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {profile.trainingRole} • Bowling Style: <span className="text-slate-200">{focusedPlayer.bowlingStyle}</span> • OVR {focusedPlayer.overallRating}
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2 text-[11px] tabular-nums">
                          <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Tech {focusedPlayer.attributes.battingTechnique}</span>
                          <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Pow {focusedPlayer.attributes.power}</span>
                          <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Fin {focusedPlayer.attributes.finishingAbility}</span>
                          {profile.canPaceTraining && (
                            <>
                              <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Pace {focusedPlayer.attributes.pace}</span>
                              <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Yorker {focusedPlayer.attributes.yorkerSkill}</span>
                            </>
                          )}
                          {profile.canSpinTraining && (
                            <>
                              <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Spin {focusedPlayer.attributes.spin}</span>
                              <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Ctrl {focusedPlayer.attributes.control}</span>
                            </>
                          )}
                          <span className="px-2 py-1 rounded bg-slate-900 border border-slate-800 text-slate-300">Catch {focusedPlayer.attributes.catching}</span>
                        </div>
                      </div>

                      <div className="grid md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                            Recommended Drills
                          </div>
                          <div className="space-y-2">
                            {recs.slice(0, 3).map((rec) => (
                              <div
                                key={rec.programme.id}
                                className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex items-start justify-between gap-3"
                              >
                                <div className="min-w-0 space-y-1">
                                  <div className="text-xs font-bold text-white">
                                    {rec.programme.label}{' '}
                                    <span className="text-[10px] text-amber-400 uppercase ml-1">
                                      ({rec.recommendedDifficulty} • {rec.expectedRange})
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-400">{rec.reason}</div>
                                  <div className="text-[10px] text-sky-300">
                                    Targets: {rec.targetAttributes.join(', ')} • Method: {rec.recommendedMethod}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => applyRecommendation(focusedPlayer, rec)}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-extrabold shrink-0"
                                >
                                  Apply
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          <div className="text-xs font-extrabold uppercase tracking-wider text-slate-300">
                            League Training History ({history.length})
                          </div>
                          {history.length === 0 ? (
                            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs text-slate-400">
                              No completed training sessions for {focusedPlayer.name} in this league yet.
                            </div>
                          ) : (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                              {history.slice(0, 6).map((h, i) => (
                                <div
                                  key={`${h.sessionId}-${i}`}
                                  className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] flex items-center justify-between gap-2"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-200 truncate">
                                      {h.programmeLabel} {h.method ? `• ${h.method}` : ''} ({h.difficulty || h.intensity})
                                    </div>
                                    <div className="text-slate-400 truncate">{h.message}</div>
                                  </div>
                                  <span className={`font-black tabular-nums shrink-0 ${h.delta > 0 ? 'text-emerald-400' : h.delta < 0 ? 'text-rose-400' : 'text-slate-400'}`}>
                                    {h.previousValue} → {h.newValue}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Squad Selection Grid */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {filteredSquad.map((p) => {
                    const profile = classifyPlayerTrainingProfile(p);
                    const eligibleProgs = getEligibleProgrammesForPlayer(p);
                    const availableCategories = Array.from(new Set(eligibleProgs.map((pr) => pr.category)));
                    const sel = selections[p.id];
                    const activeCat = sel?.category ?? getPrimaryTrainingCategory(p.role, p.battingRating, p.bowlingRating);
                    const programmes = eligibleProgs.filter((pr) => pr.category === activeCat);
                    const activeProgDef = eligibleProgs.find((pr) => pr.id === sel?.programme) || programmes[0];
                    const intel = getPlayerIntelligence(p.id);
                    const wl = p.workload ?? 0;

                    return (
                      <div
                        key={p.id}
                        onClick={() => setFocusedPlayerId(p.id)}
                        className={`bg-[#111622] border rounded-xl p-4 flex flex-col justify-between gap-3 transition-colors cursor-pointer ${
                          sel
                            ? activeCat === 'batting'
                              ? 'border-sky-500/60 bg-sky-500/5'
                              : activeCat === 'bowling'
                                ? 'border-emerald-500/60 bg-emerald-500/5'
                                : 'border-amber-500/60 bg-amber-500/5'
                            : focusedPlayerId === p.id
                              ? 'border-amber-500/40'
                              : 'border-slate-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <PlayerAvatar
                              src={p.portraitUrl}
                              playerId={p.id}
                              alt={p.name}
                              className="w-12 h-12 rounded-xl object-cover bg-slate-900 border border-slate-800 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-extrabold text-sm text-white truncate">
                                {p.name}{' '}
                                <span className="text-amber-400 text-xs font-black">OVR {p.overallRating}</span>
                              </div>
                              <div className="text-[11px] text-slate-400 truncate">
                                {profile.trainingRole} •{' '}
                                <span className={activeCat === 'batting' ? 'text-sky-400' : activeCat === 'bowling' ? 'text-emerald-400' : 'text-amber-400'}>
                                  {p.bowlingStyle !== 'None' ? p.bowlingStyle : activeCat}
                                </span>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              togglePlayer(p);
                            }}
                            className={`px-3 py-1.5 rounded-lg text-xs font-extrabold shrink-0 ${
                              sel
                                ? 'bg-amber-500 text-slate-950'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {sel ? 'Selected' : 'Select'}
                          </button>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <FormBadge form={p.form} trend={p.formTrend} />
                          <span className={`font-semibold tabular-nums ${wl >= 75 ? 'text-rose-400' : 'text-slate-400'}`}>
                            Workload: {wl}%
                          </span>
                        </div>

                        {intel && (
                          <div className="text-[11px] text-slate-400 space-y-0.5 pt-2 border-t border-slate-800/80">
                            <div className="truncate">
                              <span className="text-slate-300 font-semibold">Traits:</span> {intel.primaryTrait} • {intel.secondaryTrait}
                            </div>
                            <div className="truncate">
                              <span className="text-slate-300 font-semibold">Weakness:</span> {intel.weakness}
                            </div>
                          </div>
                        )}

                        {sel && (
                          <div className="pt-2 border-t border-slate-800/80 space-y-2" onClick={(e) => e.stopPropagation()}>
                            <div className="flex flex-wrap gap-1">
                              {availableCategories.map((cat) => (
                                <button
                                  key={cat}
                                  type="button"
                                  onClick={() => changeCategory(p, cat)}
                                  className={`px-2 py-1 rounded text-[10px] font-bold uppercase border ${
                                    sel.category === cat
                                      ? 'bg-sky-500 text-slate-950 border-sky-500'
                                      : 'bg-slate-950 text-slate-300 border-slate-800'
                                  }`}
                                >
                                  {cat}
                                </button>
                              ))}
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Drill ({activeProgDef?.targetAttributes.join(', ')})
                              </label>
                              <select
                                value={sel.programme}
                                onChange={(e) => changeProgramme(p.id, e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                              >
                                {programmes.map((pr) => (
                                  <option key={pr.id} value={pr.id}>
                                    {pr.label} ({pr.targetAttributes.join(', ')})
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Training Method
                              </label>
                              <select
                                value={sel.method}
                                onChange={(e) => changeMethod(p.id, e.target.value as TrainingMethod)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                              >
                                {(activeProgDef?.allowedMethods ?? TRAINING_METHODS).map((m) => (
                                  <option key={m} value={m}>
                                    {m}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                Difficulty
                              </label>
                              <div className="grid grid-cols-4 gap-1">
                                {TRAINING_DIFFICULTIES.map((diff) => (
                                  <button
                                    key={diff.id}
                                    type="button"
                                    onClick={() => changeDifficulty(p.id, diff.id)}
                                    className={`px-1.5 py-1 rounded text-[10px] font-bold capitalize border ${
                                      sel.difficulty === diff.id
                                        ? 'bg-amber-500 text-slate-950 border-amber-500'
                                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                                    }`}
                                  >
                                    {diff.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
