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
        name="explore"
        options={{
          title: 'Khám phá',
          tabBarAccessibilityLabel: 'Khám phá ưu đãi',
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'safari', android: 'explore', web: 'explore' }} tintColor={color} size={size.tabIcon} />
          ),
        }}
      />
      <Tabs.Screen
        name="wallet"
        options={{
          title: 'Ví',
          tabBarAccessibilityLabel: 'Ví điểm',
          tabBarIcon: ({ color }) => (
            <SymbolView name={{ ios: 'creditcard', android: 'account_balance_wallet', web: 'account_balance_wallet' }} tintColor={color} size={size.tabIcon} />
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
