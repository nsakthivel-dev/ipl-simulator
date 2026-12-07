import React, { useEffect, useState } from 'react';
import { Layout } from '../components/Layout';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';
import { soundEngine } from '../lib/sound';

export function ProfilePage() {
  const { user, refreshUser } = useAuth();
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [leagues, setLeagues] = useState<any[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (user) setDisplayName(user.displayName);
    apiFetch<{ leagues: any[] }>('/api/leagues')
      .then((d) => setLeagues(d.leagues))
      .catch(() => {});
  }, [user]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ displayName }),
    });
    await refreshUser();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        <h1 className="text-2xl font-extrabold text-white">Manager Profile</h1>
        <form onSubmit={handleSave} className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-4">
            <img src={user?.avatarUrl || '/assets/icons/avatar-default.svg'} alt="" className="w-16 h-16 rounded-xl" />
            <div>
              <div className="font-bold text-white">{user?.username}</div>
              <div className="text-xs text-slate-400">{user?.email}</div>
            </div>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Display Name</label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full max-w-sm px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
            />
          </div>
          <button type="submit" className="px-4 py-2 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs">
            {saved ? 'Saved!' : 'Update Profile'}
          </button>
        </form>

        <div className="bg-[#111622] border border-slate-800 rounded-xl p-5">
          <h2 className="text-sm font-bold text-white mb-3">Active &amp; Past Careers ({leagues.length})</h2>
          <div className="space-y-2 text-xs">
            {leagues.map((l) => (
              <div key={l.id} className="p-3 rounded-lg bg-slate-900 border border-slate-800 flex justify-between">
                <span className="font-bold text-white">{l.name}</span>
                <span className="text-slate-400 capitalize">{l.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Layout>
  );
}

export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const [soundEnabled, setSoundEnabled] = useState(user?.preferences.soundEnabled ?? true);
  const [sfxVolume, setSfxVolume] = useState(user?.preferences.sfxVolume ?? 0.7);
  const [leagues, setLeagues] = useState<any[]>([]);
  const [selectedLeague, setSelectedLeague] = useState('');
  const [auctionMsg, setAuctionMsg] = useState('');

  useEffect(() => {
    apiFetch<{ leagues: any[] }>('/api/leagues')
      .then((d) => {
        setLeagues(d.leagues);
        if (d.leagues[0]) setSelectedLeague(d.leagues[0].id);
      })
      .catch(() => {});
  }, []);

  const saveAudio = async (enabled: boolean, vol: number) => {
    setSoundEnabled(enabled);
    setSfxVolume(vol);
    soundEngine.enabled = enabled;
    soundEngine.sfxVolume = vol;
    await apiFetch('/api/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ preferences: { soundEnabled: enabled, sfxVolume: vol } }),
    });
    await refreshUser();
  };

  const runSampleAuctionImport = async () => {
    if (!selectedLeague) return;
    setAuctionMsg('Importing sample auction squads...');
    try {
      const { sample } = await apiFetch('/api/auction/sample');
      const imp = await apiFetch('/api/auction/import', {
        method: 'POST',
        body: JSON.stringify(sample),
      });
      await apiFetch(`/api/auction/import/${imp.auctionId}/confirm`, {
        method: 'POST',
        body: JSON.stringify({ targetLeagueId: selectedLeague }),
      });
      setAuctionMsg(`Imported ${imp.report.mappedPlayers} players into league squads (${imp.auctionId})!`);
    } catch (err: any) {
      setAuctionMsg(err.message);
    }
  };

  return (
    <Layout>
      <div className="max-w-3xl mx-auto space-y-5">
        <h1 className="text-2xl font-extrabold text-white">Game Settings</h1>

        <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-bold text-white">Audio &amp; Match Feedback (Optional)</h2>
          <label className="flex items-center gap-3 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={soundEnabled}
              onChange={(e) => saveAudio(e.target.checked, sfxVolume)}
              className="rounded"
            />
            <span>Enable Synthesized Cricket Sound Effects</span>
          </label>
          <div>
            <label className="block text-xs text-slate-400 mb-1">
              SFX Volume ({Math.round(sfxVolume * 100)}%)
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={sfxVolume}
              onChange={(e) => saveAudio(soundEnabled, Number(e.target.value))}
              className="w-full max-w-xs"
            />
          </div>
        </div>

        <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-white">Auction Import Module (Dev / Future Integration)</h2>
          <p className="text-xs text-slate-400">
            Test importing a full 10-franchise auction JSON snapshot into an active league using stable external player IDs.
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <select
              value={selectedLeague}
              onChange={(e) => setSelectedLeague(e.target.value)}
              className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
            >
              {leagues.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <button
              onClick={runSampleAuctionImport}
              disabled={!selectedLeague}
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-bold text-xs"
            >
              Import Sample Auction Squads
            </button>
          </div>
          {auctionMsg && <div className="text-xs text-emerald-400 font-medium">{auctionMsg}</div>}
        </div>
      </div>
    </Layout>
  );
}
