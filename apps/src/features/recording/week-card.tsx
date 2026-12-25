import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { historyStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

import { formatDistance, formatMinutes } from './format';
import type { Week } from './use-week';
import { weekdayLabels } from './week';

export function WeekCard({ week: { todayIndex, meters, count, recordedMs } }: { week: Week }) {
  const total = meters.reduce((sum, day) => sum + day, 0);
  const longest = Math.max(...meters);
  const summary = count === 0 ? 'Chưa có buổi tập nào' : `${count} buổi, ${formatMinutes(recordedMs)}`;

  return (
    <View
      accessible
      accessibilityLabel={`Quãng đường tuần này: ${formatDistance(total)}. ${summary}.`}
      style={[screenStyles.card, historyStyles.week]}>
      <ThemedText type="small" style={textStyles.secondary}>Quãng đường tuần này</ThemedText>
      <ThemedText type="amount" numberOfLines={1} adjustsFontSizeToFit>{formatDistance(total)}</ThemedText>
      <ThemedText type="small">{summary}</ThemedText>
      <View style={historyStyles.bars}>
        {meters.map((day, index) => (
          <View key={index} style={historyStyles.day}>
            <View style={historyStyles.bar}>
              <View
                style={[
                  historyStyles.barFill,
                  index === todayIndex && historyStyles.barToday,
                  { height: `${longest === 0 ? 0 : (day / longest) * 100}%` },
                ]}
              />
            </View>
            <ThemedText type="caption" allowFontScaling={false} style={index === todayIndex ? textStyles.accent : textStyles.secondary}>
              {weekdayLabels[index]}
            </ThemedText>
          </View>
        ))}
      </View>
    </View>
  );
}
