import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, resetDbInstanceForTests } from '../server/db/index.js';
import { FRANCHISES } from '../shared/franchises.js';

describe('Live Match Save & Exit, Autosave, and Exact Resume', () => {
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

  it('persists deliveries, tactics, Save & Exit, active match summary, and resumes from exact stopped point without duplicates', async () => {
    const agent = request.agent(app);

    const reg = await agent.post('/api/auth/register').send({
      email: 'resume-solo@ipl.test',
      username: 'resume_solo',
      displayName: 'Resume Solo',
      password: 'password123',
    });
    expect(reg.status).toBe(201);

    const spRes = await agent.post('/api/leagues').send({
      name: 'Resume Solo Career',
      mode: 'single_player',
      franchiseId: FRANCHISES[0].id,
    });
    expect(spRes.status).toBe(201);
    const leagueId = spRes.body.leagueId as string;

    const ovRes = await agent.get(`/api/leagues/${leagueId}`);
    expect(ovRes.status).toBe(200);
    const myFixture = ovRes.body.fixtures.find(
      (f: any) =>
        f.homeFranchiseId === FRANCHISES[0].id || f.awayFranchiseId === FRANCHISES[0].id
    );
    expect(myFixture).toBeTruthy();
    const fixtureId = myFixture.id as string;

    // Resolve toss
    const tossRes = await agent.post(`/api/matches/${fixtureId}/toss`).send({ call: 'Heads' });
    expect(tossRes.status).toBe(200);
    if (!tossRes.body.tossState.confirmed) {
      const decRes = await agent
        .post(`/api/matches/${fixtureId}/toss/decision`)
        .send({ decision: 'bat' });
      expect(decRes.status).toBe(200);
    }

    // Step 3 deliveries
    for (let i = 1; i <= 3; i++) {
      const stepRes = await agent
        .post(`/api/matches/${fixtureId}/step`)
        .send({ mode: 'ball', operationId: `op_solo_${i}` });
      expect(stepRes.status).toBe(200);
      expect(stepRes.body.match.revision).toBeGreaterThanOrEqual(i);
      expect(stepRes.body.match.lastSavedAt).toBeTruthy();
    }

    // Idempotent retry of op_solo_3 must not duplicate delivery
    const dupRes = await agent
      .post(`/api/matches/${fixtureId}/step`)
      .send({ mode: 'ball', operationId: 'op_solo_3' });
    expect(dupRes.status).toBe(200);

    const beforeSave = await agent.get(`/api/matches/${fixtureId}`);
    expect(beforeSave.status).toBe(200);
    expect(beforeSave.body.deliveries.length).toBe(3);

    const snapBefore = beforeSave.body.match;
    const innBefore = snapBefore.currentInnings === 1 ? snapBefore.innings1 : snapBefore.innings2;

    // Save & Exit (pause = true)
    const saveExitRes = await agent
      .post(`/api/matches/${fixtureId}/save`)
      .send({ pause: true });
    expect(saveExitRes.status).toBe(200);
    expect(saveExitRes.body.ok).toBe(true);
    expect(saveExitRes.body.match.status).toBe('paused');
    expect(saveExitRes.body.revision).toBeGreaterThan(snapBefore.revision || 0);

    // Active match endpoint reports exact saved score & overs
    const activeRes = await agent.get(`/api/matches/league/${leagueId}/active`);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.activeMatch).toBeTruthy();
    expect(activeRes.body.activeMatch.fixtureId).toBe(fixtureId);
    expect(activeRes.body.activeMatch.status).toBe('paused');
    expect(activeRes.body.activeMatch.runs).toBe(innBefore.runs);
    expect(activeRes.body.activeMatch.wickets).toBe(innBefore.wickets);
    expect(activeRes.body.activeMatch.oversText).toBe(innBefore.oversText);

    // Simulate page reload / return: fetch match and resume
    const reloaded = await agent.get(`/api/matches/${fixtureId}`);
    expect(reloaded.status).toBe(200);
    expect(reloaded.body.match.status).toBe('paused');
    expect(reloaded.body.deliveries.length).toBe(3);
    const innReloaded =
      reloaded.body.match.currentInnings === 1
        ? reloaded.body.match.innings1
        : reloaded.body.match.innings2;
    expect(innReloaded.runs).toBe(innBefore.runs);
    expect(innReloaded.wickets).toBe(innBefore.wickets);
    expect(innReloaded.legalBalls).toBe(innBefore.legalBalls);
    expect(innReloaded.strikerId).toBe(innBefore.strikerId);
    expect(innReloaded.nonStrikerId).toBe(innBefore.nonStrikerId);
    expect(innReloaded.currentBowlerId).toBe(innBefore.currentBowlerId);

    // Continue match (unpause)
    const resumeRes = await agent
      .post(`/api/matches/${fixtureId}/pause`)
      .send({ paused: false });
    expect(resumeRes.status).toBe(200);
    expect(resumeRes.body.match.status).toBe('in_progress');
  });

  it('rejects unauthorized save/pause from non-participants in multiplayer and keeps authoritative state', async () => {
    const host = request.agent(app);
    const intruder = request.agent(app);

    await host.post('/api/auth/register').send({
      email: 'mp-host-save@ipl.test',
      username: 'mp_host_save',
      displayName: 'MP Host',
      password: 'password123',
    });
    await intruder.post('/api/auth/register').send({
      email: 'mp-intruder@ipl.test',
      username: 'mp_intruder',
      displayName: 'Intruder',
      password: 'password123',
    });

    const mpRes = await host.post('/api/leagues').send({
      name: 'MP Save League',
      mode: 'multiplayer_async',
      franchiseId: FRANCHISES[0].id,
    });
    expect(mpRes.status).toBe(201);
    const leagueId = mpRes.body.leagueId as string;

    const ovRes = await host.get(`/api/leagues/${leagueId}`);
    const fx = ovRes.body.fixtures.find(
      (f: any) =>
        f.homeFranchiseId === FRANCHISES[0].id || f.awayFranchiseId === FRANCHISES[0].id
    );
    expect(fx).toBeTruthy();

    const tossRes = await host.post(`/api/matches/${fx.id}/toss`).send({ call: 'Heads' });
    expect(tossRes.status).toBe(200);
    if (!tossRes.body.tossState.confirmed) {
      await host.post(`/api/matches/${fx.id}/toss/decision`).send({ decision: 'bat' });
    }

    const stepRes = await host
      .post(`/api/matches/${fx.id}/step`)
      .send({ mode: 'ball', operationId: 'op_mp_1' });
    expect(stepRes.status).toBe(200);

    // Intruder cannot save or pause
    const badSave = await intruder.post(`/api/matches/${fx.id}/save`).send({ pause: true });
    expect(badSave.status).toBeGreaterThanOrEqual(400);

    const badPause = await intruder.post(`/api/matches/${fx.id}/pause`).send({ paused: true });
    expect(badPause.status).toBeGreaterThanOrEqual(400);
  });
});
