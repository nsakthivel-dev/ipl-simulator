import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Gamepad2, Loader2, LogOut, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { TeamLogo } from '../components/AssetImages';
import { useAuth } from '../context/AuthContext';

export function AuctionJoinPage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const { user, loading: authLoading, refreshUser, logout } = useAuth();
  const navigate = useNavigate();

  const [inviteInfo, setInviteInfo] = useState<any | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState('');
  const [displayName, setDisplayName] = useState('');

  useEffect(() => {
    if (!inviteToken) return;
    (async () => {
      try {
        const data = await apiFetch<any>(`/api/auction/invite/${inviteToken}`);
        setInviteInfo(data);
        setDisplayName(data?.mapping?.displayName || '');
      } catch (err: any) {
        setError(err.message || 'Auction invitation not found');
      } finally {
        setLoadingInfo(false);
      }
    })();
  }, [inviteToken]);

  const performClaim = async (overrideName?: string) => {
    if (!inviteToken) return;
    setClaiming(true);
    setError('');
    try {
      const res = await apiFetch<{ leagueId: string; leagueMode?: string }>('/api/auction/claim-invite', {
        method: 'POST',
        body: JSON.stringify({
          inviteToken,
          displayName: overrideName?.trim() || undefined,
        }),
      });
      if (res.leagueMode === 'single_player') {
        navigate(`/league/${res.leagueId}/franchise?imported=1`, { replace: true });
      } else {
        navigate(`/multiplayer?leagueId=${res.leagueId}`, { replace: true });
      }
    } catch (err: any) {
      setError(err.message || 'Unable to join league');
      setClaiming(false);
    }
  };

  // Auto-claim when user is already authenticated
  useEffect(() => {
    if (authLoading || loadingInfo || !user || !inviteInfo || inviteInfo.expired) return;
    if (error || claiming) return;
    performClaim();
  }, [authLoading, loadingInfo, user, inviteInfo]);

  const handleQuickContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteToken) return;
    const cleanName = displayName.trim() || inviteInfo?.mapping?.displayName || 'Captain';
    if (cleanName.length < 2) {
      setError('Please enter a valid display name (at least 2 characters).');
      return;
    }

    setClaiming(true);
    setError('');
    try {
      const suffix = Math.random().toString(36).slice(2, 8);
      const username = `mgr_${suffix}_${Date.now().toString(36).slice(-4)}`;
      const email = `${username}@auction-player.local`;
      const password = `Auc#${Math.random().toString(36).slice(2, 12)}99`;

      await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          email,
          username,
          displayName: cleanName,
          password,
        }),
      });
      await refreshUser();
      await performClaim(cleanName);
    } catch (err: any) {
      setError(err.message || 'Failed to create manager session');
      setClaiming(false);
    }
  };

  if (loadingInfo || authLoading) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center text-slate-300 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-amber-400" />
        <span>Verifying auction invitation...</span>
      </div>
    );
  }

  const franchise = inviteInfo?.franchise;
  const league = inviteInfo?.league;
  const mapping = inviteInfo?.mapping;

  return (
    <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#111622] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
        <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
          <TeamLogo
            franchiseId={franchise?.id}
            src={franchise?.assets?.logo || '/assets/trophies/ipl-trophy.svg'}
            alt={franchise?.name || 'IPL'}
            className="w-12 h-12 object-contain rounded-lg bg-slate-900 p-1.5"
          />
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
              Auction → IPL Season Handoff
            </div>
            <h1 className="text-xl font-extrabold text-white">
              {league?.name || 'Private IPL League'}
            </h1>
            {mapping?.auctionRoomId && (
              <div className="text-[11px] text-slate-400">
                Auction Room Ref: {mapping.auctionRoomId.slice(0, 12)}...
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <div>{error}</div>
              {user && (
                <button
                  type="button"
                  onClick={async () => {
                    await logout();
                    setError('');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
                >
                  <LogOut className="w-3 h-3" />
                  Sign out &amp; switch account
                </button>
              )}
            </div>
          </div>
        )}

        {inviteInfo?.expired ? (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm space-y-2">
            <div className="font-bold">Invitation Expired</div>
            <p className="text-xs text-slate-300">
              This auction invitation link has expired. Ask the league host for a fresh invitation.
            </p>
            <Link
              to="/dashboard"
              className="inline-block mt-2 px-4 py-2 rounded-lg bg-slate-800 text-white text-xs font-bold"
            >
              Go to Dashboard
            </Link>
          </div>
        ) : franchise && mapping ? (
          <div className="space-y-5">
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Assigned Franchise
                </div>
                <div className="text-lg font-extrabold text-white">
                  {franchise.name} ({franchise.code})
                </div>
                <div className="text-xs text-emerald-400 flex items-center gap-1 mt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {mapping.isHost ? 'League Host' : 'Auction Manager'} • {mapping.displayName}
                  </span>
                </div>
              </div>
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
            </div>

            {user ? (
              <div className="text-center space-y-3">
                {claiming ? (
                  <div className="flex items-center justify-center gap-2 text-sm text-amber-400 py-2">
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Joining {league?.name} as {franchise.code}...</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => performClaim()}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
                  >
                    <Gamepad2 className="w-4 h-4" />
                    <span>
                      {league?.mode === 'single_player'
                        ? 'Enter Imported League'
                        : 'Enter Private League Lobby'}
                    </span>
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleQuickContinue} className="space-y-4">
                <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs space-y-1">
                  <div className="font-extrabold uppercase tracking-wider text-amber-400">
                    CONTINUE YOUR IPL AUCTION
                  </div>
                  <p className="text-slate-300 leading-relaxed">
                    Your completed auction will automatically be imported into {league?.name || 'your IPL Game league'} with all 10 squads once you sign in or create an account.
                  </p>
                </div>

                {!mapping.displayName && (
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Manager Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Enter your manager name"
                      className="w-full px-3 py-2.5 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={claiming}
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {claiming ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Gamepad2 className="w-4 h-4" />
                  )}
                  <span>
                    Continue as {displayName || mapping.displayName || 'Manager'} &amp; Join League
                  </span>
                </button>

                <div className="text-center text-xs text-slate-400">
                  Already have an IPL Strategy account?{' '}
                  <Link
                    to={`/auth?next=${encodeURIComponent(`/auction-join/${inviteToken}`)}`}
                    className="text-amber-400 hover:underline font-semibold"
                  >
                    Sign in to claim with your account
                  </Link>
                </div>
              </form>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
