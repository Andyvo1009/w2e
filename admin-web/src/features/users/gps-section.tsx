import { Table } from '../../components/ui';
import { formatCount, formatDay, formatMinutes, formatPerStep, formatShare, formatSpeed, formatTime } from '../../format';
import type { GPSEvidence } from './dto';

const recordingColumns = [
  { label: 'Bắt đầu' },
  { label: 'Loại' },
  { label: 'Quãng đường', number: true },
  { label: 'Di chuyển', number: true },
  { label: 'Tốc độ TB', number: true },
  { label: 'Điểm GPS lỗi', number: true },
];

const dayColumns = [
  { label: 'Ngày' },
  { label: 'Quãng đường ghi', number: true },
  { label: 'Số bước', number: true },
  { label: 'Mét mỗi bước', number: true },
];

/** What the GPS review measured on the user's own recordings, never where they went. */
export function GPSSection({ gps: { limits, recordings, more_recordings: more, days } }: { gps: GPSEvidence }) {
  return (
    <section id="gps">
      <h2>Dấu hiệu GPS</h2>
      <p className="muted">
        Từ các buổi đi bộ, chạy bộ người dùng tự bật ghi, nên nhiều người không có. Đây chỉ là bằng chứng để xem xét và không tự
        thay đổi điểm. Được đánh dấu khi đi bộ nhanh hơn {formatSpeed(limits.walk_speed_mps)}, chạy nhanh hơn{' '}
        {formatSpeed(limits.run_speed_mps)}, hơn {formatShare(limits.rejected_share)} điểm GPS bị loại vì lỗi, hoặc quãng đường
        ghi trong ngày dài hơn {formatPerStep(limits.meters_per_step)}.
      </p>
      {recordings.length > 0 ? (
        <>
          <h3>Buổi ghi</h3>
          <Table columns={recordingColumns}>
            {recordings.map((recording) => (
              <tr key={recording.id}>
                <td>{formatTime(recording.started_at)}</td>
                <td>{recording.kind === 'run' ? 'Chạy bộ' : 'Đi bộ'}</td>
                <td className="number">{formatCount(recording.distance_meters)} m</td>
                <td className="number">{formatMinutes(recording.moving_seconds)}</td>
                <td className="number">
                  {recording.speed_mps === null ? '—' : formatSpeed(recording.speed_mps)}
                  {recording.too_fast ? <Mark>Quá nhanh</Mark> : null}
                </td>
                <td className="number">
                  {recording.rejected_share === null ? '—' : formatShare(recording.rejected_share)}
                  {recording.too_many_errors ? <Mark>Nhiều lỗi</Mark> : null}
                </td>
              </tr>
            ))}
          </Table>
          {more ? <p className="muted">Đang hiển thị các buổi ghi mới nhất.</p> : null}
          <h3>Theo ngày</h3>
          <Table columns={dayColumns}>
            {days.map((day) => (
              <tr key={day.date}>
                <td>{formatDay(day.date)}</td>
                <td className="number">{formatCount(day.distance_meters)} m</td>
                <td className="number">{day.steps === null ? 'Chưa đồng bộ' : formatCount(day.steps)}</td>
                <td className="number">
                  {day.meters_per_step === null ? '—' : formatPerStep(day.meters_per_step)}
                  {day.too_far ? <Mark>Vượt số bước</Mark> : null}
                </td>
              </tr>
            ))}
          </Table>
          <p className="muted">Cờ theo ngày chỉ được tạo khi ngày đã kết thúc và điện thoại đã đồng bộ số bước sau đó.</p>
        </>
      ) : (
        <p>Người dùng chưa ghi buổi nào.</p>
      )}
    </section>
  );
}

const Mark = ({ children }: { children: string }) => (
  <>
    {' '}
    <span className="status warning">{children}</span>
  </>
);
