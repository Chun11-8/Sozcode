export interface RefreshAttemptResult<TSession> {
  status: number;
  session: TSession | null;
}

export interface RefreshCoordinatorDeps<TSession> {
  getSession: () => Promise<TSession | null>;
  doRefresh: (session: TSession) => Promise<{ status: number; session?: TSession }>;
  onRefreshed: (session: TSession) => Promise<void>;
  onUnauthorized: () => Promise<void>;
}

/**
 * F4: Share one in-flight refresh promise across concurrent callers and sign out
 * only when the refresh endpoint returns 401 (keep the session on 429/5xx/network errors).
 */
export function createRefreshCoordinator<TSession>(deps: RefreshCoordinatorDeps<TSession>) {
  let inFlight: Promise<RefreshAttemptResult<TSession>> | null = null;

  const runRefresh = async (): Promise<RefreshAttemptResult<TSession>> => {
    const existing = await deps.getSession();
    if (!existing) {
      return { status: 401, session: null };
    }

    try {
      const res = await deps.doRefresh(existing);
      if (res.status >= 200 && res.status < 300 && res.session) {
        await deps.onRefreshed(res.session);
        return { status: res.status, session: res.session };
      }
      if (res.status === 401) {
        await deps.onUnauthorized();
        return { status: 401, session: null };
      }
      // 429 / 5xx: keep the learner's session intact.
      return { status: res.status, session: null };
    } catch {
      // Network/timeout error during refresh: keep the learner's session intact.
      return { status: 503, session: null };
    }
  };

  return {
    refresh(): Promise<RefreshAttemptResult<TSession>> {
      if (!inFlight) {
        inFlight = runRefresh().finally(() => {
          inFlight = null;
        });
      }
      return inFlight;
    },
  };
}
