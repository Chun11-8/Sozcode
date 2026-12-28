import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '../..');
const require = createRequire(resolve(rootDir, 'server/package.json'));
const { Client } = require('pg');

function loadEnv(filePath) {
  if (!existsSync(filePath)) return;
  const raw = readFileSync(filePath, 'utf8');
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (process.env[k] === undefined) process.env[k] = v;
  }
}

loadEnv(resolve(rootDir, '.env'));

const AUNG = '20000000-0000-0000-0000-000000000001';
const SUSU = '20000000-0000-0000-0000-000000000002';
const RAVI = '20000000-0000-0000-0000-000000000003';
const RUN = 'WSE101-2701';
const R1_TEXT = '40000000-0000-0000-0000-000000000001';
const R2_PDF = '40000000-0000-0000-0000-000000000002';
const R3_YT = '40000000-0000-0000-0000-000000000003';
const R4_HIDDEN = '40000000-0000-0000-0000-000000000004';
const R5_VIDEO = '40000000-0000-0000-0000-000000000005';
const R6_LINK = '40000000-0000-0000-0000-000000000006';

const apiUrl = process.env.DATABASE_URL;
const adminUrl = process.env.DATABASE_ADMIN_URL;

async function withUser(client, userId, fn) {
  await client.query('BEGIN');
  try {
    if (userId) {
      await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    }
    const res = await fn(client);
    await client.query('ROLLBACK'); // keep tests isolated & repeatable
    return res;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

async function expectReject(client, fn, pattern) {
  await client.query('SAVEPOINT expect_reject');
  try {
    await assert.rejects(fn, pattern);
  } finally {
    await client.query('ROLLBACK TO SAVEPOINT expect_reject');
    await client.query('RELEASE SAVEPOINT expect_reject');
  }
}

async function setDemoNow(admin, iso) {
  await admin.query("UPDATE public.school_settings SET value = $1 WHERE key = 'demo_now'", [iso]);
}

describe('PostgreSQL RLS & business rule tests (as n2hub_api)', () => {
  let api;
  let admin;

  before(async () => {
    assert.ok(apiUrl, 'DATABASE_URL must be set in .env (n2hub_api role)');
    assert.ok(adminUrl, 'DATABASE_ADMIN_URL must be set in .env (admin role for demo_now setup)');
    api = new Client({ connectionString: apiUrl });
    admin = new Client({ connectionString: adminUrl });
    await api.connect();
    await admin.connect();
  });

  after(async () => {
    if (admin) await setDemoNow(admin, '');
    await api?.end();
    await admin?.end();
  });

  it('SEC1: n2hub_api is not superuser and has no BYPASSRLS', async () => {
    const { rows } = await api.query(
      'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user'
    );
    assert.equal(rows[0].rolsuper, false);
    assert.equal(rows[0].rolbypassrls, false);
  });

  it('T18: querying as n2hub_api with no app.user_id returns zero learner rows', async () => {
    await withUser(api, null, async (c) => {
      for (const table of [
        'students',
        'enrollment',
        'attendance',
        'course_run',
        'course_resource_items',
        'learner_resource_progress',
        'learner_video_progress',
        'absence_notes',
        'video_watch_ranges',
        'lms_notices',
      ]) {
        const { rows } = await c.query(`SELECT count(*)::int AS cnt FROM public.${table}`);
        assert.equal(rows[0].cnt, 0, `${table} must return 0 rows without app.user_id`);
      }
    });
  });

  it('SEC3: app_accounts, refresh_tokens, and demo_now are blocked for n2hub_api', async () => {
    await withUser(api, AUNG, async (c) => {
      await expectReject(c, () => c.query('SELECT * FROM public.app_accounts'), /permission denied/);
      await expectReject(c, () => c.query('SELECT * FROM public.refresh_tokens'), /permission denied/);
      const { rows } = await c.query("SELECT key FROM public.school_settings WHERE key = 'demo_now'");
      assert.equal(rows.length, 0, 'demo_now must not be readable directly');
    });
  });

  it('T1: Aung on 11 Jan 2027 14:00 SGT sees 1 of 2 countable materials, R4/R5/R6 hidden', async () => {
    await setDemoNow(admin, '2027-01-11 14:00+08');
    await withUser(api, AUNG, async (c) => {
      const items = await c.query('SELECT id, item_type FROM public.course_resource_items ORDER BY section_order, item_order');
      const ids = items.rows.map((r) => r.id);
      assert.deepEqual(ids, [R1_TEXT, R2_PDF, R3_YT]);
      assert.ok(!ids.includes(R4_HIDDEN));
      assert.ok(!ids.includes(R5_VIDEO));
      assert.ok(!ids.includes(R6_LINK));

      const done = await c.query('SELECT resource_item_id FROM public.learner_resource_progress');
      assert.deepEqual(done.rows.map((r) => r.resource_item_id), [R2_PDF]);

      const att = await c.query('SELECT attendance_status FROM public.attendance');
      assert.deepEqual(att.rows.map((r) => r.attendance_status), ['present']);
    });
  });

  it('T2: Aung on 18 Jan 2027 sees R5 & R6 (1 of 4 countable done), YouTube 70%', async () => {
    await setDemoNow(admin, '2027-01-18 10:00+08');
    await withUser(api, AUNG, async (c) => {
      const items = await c.query("SELECT id FROM public.course_resource_items WHERE item_type <> 'text'");
      assert.equal(items.rows.length, 4);
      const ids = items.rows.map((r) => r.id);
      assert.ok(ids.includes(R5_VIDEO));
      assert.ok(ids.includes(R6_LINK));
      assert.ok(!ids.includes(R4_HIDDEN));

      const vp = await c.query('SELECT percent_watched, completed_at FROM public.learner_video_progress WHERE resource_item_id = $1', [R3_YT]);
      assert.equal(vp.rows[0].percent_watched, 70);
      assert.equal(vp.rows[0].completed_at, null);
    });
  });

  it('T3: Su Su on 11 Jan 2027 sees 0 of 2 done and 0 of 1 attendance (absent)', async () => {
    await setDemoNow(admin, '2027-01-11 14:00+08');
    await withUser(api, SUSU, async (c) => {
      const done = await c.query('SELECT count(*)::int AS cnt FROM public.learner_resource_progress');
      assert.equal(done.rows[0].cnt, 0);
      const att = await c.query('SELECT attendance_status FROM public.attendance');
      assert.deepEqual(att.rows.map((r) => r.attendance_status), ['absent']);
    });
  });

  it('T7: Ravi (Withdrawal) sees no course, materials, classes, or notices', async () => {
    await setDemoNow(admin, '2027-01-15 10:00+08');
    await withUser(api, RAVI, async (c) => {
      for (const table of ['course_run', 'course_resource_items', 'session', 'lms_notices', 'attendance']) {
        const { rows } = await c.query(`SELECT count(*)::int AS cnt FROM public.${table}`);
        assert.equal(rows[0].cnt, 0, `Ravi must see 0 rows in ${table}`);
      }
    });
  });

  it('T8 & T9: Safety shoes notice visible 12-18 Jan only; unpublished notice never shown', async () => {
    const cases = [
      ['2027-01-11 23:59+08', 0],
      ['2027-01-12 00:00+08', 1],
      ['2027-01-18 23:59+08', 1],
      ['2027-01-19 00:00+08', 0],
    ];
    for (const [ts, expected] of cases) {
      await setDemoNow(admin, ts);
      await withUser(api, AUNG, async (c) => {
        const { rows } = await c.query('SELECT title FROM public.lms_notices');
        assert.equal(rows.length, expected, `Unexpected notice count at ${ts}`);
        if (expected === 1) {
          assert.equal(rows[0].title, 'Bring safety shoes');
        }
      });
    }
  });

  it('T10: Su Su cannot read Aung rows or write directly into progress tables', async () => {
    await setDemoNow(admin, '2027-01-11 14:00+08');
    await withUser(api, SUSU, async (c) => {
      const s = await c.query('SELECT user_id FROM public.students WHERE user_id = $1', [AUNG]);
      assert.equal(s.rows.length, 0);
      const p = await c.query('SELECT user_id FROM public.learner_resource_progress WHERE user_id = $1', [AUNG]);
      assert.equal(p.rows.length, 0);
      await assert.rejects(
        () =>
          c.query(
            `INSERT INTO public.learner_resource_progress (id, user_id, course_run_id, resource_item_id)
             VALUES (gen_random_uuid(), $1, $2, $3)`,
            [AUNG, RUN, R2_PDF]
          ),
        /permission denied/
      );
    });
  });

  it('T12 & T13 & SEC9: record_watch merges replays, ignores skips, rejects impossible ranges', async () => {
    await setDemoNow(admin, '2027-01-18 10:00+08');
    await withUser(api, SUSU, async (c) => {
      // Play 0-60 twice on 120s video -> 60s = 50%
      const r1 = await c.query(
        'SELECT * FROM public.record_watch($1, $2, $3::jsonb)',
        [RUN, R5_VIDEO, JSON.stringify([{ start_sec: 0, end_sec: 60 }, { start_sec: 0, end_sec: 60 }])]
      );
      assert.equal(r1.rows[0].watched_seconds, 60);
      assert.equal(r1.rows[0].percent_watched, 50);

      // Skip to last 10s (110-120) -> 70s total, NOT 120s
      const r2 = await c.query(
        'SELECT * FROM public.record_watch($1, $2, $3::jsonb)',
        [RUN, R5_VIDEO, JSON.stringify([{ start_sec: 110, end_sec: 120 }])]
      );
      assert.equal(r2.rows[0].watched_seconds, 70);
      assert.equal(r2.rows[0].percent_watched, 58);

      // Reject negative / past-duration ranges
      await expectReject(
        c,
        () => c.query('SELECT * FROM public.record_watch($1, $2, $3::jsonb)', [RUN, R5_VIDEO, JSON.stringify([{ start_sec: -5, end_sec: 10 }])]),
        /out of bounds/
      );
      await expectReject(
        c,
        () => c.query('SELECT * FROM public.record_watch($1, $2, $3::jsonb)', [RUN, R5_VIDEO, JSON.stringify([{ start_sec: 100, end_sec: 121 }])]),
        /out of bounds/
      );
    });
  });

  it('T14: complete_material is idempotent and refuses hidden/text items', async () => {
    await setDemoNow(admin, '2027-01-11 14:00+08');
    await withUser(api, SUSU, async (c) => {
      const first = await c.query('SELECT * FROM public.complete_material($1, $2)', [RUN, R2_PDF]);
      assert.equal(first.rows[0].already_completed, false);
      const second = await c.query('SELECT * FROM public.complete_material($1, $2)', [RUN, R2_PDF]);
      assert.equal(second.rows[0].already_completed, true);

     await expectReject(c, () => c.query('SELECT * FROM public.complete_material($1, $2)', [RUN, R4_HIDDEN]), /not accessible/);  
  await expectReject(c, () => c.query('SELECT * FROM public.complete_material($1, $2)', [RUN, R1_TEXT]), /Only file and link/);
    });
  });

  it('S7: save_absence_note works for Su Su absent S1 and rejects Aung present S1', async () => {
    await setDemoNow(admin, '2027-01-11 14:00+08');
    await withUser(api, SUSU, async (c) => {
      const res = await c.query("SELECT * FROM public.save_absence_note('S1', 'Sick', 'Had fever')");
      assert.equal(res.rows[0].reason, 'Sick');
      // Verify attendance is unchanged
      const att = await c.query("SELECT attendance_status FROM public.attendance WHERE session_id = 'S1'");
      assert.equal(att.rows[0].attendance_status, 'absent');
    });
    await withUser(api, AUNG, async (c) => {
      await assert.rejects(
        () => c.query("SELECT * FROM public.save_absence_note('S1', 'Work', 'Overtime')"),
        /own absent class/
      );
    });
  });
});
