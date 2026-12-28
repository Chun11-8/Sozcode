import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../src/context/AppContext';
import { ApiError } from '../src/lib/api';
import { Card, PrimaryButton } from '../src/components/ui';
import { radius, spacing, type } from '../src/theme/tokens';
import { strings } from '../src/strings';

export default function LoginScreen() {
  const { signIn, colors } = useApp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError(strings.login.invalid);
      return;
    }
    setLoading(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setError(strings.login.invalid);
      } else {
        setError(strings.login.networkError);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.brand}>
            <View style={[styles.logoBox, { backgroundColor: colors.primary }]}>
              <Ionicons name="shield-checkmark" size={32} color={colors.onPrimary} />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>{strings.appName}</Text>
            <Text style={[styles.subtitle, { color: colors.textMuted }]}>
              {strings.login.subtitle}
            </Text>
          </View>

          <Card colors={colors} style={{ gap: spacing.md }}>
            <View style={{ gap: 6 }}>
              <Text style={[styles.label, { color: colors.text }]}>
                {strings.login.emailLabel}
              </Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder={strings.login.emailPlaceholder}
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                accessibilityLabel={strings.login.emailLabel}
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>

            <View style={{ gap: 6 }}>
              <View style={styles.passwordHeader}>
                <Text style={[styles.label, { color: colors.text }]}>
                  {strings.login.passwordLabel}
                </Text>
                <Pressable
                  onPress={() => setShowPassword((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={
                    showPassword ? strings.common.hidePassword : strings.common.showPassword
                  }
                  style={styles.showPasswordBtn}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={18}
                    color={colors.primary}
                  />
                  <Text style={[styles.showPasswordText, { color: colors.primary }]}>
                    {showPassword ? strings.common.hidePassword : strings.common.showPassword}
                  </Text>
                </Pressable>
              </View>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder={strings.login.passwordPlaceholder}
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPassword}
                autoComplete="password"
                accessibilityLabel={strings.login.passwordLabel}
                style={[
                  styles.input,
                  {
                    color: colors.text,
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>

            {error ? (
              <View
                accessibilityRole="alert"
                style={[styles.errorBox, { backgroundColor: colors.alertBg, borderColor: colors.alert }]}
              >
                <Ionicons name="alert-circle" size={20} color={colors.alert} />
                <Text style={[styles.errorText, { color: colors.alert }]}>{error}</Text>
              </View>
            ) : null}

            <PrimaryButton
              label={strings.login.submit}
              onPress={handleSubmit}
              colors={colors}
              loading={loading}
            />
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.md,
    gap: spacing.lg,
  },
  brand: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: type.headline,
    fontWeight: '700',
  },
  subtitle: {
    fontSize: type.body,
    textAlign: 'center',
  },
  label: {
    fontSize: type.body,
    fontWeight: '600',
  },
  passwordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  showPasswordBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: type.minTouch,
    paddingHorizontal: spacing.xs,
  },
  showPasswordText: {
    fontSize: 14,
    fontWeight: '600',
  },
  input: {
    minHeight: type.minTouch,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    fontSize: type.body,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  errorText: {
    flex: 1,
    fontSize: type.body,
  },
});
