import { expect, test } from 'vitest';

import { campaign } from '../../test-api';
import { inputsOf, newInputs, readDetails, type CampaignInputs } from './campaign-form';

function read(changes: Partial<CampaignInputs>) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ ...inputsOf(campaign), ...changes })) form.set(name, value);
  return readDetails(form);
}

test('a saved campaign reads back unchanged', () => {
  expect(read({})).toEqual({
    title: 'Giảm 30.000đ',
    description: '',
    category: 'coffee',
    points_price: 1000,
    terms: 'Một đồ uống',
    valid_days: 30,
    image_url: null,
    starts_at: '2026-12-01T08:00:00+07:00',
    ends_at: null,
    unit_cost_vnd: 20000,
    limit_per_user: 2,
    required_steps: 5000,
  });
});

test('empty optional inputs clear their value', () => {
  expect(read({ unit_cost_vnd: '', limit_per_user: ' ', required_steps: '', image_url: '' })).toMatchObject({
    unit_cost_vnd: null,
    limit_per_user: null,
    required_steps: null,
    image_url: null,
  });
});

test('a cost and steps can group their thousands', () => {
  expect(read({ unit_cost_vnd: '20.000' }).unit_cost_vnd).toBe(20000);
  expect(read({ required_steps: '50.000' }).required_steps).toBe(50000);
  expect(read({ unit_cost_vnd: '1,250,000' }).unit_cost_vnd).toBe(1250000);
});

test('numbers that cannot be read become ones the API refuses', () => {
  expect(
    read({ points_price: 'abc', valid_days: '1.5', unit_cost_vnd: '20 nghìn', limit_per_user: 'một', required_steps: '0,5k', starts_at: '' }),
  ).toMatchObject({ points_price: 0, valid_days: 0, unit_cost_vnd: -1, limit_per_user: 0, required_steps: 0, starts_at: null });
  expect(read({ points_price: '99999999999' }).points_price).toBe(0);
});

test('a new campaign suggests a start, 30 days and one redemption per user', () => {
  expect(newInputs(new Date('2026-12-24T18:30:00Z'))).toMatchObject({
    starts_at: '2026-12-25T01:30',
    valid_days: '30',
    limit_per_user: '1',
    required_steps: '',
  });
});
