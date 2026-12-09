import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, resetDbInstanceForTests } from '../server/db/index.js';
import { FRANCHISES } from '../shared/franchises.js';
import { SEED_ROSTER } from '../server/data/rosterData.js';

describe('Auction-to-Cricket-Game Bridge Integration', () => {
  let app: ReturnType<typeof createApp>;
  const apiKey = process.env.AUCTION_IMPORT_API_KEY || 'dev-auction-import-secret-key';

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await ensureSeeded();
    app = createApp();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('launches a private league idempotently, preserves squads/prices/ownership, protects reserved franchises, and starts the IPL season', async () => {
    const auctionRoomId = 'f029dd05-436b-468b-8c84-13baa082459f';
    const franchisesPayload = FRANCHISES.map((f, fIdx) => {
      const fPlayers = SEED_ROSTER.filter((p) => p.defaultFranchiseId === f.id).slice(0, 15);
      return {
        franchiseCode: f.code,
        name: f.name,
        purseTotalCr: 120,
        purseSpentCr: 85.5,
        purseRemainingCr: 34.5,
        squadSize: fPlayers.length,
        overseasCount: fPlayers.filter((p) => p.isOverseas).length,
        players: fPlayers.map((p, idx) => ({
          id: idx === 0 && fIdx === 0 ? 'virat-kohli-custom-id' : p.externalPlayerId,
          name: idx === 0 && fIdx === 0 ? 'Virat Kohli' : p.name,
          role: p.role,
          nationality: p.nationality,
          isOverseas: p.isOverseas,
          priceCr: idx < 4 ? 14.5 : 4.25,
          purchaseType: idx < 4 ? ('RETAINED' as const) : ('PURCHASED' as const),
          battingHand: p.battingHand,
          bowlingStyle: p.bowlingStyle,
          age: p.age,
          photoPath: idx === 0 && fIdx === 0 ? '/assets/players/virat-kohli.png' : p.portraitUrl,
        })),
      };
    });

    const launchBody = {
      auctionRoomId,
      auctionResultId: auctionRoomId,
      roomCode: 'TST999',
      seasonName: 'TATA IPL 2027',
      dataVersion: '1.0',
      hostUserId: 'auc-host-1',
      participants: [
        { auctionUserId: 'auc-host-1', displayName: 'HostCaptain', franchiseCode: 'CHE', isHost: true },
        { auctionUserId: 'auc-friend-2', displayName: 'FriendSkipper', franchiseCode: 'MUM', isHost: false },
      ],
      bots: FRANCHISES.slice(2).map((f) => ({ franchiseCode: f.code })),
      franchises: franchisesPayload,
    };

    // Unauthorized request must fail
    const unauthRes = await request(app).post('/api/auction/launch-league').send(launchBody);
    expect(unauthRes.status).toBe(401);

    // First launch creates exactly one league
    const launchRes1 = await request(app)
      .post('/api/auction/launch-league')
      .set('x-auction-api-key', apiKey)
      .send(launchBody);
    expect(launchRes1.status).toBe(201);
    expect(launchRes1.body.ok).toBe(true);
    expect(launchRes1.body.idempotent).toBe(false);
    expect(launchRes1.body.participantInvites).toHaveLength(2);

    const leagueId = launchRes1.body.leagueId;
    const hostInvite = launchRes1.body.participantInvites.find((i: any) => i.isHost);
    const friendInvite = launchRes1.body.participantInvites.find((i: any) => !i.isHost);

    // Duplicate launch returns the exact same league idempotently
    const launchRes2 = await request(app)
      .post('/api/auction/launch-league')
      .set('x-auction-api-key', apiKey)
      .send(launchBody);
    expect(launchRes2.status).toBe(200);
    expect(launchRes2.body.idempotent).toBe(true);
    expect(launchRes2.body.leagueId).toBe(leagueId);

    // Register Host & Friend in Cricket Game
    const hostReg = await request(app).post('/api/auth/register').send({
      email: 'host@test.local',
      username: 'host_cap',
      displayName: 'HostCaptain',
      password: 'Password123!',
    });
    expect(hostReg.status).toBe(201);
    const hostToken = hostReg.body.token;

    const friendReg = await request(app).post('/api/auth/register').send({
      email: 'friend@test.local',
      username: 'friend_skip',
      displayName: 'FriendSkipper',
      password: 'Password123!',
    });
    expect(friendReg.status).toBe(201);
    const friendToken = friendReg.body.token;

    const strangerReg = await request(app).post('/api/auth/register').send({
      email: 'stranger@test.local',
      username: 'stranger_99',
      displayName: 'Stranger',
      password: 'Password123!',
    });
    expect(strangerReg.status).toBe(201);
    const strangerToken = strangerReg.body.token;

    // Host claims invite
    const hostClaim = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${hostToken}`)
      .send({ inviteToken: hostInvite.inviteToken });
    expect(hostClaim.status).toBe(200);
    expect(hostClaim.body.leagueId).toBe(leagueId);
    expect(hostClaim.body.franchiseCode).toBe('CHE');
    expect(hostClaim.body.isHost).toBe(true);

    // Stranger cannot steal Friend's reserved franchise via general join
    const stealRes = await request(app)
      .post('/api/leagues/join')
      .set('Authorization', `Bearer ${strangerToken}`)
      .send({
        roomCode: launchRes1.body.roomCode,
        franchiseId: 'franchise-mum',
        displayName: 'Stranger',
      });
    expect(stealRes.status).toBe(400);
    expect(stealRes.body.error).toContain('reserved');

    // Friend claims invite and gets MUM
    const friendClaim = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${friendToken}`)
      .send({ inviteToken: friendInvite.inviteToken });
    expect(friendClaim.status).toBe(200);
    expect(friendClaim.body.franchiseCode).toBe('MUM');

    // Stranger cannot claim Friend's already-claimed invite
    const hijackRes = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${strangerToken}`)
      .send({ inviteToken: friendInvite.inviteToken });
    expect(hijackRes.status).toBe(400);

    // Friend reconnecting works cleanly without duplicating participant
    const reconnectRes = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${friendToken}`)
      .send({ inviteToken: friendInvite.inviteToken });
    expect(reconnectRes.status).toBe(200);
    expect(reconnectRes.body.reconnected).toBe(true);

    // Verify league overview, squads, prices, and portrait resolution
    const ovRes = await request(app)
      .get(`/api/leagues/${leagueId}`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(ovRes.status).toBe(200);
    expect(ovRes.body.isHost).toBe(true);
    expect(ovRes.body.participants).toHaveLength(10);
    expect(ovRes.body.pendingAuctionParticipants).toHaveLength(0);

    const sqRes = await request(app)
      .get(`/api/leagues/${leagueId}/squad/franchise-che`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(sqRes.status).toBe(200);
    expect(sqRes.body.players).toHaveLength(15);
    const vk = sqRes.body.players.find((p: any) => p.name === 'Virat Kohli');
    expect(vk).toBeDefined();
    expect(vk.purchasePrice).toBe(1450); // 14.5 Cr -> 1450 Lakhs
    expect(vk.portraitUrl).toBe('/assets/auction-import/players/virat-kohli.png');

    // Host starts the IPL season
    const startRes = await request(app)
      .post(`/api/leagues/${leagueId}/start`)
      .set('Authorization', `Bearer ${hostToken}`);
    expect(startRes.status).toBe(200);
  });

  it('imports a completed Solo Auction with all 10 squads (non-CHE human + 9 AI) as an active single_player league', async () => {
    const snapshotId = 'solo-solo_1796815790010_deltest';
    const rotated = [...FRANCHISES.slice(1), FRANCHISES[0]];
    const franchisesPayload = FRANCHISES.map((f, fIdx) => {
      // Assign another franchise's roster slice so we prove AI squads do NOT revert to default rosters
      const sourceFranchise = rotated[fIdx];
      const fPlayers = SEED_ROSTER.filter((p) => p.defaultFranchiseId === sourceFranchise.id).slice(0, 15);
      return {
        franchiseCode: f.code,
        name: f.name,
        purseTotalCr: 120,
        purseSpentCr: 92,
        purseRemainingCr: 28,
        squadSize: fPlayers.length,
        overseasCount: fPlayers.filter((p) => p.isOverseas).length,
        players: fPlayers.map((p, idx) => ({
          id: p.externalPlayerId,
          name: p.name,
          role: p.role,
          nationality: p.nationality,
          isOverseas: p.isOverseas,
          priceCr: idx < 3 ? 12 : 3.5,
          purchaseType: idx < 3 ? ('RETAINED' as const) : ('PURCHASED' as const),
          battingHand: p.battingHand,
          bowlingStyle: p.bowlingStyle,
          age: p.age,
          photoPath: p.portraitUrl,
        })),
      };
    });

    const soloBody = {
      auctionRoomId: snapshotId,
      auctionResultId: snapshotId,
      snapshotId,
      roomCode: 'DELTST',
      seasonName: 'TATA IPL 2027',
      leagueName: 'IPL 2027 — Auction League',
      auctionMode: 'solo' as const,
      selectedHumanFranchise: 'DEL',
      dataVersion: '2.0',
      hostUserId: 'solo-user',
      participants: [
        { auctionUserId: 'solo-user', displayName: 'Delhi Skipper', franchiseCode: 'DEL', isHost: true },
      ],
      bots: FRANCHISES.filter((f) => f.code !== 'DEL').map((f) => ({ franchiseCode: f.code })),
      franchises: franchisesPayload,
    };

    const res1 = await request(app)
      .post('/api/auction/launch-league')
      .set('x-auction-api-key', apiKey)
      .send(soloBody);
    expect(res1.status).toBe(201);
    expect(res1.body.ok).toBe(true);
    expect(res1.body.leagueMode).toBe('single_player');
    expect(res1.body.leagueName).toBe('IPL 2027 — Auction League');
    expect(res1.body.participantInvites).toHaveLength(1);
    expect(res1.body.participantInvites[0].franchiseCode).toBe('DEL');

    // Duplicate snapshot import must be idempotent
    const res2 = await request(app)
      .post('/api/auction/launch-league')
      .set('x-auction-api-key', apiKey)
      .send(soloBody);
    expect(res2.status).toBe(200);
    expect(res2.body.idempotent).toBe(true);
    expect(res2.body.leagueId).toBe(res1.body.leagueId);

    const soloReg = await request(app).post('/api/auth/register').send({
      email: 'solo_del@test.local',
      username: 'solo_del_mgr',
      displayName: 'Delhi Skipper',
      password: 'Password123!',
    });
    const soloToken = soloReg.body.token;

    const claimRes = await request(app)
      .post('/api/auction/claim-invite')
      .set('Authorization', `Bearer ${soloToken}`)
      .send({ inviteToken: res1.body.participantInvites[0].inviteToken });
    expect(claimRes.status).toBe(200);
    expect(claimRes.body.leagueMode).toBe('single_player');
    expect(claimRes.body.franchiseCode).toBe('DEL');

    // Verify AI team (e.g. CHE) actually has its imported rotated squad, NOT its default squad
    const cheSquadRes = await request(app)
      .get(`/api/leagues/${res1.body.leagueId}/squad/franchise-che`)
      .set('Authorization', `Bearer ${soloToken}`);
    expect(cheSquadRes.status).toBe(200);
    expect(cheSquadRes.body.players).toHaveLength(15);
    const expectedCheFirstPlayer = franchisesPayload.find((f) => f.franchiseCode === 'CHE')!.players[0].name;
    expect(cheSquadRes.body.players.some((p: any) => p.name === expectedCheFirstPlayer)).toBe(true);

    // Timeout recovery endpoint returns completed handoff status without duplicate creation
    const statusRes = await request(app)
      .get(`/api/auction/handoff-status/${encodeURIComponent(snapshotId)}`)
      .set('x-auction-api-key', apiKey);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.launched).toBe(true);
    expect(statusRes.body.leagueId).toBe(res1.body.leagueId);
    expect(statusRes.body.leagueMode).toBe('single_player');
  });
});
