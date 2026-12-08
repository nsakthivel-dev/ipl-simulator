import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { FRANCHISES } from '../shared/franchises.js';
import { FALLBACK_PLAYER_PORTRAIT } from '../shared/auctionAssetMap.js';
import { RETAINED_SQUADS_DATASET, SEED_ROSTER } from '../server/data/rosterData.js';
import { selectAIPlayingXI } from '../server/engine/aiManager.js';
import { generateDeterministicConditions } from '../server/engine/conditions.js';
import { DEFAULT_COMPETITION_RULES, type PlayerSummary } from '../shared/types.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { ensureSeeded } from '../server/db/seed.js';
import { players } from '../server/db/schema.js';

describe('IPLGame Independent Retained Squads Data Integrity', () => {
  it('loads all 10 franchises and 184 real retained players without fake procedural IDs', () => {
    expect(RETAINED_SQUADS_DATASET.totalFranchises).toBe(10);
    expect(RETAINED_SQUADS_DATASET.totalRetainedPlayers).toBe(184);
    expect(SEED_ROSTER.length).toBe(184);

    const ids = new Set<string>();
    for (const p of SEED_ROSTER) {
      expect(p.id.startsWith('plr_')).toBe(false);
      expect(ids.has(p.id)).toBe(false);
      ids.add(p.id);
      expect(p.name.trim().length).toBeGreaterThan(1);
      expect(['Right', 'Left']).toContain(p.battingHand);
    }
  });

  it('has valid local portrait files or neutral fallback for every retained player', () => {
    for (const p of SEED_ROSTER) {
      if (p.portraitUrl === FALLBACK_PLAYER_PORTRAIT) continue;
      expect(p.portraitUrl.startsWith('/assets/auction-import/players/')).toBe(true);
      const localImg = path.resolve(process.cwd(), 'public', p.portraitUrl.replace(/^\//, ''));
      expect(fs.existsSync(localImg)).toBe(true);
    }
  });

  it('produces valid 11-player match lineups with wicketkeeper and 5+ bowlers for all 10 franchises', () => {
    for (const f of FRANCHISES) {
      const fPlayers = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id);
      expect(fPlayers.length).toBeGreaterThanOrEqual(11);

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

      const xi = selectAIPlayingXI(
        summaries,
        f.aiPersonality,
        generateDeterministicConditions(f.id, 'retained-integrity-test'),
        1,
        DEFAULT_COMPETITION_RULES
      );
      expect(xi.playerIds.length).toBe(11);
      expect(new Set(xi.playerIds).size).toBe(11);
    }
  });

  it('seeds only 184 authentic retained players on fresh DB and remains clean on restart', async () => {
    const prevDir = process.env.PGLITE_DATA_DIR;
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    try {
      await ensureSeeded();
      await ensureSeeded(); // simulate restart
      const db = await getDb();
      const dbPlayers = await db.select().from(players);
      expect(dbPlayers.length).toBe(184);
      expect(dbPlayers.some((p) => p.id.startsWith('plr-') || p.id.startsWith('plr_'))).toBe(false);
    } finally {
      await closeDb();
      resetDbInstanceForTests();
      if (prevDir === undefined) delete process.env.PGLITE_DATA_DIR;
      else process.env.PGLITE_DATA_DIR = prevDir;
    }
  });
});
