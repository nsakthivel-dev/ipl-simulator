import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/app.js';
import { closeDb, getDb, resetDbInstanceForTests } from '../server/db/index.js';
import { ensureSeeded } from '../server/db/seed.js';
import { fixtures, matchConditions } from '../server/db/schema.js';
import { eq } from 'drizzle-orm';
import { FRANCHISES, FRANCHISE_BY_ID } from '../shared/franchises.js';
import { evaluatePitchPermission } from '../server/engine/pitchPermissions.js';
import { evaluateConditionMultipliers, generateDeterministicConditions } from '../server/engine/conditions.js';
import { generateIPLSchedule } from '../server/engine/seasonEngine.js';
import { startOrGetMatch } from '../server/services/matchService.js';

const EXPECTED_STADIUMS: Record<string, string> = {
  'franchise-che': 'Marina Chandra Stadium',
  'franchise-mum': 'Wankara Cricket Arena',
  'franchise-blr': 'ChinnaSwara Stadium',
  'franchise-kol': 'Eden Grove Arena',
  'franchise-hyd': 'Rajiv Grand Cricket Stadium',
  'franchise-raj': 'Sawai Man Singh Arena',
  'franchise-guj': 'Narmada Motera Stadium',
  'franchise-lko': 'Ekana Crown Stadium',
  'franchise-pun': 'Maharaja Yuva Cricket Arena',
  'franchise-del': 'Arun Jayant Stadium',
};

describe('Home & Away Venue and Pitch Editing Permissions', () => {
  const app = createApp();
  let prevPgliteDir: string | undefined;

  beforeAll(async () => {
    prevPgliteDir = process.env.PGLITE_DATA_DIR;
    process.env.PGLITE_DATA_DIR = 'memory://';
    resetDbInstanceForTests();
    await ensureSeeded();
  });

  afterAll(async () => {
    await closeDb();
    process.env.PGLITE_DATA_DIR = prevPgliteDir;
  });

  it('3 & 10: maps all 10 franchises to exact home stadiums and generates balanced home/away fixtures', () => {
    expect(FRANCHISES).toHaveLength(10);
    for (const f of FRANCHISES) {
      expect(f.homeStadium).toBe(EXPECTED_STADIUMS[f.id]);
      expect(f.defaultPitch).toBeTruthy();
    }

    const schedule = generateIPLSchedule('venue-audit-seed');
    expect(schedule).toHaveLength(70);

    const homeCount: Record<string, number> = {};
    const awayCount: Record<string, number> = {};
    for (const fx of schedule) {
      expect(fx.homeFranchiseId).not.toBe(fx.awayFranchiseId);
      expect(fx.venue).toBe(FRANCHISE_BY_ID[fx.homeFranchiseId].homeStadium);
      expect(fx.venue).not.toBe(FRANCHISE_BY_ID[fx.awayFranchiseId].homeStadium);
      homeCount[fx.homeFranchiseId] = (homeCount[fx.homeFranchiseId] || 0) + 1;
      awayCount[fx.awayFranchiseId] = (awayCount[fx.awayFranchiseId] || 0) + 1;
    }

    for (const f of FRANCHISES) {
      expect((homeCount[f.id] || 0) + (awayCount[f.id] || 0)).toBe(14);
      expect(homeCount[f.id]).toBeGreaterThanOrEqual(4);
      expect(awayCount[f.id]).toBeGreaterThanOrEqual(4);
    }
  });

  it('5 & 6: evaluates central pitch permissions and venue reversal correctly for all 10 franchises', () => {
    for (let i = 0; i < FRANCHISES.length; i++) {
      const home = FRANCHISES[i];
      const away = FRANCHISES[(i + 1) % FRANCHISES.length];

      // Home user can edit their own stadium pitch
      const asHome = evaluatePitchPermission({
        homeFranchiseId: home.id,
        awayFranchiseId: away.id,
        stage: 'league',
        venue: home.homeStadium,
        userFranchiseId: home.id,
      });
      expect(asHome.canEditPitch).toBe(true);
      expect(asHome.isHomeMatch).toBe(true);
      expect(asHome.hostStadium).toBe(home.homeStadium);
      expect(asHome.defaultPitch).toBe(home.defaultPitch);

      // Away user cannot edit host stadium pitch
      const asAway = evaluatePitchPermission({
        homeFranchiseId: home.id,
        awayFranchiseId: away.id,
        stage: 'league',
        venue: home.homeStadium,
        userFranchiseId: away.id,
        isHomeAI: true,
      });
      expect(asAway.canEditPitch).toBe(false);
      expect(asAway.isAwayMatch).toBe(true);
      expect(asAway.hostStadium).toBe(home.homeStadium);
      expect(asAway.defaultPitch).toBe(home.defaultPitch);

      // Reversed fixture flips venue and permissions
      const reversedAsAway = evaluatePitchPermission({
        homeFranchiseId: away.id,
        awayFranchiseId: home.id,
        stage: 'league',
        venue: away.homeStadium,
        userFranchiseId: home.id,
        isHomeAI: true,
      });
      expect(reversedAsAway.canEditPitch).toBe(false);
      expect(reversedAsAway.hostStadium).toBe(away.homeStadium);
    }

    // Locked once toss or match starts
    const afterToss = evaluatePitchPermission({
      homeFranchiseId: 'franchise-che',
      awayFranchiseId: 'franchise-mum',
      stage: 'league',
      venue: 'Marina Chandra Stadium',
      userFranchiseId: 'franchise-che',
      tossCompleted: true,
    });
    expect(afterToss.canEditPitch).toBe(false);
  });

  it('7: pitch conditions affect batting, pace, spin, and swing multipliers', () => {
    const base = generateDeterministicConditions('franchise-che', 'mult-test');
    const batMult = evaluateConditionMultipliers({ ...base, pitchType: 'batting-friendly' }, 1);
    const spinMult = evaluateConditionMultipliers({ ...base, pitchType: 'spin-friendly' }, 1);
    const paceMult = evaluateConditionMultipliers({ ...base, pitchType: 'pace-friendly' }, 1);

    expect(batMult.battingEase).toBeGreaterThan(spinMult.battingEase);
    expect(spinMult.spinAssistance).toBeGreaterThan(batMult.spinAssistance);
    expect(paceMult.paceAssistance).toBeGreaterThan(batMult.paceAssistance);
  });

  it('1-4, 8 & 9: enforces home vs away pitch editing across API, match engine, and saved-match restoration', async () => {
    const agent = request.agent(app);
    await agent
      .post('/api/auth/register')
      .send({
        email: 'csk_manager_pitch@test.local',
        username: 'csk_manager_pitch',
        displayName: 'CSK Manager',
        password: 'Password123!',
      })
      .expect(201);

    const createRes = await agent
      .post('/api/leagues')
      .send({ name: 'Home Away Pitch League', mode: 'single_player', franchiseId: 'franchise-che' })
      .expect(201);

    const leagueId = createRes.body.leagueId as string;
    const db = await getDb();
    const allFx = await db.select().from(fixtures).where(eq(fixtures.leagueId, leagueId));

    const cskHomeFx = allFx.find((f) => f.homeFranchiseId === 'franchise-che')!;
    const cskAwayFx = allFx.find((f) => f.awayFranchiseId === 'franchise-che')!;
    const awayHost = FRANCHISE_BY_ID[cskAwayFx.homeFranchiseId!];

    expect(cskHomeFx).toBeTruthy();
    expect(cskAwayFx).toBeTruthy();
    expect(cskHomeFx.venue).toBe('Marina Chandra Stadium');
    expect(cskAwayFx.venue).toBe(awayHost.homeStadium);

    // 1. CSK home: prep reports editable and CSK can update pitch
    const homePrep = await agent
      .get(`/api/leagues/${leagueId}/fixtures/${cskHomeFx.id}/prep`)
      .expect(200);
    expect(homePrep.body.pitchPermission.canEditPitch).toBe(true);
    expect(homePrep.body.pitchPermission.hostStadium).toBe('Marina Chandra Stadium');

    const updateHomePitch = await agent
      .post(`/api/leagues/${leagueId}/fixtures/${cskHomeFx.id}/prep/pitch`)
      .send({ pitchType: 'pace-friendly' })
      .expect(200);
    expect(updateHomePitch.body.conditions.pitchType).toBe('pace-friendly');
    expect(updateHomePitch.body.conditions.venue).toBe('Marina Chandra Stadium');

    // 2 & 9. CSK away: prep reports read-only and POST /prep/pitch is rejected with 403
    const awayPrep = await agent
      .get(`/api/leagues/${leagueId}/fixtures/${cskAwayFx.id}/prep`)
      .expect(200);
    expect(awayPrep.body.pitchPermission.canEditPitch).toBe(false);
    expect(awayPrep.body.pitchPermission.hostStadium).toBe(awayHost.homeStadium);
    expect(awayPrep.body.conditions.pitchType).toBe(awayHost.defaultPitch);

    const attemptedOverride = awayHost.defaultPitch === 'spin-friendly' ? 'batting-friendly' : 'spin-friendly';
    await agent
      .post(`/api/leagues/${leagueId}/fixtures/${cskAwayFx.id}/prep/pitch`)
      .send({ pitchType: attemptedOverride })
      .expect(403);

    // Confirm host stadium's pitch was NOT overwritten
    const condAfterBypass = await db
      .select()
      .from(matchConditions)
      .where(eq(matchConditions.fixtureId, cskAwayFx.id));
    expect(condAfterBypass[0].pitchType).toBe(awayHost.defaultPitch);
    expect(condAfterBypass[0].venue).toBe(awayHost.homeStadium);

    // 7 & 8. Live match init and saved-match restoration preserve exact venue & pitch
    const startedHome = await startOrGetMatch(cskHomeFx.id);
    expect(startedHome.state.conditions.venue).toBe('Marina Chandra Stadium');
    expect(startedHome.state.conditions.pitchType).toBe('pace-friendly');

    const restoredHome = await startOrGetMatch(cskHomeFx.id);
    expect(restoredHome.state.conditions.venue).toBe('Marina Chandra Stadium');
    expect(restoredHome.state.conditions.pitchType).toBe('pace-friendly');

    const startedAway = await startOrGetMatch(cskAwayFx.id);
    expect(startedAway.state.conditions.venue).toBe(awayHost.homeStadium);
    expect(startedAway.state.conditions.pitchType).toBe(awayHost.defaultPitch);
  });
});
