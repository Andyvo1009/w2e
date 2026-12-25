import { type JSTabsProps, Tabs } from 'expo-router/js-tabs';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { RecordTab } from '@/features/recording/record-button';
import { controlStyles, tabStyles, textStyles } from '@/styles/components';
import { palette, size, spacing } from '@/styles/tokens';

type TabBarProps = Parameters<NonNullable<JSTabsProps['tabBar']>>[0];

const icons: Record<string, SymbolViewProps['name']> = {
  index: { ios: 'house.fill', android: 'home', web: 'home' },
  explore: { ios: 'gift.fill', android: 'redeem', web: 'redeem' },
  wallet: { ios: 'wallet.bifold.fill', android: 'account_balance_wallet', web: 'account_balance_wallet' },
  account: { ios: 'person.fill', android: 'person', web: 'person' },
};

export default function AppTabs() {
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="index" options={{ title: 'Hôm nay' }} />
      <Tabs.Screen name="explore" options={{ title: 'Ưu đãi' }} />
      <Tabs.Screen name="wallet" options={{ title: 'Ví', tabBarAccessibilityLabel: 'Ví điểm' }} />
      <Tabs.Screen name="account" options={{ title: 'Cá nhân' }} />
    </Tabs>
  );
}

function useTabBarBottom() {
  return Math.max(useSafeAreaInsets().bottom - spacing.xs, spacing.md);
}

// The tab bar floats over the screens, so their content ends this far from the bottom.
export function useTabBarSpace() {
  return useTabBarBottom() + size.tabBar + spacing.lg;
}

function TabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const bottom = useTabBarBottom();

  return (
    <View pointerEvents="box-none" style={[tabStyles.bar, { bottom }]}>
      <View accessibilityRole="tablist" style={[tabStyles.tabs, controlStyles.floating]}>
        {state.routes.map((route, index) => {
          const { title, tabBarAccessibilityLabel } = descriptors[route.key].options;
          const selected = index === state.index;
          const press = () => {
            // Pressing the open tab goes back to its first screen, which the screen handles itself.
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!selected && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityLabel={tabBarAccessibilityLabel ?? title}
              accessibilityState={{ selected }}
              onPress={press}
              style={({ pressed }) => [tabStyles.tab, selected && tabStyles.selected, pressed && controlStyles.pressed]}>
              <SymbolView name={icons[route.name]} tintColor={selected ? palette.accent : palette.ink} size={size.icon} />
              <ThemedText type="tab" numberOfLines={1} maxFontSizeMultiplier={1.2} style={selected && textStyles.accent}>{title}</ThemedText>
            </Pressable>
          );
        })}
      </View>
      <RecordTab />
    </View>
  );
}
