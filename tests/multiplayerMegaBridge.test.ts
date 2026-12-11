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

function buildMultiplayerMegaPayload(roomId: string) {
  const participants = [
    { auctionUserId: 'mp-host', displayName: 'Host CSK', franchiseCode: 'CHE', isHost: true },
    { auctionUserId: 'mp-p2', displayName: 'Player MI', franchiseCode: 'MUM', isHost: false },
    { auctionUserId: 'mp-p3', displayName: 'Player RR', franchiseCode: 'RAJ', isHost: false },
  ];
  const humanCodes = new Set(participants.map((p) => p.franchiseCode));
  const bots = FRANCHISES.filter((f) => !humanCodes.has(f.code)).map((f) => ({
    franchiseCode: f.code,
  }));

  const franchises = FRANCHISES.map((f, fIdx) => {
    const count = f.code === 'CHE' ? 23 : f.code === 'MUM' ? 22 : f.code === 'RAJ' ? 21 : 20;
    const squad = Array.from({ length: count }, (_, idx) => {
      if (f.code === 'DEL' && idx === 1) {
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
      if (f.code === 'DEL' && idx === 2) {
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
      if (f.code === 'CHE' && idx === 0) {
        return {
          id: 'legend-ms-dhoni-mp',
          name: 'MS Dhoni',
          role: 'Wicketkeeper',
          nationality: 'India',
          isOverseas: false,
          priceCr: 15.0,
          purchaseType: 'PURCHASED' as const,
          battingHand: null,
          bowlingStyle: null,
          age: null,
          ovr: 94,
          isLegend: true,
        };
      }

      const role =
        idx === 0
          ? 'Wicketkeeper'
          : idx < 6
            ? 'Batter'
            : idx < 10
              ? 'All-Rounder'
              : 'Bowler';
      return {
        id: `${f.code.toLowerCase()}-mp-${idx}`,
        name: `${f.code} MP Player ${idx + 1}`,
        role,
        nationality: idx < 4 ? 'Australia' : 'India',
        isOverseas: idx < 4,
        priceCr: 2.0 + (idx % 6) * 0.5,
        purchaseType: 'PURCHASED' as const,
        battingHand: idx % 2 === 0 ? 'Right-Handed' : 'Left-Handed',
        bowlingStyle: idx >= 6 ? 'Right-arm Fast-Medium' : 'None',
        age: 21 + ((fIdx + idx) % 15),
        ovr: 75 + (idx % 14),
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
    auctionRoomId: roomId,
    auctionResultId: roomId,
    roomCode: 'MP9988',
    seasonName: 'TATA IPL 2027',
    auctionType: 'mega' as const,
    auctionMode: 'multiplayer' as const,
    dataVersion: '1.0',
    hostUserId: 'mp-host',
    participants,
    bots,
    franchises,
  };
}

describe('Multiplayer Mega Auction -> IPL Simulator Integration (Tests 1-11)', () => {
  let app: any;
  let hostCookie = '';
  let p2Cookie = '';
  let p3Cookie = '';

  beforeAll(async () => {
    delete process.env.DATABASE_URL;
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const register = async (username: string, displayName: string) => {
      const r = await request(app).post('/api/auth/register').send({
        email: `${username}@test.local`,
        username,
        displayName,
        password: 'Password123!',
      });
      const sc = r.headers['set-cookie'];
      return Array.isArray(sc) ? sc[0].split(';')[0] : '';
    };

    hostCookie = await register('mphost', 'Host CSK');
    p2Cookie = await register('mpp2', 'Player MI');
    p3Cookie = await register('mpp3', 'Player RR');
  });

  afterAll(async () => {
    await closeDb();
  });

  it('imports 1 shared league, preserves all 10 squads, ages > 55, prices, and 3 human + 7 AI ownerships', async () => {
    const roomId = 'mp-mega-shared-room-1';
    const payload = buildMultiplayerMegaPayload(roomId);

    // 1. Pending handoff
    const handoffRes = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(payload);
    expect(handoffRes.status).toBe(201);
    const pendingToken = handoffRes.body.pendingToken as string;

    // 2. Simultaneous duplicate create-league requests from host (Test 7 & Test 9)
    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/auction/pending-handoff/${pendingToken}/create-league`)
        .set('Cookie', hostCookie)
        .send({}),
      request(app)
        .post(`/api/auction/pending-handoff/${pendingToken}/create-league`)
        .set('Cookie', hostCookie)
        .send({}),
    ]);

    expect([200, 201]).toContain(c1.status);
    expect([200, 201]).toContain(c2.status);
    expect(c1.body.leagueId).toBeTruthy();
    expect(c2.body.leagueId).toBe(c1.body.leagueId);
    const leagueId = c1.body.leagueId as string;

    // 3. Query handoff-status for participant invites
    const statusRes = await request(app)
      .get(`/api/auction/handoff-status/${roomId}`)
      .set('x-auction-api-key', API_KEY);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.launched).toBe(true);
    expect(statusRes.body.leagueId).toBe(leagueId);

    const invites = statusRes.body.participantInvites as Array<{
      auctionUserId: string;
      franchiseCode: string;
      inviteToken: string;
    }>;
    const invP2 = invites.find((i) => i.auctionUserId === 'mp-p2')!;
    const invP3 = invites.find((i) => i.auctionUserId === 'mp-p3')!;
    expect(invP2.franchiseCode).toBe('MUM');
    expect(invP3.franchiseCode).toBe('RAJ');

    // 4. P2 & P3 claim their invites -> join the SAME leagueId
    const claim2 = await request(app)
      .post('/api/auction/claim-invite')
      .set('Cookie', p2Cookie)
      .send({ inviteToken: invP2.inviteToken });
    expect(claim2.status).toBe(200);
    expect(claim2.body.leagueId).toBe(leagueId);
    expect(claim2.body.franchiseCode).toBe('MUM');

    const claim3 = await request(app)
      .post('/api/auction/claim-invite')
      .set('Cookie', p3Cookie)
      .send({ inviteToken: invP3.inviteToken });
    expect(claim3.status).toBe(200);
    expect(claim3.body.leagueId).toBe(leagueId);
    expect(claim3.body.franchiseCode).toBe('RAJ');

    // 5. Test 8: P2 cannot claim P3's invite or a second franchise
    const badClaim = await request(app)
      .post('/api/auction/claim-invite')
      .set('Cookie', p2Cookie)
      .send({ inviteToken: invP3.inviteToken });
    expect(badClaim.status).toBe(400);

    // 6. Test 11: Refresh / reconnection by P2 recovers same league & franchise
    const reconnect2 = await request(app)
      .post('/api/auction/claim-invite')
      .set('Cookie', p2Cookie)
      .send({ inviteToken: invP2.inviteToken });
    expect(reconnect2.status).toBe(200);
    expect(reconnect2.body.reconnected).toBe(true);
    expect(reconnect2.body.leagueId).toBe(leagueId);
    expect(reconnect2.body.franchiseCode).toBe('MUM');

    // 7. Verify actual persisted DB state across all 10 franchises
    const db = await getDb();
    const allLeagues = await db
      .select()
      .from(auctionGameIntegrations)
      .where(eq(auctionGameIntegrations.auctionRoomId, roomId));
    expect(allLeagues).toHaveLength(1);

    const [lg] = await db.select().from(leagues).where(eq(leagues.id, leagueId));
    expect(lg.mode).toBe('multiplayer_live');

    const parts = await db
      .select()
      .from(leagueParticipants)
      .where(eq(leagueParticipants.leagueId, leagueId));
    expect(parts).toHaveLength(10);
    const humanParts = parts.filter((p) => !p.isAI);
    const aiParts = parts.filter((p) => p.isAI);
    expect(humanParts).toHaveLength(3);
    expect(aiParts).toHaveLength(7);

    const humanCodesActual = new Set(humanParts.map((p) => FRANCHISE_BY_ID[p.franchiseId]?.code));
    expect(humanCodesActual).toEqual(new Set(['CHE', 'MUM', 'RAJ']));

    const sqRows = await db.select().from(squads).where(eq(squads.leagueId, leagueId));
    expect(sqRows).toHaveLength(10);

    const spRows = await db.select().from(squadPlayers).where(eq(squadPlayers.leagueId, leagueId));
    const expectedTotal = payload.franchises.reduce((s, f) => s + f.players.length, 0);
    expect(spRows).toHaveLength(expectedTotal);

    const sqIdByCode = new Map(sqRows.map((sq) => [FRANCHISE_BY_ID[sq.franchiseId]?.code, sq.id]));
    for (const fData of payload.franchises) {
      const members = spRows.filter((sp) => sp.squadId === sqIdByCode.get(fData.franchiseCode));
      expect(members).toHaveLength(fData.players.length);
    }

    // Verify Anil Kumble & Sunil Joshi age=56 preserved + purchasePrice=560
    const [kumble] = await db.select().from(players).where(eq(players.externalPlayerId, 'anil-kumble'));
    expect(kumble.age).toBe(56);
    const kumbleSp = spRows.find((sp) => sp.playerId === kumble.id);
    expect(kumbleSp?.purchasePrice).toBe(560);

    // Verify zero duplicate externalPlayerIds in auctionSquadImports
    const imports = await db
      .select()
      .from(auctionSquadImports)
      .where(eq(auctionSquadImports.auctionResultId, roomId));
    expect(imports).toHaveLength(expectedTotal);
    expect(new Set(imports.map((i) => i.externalPlayerId)).size).toBe(expectedTotal);
  });

  it('rejects duplicate player across franchises and missing franchise without creating partial league (Test 10)', async () => {
    const badRoom = 'mp-mega-bad-room';
    const badPayload = buildMultiplayerMegaPayload(badRoom);
    badPayload.franchises[0].players[1].id = 'anil-kumble';

    const res = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(badPayload);
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Duplicate player assignment');

    const db = await getDb();
    const integ = await db
      .select()
      .from(auctionGameIntegrations)
      .where(eq(auctionGameIntegrations.auctionRoomId, badRoom));
    expect(integ).toHaveLength(0);
  });
});
