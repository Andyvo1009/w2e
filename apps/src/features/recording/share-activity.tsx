import { Image } from 'expo-image';
import { SymbolView } from 'expo-symbols';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, type HostInstance, ScrollView, Switch, useWindowDimensions, View } from 'react-native';

import { Button, TextAction } from '@/components/button';
import { haptics } from '@/components/haptics';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { Segmented } from '@/components/segmented';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { shareCard, shareFills, shareRoutes, shareStyles } from '@/styles/recording';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { ProblemMessage, useAction } from './controls';
import { activityTitle, formatDay, formatDistance, spokenDuration } from './format';
import { hasMap } from './has-map';
import { MapPicture } from './map-picture';
import { pickPhoto } from './pick-photo';
import { Failed, SavedActivity } from './saved-activity';
import { ShareCard } from './share-card';
import { ShareDesigns } from './share-designs';
import { copyImage, shareImage } from './share-image';
import { type Background, backgrounds, type Design, designs, type LineColor, lineColorOn, lineColors, mapStyleOf } from './share-options';
import { areaBehind, hiddenRadius, hideEnds } from './share-route';
import { Swatches } from './swatches';
import type { Recording } from './types';
import { hasDistance, hasRoute, type Track, useTrack } from './use-track';

const largestFixed = 1.6;

export function ShareActivity({ userID, id }: { userID: string; id: string }) {
  return <SavedActivity userID={userID} id={id}>{(activity) => <LoadedActivity activity={activity} />}</SavedActivity>;
}

function LoadedActivity({ activity }: { activity: Recording }) {
  const { state, reload } = useTrack(activity);

  if (state.status === 'loading') return <Loading label="Đang tải buổi tập" />;
  if (state.status === 'error') return <Failed onRetry={reload} />;
  if (!hasDistance(state.track)) return <Message title="Buổi tập này không có quãng đường để chia sẻ." />;
  return <ShareDesigner activity={activity} track={state.track} />;
}

export function ShareDesigner({ activity, track }: { activity: Recording; track: Track }) {
  const card = useRef<HostInstance>(null);
  const [chosenDesign, setDesign] = useState<Design>('route');
  const [chosenBackground, setBackground] = useState<Background['id']>('orange');
  const [chosenLine, setLine] = useState<LineColor | null>(null);
  // Not remembered, so showing the ends is a new choice each time.
  const [endsHidden, setEndsHidden] = useState(true);
  const [photo, setPhoto] = useState<string | null>(null);
  // Which maps and photos are shown (true) or failed (false). A new round loads them again.
  const [pictures, setPictures] = useState<Record<string, boolean>>({});
  const [round, setRound] = useState(0);
  const [copied, setCopied] = useState(false);
  const { busy, problem, run } = useAction();
  // Large buttons would cover the choices, so they scroll with them.
  const largeText = useWindowDimensions().fontScale > largestFixed;

  const lines = useMemo(() => endsHidden ? hideEnds(track.lines) : track.lines, [endsHidden, track]);
  const drawn = lines.length > 0;
  // Without a visible route, a map would only show the neighborhood that the user chose to hide.
  const usable = backgrounds.filter((option) => mapStyleOf(option) === null || (hasMap && drawn));
  const background = usable.find(({ id }) => id === chosenBackground) ?? usable[0];
  const shapes = designs.filter(({ value }) => value !== 'route' || drawn);
  const design = shapes.find(({ value }) => value === chosenDesign)?.value ?? shapes[0].value;
  const line = lineColorOn(background, chosenLine);
  const mapStyle = mapStyleOf(background);
  const isSticker = background.id === 'sticker';

  const pictureID = (value: Design) => `${value}-${endsHidden}-${round}`;
  const picture = background.picture === null || pictures[pictureID(design)];
  const loadPictures = () => setRound((count) => count + 1);
  const pictureBehind = (value: Design) => {
    const onDone = (shown: boolean) => setPictures((all) => ({ ...all, [pictureID(value)]: shown }));
    if (mapStyle !== null) {
      return <MapPicture key={pictureID(value)} area={areaBehind(lines, shareRoutes[value], shareCard)} look={mapStyle} onDone={onDone} />;
    }
    return background.picture === 'photo' && (
      <Image key={pictureID(value)} source={{ uri: photo ?? undefined }} contentFit="cover" onDisplay={() => onDone(true)} onError={() => onDone(false)} style={shareStyles.cover} />
    );
  };

  // The copy no longer matches after another choice.
  const choose = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setCopied(false);
  };
  const chooseBackground = (id: Background['id']) => {
    choose(setBackground)(id);
    loadPictures();
  };
  const choosePhoto = () => run(async () => {
    const chosen = await pickPhoto();
    if (chosen === null) return;
    setPhoto(chosen);
    chooseBackground('photo');
  });
  const share = () => run(async () => {
    if (card.current) await shareImage(card.current);
  });
  const copy = () => run(async () => {
    if (!card.current) return;
    await copyImage(card.current);
    setCopied(true);
    haptics.success();
  });

  const description = [
    `Ảnh sẽ chia sẻ: ${activityTitle[activity.kind]}`,
    formatDay(activity.startedAt),
    formatDistance(track.meters),
    spokenDuration(activity.recordedMs),
    `nền ${background.label.toLocaleLowerCase('vi-VN')}`,
    drawn ? 'có hình đường đi' : 'không có hình đường đi',
  ].join(', ');

  const actions = (
    <>
      {problem && <ProblemMessage problem={problem} />}
      <View style={screenStyles.row}>
        {isSticker && (
          <View style={screenStyles.flex}>
            <Button
              variant="secondary"
              fadeLabel
              disabled={busy}
              label={copied ? 'Đã sao chép' : 'Sao chép'}
              hint="Để dán lên ảnh trong ứng dụng khác"
              onPress={() => void copy()}
            />
          </View>
        )}
        <View style={screenStyles.flex}>
          <Button busy={busy} disabled={picture !== true} label="Chia sẻ ảnh" onPress={() => void share()} />
        </View>
      </View>
    </>
  );

  return (
    <View style={shareStyles.designer}>
      <ScrollView contentContainerStyle={screenStyles.content}>
        <ShareDesigns options={shapes} selected={design} onSelect={choose(setDesign)} label={description} transparent={isSticker}>
          {(value) => (
            <>
              <ShareCard
                ref={value === design ? card : undefined}
                activity={activity}
                track={track}
                lines={lines}
                design={value}
                background={background}
                line={line}>
                {pictureBehind(value)}
              </ShareCard>
              {background.picture !== null && pictures[pictureID(value)] === undefined && (
                <View style={shareStyles.coverCenter}><ActivityIndicator color={palette.surface} size="large" /></View>
              )}
            </>
          )}
        </ShareDesigns>
        <Segmented options={shapes} selected={design} onSelect={choose(setDesign)} />
        {picture === false && (
          <View>
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
              {mapStyle !== null
                ? 'Chưa tải được bản đồ. Hãy kiểm tra kết nối hoặc chọn nền khác.'
                : 'Không mở được ảnh này. Hãy chọn ảnh khác.'}
            </ThemedText>
            {mapStyle !== null && <TextAction label="Tải lại bản đồ" onPress={loadPictures} />}
          </View>
        )}
        <Swatches
          title="Nền"
          options={usable.map(({ id, label }) => ({ value: id, label, style: shareFills[id], icon: <BackgroundIcon id={id} photo={photo} /> }))}
          selected={background.id}
          disabled={busy}
          onSelect={(id) => id === 'photo' && photo === null ? void choosePhoto() : chooseBackground(id)}
        />
        {background.id === 'photo' && <TextAction label="Chọn ảnh khác" disabled={busy} onPress={() => void choosePhoto()} />}
        {(drawn || isSticker) && (
          <Swatches
            title={isSticker ? 'Màu chữ và đường đi' : 'Màu đường đi'}
            options={background.lines.map((value) => ({ value, label: lineColors[value].label, style: { backgroundColor: lineColors[value].color } }))}
            selected={line}
            disabled={busy}
            onSelect={choose(setLine)}
          />
        )}
        {hasRoute(track) && <EndsSwitch hidden={endsHidden} drawn={drawn} disabled={busy} onChange={choose(setEndsHidden)} />}
        {mapStyle !== null && <ThemedText type="small" style={textStyles.secondary}>Bản đồ cho người xem biết khu vực bạn đã đi qua.</ThemedText>}
        {largeText && actions}
      </ScrollView>
      {!largeText && <View style={[screenStyles.footer, screenStyles.actions]}>{actions}</View>}
    </View>
  );
}

function BackgroundIcon({ id, photo }: { id: Background['id']; photo: string | null }) {
  if (id === 'map' || id === 'darkMap') return <SymbolView name={{ ios: 'map', android: 'map', web: 'map' }} tintColor={id === 'map' ? palette.ink : palette.surface} size={size.icon} />;
  if (id === 'satellite') return <SymbolView name={{ ios: 'globe.asia.australia.fill', android: 'satellite_alt', web: 'satellite_alt' }} tintColor={palette.surface} size={size.icon} />;
  if (id === 'photo') {
    return photo === null
      ? <SymbolView name={{ ios: 'photo.badge.plus', android: 'add_photo_alternate', web: 'add_photo_alternate' }} tintColor={palette.ink} size={size.icon} />
      : <Image source={{ uri: photo }} contentFit="cover" style={shareStyles.cover} />;
  }
  return id === 'sticker' && <View style={shareStyles.checkers} />;
}

type EndsSwitchProps = { hidden: boolean; drawn: boolean; disabled: boolean; onChange: (hidden: boolean) => void };

function EndsSwitch({ hidden, drawn, disabled, onChange }: EndsSwitchProps) {
  return (
    <View style={screenStyles.row}>
      <View style={screenStyles.flex}>
        <ThemedText type="headline">Ẩn điểm bắt đầu và kết thúc</ThemedText>
        <ThemedText type="small" accessibilityLiveRegion="polite" style={textStyles.secondary}>
          {!hidden
            ? 'Người xem có thể đoán được nơi bạn ở hoặc hay lui tới.'
            : !drawn
              ? 'Cả quãng đường đều gần điểm bắt đầu hoặc kết thúc, nên ảnh không có hình đường đi.'
              : `Ảnh bỏ phần đường đi trong vòng ${hiddenRadius} m quanh hai điểm này.`}
        </ThemedText>
      </View>
      <Switch
        accessibilityLabel="Ẩn điểm bắt đầu và kết thúc"
        disabled={disabled}
        value={hidden}
        onValueChange={onChange}
        trackColor={{ true: palette.accent }}
      />
    </View>
  );
}
