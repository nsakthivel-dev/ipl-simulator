import type { AIPersonality } from '../../shared/franchises.js';
import type { BowlingStyle, FieldPreset, FielderPosition, PlayerSummary } from '../../shared/types.js';

export const FIELD_PRESETS: Record<FieldPreset, FielderPosition[]> = {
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

export const CIRCLE_RADIUS = 0.56;
export type MatchPhase = 'powerplay' | 'middle' | 'death';

export function getMatchPhase(
  currentOver: number,
  powerplayOvers = 6,
  oversPerInnings = 20
): MatchPhase {
  // Zero-based internal over index: 0..5 = Powerplay (overs 1-6), 6..14 = Middle (7-15), 15..19 = Death (16-20)
  const effectivePP = oversPerInnings === 20 ? powerplayOvers : Math.max(1, Math.round((oversPerInnings * powerplayOvers) / 20));
  const deathStart = oversPerInnings === 20 ? 15 : Math.max(effectivePP + 1, Math.floor(oversPerInnings * 0.75));
  if (currentOver < effectivePP) return 'powerplay';
  if (currentOver < deathStart) return 'middle';
  return 'death';
}

export function getMaxOutsideFielders(phase: MatchPhase): number {
  return phase === 'powerplay' ? 2 : 5;
}

function deduplicatePositions(positions: FielderPosition[]): FielderPosition[] {
  const seen = new Set<string>();
  const out: FielderPosition[] = [];
  for (const p of positions) {
    if (!p || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    out.push({ ...p });
  }
  return out;
}

export function isEligibleOutfielder(p: FielderPosition): boolean {
  return !p.isWicketkeeper && !p.isBowler && p.id !== 'wk' && p.id !== 'bwl';
}

export function countOutsideCircle(positions: FielderPosition[]): number {
  return deduplicatePositions(positions).filter(
    (p) => isEligibleOutfielder(p) && p.distance > CIRCLE_RADIUS
  ).length;
}

function innerCircleLabel(label: string): string {
  const lower = label.toLowerCase();
  if (lower.includes('long-off')) return 'Mid-off';
  if (lower.includes('long-on')) return 'Mid-on';
  if (lower.includes('deep mid-wicket')) return 'Mid-wicket';
  if (lower.includes('deep square')) return 'Square Leg';
  if (lower.includes('deep cover') || lower.includes('deep extra cover')) return 'Cover';
  if (lower.includes('deep point')) return 'Point';
  if (lower.includes('third man')) return 'Short Third';
  if (lower.includes('fine leg')) return 'Short Fine';
  return label.replace(/^Deep\s+/i, 'Short ');
}

function boundaryPriorityScore(p: FielderPosition, phase: MatchPhase): number {
  // Higher score = more important to KEEP outside if we have to pull fielders in
  const l = p.label.toLowerCase();
  if (phase === 'powerplay') {
    if (l.includes('third man') || l.includes('fine leg')) return 10;
    if (l.includes('deep square') || l.includes('long-off')) return 8;
    if (l.includes('long-on') || l.includes('deep mid-wicket')) return 6;
    return 4;
  }
  if (l.includes('long-off') || l.includes('long-on') || l.includes('deep mid-wicket')) return 10;
  if (l.includes('deep square') || l.includes('deep cover') || l.includes('deep extra cover')) return 8;
  return 5;
}

export interface FieldValidationResult {
  valid: boolean;
  corrected: boolean;
  phase: MatchPhase;
  outsideCount: number;
  maxAllowed: number;
  reason?: string;
  positions: FielderPosition[];
}

export function validateFieldPlacement(
  rawPositions: FielderPosition[],
  currentOver: number,
  options?: {
    powerplayOvers?: number;
    oversPerInnings?: number;
    autoCorrect?: boolean;
  }
): FieldValidationResult {
  const powerplayOvers = options?.powerplayOvers ?? 6;
  const oversPerInnings = options?.oversPerInnings ?? 20;
  const autoCorrect = options?.autoCorrect ?? false;

  const phase = getMatchPhase(currentOver, powerplayOvers, oversPerInnings);
  const maxAllowed = getMaxOutsideFielders(phase);

  let positions = deduplicatePositions(rawPositions?.length ? rawPositions : FIELD_PRESETS.Powerplay);

  // Ensure WK and Bowler markers exist
  if (!positions.some((p) => p.isWicketkeeper || p.id === 'wk')) {
    positions.unshift({ id: 'wk', label: 'WK', angleDeg: 180, distance: 0.22, isWicketkeeper: true });
  }
  if (!positions.some((p) => p.isBowler || p.id === 'bwl')) {
    positions.splice(1, 0, { id: 'bwl', label: 'Bowler', angleDeg: 0, distance: 0.18, isBowler: true });
  }

  let outsideFielders = positions.filter((p) => isEligibleOutfielder(p) && p.distance > CIRCLE_RADIUS);
  let outsideCount = outsideFielders.length;

  if (outsideCount <= maxAllowed) {
    return { valid: true, corrected: false, phase, outsideCount, maxAllowed, positions };
  }

  if (!autoCorrect) {
    return {
      valid: false,
      corrected: false,
      phase,
      outsideCount,
      maxAllowed,
      reason:
        phase === 'powerplay'
          ? `Powerplay restriction: max ${maxAllowed} fielders outside 30-yard circle (${outsideCount} placed).`
          : `T20 ${phase} restriction: max ${maxAllowed} fielders outside 30-yard circle (${outsideCount} placed).`,
      positions,
    };
  }

  // Auto-correct: move the least strategically important outside fielders inside the circle
  const excess = outsideCount - maxAllowed;
  const sortedByLeastImportant = [...outsideFielders].sort(
    (a, b) => boundaryPriorityScore(a, phase) - boundaryPriorityScore(b, phase)
  );
  const toPullIn = new Set(sortedByLeastImportant.slice(0, excess).map((p) => p.id));

  positions = positions.map((p) =>
    toPullIn.has(p.id)
      ? {
          ...p,
          distance: 0.45,
          label: innerCircleLabel(p.label),
        }
      : p
  );

  outsideCount = countOutsideCircle(positions);
  return {
    valid: outsideCount <= maxAllowed,
    corrected: true,
    phase,
    outsideCount,
    maxAllowed,
    positions,
  };
}

export function validateFieldRestrictions(
  positions: FielderPosition[],
  currentOver: number,
  powerplayOvers = 6
): { valid: boolean; reason?: string; outsideCount: number; maxAllowed: number } {
  const res = validateFieldPlacement(positions, currentOver, { powerplayOvers, autoCorrect: false });
  return {
    valid: res.valid,
    reason: res.reason,
    outsideCount: res.outsideCount,
    maxAllowed: res.maxAllowed,
  };
}

export function selectIntelligentAIField(params: {
  over: number;
  powerplayOvers?: number;
  oversPerInnings?: number;
  personality: AIPersonality;
  bowlingStyle: BowlingStyle;
  striker?: PlayerSummary;
  wickets: number;
  runs: number;
  target: number | null;
}): { preset: FieldPreset; positions: FielderPosition[] } {
  const {
    over,
    powerplayOvers = 6,
    oversPerInnings = 20,
    personality,
    bowlingStyle,
    striker,
    wickets,
    runs,
    target,
  } = params;

  const phase = getMatchPhase(over, powerplayOvers, oversPerInnings);
  const isSpin =
    bowlingStyle === 'Right-arm Offbreak' ||
    bowlingStyle === 'Right-arm Legbreak' ||
    bowlingStyle === 'Left-arm Orthodox' ||
    bowlingStyle === 'Left-arm Wrist-spin';

  const oversLeft = Math.max(1, oversPerInnings - over);
  const rrr = target !== null ? Math.max(0, target - runs) / oversLeft : null;
  const highScoringThreat =
    (striker && (striker.role === 'Finisher' || striker.attributes.boundaryAbility >= 80)) ||
    (rrr !== null && rrr > 10.5);

  let preset: FieldPreset = 'Powerplay';
  if (phase === 'powerplay') {
    // Powerplay: always attacking or standard Powerplay ring (max 2 outside)
    if (personality === 'aggressive' || wickets >= 2 || (!isSpin && personality !== 'defensive')) {
      preset = wickets >= 2 && personality === 'aggressive' ? 'Attacking' : 'Powerplay';
    } else {
      preset = 'Powerplay';
    }
  } else if (phase === 'middle') {
    if (wickets >= 5 && personality !== 'defensive') {
      preset = 'Attacking';
    } else if (highScoringThreat || personality === 'defensive') {
      preset = 'Defensive';
    } else {
      preset = 'Balanced';
    }
  } else {
    // Death overs
    preset = highScoringThreat || personality !== 'aggressive' ? 'Death Boundary' : 'Defensive';
  }

  let base = FIELD_PRESETS[preset].map((fp) => ({ ...fp }));

  // Subtle tactical adjustment for left-handed batters or spin in middle overs
  if (striker?.battingHand === 'Left' && phase !== 'powerplay') {
    base = base.map((p) => {
      if (p.id === 'f1' && p.label === 'Third Man') {
        return { ...p, angleDeg: 225, label: 'Fine Leg' };
      }
      return p;
    });
  }

  const validated = validateFieldPlacement(base, over, {
    powerplayOvers,
    oversPerInnings,
    autoCorrect: true,
  });

  return {
    preset,
    positions: validated.positions,
  };
}

export interface FieldImpact {
  boundarySuppression: number; // 0.85 to 1.15 (lower = fewer boundaries)
  singleGapFactor: number;     // 0.88 to 1.14 (higher = easier singles)
  catchBonus: number;          // -0.05 to +0.12
}

export function computeFieldImpact(positions: FielderPosition[]): FieldImpact {
  const active = deduplicatePositions(positions).filter(isEligibleOutfielder);
  const boundaryRiders = active.filter((p) => p.distance > CIRCLE_RADIUS).length;
  const closeCatchers = active.filter((p) => p.distance <= 0.34).length;

  // More boundary riders suppress boundaries but open up singles in the ring
  const boundarySuppression = Math.max(0.84, Math.min(1.16, 1.1 - boundaryRiders * 0.045));
  const singleGapFactor = Math.max(0.88, Math.min(1.15, 0.94 + boundaryRiders * 0.032 - closeCatchers * 0.02));
  const catchBonus = Math.max(-0.04, Math.min(0.14, closeCatchers * 0.038 + (boundaryRiders >= 4 ? 0.02 : 0)));

  return { boundarySuppression, singleGapFactor, catchBonus };
}
