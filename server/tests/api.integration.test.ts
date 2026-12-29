import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import pg from 'pg';
import { createApp } from '../src/app.js';
import { closePool } from '../src/db.js';
import { getConfig } from '../src/config.js';

const hasLiveDb = Boolean(process.env.RUN_INTEGRATION_TESTS === '1' && process.env.DATABASE_URL);
const AUNG_EMAIL = 'aung.min@example.com';
const SUSU_EMAIL = 'susu.h@example.com';
const RAVI_EMAIL = 'ravi.k@example.com';
const DEMO_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? '';
const RUN = 'WSE101-2701';
const R2_PDF = '40000000-0000-0000-0000-000000000002';
const R4_HIDDEN = '40000000-0000-0000-0000-000000000004';

describe('API integration tests (requires RUN_INTEGRATION_TESTS=1 and PostgreSQL)', { skip: !hasLiveDb }, () => {
  let server: Server;
  let baseUrl = '';

  before(async () => {
    process.env.NODE_ENV = 'test';
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
    // Ensure PUBLIC_API_BASE_URL matches ephemeral test port isn't strictly required because token path is tested.
    void getConfig();
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await closePool();
    // F8: Clean up Su Su's R2_PDF completion created during T10/T14 test so demo data stays clean.
    const adminUrl = process.env.DATABASE_ADMIN_URL;
    if (adminUrl) {
      const admin = new pg.Client({ connectionString: adminUrl });
      await admin.connect();
      try {
        await admin.query(
          `DELETE FROM public.learner_resource_progress
            WHERE user_id = '20000000-0000-0000-0000-000000000002'
              AND resource_item_id = $1`,
          [R2_PDF]
        );
      } finally {
        await admin.end();
      }
    }
  });

  async function login(email: string, password: string) {
    const res = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    return { status: res.status, json: (await res.json()) as Record<string, unknown> };
  }

  it('L2: returns uniform error on wrong email or password', async () => {
    const badEmail = await login('nobody@example.com', 'wrongpass123');
    const badPass = await login(AUNG_EMAIL, 'wrongpass123');
    assert.equal(badEmail.status, 401);
    assert.equal(badPass.status, 401);
    assert.equal(badEmail.json.error, badPass.json.error);
  });

  it('T11 & T19: Ravi cannot request course files; tampered file URL refused', async () => {
    const ravi = await login(RAVI_EMAIL, DEMO_PASSWORD);
    assert.equal(ravi.status, 200);
    const tok = String(ravi.json.access_token);
    const fileRes = await fetch(`${baseUrl}/runs/${RUN}/materials/${R2_PDF}/file-url`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(fileRes.status, 403);

    const badTokenRes = await fetch(`${baseUrl}/files/invalid.token`);
    assert.equal(badTokenRes.status, 403);
  });

  it('T10 & T14: Su Su can mark R2 done idempotently, cannot fetch hidden R4, and supports Range download', async () => {
    const susu = await login(SUSU_EMAIL, DEMO_PASSWORD);
    assert.equal(susu.status, 200);
    const tok = String(susu.json.access_token);

    const c1 = await fetch(`${baseUrl}/runs/${RUN}/materials/${R2_PDF}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(c1.status, 200);
    const c2 = await fetch(`${baseUrl}/runs/${RUN}/materials/${R2_PDF}/complete`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(c2.status, 200);
    const c2Json = (await c2.json()) as { already_completed: boolean };
    assert.equal(c2Json.already_completed, true);

    const hiddenRes = await fetch(`${baseUrl}/runs/${RUN}/materials/${R4_HIDDEN}/file-url`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(hiddenRes.status, 403);

    const urlRes = await fetch(`${baseUrl}/runs/${RUN}/materials/${R2_PDF}/file-url`, {
      headers: { Authorization: `Bearer ${tok}` },
    });
    assert.equal(urlRes.status, 200);
    const { url } = (await urlRes.json()) as { url: string };
    const tokenPart = url.split('/files/')[1];
    const dlRes = await fetch(`${baseUrl}/files/${tokenPart}`, {
      headers: { Range: 'bytes=0-15' },
    });
    assert.equal(dlRes.status, 206);
    assert.equal((await dlRes.text()).slice(0, 8), '%PDF-1.4');
  });

  it('L3: refresh rotates token and logout revokes it', async () => {
    const aung = await login(AUNG_EMAIL, DEMO_PASSWORD);
    const rt1 = String(aung.json.refresh_token);
    const refRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: rt1 }),
    });
    assert.equal(refRes.status, 200);
    const refJson = (await refRes.json()) as { refresh_token: string };
    assert.notEqual(refJson.refresh_token, rt1);

    // Old token can no longer be reused
    const reuseRes = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: rt1 }),
    });
    assert.equal(reuseRes.status, 401);

    // Logout revokes new token
    await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refJson.refresh_token }),
    });
    const afterLogout = await fetch(`${baseUrl}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: refJson.refresh_token }),
    });
    assert.equal(afterLogout.status, 401);
  });

  it('F5: 30 correct logins succeed; repeated wrong passwords are blocked per email+IP', async () => {
    for (let i = 0; i < 30; i += 1) {
      const okRes = await login(AUNG_EMAIL, DEMO_PASSWORD);
      assert.equal(okRes.status, 200, `Correct login #${i + 1} must succeed`);
    }

    const attackerEmail = 'f5.ratelimit@example.com';
    for (let i = 0; i < 10; i += 1) {
      const failRes = await login(attackerEmail, 'WrongPass123!');
      assert.equal(failRes.status, 401);
    }
    const blocked = await login(attackerEmail, 'WrongPass123!');
    assert.equal(blocked.status, 429);
    assert.equal(blocked.json.error, 'Too many tries. Wait 15 minutes.');

    // Another learner on the same IP is not blocked.
    const aungAfter = await login(AUNG_EMAIL, DEMO_PASSWORD);
    assert.equal(aungAfter.status, 200);
  });

  it('E3: duplicate attendance row counted once (uses newest row per class)', async () => {
    const adminUrl = process.env.DATABASE_ADMIN_URL;
    if (!adminUrl) return;
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    const dupId = 99999999;
    try {
      const reg = await admin.query<{ registration_id: string }>(
        `SELECT a.registration_id
           FROM public.attendance a
           JOIN public.enrollment e ON e.id = a.registration_id
           JOIN public.students s ON s.id = e.student_id
          WHERE s.user_id = '20000000-0000-0000-0000-000000000001'
            AND a.session_id = 'S1'
          LIMIT 1`
      );
      const regId = reg.rows[0].registration_id;
      await admin.query(
        `INSERT INTO public.attendance (id, registration_id, session_id, attendance_status, created_at)
         VALUES ($1, $2, 'S1', 'present', now() + interval '1 minute')`,
        [dupId, regId]
      );

      const aung = await login(AUNG_EMAIL, DEMO_PASSWORD);
      assert.equal(aung.status, 200);
      const token = String(aung.json.access_token);
      const homeRes = await fetch(`${baseUrl}/runs/${RUN}/home`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(homeRes.status, 200);
      const homeJson = (await homeRes.json()) as {
        summary: { classes_attended: number; classes_marked: number };
      };
      assert.equal(homeJson.summary.classes_attended, 1);
      assert.equal(homeJson.summary.classes_marked, 1);
    } finally {
      await admin.query('DELETE FROM public.attendance WHERE id = $1', [dupId]);
      await admin.end();
    }
  });

  it('E8: returns 400 on malformed JSON and 413 on body over 64 KB', async () => {
    const badJson = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"email":',
    });
    assert.equal(badJson.status, 400);

    const bigBody = JSON.stringify({ email: 'a@example.com', password: 'x'.repeat(70_000) });
    const tooLarge = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: bigBody,
    });
    assert.equal(tooLarge.status, 413);
  });
});
