import { Router } from 'express';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { z } from 'zod';
import { eq, or } from 'drizzle-orm';
import { getDb } from '../db/index.js';
import { users, sessions } from '../db/schema.js';
import { hashToken, requireAuth, SESSION_COOKIE, signSessionToken } from '../middleware/auth.js';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().email().max(120),
  username: z.string().min(3).max(32).regex(/^[a-zA-Z0-9_]+$/),
  displayName: z.string().min(2).max(50),
  password: z.string().min(6).max(100),
});

const loginSchema = z.object({
  identifier: z.string().min(1),
  password: z.string().min(1),
});

authRouter.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration details', details: parsed.error.flatten() });
    return;
  }

  const { email, username, displayName, password } = parsed.data;
  const db = await getDb();

  const existing = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.email, email.toLowerCase()), eq(users.username, username.toLowerCase())));
  if (existing.length > 0) {
    res.status(409).json({ error: 'Email or username already exists' });
    return;
  }

  const userId = `usr_${crypto.randomUUID()}`;
  const passwordHash = await bcrypt.hash(password, 10);
  await db.insert(users).values({
    id: userId,
    email: email.toLowerCase(),
    username: username.toLowerCase(),
    displayName,
    passwordHash,
  });

  const sessionId = `ses_${crypto.randomUUID()}`;
  const token = signSessionToken(userId, sessionId);
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    id: sessionId,
    userId,
    tokenHash: hashToken(token),
    expiresAt,
  });

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });

  res.status(201).json({
    token,
    user: {
      id: userId,
      email: email.toLowerCase(),
      username: username.toLowerCase(),
      displayName,
      avatarUrl: '/assets/icons/avatar-default.svg',
      preferences: {
        soundEnabled: true,
        sfxVolume: 0.7,
        ambienceVolume: 0.35,
        autoSave: true,
        fastSimSpeed: 'normal',
      },
    },
  });
});

authRouter.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid credentials format' });
    return;
  }

  const identifier = parsed.data.identifier.toLowerCase();
  const db = await getDb();
  const rows = await db
    .select()
    .from(users)
    .where(or(eq(users.email, identifier), eq(users.username, identifier)));

  const user = rows[0];
  if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
    res.status(401).json({ error: 'Invalid email/username or password' });
    return;
  }

  const sessionId = `ses_${crypto.randomUUID()}`;
  const token = signSessionToken(user.id, sessionId);
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  await db.insert(sessions).values({
    id: sessionId,
    userId: user.id,
    tokenHash: hashToken(token),
    expiresAt,
  });

  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 14 * 24 * 60 * 60 * 1000,
  });

  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      username: user.username,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      preferences: user.preferences,
    },
  });
});

authRouter.post('/logout', async (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  if (token) {
    const db = await getDb();
    await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }
  res.clearCookie(SESSION_COOKIE);
  res.json({ ok: true });
});

authRouter.get('/me', (req, res) => {
  if (!req.user) {
    res.status(401).json({ error: 'Not authenticated' });
    return;
  }
  res.json({ user: req.user });
});

authRouter.patch('/preferences', requireAuth, async (req, res) => {
  const schema = z.object({
    displayName: z.string().min(2).max(50).optional(),
    preferences: z
      .object({
        soundEnabled: z.boolean().optional(),
        sfxVolume: z.number().min(0).max(1).optional(),
        ambienceVolume: z.number().min(0).max(1).optional(),
        autoSave: z.boolean().optional(),
        fastSimSpeed: z.enum(['normal', 'fast']).optional(),
      })
      .optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload' });
    return;
  }

  const db = await getDb();
  const nextPrefs = {
    ...req.user!.preferences,
    ...(parsed.data.preferences || {}),
  };
  await db
    .update(users)
    .set({
      displayName: parsed.data.displayName ?? req.user!.displayName,
      preferences: nextPrefs,
    })
    .where(eq(users.id, req.user!.id));

  res.json({
    user: {
      ...req.user!,
      displayName: parsed.data.displayName ?? req.user!.displayName,
      preferences: nextPrefs,
    },
  });
});
