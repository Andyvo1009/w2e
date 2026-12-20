import { Link } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

const stepsFormat = new Intl.NumberFormat('vi-VN');

export default function HomeScreen() {
  const { session } = useAuth();
  const goal = session?.user.daily_step_goal;

  return (
    <SafeAreaView style={screenStyles.screen} edges={['top', 'left', 'right']}>
      <StatusBar style="dark" />
      <ScrollView contentContainerStyle={screenStyles.content}>
        <ThemedText accessibilityRole="header" type="title">Hôm nay</ThemedText>
        <View style={screenStyles.card}>
          <ThemedText type="smallBold" style={textStyles.secondary}>Mục tiêu bước chân</ThemedText>
          {goal == null ? (
            <ThemedText>Chưa đặt mục tiêu</ThemedText>
          ) : (
            <>
              <ThemedText type="display" numberOfLines={1} adjustsFontSizeToFit>
                {stepsFormat.format(goal)}
              </ThemedText>
              <ThemedText type="small" style={textStyles.secondary}>bước/ngày</ThemedText>
            </>
          )}
          <Link href="/account" asChild>
            <Pressable accessibilityRole="link" style={({ pressed }) => [controlStyles.textAction, pressed && controlStyles.pressed]}>
              <ThemedText type="smallBold">{goal == null ? 'Đặt mục tiêu' : 'Chỉnh sửa mục tiêu'}</ThemedText>
            </Pressable>
          </Link>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
