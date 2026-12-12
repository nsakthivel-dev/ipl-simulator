import crypto from 'crypto';
import { eq, and, asc, desc } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import {
  leagues,
  leagueParticipants,
  leagueInvitations,
  squads,
  squadPlayers,
  players,
  playerAttributes,
  fixtures,
  matchConditions,
  pointsTables,
  playingXis,
  matchTactics,
  playerSeasonStats,
  awards,
  seasonHistory,
  auditEvents,
  auctionParticipantMappings,
} from '../db/schema.js';
import { FRANCHISES, FRANCHISE_BY_ID } from '../../shared/franchises.js';
import {
  DEFAULT_COMPETITION_RULES,
  type CompetitionRules,
  type MatchTacticsPlan,
  type PlayerSummary,
} from '../../shared/types.js';
import { generateIPLSchedule } from '../engine/seasonEngine.js';
import { generateDeterministicConditions } from '../engine/conditions.js';
import { selectAIPlayingXI } from '../engine/aiManager.js';
import { validatePlayingXI } from '../engine/lineupValidator.js';
import { validateFieldPlacement } from '../engine/fielding.js';
import { validatePreMatchBowlingPlan } from '../../shared/bowlingPlan.js';
import { syncLeagueFixturesControl } from './fixtureEligibility.js';

function makeRoomCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

export async function getSquadPlayersForFranchise(
  leagueId: string,
  franchiseId: string
): Promise<{ squadId: string; squadMeta: any; players: PlayerSummary[] }> {
  const db = await getDb();
  const sqRows = await db
    .select()
    .from(squads)
    .where(and(eq(squads.leagueId, leagueId), eq(squads.franchiseId, franchiseId)));
  const sq = sqRows[0];
  if (!sq) throw new Error('Squad not found');

  const rows = await db
    .select({
      sp: squadPlayers,
      p: players,
      attr: playerAttributes,
    })
    .from(squadPlayers)
    .innerJoin(players, eq(squadPlayers.playerId, players.id))
    .innerJoin(playerAttributes, eq(players.id, playerAttributes.playerId))
    .where(eq(squadPlayers.squadId, sq.id))
    .orderBy(asc(squadPlayers.battingOrder), desc(players.overallRating));

  const list: PlayerSummary[] = rows.map(({ sp, p, attr }) => {
    const inst = (sp.instanceAttributes as Record<string, number> | null) ?? null;
    const pick = (k: keyof typeof attr) =>
      inst && typeof inst[k as string] === 'number' ? inst[k as string] : (attr[k] as number);
    return {
      id: p.id,
      name: p.name,
      nationality: p.nationality,
      isOverseas: p.isOverseas,
      age: p.age,
      role: p.role as PlayerSummary['role'],
      battingHand: p.battingHand as PlayerSummary['battingHand'],
      bowlingStyle: p.bowlingStyle as PlayerSummary['bowlingStyle'],
      battingRating: sp.battingRating ?? p.battingRating,
      bowlingRating: sp.bowlingRating ?? p.bowlingRating,
      fieldingRating: sp.fieldingRating ?? p.fieldingRating,
      overallRating: sp.currentOvr ?? p.overallRating,
      portraitUrl: p.portraitUrl,
      franchiseId,
      purchasePrice: sp.purchasePrice,
      fitness: sp.fitness,
      form: sp.form,
      previousForm: sp.previousForm ?? sp.form,
      formTrend: (sp.formTrend as PlayerSummary['formTrend']) ?? 'stable',
      workload: sp.workload ?? 0,
      recentPerformances: sp.recentPerformances ?? [],
      trainingFocus: sp.trainingFocus ?? null,
      trainingHistory: sp.trainingHistory ?? [],
      confidence: sp.confidence,
      injuredUntilMatch: sp.injuredUntilMatch,
      injuryDescription: sp.injuryDescription,
      attributes: {
        battingTechnique: pick('battingTechnique'),
        power: pick('power'),
        timing: pick('timing'),
        againstPace: pick('againstPace'),
        againstSpin: pick('againstSpin'),
        runningBetweenWickets: pick('runningBetweenWickets'),
        boundaryAbility: pick('boundaryAbility'),
        finishingAbility: pick('finishingAbility'),
        composure: pick('composure'),
        pace: pick('pace'),
        swing: pick('swing'),
        seam: pick('seam'),
        spin: pick('spin'),
        control: pick('control'),
        accuracy: pick('accuracy'),
        variations: pick('variations'),
        yorkerSkill: pick('yorkerSkill'),
        slowerBallSkill: pick('slowerBallSkill'),
        deathOverSkill: pick('deathOverSkill'),
        catching: pick('catching'),
        groundFielding: pick('groundFielding'),
        throwing: pick('throwing'),
        reflexes: pick('reflexes'),
        fitness: sp.fitness,
        stamina: pick('stamina'),
        confidence: sp.confidence,
        form: sp.form,
        pressureHandling: pick('pressureHandling'),
      },
    };
  });

  return { squadId: sq.id, squadMeta: sq, players: list };
}

export async function createLeague(params: {
  userId: string;
  displayName: string;
  name: string;
  seasonName?: string;
  mode: 'single_player' | 'multiplayer_async' | 'multiplayer_live';
  franchiseId: string;
  rules?: Partial<CompetitionRules>;
}) {
  const db = await getDb();
  const franchise = FRANCHISE_BY_ID[params.franchiseId];
  if (!franchise) throw new Error('Invalid franchise selected');

  const leagueId = `lg_${crypto.randomUUID()}`;
  const roomCode = makeRoomCode();
  const rules: CompetitionRules = { ...DEFAULT_COMPETITION_RULES, ...(params.rules || {}) };
  const initialStatus = params.mode === 'single_player' ? 'active' : 'lobby';

  await db.insert(leagues).values({
    id: leagueId,
    name: params.name,
    seasonName: params.seasonName || 'IPL Season 2026',
    mode: params.mode,
    status: initialStatus,
    hostUserId: params.userId,
    roomCode,
    rules,
  });

  // Add host participant
  await db.insert(leagueParticipants).values({
    id: `lp_${crypto.randomUUID()}`,
    leagueId,
    userId: params.userId,
    franchiseId: params.franchiseId,
    displayName: params.displayName,
    isAI: false,
    aiPersonality: franchise.aiPersonality,
    isReady: true,
    isConnected: true,
  });

  // If single player, add AI participants for the other 9 franchises immediately
  if (params.mode === 'single_player') {
    for (const f of FRANCHISES) {
      if (f.id === params.franchiseId) continue;
      await db.insert(leagueParticipants).values({
        id: `lp_${crypto.randomUUID()}`,
        leagueId,
        userId: null,
        franchiseId: f.id,
        displayName: `${f.shortName} AI`,
        isAI: true,
        aiPersonality: f.aiPersonality,
        isReady: true,
        isConnected: true,
      });
    }
  } else {
    // Create default invitation token
    await db.insert(leagueInvitations).values({
      id: `inv_${crypto.randomUUID()}`,
      leagueId,
      token: crypto.randomBytes(12).toString('hex'),
      createdByUserId: params.userId,
      maxUses: 10,
      usesCount: 0,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });
  }

  // Initialize all 10 squads & points table rows
  const allMasterPlayers = await db.select().from(players);
  const allMasterAttrs = await db.select().from(playerAttributes);
  const attrMap = new Map(allMasterAttrs.map((a) => [a.playerId, a]));

  for (const f of FRANCHISES) {
    const squadId = `sq_${crypto.randomUUID()}`;
    const fPlayers = allMasterPlayers.filter(
      (p) =>
        p.defaultFranchiseId === f.id &&
        !p.id.startsWith('plr-') &&
        !p.id.startsWith('plr_')
    );

    const summaryList: PlayerSummary[] = fPlayers.map((p) => {
      const a = attrMap.get(p.id)!;
      return {
        id: p.id,
        name: p.name,
        nationality: p.nationality,
        isOverseas: p.isOverseas,
        age: p.age,
        role: p.role as PlayerSummary['role'],
        battingHand: p.battingHand as PlayerSummary['battingHand'],
        bowlingStyle: p.bowlingStyle as PlayerSummary['bowlingStyle'],
        battingRating: p.battingRating,
        bowlingRating: p.bowlingRating,
        fieldingRating: p.fieldingRating,
        overallRating: p.overallRating,
        portraitUrl: p.portraitUrl,
        franchiseId: f.id,
        fitness: a.fitness,
        form: a.form,
        confidence: a.confidence,
        attributes: a as unknown as PlayerSummary['attributes'],
      };
    });

    const defaultXI = selectAIPlayingXI(
      summaryList,
      f.aiPersonality,
      generateDeterministicConditions(f.id, `${leagueId}:init`),
      1,
      rules
    );
    const xiSet = new Set(defaultXI.playerIds);

    await db.insert(squads).values({
      id: squadId,
      leagueId,
      franchiseId: f.id,
      captainId: defaultXI.captainId,
      viceCaptainId: defaultXI.viceCaptainId,
      wicketkeeperId: defaultXI.wicketkeeperId,
      defaultTactics: defaultXI.tactics as unknown as Record<string, unknown>,
    });

    for (const p of summaryList) {
      const orderIdx = defaultXI.battingOrder.indexOf(p.id);
      const { playerId: _omit, ...attrSnapshot } = (p.attributes as unknown as Record<string, number> & { playerId?: string });
      await db.insert(squadPlayers).values({
        id: `sp_${crypto.randomUUID()}`,
        squadId,
        leagueId,
        seasonName: params.seasonName || 'IPL Season 2026',
        playerId: p.id,
        purchasePrice: allMasterPlayers.find((mp) => mp.id === p.id)?.basePrice ?? 200,
        currentOvr: p.overallRating,
        battingRating: p.battingRating,
        bowlingRating: p.bowlingRating,
        fieldingRating: p.fieldingRating,
        morale: 75,
        originalAttributes: { ...attrSnapshot },
        instanceAttributes: attrSnapshot,
        inPlayingXI: xiSet.has(p.id),
        battingOrder: orderIdx >= 0 ? orderIdx + 1 : 99,
        bowlingPriority: p.bowlingStyle !== 'None' ? Math.max(1, 100 - p.bowlingRating) : 99,
        fitness: p.fitness,
        form: p.form,
        confidence: p.confidence,
      });

      await db.insert(playerSeasonStats).values({
        id: `pss_${crypto.randomUUID()}`,
        leagueId,
        playerId: p.id,
        franchiseId: f.id,
      });
    }

    await db.insert(pointsTables).values({
      id: `pt_${crypto.randomUUID()}`,
      leagueId,
      franchiseId: f.id,
    });
  }

  // Generate 70 league fixtures + deterministic conditions
  const schedule = generateIPLSchedule(leagueId);
  for (const fx of schedule) {
    const fixtureId = `fx_${leagueId}_${fx.matchNumber}`;
    await db.insert(fixtures).values({
      id: fixtureId,
      leagueId,
      matchNumber: fx.matchNumber,
      roundNumber: fx.roundNumber,
      stage: fx.stage,
      homeFranchiseId: fx.homeFranchiseId,
      awayFranchiseId: fx.awayFranchiseId,
      venue: fx.venue,
      status: 'SCHEDULED',
      scheduledLabel: fx.scheduledLabel,
    });

    const cond = generateDeterministicConditions(fx.homeFranchiseId, `${leagueId}:${fx.matchNumber}`);
    await db.insert(matchConditions).values({
      fixtureId,
      pitchType: cond.pitchType,
      weather: cond.weather,
      dewFactor: cond.dewFactor,
      dayNight: cond.dayNight,
      boundaryStraight: cond.boundaryStraight,
      boundarySquare: cond.boundarySquare,
      pitchWear: cond.pitchWear,
      venue: cond.venue,
    });
  }

  await syncLeagueFixturesControl(leagueId);

  await db.insert(auditEvents).values({
    id: `aud_${crypto.randomUUID()}`,
    leagueId,
    userId: params.userId,
    eventType: 'LEAGUE_CREATED',
    payload: { mode: params.mode, franchiseId: params.franchiseId },
  });

  return { leagueId, roomCode };
}

export async function joinLeague(params: {
  userId: string;
  displayName: string;
  franchiseId: string;
  roomCode?: string;
  inviteToken?: string;
}) {
  const db = await getDb();
  let leagueRow;
  let inviteRow;

  if (params.inviteToken) {
    const invs = await db
      .select()
      .from(leagueInvitations)
      .where(eq(leagueInvitations.token, params.inviteToken));
    inviteRow = invs[0];
    if (!inviteRow || inviteRow.expiresAt < new Date() || inviteRow.usesCount >= inviteRow.maxUses) {
      throw new Error('Invalid or expired invitation link');
    }
    const ls = await db.select().from(leagues).where(eq(leagues.id, inviteRow.leagueId));
    leagueRow = ls[0];
  } else if (params.roomCode) {
    const ls = await db.select().from(leagues).where(eq(leagues.roomCode, params.roomCode.toUpperCase()));
    leagueRow = ls[0];
  }

  if (!leagueRow) throw new Error('League not found');
  if (leagueRow.mode === 'single_player') throw new Error('Cannot join a single-player career');

  const existingParticipants = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, leagueRow.id));

  // Reconnect / duplicate check
  const alreadyUser = existingParticipants.find((p) => p.userId === params.userId);
  if (alreadyUser) {
    await db
      .update(leagueParticipants)
      .set({ isConnected: true, displayName: params.displayName || alreadyUser.displayName })
      .where(eq(leagueParticipants.id, alreadyUser.id));
    return { leagueId: leagueRow.id, franchiseId: alreadyUser.franchiseId, reconnected: true };
  }

  if (leagueRow.status !== 'lobby') {
    throw new Error('League has already started');
  }

  const franchiseTaken = existingParticipants.find((p) => p.franchiseId === params.franchiseId);
  if (franchiseTaken) {
    throw new Error('That franchise is already controlled by another manager');
  }

  // Prevent unrelated users from claiming a franchise reserved for an auction human participant
  const reservedMappings = await db
    .select()
    .from(auctionParticipantMappings)
    .where(eq(auctionParticipantMappings.franchiseId, params.franchiseId));
  const reservedForAuction = reservedMappings.find(
    (m) => m.invitationStatus !== 'EXPIRED' && m.cricketUserId !== params.userId
  );
  if (reservedForAuction) {
    // Verify it belongs to this league
    const { auctionGameIntegrations } = await import('../db/schema.js');
    const [integ] = await db
      .select()
      .from(auctionGameIntegrations)
      .where(eq(auctionGameIntegrations.id, reservedForAuction.integrationId));
    if (integ && integ.cricketLeagueId === leagueRow.id) {
      throw new Error('That franchise is reserved for its original auction participant');
    }
  }

  const franchise = FRANCHISE_BY_ID[params.franchiseId];
  if (!franchise) throw new Error('Invalid franchise');

  await db.insert(leagueParticipants).values({
    id: `lp_${crypto.randomUUID()}`,
    leagueId: leagueRow.id,
    userId: params.userId,
    franchiseId: params.franchiseId,
    displayName: params.displayName,
    isAI: false,
    aiPersonality: franchise.aiPersonality,
    isReady: false,
    isConnected: true,
  });

  if (inviteRow) {
    await db
      .update(leagueInvitations)
      .set({ usesCount: inviteRow.usesCount + 1 })
      .where(eq(leagueInvitations.id, inviteRow.id));
  }

  await syncLeagueFixturesControl(leagueRow.id);
  return { leagueId: leagueRow.id, franchiseId: params.franchiseId, reconnected: false };
}

export async function startMultiplayerLeague(leagueId: string, hostUserId: string) {
  const db = await getDb();
  const ls = await db.select().from(leagues).where(eq(leagues.id, leagueId));
  const league = ls[0];
  if (!league) throw new Error('League not found');
  if (league.hostUserId !== hostUserId) throw new Error('Only the host can start the season');
  if (league.status !== 'lobby') return { ok: true };

  const participants = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, leagueId));

  const takenFranchises = new Set(participants.map((p) => p.franchiseId));
  for (const f of FRANCHISES) {
    if (!takenFranchises.has(f.id)) {
      await db.insert(leagueParticipants).values({
        id: `lp_${crypto.randomUUID()}`,
        leagueId,
        userId: null,
        franchiseId: f.id,
        displayName: `${f.shortName} AI`,
        isAI: true,
        aiPersonality: f.aiPersonality,
        isReady: true,
        isConnected: true,
      });
    }
  }

  await db.update(leagues).set({ status: 'active' }).where(eq(leagues.id, leagueId));
  await syncLeagueFixturesControl(leagueId);
  return { ok: true };
}

export async function savePlayingXIAndTactics(params: {
  leagueId: string;
  fixtureId?: string;
  franchiseId: string;
  userId: string;
  playerIds: string[];
  battingOrder: string[];
  captainId: string;
  viceCaptainId: string;
  wicketkeeperId: string;
  tactics?: MatchTacticsPlan;
}) {
  const db = await getDb();
  // Verify franchise ownership
  const participants = await db
    .select()
    .from(leagueParticipants)
    .where(and(eq(leagueParticipants.leagueId, params.leagueId), eq(leagueParticipants.franchiseId, params.franchiseId)));
  const owner = participants[0];
  if (!owner || owner.userId !== params.userId) {
    throw new Error('Unauthorized: you do not control this franchise');
  }

  const ls = await db.select().from(leagues).where(eq(leagues.id, params.leagueId));
  const league = ls[0];
  if (!league) throw new Error('League not found');

  const { squadId, players: squadList } = await getSquadPlayersForFranchise(params.leagueId, params.franchiseId);
  const squadMap = new Map(squadList.map((p) => [p.id, p]));

  const validation = validatePlayingXI(
    {
      playerIds: params.playerIds,
      battingOrder: params.battingOrder,
      captainId: params.captainId,
      viceCaptainId: params.viceCaptainId,
      wicketkeeperId: params.wicketkeeperId,
      currentMatchNumber: league.currentMatchNumber,
    },
    squadMap,
    league.rules as CompetitionRules
  );

  if (!validation.valid) {
    const err = new Error(validation.errors.join(' '));
    (err as any).validation = validation;
    throw err;
  }

  if (params.tactics) {
    const rules = (league.rules as CompetitionRules) || DEFAULT_COMPETITION_RULES;
    const ppToCheck = params.tactics.powerplayField ?? params.tactics.fieldPositions;
    if (ppToCheck?.length) {
      const ppCheck = validateFieldPlacement(ppToCheck, 0, {
        powerplayOvers: rules.powerplayOvers,
        oversPerInnings: rules.oversPerInnings,
        autoCorrect: false,
      });
      if (!ppCheck.valid) {
        throw new Error(ppCheck.reason || 'Invalid Powerplay field configuration.');
      }
    }
    if (params.tactics.middleOversField?.length) {
      const midCheck = validateFieldPlacement(params.tactics.middleOversField, 6, {
        powerplayOvers: rules.powerplayOvers,
        oversPerInnings: rules.oversPerInnings,
        autoCorrect: false,
      });
      if (!midCheck.valid) {
        throw new Error(midCheck.reason || 'Invalid Middle Overs field configuration.');
      }
    }
    if (params.tactics.deathOversField?.length) {
      const deathCheck = validateFieldPlacement(params.tactics.deathOversField, 15, {
        powerplayOvers: rules.powerplayOvers,
        oversPerInnings: rules.oversPerInnings,
        autoCorrect: false,
      });
      if (!deathCheck.valid) {
        throw new Error(deathCheck.reason || 'Invalid Death Overs field configuration.');
      }
    }
    if (params.tactics.preMatchBowlingPlan) {
      const xiPlayers = params.playerIds.map((id) => squadMap.get(id)!).filter(Boolean);
      const planCheck = validatePreMatchBowlingPlan(params.tactics.preMatchBowlingPlan, xiPlayers, rules);
      if (!planCheck.valid) {
        throw new Error(planCheck.errors[0] || 'Invalid 20-over bowling plan.');
      }
    }
  }

  // Update squad default XI
  await db
    .update(squads)
    .set({
      captainId: params.captainId,
      viceCaptainId: params.viceCaptainId,
      wicketkeeperId: params.wicketkeeperId,
      ...(params.tactics ? { defaultTactics: params.tactics as unknown as Record<string, unknown> } : {}),
    })
    .where(eq(squads.id, squadId));

  const xiSet = new Set(params.playerIds);
  for (const p of squadList) {
    const orderIdx = params.battingOrder.indexOf(p.id);
    await db
      .update(squadPlayers)
      .set({
        inPlayingXI: xiSet.has(p.id),
        battingOrder: orderIdx >= 0 ? orderIdx + 1 : 99,
      })
      .where(and(eq(squadPlayers.squadId, squadId), eq(squadPlayers.playerId, p.id)));
  }

  if (params.fixtureId) {
    const existingXi = await db
      .select()
      .from(playingXis)
      .where(and(eq(playingXis.fixtureId, params.fixtureId), eq(playingXis.franchiseId, params.franchiseId)));
    if (existingXi[0]) {
      await db
        .update(playingXis)
        .set({
          playerIds: params.playerIds,
          battingOrder: params.battingOrder,
          captainId: params.captainId,
          viceCaptainId: params.viceCaptainId,
          wicketkeeperId: params.wicketkeeperId,
          confirmed: true,
        })
        .where(eq(playingXis.id, existingXi[0].id));
    } else {
      await db.insert(playingXis).values({
        id: `xi_${crypto.randomUUID()}`,
        fixtureId: params.fixtureId,
        franchiseId: params.franchiseId,
        playerIds: params.playerIds,
        battingOrder: params.battingOrder,
        captainId: params.captainId,
        viceCaptainId: params.viceCaptainId,
        wicketkeeperId: params.wicketkeeperId,
        confirmed: true,
      });
    }

    if (params.tactics) {
      const existingTac = await db
        .select()
        .from(matchTactics)
        .where(and(eq(matchTactics.fixtureId, params.fixtureId), eq(matchTactics.franchiseId, params.franchiseId)));
      if (existingTac[0]) {
        await db
          .update(matchTactics)
          .set({ tactics: params.tactics as unknown as Record<string, unknown>, updatedAt: new Date() })
          .where(eq(matchTactics.id, existingTac[0].id));
      } else {
        await db.insert(matchTactics).values({
          id: `tac_${crypto.randomUUID()}`,
          fixtureId: params.fixtureId,
          franchiseId: params.franchiseId,
          tactics: params.tactics as unknown as Record<string, unknown>,
        });
      }
    }
  }

  return { ok: true, validation };
}
