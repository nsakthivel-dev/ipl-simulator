import React, { useEffect, useState } from 'react';
import { CheckCircle2, Dumbbell, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import {
  BATTING_PROGRAMMES,
  BOWLING_PROGRAMMES,
  MAX_TRAINING_BATTERS,
  MAX_TRAINING_BOWLERS,
  getFormStatus,
  getPrimaryTrainingCategory,
  type TrainingCategory,
} from '@shared/formAndTraining';
import { getPlayerIntelligence } from '@shared/playerIntelligence';
import type { PlayerSummary } from '@shared/types';
import { apiFetch } from '../lib/api';
import { PlayerAvatar } from './AssetImages';

interface TrainingCentrePanelProps {
  leagueId: string;
  fixtureId: string;
  squad: PlayerSummary[];
  onTrainingConfirmed?: () => void;
}

export function FormBadge({ form, trend }: { form: number; trend?: 'rising' | 'stable' | 'declining' }) {
  const status = getFormStatus(form);
  const colorCls =
    form >= 85
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
      : form >= 70
        ? 'bg-sky-500/15 text-sky-300 border-sky-500/35'
        : form >= 45
          ? 'bg-slate-800 text-slate-300 border-slate-700'
          : 'bg-rose-500/15 text-rose-300 border-rose-500/35';

  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-bold tabular-nums ${colorCls}`}>
      <span>Form {form} ({status})</span>
      {trend === 'rising' ? (
        <TrendingUp className="w-3 h-3 text-emerald-400" />
      ) : trend === 'declining' ? (
        <TrendingDown className="w-3 h-3 text-rose-400" />
      ) : (
        <Minus className="w-3 h-3 text-slate-400" />
      )}
    </span>
  );
}

export function TrainingCentrePanel({
  leagueId,
  fixtureId,
  squad,
  onTrainingConfirmed,
}: TrainingCentrePanelProps) {
  const [session, setSession] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [selections, setSelections] = useState<
    Record<string, { category: TrainingCategory; programme: string }>
  >({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<{ session: any }>(`/api/leagues/${leagueId}/fixtures/${fixtureId}/training`)
      .then((d) => {
        if (!cancelled) setSession(d.session || null);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [leagueId, fixtureId]);

  const batters = squad.filter(
    (p) => getPrimaryTrainingCategory(p.role, p.battingRating, p.bowlingRating) === 'batting'
  );
  const bowlers = squad.filter(
    (p) => getPrimaryTrainingCategory(p.role, p.battingRating, p.bowlingRating) === 'bowling'
  );

  const selectedEntries = Object.entries(selections);
  const batCount = selectedEntries.filter(([, v]) => v.category === 'batting').length;
  const bowlCount = selectedEntries.filter(([, v]) => v.category === 'bowling').length;

  const togglePlayer = (p: PlayerSummary, category: TrainingCategory) => {
    if (session) return;
    setError('');
    setSelections((prev) => {
      if (prev[p.id]) {
        const next = { ...prev };
        delete next[p.id];
        return next;
      }
      const currentCatCount = Object.values(prev).filter((v) => v.category === category).length;
      const limit = category === 'batting' ? MAX_TRAINING_BATTERS : MAX_TRAINING_BOWLERS;
      if (currentCatCount >= limit) {
        setError(`Maximum ${limit} ${category === 'batting' ? 'batters' : 'bowlers'} allowed per session.`);
        return prev;
      }
      const defaultProg =
        category === 'batting' ? BATTING_PROGRAMMES[0].id : BOWLING_PROGRAMMES[0].id;
      return {
        ...prev,
        [p.id]: { category, programme: defaultProg },
      };
    });
  };

  const changeProgramme = (playerId: string, programme: string) => {
    setSelections((prev) => {
      const existing = prev[playerId];
      if (!existing) return prev;
      return { ...prev, [playerId]: { ...existing, programme } };
    });
  };

  const handleConfirm = async () => {
    if (session || submitting) return;
    setError('');
    setSubmitting(true);
    try {
      const payload = Object.entries(selections).map(([playerId, v]) => ({
        playerId,
        category: v.category,
        programme: v.programme,
      }));
      const res = await apiFetch<{ session: any }>(
        `/api/leagues/${leagueId}/fixtures/${fixtureId}/training`,
        {
          method: 'POST',
          body: JSON.stringify({ selections: payload }),
        }
      );
      setSession(res.session);
      onTrainingConfirmed?.();
    } catch (err: any) {
      setError(err.message || 'Failed to apply training session');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 text-xs text-slate-400">
        Loading Pre-Match Training Centre...
      </div>
    );
  }

  return (
    <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2.5">
          <Dumbbell className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="text-sm font-extrabold text-white uppercase tracking-wider">
              Pre-Match Training Centre
            </h2>
            <p className="text-[11px] text-slate-400">
              Select up to {MAX_TRAINING_BATTERS} batters and {MAX_TRAINING_BOWLERS} bowlers to sharpen skills &amp; form for this match.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="px-2.5 py-1 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 tabular-nums">
            Batters: {session ? session.selections.filter((s: any) => s.category === 'batting').length : batCount}/{MAX_TRAINING_BATTERS}
          </span>
          <span className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 tabular-nums">
            Bowlers: {session ? session.selections.filter((s: any) => s.category === 'bowling').length : bowlCount}/{MAX_TRAINING_BOWLERS}
          </span>
        </div>
      </div>

      {error && (
        <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">
          {error}
        </div>
      )}

      {session ? (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/35 space-y-2">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>Training Session Confirmed &amp; Applied</span>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2 pt-1">
            {(session.selections || []).map((sel: any) => {
              const p = squad.find((x) => x.id === sel.playerId);
              return (
                <div key={sel.playerId} className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 text-xs">
                  <div className="font-bold text-white truncate">{p?.name || sel.playerId}</div>
                  <div className="text-[11px] text-slate-400 capitalize">
                    {sel.category} • {String(sel.programme).replace(/_/g, ' ')}
                  </div>
                  <div className="text-[11px] font-bold text-emerald-400 mt-0.5 tabular-nums">
                    Form {sel.formDelta >= 0 ? `+${sel.formDelta}` : sel.formDelta} • WL {sel.workloadAfter}%
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <>
          <div className="grid lg:grid-cols-2 gap-4">
            {/* BATTING TRAINING */}
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-sky-300">
                Batting Training ({batCount}/{MAX_TRAINING_BATTERS})
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {batters.map((p) => {
                  const sel = selections[p.id];
                  const intel = getPlayerIntelligence(p.id);
                  const wl = p.workload ?? 0;
                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-lg border text-xs transition-colors ${
                        sel ? 'bg-sky-500/10 border-sky-500/45' : 'bg-slate-900/80 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerAvatar src={p.portraitUrl} alt={p.name} className="w-8 h-8 rounded-full object-cover bg-slate-800 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {p.name} <span className="text-amber-400">({p.overallRating})</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <FormBadge form={p.form} trend={p.formTrend} />
                              <span className={`text-[10px] tabular-nums ${wl >= 75 ? 'text-rose-400' : 'text-slate-400'}`}>
                                WL {wl}%
                              </span>
                            </div>
                            {intel && (
                              <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                {intel.primaryTrait} • Weak: {intel.weakness}
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePlayer(p, 'batting')}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold shrink-0 ${
                            sel ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                          }`}
                        >
                          {sel ? 'Selected' : 'Select'}
                        </button>
                      </div>
                      {sel && (
                        <div className="mt-2 pt-2 border-t border-slate-800/80">
                          <select
                            value={sel.programme}
                            onChange={(e) => changeProgramme(p.id, e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-white"
                          >
                            {BATTING_PROGRAMMES.map((pr) => (
                              <option key={pr.id} value={pr.id}>
                                {pr.label} — {pr.description}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* BOWLING TRAINING */}
            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                Bowling Training ({bowlCount}/{MAX_TRAINING_BOWLERS})
              </div>
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {bowlers.map((p) => {
                  const sel = selections[p.id];
                  const intel = getPlayerIntelligence(p.id);
                  const wl = p.workload ?? 0;
                  return (
                    <div
                      key={p.id}
                      className={`p-2.5 rounded-lg border text-xs transition-colors ${
                        sel ? 'bg-emerald-500/10 border-emerald-500/45' : 'bg-slate-900/80 border-slate-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <PlayerAvatar src={p.portraitUrl} alt={p.name} className="w-8 h-8 rounded-full object-cover bg-slate-800 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-white truncate">
                              {p.name} <span className="text-amber-400">({p.overallRating})</span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <FormBadge form={p.form} trend={p.formTrend} />
                              <span className={`text-[10px] tabular-nums ${wl >= 75 ? 'text-rose-400' : 'text-slate-400'}`}>
                                WL {wl}%
                              </span>
                            </div>
                            {intel && (
                              <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                {intel.primaryTrait} • Weak: {intel.weakness}
                              </div>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => togglePlayer(p, 'bowling')}
                          className={`px-2.5 py-1 rounded text-[11px] font-bold shrink-0 ${
                            sel ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                          }`}
                        >
                          {sel ? 'Selected' : 'Select'}
                        </button>
                      </div>
                      {sel && (
                        <div className="mt-2 pt-2 border-t border-slate-800/80">
                          <select
                            value={sel.programme}
                            onChange={(e) => changeProgramme(p.id, e.target.value)}
                            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-white"
                          >
                            {BOWLING_PROGRAMMES.map((pr) => (
                              <option key={pr.id} value={pr.id}>
                                {pr.label} — {pr.description}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <span className="text-[11px] text-slate-400">
              Unselected squad players recover workload naturally before the match.
            </span>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs"
            >
              {submitting ? 'Applying Training...' : `Confirm Training (${batCount + bowlCount} Players)`}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
