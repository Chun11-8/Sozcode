import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import Pdf from 'react-native-pdf';
import { useVideoPlayer, VideoView } from 'expo-video';
import YoutubePlayer, { type YoutubeIframeRef } from 'react-native-youtube-iframe';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import { api } from '../../src/lib/api';
import { loadPdfPage, logUsage, savePdfPage } from '../../src/lib/db';
import {
  extractYouTubeVideoId,
  isPastClosingDate,
} from '../../src/lib/format';
import { estimateYouTubeBytesForSeconds } from '../../src/lib/meter';
import {
  appendPlayedTick,
  lastResumeSecond,
  mergeRanges,
  percentWatched,
} from '../../src/lib/videoRanges';
import { Card, IconBadge, PrimaryButton, ProgressBar } from '../../src/components/ui';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';
import type { MaterialItem, WatchRange } from '../../src/types/api';

function LocalVideoPlayer({
  item,
  sourceUri,
  onSaveRanges,
  isWifi,
  userId,
}: {
  item: MaterialItem;
  sourceUri: string;
  onSaveRanges: (ranges: WatchRange[]) => Promise<void>;
  isWifi: boolean;
  userId: string;
}) {
  const { colors } = useApp();
  const duration = item.duration_seconds ?? 0;
  const resumeAt = useMemo(
    () => lastResumeSecond(item.ranges, duration),
    [item.ranges, duration]
  );

  const pendingRef = useRef<WatchRange[]>([]);
  const savedRangesRef = useRef<WatchRange[]>(item.ranges);
  const prevSecRef = useRef<number | null>(null);
  const [liveRanges, setLiveRanges] = useState<WatchRange[]>(item.ranges);
  const [videoError, setVideoError] = useState(false);

  useEffect(() => {
    savedRangesRef.current = duration > 0 ? mergeRanges([...savedRangesRef.current, ...item.ranges], duration) : item.ranges;
  }, [item.ranges, duration]);

  const player = useVideoPlayer(sourceUri, (p) => {
    if (resumeAt > 0) {
      p.currentTime = resumeAt;
    }
    p.timeUpdateEventInterval = 1;
  });

  const flush = useCallback(async () => {
    if (pendingRef.current.length === 0) return;
    const toSend = pendingRef.current;
    pendingRef.current = [];
    savedRangesRef.current =
      duration > 0 ? mergeRanges([...savedRangesRef.current, ...toSend], duration) : [...savedRangesRef.current, ...toSend];
    setLiveRanges(savedRangesRef.current);
    await onSaveRanges(toSend);
  }, [onSaveRanges, duration]);

  useEffect(() => {
    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      const updated = appendPlayedTick(pendingRef.current, prevSecRef.current, currentTime, 3);
      if (updated !== pendingRef.current) {
        const addedSec =
          prevSecRef.current !== null ? Math.max(0, currentTime - prevSecRef.current) : 0;
        pendingRef.current = updated;
        setLiveRanges(mergeRanges([...savedRangesRef.current, ...updated], duration));
        if (!sourceUri.startsWith('file://') && addedSec > 0 && item.size_bytes > 0 && duration > 0) {
          const estBytes = (addedSec / duration) * item.size_bytes;
          void logUsage(userId, isWifi ? 'wifi' : 'mobile', 'video', estBytes);
        }
      }
      prevSecRef.current = currentTime;
    });

    const playSub = player.addListener('playingChange', ({ isPlaying }) => {
      if (!isPlaying) {
        void flush(); // V5: save on pause
      }
    });

    const statusSub = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') {
        setVideoError(true);
      }
    });

    const interval = setInterval(() => {
      void flush(); // V5: save every 15 seconds
    }, 15_000);

    return () => {
      clearInterval(interval);
      timeSub.remove();
      playSub.remove();
      statusSub.remove();
      void flush(); // V5: save on leaving the screen
    };
  }, [player, flush, item.ranges, item.size_bytes, duration, sourceUri, userId, isWifi]);

  if (videoError) {
    return (
      <Card colors={colors}>
        <Ionicons name="alert-circle" size={28} color={colors.alert} />
        <Text style={[styles.body, { color: colors.text }]}>{strings.common.fileCannotOpen}</Text>
      </Card>
    );
  }

  const pct = duration > 0 ? percentWatched(liveRanges, duration) : item.percent_watched;

  return (
    <View style={{ gap: spacing.sm }}>
      <View style={[styles.videoBox, { backgroundColor: colors.videoBackdrop }]}>
        <VideoView
          player={player}
          style={styles.video}
          nativeControls
          fullscreenOptions={{ enable: true }}
        />
      </View>
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        {strings.course.watchedPercent(pct)}
      </Text>
      <ProgressBar value={pct} max={100} color={colors.primary} bg={colors.surfaceAlt} />
    </View>
  );
}

function EmbeddedYouTubePlayer({
  item,
  youtubeMbPerMinute,
  isWifi,
  userId,
  onSaveRanges,
}: {
  item: MaterialItem;
  youtubeMbPerMinute: number;
  isWifi: boolean;
  userId: string;
  onSaveRanges: (ranges: WatchRange[]) => Promise<void>;
}) {
  const { colors } = useApp();
  const videoId = extractYouTubeVideoId(item.content);
  const duration = item.duration_seconds ?? 0;
  const resumeAt = useMemo(
    () => lastResumeSecond(item.ranges, duration),
    [item.ranges, duration]
  );

  const playerRef = useRef<YoutubeIframeRef | null>(null);
  const pendingRef = useRef<WatchRange[]>([]);
  const savedRangesRef = useRef<WatchRange[]>(item.ranges);
  const prevSecRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [liveRanges, setLiveRanges] = useState<WatchRange[]>(item.ranges);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    savedRangesRef.current = duration > 0 ? mergeRanges([...savedRangesRef.current, ...item.ranges], duration) : item.ranges;
  }, [item.ranges, duration]);

  const flush = useCallback(async () => {
    if (pendingRef.current.length === 0) return;
    const toSend = pendingRef.current;
    pendingRef.current = [];
    savedRangesRef.current =
      duration > 0 ? mergeRanges([...savedRangesRef.current, ...toSend], duration) : [...savedRangesRef.current, ...toSend];
    setLiveRanges(savedRangesRef.current);
    await onSaveRanges(toSend);
  }, [onSaveRanges, duration]);

  useEffect(() => {
    if (!playing) return;
    const poll = setInterval(async () => {
      try {
        const cur = (await playerRef.current?.getCurrentTime()) ?? 0;
        const updated = appendPlayedTick(pendingRef.current, prevSecRef.current, cur, 3);
        if (updated !== pendingRef.current && prevSecRef.current !== null) {
          const delta = Math.max(0, cur - prevSecRef.current);
          pendingRef.current = updated;
          setLiveRanges(mergeRanges([...savedRangesRef.current, ...updated], duration));
          if (youtubeMbPerMinute > 0) {
            const estBytes = estimateYouTubeBytesForSeconds(delta, youtubeMbPerMinute);
            void logUsage(userId, isWifi ? 'wifi' : 'mobile', 'youtube', estBytes);
          }
        }
        prevSecRef.current = cur;
      } catch {
        // Ignore transient bridge errors.
      }
    }, 1000);

    const saveTimer = setInterval(() => {
      void flush(); // V5: save every 15s
    }, 15_000);

    return () => {
      clearInterval(poll);
      clearInterval(saveTimer);
    };
  }, [playing, flush, item.ranges, duration, youtubeMbPerMinute, isWifi, userId]);

  useEffect(() => {
    return () => {
      void flush(); // V5: save on leaving screen
    };
  }, [flush]);

  if (!videoId || duration <= 0) {
    return (
      <Card colors={colors}>
        <Text style={[styles.body, { color: colors.text }]}>{strings.common.fileCannotOpen}</Text>
      </Card>
    );
  }

  const pct = percentWatched(liveRanges, duration);

  return (
    <View style={{ gap: spacing.sm }}>
      <IconBadge
        icon="wifi"
        label={`${strings.common.needsInternet} · ${strings.common.aboutMb(item.estimated_mb)}`}
        color={colors.warning}
        bg={colors.warningBg}
      />
      {errorMsg ? (
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.text }]}>{errorMsg}</Text>
        </Card>
      ) : (
        <YoutubePlayer
          ref={playerRef}
          height={220}
          videoId={videoId}
          play={playing}
          initialPlayerParams={{ start: resumeAt }}
          onChangeState={(state: string) => {
            if (state === 'playing') setPlaying(true);
            if (state === 'paused' || state === 'ended') {
              setPlaying(false);
              void flush(); // V5: save on pause/end
            }
          }}
          onError={() => setErrorMsg(strings.common.fileCannotOpen)}
        />
      )}
      <Text style={[styles.meta, { color: colors.textMuted }]}>
        {strings.course.watchedPercent(pct)}
      </Text>
      <ProgressBar value={pct} max={100} color={colors.primary} bg={colors.surfaceAlt} />
    </View>
  );
}

export default function MaterialViewerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const {
    user,
    activeRunId,
    materialsData,
    savedFiles,
    isOffline,
    isWifi,
    wifiOnly,
    unsentCount,
    colors,
    markMaterialDone,
    sendWatchRanges,
    downloadMaterial,
    refreshAll,
  } = useApp();

  const item = useMemo(
    () => materialsData?.materials.find((m) => m.id === id) ?? null,
    [materialsData, id]
  );
  const nextItem = useMemo(() => {
    if (!materialsData || !item) return null;
    const idx = materialsData.materials.findIndex((m) => m.id === item.id);
    if (idx === -1) return null;
    return materialsData.materials.slice(idx + 1).find((m) => m.item_type !== 'text') ?? null;
  }, [materialsData, item]);
  const saved = useMemo(
    () => savedFiles.find((f) => f.item_id === id && f.status === 'saved') ?? null,
    [savedFiles, id]
  );

  const [streamUrl, setStreamUrl] = useState<string | null>(null);
  const [pdfPage, setPdfPage] = useState(1);
  const [fileError, setFileError] = useState(false);
  const [streamApproved, setStreamApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [waitingToSend, setWaitingToSend] = useState(false);

  const closedOffline =
    isOffline &&
    isPastClosingDate(item?.available_until, materialsData?.server_today);

  // Load saved last PDF page (M4)
  useEffect(() => {
    if (!user || !item || item.item_type !== 'file') return;
    void loadPdfPage(user.id, item.id).then(setPdfPage);
  }, [user, item]);

  // F10: Warn before loading remote PDF or streaming video over mobile data.
  const needsMobileStreamPrompt = Boolean(
    item &&
      !saved &&
      !isOffline &&
      !isWifi &&
      !streamApproved &&
      (item.item_type === 'file' || item.item_type === 'video' || item.item_type === 'youtube')
  );

  // Fetch short-lived signed URL when online and not using local saved file.
  useEffect(() => {
    if (!item || closedOffline || needsMobileStreamPrompt) return;
    if (saved) {
      setStreamUrl(saved.local_uri);
      return;
    }
    if (isOffline || !activeRunId) return;
    if (item.item_type !== 'file' && item.item_type !== 'video') return;

    let active = true;
    setFileError(false);
    api
      .getFileUrl(activeRunId, item.id)
      .then((res) => {
        if (active) setStreamUrl(res.url);
      })
      .catch(() => {
        if (active) setFileError(true);
      });

    return () => {
      active = false;
    };
  }, [item, saved, isOffline, activeRunId, closedOffline, needsMobileStreamPrompt]);

  const handleSaveRanges = useCallback(
    async (ranges: WatchRange[]) => {
      if (!item) return;
      await sendWatchRanges(item.id, ranges);
    },
    [item, sendWatchRanges]
  );

  const handleDownloadPress = async () => {
    if (!item) return;
    const allowMobile = materialsData?.settings.allow_mobile_download ?? true;
    // D4: On mobile data, ask with MB cost if allow_mobile_download is on.
    if (!isWifi && !isOffline) {
      if (!allowMobile) {
        Alert.alert(strings.downloads.wifiOnly, strings.viewer.mobileDownloadDisabled);
        return;
      }
      if (wifiOnly) {
        const mbLabel = item.is_size_estimate
          ? strings.common.aboutMb(item.estimated_mb)
          : strings.common.exactMb(item.estimated_mb);
        Alert.alert(
          strings.viewer.downloadNowMobile(mbLabel),
          strings.viewer.waitingWifiMsg,
          [
            {
              text: strings.course.waitingWifi,
              onPress: () => void downloadMaterial(item, false),
            },
            {
              text: strings.downloads.downloadNow,
              onPress: () => void downloadMaterial(item, true),
            },
          ]
        );
        return;
      }
    }
    setBusy(true);
    await downloadMaterial(item, false);
    setBusy(false);
  };

  const handleMarkDone = async () => {
    if (!item) return;
    setBusy(true);
    await markMaterialDone(item.id);
    if (isOffline) setWaitingToSend(true);
    await refreshAll();
    setBusy(false);
  };

  const confirmMobileStream = () => {
    if (!item) return;
    const mbLabel = item.is_size_estimate
      ? strings.common.aboutMb(item.estimated_mb)
      : strings.common.exactMb(item.estimated_mb);
    Alert.alert(
      strings.viewer.streamConfirmTitle,
      strings.viewer.streamConfirmBody(mbLabel),
      [
        { text: strings.common.cancel, style: 'cancel' },
        { text: strings.viewer.streamConfirmPlay, onPress: () => setStreamApproved(true) },
      ]
    );
  };

  if (!item) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.text }]}>{strings.common.fileCannotOpen}</Text>
        </Card>
      </View>
    );
  }

  // O6: Offline, a saved item past its closing date is locked.
  if (closedOffline) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: item.title }} />
        <Card colors={colors} style={{ backgroundColor: colors.alertBg, borderColor: colors.alert }}>
          <Ionicons name="lock-closed" size={28} color={colors.alert} />
          <Text style={[styles.title, { color: colors.alert }]}>
            {strings.common.itemClosedOffline}
          </Text>
        </Card>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: item.title }} />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
        {(waitingToSend || (isOffline && unsentCount > 0)) ? (
          <IconBadge
            icon="cloud-upload-outline"
            label={strings.viewer.waitingToSend}
            color={colors.warning}
            bg={colors.warningBg}
          />
        ) : null}

        {item.item_type === 'text' ? (
          <Card colors={colors}>
            <Text style={[styles.body, { color: colors.text }]}>{item.content ?? item.title}</Text>
          </Card>
        ) : null}

        {item.item_type === 'link' ? (
          <Card colors={colors}>
            <IconBadge
              icon="wifi"
              label={strings.common.needsInternet}
              color={colors.warning}
              bg={colors.warningBg}
            />
            <Text style={[styles.body, { color: colors.textMuted }]}>{item.content}</Text>
            <PrimaryButton
              label={strings.viewer.openLink}
              variant="secondary"
              colors={colors}
              onPress={() => {
                if (item.content) void WebBrowser.openBrowserAsync(item.content).catch(() => {});
              }}
            />
          </Card>
        ) : null}

        {item.item_type === 'file' && !needsMobileStreamPrompt ? (
          fileError ? (
            <Card colors={colors}>
              <Text style={[styles.body, { color: colors.text }]}>
                {strings.common.fileCannotOpen}
              </Text>
            </Card>
          ) : streamUrl ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {strings.viewer.lastPage(pdfPage)}
              </Text>
              <View style={[styles.pdfBox, { borderColor: colors.border }]}>
                <Pdf
                  source={{ uri: streamUrl, cache: false }}
                  page={pdfPage}
                  onLoadComplete={() => {
                    if (!saved && user && item.size_bytes > 0) {
                      void logUsage(user.id, isWifi ? 'wifi' : 'mobile', 'file', item.size_bytes);
                    }
                  }}
                  onPageChanged={(page) => {
                    setPdfPage(page);
                    if (user) void savePdfPage(user.id, item.id, page);
                  }}
                  onError={() => setFileError(true)}
                  style={styles.pdf}
                />
              </View>
            </View>
          ) : (
            <Card colors={colors}>
              <Text style={[styles.body, { color: colors.textMuted }]}>
                {isOffline ? strings.common.offlineNoSaved : strings.common.loading}
              </Text>
            </Card>
          )
        ) : null}

        {needsMobileStreamPrompt ? (
          <Card colors={colors} style={{ backgroundColor: colors.warningBg, borderColor: colors.warning }}>
            <Ionicons name="cellular" size={26} color={colors.warning} />
            <Text style={[styles.body, { color: colors.text }]}>
              {(item.item_type === 'file'
                ? strings.viewer.fileConfirmBody
                : strings.viewer.streamConfirmBody)(
                item.is_size_estimate
                  ? strings.common.aboutMb(item.estimated_mb)
                  : strings.common.exactMb(item.estimated_mb)
              )}
            </Text>
            <PrimaryButton
              label={
                item.item_type === 'file'
                  ? strings.viewer.fileConfirmOpen
                  : strings.viewer.streamConfirmPlay
              }
              colors={colors}
              onPress={() => setStreamApproved(true)}
            />
          </Card>
        ) : null}

        {item.item_type === 'video' && !needsMobileStreamPrompt && user ? (
          fileError ? (
            <Card colors={colors}>
              <Text style={[styles.body, { color: colors.text }]}>
                {strings.common.fileCannotOpen}
              </Text>
            </Card>
          ) : streamUrl ? (
            <LocalVideoPlayer
              item={item}
              sourceUri={streamUrl}
              onSaveRanges={handleSaveRanges}
              isWifi={isWifi}
              userId={user.id}
            />
          ) : (
            <Card colors={colors}>
              <Text style={[styles.body, { color: colors.textMuted }]}>
                {isOffline ? strings.common.offlineNoSaved : strings.common.loading}
              </Text>
            </Card>
          )
        ) : null}

        {item.item_type === 'youtube' && !needsMobileStreamPrompt && user ? (
          isOffline ? (
            <Card colors={colors}>
              <IconBadge
                icon="wifi"
                label={strings.common.needsInternet}
                color={colors.warning}
                bg={colors.warningBg}
              />
              <Text style={[styles.body, { color: colors.text }]}>
                {strings.viewer.cannotSaveYoutube}
              </Text>
            </Card>
          ) : (
            <EmbeddedYouTubePlayer
              item={item}
              youtubeMbPerMinute={materialsData?.settings.youtube_mb_per_minute ?? 0}
              isWifi={isWifi}
              userId={user.id}
              onSaveRanges={handleSaveRanges}
            />
          )
        ) : null}
      </ScrollView>

      {/* One clear bottom action button per screen (Section 7 & 8) */}
      {(item.item_type === 'file' || item.item_type === 'link') ? (
        <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <PrimaryButton
            label={item.state === 'Done' ? strings.viewer.alreadyDone : strings.viewer.markDone}
            colors={colors}
            disabled={item.state === 'Done'}
            loading={busy}
            onPress={() => void handleMarkDone()}
          />
          {item.state === 'Done' && nextItem ? (
            <PrimaryButton
              label={strings.common.next}
              variant="secondary"
              colors={colors}
              onPress={() => router.replace(`/material/${nextItem.id}`)}
            />
          ) : null}
          {item.item_type === 'file' && !saved ? (
            <PrimaryButton
              label={strings.viewer.saveToPhone}
              variant="secondary"
              colors={colors}
              onPress={() => void handleDownloadPress()}
            />
          ) : null}
        </View>
      ) : item.item_type === 'video' && !saved ? (
        <View style={[styles.footer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          <PrimaryButton
            label={strings.viewer.saveToPhone}
            colors={colors}
            loading={busy}
            onPress={() => void handleDownloadPress()}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  container: { flex: 1, padding: spacing.md },
  scroll: { padding: spacing.md, gap: spacing.md, paddingBottom: 32 },
  title: { fontSize: type.title, fontWeight: '700' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
  pdfBox: { height: 480, borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  pdf: { flex: 1, width: '100%' },
  videoBox: { height: 220, borderRadius: 12, overflow: 'hidden' },
  video: { width: '100%', height: '100%' },
  footer: {
    padding: spacing.md,
    borderTopWidth: 1,
    gap: spacing.sm,
  },
});
