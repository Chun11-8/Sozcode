import pg from 'pg';
import { getConfig } from './config.js';

const { Pool } = pg;

export type DbClient = pg.PoolClient;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const cfg = getConfig();
    pool = new Pool({
      connectionString: cfg.DATABASE_URL,
      max: 15,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return pool;
}

export async function closePool(): Promise<void> {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

/**
 * SEC2: Run a query block inside a transaction scoped to the authenticated learner ID.
 * app.user_id is ALWAYS derived from the verified access token (never from request body/params).
 */
export async function withUser<T>(userId: string, fn: (client: DbClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Run a transaction without app.user_id (used ONLY for auth_* SECURITY DEFINER functions).
 */
export async function withAnonAuth<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export interface SafeSettings {
  min_attendance_percent: number;
  attendance_basis: 'sessions' | 'hours';
  video_complete_percent: number;
  allow_mobile_download: boolean;
  youtube_mb_per_minute: number;
}

export async function loadSafeSettings(client: DbClient): Promise<SafeSettings> {
  const { rows } = await client.query<{ key: string; value: string }>(
    'SELECT key, value FROM public.school_settings'
  );
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const basis = map.get('attendance_basis') === 'hours' ? 'hours' : 'sessions';
  return {
    min_attendance_percent: Number(map.get('min_attendance_percent') ?? '75'),
    attendance_basis: basis,
    video_complete_percent: Number(map.get('video_complete_percent') ?? '90'),
    allow_mobile_download: (map.get('allow_mobile_download') ?? 'true').toLowerCase() === 'true',
    youtube_mb_per_minute: Number(map.get('youtube_mb_per_minute') ?? '5'),
  };
}
