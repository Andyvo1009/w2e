import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { rewardStyles } from '@/styles/rewards';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { categories, type Category, type Voucher } from './dto';
import { categoryLabels, formatPoints } from './format';
import { Message } from './message';
import { useVouchers } from './use-vouchers';
import { VoucherImage } from './voucher-image';

export function VoucherCatalog() {
  const { state, category, choose, balance, refreshing, refresh, more, loadMore } = useVouchers();
  const vouchers = state.status === 'ready' ? state.catalog.vouchers : [];
  // A blank cell keeps the last voucher at half width when the count is odd.
  const cells: (Voucher | null)[] = vouchers.length % 2 === 1 ? [...vouchers, null] : vouchers;

  return (
    <FlatList
      data={cells}
      keyExtractor={(voucher) => voucher?.id ?? 'blank'}
      numColumns={2}
      columnWrapperStyle={screenStyles.spaced}
      contentContainerStyle={screenStyles.content}
      renderItem={({ item }) => item ? <VoucherTile voucher={item} /> : <View style={rewardStyles.tile} />}
      onEndReached={more === 'idle' ? loadMore : undefined}
      onEndReachedThreshold={0.5}
      refreshControl={state.status === 'ready' || state.status === 'error'
        ? <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.forest} />
        : undefined}
      ListHeaderComponent={
        <View style={rewardStyles.header}>
          <View>
            <View style={rewardStyles.heading}>
              <ThemedText accessibilityRole="header" type="title">Khám phá</ThemedText>
              {balance !== null && (
                <View accessible accessibilityLabel={`Bạn có ${formatPoints(balance)}`} style={rewardStyles.balance}>
                  <ThemedText type="smallBold">{formatPoints(balance)}</ThemedText>
                </View>
              )}
            </View>
            <ThemedText type="small" style={textStyles.secondary}>Ưu đãi cà phê, ăn uống và đời sống quanh bạn</ThemedText>
          </View>
          <MyVouchersLink />
          <CategoryFilter selected={category} onSelect={choose} />
          {state.status === 'ready' && state.stale && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
              Chưa thể cập nhật ưu đãi. Kéo xuống để thử lại.
            </ThemedText>
          )}
        </View>
      }
      ListEmptyComponent={
        state.status === 'loading' ? (
          <View style={rewardStyles.centered}>
            <ActivityIndicator accessibilityLabel="Đang tải ưu đãi" color={palette.forest} />
          </View>
        ) : state.status === 'error' ? (
          <Message alert title="Chưa thể tải ưu đãi" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" onPress={refresh} />
        ) : state.status === 'unavailable' ? (
          <Message title="Chưa có ưu đãi" body="Máy chủ chưa được cấu hình." />
        ) : (
          <Message
            title={category ? 'Chưa có ưu đãi trong mục này' : 'Chưa có ưu đãi'}
            body="Hãy tiếp tục tích điểm và quay lại sau nhé."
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

function CategoryFilter({ selected, onSelect }: { selected: Category | null; onSelect: (category: Category | null) => void }) {
  return (
    <View style={rewardStyles.chips}>
      {[null, ...categories].map((category) => (
        <Pressable
          key={category ?? 'all'}
          accessibilityRole="button"
          accessibilityState={{ selected: category === selected }}
          onPress={() => onSelect(category)}
          style={({ pressed }) => [rewardStyles.chip, category === selected && rewardStyles.chipSelected, pressed && controlStyles.pressed]}>
          <ThemedText type="smallBold" style={category === selected && textStyles.onForest}>
            {category ? categoryLabels[category] : 'Tất cả'}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

function VoucherTile({ voucher }: { voucher: Voucher }) {
  const router = useRouter();
  const label = categoryLabels[voucher.category];

  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/explore/[id]', params: { id: voucher.id } })}
      style={({ pressed }) => [rewardStyles.tile, pressed && controlStyles.pressed]}>
      <View>
        <VoucherImage voucher={voucher} style={rewardStyles.tileImage} />
        {!voucher.available && (
          <View style={rewardStyles.soldOut}>
            <ThemedText type="caption">Tạm hết</ThemedText>
          </View>
        )}
      </View>
      <ThemedText numberOfLines={2} style={rewardStyles.tileTitle}>{voucher.title}</ThemedText>
      <ThemedText type="caption" numberOfLines={2} style={textStyles.secondary}>
        {label ? `${label} · ${voucher.partner}` : voucher.partner}
      </ThemedText>
      <ThemedText type="smallBold">{formatPoints(voucher.points_price)}</ThemedText>
    </Pressable>
  );
}

function MyVouchersLink() {
  const router = useRouter();

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityHint="Xem mã ưu đãi bạn đã đổi"
      onPress={() => router.push('/explore/my-vouchers')}
      style={({ pressed }) => [rewardStyles.link, pressed && controlStyles.pressed]}>
      <SymbolView name={{ ios: 'ticket', android: 'local_activity', web: 'local_activity' }} size={size.tabIcon} tintColor={palette.forest} />
      <ThemedText type="smallBold">Ưu đãi của tôi</ThemedText>
    </Pressable>
  );
}
