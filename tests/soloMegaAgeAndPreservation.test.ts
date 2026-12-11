import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import {
  auctionGameIntegrations,
  auctionSquadImports,
  leagueParticipants,
  leagues,
  players,
  squadPlayers,
  squads,
} from '../server/db/schema.js';
import { FRANCHISES, FRANCHISE_BY_ID } from '../shared/franchises.js';

const API_KEY = process.env.AUCTION_IMPORT_API_KEY || 'dev-auction-import-secret-key';
const TARGET_SESSION_ID = 'solo_1797011457487_w8q6ui';

function buildMegaSoloPayload() {
  const franchises = FRANCHISES.map((f, fIdx) => {
    const count = f.code === 'CHE' ? 23 : f.code === 'DEL' ? 21 : 20;
    const squad = Array.from({ length: count }, (_, idx) => {
      // DEL players.0 = Anil Kumble (age 56, the exact failing player in the screenshot)
      if (f.code === 'DEL' && idx === 0) {
        return {
          id: 'anil-kumble',
          name: 'Anil Kumble',
          role: 'Bowler',
          secondaryRole: null,
          nationality: 'India',
          isOverseas: false,
          priceCr: 5.6,
          purchaseType: 'PURCHASED' as const,
          battingHand: 'Right-Handed',
          bowlingStyle: 'Right-arm Leg Break',
          bowlingArm: 'Right-Arm',
          age: 56,
          ovr: 84,
          isLegend: false,
        };
      }
      // DEL players.1 = Sunil Joshi (age 56)
      if (f.code === 'DEL' && idx === 1) {
        return {
          id: 'sunil-joshi',
          name: 'Sunil Joshi',
          role: 'Bowler',
          secondaryRole: null,
          nationality: 'India',
          isOverseas: false,
          priceCr: 1.5,
          purchaseType: 'PURCHASED' as const,
          battingHand: 'Left-Handed',
          bowlingStyle: 'Left-arm Orthodox',
          bowlingArm: 'Left-Arm',
          age: 56,
          ovr: 76,
          isLegend: false,
        };
      }
      // CHE players.0 = Legend with missing optional battingHand/age
      if (f.code === 'CHE' && idx === 0) {
        return {
          id: 'legend-ms-dhoni-test',
          name: 'MS Dhoni',
          role: 'Wicketkeeper',
          nationality: 'India',
          isOverseas: false,
          priceCr: 14.5,
          purchaseType: 'PURCHASED' as const,
          battingHand: null,
          bowlingStyle: null,
          age: null,
          ovr: 94,
          isLegend: true,
        };
      }

      const role =
        idx === 0 || (f.code === 'DEL' && idx === 2)
          ? 'Wicketkeeper'
          : idx < 6
            ? 'Batter'
            : idx < 10
              ? 'All-Rounder'
              : 'Bowler';
      return {
        id: `${f.code.toLowerCase()}-mega-${idx}`,
        name: `${f.code} Mega Player ${idx + 1}`,
        role,
        nationality: idx < 4 ? 'Australia' : 'India',
        isOverseas: idx < 4,
        priceCr: 2.5 + (idx % 5) * 0.5,
        purchaseType: 'PURCHASED' as const,
        battingHand: idx % 2 === 0 ? 'Right-Handed' : 'Left-Handed',
        bowlingStyle: idx >= 6 ? 'Right-arm Fast-Medium' : 'None',
        age: 22 + ((fIdx + idx) % 14),
        ovr: 76 + (idx % 12),
        isLegend: idx < 2,
      };
    });

    const spent = Number(squad.reduce((s, p) => s + p.priceCr, 0).toFixed(2));
    return {
      franchiseCode: f.code,
      name: f.name,
      purseTotalCr: 130,
      purseSpentCr: spent,
      purseRemainingCr: Number((130 - spent).toFixed(2)),
      squadSize: squad.length,
      overseasCount: squad.filter((p) => p.isOverseas).length,
      players: squad,
    };
  });

  return {
    auctionRoomId: TARGET_SESSION_ID,
    auctionResultId: TARGET_SESSION_ID,
    snapshotId: TARGET_SESSION_ID,
    roomCode: 'W8Q6UI',
    seasonName: 'TATA IPL 2027',
    leagueName: 'IPL 2027 — Mega Auction League',
    auctionType: 'mega' as const,
    auctionMode: 'solo' as const,
    selectedHumanFranchise: 'CHE',
    hostUserId: 'solo-user',
    participants: [
      {
        auctionUserId: 'solo-user',
        displayName: 'Solo Captain',
        franchiseCode: 'CHE',
        isHost: true,
      },
    ],
    bots: FRANCHISES.filter((f) => f.code !== 'CHE').map((f) => ({ franchiseCode: f.code })),
    franchises,
  };
}

describe('Solo Mega Auction -> IPL Simulator (Age > 55 & Exact Preservation)', () => {
  let app: any;
  let cookie = '';

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const regRes = await request(app).post('/api/auth/register').send({
      email: 'solocaptain@test.local',
      username: 'solocaptain',
      displayName: 'Solo Captain',
      password: 'Password123!',
    });
    const setCookie = regRes.headers['set-cookie'];
    cookie = Array.isArray(setCookie) ? setCookie[0].split(';')[0] : '';
  });

  afterAll(async () => {
    await closeDb();
  });

  it('accepts age 56 (Anil Kumble / Sunil Joshi), preserves all 10 squads & prices, and creates idempotent league', async () => {
    const payload = buildMegaSoloPayload();

    // 1. Store pending handoff
    const handoffRes = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(payload);

    expect(handoffRes.status).toBe(201);
    expect(handoffRes.body.ok).toBe(true);
    expect(handoffRes.body.pendingToken).toBeTruthy();

    const pendingToken = handoffRes.body.pendingToken as string;

    // 2. Create league as authenticated human user
    const createRes = await request(app)
      .post(`/api/auction/pending-handoff/${pendingToken}/create-league`)
      .set('Cookie', cookie)
      .send({});

    if (createRes.status !== 201) {
      throw new Error(`create-league failed (${createRes.status}): ${JSON.stringify(createRes.body)}`);
    }
    expect(createRes.status).toBe(201);
    expect(createRes.body.ok).toBe(true);
    const leagueId = createRes.body.leagueId as string;

    // 3. Verify persisted league, participants, squads, players, and prices in DB
    const db = await getDb();
    const [leagueRow] = await db.select().from(leagues).where(eq(leagues.id, leagueId));
    expect(leagueRow).toBeTruthy();
    expect(leagueRow.mode).toBe('single_player');
    const [integRow] = await db
      .select()
      .from(auctionGameIntegrations)
      .where(eq(auctionGameIntegrations.auctionRoomId, TARGET_SESSION_ID));
    expect(integRow).toBeTruthy();
    expect(integRow.cricketLeagueId).toBe(leagueId);

    const participantRows = await db
      .select()
      .from(leagueParticipants)
      .where(eq(leagueParticipants.leagueId, leagueId));
    expect(participantRows).toHaveLength(10);

    const humanPart = participantRows.find((p) => !p.isAI);
    expect(humanPart).toBeTruthy();
    expect(FRANCHISE_BY_ID[humanPart!.franchiseId]?.code).toBe('CHE');
    expect(participantRows.filter((p) => p.isAI)).toHaveLength(9);

    const squadRows = await db.select().from(squads).where(eq(squads.leagueId, leagueId));
    expect(squadRows).toHaveLength(10);

    const spRows = await db
      .select()
      .from(squadPlayers)
      .where(eq(squadPlayers.leagueId, leagueId));
    const expectedTotalPlayers = payload.franchises.reduce((s, f) => s + f.players.length, 0);
    expect(spRows).toHaveLength(expectedTotalPlayers);

    // Check exact squad sizes per franchise
    const sqByFranchiseCode = new Map(
      squadRows.map((sq) => [FRANCHISE_BY_ID[sq.franchiseId]?.code, sq.id])
    );
    for (const fData of payload.franchises) {
      const sqId = sqByFranchiseCode.get(fData.franchiseCode);
      expect(sqId).toBeTruthy();
      const members = spRows.filter((sp) => sp.squadId === sqId);
      expect(members).toHaveLength(fData.players.length);
    }

    // Verify Anil Kumble & Sunil Joshi age=56 preserved without clamping to 55
    const [kumbleRow] = await db
      .select()
      .from(players)
      .where(eq(players.externalPlayerId, 'anil-kumble'));
    expect(kumbleRow).toBeTruthy();
    expect(kumbleRow.age).toBe(56);

    const [joshiRow] = await db
      .select()
      .from(players)
      .where(eq(players.externalPlayerId, 'sunil-joshi'));
    expect(joshiRow).toBeTruthy();
    expect(joshiRow.age).toBe(56);

    // Verify exact purchase price for Anil Kumble (5.6 Cr = 560 Lakh) in DEL squad
    const delSqId = sqByFranchiseCode.get('DEL');
    const kumbleSp = spRows.find(
      (sp) => sp.squadId === delSqId && sp.playerId === kumbleRow.id
    );
    expect(kumbleSp?.purchasePrice).toBe(560);

    // Verify no duplicate externalPlayerIds in auctionSquadImports
    const importRows = await db
      .select()
      .from(auctionSquadImports)
      .where(eq(auctionSquadImports.auctionResultId, TARGET_SESSION_ID));
    expect(importRows).toHaveLength(expectedTotalPlayers);
    const importedExtIds = new Set(importRows.map((r) => r.externalPlayerId));
    expect(importedExtIds.size).toBe(expectedTotalPlayers);

    // 4. Verify idempotency on repeated launch / handoff
    const retryHandoff = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(payload);
    expect(retryHandoff.status).toBe(200);
    expect(retryHandoff.body.alreadyCreated).toBe(true);
    expect(retryHandoff.body.leagueId).toBe(leagueId);

    const retryCreate = await request(app)
      .post(`/api/auction/pending-handoff/${pendingToken}/create-league`)
      .set('Cookie', cookie)
      .send({});
    expect(retryCreate.status).toBe(200);
    expect(retryCreate.body.idempotent).toBe(true);
    expect(retryCreate.body.leagueId).toBe(leagueId);
  });

  it('rejects invalid non-finite or out-of-range age and duplicate player assignments with clear errors', async () => {
    const badAgePayload = buildMegaSoloPayload();
    badAgePayload.auctionRoomId = 'solo_bad_age_test';
    (badAgePayload.franchises[1].players[0] as any).age = 150;

    const res1 = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(badAgePayload);
    expect(res1.status).toBe(400);
    expect(res1.body.error).toContain('franchises.1.players.0.age');

    const dupPayload = buildMegaSoloPayload();
    dupPayload.auctionRoomId = 'solo_dup_player_test';
    dupPayload.franchises[0].players[1].id = 'anil-kumble';
    const res2 = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(dupPayload);
    expect(res2.status).toBe(400);
    expect(res2.body.error).toContain('Duplicate player assignment');
  });
});
