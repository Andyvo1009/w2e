import { useState, type FormEvent } from 'react';

import { ApiError, errorText } from '../../api/client';
import { ErrorText, Notice, Table } from '../../components/ui';
import { formatCount, formatDay, formatPerStep, formatShare, formatSpeed, formatTime } from '../../format';
import { useReviewFlag } from './api';
import type { Decision, Flag } from './dto';

const rules: Record<string, string> = {
  impossible_volume: 'Số bước không thể đạt',
  high_volume: 'Số bước rất cao',
  high_rate: 'Tăng bước quá nhanh',
  step_jump: 'Số bước tăng đột ngột',
  gps_speed: 'GPS: nhanh hơn đi bộ, chạy bộ',
  gps_errors: 'GPS: nhiều điểm lỗi',
  gps_distance: 'GPS: quãng đường vượt số bước',
};

const decisions: Record<Decision, string> = { cleared: 'Hợp lệ', confirmed: 'Gian lận' };

const decisionStyles: Record<Decision, string> = { cleared: 'live', confirmed: 'warning' };

const columns = [
  { label: 'Ngày' },
  { label: 'Quy tắc' },
  { label: 'Số bước', number: true },
  { label: 'Chi tiết' },
  { label: 'Kết luận' },
];

export function FlagsSection({ userID, flags }: { userID: string; flags: Flag[] }) {
  const [notice, setNotice] = useState('');
  return (
    <section id="flags">
      <h2>Cờ cần xem xét</h2>
      <Notice>{notice}</Notice>
      {flags.length > 0 ? (
        <>
          <Table columns={columns}>
            {flags.map((flag) => (
              <tr key={flag.id}>
                <td>{formatDay(flag.date)}</td>
                <td>{rules[flag.rule] ?? flag.rule}</td>
                <td className="number">{formatCount(flag.steps)}</td>
                <td>
                  {measured(flag)}
                  {flag.rule === 'impossible_volume' ? <span className="status warning">Số bước bị từ chối</span> : null}
                  {flag.recording_id ? <p className="muted">Buổi ghi {flag.recording_id}</p> : null}
                </td>
                <td>
                  <ReviewForm userID={userID} flag={flag} onNotice={setNotice} />
                </td>
              </tr>
            ))}
          </Table>
          <p className="muted">Kết luận chỉ để ghi nhận, không tự thay đổi điểm. Hãy tạm dừng tích điểm nếu cần.</p>
        </>
      ) : (
        <p>Không có cờ nào.</p>
      )}
    </section>
  );
}

interface ReviewFormProps {
  userID: string;
  flag: Flag;
  onNotice: (text: string) => void;
}

/** Shows the latest decision and records another. Earlier ones stay in the trail. */
function ReviewForm({ userID, flag, onNotice }: ReviewFormProps) {
  const save = useReviewFlag(userID, flag.id);
  const { review } = flag;
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    onNotice('');
    save.mutate(
      { decision: String(data.get('decision')) as Decision, note: String(data.get('note')) },
      {
        onSuccess: () => {
          form.reset();
          onNotice('Đã lưu kết luận.');
        },
      },
    );
  };
  const about = `cho ngày ${formatDay(flag.date)}, ${rules[flag.rule] ?? flag.rule}`;
  return (
    <>
      {review ? (
        <div className="review">
          <span className={`status ${decisionStyles[review.decision]}`}>
            {decisions[review.decision]} · {formatTime(review.created_at)}
          </span>
          {review.note ? <p className="muted">{review.note}</p> : null}
        </div>
      ) : (
        <div className="review">
          <span className="status flagged">Chờ xem xét</span>
        </div>
      )}
      <form className="inline" onSubmit={submit}>
        <select name="decision" aria-label={`Kết luận ${about}`} required defaultValue="">
          <option value="">Chọn kết luận</option>
          <option value="cleared">{decisions.cleared}</option>
          <option value="confirmed">{decisions.confirmed}</option>
        </select>
        <input name="note" aria-label={`Ghi chú ${about}`} maxLength={500} placeholder="Ghi chú" />
        <button className="secondary" disabled={save.isPending}>
          {review ? 'Đổi kết luận' : 'Lưu'}
        </button>
        <ErrorText>{save.isError ? reviewError(save.error) : null}</ErrorText>
      </form>
    </>
  );
}

const reviewError = (error: unknown) =>
  error instanceof ApiError && error.code === 'invalid_review' ? 'Chọn kết luận. Ghi chú tối đa 500 ký tự.' : errorText(error);

/** What a GPS rule measured, or nothing for a step rule. */
function measured(flag: Flag): string {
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
