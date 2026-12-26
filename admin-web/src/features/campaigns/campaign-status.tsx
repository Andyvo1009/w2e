import type { CampaignStatus } from './dto';

const labels: Record<CampaignStatus, { text: string; style: string }> = {
  off: { text: 'Đang tắt', style: 'off' },
  ended: { text: 'Đã kết thúc', style: 'off' },
  scheduled: { text: 'Chưa bắt đầu', style: 'waiting' },
  no_codes: { text: 'Hết mã', style: 'warning' },
  live: { text: 'Đang hiển thị', style: 'live' },
};

export function StatusLabel({ status }: { status: CampaignStatus }) {
  const { text, style } = labels[status];
  return <span className={`status ${style}`}>{text}</span>;
}
