import { apiRequest } from '@/api/client';

export const categories = ['coffee', 'food', 'lifestyle'] as const;
export type Category = (typeof categories)[number];

export type Voucher = {
  id: string;
  partner: string;
  title: string;
  description: string;
  // The API may add categories, so screens need a fallback for ones they don't know.
  category: Category | (string & {});
  points_price: number;
  terms: string;
  // Days a code stays usable after redemption.
  valid_days: number;
  image_url: string | null;
  ends_at: string | null;
  // False when every code has been handed out.
  available: boolean;
};

export type VoucherPage = {
  vouchers: Voucher[];
  next_cursor: string | null;
};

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

// A voucher the user redeemed. Only its owner can read it, and it stays readable
// after the campaign ends.
export type OwnedVoucher = {
  id: string;
  voucher: Pick<Voucher, 'id' | 'partner' | 'title' | 'category' | 'terms' | 'image_url'>;
  code: string;
  points_price: number;
  redeemed_at: string;
  expires_at: string;
  status: 'active' | 'expired' | (string & {});
};

export type OwnedVoucherPage = {
  redemptions: OwnedVoucher[];
  next_cursor: string | null;
};

export function fetchMyVouchers(accessToken: string, { cursor, limit, signal }: { cursor?: string; limit: number; signal?: AbortSignal }) {
  const query = [`limit=${limit}`, ...(cursor ? [`cursor=${encodeURIComponent(cursor)}`] : [])].join('&');
  return apiRequest<OwnedVoucherPage>(`redemptions?${query}`, { accessToken, signal });
}

export function fetchMyVoucher(accessToken: string, id: string, signal?: AbortSignal) {
  return apiRequest<OwnedVoucher>(`redemptions/${encodeURIComponent(id)}`, { accessToken, signal });
}

type Redemption = { id: string };

// `key` identifies one confirmed redemption. Sending the same request again returns the
// original redemption, so it is safe after a timeout or a lost response.
export function redeemVoucher(accessToken: string, voucherID: string, price: number, key: string) {
  return apiRequest<Redemption>('redemptions', {
    method: 'POST',
    accessToken,
    body: { voucher_id: voucherID, points_price: price, idempotency_key: key },
  });
}
