import React from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  ActivityIndicator,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { cardShadow, radius, spacing, type, type ThemeColors } from '../theme/tokens';
import type { ItemType, MaterialItem, Notice } from '../types/api';
import type { SavedFileRecord } from '../lib/db';
import { formatDuration, formatShortDate } from '../lib/format';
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
        cardShadow(colors),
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
  icon,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  colors: ThemeColors;
  variant?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  loading?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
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
        <View style={styles.buttonInner}>
          {icon ? <Ionicons name={icon} size={20} color={fg} accessible={false} /> : null}
          <Text style={[styles.buttonText, { color: fg }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function HeroHeader({
  colors,
  eyebrow,
  title,
  subtitle,
  rightAction,
  children,
}: {
  colors: ThemeColors;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  rightAction?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <View style={[styles.heroWrap, { backgroundColor: colors.heroBg }]}>
      <View
        pointerEvents="none"
        style={[styles.heroCircleLg, { backgroundColor: colors.heroAccent }]}
      />
      <View
        pointerEvents="none"
        style={[styles.heroCircleSm, { borderColor: colors.heroOverlay }]}
      />
      <View style={styles.heroTopRow}>
        <View style={{ flex: 1, gap: 4 }}>
          {eyebrow ? (
            <Text style={[styles.heroEyebrow, { color: colors.heroSubtext }]}>{eyebrow}</Text>
          ) : null}
          <Text style={[styles.heroTitle, { color: colors.heroText }]}>{title}</Text>
          {subtitle ? (
            <Text style={[styles.heroSubtitle, { color: colors.heroSubtext }]}>{subtitle}</Text>
          ) : null}
        </View>
        {rightAction}
      </View>
      {children}
    </View>
  );
}

export function SearchFilterBar({
  value,
  onChangeText,
  placeholder,
  colors,
  onDark = false,
}: {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  colors: ThemeColors;
  onDark?: boolean;
}) {
  return (
    <View
      style={[
        styles.searchBar,
        {
          backgroundColor: onDark ? colors.heroOverlay : colors.surface,
          borderColor: onDark ? 'transparent' : colors.border,
        },
      ]}
    >
      <Ionicons
        name="search"
        size={20}
        color={onDark ? colors.heroText : colors.textMuted}
        accessible={false}
      />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={onDark ? colors.heroSubtext : colors.textMuted}
        accessibilityLabel={placeholder}
        style={[
          styles.searchInput,
          { color: onDark ? colors.heroText : colors.text },
        ]}
      />
      {value.length > 0 ? (
        <Pressable
          onPress={() => onChangeText('')}
          accessibilityRole="button"
          accessibilityLabel={strings.common.cancel}
          style={styles.searchClear}
        >
          <Ionicons
            name="close-circle"
            size={20}
            color={onDark ? colors.heroText : colors.textMuted}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

export function SectionTile({
  title,
  countLabel,
  icon = 'folder-open-outline',
  selected,
  colors,
  onPress,
}: {
  title: string;
  countLabel: string;
  icon?: keyof typeof Ionicons.glyphMap;
  selected: boolean;
  colors: ThemeColors;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}, ${countLabel}`}
      style={({ pressed }) => [
        styles.sectionTile,
        cardShadow(colors),
        {
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
          opacity: pressed ? 0.9 : 1,
        },
      ]}
    >
      <View
        style={[
          styles.sectionTileIcon,
          { backgroundColor: selected ? colors.heroOverlay : colors.primarySoft },
        ]}
      >
        <Ionicons
          name={icon}
          size={22}
          color={selected ? colors.onPrimary : colors.primary}
        />
      </View>
      <Text
        numberOfLines={2}
        style={[
          styles.sectionTileTitle,
          { color: selected ? colors.onPrimary : colors.text },
        ]}
      >
        {title}
      </Text>
      <Text
        style={[
          styles.sectionTileCount,
          { color: selected ? colors.heroSubtext : colors.textMuted },
        ]}
      >
        {countLabel}
      </Text>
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
  const closesLabel = item.available_until
    ? strings.course.closesOn(formatShortDate(item.available_until))
    : '';
  const metaParts = [sizeLabel, durLabel, closesLabel].filter(Boolean).join(' · ');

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
      style={({ pressed }) => ({ opacity: pressed ? 0.92 : 1 })}
    >
      <Card colors={colors} style={styles.materialCard}>
        <View style={styles.materialRowTop}>
          <View style={[styles.materialIconBox, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name={materialTypeIcon(item.item_type)} size={24} color={colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={[styles.materialTitle, { color: colors.text }]}>{item.title}</Text>
            {metaParts ? (
              <Text style={[styles.metaText, { color: colors.textMuted }]}>{metaParts}</Text>
            ) : null}
          </View>
          <Ionicons name="chevron-forward" size={20} color={colors.textMuted} accessible={false} />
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
    minHeight: 50,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  buttonText: {
    fontSize: type.label,
    fontWeight: '700',
    textAlign: 'center',
  },
  heroWrap: {
    paddingTop: 52,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.lg,
    borderBottomLeftRadius: 28,
    borderBottomRightRadius: 28,
    overflow: 'hidden',
    gap: spacing.md,
  },
  heroCircleLg: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    top: -60,
    right: -40,
    opacity: 0.45,
  },
  heroCircleSm: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 2,
    bottom: -40,
    left: -30,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  heroEyebrow: {
    fontSize: 15,
    fontWeight: '600',
  },
  heroTitle: {
    fontSize: 26,
    fontWeight: '800',
    lineHeight: 32,
  },
  heroSubtitle: {
    fontSize: type.body,
    lineHeight: 22,
  },
  searchBar: {
    minHeight: type.minTouch,
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: type.body,
    paddingVertical: 10,
  },
  searchClear: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTile: {
    flex: 1,
    minWidth: '46%',
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: spacing.md,
    alignItems: 'center',
    gap: spacing.xs,
  },
  sectionTileIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  sectionTileTitle: {
    fontSize: type.body,
    fontWeight: '700',
    textAlign: 'center',
  },
  sectionTileCount: {
    fontSize: 14,
    fontWeight: '600',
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
    paddingBottom: 104,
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
  materialCard: {
    padding: spacing.md,
  },
  materialRowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  materialIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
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
