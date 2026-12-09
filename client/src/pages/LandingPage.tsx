import React from 'react';
import { Link } from 'react-router-dom';
import { Shield, Trophy, Users, Zap, ArrowRight, Globe } from 'lucide-react';
import { FRANCHISES } from '@shared/franchises';
import { TeamLogo } from '../components/AssetImages';
import { useAuth } from '../context/AuthContext';

export function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100">
      <header className="border-b border-slate-800/80 bg-[#0B0F17]/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src="/assets/trophies/ipl-trophy.svg" alt="IPL Trophy" className="w-9 h-9" />
            <div>
              <div className="font-extrabold tracking-tight text-white">IPL CAPTAINCY</div>
              <div className="text-[11px] text-amber-400 font-medium">T20 Strategy &amp; Management</div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to="/dashboard"
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
              >
                Open Dashboard
              </Link>
            ) : (
              <>
                <Link to="/auth" className="px-3.5 py-2 text-sm font-medium text-slate-300 hover:text-white">
                  Sign In
                </Link>
                <Link
                  to="/auth?mode=register"
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors"
                >
                  Start Career
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-12 sm:py-20">
        <div className="grid lg:grid-cols-2 gap-10 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold mb-5">
              <span>Server-Authoritative T20 Simulation</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-white leading-tight">
              Outthink the Opposition. <br />
              <span className="text-amber-400">Command Every Over.</span>
            </h1>
            <p className="mt-4 text-slate-300 text-base sm:text-lg max-w-xl leading-relaxed">
              Manage a 25-player franchise, select your Playing XI, set phase-by-phase batting &amp; bowling plans, place fielders on a 2D tactical ground, and compete across a full 70-match IPL season solo or with friends.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to={user ? '/career/new' : '/auth?mode=register'}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition-colors"
              >
                <span>Launch New Season</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/franchise/select"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold text-sm border border-slate-700 transition-colors"
              >
                <span>Explore 10 Franchises</span>
              </Link>
            </div>
          </div>

          <div className="bg-[#111622] border border-slate-800 rounded-2xl p-5">
            <img
              src="/assets/stadiums/nightview.jpg"
              alt="Night Stadium"
              className="w-full h-44 object-cover rounded-xl mb-4 border border-slate-800"
            />
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {FRANCHISES.map((f) => (
                <div
                  key={f.id}
                  className="bg-slate-900/90 border border-slate-800 rounded-xl p-2.5 flex flex-col items-center text-center"
                >
                  <TeamLogo franchiseId={f.id} src={f.assets.logo} alt={f.name} className="w-10 h-10 mb-1.5 object-contain" />
                  <div className="text-xs font-bold text-white">{f.code}</div>
                  <div className="text-[10px] text-slate-400 truncate w-full">{f.city}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-16 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              icon: Zap,
              title: 'Ball-by-Ball Engine',
              desc: 'Seeded, deterministic T20 simulation factoring pitch, dew, matchups, fatigue & field placements.',
            },
            {
              icon: Shield,
              title: 'Deep Squad Strategy',
              desc: '25-man squads, overseas limits, batting orders, bowling rotations, and interactive 2D fielding.',
            },
            {
              icon: Globe,
              title: 'Multiplayer Leagues',
              desc: 'Up to 10 human managers with private invite links, async or live head-to-head play, and AI backfill.',
            },
            {
              icon: Trophy,
              title: 'Full IPL Season',
              desc: '70 league fixtures, accurate NRR points table, Qualifier 1, Eliminator, Qualifier 2, Final & Awards.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div key={feat.title} className="bg-[#111622] border border-slate-800 rounded-xl p-5">
                <Icon className="w-6 h-6 text-amber-400 mb-3" />
                <h3 className="font-bold text-white text-base">{feat.title}</h3>
                <p className="mt-1.5 text-sm text-slate-400 leading-relaxed">{feat.desc}</p>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
