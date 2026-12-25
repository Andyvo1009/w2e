import { api } from '@/api/client';

import type {
  Category,
  OwnedVoucher,
  OwnedVoucherPage,
  Redemption,
  RedemptionRequest,
  Voucher,
  VoucherPage,
} from './dto';

type ListOptions = { category: Category | null; cursor?: string; limit: number; signal?: AbortSignal };

export function fetchVouchers(accessToken: string, { category, cursor, limit, signal }: ListOptions) {
  return api.get<VoucherPage>('vouchers', { accessToken, signal, query: { limit, category, cursor } });
}

export function fetchVoucher(accessToken: string, id: string, signal?: AbortSignal) {
  return api.get<Voucher>(`vouchers/${encodeURIComponent(id)}`, { accessToken, signal });
}

export function fetchMyVouchers(accessToken: string, { cursor, limit, signal }: { cursor?: string; limit: number; signal?: AbortSignal }) {
  return api.get<OwnedVoucherPage>('redemptions', { accessToken, signal, query: { limit, cursor } });
}

export function fetchMyVoucher(accessToken: string, id: string, signal?: AbortSignal) {
  return api.get<OwnedVoucher>(`redemptions/${encodeURIComponent(id)}`, { accessToken, signal });
}

// `key` identifies one confirmed redemption. Sending the same request again returns the
// original redemption, so it is safe after a timeout or a lost response.
export function redeemVoucher(accessToken: string, voucherID: string, price: number, key: string) {
  return api.post<Redemption, RedemptionRequest>(
    'redemptions',
    { voucher_id: voucherID, points_price: price, idempotency_key: key },
    { accessToken },
  );
}
