import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { ensureSeeded } from '../server/db/seed.js';
import { closeDb, resetDbInstanceForTests } from '../server/db/index.js';
import { FRANCHISES } from '../shared/franchises.js';
import { FIELD_PRESETS } from '../server/engine/fielding.js';

describe('Pre-Match Preparation -> Toss -> Live Match Workflow', () => {
  let app: any;

  beforeAll(async () => {
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await ensureSeeded();
    app = await createApp();
  });

  afterAll(async () => {
    await closeDb();
    resetDbInstanceForTests();
  });

  it('enforces Prep -> Pitch -> 3-Phase Fields -> Idempotent Toss -> Decision -> Live Match', async () => {
    const agent = request.agent(app);
    const reg = await agent.post('/api/auth/register').send({
      email: 'prep@ipl.test',
      username: 'prepcaptain',
      displayName: 'Prep Captain',
      password: 'password123',
    });
    expect(reg.status).toBe(201);

    const myFranchiseId = FRANCHISES[0].id;
    const lgRes = await agent.post('/api/leagues').send({
      name: 'Prep Toss Career',
      mode: 'single_player',
      franchiseId: myFranchiseId,
    });
    expect(lgRes.status).toBe(201);
    const leagueId = lgRes.body.leagueId;

    const ov = await agent.get(`/api/leagues/${leagueId}`);
    const fx = ov.body.fixtures.find(
      (f: any) => f.homeFranchiseId === myFranchiseId || f.awayFranchiseId === myFranchiseId
    );
    expect(fx).toBeTruthy();

    // 1. Before prep, toss status shows not prepared & not started
    const preToss = await agent.get(`/api/matches/${fx.id}/toss`);
    expect(preToss.status).toBe(200);
    expect(preToss.body.preparationCompleted).toBe(false);
    expect(preToss.body.matchStatus).toBeNull();

    // 2. Select spin-friendly pitch
    const pitchRes = await agent
      .post(`/api/leagues/${leagueId}/fixtures/${fx.id}/prep/pitch`)
      .send({ pitchType: 'spin-friendly' });
    expect(pitchRes.status).toBe(200);
    expect(pitchRes.body.conditions.pitchType).toBe('spin-friendly');

    // 3. Save XI + 3 independent phase fields + phase-wise batting/bowling strategies
    const sqRes = await agent.get(`/api/leagues/${leagueId}/squad/${myFranchiseId}`);
    const allPlayers: any[] = sqRes.body.players || [];
    const wk = allPlayers.find((p) => p.role === 'Wicketkeeper Batter') || allPlayers[0];
    const bowlList = allPlayers.filter((p) => p.bowlingStyle !== 'None' && p.id !== wk.id).slice(0, 5);
    const used = new Set([wk.id, ...bowlList.map((b) => b.id)]);
    const rest = allPlayers.filter((p) => !used.has(p.id) && (!p.isOverseas || [wk, ...bowlList].filter((x) => x.isOverseas).length < 4)).slice(0, 11 - used.size);
    const xi = [wk, ...rest, ...bowlList].slice(0, 11);
    const bowlers = xi.filter((p) => p.bowlingStyle !== 'None');

    const savePrep = await agent.post(`/api/leagues/${leagueId}/squad/${myFranchiseId}/xi`).send({
      fixtureId: fx.id,
      playerIds: xi.map((p: any) => p.id),
      battingOrder: xi.map((p: any) => p.id),
      captainId: xi[0].id,
      viceCaptainId: xi[1].id,
      wicketkeeperId: wk.id,
      tactics: {
        battingApproach: { powerplay: 'Aggressive', middle: 'Balanced', death: 'Very Aggressive' },
        batterApproaches: {},
        bowlingPlan: { powerplay: 'Wicket-taking', middle: 'Containment', death: 'Boundary protection' },
        deliveryStrategy: 'Good length',
        openingBowlers: [bowlers[0].id, bowlers[1].id],
        powerplayBowlers: bowlers.slice(0, 3).map((b: any) => b.id),
        middleBowlers: bowlers.slice(1, 5).map((b: any) => b.id),
        deathBowlers: bowlers.slice(0, 3).map((b: any) => b.id),
        fieldPreset: 'Powerplay',
        fieldPositions: FIELD_PRESETS.Powerplay,
        powerplayField: FIELD_PRESETS.Powerplay,
        middleOversField: FIELD_PRESETS.Balanced,
        deathOversField: FIELD_PRESETS['Death Boundary'],
        preparationCompleted: true,
      },
    });
    expect(savePrep.status).toBe(200);

    // 4. Verify prep restores saved pitch & tactics
    const prepCheck = await agent.get(`/api/leagues/${leagueId}/fixtures/${fx.id}/prep`);
    expect(prepCheck.status).toBe(200);
    expect(prepCheck.body.conditions.pitchType).toBe('spin-friendly');
    expect(prepCheck.body.tactics.length).toBeGreaterThanOrEqual(1);

    // 5. Resolve Toss (idempotent)
    const toss1 = await agent.post(`/api/matches/${fx.id}/toss`).send({ call: 'Heads' });
    expect(toss1.status).toBe(200);
    expect(toss1.body.tossState.coinResult).toBeDefined();

    const toss2 = await agent.post(`/api/matches/${fx.id}/toss`).send({ call: 'Tails' });
    expect(toss2.status).toBe(200);
    expect(toss2.body.idempotent).toBe(true);
    expect(toss2.body.tossState.coinResult).toBe(toss1.body.tossState.coinResult);
    expect(toss2.body.tossState.winnerFranchiseId).toBe(toss1.body.tossState.winnerFranchiseId);

    // 6. If human won toss, confirm decision
    if (!toss1.body.tossState.confirmed) {
      const dec = await agent.post(`/api/matches/${fx.id}/toss/decision`).send({ decision: 'bowl' });
      expect(dec.status).toBe(200);
      expect(dec.body.tossState.confirmed).toBe(true);
      expect(dec.body.match.innings1.bowlingFranchiseId).toBe(myFranchiseId);
    }

    // 7. Play complete match
    const simRes = await agent.post(`/api/matches/${fx.id}/step`).send({ mode: 'full' });
    expect(simRes.status).toBe(200);
    expect(simRes.body.match.status).toBe('completed');
  }, 60000);
});
