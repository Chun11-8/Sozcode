import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  ActivityIndicator,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { radius, spacing, type, type ThemeColors } from '../theme/tokens';
import type { Notice } from '../types/api';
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
});
