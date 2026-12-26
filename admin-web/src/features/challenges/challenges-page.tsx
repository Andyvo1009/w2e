import { Link, useSearchParams } from 'wouter';

import { Empty, Loaded, Pages, readPage, Table, useTitle } from '../../components/ui';
import { formatCount, formatDay } from '../../format';
import { useChallenges } from './api';
import { ChallengeStatusLabel } from './challenge-status';

const columns = [
  { label: 'Thử thách' },
  { label: 'Thời gian' },
  { label: 'Trạng thái' },
  { label: 'Mục tiêu (bước)', number: true },
  { label: 'Thưởng (điểm)', number: true },
  { label: 'Người được thưởng', number: true },
];

export function ChallengesPage() {
  useTitle('Thử thách');
  const [params] = useSearchParams();
  const page = readPage(params.get('page'));
  const challenges = useChallenges(page);
  return (
    <>
      <div className="heading">
        <h1>Thử thách</h1>
        <Link className="button" href="/challenges/new">
          Tạo thử thách
        </Link>
      </div>
      <Loaded query={challenges}>
        {({ challenges: list, next_page: next }) => (
          <>
            {list.length > 0 ? (
              <Table columns={columns}>
                {list.map((challenge) => (
                  <tr key={challenge.id}>
                    <td>
                      <Link href={`/challenges/${challenge.id}`}>{challenge.title}</Link>
                    </td>
                    <td>
                      {formatDay(challenge.first_day)} – {formatDay(challenge.last_day)}
                    </td>
                    <td>
                      <ChallengeStatusLabel status={challenge.status} />
                    </td>
                    <td className="number">{formatCount(challenge.target_steps)}</td>
                    <td className="number">{challenge.reward_points === null ? '—' : formatCount(challenge.reward_points)}</td>
                    <td className="number">{formatCount(challenge.rewarded_users)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty icon="trophy">{page > 1 ? 'Trang này không có thử thách nào.' : 'Chưa có thử thách nào.'}</Empty>
            )}
            <Pages path="/challenges" page={page} next={next} />
          </>
        )}
      </Loaded>
    </>
  );
}
