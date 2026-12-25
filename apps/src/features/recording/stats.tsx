import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';

import { formatDistance, formatDuration, paceOf, spokenDuration } from './format';
import type { Track } from './use-track';

type StatsProps = {
  ms: number;
  track: Track | null;
  // For the shared image, which must not change with the phone's text size.
  fixedSize?: boolean;
};

export function Stats({ ms, track, fixedSize }: StatsProps) {
  const hasRoute = track !== null && track.lines.length > 0;
  // The way taken without GPS is unknown, so the pace covers only the part with a signal.
  const pace = hasRoute ? paceOf(ms - track.withoutSignalMs, track.meters - track.gapMeters) : null;

  return (
    <>
      <Stat label="Quãng đường" value={hasRoute ? formatDistance(track.meters) : null} large fixedSize={fixedSize} />
      <View style={recordingStyles.stats}>
        <Stat label="Thời gian" value={formatDuration(ms)} spoken={spokenDuration(ms)} fixedSize={fixedSize} />
        <Stat
          label="Nhịp độ trung bình"
          value={pace === null ? null : `${formatDuration(pace)} /km`}
          spoken={pace === null ? undefined : `${spokenDuration(pace)} mỗi ki lô mét`}
          fixedSize={fixedSize}
        />
      </View>
    </>
  );
}

type StatProps = { label: string; value: string | null; spoken?: string; large?: boolean; fixedSize?: boolean };

function Stat({ label, value, spoken, large = false, fixedSize = false }: StatProps) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value === null ? 'chưa có' : spoken ?? value}`} style={!large && screenStyles.flex}>
      <ThemedText type="small" allowFontScaling={!fixedSize} style={textStyles.onForestMuted}>{label}</ThemedText>
      <ThemedText
        type={large ? 'title' : 'emphasis'}
        allowFontScaling={!fixedSize}
        numberOfLines={1}
        adjustsFontSizeToFit
        style={[textStyles.onForest, textStyles.tabular]}>
        {value ?? '–'}
      </ThemedText>
    </View>
  );
}
