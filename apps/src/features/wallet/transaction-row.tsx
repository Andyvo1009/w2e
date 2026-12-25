import { View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { textStyles } from '@/styles/components';
import { screenStyles } from '@/styles/screens';
import { walletStyles } from '@/styles/wallet';

import type { WalletTransaction } from './dto';

const numberFormat = new Intl.NumberFormat('vi-VN');
const timeZone = 'Asia/Ho_Chi_Minh';
const timeFormat = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone });
const dateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', timeZone });
const oldDateFormat = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone });
const yearFormat = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone });

// The year only matters for earlier years.
function formatDate(date: Date) {
  const sameYear = yearFormat.format(date) === yearFormat.format(new Date());
  // Without the year, vi-VN writes 26-12 instead of the usual 26/12.
  return sameYear ? dateFormat.format(date).replace('-', '/') : oldDateFormat.format(date);
}

function title({ reason, day, amount }: WalletTransaction) {
  switch (reason) {
    case 'daily_award':
      return day ? `Đi bộ ngày ${formatDate(new Date(`${day}T00:00:00+07:00`))}` : 'Điểm đi bộ';
    case 'challenge':
      return 'Thưởng thử thách';
    case 'redemption':
      return amount < 0 ? 'Đổi ưu đãi' : 'Hoàn điểm đổi ưu đãi';
    case 'adjustment':
      return 'Điều chỉnh điểm';
    default:
      return amount < 0 ? 'Trừ điểm' : 'Cộng điểm';
  }
}

export function TransactionRow({ transaction }: { transaction: WalletTransaction }) {
  const { amount, balance_after: balanceAfter, created_at: createdAt } = transaction;
  const created = new Date(createdAt);
  const time = `${formatDate(created)}, ${timeFormat.format(created)}`;
  const points = numberFormat.format(Math.abs(amount));

  return (
    <View
      accessible
      accessibilityLabel={[
        title(transaction),
        `${amount < 0 ? 'Trừ' : 'Cộng'} ${points} điểm`,
        time,
        `Số dư ${numberFormat.format(balanceAfter)} điểm`,
      ].join(', ')}
      style={walletStyles.transaction}>
      <View style={screenStyles.flex}>
        <ThemedText type="headline">{title(transaction)}</ThemedText>
        <ThemedText type="small" style={textStyles.secondary}>{time}</ThemedText>
      </View>
      <ThemedText type="headline">{`${amount < 0 ? '−' : '+'}${points} điểm`}</ThemedText>
    </View>
  );
}
