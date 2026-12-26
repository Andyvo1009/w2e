import { useEffect, type ReactNode } from 'react';
import { Link } from 'wouter';

import { Avatar, BackLink, Loaded, Table, useTitle } from '../../components/ui';
import { formatCount, formatSigned, formatTime } from '../../format';
import { useUser } from './api';
import type { Redemption, Transaction, User } from './dto';
import { EarningSection } from './earning-section';
import { FlagsSection } from './flags-section';
import { GPSSection } from './gps-section';

export function UserPage({ id }: { id: string }) {
  const user = useUser(id);
  return <Loaded query={user}>{(data) => <UserDetail user={data} />}</Loaded>;
}

function UserDetail({ user }: { user: User }) {
  useTitle(user.email || 'Người dùng');
  // Links can point at a section, such as #flags, which only exists from now on.
  useEffect(() => {
    if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, []);
  return (
    <>
      <BackLink href="/users">Người dùng</BackLink>
      <div className="heading">
        <Avatar name={user.full_name || user.email} />
        <h1>{user.email || 'Không có email'}</h1>
        {user.earning.suspended ? (
          <span className="status warning">Đang tạm dừng tích điểm</span>
        ) : (
          <span className="status live">Đang tích điểm</span>
        )}
      </div>
      <dl className="stock">
        <Fact label="Tên">{user.full_name || '—'}</Fact>
        <Fact label="Số dư">{formatCount(user.balance)} điểm</Fact>
        <Fact label="Điểm giữ do tạm dừng">{formatCount(user.earning.held_points)} điểm</Fact>
        <Fact label="Điểm chờ duyệt">
          {formatCount(user.earning.under_review_points)} điểm
          {user.earning.under_review_points > 0 ? (
            <>
              {' '}
              <Link href="/holds">Duyệt điểm</Link>
            </>
          ) : null}
        </Fact>
        <Fact label="Cờ chưa xem xét">{formatCount(user.flags.filter((flag) => !flag.review).length)}</Fact>
        <Fact label="Ngày tham gia">{formatTime(user.created_at)}</Fact>
      </dl>
      <p className="muted">
        Mã người dùng: {user.id}
        {user.role === 'operator' ? ' · Vận hành' : ''}
      </p>
      <EarningSection userID={user.id} earning={user.earning} />
      <FlagsSection userID={user.id} flags={user.flags} />
      {user.gps ? <GPSSection gps={user.gps} /> : null}
      <TransactionsSection transactions={user.transactions} more={user.more_transactions} />
      <RedemptionsSection redemptions={user.redemptions} more={user.more_redemptions} />
    </>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

const reasons: Record<string, string> = {
  daily_award: 'Điểm từ bước chân',
  challenge: 'Thưởng thử thách',
  redemption: 'Đổi ưu đãi',
  adjustment: 'Điều chỉnh',
};

const transactionColumns = [
  { label: 'Thời gian' },
  { label: 'Loại' },
  { label: 'Tham chiếu' },
  { label: 'Điểm', number: true },
  { label: 'Số dư sau', number: true },
];

function TransactionsSection({ transactions, more }: { transactions: Transaction[]; more: boolean }) {
  return (
    <section>
      <h2>Lịch sử điểm</h2>
      {transactions.length > 0 ? (
        <Table columns={transactionColumns}>
          {transactions.map((transaction) => (
            <tr key={transaction.id}>
              <td>{formatTime(transaction.created_at)}</td>
              <td>{reasons[transaction.reason] ?? transaction.reason}</td>
              <td className="muted">{transaction.reference}</td>
              <td className="number">{formatSigned(transaction.amount)}</td>
              <td className="number">{formatCount(transaction.balance_after)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <p>Chưa có giao dịch nào.</p>
      )}
      {more ? <p className="muted">Đang hiển thị các giao dịch mới nhất.</p> : null}
    </section>
  );
}

const redemptionColumns = [
  { label: 'Ưu đãi' },
  { label: 'Đối tác' },
  { label: 'Mã' },
  { label: 'Ngày đổi' },
  { label: 'Hạn dùng' },
  { label: 'Điểm', number: true },
];

function RedemptionsSection({ redemptions, more }: { redemptions: Redemption[]; more: boolean }) {
  return (
    <section>
      <h2>Ưu đãi đã đổi</h2>
      {redemptions.length > 0 ? (
        <Table columns={redemptionColumns}>
          {redemptions.map((redemption) => (
            <tr key={redemption.id}>
              <td>
                <Link href={`/campaigns/${redemption.campaign_id}`}>{redemption.title}</Link>
              </td>
              <td>{redemption.partner}</td>
              <td>
                <code>{redemption.code}</code>
              </td>
              <td>{formatTime(redemption.redeemed_at)}</td>
              <td>
                {formatTime(redemption.expires_at)}{' '}
                {redemption.expired ? <span className="status off">Hết hạn</span> : null}
              </td>
              <td className="number">{formatCount(redemption.points_price)}</td>
            </tr>
          ))}
        </Table>
      ) : (
        <p>Chưa đổi ưu đãi nào.</p>
      )}
      {more ? <p className="muted">Đang hiển thị các ưu đãi mới nhất.</p> : null}
    </section>
  );
}
