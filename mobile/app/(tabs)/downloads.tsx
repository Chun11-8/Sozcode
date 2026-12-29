import React, { useMemo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import { Card, IconBadge, PrimaryButton, ProgressBar } from '../../src/components/ui';
import { formatBytesAsMb, isPastClosingDate } from '../../src/lib/format';
import { spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';

export default function DownloadsScreen() {
  const {
    savedFiles,
    materialsData,
    wifiOnly,
    isWifi,
    isOffline,
    colors,
    setWifiOnly,
    downloadMaterial,
    removeSavedFile,
    removeAllSavedFiles,
  } = useApp();
  const router = useRouter();

  const waiting = useMemo(
    () => savedFiles.filter((f) => f.status === 'waiting_wifi' || f.status === 'saving' || f.status === 'failed'),
    [savedFiles]
  );
  const saved = useMemo(
    () => savedFiles.filter((f) => f.status === 'saved'),
    [savedFiles]
  );

  const totalBytes = useMemo(
    () => saved.reduce((acc, f) => acc + Math.max(0, f.size_bytes), 0),
    [saved]
  );

  const confirmDeleteAll = () => {
    Alert.alert(strings.downloads.deleteAllTitle, strings.downloads.deleteAllBody, [
      { text: strings.common.cancel, style: 'cancel' },
      {
        text: strings.downloads.deleteAll,
        style: 'destructive',
        onPress: () => void removeAllSavedFiles(),
      },
    ]);
  };

  const handleRetryOrMobile = (itemId: string) => {
    const mat = materialsData?.materials.find((m) => m.id === itemId);
    if (!mat) return;
    const allowMobile = materialsData?.settings.allow_mobile_download ?? true;
    if (!isWifi && !isOffline) {
      if (!allowMobile) {
        Alert.alert(strings.downloads.wifiOnly, strings.viewer.mobileDownloadDisabled);
        return;
      }
      const mbLabel = strings.common.exactMb(mat.estimated_mb);
      Alert.alert(
        strings.viewer.downloadNowMobile(mbLabel),
        strings.downloads.pausedNote,
        [
          { text: strings.common.cancel, style: 'cancel' },
          {
            text: strings.downloads.downloadNow,
            onPress: () => void downloadMaterial(mat, true),
          },
        ]
      );
      return;
    }
    void downloadMaterial(mat, false);
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
    >
      {/* D1: Wi-Fi only switch (on by default) */}
      <Card colors={colors}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              {strings.downloads.wifiOnly}
            </Text>
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              {strings.downloads.wifiOnlyHint}
            </Text>
          </View>
          <Switch
            value={wifiOnly}
            onValueChange={(val) => void setWifiOnly(val)}
            trackColor={{ false: colors.border, true: colors.primary }}
            accessibilityLabel={strings.downloads.wifiOnly}
          />
        </View>
      </Card>

      {/* Waiting / Saving / Failed List (D3, D4, D5) */}
      <Text style={[styles.sectionHeader, { color: colors.text }]}>
        {strings.downloads.waitingTitle}
      </Text>
      {waiting.length === 0 ? (
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.textMuted }]}>
            {strings.downloads.emptyWaiting}
          </Text>
        </Card>
      ) : (
        waiting.map((rec) => {
          const pct = Math.round(rec.progress * 100);
          return (
            <Card key={rec.item_id} colors={colors}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>{rec.title}</Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                {strings.common.exactMb(formatBytesAsMb(rec.size_bytes))}
              </Text>
              {rec.status === 'saving' ? (
                <>
                  <IconBadge
                    icon="cloud-download"
                    label={strings.course.savingPercent(pct)}
                    color={colors.info}
                    bg={colors.infoBg}
                  />
                  <ProgressBar value={pct} max={100} color={colors.primary} bg={colors.surfaceAlt} />
                </>
              ) : rec.status === 'failed' ? (
                <IconBadge
                  icon="alert-circle"
                  label={strings.course.failed}
                  color={colors.alert}
                  bg={colors.alertBg}
                />
              ) : (
                <IconBadge
                  icon="hourglass"
                  label={strings.course.waitingWifi}
                  color={colors.warning}
                  bg={colors.warningBg}
                />
              )}
              <View style={styles.actionRow}>
                {rec.status !== 'saving' ? (
                  <View style={{ flex: 1 }}>
                    <PrimaryButton
                      label={
                        rec.status === 'failed'
                          ? strings.common.tryAgain
                          : strings.downloads.downloadNow
                      }
                      variant="secondary"
                      colors={colors}
                      onPress={() => handleRetryOrMobile(rec.item_id)}
                    />
                  </View>
                ) : null}
                <Pressable
                  onPress={() => void removeSavedFile(rec.item_id)}
                  accessibilityRole="button"
                  accessibilityLabel={`${strings.downloads.deleteOne} ${rec.title}`}
                  style={[
                    styles.smallDeleteBtn,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                  <Text style={[styles.smallDeleteText, { color: colors.textMuted }]}>
                    {strings.downloads.deleteOne}
                  </Text>
                </Pressable>
              </View>
            </Card>
          );
        })
      )}

      {/* Saved List (D8) */}
      <View style={styles.rowBetween}>
        <Text style={[styles.sectionHeader, { color: colors.text }]}>
          {strings.downloads.savedTitle}
        </Text>
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          {strings.downloads.totalSize(strings.common.exactMb(formatBytesAsMb(totalBytes)))}
        </Text>
      </View>

      {saved.length === 0 ? (
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.textMuted }]}>
            {strings.downloads.emptySaved}
          </Text>
        </Card>
      ) : (
        <>
          {saved.map((rec) => {
            const locked =
              isOffline &&
              isPastClosingDate(rec.available_until, materialsData?.server_today);
            return (
              <Card key={rec.item_id} colors={colors}>
                <View style={styles.rowBetween}>
                  <Pressable
                    onPress={() => router.push(`/material/${rec.item_id}`)}
                    accessibilityRole="button"
                    accessibilityLabel={strings.common.openItemLabel(rec.title)}
                    style={[styles.rowBetween, { flex: 1 }]}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[styles.cardTitle, { color: colors.text }]}>{rec.title}</Text>
                      <Text style={[styles.meta, { color: colors.textMuted }]}>
                        {strings.common.exactMb(formatBytesAsMb(rec.size_bytes))}
                      </Text>
                    </View>
                    <Ionicons
                      name={locked ? 'lock-closed' : 'chevron-forward'}
                      size={20}
                      color={locked ? colors.alert : colors.textMuted}
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => void removeSavedFile(rec.item_id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${strings.downloads.deleteOne} ${rec.title}`}
                    style={[
                      styles.smallDeleteBtn,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.textMuted} />
                    <Text style={[styles.smallDeleteText, { color: colors.textMuted }]}>
                      {strings.downloads.deleteOne}
                    </Text>
                  </Pressable>
                </View>
                {locked ? (
                  <IconBadge
                    icon="lock-closed"
                    label={strings.course.closedOffline}
                    color={colors.alert}
                    bg={colors.alertBg}
                  />
                ) : null}
              </Card>
            );
          })}
          <PrimaryButton
            label={strings.downloads.deleteAll}
            variant="danger"
            colors={colors}
            onPress={confirmDeleteAll}
          />
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, paddingBottom: 108, gap: spacing.sm },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  smallDeleteBtn: {
    minHeight: 48,
    minWidth: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  smallDeleteText: { fontSize: 14, fontWeight: '600' },
  sectionHeader: { fontSize: type.title, fontWeight: '700', marginTop: spacing.sm },
  cardTitle: { fontSize: type.body, fontWeight: '700' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
});
