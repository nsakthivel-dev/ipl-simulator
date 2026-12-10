import type { Server as SocketIOServer } from 'socket.io';
import { eq, and } from 'drizzle-orm';
import { getDb } from './db/index.js';
import { leagueParticipants } from './db/schema.js';
import { verifyRequestUser } from './middleware/auth.js';
import { logInfo } from './utils/logger.js';

export function setupSocketHandlers(io: SocketIOServer) {
  io.use(async (socket, next) => {
    const token =
      (socket.handshake.auth?.token as string | undefined) ||
      socket.handshake.headers.cookie
        ?.split(';')
        .find((c) => c.trim().startsWith('ipl_session='))
        ?.split('=')[1];
    const user = await verifyRequestUser(token);
    if (user) {
      (socket as any).user = user;
    }
    next();
  });

  io.on('connection', (socket) => {
    const user = (socket as any).user;

    socket.on('league:join', async ({ leagueId }: { leagueId: string }) => {
      if (!leagueId) return;
      socket.join(`league:${leagueId}`);
      if (user) {
        const db = await getDb();
        await db
          .update(leagueParticipants)
          .set({ isConnected: true })
          .where(and(eq(leagueParticipants.leagueId, leagueId), eq(leagueParticipants.userId, user.id)));
        io.to(`league:${leagueId}`).emit('league:presence', { userId: user.id, isConnected: true });
      }
      logInfo('Socket joined league room', { leagueId, userId: user?.id });
    });

    socket.on('league:refresh', ({ leagueId }: { leagueId: string }) => {
      if (!leagueId) return;
      io.to(`league:${leagueId}`).emit('league:updated', { leagueId });
    });

    socket.on('match:join', ({ fixtureId }: { fixtureId: string }) => {
      if (!fixtureId) return;
      socket.join(`match:${fixtureId}`);
      if (user) {
        io.to(`match:${fixtureId}`).emit('match:presence', {
          fixtureId,
          userId: user.id,
          isConnected: true,
        });
      }
    });

    socket.on('disconnect', async () => {
      if (user) {
        const db = await getDb();
        await db
          .update(leagueParticipants)
          .set({ isConnected: false })
          .where(eq(leagueParticipants.userId, user.id));
      }
    });
  });
}
