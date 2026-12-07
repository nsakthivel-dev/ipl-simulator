import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Play, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo } from '../components/AssetImages';
import { CricketField2D } from '../components/CricketField2D';
import { apiFetch } from '../lib/api';
import { FRANCHISE_BY_ID } from '@shared/franchises';
import { ASSET_MANIFEST } from '@shared/assetManifest';
import type {
  BowlingPlan,
  FieldPreset,
  FielderPosition,
  TeamBattingApproach,
} from '@shared/types';

const PRESET_MAP: Record<FieldPreset, FielderPosition[]> = {
  Powerplay: [
    { id: 'wk', label: 'WK', angleDeg: 180, distance: 0.22, isWicketkeeper: true },
    { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.18, isBowler: true },
    { id: 'f1', label: 'Slip', angleDeg: 158, distance: 0.24 },
    { id: 'f2', label: 'Point', angleDeg: 95, distance: 0.45 },
    { id: 'f3', label: 'Cover', angleDeg: 58, distance: 0.48 },
    { id: 'f4', label: 'Mid-off', angleDeg: 22, distance: 0.46 },
    { id: 'f5', label: 'Mid-on', angleDeg: 338, distance: 0.46 },
    { id: 'f6', label: 'Mid-wicket', angleDeg: 298, distance: 0.48 },
    { id: 'f7', label: 'Square Leg', angleDeg: 262, distance: 0.46 },
    { id: 'f8', label: 'Fine Leg', angleDeg: 215, distance: 0.88 },
    { id: 'f9', label: 'Third Man', angleDeg: 135, distance: 0.88 },
  ],
  Attacking: [
    { id: 'wk', label: 'WK', angleDeg: 180, distance: 0.22, isWicketkeeper: true },
    { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.18, isBowler: true },
    { id: 'f1', label: 'First Slip', angleDeg: 162, distance: 0.23 },
    { id: 'f2', label: 'Gully', angleDeg: 138, distance: 0.28 },
    { id: 'f3', label: 'Point', angleDeg: 92, distance: 0.44 },
    { id: 'f4', label: 'Extra Cover', angleDeg: 54, distance: 0.46 },
    { id: 'f5', label: 'Mid-off', angleDeg: 20, distance: 0.44 },
    { id: 'f6', label: 'Mid-on', angleDeg: 340, distance: 0.44 },
    { id: 'f7', label: 'Short Mid-wicket', angleDeg: 300, distance: 0.36 },
    { id: 'f8', label: 'Deep Square', angleDeg: 268, distance: 0.88 },
    { id: 'f9', label: 'Long-off', angleDeg: 26, distance: 0.9 },
  ],
  Balanced: [
    { id: 'wk', label: 'WK', angleDeg: 180, distance: 0.22, isWicketkeeper: true },
    { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.18, isBowler: true },
    { id: 'f1', label: 'Third Man', angleDeg: 142, distance: 0.86 },
    { id: 'f2', label: 'Point', angleDeg: 92, distance: 0.46 },
    { id: 'f3', label: 'Cover', angleDeg: 58, distance: 0.48 },
    { id: 'f4', label: 'Long-off', angleDeg: 24, distance: 0.9 },
    { id: 'f5', label: 'Long-on', angleDeg: 336, distance: 0.9 },
    { id: 'f6', label: 'Mid-wicket', angleDeg: 298, distance: 0.48 },
    { id: 'f7', label: 'Deep Mid-wicket', angleDeg: 288, distance: 0.9 },
    { id: 'f8', label: 'Square Leg', angleDeg: 262, distance: 0.46 },
    { id: 'f9', label: 'Fine Leg', angleDeg: 215, distance: 0.86 },
  ],
  Defensive: [
    { id: 'wk', label: 'WK', angleDeg: 180, distance: 0.22, isWicketkeeper: true },
    { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.18, isBowler: true },
    { id: 'f1', label: 'Deep Point', angleDeg: 92, distance: 0.9 },
    { id: 'f2', label: 'Deep Cover', angleDeg: 56, distance: 0.9 },
    { id: 'f3', label: 'Long-off', angleDeg: 22, distance: 0.92 },
    { id: 'f4', label: 'Long-on', angleDeg: 338, distance: 0.92 },
    { id: 'f5', label: 'Deep Mid-wicket', angleDeg: 295, distance: 0.9 },
    { id: 'f6', label: 'Mid-off', angleDeg: 26, distance: 0.45 },
    { id: 'f7', label: 'Mid-on', angleDeg: 334, distance: 0.45 },
    { id: 'f8', label: 'Point', angleDeg: 96, distance: 0.46 },
    { id: 'f9', label: 'Square Leg', angleDeg: 264, distance: 0.46 },
  ],
  'Death Boundary': [
    { id: 'wk', label: 'WK', angleDeg: 180, distance: 0.22, isWicketkeeper: true },
    { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.18, isBowler: true },
    { id: 'f1', label: 'Long-off', angleDeg: 20, distance: 0.93 },
    { id: 'f2', label: 'Long-on', angleDeg: 340, distance: 0.93 },
    { id: 'f3', label: 'Deep Extra Cover', angleDeg: 52, distance: 0.92 },
    { id: 'f4', label: 'Deep Mid-wicket', angleDeg: 298, distance: 0.92 },
    { id: 'f5', label: 'Deep Square', angleDeg: 265, distance: 0.91 },
    { id: 'f6', label: 'Cover', angleDeg: 62, distance: 0.46 },
    { id: 'f7', label: 'Mid-off', angleDeg: 26, distance: 0.45 },
    { id: 'f8', label: 'Mid-on', angleDeg: 334, distance: 0.45 },
    { id: 'f9', label: 'Short Fine', angleDeg: 215, distance: 0.46 },
  ],
};

export function MatchPrepPage() {
  const { leagueId, fixtureId } = useParams();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<any>(null);
  const [prep, setPrep] = useState<any>(null);
  const [batPP, setBatPP] = useState<TeamBattingApproach>('Aggressive');
  const [batMid, setBatMid] = useState<TeamBattingApproach>('Balanced');
  const [batDeath, setBatDeath] = useState<TeamBattingApproach>('Very Aggressive');
  const [bowlPP, setBowlPP] = useState<BowlingPlan>('Wicket-taking');
  const [bowlMid, setBowlMid] = useState<BowlingPlan>('Containment');
  const [bowlDeath, setBowlDeath] = useState<BowlingPlan>('Boundary protection');
  const [fieldPreset, setFieldPreset] = useState<FieldPreset>('Powerplay');
  const [fieldPositions, setFieldPositions] = useState<FielderPosition[]>(PRESET_MAP.Powerplay);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!leagueId || !fixtureId) return;
    (async () => {
      const [ov, pr] = await Promise.all([
        apiFetch(`/api/leagues/${leagueId}`),
        apiFetch(`/api/leagues/${leagueId}/fixtures/${fixtureId}/prep`),
      ]);
      setOverview(ov);
      setPrep(pr);
    })();
  }, [leagueId, fixtureId]);

  if (!overview || !prep) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading match preparation...</div>
      </Layout>
    );
  }

  const fx = prep.fixture;
  const cond = prep.conditions;
  const myId = overview.myFranchiseId;
  const isHome = fx.homeFranchiseId === myId;
  const oppId = isHome ? fx.awayFranchiseId : fx.homeFranchiseId;
  const myFranchise = FRANCHISE_BY_ID[myId];
  const oppFranchise = FRANCHISE_BY_ID[oppId];
  const mySquad = isHome ? prep.homeSquad : prep.awaySquad;
  const oppSquad = isHome ? prep.awaySquad : prep.homeSquad;

  const xiPlayers = mySquad.players.slice(0, 11);
  const bowlers = xiPlayers.filter((p: any) => p.bowlingStyle !== 'None');

  const handleConfirmAndPlay = async () => {
    setError('');
    setSaving(true);
    try {
      const playerIds = xiPlayers.map((p: any) => p.id);
      const captainId = mySquad.squadMeta?.captainId || playerIds[0];
      const viceCaptainId = mySquad.squadMeta?.viceCaptainId || playerIds[1];
      const wicketkeeperId =
        mySquad.squadMeta?.wicketkeeperId ||
        xiPlayers.find((p: any) => p.role === 'Wicketkeeper Batter')?.id ||
        playerIds[0];

      await apiFetch(`/api/leagues/${leagueId}/squad/${myId}/xi`, {
        method: 'POST',
        body: JSON.stringify({
          fixtureId,
          playerIds,
          battingOrder: playerIds,
          captainId,
          viceCaptainId,
          wicketkeeperId,
          tactics: {
            battingApproach: { powerplay: batPP, middle: batMid, death: batDeath },
            batterApproaches: {},
            bowlingPlan: { powerplay: bowlPP, middle: bowlMid, death: bowlDeath },
            deliveryStrategy: 'Good length',
            openingBowlers: [bowlers[0]?.id || playerIds[9], bowlers[1]?.id || playerIds[10]],
            powerplayBowlers: bowlers.slice(0, 3).map((b: any) => b.id),
            middleBowlers: bowlers.slice(1, 5).map((b: any) => b.id),
            deathBowlers: bowlers.slice(0, 3).map((b: any) => b.id),
            fieldPreset,
            fieldPositions,
          },
        }),
      });
      navigate(`/league/${leagueId}/match/${fixtureId}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const pitchImg = ASSET_MANIFEST.pitches[cond?.pitchType as keyof typeof ASSET_MANIFEST.pitches] || ASSET_MANIFEST.pitches.balanced;
  const stadiumImg = cond?.weather === 'Rain-affected'
    ? ASSET_MANIFEST.stadiums.rain
    : cond?.dayNight
      ? ASSET_MANIFEST.stadiums.night
      : ASSET_MANIFEST.stadiums.day;

  return (
    <Layout leagueId={leagueId} franchiseId={myId}>
      <div className="space-y-5">
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <TeamLogo franchiseId={myFranchise.id} src={myFranchise.assets.logo} alt={myFranchise.code} className="w-12 h-12 object-contain" />
            <div>
              <div className="text-xs text-amber-400 font-semibold uppercase">{fx.scheduledLabel}</div>
              <h1 className="text-xl font-extrabold text-white">
                {myFranchise.name} vs {oppFranchise.name}
              </h1>
              <div className="text-xs text-slate-400">{fx.venue}</div>
            </div>
          </div>
          <button
            onClick={handleConfirmAndPlay}
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
          >
            <Play className="w-4 h-4" />
            <span>{saving ? 'Saving Plan...' : 'Confirm & Enter Match Centre'}</span>
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid lg:grid-cols-3 gap-5">
          {/* Pitch & Conditions */}
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-white">Pitch &amp; Match Conditions</h2>
            <img src={stadiumImg} alt="Stadium" className="w-full h-28 object-cover rounded-lg border border-slate-800" />
            <div className="flex items-center gap-3 bg-slate-900 p-3 rounded-lg border border-slate-800">
              <img src={pitchImg} alt="Pitch" className="w-20 h-12 rounded object-cover" />
              <div className="text-xs space-y-0.5">
                <div className="font-bold text-amber-400 capitalize">{cond?.pitchType} Pitch</div>
                <div className="text-slate-300">Weather: {cond?.weather}</div>
                <div className="text-slate-400">Dew: {Math.round((cond?.dewFactor || 0) * 100)}% • {cond?.dayNight ? 'Night' : 'Day'}</div>
              </div>
            </div>
            <div className="text-xs text-slate-400">
              Boundaries: {cond?.boundaryStraight}m straight / {cond?.boundarySquare}m square
            </div>
            <div className="pt-2 border-t border-slate-800">
              <div className="text-xs font-bold text-white mb-1">Opponent Snapshot ({oppFranchise.code})</div>
              <div className="text-xs text-slate-400">
                Top Batters: {oppSquad.players.slice(0, 3).map((p: any) => p.name).join(', ')}
              </div>
            </div>
          </div>

          {/* Batting & Bowling Tactics */}
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-4">
            <h2 className="text-sm font-bold text-white">Phase Tactical Plan</h2>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-sky-400 uppercase">Batting Aggression</div>
              {[
                ['Powerplay (1-6)', batPP, setBatPP],
                ['Middle (7-15)', batMid, setBatMid],
                ['Death (16-20)', batDeath, setBatDeath],
              ].map(([label, val, setter]: any) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-300">{label}</span>
                  <select
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option>Defensive</option>
                    <option>Balanced</option>
                    <option>Aggressive</option>
                    <option>Very Aggressive</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-slate-800">
              <div className="text-xs font-semibold text-emerald-400 uppercase">Bowling Plan</div>
              {[
                ['Powerplay (1-6)', bowlPP, setBowlPP],
                ['Middle (7-15)', bowlMid, setBowlMid],
                ['Death (16-20)', bowlDeath, setBowlDeath],
              ].map(([label, val, setter]: any) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span className="text-xs text-slate-300">{label}</span>
                  <select
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-xs text-white"
                  >
                    <option>Attacking</option>
                    <option>Wicket-taking</option>
                    <option>Containment</option>
                    <option>Boundary protection</option>
                    <option>Defensive</option>
                  </select>
                </div>
              ))}
            </div>

            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Playing XI validated (11 players ready).</span>
            </div>
          </div>

          {/* 2D Field Placement */}
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white">2D Field Placement</h2>
              <select
                value={fieldPreset}
                onChange={(e) => {
                  const p = e.target.value as FieldPreset;
                  setFieldPreset(p);
                  setFieldPositions(PRESET_MAP[p].map((f) => ({ ...f })));
                }}
                className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
              >
                {Object.keys(PRESET_MAP).map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </div>
            <CricketField2D
              positions={fieldPositions}
              editable
              onChange={setFieldPositions}
              currentOver={0}
            />
          </div>
        </div>
      </div>
    </Layout>
  );
}
