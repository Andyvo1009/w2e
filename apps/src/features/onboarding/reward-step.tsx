import { type ReactElement, useState } from 'react';
import { FlatList, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, TextAction } from '@/components/button';
import { haptics } from '@/components/haptics';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/features/auth/session-context';
import { writeRewardGoal } from '@/features/rewards/reward-goal-store';
import { useVouchers } from '@/features/rewards/use-vouchers';
import { VoucherRow } from '@/features/rewards/voucher-catalog';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

type Props = {
  userID: string;
  header: ReactElement;
  // Kept by the caller, so the choice survives going back a step.
  selected: string | null;
  onSelect: (voucherID: string) => void;
  pending: boolean;
  setPending: (pending: boolean) => void;
};

// The last step. Choosing a voucher or skipping finishes the setup, and the app then shows Hôm nay.
export function RewardStep({ userID, header, selected, onSelect, pending, setPending }: Props) {
  const { completeOnboarding } = useAuth();
  const { state, refreshing, refresh, more, loadMore } = useVouchers();
  const [error, setError] = useState('');
  const vouchers = state.status === 'ready' ? state.catalog.vouchers : [];

  async function finish(voucherID: string | null) {
    setPending(true);
    setError('');
    try {
      // Saved first, because Hôm nay reads it as soon as the setup is complete. Skipping clears
      // a choice that an earlier attempt saved without finishing.
      if (selected !== null) await writeRewardGoal(userID, voucherID);
      await completeOnboarding();
    } catch {
      haptics.failed();
      setError('Chưa thể hoàn tất. Hãy kiểm tra kết nối rồi thử lại.');
    } finally {
      setPending(false);
    }
  }

  return (
    <SafeAreaView style={screenStyles.screen}>
      <FlatList
        data={vouchers}
        extraData={[selected, pending]}
        keyExtractor={(voucher) => voucher.id}
        style={screenStyles.flex}
        contentContainerStyle={[screenStyles.content, screenStyles.list]}
        renderItem={({ item, index }) => (
          <VoucherRow
            voucher={item}
            first={index === 0}
            last={index === vouchers.length - 1}
            selected={item.id === selected}
            disabled={pending}
            onPress={() => onSelect(item.id)}
          />
        )}
        onEndReached={more === 'idle' ? loadMore : undefined}
        onEndReachedThreshold={0.5}
        ListHeaderComponent={<View style={screenStyles.listHeader}>{header}</View>}
        ListEmptyComponent={
          state.status === 'loading' ? (
            <Loading label="Đang tải ưu đãi" />
          ) : state.status === 'error' ? (
            <Message alert title="Chưa thể tải ưu đãi" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" busy={refreshing} onPress={refresh} />
          ) : (
            <Message title="Chưa có ưu đãi" body="Bạn có thể chọn sau trong mục Ưu đãi." />
          )
        }
        ListFooterComponent={
          more === 'loading' ? (
            <Loading label="Đang tải thêm ưu đãi" />
          ) : more === 'error' ? (
            <TextAction label="Chưa tải được thêm. Thử lại" onPress={loadMore} />
          ) : undefined
        }
      />
      <View style={[screenStyles.footer, screenStyles.actions]}>
        {error !== '' && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{error}</ThemedText>}
        <Button label={pending ? 'Đang hoàn tất…' : 'Chọn ưu đãi này'} busy={pending} disabled={selected === null} onPress={() => void finish(selected)} />
        <Button variant="plain" label="Để sau" disabled={pending} onPress={() => void finish(null)} />
      </View>
    </SafeAreaView>
  );
}
