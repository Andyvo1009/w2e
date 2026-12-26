import { Image } from 'expo-image';
import { type ReactNode, type Ref, useMemo } from 'react';
import { type HostInstance, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { shareFills, shareLineEdge, shareRoutes, shareShades, shareStyles } from '@/styles/recording';
import { palette, type typography } from '@/styles/tokens';

import { activityTitle, formatDay, formatDistance, formatDuration, formatKilometers, formatPace } from './format';
import { RouteShape } from './route-shape';
import { type Background, type Design, type LineColor, lineColors, type LineType, lineTypes, mapStyleOf } from './share-options';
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
  lineType: LineType;
  // The map or photo behind the design.
  children?: ReactNode;
};

// The image that is shared. It never shows the time of day, which would say more about the user.
// Its size is fixed and its text ignores the phone's text size, so the image is the same for everyone.
export function ShareCard({ ref, activity, track, lines, design, background, line, lineType, children }: ShareCardProps) {
  const { picture } = background;
  const onMap = mapStyleOf(background) !== null;
  const { left, top } = shareRoutes[design];

  return (
    <View ref={ref} collapsable={false} style={[shareStyles.card, shareFills[background.id]]}>
      <View style={design === 'framed' ? shareStyles.framed : shareStyles.cover}>
        {children}
        {picture === 'photo' && <View style={[shareStyles.cover, shareShades[design]]} />}
      </View>
      {lines.length > 0 && (
        <View style={[shareStyles.route, { left, top }]}>
          <RouteLine lines={lines} design={design} color={line} type={lineType} onPicture={picture !== null} onMap={onMap} />
        </View>
      )}
      <Texts activity={activity} track={track} design={design} background={background} line={line} hasRoute={lines.length > 0} />
    </View>
  );
}

type RouteLineProps = { lines: TrackPoint[][]; design: Design; color: LineColor; type: LineType; onPicture: boolean; onMap: boolean };

function RouteLine({ lines, design, color: chosen, type, onPicture, onMap }: RouteLineProps) {
  const { side, line } = shareRoutes[design];
  const { width, dashes: pattern, core } = lineTypes[type];
  const { color, edge } = lineColors[chosen];
  const edgeColor = edge === 'dark' ? palette.black : palette.surface;
  const dashes = useMemo(() => pattern?.map((part) => part * line) ?? null, [pattern, line]);
  const route = { lines, side, dashes, smallest: onMap ? smallestMap : undefined };
  const thickness = line * width;

  return (
    <>
      {onPicture && (
        <View style={[shareStyles.cover, edge === 'dark' && shareStyles.darkEdge]}>
          <RouteShape {...route} thickness={thickness + 2 * line * shareLineEdge} color={edgeColor} />
        </View>
      )}
      <RouteShape {...route} thickness={thickness} color={color} />
      {core && <View style={shareStyles.cover}><RouteShape {...route} thickness={thickness / 3} color={edgeColor} /></View>}
    </>
  );
}

type TextsProps = { activity: Recording; track: Track; design: Design; background: Background; line: LineColor; hasRoute: boolean };

function Texts({ activity, track, design, background, line, hasRoute }: TextsProps) {
  const onMap = mapStyleOf(background) !== null;
  // Only a transparent image has no text color of its own. The frame is white on every other background.
  const color = background.text === null ? lineColors[line].color : design === 'framed' ? palette.black : background.text;
  const text = (value: string, type: keyof typeof typography) => (
    <ThemedText type={type} allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={{ color }}>{value}</ThemedText>
  );
  const stat = (label: string, value: string, type: keyof typeof typography) => (
    <View style={[shareStyles.stat, design === 'stats' && shareStyles.centered]}>
      {text(label, 'caption')}
      {text(value, type)}
    </View>
  );
  const distance = formatDistance(track.meters);
  const time = formatDuration(activity.recordedMs);
  const averaged = averagePace(activity.recordedMs, track);
  const pace = averaged === null ? null : formatPace(averaged);
  const day = formatDay(activity.startedAt);
  const title = activityTitle(averaged);
  const frame = [shareStyles.text, onMap && shareStyles.textOnMap];
  const panel = onMap && shareStyles.panel;
  const isSmall = design === 'strip' || design === 'framed' || design === 'corner' || design === 'minimal';
  const logo = <Image source={require('@/assets/images/dibo-logo/dibo-logo-white.svg')} tintColor={color} style={isSmall ? shareStyles.smallLogo : shareStyles.logo} />;
  const logoAlone = <View style={[onMap && shareStyles.logoPanel, design === 'stats' && shareStyles.middle]}>{logo}</View>;
  const smallStats = (
    <>
      {stat('Quãng đường', distance, 'headline')}
      {stat('Thời gian', time, 'headline')}
      {pace !== null && stat('Nhịp độ', pace, 'headline')}
    </>
  );

  if (design === 'strip') {
    return (
      <View style={frame}>
        {logoAlone}
        <View style={[shareStyles.strip, panel]}>{smallStats}</View>
      </View>
    );
  }
  if (design === 'framed') {
    return <View style={[shareStyles.frame, background.text !== null && shareStyles.frameFill]}><View style={shareStyles.strip}>{smallStats}{logo}</View></View>;
  }
  if (design === 'corner') {
    return (
      <View style={[frame, shareStyles.bottom]}>
        <View style={[shareStyles.cornerText, panel]}>
          {logo}
          {text(distance, 'headline')}
          {text(time, 'small')}
          {pace !== null && text(pace, 'small')}
        </View>
      </View>
    );
  }
  if (design === 'minimal') {
    return (
      <View style={[frame, shareStyles.bottom]}>
        <View style={[shareStyles.strip, panel]}>
          {logo}
          {text(distance, 'headline')}
        </View>
      </View>
    );
  }
  if (design === 'route') {
    return (
      <View style={frame}>
        {logoAlone}
        <View style={panel}>
          {text(distance, 'value')}
          {text([time, pace].filter(Boolean).join(', '), 'small')}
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
          {stat('Quãng đường', distance, 'value')}
          {stat('Thời gian', time, 'value')}
          {pace !== null && stat('Nhịp độ', pace, 'value')}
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
        {text(averaged === null ? 'ki lô mét' : `ki lô mét ${title.toLocaleLowerCase('vi-VN')}`, 'section')}
      </View>
      <View style={[shareStyles.stats, hasRoute && shareStyles.besideRoute, panel]}>
        {stat('Thời gian', time, 'section')}
        {pace !== null && stat('Nhịp độ', pace, 'section')}
        {stat('Ngày', day, 'section')}
      </View>
    </View>
  );
}
