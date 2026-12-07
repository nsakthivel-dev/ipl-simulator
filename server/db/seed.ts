import { getDb } from './index.js';
import { initializeDatabase } from './init.js';
import { franchises, franchiseBranding, players, playerAttributes, users } from './schema.js';
import { FRANCHISES } from '../../shared/franchises.js';
import { SEED_ROSTER } from '../data/rosterData.js';
import { count, eq } from 'drizzle-orm';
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

  const existingPlayers = await db.select({ value: count() }).from(players);
  if (Number(existingPlayers[0]?.value ?? 0) === 0) {
    for (const p of SEED_ROSTER) {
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
          overallRating: p.overallRating,
          basePrice: p.basePrice,
        })
        .onConflictDoNothing();

      await db
        .insert(playerAttributes)
        .values({
          playerId: p.id,
          ...p.attributes,
        })
        .onConflictDoNothing();
    }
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
