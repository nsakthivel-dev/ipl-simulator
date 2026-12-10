import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Play,
  ShieldCheck,
  AlertTriangle,
  ArrowUp,
  ArrowDown,
  Plus,
  Minus,
  ChevronDown,
  ChevronUp,
  Copy,
  Sparkles,
  RotateCcw,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { TeamLogo, PlayerAvatar } from '../components/AssetImages';
import { CricketField2D } from '../components/CricketField2D';
import { apiFetch } from '../lib/api';
import { FRANCHISE_BY_ID, type PitchType } from '@shared/franchises';
import { ASSET_MANIFEST } from '@shared/assetManifest';
import { getPlayerIntelligence } from '@shared/playerIntelligence';
import type {
  BowlingPlan,
  FieldPreset,
  FielderPosition,
  PreMatchBowlingPlan,
  TeamBattingApproach,
} from '@shared/types';
import { getEligiblePlanBowlers, validatePreMatchBowlingPlan } from '@shared/bowlingPlan';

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

const PITCH_OPTIONS: Array<{ value: PitchType; label: string; desc: string }> = [
  { value: 'batting-friendly', label: 'Batting-Friendly', desc: 'True bounce and clean strokeplay; rewards timing without guaranteeing boundaries.' },
  { value: 'balanced', label: 'Balanced', desc: 'Even contest between bat and ball across Powerplay, Middle, and Death overs.' },
  { value: 'spin-friendly', label: 'Spin-Friendly', desc: 'Extra grip and turn for wrist and finger spinners; rewards spin-dominant batters.' },
  { value: 'pace-friendly', label: 'Pace-Friendly', desc: 'Seam movement, carry, and bounce assist quicks; challenges top-order technique.' },
];

const BATTING_DESC: Record<TeamBattingApproach, string> = {
  Defensive: 'Prioritise wicket preservation, rotate strike, and avoid high-risk shots.',
  Balanced: 'Balance wicket preservation with calculated scoring on favourable deliveries.',
  Aggressive: 'Seek boundary opportunities proactively and raise scoring tempo.',
  'Very Aggressive': 'Maximise scoring rate with high-intent boundary strokes.',
};

const BOWLING_DESC: Record<BowlingPlan, string> = {
  Defensive: 'Protect boundaries and minimise scoring risk.',
  Containment: 'Bowl tight stump-to-stump lines and dry up singles.',
  'Boundary protection': 'Set deeper boundary riders and target wide yorkers/slower balls.',
  'Wicket-taking': 'Attack stumps and edges with breakthroughs as primary goal.',
  Attacking: 'Aggressive fields and high-reward variations to force dismissals.',
};

export function MatchPrepPage() {
  const { leagueId, fixtureId } = useParams();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<any>(null);
  const [prep, setPrep] = useState<any>(null);

  // Playing XI state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [captainId, setCaptainId] = useState<string>('');
  const [wicketkeeperId, setWicketkeeperId] = useState<string>('');

  // Pitch state
  const [pitchType, setPitchType] = useState<PitchType>('balanced');

  // Phase-wise Batting & Bowling strategy
  const [batPP, setBatPP] = useState<TeamBattingApproach>('Balanced');
  const [batMid, setBatMid] = useState<TeamBattingApproach>('Balanced');
  const [batDeath, setBatDeath] = useState<TeamBattingApproach>('Aggressive');

  const [bowlPP, setBowlPP] = useState<BowlingPlan>('Wicket-taking');
  const [bowlMid, setBowlMid] = useState<BowlingPlan>('Containment');
  const [bowlDeath, setBowlDeath] = useState<BowlingPlan>('Boundary protection');

  const [showAdvBowl, setShowAdvBowl] = useState(false);
  const [paceOrSpinBias, setPaceOrSpinBias] = useState<'balanced' | 'pace' | 'spin'>('balanced');
  const [yorkerUsage, setYorkerUsage] = useState<'low' | 'balanced' | 'high'>('balanced');
  const [slowerBallUsage, setSlowerBallUsage] = useState<'low' | 'balanced' | 'high'>('balanced');
  const [bouncerUsage, setBouncerUsage] = useState<'low' | 'balanced' | 'high'>('balanced');

  // Phase-wise Field Configuration
  const [activeFieldPhase, setActiveFieldPhase] = useState<'powerplay' | 'middle' | 'death'>('powerplay');
  const [fieldPresetsByPhase, setFieldPresetsByPhase] = useState<{
    powerplay: FieldPreset;
    middle: FieldPreset;
    death: FieldPreset;
  }>({ powerplay: 'Powerplay', middle: 'Balanced', death: 'Death Boundary' });
  const [powerplayField, setPowerplayField] = useState<FielderPosition[]>(() =>
    PRESET_MAP.Powerplay.map((f) => ({ ...f }))
  );
  const [middleOversField, setMiddleOversField] = useState<FielderPosition[]>(() =>
    PRESET_MAP.Balanced.map((f) => ({ ...f }))
  );
  const [deathOversField, setDeathOversField] = useState<FielderPosition[]>(() =>
    PRESET_MAP['Death Boundary'].map((f) => ({ ...f }))
  );
  const [bowlingPlan20, setBowlingPlan20] = useState<PreMatchBowlingPlan>(() => ({
    assignments: Array.from({ length: 20 }, (_, i) => ({
      overNumber: i + 1,
      bowlerId: '',
      source: 'manual' as const,
    })),
    isAutoGenerated: false,
  }));
  const [autoGeneratingPlan, setAutoGeneratingPlan] = useState(false);

  const [error, setError] = useState('');
  const [accessDenied, setAccessDenied] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!leagueId || !fixtureId) return;
    (async () => {
      try {
        const [ov, pr] = await Promise.all([
          apiFetch(`/api/leagues/${leagueId}`),
          apiFetch(`/api/leagues/${leagueId}/fixtures/${fixtureId}/prep`),
        ]);

        const authFranchiseId = ov.myFranchiseId;
        if (
          !authFranchiseId ||
          (pr.fixture?.homeFranchiseId !== authFranchiseId && pr.fixture?.awayFranchiseId !== authFranchiseId)
        ) {
          setOverview(ov);
          setAccessDenied(
            'This fixture does not belong to your franchise. You can access matches involving your own team.'
          );
          return;
        }

        // Redirect already-started matches directly to Live Match
        if (pr.matchStatus === 'in_progress' || pr.matchStatus === 'paused' || pr.fixture?.status === 'IN_PROGRESS' || pr.fixture?.status === 'PAUSED') {
          navigate(`/league/${leagueId}/match/${fixtureId}`, { replace: true });
          return;
        }
        if (pr.fixture?.status === 'COMPLETED' || pr.matchStatus === 'completed') {
          navigate(`/league/${leagueId}/match/${fixtureId}/result`, { replace: true });
          return;
        }

        setOverview(ov);
        setPrep(pr);

      const myId = ov.myFranchiseId;
      const isHome = pr.fixture.homeFranchiseId === myId;
      const mySquad = isHome ? pr.homeSquad : pr.awaySquad;
      const savedXi = (pr.playingXis || []).find((x: any) => x.franchiseId === myId);
      const savedTacRow = (pr.tactics || []).find((t: any) => t.franchiseId === myId);
      const savedTac = savedTacRow?.tactics || mySquad?.squadMeta?.defaultTactics;

      if (pr.conditions?.pitchType) {
        setPitchType(pr.conditions.pitchType);
      } else {
        setPitchType(FRANCHISE_BY_ID[pr.fixture.homeFranchiseId]?.defaultPitch || 'balanced');
      }

      if (savedXi?.playerIds?.length === 11) {
        setSelectedIds(savedXi.battingOrder?.length === 11 ? savedXi.battingOrder : savedXi.playerIds);
        setCaptainId(savedXi.captainId);
        setWicketkeeperId(savedXi.wicketkeeperId);
      } else if (mySquad?.players) {
        const defaultXi = mySquad.players.filter((p: any) => p.inPlayingXI).slice(0, 11);
        const initial = defaultXi.length === 11 ? defaultXi : mySquad.players.slice(0, 11);
        setSelectedIds(initial.map((p: any) => p.id));
        setCaptainId(mySquad.squadMeta?.captainId || initial[0]?.id || '');
        setWicketkeeperId(
          mySquad.squadMeta?.wicketkeeperId ||
            initial.find((p: any) => p.role === 'Wicketkeeper Batter')?.id ||
            initial[0]?.id ||
            ''
        );
      }

      if (savedTac) {
        if (savedTac.battingApproach) {
          setBatPP(savedTac.battingApproach.powerplay || 'Balanced');
          setBatMid(savedTac.battingApproach.middle || 'Balanced');
          setBatDeath(savedTac.battingApproach.death || 'Aggressive');
        }
        if (savedTac.bowlingPlan) {
          setBowlPP(savedTac.bowlingPlan.powerplay || 'Wicket-taking');
          setBowlMid(savedTac.bowlingPlan.middle || 'Containment');
          setBowlDeath(savedTac.bowlingPlan.death || 'Boundary protection');
        }
        if (savedTac.powerplayField?.length) setPowerplayField(savedTac.powerplayField);
        if (savedTac.middleOversField?.length) setMiddleOversField(savedTac.middleOversField);
        if (savedTac.deathOversField?.length) setDeathOversField(savedTac.deathOversField);
        if (savedTac.fieldPresetsByPhase) setFieldPresetsByPhase(savedTac.fieldPresetsByPhase);
        if (savedTac.bowlingPreferences) {
          setPaceOrSpinBias(savedTac.bowlingPreferences.paceOrSpinBias || 'balanced');
          setYorkerUsage(savedTac.bowlingPreferences.yorkerUsage || 'balanced');
          setSlowerBallUsage(savedTac.bowlingPreferences.slowerBallUsage || 'balanced');
          setBouncerUsage(savedTac.bowlingPreferences.bouncerUsage || 'balanced');
        }
        if (savedTac.preMatchBowlingPlan?.assignments?.length) {
          const byOver = new Map<number, any>(
            savedTac.preMatchBowlingPlan.assignments.map((a: any) => [a.overNumber, a])
          );
          setBowlingPlan20({
            assignments: Array.from({ length: 20 }, (_, i) => {
              const existing = byOver.get(i + 1);
              return existing
                ? {
                    overNumber: i + 1,
                    bowlerId: existing.bowlerId || '',
                    source: existing.source === 'auto' ? 'auto' : 'manual',
                  }
                : { overNumber: i + 1, bowlerId: '', source: 'manual' as const };
            }),
            isAutoGenerated: Boolean(savedTac.preMatchBowlingPlan.isAutoGenerated),
          });
        }
      }
      } catch (err: any) {
        setAccessDenied(
          err?.message ||
            'This fixture does not belong to your franchise. You can access matches involving your own team.'
        );
      }
    })();
  }, [leagueId, fixtureId, navigate]);

  if (accessDenied) {
    return (
      <Layout leagueId={leagueId} franchiseId={overview?.myFranchiseId}>
        <div className="max-w-xl mx-auto mt-10 p-6 rounded-2xl bg-rose-500/10 border border-rose-500/30 space-y-4">
          <h2 className="text-lg font-extrabold text-white">Fixture Access Denied</h2>
          <p className="text-sm text-rose-200">{accessDenied}</p>
          <button
            type="button"
            onClick={() => navigate(`/league/${leagueId}/fixtures`)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-xs font-bold text-slate-950"
          >
            Back to Fixtures
          </button>
        </div>
      </Layout>
    );
  }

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
  const allPlayers: any[] = mySquad?.players || [];
  const playerMap = new Map(allPlayers.map((p) => [p.id, p]));

  const xiPlayers = selectedIds.map((id) => playerMap.get(id)).filter(Boolean);
  const benchPlayers = allPlayers.filter((p) => !selectedIds.includes(p.id));
  const overseasCount = xiPlayers.filter((p) => p.isOverseas).length;
  const wkCount = xiPlayers.filter((p) => p.role === 'Wicketkeeper Batter').length;
  const bowlers = xiPlayers.filter((p) => p.bowlingStyle !== 'None');

  const countOut = (pos: FielderPosition[]) =>
    pos.filter((p) => !p.isWicketkeeper && !p.isBowler && p.distance > 0.56).length;

  const eligiblePlanBowlers = getEligiblePlanBowlers(xiPlayers);
  const planValidation = validatePreMatchBowlingPlan(bowlingPlan20, xiPlayers);

  const xiErrors: string[] = [];
  if (xiPlayers.length !== 11) xiErrors.push(`Select exactly 11 players (${xiPlayers.length}/11).`);
  if (overseasCount > 4) xiErrors.push(`Max 4 overseas players allowed (${overseasCount} selected).`);
  if (wkCount < 1) xiErrors.push('Select at least 1 Wicketkeeper Batter.');
  if (bowlers.length < 5) xiErrors.push(`Select at least 5 bowling options (${bowlers.length}/5).`);
  if (!captainId || !selectedIds.includes(captainId)) xiErrors.push('Select a Captain from the Playing XI.');
  if (!wicketkeeperId || !selectedIds.includes(wicketkeeperId)) xiErrors.push('Select a Wicketkeeper from the Playing XI.');
  if (countOut(powerplayField) > 2) xiErrors.push(`Powerplay field max 2 outside (${countOut(powerplayField)} placed).`);
  if (countOut(middleOversField) > 5) xiErrors.push(`Middle Overs field max 5 outside (${countOut(middleOversField)} placed).`);
  if (countOut(deathOversField) > 5) xiErrors.push(`Death Overs field max 5 outside (${countOut(deathOversField)} placed).`);
  if (!planValidation.valid && planValidation.errors.length > 0) {
    xiErrors.push(...planValidation.errors);
  }

  const togglePlayer = (pid: string) => {
    if (selectedIds.includes(pid)) {
      const next = selectedIds.filter((id) => id !== pid);
      setSelectedIds(next);
      if (captainId === pid) setCaptainId(next[0] || '');
      if (wicketkeeperId === pid) setWicketkeeperId(next[0] || '');
      // Clear removed player from 20-over bowling plan
      setBowlingPlan20((prev) => ({
        ...prev,
        assignments: prev.assignments.map((a) =>
          a.bowlerId === pid ? { ...a, bowlerId: '', source: 'manual' } : a
        ),
      }));
    } else if (selectedIds.length < 11) {
      setSelectedIds([...selectedIds, pid]);
    }
  };

  const handleAutoGeneratePlan = async () => {
    if (selectedIds.length !== 11) {
      setError('Select all 11 Playing XI players before auto-generating the 20-over bowling plan.');
      return;
    }
    setAutoGeneratingPlan(true);
    setError('');
    try {
      const res = await apiFetch<{ plan: PreMatchBowlingPlan }>(
        `/api/leagues/${leagueId}/fixtures/${fixtureId}/prep/auto-bowling-plan`,
        {
          method: 'POST',
          body: JSON.stringify({ franchiseId: myId, playerIds: selectedIds }),
        }
      );
      if (res.plan?.assignments?.length) {
        setBowlingPlan20(res.plan);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to auto-generate 20-over bowling plan.');
    } finally {
      setAutoGeneratingPlan(false);
    }
  };

  const handleResetPlan = () => {
    setBowlingPlan20({
      assignments: Array.from({ length: 20 }, (_, i) => ({
        overNumber: i + 1,
        bowlerId: '',
        source: 'manual',
      })),
      isAutoGenerated: false,
    });
  };

  const handleAssignOverBowler = (overNumber: number, bowlerId: string) => {
    setBowlingPlan20((prev) => ({
      isAutoGenerated: false,
      assignments: prev.assignments.map((a) =>
        a.overNumber === overNumber ? { ...a, bowlerId, source: 'manual' } : a
      ),
    }));
  };

  const moveOrder = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedIds.length) return;
    const copy = [...selectedIds];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setSelectedIds(copy);
  };

  const handleResetDefaults = () => {
    const fxHomeId = prep?.fixture?.homeFranchiseId;
    const canEdit = prep?.pitchPermission?.canEditPitch ?? (fxHomeId === myId);
    if (canEdit) {
      setPitchType(FRANCHISE_BY_ID[fxHomeId]?.defaultPitch || myFranchise?.defaultPitch || 'balanced');
    }
    setBatPP('Balanced');
    setBatMid('Balanced');
    setBatDeath('Aggressive');
    setBowlPP('Wicket-taking');
    setBowlMid('Containment');
    setBowlDeath('Boundary protection');
    setFieldPresetsByPhase({ powerplay: 'Powerplay', middle: 'Balanced', death: 'Death Boundary' });
    setPowerplayField(PRESET_MAP.Powerplay.map((f) => ({ ...f })));
    setMiddleOversField(PRESET_MAP.Balanced.map((f) => ({ ...f })));
    setDeathOversField(PRESET_MAP['Death Boundary'].map((f) => ({ ...f })));
    setPaceOrSpinBias('balanced');
    setYorkerUsage('balanced');
    setSlowerBallUsage('balanced');
    setBouncerUsage('balanced');
  };

  const handleConfirmAndProceedToToss = async () => {
    setError('');
    if (xiErrors.length > 0) {
      setError(xiErrors.join(' '));
      return;
    }
    setSaving(true);
    try {
      const canEditPitch = prep?.pitchPermission?.canEditPitch ?? (prep?.fixture?.homeFranchiseId === myId);
      if (canEditPitch) {
        await apiFetch(`/api/leagues/${leagueId}/fixtures/${fixtureId}/prep/pitch`, {
          method: 'POST',
          body: JSON.stringify({ pitchType }),
        });
      }

      const viceCaptainId = selectedIds.find((id) => id !== captainId) || captainId;
      await apiFetch(`/api/leagues/${leagueId}/squad/${myId}/xi`, {
        method: 'POST',
        body: JSON.stringify({
          fixtureId,
          playerIds: selectedIds,
          battingOrder: selectedIds,
          captainId,
          viceCaptainId,
          wicketkeeperId,
          tactics: {
            battingApproach: { powerplay: batPP, middle: batMid, death: batDeath },
            batterApproaches: {},
            bowlingPlan: { powerplay: bowlPP, middle: bowlMid, death: bowlDeath },
            deliveryStrategy: 'Good length',
            openingBowlers: [
              bowlingPlan20.assignments[0]?.bowlerId || bowlers[0]?.id || selectedIds[9],
              bowlingPlan20.assignments[1]?.bowlerId || bowlers[1]?.id || selectedIds[10],
            ],
            powerplayBowlers: Array.from(
              new Set(bowlingPlan20.assignments.slice(0, 6).map((a) => a.bowlerId).filter(Boolean))
            ),
            middleBowlers: Array.from(
              new Set(bowlingPlan20.assignments.slice(6, 15).map((a) => a.bowlerId).filter(Boolean))
            ),
            deathBowlers: Array.from(
              new Set(bowlingPlan20.assignments.slice(15, 20).map((a) => a.bowlerId).filter(Boolean))
            ),
            preMatchBowlingPlan: bowlingPlan20,
            fieldPreset: fieldPresetsByPhase.powerplay,
            fieldPositions: powerplayField,
            powerplayField,
            middleOversField,
            deathOversField,
            fieldPresetsByPhase,
            bowlingPreferences: {
              paceOrSpinBias,
              yorkerUsage,
              slowerBallUsage,
              bouncerUsage,
            },
            preparationCompleted: true,
          },
        }),
      });
      navigate(`/league/${leagueId}/match/${fixtureId}/toss`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const pitchImg = ASSET_MANIFEST.pitches[pitchType as keyof typeof ASSET_MANIFEST.pitches] || ASSET_MANIFEST.pitches.balanced;
  const stadiumImg = cond?.weather === 'Rain-affected' ? ASSET_MANIFEST.stadiums.rain : ASSET_MANIFEST.stadiums.night;

  return (
    <Layout leagueId={leagueId} franchiseId={myId}>
      <div className="space-y-5">
        {/* Step Progress Indicator */}
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider">
          <span className="px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950">01 Preparation</span>
          <span className="text-slate-600">→</span>
          <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400">02 Toss</span>
          <span className="text-slate-600">→</span>
          <span className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 text-slate-400">03 Live Match</span>
        </div>

        {/* 1. Match Overview Banner */}
        <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-[#111622] p-5">
          <img src={stadiumImg} alt="Stadium" className="absolute inset-0 w-full h-full object-cover opacity-20" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <TeamLogo franchiseId={myFranchise?.id} src={myFranchise?.assets.logo} alt={myFranchise?.code || ''} className="w-12 h-12 object-contain" />
              <div>
                <div className="text-xs uppercase tracking-wider text-amber-400 font-bold">
                  {fx.scheduledLabel} • {fx.stage} • {fx.venue}
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-white">
                  {myFranchise?.name} vs {oppFranchise?.name}
                </h1>
                <div className="text-xs text-slate-300 mt-1">
                  Weather: {cond?.weather || 'Clear'} • Boundaries: {cond?.boundaryStraight || 72}m / {cond?.boundarySquare || 68}m
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetDefaults}
                className="px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
              </button>
              <button
                onClick={handleConfirmAndProceedToToss}
                disabled={saving || xiErrors.length > 0}
                className="px-5 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm flex items-center gap-2"
              >
                <Play className="w-4 h-4" />
                {saving ? 'Saving...' : 'Confirm & Proceed to Toss'}
              </button>
            </div>
          </div>
        </div>

        {(error || xiErrors.length > 0) && (
          <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{error || xiErrors[0]}</span>
          </div>
        )}

        {/* 2. Playing XI Management */}
        <div className="grid lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">
                Playing XI ({xiPlayers.length}/11) • OS: {overseasCount}/4 • WK: {wkCount} • Bowl: {bowlers.length}/5
              </h2>
              <div className="flex items-center gap-2 text-xs">
                <label className="text-slate-400">
                  C:
                  <select
                    value={captainId}
                    onChange={(e) => setCaptainId(e.target.value)}
                    className="ml-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                  >
                    {xiPlayers.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-slate-400">
                  WK:
                  <select
                    value={wicketkeeperId}
                    onChange={(e) => setWicketkeeperId(e.target.value)}
                    className="ml-1 px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white"
                  >
                    {xiPlayers.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
              {xiPlayers.map((p, idx) => {
                const intel = getPlayerIntelligence(p.id);
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/90 border border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 text-center font-mono font-bold text-amber-400">{idx + 1}</span>
                      <PlayerAvatar src={p.portraitUrl} playerId={p.id} alt={p.name} className="w-7 h-7 rounded-full object-cover" />
                      <div className="min-w-0">
                        <div className="font-bold text-white truncate">
                          {p.name} {p.id === captainId ? '(C)' : ''} {p.id === wicketkeeperId ? '(WK)' : ''}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {p.role} • {p.nationality} • OVR {intel?.ovr ?? p.overallRating}
                          {intel ? ` • ${intel.primaryTrait}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => moveOrder(idx, -1)} className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => moveOrder(idx, 1)} className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => togglePlayer(p.id)} className="p-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-300">
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
            <h2 className="text-sm font-bold text-white">Available Bench ({benchPlayers.length})</h2>
            <div className="space-y-1.5 max-h-[360px] overflow-y-auto pr-1">
              {benchPlayers.map((p) => {
                const intel = getPlayerIntelligence(p.id);
                const unavailable = (p.injuredUntilMatch ?? 0) >= fx.matchNumber;
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/60 border border-slate-800/80 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <PlayerAvatar src={p.portraitUrl} playerId={p.id} alt={p.name} className="w-7 h-7 rounded-full object-cover" />
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-200 truncate">{p.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {p.role} • OVR {intel?.ovr ?? p.overallRating} {p.isOverseas ? '• OS' : ''}
                          {unavailable ? ' • Injured' : ''}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={unavailable || selectedIds.length >= 11}
                      onClick={() => togglePlayer(p.id)}
                      className="p-1.5 rounded bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-30 text-emerald-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* 3. Home Ground & Pitch Selection */}
        {(() => {
          const isHomeMatch = fx.homeFranchiseId === myId;
          const canEditPitch = prep?.pitchPermission?.canEditPitch ?? isHomeMatch;
          const hostFranchise = FRANCHISE_BY_ID[fx.homeFranchiseId];
          const hostStadiumName = prep?.pitchPermission?.hostStadium || hostFranchise?.homeStadium || fx.venue;
          return (
            <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold text-white">
                      {isHomeMatch ? 'Home Ground & Pitch Profile' : 'Away Match — Host Stadium & Pitch Profile'}
                    </h2>
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${
                        canEditPitch
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}
                    >
                      {canEditPitch ? 'Home Control' : 'Read-Only'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Venue: <span className="text-slate-200 font-medium">{hostStadiumName}</span> • Host:{' '}
                    <span className="text-slate-200 font-medium">{hostFranchise?.name || fx.homeFranchiseId}</span>
                  </p>
                </div>
                <img src={pitchImg} alt={pitchType} className="h-10 w-24 rounded object-cover border border-slate-700" />
              </div>

              {!canEditPitch && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  {prep?.pitchPermission?.reason || 'Away venue. Pitch selection is controlled by the home franchise.'}
                </div>
              )}

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {PITCH_OPTIONS.map((opt) => {
                  const active = pitchType === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={!canEditPitch}
                      onClick={() => {
                        if (canEditPitch) setPitchType(opt.value);
                      }}
                      className={`text-left p-3 rounded-xl border transition ${
                        active
                          ? 'bg-amber-500/15 border-amber-500 text-white'
                          : 'bg-slate-900/70 border-slate-800 text-slate-300'
                      } ${!canEditPitch ? 'opacity-65 cursor-not-allowed' : 'hover:border-slate-700'}`}
                    >
                      <div className="text-xs font-bold uppercase tracking-wider text-amber-300">{opt.label}</div>
                      <div className="text-[11px] text-slate-400 mt-1">{opt.desc}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* 4 & 5. Phase-Wise Batting, Bowling & 3-Phase Field Placement */}
        <div className="grid lg:grid-cols-12 gap-5">
          {/* Phase-Wise Strategies */}
          <div className="lg:col-span-6 bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-4">
            <h2 className="text-sm font-bold text-white">Phase-Wise Batting &amp; Bowling Strategy</h2>

            <div className="space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-sky-400">Batting Aggression</div>
              {[
                { label: 'Powerplay (1-6)', val: batPP, set: setBatPP },
                { label: 'Middle Overs (7-15)', val: batMid, set: setBatMid },
                { label: 'Death Overs (16-20)', val: batDeath, set: setBatDeath },
              ].map((row) => (
                <div key={row.label} className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-200">{row.label}</span>
                    <select
                      value={row.val}
                      onChange={(e) => row.set(e.target.value as TeamBattingApproach)}
                      className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option>Defensive</option>
                      <option>Balanced</option>
                      <option>Aggressive</option>
                      <option>Very Aggressive</option>
                    </select>
                  </div>
                  <div className="text-[11px] text-slate-400">{BATTING_DESC[row.val]}</div>
                </div>
              ))}
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">Bowling Strategy</div>
              {[
                { label: 'Powerplay (1-6)', val: bowlPP, set: setBowlPP },
                { label: 'Middle Overs (7-15)', val: bowlMid, set: setBowlMid },
                { label: 'Death Overs (16-20)', val: bowlDeath, set: setBowlDeath },
              ].map((row) => (
                <div key={row.label} className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-200">{row.label}</span>
                    <select
                      value={row.val}
                      onChange={(e) => row.set(e.target.value as BowlingPlan)}
                      className="px-2.5 py-1 rounded bg-slate-950 border border-slate-700 text-white"
                    >
                      <option>Defensive</option>
                      <option>Containment</option>
                      <option>Boundary protection</option>
                      <option>Wicket-taking</option>
                      <option>Attacking</option>
                    </select>
                  </div>
                  <div className="text-[11px] text-slate-400">{BOWLING_DESC[row.val]}</div>
                </div>
              ))}
            </div>

            {/* Collapsible Advanced Bowling Preferences */}
            <div className="pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowAdvBowl(!showAdvBowl)}
                className="w-full flex items-center justify-between text-xs font-semibold text-slate-300 hover:text-white"
              >
                <span>Advanced Bowling Preferences</span>
                {showAdvBowl ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {showAdvBowl && (
                <div className="grid grid-cols-2 gap-2.5 mt-3 text-xs">
                  <label className="text-slate-400">
                    Pace / Spin Bias
                    <select value={paceOrSpinBias} onChange={(e) => setPaceOrSpinBias(e.target.value as any)} className="mt-1 w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white">
                      <option value="balanced">Balanced</option>
                      <option value="pace">Pace Focus</option>
                      <option value="spin">Spin Focus</option>
                    </select>
                  </label>
                  <label className="text-slate-400">
                    Yorker Usage
                    <select value={yorkerUsage} onChange={(e) => setYorkerUsage(e.target.value as any)} className="mt-1 w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white">
                      <option value="low">Low</option>
                      <option value="balanced">Balanced</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <label className="text-slate-400">
                    Slower-Ball Usage
                    <select value={slowerBallUsage} onChange={(e) => setSlowerBallUsage(e.target.value as any)} className="mt-1 w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white">
                      <option value="low">Low</option>
                      <option value="balanced">Balanced</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <label className="text-slate-400">
                    Bouncer Usage
                    <select value={bouncerUsage} onChange={(e) => setBouncerUsage(e.target.value as any)} className="mt-1 w-full px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white">
                      <option value="low">Low</option>
                      <option value="balanced">Balanced</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* 3 Independent Phase-Wise Field Configurations */}
          <div className="lg:col-span-6 bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">3-Phase Field Placement</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const aiPreset: FieldPreset =
                      activeFieldPhase === 'powerplay'
                        ? 'Powerplay'
                        : activeFieldPhase === 'middle'
                          ? pitchType === 'spin-friendly' ? 'Attacking' : 'Balanced'
                          : 'Death Boundary';
                    setFieldPresetsByPhase((prev) => ({ ...prev, [activeFieldPhase]: aiPreset }));
                    const cloned = PRESET_MAP[aiPreset].map((f) => ({ ...f }));
                    if (activeFieldPhase === 'powerplay') setPowerplayField(cloned);
                    else if (activeFieldPhase === 'middle') setMiddleOversField(cloned);
                    else setDeathOversField(cloned);
                  }}
                  className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-[11px] font-semibold text-amber-300 flex items-center gap-1"
                >
                  <Sparkles className="w-3 h-3" /> AI Recommended
                </button>
                {activeFieldPhase !== 'powerplay' && (
                  <button
                    type="button"
                    onClick={() => {
                      const src = activeFieldPhase === 'death' ? middleOversField : powerplayField;
                      const cloned = src.map((f) => ({ ...f }));
                      if (activeFieldPhase === 'middle') setMiddleOversField(cloned);
                      else setDeathOversField(cloned);
                    }}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" /> Copy Prev
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const defPreset: FieldPreset =
                      activeFieldPhase === 'powerplay'
                        ? 'Powerplay'
                        : activeFieldPhase === 'middle'
                          ? 'Balanced'
                          : 'Death Boundary';
                    setFieldPresetsByPhase((prev) => ({ ...prev, [activeFieldPhase]: defPreset }));
                    const cloned = PRESET_MAP[defPreset].map((f) => ({ ...f }));
                    if (activeFieldPhase === 'powerplay') setPowerplayField(cloned);
                    else if (activeFieldPhase === 'middle') setMiddleOversField(cloned);
                    else setDeathOversField(cloned);
                  }}
                  className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200"
                >
                  Reset Phase
                </button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([
                { key: 'powerplay', label: 'Powerplay (1-6)' },
                { key: 'middle', label: 'Middle (7-15)' },
                { key: 'death', label: 'Death (16-20)' },
              ] as const).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFieldPhase(tab.key)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition ${
                    activeFieldPhase === tab.key
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">
                Preset ({activeFieldPhase === 'powerplay' ? 'Max 2 outside' : 'Max 5 outside'})
              </span>
              <select
                value={fieldPresetsByPhase[activeFieldPhase]}
                onChange={(e) => {
                  const p = e.target.value as FieldPreset;
                  setFieldPresetsByPhase((prev) => ({ ...prev, [activeFieldPhase]: p }));
                  const cloned = PRESET_MAP[p].map((f) => ({ ...f }));
                  if (activeFieldPhase === 'powerplay') setPowerplayField(cloned);
                  else if (activeFieldPhase === 'middle') setMiddleOversField(cloned);
                  else setDeathOversField(cloned);
                }}
                className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-xs text-white"
              >
                {Object.keys(PRESET_MAP)
                  .filter((k) => activeFieldPhase !== 'powerplay' || k === 'Powerplay' || k === 'Attacking')
                  .map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
              </select>
            </div>

            <CricketField2D
              positions={
                activeFieldPhase === 'powerplay'
                  ? powerplayField
                  : activeFieldPhase === 'middle'
                    ? middleOversField
                    : deathOversField
              }
              editable
              onChange={(next) => {
                if (activeFieldPhase === 'powerplay') setPowerplayField(next);
                else if (activeFieldPhase === 'middle') setMiddleOversField(next);
                else setDeathOversField(next);
              }}
              currentOver={activeFieldPhase === 'powerplay' ? 0 : activeFieldPhase === 'middle' ? 6 : 15}
            />
          </div>
        </div>

        {/* 5b. 20-Over Pre-Match Bowling Plan */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <span>20-Over Pre-Match Bowling Plan</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded font-semibold ${
                    bowlingPlan20.assignments.every((a) => a.bowlerId) && bowlingPlan20.isAutoGenerated
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30'
                      : bowlingPlan20.assignments.some((a) => a.source === 'manual' && a.bowlerId)
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                        : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {bowlingPlan20.isAutoGenerated
                    ? 'Auto-Generated Plan'
                    : bowlingPlan20.assignments.some((a) => a.source === 'manual' && a.bowlerId)
                      ? 'Manual / Custom Plan'
                      : 'Unassigned'}
                </span>
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Assign an eligible Playing XI bowler to each of the 20 overs (max 4 overs per bowler, no consecutive overs). Your manual plan is authoritative during simulation.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAutoGeneratePlan}
                disabled={autoGeneratingPlan || selectedIds.length !== 11}
                className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:opacity-40 text-slate-950 font-bold text-xs flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {autoGeneratingPlan ? 'Generating...' : 'Auto-Generate Plan'}
              </button>
              <button
                type="button"
                onClick={handleResetPlan}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Plan
              </button>
            </div>
          </div>

          {/* Quota Summary Bar */}
          <div className="flex flex-wrap gap-2">
            {eligiblePlanBowlers.map((b: any) => {
              const assigned = planValidation.bowlerCounts[b.id] || 0;
              const remaining = Math.max(0, 4 - assigned);
              return (
                <div
                  key={b.id}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] flex items-center gap-2 ${
                    assigned > 4
                      ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
                      : assigned === 4
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-200'
                        : 'bg-slate-900 border-slate-800 text-slate-300'
                  }`}
                >
                  <PlayerAvatar src={b.portraitUrl} playerId={b.id} alt={b.name} className="w-7 h-7 rounded-full object-cover" />
                  <div>
                    <div className="font-semibold text-white leading-tight">{b.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {b.bowlingStyle} • OVR {b.overallRating} • Form {b.form ?? 70} •{' '}
                      <strong className={assigned > 4 ? 'text-rose-300' : 'text-amber-300'}>
                        {assigned}/4
                      </strong>{' '}
                      ({remaining} left)
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {!planValidation.valid && planValidation.errors.length > 0 && (
            <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-200 text-xs space-y-0.5">
              {planValidation.errors.map((errMsg, idx) => (
                <div key={idx} className="flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>{errMsg}</span>
                </div>
              ))}
            </div>
          )}

          {/* 20 Over Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {bowlingPlan20.assignments.map((assignment, idx) => {
              const overNum = assignment.overNumber;
              const phaseLabel = overNum <= 6 ? 'PP' : overNum <= 15 ? 'MID' : 'DEATH';
              const phaseColor =
                overNum <= 6
                  ? 'bg-sky-500/20 text-sky-300'
                  : overNum <= 15
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-rose-500/20 text-rose-300';
              const assignedPlayer = assignment.bowlerId ? playerMap.get(assignment.bowlerId) : null;
              const prevBowlerId = idx > 0 ? bowlingPlan20.assignments[idx - 1].bowlerId : null;
              const assignedCount = assignedPlayer ? planValidation.bowlerCounts[assignedPlayer.id] || 0 : 0;
              const remainingQuota = assignedPlayer ? Math.max(0, 4 - assignedCount) : 4;
              const overError = planValidation.perOverErrors[overNum];

              return (
                <div
                  key={overNum}
                  className={`p-2.5 rounded-lg border space-y-2 ${
                    overError
                      ? 'bg-rose-950/20 border-rose-500/40'
                      : assignment.source === 'auto' && assignedPlayer
                        ? 'bg-sky-950/15 border-sky-500/30'
                        : assignedPlayer
                          ? 'bg-amber-950/10 border-amber-500/30'
                          : 'bg-slate-900/70 border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-extrabold text-white">Over {overNum}</span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${phaseColor}`}>
                        {phaseLabel}
                      </span>
                    </div>
                    {assignedPlayer && (
                      <span
                        className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                          assignment.source === 'auto'
                            ? 'bg-sky-500/20 text-sky-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {assignment.source === 'auto' ? 'Auto' : 'Manual'}
                      </span>
                    )}
                  </div>

                  {assignedPlayer ? (
                    <div className="flex items-center gap-2">
                      <PlayerAvatar src={assignedPlayer.portraitUrl} playerId={assignedPlayer.id} alt={assignedPlayer.name} className="w-7 h-7 rounded-full object-cover" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">{assignedPlayer.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {assignedPlayer.bowlingStyle} • OVR {assignedPlayer.overallRating} • Form {assignedPlayer.form ?? 70}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Assigned: <strong className="text-slate-200">{assignedCount}</strong> • Left:{' '}
                          <strong className="text-amber-300">{remainingQuota}</strong>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-500 py-1">No bowler assigned</div>
                  )}

                  <select
                    value={assignment.bowlerId}
                    onChange={(e) => handleAssignOverBowler(overNum, e.target.value)}
                    aria-label={`Select bowler for Over ${overNum}`}
                    className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-white"
                  >
                    <option value="">-- Select Bowler --</option>
                    {eligiblePlanBowlers.map((b: any) => {
                      const count = planValidation.bowlerCounts[b.id] || 0;
                      const isCurrent = assignment.bowlerId === b.id;
                      const isConsecutive = Boolean(prevBowlerId && prevBowlerId === b.id);
                      const isMaxed = !isCurrent && count >= 4;
                      return (
                        <option key={b.id} value={b.id} disabled={isConsecutive || isMaxed}>
                          {b.name} ({count}/4){isConsecutive ? ' [Prev Over]' : isMaxed ? ' [Max 4]' : ''}
                        </option>
                      );
                    })}
                  </select>

                  {overError && <div className="text-[10px] text-rose-300">{overError}</div>}
                </div>
              );
            })}
          </div>
        </div>

        {/* 6. Preparation Summary */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 text-xs">
            <div className="font-bold text-emerald-400 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4" /> Preparation Summary
            </div>
            <div className="text-slate-300">
              Pitch: <strong className="text-white">{pitchType}</strong> • Batting: <strong className="text-white">{batPP} / {batMid} / {batDeath}</strong> • Bowling: <strong className="text-white">{bowlPP} / {bowlMid} / {bowlDeath}</strong>
            </div>
            <div className="text-slate-400">
              Fields: PP ({countOut(powerplayField)}/2 out) • Mid ({countOut(middleOversField)}/5 out) • Death ({countOut(deathOversField)}/5 out)
            </div>
          </div>
          <button
            onClick={handleConfirmAndProceedToToss}
            disabled={saving || xiErrors.length > 0}
            className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm flex items-center gap-2"
          >
            <Play className="w-4 h-4" />
            {saving ? 'Saving...' : 'Confirm Preparation & Proceed to Toss'}
          </button>
        </div>
      </div>
    </Layout>
  );
}
