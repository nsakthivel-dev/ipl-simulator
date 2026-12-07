import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { FRANCHISES } from '@shared/franchises';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';

export function CreateCareerPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('IPL 2026 Championship');
  const [seasonName, setSeasonName] = useState('Season 1');
  const [mode, setMode] = useState<'single_player' | 'multiplayer_async' | 'multiplayer_live'>('single_player');
  const [franchiseId, setFranchiseId] = useState(FRANCHISES[0].id);
  const [displayName, setDisplayName] = useState(user?.displayName || 'Manager');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiFetch<{ leagueId: string }>('/api/leagues', {
        method: 'POST',
        body: JSON.stringify({ name, seasonName, mode, franchiseId, displayName }),
      });
      if (mode === 'single_player') {
        navigate(`/league/${res.leagueId}/franchise`);
      } else {
        navigate(`/multiplayer?leagueId=${res.leagueId}`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to create career');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-extrabold text-white">Create New Career</h1>
          <p className="text-sm text-slate-400">
            Configure your IPL season format and choose one of the 10 original franchises.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-6">
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Career / League Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Season Label</label>
              <input
                type="text"
                required
                value={seasonName}
                onChange={(e) => setSeasonName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Manager Name</label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Game Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value as any)}
                className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-sm text-white"
              >
                <option value="single_player">Single-Player (vs 9 AI)</option>
                <option value="multiplayer_async">Multiplayer (Async League)</option>
                <option value="multiplayer_live">Multiplayer (Live Head-to-Head)</option>
              </select>
            </div>
          </div>

          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400 mb-3">
              Select Your Franchise
            </h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {FRANCHISES.map((f) => {
                const selected = franchiseId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setFranchiseId(f.id)}
                    className={`text-left p-4 rounded-xl border transition-all ${
                      selected
                        ? 'bg-amber-500/10 border-amber-500 ring-1 ring-amber-500/50'
                        : 'bg-[#111622] border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <TeamLogo franchiseId={f.id} src={f.assets.logo} alt={f.code} className="w-11 h-11 object-contain" />
                      <span
                        className="text-[10px] font-bold px-2 py-0.5 rounded"
                        style={{ backgroundColor: f.primaryColor + '22', color: f.primaryColor }}
                      >
                        {f.code}
                      </span>
                    </div>
                    <div className="font-bold text-sm text-white">{f.name}</div>
                    <div className="text-xs text-slate-400 mt-0.5">{f.homeStadium}</div>
                    <div className="text-[11px] text-slate-500 mt-1 capitalize">Pitch: {f.defaultPitch}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-sm"
            >
              {submitting ? 'Generating Squads & 70 Fixtures...' : 'Launch Season'}
            </button>
          </div>
        </form>
      </div>
    </Layout>
  );
}
