import React, { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import {
  Card,
  EmptyState,
  ErrorState,
  HeroHeader,
  LoadingPlaceholders,
  MaterialRow,
  SearchFilterBar,
  SectionTile,
} from '../../src/components/ui';
import { isPastClosingDate } from '../../src/lib/format';
import { radius, spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';
import type { MaterialItem } from '../../src/types/api';

type FilterMode = 'all' | 'New' | 'Started' | 'Done' | 'saved';

export default function CourseScreen() {
  const { home, materialsData, savedFiles, isOffline, loadError, runs, colors, refreshAll } =
    useApp();
  const router = useRouter();
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<FilterMode>('all');
  const [selectedSection, setSelectedSection] = useState<string | null>(null);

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

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sections
      .filter(([name]) => !selectedSection || name === selectedSection)
      .map(([name, group]) => {
        const items = group.items.filter((item) => {
          if (q && !item.title.toLowerCase().includes(q)) return false;
          if (filterMode === 'saved') {
            return savedById.get(item.id)?.status === 'saved';
          }
          if (filterMode !== 'all') {
            return item.state === filterMode;
          }
          return true;
        });
        return [name, { ...group, items }] as const;
      })
      .filter(([, group]) => group.items.length > 0);
  }, [sections, selectedSection, query, filterMode, savedById]);

  if (loadError && !materialsData) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
        <ErrorState message={loadError} colors={colors} onRetry={onRefresh} />
      </View>
    );
  }

  if (!materialsData && !isOffline) {
    return (
      <View style={[styles.emptyWrap, { backgroundColor: colors.background }]}>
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

  const filterChips: Array<{ key: FilterMode; label: string }> = [
    { key: 'all', label: strings.course.filterAll },
    { key: 'New', label: strings.course.stateNew },
    { key: 'Started', label: strings.course.stateStarted },
    { key: 'Done', label: strings.course.stateDone },
    { key: 'saved', label: strings.course.filterSaved },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.scrollContent}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      <HeroHeader
        colors={colors}
        title={strings.course.title}
        subtitle={home?.run?.course_name}
      >
        <SearchFilterBar
          value={query}
          onChangeText={setQuery}
          placeholder={strings.course.searchPlaceholder}
          colors={colors}
          onDark
        />
      </HeroHeader>

      <View style={styles.bodyWrap}>
        {/* Status filter pills */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {filterChips.map((chip) => {
            const active = filterMode === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => setFilterMode(chip.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.primary : colors.surface,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: active ? colors.onPrimary : colors.text },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* 2-column Section Grid (Categories style) */}
        {sections.length > 1 ? (
          <View style={{ gap: spacing.sm }}>
            <View style={styles.rowBetween}>
              <Text style={[styles.sectionHeader, { color: colors.text }]}>
                {strings.course.sections}
              </Text>
              {selectedSection ? (
                <Pressable
                  onPress={() => setSelectedSection(null)}
                  accessibilityRole="button"
                  style={styles.clearSectionBtn}
                >
                  <Text style={[styles.clearSectionText, { color: colors.primary }]}>
                    {strings.course.allSections}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            <View style={styles.sectionGrid}>
              {sections.map(([sectionName, group]) => {
                const count = group.items.filter((i) => i.item_type !== 'text').length;
                const isSelected = selectedSection === sectionName;
                return (
                  <SectionTile
                    key={sectionName}
                    title={sectionName}
                    countLabel={strings.course.itemsCount(count)}
                    selected={isSelected}
                    colors={colors}
                    onPress={() =>
                      setSelectedSection(isSelected ? null : sectionName)
                    }
                  />
                );
              })}
            </View>
          </View>
        ) : null}

        {/* Material items */}
        {filteredSections.length === 0 ? (
          <EmptyState
            icon="search-outline"
            message={strings.common.nothingYet}
            colors={colors}
          />
        ) : (
          filteredSections.map(([sectionName, group]) => (
            <View key={sectionName} style={{ gap: spacing.sm }}>
              <Text style={[styles.sectionHeader, { color: colors.text }]}>{sectionName}</Text>
              {group.items.map((item) => {
                const saved = savedById.get(item.id);
                const closedOffline =
                  isOffline && isPastClosingDate(item.available_until, materialsData?.server_today);

                // M3: Text items show directly on the page (never counted).
                if (item.item_type === 'text') {
                  return (
                    <Card
                      key={item.id}
                      colors={colors}
                      style={{ backgroundColor: colors.infoBg, borderColor: colors.info }}
                    >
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
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingBottom: 108 },
  emptyWrap: { flexGrow: 1, padding: spacing.md, paddingTop: 64, gap: spacing.sm },
  bodyWrap: { padding: spacing.md, gap: spacing.md },
  chipRow: { gap: spacing.xs, paddingVertical: 2 },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipText: { fontSize: 15, fontWeight: '700' },
  sectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  clearSectionBtn: { minHeight: 40, justifyContent: 'center', paddingHorizontal: 8 },
  clearSectionText: { fontSize: 15, fontWeight: '700' },
  sectionHeader: { fontSize: type.title, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
});
