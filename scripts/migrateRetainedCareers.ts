import crypto from 'crypto';
import { eq, and, like, or, notInArray } from 'drizzle-orm';
import { getDb, closeDb } from '../server/db/index.js';
import {
  players,
  leagues,
  squads,
  squadPlayers,
  playerSeasonStats,
  matches,
  battingScorecards,
  bowlingScorecards,
} from '../server/db/schema.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';
import { FRANCHISES } from '../shared/franchises.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { DEFAULT_COMPETITION_RULES, type CompetitionRules, type PlayerSummary } from '../shared/types.js';

async function migrate() {
  const db = await getDb();
  const allLeagues = await db.select().from(leagues);
  const allMatches = await db.select().from(matches);

  let migratedLeagues = 0;
  let preservedHistoricalLeagues = 0;
  let removedFakeSquadMemberships = 0;

  for (const league of allLeagues) {
    const leagueMatches = allMatches.filter((m) => m.leagueId === league.id);
    const leagueSquads = await db.select().from(squads).where(eq(squads.leagueId, league.id));
    const rules = (league.rules as CompetitionRules) || DEFAULT_COMPETITION_RULES;

    if (leagueMatches.length === 0) {
      for (const sq of leagueSquads) {
        const existingSp = await db.select().from(squadPlayers).where(eq(squadPlayers.squadId, sq.id));
        removedFakeSquadMemberships += existingSp.filter((sp) => sp.playerId.startsWith('plr-')).length;
        await db.delete(squadPlayers).where(eq(squadPlayers.squadId, sq.id));
      }
      await db.delete(playerSeasonStats).where(eq(playerSeasonStats.leagueId, league.id));

      for (const f of FRANCHISES) {
        const sq = leagueSquads.find((s) => s.franchiseId === f.id);
        if (!sq) continue;
        const fPlayers = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id);
        const summaries: PlayerSummary[] = fPlayers.map((p) => ({
          id: p.id,
          name: p.name,
          nationality: p.nationality,
          isOverseas: p.isOverseas,
          age: p.age,
          role: p.role,
          battingHand: p.battingHand,
          bowlingStyle: p.bowlingStyle,
          battingRating: p.battingRating,
          bowlingRating: p.bowlingRating,
          fieldingRating: p.fieldingRating,
          overallRating: p.overallRating,
          portraitUrl: p.portraitUrl,
          franchiseId: f.id,
          fitness: p.attributes.fitness,
          form: p.attributes.form,
          confidence: p.attributes.confidence,
          attributes: p.attributes,
        }));
        const defaultXI = selectAIPlayingXI(
          summaries,
          f.aiPersonality,
          generateDeterministicConditions(f.id, `${league.id}:init`),
          1,
          rules
        );
        const xiSet = new Set(defaultXI.playerIds);
        await db
          .update(squads)
          .set({
            captainId: defaultXI.captainId,
            viceCaptainId: defaultXI.viceCaptainId,
            wicketkeeperId: defaultXI.wicketkeeperId,
            defaultTactics: defaultXI.tactics as unknown as Record<string, unknown>,
          })
          .where(eq(squads.id, sq.id));

        for (const p of fPlayers) {
          const orderIdx = defaultXI.battingOrder.indexOf(p.id);
          await db.insert(squadPlayers).values({
            id: `sp_${crypto.randomUUID()}`,
            squadId: sq.id,
            playerId: p.id,
            purchasePrice: p.basePrice,
            inPlayingXI: xiSet.has(p.id),
            battingOrder: orderIdx >= 0 ? orderIdx + 1 : 99,
            fitness: p.attributes.fitness,
            form: p.attributes.form,
            confidence: p.attributes.confidence,
          });
          await db.insert(playerSeasonStats).values({
            id: `pss_${crypto.randomUUID()}`,
            leagueId: league.id,
            playerId: p.id,
            franchiseId: f.id,
          });
        }
      }
      migratedLeagues++;
      console.log(`Migrated unplayed league ${league.id} to 184 authentic retained players.`);
    } else {
      preservedHistoricalLeagues++;
      console.log(`Preserved historical league ${league.id} (${leagueMatches.length} matches played).`);
    }
  }

  const spRefs = await db.select({ playerId: squadPlayers.playerId }).from(squadPlayers);
  const batRefs = await db.select({ playerId: battingScorecards.playerId }).from(battingScorecards);
  const bowlRefs = await db.select({ playerId: bowlingScorecards.playerId }).from(bowlingScorecards);
  const keepIds = Array.from(
    new Set([
      ...spRefs.map((r) => r.playerId),
      ...batRefs.map((r) => r.playerId),
      ...bowlRefs.map((r) => r.playerId),
    ])
  );

  const beforeFake = (await db.select().from(players)).filter((p) => p.id.startsWith('plr-')).length;
  const fakeFilter = or(like(players.id, 'plr-%'), like(players.id, 'plr_%'));
  if (keepIds.length > 0) {
    await db.delete(players).where(and(fakeFilter, notInArray(players.id, keepIds)));
  } else {
    await db.delete(players).where(fakeFilter);
  }
  const afterAll = await db.select().from(players);
  const afterFake = afterAll.filter((p) => p.id.startsWith('plr-')).length;

  console.log(`\nMigration summary:`);
  console.log(`  Migrated unplayed leagues: ${migratedLeagues}`);
  console.log(`  Preserved historical leagues: ${preservedHistoricalLeagues}`);
  console.log(`  Removed fake squad memberships: ${removedFakeSquadMemberships}`);
  console.log(`  Fake plr-* master records before: ${beforeFake}, after: ${afterFake} (preserved only for active historical career)`);
  console.log(`  Total master players in DB: ${afterAll.length}`);

  await closeDb();
}

migrate().catch((e) => { console.error(e); process.exit(1); });
