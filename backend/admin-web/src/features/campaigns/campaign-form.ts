import { fromInputTime, toInputTime } from '../../format';
import type { Campaign, CampaignDetails } from './dto';

/** The text in each input. */
export type CampaignInputs = Record<keyof CampaignDetails, string>;

export function inputsOf(campaign: Campaign): CampaignInputs {
  const optional = (value: number | null) => (value === null ? '' : String(value));
  return {
    title: campaign.title,
    description: campaign.description,
    category: campaign.category,
    points_price: String(campaign.points_price),
    terms: campaign.terms,
    valid_days: String(campaign.valid_days),
    image_url: campaign.image_url ?? '',
    starts_at: campaign.starts_at ? toInputTime(campaign.starts_at) : '',
    ends_at: campaign.ends_at ? toInputTime(campaign.ends_at) : '',
    unit_cost_vnd: optional(campaign.unit_cost_vnd),
    limit_per_user: optional(campaign.limit_per_user),
    required_steps: optional(campaign.required_steps),
  };
}

export const newInputs = (now: Date): CampaignInputs => ({
  title: '',
  description: '',
  category: '',
  points_price: '',
  terms: '',
  valid_days: '30',
  image_url: '',
  starts_at: toInputTime(now),
  ends_at: '',
  unit_cost_vnd: '',
  limit_per_user: '1',
  required_steps: '',
});

/**
 * Reads the form. A number it cannot read becomes one the API refuses, so the API
 * lists everything to fix at once.
 */
export function readDetails(form: FormData): CampaignDetails {
  const text = (name: keyof CampaignDetails) => String(form.get(name) ?? '').trim();
  const optional = <T>(name: keyof CampaignDetails, read: (value: string) => T) => (text(name) ? read(text(name)) : null);
  return {
    title: text('title'),
    description: text('description'),
    category: text('category'),
    points_price: readWhole(text('points_price')) ?? 0,
    terms: text('terms'),
    valid_days: readWhole(text('valid_days')) ?? 0,
    image_url: optional('image_url', (value) => value),
    starts_at: optional('starts_at', fromInputTime),
    ends_at: optional('ends_at', fromInputTime),
    // Dots and commas group thousands, as operators often type them.
    unit_cost_vnd: optional('unit_cost_vnd', (value) => readWhole(value.replace(/[., ]/g, '')) ?? -1),
    required_steps: optional('required_steps', (value) => readWhole(value.replace(/[., ]/g, '')) ?? 0),
    limit_per_user: optional('limit_per_user', (value) => readWhole(value) ?? 0),
  };
}

const MAX_WHOLE = 2 ** 31 - 1; // the API's largest number of points or days

function readWhole(text: string): number | null {
  return /^\d+$/.test(text) && Number(text) <= MAX_WHOLE ? Number(text) : null;
}

/** What each input needs, by the name the API gives a refused field. */
export const fieldErrors: Record<string, string> = {
  partner_id: 'Chọn một đối tác.',
  title: 'Nhập tên ưu đãi, tối đa 100 ký tự.',
  description: 'Mô tả tối đa 500 ký tự.',
  category: 'Chọn một danh mục.',
  points_price: 'Nhập số nguyên từ 1 đến 1.000.000.',
  terms: 'Nhập điều kiện sử dụng, tối đa 2.000 ký tự.',
  valid_days: 'Nhập số ngày từ 1 đến 3.650.',
  image_url: 'Nhập địa chỉ ảnh bắt đầu bằng https://.',
  starts_at: 'Nhập ngày giờ bắt đầu hợp lệ.',
  ends_at: 'Ngày kết thúc phải sau ngày bắt đầu.',
  unit_cost_vnd: 'Nhập số nguyên từ 0 đến 100.000.000, hoặc để trống.',
  limit_per_user: 'Nhập số nguyên từ 1 đến 1.000, hoặc để trống.',
  required_steps: 'Nhập số nguyên từ 1 đến 10.000.000, hoặc để trống.',
};
