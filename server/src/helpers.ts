import { basename } from 'node:path';

/**
 * M2: Never show a raw file path. Use material_files.title if present,
 * otherwise turn the filename into a tidy human-readable title.
 */
export function tidyMaterialTitle(
  itemType: string,
  itemName: string,
  fileTitle: string | null | undefined
): string {
  if (fileTitle && fileTitle.trim().length > 0) {
    return fileTitle.trim();
  }
  if (itemType === 'text') {
    const trimmed = itemName.trim();
    return trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed;
  }
  if (itemType === 'link') {
    try {
      const u = new URL(itemName);
      return u.hostname.replace(/^www\./, '');
    } catch {
      return 'Web link';
    }
  }
  if (itemType === 'youtube') {
    return 'Video lesson';
  }
  const base = basename(itemName).replace(/\.[^.]+$/, '');
  const words = base.replace(/[-_]+/g, ' ').trim();
  if (!words) return 'Course file';
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * Parse PostgreSQL HH:MM:SS time string into decimal hours difference.
 */
export function sessionDurationHours(startTime: string, endTime: string): number {
  const [sh = 0, sm = 0] = startTime.split(':').map(Number);
  const [eh = 0, em = 0] = endTime.split(':').map(Number);
  const diffMin = eh * 60 + em - (sh * 60 + sm);
  return Math.max(0, Number((diffMin / 60).toFixed(4)));
}

/**
 * BR11: Singapore (UTC+8, no DST) end-time timestamp for a session row.
 */
export function sessionEndDate(sessionDate: string, endTime: string): Date {
  const hhmmss = endTime.length === 5 ? `${endTime}:00` : endTime;
  return new Date(`${sessionDate}T${hhmmss}+08:00`);
}

export function sessionStartDate(sessionDate: string, startTime: string): Date {
  const hhmmss = startTime.length === 5 ? `${startTime}:00` : startTime;
  return new Date(`${sessionDate}T${hhmmss}+08:00`);
}

export function estimateBytesForItem(
  itemType: string,
  sizeBytes: number,
  durationSeconds: number | null,
  youtubeMbPerMinute: number
): { size_bytes: number; estimated_mb: number; is_estimate: boolean } {
  if (itemType === 'youtube') {
    const minutes = (durationSeconds ?? 0) / 60;
    const estMb = Math.max(0, Math.round(minutes * youtubeMbPerMinute * 10) / 10);
    return {
      size_bytes: Math.round(estMb * 1024 * 1024),
      estimated_mb: estMb,
      is_estimate: true,
    };
  }
  const mb = Math.round((sizeBytes / (1024 * 1024)) * 100) / 100;
  return {
    size_bytes: sizeBytes,
    estimated_mb: mb,
    is_estimate: false,
  };
}
