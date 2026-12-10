import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { initializeDatabase } from '../server/db/init.js';
import { ensureSeeded } from '../server/db/seed.js';
import {
  auctionParticipantMappings,
  leagueParticipants,
  leagues,
  pendingAuctionImports,
} from '../server/db/schema.js';
import { FRANCHISES } from '../shared/franchises.js';

const API_KEY = process.env.AUCTION_IMPORT_API_KEY || 'dev-auction-import-secret-key';

function build10FranchisePayload(opts: {
  roomId: string;
  auctionType?: 'normal' | 'mega';
  auctionMode: 'solo' | 'multiplayer';
  participants: Array<{ auctionUserId: string; displayName: string; franchiseCode: string; isHost: boolean }>;
}) {
  const humanCodes = new Set(opts.participants.map((p) => p.franchiseCode));
  const bots = FRANCHISES.filter((f) => !humanCodes.has(f.code)).map((f) => ({
    franchiseCode: f.code,
  }));

  const franchises = FRANCHISES.map((f) => {
    const squad = Array.from({ length: 15 }, (_, idx) => ({
      id: `${f.code.toLowerCase()}-pl-${idx}`,
      name: `${f.code} Player ${idx + 1}`,
      role: idx === 0 ? 'Wicketkeeper' : idx < 6 ? 'Batter' : idx < 10 ? 'All-Rounder' : 'Bowler',
      nationality: idx < 4 ? 'Australia' : 'India',
      isOverseas: idx < 4,
      priceCr: 10,
      purchaseType: 'PURCHASED' as const,
      battingHand: 'Right-Handed',
      bowlingStyle: idx >= 6 ? 'Right Arm Medium Fast' : 'None',
      ovr: 82,
    }));
    return {
      franchiseCode: f.code,
      name: f.name,
      purseTotalCr: 120,
      purseSpentCr: 80,
      purseRemainingCr: 40,
      squadSize: squad.length,
      overseasCount: 4,
      players: squad,
    };
  });

  return {
    auctionRoomId: opts.roomId,
    auctionResultId: `res_${opts.roomId}`,
    roomCode: opts.roomId.slice(-6).toUpperCase(),
    seasonName: 'TATA IPL 2027',
    leagueName: `Auction League ${opts.roomId}`,
    auctionType: opts.auctionType || 'normal',
    auctionMode: opts.auctionMode,
    hostUserId: opts.participants[0].auctionUserId,
    participants: opts.participants,
    bots,
    franchises,
  };
}

describe('Auction → IPL Simulator Unified Auth, Pending Import & Invitation Flow', () => {
  let app: any;
  let hostToken = '';
  let hostUserId = '';
  let p2Token = '';
  let p3Token = '';

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await initializeDatabase();
    await ensureSeeded();
    app = createApp();

    const r1 = await request(app).post('/api/auth/register').send({
      email: 'auchost@ipl.test',
      username: 'auchost',
      displayName: 'Auction Host',
      password: 'Password123!',
    });
    hostToken = r1.body.token;
    hostUserId = r1.body.user.id;

    const r2 = await request(app).post('/api/auth/register').send({
      email: 'aucp2@ipl.test',
      username: 'aucp2',
      displayName: 'Participant Two',
      password: 'Password123!',
    });
    p2Token = r2.body.token;

    const r3 = await request(app).post('/api/auth/register').send({
      email: 'aucp3@ipl.test',
      username: 'aucp3',
      displayName: 'Participant Three',
      password: 'Password123!',
    });
    p3Token = r3.body.token;
  });

  afterAll(async () => {
    await closeDb();
  });

  it('requires authentication before viewing or creating a league from pending auction, and creates idempotently', async () => {
    const payload = build10FranchisePayload({
      roomId: 'mega-mp-room-001',
      auctionType: 'mega',
      auctionMode: 'multiplayer',
      participants: [
        { auctionUserId: 'auc-u1', displayName: 'Host A', franchiseCode: 'KOL', isHost: true },
        { auctionUserId: 'auc-u2', displayName: 'Player B', franchiseCode: 'CHE', isHost: false },
        { auctionUserId: 'auc-u3', displayName: 'Player C', franchiseCode: 'MUM', isHost: false },
      ],
    });

    // 1. Store pending handoff from Auction server
    const pendRes = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(payload);
    expect(pendRes.status).toBe(201);
    expect(pendRes.body.alreadyCreated).toBe(false);
    const pendingToken = pendRes.body.pendingToken;

    // 2. Unauthenticated user CANNOT inspect pending handoff or create league
    await request(app).get(`/api/auction/pending-handoff/${pendingToken}`).expect(401);
    await request(app).post(`/api/auction/pending-handoff/${pendingToken}/create-league`).expect(401);

    // Verify no league was created yet
    const db = await getDb();
    const [pendingRow] = await db
      .select()
      .from(pendingAuctionImports)
      .where(eq(pendingAuctionImports.pendingToken, pendingToken));
    expect(pendingRow.status).toBe('PENDING');
    expect(pendingRow.createdLeagueId).toBeNull();

    // 3. Authenticated host loads pending handoff & creates league
    const infoRes = await request(app)
      .get(`/api/auction/pending-handoff/${pendingToken}`)
      .set('Authorization', `Bearer ${hostToken}`)
      .expect(200);
    expect(infoRes.body.auctionType).toBe('mega');
    expect(infoRes.body.franchises).toHaveLength(10);

    const create1 = await request(app)
      .post(`/api/auction/pending-handoff/${pendingToken}/create-league`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({});
    if (create1.status !== 201) console.error('create1 failed:', create1.status, create1.body);
    expect(create1.status).toBe(201);
    const leagueId = create1.body.leagueId;
    expect(create1.body.idempotent).toBe(false);

    // 4. Double-clicking Create League returns the SAME league idempotently
    const create2 = await request(app)
      .post(`/api/auction/pending-handoff/${pendingToken}/create-league`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({})
      .expect(200);
    expect(create2.body.idempotent).toBe(true);
    expect(create2.body.leagueId).toBe(leagueId);

    // Verify hostUserId is the authenticated host, and only 3 human invitations exist (0 for 7 AI teams)
    const [lgRow] = await db.select().from(leagues).where(eq(leagues.id, leagueId));
    expect(lgRow.hostUserId).toBe(hostUserId);

    const mappings = await db
      .select()
      .from(auctionParticipantMappings)
      .where(eq(auctionParticipantMappings.auctionRoomId, 'mega-mp-room-001'));
    expect(mappings).toHaveLength(3);
    const hostMap = mappings.find((m) => m.isHost)!;
    expect(hostMap.invitationStatus).toBe('ACCEPTED');

    const p2Map = mappings.find((m) => m.franchiseId === 'franchise-che')!;
    const p3Map = mappings.find((m) => m.franchiseId === 'franchise-mum')!;
    expect(p2Map.invitationStatus).toBe('PENDING');
    expect(p3Map.invitationStatus).toBe('PENDING');

    // 5. Unauthenticated participant CANNOT view or accept invite
    await request(app).get(`/api/auction/invite/${p2Map.inviteToken}`).expect(401);
    await request(app)
      .post('/api/auction/claim-invite')
      .send({ inviteToken: p2Map.inviteToken })
      .expect(401);

    // 6. Authenticated Participant 2 accepts invite & automatically gets CHE in the SAME shared league
    const claimRes = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${p2Token}`)
      .send({ inviteToken: p2Map.inviteToken })
      .expect(200);
    expect(claimRes.body.leagueId).toBe(leagueId);
    expect(claimRes.body.franchiseId).toBe('franchise-che');
    expect(claimRes.body.membershipStatus).toBe('ACTIVE');

    // 7. Participant 3 CANNOT steal/claim Participant 2's already-accepted invitation
    const hijackRes = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${p3Token}`)
      .send({ inviteToken: p2Map.inviteToken });
    expect(hijackRes.status).toBe(400);

    // 8. Non-host CANNOT resend or cancel Participant 3's invitation
    await request(app)
      .post(`/api/auction/leagues/${leagueId}/invites/${p3Map.id}/resend`)
      .set('Authorization', `Bearer ${p2Token}`)
      .expect(403);

    // 9. Host CAN resend Participant 3's invitation, and then Participant 3 joins with new token
    const resendRes = await request(app)
      .post(`/api/auction/leagues/${leagueId}/invites/${p3Map.id}/resend`)
      .set('Authorization', `Bearer ${hostToken}`)
      .expect(200);
    expect(resendRes.body.inviteToken).not.toBe(p3Map.inviteToken);

    const claim3 = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${p3Token}`)
      .send({ inviteToken: resendRes.body.inviteToken })
      .expect(200);
    expect(claim3.body.leagueId).toBe(leagueId);
    expect(claim3.body.franchiseId).toBe('franchise-mum');

    // Verify all 3 humans are in the SAME shared league
    const lgParts = await db
      .select()
      .from(leagueParticipants)
      .where(eq(leagueParticipants.leagueId, leagueId));
    expect(lgParts).toHaveLength(10);
    expect(lgParts.filter((p) => !p.isAI)).toHaveLength(3);
    expect(lgParts.filter((p) => p.isAI)).toHaveLength(7);
  });

  it('supports Solo Auction pending handoff and standalone room-code multiplayer', async () => {
    const soloPayload = build10FranchisePayload({
      roomId: 'solo-mega-001',
      auctionType: 'mega',
      auctionMode: 'solo',
      participants: [
        { auctionUserId: 'solo-u1', displayName: 'Solo Captain', franchiseCode: 'BLR', isHost: true },
      ],
    });

    const pend = await request(app)
      .post('/api/auction/pending-handoff')
      .set('x-auction-api-key', API_KEY)
      .send(soloPayload)
      .expect(201);

    const created = await request(app)
      .post(`/api/auction/pending-handoff/${pend.body.pendingToken}/create-league`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({})
      .expect(201);
    expect(created.body.leagueMode).toBe('single_player');

    // Standalone room-code multiplayer still works
    const mpCreate = await request(app)
      .post('/api/leagues')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ name: 'Standalone MP', seasonName: 'S1', mode: 'multiplayer_async', franchiseId: 'franchise-kol' })
      .expect(201);

    const mpJoin = await request(app)
      .post('/api/leagues/join')
      .set('Authorization', `Bearer ${p2Token}`)
      .send({ roomCode: mpCreate.body.roomCode, franchiseId: 'franchise-hyd', displayName: 'HYD Mgr' })
      .expect(200);
    expect(mpJoin.body.leagueId).toBe(mpCreate.body.leagueId);
  });
});
