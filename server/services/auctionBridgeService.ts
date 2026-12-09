import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { eq, and } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import {
  users,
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
  playerSeasonStats,
  auditEvents,
  auctionGameIntegrations,
  auctionParticipantMappings,
  auctionSquadImports,
} from '../db/schema.js';
import { FRANCHISES, FRANCHISE_BY_CODE, FRANCHISE_BY_ID } from '../../shared/franchises.js';
import { resolveAuctionPlayerPortrait } from '../../shared/auctionAssetMap.js';
import {
  DEFAULT_COMPETITION_RULES,
  type BattingHand,
  type BowlingStyle,
  type PlayerRole,
  type PlayerSummary,
} from '../../shared/types.js';
import { generateIPLSchedule } from '../engine/seasonEngine.js';
import { generateDeterministicConditions } from '../engine/conditions.js';
import { selectAIPlayingXI } from '../engine/aiManager.js';
import { syncLeagueFixturesControl } from './fixtureEligibility.js';
import { resolveAuthoritativeOvr } from './ovrSyncService.js';

const BRIDGE_SYSTEM_USER_ID = 'usr_auction_bridge';

const launchPayloadSchema = z.object({
  auctionRoomId: z.string().min(3).max(120),
  auctionResultId: z.string().min(3).max(120),
  snapshotId: z.string().min(3).max(120).optional(),
  roomCode: z.string().min(2).max(20),
  seasonName: z.string().min(2).max(80).default('TATA IPL 2027'),
  leagueName: z.string().min(2).max(120).optional(),
  auctionMode: z.enum(['solo', 'multiplayer']).optional(),
  completedAt: z.string().optional(),
  selectedHumanFranchise: z.string().optional(),
  dataVersion: z.string().default('1.0'),
  hostUserId: z.string().min(1),
  participants: z.array(
    z.object({
      auctionUserId: z.string().min(1),
      displayName: z.string().min(1).max(60),
      franchiseCode: z.string().min(2).max(10),
      isHost: z.boolean(),
    })
  ),
  bots: z.array(
    z.object({
      franchiseCode: z.string().min(2).max(10),
    })
  ),
  franchises: z.array(
    z.object({
      franchiseCode: z.string().min(2).max(10),
      name: z.string().min(2),
      purseTotalCr: z.number(),
      purseSpentCr: z.number(),
      purseRemainingCr: z.number(),
      squadSize: z.number().int().min(0),
      overseasCount: z.number().int().min(0),
      players: z.array(
        z.object({
          id: z.string().min(1),
          name: z.string().min(1),
          role: z.string().default('Batter'),
          secondaryRole: z.string().nullable().optional(),
          nationality: z.string().default('India'),
          isOverseas: z.boolean().default(false),
          priceCr: z.number().min(0),
          purchaseType: z.enum(['RETAINED', 'PURCHASED']),
          battingHand: z.string().nullable().optional(),
          bowlingStyle: z.string().nullable().optional(),
          age: z.number().int().min(15).max(55).nullable().optional(),
          photoPath: z.string().nullable().optional(),
          ovr: z.number().min(1).max(100).nullable().optional(),
          primaryTrait: z.string().nullable().optional(),
          secondaryTrait: z.string().nullable().optional(),
          weakness: z.string().nullable().optional(),
          originalSourceData: z.record(z.unknown()).optional(),
        })
      ),
    })
  ),
});

export type LaunchAuctionLeaguePayload = z.infer<typeof launchPayloadSchema>;

function makeRoomCode(): string {
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function normalizeName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function mapRole(rawRole: string, bowlingStyle?: string | null): PlayerRole {
  const r = rawRole.toLowerCase();
  if (r.includes('wicket') || r.includes('keeper') || r === 'wk') {
    return 'Wicketkeeper Batter';
  }
  if (r.includes('all')) {
    return 'All-rounder';
  }
  if (r.includes('bowl')) {
    const bs = (bowlingStyle || '').toLowerCase();
    if (bs.includes('spin') || bs.includes('break') || bs.includes('orthodox') || bs.includes('chinaman')) {
      return 'Spin Bowler';
    }
    return 'Fast Bowler';
  }
  return 'Batter';
}

function mapBattingHand(raw?: string | null): BattingHand {
  if (!raw) return 'Right';
  return raw.toLowerCase().includes('l') ? 'Left' : 'Right';
}

function mapBowlingStyle(raw?: string | null, role?: PlayerRole): BowlingStyle {
  const s = (raw || '').toLowerCase();
  if (!s || s === 'none' || s === 'n/a') {
    if (role === 'Fast Bowler') return 'Right-arm Fast';
    if (role === 'Spin Bowler') return 'Right-arm Offbreak';
    if (role === 'All-rounder') return 'Right-arm Medium';
    return 'None';
  }
  const isLeft = s.includes('left');
  if (s.includes('fast') || s.includes('pace')) {
    return isLeft ? 'Left-arm Fast' : 'Right-arm Fast';
  }
  if (s.includes('medium')) {
    return isLeft ? 'Left-arm Medium' : 'Right-arm Medium';
  }
  if (s.includes('legbreak') || s.includes('leg-break') || s.includes('googly')) {
    return isLeft ? 'Left-arm Wrist-spin' : 'Right-arm Legbreak';
  }
  if (s.includes('orthodox')) {
    return 'Left-arm Orthodox';
  }
  if (s.includes('wrist') || s.includes('chinaman')) {
    return 'Left-arm Wrist-spin';
  }
  if (s.includes('offbreak') || s.includes('off-break') || s.includes('spin')) {
    return isLeft ? 'Left-arm Orthodox' : 'Right-arm Offbreak';
  }
  return role === 'Spin Bowler' ? 'Right-arm Offbreak' : role === 'Fast Bowler' ? 'Right-arm Fast' : 'None';
}

function buildBaselineRatings(role: PlayerRole, bowlingStyle: BowlingStyle, priceCr: number) {
  // Scale baseline slightly by auction value (within realistic 66-86 bounds) without fabricating extremes
  const tierBoost = Math.min(10, Math.floor(priceCr / 2.5));
  const isPureBatter = role.includes('Batter');
  const isWK = role.includes('Wicketkeeper');
  const isAR = role.includes('All-rounder');
  const isBowler = role.includes('Bowler');

  const bat = isPureBatter || isWK ? 74 + tierBoost : isAR ? 70 + tierBoost : 42;
  const bowl = isBowler ? 74 + tierBoost : isAR ? 70 + tierBoost : bowlingStyle === 'None' ? 25 : 40;
  const field = isWK ? 78 : 72 + Math.floor(tierBoost / 2);
  const overall = Math.round(isAR ? (bat + bowl) / 2 + 2 : isBowler ? bowl * 0.7 + bat * 0.15 + field * 0.15 : bat * 0.72 + field * 0.18 + bowl * 0.1);
  return { bat, bowl, field, overall };
}

async function ensureBridgeSystemUser() {
  const db = await getDb();
  const existing = await db.select().from(users).where(eq(users.id, BRIDGE_SYSTEM_USER_ID));
  if (!existing[0]) {
    const hash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 8);
    await db
      .insert(users)
      .values({
        id: BRIDGE_SYSTEM_USER_ID,
        email: 'auction-bridge@ipl-strategy.local',
        username: 'auction_bridge',
        displayName: 'Auction Bridge',
        passwordHash: hash,
      })
      .onConflictDoNothing();
  }
}

export async function launchLeagueFromAuction(rawPayload: unknown) {
  const parsed = launchPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error(
      `Invalid auction launch payload: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`
    );
  }

  const payload = parsed.data;
  const db = await getDb();

  // 1. Idempotency check
  const existingRows = await db
    .select()
    .from(auctionGameIntegrations)
    .where(eq(auctionGameIntegrations.auctionRoomId, payload.auctionRoomId));

  if (existingRows[0] && existingRows[0].importStatus === 'COMPLETED') {
    const existing = existingRows[0];
    const [leagueRow] = await db.select().from(leagues).where(eq(leagues.id, existing.cricketLeagueId));
    const mappings = await db
      .select()
      .from(auctionParticipantMappings)
      .where(eq(auctionParticipantMappings.integrationId, existing.id));

    return {
      ok: true as const,
      idempotent: true,
      integrationId: existing.id,
      leagueId: existing.cricketLeagueId,
      leagueMode: leagueRow?.mode || 'multiplayer_live',
      leagueName: leagueRow?.name || '',
      roomCode: leagueRow?.roomCode || '',
      missingPlayerReport: existing.missingPlayerReport,
      participantInvites: mappings.map((m) => ({
        auctionUserId: m.auctionUserId,
        displayName: m.displayName,
        franchiseId: m.franchiseId,
        franchiseCode: FRANCHISE_BY_ID[m.franchiseId]?.code || '',
        isHost: m.isHost,
        inviteToken: m.inviteToken,
      })),
    };
  }

  // 2. Validate 10 franchises
  const franchiseCodeSet = new Set(payload.franchises.map((f) => f.franchiseCode.toUpperCase()));
  for (const f of FRANCHISES) {
    if (!franchiseCodeSet.has(f.code)) {
      throw new Error(`Missing franchise squad in auction export: ${f.code}`);
    }
  }

  const isSolo =
    payload.auctionMode === 'solo' ||
    (payload.participants.length === 1 &&
      payload.bots.length === 9 &&
      (payload.auctionRoomId.startsWith('solo-') || payload.auctionRoomId.startsWith('solo_')));

  if (isSolo && (payload.participants.length !== 1 || payload.bots.length !== 9)) {
    throw new Error('Solo auction import must contain exactly 1 human franchise and 9 AI franchises');
  }

  const leagueMode = isSolo ? 'single_player' : 'multiplayer_live';
  const leagueStatus = isSolo ? 'active' : 'lobby';
  const leagueName =
    payload.leagueName ||
    (isSolo ? `IPL 2027 — Auction League (${payload.roomCode})` : `IPL ${payload.roomCode} Auction Season`);

  await ensureBridgeSystemUser();

  const leagueId = `lg_${crypto.randomUUID()}`;
  const roomCode = makeRoomCode();
  const integrationId = `agi_${crypto.randomUUID()}`;
  const rules = { ...DEFAULT_COMPETITION_RULES };
  const missingPlayerReport: Array<{
    externalPlayerId: string;
    name: string;
    franchiseCode: string;
    reason: string;
    resolution: string;
  }> = [];

  const participantInvites: Array<{
    auctionUserId: string;
    displayName: string;
    franchiseId: string;
    franchiseCode: string;
    isHost: boolean;
    inviteToken: string;
  }> = [];

  await db.transaction(async (tx) => {
    // Clean up any prior failed attempt for this auctionRoomId
    if (existingRows[0]) {
      await tx.delete(auctionGameIntegrations).where(eq(auctionGameIntegrations.id, existingRows[0].id));
    }

    await tx.insert(leagues).values({
      id: leagueId,
      name: leagueName,
      seasonName: payload.seasonName || 'TATA IPL 2027',
      mode: leagueMode,
      status: leagueStatus,
      hostUserId: BRIDGE_SYSTEM_USER_ID,
      roomCode,
      rules,
    });

    await tx.insert(leagueInvitations).values({
      id: `inv_${crypto.randomUUID()}`,
      leagueId,
      token: crypto.randomBytes(12).toString('hex'),
      createdByUserId: BRIDGE_SYSTEM_USER_ID,
      maxUses: 10,
      usesCount: 0,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    });

    await tx.insert(auctionGameIntegrations).values({
      id: integrationId,
      auctionRoomId: payload.auctionRoomId,
      auctionResultId: payload.auctionResultId,
      cricketLeagueId: leagueId,
      hostAuctionUserId: payload.hostUserId,
      importStatus: 'COMPLETED',
      dataVersion: payload.dataVersion || '1.0',
      missingPlayerReport: [],
    });

    const humanFranchiseIds = new Set<string>();
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    for (const part of payload.participants) {
      const code = part.franchiseCode.toUpperCase();
      const franchise = FRANCHISE_BY_CODE[code];
      if (!franchise) {
        throw new Error(`Unknown franchise code for participant ${part.displayName}: ${part.franchiseCode}`);
      }
      humanFranchiseIds.add(franchise.id);

      const inviteToken = `auc_${crypto.randomBytes(16).toString('hex')}`;
      await tx.insert(auctionParticipantMappings).values({
        id: `apm_${crypto.randomUUID()}`,
        integrationId,
        auctionRoomId: payload.auctionRoomId,
        auctionUserId: part.auctionUserId,
        displayName: part.displayName,
        franchiseId: franchise.id,
        isHost: part.isHost,
        inviteToken,
        invitationStatus: 'PENDING',
        expiresAt,
      });

      participantInvites.push({
        auctionUserId: part.auctionUserId,
        displayName: part.displayName,
        franchiseId: franchise.id,
        franchiseCode: franchise.code,
        isHost: part.isHost,
        inviteToken,
      });
    }

    // Add AI participants for all non-human franchises (preserving AI ownership from auction)
    const aiParticipantRows = FRANCHISES.filter((f) => !humanFranchiseIds.has(f.id)).map((f) => ({
      id: `lp_${crypto.randomUUID()}`,
      leagueId,
      userId: null,
      franchiseId: f.id,
      displayName: `${f.shortName} AI`,
      isAI: true,
      aiPersonality: f.aiPersonality,
      isReady: true,
      isConnected: true,
    }));
    if (aiParticipantRows.length > 0) {
      await tx.insert(leagueParticipants).values(aiParticipantRows);
    }

    // Load master players & attributes for matching
    const masterPlayers = await tx.select().from(players);
    const masterAttrs = await tx.select().from(playerAttributes);
    const attrByPlayerId = new Map(masterAttrs.map((a) => [a.playerId, a]));
    const byExtId = new Map(
      masterPlayers.filter((p) => p.externalPlayerId).map((p) => [p.externalPlayerId!, p])
    );
    const byNormName = new Map(masterPlayers.map((p) => [normalizeName(p.name), p]));

    const newMasterPlayersBatch: Array<typeof players.$inferInsert> = [];
    const newMasterAttrsBatch: Array<typeof playerAttributes.$inferInsert> = [];
    const squadImportBatch: Array<typeof auctionSquadImports.$inferInsert> = [];
    const squadPlayersBatch: Array<typeof squadPlayers.$inferInsert> = [];
    const seasonStatsBatch: Array<typeof playerSeasonStats.$inferInsert> = [];
    const pointsTableBatch: Array<typeof pointsTables.$inferInsert> = [];
    const squadRowsBatch: Array<{ squadId: string; captainId: string | null; viceCaptainId: string | null; wicketkeeperId: string | null; defaultTactics: Record<string, unknown> | null }> = [];

    for (const fData of payload.franchises) {
      const f = FRANCHISE_BY_CODE[fData.franchiseCode.toUpperCase()];
      if (!f) {
        throw new Error(`Unknown franchise code: ${fData.franchiseCode}`);
      }

      const squadId = `sq_${crypto.randomUUID()}`;
      await tx.insert(squads).values({
        id: squadId,
        leagueId,
        franchiseId: f.id,
      });

      const squadSummaryList: PlayerSummary[] = [];
      const seenPlayerIds = new Set<string>();

      for (const pl of fData.players) {
        let master = byExtId.get(pl.id) || byNormName.get(normalizeName(pl.name));
        const { portraitUrl, assetVerified } = resolveAuctionPlayerPortrait(pl.photoPath);
        const ovrResolution = resolveAuthoritativeOvr({
          externalPlayerId: pl.id,
          id: master?.id,
          name: pl.name,
          explicitOvr: pl.ovr ?? null,
        });
        const authoritativeOvr = ovrResolution.ovr;
        const intel = ovrResolution.intel;

        if (!master) {
          const role = mapRole(pl.role, pl.bowlingStyle);
          const battingHand = mapBattingHand(pl.battingHand);
          const bowlingStyle = mapBowlingStyle(pl.bowlingStyle, role);
          const ratings = buildBaselineRatings(role, bowlingStyle, pl.priceCr);
          const finalOvr = authoritativeOvr ?? ratings.overall;
          const newPlayerId = `plr-auc-${crypto.randomBytes(5).toString('hex')}`;
          const priceLakh = Math.max(0, Math.round(pl.priceCr * 100));
          const bp = intel?.battingProfile;
          const bwl = intel?.bowlingProfile;
          const intVal = (v: number | undefined | null, fallback: number) =>
            Math.round(typeof v === 'number' && Number.isFinite(v) ? v : fallback);

          const newAttr = {
            playerId: newPlayerId,
            battingTechnique: intVal(bp?.defensiveTechnique, ratings.bat),
            power: intVal(bp?.battingPower, ratings.bat),
            timing: intVal(bp?.timing, ratings.bat),
            againstPace: intVal(bp?.paceHandling, ratings.bat),
            againstSpin: intVal(bp?.spinHandling, ratings.bat - 1),
            runningBetweenWickets: intVal(bp?.strikeRotation, 72),
            boundaryAbility: intVal(bp?.boundaryFrequency, ratings.bat),
            finishingAbility: intVal(bp?.deathOverPerformance, Math.max(55, ratings.bat - 2)),
            composure: intVal(bp?.pressureHandling, 72),
            pace: intVal(bwl?.pace, bowlingStyle.includes('Fast') || bowlingStyle.includes('Medium') ? ratings.bowl : 25),
            swing: intVal(bwl?.swing, bowlingStyle.includes('Fast') ? ratings.bowl - 2 : 25),
            seam: intVal(bwl?.seamMovement, bowlingStyle.includes('Fast') || bowlingStyle.includes('Medium') ? ratings.bowl - 2 : 25),
            spin: intVal(bwl?.spin, bowlingStyle.includes('break') || bowlingStyle.includes('Orthodox') || bowlingStyle.includes('Wrist') ? ratings.bowl : 25),
            control: intVal(bwl?.lineControl, ratings.bowl),
            accuracy: intVal(bwl?.accuracy, ratings.bowl),
            variations: intVal(bwl?.variation, Math.max(30, ratings.bowl - 3)),
            yorkerSkill: intVal(bwl?.yorkerExecution, Math.max(30, ratings.bowl - 4)),
            slowerBallSkill: intVal(bwl?.slowerBallExecution, Math.max(30, ratings.bowl - 3)),
            deathOverSkill: intVal(bwl?.deathOverEffectiveness, Math.max(30, ratings.bowl - 4)),
            catching: ratings.field,
            groundFielding: ratings.field,
            throwing: ratings.field,
            reflexes: ratings.field,
            fitness: 94,
            stamina: 90,
            confidence: 76,
            form: 74,
            pressureHandling: intVal(bwl?.pressureHandling ?? bp?.pressureHandling, 74),
          };

          master = {
            id: newPlayerId,
            externalPlayerId: pl.id,
            name: pl.name,
            nationality: pl.nationality || 'India',
            isOverseas: pl.isOverseas,
            age: pl.age ?? 26,
            role,
            battingHand,
            bowlingStyle,
            defaultFranchiseId: f.id,
            portraitUrl,
            battingRating: ratings.bat,
            bowlingRating: ratings.bowl,
            fieldingRating: ratings.field,
            overallRating: finalOvr,
            basePrice: priceLakh,
          };

          newMasterPlayersBatch.push(master);
          newMasterAttrsBatch.push(newAttr);

          byExtId.set(pl.id, master);
          byNormName.set(normalizeName(pl.name), master);
          attrByPlayerId.set(newPlayerId, newAttr);

          missingPlayerReport.push({
            externalPlayerId: pl.id,
            name: pl.name,
            franchiseCode: f.code,
            reason: 'No pre-seeded master player match',
            resolution: 'Created player record from auction data',
          });
        } else {
          const patch: Partial<{ portraitUrl: string; overallRating: number }> = {};
          if (assetVerified && master.portraitUrl !== portraitUrl) {
            patch.portraitUrl = portraitUrl;
          }
          if (authoritativeOvr !== null && master.overallRating !== authoritativeOvr) {
            patch.overallRating = authoritativeOvr;
          }
          if (Object.keys(patch).length > 0) {
            await tx.update(players).set(patch).where(eq(players.id, master.id));
            master = { ...master, ...patch };
          }
        }

        if (seenPlayerIds.has(master.id)) continue;
        seenPlayerIds.add(master.id);

        const priceLakh = Math.max(0, Math.round(pl.priceCr * 100));
        const baseSource = (pl.originalSourceData || pl) as Record<string, unknown>;
        squadImportBatch.push({
          id: `asi_${crypto.randomUUID()}`,
          integrationId,
          auctionResultId: payload.auctionResultId,
          franchiseId: f.id,
          playerId: master.id,
          externalPlayerId: pl.id,
          playerName: pl.name,
          playerRole: pl.role,
          nationality: pl.nationality,
          purchaseType: pl.purchaseType,
          purchasePriceLakh: priceLakh,
          originalSourceData:
            authoritativeOvr !== null ? { ...baseSource, ovr: authoritativeOvr } : baseSource,
        });

        const attr = attrByPlayerId.get(master.id);
        squadSummaryList.push({
          id: master.id,
          name: master.name,
          nationality: master.nationality,
          isOverseas: master.isOverseas,
          age: master.age,
          role: master.role as PlayerRole,
          battingHand: master.battingHand as BattingHand,
          bowlingStyle: master.bowlingStyle as BowlingStyle,
          battingRating: master.battingRating,
          bowlingRating: master.bowlingRating,
          fieldingRating: master.fieldingRating,
          overallRating: master.overallRating,
          portraitUrl: master.portraitUrl,
          franchiseId: f.id,
          purchasePrice: priceLakh,
          fitness: attr?.fitness ?? 94,
          form: attr?.form ?? 74,
          confidence: attr?.confidence ?? 76,
          attributes: attr as unknown as PlayerSummary['attributes'],
        });
      }

      // Compute default Playing XI if squad has >= 11 players
      let xiSet = new Set<string>();
      let battingOrder: string[] = [];
      let captainId: string | null = squadSummaryList[0]?.id ?? null;
      let viceCaptainId: string | null = squadSummaryList[1]?.id ?? captainId;
      let wicketkeeperId: string | null =
        squadSummaryList.find((p) => p.role.includes('Wicketkeeper'))?.id ?? captainId;
      let defaultTactics: Record<string, unknown> | null = null;

      if (squadSummaryList.length >= 11) {
        const defaultXI = selectAIPlayingXI(
          squadSummaryList,
          f.aiPersonality,
          generateDeterministicConditions(f.id, `${leagueId}:init`),
          1,
          rules
        );
        xiSet = new Set(defaultXI.playerIds);
        battingOrder = defaultXI.battingOrder;
        captainId = defaultXI.captainId;
        viceCaptainId = defaultXI.viceCaptainId;
        wicketkeeperId = defaultXI.wicketkeeperId;
        defaultTactics = defaultXI.tactics as unknown as Record<string, unknown>;
      } else {
        xiSet = new Set(squadSummaryList.map((p) => p.id));
        battingOrder = squadSummaryList.map((p) => p.id);
      }

      squadRowsBatch.push({ squadId, captainId, viceCaptainId, wicketkeeperId, defaultTactics });

      for (let i = 0; i < squadSummaryList.length; i++) {
        const p = squadSummaryList[i];
        const orderIdx = battingOrder.indexOf(p.id);
        squadPlayersBatch.push({
          id: `sp_${crypto.randomUUID()}`,
          squadId,
          playerId: p.id,
          purchasePrice: p.purchasePrice ?? 200,
          inPlayingXI: xiSet.has(p.id),
          battingOrder: orderIdx >= 0 ? orderIdx + 1 : 99,
          bowlingPriority: p.bowlingStyle !== 'None' ? Math.max(1, 100 - p.bowlingRating) : 99,
          fitness: p.fitness,
          form: p.form,
          confidence: p.confidence,
        });

        seasonStatsBatch.push({
          id: `pss_${crypto.randomUUID()}`,
          leagueId,
          playerId: p.id,
          franchiseId: f.id,
        });
      }

      pointsTableBatch.push({
        id: `pt_${crypto.randomUUID()}`,
        leagueId,
        franchiseId: f.id,
      });
    }

    if (newMasterPlayersBatch.length > 0) {
      await tx.insert(players).values(newMasterPlayersBatch);
    }
    if (newMasterAttrsBatch.length > 0) {
      await tx.insert(playerAttributes).values(newMasterAttrsBatch);
    }
    if (squadImportBatch.length > 0) {
      await tx.insert(auctionSquadImports).values(squadImportBatch);
    }
    for (const sqMeta of squadRowsBatch) {
      await tx
        .update(squads)
        .set({
          captainId: sqMeta.captainId,
          viceCaptainId: sqMeta.viceCaptainId,
          wicketkeeperId: sqMeta.wicketkeeperId,
          defaultTactics: sqMeta.defaultTactics,
        })
        .where(eq(squads.id, sqMeta.squadId));
    }
    if (squadPlayersBatch.length > 0) {
      await tx.insert(squadPlayers).values(squadPlayersBatch);
    }
    if (seasonStatsBatch.length > 0) {
      await tx.insert(playerSeasonStats).values(seasonStatsBatch).onConflictDoNothing();
    }
    if (pointsTableBatch.length > 0) {
      await tx.insert(pointsTables).values(pointsTableBatch);
    }

    // Update missingPlayerReport on integration record
    await tx
      .update(auctionGameIntegrations)
      .set({ missingPlayerReport })
      .where(eq(auctionGameIntegrations.id, integrationId));

    // Generate 70-match IPL schedule + deterministic conditions in bulk
    const schedule = generateIPLSchedule(leagueId);
    const fixtureBatch: Array<typeof fixtures.$inferInsert> = [];
    const conditionsBatch: Array<typeof matchConditions.$inferInsert> = [];
    for (const fx of schedule) {
      const fixtureId = `fx_${leagueId}_${fx.matchNumber}`;
      fixtureBatch.push({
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
      conditionsBatch.push({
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
    if (fixtureBatch.length > 0) {
      await tx.insert(fixtures).values(fixtureBatch);
    }
    if (conditionsBatch.length > 0) {
      await tx.insert(matchConditions).values(conditionsBatch);
    }

    await tx.insert(auditEvents).values({
      id: `aud_${crypto.randomUUID()}`,
      leagueId,
      eventType: 'AUCTION_LEAGUE_CREATED',
      payload: {
        auctionRoomId: payload.auctionRoomId,
        roomCode: payload.roomCode,
        integrationId,
        participantsCount: payload.participants.length,
        missingPlayersCount: missingPlayerReport.length,
      },
    });
  });

  await syncLeagueFixturesControl(leagueId);

  return {
    ok: true,
    idempotent: false,
    integrationId,
    leagueId,
    leagueMode,
    leagueName,
    roomCode,
    missingPlayerReport,
    participantInvites,
  };
}

export async function getAuctionHandoffStatus(auctionRoomId: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(auctionGameIntegrations)
    .where(eq(auctionGameIntegrations.auctionRoomId, auctionRoomId));

  const existing = rows[0];
  if (!existing || existing.importStatus !== 'COMPLETED') {
    return { ok: true as const, launched: false as const };
  }

  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.id, existing.cricketLeagueId));
  const mappings = await db
    .select()
    .from(auctionParticipantMappings)
    .where(eq(auctionParticipantMappings.integrationId, existing.id));

  return {
    ok: true as const,
    launched: true as const,
    idempotent: true as const,
    integrationId: existing.id,
    leagueId: existing.cricketLeagueId,
    leagueMode: leagueRow?.mode || 'multiplayer_live',
    leagueName: leagueRow?.name || '',
    roomCode: leagueRow?.roomCode || '',
    missingPlayerReport: existing.missingPlayerReport,
    participantInvites: mappings.map((m) => ({
      auctionUserId: m.auctionUserId,
      displayName: m.displayName,
      franchiseId: m.franchiseId,
      franchiseCode: FRANCHISE_BY_ID[m.franchiseId]?.code || '',
      isHost: m.isHost,
      inviteToken: m.inviteToken,
    })),
  };
}

export async function getAuctionInviteInfo(inviteToken: string) {
  const db = await getDb();
  const mappings = await db
    .select()
    .from(auctionParticipantMappings)
    .where(eq(auctionParticipantMappings.inviteToken, inviteToken));

  const mapping = mappings[0];
  if (!mapping) {
    return null;
  }

  const [integration] = await db
    .select()
    .from(auctionGameIntegrations)
    .where(eq(auctionGameIntegrations.id, mapping.integrationId));

  if (!integration) {
    return null;
  }

  const [league] = await db
    .select()
    .from(leagues)
    .where(eq(leagues.id, integration.cricketLeagueId));

  const franchise = FRANCHISE_BY_ID[mapping.franchiseId];
  const expired = mapping.expiresAt < new Date() || mapping.invitationStatus === 'EXPIRED';

  return {
    mapping: {
      id: mapping.id,
      auctionRoomId: mapping.auctionRoomId,
      displayName: mapping.displayName,
      franchiseId: mapping.franchiseId,
      isHost: mapping.isHost,
      invitationStatus: expired ? 'EXPIRED' : mapping.invitationStatus,
      cricketUserId: mapping.cricketUserId,
      expiresAt: mapping.expiresAt,
    },
    expired,
    integration: {
      id: integration.id,
      auctionRoomId: integration.auctionRoomId,
      cricketLeagueId: integration.cricketLeagueId,
      importStatus: integration.importStatus,
    },
    league: league || null,
    franchise: franchise || null,
  };
}

export async function claimAuctionInvite(params: {
  inviteToken: string;
  userId: string;
  userDisplayName: string;
  overrideDisplayName?: string;
}) {
  const db = await getDb();
  const mappings = await db
    .select()
    .from(auctionParticipantMappings)
    .where(eq(auctionParticipantMappings.inviteToken, params.inviteToken));

  const mapping = mappings[0];
  if (!mapping) {
    throw new Error('Auction invitation not found');
  }

  if (mapping.expiresAt < new Date() || mapping.invitationStatus === 'EXPIRED') {
    await db
      .update(auctionParticipantMappings)
      .set({ invitationStatus: 'EXPIRED' })
      .where(eq(auctionParticipantMappings.id, mapping.id));
    throw new Error('This auction invitation has expired');
  }

  if (mapping.cricketUserId && mapping.cricketUserId !== params.userId) {
    throw new Error('This franchise invitation is already claimed by another manager account');
  }

  const [integration] = await db
    .select()
    .from(auctionGameIntegrations)
    .where(eq(auctionGameIntegrations.id, mapping.integrationId));
  if (!integration) {
    throw new Error('Integration record not found');
  }

  const leagueId = integration.cricketLeagueId;
  const franchise = FRANCHISE_BY_ID[mapping.franchiseId];
  if (!franchise) {
    throw new Error('Mapped franchise not found');
  }

  const resolvedDisplayName =
    (params.overrideDisplayName && params.overrideDisplayName.trim()) ||
    mapping.displayName ||
    params.userDisplayName;

  let reconnected = false;

  await db.transaction(async (tx) => {
    // If host, transfer league hostUserId from bridge user to actual cricket user
    if (mapping.isHost) {
      await tx
        .update(leagues)
        .set({ hostUserId: params.userId })
        .where(eq(leagues.id, leagueId));
      await tx
        .update(auctionGameIntegrations)
        .set({ hostCricketUserId: params.userId, updatedAt: new Date() })
        .where(eq(auctionGameIntegrations.id, integration.id));
      await tx
        .update(leagueInvitations)
        .set({ createdByUserId: params.userId })
        .where(eq(leagueInvitations.leagueId, leagueId));
    }

    const existingForUser = await tx
      .select()
      .from(leagueParticipants)
      .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.userId, params.userId)));

    if (existingForUser[0]) {
      reconnected = true;
      await tx
        .update(leagueParticipants)
        .set({
          isConnected: true,
          displayName: resolvedDisplayName,
        })
        .where(eq(leagueParticipants.id, existingForUser[0].id));
    } else {
      const existingForFranchise = await tx
        .select()
        .from(leagueParticipants)
        .where(
          and(
            eq(leagueParticipants.leagueId, leagueId),
            eq(leagueParticipants.franchiseId, mapping.franchiseId)
          )
        );

      if (existingForFranchise[0]) {
        if (!existingForFranchise[0].isAI && existingForFranchise[0].userId !== params.userId) {
          throw new Error('This franchise is already controlled by another human manager');
        }
        await tx
          .update(leagueParticipants)
          .set({
            userId: params.userId,
            displayName: resolvedDisplayName,
            isAI: false,
            isReady: mapping.isHost ? true : existingForFranchise[0].isReady,
            isConnected: true,
          })
          .where(eq(leagueParticipants.id, existingForFranchise[0].id));
      } else {
        await tx.insert(leagueParticipants).values({
          id: `lp_${crypto.randomUUID()}`,
          leagueId,
          userId: params.userId,
          franchiseId: mapping.franchiseId,
          displayName: resolvedDisplayName,
          isAI: false,
          aiPersonality: franchise.aiPersonality,
          isReady: mapping.isHost,
          isConnected: true,
        });
      }
    }

    await tx
      .update(auctionParticipantMappings)
      .set({
        cricketUserId: params.userId,
        invitationStatus: 'JOINED',
        joinedAt: mapping.joinedAt || new Date(),
      })
      .where(eq(auctionParticipantMappings.id, mapping.id));
  });

  await syncLeagueFixturesControl(leagueId);

  const [leagueRow] = await db.select().from(leagues).where(eq(leagues.id, leagueId));

  return {
    ok: true,
    leagueId,
    leagueMode: leagueRow?.mode || 'multiplayer_live',
    franchiseId: mapping.franchiseId,
    franchiseCode: franchise.code,
    isHost: mapping.isHost,
    reconnected,
  };
}
