import { SymbolView } from 'expo-symbols';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { rewardStyles } from '@/styles/rewards';
import { screenStyles } from '@/styles/screens';
import { palette, size } from '@/styles/tokens';

import type { Voucher } from './dto';
import { formatDate, formatPoints } from './format';
import { Message } from './message';
import { RedeemAction } from './redeem-action';
import { type Redeem, useRedeem } from './use-redeem';
import { useVoucher } from './use-voucher';
import { VoucherImage } from './voucher-image';

type Props = { id: string; onBack: () => void; onRedeemed: (redemptionID: string) => void };

export function VoucherDetail({ id, onBack, onRedeemed }: Props) {
  const { state, retry, reload } = useVoucher(id);
  const redeem = useRedeem(id, { onRedeemed, onRefused: reload });

  return (
    <ScrollView contentContainerStyle={screenStyles.content}>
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
        <ThemedText accessibilityRole="header" type="emphasis" style={screenStyles.flex}>Chi tiết ưu đãi</ThemedText>
      </View>
      {state.status === 'loading' && (
        <View style={rewardStyles.centered}>
          <ActivityIndicator accessibilityLabel="Đang tải ưu đãi" color={palette.forest} />
        </View>
      )}
      {state.status === 'error' && (
        <Message alert title="Chưa thể tải ưu đãi" body="Hãy kiểm tra kết nối rồi thử lại." action="Thử lại" onPress={retry} />
      )}
      {state.status === 'gone' && (
        <Message title="Ưu đãi không còn hiệu lực" body="Hãy xem các ưu đãi khác nhé." action="Xem ưu đãi khác" onPress={onBack} />
      )}
      {state.status === 'ready' && <Details voucher={state.voucher} balance={state.balance} redeem={redeem} />}
    </ScrollView>
  );
}

function Details({ voucher, balance, redeem }: { voucher: Voucher; balance: number | null; redeem: Redeem }) {
  return (
    <>
      <VoucherImage voucher={voucher} style={rewardStyles.detailImage} />
      <View>
        <ThemedText type="title">{voucher.title}</ThemedText>
        <ThemedText type="smallBold">{voucher.partner}</ThemedText>
        {voucher.description !== '' && (
          <ThemedText type="small" style={textStyles.secondary}>{voucher.description}</ThemedText>
        )}
      </View>
      <View>
        <Fact label="Điểm cần đổi" value={formatPoints(voucher.points_price)} />
        {balance !== null && <Fact label="Điểm của bạn" value={formatPoints(balance)} />}
        {balance !== null && balance < voucher.points_price && (
          <Fact label="Còn thiếu" value={formatPoints(voucher.points_price - balance)} />
        )}
        <Fact label="Tình trạng" value={voucher.available ? 'Còn mã' : 'Tạm hết'} />
        {voucher.ends_at !== null && <Fact label="Đổi trước" value={formatDate(voucher.ends_at)} />}
        <Fact label="Hạn sử dụng" value={`${voucher.valid_days} ngày sau khi đổi`} />
      </View>
      {balance !== null && <PointsProgress balance={balance} price={voucher.points_price} />}
      <RedeemAction voucher={voucher} balance={balance} redeem={redeem} />
      <View>
        <ThemedText accessibilityRole="header" type="caption" style={[textStyles.secondary, textStyles.eyebrow]}>ĐIỀU KIỆN</ThemedText>
        <ThemedText type="small">{voucher.terms}</ThemedText>
      </View>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View accessible style={rewardStyles.fact}>
      <ThemedText style={textStyles.secondary}>{label}</ThemedText>
      <ThemedText style={rewardStyles.factValue}>{value}</ThemedText>
    </View>
  );
}

function PointsProgress({ balance, price }: { balance: number; price: number }) {
  const percent = Math.min(100, Math.floor((balance / price) * 100));

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Tiến độ đủ điểm"
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={screenStyles.progressTrack}>
      <View style={[screenStyles.progressFill, { width: `${percent}%` }]} />
    </View>
  );
}
