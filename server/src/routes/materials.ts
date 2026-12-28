import { Router } from 'express';
import { createReadStream, statSync } from 'node:fs';
import { z } from 'zod';
import { getConfig } from '../config.js';
import { withUser } from '../db.js';
import type { AuthedRequest } from '../auth.js';
import {
  signFileToken,
  verifyFileToken,
  resolveSafeStoragePath,
  getMimeType,
  parseHttpRange,
} from '../files.js';

// Match PostgreSQL uuid format (including seeded/test IDs that do not use RFC 4122 version/variant bits).
const uuidSchema = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);

const watchSchema = z.object({
  // DECISIONS.md: ranges only — NEVER accept video duration from the phone.
  ranges: z
    .array(
      z.object({
        start_sec: z.number().int().min(0),
        end_sec: z.number().int().min(1),
      })
    )
    .min(1)
    .max(500),
});

export function createMaterialsRouter(): Router {
  const router = Router();

  // POST /runs/:run/materials/:item/complete
  router.post('/runs/:run/materials/:item/complete', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const runId = String(req.params.run);
    const itemId = String(req.params.item);

    if (!uuidSchema.safeParse(itemId).success) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }

    try {
      const row = await withUser(userId, async (client) => {
        const { rows } = await client.query<{
          completed_at: string;
          already_completed: boolean;
        }>('SELECT * FROM public.complete_material($1, $2)', [runId, itemId]);
        return rows[0];
      });
      res.json(row);
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === '42501') {
        res.status(403).json({ error: 'You cannot open this item now.' });
        return;
      }
      if (pgErr.code === '22023') {
        res.status(400).json({ error: pgErr.message ?? 'This item cannot be marked done.' });
        return;
      }
      throw err;
    }
  });

  // POST /runs/:run/materials/:item/watch
  router.post('/runs/:run/materials/:item/watch', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const runId = String(req.params.run);
    const itemId = String(req.params.item);

    if (!uuidSchema.safeParse(itemId).success) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }

    const parsed = watchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid watch times.' });
      return;
    }

    try {
      const row = await withUser(userId, async (client) => {
        const { rows } = await client.query<{
          watched_seconds: number;
          duration_seconds: number;
          percent_watched: number;
          completed_at: string | null;
        }>('SELECT * FROM public.record_watch($1, $2, $3::jsonb)', [
          runId,
          itemId,
          JSON.stringify(parsed.data.ranges),
        ]);
        return rows[0];
      });
      res.json(row);
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === '42501') {
        res.status(403).json({ error: 'You cannot open this item now.' });
        return;
      }
      if (pgErr.code === '22023') {
        res.status(400).json({ error: pgErr.message ?? 'Watch times are not valid.' });
        return;
      }
      throw err;
    }
  });

  // GET /runs/:run/materials/:item/file-url (short-lived 5-minute signed link)
  router.get('/runs/:run/materials/:item/file-url', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const runId = String(req.params.run);
    const itemId = String(req.params.item);

    if (!uuidSchema.safeParse(itemId).success) {
      res.status(400).json({ error: 'Invalid item ID.' });
      return;
    }

    const cfg = getConfig();

    const item = await withUser(userId, async (client) => {
      const canSee = await client.query<{ ok: boolean }>(
        'SELECT public.can_see_material($1, $2) AS ok',
        [runId, itemId]
      );
      if (!canSee.rows[0]?.ok) return null;

      const { rows } = await client.query<{ item_type: string; item_name: string }>(
        'SELECT item_type, item_name FROM public.course_resource_items WHERE id = $1',
        [itemId]
      );
      return rows[0] ?? null;
    });

    if (!item || (item.item_type !== 'file' && item.item_type !== 'video')) {
      res.status(403).json({ error: 'File is not available.' });
      return;
    }

    const token = signFileToken({ uid: userId, run: runId, item: itemId }, cfg.FILE_URL_SECRET, cfg.FILE_URL_TTL_SECONDS);
    const base = cfg.PUBLIC_API_BASE_URL.replace(/\/+$/, '');
    res.json({
      url: `${base}/files/${token}`,
      expires_in: cfg.FILE_URL_TTL_SECONDS,
    });
  });

  return router;
}

/**
 * Public-facing signed file download route (NO bearer token required so <VideoView> & PDF viewers
 * can stream directly). Re-verifies HMAC signature, expiry, AND database access via withUser!
 */
export function createFilesRouter(): Router {
  const router = Router();

  router.get('/:token', async (req, res) => {
    const cfg = getConfig();
    const token = String(req.params.token);
    const payload = verifyFileToken(token, cfg.FILE_URL_SECRET);
    if (!payload) {
      res.status(403).json({ error: 'This file link has expired or is not valid.' });
      return;
    }

    const item = await withUser(payload.uid, async (client) => {
      const canSee = await client.query<{ ok: boolean }>(
        'SELECT public.can_see_material($1, $2) AS ok',
        [payload.run, payload.item]
      );
      if (!canSee.rows[0]?.ok) return null;

      const { rows } = await client.query<{ item_type: string; item_name: string }>(
        'SELECT item_type, item_name FROM public.course_resource_items WHERE id = $1',
        [payload.item]
      );
      return rows[0] ?? null;
    });

    if (!item || (item.item_type !== 'file' && item.item_type !== 'video')) {
      res.status(403).json({ error: 'You cannot open this file.' });
      return;
    }

    const safePath = resolveSafeStoragePath(cfg.resolvedStorageDir, item.item_name);
    if (!safePath) {
      res.status(404).json({ error: 'This file cannot open. Tell your school.' });
      return;
    }

    let fileSize: number;
    try {
      fileSize = statSync(safePath).size;
    } catch {
      res.status(404).json({ error: 'This file cannot open. Tell your school.' });
      return;
    }

    const mime = getMimeType(safePath);
    res.setHeader('Content-Type', mime);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const range = parseHttpRange(req.headers.range, fileSize);
    if (range === 'invalid') {
      res.status(416).setHeader('Content-Range', `bytes */${fileSize}`).end();
      return;
    }

    if (range) {
      const chunkSize = range.end - range.start + 1;
      res.status(206);
      res.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${fileSize}`);
      res.setHeader('Content-Length', String(chunkSize));
      createReadStream(safePath, { start: range.start, end: range.end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(fileSize));
    createReadStream(safePath).pipe(res);
  });

  return router;
}
