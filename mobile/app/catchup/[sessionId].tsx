import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import { ApiError } from '../../src/lib/api';
import { formatShortDate, formatTime12h } from '../../src/lib/format';
import { Card, IconBadge, PrimaryButton } from '../../src/components/ui';
import { radius, spacing, type } from '../../src/theme/tokens';
import { strings } from '../../src/strings';
import type { AbsenceReason } from '../../src/types/api';

const REASONS: AbsenceReason[] = ['Sick', 'Work', 'Family', 'Other'];

export default function CatchUpScreen() {
  const { sessionId } = useLocalSearchParams<{ sessionId: string }>();
  const {
    home,
    progress,
    materialsData,
    isWifi,
    wifiOnly,
    isOffline,
    colors,
    downloadMaterial,
    saveAbsenceNote,
  } = useApp();
  const router = useRouter();

  const pack = useMemo(() => {
    const source = progress?.catch_up_packs ?? home?.catch_up_packs ?? [];
    return source.find((p) => p.session_id === sessionId) ?? null;
  }, [progress, home, sessionId]);

  const [reason, setReason] = useState<AbsenceReason>(pack?.absence_note?.reason ?? 'Sick');
  const [note, setNote] = useState<string>(pack?.absence_note?.note ?? '');
  const [dirty, setDirty] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savingPack, setSavingPack] = useState(false);

  useEffect(() => {
    setDirty(false);
    setReason(pack?.absence_note?.reason ?? 'Sick');
    setNote(pack?.absence_note?.note ?? '');
  }, [pack?.session_id]);

  useEffect(() => {
    if (!dirty && pack?.absence_note) {
      setReason(pack.absence_note.reason);
      setNote(pack.absence_note.note);
    }
  }, [dirty, pack?.absence_note?.updated_at, pack?.absence_note]);

  if (!pack) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.text }]}>{strings.catchUp.noLinks}</Text>
        </Card>
      </View>
    );
  }

  const downloadableItems = pack.materials.filter((m) => m.downloadable);

  const handleSavePack = async () => {
    if (downloadableItems.length === 0) return;
    const allowMobile = materialsData?.settings.allow_mobile_download ?? false;

    const runDownloads = async (overrideMobile: boolean) => {
      setSavingPack(true);
      let queued = 0;
      let savedCount = 0;
      for (const item of downloadableItems) {
        const res = await downloadMaterial(item, overrideMobile);
        if (res === 'waiting_wifi') queued += 1;
        if (res === 'saved') savedCount += 1;
      }
      setSavingPack(false);
      if (queued > 0) {
        Alert.alert(strings.downloads.waitingTitle, strings.viewer.waitingWifiMsg);
      } else if (savedCount > 0) {
        Alert.alert(strings.common.saved, strings.viewer.saveSuccess);
      }
    };

    if (!isWifi && !isOffline && wifiOnly && allowMobile) {
      Alert.alert(
        strings.viewer.downloadNowMobile(strings.common.exactMb(pack.downloadable_mb)),
        strings.viewer.waitingWifiMsg,
        [
          { text: strings.course.waitingWifi, onPress: () => void runDownloads(false) },
          { text: strings.downloads.downloadNow, onPress: () => void runDownloads(true) },
        ]
      );
      return;
    }
    await runDownloads(false);
  };

  const handleSaveNote = async () => {
    setSavedNotice(null);
    setSavingNote(true);
    try {
      const status = await saveAbsenceNote(pack.session_id, reason, note.trim());
      setDirty(false);
      setSavedNotice(
        status === 'saved' ? strings.catchUp.savedForSchool : strings.common.sentLater
      );
    } catch (err) {
      if (err instanceof ApiError) {
        Alert.alert(strings.common.somethingWrong, err.message);
      } else {
        Alert.alert(strings.common.somethingWrong, strings.common.somethingWrong);
      }
    } finally {
      setSavingNote(false);
    }
  };

  return (
    <ScrollView
      contentContainerStyle={[styles.container, { backgroundColor: colors.background }]}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={[styles.title, { color: colors.text }]}>
        {formatShortDate(pack.session_date)}, {formatTime12h(pack.start_time)}
      </Text>
      <Text style={[styles.body, { color: colors.textMuted }]}>{strings.catchUp.subtitle}</Text>

      {/* S6: Catch-up pack linked materials */}
      {pack.materials.length === 0 ? (
        <Card colors={colors}>
          <Text style={[styles.body, { color: colors.text }]}>{strings.catchUp.noLinks}</Text>
        </Card>
      ) : (
        <>
          {pack.materials.map((item) => (
            <Pressable
              key={item.id}
              onPress={() => router.push(`/material/${item.id}`)}
              accessibilityRole="button"
            >
              <Card colors={colors}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.cardTitle, { color: colors.text, flex: 1 }]}>
                    {item.title}
                  </Text>
                  <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
                </View>
                <View style={styles.row}>
                  {item.size_bytes > 0 ? (
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {item.is_size_estimate
                        ? strings.common.aboutMb(item.estimated_mb)
                        : strings.common.exactMb(item.estimated_mb)}
                    </Text>
                  ) : null}
                  {item.needs_internet ? (
                    <IconBadge
                      icon="wifi"
                      label={strings.common.needsInternet}
                      color={colors.warning}
                      bg={colors.warningBg}
                    />
                  ) : null}
                </View>
              </Card>
            </Pressable>
          ))}
          {downloadableItems.length > 0 ? (
            <PrimaryButton
              label={`${strings.catchUp.saveForLater} (${strings.common.exactMb(pack.downloadable_mb)})`}
              colors={colors}
              loading={savingPack}
              onPress={() => void handleSavePack()}
            />
          ) : null}
        </>
      )}

      {/* S7: Tell the school why (never changes attendance) */}
      <Card colors={colors} style={{ marginTop: spacing.sm }}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          {strings.catchUp.tellSchoolTitle}
        </Text>
        <Text style={[styles.meta, { color: colors.textMuted }]}>
          {strings.catchUp.tellSchoolHint}
        </Text>

        <View style={styles.reasonRow}>
          {REASONS.map((r) => {
            const active = reason === r;
            return (
              <Pressable
                key={r}
                onPress={() => {
                  setDirty(true);
                  setReason(r);
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    borderColor: active ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? colors.onPrimary : colors.text },
                  ]}
                >
                  {strings.catchUp.reasons[r]}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <TextInput
          value={note}
          onChangeText={(txt) => {
            setDirty(true);
            setNote(txt.slice(0, 300));
          }}
          placeholder={strings.catchUp.notePlaceholder}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={300}
          accessibilityLabel={strings.catchUp.notePlaceholder}
          style={[
            styles.input,
            {
              color: colors.text,
              backgroundColor: colors.surfaceAlt,
              borderColor: colors.border,
            },
          ]}
        />
        <Text style={[styles.meta, { color: colors.textMuted, textAlign: 'right' }]}>
          {strings.catchUp.charCount(note.length)}
        </Text>

        {savedNotice ? (
          <IconBadge
            icon="checkmark-circle"
            label={savedNotice}
            color={colors.success}
            bg={colors.successBg}
          />
        ) : null}

        <PrimaryButton
          label={strings.catchUp.saveNote}
          colors={colors}
          loading={savingNote}
          onPress={() => void handleSaveNote()}
        />
      </Card>

      <Text style={[styles.meta, { color: colors.textMuted, textAlign: 'center' }]}>
        {strings.common.askSchoolUnsure}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flexGrow: 1, padding: spacing.md, gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { fontSize: type.headline, fontWeight: '700' },
  sectionTitle: { fontSize: type.title, fontWeight: '700' },
  cardTitle: { fontSize: type.body, fontWeight: '700' },
  body: { fontSize: type.body, lineHeight: type.bodyLine },
  meta: { fontSize: 14 },
  reasonRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    minHeight: type.minTouch,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipText: { fontSize: type.body, fontWeight: '600' },
  input: {
    minHeight: 96,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.sm,
    fontSize: type.body,
    textAlignVertical: 'top',
  },
});
