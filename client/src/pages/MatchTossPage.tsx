import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Coins, Play, CheckCircle2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { apiFetch } from '../lib/api';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import type { TossState } from '@shared/types';

export function MatchTossPage() {
  const { leagueId, fixtureId } = useParams();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<any>(null);
  const [tossInfo, setTossInfo] = useState<any>(null);
  const [call, setCall] = useState<'Heads' | 'Tails'>('Heads');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    if (!leagueId || !fixtureId) return;
    const [ov, ts] = await Promise.all([
      apiFetch(`/api/leagues/${leagueId}`),
      apiFetch(`/api/matches/${fixtureId}/toss`),
    ]);
    if (!ts.preparationCompleted && !ts.matchStatus) {
      navigate(`/league/${leagueId}/match/${fixtureId}/prep`, { replace: true });
      return;
    }
    if (ts.matchStatus === 'completed') {
      navigate(`/league/${leagueId}/match/${fixtureId}/result`, { replace: true });
      return;
    }
    setOverview(ov);
    setTossInfo(ts);
  };

  useEffect(() => {
    load();
    if (!fixtureId) return;
    const socket = io();
    socket.emit('match:join', { fixtureId });
    socket.on('match:state', (payload: any) => {
      if (payload?.state?.tossState) {
        setTossInfo((prev: any) =>
          prev
            ? {
                ...prev,
                tossState: payload.state.tossState,
                matchStatus: payload.state.status || prev.matchStatus,
              }
            : prev
        );
      }
    });
    return () => {
      socket.disconnect();
    };
  }, [leagueId, fixtureId]);

  if (!overview || !tossInfo) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading toss ceremony...</div>
      </Layout>
    );
  }

  const fx = tossInfo.fixture;
  const myId = overview.myFranchiseId;
  const home = FRANCHISE_BY_ID[fx.homeFranchiseId];
  const away = FRANCHISE_BY_ID[fx.awayFranchiseId];
  const tossState: TossState | null = tossInfo.tossState;

  const handleFlipCoin = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ tossState: TossState }>(`/api/matches/${fixtureId}/toss`, {
        method: 'POST',
        body: JSON.stringify({ call }),
      });
      setTossInfo((prev: any) => ({ ...prev, tossState: res.tossState }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async (decision: 'bat' | 'bowl') => {
    setError('');
    setBusy(true);
    try {
      const res = await apiFetch<{ tossState: TossState }>(`/api/matches/${fixtureId}/toss/decision`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setTossInfo((prev: any) => ({ ...prev, tossState: res.tossState, matchStatus: 'in_progress' }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const winner = tossState ? FRANCHISE_BY_ID[tossState.winnerFranchiseId] : null;
  const userWonToss = tossState?.winnerFranchiseId === myId;

  return (
    <Layout leagueId={leagueId} franchiseId={myId}>
      <div className="max-w-3xl mx-auto space-y-5">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
          <span className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
            01 Preparation
          </span>
          <span className="text-slate-600">→</span>
          <span className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950">02 Toss</span>
          <span className="text-slate-600">→</span>
          <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400">
            03 Live Match
          </span>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-6 space-y-6">
          <div className="text-center space-y-1">
            <div className="text-xs font-bold uppercase tracking-widest text-amber-400">
              {fx.scheduledLabel} • {fx.venue}
            </div>
            <h1 className="text-2xl font-extrabold text-white">Official Match Toss</h1>
            <p className="text-xs text-slate-400">
              Pitch: {tossInfo.conditions?.pitchType || 'balanced'} • Weather: {tossInfo.conditions?.weather || 'Clear'}
            </p>
          </div>

          <div className="flex items-center justify-around gap-4 py-4 border-y border-slate-800">
            <div className="flex flex-col items-center gap-2">
              <TeamLogo franchiseId={home?.id} src={home?.assets.logo} alt={home?.code || ''} className="w-16 h-16 object-contain" />
              <div className="text-sm font-bold text-white">{home?.name}</div>
              <span className="text-[11px] text-slate-400">Home</span>
            </div>
            <div className="text-xs font-black uppercase tracking-widest text-amber-400 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30">
              VS
            </div>
            <div className="flex flex-col items-center gap-2">
              <TeamLogo franchiseId={away?.id} src={away?.assets.logo} alt={away?.code || ''} className="w-16 h-16 object-contain" />
              <div className="text-sm font-bold text-white">{away?.name}</div>
              <span className="text-[11px] text-slate-400">Away</span>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          {!tossState ? (
            fx.homeControlType === 'HUMAN' && fx.awayControlType === 'HUMAN' && myId !== fx.homeFranchiseId ? (
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 text-center text-xs text-slate-300">
                Waiting for Home Captain (<span className="font-bold text-amber-400">{home?.name}</span>) to call Heads or Tails...
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <div className="text-xs text-slate-300">Select your coin call before flipping:</div>
                <div className="flex justify-center gap-3">
                  {(['Heads', 'Tails'] as const).map((side) => (
                    <button
                      key={side}
                      type="button"
                      onClick={() => setCall(side)}
                      className={`px-6 py-2.5 rounded-xl font-bold text-sm border transition ${
                        call === side
                          ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                          : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      {side}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleFlipCoin}
                  className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm inline-flex items-center gap-2"
                >
                  <Coins className="w-4 h-4" />
                  {busy ? 'Flipping...' : 'Flip Coin'}
                </button>
              </div>
            )
          ) : !tossState.confirmed ? (
            <div className="space-y-4 text-center">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-1">
                <div className="text-xs uppercase tracking-wider text-amber-300 font-bold">
                  Called {tossState.call} • Coin landed on {tossState.coinResult}
                </div>
                <div className="text-lg font-extrabold text-white">
                  {winner?.name} won the toss!
                </div>
              </div>
              {userWonToss ? (
                <div className="space-y-3">
                  <div className="text-xs text-slate-300">Choose whether to bat or bowl first:</div>
                  <div className="flex justify-center gap-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('bat')}
                      className="px-6 py-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-sm"
                    >
                      Bat First
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDecision('bowl')}
                      className="px-6 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm"
                    >
                      Bowl First
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-xs text-slate-400">Waiting for {winner?.name} to confirm decision...</div>
              )}
            </div>
          ) : (
            <div className="space-y-4 text-center">
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" /> Toss Confirmed ({tossState.coinResult})
                </div>
                <div className="text-lg font-extrabold text-white">
                  {winner?.name} won the toss and elected to {tossState.decision === 'bat' ? 'Bat' : 'Bowl'} first.
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate(`/league/${leagueId}/match/${fixtureId}`)}
                className="px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm inline-flex items-center gap-2"
              >
                <Play className="w-4 h-4" /> Enter Live Match
              </button>
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}
