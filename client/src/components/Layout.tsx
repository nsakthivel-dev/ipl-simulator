import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ClipboardList,
  CalendarDays,
  Trophy,
  BarChart3,
  Globe,
  History,
  Settings,
  User,
  LogOut,
  Menu,
  X,
  Shield,
  Award,
  Dumbbell,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import { TeamLogo } from './AssetImages';

interface LayoutProps {
  children: React.ReactNode;
  leagueId?: string;
  franchiseId?: string;
  hideSidebar?: boolean;
}

export function Layout({ children, leagueId, franchiseId, hideSidebar = false }: LayoutProps) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const franchise = franchiseId ? FRANCHISE_BY_ID[franchiseId] : undefined;

  const globalLinks = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/career/new', label: 'New Career', icon: Shield },
    { to: '/multiplayer', label: 'Multiplayer', icon: Globe },
    { to: '/franchise/select', label: 'Franchises', icon: Award },
    { to: '/history', label: 'Season History', icon: History },
  ];

  const leagueLinks = leagueId
    ? [
        { to: `/league/${leagueId}/franchise`, label: 'My Franchise', icon: Shield },
        { to: `/league/${leagueId}/squad`, label: 'Squad', icon: Users },
        { to: `/league/${leagueId}/xi`, label: 'Playing XI', icon: ClipboardList },
        { to: `/league/${leagueId}/fixtures`, label: 'Fixtures', icon: CalendarDays },
        { to: `/league/${leagueId}/training`, label: 'Training Centre', icon: Dumbbell },
        { to: `/league/${leagueId}/points`, label: 'Points Table', icon: Trophy },
        { to: `/league/${leagueId}/stats`, label: 'Tournament Stats', icon: BarChart3 },
        { to: `/league/${leagueId}/player-stats`, label: 'Player Stats', icon: Users },
        { to: `/league/${leagueId}/trophies`, label: 'Trophy Room', icon: Award },
      ]
    : [];

  const handleLogout = async () => {
    await logout();
    navigate('/auth');
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#111622] border-r border-slate-800/80">
      <div className="p-4 border-b border-slate-800/80 flex items-center justify-between">
        <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0">
          <img src="/assets/trophies/ipl-trophy.svg" alt="IPL Trophy" className="w-8 h-8 shrink-0" />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">IPL CAPTAINCY</div>
            <div className="text-[11px] text-amber-400 font-medium truncate">T20 Strategy Engine</div>
          </div>
        </Link>
        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {franchise && (
        <div className="mx-3 mt-3 p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center gap-2.5">
          <TeamLogo franchiseId={franchise.id} src={franchise.assets.logo} alt={franchise.name} className="w-9 h-9 shrink-0 object-contain" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">{franchise.name}</div>
            <div className="text-[11px] text-slate-400 truncate">{franchise.code} • Active</div>
          </div>
        </div>
      )}

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        <div>
          <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Command
          </div>
          <div className="space-y-0.5">
            {globalLinks.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.to;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                    active
                      ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </div>
        </div>

        {leagueLinks.length > 0 && (
          <div>
            <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Active Season
            </div>
            <div className="space-y-0.5">
              {leagueLinks.map((item) => {
                const Icon = item.icon;
                const active = location.pathname === item.to;
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors ${
                      active
                        ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                        : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-slate-800/80 space-y-1">
        <Link
          to="/profile"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800/70 hover:text-white"
        >
          <User className="w-4 h-4 shrink-0" />
          <span className="truncate">{user?.displayName || 'Profile'}</span>
        </Link>
        <Link
          to="/settings"
          onClick={() => setMobileOpen(false)}
          className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-slate-300 hover:bg-slate-800/70 hover:text-white"
        >
          <Settings className="w-4 h-4 shrink-0" />
          <span>Settings</span>
        </Link>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm text-rose-400 hover:bg-rose-500/10"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  if (hideSidebar) {
    return (
      <div className="min-h-[100dvh] lg:h-[100dvh] w-full lg:overflow-hidden flex flex-col bg-[#0B0F17] text-slate-100 box-border">
        <main className="flex-1 min-h-0 w-full flex flex-col">{children}</main>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[#0B0F17] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">{navContent}</aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{navContent}</div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 bg-[#111622]/95 backdrop-blur border-b border-slate-800 px-3 py-2.5 flex items-center justify-between">
          <button
            onClick={() => setMobileOpen(true)}
            className="p-1.5 rounded-lg text-slate-300 hover:bg-slate-800"
            aria-label="Open navigation"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <img src="/assets/trophies/ipl-trophy.svg" alt="" className="w-6 h-6" />
            <span className="text-sm font-bold tracking-tight truncate">IPL CAPTAINCY</span>
          </div>
          <Link to="/profile" className="p-1.5 text-slate-300 hover:text-white">
            <User className="w-5 h-5" />
          </Link>
        </header>

        <main className="flex-1 p-3 sm:p-5 lg:p-6 max-w-[1600px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
