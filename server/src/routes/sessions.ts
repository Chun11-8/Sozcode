import { Router } from 'express';
import { z } from 'zod';
import { withUser } from '../db.js';
import type { AuthedRequest } from '../auth.js';

const absenceNoteSchema = z.object({
  reason: z.enum(['Sick', 'Work', 'Family', 'Other']),
  note: z.string().max(300).default(''),
});

export function createSessionsRouter(): Router {
  const router = Router();

  // PUT /sessions/:session/absence-note (S7)
  router.put('/sessions/:session/absence-note', async (req: AuthedRequest, res) => {
    const userId = req.user!.sub;
    const sessionId = String(req.params.session);
    const parsed = absenceNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Choose a reason and keep your note under 300 characters.' });
      return;
    }

    try {
      const saved = await withUser(userId, async (client) => {
        const { rows } = await client.query<{
          session_id: string;
          reason: string;
          note: string;
          updated_at: string;
        }>(
          `SELECT session_id, reason, note, updated_at::text
             FROM public.save_absence_note($1, $2, $3)`,
          [sessionId, parsed.data.reason, parsed.data.note]
        );
        return rows[0];
      });
      res.json({
        message: 'Saved for your school',
        absence_note: saved,
      });
    } catch (err: unknown) {
      const pgErr = err as { code?: string; message?: string };
      if (pgErr.code === '42501') {
        res.status(403).json({ error: 'You can only add a note for your own absent class.' });
        return;
      }
      if (pgErr.code === '22023') {
        res.status(400).json({ error: pgErr.message ?? 'Invalid note.' });
        return;
      }
      throw err;
    }
  });

  return router;
}
