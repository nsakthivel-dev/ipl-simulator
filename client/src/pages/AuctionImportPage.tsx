import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, Trophy, Users } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { FRANCHISE_BY_CODE } from '@shared/franchises';
import { TeamLogo } from '../components/AssetImages';

export function AuctionImportPage() {
  const { pendingToken } = useParams<{ pendingToken: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [pending, setPending] = useState<any | null>(null);
  const [leagueName, setLeagueName] = useState('');
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!pendingToken) return;
    (async () => {
      try {
        const data = await apiFetch<any>(`/api/auction/pending-handoff/${pendingToken}`);
        setPending(data);
        setLeagueName(data.leagueName || '');
      } catch (err: any) {
        setError(err.message || 'Pending auction import not found');
      } finally {
        setLoading(false);
      }
    })();
  }, [pendingToken]);

  const handleCreateLeague = async () => {
    if (!pendingToken || creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await apiFetch<{
        ok: boolean;
        leagueId: string;
        leagueMode: string;
      }>(`/api/auction/pending-handoff/${pendingToken}/create-league`, {
        method: 'POST',
        body: JSON.stringify({ leagueName: leagueName.trim() || undefined }),
      });

      if (res.leagueMode === 'single_player') {
        navigate(`/league/${res.leagueId}/franchise?imported=1`, { replace: true });
      } else {
        navigate(`/multiplayer?leagueId=${res.leagueId}`, { replace: true });
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create league from auction');
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center text-slate-300 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
        <span>Restoring your auction results...</span>
      </div>
    );
  }

  if (error && !pending) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-[#111622] border border-rose-500/40 rounded-2xl p-6 text-center space-y-3">
          <AlertTriangle className="w-8 h-8 text-rose-400 mx-auto" />
          <h1 className="text-lg font-bold text-white">Auction Import Unavailable</h1>
          <p className="text-xs text-rose-200">{error}</p>
        </div>
      </div>
    );
  }

  const hostPart = pending?.participants?.find((p: any) => p.isHost) || pending?.participants?.[0];
  const hostFranchise = hostPart ? FRANCHISE_BY_CODE[String(hostPart.franchiseCode).toUpperCase()] : null;

  return (
    <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#111622] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <img src="/assets/trophies/ipl-trophy.svg" alt="IPL" className="w-11 h-11" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                {pending?.auctionType === 'mega' ? 'Mega Auction' : 'Normal Auction'} •{' '}
                {pending?.auctionMode === 'solo' ? 'Solo Mode' : 'Multiplayer Mode'}
              </div>
              <h1 className="text-xl font-extrabold text-white">Create League &amp; Import Auction</h1>
            </div>
          </div>
          <div className="text-right text-xs text-slate-400">
            <div className="text-emerald-400 font-semibold flex items-center gap-1 justify-end">
              <ShieldCheck className="w-3.5 h-3.5" /> {user?.displayName}
            </div>
            <div>Authenticated Host</div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
            {error}
          </div>
        )}

        {pending?.alreadyCreated && pending?.createdLeagueId ? (
          <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-4">
            <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
              <CheckCircle2 className="w-5 h-5" />
              League Already Created for This Auction
            </div>
            <p className="text-xs text-slate-300">
              All 10 franchises and exact auction squads have already been imported. You can enter your league directly.
            </p>
            <button
              type="button"
              onClick={() =>
                navigate(
                  pending.auctionMode === 'solo'
                    ? `/league/${pending.createdLeagueId}/franchise`
                    : `/multiplayer?leagueId=${pending.createdLeagueId}`
                )
              }
              className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
            >
              Enter League
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-300 block">League Name</label>
              <input
                type="text"
                value={leagueName}
                onChange={(e) => setLeagueName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              />
            </div>

            {hostFranchise && (
              <div className="flex items-center justify-between p-3.5 rounded-xl bg-slate-900/90 border border-slate-800">
                <div className="flex items-center gap-3">
                  <TeamLogo
                    franchiseId={hostFranchise.id}
                    src={hostFranchise.assets.logo}
                    alt={hostFranchise.code}
                    className="w-10 h-10 object-contain"
                  />
                  <div>
                    <div className="text-[11px] text-slate-400">Your Assigned Auction Franchise</div>
                    <div className="text-sm font-bold text-white">{hostFranchise.name}</div>
                  </div>
                </div>
                <div className="text-xs text-slate-300 flex items-center gap-1.5">
                  <Users className="w-4 h-4 text-sky-400" />
                  {pending.participants?.length || 1} Human • {pending.botsCount ?? 9} AI
                </div>
              </div>
            )}

            <div>
              <div className="text-xs font-semibold text-slate-400 mb-2">
                Imported Franchises ({pending?.franchises?.length || 0}/10)
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {(pending?.franchises || []).map((f: any) => (
                  <div
                    key={f.franchiseCode}
                    className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 text-center"
                  >
                    <div className="text-xs font-bold text-white">{f.franchiseCode}</div>
                    <div className="text-[11px] text-slate-400">{f.squadSize} players</div>
                    <div className="text-[10px] text-amber-400">₹{Number(f.purseRemainingCr).toFixed(1)}Cr left</div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={handleCreateLeague}
              disabled={creating || pending?.expired}
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
            >
              {creating ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Importing 10 Squads &amp; Creating League...
                </>
              ) : (
                <>
                  <Trophy className="w-4 h-4" />
                  Create League &amp; Import Auction
                </>
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
