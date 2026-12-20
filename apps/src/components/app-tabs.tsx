import { Tabs } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tabStyles } from '@/styles/components';
import { palette, size } from '@/styles/tokens';

export default function AppTabs() {
  const { bottom } = useSafeAreaInsets();

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: palette.forest,
        tabBarInactiveTintColor: palette.secondaryText,
        tabBarActiveBackgroundColor: palette.lime,
        tabBarStyle: [tabStyles.bar, { height: size.tabBar + bottom }],
        tabBarItemStyle: tabStyles.item,
        tabBarLabelStyle: tabStyles.label,
        tabBarLabelPosition: 'below-icon',
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Hôm nay',
          tabBarAccessibilityLabel: 'Hôm nay',
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'house', android: 'home', web: 'home' }} tintColor={color} size={size.tabIcon} />
          ),
        }}
      />
      <Tabs.Screen
        name="account"
        options={{
          title: 'Cá nhân',
          tabBarAccessibilityLabel: 'Cá nhân',
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'person', android: 'person', web: 'person' }} tintColor={color} size={size.tabIcon} />
          ),
        }}
      />
    </Tabs>
  );
}
