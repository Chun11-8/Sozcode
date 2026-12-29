import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AppState, useColorScheme } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { api, apiLogin, apiLogout, setApiSession, setOnSessionExpired, ApiError } from '../lib/api';
import { loadSession, clearSession } from '../lib/secureStorage';
import {
  countQueuedActions,
  getPref,
  listSavedFiles,
  listQueuedActions,
  loadCache,
  resetInterruptedDownloads,
  saveCache,
  setPref,
  wipeLearnerData,
  type SavedFileRecord,
} from '../lib/db';
import { flushQueue, queueAbsenceNote, queueComplete, queueWatch } from '../lib/sync';
import {
  deleteAllSavedFiles,
  deleteSavedFile,
  pauseAllActiveDownloads,
  pruneInaccessibleFiles,
  startOrQueueDownload,
} from '../lib/downloads';
import { isWifiUnmetered } from '../lib/format';
import { mergeRanges, percentWatched, uniqueWatchedSeconds } from '../lib/videoRanges';
import { strings } from '../strings';
import { lightColors, darkColors, type ThemeColors } from '../theme/tokens';
import type {
  AbsenceReason,
  CourseRun,
  HomeResponse,
  MaterialItem,
  MaterialsResponse,
  ProgressResponse,
  UserProfile,
  WatchRange,
} from '../types/api';

interface AppContextValue {
  booting: boolean;
  runsLoaded: boolean;
  user: UserProfile | null;
  runs: CourseRun[];
  activeRunId: string | null;
  home: HomeResponse | null;
  materialsData: MaterialsResponse | null;
  progress: ProgressResponse | null;
  lastUpdated: string | null;
  isOffline: boolean;
  loadError: string | null;
  isWifi: boolean;
  wifiOnly: boolean;
  darkMode: boolean;
  colors: ThemeColors;
  savedFiles: SavedFileRecord[];
  unsentCount: number;
  unsentTargetIds: Set<string>;
  newMaterialsNotice: boolean;
  toastMessage: string | null;
  clearToast: () => void;
  setActiveRun: (runId: string) => Promise<void>;
  refreshAll: (runIdOverride?: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  setWifiOnly: (val: boolean) => Promise<void>;
  setDarkMode: (val: boolean) => Promise<void>;
  markMaterialDone: (itemId: string) => Promise<void>;
  sendWatchRanges: (itemId: string, ranges: WatchRange[]) => Promise<{
    watched_seconds: number;
    percent_watched: number;
    completed_at: string | null;
  } | null>;
  saveAbsenceNote: (sessionId: string, reason: AbsenceReason, note: string) => Promise<'saved' | 'queued'>;
  downloadMaterial: (item: MaterialItem, allowMobileOverride?: boolean) => Promise<'saved' | 'waiting_wifi' | 'failed'>;
  removeSavedFile: (itemId: string) => Promise<void>;
  removeAllSavedFiles: () => Promise<void>;
  refreshSavedFiles: () => Promise<void>;
  dismissNewMaterialsNotice: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [runsLoaded, setRunsLoaded] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [refreshToken, setRefreshToken] = useState<string | undefined>(undefined);
  const [runs, setRuns] = useState<CourseRun[]>([]);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [home, setHome] = useState<HomeResponse | null>(null);
  const [materialsData, setMaterialsData] = useState<MaterialsResponse | null>(null);
  const [progress, setProgress] = useState<ProgressResponse | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isWifi, setIsWifi] = useState(false);
  const [wifiOnly, setWifiOnlyState] = useState(true); // D1: on by default
  const systemScheme = useColorScheme();
  const [darkModeOverride, setDarkModeOverride] = useState<boolean | null>(null);
  const darkMode = darkModeOverride ?? systemScheme === 'dark';
  const [savedFiles, setSavedFiles] = useState<SavedFileRecord[]>([]);
  const [unsentCount, setUnsentCount] = useState(0);
  const [unsentTargetIds, setUnsentTargetIds] = useState<Set<string>>(() => new Set());
  const [newMaterialsNotice, setNewMaterialsNotice] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const prevMaterialTotalRef = useRef<number | null>(null);
  const resumingDownloadsRef = useRef(false);
  const userRef = useRef<UserProfile | null>(null);
  userRef.current = user;
  const activeRunRef = useRef<string | null>(null);
  activeRunRef.current = activeRunId;
  const wifiOnlyRef = useRef(true);
  wifiOnlyRef.current = wifiOnly;

  const colors = darkMode ? darkColors : lightColors;

  const clearToast = useCallback(() => setToastMessage(null), []);

  const refreshSavedFiles = useCallback(async () => {
    const uid = userRef.current?.id;
    if (!uid) {
      setSavedFiles([]);
      return;
    }
    const list = await listSavedFiles(uid);
    setSavedFiles(list);
  }, []);

  const refreshUnsentCount = useCallback(async () => {
    const uid = userRef.current?.id;
    if (!uid) {
      setUnsentCount(0);
      setUnsentTargetIds(new Set());
      return;
    }
    const items = await listQueuedActions(uid);
    setUnsentCount(items.length);
    setUnsentTargetIds(new Set(items.map((i) => i.target_id)));
  }, []);

  const resumeWaitingDownloads = useCallback(async () => {
    const uid = userRef.current?.id;
    const runId = activeRunRef.current;
    if (!uid || !runId || !materialsData || resumingDownloadsRef.current) return;
    resumingDownloadsRef.current = true;
    try {
      const list = await listSavedFiles(uid);
      const waiting = list.filter((f) => f.status === 'waiting_wifi' && f.run_id === runId);
      for (const rec of waiting) {
        const mat = materialsData.materials.find((m) => m.id === rec.item_id);
        if (!mat) continue;
        await startOrQueueDownload({
          userId: uid,
          runId,
          item: mat,
          wifiOnly: wifiOnlyRef.current,
          allowMobileDownload: materialsData.settings.allow_mobile_download,
          allowMobileOverride: false,
          onUpdate: () => {
            void refreshSavedFiles();
          },
        });
      }
      await refreshSavedFiles();
    } finally {
      resumingDownloadsRef.current = false;
    }
  }, [materialsData, refreshSavedFiles]);

  const loadRunFromCache = useCallback(async (uid: string, runId: string) => {
    const [ch, cm, cp] = await Promise.all([
      loadCache<HomeResponse>(uid, `home:${runId}`),
      loadCache<MaterialsResponse>(uid, `materials:${runId}`),
      loadCache<ProgressResponse>(uid, `progress:${runId}`),
    ]);
    if (ch) {
      setHome(ch.data);
      setLastUpdated(ch.updatedAt);
    }
    if (cm) setMaterialsData(cm.data);
    if (cp) setProgress(cp.data);
  }, []);

  const refreshAll = useCallback(
    async (runIdOverride?: string) => {
      const uid = userRef.current?.id;
      if (!uid) return;

      // Flush offline queue first so server returns up-to-date progress (O3).
      try {
        const flushed = await flushQueue(uid);
        if (flushed.droppedRefused > 0) {
          setToastMessage(strings.common.refusedItem);
        }
        await refreshUnsentCount();
      } catch {
        // Offline — continue loading saved data.
      }

      try {
        const { runs: fetchedRuns } = await api.getRuns();
        setRuns(fetchedRuns);
        await saveCache(uid, 'runs', fetchedRuns);
        setIsOffline(false);
        setLoadError(null);

        if (fetchedRuns.length === 0) {
          setActiveRunId(null);
          setHome(null);
          setMaterialsData(null);
          setProgress(null);
          return;
        }

        const targetRunId =
          runIdOverride && fetchedRuns.some((r) => r.id === runIdOverride)
            ? runIdOverride
            : activeRunRef.current && fetchedRuns.some((r) => r.id === activeRunRef.current)
              ? activeRunRef.current
              : fetchedRuns[0].id;

        setActiveRunId(targetRunId);
        await setPref(`active_run:${uid}`, targetRunId);

        const [h, m, p] = await Promise.all([
          api.getHome(targetRunId),
          api.getMaterials(targetRunId),
          api.getProgress(targetRunId),
        ]);

        // P4: detect newly opened materials increasing total countable count.
        const newTotal = h.summary.materials_total;
        if (prevMaterialTotalRef.current !== null && newTotal > prevMaterialTotalRef.current) {
          setNewMaterialsNotice(true);
        }
        prevMaterialTotalRef.current = newTotal;

        setHome(h);
        setMaterialsData(m);
        setProgress(p);

        const updatedAt = await saveCache(uid, `home:${targetRunId}`, h);
        await saveCache(uid, `materials:${targetRunId}`, m);
        await saveCache(uid, `progress:${targetRunId}`, p);
        setLastUpdated(updatedAt);

        // D11: delete saved files that the learner can no longer see.
        const visibleIds = new Set(m.materials.map((item) => item.id));
        await pruneInaccessibleFiles(uid, targetRunId, visibleIds);
        await refreshSavedFiles();
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return; // Session expired handler clears state.
        }
        if (err instanceof ApiError) {
          // H4: HTTP 5xx / unexpected API errors show ErrorState instead of offline mode.
          setIsOffline(false);
          setLoadError(strings.common.somethingWrong);
        } else {
          setIsOffline(true);
          setLoadError(null);
        }
        const cachedRuns = await loadCache<CourseRun[]>(uid, 'runs');
        if (cachedRuns) {
          setRuns(cachedRuns.data);
          const fallbackRun =
            runIdOverride ?? activeRunRef.current ?? cachedRuns.data[0]?.id ?? null;
          if (fallbackRun) {
            setActiveRunId(fallbackRun);
            await loadRunFromCache(uid, fallbackRun);
          }
        }
        await refreshSavedFiles();
      } finally {
        setRunsLoaded(true);
      }
    },
    [loadRunFromCache, refreshSavedFiles, refreshUnsentCount]
  );

  // Boot from SecureStore + SQLite preferences.
  useEffect(() => {
    let mounted = true;
    setOnSessionExpired(() => {
      setUser(null);
      setRefreshToken(undefined);
      setRuns([]);
      setActiveRunId(null);
      setHome(null);
      setMaterialsData(null);
      setProgress(null);
    });

    (async () => {
      try {
        const [savedWifi, savedDark, stored] = await Promise.all([
          getPref('wifi_only'),
          getPref('dark_mode'),
          loadSession(),
        ]);
        if (!mounted) return;
        if (savedWifi !== null) setWifiOnlyState(savedWifi === 'true');
        if (savedDark === 'true' || savedDark === 'false') {
          setDarkModeOverride(savedDark === 'true');
        }

        if (stored) {
          setApiSession(stored);
          setUser(stored.user);
          setRefreshToken(stored.refreshToken);
          userRef.current = stored.user;

          // O1: Show saved info first, then refresh from API.
          const cachedRuns = await loadCache<CourseRun[]>(stored.user.id, 'runs');
          const lastRunPref = await getPref(`active_run:${stored.user.id}`);
          if (cachedRuns?.data) {
            setRuns(cachedRuns.data);
            const startRun = lastRunPref ?? cachedRuns.data[0]?.id ?? null;
            if (startRun) {
              setActiveRunId(startRun);
              activeRunRef.current = startRun;
              await loadRunFromCache(stored.user.id, startRun);
            }
          }
          await resetInterruptedDownloads(stored.user.id);
          await refreshSavedFiles();
          await refreshUnsentCount();
          void refreshAll(lastRunPref ?? undefined);
        }
      } finally {
        if (mounted) setBooting(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [loadRunFromCache, refreshAll, refreshSavedFiles, refreshUnsentCount]);

  // Network listener: flush queue on reconnect, pause downloads if Wi-Fi drops, resume on Wi-Fi.
  useEffect(() => {
    const unsub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      const wifi = isWifiUnmetered(state);
      setIsOffline(!online);
      setIsWifi(wifi);

      const uid = userRef.current?.id;
      if (!uid) return;

      if (!wifi && wifiOnlyRef.current) {
        void pauseAllActiveDownloads(uid).then(() => refreshSavedFiles());
      }
      if (online) {
        void flushQueue(uid).then(async (res) => {
          if (res.sent > 0) await refreshAll();
          if (res.droppedRefused > 0) {
            setToastMessage(strings.common.refusedItem);
          }
          await refreshUnsentCount();
        });
      }
      if (online && wifi) {
        void resumeWaitingDownloads();
      }
    });
    return () => unsub();
  }, [refreshAll, refreshSavedFiles, refreshUnsentCount, resumeWaitingDownloads]);

  // Refresh & flush when returning to foreground (O3, D5).
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && userRef.current) {
        void refreshAll();
        if (isWifi) void resumeWaitingDownloads();
      }
    });
    return () => sub.remove();
  }, [isWifi, refreshAll, resumeWaitingDownloads]);

  // H5: Resume waiting downloads once materialsData finishes loading on Wi-Fi.
  useEffect(() => {
    if (isWifi && !isOffline && materialsData && user) {
      void resumeWaitingDownloads();
    }
  }, [isWifi, isOffline, materialsData, user, resumeWaitingDownloads]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const session = await apiLogin(email, password);
      setRunsLoaded(false);
      setUser(session.user);
      setRefreshToken(session.refreshToken);
      userRef.current = session.user;
      prevMaterialTotalRef.current = null;
      setNewMaterialsNotice(false);
      await refreshAll();
    },
    [refreshAll]
  );

  // L4 & T17 & M12: Sign out clears local data immediately and revokes token without blocking on slow network.
  const signOut = useCallback(async () => {
    const uid = userRef.current?.id;
    const rt = refreshToken;
    if (uid) {
      await deleteAllSavedFiles(uid);
      await wipeLearnerData(uid);
    }
    await clearSession();
    setApiSession(null);
    setUser(null);
    setRefreshToken(undefined);
    setRuns([]);
    setRunsLoaded(false);
    setActiveRunId(null);
    setHome(null);
    setMaterialsData(null);
    setProgress(null);
    setSavedFiles([]);
    setUnsentCount(0);
    setUnsentTargetIds(new Set());
    setLastUpdated(null);
    setLoadError(null);
    prevMaterialTotalRef.current = null;
    void apiLogout(rt);
  }, [refreshToken]);

  const setActiveRun = useCallback(
    async (runId: string) => {
      const uid = userRef.current?.id;
      setActiveRunId(runId);
      activeRunRef.current = runId;
      if (uid) {
        await setPref(`active_run:${uid}`, runId);
        await loadRunFromCache(uid, runId);
      }
      await refreshAll(runId);
    },
    [loadRunFromCache, refreshAll]
  );

  const setWifiOnly = useCallback(
    async (val: boolean) => {
      setWifiOnlyState(val);
      wifiOnlyRef.current = val;
      await setPref('wifi_only', val ? 'true' : 'false');
      if (val && !isWifi && userRef.current) {
        await pauseAllActiveDownloads(userRef.current.id);
        await refreshSavedFiles();
      }
    },
    [isWifi, refreshSavedFiles]
  );

  const setDarkMode = useCallback(async (val: boolean) => {
    setDarkModeOverride(val);
    await setPref('dark_mode', val ? 'true' : 'false');
  }, []);

  const syncDerivedProgress = useCallback(
    (uid: string, runId: string, nextMaterials: MaterialItem[]) => {
      const countable = nextMaterials.filter((m) => m.countable);
      const materialsDone = countable.filter((m) => m.state === 'Done').length;
      const materialsTotal = countable.length;

      setHome((prev) => {
        if (!prev) return prev;
        const nextHome = {
          ...prev,
          summary: {
            ...prev.summary,
            materials_done: materialsDone,
            materials_total: materialsTotal,
          },
        };
        void saveCache(uid, `home:${runId}`, nextHome);
        return nextHome;
      });

      setProgress((prev) => {
        if (!prev) return prev;
        const secMap = new Map<string, { done: number; total: number }>();
        for (const m of countable) {
          const cur = secMap.get(m.section_name) ?? { done: 0, total: 0 };
          cur.total += 1;
          if (m.state === 'Done') cur.done += 1;
          secMap.set(m.section_name, cur);
        }
        const nextSections = prev.sections.map((s) => {
          const counts = secMap.get(s.section_name);
          return counts ? { ...s, done: counts.done, total: counts.total } : s;
        });
        const nextProgress = {
          ...prev,
          summary: {
            ...prev.summary,
            materials_done: materialsDone,
            materials_total: materialsTotal,
          },
          sections: nextSections,
          remaining: countable.filter((m) => m.state !== 'Done'),
        };
        void saveCache(uid, `progress:${runId}`, nextProgress);
        return nextProgress;
      });
    },
    []
  );

  const markMaterialDone = useCallback(
    async (itemId: string) => {
      const uid = userRef.current?.id;
      const runId = activeRunRef.current;
      if (!uid || !runId) return;
      try {
        await api.completeMaterial(runId, itemId);
        await refreshAll(runId);
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 400)) {
          setToastMessage(err.message);
          return;
        }
        await queueComplete(uid, runId, itemId);
        setMaterialsData((prev) => {
          if (!prev) return prev;
          const nextMaterials = prev.materials.map((m) =>
            m.id === itemId ? { ...m, state: 'Done' as const } : m
          );
          const nextData = { ...prev, materials: nextMaterials };
          void saveCache(uid, `materials:${runId}`, nextData);
          syncDerivedProgress(uid, runId, nextMaterials);
          return nextData;
        });
        await refreshUnsentCount();
        setToastMessage(strings.common.sentLater);
      }
    },
    [refreshAll, refreshUnsentCount, syncDerivedProgress]
  );

  const sendWatchRanges = useCallback(
    async (itemId: string, ranges: WatchRange[]) => {
      const uid = userRef.current?.id;
      const runId = activeRunRef.current;
      if (!uid || !runId || ranges.length === 0) return null;
      try {
        const res = await api.recordWatch(runId, itemId, ranges);
        setMaterialsData((prev) => {
          if (!prev) return prev;
          const nextMaterials = prev.materials.map((m) => {
            if (m.id !== itemId) return m;
            const duration = m.duration_seconds ?? 0;
            const merged =
              duration > 0 ? mergeRanges([...m.ranges, ...ranges], duration) : [...m.ranges, ...ranges];
            return {
              ...m,
              ranges: merged,
              watched_seconds: res.watched_seconds,
              percent_watched: res.percent_watched,
              state: res.completed_at ? ('Done' as const) : res.watched_seconds > 0 ? ('Started' as const) : m.state,
            };
          });
          const nextData = { ...prev, materials: nextMaterials };
          void saveCache(uid, `materials:${runId}`, nextData);
          return nextData;
        });
        return res;
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 400)) {
          setToastMessage(err.message);
          return null;
        }
        await queueWatch(uid, runId, itemId, ranges);
        setMaterialsData((prev) => {
          if (!prev) return prev;
          const threshold = prev.settings.video_complete_percent;
          const nextMaterials = prev.materials.map((m) => {
            if (m.id !== itemId) return m;
            const duration = m.duration_seconds ?? 0;
            const merged =
              duration > 0 ? mergeRanges([...m.ranges, ...ranges], duration) : [...m.ranges, ...ranges];
            const watched = duration > 0 ? uniqueWatchedSeconds(merged, duration) : m.watched_seconds;
            const pct = duration > 0 ? percentWatched(merged, duration) : m.percent_watched;
            const nextState =
              m.state === 'Done' || pct >= threshold
                ? ('Done' as const)
                : watched > 0
                  ? ('Started' as const)
                  : m.state;
            return {
              ...m,
              ranges: merged,
              watched_seconds: Math.max(m.watched_seconds, watched),
              percent_watched: Math.max(m.percent_watched, pct),
              state: nextState,
            };
          });
          const nextData = { ...prev, materials: nextMaterials };
          void saveCache(uid, `materials:${runId}`, nextData);
          syncDerivedProgress(uid, runId, nextMaterials);
          return nextData;
        });
        await refreshUnsentCount();
        return null;
      }
    },
    [refreshUnsentCount, syncDerivedProgress]
  );

  const saveAbsenceNote = useCallback(
    async (sessionId: string, reason: AbsenceReason, note: string) => {
      const uid = userRef.current?.id;
      if (!uid) return 'queued';
      try {
        await api.saveAbsenceNote(sessionId, reason, note);
        await refreshAll();
        return 'saved';
      } catch (err) {
        if (err instanceof ApiError && (err.status === 403 || err.status === 400)) {
          throw err;
        }
        await queueAbsenceNote(uid, sessionId, reason, note);
        await refreshUnsentCount();
        return 'queued';
      }
    },
    [refreshAll, refreshUnsentCount]
  );

  const downloadMaterial = useCallback(
    async (item: MaterialItem, allowMobileOverride = false) => {
      const uid = userRef.current?.id;
      const runId = activeRunRef.current;
      if (!uid || !runId) return 'failed';
      const result = await startOrQueueDownload({
        userId: uid,
        runId,
        item,
        wifiOnly: wifiOnlyRef.current,
        allowMobileDownload: materialsData?.settings.allow_mobile_download ?? false,
        allowMobileOverride,
        onUpdate: () => {
          void refreshSavedFiles();
        },
      });
      await refreshSavedFiles();
      return result;
    },
    [materialsData, refreshSavedFiles]
  );

  const removeSavedFile = useCallback(
    async (itemId: string) => {
      const found = savedFiles.find((f) => f.item_id === itemId);
      if (found) {
        await deleteSavedFile(found.item_id, found.local_uri);
        await refreshSavedFiles();
      }
    },
    [refreshSavedFiles, savedFiles]
  );

  const removeAllSavedFiles = useCallback(async () => {
    const uid = userRef.current?.id;
    if (!uid) return;
    await deleteAllSavedFiles(uid);
    await refreshSavedFiles();
  }, [refreshSavedFiles]);

  return (
    <AppContext.Provider
      value={{
        booting,
        runsLoaded,
        user,
        runs,
        activeRunId,
        home,
        materialsData,
        progress,
        lastUpdated,
        isOffline,
        loadError,
        isWifi,
        wifiOnly,
        darkMode,
        colors,
        savedFiles,
        unsentCount,
        unsentTargetIds,
        newMaterialsNotice,
        toastMessage,
        clearToast,
        setActiveRun,
        refreshAll,
        signIn,
        signOut,
        setWifiOnly,
        setDarkMode,
        markMaterialDone,
        sendWatchRanges,
        saveAbsenceNote,
        downloadMaterial,
        removeSavedFile,
        removeAllSavedFiles,
        refreshSavedFiles,
        dismissNewMaterialsNotice: () => setNewMaterialsNotice(false),
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
