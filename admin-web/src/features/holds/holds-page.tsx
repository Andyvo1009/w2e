import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'wouter';

import { ApiError, errorText } from '../../api/client';
import { ErrorText, Loaded, Notice, Table, useTitle } from '../../components/ui';
import { formatCount, formatDay, formatTime } from '../../format';
import { measured, ruleName } from '../users/flag-rules';
import { useDecideHold, useHolds } from './api';
import type { Hold, HoldDecision, HoldStatus } from './dto';

const decisions: Record<HoldDecision, string> = { approved: 'Cộng điểm', rejected: 'Không cộng điểm' };

const columns = [
  { label: 'Người dùng' },
  { label: 'Ngày' },
  { label: 'Số bước', number: true },
  { label: 'Điểm', number: true },
  { label: 'Lý do' },
  { label: 'Quyết định' },
];

export function HoldsPage() {
  useTitle('Duyệt điểm');
  const [params] = useSearchParams();
  const status: HoldStatus = params.get('status') === 'decided' ? 'decided' : 'open';
  const cursor = params.get('cursor');
  const holds = useHolds(status, cursor);
  const [notice, setNotice] = useState('');
  return (
    <>
      <h1>Duyệt điểm</h1>
      <p className="muted">
        Điểm của những ngày có dấu hiệu bất thường được giữ lại để xem xét. Quyết định đầu tiên là cuối cùng. Sau 7 ngày không có
        quyết định, điểm được tự động cộng.
      </p>
      <nav className="pages" aria-label="Trạng thái">
        <Link href="/holds" aria-current={status === 'open' ? 'page' : undefined}>
          Chờ duyệt
        </Link>
        <Link href="/holds?status=decided" aria-current={status === 'decided' ? 'page' : undefined}>
          Đã quyết định
        </Link>
      </nav>
      <Notice>{notice}</Notice>
      <Loaded query={holds}>
        {({ holds: list, next_cursor: next }) => (
          <>
            {list.length > 0 ? (
              <Table columns={columns}>
                {list.map((hold) => (
                  <HoldRow key={hold.id} hold={hold} onNotice={setNotice} />
                ))}
              </Table>
            ) : (
              <p>{status === 'open' ? 'Không có điểm nào chờ duyệt.' : 'Chưa có quyết định nào.'}</p>
            )}
            {cursor || next ? (
              <nav className="pages" aria-label="Phân trang">
                {cursor ? <Link href={`/holds?status=${status}`}>Trang đầu</Link> : null}
                {next ? <Link href={`/holds?status=${status}&cursor=${next}`}>Trang sau</Link> : null}
              </nav>
            ) : null}
          </>
        )}
      </Loaded>
    </>
  );
}

function HoldRow({ hold, onNotice }: { hold: Hold; onNotice: (text: string) => void }) {
  return (
    <tr>
      <td>
        <Link href={`/users/${hold.user_id}`}>{hold.email || 'Không có email'}</Link>
      </td>
      <td>{formatDay(hold.date)}</td>
      <td className="number">{formatCount(hold.steps)}</td>
      <td className="number">
        {formatCount(hold.points)}
        {hold.reward_points > 0 ? <p className="muted">+{formatCount(hold.reward_points)} thưởng thử thách</p> : null}
      </td>
      <td>
        {hold.flags.map((flag) => (
          <div key={flag.id}>
            {ruleName(flag.rule)} <span className="muted">{measured(flag) || `${formatCount(flag.steps)} bước`}</span>
          </div>
        ))}
      </td>
      <td>{hold.decision ? <Decided decision={hold.decision} /> : <DecisionForm hold={hold} onNotice={onNotice} />}</td>
    </tr>
  );
}

function Decided({ decision }: { decision: NonNullable<Hold['decision']> }) {
  return (
    <div className="review">
      {decisions[decision.decision]} · {formatTime(decision.created_at)}
      <p className="muted">{decision.operator_id === null ? 'Tự động sau 7 ngày' : decision.note}</p>
      {decision.operator_id === null ? null : <p className="muted">{decision.operator_id}</p>}
    </div>
  );
}

function DecisionForm({ hold, onNotice }: { hold: Hold; onNotice: (text: string) => void }) {
  const save = useDecideHold(hold.id);
  const client = useQueryClient();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const decision = String(data.get('decision')) as HoldDecision;
    if (!window.confirm(`${decisions[decision]} cho ngày ${formatDay(hold.date)}? Không thể đổi quyết định này.`)) return;
    onNotice('');
    save.mutate(
      { decision, note: String(data.get('note')) },
      {
        onSuccess: () => onNotice('Đã lưu quyết định.'),
        onError: (error) => {
          if (!isDecided(error)) return;
          onNotice('Mục này đã được quyết định trước đó. Quyết định đầu tiên được giữ nguyên.');
          void client.invalidateQueries();
        },
      },
    );
  };
  const about = `cho ${hold.email || hold.user_id}, ngày ${formatDay(hold.date)}`;
  return (
    <>
      <p className="muted">Tự động cộng lúc {formatTime(hold.release_at)}</p>
      <form className="inline" onSubmit={submit}>
        <select name="decision" aria-label={`Quyết định ${about}`} required defaultValue="">
          <option value="">Chọn quyết định</option>
          <option value="approved">{decisions.approved}</option>
          <option value="rejected">{decisions.rejected}</option>
        </select>
        <input name="note" aria-label={`Lý do ${about}`} required maxLength={500} placeholder="Lý do (bắt buộc)" />
        <button className="secondary" disabled={save.isPending}>
          Lưu
        </button>
        <ErrorText>{save.isError && !isDecided(save.error) ? decisionError(save.error) : null}</ErrorText>
      </form>
    </>
  );
}

const isDecided = (error: unknown) => error instanceof ApiError && error.code === 'hold_decided';

const decisionError = (error: unknown) =>
  error instanceof ApiError && error.code === 'invalid_note' ? 'Nhập lý do, tối đa 500 ký tự.' : errorText(error);
