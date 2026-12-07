import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import path from 'path';
import fs from 'fs';
import { attachUser } from './middleware/auth.js';
import { authRouter } from './routes/auth.js';
import { leaguesRouter } from './routes/leagues.js';
import { matchesRouter } from './routes/matches.js';
import { auctionRouter } from './routes/auction.js';
import { logError } from './utils/logger.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());
  app.use(attachUser);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'ipl-cricket-strategy', timestamp: new Date().toISOString() });
  });

  app.use('/api/auth', authLimiter, authRouter);
  app.use('/api/leagues', leaguesRouter);
  app.use('/api/matches', matchesRouter);
  app.use('/api/auction', auctionRouter);

  // Serve public assets
  const publicDir = path.resolve(process.cwd(), 'public');
  if (fs.existsSync(publicDir)) {
    app.use('/assets', express.static(path.join(publicDir, 'assets')));
  }

  // Serve built frontend whenever dist/public exists (unless explicitly in Vite dev middleware mode)
  const distPublic = path.resolve(process.cwd(), 'dist', 'public');
  if (process.env.NODE_ENV !== 'development' && fs.existsSync(distPublic)) {
    app.use(express.static(distPublic));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api')) return next();
      res.sendFile(path.join(distPublic, 'index.html'));
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    logError('Unhandled API error', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}
