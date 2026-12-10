import crypto from 'crypto';
import { eq, and } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import {
  auctionImports,
  players,
  playerAttributes,
  squads,
  squadPlayers,
  playerSeasonStats,
} from '../db/schema.js';
import { FRANCHISES, FRANCHISE_BY_CODE } from '../../shared/franchises.js';
import { SEED_ROSTER } from '../data/rosterData.js';
import type { AuctionImportPayload } from '../../shared/types.js';

const auctionSchema = z.object({
  auctionId: z.string().min(3).max(80),
  seasonName: z.string().min(2).max(80),
  exportedAt: z.string(),
  squads: z.array(
    z.object({
      franchiseCode: z.string().min(2).max(5),
      players: z.array(
        z.object({
          externalPlayerId: z.string().min(1),
          name: z.string().min(2),
          nationality: z.string().min(2),
          age: z.number().int().min(16).max(48),
          role: z.string().min(2),
          battingHand: z.enum(['Right', 'Left']),
          bowlingStyle: z.string().min(2),
          purchasePrice: z.number().min(0),
          portraitUrl: z.string().optional(),
        })
      ),
    })
  ),
});

export function generateSampleAuctionPayload(auctionId = `AUC-2026-DEMO-${Date.now()}`): AuctionImportPayload {
  return {
    auctionId,
    seasonName: 'IPL Mega Auction 2026',
    exportedAt: new Date().toISOString(),
    squads: FRANCHISES.map((f) => {
      const fPlayers = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id);
      return {
        franchiseCode: f.code,
        players: fPlayers.map((p) => ({
          externalPlayerId: p.externalPlayerId,
          name: p.name,
          nationality: p.nationality,
          age: p.age,
          role: p.role,
          battingHand: p.battingHand,
          bowlingStyle: p.bowlingStyle,
          purchasePrice: p.basePrice,
          portraitUrl: p.portraitUrl,
        })),
      };
    }),
  };
}

export async function previewAndStoreAuctionImport(raw: unknown, userId?: string) {
  const parsed = auctionSchema.safeParse(raw);
  if (!parsed.success) {
    throw new Error(`Invalid auction payload: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
  }

  const payload = parsed.data;
  const db = await getDb();

  const existing = await db
    .select()
    .from(auctionImports)
    .where(eq(auctionImports.auctionId, payload.auctionId));
  if (existing[0]) {
    throw new Error(`Duplicate auction import: ${payload.auctionId} has already been imported.`);
  }

  const masterPlayers = await db.select().from(players);
  const byExtId = new Map(masterPlayers.filter((p) => p.externalPlayerId).map((p) => [p.externalPlayerId!, p]));

  const errors: string[] = [];
  const warnings: string[] = [];
  let mappedCount = 0;
  let newCount = 0;

  for (const sq of payload.squads) {
    const f = FRANCHISE_BY_CODE[sq.franchiseCode];
    if (!f) {
      errors.push(`Unknown franchise code: ${sq.franchiseCode}`);
      continue;
    }
    if (sq.players.length > 25) {
      errors.push(`${sq.franchiseCode} has ${sq.players.length} players (max 25).`);
    }
    const overseas = sq.players.filter((p) => p.nationality.toLowerCase() !== 'india').length;
    if (overseas > 8) {
      errors.push(`${sq.franchiseCode} has ${overseas} overseas players (max 8).`);
    }
    for (const pl of sq.players) {
      if (byExtId.has(pl.externalPlayerId)) {
        mappedCount += 1;
      } else {
        newCount += 1;
        warnings.push(`New external player ${pl.externalPlayerId} (${pl.name}) will be created on confirm.`);
      }
    }
  }

  const report = {
    valid: errors.length === 0,
    errors,
    warnings: warnings.slice(0, 20),
    totalSquads: payload.squads.length,
    mappedPlayers: mappedCount,
    newPlayers: newCount,
  };

  const id = `aimp_${crypto.randomUUID()}`;
  await db.insert(auctionImports).values({
    id,
    auctionId: payload.auctionId,
    seasonName: payload.seasonName,
    status: 'pending',
    rawPayload: payload as unknown as Record<string, unknown>,
    validationReport: report,
    createdByUserId: userId ?? null,
  });

  return { id, auctionId: payload.auctionId, status: 'pending', report };
}

export async function confirmAuctionImport(auctionId: string, targetLeagueId: string) {
  const db = await getDb();
  const rows = await db.select().from(auctionImports).where(eq(auctionImports.auctionId, auctionId));
  const imp = rows[0];
  if (!imp) throw new Error('Auction import not found');
  if (imp.status === 'confirmed') throw new Error('Auction import already confirmed');

  const report = imp.validationReport as { valid: boolean; errors: string[] };
  if (!report.valid) {
    throw new Error(`Cannot confirm invalid auction import: ${report.errors.join('; ')}`);
  }

  const payload = imp.rawPayload as unknown as AuctionImportPayload;
  const masterPlayers = await db.select().from(players);
  const byExtId = new Map(masterPlayers.filter((p) => p.externalPlayerId).map((p) => [p.externalPlayerId!, p]));

  for (const sqData of payload.squads) {
    const f = FRANCHISE_BY_CODE[sqData.franchiseCode];
    if (!f) continue;

    const sqRows = await db
      .select()
      .from(squads)
      .where(and(eq(squads.leagueId, targetLeagueId), eq(squads.franchiseId, f.id)));
    const targetSquad = sqRows[0];
    if (!targetSquad) continue;

    await db.delete(squadPlayers).where(eq(squadPlayers.squadId, targetSquad.id));

    for (let idx = 0; idx < sqData.players.length; idx++) {
      const pl = sqData.players[idx];
      let master = byExtId.get(pl.externalPlayerId);
      if (!master) {
        const newId = `plr-imp-${crypto.randomBytes(4).toString('hex')}`;
        const isOverseas = pl.nationality.toLowerCase() !== 'india';
        await db.insert(players).values({
          id: newId,
          externalPlayerId: pl.externalPlayerId,
          name: pl.name,
          nationality: pl.nationality,
          isOverseas,
          age: pl.age,
          role: pl.role,
          battingHand: pl.battingHand,
          bowlingStyle: pl.bowlingStyle,
          defaultFranchiseId: f.id,
          portraitUrl: pl.portraitUrl || '/assets/icons/avatar-default.svg',
          battingRating: 72,
          bowlingRating: pl.bowlingStyle === 'None' ? 22 : 70,
          fieldingRating: 72,
          overallRating: 73,
          basePrice: pl.purchasePrice,
        });
        await db.insert(playerAttributes).values({
          playerId: newId,
          battingTechnique: 72, power: 72, timing: 72, againstPace: 72, againstSpin: 72,
          runningBetweenWickets: 72, boundaryAbility: 72, finishingAbility: 70, composure: 72,
          pace: pl.bowlingStyle.includes('Fast') ? 74 : 25,
          swing: 68, seam: 68,
          spin: pl.bowlingStyle.includes('break') || pl.bowlingStyle.includes('Orthodox') ? 74 : 25,
          control: 70, accuracy: 70, variations: 68, yorkerSkill: 68, slowerBallSkill: 68, deathOverSkill: 68,
          catching: 72, groundFielding: 72, throwing: 72, reflexes: 72,
          fitness: 92, stamina: 88, confidence: 75, form: 72, pressureHandling: 72,
        });
        master = (await db.select().from(players).where(eq(players.id, newId)))[0];
        byExtId.set(pl.externalPlayerId, master);
      }

      const [masterAttr] = await db
        .select()
        .from(playerAttributes)
        .where(eq(playerAttributes.playerId, master.id));
      const { playerId: _omit, ...attrSnapshot } = (masterAttr || {}) as unknown as Record<string, number> & { playerId?: string };

      await db.insert(squadPlayers).values({
        id: `sp_${crypto.randomUUID()}`,
        squadId: targetSquad.id,
        leagueId: targetLeagueId,
        seasonName: payload.seasonName,
        playerId: master.id,
        purchasePrice: pl.purchasePrice,
        currentOvr: master.overallRating,
        battingRating: master.battingRating,
        bowlingRating: master.bowlingRating,
        fieldingRating: master.fieldingRating,
        morale: 75,
        instanceAttributes: Object.keys(attrSnapshot).length > 0 ? attrSnapshot : null,
        inPlayingXI: idx < 11,
        battingOrder: idx < 11 ? idx + 1 : 99,
        fitness: 94,
        form: 72,
        confidence: 76,
      });

      await db
        .insert(playerSeasonStats)
        .values({
          id: `pss_${crypto.randomUUID()}`,
          leagueId: targetLeagueId,
          playerId: master.id,
          franchiseId: f.id,
        })
        .onConflictDoNothing();
    }
  }

  await db
    .update(auctionImports)
    .set({ status: 'confirmed', targetLeagueId, confirmedAt: new Date() })
    .where(eq(auctionImports.id, imp.id));

  return { ok: true, auctionId, targetLeagueId };
}
