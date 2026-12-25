import { useRef, useState } from 'react';
import { type HostInstance, Switch, View } from 'react-native';

import { Button } from '@/components/button';
import { Heading } from '@/components/heading';
import { Loading } from '@/components/loading';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import { ProblemMessage, useAction } from './controls';
import { Failed, SavedActivity } from './saved-activity';
import { ShareCard } from './share-card';
import { shareImage } from './share-image';
import { hiddenRadius, hideEnds } from './share-route';
import type { Recording } from './types';
import { type Track, useTrack } from './use-track';

export function ShareActivity({ userID, id }: { userID: string; id: string }) {
  return (
    <>
      <Heading title="Chia sẻ buổi tập" subtitle="Ảnh không có bản đồ đường phố hay giờ tập." />
      <SavedActivity userID={userID} id={id}>{(activity) => <LoadedActivity activity={activity} />}</SavedActivity>
    </>
  );
}

function LoadedActivity({ activity }: { activity: Recording }) {
  const { state, reload } = useTrack(activity);

  if (state.status === 'loading') return <Loading label="Đang tải buổi tập" />;
  if (state.status === 'error') return <Failed onRetry={reload} />;
  if (state.track.lines.length === 0) return <ThemedText>Buổi tập này không có quãng đường để chia sẻ.</ThemedText>;
  return <Preview activity={activity} track={state.track} />;
}

function Preview({ activity, track }: { activity: Recording; track: Track }) {
  const card = useRef<HostInstance>(null);
  // Not remembered, so showing the ends is a new choice each time.
  const [endsHidden, setEndsHidden] = useState(true);
  const { busy, problem, run } = useAction();
  const lines = endsHidden ? hideEnds(track.lines) : track.lines;

  const share = () => run(async () => {
    if (card.current) await shareImage(card.current);
  });

  return (
    <>
      <ShareCard ref={card} activity={activity} track={track} lines={lines} />
      <View style={screenStyles.row}>
        <View style={screenStyles.flex}>
          <ThemedText type="headline">Ẩn điểm bắt đầu và kết thúc</ThemedText>
          <ThemedText type="small" accessibilityLiveRegion="polite" style={textStyles.secondary}>
            {!endsHidden
              ? 'Người xem có thể đoán được nơi bạn ở hoặc hay lui tới.'
              : lines.length === 0
                ? 'Cả quãng đường đều gần điểm bắt đầu hoặc kết thúc, nên ảnh không có hình đường đi.'
                : `Ảnh bỏ phần đường đi trong vòng ${hiddenRadius} m quanh hai điểm này.`}
          </ThemedText>
        </View>
        <Switch
          accessibilityLabel="Ẩn điểm bắt đầu và kết thúc"
          disabled={busy}
          value={endsHidden}
          onValueChange={setEndsHidden}
          trackColor={{ true: palette.accent }}
        />
      </View>
      {problem && <ProblemMessage problem={problem} />}
      <View style={screenStyles.bottom}>
        <Button busy={busy} label="Chia sẻ ảnh" onPress={() => void share()} />
      </View>
    </>
  );
}
