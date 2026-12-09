import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '../db/index.js';
import { auctionImports } from '../db/schema.js';
import { requireAuth } from '../middleware/auth.js';
import {
  confirmAuctionImport,
  generateSampleAuctionPayload,
  previewAndStoreAuctionImport,
} from '../services/auctionService.js';
import {
  claimAuctionInvite,
  getAuctionHandoffStatus,
  getAuctionInviteInfo,
  launchLeagueFromAuction,
} from '../services/auctionBridgeService.js';

export const auctionRouter = Router();

function requireAuctionApiKey(req: any, res: any): boolean {
  const expected = process.env.AUCTION_IMPORT_API_KEY || 'dev-auction-import-secret-key';
  const provided = req.headers['x-auction-api-key'];
  if (!provided || provided !== expected) {
    res.status(401).json({ error: 'Unauthorized auction bridge request' });
    return false;
  }
  return true;
}

auctionRouter.post('/launch-league', async (req, res) => {
  if (!requireAuctionApiKey(req, res)) return;
  try {
    const result = await launchLeagueFromAuction(req.body);
    const io = req.app.get('io');
    if (io && result.leagueId) {
      io.to(`league:${result.leagueId}`).emit('cricket_game:squads_imported', {
        leagueId: result.leagueId,
        integrationId: result.integrationId,
      });
    }
    res.status(result.idempotent ? 200 : 201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Failed to launch league from auction' });
  }
});

auctionRouter.get('/handoff-status/:auctionRoomId', async (req, res) => {
  if (!requireAuctionApiKey(req, res)) return;
  try {
    const status = await getAuctionHandoffStatus(req.params.auctionRoomId);
    res.json(status);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Failed to check auction handoff status' });
  }
});

auctionRouter.get('/invite/:inviteToken', async (req, res) => {
  try {
    const info = await getAuctionInviteInfo(String(req.params.inviteToken));
    if (!info) {
      res.status(404).json({ error: 'Auction invitation not found' });
      return;
    }
    res.json(info);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

auctionRouter.post('/claim-invite', requireAuth, async (req, res) => {
  const schema = z.object({
    inviteToken: z.string().min(4),
    displayName: z.string().min(2).max(50).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid claim invite payload' });
    return;
  }
  try {
    const result = await claimAuctionInvite({
      inviteToken: parsed.data.inviteToken,
      userId: req.user!.id,
      userDisplayName: req.user!.displayName,
      overrideDisplayName: parsed.data.displayName,
    });
    const io = req.app.get('io');
    if (io) {
      io.to(`league:${result.leagueId}`).emit('league:updated', { leagueId: result.leagueId });
      io.to(`league:${result.leagueId}`).emit('cricket_game:participant_joined', {
        leagueId: result.leagueId,
        franchiseId: result.franchiseId,
        userId: req.user!.id,
      });
    }
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

auctionRouter.get('/sample', requireAuth, (_req, res) => {
  res.json({ sample: generateSampleAuctionPayload() });
});

auctionRouter.post('/import', requireAuth, async (req, res) => {
  try {
    const result = await previewAndStoreAuctionImport(req.body, req.user?.id);
    res.status(201).json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

auctionRouter.get('/import/:auctionId', requireAuth, async (req, res) => {
  const db = await getDb();
  const rows = await db
    .select()
    .from(auctionImports)
    .where(eq(auctionImports.auctionId, String(req.params.auctionId)));
  if (!rows[0]) {
    res.status(404).json({ error: 'Auction import not found' });
    return;
  }
  res.json({ importRecord: rows[0] });
});

auctionRouter.get('/import/:auctionId/squads', requireAuth, async (req, res) => {
  const db = await getDb();
  const rows = await db
    .select()
    .from(auctionImports)
    .where(eq(auctionImports.auctionId, String(req.params.auctionId)));
  if (!rows[0]) {
    res.status(404).json({ error: 'Auction import not found' });
    return;
  }
  const payload = rows[0].rawPayload as any;
  res.json({ squads: payload.squads || [] });
});

auctionRouter.post('/import/:auctionId/confirm', requireAuth, async (req, res) => {
  const { targetLeagueId } = req.body;
  if (!targetLeagueId) {
    res.status(400).json({ error: 'targetLeagueId is required' });
    return;
  }
  try {
    const result = await confirmAuctionImport(String(req.params.auctionId), targetLeagueId);
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});
