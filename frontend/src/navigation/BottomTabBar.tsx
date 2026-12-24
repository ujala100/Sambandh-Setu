import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { useLinkBuilder } from '@react-navigation/native';
import { colors, shadow } from '../theme';
import { useLayout } from '../hooks/useLayout';
import { useLive } from '../context/LiveContext';

const ICONS: Record<string, { on: any; off: any; label: string }> = {
  Home: { on: 'home', off: 'home-outline', label: 'Home' },
  Connections: { on: 'people', off: 'people-outline', label: 'Connections' },
  Guide: { on: 'infinite', off: 'infinite', label: 'Setu Guide' },
  Chats: { on: 'chatbubble-ellipses', off: 'chatbubble-ellipses-outline', label: 'Chat' },
  Profile: { on: 'person', off: 'person-outline', label: 'Profile' },
};

const TAB_COLORS = {
  surface: '#FFF9F8',
  border: '#E9CFD5',
  green: colors.navy,
  rose: '#C14778',
  roseSoft: '#FBE5ED',
} as const;

/** A plain left click or tap, which the app handles; modified and middle clicks are left to the browser. */
const isPlainClick = (e: any) =>
  !(e?.metaKey || e?.altKey || e?.ctrlKey || e?.shiftKey) && (e?.button == null || e.button === 0);

/**
 * Floating 5-slot footer: equal-width slots with a theme-colored active circle
 * circle, Setu Guide as the horizontal 8 in the middle. Hidden on desktop (left navigation instead).
 * On the web each tab is a real link (/home, /connections, /guide, /chats, /profile).
 */
export default function BottomTabBar({ state, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { wide } = useLayout();
  const { snapshot } = useLive();
  const { buildHref } = useLinkBuilder();
  if (wide) return null;
  const dots: Record<string, boolean> = { Chats: (snapshot?.messages.unread || 0) > 0, Connections: (snapshot?.requests.pending || 0) > 0 };
  return (
    <View style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) }]} pointerEvents="box-none">
      <View style={styles.bar} accessibilityRole="tablist">
        {state.routes.map((route, i) => {
          const focused = state.index === i;
          const meta = ICONS[route.name];
          const guide = route.name === 'Guide';
          const href = Platform.OS === 'web' ? buildHref(route.name, route.params) : undefined;
          return (
            <Pressable
              key={route.key}
              {...(href ? ({ href } as any) : null)}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={meta.label}
              onPress={(event: any) => {
                if (href) {
                  if (!isPlainClick(event)) return;
                  event?.preventDefault?.();
                }
                const e = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !e.defaultPrevented) navigation.navigate(route.name as never);
              }}
              style={styles.slot}
            >
              <View style={[styles.circle, guide && !focused && styles.guideIdle, focused && styles.active]}>
                <Ionicons name={focused ? meta.on : meta.off} size={guide ? 26 : 22} color={focused ? '#fff' : guide ? TAB_COLORS.rose : TAB_COLORS.green} />
                {dots[route.name] ? <View style={styles.dot} accessibilityLabel="New activity" /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  bar: { flexDirection: 'row', backgroundColor: TAB_COLORS.surface, borderRadius: 36, height: 68, width: '100%' as any, maxWidth: 460, paddingHorizontal: 8, alignItems: 'center', borderWidth: 1, borderColor: TAB_COLORS.border, ...shadow.elevated },
  slot: { flex: 1, alignItems: 'center', justifyContent: 'center', height: 64 },
  circle: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
  guideIdle: { backgroundColor: TAB_COLORS.roseSoft },
  active: { backgroundColor: TAB_COLORS.rose, shadowColor: TAB_COLORS.rose, shadowOpacity: 0.18, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  dot: { position: 'absolute', top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: TAB_COLORS.rose, borderWidth: 1.5, borderColor: TAB_COLORS.surface },
});
