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
  formatShortDate,
} from '../src/lib/format.js';
import { strings } from '../src/strings.js';
import { createRefreshCoordinator } from '../src/lib/authRefresh.js';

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

describe('Auth refresh coordinator (F4)', () => {
  it('shares 1 refresh call across 3 parallel expired requests', async () => {
    let session: { accessToken: string; refreshToken: string } | null = {
      accessToken: 'expired',
      refreshToken: 'rt-1',
    };
    let refreshCalls = 0;
    let unauthorizedCalls = 0;

    const coordinator = createRefreshCoordinator({
      getSession: async () => session,
      doRefresh: async () => {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return {
          status: 200,
          session: { accessToken: 'fresh', refreshToken: 'rt-2' },
        };
      },
      onRefreshed: async (next) => {
        session = next;
      },
      onUnauthorized: async () => {
        unauthorizedCalls += 1;
        session = null;
      },
    });

    const results = await Promise.all([
      coordinator.refresh(),
      coordinator.refresh(),
      coordinator.refresh(),
    ]);

    assert.equal(refreshCalls, 1);
    assert.equal(unauthorizedCalls, 0);
    assert.equal(session?.accessToken, 'fresh');
    assert.equal(results.every((r) => r.session?.accessToken === 'fresh'), true);
  });

  it('keeps session on 429/500 and signs out only on 401', async () => {
    let session: { accessToken: string; refreshToken: string } | null = {
      accessToken: 'expired',
      refreshToken: 'rt-1',
    };
    let nextStatus = 429;
    let unauthorizedCalls = 0;

    const coordinator = createRefreshCoordinator({
      getSession: async () => session,
      doRefresh: async () => ({ status: nextStatus }),
      onRefreshed: async (next) => {
        session = next;
      },
      onUnauthorized: async () => {
        unauthorizedCalls += 1;
        session = null;
      },
    });

    const rateLimited = await coordinator.refresh();
    assert.equal(rateLimited.status, 429);
    assert.equal(unauthorizedCalls, 0);
    assert.ok(session);

    nextStatus = 500;
    const serverErr = await coordinator.refresh();
    assert.equal(serverErr.status, 500);
    assert.equal(unauthorizedCalls, 0);
    assert.ok(session);

    nextStatus = 401;
    const unauthorized = await coordinator.refresh();
    assert.equal(unauthorized.status, 401);
    assert.equal(unauthorizedCalls, 1);
    assert.equal(session, null);
  });
});

describe('Size formatting (U10)', () => {
  it('shows "less than 0.1 MB" for sizes under 0.1 MB and never "0 MB"', () => {
    assert.equal(strings.common.exactMb(0), 'less than 0.1 MB');
    assert.equal(strings.common.exactMb(0.05), 'less than 0.1 MB');
    assert.equal(strings.common.aboutMb(0.02), 'less than 0.1 MB');
    assert.equal(strings.common.exactMb(0.75), '0.75 MB');
    assert.equal(strings.common.aboutMb(50), 'about 50 MB');
  });
});

describe('Course and closing date labels (E2)', () => {
  it('formats course start/end dates and item closing date', () => {
    const courseDates = strings.home.courseDates(
      formatShortDate('2027-01-05'),
      formatShortDate('2027-01-25')
    );
    assert.ok(courseDates.includes('Jan'));
    assert.equal(strings.course.closesOn(formatShortDate('2027-01-18')), 'Closes Mon, 18 Jan');
  });
});
