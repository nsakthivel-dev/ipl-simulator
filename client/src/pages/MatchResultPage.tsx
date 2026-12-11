import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Download, Copy, Check, Trophy } from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { BroadcastScorecard } from '../components/scorecard/BroadcastScorecard';
import { apiFetch } from '../lib/api';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import type { DeliveryRecord, LiveMatchState } from '@shared/types';

export function MatchResultPage() {
  const { leagueId, fixtureId } = useParams();
  const [match, setMatch] = useState<LiveMatchState | null>(null);
  const [deliveries, setDeliveries] = useState<DeliveryRecord[]>([]);
  const [playerPortraits, setPlayerPortraits] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!fixtureId) return;
    setError(null);
    apiFetch<{
      match: LiveMatchState;
      deliveries?: DeliveryRecord[];
      playerPortraits?: Record<string, string>;
    }>(`/api/matches/${fixtureId}`)
      .then((d) => {
        setMatch(d.match);
        setDeliveries(d.deliveries || []);
        if (d.playerPortraits) setPlayerPortraits(d.playerPortraits);
      })
      .catch((err: any) => {
        setError(err?.message || 'Failed to load match result.');
      });
  }, [fixtureId]);

  if (error) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 space-y-3">
          <div className="text-rose-400 text-sm font-semibold">{error}</div>
          <Link to={`/league/${leagueId}/fixtures`} className="inline-block text-xs font-bold text-sky-400 hover:underline">
            ← Back to Fixtures
          </Link>
        </div>
      </Layout>
    );
  }

  if (!match) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading match result...</div>
      </Layout>
    );
  }

  const i1 = match.innings1;
  const i2 = match.innings2;
  const t1 = FRANCHISE_BY_ID[i1.battingFranchiseId];
  const t2 = i2 ? FRANCHISE_BY_ID[i2.battingFranchiseId] : FRANCHISE_BY_ID[i1.bowlingFranchiseId];
  const winner = match.winnerFranchiseId ? FRANCHISE_BY_ID[match.winnerFranchiseId] : null;

  const allBatters = [...i1.battingCard, ...(i2?.battingCard || [])];
  const potm = allBatters.find((b) => b.playerId === match.playerOfTheMatchId);

  const summaryText = `${t1?.code} ${i1.runs}/${i1.wickets} (${i1.oversText}) vs ${t2?.code} ${i2?.runs ?? 0}/${i2?.wickets ?? 0} (${i2?.oversText ?? '0.0'}) — ${match.marginText}`;

  const copySummary = () => {
    navigator.clipboard.writeText(summaryText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const downloadPoster = () => {
    const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 420">
      <rect width="800" height="420" rx="20" fill="#0B0F17"/>
      <rect x="20" y="20" width="760" height="380" rx="16" fill="#111622" stroke="${winner?.primaryColor || '#F59E0B'}" stroke-width="3"/>
      <text x="400" y="65" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="18" fill="#F59E0B">IPL CAPTAINCY • MATCH RESULT</text>
      <text x="200" y="150" text-anchor="middle" font-family="Inter,sans-serif" font-weight="900" font-size="40" fill="#FFFFFF">${t1?.code}</text>
      <text x="200" y="195" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="28" fill="#CBD5E1">${i1.runs}/${i1.wickets} (${i1.oversText})</text>
      <text x="400" y="165" text-anchor="middle" font-family="Inter,sans-serif" font-weight="800" font-size="22" fill="#64748B">VS</text>
      <text x="600" y="150" text-anchor="middle" font-family="Inter,sans-serif" font-weight="900" font-size="40" fill="#FFFFFF">${t2?.code}</text>
      <text x="600" y="195" text-anchor="middle" font-family="Inter,sans-serif" font-weight="700" font-size="28" fill="#CBD5E1">${i2?.runs ?? 0}/${i2?.wickets ?? 0} (${i2?.oversText ?? '0.0'})</text>
      <rect x="80" y="245" width="640" height="54" rx="12" fill="${winner?.primaryColor || '#F59E0B'}"/>
      <text x="400" y="279" text-anchor="middle" font-family="Inter,sans-serif" font-weight="900" font-size="20" fill="#090D16">${(match.marginText || 'Match Result').toUpperCase()}</text>
      <text x="400" y="345" text-anchor="middle" font-family="Inter,sans-serif" font-weight="600" font-size="16" fill="#94A3B8">Player of the Match: ${potm?.name || 'TBD'} • ${match.conditions.venue}</text>
    </svg>`;
    const blob = new Blob([svgContent], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `match-result-${t1?.code}-vs-${t2?.code}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Layout leagueId={leagueId}>
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-6 text-center space-y-4">
          <Trophy className="w-12 h-12 text-amber-400 mx-auto" />
          <div className="text-xs font-bold uppercase tracking-wider text-amber-400">Official Match Result</div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">{match.marginText}</h1>

          <div className="grid sm:grid-cols-2 gap-4 pt-4">
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <TeamLogo franchiseId={t1?.id} src={t1?.assets.logo} alt={t1?.code || ''} className="w-10 h-10 object-contain" />
                <span className="font-bold text-white">{t1?.name}</span>
              </div>
              <span className="text-xl font-black text-white">
                {i1.runs}/{i1.wickets} <span className="text-xs font-normal text-slate-400">({i1.oversText})</span>
              </span>
            </div>
            {i2 && (
              <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <TeamLogo franchiseId={t2?.id} src={t2?.assets.logo} alt={t2?.code || ''} className="w-10 h-10 object-contain" />
                  <span className="font-bold text-white">{t2?.name}</span>
                </div>
                <span className="text-xl font-black text-white">
                  {i2.runs}/{i2.wickets} <span className="text-xs font-normal text-slate-400">({i2.oversText})</span>
                </span>
              </div>
            )}
          </div>

          {potm && (
            <div className="inline-block px-4 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-300 font-semibold">
              Player of the Match: {potm.name} ({potm.runs} runs off {potm.balls} balls)
            </div>
          )}

          <div className="flex flex-wrap justify-center gap-3 pt-3">
            <button
              onClick={downloadPoster}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs"
            >
              <Download className="w-4 h-4" /> Download Result Poster
            </button>
            <button
              onClick={copySummary}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs border border-slate-700"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? 'Copied!' : 'Copy Summary'}</span>
            </button>
            <Link
              to={`/league/${leagueId}/match/${fixtureId}/scorecard`}
              className="px-4 py-2 rounded-lg bg-sky-500/20 text-sky-300 border border-sky-500/30 font-semibold text-xs"
            >
              Full Scorecard
            </Link>
            <Link
              to={`/league/${leagueId}/fixtures`}
              className="px-4 py-2 rounded-lg bg-slate-900 text-slate-300 border border-slate-800 font-semibold text-xs"
            >
              Back to Fixtures
            </Link>
          </div>
        </div>

        <BroadcastScorecard
          match={match}
          deliveries={deliveries}
          playerPortraits={playerPortraits}
          leagueId={leagueId}
          fixtureId={fixtureId}
          showBackToMatchCentre={false}
          showHeader={false}
        />
      </div>
    </Layout>
  );
}
