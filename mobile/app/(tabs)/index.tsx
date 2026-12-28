import React, { useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingPlaceholders,
  NoticeBanner,
  OfflineBanner,
  PrimaryButton,
  ProgressBar,
} from '../../src/components/ui';
import { formatLastUpdated, formatShortDate, formatTime12h } from '../../src/lib/format';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';

export default function HomeScreen() {
  const { home, runs, booting, isOffline, loadError, lastUpdated, colors, refreshAll } = useApp();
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
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <LoadingPlaceholders colors={colors} />
      </View>
    );
  }

  // Error with no saved data yet (H4).
  if (loadError && !home) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ErrorState message={loadError} colors={colors} onRetry={onRefresh} />
      </View>
    );
  }

  // Empty state: Ravi (Withdrawal) or no active course.
  if (!isOffline && !loadError && runs.length === 0) {
    return (
      <ScrollView
        contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        <EmptyState message={strings.common.noCourse} colors={colors} />
      </ScrollView>
    );
  }

  // Offline with no saved data yet.
  if (isOffline && !home) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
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
      <View style={[styles.container, { backgroundColor: colors.background }]}>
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

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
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

      {home.run ? (
        <Text style={[styles.courseTitle, { color: colors.text }]}>{home.run.course_name}</Text>
      ) : null}

      {/* Next Class Card (S5, SEC8) — placed before Attendance per Part B brief */}
      <Card colors={colors}>
        <Text style={[styles.label, { color: colors.textMuted }]}>{strings.home.nextClass}</Text>
        {home.next_class ? (
          <>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {formatShortDate(home.next_class.session_date)},{' '}
              {formatTime12h(home.next_class.start_time)}
            </Text>
            <Text style={[styles.body, { color: colors.text }]}>
              {home.next_class.is_online ? strings.home.online : home.run?.venue ?? ''}
            </Text>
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
                  <PrimaryButton
                    label={strings.home.joinClass}
                    variant="secondary"
                    colors={colors}
                    onPress={() => void openJoinUrl(home.next_class!.online_meeting_details!.join_url!)}
                  />
                ) : null}
              </View>
            ) : null}
          </>
        ) : (
          <Text style={[styles.body, { color: colors.textMuted }]}>{strings.home.noNextClass}</Text>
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
            colors={colors}
            onPress={() => router.push(`/catchup/${firstCatchUp.session_id}`)}
          />
        ) : null}
      </Card>

      {/* Continue Learning Card */}
      {home.continue_item ? (
        <Card colors={colors}>
          <Text style={[styles.label, { color: colors.textMuted }]}>
            {strings.home.continueLearning}
          </Text>
          <Text style={[styles.cardTitle, { color: colors.text }]}>{home.continue_item.title}</Text>
          <PrimaryButton
            label={strings.common.open}
            variant={firstCatchUp ? 'secondary' : 'primary'}
            colors={colors}
            onPress={() => router.push(`/material/${home.continue_item!.id}`)}
          />
        </Card>
      ) : null}

      {/* Summary Counts with Progress Bars */}
      <View style={styles.summaryRow}>
        <Card colors={colors} style={{ flex: 1 }}>
          <Text style={[styles.body, { color: colors.text, fontWeight: '700' }]}>
            {strings.home.materialsSummary(home.summary.materials_done, home.summary.materials_total)}
          </Text>
          <ProgressBar
            value={home.summary.materials_done}
            max={home.summary.materials_total}
            color={colors.primary}
            bg={colors.surfaceAlt}
          />
        </Card>
        <Card colors={colors} style={{ flex: 1 }}>
          <Text style={[styles.body, { color: colors.text, fontWeight: '700' }]}>
            {strings.home.classesSummary(home.summary.classes_attended, home.summary.classes_marked)}
          </Text>
          <ProgressBar
            value={home.summary.classes_attended}
            max={home.summary.classes_marked}
            color={colors.success}
            bg={colors.surfaceAlt}
          />
        </Card>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: 10,
  },
  offlineText: { fontSize: type.body, fontWeight: '600', flex: 1 },
  courseTitle: { fontSize: type.headline, fontWeight: '700', marginTop: 4 },
  cardTitle: { fontSize: type.title, fontWeight: '700' },
  label: { fontSize: 14, fontWeight: '600' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
});
