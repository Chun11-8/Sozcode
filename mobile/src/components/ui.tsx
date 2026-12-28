import React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius, spacing, type, type ThemeColors } from '../theme/tokens';
import type { ItemType, MaterialItem, Notice } from '../types/api';
import type { SavedFileRecord } from '../lib/db';
import { formatDuration } from '../lib/format';
import { strings } from '../strings';

export function Card({
  colors,
  style,
  children,
}: {
  colors: ThemeColors;
  style?: ViewStyle;
  children: React.ReactNode;
}) {
  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  colors,
  variant = 'primary',
  disabled = false,
  loading = false,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}) {
  const bg =
    variant === 'primary'
      ? colors.primary
      : variant === 'danger'
        ? colors.alert
        : colors.surfaceAlt;
  const fg =
    variant === 'secondary' ? colors.text : colors.onPrimary;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: bg,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
          borderColor: variant === 'secondary' ? colors.border : 'transparent',
          borderWidth: variant === 'secondary' ? 1 : 0,
        },
      ]}
    >
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function IconBadge({
  icon,
  label,
  color,
  bg,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color: string;
  bg: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Ionicons name={icon} size={16} color={color} accessible={false} />
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

export function NoticeBanner({ notice, colors }: { notice: Notice; colors: ThemeColors }) {
  const meta =
    notice.notice_type === 'alert'
      ? {
          icon: 'alert-circle' as const,
          label: strings.home.noticeAlert,
          fg: colors.alert,
          bg: colors.alertBg,
        }
      : notice.notice_type === 'warning'
        ? {
            icon: 'warning' as const,
            label: strings.home.noticeWarning,
            fg: colors.warning,
            bg: colors.warningBg,
          }
        : {
            icon: 'information-circle' as const,
            label: strings.home.noticeInfo,
            fg: colors.info,
            bg: colors.infoBg,
          };

  return (
    <View
      accessible
      accessibilityLabel={`${meta.label}: ${notice.title}. ${notice.body}`}
      style={[styles.notice, { backgroundColor: meta.bg, borderColor: meta.fg }]}
    >
      <Ionicons name={meta.icon} size={22} color={meta.fg} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.noticeTitle, { color: meta.fg }]}>
          {meta.label}: {notice.title}
        </Text>
        <Text style={[styles.bodyText, { color: colors.text, marginTop: 4 }]}>{notice.body}</Text>
      </View>
    </View>
  );
}

export function ProgressBar({
  value,
  max,
  color,
  bg,
}: {
  value: number;
  max: number;
  color: string;
  bg: string;
}) {
  const pct = max > 0 ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return (
    <View style={[styles.progressTrack, { backgroundColor: bg }]}>
      <View style={[styles.progressFill, { width: `${pct}%`, backgroundColor: color }]} />
    </View>
  );
}

export function LoadingPlaceholders({ colors }: { colors: ThemeColors }) {
  return (
    <View style={{ gap: spacing.sm }}>
      {[0, 1, 2].map((i) => (
        <View
          key={i}
          style={[
            styles.placeholder,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        />
      ))}
    </View>
  );
}

export function Screen({
  colors,
  refreshing,
  onRefresh,
  children,
}: {
  colors: ThemeColors;
  refreshing?: boolean;
  onRefresh?: () => void;
  children: React.ReactNode;
}) {
  return (
    <ScrollView
      contentContainerStyle={[styles.screenContainer, { backgroundColor: colors.background }]}
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export const StatusBadge = IconBadge;

export function OfflineBanner({ colors }: { colors: ThemeColors }) {
  return (
    <View style={[styles.offlineBar, { backgroundColor: colors.warningBg, borderColor: colors.warning }]}>
      <Ionicons name="cloud-offline" size={18} color={colors.warning} />
      <Text style={[styles.offlineText, { color: colors.warning }]}>
        {strings.common.offlineSaved}
      </Text>
    </View>
  );
}

export function EmptyState({
  icon = 'school-outline',
  message,
  colors,
  actionLabel,
  onAction,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  message: string;
  colors: ThemeColors;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <Card colors={colors}>
      <Ionicons name={icon} size={32} color={colors.textMuted} />
      <Text style={[styles.bodyText, { color: colors.text }]}>{message}</Text>
      {actionLabel && onAction ? (
        <PrimaryButton label={actionLabel} onPress={onAction} colors={colors} />
      ) : null}
    </Card>
  );
}

export function ErrorState({
  message = strings.common.somethingWrong,
  colors,
  onRetry,
}: {
  message?: string;
  colors: ThemeColors;
  onRetry: () => void;
}) {
  return (
    <Card colors={colors} style={{ backgroundColor: colors.alertBg, borderColor: colors.alert }}>
      <Ionicons name="alert-circle" size={32} color={colors.alert} />
      <Text style={[styles.bodyText, { color: colors.text }]}>{message}</Text>
      <PrimaryButton label={strings.common.tryAgain} onPress={onRetry} colors={colors} />
    </Card>
  );
}

function materialTypeIcon(itemType: ItemType): keyof typeof Ionicons.glyphMap {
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

export function MaterialRow({
  item,
  saved,
  closedOffline,
  colors,
  onPress,
}: {
  item: MaterialItem;
  saved?: SavedFileRecord;
  closedOffline: boolean;
  colors: ThemeColors;
  onPress: () => void;
}) {
  const sizeLabel = item.is_size_estimate
    ? strings.common.aboutMb(item.estimated_mb)
    : item.size_bytes > 0
      ? strings.common.exactMb(item.estimated_mb)
      : '';
  const durLabel = formatDuration(item.duration_seconds);
  const metaParts = [sizeLabel, durLabel].filter(Boolean).join(' · ');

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
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${stateBadge.label}`}
    >
      <Card colors={colors}>
        <View style={styles.materialRowTop}>
          <Ionicons name={materialTypeIcon(item.item_type)} size={24} color={colors.primary} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.materialTitle, { color: colors.text }]}>{item.title}</Text>
            {metaParts ? (
              <Text style={[styles.metaText, { color: colors.textMuted }]}>{metaParts}</Text>
            ) : null}
          </View>
        </View>

        <View style={styles.badgeRow}>
          <StatusBadge
            icon={stateBadge.icon}
            label={stateBadge.label}
            color={stateBadge.fg}
            bg={stateBadge.bg}
          />
          {closedOffline ? (
            <StatusBadge
              icon="lock-closed"
              label={strings.course.closedOffline}
              color={colors.alert}
              bg={colors.alertBg}
            />
          ) : null}
          {item.needs_internet ? (
            <StatusBadge
              icon="wifi"
              label={strings.common.needsInternet}
              color={colors.warning}
              bg={colors.warningBg}
            />
          ) : null}
          {saved?.status === 'saved' ? (
            <StatusBadge
              icon="checkmark-done"
              label={strings.common.saved}
              color={colors.primary}
              bg={colors.primarySoft}
            />
          ) : saved?.status === 'waiting_wifi' ? (
            <StatusBadge
              icon="hourglass"
              label={strings.course.waitingWifi}
              color={colors.warning}
              bg={colors.warningBg}
            />
          ) : saved?.status === 'saving' ? (
            <StatusBadge
              icon="cloud-download"
              label={strings.course.savingPercent(Math.round(saved.progress * 100))}
              color={colors.info}
              bg={colors.infoBg}
            />
          ) : saved?.status === 'failed' ? (
            <StatusBadge
              icon="alert-circle"
              label={`${strings.course.failed} (${strings.common.tryAgain})`}
              color={colors.alert}
              bg={colors.alertBg}
            />
          ) : item.downloadable ? (
            <StatusBadge
              icon="cloud-outline"
              label={strings.course.notSaved}
              color={colors.textMuted}
              bg={colors.surfaceAlt}
            />
          ) : null}
        </View>
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  button: {
    minHeight: type.minTouch,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: type.label,
    fontWeight: '700',
    textAlign: 'center',
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeText: {
    fontSize: 14,
    fontWeight: '600',
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeTitle: {
    fontSize: type.body,
    fontWeight: '700',
  },
  bodyText: {
    fontSize: type.body,
    lineHeight: type.bodyLine,
  },
  progressTrack: {
    height: 10,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: radius.pill,
  },
  placeholder: {
    height: 72,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  screenContainer: {
    flexGrow: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: 10,
  },
  offlineText: {
    fontSize: type.body,
    fontWeight: '600',
    flex: 1,
  },
  materialRowTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  materialTitle: {
    fontSize: type.body,
    fontWeight: '700',
  },
  metaText: {
    fontSize: 14,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: 4,
  },
});
