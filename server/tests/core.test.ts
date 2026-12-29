import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { calculateStayOnTrack } from '../src/attendance.js';
import { createAccessToken, verifyAccessToken, hashRefreshToken, generateRefreshToken } from '../src/auth.js';
import { signFileToken, verifyFileToken, resolveSafeStoragePath, parseHttpRange } from '../src/files.js';
import { tidyMaterialTitle, sessionDurationHours, estimateBytesForItem } from '../src/helpers.js';
import { redactLogPath } from '../src/app.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const storageDir = resolve(__dirname, '../storage');

const baseSessions = [
  { session_id: 'S1', hours: 4, attendance_status: null as 'present' | 'absent' | null },
  { session_id: 'S2', hours: 3, attendance_status: null as 'present' | 'absent' | null },
  { session_id: 'S3', hours: 4, attendance_status: null as 'present' | 'absent' | null },
  { session_id: 'S4', hours: 4, attendance_status: null as 'present' | 'absent' | null },
];

describe('Stay On Track calculator (T3-T6)', () => {
  it('T3: Su Su, sessions basis, 1 absent of 4 -> can miss 0', () => {
    const sessions = baseSessions.map((s) =>
      s.session_id === 'S1' ? { ...s, attendance_status: 'absent' as const } : s
    );
    const res = calculateStayOnTrack(sessions, 75, 'sessions');
    assert.equal(res.status, 'borderline');
    assert.equal(res.can_miss, 0);
    assert.equal(res.headline, 'Do not miss any more classes');
  });

  it('T4: Su Su, hours basis -> best possible 73% (11 of 15 h), Talk to the school', () => {
    const sessions = baseSessions.map((s) =>
      s.session_id === 'S1' ? { ...s, attendance_status: 'absent' as const } : s
    );
    const res = calculateStayOnTrack(sessions, 75, 'hours');
    assert.equal(res.total, 15);
    assert.equal(res.absent, 4);
    assert.equal(res.best_possible_percent, 73);
    assert.equal(res.status, 'at_risk');
    assert.equal(res.headline, 'Talk to the school');
    assert.equal(
      res.detail,
      'If you attend all other classes, you will have 73%. The school rule is 75%.'
    );
  });

  it('T5: Aung, sessions basis, 1 present of 4 -> On track, can miss 1', () => {
    const sessions = baseSessions.map((s) =>
      s.session_id === 'S1' ? { ...s, attendance_status: 'present' as const } : s
    );
    const res = calculateStayOnTrack(sessions, 75, 'sessions');
    assert.equal(res.status, 'on_track');
    assert.equal(res.can_miss, 1);
    assert.equal(res.headline, 'On track');
  });

  it('T6: Aung, hours basis -> spare 3.75 h, longest remaining 4 h -> can miss 0', () => {
    const sessions = baseSessions.map((s) =>
      s.session_id === 'S1' ? { ...s, attendance_status: 'present' as const } : s
    );
    const res = calculateStayOnTrack(sessions, 75, 'hours');
    assert.equal(res.spare, 3.75);
    assert.equal(res.can_miss, 0);
    assert.equal(res.status, 'borderline');
  });
});

describe('Auth tokens & file security (L3, SEC5, T19)', () => {
  const secret = 'test-secret-key-at-least-32-characters-long';

  it('verifies valid access token and rejects tampered/expired tokens', () => {
    const tok = createAccessToken(
      { userId: '20000000-0000-0000-0000-000000000001', email: 'a@example.com', fullName: 'Aung' },
      secret,
      900
    );
    const ok = verifyAccessToken(tok, secret);
    assert.equal(ok?.sub, '20000000-0000-0000-0000-000000000001');
    assert.equal(verifyAccessToken(`${tok}x`, secret), null);
    assert.equal(verifyAccessToken(tok, 'wrong-secret-key-at-least-32-chars'), null);

    const expired = createAccessToken(
      { userId: '20000000-0000-0000-0000-000000000001', email: 'a@example.com', fullName: 'Aung' },
      secret,
      -5
    );
    assert.equal(verifyAccessToken(expired, secret), null);
  });

  it('hashes refresh tokens deterministically', () => {
    const t = generateRefreshToken();
    assert.equal(hashRefreshToken(t), hashRefreshToken(t));
    assert.notEqual(hashRefreshToken(t), t);
  });

  it('T19: rejects expired or tampered signed file tokens', () => {
    const valid = signFileToken({ uid: 'u1', run: 'r1', item: 'i1' }, secret, 300);
    assert.equal(verifyFileToken(valid, secret)?.item, 'i1');
    assert.equal(verifyFileToken(`${valid}a`, secret), null);

    const expired = signFileToken({ uid: 'u1', run: 'r1', item: 'i1' }, secret, -10);
    assert.equal(verifyFileToken(expired, secret), null);
  });

  it('SEC5: allows valid files under storageRoot and blocks path traversal', () => {
    const valid = resolveSafeStoragePath(storageDir, 'files/WSE101/handbook.pdf');
    assert.ok(valid?.replace(/\\/g, '/').endsWith('/WSE101/handbook.pdf'));

    assert.equal(resolveSafeStoragePath(storageDir, 'files/../../etc/passwd'), null);
    assert.equal(resolveSafeStoragePath(storageDir, '../package.json'), null);
    assert.equal(resolveSafeStoragePath(storageDir, 'WSE101/handbook.pdf\0.png'), null);
    assert.equal(resolveSafeStoragePath(storageDir, 'WSE101\\handbook.pdf'), null);
  });

  it('parses HTTP Range headers for video seeking', () => {
    assert.deepEqual(parseHttpRange('bytes=0-99', 1000), { start: 0, end: 99 });
    assert.deepEqual(parseHttpRange('bytes=500-', 1000), { start: 500, end: 999 });
    assert.deepEqual(parseHttpRange('bytes=-100', 1000), { start: 900, end: 999 });
    assert.equal(parseHttpRange('bytes=1500-2000', 1000), 'invalid');
    assert.equal(parseHttpRange('bytes=200-100', 1000), 'invalid');
    assert.equal(parseHttpRange(undefined, 1000), null);
  });
});

describe('Helpers (M2, V/D estimates)', () => {
  it('tidies raw paths into readable titles', () => {
    assert.equal(tidyMaterialTitle('file', 'files/WSE101/hazard-checklist.pdf', null), 'Hazard checklist');
    assert.equal(tidyMaterialTitle('file', 'files/WSE101/handbook.pdf', 'Course Handbook'), 'Course Handbook');
  });

  it('computes session duration hours and YouTube size estimate', () => {
    assert.equal(sessionDurationHours('09:00:00', '13:00:00'), 4);
    assert.equal(sessionDurationHours('19:00:00', '22:00:00'), 3);
    const est = estimateBytesForItem('youtube', 0, 600, 5);
    assert.equal(est.estimated_mb, 50);
    assert.equal(est.is_estimate, true);
  });

  it('E4: redacts /files/:token using originalUrl even with query string', () => {
    assert.equal(redactLogPath('/files/secret-hmac-token?foo=1'), '/files/[redacted]');
    assert.equal(redactLogPath('/runs/WSE101-2701/home'), '/runs/WSE101-2701/home');
  });
});
