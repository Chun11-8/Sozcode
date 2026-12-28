import React, { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import { listUsageForMonth } from '../../src/lib/db';
import { formatBytesAsMb, singaporeMonthKey } from '../../src/lib/format';
import { summarizeMonthlyUsage, type MonthlyMeterSummary } from '../../src/lib/meter';
import { Card, PrimaryButton } from '../../src/components/ui';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';

export default function MeScreen() {
  const { user, darkMode, setDarkMode, unsentCount, signOut, colors } = useApp();
  const [meter, setMeter] = useState<MonthlyMeterSummary>(() => summarizeMonthlyUsage([]));
  const [refreshing, setRefreshing] = useState(false);

  const loadMeter = useCallback(async () => {
    if (!user) return;
    const month = singaporeMonthKey();
    const rows = await listUsageForMonth(user.id, month);
    setMeter(summarizeMonthlyUsage(rows, month));
  }, [user]);

  useEffect(() => {
    void loadMeter();
  }, [loadMeter]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadMeter();
    setRefreshing(false);
  };

  // L4 & DECISIONS.md: Warn before signing out when progress is unsent.
  const handleSignOutPress = () => {
    if (unsentCount > 0) {
      Alert.alert(strings.me.unsentWarningTitle, strings.me.unsentWarningBody, [
        { text: strings.me.staySignedIn, style: 'cancel' },
        {
          text: strings.me.signOutAnyway,
          style: 'destructive',
          onPress: () => void signOut(),
        },
      ]);
      return;
    }
    void signOut();
  };

  const fmt = (bytes: number) => strings.common.exactMb(formatBytesAsMb(bytes));

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
    >
      {/* Profile */}
      <Card colors={colors}>
        <View style={styles.row}>
          <Ionicons name="person-circle" size={40} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>{user?.full_name ?? ''}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{user?.email ?? ''}</Text>
          </View>
        </View>
      </Card>

      {/* D9: Monthly Data Meter (Singapore time) */}
      <Card colors={colors}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>{strings.me.dataTitle}</Text>
        <Text style={[styles.meta, { color: colors.textMuted }]}>{strings.me.dataDisclaimer}</Text>
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          {strings.me.dataTimezone} ({meter.month_key})
        </Text>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={[styles.groupTitle, { color: colors.warning }]}>
          {strings.me.mobileData}: {fmt(meter.mobile_total)}
        </Text>
        <MeterRow label={strings.me.catVideos} value={fmt(meter.mobile.video)} color={colors.text} muted={colors.textMuted} />
        <MeterRow label={strings.me.catFiles} value={fmt(meter.mobile.file)} color={colors.text} muted={colors.textMuted} />
        <MeterRow label={strings.me.catYoutube} value={fmt(meter.mobile.youtube)} color={colors.text} muted={colors.textMuted} />
        <MeterRow label={strings.me.catAppData} value={fmt(meter.mobile.app_data)} color={colors.text} muted={colors.textMuted} />

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={[styles.groupTitle, { color: colors.primary }]}>
          {strings.me.wifiData}: {fmt(meter.wifi_total)}
        </Text>
        <MeterRow label={strings.me.catVideos} value={fmt(meter.wifi.video)} color={colors.text} muted={colors.textMuted} />
        <MeterRow label={strings.me.catFiles} value={fmt(meter.wifi.file)} color={colors.text} muted={colors.textMuted} />
        <MeterRow label={strings.me.catYoutube} value={fmt(meter.wifi.youtube)} color={colors.text} muted={colors.textMuted} />
        <MeterRow label={strings.me.catAppData} value={fmt(meter.wifi.app_data)} color={colors.text} muted={colors.textMuted} />
      </Card>

      {/* Light / Dark Mode Switch */}
      <Card colors={colors}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>{strings.me.themeTitle}</Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>{strings.me.themeHint}</Text>
          </View>
          <Switch
            value={darkMode}
            onValueChange={(val) => void setDarkMode(val)}
            trackColor={{ false: colors.border, true: colors.primary }}
            accessibilityLabel={strings.me.themeTitle}
          />
        </View>
      </Card>

      <PrimaryButton
        label={strings.me.signOut}
        variant="danger"
        colors={colors}
        onPress={handleSignOutPress}
      />
    </ScrollView>
  );
}

function MeterRow({
  label,
  value,
  color,
  muted,
}: {
  label: string;
  value: string;
  color: string;
  muted: string;
}) {
  return (
    <View style={styles.rowBetween}>
      <Text style={[styles.body, { color: muted }]}>{label}</Text>
      <Text style={[styles.body, { color, fontWeight: '600' }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontSize: type.title, fontWeight: '700' },
  cardTitle: { fontSize: type.body, fontWeight: '700' },
  groupTitle: { fontSize: type.body, fontWeight: '700', marginTop: 4 },
  body: { fontSize: type.body },
  meta: { fontSize: 14 },
  divider: { height: 1, marginVertical: 4 },
});
