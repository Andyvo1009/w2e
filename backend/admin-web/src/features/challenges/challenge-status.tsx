import type { ChallengeStatus } from './dto';

const labels: Record<ChallengeStatus, { text: string; style: string }> = {
  off: { text: 'Đang tắt', style: 'off' },
  stopped: { text: 'Đã dừng', style: 'off' },
  upcoming: { text: 'Sắp diễn ra', style: 'waiting' },
  active: { text: 'Đang diễn ra', style: 'live' },
  finished: { text: 'Đã kết thúc', style: 'off' },
};

export function ChallengeStatusLabel({ status }: { status: ChallengeStatus }) {
  const { text, style } = labels[status];
  return <span className={`status ${style}`}>{text}</span>;
}
