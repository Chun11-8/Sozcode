import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useApp } from '../src/context/AppContext';
import { spacing, type } from '../src/theme/tokens';
import { strings } from '../src/strings';

function RootNavigator() {
  const { booting, runsLoaded, user, runs, colors, darkMode, toastMessage, clearToast } = useApp();
  const router = useRouter();
  const segments = useSegments();

  useEffect(() => {
    if (booting) return;
    const inLogin = segments[0] === 'login';
    const inCourses = segments[0] === 'courses';

    if (!user && !inLogin) {
      router.replace('/login');
      return;
    }
    if (user && inLogin) {
      if (!runsLoaded) return;
      // L5: More than one accessible run -> show course picker. One or zero -> tabs directly.
      if (runs.length > 1) {
        router.replace('/courses');
      } else {
        router.replace('/(tabs)');
      }
      return;
    }
    if (user && runsLoaded && !inCourses && !inLogin && runs.length > 1 && segments[0] !== '(tabs)') {
      router.replace('/courses');
    }
  }, [booting, runsLoaded, user, runs.length, segments, router]);

  return (
    <>
      <StatusBar style={darkMode ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.surface },
          headerTintColor: colors.text,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="courses" options={{ title: strings.courses.title }} />
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="material/[id]" options={{ title: '' }} />
        <Stack.Screen name="catchup/[sessionId]" options={{ title: strings.catchUp.title }} />
      </Stack>

      {toastMessage ? (
        <Pressable
          onPress={clearToast}
          accessibilityRole="alert"
          style={[styles.toast, { backgroundColor: colors.text }]}
        >
          <Text style={[styles.toastText, { color: colors.surface }]}>{toastMessage}</Text>
        </Pressable>
      ) : null}
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AppProvider>
        <View style={{ flex: 1 }}>
          <RootNavigator />
        </View>
      </AppProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    bottom: 84,
    left: spacing.md,
    right: spacing.md,
    padding: spacing.md,
    borderRadius: 12,
    minHeight: type.minTouch,
    justifyContent: 'center',
  },
  toastText: {
    fontSize: type.body,
    textAlign: 'center',
  },
});
