import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LandingPage } from './pages/LandingPage';
import { AuthPage } from './pages/AuthPage';
import { DashboardPage } from './pages/DashboardPage';
import { CreateCareerPage } from './pages/CreateCareerPage';
import { MultiplayerLobbyPage } from './pages/MultiplayerLobbyPage';
import { AuctionJoinPage } from './pages/AuctionJoinPage';
import { AuctionImportPage } from './pages/AuctionImportPage';
import { FranchiseSelectPage, MyFranchisePage } from './pages/FranchisePages';
import { SquadPage, PlayerProfilePage, PlayingXIPage } from './pages/SquadPages';
import { MatchPrepPage } from './pages/MatchPrepPage';
import { TrainingCentrePage } from './pages/TrainingCentrePage';
import { MatchTossPage } from './pages/MatchTossPage';
import { MatchCentrePage, LiveScorecardPage, CommentaryPage } from './pages/MatchCentrePage';
import {
  FixturesPage,
  PointsTablePage,
  TournamentStatsPage,
  PlayerStatsPage,
  TrophyRoomPage,
  SeasonHistoryPage,
} from './pages/SeasonPages';
import { MatchResultPage } from './pages/MatchResultPage';
import { ProfilePage, SettingsPage } from './pages/ProfileAndSettingsPages';

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center text-slate-400 text-sm">
        Loading...
      </div>
    );
  }
  if (!user) {
    return <Navigate to={`/auth?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/franchise/select" element={<FranchiseSelectPage />} />

          <Route path="/dashboard" element={<RequireAuth><DashboardPage /></RequireAuth>} />
          <Route path="/career/new" element={<RequireAuth><CreateCareerPage /></RequireAuth>} />
          <Route path="/multiplayer" element={<RequireAuth><MultiplayerLobbyPage /></RequireAuth>} />
          <Route path="/join/:inviteToken" element={<RequireAuth><MultiplayerLobbyPage /></RequireAuth>} />
          <Route path="/auction-import/:pendingToken" element={<RequireAuth><AuctionImportPage /></RequireAuth>} />
          <Route path="/auction-join/:inviteToken" element={<RequireAuth><AuctionJoinPage /></RequireAuth>} />

          <Route path="/league/:leagueId/franchise" element={<RequireAuth><MyFranchisePage /></RequireAuth>} />
          <Route path="/league/:leagueId/squad" element={<RequireAuth><SquadPage /></RequireAuth>} />
          <Route path="/league/:leagueId/player/:playerId" element={<RequireAuth><PlayerProfilePage /></RequireAuth>} />
          <Route path="/league/:leagueId/xi" element={<RequireAuth><PlayingXIPage /></RequireAuth>} />

          <Route path="/league/:leagueId/match/:fixtureId/prep" element={<RequireAuth><MatchPrepPage /></RequireAuth>} />
          <Route path="/league/:leagueId/match/:fixtureId/toss" element={<RequireAuth><MatchTossPage /></RequireAuth>} />
          <Route path="/league/:leagueId/match/:fixtureId" element={<RequireAuth><MatchCentrePage /></RequireAuth>} />
          <Route path="/league/:leagueId/match/:fixtureId/scorecard" element={<RequireAuth><LiveScorecardPage /></RequireAuth>} />
          <Route path="/league/:leagueId/match/:fixtureId/commentary" element={<RequireAuth><CommentaryPage /></RequireAuth>} />
          <Route path="/league/:leagueId/match/:fixtureId/result" element={<RequireAuth><MatchResultPage /></RequireAuth>} />

          <Route path="/league/:leagueId/fixtures" element={<RequireAuth><FixturesPage /></RequireAuth>} />
          <Route path="/league/:leagueId/training" element={<RequireAuth><TrainingCentrePage /></RequireAuth>} />
          <Route path="/league/:leagueId/points" element={<RequireAuth><PointsTablePage /></RequireAuth>} />
          <Route path="/league/:leagueId/stats" element={<RequireAuth><TournamentStatsPage /></RequireAuth>} />
          <Route path="/league/:leagueId/player-stats" element={<RequireAuth><PlayerStatsPage /></RequireAuth>} />
          <Route path="/league/:leagueId/trophies" element={<RequireAuth><TrophyRoomPage /></RequireAuth>} />

          <Route path="/history" element={<RequireAuth><SeasonHistoryPage /></RequireAuth>} />
          <Route path="/profile" element={<RequireAuth><ProfilePage /></RequireAuth>} />
          <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
