import { api, ApiError } from './api';
import {
  enqueueAction,
  listQueuedActions,
  removeQueuedAction,
  type QueuedAction,
} from './db';
import type { AbsenceReason, WatchRange } from '../types/api';

function makeUniqueId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function queueComplete(userId: string, runId: string, itemId: string): Promise<void> {
  await enqueueAction({
    id: `complete:${userId}:${runId}:${itemId}`, // Deterministic key avoids duplicate queue rows.
    user_id: userId,
    action_type: 'complete',
    run_id: runId,
    target_id: itemId,
    payload: JSON.stringify({}),
  });
}

export async function queueWatch(
  userId: string,
  runId: string,
  itemId: string,
  ranges: WatchRange[]
): Promise<void> {
  if (ranges.length === 0) return;
  await enqueueAction({
    id: makeUniqueId('watch'),
    user_id: userId,
    action_type: 'watch',
    run_id: runId,
    target_id: itemId,
    payload: JSON.stringify({ ranges }),
  });
}

export async function queueAbsenceNote(
  userId: string,
  sessionId: string,
  reason: AbsenceReason,
  note: string
): Promise<void> {
  await enqueueAction({
    id: `note:${userId}:${sessionId}`,
    user_id: userId,
    action_type: 'absence_note',
    run_id: '',
    target_id: sessionId,
    payload: JSON.stringify({ reason, note }),
  });
}

export interface FlushResult {
  sent: number;
  droppedRefused: number;
  remaining: number;
}

let isFlushing = false;

/**
 * O2-O5: Send queued offline actions in order.
 * Safe to call repeatedly — server endpoints are idempotent and merge ranges.
 * Drops items refused with 403/400 (access ended) and reports them simply.
 */
export async function flushQueue(userId: string): Promise<FlushResult> {
  if (isFlushing) return { sent: 0, droppedRefused: 0, remaining: 0 };
  isFlushing = true;

  let sent = 0;
  let droppedRefused = 0;

  try {
    const items: QueuedAction[] = await listQueuedActions(userId);
    for (const item of items) {
      try {
        if (item.action_type === 'complete') {
          await api.completeMaterial(item.run_id, item.target_id);
        } else if (item.action_type === 'watch') {
          const parsed = JSON.parse(item.payload) as { ranges: WatchRange[] };
          // E8: Split large range arrays into chunks well under 64 KB and server max(200).
          const chunkSize = 100;
          for (let i = 0; i < parsed.ranges.length; i += chunkSize) {
            await api.recordWatch(
              item.run_id,
              item.target_id,
              parsed.ranges.slice(i, i + chunkSize)
            );
          }
        } else if (item.action_type === 'absence_note') {
          const parsed = JSON.parse(item.payload) as { reason: AbsenceReason; note: string };
          await api.saveAbsenceNote(item.target_id, parsed.reason, parsed.note);
        }
        await removeQueuedAction(item.id);
        sent += 1;
      } catch (err) {
        if (
          err instanceof ApiError &&
          (err.status === 400 ||
            err.status === 403 ||
            err.status === 404 ||
            err.status === 413 ||
            err.status === 422)
        ) {
          // O5 & E8: Permanent refusal / invalid payload — drop it so the queue never jams.
          await removeQueuedAction(item.id);
          droppedRefused += 1;
        } else {
          // Network or 5xx error — stop and retry later on reconnect.
          break;
        }
      }
    }
    const left = await listQueuedActions(userId);
    return { sent, droppedRefused, remaining: left.length };
  } finally {
    isFlushing = false;
  }
}
