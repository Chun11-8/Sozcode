import * as SQLite from 'expo-sqlite';
import type { NetworkKind, UsageCategory, UsageLogRow } from './meter';
import { singaporeMonthKey } from './format';

const DB_NAME = 'n2hub_learner.db';

let dbInstance: SQLite.SQLiteDatabase | null = null;

export async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (dbInstance) return dbInstance;
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;

    CREATE TABLE IF NOT EXISTS cached_payloads (
      cache_key   TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL,
      payload     TEXT NOT NULL,
      updated_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_queue (
      id          TEXT PRIMARY KEY,
      user_id     TEXT NOT NULL,
      action_type TEXT NOT NULL,
      run_id      TEXT NOT NULL,
      target_id   TEXT NOT NULL,
      payload     TEXT NOT NULL,
      created_at  TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS saved_files (
      item_id          TEXT PRIMARY KEY,
      user_id          TEXT NOT NULL,
      run_id           TEXT NOT NULL,
      title            TEXT NOT NULL,
      item_type        TEXT NOT NULL,
      local_uri        TEXT NOT NULL,
      size_bytes       INTEGER NOT NULL,
      available_until  TEXT,
      status           TEXT NOT NULL,
      progress         REAL NOT NULL DEFAULT 0,
      updated_at       TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS usage_log (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id      TEXT NOT NULL,
      month_key    TEXT NOT NULL,
      network_kind TEXT NOT NULL,
      category     TEXT NOT NULL,
      bytes        INTEGER NOT NULL,
      created_at   TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pdf_pages (
      item_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      page    INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prefs (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  dbInstance = db;
  return db;
}

export async function saveCache<T>(userId: string, key: string, data: T): Promise<string> {
  const db = await getDb();
  const updatedAt = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO cached_payloads (cache_key, user_id, payload, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       user_id = excluded.user_id,
       payload = excluded.payload,
       updated_at = excluded.updated_at`,
    [key, userId, JSON.stringify(data), updatedAt]
  );
  return updatedAt;
}

export async function loadCache<T>(
  userId: string,
  key: string
): Promise<{ data: T; updatedAt: string } | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ payload: string; updated_at: string }>(
    'SELECT payload, updated_at FROM cached_payloads WHERE cache_key = ? AND user_id = ?',
    [key, userId]
  );
  if (!row) return null;
  try {
    return { data: JSON.parse(row.payload) as T, updatedAt: row.updated_at };
  } catch {
    return null;
  }
}

export interface QueuedAction {
  id: string;
  user_id: string;
  action_type: 'complete' | 'watch' | 'absence_note';
  run_id: string;
  target_id: string;
  payload: string;
  created_at: string;
}

export async function enqueueAction(action: Omit<QueuedAction, 'created_at'>): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT OR REPLACE INTO sync_queue (id, user_id, action_type, run_id, target_id, payload, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      action.id,
      action.user_id,
      action.action_type,
      action.run_id,
      action.target_id,
      action.payload,
      new Date().toISOString(),
    ]
  );
}

export async function listQueuedActions(userId: string): Promise<QueuedAction[]> {
  const db = await getDb();
  return db.getAllAsync<QueuedAction>(
    'SELECT * FROM sync_queue WHERE user_id = ? ORDER BY created_at ASC',
    [userId]
  );
}

export async function countQueuedActions(userId: string): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM sync_queue WHERE user_id = ?',
    [userId]
  );
  return row?.cnt ?? 0;
}

export async function removeQueuedAction(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM sync_queue WHERE id = ?', [id]);
}

export type DownloadStatus = 'waiting_wifi' | 'saving' | 'saved' | 'failed';

export interface SavedFileRecord {
  item_id: string;
  user_id: string;
  run_id: string;
  title: string;
  item_type: 'file' | 'video';
  local_uri: string;
  size_bytes: number;
  available_until: string | null;
  status: DownloadStatus;
  progress: number;
  updated_at: string;
}

export async function resetInterruptedDownloads(userId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `UPDATE saved_files SET status = 'waiting_wifi' WHERE user_id = ? AND status = 'saving'`,
    [userId]
  );
}

export async function upsertSavedFile(record: Omit<SavedFileRecord, 'updated_at'>): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO saved_files (item_id, user_id, run_id, title, item_type, local_uri, size_bytes, available_until, status, progress, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(item_id) DO UPDATE SET
       user_id = excluded.user_id,
       run_id = excluded.run_id,
       title = excluded.title,
       item_type = excluded.item_type,
       local_uri = excluded.local_uri,
       size_bytes = excluded.size_bytes,
       available_until = excluded.available_until,
       status = excluded.status,
       progress = excluded.progress,
       updated_at = excluded.updated_at`,
    [
      record.item_id,
      record.user_id,
      record.run_id,
      record.title,
      record.item_type,
      record.local_uri,
      record.size_bytes,
      record.available_until,
      record.status,
      record.progress,
      new Date().toISOString(),
    ]
  );
}

export async function listSavedFiles(userId: string): Promise<SavedFileRecord[]> {
  const db = await getDb();
  return db.getAllAsync<SavedFileRecord>(
    'SELECT * FROM saved_files WHERE user_id = ? ORDER BY updated_at DESC',
    [userId]
  );
}

export async function getSavedFile(userId: string, itemId: string): Promise<SavedFileRecord | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<SavedFileRecord>(
    'SELECT * FROM saved_files WHERE user_id = ? AND item_id = ?',
    [userId, itemId]
  );
  return row ?? null;
}

export async function deleteSavedFileRecord(itemId: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM saved_files WHERE item_id = ?', [itemId]);
}

export async function logUsage(
  userId: string,
  networkKind: NetworkKind,
  category: UsageCategory,
  bytes: number
): Promise<void> {
  if (bytes <= 0) return;
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO usage_log (user_id, month_key, network_kind, category, bytes, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [userId, singaporeMonthKey(), networkKind, category, Math.round(bytes), new Date().toISOString()]
  );
}

export async function listUsageForMonth(
  userId: string,
  monthKey: string = singaporeMonthKey()
): Promise<UsageLogRow[]> {
  const db = await getDb();
  return db.getAllAsync<UsageLogRow>(
    `SELECT month_key, network_kind, category, SUM(bytes) AS bytes
       FROM usage_log
      WHERE user_id = ? AND month_key = ?
      GROUP BY month_key, network_kind, category`,
    [userId, monthKey]
  );
}

export async function savePdfPage(userId: string, itemId: string, page: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO pdf_pages (item_id, user_id, page)
     VALUES (?, ?, ?)
     ON CONFLICT(item_id) DO UPDATE SET user_id = excluded.user_id, page = excluded.page`,
    [itemId, userId, Math.max(1, Math.floor(page))]
  );
}

export async function loadPdfPage(userId: string, itemId: string): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ page: number }>(
    'SELECT page FROM pdf_pages WHERE item_id = ? AND user_id = ?',
    [itemId, userId]
  );
  return row?.page ?? 1;
}

export async function getPref(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM prefs WHERE key = ?', [key]);
  return row?.value ?? null;
}

export async function setPref(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO prefs (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    [key, value]
  );
}

/**
 * L4 & T17: Remove ALL cached data, queued items, usage logs, PDF pages, and file rows
 * for a learner on sign-out so the next learner never sees anything from the first.
 */
export async function wipeLearnerData(userId: string): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM cached_payloads WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM sync_queue WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM saved_files WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM pdf_pages WHERE user_id = ?', [userId]);
    await db.runAsync('DELETE FROM prefs WHERE key = ? OR key LIKE ?', [
      `active_run:${userId}`,
      `download_resume:${userId}:%`,
    ]);
  });
}
