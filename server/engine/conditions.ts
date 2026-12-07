import { FRANCHISE_BY_ID, type PitchType } from '../../shared/franchises.js';
import type { MatchConditions, WeatherType } from '../../shared/types.js';
import { SeededRNG } from './rng.js';

export function generateDeterministicConditions(
  homeFranchiseId: string,
  fixtureSeed: string
): MatchConditions {
  const franchise = FRANCHISE_BY_ID[homeFranchiseId];
  const rng = new SeededRNG(`${fixtureSeed}:conditions`);

  const pitchPool: PitchType[] = franchise
    ? [franchise.defaultPitch, franchise.defaultPitch, 'balanced', 'dry', 'batting-friendly']
    : ['balanced'];
  const pitchType = rng.pick(pitchPool);

  const weatherRoll = rng.next();
  let weather: WeatherType = 'Clear';
  if (weatherRoll > 0.88) weather = 'Rain-affected';
  else if (weatherRoll > 0.7) weather = 'Humid';
  else if (weatherRoll > 0.5) weather = 'Cloudy';

  const dayNight = rng.next() > 0.22;
  const dewFactor = dayNight
    ? Number((weather === 'Humid' ? 0.55 + rng.next() * 0.4 : 0.15 + rng.next() * 0.45).toFixed(2))
    : 0;

  return {
    pitchType,
    weather,
    dewFactor,
    dayNight,
    boundaryStraight: franchise?.boundaryDimensions.straight ?? 72,
    boundarySquare: franchise?.boundaryDimensions.square ?? 68,
    pitchWear: Number((0.1 + rng.next() * 0.25).toFixed(2)),
    venue: franchise?.homeStadium ?? 'Neutral Cricket Ground',
  };
}

export interface ConditionMultipliers {
  paceAssistance: number;
  spinAssistance: number;
  swingAssistance: number;
  battingEase: number;
  boundaryRateMod: number;
}

export function evaluateConditionMultipliers(
  conditions: MatchConditions,
  inningsNumber: 1 | 2
): ConditionMultipliers {
  let paceAssistance = 1.0;
  let spinAssistance = 1.0;
  let swingAssistance = 1.0;
  let battingEase = 1.0;

  switch (conditions.pitchType) {
    case 'batting-friendly':
      battingEase = 1.14;
      paceAssistance = 0.92;
      spinAssistance = 0.9;
      break;
    case 'pace-friendly':
      paceAssistance = 1.16;
      battingEase = 0.94;
      break;
    case 'spin-friendly':
      spinAssistance = 1.2;
      battingEase = 0.93;
      break;
    case 'dry':
      spinAssistance = 1.15;
      paceAssistance = 0.95;
      break;
    case 'slow':
      battingEase = 0.9;
      spinAssistance = 1.1;
      paceAssistance = 0.96;
      break;
    case 'green':
      paceAssistance = 1.18;
      swingAssistance = 1.2;
      battingEase = 0.9;
      break;
    default:
      break;
  }

  if (conditions.weather === 'Cloudy') swingAssistance *= 1.16;
  if (conditions.weather === 'Humid') swingAssistance *= 1.12;
  if (conditions.weather === 'Rain-affected') {
    swingAssistance *= 1.14;
    battingEase *= 0.94;
  }

  // Dew in 2nd innings makes gripping the ball harder for spinners & boosts batting
  if (inningsNumber === 2 && conditions.dewFactor > 0.25) {
    spinAssistance *= 1 - conditions.dewFactor * 0.22;
    battingEase *= 1 + conditions.dewFactor * 0.1;
  }

  const avgBoundary = (conditions.boundaryStraight + conditions.boundarySquare) / 2;
  const boundaryRateMod = Math.max(0.84, Math.min(1.18, 72 / avgBoundary));

  return {
    paceAssistance,
    spinAssistance,
    swingAssistance,
    battingEase,
    boundaryRateMod,
  };
}
