import type { BatterApproach, PlayerSummary, TeamBattingApproach } from '../../../shared/types.js';
import type { MatchPhase } from '../fielding.js';
import type { DeliverySpec } from '../bowling/deliveryRegistry.js';
import { getPlayerIntelligence } from '../../../shared/playerIntelligence.js';
import type { SeededRNG } from '../rng.js';

export interface ShotSpec {
  id: string;
  name: string;
  risk: number;       // 0.1 (defence) to 0.85 (scoop/ramp)
  powerScale: number; // 0.2 (defence) to 1.35 (lofted/pull)
  suitableLengths: Array<DeliverySpec['length']>;
  zone: 'straight' | 'off' | 'leg' | 'behind';
}

export const SHOT_REGISTRY: ShotSpec[] = [
  { id: 'forward_defence', name: 'Forward defence', risk: 0.08, powerScale: 0.15, suitableLengths: ['full', 'good', 'yorker'], zone: 'straight' },
  { id: 'back_foot_defence', name: 'Back-foot defence', risk: 0.10, powerScale: 0.15, suitableLengths: ['good', 'back_of_length', 'short'], zone: 'straight' },
  { id: 'cover_drive', name: 'Cover drive', risk: 0.34, powerScale: 0.98, suitableLengths: ['full', 'good'], zone: 'off' },
  { id: 'straight_drive', name: 'Straight drive', risk: 0.28, powerScale: 0.96, suitableLengths: ['full', 'good'], zone: 'straight' },
  { id: 'on_drive', name: 'On drive', risk: 0.30, powerScale: 0.95, suitableLengths: ['full', 'good'], zone: 'leg' },
  { id: 'off_drive', name: 'Off drive', risk: 0.32, powerScale: 0.96, suitableLengths: ['full', 'good'], zone: 'off' },
  { id: 'flick', name: 'Flick', risk: 0.26, powerScale: 0.90, suitableLengths: ['full', 'good', 'yorker'], zone: 'leg' },
  { id: 'leg_glance', name: 'Leg glance', risk: 0.20, powerScale: 0.72, suitableLengths: ['good', 'back_of_length'], zone: 'leg' },
  { id: 'pull', name: 'Pull', risk: 0.44, powerScale: 1.15, suitableLengths: ['back_of_length', 'short'], zone: 'leg' },
  { id: 'hook', name: 'Hook', risk: 0.58, powerScale: 1.24, suitableLengths: ['short'], zone: 'behind' },
  { id: 'cut', name: 'Cut', risk: 0.38, powerScale: 1.02, suitableLengths: ['back_of_length', 'short'], zone: 'off' },
  { id: 'late_cut', name: 'Late cut', risk: 0.34, powerScale: 0.85, suitableLengths: ['good', 'back_of_length'], zone: 'behind' },
  { id: 'sweep', name: 'Sweep', risk: 0.42, powerScale: 1.04, suitableLengths: ['full', 'good'], zone: 'leg' },
  { id: 'reverse_sweep', name: 'Reverse sweep', risk: 0.56, powerScale: 1.12, suitableLengths: ['full', 'good'], zone: 'off' },
  { id: 'paddle_sweep', name: 'Paddle sweep', risk: 0.36, powerScale: 0.88, suitableLengths: ['full', 'good'], zone: 'behind' },
  { id: 'lofted_drive', name: 'Lofted drive', risk: 0.55, powerScale: 1.28, suitableLengths: ['full', 'good'], zone: 'straight' },
  { id: 'lofted_pull', name: 'Lofted pull', risk: 0.60, powerScale: 1.32, suitableLengths: ['back_of_length', 'short'], zone: 'leg' },
  { id: 'ramp', name: 'Ramp', risk: 0.64, powerScale: 1.18, suitableLengths: ['good', 'back_of_length', 'yorker'], zone: 'behind' },
  { id: 'scoop', name: 'Scoop', risk: 0.66, powerScale: 1.20, suitableLengths: ['full', 'yorker'], zone: 'behind' },
];

export function selectBatterShot(params: {
  striker: PlayerSummary;
  delivery: DeliverySpec;
  isFullToss: boolean;
  phase: MatchPhase;
  teamApproach: TeamBattingApproach;
  batterApproach: BatterApproach;
  requiredRunRate: number | null;
  wickets: number;
  ballsFacedByStriker?: number;
  rng: SeededRNG;
}): ShotSpec {
  const { striker, delivery, isFullToss, phase, teamApproach, batterApproach, requiredRunRate, wickets, ballsFacedByStriker, rng } = params;
  const effectiveLength = isFullToss ? 'full' : delivery.length;
  const intel = getPlayerIntelligence(striker.id);
  const pri = (intel?.primaryTrait || '').toLowerCase();
  const sec = (intel?.secondaryTrait || '').toLowerCase();
  const weak = (intel?.weakness || '').toLowerCase();

  const aggressive =
    teamApproach === 'Very Aggressive' ||
    batterApproach === 'Aggressive Finisher' ||
    batterApproach === 'Boundary Attacker' ||
    phase === 'death' ||
    (requiredRunRate !== null && requiredRunRate > 10.5);

  const cautious =
    wickets >= 5 ||
    teamApproach === 'Defensive' ||
    batterApproach === 'Anchor';

  const candidates = SHOT_REGISTRY.filter((s) => s.suitableLengths.includes(effectiveLength));
  const pool = candidates.length > 0 ? candidates : SHOT_REGISTRY;

  const weights = pool.map((s) => {
    let w = 1.0;
    if (s.risk >= 0.5) w *= aggressive ? 1.85 : cautious ? 0.35 : 0.9;
    if (s.risk <= 0.15) w *= cautious ? 1.9 : aggressive ? 0.3 : 0.85;
    if (delivery.category === 'spin' && (s.id === 'sweep' || s.id === 'reverse_sweep' || s.id === 'paddle_sweep')) {
      w *= sec.includes('sweep') ? 1.9 : pri.includes('spin') || pri.includes('360') ? 1.8 : 1.25;
    }
    if (delivery.category === 'pace' && (s.id === 'sweep' || s.id === 'reverse_sweep')) {
      w *= 0.2;
    }
    if (delivery.line === 'outside_off' && s.zone === 'off') w *= 1.6;
    if (delivery.line === 'leg_stump' && s.zone === 'leg') w *= 1.6;
    if (sec.includes('cover-drive') && s.id === 'cover_drive') w *= 1.5;
    if ((pri.includes('pull shot') || sec.includes('pull-shot')) && (s.id === 'pull' || s.id === 'lofted_pull' || s.id === 'hook')) w *= 1.65;
    if (pri.includes('360') && (s.id === 'ramp' || s.id === 'scoop' || s.id === 'reverse_sweep')) w *= 1.6;
    if (phase === 'death' && (pri.includes('death-over finisher') || pri.includes('death-over finishing')) && wickets < 8) {
      if (s.risk >= 0.40 || s.powerScale >= 1.1) w *= 1.55;
      if (s.risk <= 0.15) w *= 0.45;
    }
    if (phase === 'middle' && (pri.includes('middle-over controller') || sec.includes('middle-over controller'))) {
      if ((requiredRunRate === null || requiredRunRate <= 11.5) && teamApproach !== 'Very Aggressive') {
        if (s.risk >= 0.50) w *= 0.52;
        if (s.risk >= 0.18 && s.risk <= 0.38) w *= 1.45;
        if (s.risk <= 0.15) w *= 1.25;
      }
    }
    if (
      delivery.category === 'spin' &&
      weak.includes('slow starter') &&
      weak.includes('spin') &&
      (phase === 'powerplay' || (ballsFacedByStriker ?? 0) < 12)
    ) {
      if (s.risk >= 0.48) w *= 0.50;
      if (s.risk <= 0.15) w *= 1.55;
    }
    return w;
  });

  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng.next() * total;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[0];
}

export interface ExecutedShot {
  shot: ShotSpec;
  timingQuality: number;  // 0.4 to 1.3
  decisionQuality: number; // 0.5 to 1.2
}

export function executeBatterShot(params: {
  striker: PlayerSummary;
  shot: ShotSpec;
  deliveryExec: number;
  rng: SeededRNG;
}): ExecutedShot {
  const { striker, shot, deliveryExec, rng } = params;
  const tech = (striker.attributes.battingTechnique + striker.attributes.timing) / 155;
  const formDelta = ((striker.form ?? 70) - 70) / 220;
  const decisionQuality = Math.max(0.55, Math.min(1.25, striker.attributes.composure / 78 + formDelta * 0.7 + (rng.next() - 0.5) * 0.2));
  const timingQuality = Math.max(
    0.42,
    Math.min(1.32, tech * 0.95 + formDelta - shot.risk * 0.18 - (deliveryExec - 0.9) * 0.25 + (rng.next() - 0.5) * 0.3)
  );
  return {
    shot,
    timingQuality,
    decisionQuality,
  };
}
