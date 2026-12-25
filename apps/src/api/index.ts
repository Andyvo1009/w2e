import type { StepReading, StepSource } from '@/features/activity/step-types';

import { apiRequest } from './client';

// Every API endpoint and its types live in this file. Screens and hooks import them from '@/api'.
export { ApiError, hasAPI } from './client';

// Account and sign-in

export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  daily_step_goal?: number | null;
};

export type ProfileUpdate = {
  full_name: string;
  daily_step_goal: number | null;
};

export type HealthConsent = {
  status: 'not_set' | 'granted' | 'denied' | 'revoked';
  policy_version: number | null;
  updated_at: string | null;
};

export type Session = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  user: AuthUser;
};

export function exchangeGoogleToken(idToken: string) {
  return apiRequest<Session>('auth/google', { method: 'POST', body: { id_token: idToken } });
}

export function requestPasswordCode(email: string) {
  return apiRequest<void>('auth/email/password/code', { method: 'POST', body: { email } });
}

export function setEmailPassword(email: string, code: string, password: string) {
  return apiRequest<void>('auth/email/password/reset', { method: 'POST', body: { email, code, password } });
}

export function exchangeEmailPassword(email: string, password: string) {
  return apiRequest<Session>('auth/email/password', { method: 'POST', body: { email, password } });
}

export function refreshSession(refreshToken: string) {
  return apiRequest<Session>('auth/refresh', { method: 'POST', body: { refresh_token: refreshToken } });
}

export function revokeSession(refreshToken: string) {
  return apiRequest<void>('auth/logout', { method: 'POST', body: { refresh_token: refreshToken } });
}

export function saveProfile(accessToken: string, profile: ProfileUpdate) {
  return apiRequest<AuthUser>('me', { method: 'PUT', body: profile, accessToken });
}

export function fetchHealthConsent(accessToken: string, signal: AbortSignal) {
  return apiRequest<HealthConsent>('me/health-consent', { accessToken, signal });
}

// Version 1 describes sharing step counts for goal progress and earning points.
export const healthConsentVersion = 1;

// Steps are read and synced only while the current consent version is granted.
export function allowsStepSharing(consent: HealthConsent) {
  return consent.status === 'granted' && consent.policy_version === healthConsentVersion;
}

export function saveHealthConsent(accessToken: string, granted: boolean) {
  const body = granted ? { granted, policy_version: healthConsentVersion } : { granted };
  return apiRequest<HealthConsent>('me/health-consent', { method: 'PUT', body, accessToken });
}

export function deleteCurrentAccount(accessToken: string) {
  return apiRequest<void>('me', { method: 'DELETE', accessToken });
}

// Steps and today's dashboard

export type DayTotal = {
  date: string;
  steps: number | null;
  // Points awarded for the day; null before its first award.
  points: number | null;
  synced_at: string | null;
};

// A day the API did not save. The other days in the sync still count.
export type RejectedDay = {
  date: string;
  // `counted_for_other_account`: this device already synced the day for another account.
  // `impossible_volume`: the total is over the daily limit.
  reason: string;
};

export function syncSteps(
  accessToken: string,
  { source, deviceID, readings }: { source: StepSource; deviceID: string; readings: StepReading[] },
  signal?: AbortSignal,
) {
  return apiRequest<{ days: DayTotal[]; rejected?: RejectedDay[] }>('health/sync', {
    method: 'POST',
    accessToken,
    signal,
    body: {
      source,
      device_id: deviceID,
      days: readings.map(({ date, steps, manualSteps, observedAt }) => ({
        date,
        steps,
        manual_steps: manualSteps ?? undefined,
        observed_at: observedAt.toISOString(),
      })),
    },
  });
}

export function fetchDashboard(accessToken: string, signal?: AbortSignal) {
  return apiRequest<DayTotal>('dashboard', { accessToken, signal });
}

// Wallet

export type WalletTransaction = {
  id: string;
  // The API may add values, so screens need a fallback for ones they don't know.
  kind: 'credit' | 'debit' | 'adjustment' | (string & {});
  reason: 'daily_award' | 'redemption' | 'adjustment' | (string & {});
  status: 'completed' | (string & {});
  // Negative when points leave the wallet.
  amount: number;
  balance_after: number;
  // Earning day of a daily award, YYYY-MM-DD in Asia/Ho_Chi_Minh.
  day: string | null;
  created_at: string;
};

export type TransactionPage = {
  transactions: WalletTransaction[];
  next_cursor: string | null;
};

export function fetchBalance(accessToken: string, signal?: AbortSignal) {
  return apiRequest<{ balance: number }>('wallet', { accessToken, signal });
}

export function fetchTransactions(accessToken: string, cursor: string | null, signal?: AbortSignal) {
  const query = cursor === null ? '' : `?cursor=${encodeURIComponent(cursor)}`;
  return apiRequest<TransactionPage>(`wallet/transactions${query}`, { accessToken, signal });
}

// Vouchers and redemptions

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
