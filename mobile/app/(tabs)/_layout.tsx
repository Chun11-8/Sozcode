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
                isFocused ? { backgroundColor: colors.primarySoft } : null,
              ]}
            >
              <Ionicons
                name={iconName}
                size={20}
                color={isFocused ? colors.primary : colors.textMuted}
                accessible={false}
              />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
                style={[
                  styles.tabLabel,
                  { color: isFocused ? colors.primary : colors.textMuted },
                ]}
              >
                {label}
              </Text>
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
    left: spacing.sm,
    right: spacing.sm,
    bottom: 12,
  },
  tabBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 6,
    minHeight: 64,
    gap: 2,
  },
  tabItem: {
    flex: 1,
    minWidth: 48,
    minHeight: 50,
    borderRadius: radius.lg,
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    paddingVertical: 4,
    gap: 2,
  },
  tabLabel: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
});
