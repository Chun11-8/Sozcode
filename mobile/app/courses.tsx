import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../src/context/AppContext';
import { Card } from '../src/components/ui';
import { spacing, type } from '../src/theme/tokens';
import { strings } from '../src/strings';

export default function CoursesScreen() {
  const { runs, setActiveRun, colors } = useApp();
  const router = useRouter();

  const pick = async (runId: string) => {
    await setActiveRun(runId);
    router.replace('/(tabs)');
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
    >
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>
        {strings.courses.subtitle}
      </Text>
      {runs.map((run) => (
        <Pressable
          key={run.id}
          onPress={() => void pick(run.id)}
          accessibilityRole="button"
          accessibilityLabel={strings.common.openCourseLabel(run.course_name)}
        >
          <Card colors={colors}>
            <View style={styles.row}>
              <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                <Ionicons name="school" size={24} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.title, { color: colors.text }]}>{run.course_name}</Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>{run.venue}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </View>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: { fontSize: type.body },
  title: { fontSize: type.title, fontWeight: '700' },
  meta: { fontSize: type.body },
});
