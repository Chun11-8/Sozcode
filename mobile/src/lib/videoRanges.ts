import type { WatchRange } from '../types/api';

/**
 * Pure range helpers (V1-V4, O4, T12, T13).
 * Merges overlapping and adjacent second ranges so replays never double count
 * and skipped sections never count.
 */
export function mergeRanges(ranges: WatchRange[], maxDuration?: number): WatchRange[] {
  const clean = ranges
    .map((r) => {
      const start = Math.max(0, Math.floor(r.start_sec));
      const rawEnd = Math.floor(r.end_sec);
      const end = maxDuration && maxDuration > 0 ? Math.min(rawEnd, Math.floor(maxDuration)) : rawEnd;
      return { start_sec: start, end_sec: end };
    })
    .filter((r) => r.end_sec > r.start_sec)
    .sort((a, b) => a.start_sec - b.start_sec || a.end_sec - b.end_sec);

  if (clean.length === 0) return [];

  const merged: WatchRange[] = [{ ...clean[0] }];
  for (let i = 1; i < clean.length; i += 1) {
    const cur = clean[i];
    const last = merged[merged.length - 1];
    if (cur.start_sec <= last.end_sec) {
      last.end_sec = Math.max(last.end_sec, cur.end_sec);
    } else {
      merged.push({ ...cur });
    }
  }
  return merged;
}

export function uniqueWatchedSeconds(ranges: WatchRange[], maxDuration?: number): number {
  const merged = mergeRanges(ranges, maxDuration);
  return merged.reduce((acc, r) => acc + (r.end_sec - r.start_sec), 0);
}

export function percentWatched(ranges: WatchRange[], durationSeconds: number): number {
  if (!durationSeconds || durationSeconds <= 0) return 0;
  const secs = uniqueWatchedSeconds(ranges, durationSeconds);
  return Math.min(100, Math.floor((secs / durationSeconds) * 100));
}

export function lastResumeSecond(ranges: WatchRange[], durationSeconds: number): number {
  const merged = mergeRanges(ranges, durationSeconds);
  if (merged.length === 0) return 0;
  const end = merged[merged.length - 1].end_sec;
  // If already at the very end, restart from 0 for rewatching.
  return durationSeconds > 0 && end >= durationSeconds - 2 ? 0 : end;
}

/**
 * Turn a sequence of continuous player tick positions into a watch range.
 * Skips larger than maxJumpSec (default 3s) are NOT counted as watched.
 */
export function appendPlayedTick(
  pending: WatchRange[],
  prevSec: number | null,
  curSec: number,
  maxJumpSec = 3
): WatchRange[] {
  if (prevSec === null) return pending;
  const delta = curSec - prevSec;
  if (delta <= 0 || delta > maxJumpSec) {
    return pending;
  }
  const start = Math.floor(prevSec);
  const end = Math.ceil(curSec);
  if (end <= start) return pending;
  return mergeRanges([...pending, { start_sec: start, end_sec: end }]);
}
