import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Loader2, LogOut, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { TeamLogo } from '../components/AssetImages';
import { useAuth } from '../context/AuthContext';

export function AuctionJoinPage() {
  const { inviteToken } = useParams<{ inviteToken: string }>();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [inviteInfo, setInviteInfo] = useState<any | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [acceptedResult, setAcceptedResult] = useState<any | null>(null);
  const [declined, setDeclined] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!inviteToken) return;
    (async () => {
      try {
        const data = await apiFetch<any>(`/api/auction/invite/${inviteToken}`);
        setInviteInfo(data);
        if (
          data?.mapping?.cricketUserId &&
          user?.id &&
          data.mapping.cricketUserId === user.id &&
          (data.mapping.invitationStatus === 'ACCEPTED' || data.mapping.invitationStatus === 'JOINED')
        ) {
          setAcceptedResult({
            leagueId: data.league?.id,
            leagueName: data.league?.name,
            leagueMode: data.league?.mode,
            franchiseId: data.franchise?.id,
            franchiseName: data.franchise?.name,
            squadCount: data.squadCount ?? 0,
            membershipStatus: 'ACTIVE',
          });
        }
      } catch (err: any) {
        setError(err.message || 'Auction invitation not found');
      } finally {
        setLoadingInfo(false);
      }
    })();
  }, [inviteToken, user?.id]);

  const handleAccept = async () => {
    if (!inviteToken || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<any>('/api/auction/claim-invite', {
        method: 'POST',
        body: JSON.stringify({ inviteToken }),
      });
      setAcceptedResult(res);
    } catch (err: any) {
      setError(err.message || 'Unable to accept invitation');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecline = async () => {
    if (!inviteToken || submitting) return;
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/auction/decline-invite', {
        method: 'POST',
        body: JSON.stringify({ inviteToken }),
      });
      setDeclined(true);
    } catch (err: any) {
      setError(err.message || 'Unable to decline invitation');
    } finally {
      setSubmitting(false);
    }
  };

  if (loadingInfo) {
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
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <TeamLogo
              franchiseId={franchise?.id}
              src={franchise?.assets?.logo || '/assets/trophies/ipl-trophy.svg'}
              alt={franchise?.name || 'IPL'}
              className="w-12 h-12 object-contain rounded-lg bg-slate-900 p-1.5"
            />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Auction League Invitation
              </div>
              <h1 className="text-xl font-extrabold text-white">
                {league?.name || 'Shared IPL League'}
              </h1>
            </div>
          </div>
          {user && (
            <div className="text-right text-xs text-emerald-400 font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              {user.displayName}
            </div>
          )}
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <div>{error}</div>
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  navigate(`/auth?next=${encodeURIComponent(`/auction-join/${inviteToken}`)}`);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold"
              >
                <LogOut className="w-3 h-3" />
                Switch Account
              </button>
            </div>
          </div>
        )}

        {inviteInfo?.belongsToAnotherUser ? (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs space-y-2">
            <div className="font-bold text-sm">Invitation Belongs to Another Manager</div>
            <p>This franchise invitation is already linked to a different manager account.</p>
          </div>
        ) : inviteInfo?.expired || mapping?.invitationStatus === 'CANCELLED' ? (
          <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-sm space-y-1">
            <div className="font-bold">Invitation Unavailable</div>
            <p className="text-xs text-amber-100/80">
              This invitation has expired or was cancelled by the league host. Ask the host to resend your invitation.
            </p>
          </div>
        ) : declined || mapping?.invitationStatus === 'DECLINED' ? (
          <div className="p-4 rounded-xl bg-slate-900 border border-slate-700 text-slate-300 text-sm space-y-1">
            <div className="font-bold flex items-center gap-2 text-slate-200">
              <XCircle className="w-4 h-4 text-slate-400" /> Invitation Declined
            </div>
            <p className="text-xs text-slate-400">
              You declined this invitation. If you change your mind, ask the host to resend it.
            </p>
          </div>
        ) : acceptedResult ? (
          <div className="p-5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-4">
            <div className="flex items-center gap-2 text-emerald-300 font-extrabold text-sm uppercase tracking-wider">
              <CheckCircle2 className="w-5 h-5" />
              INVITATION ACCEPTED
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-900/80 p-3.5 rounded-lg border border-slate-800">
              <div>
                <div className="text-slate-400">League</div>
                <div className="font-bold text-white">{acceptedResult.leagueName || league?.name}</div>
              </div>
              <div>
                <div className="text-slate-400">Assigned Franchise</div>
                <div className="font-bold text-amber-400">{acceptedResult.franchiseName || franchise?.name}</div>
              </div>
              <div>
                <div className="text-slate-400">Imported Squad</div>
                <div className="font-bold text-white">{acceptedResult.squadCount} Players</div>
              </div>
              <div>
                <div className="text-slate-400">Membership Status</div>
                <div className="font-bold text-emerald-400">{acceptedResult.membershipStatus || 'ACTIVE'}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                navigate(
                  acceptedResult.leagueMode === 'single_player'
                    ? `/league/${acceptedResult.leagueId}/franchise?imported=1`
                    : `/multiplayer?leagueId=${acceptedResult.leagueId}`,
                  { replace: true }
                )
              }
              className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm"
            >
              ENTER LEAGUE
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Intended Participant</span>
                <span className="font-bold text-white">{mapping?.displayName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Assigned Franchise</span>
                <span className="font-bold text-amber-400">{franchise?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Invitation Status</span>
                <span className="font-bold text-sky-400">{mapping?.invitationStatus}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleDecline}
                disabled={submitting}
                className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-200 font-semibold text-sm border border-slate-700"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={handleAccept}
                disabled={submitting}
                className="py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm"
              >
                {submitting ? 'Joining...' : 'Accept Invitation'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
