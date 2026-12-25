import { api } from '@/api/client';

import type {
  OwnedVoucher,
  OwnedVoucherPage,
  OwnedVoucherQuery,
  Redemption,
  RedemptionRequest,
  Voucher,
  VoucherPage,
  VoucherQuery,
} from './dto';

export function fetchVouchers(query: VoucherQuery, signal?: AbortSignal) {
  return api.get<VoucherPage, VoucherQuery>('vouchers', signal, query);
}

export function fetchVoucher(id: string, signal?: AbortSignal) {
  return api.get<Voucher>(['vouchers', id], signal);
}

export function fetchMyVouchers(query: OwnedVoucherQuery, signal?: AbortSignal) {
  return api.get<OwnedVoucherPage, OwnedVoucherQuery>('redemptions', signal, query);
}

export function fetchMyVoucher(id: string, signal?: AbortSignal) {
  return api.get<OwnedVoucher>(['redemptions', id], signal);
}

// `key` identifies one confirmed redemption. Sending the same request again returns the
// original redemption, so it is safe after a timeout or a lost response.
export function redeemVoucher(voucherID: string, price: number, key: string) {
  return api.post<Redemption, RedemptionRequest>('redemptions', {
    voucher_id: voucherID,
    points_price: price,
    idempotency_key: key,
  });
}
