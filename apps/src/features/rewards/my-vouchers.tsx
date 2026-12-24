import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import type { OwnedVoucher } from './api';
import { expiryText } from './format';
import { Message } from './message';
import { rewardStyles } from './styles';
import { useMyVouchers } from './use-my-vouchers';
import { VoucherImage } from './voucher-image';

export function MyVouchers({ onBack, onBrowse }: { onBack: () => void; onBrowse: () => void }) {
  const { state, refreshing, refresh, more, loadMore } = useMyVouchers();
  const vouchers = state.status === 'ready' ? state.list.vouchers : [];

  return (
    <FlatList
      data={vouchers}
      keyExtractor={(voucher) => voucher.id}
      renderItem={({ item }) => <OwnedRow voucher={item} />}
      contentContainerStyle={screenStyles.content}
      onEndReached={more === 'idle' ? loadMore : undefined}
      onEndReachedThreshold={0.5}
      refreshControl={state.status === 'ready' || state.status === 'error'
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.forest} />
        : undefined}
      ListHeaderComponent={
        <View style={rewardStyles.header}>
          <View style={rewardStyles.titleBar}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              onPress={onBack}
              style={({ pressed }) => [controlStyles.back, pressed && controlStyles.pressed]}>
              <SymbolView
                name={{ ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' }}
                size={size.tabIcon}
                tintColor={palette.forest}
              />
            </Pressable>
            <ThemedText accessibilityRole="header" type="emphasis" style={rewardStyles.titleBarText}>Ưu đãi của tôi</ThemedText>
          </View>
          {state.status === 'ready' && state.stale && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
              Chưa thể cập nhật danh sách. Kéo xuống để thử lại.
            </ThemedText>
          )}
        </View>
      }
      ListEmptyComponent={
        state.status === 'loading' ? (
          <View style={rewardStyles.centered}>
            <ActivityIndicator accessibilityLabel="Đang tải ưu đãi của bạn" color={palette.forest} />
          </View>
        ) : state.status === 'error' ? (
          <Message alert title="Chưa thể tải ưu đãi của bạn" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" onPress={refresh} />
        ) : state.status === 'unavailable' ? (
          <Message title="Chưa có ưu đãi" body="Máy chủ chưa được cấu hình." />
        ) : (
          <Message
            title="Bạn chưa đổi ưu đãi nào"
            body="Mã ưu đãi bạn đổi bằng điểm sẽ được lưu ở đây."
            action="Khám phá ưu đãi"
            onPress={onBrowse}
          />
        )
      }
      ListFooterComponent={
        more === 'loading' ? (
          <View style={rewardStyles.centered}>
            <ActivityIndicator accessibilityLabel="Đang tải thêm ưu đãi" color={palette.forest} />
          </View>
        ) : more === 'error' ? (
          <Pressable accessibilityRole="button" onPress={loadMore} style={({ pressed }) => [controlStyles.textAction, pressed && controlStyles.pressed]}>
            <ThemedText type="smallBold">Chưa tải được thêm. Thử lại</ThemedText>
          </Pressable>
        ) : undefined
      }
    />
  );
}

function OwnedRow({ voucher }: { voucher: OwnedVoucher }) {
  const router = useRouter();
  const expired = voucher.status === 'expired';

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${voucher.voucher.title}, ${voucher.voucher.partner}. ${expiryText(voucher)}`}
      onPress={() => router.push({ pathname: '/explore/my-vouchers/[id]', params: { id: voucher.id } })}
      style={({ pressed }) => [rewardStyles.ownedRow, pressed && controlStyles.pressed]}>
      <VoucherImage voucher={voucher.voucher} style={[rewardStyles.ownedThumb, expired && rewardStyles.expired]} />
      <View style={rewardStyles.ownedText}>
        <ThemedText numberOfLines={2} style={[rewardStyles.tileTitle, expired && textStyles.secondary]}>{voucher.voucher.title}</ThemedText>
        <ThemedText type="caption" numberOfLines={1} style={textStyles.secondary}>{voucher.voucher.partner}</ThemedText>
        <ThemedText type="caption" style={expired ? textStyles.secondary : undefined}>{expiryText(voucher)}</ThemedText>
      </View>
      <SymbolView
        name={{ ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' }}
        size={size.tabIcon}
        tintColor={palette.secondaryText}
      />
    </Pressable>
  );
}
