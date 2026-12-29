import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import {
  Card,
  EmptyState,
  ErrorState,
  HeroHeader,
  IconBadge,
  LoadingPlaceholders,
  NoticeBanner,
  OfflineBanner,
  PrimaryButton,
  ProgressBar,
} from '../../src/components/ui';
import { formatLastUpdated, formatShortDate, formatTime12h } from '../../src/lib/format';
import { radius, spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';

export default function HomeScreen() {
  const { user, home, runs, booting, isOffline, loadError, lastUpdated, colors, refreshAll } =
    useApp();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  };

  const openJoinUrl = async (url: string) => {
    try {
      await WebBrowser.openBrowserAsync(url);
    } catch {
      // Never crash on broken link.
    }
  };

  if (booting && !home) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <LoadingPlaceholders colors={colors} />
      </View>
    );
  }

  if (loadError && !home) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <ErrorState message={loadError} colors={colors} onRetry={onRefresh} />
      </View>
    );
  }

  if (!isOffline && !loadError && runs.length === 0) {
    return (
      <ScrollView
        contentContainerStyle={[styles.emptyWrap, { backgroundColor: colors.background }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <EmptyState message={strings.common.noCourse} colors={colors} />
      </ScrollView>
    );
  }

  if (isOffline && !home) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="cloud-offline"
          message={strings.common.offlineNoSaved}
          colors={colors}
          actionLabel={strings.common.tryAgain}
          onAction={onRefresh}
        />
      </View>
    );
  }

  if (!home) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <LoadingPlaceholders colors={colors} />
      </View>
    );
  }

  const sot = home.stay_on_track;
  const sotStyle =
    sot.status === 'at_risk'
      ? { icon: 'alert-circle' as const, fg: colors.alert, bg: colors.alertBg }
      : sot.status === 'borderline'
        ? { icon: 'warning' as const, fg: colors.warning, bg: colors.warningBg }
        : { icon: 'checkmark-circle' as const, fg: colors.success, bg: colors.successBg };

  const firstCatchUp = home.catch_up_packs[0];
  const hasJoinClass = Boolean(
    home.next_class?.is_online && home.next_class.online_meeting_details?.join_url
  );
  const firstName = user?.full_name?.trim().split(/\s+/)[0] ?? '';

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <HeroHeader
        colors={colors}
        eyebrow={firstName ? strings.home.greeting(firstName) : strings.home.yourCourse}
        title={home.run?.course_name ?? strings.appName}
        subtitle={
          home.run?.start_date && home.run?.end_date
            ? strings.home.courseDates(
                formatShortDate(home.run.start_date),
                formatShortDate(home.run.end_date)
              )
            : undefined
        }
        rightAction={
          runs.length > 1 ? (
            <Pressable
              onPress={() => router.push('/courses')}
              accessibilityRole="button"
              accessibilityLabel={strings.courses.title}
              style={[styles.switchBtn, { backgroundColor: colors.heroOverlay }]}
            >
              <Ionicons name="swap-horizontal" size={20} color={colors.heroText} />
            </Pressable>
          ) : null
        }
      />

      <View style={styles.bodyWrap}>
        {/* U2: Order: offline banner, notice, next class, attendance status, continue learning, progress */}
        {isOffline ? <OfflineBanner colors={colors} /> : null}
        {loadError ? <ErrorState message={loadError} colors={colors} onRetry={onRefresh} /> : null}

        {lastUpdated ? (
          <Text style={[styles.meta, { color: colors.textMuted }]}>
            {strings.common.lastUpdated(formatLastUpdated(lastUpdated))}
          </Text>
        ) : null}

        {/* N1: Notices ordered alert -> warning -> info */}
        {home.notices.map((notice) => (
          <NoticeBanner key={notice.id} notice={notice} colors={colors} />
        ))}

        {/* Next Class Card (S5, SEC8) */}
        <Card colors={colors}>
          <View style={styles.rowBetween}>
            <IconBadge
              icon="calendar"
              label={strings.home.nextClass}
              color={colors.primary}
              bg={colors.primarySoft}
            />
            {home.next_class?.is_online ? (
              <IconBadge
                icon="videocam"
                label={strings.home.online}
                color={colors.info}
                bg={colors.infoBg}
              />
            ) : null}
          </View>
          {home.next_class ? (
            <>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                {formatShortDate(home.next_class.session_date)},{' '}
                {formatTime12h(home.next_class.start_time)}
              </Text>
              {!home.next_class.is_online && home.run?.venue ? (
                <Text style={[styles.body, { color: colors.textMuted }]}>
                  {home.run.venue}
                </Text>
              ) : null}
              {home.next_class.is_online && home.next_class.online_meeting_details ? (
                <View style={{ gap: 4 }}>
                  {home.next_class.online_meeting_details.meeting_id ? (
                    <Text style={[styles.body, { color: colors.textMuted }]}>
                      {strings.home.meetingId(home.next_class.online_meeting_details.meeting_id)}
                    </Text>
                  ) : null}
                  {home.next_class.online_meeting_details.password ? (
                    <Text style={[styles.body, { color: colors.textMuted }]}>
                      {strings.home.meetingPassword(home.next_class.online_meeting_details.password)}
                    </Text>
                  ) : null}
                  {home.next_class.online_meeting_details.join_url ? (
                    <View style={{ marginTop: 4 }}>
                      <PrimaryButton
                        label={strings.home.joinClass}
                        icon="videocam"
                        variant={firstCatchUp ? 'secondary' : 'primary'}
                        colors={colors}
                        onPress={() =>
                          void openJoinUrl(home.next_class!.online_meeting_details!.join_url!)
                        }
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
            </>
          ) : (
            <Text style={[styles.body, { color: colors.textMuted }]}>
              {strings.home.noNextClass}
            </Text>
          )}
        </Card>

        {/* Stay On Track Card (S1-S4, S6, S8) */}
        <Card colors={colors} style={{ backgroundColor: sotStyle.bg, borderColor: sotStyle.fg }}>
          <View style={styles.row}>
            <Ionicons name={sotStyle.icon} size={24} color={sotStyle.fg} />
            <Text style={[styles.cardTitle, { color: sotStyle.fg, flex: 1 }]}>{sot.headline}</Text>
          </View>
          <Text style={[styles.body, { color: colors.text }]}>{sot.detail}</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]}>{sot.disclaimer}</Text>
          {firstCatchUp ? (
            <PrimaryButton
              label={strings.home.catchUp}
              icon="arrow-forward"
              colors={colors}
              onPress={() => router.push(`/catchup/${firstCatchUp.session_id}`)}
            />
          ) : null}
        </Card>

        {/* Continue Learning Card */}
        {home.continue_item ? (
          <Card colors={colors}>
            <View style={styles.continueRow}>
              <View style={[styles.continueIcon, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="play-circle" size={26} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.label, { color: colors.textMuted }]}>
                  {strings.home.continueLearning}
                </Text>
                <Text style={[styles.cardTitle, { color: colors.text }]}>
                  {home.continue_item.title}
                </Text>
              </View>
            </View>
            <PrimaryButton
              label={strings.common.open}
              icon="open-outline"
              variant={firstCatchUp || hasJoinClass ? 'secondary' : 'primary'}
              colors={colors}
              onPress={() => router.push(`/material/${home.continue_item!.id}`)}
            />
          </Card>
        ) : null}

        {/* Summary Counts with Progress Bars */}
        <View style={styles.summaryRow}>
          <Card colors={colors} style={{ flex: 1 }}>
            <View style={styles.row}>
              <Ionicons name="book-outline" size={20} color={colors.primary} />
              <Text style={[styles.summaryLabel, { color: colors.text }]}>
                {strings.home.materialsSummary(
                  home.summary.materials_done,
                  home.summary.materials_total
                )}
              </Text>
            </View>
            <ProgressBar
              value={home.summary.materials_done}
              max={home.summary.materials_total}
              color={colors.primary}
              bg={colors.surfaceAlt}
            />
          </Card>
          <Card colors={colors} style={{ flex: 1 }}>
            <View style={styles.row}>
              <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
              <Text style={[styles.summaryLabel, { color: colors.text }]}>
                {strings.home.classesSummary(
                  home.summary.classes_attended,
                  home.summary.classes_marked
                )}
              </Text>
            </View>
            <ProgressBar
              value={home.summary.classes_attended}
              max={home.summary.classes_marked}
              color={colors.success}
              bg={colors.surfaceAlt}
            />
          </Card>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingBottom: 108 },
  emptyWrap: { flexGrow: 1, padding: spacing.md, paddingTop: 64, gap: spacing.sm },
  bodyWrap: { padding: spacing.md, gap: spacing.md },
  switchBtn: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCard: {
    marginTop: 2,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  continueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  continueIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  summaryLabel: { fontSize: 15, fontWeight: '700', flex: 1 },
  cardTitle: { fontSize: type.title, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
});
