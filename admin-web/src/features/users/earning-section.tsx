import { useState, type FormEvent } from 'react';

import { ApiError, errorText } from '../../api/client';
import { Field, Notice, Table } from '../../components/ui';
import { formatCount, formatTime } from '../../format';
import { useSetEarning } from './api';
import type { User } from './dto';

const columns = [{ label: 'Thời gian' }, { label: 'Thao tác' }, { label: 'Lý do' }, { label: 'Người thực hiện' }];

/** Suspends or restores earning, with the trail of who did it and why. */
export function EarningSection({ userID, earning }: { userID: string; earning: User['earning'] }) {
  const { suspended } = earning;
  const setEarning = useSetEarning(userID);
  const [notice, setNotice] = useState('');
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    setNotice('');
    setEarning.mutate(
      { suspended: !suspended, note: String(new FormData(form).get('note')) },
      {
        onSuccess: () => {
          form.reset();
          setNotice(
            suspended
              ? 'Đã khôi phục tích điểm. Điểm đang giữ đã được cộng vào ví.'
              : 'Đã tạm dừng tích điểm. Điểm từ bước chân sẽ được giữ lại cho đến khi khôi phục.',
          );
        },
      },
    );
  };
  const label = suspended ? 'Khôi phục tích điểm' : 'Tạm dừng tích điểm';
  return (
    <section id="earning">
      <h2>{label}</h2>
      <Notice>{notice}</Notice>
      <form onSubmit={submit}>
        <p>
          {suspended
            ? `${formatCount(earning.held_points)} điểm sẽ được cộng vào ví ngay, và người dùng tích điểm lại như bình thường.`
            : 'Bước chân vẫn được đồng bộ, nhưng điểm sẽ được giữ lại và không vào ví cho đến khi khôi phục. Người dùng vẫn dùng được điểm hiện có.'}
        </p>
        <Field
          name="note"
          label="Lý do (bắt buộc, lưu vào nhật ký)"
          error={setEarning.isError ? earningError(setEarning.error) : undefined}
        >
          {(control) => <textarea {...control} rows={3} required maxLength={500} />}
        </Field>
        <button className={suspended ? undefined : 'danger'} disabled={setEarning.isPending}>
          {label}
        </button>
      </form>
      {earning.changes.length > 0 ? (
        <>
          <h3>Nhật ký</h3>
          <Table columns={columns}>
            {earning.changes.map((change) => (
              <tr key={change.created_at}>
                <td>{formatTime(change.created_at)}</td>
                <td>
                  <span className={`status ${change.suspended ? 'warning' : 'live'}`}>{change.suspended ? 'Tạm dừng' : 'Khôi phục'}</span>
                </td>
                <td>{change.note}</td>
                <td className="muted">{change.operator_id}</td>
              </tr>
            ))}
          </Table>
        </>
      ) : null}
    </section>
  );
}

const earningError = (error: unknown) =>
  error instanceof ApiError && error.code === 'invalid_note' ? 'Nhập lý do, tối đa 500 ký tự.' : errorText(error);
