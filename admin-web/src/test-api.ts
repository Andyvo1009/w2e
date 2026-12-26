import { render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createElement } from 'react';
import { vi } from 'vitest';

import { App } from './app';
import type { Campaign } from './features/campaigns/dto';
import type { Challenge } from './features/challenges/dto';
import type { Hold } from './features/holds/dto';
import type { User } from './features/users/dto';
import * as navigation from './navigation';

type Answer = { status?: number; body?: unknown } | (() => Promise<never>);

/** A stand-in for the API. Answers are looked up by method and path, and can change. */
export function fakeAPI(answers: Record<string, Answer>) {
  const calls: { key: string; body: unknown }[] = [];
  const all: Record<string, Answer> = {
    'GET /me': { body: { id: 'op', email: 'ops@example.com', role: 'operator' } },
    ...answers,
  };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const key = `${init.method} ${url.replace('/api/v1/admin', '')}`;
    calls.push({ key, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
    const answer = all[key];
    if (typeof answer === 'function') return answer();
    if (!answer) throw new Error(`no answer for ${key}`);
    const status = answer.status ?? (answer.body === undefined ? 204 : 200);
    return new Response(status === 204 ? null : JSON.stringify(answer.body), { status });
  });
  return {
    answers: all,
    calls,
    count: (key: string) => calls.filter((call) => call.key === key).length,
    last: (key: string) => calls.findLast((call) => call.key === key)?.body,
  };
}

/** Opens an address, and records where the app leaves to instead of going there. */
export function open(path: string) {
  window.history.replaceState(null, '', path);
  const leaveTo = vi.spyOn(navigation, 'leaveTo').mockImplementation(() => {});
  return { user: userEvent.setup(), leaveTo, ...render(createElement(App)) };
}

export const campaign: Campaign = {
  id: 'c1',
  partner_id: 'p1',
  partner: 'Quán Mẫu',
  title: 'Giảm 30.000đ',
  description: '',
  category: 'coffee',
  points_price: 1000,
  terms: 'Một đồ uống',
  valid_days: 30,
  image_url: null,
  starts_at: '2026-12-01T01:00:00Z',
  ends_at: null,
  unit_cost_vnd: 20000,
  limit_per_user: 2,
  required_steps: 5000,
  active: false,
  status: 'off',
  codes_left: 3,
  codes_assigned: 1200,
};

export const challenge: Challenge = {
  id: 'h1',
  title: 'Tuần đi bộ',
  first_day: '2026-12-28',
  last_day: '2027-01-03',
  target_steps: 50000,
  reward_points: 200,
  active: false,
  status: 'off',
  started: false,
  rewarded_users: 0,
};

export const hold: Hold = {
  id: '5',
  user_id: 'u1',
  email: 'walker@example.com',
  date: '2026-12-21',
  steps: 60000,
  points: 100,
  reward_points: 200,
  flags: [{ id: '9', date: '2026-12-21', rule: 'high_volume', steps: 60000, review: null }],
  created_at: '2026-12-21T03:00:00Z',
  release_at: '2026-12-28T03:00:00Z',
  decision: null,
};

export const walker: User = {
  id: 'u1',
  email: 'walker@example.com',
  full_name: '<script>alert(1)</script>',
  role: 'customer',
  created_at: '2026-12-01T18:00:00Z',
  balance: 40,
  earning: { suspended: false, held_points: 0, under_review_points: 0, changes: [] },
  flags: [{ id: '7', date: '2026-12-20', rule: 'step_jump', steps: 5000, review: null }],
  transactions: [
    { id: '2', amount: -10, reason: 'redemption', reference: 'r1', balance_after: 40, created_at: '2026-12-20T03:00:00Z' },
    { id: '1', amount: 50, reason: 'daily_award', reference: '2026-12-20', balance_after: 50, created_at: '2026-12-20T02:00:00Z' },
  ],
  more_transactions: false,
  redemptions: [
    {
      id: 'r1',
      campaign_id: 'c1',
      title: 'Giảm 30.000đ',
      partner: 'Quán Mẫu',
      code: 'CODE-1',
      points_price: 10,
      redeemed_at: '2026-12-20T03:00:00Z',
      expires_at: '2027-01-19T03:00:00Z',
      expired: false,
    },
  ],
  more_redemptions: false,
  gps: {
    limits: { walk_speed_mps: 3, run_speed_mps: 6, rejected_share: 0.3, meters_per_step: 1.5 },
    recordings: [],
    more_recordings: false,
    days: [],
  },
};
