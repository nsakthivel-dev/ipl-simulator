import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { FRANCHISES, FRANCHISE_BY_ID } from '@shared/franchises';
import { apiFetch } from '../lib/api';

export function FranchiseSelectPage() {
  return (
    <Layout>
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-extrabold text-white">The 10 Original Franchises</h1>
          <p className="text-sm text-slate-400">
            Every franchise features original branding, home ground dimensions, mascot, jersey, and tactical identity.
          </p>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {FRANCHISES.map((f) => (
            <div key={f.id} className="bg-[#111622] border border-slate-800 rounded-xl overflow-hidden flex flex-col">
              <div className="p-4 flex items-center justify-between border-b border-slate-800/80" style={{ backgroundColor: f.secondaryColor }}>
                <TeamLogo franchiseId={f.id} src={f.assets.logo} alt={f.name} className="w-12 h-12 object-contain" />
                <img src={f.assets.jersey} alt={`${f.code} jersey`} className="w-11 h-12" />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                <div>
                  <div className="text-xs font-bold uppercase" style={{ color: f.primaryColor }}>
                    {f.code} • {f.city}
                  </div>
                  <h2 className="text-base font-bold text-white">{f.name}</h2>
                  <p className="text-xs text-slate-400 italic mt-0.5">"{f.motto}"</p>
                </div>
                <div className="text-xs text-slate-300 space-y-1 pt-2 border-t border-slate-800/80">
                  <div>Venue: <span className="text-white">{f.homeStadium}</span></div>
                  <div>Mascot: <span className="text-white">{f.mascotName}</span></div>
                  <div className="capitalize">Pitch: <span className="text-amber-400">{f.defaultPitch}</span></div>
                  <div>Boundaries: {f.boundaryDimensions.straight}m / {f.boundaryDimensions.square}m</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </Layout>
  );
}

export function MyFranchisePage() {
  const { leagueId } = useParams();
  const [searchParams] = useSearchParams();
  const isImportedBanner = searchParams.get('imported') === '1';
  const [overview, setOverview] = useState<any | null>(null);
  const [squad, setSquad] = useState<any | null>(null);

  useEffect(() => {
    if (!leagueId) return;
    (async () => {
      const ov = await apiFetch(`/api/leagues/${leagueId}`);
      setOverview(ov);
      if (ov.myFranchiseId) {
        const sq = await apiFetch(`/api/leagues/${leagueId}/squad/${ov.myFranchiseId}`);
        setSquad(sq);
      }
    })();
  }, [leagueId]);

  if (!overview || !squad) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading franchise headquarters...</div>
      </Layout>
    );
  }

  const f = FRANCHISE_BY_ID[overview.myFranchiseId];
  const nextFx = overview.fixtures.find(
    (fx: any) =>
      String(fx.status).toUpperCase() !== 'COMPLETED' &&
      (fx.homeFranchiseId === f.id || fx.awayFranchiseId === f.id)
  );

  return (
    <Layout leagueId={leagueId} franchiseId={f.id}>
      <div className="space-y-5">
        {(isImportedBanner || overview.auctionIntegration) && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-emerald-400">
                  AUCTION IMPORTED SUCCESSFULLY — YOUR IPL LEAGUE IS READY.
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  All 10 auction squads, retained players, and winning prices are active across this league.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/league/${leagueId}/squads`}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
              >
                View All 10 Squads
              </Link>
              <Link
                to={`/league/${leagueId}/season`}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
              >
                Open Season Schedule
              </Link>
            </div>
          </div>
        )}
        <div className="bg-[#111622] border border-slate-800 rounded-2xl overflow-hidden">
          <img src={f.assets.banner} alt={f.name} className="w-full h-40 object-cover" />
          <div className="p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <TeamLogo franchiseId={f.id} src={f.assets.logo} alt={f.code} className="w-14 h-14 object-contain" />
              <div>
                <h1 className="text-2xl font-extrabold text-white">{f.name}</h1>
                <p className="text-xs text-slate-400">
                  {f.homeStadium} • Mascot: {f.mascotName} • "{f.motto}"
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                to={`/league/${leagueId}/squad`}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700"
              >
                View 25-Man Squad
              </Link>
              <Link
                to={`/league/${leagueId}/xi`}
                className="px-4 py-2 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-xs font-bold text-sky-300 border border-sky-500/30"
              >
                Select Playing XI
              </Link>
              {nextFx && (
                <Link
                  to={`/league/${leagueId}/match/${nextFx.id}/prep`}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
                >
                  Next Match Prep
                </Link>
              )}
            </div>
          </div>
        </div>

        <div className="grid md:grid-cols-3 gap-4">
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 flex items-center gap-4">
            <img src={f.assets.mascot} alt={f.mascotName} className="w-20 h-20 rounded-xl" />
            <div>
              <div className="text-xs text-slate-400">Official Mascot</div>
              <div className="text-base font-bold text-white">{f.mascotName}</div>
              <div className="text-xs text-slate-400 mt-1">Home Pitch: <span className="capitalize text-amber-400">{f.defaultPitch}</span></div>
            </div>
          </div>
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5 flex items-center gap-4">
            <img src={f.assets.jersey} alt="Jersey" className="w-16 h-20" />
            <div>
              <div className="text-xs text-slate-400">Home Kit</div>
              <div className="text-base font-bold text-white">{f.code} Match Jersey</div>
              <div className="text-xs text-slate-400 mt-1">
                Boundaries: {f.boundaryDimensions.straight}m straight / {f.boundaryDimensions.square}m square
              </div>
            </div>
          </div>
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-5">
            <div className="text-xs text-slate-400 mb-2">Squad Composition</div>
            <div className="text-sm text-white font-semibold">{squad.players.length} / 25 Players</div>
            <div className="text-xs text-slate-400 mt-1">
              Overseas: {squad.players.filter((p: any) => p.isOverseas).length} / 8
            </div>
            <div className="text-xs text-slate-400 mt-1">
              Wicketkeepers: {squad.players.filter((p: any) => p.role === 'Wicketkeeper Batter').length}
            </div>
          </div>
        </div>
      </div>
    </Layout>
  );
}
