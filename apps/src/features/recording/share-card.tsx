import { Image } from 'expo-image';
import type { ReactNode, Ref } from 'react';
import { type HostInstance, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { shareFills, shareRoutes, shareShades, shareStyles } from '@/styles/recording';
import { palette, size, type typography } from '@/styles/tokens';

import { activityTitle, formatDay, formatDistance, formatDuration, formatKilometers, formatPace } from './format';
import { RouteShape } from './route-shape';
import { type Background, type Design, type LineColor, lineColors, mapStyleOf } from './share-options';
import { smallestMap } from './share-route';
import type { Recording, TrackPoint } from './types';
import { averagePace, type Track } from './use-track';

type ShareCardProps = {
  ref?: Ref<HostInstance>;
  activity: Recording;
  track: Track;
  // The part of the route that is shown.
  lines: TrackPoint[][];
  design: Design;
  background: Background;
  line: LineColor;
  // The map or photo behind the design.
  children?: ReactNode;
};

// The image that is shared. It never shows the time of day, which would say more about the user.
// Its size is fixed and its text ignores the phone's text size, so the image is the same for everyone.
export function ShareCard({ ref, activity, track, lines, design, background, line, children }: ShareCardProps) {
  const { picture } = background;
  const onMap = mapStyleOf(background) !== null;
  const { color, edge } = lineColors[line];
  const { side, ...place } = shareRoutes[design];
  const route = { lines, side, smallest: onMap ? smallestMap : undefined };

  return (
    <View ref={ref} collapsable={false} style={[shareStyles.card, shareFills[background.id]]}>
      {children}
      {picture === 'photo' && <View style={[shareStyles.cover, shareShades[design]]} />}
      {lines.length > 0 && (
        <View style={[shareStyles.route, place]}>
          {picture !== null && (
            <View style={[shareStyles.cover, edge === 'dark' && shareStyles.darkEdge]}>
              <RouteShape {...route} thickness={size.shareLine + 2 * size.shareLineEdge} color={edge === 'dark' ? palette.ink : palette.surface} />
            </View>
          )}
          <RouteShape {...route} thickness={size.shareLine} color={color} />
        </View>
      )}
      <Texts activity={activity} track={track} design={design} color={background.text ?? color} hasRoute={lines.length > 0} onMap={onMap} />
    </View>
  );
}

type TextsProps = { activity: Recording; track: Track; design: Design; color: string; hasRoute: boolean; onMap: boolean };

function Texts({ activity, track, design, color, hasRoute, onMap }: TextsProps) {
  const text = (value: string, type: keyof typeof typography) => (
    <ThemedText type={type} allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ color }}>{value}</ThemedText>
  );
  const stat = (label: string, value: string, type: keyof typeof typography) => (
    <View style={design === 'stats' && shareStyles.centered}>
      {text(label, 'caption')}
      {text(value, type)}
    </View>
  );
  const distance = formatDistance(track.meters);
  const time = formatDuration(activity.recordedMs);
  const averaged = averagePace(activity.recordedMs, track);
  const pace = averaged === null ? null : formatPace(averaged);
  const day = formatDay(activity.startedAt);
  const title = activityTitle[activity.kind];
  const frame = [shareStyles.text, onMap && shareStyles.textOnMap];
  const panel = onMap && shareStyles.panel;
  const logo = <Image source={require('@/assets/images/dibo-logo/dibo-logo-white.svg')} tintColor={color} style={shareStyles.logo} />;
  const logoAlone = <View style={[onMap && shareStyles.logoPanel, design === 'stats' && shareStyles.middle]}>{logo}</View>;

  if (design === 'route') {
    return (
      <View style={frame}>
        {logoAlone}
        <View style={panel}>
          {text(distance, 'amount')}
          {text([time, pace].filter(Boolean).join(', '), 'default')}
          {text(`${title} ngày ${day}`, 'small')}
        </View>
      </View>
    );
  }
  if (design === 'stats') {
    return (
      <View style={[frame, shareStyles.centered]}>
        {!hasRoute && text(`${title} ngày ${day}`, 'small')}
        <View style={[shareStyles.stats, panel]}>
          {stat('Quãng đường', distance, 'title')}
          {stat('Thời gian', time, 'title')}
          {pace !== null && stat('Nhịp độ', pace, 'title')}
        </View>
        {logoAlone}
      </View>
    );
  }
  return (
    <View style={frame}>
      <View style={panel}>
        {logo}
        {text(formatKilometers(track.meters), 'poster')}
        {text(`ki lô mét ${activity.kind === 'walk' ? 'đi bộ' : 'chạy bộ'}`, 'section')}
      </View>
      <View style={[shareStyles.stats, hasRoute && shareStyles.besideRoute, panel]}>
        {stat('Thời gian', time, 'section')}
        {pace !== null && stat('Nhịp độ', pace, 'section')}
        {stat('Ngày', day, 'section')}
      </View>
    </View>
  );
}
