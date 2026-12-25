import { useState } from 'react';
import { View } from 'react-native';

import { Button } from '@/components/button';
import { Fact } from '@/components/fact';
import { haptics } from '@/components/haptics';
import { Sheet } from '@/components/sheet';
import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import type { Voucher } from './dto';
import { formatPoints, formatSteps, limitReached, stepsToUnlock } from './format';
import type { Redeem, RedeemState } from './use-redeem';
import { useIsRewardGoal } from './use-reward-goal';
import { VoucherImage } from './voucher-image';

const refusalText: Record<string, string> = {
  price_changed: 'Điểm cần đổi vừa thay đổi. Hãy xem lại trước khi đổi. Bạn chưa bị trừ điểm.',
  insufficient_points: 'Bạn chưa đủ điểm để đổi ưu đãi này. Bạn chưa bị trừ điểm.',
  redemption_limit_reached: 'Bạn đã đổi hết số lần cho phép của ưu đãi này. Bạn chưa bị trừ điểm.',
  steps_required: 'Bạn chưa đi đủ số bước để mở khóa ưu đãi này. Bạn chưa bị trừ điểm.',
  sold_out: 'Ưu đãi vừa hết mã. Bạn chưa bị trừ điểm.',
};

function problemText(state: RedeemState) {
  if (state.status === 'refused') return refusalText[state.code ?? ''] ?? 'Chưa thể đổi ưu đãi. Bạn chưa bị trừ điểm.';
  if (state.status !== 'unconfirmed') return null;
  return state.tooFast
    ? 'Bạn thao tác quá nhanh. Hãy đợi một phút rồi thử lại.'
    : 'Chưa xác nhận được kết quả đổi ưu đãi. Hãy thử lại, bạn sẽ không bị trừ điểm hai lần.';
}

export function RedeemAction({ voucher, balance, redeem }: { voucher: Voucher; balance: number | null; redeem: Redeem }) {
  const { state, confirm, retry } = redeem;
  const [confirming, setConfirming] = useState(false);
  const price = voucher.points_price;
  const busy = state.status === 'sending' || state.status === 'redeemed';
  const problem = problemText(state);
  const limited = limitReached(voucher);
  const short = balance !== null && balance < price;
  const missingSteps = stepsToUnlock(voucher);
  const locked = !limited && voucher.available && missingSteps > 0;

  let action;
  if (busy) action = <Button busy label="Đang đổi…" />;
  // An unconfirmed redemption may have taken the last code or the points, so it can always be retried.
  else if (state.status === 'unconfirmed') action = <Button label="Thử lại" onPress={retry} />;
  else if (limited) action = <Button disabled label="Đã hết lượt đổi" />;
  else if (!voucher.available) action = <Button disabled label="Tạm hết mã" />;
  else if (locked) {
    action = (
      <>
        <Button disabled label="Chưa mở khóa" />
        {short && <GoalButton voucherID={voucher.id} />}
      </>
    );
  } else if (short) action = <GoalButton voucherID={voucher.id} />;
  else action = <Button label="Đổi ưu đãi" onPress={() => setConfirming(true)} />;

  return (
    <View style={screenStyles.spaced}>
      {problem && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{problem}</ThemedText>}
      {limited && !busy && !problem && (
        <ThemedText type="small" style={textStyles.secondary}>Bạn đã đổi hết số lần cho phép của ưu đãi này.</ThemedText>
      )}
      {locked && !busy && !problem && (
        <ThemedText type="small" style={textStyles.secondary}>
          {`Đi thêm ${formatSteps(missingSteps)} để mở khóa. Khi đổi, bạn vẫn cần ${formatPoints(price)}.`}
        </ThemedText>
      )}
      {action}
      <Sheet
        visible={confirming}
        title="Xác nhận đổi voucher"
        subtitle="Điểm sẽ được trừ ngay sau khi bạn xác nhận."
        onClose={() => setConfirming(false)}>
        <Confirmation voucher={voucher} balance={balance} />
        <View style={screenStyles.tight}>
          <Button
            label="Xác nhận đổi"
            onPress={() => {
              setConfirming(false);
              confirm(price);
            }}
          />
          <Button variant="plain" label="Hủy" onPress={() => setConfirming(false)} />
        </View>
      </Sheet>
    </View>
  );
}

function Confirmation({ voucher, balance }: { voucher: Voucher; balance: number | null }) {
  const price = voucher.points_price;

  return (
    <>
      <View style={[screenStyles.card, screenStyles.spaced]}>
        <View style={screenStyles.row}>
          <VoucherImage voucher={voucher} style={screenStyles.thumbnail} />
          <View style={screenStyles.flex}>
            <ThemedText type="headline">{voucher.title}</ThemedText>
            <ThemedText type="small" style={textStyles.secondary}>{voucher.partner}</ThemedText>
          </View>
        </View>
        <View style={screenStyles.divider} />
        <Fact compact label="Điểm đổi" value={formatPoints(price)} />
        {balance !== null && (
          <>
            <Fact compact label="Điểm hiện có" value={formatPoints(balance)} />
            <Fact compact label="Điểm còn lại" value={formatPoints(balance - price)} />
          </>
        )}
      </View>
      <ThemedText type="small" style={textStyles.secondary}>
        {`Mã dùng được trong ${voucher.valid_days} ngày và không thể đổi lại thành điểm.`}
      </ThemedText>
    </>
  );
}

// Offered while the user has too few points: Hôm nay then shows how many are missing.
function GoalButton({ voucherID }: { voucherID: string }) {
  const { chosen, choose } = useIsRewardGoal(voucherID);
  const [failed, setFailed] = useState(false);

  const change = (next: boolean) => {
    setFailed(false);
    choose(next).catch(() => {
      setFailed(true);
      haptics.failed();
    });
  };

  return (
    <>
      {failed && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>Chưa thể lưu mục tiêu. Hãy thử lại.</ThemedText>}
      {chosen ? (
        <>
          <ThemedText accessibilityLiveRegion="polite" type="small" style={[textStyles.center, textStyles.secondary]}>
            Đang theo dõi trên màn hình Hôm nay.
          </ThemedText>
          <Button variant="secondary" label="Bỏ mục tiêu" onPress={() => change(false)} />
        </>
      ) : (
        <Button disabled={chosen === null} label="Chọn làm mục tiêu" onPress={() => change(true)} />
      )}
    </>
  );
}
