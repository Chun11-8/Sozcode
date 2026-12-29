import NetInfo from '@react-native-community/netinfo';
import { isWifiUnmetered } from './format';
import { logUsage } from './db';
import { createRefreshCoordinator } from './authRefresh';
import { loadSession, saveSession, clearSession, type StoredSession } from './secureStorage';
import { strings } from '../strings';
import type {
  AbsenceReason,
  CourseRun,
  HomeResponse,
  MaterialsResponse,
  ProgressResponse,
  UserProfile,
  WatchRange,
} from '../types/api';

// Only public API URL in the app — NEVER database credentials or secrets.
export const API_BASE_URL = (process.env.EXPO_PUBLIC_API_BASE_URL ?? 'http://10.0.2.2:3000').replace(
  /\/+$/,
  ''
);

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let currentSession: StoredSession | null = null;
let onSessionExpired: (() => void) | null = null;

export function setApiSession(session: StoredSession | null): void {
  currentSession = session;
}

export function setOnSessionExpired(cb: () => void): void {
  onSessionExpired = cb;
}

const DEFAULT_TIMEOUT_MS = 15_000;
const LOGOUT_TIMEOUT_MS = 3_000;

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length;
}

async function trackAppDataBytes(userId: string | undefined, byteLength: number): Promise<void> {
  if (!userId || byteLength <= 0) return;
  try {
    const net = await NetInfo.fetch();
    const kind = isWifiUnmetered(net) ? 'wifi' : 'mobile';
    await logUsage(userId, kind, 'app_data', byteLength);
  } catch {
    // Metering must never crash an API request.
  }
}

const refreshCoordinator = createRefreshCoordinator<StoredSession>({
  getSession: async () => currentSession ?? (await loadSession()),
  doRefresh: async (existing) => {
    const res = await fetchWithTimeout(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: existing.refreshToken }),
    });
    if (!res.ok) {
      return { status: res.status };
    }
    const data = (await res.json()) as {
      access_token: string;
      refresh_token: string;
      user: UserProfile;
    };
    return {
      status: res.status,
      session: {
        accessToken: data.access_token,
        refreshToken: data.refresh_token,
        user: data.user,
      },
    };
  },
  onRefreshed: async (next) => {
    currentSession = next;
    await saveSession(next);
  },
  onUnauthorized: async () => {
    currentSession = null;
    await clearSession();
    onSessionExpired?.();
  },
});

async function authedFetch<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
  retry = true
): Promise<T> {
  const session = currentSession ?? (await loadSession());
  if (!session) {
    throw new ApiError(401, strings.common.signInAgain);
  }
  currentSession = session;

  const res = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${session.accessToken}`,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 401 && retry) {
    const refreshed = await refreshCoordinator.refresh();
    if (refreshed.session) {
      return authedFetch<T>(path, options, false);
    }
    if (refreshed.status === 401) {
      throw new ApiError(401, strings.common.signInAgain);
    }
    throw new ApiError(refreshed.status, strings.common.somethingWrong);
  }

  const rawText = await res.text();
  void trackAppDataBytes(session.user.id, utf8ByteLength(rawText));

  let json: Record<string, unknown> = {};
  let invalidJson = false;
  try {
    json = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    invalidJson = true;
    json = {};
  }

  if (!res.ok) {
    throw new ApiError(
      res.status,
      typeof json.error === 'string' ? json.error : strings.common.somethingWrong
    );
  }
  if (invalidJson) {
    throw new ApiError(502, strings.common.somethingWrong);
  }
  return json as T;
}

export async function apiLogin(email: string, password: string): Promise<StoredSession> {
  const res = await fetchWithTimeout(`${API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    user?: UserProfile;
    error?: string;
  };
  if (!res.ok || !json.access_token || !json.refresh_token || !json.user) {
    throw new ApiError(
      res.status,
      json.error ?? strings.login.invalid
    );
  }
  const session: StoredSession = {
    accessToken: json.access_token,
    refreshToken: json.refresh_token,
    user: json.user,
  };
  currentSession = session;
  await saveSession(session);
  return session;
}

export async function apiLogout(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) return;
  try {
    await fetchWithTimeout(
      `${API_BASE_URL}/auth/logout`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      },
      LOGOUT_TIMEOUT_MS
    );
  } catch {
    // Allow sign-out even when offline or slow.
  }
}

export const api = {
  getRuns: () => authedFetch<{ runs: CourseRun[] }>('/me/runs'),
  getHome: (runId: string) => authedFetch<HomeResponse>(`/runs/${encodeURIComponent(runId)}/home`),
  getMaterials: (runId: string) =>
    authedFetch<MaterialsResponse>(`/runs/${encodeURIComponent(runId)}/materials`),
  getProgress: (runId: string) =>
    authedFetch<ProgressResponse>(`/runs/${encodeURIComponent(runId)}/progress`),
  completeMaterial: (runId: string, itemId: string) =>
    authedFetch<{ completed_at: string; already_completed: boolean }>(
      `/runs/${encodeURIComponent(runId)}/materials/${encodeURIComponent(itemId)}/complete`,
      { method: 'POST' }
    ),
  recordWatch: (runId: string, itemId: string, ranges: WatchRange[]) =>
    authedFetch<{
      watched_seconds: number;
      duration_seconds: number;
      percent_watched: number;
      completed_at: string | null;
    }>(`/runs/${encodeURIComponent(runId)}/materials/${encodeURIComponent(itemId)}/watch`, {
      method: 'POST',
      body: { ranges }, // DECISIONS.md: never send duration from the phone.
    }),
  getFileUrl: (runId: string, itemId: string) =>
    authedFetch<{ url: string; expires_in: number }>(
      `/runs/${encodeURIComponent(runId)}/materials/${encodeURIComponent(itemId)}/file-url`
    ),
  saveAbsenceNote: (sessionId: string, reason: AbsenceReason, note: string) =>
    authedFetch<{
      message: string;
      absence_note: { session_id: string; reason: AbsenceReason; note: string; updated_at: string };
    }>(`/sessions/${encodeURIComponent(sessionId)}/absence-note`, {
      method: 'PUT',
      body: { reason, note },
    }),
};
