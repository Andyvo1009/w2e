import { useRouter } from 'expo-router';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import { useTabBarSpace } from '@/components/app-tabs';
import { TextAction } from '@/components/button';
import { Chevron } from '@/components/chevron';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ThemedText } from '@/components/themed-text';
import { TitleBar } from '@/components/title-bar';
import { controlStyles, textStyles } from '@/styles/components';
import { rewardStyles } from '@/styles/rewards';
import { screenStyles } from '@/styles/screens';
import { palette } from '@/styles/tokens';

import type { OwnedVoucher } from './dto';
import { expiryText } from './format';
import { useMyVouchers } from './use-my-vouchers';
import { VoucherImage } from './voucher-image';

export function MyVouchers({ onBack, onBrowse }: { onBack: () => void; onBrowse: () => void }) {
  const { state, refreshing, refresh, more, loadMore } = useMyVouchers();
  const paddingBottom = useTabBarSpace();
  const vouchers = state.status === 'ready' ? state.list.vouchers : [];

  return (
    <FlatList
      data={vouchers}
      keyExtractor={(voucher) => voucher.id}
      renderItem={({ item }) => <OwnedRow voucher={item} />}
      contentContainerStyle={[screenStyles.content, screenStyles.spaced, { paddingBottom }]}
      onEndReached={more === 'idle' ? loadMore : undefined}
      onEndReachedThreshold={0.5}
      refreshControl={state.status === 'ready' || state.status === 'error'
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.accent} colors={[palette.accent]} />
        : undefined}
      ListHeaderComponent={
        <View style={screenStyles.spaced}>
          <TitleBar title="Voucher của tôi" onBack={onBack} />
          {state.status === 'ready' && state.stale && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
              Chưa thể cập nhật danh sách. Kéo xuống để thử lại.
            </ThemedText>
          )}
        </View>
      }
      ListEmptyComponent={
        state.status === 'loading' ? (
          <Loading label="Đang tải voucher của bạn" />
        ) : state.status === 'error' ? (
          <Message alert title="Chưa thể tải voucher của bạn" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" busy={refreshing} onPress={refresh} />
        ) : state.status === 'unavailable' ? (
          <Message title="Chưa có voucher" body="Máy chủ chưa được cấu hình." />
        ) : (
          <Message title="Bạn chưa đổi voucher nào" body="Mã bạn đổi bằng điểm sẽ được lưu ở đây." action="Xem ưu đãi" onPress={onBrowse} />
        )
      }
      ListFooterComponent={
        more === 'loading' ? (
          <Loading label="Đang tải thêm voucher" />
        ) : more === 'error' ? (
          <TextAction label="Chưa tải được thêm. Thử lại" onPress={loadMore} />
        ) : undefined
      }
    />
  );
}

function OwnedRow({ voucher }: { voucher: OwnedVoucher }) {
  const router = useRouter();
  const expired = voucher.status === 'expired';
  const muted = expired && textStyles.secondary;

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${voucher.voucher.title}, ${voucher.voucher.partner}. ${expiryText(voucher)}`}
      onPress={() => router.push({ pathname: '/wallet/my-vouchers/[id]', params: { id: voucher.id } })}
      style={({ pressed }) => [rewardStyles.owned, pressed && controlStyles.pressed]}>
      <VoucherImage voucher={voucher.voucher} style={[screenStyles.thumbnail, expired && rewardStyles.expired]} />
      <View style={screenStyles.flex}>
        <ThemedText type="headline" numberOfLines={2} style={muted}>{voucher.voucher.title}</ThemedText>
        <ThemedText type="small" numberOfLines={1} style={textStyles.secondary}>{voucher.voucher.partner}</ThemedText>
        <ThemedText type="caption" style={muted}>{expiryText(voucher)}</ThemedText>
      </View>
      <Chevron />
    </Pressable>
  );
}
