import { Message } from '@/components/message';
import { emailSupport, supportEmail } from '@/features/support/contact';

const numberFormat = new Intl.NumberFormat('vi-VN');

// Says that points wait for a review. It never says why or promises that they will be added.
export function HoldNotice({ held }: { held: number }) {
  return (
    <Message
      title={held > 0 ? `${numberFormat.format(held)} điểm đang được xem xét` : 'Điểm mới đang được xem xét'}
      body="Chúng tôi đang kiểm tra hoạt động của bạn. Số điểm này chưa được cộng vào ví. Bạn vẫn dùng được số điểm hiện có."
      action={supportEmail ? 'Yêu cầu xem lại' : undefined}
      secondary
      onPress={() => void emailSupport('Yêu cầu xem lại điểm đang được xem xét')}
    />
  );
}

// Says that a review ended without adding the points. The server stops sending it after a few days.
export function RejectedNotice({ points }: { points: number }) {
  return (
    <Message
      title={`${numberFormat.format(points)} điểm không được cộng`}
      body="Chúng tôi đã xem xét hoạt động của bạn và không cộng số điểm này vào ví. Số điểm hiện có của bạn không thay đổi."
      action={supportEmail ? 'Liên hệ hỗ trợ' : undefined}
      secondary
      onPress={() => void emailSupport('Yêu cầu xem lại điểm không được cộng')}
    />
  );
}
