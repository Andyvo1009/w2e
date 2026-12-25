import { Alert, Pressable, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { controlStyles, textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import type { Voucher } from './dto';
import { formatPoints } from './format';
import type { Redeem, RedeemState } from './use-redeem';

const refusalText: Record<string, string> = {
  price_changed: 'Điểm cần đổi vừa thay đổi. Hãy xem lại trước khi đổi. Bạn chưa bị trừ điểm.',
  insufficient_points: 'Bạn chưa đủ điểm để đổi ưu đãi này. Bạn chưa bị trừ điểm.',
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
  const price = voucher.points_price;
  const unconfirmed = state.status === 'unconfirmed';
  const busy = state.status === 'sending' || state.status === 'redeemed';
  const short = balance !== null && balance < price;
  // An unconfirmed redemption may have taken the last code or the points, so it can always be retried.
  const disabled = busy || (!unconfirmed && (short || !voucher.available));
  const problem = problemText(state);

  const ask = () => Alert.alert(
    'Đổi ưu đãi này?',
    `Bạn sẽ dùng ${formatPoints(price)} để đổi “${voucher.title}”. Mã dùng được trong ${voucher.valid_days} ngày và không thể đổi lại thành điểm.`,
    [
      { text: 'Để sau', style: 'cancel' },
      { text: 'Đổi ngay', onPress: () => confirm(price) },
    ],
  );

  let label = 'Đổi ưu đãi';
  if (busy) label = 'Đang đổi…';
  else if (unconfirmed) label = 'Thử lại';
  else if (!voucher.available) label = 'Tạm hết mã';
  else if (short) label = 'Chưa đủ điểm';

  return (
    <View style={screenStyles.spaced}>
      {problem && <ThemedText accessibilityRole="alert" type="small" style={textStyles.error}>{problem}</ThemedText>}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled, busy }}
        disabled={disabled}
        onPress={unconfirmed ? retry : ask}
        style={({ pressed }) => [controlStyles.button, controlStyles.primary, disabled && controlStyles.disabled, pressed && controlStyles.pressed]}>
        <ThemedText type="smallBold" style={[controlStyles.buttonText, disabled && textStyles.secondary]}>{label}</ThemedText>
      </Pressable>
    </View>
  );
}
