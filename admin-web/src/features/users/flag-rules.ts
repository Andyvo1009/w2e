import { formatPerStep, formatShare, formatSpeed } from '../../format';
import type { Flag } from './dto';

const rules: Record<string, string> = {
  impossible_volume: 'Số bước không thể đạt',
  high_volume: 'Số bước rất cao',
  high_rate: 'Tăng bước quá nhanh',
  step_jump: 'Số bước tăng đột ngột',
  gps_speed: 'GPS: nhanh hơn đi bộ, chạy bộ',
  gps_errors: 'GPS: nhiều điểm lỗi',
  gps_distance: 'GPS: quãng đường vượt số bước',
};

export const ruleName = (rule: string) => rules[rule] ?? rule;

/** What a GPS rule measured, or nothing for a step rule. */
export function measured(flag: Flag): string {
  if (flag.measured === undefined) return '';
  switch (flag.rule) {
    case 'gps_speed':
      return formatSpeed(flag.measured);
    case 'gps_errors':
      return `${formatShare(flag.measured)} điểm lỗi`;
    case 'gps_distance':
      return formatPerStep(flag.measured);
    default:
      return '';
  }
}
