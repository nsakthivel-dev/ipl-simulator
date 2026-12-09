import { eq } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { auctionSquadImports, players } from '../db/schema.js';
import {
  getAllPlayerIntelligence,
  getPlayerIntelligence,
  type PlayerIntelligenceRecord,
} from '../../shared/playerIntelligence.js';

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

let cachedByNormName: Map<string, PlayerIntelligenceRecord> | null = null;

function getIntelByNormalizedName(): Map<string, PlayerIntelligenceRecord> {
  if (cachedByNormName) return cachedByNormName;
  const map = new Map<string, PlayerIntelligenceRecord>();
  for (const rec of Object.values(getAllPlayerIntelligence())) {
    if (rec?.playerName) {
      map.set(normalizeName(rec.playerName), rec);
    }
  }
  cachedByNormName = map;
  return map;
}

export interface AuthoritativeOvrResolution {
  ovr: number | null;
  source: 'auction' | 'intelligence' | 'local';
  intel: PlayerIntelligenceRecord | null;
}

/**
 * Resolves the authoritative OVR for a player.
 * Priority:
 *  1. Explicit verified Auction OVR (1..100) passed during auction import.
 *  2. Verified Player Intelligence dataset matched by externalPlayerId or playerId.
 *  3. Verified Player Intelligence dataset matched by normalized player name.
 */
export function resolveAuthoritativeOvr(params: {
  externalPlayerId?: string | null;
  id?: string | null;
  name: string;
  explicitOvr?: number | null;
}): AuthoritativeOvrResolution {
  const intel =
    getPlayerIntelligence(params.externalPlayerId) ||
    getPlayerIntelligence(params.id) ||
    getIntelByNormalizedName().get(normalizeName(params.name)) ||
    null;

  if (
    typeof params.explicitOvr === 'number' &&
    Number.isFinite(params.explicitOvr) &&
    params.explicitOvr >= 1 &&
    params.explicitOvr <= 100
  ) {
    return {
      ovr: Math.round(params.explicitOvr),
      source: 'auction',
      intel,
    };
  }

  if (intel && typeof intel.ovr === 'number' && intel.ovr >= 1 && intel.ovr <= 100) {
    return {
      ovr: Math.round(intel.ovr),
      source: 'intelligence',
      intel,
    };
  }

  return {
    ovr: null,
    source: 'local',
    intel: null,
  };
}

export interface OvrMigrationChange {
  playerId: string;
  externalPlayerId: string | null;
  name: string;
  previousOvr: number;
  updatedOvr: number;
  source: 'auction' | 'intelligence';
}

export interface OvrMigrationReport {
  dryRun: boolean;
  totalChecked: number;
  updatedCount: number;
  unchangedCount: number;
  unmatchedCount: number;
  changes: OvrMigrationChange[];
}

/**
 * Idempotently synchronizes `players.overallRating` across the entire IPLGame database
 * using stored auction-import OVRs and the verified 498-player intelligence dataset.
 * Never alters leagues, squads, prices, scores, wickets, or match deliveries.
 */
export async function syncAllPlayerOvrsFromIntelligence(
  options: { dryRun?: boolean } = {}
): Promise<OvrMigrationReport> {
  const dryRun = Boolean(options.dryRun);
  const db = await getDb();

  const allPlayers = await db.select().from(players);
  const importRows = await db.select().from(auctionSquadImports);

  const auctionOvrByPlayerId = new Map<string, number>();
  for (const imp of importRows) {
    const raw = imp.originalSourceData as Record<string, unknown> | null;
    const rawOvr = raw && typeof raw.ovr === 'number' ? raw.ovr : null;
    if (rawOvr !== null && Number.isFinite(rawOvr) && rawOvr >= 1 && rawOvr <= 100) {
      auctionOvrByPlayerId.set(imp.playerId, Math.round(rawOvr));
    }
  }

  const changes: OvrMigrationChange[] = [];
  let unchangedCount = 0;
  let unmatchedCount = 0;

  for (const pl of allPlayers) {
    const explicitOvr = auctionOvrByPlayerId.get(pl.id) ?? null;
    const resolved = resolveAuthoritativeOvr({
      externalPlayerId: pl.externalPlayerId,
      id: pl.id,
      name: pl.name,
      explicitOvr,
    });

    if (resolved.ovr === null || resolved.source === 'local') {
      unmatchedCount++;
      continue;
    }

    if (pl.overallRating === resolved.ovr) {
      unchangedCount++;
      continue;
    }

    changes.push({
      playerId: pl.id,
      externalPlayerId: pl.externalPlayerId,
      name: pl.name,
      previousOvr: pl.overallRating,
      updatedOvr: resolved.ovr,
      source: resolved.source,
    });

    if (!dryRun) {
      await db
        .update(players)
        .set({ overallRating: resolved.ovr })
        .where(eq(players.id, pl.id));
    }
  }

  return {
    dryRun,
    totalChecked: allPlayers.length,
    updatedCount: changes.length,
    unchangedCount,
    unmatchedCount,
    changes,
  };
}
