import 'dotenv/config';
import http from 'http';
import { Server as SocketIOServer } from 'socket.io';
import { createApp } from './app.js';
import { ensureSeeded } from './db/seed.js';
import { setupSocketHandlers } from './socket.js';
import { logInfo, logError } from './utils/logger.js';

const PORT = Number(process.env.PORT || 5000);

async function main() {
  const app = createApp();
  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    cors: { origin: true, credentials: true },
  });

  app.set('io', io);
  setupSocketHandlers(io);

  server.listen(PORT, '0.0.0.0', () => {
    logInfo(`IPL Cricket Strategy server listening on http://localhost:${PORT}`);
  });

  ensureSeeded().catch((err) => {
    logError('Database seed failed during startup', err);
    process.exit(1);
  });
}

main().catch((err) => {
  logError('Fatal server startup error', err);
  process.exit(1);
});
