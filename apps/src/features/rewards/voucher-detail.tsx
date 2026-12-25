import { ScrollView, View } from 'react-native';

import { useTabBarSpace } from '@/components/app-tabs';
import { Fact } from '@/components/fact';
import { Loading } from '@/components/loading';
import { Message } from '@/components/message';
import { ProgressBar } from '@/components/progress-bar';
import { ThemedText } from '@/components/themed-text';
import { TitleBar } from '@/components/title-bar';
import { textStyles } from '@/styles/components';
import { rewardStyles } from '@/styles/rewards';
import { screenStyles } from '@/styles/screens';

import type { Unlock, Voucher } from './dto';
import { formatDate, formatPoints, formatSteps, limitReached } from './format';
import { RedeemAction } from './redeem-action';
import { type Redeem, useRedeem } from './use-redeem';
import { useVoucher } from './use-voucher';
import { VoucherImage } from './voucher-image';

type Props = { id: string; onBack: () => void; onRedeemed: (redemptionID: string) => void };

export function VoucherDetail({ id, onBack, onRedeemed }: Props) {
  const { state, retry, reload } = useVoucher(id);
  const redeem = useRedeem(id, { onRedeemed, onRefused: reload });
  const paddingBottom = useTabBarSpace();

  return (
    <ScrollView contentContainerStyle={[screenStyles.content, { paddingBottom }]}>
      <TitleBar title="Chi tiết ưu đãi" onBack={onBack} />
      {state.status === 'loading' && <Loading label="Đang tải ưu đãi" />}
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
      <VoucherImage voucher={voucher} large style={rewardStyles.detailImage} />
      <View style={screenStyles.tight}>
        <ThemedText accessibilityRole="header" type="title">{voucher.title}</ThemedText>
        <ThemedText type="headline">{voucher.partner}</ThemedText>
        {voucher.description !== '' && <ThemedText style={textStyles.secondary}>{voucher.description}</ThemedText>}
      </View>
      {balance !== null && !limitReached(voucher) && <Balance balance={balance} price={voucher.points_price} />}
      {voucher.unlock && !limitReached(voucher) && <UnlockProgress unlock={voucher.unlock} />}
      <View>
        <Fact label="Điểm cần đổi" value={formatPoints(voucher.points_price)} />
        {voucher.unlock && <Fact label="Số bước cần đi" value={formatSteps(voucher.unlock.required_steps)} />}
        {voucher.ends_at !== null && <Fact label="Đổi trước" value={formatDate(voucher.ends_at)} />}
        <Fact label="Hạn sử dụng" value={`${voucher.valid_days} ngày sau khi đổi`} />
        {voucher.limit_per_user !== null && <Fact label="Mỗi người được đổi" value={`${voucher.limit_per_user} lần`} />}
        {voucher.limit_per_user !== null && voucher.redeemed_count > 0 && <Fact label="Bạn đã đổi" value={`${voucher.redeemed_count} lần`} />}
      </View>
      <RedeemAction voucher={voucher} balance={balance} redeem={redeem} />
      <Terms text={voucher.terms} />
    </>
  );
}

function Balance({ balance, price }: { balance: number; price: number }) {
  return (
    <View style={screenStyles.tight}>
      <ProgressBar label="Tiến độ đủ điểm" value={balance} total={price} />
      <ThemedText type="small">
        {balance < price ? `Bạn có ${formatPoints(balance)}, còn thiếu ${formatPoints(price - balance)}` : `Bạn có ${formatPoints(balance)}, đã đủ để đổi`}
      </ThemedText>
    </View>
  );
}

function UnlockProgress({ unlock: { required_steps: required, steps, first_day: firstDay } }: { unlock: Unlock }) {
  const from = formatDate(`${firstDay}T00:00:00+07:00`);
  return (
    <View style={screenStyles.tight}>
      <ProgressBar label="Tiến độ mở khóa" value={steps} total={required} />
      <ThemedText type="small">
        {steps < required
          ? `Bạn đã đi ${formatSteps(steps)} từ ngày ${from}, còn thiếu ${formatSteps(required - steps)}`
          : `Bạn đã đi đủ ${formatSteps(required)} để mở khóa`}
      </ThemedText>
    </View>
  );
}

export function Terms({ text }: { text: string }) {
  return (
    <View style={screenStyles.tight}>
      <ThemedText accessibilityRole="header" type="smallBold" style={textStyles.secondary}>Điều kiện</ThemedText>
      <ThemedText type="small">{text}</ThemedText>
    </View>
  );
}
