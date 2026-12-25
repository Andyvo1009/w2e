import { apiRequest } from '@/api/client';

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
  const query = [
    `limit=${limit}`,
    ...(category ? [`category=${category}`] : []),
    ...(cursor ? [`cursor=${encodeURIComponent(cursor)}`] : []),
  ].join('&');
  return apiRequest<VoucherPage>(`vouchers?${query}`, { accessToken, signal });
}

export function fetchVoucher(accessToken: string, id: string, signal?: AbortSignal) {
  return apiRequest<Voucher>(`vouchers/${encodeURIComponent(id)}`, { accessToken, signal });
}

export function fetchMyVouchers(accessToken: string, { cursor, limit, signal }: { cursor?: string; limit: number; signal?: AbortSignal }) {
  const query = [`limit=${limit}`, ...(cursor ? [`cursor=${encodeURIComponent(cursor)}`] : [])].join('&');
  return apiRequest<OwnedVoucherPage>(`redemptions?${query}`, { accessToken, signal });
}

export function fetchMyVoucher(accessToken: string, id: string, signal?: AbortSignal) {
  return apiRequest<OwnedVoucher>(`redemptions/${encodeURIComponent(id)}`, { accessToken, signal });
}

// `key` identifies one confirmed redemption. Sending the same request again returns the
// original redemption, so it is safe after a timeout or a lost response.
export function redeemVoucher(accessToken: string, voucherID: string, price: number, key: string) {
  return apiRequest<Redemption>('redemptions', {
    method: 'POST',
    accessToken,
    body: { voucher_id: voucherID, points_price: price, idempotency_key: key } satisfies RedemptionRequest,
  });
}
