import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import { Card, IconBadge, LoadingPlaceholders, PrimaryButton } from '../../src/components/ui';
import { formatDuration, isPastClosingDate } from '../../src/lib/format';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';
import type { ItemType, MaterialItem } from '../../src/types/api';

function iconForType(itemType: ItemType): keyof typeof Ionicons.glyphMap {
  switch (itemType) {
    case 'file':
      return 'document-text';
    case 'video':
      return 'videocam';
    case 'youtube':
      return 'logo-youtube';
    case 'link':
      return 'globe';
    default:
      return 'reader';
  }
}

export default function CourseScreen() {
  const { materialsData, savedFiles, isOffline, runs, colors, refreshAll } = useApp();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await refreshAll();
    setRefreshing(false);
  };

  const savedById = useMemo(
    () => new Map(savedFiles.map((f) => [f.item_id, f])),
    [savedFiles]
  );

  const sections = useMemo(() => {
    if (!materialsData) return [];
    const grouped = new Map<string, { order: number; items: MaterialItem[] }>();
    for (const item of materialsData.materials) {
      const cur = grouped.get(item.section_name) ?? { order: item.section_order, items: [] };
      cur.items.push(item);
      grouped.set(item.section_name, cur);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[1].order - b[1].order);
  }, [materialsData]);

  if (!materialsData && !isOffline) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        {runs.length === 0 ? (
          <Card colors={colors}>
            <Text style={[styles.body, { color: colors.text }]}>{strings.common.noCourse}</Text>
          </Card>
        ) : (
          <LoadingPlaceholders colors={colors} />
        )}
      </View>
    );
  }

  if (!materialsData && isOffline) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.text }]}>
            {strings.common.offlineNoSaved}
          </Text>
          <PrimaryButton label={strings.common.tryAgain} onPress={onRefresh} colors={colors} />
        </Card>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {sections.map(([sectionName, group]) => (
        <View key={sectionName} style={{ gap: spacing.sm }}>
          <Text style={[styles.sectionHeader, { color: colors.text }]}>{sectionName}</Text>
          {group.items.map((item) => {
            const saved = savedById.get(item.id);
            const closedOffline =
              isOffline && isPastClosingDate(item.available_until, materialsData?.server_today);
            const sizeLabel = item.is_size_estimate
              ? strings.common.aboutMb(item.estimated_mb)
              : item.size_bytes > 0
                ? strings.common.exactMb(item.estimated_mb)
                : '';
            const durLabel = formatDuration(item.duration_seconds);
            const metaParts = [sizeLabel, durLabel].filter(Boolean).join(' · ');

            // M3: Text items show directly on the page (never counted).
            if (item.item_type === 'text') {
              return (
                <Card key={item.id} colors={colors} style={{ backgroundColor: colors.infoBg, borderColor: colors.info }}>
                  <View style={styles.row}>
                    <Ionicons name="reader" size={20} color={colors.info} />
                    <Text style={[styles.body, { color: colors.text, flex: 1 }]}>
                      {item.content ?? item.title}
                    </Text>
                  </View>
                </Card>
              );
            }

            const stateBadge =
              item.state === 'Done'
                ? { icon: 'checkmark-circle' as const, label: strings.course.stateDone, fg: colors.success, bg: colors.successBg }
                : item.state === 'Started'
                  ? {
                      icon: 'time' as const,
                      label:
                        item.percent_watched > 0
                          ? strings.course.watchedPercent(item.percent_watched)
                          : strings.course.stateStarted,
                      fg: colors.info,
                      bg: colors.infoBg,
                    }
                  : { icon: 'ellipse-outline' as const, label: strings.course.stateNew, fg: colors.textMuted, bg: colors.surfaceAlt };

            return (
              <Pressable
                key={item.id}
                onPress={() => router.push(`/material/${item.id}`)}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}, ${stateBadge.label}`}
              >
                <Card colors={colors}>
                  <View style={styles.row}>
                    <Ionicons name={iconForType(item.item_type)} size={24} color={colors.primary} />
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[styles.itemTitle, { color: colors.text }]}>{item.title}</Text>
                      {metaParts ? (
                        <Text style={[styles.meta, { color: colors.textMuted }]}>{metaParts}</Text>
                      ) : null}
                    </View>
                  </View>

                  <View style={styles.badgeRow}>
                    <IconBadge
                      icon={stateBadge.icon}
                      label={stateBadge.label}
                      color={stateBadge.fg}
                      bg={stateBadge.bg}
                    />
                    {closedOffline ? (
                      <IconBadge
                        icon="lock-closed"
                        label={strings.course.closedOffline}
                        color={colors.alert}
                        bg={colors.alertBg}
                      />
                    ) : null}
                    {item.needs_internet ? (
                      <IconBadge
                        icon="wifi"
                        label={strings.common.needsInternet}
                        color={colors.warning}
                        bg={colors.warningBg}
                      />
                    ) : null}
                    {saved?.status === 'saved' ? (
                      <IconBadge
                        icon="checkmark-done"
                        label={strings.common.saved}
                        color={colors.primary}
                        bg={colors.primarySoft}
                      />
                    ) : null}
                    {saved?.status === 'waiting_wifi' ? (
                      <IconBadge
                        icon="hourglass"
                        label={strings.course.waitingWifi}
                        color={colors.warning}
                        bg={colors.warningBg}
                      />
                    ) : null}
                    {saved?.status === 'saving' ? (
                      <IconBadge
                        icon="cloud-download"
                        label={strings.course.savingPercent(Math.round(saved.progress * 100))}
                        color={colors.info}
                        bg={colors.infoBg}
                      />
                    ) : null}
                  </View>
                </Card>
              </Pressable>
            );
          })}
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  sectionHeader: { fontSize: type.title, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: 4 },
  itemTitle: { fontSize: type.body, fontWeight: '700' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
});
