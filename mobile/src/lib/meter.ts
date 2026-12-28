import { singaporeMonthKey } from './format';

export type NetworkKind = 'wifi' | 'mobile';
export type UsageCategory = 'video' | 'file' | 'youtube' | 'app_data';

export interface UsageLogRow {
  month_key: string;
  network_kind: NetworkKind;
  category: UsageCategory;
  bytes: number;
}

export interface MonthlyMeterSummary {
  month_key: string;
  mobile: Record<UsageCategory, number>;
  wifi: Record<UsageCategory, number>;
  mobile_total: number;
  wifi_total: number;
}

export function emptyBuckets(): Record<UsageCategory, number> {
  return { video: 0, file: 0, youtube: 0, app_data: 0 };
}

/**
 * D9: Aggregate data usage rows for a Singapore-time month into mobile vs Wi-Fi
 * split across Videos, Files, YouTube (estimate), and App data.
 */
export function summarizeMonthlyUsage(
  rows: UsageLogRow[],
  targetMonth: string = singaporeMonthKey()
): MonthlyMeterSummary {
  const mobile = emptyBuckets();
  const wifi = emptyBuckets();

  for (const row of rows) {
    if (row.month_key !== targetMonth) continue;
    const bytes = Math.max(0, Number(row.bytes) || 0);
    if (row.network_kind === 'wifi') {
      wifi[row.category] += bytes;
    } else {
      mobile[row.category] += bytes;
    }
  }

  const mobile_total = mobile.video + mobile.file + mobile.youtube + mobile.app_data;
  const wifi_total = wifi.video + wifi.file + wifi.youtube + wifi.app_data;
  return { month_key: targetMonth, mobile, wifi, mobile_total, wifi_total };
}

export function estimateYouTubeBytesForSeconds(
  watchedSecondsDelta: number,
  youtubeMbPerMinute: number
): number {
  if (watchedSecondsDelta <= 0 || youtubeMbPerMinute <= 0) return 0;
  const minutes = watchedSecondsDelta / 60;
  return Math.round(minutes * youtubeMbPerMinute * 1024 * 1024);
}
