import { Link, useSearchParams } from 'wouter';

import { Loaded, Table, useTitle } from '../../components/ui';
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
              <p>Trang này không có chiến dịch nào.</p>
            ) : (
              <p>
                Chưa có chiến dịch nào. Hãy <Link href="/partners">thêm đối tác</Link> trước, rồi tạo chiến dịch.
              </p>
            )}
            {page > 1 || next ? (
              <nav className="pages" aria-label="Phân trang">
                {page > 1 ? <Link href={`/campaigns?page=${page - 1}`}>Trang trước</Link> : null}
                {next ? <Link href={`/campaigns?page=${next}`}>Trang sau</Link> : null}
              </nav>
            ) : null}
          </>
        )}
      </Loaded>
    </>
  );
}

/** The page in the address, or the first one when it makes no sense. */
function readPage(text: string | null): number {
  const page = Number(text);
  return Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1;
}
