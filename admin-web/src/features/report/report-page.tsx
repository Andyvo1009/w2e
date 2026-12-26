import { useEffect, useRef, type FormEvent } from 'react';
import { useSearchParams } from 'wouter';

import { ApiError } from '../../api/client';
import { ErrorText, Loaded, useTitle } from '../../components/ui';
import { formatCount } from '../../format';
import { useReport } from './api';
import { metricsOf, type Metric } from './metrics';

export function ReportPage() {
  useTitle('Báo cáo');
  const [params, setParams] = useSearchParams();
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const report = useReport(from, to);
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    for (const [name, value] of Object.entries({ from, to })) {
      const input = form.current?.elements.namedItem(name);
      if (input instanceof HTMLInputElement) input.value = value; // also after going back
    }
  }, [from, to]);
  const refused = report.error instanceof ApiError && report.error.code === 'invalid_request';
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const next = { from: String(data.get('from')), to: String(data.get('to')) };
    if (next.from === from && next.to === to) void report.refetch();
    else setParams(next.from || next.to ? next : {});
  };
  return (
    <>
      <h1>Báo cáo thử nghiệm</h1>
      <form className="filters panel" ref={form} onSubmit={submit}>
        <div>
          <label htmlFor="from">Đăng ký từ ngày</label>
          <input id="from" name="from" type="date" defaultValue={from} aria-describedby={refused ? 'dates-error' : undefined} />
        </div>
        <div>
          <label htmlFor="to">đến ngày</label>
          <input id="to" name="to" type="date" defaultValue={to} aria-describedby={refused ? 'dates-error' : undefined} />
        </div>
        <button>Xem</button>
        <ErrorText id="dates-error">
          {refused ? 'Nhập ngày hợp lệ. Ngày kết thúc không được trước ngày bắt đầu.' : null}
        </ErrorText>
      </form>
      {refused ? null : (
        <Loaded query={report}>
          {(data) => {
            const metrics = metricsOf(data);
            return (
              <>
                <p className="muted">
                  Gồm người dùng đăng ký {from || to ? 'trong khoảng đã chọn' : 'từ trước đến nay'}, không tính tài khoản vận hành.
                  Ngày theo giờ Việt Nam. Số liệu chỉ là tổng hợp, không có dữ liệu sức khỏe hay vị trí.
                </p>
                <div className="cards">
                  <section>
                    <h2>Chuyển đổi</h2>
                    <Metrics rows={metrics.funnel} />
                  </section>
                  <section>
                    <h2>Giữ chân</h2>
                    <Metrics rows={metrics.retention} />
                    <p className="muted">
                      Một người được tính khi ngày thứ 1 hoặc thứ 7 sau ngày đăng ký đã kết thúc, và quay lại nếu mở ứng dụng trong
                      ngày đó.
                    </p>
                  </section>
                  <section>
                    <h2>Hoạt động</h2>
                    <Metrics rows={metrics.activity} />
                  </section>
                  <section>
                    <h2>Chi phí thưởng</h2>
                    <Metrics rows={metrics.cost} />
                    {data.uncosted_redemptions > 0 ? (
                      <p className="notice">
                        {formatCount(data.uncosted_redemptions)} lượt đổi thuộc chiến dịch chưa có chi phí mỗi mã, nên chưa được tính.
                        Hãy nhập chi phí trong trang chiến dịch.
                      </p>
                    ) : null}
                  </section>
                </div>
              </>
            );
          }}
        </Loaded>
      )}
    </>
  );
}

function Metrics({ rows }: { rows: Metric[] }) {
  return (
    <div className="table metrics">
      <table>
        <tbody>
          {rows.map(({ label, value, detail, share }) => (
            <tr key={label}>
              <th scope="row">
                {label}
                {share === undefined ? null : <progress value={share} aria-hidden="true" />}
              </th>
              <td className="number">{value}</td>
              <td className="number muted">{detail}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
