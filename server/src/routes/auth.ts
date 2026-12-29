import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import argon2 from 'argon2';
import { z } from 'zod';
import { getConfig } from '../config.js';
import { withAnonAuth } from '../db.js';
import { createAccessToken, generateRefreshToken, hashRefreshToken } from '../auth.js';

const LOGIN_ERROR_MSG = 'Email or password is not correct. Ask the school for help.';
// Dummy argon2id hash used when an email does not exist so response timing matches a bad password.
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$h0kgehYcKP3jDPa11mGcHQ$WtMTyb9sVtupriI9/Lr0n4PzQd0m0RrbAL+/9TBmnFo';

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(200),
});

const refreshSchema = z.object({
  refresh_token: z.string().min(20).max(500),
});

export function createAuthRouter(): Router {
  const router = Router();

  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    validate: { ip: false },
    keyGenerator: (req) => {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      return `${req.ip ?? 'unknown'}:${rawEmail}`;
    },
    message: { error: 'Too many tries. Wait 15 minutes.' },
  });

  const refreshLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many tries. Wait 15 minutes.' },
  });

  // POST /auth/login
  router.post('/login', loginLimiter, async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(401).json({ error: LOGIN_ERROR_MSG });
      return;
    }

    const email = parsed.data.email.trim().toLowerCase();
    const { password } = parsed.data;
    const cfg = getConfig();

    const account = await withAnonAuth(async (client) => {
      const { rows } = await client.query<{
        user_id: string;
        email: string;
        password_hash: string;
        full_name: string | null;
      }>('SELECT * FROM public.auth_get_account_by_email($1)', [email]);
      return rows[0] ?? null;
    });

    if (!account) {
      await argon2.verify(DUMMY_PASSWORD_HASH, password).catch(() => false);
      res.status(401).json({ error: LOGIN_ERROR_MSG });
      return;
    }

    const ok = await argon2.verify(account.password_hash, password).catch(() => false);
    if (!ok) {
      res.status(401).json({ error: LOGIN_ERROR_MSG });
      return;
    }

    const fullName = account.full_name ?? account.email;
    const accessToken = createAccessToken(
      { userId: account.user_id, email: account.email, fullName },
      cfg.ACCESS_TOKEN_SECRET,
      cfg.ACCESS_TOKEN_TTL_SECONDS
    );
    const refreshToken = generateRefreshToken();
    const refreshHash = hashRefreshToken(refreshToken);
    const refreshExpiresAt = new Date(Date.now() + cfg.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

    await withAnonAuth(async (client) => {
      await client.query('SELECT public.auth_store_refresh_token($1, $2, $3)', [
        account.user_id,
        refreshHash,
        refreshExpiresAt.toISOString(),
      ]);
    });

    res.json({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: cfg.ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: account.user_id,
        email: account.email,
        full_name: fullName,
      },
    });
  });

  // POST /auth/refresh (atomic rotation)
  router.post('/refresh', refreshLimiter, async (req, res) => {
    const parsed = refreshSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(401).json({ error: 'Please sign in again.' });
      return;
    }

    const cfg = getConfig();
    const oldHash = hashRefreshToken(parsed.data.refresh_token);
    const newRefresh = generateRefreshToken();
    const newHash = hashRefreshToken(newRefresh);
    const newExpiresAt = new Date(Date.now() + cfg.REFRESH_TOKEN_TTL_DAYS * 86_400_000);

    const user = await withAnonAuth(async (client) => {
      const { rows } = await client.query<{
        user_id: string;
        email: string;
        full_name: string | null;
      }>('SELECT * FROM public.auth_consume_refresh_token($1, $2, $3)', [
        oldHash,
        newHash,
        newExpiresAt.toISOString(),
      ]);
      return rows[0] ?? null;
    });

    if (!user) {
      res.status(401).json({ error: 'Please sign in again.' });
      return;
    }

    const fullName = user.full_name ?? user.email;
    const accessToken = createAccessToken(
      { userId: user.user_id, email: user.email, fullName },
      cfg.ACCESS_TOKEN_SECRET,
      cfg.ACCESS_TOKEN_TTL_SECONDS
    );

    res.json({
      access_token: accessToken,
      refresh_token: newRefresh,
      expires_in: cfg.ACCESS_TOKEN_TTL_SECONDS,
      user: {
        id: user.user_id,
        email: user.email,
        full_name: fullName,
      },
    });
  });

  // POST /auth/logout (revoke refresh token)
  router.post('/logout', async (req, res) => {
    const parsed = refreshSchema.safeParse(req.body);
    if (parsed.success) {
      const tokenHash = hashRefreshToken(parsed.data.refresh_token);
      await withAnonAuth(async (client) => {
        await client.query('SELECT public.auth_revoke_refresh_token($1)', [tokenHash]);
      });
    }
    res.json({ ok: true });
  });

  return router;
}
