import { Link, useSearchParams } from 'wouter';

import { Empty, Loaded, Pages, readPage, Table, useTitle } from '../../components/ui';
import { formatCount } from '../../format';
import { useCampaigns } from './api';
import { StatusLabel } from './campaign-status';

const columns = [
  { label: 'Ưu đãi' },
  { label: 'Đối tác' },
  { label: 'Trạng thái' },
  { label: 'Điểm', number: true },
  { label: 'Mã còn lại', number: true },
  { label: 'Mã đã đổi', number: true },
];

export function CampaignsPage() {
  useTitle('Chiến dịch');
  const [params] = useSearchParams();
  const page = readPage(params.get('page'));
  const campaigns = useCampaigns(page);
  return (
    <>
      <div className="heading">
        <h1>Chiến dịch</h1>
        <Link className="button" href="/campaigns/new">
          Tạo chiến dịch
        </Link>
      </div>
      <Loaded query={campaigns}>
        {({ campaigns: list, next_page: next }) => (
          <>
            {list.length > 0 ? (
              <Table columns={columns}>
                {list.map((campaign) => (
                  <tr key={campaign.id}>
                    <td>
                      <Link href={`/campaigns/${campaign.id}`}>{campaign.title}</Link>
                    </td>
                    <td>{campaign.partner}</td>
                    <td>
                      <StatusLabel status={campaign.status} />
                    </td>
                    <td className="number">{formatCount(campaign.points_price)}</td>
                    <td className="number">{formatCount(campaign.codes_left)}</td>
                    <td className="number">{formatCount(campaign.codes_assigned)}</td>
                  </tr>
                ))}
              </Table>
            ) : page > 1 ? (
              <Empty icon="gift">Trang này không có chiến dịch nào.</Empty>
            ) : (
              <Empty icon="gift">
                Chưa có chiến dịch nào. Hãy <Link href="/partners">thêm đối tác</Link> trước, rồi tạo chiến dịch.
              </Empty>
            )}
            <Pages path="/campaigns" page={page} next={next} />
          </>
        )}
      </Loaded>
    </>
  );
}
