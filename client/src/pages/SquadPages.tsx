import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowUp, ArrowDown, CheckCircle2, AlertTriangle, Sparkles, Zap, Shield } from 'lucide-react';
import { Layout } from '../components/Layout';
import { PlayerAvatar } from '../components/AssetImages';
import { FormBadge } from '../components/TrainingCentrePanel';
import { apiFetch } from '../lib/api';
import { getPlayerIntelligence, getTraitDescription } from '@shared/playerIntelligence';

export function SquadPage() {
  const { leagueId } = useParams();
  const [overview, setOverview] = useState<any>(null);
  const [squad, setSquad] = useState<any>(null);
  const [roleFilter, setRoleFilter] = useState<string>('ALL');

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
        <div className="p-6 text-slate-400 text-sm">Loading squad...</div>
      </Layout>
    );
  }

  const players = squad.players.filter((p: any) => {
    if (roleFilter === 'ALL') return true;
    if (roleFilter === 'BAT') return p.role.includes('Batter') || p.role === 'Finisher';
    if (roleFilter === 'AR') return p.role.includes('All-rounder');
    if (roleFilter === 'BOWL') return p.role.includes('Bowler') || p.role.includes('Pacer');
    return true;
  });

  return (
    <Layout leagueId={leagueId} franchiseId={overview.myFranchiseId}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white">Squad Management</h1>
            <p className="text-xs text-slate-400">
              {squad.players.length}/25 Players • {squad.players.filter((p: any) => p.isOverseas).length}/8 Overseas
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {['ALL', 'BAT', 'AR', 'BOWL'].map((f) => (
              <button
                key={f}
                onClick={() => setRoleFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  roleFilter === f
                    ? 'bg-amber-500 text-slate-950 border-amber-500'
                    : 'bg-slate-900 text-slate-300 border-slate-800'
                }`}
              >
                {f === 'ALL' ? 'All' : f === 'BAT' ? 'Batters' : f === 'AR' ? 'All-rounders' : 'Bowlers'}
              </button>
            ))}
            <Link
              to={`/league/${leagueId}/xi`}
              className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs"
            >
              Configure Playing XI
            </Link>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {players.map((p: any) => (
            <Link
              key={p.id}
              to={`/league/${leagueId}/player/${p.id}`}
              className="bg-[#111622] hover:border-slate-600 border border-slate-800 rounded-xl p-3.5 flex gap-3 transition-colors"
            >
              <PlayerAvatar src={p.portraitUrl} playerId={p.id} alt={p.name} className="w-16 h-16 rounded-lg shrink-0 bg-slate-900 object-cover" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-sm text-white truncate">{p.name}</span>
                  <span className="text-xs font-black text-amber-400">{p.overallRating}</span>
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {p.role} {p.isOverseas ? '• OS' : ''}
                </div>
                <div className="mt-2 grid grid-cols-3 gap-1 text-[10px] text-slate-300">
                  <div className="bg-slate-900 px-1.5 py-0.5 rounded text-center">BAT {p.battingRating}</div>
                  <div className="bg-slate-900 px-1.5 py-0.5 rounded text-center">BWL {p.bowlingRating}</div>
                  <div className="bg-slate-900 px-1.5 py-0.5 rounded text-center">FIT {p.fitness}%</div>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-1">
                  <FormBadge form={p.form ?? 70} trend={p.formTrend} />
                  <span className="text-[10px] text-slate-400 tabular-nums">WL {p.workload ?? 0}%</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </Layout>
  );
}

export function PlayerProfilePage() {
  const { leagueId, playerId } = useParams();
  const [overview, setOverview] = useState<any>(null);
  const [player, setPlayer] = useState<any>(null);
  const [stat, setStat] = useState<any>(null);

  useEffect(() => {
    if (!leagueId || !playerId) return;
    (async () => {
      const ov = await apiFetch(`/api/leagues/${leagueId}`);
      setOverview(ov);
      const [sq, st] = await Promise.all([
        apiFetch(`/api/leagues/${leagueId}/squad/${ov.myFranchiseId}`),
        apiFetch(`/api/leagues/${leagueId}/stats`),
      ]);
      const found = sq.players.find((p: any) => p.id === playerId);
      setPlayer(found || null);
      setStat(st.playerStats.find((s: any) => s.playerId === playerId) || null);
    })();
  }, [leagueId, playerId]);

  if (!overview || !player) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading player profile...</div>
      </Layout>
    );
  }

  const a = player.attributes;
  const intel = getPlayerIntelligence(player.id);
  const displayOvr = intel?.ovr ?? player.overallRating;
  const groups = [
    {
      title: 'Batting Attributes',
      items: [
        ['Technique', a.battingTechnique],
        ['Power', a.power],
        ['Timing', a.timing],
        ['vs Pace', a.againstPace],
        ['vs Spin', a.againstSpin],
        ['Boundary', a.boundaryAbility],
        ['Finishing', a.finishingAbility],
        ['Composure', a.composure],
      ],
    },
    {
      title: 'Bowling Attributes',
      items: [
        ['Pace', a.pace],
        ['Swing', a.swing],
        ['Seam', a.seam],
        ['Spin', a.spin],
        ['Control', a.control],
        ['Accuracy', a.accuracy],
        ['Yorker', a.yorkerSkill],
        ['Death Skill', a.deathOverSkill],
      ],
    },
    {
      title: 'Fielding & Condition',
      items: [
        ['Catching', a.catching],
        ['Ground', a.groundFielding],
        ['Throwing', a.throwing],
        ['Reflexes', a.reflexes],
        ['Fitness', player.fitness],
        ['Form', player.form],
        ['Confidence', player.confidence],
        ['Pressure', a.pressureHandling],
      ],
    },
  ];

  return (
    <Layout leagueId={leagueId} franchiseId={overview.myFranchiseId}>
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="bg-[#111622] border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center gap-5">
          <PlayerAvatar src={player.portraitUrl} playerId={player.id} alt={player.name} className="w-24 h-24 rounded-xl bg-slate-900 border border-slate-700 object-cover" />
          <div className="flex-1 min-w-[200px]">
            <div className="text-xs font-semibold text-amber-400 uppercase">
              {player.role} • {player.nationality} ({player.age} yrs)
            </div>
            <h1 className="text-2xl font-extrabold text-white">{player.name}</h1>
            <div className="text-xs text-slate-400 mt-1">
              {player.battingHand}-hand Bat • Bowling: {player.bowlingStyle} • Value: ₹{player.purchasePrice}L
            </div>
          </div>
          <div className="flex gap-3 text-center">
            <div className="px-3.5 py-2 rounded-xl bg-gradient-to-b from-amber-500/20 to-slate-900 border border-amber-500/40">
              <div className="text-2xl font-black text-amber-400">{displayOvr}</div>
              <div className="text-[10px] font-bold tracking-wider text-amber-200/80">OVR</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-xl font-black text-sky-400">{player.battingRating}</div>
              <div className="text-[10px] text-slate-400">BAT</div>
            </div>
            <div className="px-3 py-2 rounded-xl bg-slate-900 border border-slate-800">
              <div className="text-xl font-black text-emerald-400">{player.bowlingRating}</div>
              <div className="text-[10px] text-slate-400">BWL</div>
            </div>
          </div>
        </div>

        {/* PLAYER INTELLIGENCE SECTION */}
        {intel && (
          <div className="bg-[#0E1422]/90 border border-slate-800/90 rounded-2xl p-5 space-y-4 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                  Player Intelligence
                </h2>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                  Rating Confidence: <strong className="text-white">{intel.ratingConfidence}</strong>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300">
                  Trait Confidence: <strong className="text-white">{intel.traitConfidence}</strong>
                </span>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-3.5">
              {/* Primary Trait */}
              <div className="rounded-xl p-4 bg-gradient-to-br from-amber-500/15 via-slate-900/90 to-sky-500/10 border border-amber-500/40 transition motion-reduce:transition-none">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-400">
                    Primary Trait
                  </span>
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                </div>
                <div className="text-base font-extrabold tracking-tight text-white uppercase">
                  {intel.primaryTrait}
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {getTraitDescription(intel.primaryTrait, 'primary')}
                </p>
              </div>

              {/* Secondary Trait */}
              <div className="rounded-xl p-4 bg-gradient-to-br from-sky-500/12 via-slate-900/90 to-slate-900 border border-sky-500/35 transition motion-reduce:transition-none">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-sky-400">
                    Secondary Trait
                  </span>
                  <Zap className="w-4 h-4 text-sky-400 shrink-0" />
                </div>
                <div className="text-base font-extrabold tracking-tight text-white uppercase">
                  {intel.secondaryTrait}
                </div>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {getTraitDescription(intel.secondaryTrait, 'secondary')}
                </p>
              </div>
            </div>

            {/* Weakness */}
            <div className="rounded-xl p-4 bg-slate-900/80 border border-amber-700/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-amber-400/90" />
                  <span className="text-[10px] font-bold uppercase tracking-widest text-amber-300/90">
                    Weakness
                  </span>
                </div>
                <div className="text-sm font-bold text-slate-100 uppercase">
                  {intel.weakness}
                </div>
                <p className="text-xs text-slate-400">
                  {getTraitDescription(intel.weakness, 'weakness')}
                </p>
              </div>
              <div className="text-[11px] text-slate-400 sm:max-w-xs border-t sm:border-t-0 sm:border-l border-slate-800 pt-2 sm:pt-0 sm:pl-3">
                <span className="text-slate-500 uppercase font-semibold block text-[10px] mb-0.5">
                  Verified Evidence
                </span>
                {intel.traitEvidence}
              </div>
            </div>
          </div>
        )}

        {stat && (
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 grid grid-cols-3 sm:grid-cols-6 gap-3 text-center">
            <div><div className="text-xs text-slate-400">Matches</div><div className="font-bold text-white">{stat.matches}</div></div>
            <div><div className="text-xs text-slate-400">Runs</div><div className="font-bold text-amber-400">{stat.runs}</div></div>
            <div><div className="text-xs text-slate-400">HS</div><div className="font-bold text-white">{stat.highestScore}</div></div>
            <div><div className="text-xs text-slate-400">Wickets</div><div className="font-bold text-purple-400">{stat.wickets}</div></div>
            <div><div className="text-xs text-slate-400">Best</div><div className="font-bold text-white">{stat.bestBowlingWickets}/{stat.bestBowlingRuns}</div></div>
            <div><div className="text-xs text-slate-400">MVP Pts</div><div className="font-bold text-sky-400">{stat.mvpPoints}</div></div>
          </div>
        )}

        <div className="grid md:grid-cols-3 gap-4">
          {groups.map((g) => (
            <div key={g.title} className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-2.5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">{g.title}</h2>
              {g.items.map(([label, val]) => (
                <div key={String(label)} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">{label}</span>
                    <span className="font-bold text-white">{val}</span>
                  </div>
                  <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-500 rounded-full"
                      style={{ width: `${Math.min(100, Number(val))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* RECENT TRAINING HISTORY */}
        <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Recent Training History
            </h2>
            <span className="text-[11px] text-slate-500">
              Workload: {player.workload ?? 0}% • Fitness: {player.fitness}%
            </span>
          </div>
          {!player.trainingHistory || player.trainingHistory.length === 0 ? (
            <p className="text-xs text-slate-400">
              No training sessions recorded yet for this player.
            </p>
          ) : (
            <div className="space-y-2">
              {player.trainingHistory.slice(0, 6).map((entry: any, idx: number) => {
                const badgeClass =
                  entry.outcome === 'excellent'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : entry.outcome === 'improvement'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    : entry.outcome === 'setback'
                    ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700';
                const deltaStr = entry.delta > 0 ? `+${entry.delta}` : String(entry.delta);
                return (
                  <div
                    key={`${entry.fixtureId}-${idx}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/80 border border-slate-800 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-white">
                        {entry.programmeLabel}{' '}
                        <span className="text-[11px] font-normal text-slate-400 capitalize">
                          ({entry.intensity} • {entry.bonusSkill})
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 truncate">{entry.message}</div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                      <span className="font-bold text-slate-200">
                        {entry.previousValue} → {entry.newValue} ({deltaStr})
                      </span>
                      <span className={`px-2 py-0.5 rounded border text-[10px] font-extrabold uppercase ${badgeClass}`}>
                        {entry.outcome.replace('_', ' ')}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </Layout>
  );
}

export function PlayingXIPage() {
  const { leagueId } = useParams();
  const [overview, setOverview] = useState<any>(null);
  const [squad, setSquad] = useState<any>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [captainId, setCaptainId] = useState('');
  const [viceCaptainId, setViceCaptainId] = useState('');
  const [wicketkeeperId, setWicketkeeperId] = useState('');
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!leagueId) return;
    (async () => {
      const ov = await apiFetch(`/api/leagues/${leagueId}`);
      setOverview(ov);
      const sq = await apiFetch(`/api/leagues/${leagueId}/squad/${ov.myFranchiseId}`);
      setSquad(sq);
      const initialXI = sq.players.slice(0, 11).map((p: any) => p.id);
      setSelectedIds(initialXI);
      setCaptainId(sq.squadMeta?.captainId || initialXI[0]);
      setViceCaptainId(sq.squadMeta?.viceCaptainId || initialXI[1]);
      setWicketkeeperId(
        sq.squadMeta?.wicketkeeperId ||
          sq.players.find((p: any) => p.role === 'Wicketkeeper Batter')?.id ||
          initialXI[0]
      );
    })();
  }, [leagueId]);

  if (!overview || !squad) {
    return (
      <Layout leagueId={leagueId}>
        <div className="p-6 text-slate-400 text-sm">Loading Playing XI selector...</div>
      </Layout>
    );
  }

  const playerMap = new Map<string, any>(squad.players.map((p: any) => [p.id, p]));
  const xiPlayers = selectedIds.map((id) => playerMap.get(id)).filter(Boolean);
  const overseasCount = xiPlayers.filter((p) => p.isOverseas).length;
  const bowlCount = xiPlayers.filter((p) => p.bowlingStyle !== 'None').length;
  const wkCount = xiPlayers.filter((p) => p.role === 'Wicketkeeper Batter').length;

  const togglePlayer = (id: string) => {
    setStatusMsg(null);
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((x) => x !== id));
    } else if (selectedIds.length < 11) {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const moveOrder = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= selectedIds.length) return;
    const copy = [...selectedIds];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    setSelectedIds(copy);
  };

  const handleSave = async () => {
    setStatusMsg(null);
    try {
      await apiFetch(`/api/leagues/${leagueId}/squad/${overview.myFranchiseId}/xi`, {
        method: 'POST',
        body: JSON.stringify({
          playerIds: selectedIds,
          battingOrder: selectedIds,
          captainId,
          viceCaptainId,
          wicketkeeperId,
        }),
      });
      setStatusMsg({ type: 'ok', text: 'Playing XI & batting order validated and saved!' });
    } catch (err: any) {
      setStatusMsg({ type: 'err', text: err.message });
    }
  };

  return (
    <Layout leagueId={leagueId} franchiseId={overview.myFranchiseId}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-white">Playing XI &amp; Batting Order</h1>
            <p className="text-xs text-slate-400">
              Select 11 players (max 4 overseas, min 1 WK, min 5 bowlers) and arrange your batting order.
            </p>
          </div>
          <button
            onClick={handleSave}
            className="px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm"
          >
            Save Playing XI
          </button>
        </div>

        {/* Live Rule Status */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className={`p-3 rounded-lg border ${selectedIds.length === 11 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-amber-500/10 border-amber-500/30 text-amber-300'}`}>
            Selected: {selectedIds.length} / 11
          </div>
          <div className={`p-3 rounded-lg border ${overseasCount <= 4 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
            Overseas: {overseasCount} / 4
          </div>
          <div className={`p-3 rounded-lg border ${bowlCount >= 5 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
            Bowling Options: {bowlCount} (min 5)
          </div>
          <div className={`p-3 rounded-lg border ${wkCount >= 1 ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300' : 'bg-rose-500/10 border-rose-500/30 text-rose-300'}`}>
            Wicketkeepers: {wkCount} (min 1)
          </div>
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-lg border text-sm flex items-center gap-2 ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
            }`}
          >
            {statusMsg.type === 'ok' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{statusMsg.text}</span>
          </div>
        )}

        <div className="grid lg:grid-cols-2 gap-5">
          {/* Batting Order & Leadership */}
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-2.5">
            <h2 className="text-sm font-bold text-white mb-2">Batting Order ({xiPlayers.length})</h2>
            {xiPlayers.map((p, idx) => (
              <div key={p.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-5 text-xs font-bold text-slate-500">#{idx + 1}</span>
                  <PlayerAvatar src={p.portraitUrl} playerId={p.id} alt={p.name} className="w-8 h-8 rounded object-cover" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {p.name} {p.isOverseas ? '(OS)' : ''}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {p.role} • BAT {p.battingRating} / BWL {p.bowlingRating}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setCaptainId(p.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      captainId === p.id ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    C
                  </button>
                  <button
                    onClick={() => setViceCaptainId(p.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      viceCaptainId === p.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    VC
                  </button>
                  <button
                    onClick={() => setWicketkeeperId(p.id)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                      wicketkeeperId === p.id ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    WK
                  </button>
                  <button onClick={() => moveOrder(idx, -1)} className="p-1 text-slate-400 hover:text-white" aria-label="Move up">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button onClick={() => moveOrder(idx, 1)} className="p-1 text-slate-400 hover:text-white" aria-label="Move down">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => togglePlayer(p.id)}
                    className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-semibold"
                  >
                    Out
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Squad Pool */}
          <div className="bg-[#111622] border border-slate-800 rounded-xl p-4 space-y-2 max-h-[680px] overflow-y-auto">
            <h2 className="text-sm font-bold text-white mb-2">Full Squad Pool</h2>
            {squad.players.map((p: any) => {
              const inXI = selectedIds.includes(p.id);
              return (
                <div key={p.id} className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PlayerAvatar src={p.portraitUrl} playerId={p.id} alt={p.name} className="w-8 h-8 rounded object-cover" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">
                        {p.name} {p.isOverseas ? '✈️' : ''}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {p.role} • OVR {p.overallRating} • FIT {p.fitness}%
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={() => togglePlayer(p.id)}
                    disabled={!inXI && selectedIds.length >= 11}
                    className={`px-3 py-1 rounded text-xs font-bold ${
                      inXI
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-800 hover:bg-slate-700 text-white disabled:opacity-40'
                    }`}
                  >
                    {inXI ? 'In XI' : 'Add'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </Layout>
  );
}
