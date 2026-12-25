import type { Ref } from 'react';
import { type HostInstance, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { recordingStyles } from '@/styles/recording';
import { size, spacing } from '@/styles/tokens';

import { activityTitle, formatDay, formatDistance, spokenDuration } from './format';
import { drawLines } from './share-route';
import { Stats } from './stats';
import type { Recording, TrackPoint } from './types';
import type { Track } from './use-track';

type ShareCardProps = { ref: Ref<HostInstance>; activity: Recording; track: Track; lines: TrackPoint[][] };

// The image that is shared. It has no street map and no time of day, which would say more about the user.
export function ShareCard({ ref, activity, track, lines }: ShareCardProps) {
  const title = activityTitle[activity.kind];
  const day = formatDay(activity.startedAt);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`Ảnh sẽ chia sẻ: ${title}, ${day}, ${formatDistance(track.meters)}, ${spokenDuration(activity.recordedMs)}`}
      style={recordingStyles.shareFrame}>
      <View ref={ref} collapsable={false} style={recordingStyles.shareCard}>
        <ThemedText type="smallBold" allowFontScaling={false} style={textStyles.accent}>Walk & Earn</ThemedText>
        <View>
          <ThemedText type="title" allowFontScaling={false} style={[textStyles.onForest, textStyles.tabular]}>{title}</ThemedText>
          <ThemedText type="small" allowFontScaling={false} style={textStyles.onForestMuted}>{day}</ThemedText>
        </View>
        {lines.length > 0 && <RouteShape lines={lines} />}
        <Stats ms={activity.recordedMs} track={track} fixedSize />
      </View>
    </View>
  );
}

// Each piece of the route is a thin rotated view, so the app needs no SVG dependency.
function RouteShape({ lines }: { lines: TrackPoint[][] }) {
  const thickness = spacing.xs;

  return (
    <View style={recordingStyles.shareRoute}>
      {drawLines(lines, size.shareRoute).map(({ x, y, length, radians }, index) => (
        <View
          key={index}
          style={[
            recordingStyles.shareStroke,
            {
              left: x - (length + thickness) / 2,
              top: y - thickness / 2,
              width: length + thickness,
              height: thickness,
              transform: [{ rotate: `${radians}rad` }],
            },
          ]}
        />
      ))}
    </View>
  );
}
