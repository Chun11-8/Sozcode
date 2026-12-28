/**
 * Formatting helpers for dates, durations, file sizes, and YouTube IDs.
 * Singapore time zone (Asia/Singapore, UTC+8) used consistently.
 */
export function formatBytesAsMb(bytes: number): number {
  return Math.round((Math.max(0, bytes) / (1024 * 1024)) * 100) / 100;
}

export function formatDuration(seconds: number | null): string {
  if (!seconds || seconds <= 0) return '';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs} h ${remMins} min`;
  }
  if (mins === 0) return `${secs} s`;
  return secs > 0 ? `${mins} min ${secs} s` : `${mins} min`;
}

export function formatShortDate(isoDate: string): string {
  // Parse YYYY-MM-DD safely in Singapore time so it never shifts back a day.
  const d = isoDate.length === 10 ? new Date(`${isoDate}T12:00:00+08:00`) : new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return new Intl.DateTimeFormat('en-SG', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Singapore',
  }).format(d);
}

export function formatTime12h(hhmm: string): string {
  const [hStr = '0', mStr = '0'] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const suffix = h >= 12 ? 'pm' : 'am';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatLastUpdated(isoTimestamp: string | null): string {
  if (!isoTimestamp) return '';
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-SG', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Asia/Singapore',
  }).format(d);
}

/**
 * Current YYYY-MM key in Singapore time (Asia/Singapore) for the D9 data meter.
 */
export function singaporeMonthKey(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    timeZone: 'Asia/Singapore',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value ?? '1970';
  const month = parts.find((p) => p.type === 'month')?.value ?? '01';
  return `${year}-${month}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return monthKey;
  const dt = new Date(Date.UTC(y, m - 1, 15));
  return new Intl.DateTimeFormat('en-SG', {
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Singapore',
  }).format(dt);
}

/**
 * O6: Check if a material is past its closing date using the last known server date.
 */
export function isPastClosingDate(
  availableUntil: string | null | undefined,
  lastKnownToday: string | null | undefined
): boolean {
  if (!availableUntil || !lastKnownToday) return false;
  return lastKnownToday > availableUntil;
}

export function extractYouTubeVideoId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.hostname.includes('youtu.be')) {
      const id = parsed.pathname.replace(/^\/+/, '').split('/')[0];
      return id || null;
    }
    if (parsed.hostname.includes('youtube.com')) {
      const v = parsed.searchParams.get('v');
      if (v) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      const embedIdx = parts.indexOf('embed');
      if (embedIdx !== -1 && parts[embedIdx + 1]) return parts[embedIdx + 1];
    }
  } catch {
    return null;
  }
  return null;
}

export function isWifiUnmetered(
  netState: { type?: string | null; isConnected?: boolean | null; details?: { isConnectionExpensive?: boolean } | null }
): boolean {
  if (!netState.isConnected) return false;
  // D2: Treat a phone hotspot or Wi-Fi marked as metered/expensive like mobile data.
  if (netState.details?.isConnectionExpensive === true) return false;
  return netState.type === 'wifi' || netState.type === 'ethernet';
}
