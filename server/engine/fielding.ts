import type { FieldPreset, FielderPosition } from '../../shared/types.js';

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

export function countOutsideCircle(positions: FielderPosition[]): number {
  return positions.filter((p) => !p.isWicketkeeper && !p.isBowler && p.distance > CIRCLE_RADIUS).length;
}

export function validateFieldRestrictions(
  positions: FielderPosition[],
  currentOver: number,
  powerplayOvers = 6
): { valid: boolean; reason?: string; outsideCount: number; maxAllowed: number } {
  const outsideCount = countOutsideCircle(positions);
  const isPowerplay = currentOver < powerplayOvers;
  const maxAllowed = isPowerplay ? 2 : 5;
  if (outsideCount > maxAllowed) {
    return {
      valid: false,
      reason: isPowerplay
        ? `Powerplay restriction: max 2 fielders outside 30-yard circle (${outsideCount} placed).`
        : `T20 restriction: max 5 fielders outside 30-yard circle (${outsideCount} placed).`,
      outsideCount,
      maxAllowed,
    };
  }
  return { valid: true, outsideCount, maxAllowed };
}

export interface FieldImpact {
  boundarySuppression: number; // 0.85 to 1.15 (lower = fewer boundaries)
  singleGapFactor: number;     // 0.88 to 1.14 (higher = easier singles)
  catchBonus: number;          // -0.05 to +0.12
}

export function computeFieldImpact(positions: FielderPosition[]): FieldImpact {
  const active = positions.filter((p) => !p.isWicketkeeper && !p.isBowler);
  const boundaryRiders = active.filter((p) => p.distance > CIRCLE_RADIUS).length;
  const closeCatchers = active.filter((p) => p.distance <= 0.34).length;

  // More boundary riders suppress boundaries but open up singles in the ring
  const boundarySuppression = Math.max(0.84, Math.min(1.16, 1.1 - boundaryRiders * 0.045));
  const singleGapFactor = Math.max(0.88, Math.min(1.15, 0.94 + boundaryRiders * 0.032 - closeCatchers * 0.02));
  const catchBonus = Math.max(-0.04, Math.min(0.14, closeCatchers * 0.038 + (boundaryRiders >= 4 ? 0.02 : 0)));

  return { boundarySuppression, singleGapFactor, catchBonus };
}
