import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeRanges,
  uniqueWatchedSeconds,
  percentWatched,
  appendPlayedTick,
  lastResumeSecond,
} from '../src/lib/videoRanges.js';
import { summarizeMonthlyUsage, estimateYouTubeBytesForSeconds } from '../src/lib/meter.js';
import {
  isPastClosingDate,
  isWifiUnmetered,
  extractYouTubeVideoId,
  singaporeMonthKey,
} from '../src/lib/format.js';
import { strings } from '../src/strings.js';

describe('Video range tracking (V1-V4, O4, T12, T13)', () => {
  it('T12: playing 0-60 twice on a 100s video gives 60%', () => {
    const merged = mergeRanges(
      [
        { start_sec: 0, end_sec: 60 },
        { start_sec: 0, end_sec: 60 },
      ],
      100
    );
    assert.deepEqual(merged, [{ start_sec: 0, end_sec: 60 }]);
    assert.equal(uniqueWatchedSeconds(merged, 100), 60);
    assert.equal(percentWatched(merged, 100), 60);
  });

  it('T13: skipping to last 10s counts only played seconds', () => {
    let pending = appendPlayedTick([], 0, 1, 3);
    pending = appendPlayedTick(pending, 1, 90, 3); // skip ignored
    pending = appendPlayedTick(pending, 90, 92, 3);
    assert.deepEqual(pending, [
      { start_sec: 0, end_sec: 1 },
      { start_sec: 90, end_sec: 92 },
    ]);
    assert.equal(percentWatched(pending, 100), 3);
  });

  it('O4: merges ranges from two phones without going backwards', () => {
    const phoneA = [{ start_sec: 0, end_sec: 300 }];
    const phoneB = [{ start_sec: 250, end_sec: 420 }, { start_sec: 500, end_sec: 550 }];
    const merged = mergeRanges([...phoneA, ...phoneB], 600);
    assert.deepEqual(merged, [
      { start_sec: 0, end_sec: 420 },
      { start_sec: 500, end_sec: 550 },
    ]);
    assert.equal(percentWatched(merged, 600), 78);
    assert.equal(lastResumeSecond(merged, 600), 550);
  });
});

describe('Data meter & network rules (D2, D9, O6)', () => {
  it('summarizes Singapore-month mobile and Wi-Fi usage separately', () => {
    const summary = summarizeMonthlyUsage(
      [
        { month_key: '2027-01', network_kind: 'mobile', category: 'file', bytes: 1000 },
        { month_key: '2027-01', network_kind: 'mobile', category: 'youtube', bytes: 5000 },
        { month_key: '2027-01', network_kind: 'wifi', category: 'video', bytes: 2000 },
        { month_key: '2027-01', network_kind: 'wifi', category: 'app_data', bytes: 300 },
        { month_key: '2026-12', network_kind: 'mobile', category: 'file', bytes: 9999 },
      ],
      '2027-01'
    );
    assert.equal(summary.mobile_total, 6000);
    assert.equal(summary.wifi_total, 2300);
    assert.equal(summary.mobile.file, 1000);
    assert.equal(summary.wifi.app_data, 300);
  });

  it('estimates YouTube bytes from MB per minute setting', () => {
    assert.equal(estimateYouTubeBytesForSeconds(60, 5), 5 * 1024 * 1024);
  });

  it('D2: treats expensive/metered hotspot Wi-Fi like mobile data', () => {
    assert.equal(isWifiUnmetered({ isConnected: true, type: 'wifi', details: { isConnectionExpensive: false } }), true);
    assert.equal(isWifiUnmetered({ isConnected: true, type: 'wifi', details: { isConnectionExpensive: true } }), false);
    assert.equal(isWifiUnmetered({ isConnected: true, type: 'cellular', details: { isConnectionExpensive: true } }), false);
  });

  it('O6: detects saved item past closing date using last known Singapore date', () => {
    assert.equal(isPastClosingDate('2027-01-18', '2027-01-18'), false);
    assert.equal(isPastClosingDate('2027-01-18', '2027-01-19'), true);
    assert.equal(isPastClosingDate(null, '2027-01-19'), false);
  });

  it('parses YouTube video IDs and Singapore month keys', () => {
    assert.equal(extractYouTubeVideoId('https://www.youtube.com/watch?v=abc123'), 'abc123');
    assert.equal(extractYouTubeVideoId('https://youtu.be/xyz789'), 'xyz789');
    assert.equal(singaporeMonthKey(new Date('2027-01-31T20:00:00Z')), '2027-02');
  });
});

describe('UI strings simple English check (Section 8)', () => {
  it('contains no forbidden words (sync, cache, enrolment) in learner-facing text', () => {
    const collect = (obj: unknown): string[] => {
      if (typeof obj === 'string') return [obj];
      if (typeof obj === 'function') return [];
      if (obj && typeof obj === 'object') {
        return Object.values(obj).flatMap(collect);
      }
      return [];
    };
    const allText = collect(strings).join(' ').toLowerCase();
    for (const bad of ['sync', 'cache', 'enrolment']) {
      assert.equal(allText.includes(bad), false, `Forbidden word "${bad}" found in strings.ts`);
    }
  });
});
