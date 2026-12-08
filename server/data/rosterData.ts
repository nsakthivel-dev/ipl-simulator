import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { BattingHand, BowlingStyle, PlayerAttributes, PlayerRole } from '../../shared/types.js';

export interface SeedPlayer {
  id: string;
  externalPlayerId: string;
  name: string;
  nationality: string;
  isOverseas: boolean;
  age: number;
  role: PlayerRole;
  battingHand: BattingHand;
  bowlingStyle: BowlingStyle;
  defaultFranchiseId: string;
  portraitUrl: string;
  battingRating: number;
  bowlingRating: number;
  fieldingRating: number;
  overallRating: number;
  basePrice: number;
  attributes: PlayerAttributes;
}

interface RetainedSquadsFile {
  datasetVersion: string;
  generatedAt: string;
  totalFranchises: number;
  totalRetainedPlayers: number;
  franchises: Array<{
    franchiseId: string;
    franchiseCode: string;
    name: string;
    retainedCount: number;
    overseasCount: number;
    players: SeedPlayer[];
  }>;
}

function loadRetainedSquads(): RetainedSquadsFile {
  const candidates = [
    path.resolve(process.cwd(), 'server', 'data', 'retained-squads.json'),
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'retained-squads.json'),
    path.resolve(process.cwd(), '..', 'server', 'data', 'retained-squads.json'),
  ];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      const raw = fs.readFileSync(candidate, 'utf-8');
      return JSON.parse(raw) as RetainedSquadsFile;
    }
  }

  throw new Error(
    `Self-contained retained-squads.json not found. Checked: ${candidates.join(', ')}`
  );
}

export const RETAINED_SQUADS_DATASET: RetainedSquadsFile = loadRetainedSquads();

export const SEED_ROSTER: SeedPlayer[] = RETAINED_SQUADS_DATASET.franchises.flatMap((f) =>
  f.players.map((p) => ({
    id: p.id,
    externalPlayerId: p.externalPlayerId,
    name: p.name,
    nationality: p.nationality,
    isOverseas: p.isOverseas,
    age: p.age,
    role: p.role,
    battingHand: p.battingHand,
    bowlingStyle: p.bowlingStyle,
    defaultFranchiseId: p.defaultFranchiseId,
    portraitUrl: p.portraitUrl,
    battingRating: p.battingRating,
    bowlingRating: p.bowlingRating,
    fieldingRating: p.fieldingRating,
    overallRating: p.overallRating,
    basePrice: p.basePrice,
    attributes: p.attributes,
  }))
);
