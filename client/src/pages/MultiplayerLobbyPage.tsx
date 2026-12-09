import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { io } from 'socket.io-client';
import { Copy, Check, Play, Users, Link2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { PlayerAvatar, TeamLogo } from '../components/AssetImages';
import { FRANCHISES, FRANCHISE_BY_ID } from '@shared/franchises';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function MultiplayerLobbyPage() {
  const { inviteToken } = useParams();
  const [searchParams] = useSearchParams();
  const leagueIdParam = searchParams.get('leagueId');
  const { user } = useAuth();
  const navigate = useNavigate();

  const [myLeagues, setMyLeagues] = useState<any[]>([]);
  const [activeLeagueId, setActiveLeagueId] = useState<string>(leagueIdParam || '');
  const [overview, setOverview] = useState<any | null>(null);
  const [leagueSquads, setLeagueSquads] = useState<any[]>([]);
  const [selectedSquadCode, setSelectedSquadCode] = useState<string>('ALL');
  const [inviteInfo, setInviteInfo] = useState<any | null>(null);

  const [roomCode, setRoomCode] = useState('');
  const [displayName, setDisplayName] = useState(user?.displayName || 'Captain');
  const [joinFranchiseId, setJoinFranchiseId] = useState(FRANCHISES[1].id);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const loadLobby = async (lid: string) => {
    try {
      const ov = await apiFetch(`/api/leagues/${lid}`);
      setOverview(ov);
      if (ov?.auctionIntegration) {
        const sqRes = await apiFetch<{ squads: any[] }>(`/api/leagues/${lid}/squads`).catch(() => ({ squads: [] }));
        setLeagueSquads(sqRes.squads || []);
      } else {
        setLeagueSquads([]);
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await apiFetch<{ leagues: any[] }>('/api/leagues');
        const mp = res.leagues.filter((l) => l.mode !== 'single_player');
        setMyLeagues(mp);
        if (leagueIdParam) {
          setActiveLeagueId(leagueIdParam);
          loadLobby(leagueIdParam);
        } else if (!inviteToken && mp[0]) {
          setActiveLeagueId(mp[0].id);
          loadLobby(mp[0].id);
        }
      } catch {}
    })();
  }, [leagueIdParam, inviteToken]);

  useEffect(() => {
    if (!inviteToken) return;
    (async () => {
      try {
        const data = await apiFetch(`/api/leagues/invite/${inviteToken}`);
        setInviteInfo(data);
        const taken = new Set(data.takenFranchises || []);
        const firstFree = FRANCHISES.find((f) => !taken.has(f.id));
        if (firstFree) setJoinFranchiseId(firstFree.id);
      } catch (err: any) {
        setError(err.message || 'Invalid invitation');
      }
    })();
  }, [inviteToken]);

  useEffect(() => {
    if (!activeLeagueId) return;
    const socket = io();
    socket.emit('league:join', { leagueId: activeLeagueId });
    socket.on('league:updated', () => loadLobby(activeLeagueId));
    socket.on('league:presence', () => loadLobby(activeLeagueId));
    socket.on('cricket_game:participant_joined', () => loadLobby(activeLeagueId));
    socket.on('cricket_game:squads_imported', () => loadLobby(activeLeagueId));
    return () => {
      socket.disconnect();
    };
  }, [activeLeagueId]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiFetch<{ leagueId: string }>('/api/leagues/join', {
        method: 'POST',
        body: JSON.stringify({
          roomCode: inviteToken ? undefined : roomCode,
          inviteToken,
          franchiseId: joinFranchiseId,
          displayName,
        }),
      });
      setActiveLeagueId(res.leagueId);
      setInviteInfo(null);
      await loadLobby(res.leagueId);
      navigate(`/multiplayer?leagueId=${res.leagueId}`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const handleToggleReady = async () => {
    if (!activeLeagueId) return;
    await apiFetch(`/api/leagues/${activeLeagueId}/ready`, { method: 'POST', body: JSON.stringify({}) });
    await loadLobby(activeLeagueId);
  };

  const handleStartSeason = async () => {
    if (!activeLeagueId) return;
    setError('');
    try {
      await apiFetch(`/api/leagues/${activeLeagueId}/start`, { method: 'POST' });
      navigate(`/league/${activeLeagueId}/franchise`);
    } catch (err: any) {
      setError(err.message);
    }
  };

  const inviteLink = overview?.invitation?.token
    ? `${window.location.origin}/join/${overview.invitation.token}`
    : '';

  const copyInvite = () => {
    if (!inviteLink) return;
    navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Layout leagueId={overview?.league?.id} franchiseId={overview?.myFranchiseId}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white">Multiplayer Lobby</h1>
            <p className="text-sm text-slate-400">
              Invite up to 10 managers. Unoccupied franchises are automatically managed by AI.
            </p>
          </div>
          <button
            onClick={() => navigate('/career/new')}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
          >
            Create Private League
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm">
            {error}
          </div>
        )}

        {/* Join Form */}
        <form onSubmit={handleJoin} className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="text-sm font-bold text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-400" />
            <span>
              {inviteInfo ? `Invited to: ${inviteInfo.league?.name}` : 'Join Private League by Room Code'}
            </span>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            {!inviteToken && (
              <div>
                <label className="block text-xs text-slate-400 mb-1">Room Code</label>
                <input
                  type="text"
                  required
                  value={roomCode}
                  onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                  placeholder="e.g. A1B2C3"
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white uppercase"
                />
              </div>
            )}
            <div>
              <label className="block text-xs text-slate-400 mb-1">Your Display Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Select Franchise</label>
              <select
                value={joinFranchiseId}
                onChange={(e) => setJoinFranchiseId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              >
                {FRANCHISES.map((f) => {
                  const taken = inviteInfo?.takenFranchises?.includes(f.id);
                  return (
                    <option key={f.id} value={f.id} disabled={taken}>
                      {f.name} ({f.code}) {taken ? '— Taken' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm"
          >
            Join League
          </button>
        </form>

        {/* Active Lobby Room */}
        {overview && (
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div>
                <div className="text-xs text-amber-400 font-semibold uppercase">
                  Room Code: {overview.league.roomCode} • {overview.league.mode.replace('_', ' ')}
                </div>
                <h2 className="text-xl font-bold text-white">{overview.league.name}</h2>
                {overview.auctionIntegration && (
                  <div className="mt-1.5 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/35 text-xs">
                    <div className="font-extrabold uppercase tracking-wider text-emerald-400">
                      YOUR LEAGUE IS READY — INVITE YOUR AUCTION PARTICIPANTS.
                    </div>
                    <div className="text-[11px] text-slate-300 mt-0.5">
                      Share Join Code <span className="font-mono font-bold text-amber-300">{overview.league.roomCode}</span> or the invitation link below. Imported from Auction: {overview.auctionIntegration.auctionRoomId}
                    </div>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {inviteLink && (
                  <button
                    onClick={copyInvite}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white border border-slate-700"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Invite Copied' : 'Copy Invite Link'}</span>
                  </button>
                )}
                {overview.league.status === 'lobby' && (
                  <button
                    onClick={handleToggleReady}
                    className="px-3.5 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-xs font-bold border border-sky-500/40"
                  >
                    Toggle Ready
                  </button>
                )}
                {overview.isHost && overview.league.status === 'lobby' && (
                  <button
                    onClick={handleStartSeason}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start Season</span>
                  </button>
                )}
                {overview.league.status !== 'lobby' && (
                  <button
                    onClick={() => navigate(`/league/${overview.league.id}/franchise`)}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
                  >
                    Enter Active Season
                  </button>
                )}
              </div>
            </div>

            <div>
              <div className="text-xs font-semibold uppercase text-slate-400 mb-3 flex items-center gap-1.5">
                <Users className="w-4 h-4" /> Managers ({overview.participants.length}/10)
              </div>
              <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {overview.participants.map((p: any) => {
                  const f = FRANCHISE_BY_ID[p.franchiseId];
                  return (
                    <div key={p.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <div className="flex items-center gap-2 mb-2">
                        <TeamLogo franchiseId={f?.id} src={f?.assets.logo} alt={f?.code || ''} className="w-8 h-8 object-contain" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-white truncate">{p.displayName}</div>
                          <div className="text-[11px] text-slate-400">{f?.code}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className={p.isAI ? 'text-slate-400' : 'text-sky-400'}>
                          {p.isAI ? 'AI Manager' : 'Human'}
                        </span>
                        <span className={p.isReady ? 'text-emerald-400 font-semibold' : 'text-amber-400'}>
                          {p.isReady ? 'Ready' : 'Waiting'}
                        </span>
                      </div>
                    </div>
                  );
                })}
                {(overview.pendingAuctionParticipants || []).map((p: any) => {
                  const f = FRANCHISE_BY_ID[p.franchiseId];
                  return (
                    <div key={p.id} className="p-3 rounded-lg bg-slate-900/60 border border-amber-500/40 border-dashed">
                      <div className="flex items-center gap-2 mb-2">
                        <TeamLogo franchiseId={f?.id} src={f?.assets.logo} alt={f?.code || ''} className="w-8 h-8 object-contain" />
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-amber-200 truncate">{p.displayName}</div>
                          <div className="text-[11px] text-slate-400">{f?.code}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-amber-400">Invited (Auction)</span>
                        <span className="text-amber-300 font-semibold">Pending Join</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {leagueSquads.length > 0 && (
              <div className="border-t border-slate-800 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase text-slate-400">
                    Imported Auction Squads ({leagueSquads.length} Franchises)
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <button
                      type="button"
                      onClick={() => setSelectedSquadCode('ALL')}
                      className={`px-2 py-1 rounded text-[11px] font-bold ${
                        selectedSquadCode === 'ALL' ? 'bg-amber-500 text-slate-950' : 'bg-slate-900 text-slate-300'
                      }`}
                    >
                      All
                    </button>
                    {leagueSquads.map((sq: any) => (
                      <button
                        key={sq.franchise.code}
                        type="button"
                        onClick={() => setSelectedSquadCode(sq.franchise.code)}
                        className={`px-2 py-1 rounded text-[11px] font-bold ${
                          selectedSquadCode === sq.franchise.code
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-slate-900 text-slate-300'
                        }`}
                      >
                        {sq.franchise.code} ({sq.players.length})
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-3 max-h-96 overflow-y-auto pr-1">
                  {leagueSquads
                    .filter((sq: any) => selectedSquadCode === 'ALL' || sq.franchise.code === selectedSquadCode)
                    .map((sq: any) => (
                      <div key={sq.franchise.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <TeamLogo franchiseId={sq.franchise.id} src={sq.franchise.assets.logo} alt={sq.franchise.code} className="w-6 h-6 object-contain" />
                            <span className="text-xs font-bold text-white">{sq.franchise.name}</span>
                          </div>
                          <span className="text-[11px] text-slate-400">
                            {sq.players.length} players • {sq.players.filter((p: any) => p.isOverseas).length} OS
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                          {sq.players.map((pl: any) => (
                            <div key={pl.id} className="flex items-center justify-between bg-slate-950/60 px-2 py-1 rounded gap-1.5">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <PlayerAvatar src={pl.portraitUrl} playerId={pl.id} alt={pl.name} className="w-5 h-5 rounded-full object-cover shrink-0 bg-slate-800" />
                                <span className="truncate text-slate-200">{pl.name}</span>
                              </div>
                              <span className="text-amber-400 font-semibold ml-1 shrink-0">
                                ₹{((pl.purchasePrice || 0) / 100).toFixed(2)}Cr
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>
        )}

        {myLeagues.length > 0 && (
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4">
            <div className="text-xs font-semibold uppercase text-slate-400 mb-2">Your Multiplayer Leagues</div>
            <div className="flex flex-wrap gap-2">
              {myLeagues.map((l) => (
                <button
                  key={l.id}
                  onClick={() => {
                    setActiveLeagueId(l.id);
                    loadLobby(l.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                    activeLeagueId === l.id
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  {l.name} ({l.roomCode})
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
