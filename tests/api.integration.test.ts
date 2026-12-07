import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, resetDbInstanceForTests } from '../server/db/index.js';
import { FRANCHISES } from '../shared/franchises.js';

describe('IPL Strategy Game Full API & Tournament Integration', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await ensureSeeded();
    app = createApp();
  });

  afterAll(async () => {
    await closeDb();
  });

  it('supports auth, single-player, multiplayer invite, XI validation, match sim, auction import, and full 74-match IPL tournament', async () => {
    const agentHost = request.agent(app);
    const agentFriend = request.agent(app);

    // 1. Register Host & Friend
    const regHost = await agentHost.post('/api/auth/register').send({
      email: 'host@ipl.test',
      username: 'host_mgr',
      displayName: 'Host Manager',
      password: 'password123',
    });
    expect(regHost.status).toBe(201);

    const regFriend = await agentFriend.post('/api/auth/register').send({
      email: 'friend@ipl.test',
      username: 'friend_mgr',
      displayName: 'Friend Manager',
      password: 'password123',
    });
    expect(regFriend.status).toBe(201);

    // 2. Create Single-player career
    const spRes = await agentHost.post('/api/leagues').send({
      name: 'Solo Career',
      mode: 'single_player',
      franchiseId: FRANCHISES[0].id,
    });
    expect(spRes.status).toBe(201);

    // 3. Create Multiplayer League & get invitation token
    const mpRes = await agentHost.post('/api/leagues').send({
      name: 'Friends IPL',
      mode: 'multiplayer_async',
      franchiseId: FRANCHISES[0].id,
    });
    expect(mpRes.status).toBe(201);
    const mpLeagueId = mpRes.body.leagueId;

    const mpOverview = await agentHost.get(`/api/leagues/${mpLeagueId}`);
    expect(mpOverview.status).toBe(200);
    const inviteToken = mpOverview.body.invitation.token;
    expect(inviteToken).toBeTruthy();

    // 4. Reject joining same franchise
    const badJoin = await agentFriend.post('/api/leagues/join').send({
      inviteToken,
      franchiseId: FRANCHISES[0].id,
      displayName: 'Friend',
    });
    expect(badJoin.status).toBe(400);

    // 5. Join with different franchise & reconnect check
    const goodJoin = await agentFriend.post('/api/leagues/join').send({
      inviteToken,
      franchiseId: FRANCHISES[1].id,
      displayName: 'Friend',
    });
    expect(goodJoin.status).toBe(200);

    const reconnectJoin = await agentFriend.post('/api/leagues/join').send({
      inviteToken,
      franchiseId: FRANCHISES[1].id,
      displayName: 'Friend Reconnected',
    });
    expect(reconnectJoin.status).toBe(200);
    expect(reconnectJoin.body.reconnected).toBe(true);

    // 6. Start Multiplayer League (fills 8 AI teams)
    const startRes = await agentHost.post(`/api/leagues/${mpLeagueId}/start`);
    expect(startRes.status).toBe(200);

    // 7. Import sample auction squads into single-player league
    const spLeagueId = spRes.body.leagueId;
    const sampleRes = await agentHost.get('/api/auction/sample');
    expect(sampleRes.status).toBe(200);
    const impRes = await agentHost.post('/api/auction/import').send(sampleRes.body.sample);
    expect(impRes.status).toBe(201);
    const confirmRes = await agentHost
      .post(`/api/auction/import/${impRes.body.auctionId}/confirm`)
      .send({ targetLeagueId: spLeagueId });
    expect(confirmRes.status).toBe(200);

    // 8. Validate Playing XI (valid & invalid)
    const sqRes = await agentHost.get(`/api/leagues/${spLeagueId}/squad/${FRANCHISES[0].id}`);
    const squadPlayers = sqRes.body.players;
    const overseas5 = squadPlayers.filter((p: any) => p.isOverseas).slice(0, 5);
    const dom6 = squadPlayers.filter((p: any) => !p.isOverseas).slice(0, 6);
    const invalidXI = [...overseas5, ...dom6].map((p: any) => p.id);

    const badXIRes = await agentHost
      .post(`/api/leagues/${spLeagueId}/squad/${FRANCHISES[0].id}/xi`)
      .send({
        playerIds: invalidXI,
        battingOrder: invalidXI,
        captainId: invalidXI[0],
        viceCaptainId: invalidXI[1],
        wicketkeeperId: invalidXI[2],
      });
    expect(badXIRes.status).toBe(400);

    // 9. Play first user match ball-by-ball, pause/resume, then complete full match
    const spOv = await agentHost.get(`/api/leagues/${spLeagueId}`);
    const firstFx = spOv.body.fixtures[0];
    const startMatch = await agentHost.get(`/api/matches/${firstFx.id}`);
    expect(startMatch.status).toBe(200);

    const ballStep = await agentHost.post(`/api/matches/${firstFx.id}/step`).send({ mode: 'ball' });
    expect(ballStep.status).toBe(200);
    expect(ballStep.body.newDeliveries.length).toBe(1);

    const pauseRes = await agentHost.post(`/api/matches/${firstFx.id}/pause`).send({ paused: true });
    expect(pauseRes.body.match.status).toBe('paused');
    const resumeRes = await agentHost.post(`/api/matches/${firstFx.id}/pause`).send({ paused: false });
    expect(resumeRes.body.match.status).toBe('in_progress');

    const fullRes = await agentHost.post(`/api/matches/${firstFx.id}/step`).send({ mode: 'full' });
    expect(fullRes.status).toBe(200);
    expect(fullRes.body.match.status).toBe('completed');

    // Verify completed match cannot be re-stepped or manipulated
    const duplicateStep = await agentHost.post(`/api/matches/${firstFx.id}/step`).send({ mode: 'ball' });
    expect(duplicateStep.body.newDeliveries.length).toBe(0);

    // 10. Complete entire 70-match league + 4-match playoffs to crown champion!
    let guard = 0;
    while (guard < 80) {
      guard += 1;
      const ov = await agentHost.get(`/api/leagues/${spLeagueId}`);
      if (ov.body.league.status === 'completed') break;
      const nextFx = ov.body.fixtures.find((f: any) => String(f.status).toUpperCase() !== 'COMPLETED');
      if (!nextFx) break;
      const sim = await agentHost.post(`/api/matches/${nextFx.id}/step`).send({ mode: 'full' });
      expect(sim.status).toBe(200);
    }

    const finalOv = await agentHost.get(`/api/leagues/${spLeagueId}`);
    expect(finalOv.body.league.status).toBe('completed');
    expect(finalOv.body.league.championFranchiseId).toBeTruthy();
    expect(finalOv.body.league.runnerUpFranchiseId).toBeTruthy();
    expect(finalOv.body.fixtures.length).toBe(74);

    const statsRes = await agentHost.get(`/api/leagues/${spLeagueId}/stats`);
    expect(statsRes.body.awards.length).toBeGreaterThanOrEqual(5);
    expect(statsRes.body.seasonHistory).toBeTruthy();
  }, 180000);
});
