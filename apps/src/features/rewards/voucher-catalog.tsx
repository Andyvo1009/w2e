import { useRouter } from 'expo-router';
import { SymbolView } from 'expo-symbols';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';

import { useTabBarSpace } from '@/components/app-tabs';
import { TextAction } from '@/components/button';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { Segmented } from '@/components/segmented';
import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { rewardStyles } from '@/styles/rewards';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import { categories, type Category, type Voucher } from './dto';
import { categoryLabels, formatPoints, formatSteps, stepsToUnlock } from './format';
import { useVouchers } from './use-vouchers';
import { VoucherImage } from './voucher-image';

const filters: { value: Category | null; label: string }[] = [
  { value: null, label: 'Tất cả' },
  ...categories.map((category) => ({ value: category, label: categoryLabels[category] })),
];

export function VoucherCatalog() {
  const { state, category, choose, balance, refreshing, refresh, more, loadMore } = useVouchers();
  const paddingBottom = useTabBarSpace();
  const router = useRouter();
  const open = (id: string) => router.push({ pathname: '/explore/[id]', params: { id } });
  const vouchers = state.status === 'ready' ? state.catalog.vouchers : [];

  return (
    <FlatList
      data={vouchers}
      keyExtractor={(voucher) => voucher.id}
      contentContainerStyle={[screenStyles.content, screenStyles.list, { paddingBottom }]}
      renderItem={({ item, index }) => index === 0
        ? <VoucherHero voucher={item} onPress={() => open(item.id)} />
        : <VoucherRow voucher={item} first={index === 1} last={index === vouchers.length - 1} onPress={() => open(item.id)} />}
      onEndReached={more === 'idle' ? loadMore : undefined}
      onEndReachedThreshold={0.5}
      // Kept while loading, because adding or removing it builds the whole list again.
      refreshControl={state.status === 'unavailable'
        ? undefined
        : <RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={palette.accent} colors={[palette.accent]} />}
      ListHeaderComponentStyle={vouchers.length === 0 && screenStyles.emptyListHeader}
      ListHeaderComponent={
        <View style={[screenStyles.listHeader, screenStyles.spaced]}>
          <View style={screenStyles.spread}>
            <ThemedText accessibilityRole="header" type="title">Ưu đãi</ThemedText>
            {balance !== null && (
              <ThemedText accessibilityLabel={`Bạn có ${formatPoints(balance)}`} type="headline" style={textStyles.accent}>{formatPoints(balance)}</ThemedText>
            )}
          </View>
          <Segmented options={filters} selected={category} onSelect={choose} />
          {state.status === 'ready' && state.stale && (
            <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>
              Chưa thể cập nhật ưu đãi. Kéo xuống để thử lại.
            </ThemedText>
          )}
        </View>
      }
      ListEmptyComponent={
        state.status === 'loading' ? (
          <Loading label="Đang tải ưu đãi" />
        ) : state.status === 'error' ? (
          <Message alert title="Chưa thể tải ưu đãi" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" busy={refreshing} onPress={refresh} />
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
          <Loading label="Đang tải thêm ưu đãi" />
        ) : more === 'error' ? (
          <TextAction label="Chưa tải được thêm. Thử lại" onPress={loadMore} />
        ) : undefined
      }
    />
  );
}

// Why the voucher cannot be redeemed yet, whatever the balance.
function noteFor(voucher: Voucher) {
  if (!voucher.available) return 'Tạm hết mã';
  const steps = stepsToUnlock(voucher);
  return steps > 0 ? `Còn ${formatSteps(steps)}` : null;
}

function VoucherHero({ voucher, onPress }: { voucher: Voucher; onPress: () => void }) {
  const note = noteFor(voucher);
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={({ pressed }) => [rewardStyles.hero, pressed && controlStyles.pressed]}>
      <VoucherImage voucher={voucher} large style={rewardStyles.image} />
      <View style={screenStyles.heroShade} />
      <View style={rewardStyles.heroText}>
        <ThemedText type="value" numberOfLines={2} style={textStyles.onDark}>{voucher.title}</ThemedText>
        <View style={screenStyles.spread}>
          <ThemedText style={textStyles.onDark}>{voucher.partner}</ThemedText>
          <ThemedText type="headline" style={textStyles.onDark}>{formatPoints(voucher.points_price)}</ThemedText>
        </View>
      </View>
      {note !== null && (
        <View style={rewardStyles.note}>
          <ThemedText type="caption">{note}</ThemedText>
        </View>
      )}
    </Pressable>
  );
}

type VoucherRowProps = {
  voucher: Voucher;
  first: boolean;
  last: boolean;
  onPress: () => void;
  // Set when the row is one choice in a list instead of a link.
  selected?: boolean;
  disabled?: boolean;
};

export function VoucherRow({ voucher, first, last, onPress, selected, disabled }: VoucherRowProps) {
  const note = noteFor(voucher);
  return (
    <Pressable
      accessibilityRole={selected === undefined ? 'link' : 'radio'}
      accessibilityState={{ checked: selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [rewardStyles.row, first && rewardStyles.rowFirst, last && rewardStyles.rowLast, pressed && controlStyles.pressed]}>
      <VoucherImage voucher={voucher} style={screenStyles.thumbnail} />
      <View style={screenStyles.flex}>
        <ThemedText type="headline" numberOfLines={2}>{voucher.title}</ThemedText>
        <ThemedText type="small" numberOfLines={1} style={textStyles.secondary}>{voucher.partner}</ThemedText>
      </View>
      <View>
        <ThemedText type="small" style={[textStyles.secondary, textStyles.end]}>{formatPoints(voucher.points_price)}</ThemedText>
        {note !== null && <ThemedText type="caption" style={[textStyles.secondary, textStyles.end]}>{note}</ThemedText>}
      </View>
      {selected !== undefined && (
        <View style={rewardStyles.choice}>
          {selected && <SymbolView name={{ ios: 'checkmark', android: 'check', web: 'check' }} size={size.icon} tintColor={palette.accent} weight="semibold" />}
        </View>
      )}
      {!first && <View style={rewardStyles.rowDivider} />}
    </Pressable>
  );
}
