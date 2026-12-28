import React, { useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingPlaceholders,
  MaterialRow,
} from '../../src/components/ui';
import { isPastClosingDate } from '../../src/lib/format';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';
import type { MaterialItem } from '../../src/types/api';

export default function CourseScreen() {
  const { materialsData, savedFiles, isOffline, loadError, runs, colors, refreshAll } = useApp();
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

  if (loadError && !materialsData) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <ErrorState message={loadError} colors={colors} onRetry={onRefresh} />
      </View>
    );
  }

  if (!materialsData && !isOffline) {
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

  if (!materialsData && isOffline) {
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
      {sections.map(([sectionName, group]) => (
        <View key={sectionName} style={{ gap: spacing.sm }}>
          <Text style={[styles.sectionHeader, { color: colors.text }]}>{sectionName}</Text>
          {group.items.map((item) => {
            const saved = savedById.get(item.id);
            const closedOffline =
              isOffline && isPastClosingDate(item.available_until, materialsData?.server_today);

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

            return (
              <MaterialRow
                key={item.id}
                item={item}
                saved={saved}
                closedOffline={closedOffline}
                colors={colors}
                onPress={() => router.push(`/material/${item.id}`)}
              />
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
