import { eq, asc } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { fixtures, leagueParticipants, playingXis } from '../db/schema.js';

export type ControlType = 'HUMAN' | 'AI';
export type FixtureStatus =
  | 'SCHEDULED'
  | 'IN_PROGRESS'
  | 'AWAITING_HUMAN'
  | 'READY_TO_SIMULATE'
  | 'COMPLETED'
  | 'PAUSED';

export interface FranchiseControlInfo {
  franchiseId: string;
  controlType: ControlType;
  managerUserId: string | null;
  managerName: string;
}

export function normalizeStatus(raw: string): FixtureStatus {
  const upper = raw.toUpperCase();
  if (
    upper === 'SCHEDULED' ||
    upper === 'IN_PROGRESS' ||
    upper === 'AWAITING_HUMAN' ||
    upper === 'READY_TO_SIMULATE' ||
    upper === 'COMPLETED' ||
    upper === 'PAUSED'
  ) {
    return upper as FixtureStatus;
  }
  return 'SCHEDULED';
}

export function buildControlMap(
  participants: Array<{ franchiseId: string; userId: string | null; displayName: string; isAI: boolean }>
): Map<string, FranchiseControlInfo> {
  const map = new Map<string, FranchiseControlInfo>();
  for (const p of participants) {
    const isHuman = !p.isAI && Boolean(p.userId);
    map.set(p.franchiseId, {
      franchiseId: p.franchiseId,
      controlType: isHuman ? 'HUMAN' : 'AI',
      managerUserId: isHuman ? p.userId : null,
      managerName: p.displayName,
    });
  }
  return map;
}

export function computeFixtureControlAndStatus(params: {
  homeFranchiseId: string | null;
  awayFranchiseId: string | null;
  currentStatus: string;
  controlMap: Map<string, FranchiseControlInfo>;
}): {
  homeControlType: ControlType;
  awayControlType: ControlType;
  homeManagerUserId: string | null;
  awayManagerUserId: string | null;
  status: FixtureStatus;
  simulationStatus: 'ELIGIBLE' | 'PROTECTED' | 'DONE' | 'PENDING';
  eligibleForAISim: boolean;
} {
  const norm = normalizeStatus(params.currentStatus);
  const homeCtrl = params.homeFranchiseId ? params.controlMap.get(params.homeFranchiseId) : undefined;
  const awayCtrl = params.awayFranchiseId ? params.controlMap.get(params.awayFranchiseId) : undefined;

  const homeControlType: ControlType = homeCtrl?.controlType ?? 'AI';
  const awayControlType: ControlType = awayCtrl?.controlType ?? 'AI';
  const homeManagerUserId = homeCtrl?.managerUserId ?? null;
  const awayManagerUserId = awayCtrl?.managerUserId ?? null;

  if (norm === 'COMPLETED') {
    return {
      homeControlType,
      awayControlType,
      homeManagerUserId,
      awayManagerUserId,
      status: 'COMPLETED',
      simulationStatus: 'DONE',
      eligibleForAISim: false,
    };
  }

  if (!params.homeFranchiseId || !params.awayFranchiseId) {
    return {
      homeControlType,
      awayControlType,
      homeManagerUserId,
      awayManagerUserId,
      status: 'SCHEDULED',
      simulationStatus: 'PENDING',
      eligibleForAISim: false,
    };
  }

  const involvesHuman = homeControlType === 'HUMAN' || awayControlType === 'HUMAN';

  if (norm === 'IN_PROGRESS' || norm === 'PAUSED') {
    return {
      homeControlType,
      awayControlType,
      homeManagerUserId,
      awayManagerUserId,
      status: norm,
      simulationStatus: involvesHuman ? 'PROTECTED' : 'ELIGIBLE',
      eligibleForAISim: !involvesHuman,
    };
  }

  if (involvesHuman) {
    return {
      homeControlType,
      awayControlType,
      homeManagerUserId,
      awayManagerUserId,
      status: 'AWAITING_HUMAN',
      simulationStatus: 'PROTECTED',
      eligibleForAISim: false,
    };
  }

  return {
    homeControlType: 'AI',
    awayControlType: 'AI',
    homeManagerUserId: null,
    awayManagerUserId: null,
    status: 'READY_TO_SIMULATE',
    simulationStatus: 'ELIGIBLE',
    eligibleForAISim: true,
  };
}

export async function syncLeagueFixturesControl(leagueId: string) {
  const db = await getDb();
  const participants = await db
    .select()
    .from(leagueParticipants)
    .where(eq(leagueParticipants.leagueId, leagueId));
  const controlMap = buildControlMap(participants);

  const allFx = await db
    .select()
    .from(fixtures)
    .where(eq(fixtures.leagueId, leagueId))
    .orderBy(asc(fixtures.matchNumber));

  for (const fx of allFx) {
    const computed = computeFixtureControlAndStatus({
      homeFranchiseId: fx.homeFranchiseId,
      awayFranchiseId: fx.awayFranchiseId,
      currentStatus: fx.status,
      controlMap,
    });

    if (
      fx.homeControlType !== computed.homeControlType ||
      fx.awayControlType !== computed.awayControlType ||
      fx.homeManagerUserId !== computed.homeManagerUserId ||
      fx.awayManagerUserId !== computed.awayManagerUserId ||
      fx.status !== computed.status ||
      fx.simulationStatus !== computed.simulationStatus
    ) {
      await db
        .update(fixtures)
        .set({
          homeControlType: computed.homeControlType,
          awayControlType: computed.awayControlType,
          homeManagerUserId: computed.homeManagerUserId,
          awayManagerUserId: computed.awayManagerUserId,
          status: computed.status,
          simulationStatus: computed.simulationStatus,
        })
        .where(eq(fixtures.id, fx.id));
    }
  }
}

export async function getNextUnlockableFixtureId(leagueId: string): Promise<string | null> {
  const db = await getDb();
  const allFx = await db
    .select()
    .from(fixtures)
    .where(eq(fixtures.leagueId, leagueId))
    .orderBy(asc(fixtures.matchNumber));
  const next = allFx.find(
    (fx) => normalizeStatus(fx.status) !== 'COMPLETED' && Boolean(fx.homeFranchiseId && fx.awayFranchiseId)
  );
  return next?.id ?? null;
}

export async function enrichFixturesWithWaitingInfo(leagueId: string) {
  const db = await getDb();
  await syncLeagueFixturesControl(leagueId);

  const [participants, allFx, allXis] = await Promise.all([
    db.select().from(leagueParticipants).where(eq(leagueParticipants.leagueId, leagueId)),
    db.select().from(fixtures).where(eq(fixtures.leagueId, leagueId)).orderBy(asc(fixtures.matchNumber)),
    db.select().from(playingXis),
  ]);

  const controlMap = buildControlMap(participants);
  const xiByFixture = new Map<string, Set<string>>();
  for (const xi of allXis) {
    if (!xi.confirmed) continue;
    if (!xiByFixture.has(xi.fixtureId)) xiByFixture.set(xi.fixtureId, new Set());
    xiByFixture.get(xi.fixtureId)!.add(xi.franchiseId);
  }

  const nextUnlockable = allFx.find(
    (fx) => normalizeStatus(fx.status) !== 'COMPLETED' && Boolean(fx.homeFranchiseId && fx.awayFranchiseId)
  );

  return allFx.map((fx) => {
    const homeCtrl = fx.homeFranchiseId ? controlMap.get(fx.homeFranchiseId) : undefined;
    const awayCtrl = fx.awayFranchiseId ? controlMap.get(fx.awayFranchiseId) : undefined;
    const confirmedSet = xiByFixture.get(fx.id) || new Set<string>();
    const waitingForManagers: string[] = [];

    if (homeCtrl?.controlType === 'HUMAN' && fx.homeFranchiseId && !confirmedSet.has(fx.homeFranchiseId)) {
      waitingForManagers.push(homeCtrl.managerName);
    }
    if (awayCtrl?.controlType === 'HUMAN' && fx.awayFranchiseId && !confirmedSet.has(fx.awayFranchiseId)) {
      waitingForManagers.push(awayCtrl.managerName);
    }

    const involvesHuman = fx.homeControlType === 'HUMAN' || fx.awayControlType === 'HUMAN';
    const isHumanVsHuman = fx.homeControlType === 'HUMAN' && fx.awayControlType === 'HUMAN';
    const normStatus = normalizeStatus(fx.status);
    const isCompleted = normStatus === 'COMPLETED';
    const isNextFixture = !isCompleted && fx.id === nextUnlockable?.id;
    const isLocked = !isCompleted && !isNextFixture;
    const isAiOnly = !involvesHuman && Boolean(fx.homeFranchiseId && fx.awayFranchiseId);

    return {
      ...fx,
      homeManagerName: homeCtrl?.managerName ?? 'AI',
      awayManagerName: awayCtrl?.managerName ?? 'AI',
      involvesHuman,
      isHumanVsHuman,
      isAiOnly,
      isNextFixture,
      isLocked,
      canSimulateNow: isNextFixture && isAiOnly,
      eligibleForAISim: !isCompleted && isAiOnly,
      waitingForManagers,
      bothHumansSubmitted: isHumanVsHuman
        ? Boolean(fx.homeFranchiseId && fx.awayFranchiseId && confirmedSet.has(fx.homeFranchiseId) && confirmedSet.has(fx.awayFranchiseId))
        : true,
    };
  });
}

// Per-league execution lock + idempotency key store to prevent duplicate concurrent simulations
const leagueLocks = new Map<string, Promise<unknown>>();
const completedIdempotencyKeys = new Map<string, unknown>();

export async function withLeagueSimulationLock<T>(
  leagueId: string,
  idempotencyKey: string | undefined,
  fn: () => Promise<T>
): Promise<T> {
  if (idempotencyKey && completedIdempotencyKeys.has(idempotencyKey)) {
    return completedIdempotencyKeys.get(idempotencyKey) as T;
  }

  const prev = leagueLocks.get(leagueId) || Promise.resolve();
  let release!: () => void;
  const gate = new Promise<void>((res) => {
    release = res;
  });
  const chained = prev.then(() => gate);
  leagueLocks.set(leagueId, chained);

  await prev;
  try {
    const result = await fn();
    if (idempotencyKey) {
      completedIdempotencyKeys.set(idempotencyKey, result);
      if (completedIdempotencyKeys.size > 500) {
        const firstKey = completedIdempotencyKeys.keys().next().value;
        if (firstKey) completedIdempotencyKeys.delete(firstKey);
      }
    }
    return result;
  } finally {
    release();
    if (leagueLocks.get(leagueId) === chained) {
      leagueLocks.delete(leagueId);
    }
  }
}
