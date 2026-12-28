import React from 'react';
import { ScrollView, StyleSheet, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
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
          accessibilityLabel={`Open ${run.course_name}`}
        >
          <Card colors={colors}>
            <Text style={[styles.title, { color: colors.text }]}>{run.course_name}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{run.id}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{run.venue}</Text>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, gap: spacing.sm },
  subtitle: { fontSize: type.body },
  title: { fontSize: type.title, fontWeight: '700' },
  meta: { fontSize: type.body },
});
