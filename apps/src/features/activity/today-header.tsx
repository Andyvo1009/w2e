import { useEffect, useState } from 'react';
import { AppState, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';

const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  timeZone: 'Asia/Ho_Chi_Minh',
});

// Vietnam is UTC+7 all year.
const vietnamOffset = 7 * 60 * 60 * 1000;

function greetingAt(date: Date) {
  const hour = new Date(date.getTime() + vietnamOffset).getUTCHours();
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 13) return 'Chào buổi trưa';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Chào buổi tối';
}

export function TodayHeader({ fullName }: { fullName: string }) {
  const [now, setNow] = useState(() => new Date());
  // The given name comes last in Vietnamese names.
  const givenName = fullName.trim().split(/\s+/).at(-1);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });
    return () => subscription.remove();
  }, []);

  return (
    <View>
      <ThemedText type="small" style={textStyles.secondary}>{dateFormat.format(now)}</ThemedText>
      <ThemedText accessibilityRole="header" type="title">
        {givenName ? `${greetingAt(now)}, ${givenName}` : greetingAt(now)}
      </ThemedText>
    </View>
  );
}
