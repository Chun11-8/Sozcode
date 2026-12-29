import { Directory, File, Paths } from 'expo-file-system';
import * as LegacyFS from 'expo-file-system/legacy';
import NetInfo from '@react-native-community/netinfo';
import { api } from './api';
import {
  deleteSavedFileRecord,
  getPref,
  listSavedFiles,
  logUsage,
  setPref,
  upsertSavedFile,
  type SavedFileRecord,
} from './db';
import { isWifiUnmetered } from './format';
import type { MaterialItem } from '../types/api';

function getLearnerDirUri(userId: string): string {
  return `${Paths.document.uri.replace(/\/+$/, '')}/n2hub/${userId}`;
}

function getTargetFileUri(userId: string, item: Pick<MaterialItem, 'id' | 'item_type'>): string {
  const ext = item.item_type === 'video' ? 'mp4' : 'pdf';
  return `${getLearnerDirUri(userId)}/${item.id}.${ext}`;
}

function ensureLearnerDir(userId: string): void {
  const dir = new Directory(Paths.document, 'n2hub', userId);
  if (!dir.exists) {
    dir.create({ intermediates: true, idempotent: true });
  }
}

const activeDownloads = new Map<string, LegacyFS.DownloadResumable>();

function resumePrefKey(userId: string, itemId: string): string {
  return `download_resume:${userId}:${itemId}`;
}

export async function startOrQueueDownload(options: {
  userId: string;
  runId: string;
  item: MaterialItem;
  wifiOnly: boolean;
  allowMobileDownload: boolean;
  allowMobileOverride: boolean;
  onUpdate?: (record: SavedFileRecord) => void;
}): Promise<'saved' | 'waiting_wifi' | 'failed'> {
  const {
    userId,
    runId,
    item,
    wifiOnly,
    allowMobileDownload,
    allowMobileOverride,
    onUpdate,
  } = options;
  if (item.item_type !== 'file' && item.item_type !== 'video') {
    return 'failed';
  }

  const net = await NetInfo.fetch();
  const isWifi = isWifiUnmetered(net);
  const localUri = getTargetFileUri(userId, item);

  // D1, D2, D4: Enforce school setting allow_mobile_download unconditionally, plus Wi-Fi-only preference.
  const blockedBySchoolRule = !isWifi && !allowMobileDownload;
  const blockedByWifiOnly = wifiOnly && !isWifi && !allowMobileOverride;
  if (!net.isConnected || blockedBySchoolRule || blockedByWifiOnly) {
    const rec: Omit<SavedFileRecord, 'updated_at'> = {
      item_id: item.id,
      user_id: userId,
      run_id: runId,
      title: item.title,
      item_type: item.item_type,
      local_uri: localUri,
      size_bytes: item.size_bytes,
      available_until: item.available_until,
      status: 'waiting_wifi',
      progress: 0,
    };
    await upsertSavedFile(rec);
    onUpdate?.({ ...rec, updated_at: new Date().toISOString() });
    return 'waiting_wifi';
  }

  ensureLearnerDir(userId);

  const baseRec: Omit<SavedFileRecord, 'updated_at'> = {
    item_id: item.id,
    user_id: userId,
    run_id: runId,
    title: item.title,
    item_type: item.item_type,
    local_uri: localUri,
    size_bytes: item.size_bytes,
    available_until: item.available_until,
    status: 'saving',
    progress: 0,
  };
  await upsertSavedFile(baseRec);
  onUpdate?.({ ...baseRec, updated_at: new Date().toISOString() });

  try {
    const { url } = await api.getFileUrl(runId, item.id);
    const networkKind = isWifi ? 'wifi' : 'mobile';
    const savedResumeData = (await getPref(resumePrefKey(userId, item.id))) || undefined;

    let lastDbWriteAt = 0;
    let lastDbPct = -1;

    const resumable = LegacyFS.createDownloadResumable(
      url,
      localUri,
      {},
      (progressEvent) => {
        const total = progressEvent.totalBytesExpectedToWrite || item.size_bytes || 1;
        const pct = Math.min(1, Math.max(0, progressEvent.totalBytesWritten / total));
        const now = Date.now();
        if (pct >= 1 || pct - lastDbPct >= 0.05 || now - lastDbWriteAt >= 500) {
          lastDbWriteAt = now;
          lastDbPct = pct;
          void upsertSavedFile({ ...baseRec, progress: pct });
        }
        onUpdate?.({ ...baseRec, progress: pct, updated_at: new Date().toISOString() });
      },
      savedResumeData
    );

    activeDownloads.set(item.id, resumable);
    const result = savedResumeData
      ? await resumable.resumeAsync()
      : await resumable.downloadAsync();
    activeDownloads.delete(item.id);

    if (!result || !result.uri) {
      // Download was paused (e.g. Wi-Fi dropped). Keep resumeData & mark waiting_wifi (D4, F6).
      await upsertSavedFile({ ...baseRec, status: 'waiting_wifi' });
      onUpdate?.({ ...baseRec, status: 'waiting_wifi', updated_at: new Date().toISOString() });
      return 'waiting_wifi';
    }

    // H1: Reject non-2xx HTTP statuses (e.g. 403/404/500) instead of saving error JSON as a file.
    if (result.status < 200 || result.status >= 300) {
      await setPref(resumePrefKey(userId, item.id), '');
      try {
        const partial = new File(result.uri);
        if (partial.exists) partial.delete();
      } catch {
        // Ignore cleanup failure.
      }
      await upsertSavedFile({ ...baseRec, status: 'failed', progress: 0 });
      onUpdate?.({ ...baseRec, status: 'failed', progress: 0, updated_at: new Date().toISOString() });
      return 'failed';
    }

    // F6: Clear saved resumeData only after a successful download.
    await setPref(resumePrefKey(userId, item.id), '');

    const savedFile = new File(result.uri);
    const finalSize = savedFile.exists ? savedFile.size ?? item.size_bytes : item.size_bytes;

    const doneRec: Omit<SavedFileRecord, 'updated_at'> = {
      ...baseRec,
      local_uri: result.uri,
      size_bytes: finalSize,
      status: 'saved',
      progress: 1,
    };
    await upsertSavedFile(doneRec);
    await logUsage(userId, networkKind, item.item_type === 'video' ? 'video' : 'file', finalSize);
    onUpdate?.({ ...doneRec, updated_at: new Date().toISOString() });
    return 'saved';
  } catch {
    activeDownloads.delete(item.id);
    await setPref(resumePrefKey(userId, item.id), '');
    await upsertSavedFile({ ...baseRec, status: 'failed', progress: 0 });
    onUpdate?.({ ...baseRec, status: 'failed', progress: 0, updated_at: new Date().toISOString() });
    return 'failed';
  }
}

/**
 * D4: Pause any active downloads when Wi-Fi drops and Wi-Fi-only is on.
 */
export async function pauseAllActiveDownloads(userId: string): Promise<void> {
  const entries = Array.from(activeDownloads.entries());
  for (const [itemId, task] of entries) {
    try {
      const pauseState = await task.pauseAsync();
      if (pauseState?.resumeData) {
        await setPref(resumePrefKey(userId, itemId), pauseState.resumeData);
      }
    } catch {
      // Best-effort pause.
    }
    activeDownloads.delete(itemId);
  }
  const existing = await listSavedFiles(userId);
  for (const rec of existing) {
    if (rec.status === 'saving') {
      await upsertSavedFile({ ...rec, status: 'waiting_wifi' });
    }
  }
}

export async function deleteSavedFile(itemId: string, localUri: string): Promise<void> {
  try {
    const file = new File(localUri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Missing file on disk shouldn't block cleanup.
  }
  await deleteSavedFileRecord(itemId);
}

export async function deleteAllSavedFiles(userId: string): Promise<void> {
  await pauseAllActiveDownloads(userId);
  const items = await listSavedFiles(userId);
  for (const item of items) {
    await deleteSavedFile(item.item_id, item.local_uri);
  }
  try {
    const dir = new Directory(Paths.document, 'n2hub', userId);
    if (dir.exists) {
      dir.delete();
    }
  } catch {
    // Ignore if already removed.
  }
}

/**
 * D11: When online, delete saved files the learner can no longer see on the server.
 */
export async function pruneInaccessibleFiles(
  userId: string,
  runId: string,
  visibleMaterialIds: Set<string>
): Promise<number> {
  const saved = await listSavedFiles(userId);
  let removed = 0;
  for (const rec of saved) {
    if (rec.run_id === runId && !visibleMaterialIds.has(rec.item_id)) {
      await deleteSavedFile(rec.item_id, rec.local_uri);
      removed += 1;
    }
  }
  return removed;
}
