import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../../src/context/AppContext';
import { cardShadow, radius, spacing } from '../../src/theme/tokens';
import { strings } from '../../src/strings';

const TAB_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  index: 'home',
  course: 'book',
  progress: 'checkmark-circle',
  downloads: 'download',
  me: 'person',
};

function FloatingTabBar(props: {
  state: { index: number; routes: Array<{ key: string; name: string; params?: object }> };
  descriptors: Record<string, { options: { title?: string } }>;
  navigateToTab?: (routeKey: string) => void;
  navigation?: { navigate: (name: string, params?: object) => void };
}) {
  const { state, descriptors, navigateToTab, navigation } = props;
  const { colors } = useApp();

  return (
    <View style={styles.tabWrap} pointerEvents="box-none">
      <View
        style={[
          styles.tabBar,
          cardShadow(colors),
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const label =
            typeof options.title === 'string' ? options.title : route.name;
          const isFocused = state.index === index;
          const iconName = TAB_ICONS[route.name] ?? 'ellipse';

          const onPress = () => {
            if (isFocused) return;
            if (navigateToTab) {
              navigateToTab(route.key);
            } else {
              navigation?.navigate(route.name, route.params);
            }
          };

          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={label}
              style={[
                styles.tabItem,
                isFocused
                  ? [styles.tabItemActive, { backgroundColor: colors.primary }]
                  : null,
              ]}
            >
              <Ionicons
                name={iconName}
                size={21}
                color={isFocused ? colors.onPrimary : colors.textMuted}
                accessible={false}
              />
              {isFocused ? (
                <Text
                  numberOfLines={1}
                  style={[styles.tabLabel, { color: colors.onPrimary }]}
                >
                  {label}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useApp();

  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.text,
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: strings.tabs.home, headerShown: false }}
      />
      <Tabs.Screen
        name="course"
        options={{ title: strings.tabs.course, headerShown: false }}
      />
      <Tabs.Screen
        name="progress"
        options={{ title: strings.tabs.progress }}
      />
      <Tabs.Screen
        name="downloads"
        options={{ title: strings.tabs.downloads }}
      />
      <Tabs.Screen
        name="me"
        options={{ title: strings.tabs.me }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabWrap: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    bottom: 14,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 28,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 8,
    minHeight: 64,
  },
  tabItem: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: radius.pill,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 6,
  },
  tabItemActive: {
    paddingHorizontal: 16,
  },
  tabLabel: {
    fontSize: 14,
    fontWeight: '700',
  },
});
