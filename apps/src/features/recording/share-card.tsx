import { Image } from 'expo-image';
import type { Ref } from 'react';
import { type HostInstance, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { shareStyles } from '@/styles/recording';
import { palette, size } from '@/styles/tokens';

import { activityTitle, formatDay, formatDistance, formatDuration, formatPace, spokenDuration } from './format';
import { RouteShape } from './route-shape';
import type { Recording, TrackPoint } from './types';
import { averagePace, type Track } from './use-track';

type ShareCardProps = { ref: Ref<HostInstance>; activity: Recording; track: Track; lines: TrackPoint[][] };

// The image that is shared. It has no street map and no time of day, which would say more about the user.
// Its text ignores the phone's text size, so the image is the same for everyone.
export function ShareCard({ ref, activity, track, lines }: ShareCardProps) {
  const title = activityTitle[activity.kind];
  const day = formatDay(activity.startedAt);
  const pace = averagePace(activity.recordedMs, track);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Ảnh sẽ chia sẻ: ${title}, ${day}, ${formatDistance(track.meters)}, ${spokenDuration(activity.recordedMs)}`}
      style={shareStyles.frame}>
      <View ref={ref} collapsable={false} style={shareStyles.card}>
        <Image source={require('@/assets/images/dibo-logo/dibo-logo-white.svg')} style={shareStyles.logo} />
        {lines.length > 0 && <RouteShape lines={lines} side={size.shareRoute} thickness={size.shareLine} color={palette.surface} />}
        <View>
          <ThemedText type="amount" allowFontScaling={false} style={textStyles.onDark}>{formatDistance(track.meters)}</ThemedText>
          <ThemedText allowFontScaling={false} style={textStyles.onDark}>
            {[formatDuration(activity.recordedMs), pace !== null && formatPace(pace)].filter(Boolean).join(', ')}
          </ThemedText>
          <ThemedText type="small" allowFontScaling={false} style={textStyles.onDark}>{`${title} ngày ${day}`}</ThemedText>
        </View>
      </View>
    </View>
  );
}
