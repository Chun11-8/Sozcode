import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import {
  Card,
  EmptyState,
  ErrorState,
  IconBadge,
  LoadingPlaceholders,
  PrimaryButton,
  ProgressBar,
} from '../../src/components/ui';
import { formatShortDate, formatTime12h } from '../../src/lib/format';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';

export default function ProgressScreen() {
  const {
    progress,
    runs,
    isOffline,
    loadError,
    newMaterialsNotice,
    dismissNewMaterialsNotice,
    colors,
    refreshAll,
  } = useApp();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  };

  if (loadError && !progress) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ErrorState message={loadError} colors={colors} onRetry={onRefresh} />
      </View>
    );
  }

  if (!progress && !isOffline) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {runs.length === 0 ? (
          <EmptyState message={strings.common.noCourse} colors={colors} />
        ) : (
          <LoadingPlaceholders colors={colors} />
        )}
      </View>
    );
  }

  if (!progress) {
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

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* P4: Warn when newly opened materials raise the total count */}
      {newMaterialsNotice ? (
        <Pressable onPress={dismissNewMaterialsNotice} accessibilityRole="button">
          <Card colors={colors} style={{ backgroundColor: colors.infoBg, borderColor: colors.info }}>
            <View style={styles.row}>
              <Ionicons name="sparkles" size={20} color={colors.info} />
              <Text style={[styles.body, { color: colors.info, fontWeight: '700', flex: 1 }]}>
                {strings.progress.newMaterialsOpen}
              </Text>
            </View>
          </Card>
        </Pressable>
      ) : null}

      {/* P1: Two simple summaries (no quiz scores) */}
      <View style={styles.summaryRow}>
        <Card colors={colors} style={{ flex: 1 }}>
          <View style={[styles.summaryIcon, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="book-outline" size={20} color={colors.primary} />
          </View>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            {strings.progress.materialsDone(
              progress.summary.materials_done,
              progress.summary.materials_total
            )}
          </Text>
          <ProgressBar
            value={progress.summary.materials_done}
            max={progress.summary.materials_total}
            color={colors.primary}
            bg={colors.surfaceAlt}
          />
        </Card>
        <Card colors={colors} style={{ flex: 1 }}>
          <View style={[styles.summaryIcon, { backgroundColor: colors.successBg }]}>
            <Ionicons name="checkmark-circle-outline" size={20} color={colors.success} />
          </View>
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            {strings.progress.classesAttended(
              progress.summary.classes_attended,
              progress.summary.classes_marked
            )}
          </Text>
          <ProgressBar
            value={progress.summary.classes_attended}
            max={progress.summary.classes_marked}
            color={colors.success}
            bg={colors.surfaceAlt}
          />
        </Card>
      </View>
      <Card colors={colors}>
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          {progress.stay_on_track.detail}
        </Text>
      </Card>

      {/* P2: What is left (shown before By section per Part B brief) */}
      <Text style={[styles.sectionHeader, { color: colors.text }]}>
        {strings.progress.whatIsLeft}
      </Text>
      {progress.remaining.length === 0 ? (
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.success, fontWeight: '600' }]}>
            {strings.progress.allDone}
          </Text>
        </Card>
      ) : (
        progress.remaining.map((item) => (
          <Pressable
            key={item.id}
            onPress={() => router.push(`/material/${item.id}`)}
            accessibilityRole="button"
            accessibilityLabel={strings.common.openItemLabel(item.title)}
          >
            <Card colors={colors}>
              <View style={styles.rowBetween}>
                <Text style={[styles.body, { color: colors.text, fontWeight: '600', flex: 1 }]}>
                  {item.title}
                </Text>
                <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
              </View>
              {item.percent_watched > 0 ? (
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {strings.course.watchedPercent(item.percent_watched)}
                </Text>
              ) : null}
            </Card>
          </Pressable>
        ))
      )}

      {/* P2: Progress by section */}
      <Text style={[styles.sectionHeader, { color: colors.text }]}>
        {strings.progress.bySection}
      </Text>
      <Card colors={colors}>
        {progress.sections.length === 0 ? (
          <Text style={[styles.body, { color: colors.textMuted }]}>
            {strings.common.nothingYet}
          </Text>
        ) : (
          progress.sections.map((sec) => (
            <View key={sec.section_name} style={{ gap: 6 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.body, { color: colors.text, fontWeight: '600' }]}>
                  {sec.section_name}
                </Text>
                <Text style={[styles.body, { color: colors.textMuted }]}>
                  {strings.progress.ofCount(sec.done, sec.total)}
                </Text>
              </View>
              <ProgressBar
                value={sec.done}
                max={sec.total}
                color={colors.primary}
                bg={colors.surfaceAlt}
              />
            </View>
          ))
        )}
      </Card>

      {/* P3: Class list with Present / Absent / Not marked yet / Coming */}
      <Text style={[styles.sectionHeader, { color: colors.text }]}>
        {strings.progress.classList}
      </Text>
      {progress.sessions.map((ses) => {
        const badge =
          ses.display_status === 'Present'
            ? { icon: 'checkmark-circle' as const, label: strings.progress.statusPresent, fg: colors.success, bg: colors.successBg }
            : ses.display_status === 'Absent'
              ? { icon: 'close-circle' as const, label: strings.progress.statusAbsent, fg: colors.alert, bg: colors.alertBg }
              : ses.display_status === 'Coming'
                ? { icon: 'calendar' as const, label: strings.progress.statusComing, fg: colors.info, bg: colors.infoBg }
                : { icon: 'time' as const, label: strings.progress.statusNotMarked, fg: colors.warning, bg: colors.warningBg };

        return (
          <Card key={ses.session_id} colors={colors}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.body, { color: colors.text, fontWeight: '700' }]}>
                  {formatShortDate(ses.session_date)}
                </Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {formatTime12h(ses.start_time)} – {formatTime12h(ses.end_time)} ·{' '}
                  {ses.is_online ? strings.progress.online : strings.progress.inPerson}
                </Text>
              </View>
              <IconBadge icon={badge.icon} label={badge.label} color={badge.fg} bg={badge.bg} />
            </View>
            {ses.attendance_status === 'absent' ? (
              <PrimaryButton
                label={strings.progress.catchUpButton}
                variant="secondary"
                colors={colors}
                onPress={() => router.push(`/catchup/${ses.session_id}`)}
              />
            ) : null}
          </Card>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, paddingBottom: 108, gap: spacing.sm },
  summaryRow: { flexDirection: 'row', gap: spacing.sm },
  summaryIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  sectionHeader: { fontSize: type.title, fontWeight: '700', marginTop: spacing.sm },
  cardTitle: { fontSize: type.body, fontWeight: '700' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
});
