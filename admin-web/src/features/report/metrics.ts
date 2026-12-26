import { formatAverage, formatCount, formatPart, formatVND } from '../../format';
import type { Report } from './dto';

export interface Metric {
  label: string;
  value: string;
  detail?: string;
  /** The part of a whole that the value is, from 0 to 1, when a bar can show it. */
  share?: number;
}

const shareOf = (part: number, total: number) => (total === 0 ? 0 : part / total);

/** The report's sections, ready to show. */
export function metricsOf(report: Report): Record<'funnel' | 'retention' | 'activity' | 'cost', Metric[]> {
  const step = (label: string, count: number) => ({
    label,
    value: formatCount(count),
    detail: formatPart(count, report.signups),
    share: shareOf(count, report.signups),
  });
  const retention = (label: string, { retained, eligible }: Report['d1']) => ({
    label,
    value: `${formatCount(retained)} / ${formatCount(eligible)}`,
    detail: formatPart(retained, eligible),
    share: shareOf(retained, eligible),
  });
  const costPer = (label: string, count: number) => ({
    label,
    value: count === 0 ? '—' : `${formatAverage(report.reward_cost_vnd, count)} ₫`,
  });
  return {
    funnel: [
      { label: 'Đăng ký', value: formatCount(report.signups) },
      step('Đồng ý chia sẻ dữ liệu sức khỏe', report.consented),
      step('Đã đồng bộ bước chân', report.synced),
      step('Có điểm', report.earners),
      step('Đã đổi ưu đãi', report.redeemers),
    ],
    retention: [retention('Quay lại ngày 1 (D1)', report.d1), retention('Quay lại ngày 7 (D7)', report.d7)],
    activity: [
      {
        label: 'Bước hợp lệ trung bình mỗi ngày',
        value: formatAverage(report.accepted_steps, report.award_days),
        detail: `${formatCount(report.award_days)} ngày có điểm`,
      },
      { label: 'Điểm đã trao', value: formatCount(report.points_awarded) },
      {
        label: 'Điểm đã dùng',
        value: formatCount(report.points_spent),
        detail: `${formatCount(report.redemptions)} lượt đổi`,
      },
    ],
    cost: [
      { label: 'Tổng chi phí thưởng', value: formatVND(report.reward_cost_vnd) },
      costPer('Chi phí trên mỗi người đăng ký', report.signups),
      costPer('Chi phí trên mỗi người đã đổi', report.redeemers),
    ],
  };
}
