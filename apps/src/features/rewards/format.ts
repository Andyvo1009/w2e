import type { OwnedVoucher, Voucher } from './dto';

const numberFormat = new Intl.NumberFormat('vi-VN');
const dateFormat = new Intl.DateTimeFormat('vi-VN', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Asia/Ho_Chi_Minh',
});

export function formatPoints(points: number) {
  return `${numberFormat.format(points)} điểm`;
}

export function formatSteps(steps: number) {
  return `${numberFormat.format(steps)} bước`;
}

export function formatDate(value: string) {
  return dateFormat.format(new Date(value));
}

export function limitReached(voucher: Voucher) {
  return voucher.limit_per_user !== null && voucher.redeemed_count >= voucher.limit_per_user;
}

// Steps the user still has to walk before the voucher can be redeemed. The API decides.
export function stepsToUnlock({ unlock }: Pick<Voucher, 'unlock'>) {
  return unlock ? Math.max(0, unlock.required_steps - unlock.steps) : 0;
}

export const categoryLabels: Record<string, string> = {
  coffee: 'Cà phê',
  food: 'Ăn uống',
  lifestyle: 'Đời sống',
};

export function expiryText(voucher: Pick<OwnedVoucher, 'expires_at' | 'status'>) {
  const date = formatDate(voucher.expires_at);
  return voucher.status === 'expired' ? `Hết hạn ngày ${date}` : `Dùng trước ${date}`;
}
