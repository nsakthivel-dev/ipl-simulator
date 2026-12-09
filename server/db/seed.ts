import { count, eq, like, or, and, notInArray } from 'drizzle-orm';
import { getDb } from './index.js';
import { initializeDatabase } from './init.js';
import { franchises, franchiseBranding, players, playerAttributes, squadPlayers, users } from './schema.js';
import { FRANCHISES } from '../../shared/franchises.js';
import { SEED_ROSTER } from '../data/rosterData.js';
import {
  resolveAuthoritativeOvr,
  syncAllPlayerOvrsFromIntelligence,
} from '../services/ovrSyncService.js';
import bcrypt from 'bcryptjs';

export async function ensureSeeded(): Promise<void> {
  await initializeDatabase();
  const db = await getDb();

  const existingFranchises = await db.select({ value: count() }).from(franchises);
  if (Number(existingFranchises[0]?.value ?? 0) === 0) {
    for (const f of FRANCHISES) {
      await db
        .insert(franchises)
        .values({
          id: f.id,
          code: f.code,
          name: f.name,
          shortName: f.shortName,
          city: f.city,
          motto: f.motto,
          mascotName: f.mascotName,
          homeStadium: f.homeStadium,
          defaultPitch: f.defaultPitch,
          boundaryStraight: f.boundaryDimensions.straight,
          boundarySquare: f.boundaryDimensions.square,
          aiPersonality: f.aiPersonality,
        })
        .onConflictDoNothing();

      await db
        .insert(franchiseBranding)
        .values({
          franchiseId: f.id,
          primaryColor: f.primaryColor,
          secondaryColor: f.secondaryColor,
          accentColor: f.accentColor,
          logoUrl: f.assets.logo,
          mascotUrl: f.assets.mascot,
          jerseyUrl: f.assets.jersey,
          bannerUrl: f.assets.banner,
          backgroundUrl: f.assets.background,
        })
        .onConflictDoNothing();
    }
  }

  // Ensure all real retained players from SEED_ROSTER are present and up to date
  for (const p of SEED_ROSTER) {
    const authoritativeOvr =
      resolveAuthoritativeOvr({
        externalPlayerId: p.externalPlayerId,
        id: p.id,
        name: p.name,
      }).ovr ?? p.overallRating;

    await db
      .insert(players)
      .values({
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
        overallRating: authoritativeOvr,
        basePrice: p.basePrice,
      })
      .onConflictDoUpdate({
        target: players.id,
        set: {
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
          overallRating: authoritativeOvr,
          basePrice: p.basePrice,
        },
      });

    await db
      .insert(playerAttributes)
      .values({
        playerId: p.id,
        ...p.attributes,
      })
      .onConflictDoUpdate({
        target: playerAttributes.playerId,
        set: {
          ...p.attributes,
        },
      });
  }

  // Remove any unreferenced legacy procedural fake players (plr-* or plr_*)
  const referencedRows = await db.select({ playerId: squadPlayers.playerId }).from(squadPlayers);
  const referencedIds = Array.from(new Set(referencedRows.map((r) => r.playerId)));
  const fakeFilter = or(like(players.id, 'plr-%'), like(players.id, 'plr_%'));
  if (referencedIds.length > 0) {
    await db
      .delete(players)
      .where(and(fakeFilter, notInArray(players.id, referencedIds)));
  } else {
    await db.delete(players).where(fakeFilter);
  }

  // Seed a ready-to-use demo manager account if it doesn't exist
  const existingDemo = await db.select({ id: users.id }).from(users).where(eq(users.username, 'demo'));
  if (existingDemo.length === 0) {
    const passwordHash = await bcrypt.hash('password123', 10);
    await db
      .insert(users)
      .values({
        id: 'usr_demo_captain',
        email: 'demo@ipl.game',
        username: 'demo',
        displayName: 'Coach Demo',
        passwordHash,
      })
      .onConflictDoNothing();
  }

  // Synchronize all existing master & auction-imported player OVRs without altering squads or matches
  await syncAllPlayerOvrsFromIntelligence();
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed.ts')) {
  ensureSeeded()
    .then(() => {
      console.log('Database seeded successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
