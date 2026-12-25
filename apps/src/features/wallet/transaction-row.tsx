import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';

import type { WalletTransaction } from './dto';

const numberFormat = new Intl.NumberFormat('vi-VN');
const dateTimeFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Ho_Chi_Minh',
});

function title({ reason, day, amount }: WalletTransaction) {
  switch (reason) {
    case 'daily_award':
      return day ? `Điểm đi bộ ngày ${day.split('-').reverse().join('/')}` : 'Điểm đi bộ';
    case 'redemption':
      return amount < 0 ? 'Đổi ưu đãi' : 'Hoàn điểm đổi ưu đãi';
    case 'adjustment':
      return 'Điều chỉnh điểm';
    default:
      return amount < 0 ? 'Trừ điểm' : 'Cộng điểm';
  }
}

export function TransactionRow({ transaction }: { transaction: WalletTransaction }) {
  const { amount, balance_after: balanceAfter, created_at: createdAt, status } = transaction;
  const time = dateTimeFormat.format(new Date(createdAt));
  const points = numberFormat.format(Math.abs(amount));
  const balance = numberFormat.format(balanceAfter);
  const completed = status === 'completed' ? 'Hoàn tất' : null;

  return (
    <View
      accessible
      accessibilityLabel={[
        title(transaction),
        `${amount < 0 ? 'Trừ' : 'Cộng'} ${points} điểm`,
        time,
        completed,
        `Số dư ${balance} điểm`,
      ].filter(Boolean).join(', ')}
      style={screenStyles.listRow}>
      <View style={screenStyles.flex}>
        <ThemedText type="smallBold">{title(transaction)}</ThemedText>
        <ThemedText type="caption" style={textStyles.secondary}>{completed ? `${time} · ${completed}` : time}</ThemedText>
      </View>
      <View style={screenStyles.rowEnd}>
        <ThemedText type="emphasis">{`${amount < 0 ? '−' : '+'}${points}`}</ThemedText>
        <ThemedText type="caption" style={textStyles.secondary}>{`Số dư ${balance}`}</ThemedText>
      </View>
    </View>
  );
}
